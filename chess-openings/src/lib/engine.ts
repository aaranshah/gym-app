/**
 * Thin UCI wrapper around Stockfish running in a web worker
 * (the single-threaded "lite" build copied to public/engine by scripts/copy-engine.mjs).
 */
export interface EngineLevel {
  label: string;
  skill: number;
  depth: number;
  movetime: number;
}

/** Eight strength steps, from beginner to strong club player and beyond. */
export const ENGINE_LEVELS: EngineLevel[] = [
  { label: 'Beginner', skill: 0, depth: 1, movetime: 50 },
  { label: 'Novice', skill: 2, depth: 2, movetime: 100 },
  { label: 'Casual', skill: 5, depth: 4, movetime: 150 },
  { label: 'Club', skill: 8, depth: 6, movetime: 250 },
  { label: 'Strong club', skill: 11, depth: 8, movetime: 400 },
  { label: 'Expert', skill: 14, depth: 11, movetime: 600 },
  { label: 'Master', skill: 17, depth: 14, movetime: 900 },
  { label: 'Full strength', skill: 20, depth: 18, movetime: 1500 },
];

/** Pure-JS build used where the page can't ship its own wasm file (the hosted artifact). */
const ASM_URL = 'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-asm.js';

function createWorker(): Worker {
  if (import.meta.env.MODE === 'artifact') {
    const src = `importScripts(${JSON.stringify(ASM_URL)});`;
    return new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  }
  return new Worker(new URL('engine/stockfish.js', document.baseURI));
}

export class Engine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private onLine: ((line: string) => void) | null = null;

  start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = new Promise<void>((resolve, reject) => {
      try {
        this.worker = createWorker();
      } catch (e) {
        reject(e);
        return;
      }
      const timer = setTimeout(() => reject(new Error('The engine took too long to start.')), 45000);
      this.worker.onerror = (e) => {
        clearTimeout(timer);
        reject(new Error(e.message || 'The engine could not be loaded.'));
      };
      this.worker.onmessage = (e: MessageEvent) => {
        const line = String(e.data);
        if (line === 'readyok') {
          clearTimeout(timer);
          resolve();
        }
        this.onLine?.(line);
      };
      this.worker.postMessage('uci');
      this.worker.postMessage('isready');
    });
    return this.ready;
  }

  /** Ask for a move in UCI form (e.g. "e2e4", "e7e8q"). */
  async bestMove(fen: string, level: EngineLevel): Promise<string> {
    await this.start();
    const w = this.worker!;
    return new Promise((resolve) => {
      this.onLine = (line) => {
        if (line.startsWith('bestmove')) {
          this.onLine = null;
          resolve(line.split(' ')[1]);
        }
      };
      w.postMessage('stop');
      w.postMessage(`setoption name Skill Level value ${level.skill}`);
      w.postMessage(`position fen ${fen}`);
      w.postMessage(`go depth ${level.depth} movetime ${level.movetime}`);
    });
  }

  stop() {
    this.onLine = null;
    this.worker?.postMessage('stop');
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}
