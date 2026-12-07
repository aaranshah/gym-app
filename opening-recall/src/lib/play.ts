import type { Library } from './library';
import { playSans, START_KEY, turnOf, type Color } from './pos';
import type { RepIndex } from './repertoire';

/**
 * Play it out: the bot opens from your repertoire and the library (sidelines you haven't
 * prepared included), then Stockfish takes over. Afterwards the game is checked against
 * your repertoire.
 */

function pick<T>(items: T[], weight: (t: T) => number, rand: () => number): T {
  const total = items.reduce((s, t) => s + Math.max(0.01, weight(t)), 0);
  let r = rand() * total;
  for (const t of items) {
    r -= Math.max(0.01, weight(t));
    if (r <= 0) return t;
  }
  return items[items.length - 1];
}

/** A book move for the opponent: usually one you've prepared, sometimes any library move. */
export function botBookMove(key: string, idx: RepIndex, lib: Library, rand: () => number = Math.random, prepared = 0.65): { san: string; source: 'repertoire' | 'library' } | null {
  const rep = idx.get(key) ?? [];
  const libMoves = lib.nodes.get(key)?.out ?? [];
  const weight = (san: string) => libMoves.find((e) => e.san === san)?.weight ?? 1;
  if (rep.length && (!libMoves.length || rand() < prepared)) return { san: pick(rep, (m) => weight(m.san), rand).san, source: 'repertoire' };
  if (libMoves.length) return { san: pick(libMoves, (e) => e.weight, rand).san, source: 'library' };
  return null;
}

export interface GameReport {
  /** Index of the first move that left both the library and your repertoire, or null. */
  bookEndPly: number | null;
  /** Where your preparation stopped, and why. */
  prepEnd: null | { ply: number; reason: 'deviation' | 'unprepared' | 'line-end' };
  deviation?: { ply: number; played: string; expected: string };
  /** The first opponent move outside your preparation: a reply you hadn't prepared, or play after your line ended. */
  unprepared?: { ply: number; san: string };
  /** Your moves played while still inside your repertoire, all matching it. */
  followed: number;
}

export function analyseGame(sans: string[], color: Color, idx: RepIndex, lib: Library): GameReport {
  const moves = playSans(sans);
  const report: GameReport = { bookEndPly: null, prepEnd: null, followed: 0 };
  let inRep = true;
  let key = START_KEY;
  moves.forEach((m, ply) => {
    const here = idx.get(key) ?? [];
    if (inRep) {
      if (!here.length) {
        inRep = false;
        report.prepEnd = { ply, reason: 'line-end' };
        if (turnOf(key) !== color) report.unprepared = { ply, san: m.san };
      } else if (turnOf(key) === color) {
        if (here[0].san === m.san) report.followed++;
        else {
          inRep = false;
          report.deviation = { ply, played: m.san, expected: here[0].san };
          report.prepEnd = { ply, reason: 'deviation' };
        }
      } else if (!here.some((x) => x.san === m.san)) {
        inRep = false;
        report.unprepared = { ply, san: m.san };
        report.prepEnd = { ply, reason: 'unprepared' };
      }
    }
    if (report.bookEndPly === null && !lib.nodes.has(m.toKey) && !idx.has(m.toKey)) report.bookEndPly = ply;
    key = m.toKey;
  });
  return report;
}
