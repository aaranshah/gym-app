import { Rating } from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import { repCards } from '../src/lib/cards';
import { addLine, indexRep } from '../src/lib/repertoire';
import { chooseOpponentMove, dropInStart, dueAhead, makeReach } from '../src/lib/review';
import { dueCards, forecast, gradeFor, interleave, isLeech, learnCard, mastery, reviewCard, streak, trueRetention } from '../src/lib/scheduler';
import { playSans, START_KEY } from '../src/lib/pos';
import type { CardState, LogRow } from '../src/lib/types';

const sp = (s: string) => s.split(' ');
const DAY = 86_400_000;
const T0 = Date.parse('2026-03-01T09:00:00');
const extra = { duration: 1000, dropIn: false, hinted: false, mistakes: 0 };

describe('grading', () => {
  it('maps attempts to FSRS ratings', () => {
    expect(gradeFor({ mistakes: 0, hinted: false, revealed: false, ms: 1200 })).toBe(Rating.Easy);
    expect(gradeFor({ mistakes: 0, hinted: false, revealed: false, ms: 6000 })).toBe(Rating.Good);
    expect(gradeFor({ mistakes: 1, hinted: false, revealed: false, ms: 6000 })).toBe(Rating.Hard);
    expect(gradeFor({ mistakes: 0, hinted: true, revealed: false, ms: 900 })).toBe(Rating.Hard);
    expect(gradeFor({ mistakes: 2, hinted: false, revealed: true, ms: 9000 })).toBe(Rating.Again);
    expect(gradeFor({ mistakes: 0, hinted: false, revealed: true, ms: 9000 })).toBe(Rating.Again);
  });

  it('schedules a learned card a few days out, and a missed card back within minutes', () => {
    const c = learnCard({ id: 'w|k|e4', color: 'w', key: 'k', san: 'e4' }, T0, 0.9);
    const days = (c.fsrs.due - T0) / DAY;
    expect(days).toBeGreaterThanOrEqual(1);
    expect(days).toBeLessThanOrEqual(4);
    const good = reviewCard(c, Rating.Good, c.fsrs.due, 0.9, extra);
    expect(good.state.fsrs.due - c.fsrs.due).toBeGreaterThan(5 * DAY);
    const again = reviewCard(c, Rating.Again, c.fsrs.due, 0.9, extra);
    expect(again.state.fsrs.due - c.fsrs.due).toBeLessThanOrEqual(15 * 60_000);
    expect(again.state.fsrs.lapses).toBe(1);
    expect(again.log).toMatchObject({ cardId: 'w|k|e4', rating: Rating.Again, review: c.fsrs.due });
  });

  it('gives longer intervals at a lower target retention', () => {
    const c = learnCard({ id: 'a', color: 'w', key: 'k', san: 'e4' }, T0, 0.9);
    const lo = reviewCard(c, Rating.Good, c.fsrs.due, 0.8, extra).state.fsrs.scheduled_days;
    const hi = reviewCard(c, Rating.Good, c.fsrs.due, 0.95, extra).state.fsrs.scheduled_days;
    expect(lo).toBeGreaterThan(hi);
  });

  it('flags a leech after 4 lapses since the last re-learn', () => {
    let c = learnCard({ id: 'a', color: 'w', key: 'k', san: 'e4' }, T0, 0.9);
    let t = c.fsrs.due;
    for (let i = 0; i < 4; i++) {
      c = reviewCard(c, Rating.Again, t, 0.9, extra).state;
      t = c.fsrs.due;
      c = reviewCard(c, Rating.Good, t, 0.9, extra).state;
      t = c.fsrs.due;
    }
    expect(isLeech(c)).toBe(true);
    expect(isLeech({ ...c, leechBase: c.fsrs.lapses })).toBe(false);
  });
});

