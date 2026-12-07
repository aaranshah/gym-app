import type { Color } from './pos';

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  muted: boolean;
  showDests: boolean;
  /** FSRS desired retention, 0.80–0.95. */
  retention: number;
  /** New lines to learn per day. */
  newPerDay: number;
  /** Stockfish level index for Play it out. */
  engineLevel: number;
  /** Share of review runs that drop into the position instead of playing from move 1. */
  dropInRate: number;
  /** Share of correct answers (on moves with an idea) followed by "Why is this played?". */
  whyRate: number;
  /** Default depth, in your own moves, when adding a library line (0 = full line). */
  defaultDepth: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  muted: false,
  showDests: true,
  retention: 0.9,
  newPerDay: 4,
  engineLevel: 3,
  dropInRate: 0.25,
  whyRate: 0.125,
  defaultDepth: 0,
};

/** One move in a repertoire. For the user's side there is exactly one per position. */
export interface RepMove {
  /** `${color}|${fromKey}|${san}` */
  id: string;
  /** Whose repertoire this belongs to (the user's colour), not who makes the move. */
  color: Color;
  fromKey: string;
  toKey: string;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  addedAt: number;
  /** Your own note for the move (from a PGN comment); otherwise the library's idea is used. */
  idea?: string;
}

/** FSRS card fields, with dates as epoch milliseconds so they store and compare cheaply. */
export interface FsrsData {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: number;
}

/** Scheduling state of one card: a (position, your move) pair. Created when its line is learned. */
export interface CardState {
  /** `${color}|${key}|${san}` — the same as the RepMove id. */
  id: string;
  color: Color;
  key: string;
  san: string;
  fsrs: FsrsData;
  learnedAt: number;
  /** FSRS lapses at the last re-learn; a leech is 4+ lapses since then. */
  leechBase: number;
}

/** A card as the app sees it: a user move in the repertoire, learned (state) or not yet. */
export interface Card {
  id: string;
  color: Color;
  key: string;
  san: string;
  fen: string;
  state?: CardState;
}

/** Every graded review, kept in full so FSRS parameters can be optimised from it later. */
export interface LogRow {
  id?: number;
  cardId: string;
  rating: number;
  /** FSRS state before the review. */
  state: number;
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  last_elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  review: number;
  /** Time to answer, ms. */
  duration: number;
  dropIn: boolean;
  hinted: boolean;
  mistakes: number;
}

export interface WhyRow {
  id?: number;
  cardId: string;
  answer: string;
  /** 2 = knew it, 1 = partly, 0 = didn't know. */
  self: number;
  ts: number;
}

export interface LearnedRow {
  id?: number;
  color: Color;
  /** The line's final position key. */
  lineKey: string;
  date: string;
  ts: number;
  relearn: boolean;
}

export interface Activity {
  date: string;
  reviews: number;
  learned: number;
  drills: number;
  games: number;
}

export interface AppState {
  ready: boolean;
  storage: 'ok' | 'unavailable';
  settings: Settings;
  rep: RepMove[];
  cards: Map<string, CardState>;
  logs: LogRow[];
  why: WhyRow[];
  learned: LearnedRow[];
  activity: Record<string, Activity>;
}

/** Local calendar date, YYYY-MM-DD. */
export function localDate(ts = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
