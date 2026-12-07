import { describe, expect, it } from 'vitest';
import { buildTree } from '../src/lib/tree';
import { Trainer } from '../src/lib/trainer';
import { dueReviews, emptyProgress, INTERVALS, recordRun, reviewKey } from '../src/lib/progress';

const tree = buildTree([
  { id: 'open', name: 'Open', family: 'Open', moves: 'e4 e5', lines: ['Nf3 Nc6 Bb5 a6', 'Nf3 Nc6 Bc4 Bc5', 'Bc4 Nf6 d3'] },
  { id: 'sic', name: 'Sicilian', family: 'Sicilian', moves: 'e4 c5', lines: ['Nf3 d6 d4'] },
]);
const target = tree.byId.get('open')!.node;
const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('Trainer', () => {
  it('makes the first move for White when the user plays Black', () => {
    const t = new Trainer(tree.root, { target, color: 'b', mode: 'drill', weighted: false });
    expect(t.status).toBe('bot');
    expect(t.botMove()!.san).toBe('e4');
    expect(t.status).toBe('user');
  });

  it('only accepts moves towards the chosen opening before reaching it', () => {
    const t = new Trainer(tree.root, { target, color: 'b', mode: 'drill', weighted: false });
    t.botMove();
    const r = t.userMove('c7', 'c5'); // book elsewhere, but not this opening
    expect(r.kind).toBe('wrong');
    if (r.kind === 'wrong') expect(r.wrong.book.map((n) => n.san)).toEqual(['e5']);
    t.retry();
    expect(t.userMove('e7', 'e5').kind).toBe('book');
  });

  it('accepts any book branch once inside the opening, and ends at a leaf', () => {
    const t = new Trainer(tree.root, { target, color: 'w', mode: 'drill', weighted: false, random: seq([0]) });
    t.userMove('e2', 'e4');
    t.botMove();
    expect(t.userMove('f1', 'c4').kind).toBe('book');
    t.botMove();
    expect(t.userMove('d2', 'd3').kind).toBe('book');
    expect(t.ended).toBe(true);
    expect(t.mistakes).toBe(0);
    expect(t.accuracy).toBe(1);
  });

  it('records mistakes, hints and supports undo', () => {
    const t = new Trainer(tree.root, { target, color: 'w', mode: 'drill', weighted: false });
    expect(t.userMove('d2', 'd4').kind).toBe('wrong');
    expect(t.mistakeNodes.has('')).toBe(true);
    t.retry();
    t.userMove('e2', 'e4');
    t.botMove();
    expect(t.hint()).toBe(1);
    expect(t.hint()).toBe(2);
    expect(t.assistedNodes.size).toBe(1);
    t.undo();
    expect(t.history.length).toBe(0);
    expect(t.status).toBe('user');
  });

  it('steers to unseen lines when asked', () => {
    const seen = new Set(['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 Nc6 Bc4 Bc5']);
    const t = new Trainer(tree.root, { target, color: 'b', mode: 'drill', weighted: false, seenLeaves: seen, preferNew: true, random: seq([0.01]) });
    t.botMove();
    t.userMove('e7', 'e5');
    expect(t.botMove()!.san).toBe('Bc4');
  });
});

describe('progress and review queue', () => {
  it('queues mistakes and promotes them after a clean review', () => {
    const now = 1_000_000;
    let p = recordRun(emptyProgress(), {
      openingId: 'open', moves: [{ openingId: 'open', correct: false }], completed: true, leafId: 'x', color: 'w',
      mistakeNodes: [{ nodeId: '', openingId: 'open' }],
    }, now);
    expect(dueReviews(p, now)).toHaveLength(1);
    expect(p.openings.open).toMatchObject({ attempts: 1, completed: 1, correct: 0, missed: 1 });
    const key = reviewKey('w', '');
    p = recordRun(p, { openingId: 'open', moves: [{ openingId: 'open', correct: true }], completed: true, leafId: 'x', color: 'w', mistakeNodes: [], reviewKey: key }, now);
    expect(p.review[key].box).toBe(1);
    expect(p.review[key].due).toBe(now + INTERVALS[1] * 86_400_000);
    expect(dueReviews(p, now)).toHaveLength(0);
  });
});