describe('due-card selection', () => {
  const rep = [
    ...addLine([], 'b', sp('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6')).moves,
  ];
  const withAlapin = addLine(rep, 'b', sp('e4 c5 c3 Nf6 e5 Nd5')).moves;
  const all = addLine(withAlapin, 'w', sp('d4 d5 c4 e6 Nc3 Nf6')).moves;
  const cards = repCards(all, new Map());
  const states = new Map<string, CardState>(cards.map((c, i) => [c.id, { ...learnCard(c, T0, 0.9), fsrs: { ...learnCard(c, T0, 0.9).fsrs, due: T0 + (i - 3) * DAY } }]));
  const learned = repCards(all, states);

  it('returns only cards that are due, most overdue first', () => {
    const due = dueCards(learned, T0);
    expect(due.length).toBe(4);
    expect(due.map((c) => c.state!.fsrs.due)).toEqual([...due.map((c) => c.state!.fsrs.due)].sort((a, b) => a - b));
    expect(due.every((c) => c.state!.fsrs.due <= T0)).toBe(true);
    // Unlearned cards are never due.
    expect(dueCards(repCards(all, new Map()), T0 + 100 * DAY)).toEqual([]);
  });

  it('interleaves openings and colours', () => {
    const items = ['w|A', 'w|A', 'w|A', 'b|B', 'b|B', 'b|C'];
    const out = interleave(items, (x) => x);
    for (let i = 1; i < out.length; i++) if (out[i] === out[i - 1]) expect(out.slice(i).every((x) => x === out[i])).toBe(true);
    expect(out[0]).toBe('w|A');
    expect(out[1]).not.toBe('w|A');
  });

  it('steers the bot towards the due card and stops when nothing due is ahead', () => {
    const idx = indexRep(all, 'b');
    const reach = makeReach(idx);
    const afterC5 = playSans(sp('e4 c5'))[1].toKey;
    const alapinCard = cards.find((c) => c.san === 'Nd5')!.id;
    const najdorfCard = cards.find((c) => c.san === 'a6')!.id;
    const ctx = { idx, reach, remaining: new Set([alapinCard, najdorfCard]), weakness: () => 0, popularity: () => 1, rand: () => 0.01 };
    for (const r of [0.01, 0.5, 0.99]) {
      expect(chooseOpponentMove(afterC5, { ...ctx, target: alapinCard, rand: () => r })!.san).toBe('c3');
      expect(chooseOpponentMove(afterC5, { ...ctx, target: najdorfCard, rand: () => r })!.san).toBe('Nf3');
    }
    // Without a target, it goes where due cards are.
    expect(chooseOpponentMove(afterC5, { ...ctx, remaining: new Set([najdorfCard]), rand: () => 0.99 })!.san).toBe('Nf3');
    // And otherwise favours weak branches.
    const weakAlapin = { ...ctx, remaining: new Set<string>(), weakness: (id: string) => (id === alapinCard ? 1 : 0) };
    const picks = [0.1, 0.3, 0.5, 0.7].map((r) => chooseOpponentMove(afterC5, { ...weakAlapin, rand: () => r })!.san);
    expect(picks.filter((s) => s === 'c3').length).toBeGreaterThanOrEqual(3);
    expect(dueAhead(START_KEY, reach, new Set([alapinCard]))).toBe(true);
    expect(dueAhead(playSans(sp('e4 c5 Nf3'))[2].toKey, reach, new Set([alapinCard]))).toBe(false);
  });

  it('drops into the position about a quarter of the time, with 4–5 plies of context', () => {
    expect(dropInStart(10, 0.25, () => 0.9)).toBe(0);
    expect(dropInStart(10, 0.25, () => 0.1)).toBe(6);
    expect(dropInStart(3, 1, () => 0)).toBe(0);
  });
});

describe('progress numbers', () => {
  it('forecasts reviews per day and measures true retention, mastery and streaks', () => {
    const mk = (due: number, stability: number): CardState => ({ id: String(due), color: 'w', key: 'k', san: 'e4', learnedAt: T0, leechBase: 0, fsrs: { due, stability, difficulty: 5, elapsed_days: 0, scheduled_days: 1, learning_steps: 0, reps: 1, lapses: 0, state: 2 } });
    const f = forecast([mk(T0 - DAY, 1), mk(T0, 1), mk(T0 + DAY, 30), mk(T0 + 40 * DAY, 30)], T0, 30);
    expect(f[0]).toBe(2);
    expect(f[1]).toBe(1);
    expect(f.reduce((a, b) => a + b, 0)).toBe(3);
    const log = (rating: number): LogRow => ({ cardId: 'x', rating, state: 2, due: T0, stability: 1, difficulty: 5, elapsed_days: 1, last_elapsed_days: 1, scheduled_days: 1, learning_steps: 0, review: T0, duration: 1, dropIn: false, hinted: false, mistakes: 0 });
    expect(trueRetention([log(3), log(3), log(1), log(4)], T0 + 1000).rate).toBe(0.75);
    expect(mastery([{ id: 'a', color: 'w', key: 'k', san: 'e4', fen: '', state: mk(T0, 30) }, { id: 'b', color: 'w', key: 'k', san: 'd4', fen: '' }])).toBe(0.5);
    const day = (n: number) => new Date(T0 - n * DAY);
    const d = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const act = Object.fromEntries([0, 1, 2, 4].map((n) => [d(day(n)), { date: d(day(n)), reviews: 1, learned: 0, drills: 0, games: 0 }]));
    expect(streak(act, T0)).toBe(3);
  });
});
