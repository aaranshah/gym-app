/**
 * Optional theory sanity check: asks Stockfish to evaluate every book move and
 * lists moves that lose a lot of evaluation. Gambits and traps will show up
 * (by design), but anything unexpected deserves a second look.
 * Run: npx tsx scripts/engine-check.ts [depth] [thresholdCp]
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { ENTRIES } from '../src/data/index';
import { buildTree, namedAncestor, type TreeNode } from '../src/lib/tree';

const depth = Number(process.argv[2] ?? 12);
const threshold = Number(process.argv[3] ?? 120);
const tree = buildTree(ENTRIES);

const engine = spawn('node', [join('node_modules', 'stockfish', 'bin', 'stockfish-19-lite-single.js')]);
let buf = '';
let waiter: ((line: string) => boolean) | null = null;
engine.stdout.on("data", (d: Buffer) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (waiter && waiter(line)) waiter = null;
  }
});
const send = (s: string) => engine.stdin.write(s + '\n');
const until = (pred: (l: string) => boolean) => new Promise<void>((res) => (waiter = (l) => (pred(l) ? (res(), true) : false)));

async function evaluate(fen: string): Promise<number> {
  let score = 0;
  const done = until((l) => {
    const m = /score (cp|mate) (-?\d+)/.exec(l);
    if (m) score = m[1] === 'cp' ? Number(m[2]) : Math.sign(Number(m[2])) * 10000;
    return l.startsWith('bestmove');
  });
  send(`position fen ${fen}`);
  send(`go depth ${depth}`);
  await done;
  return score; // from side to move
}

(async () => {
  send('uci');
  await until((l) => l === 'uciok');
  send('isready');
  await until((l) => l === 'readyok');
  const evals = new Map<string, number>();
  const nodes = [...tree.nodes.values()];
  let n = 0;
  for (const node of nodes) {
    evals.set(node.id, await evaluate(node.fen));
    if (++n % 200 === 0) process.stderr.write(`${n}/${nodes.length}\n`);
  }
  const flagged: { node: TreeNode; loss: number }[] = [];
  for (const node of nodes) {
    if (!node.parent) continue;
    const before = evals.get(node.parent.id)!; // mover's perspective
    const after = -evals.get(node.id)!; // flip to mover's perspective
    const loss = before - after;
    if (loss >= threshold) flagged.push({ node, loss });
  }
  flagged.sort((a, b) => b.loss - a.loss);
  for (const { node, loss } of flagged) {
    const o = namedAncestor(node);
    console.log(`${String(loss).padStart(5)}cp  ${o?.id ?? '-'}  ${node.id}`);
  }
  console.log(`${flagged.length} moves lose ≥ ${threshold}cp at depth ${depth}`);
  engine.kill();
})();
