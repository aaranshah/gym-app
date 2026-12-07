import { createEmptyCard, fsrs, generatorParameters, Rating, type Card as FCard, type FSRS, type Grade } from 'ts-fsrs';
import { localDate, type Activity, type Card, type CardState, type FsrsData, type LogRow } from './types';

/**
 * Scheduling with FSRS (ts-fsrs). Each card is one (position, your move) pair.
 *
 * - A card enters the schedule when its line is learned: it is rated Good once, which
 *   gives a first interval of a couple of days.
 * - There are no learning steps after that first rating, but a failed card is relearned
 *   10 minutes later (relearning step), so a miss comes back soon.
 * - Desired retention is the user's setting (0.80–0.95, default 0.90).
 */

const DAY = 86_400_000;
/** Answers faster than this on the first try are rated Easy. */
export const FAST_MS = 2500;
/** A card counts as mastered once its stability passes this many days. */
export const MASTERED_DAYS = 21;
/** A card is a leech after this many lapses since it was last (re)learned. */
export const LEECH_LAPSES = 4;

const cache = new Map<number, FSRS>();
export function scheduler(retention: number): FSRS {
  const r = Math.min(0.97, Math.max(0.7, retention));
  let f = cache.get(r);
  if (!f) {
    f = fsrs(generatorParameters({ request_retention: r, enable_fuzz: true, enable_short_term: true, learning_steps: [], relearning_steps: ['10m'] }));
    cache.set(r, f);
  }
  return f;
}

export function toFsrs(d: FsrsData): FCard {
  return { ...d, due: new Date(d.due), last_review: d.last_review !== undefined ? new Date(d.last_review) : undefined };
}
export function fromFsrs(c: FCard): FsrsData {
  const d: FsrsData = {
    due: +c.due,
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
  };
  if (c.last_review) d.last_review = +c.last_review;
  return d;
}

export interface Attempt {
  /** Wrong moves before the right one. */
  mistakes: number;
  /** A hint was used. */
  hinted: boolean;
  /** The answer was shown (or the user asked for it). */
  revealed: boolean;
  /** Time to the correct move, ms. */
  ms: number;
}

/**
 * Correct first try = Good (Easy if fast); correct after one retry or a hint = Hard;
 * wrong (two misses, or the answer shown) = Again.
 */
export function gradeFor(a: Attempt): Grade {
  if (a.revealed || a.mistakes >= 2) return Rating.Again;
  if (a.mistakes === 1 || a.hinted) return Rating.Hard;
  return a.ms <= FAST_MS ? Rating.Easy : Rating.Good;
}

export const RATING_LABEL: Record<number, string> = { [Rating.Again]: 'Again', [Rating.Hard]: 'Hard', [Rating.Good]: 'Good', [Rating.Easy]: 'Easy' };

/** Schedule a freshly learned card. */
export function learnCard(c: Pick<Card, 'id' | 'color' | 'key' | 'san'>, now: number, retention: number): CardState {
  const rec = scheduler(retention).next(createEmptyCard(new Date(now)), new Date(now), Rating.Good);
  return { id: c.id, color: c.color, key: c.key, san: c.san, fsrs: fromFsrs(rec.card), learnedAt: now, leechBase: 0 };
}

/** Apply a graded review. Returns the new state and the full log row. */
export function reviewCard(state: CardState, grade: Grade, now: number, retention: number, extra: Pick<LogRow, 'duration' | 'dropIn' | 'hinted' | 'mistakes'>): { state: CardState; log: LogRow } {
  const rec = scheduler(retention).next(toFsrs(state.fsrs), new Date(now), grade);
  const l = rec.log;
  return {
    state: { ...state, fsrs: fromFsrs(rec.card) },
    log: {
      cardId: state.id,
      rating: l.rating,
      state: l.state,
      due: +l.due,
      stability: l.stability,
      difficulty: l.difficulty,
      elapsed_days: l.elapsed_days,
      last_elapsed_days: l.last_elapsed_days,
      scheduled_days: l.scheduled_days,
      learning_steps: l.learning_steps,
      review: +l.review,
      ...extra,
    },
  };
}

