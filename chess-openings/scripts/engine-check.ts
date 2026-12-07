/**
 * Theory check: Stockfish evaluates every position in the opening tree and
 * lists book moves that lose more than a threshold compared with the engine's
 * own choice. Gambits are expected to show up; anything else deserves a look.
 *
 * Run: npx tsx scripts/engine-check.ts [depth=14] [thresholdCp=110] [workers=cpu count]
 * Writes the full report to engine-report.json as well.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { ENTRIES } from '../src/data/index';
import { buildTree, namedAncestor, type TreeNode } from '../src/lib/tree';

const depth = Number(process.argv[2] ?? 14);
const threshold = Number(process.argv[3] ?? 110);
const workers = Number(process.argv[4] ?? cpus().length);
const tree = buildTree(ENTRIES);

interface Result {
  score: number; // centipawns from the side to move (mate scored as ±10000)
  best: string; // UCI
}

function startEngine() {
  const proc = spawn('node', [join('node_modules', 'stockfish', 'bin', 'stockfish-19-lite-single.js')]);
  let buf = '';
  let waiter: ((line: string) => boolean) | null = null;
  proc.stdout.on('data', (d: Buffer) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (waiter && waiter(line)) waiter = null;
    }
  });
  const send = (s: string) => proc.stdin.write(s + '\n');
  const until = (pred: (l: string) => boolean) => new Promise<void>((res) => (waiter = (l) => (pred(l) ? (res(), true) : false)));
  return {
    async init() {
      send('uci');
      await until((l) => l === 'uciok');
      send('setoption name Hash value 64');
      send('isready');
      await until((l) => l === 'readyok');
    },
    async evaluate(fen: string): Promise<Result> {
      let score = 0;
      let best = '';
      const done = until((l) => {
        const m = /score (cp|mate) (-?\d+)/.exec(l);
        if (m) score = m[1] === 'cp' ? Number(m[2]) : Math.sign(Number(m[2]) || 1) * 10000;
        if (l.startsWith('bestmove')) {
          best = l.split(' ')[1];
          return true;
        }
        return false;
      });
      send('ucinewgame');
      send(`position fen ${fen}`);
      send(`go depth ${depth}`);
      await done;
      return { score, best };
    },
    kill: () => proc.kill(),
  };
}

(async () => {
  const nodes = [...tree.nodes.values()].filter((n) => n.children.length || n.parent);
  const results = new Map<string, Result>();
  let next = 0;
  let done = 0;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: workers }, async () => {
      const e = startEngine();
      await e.init();
      while (next < nodes.length) {
        const node = nodes[next++];
        results.set(node.id, await e.evaluate(node.fen));
        if (++done % 250 === 0) process.stderr.write(`${done}/${nodes.length} (${Math.round((Date.now() - started) / 1000)}s)\n`);
      }
      e.kill();
    }),
  );

  const flagged: { node: TreeNode; loss: number; best: string; opening: string }[] = [];
  for (const node of nodes) {
    if (!node.parent) continue;
    const before = results.get(node.parent.id)!;
    const after = -results.get(node.id)!.score; // flip to the mover's perspective
    const loss = before.score - after;
    if (loss >= threshold) flagged.push({ node, loss, best: before.best, opening: namedAncestor(node)?.id ?? '-' });
  }
  flagged.sort((a, b) => b.loss - a.loss);
  for (const f of flagged) {
    const gambit = namedAncestor(f.node)?.gambit ? ' [gambit]' : '';
    console.log(`${String(f.loss).padStart(5)}cp  ${f.opening}${gambit}  ${f.node.id}   (engine prefers ${f.best})`);
  }
  console.log(`${flagged.length} of ${nodes.length - 1} book moves lose ≥ ${threshold}cp at depth ${depth}`);
  writeFileSync(
    'engine-report.json',
    JSON.stringify({ depth, threshold, flagged: flagged.map((f) => ({ id: f.node.id, opening: f.opening, loss: f.loss, best: f.best })), evals: Object.fromEntries(results) }, null, 1),
  );
})();
