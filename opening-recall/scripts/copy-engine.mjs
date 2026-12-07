// Copies the single-threaded "lite" Stockfish build into public/engine so it can run as a web worker.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish', 'bin');
const dest = join(root, 'public', 'engine');
mkdirSync(dest, { recursive: true });
for (const [from, to] of [
  ['stockfish-19-lite-single.js', 'stockfish.js'],
  ['stockfish-19-lite-single.wasm', 'stockfish.wasm'],
]) {
  if (!existsSync(join(src, from))) {
    console.warn(`[engine] ${from} not found; the Stockfish continuation will be unavailable.`);
    continue;
  }
  copyFileSync(join(src, from), join(dest, to));
}
console.log('[engine] Stockfish copied to public/engine');