export function retrievability(state: CardState, now: number, retention = 0.9): number {
  if (!state.fsrs.last_review) return 1;
  return scheduler(retention).get_retrievability(toFsrs(state.fsrs), new Date(now), false);
}

export const isDue = (state: CardState | undefined, now: number) => !!state && state.fsrs.due <= now;

/** Learned cards whose review is due, most overdue first. */
export function dueCards(cards: Card[], now: number): Card[] {
  return cards.filter((c) => isDue(c.state, now)).sort((a, b) => a.state!.fsrs.due - b.state!.fsrs.due);
}

/**
 * Interleave: mix openings and colours so consecutive cards differ where possible.
 * Groups are taken round-robin, the group with the most overdue card first.
 */
export function interleave<T>(items: T[], groupOf: (t: T) => string): T[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const g = groupOf(it);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(it);
  }
  const queues = [...groups.values()];
  const out: T[] = [];
  let last = '';
  while (out.length < items.length) {
    queues.sort((a, b) => b.length - a.length);
    const pick = queues.find((q) => q.length && groupOf(q[0]) !== last) ?? queues.find((q) => q.length)!;
    const it = pick.shift()!;
    last = groupOf(it);
    out.push(it);
  }
  return out;
}

/** Cards due on each of the next `days` days (index 0 = today, including overdue). */
export function forecast(states: CardState[], now: number, days = 30): number[] {
  const out = new Array(days).fill(0);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  for (const s of states) {
    const d = Math.max(0, Math.floor((s.fsrs.due - +startOfToday) / DAY));
    if (d < days) out[d]++;
  }
  return out;
}

/** Share of reviews in the last `days` days that were recalled (anything but Again), for cards already in review. */
export function trueRetention(logs: LogRow[], now: number, days = 30): { rate: number | null; n: number } {
  const since = now - days * DAY;
  const rows = logs.filter((l) => l.review >= since && l.state === 2);
  if (!rows.length) return { rate: null, n: 0 };
  return { rate: rows.filter((l) => l.rating !== Rating.Again).length / rows.length, n: rows.length };
}

/** Share of cards (learned or not) whose stability is above 21 days. */
export function mastery(cards: Card[]): number | null {
  if (!cards.length) return null;
  return cards.filter((c) => c.state && c.state.fsrs.stability > MASTERED_DAYS).length / cards.length;
}

export const lapsesSinceRelearn = (s: CardState) => s.fsrs.lapses - s.leechBase;
export const isLeech = (s: CardState | undefined) => !!s && lapsesSinceRelearn(s) >= LEECH_LAPSES;

/**
 * Strength for the heatmap from stability: -1 not learned yet,
 * 0 under 2 days, 1 under a week, 2 under 21 days, 3 under 60 days, 4 beyond.
 */
export function strengthLevel(s: CardState | undefined): number {
  if (!s) return -1;
  const st = s.fsrs.stability;
  return st < 2 ? 0 : st < 7 ? 1 : st < MASTERED_DAYS ? 2 : st < 60 ? 3 : 4;
}

/** Consecutive days with any study, ending today (or yesterday if today has none yet). */
export function streak(activity: Record<string, Activity>, now: number): number {
  const active = (d: string) => {
    const a = activity[d];
    return !!a && a.reviews + a.learned + a.drills + a.games > 0;
  };
  let day = new Date(now);
  if (!active(localDate(+day))) day = new Date(+day - DAY);
  let n = 0;
  while (active(localDate(+day))) {
    n++;
    day = new Date(+day - DAY);
  }
  return n;
}

/** Human time until a timestamp: "now", "in 10 min", "in 3 days". */
export function untilText(ts: number, now: number): string {
  const d = ts - now;
  if (d <= 0) return 'now';
  const min = d / 60_000;
  if (min < 60) return `in ${Math.max(1, Math.round(min))} min`;
  const h = min / 60;
  if (h < 24) return `in ${Math.round(h)} h`;
  const days = Math.round(h / 24);
  if (days < 60) return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  const months = Math.round(days / 30);
  return `in ${months} months`;
}
