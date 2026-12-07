/**
 * Theory check: Stockfish evaluates every position in the opening tree and
 * lists book moves that lose more than a threshold compared with the engine's
 * own choice. Gambits are expected to show up; anything else deserves a look.
 *
 * Run: npx tsx scripts/engine-check.ts [depth=14] [thresholdCp=110] [workers=cpu count] [only=id,id]
 * `only` limits the check to the lines of the given opening ids.
 * Writes the full report to engine-report.json as well.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { LIB } from '../src/data/library';
import type { Edge, Opening } from '../src/lib/library';

const depth = Number(process.argv[2] ?? 14);
const threshold = Number(process.argv[3] ?? 110);
const workers = Number(process.argv[4] ?? cpus().length);
const only = process.argv[5]?.split(',');
// Each move, with the opening of a line that plays it.
const moves = new Map<Edge, Opening>();
for (const line of LIB.lines) {
  if (only && !only.some((id) => line.id.startsWith(id + '#'))) continue;
  line.sans.forEach((san, i) => {
    const e = LIB.nodes.get(line.keys[i])!.out.find((x) => x.san === san)!;
    if (!moves.has(e)) moves.set(e, line.opening);
  });
}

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
  const keys = [...new Set([...moves.keys()].flatMap((e) => [e.from, e.to]))];
  const results = new Map<string, Result>();
  let next = 0;
  let done = 0;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: workers }, async () => {
      const e = startEngine();
      await e.init();
      while (next < keys.length) {
        const key = keys[next++];
        results.set(key, await e.evaluate(LIB.nodes.get(key)!.fen));
        if (++done % 250 === 0) process.stderr.write(`${done}/${keys.length} (${Math.round((Date.now() - started) / 1000)}s)\n`);
      }
      e.kill();
    }),
  );

  const flagged: { edge: Edge; loss: number; best: string; opening: Opening }[] = [];
  for (const [edge, opening] of moves) {
    const before = results.get(edge.from)!;
    const after = -results.get(edge.to)!.score; // flip to the mover's perspective
    const loss = before.score - after;
    if (loss >= threshold) flagged.push({ edge, loss, best: before.best, opening });
  }
  flagged.sort((a, b) => b.loss - a.loss);
  for (const f of flagged) {
    const tag = f.opening.gambit ? ' [gambit]' : f.opening.trap ? ' [trap]' : '';
    console.log(`${String(f.loss).padStart(5)}cp  ${f.opening.id}${tag}  ${f.edge.san} in ${f.edge.from}   (engine prefers ${f.best})`);
  }
  console.log(`${flagged.length} of ${moves.size} book moves lose ≥ ${threshold}cp at depth ${depth}`);
  writeFileSync('engine-report.json', JSON.stringify({ depth, threshold, flagged: flagged.map((f) => ({ opening: f.opening.id, san: f.edge.san, from: f.edge.from, loss: f.loss, best: f.best })) }, null, 1));
})();
