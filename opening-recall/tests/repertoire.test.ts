import { describe, expect, it } from 'vitest';
import { repCards } from '../src/lib/cards';
import { playSans, START_KEY } from '../src/lib/pos';
import { addLine, indexRep, isUserMove, lineStatus, pathTo, pruneMove, repLines, truncateLine } from '../src/lib/repertoire';
import type { RepMove } from '../src/lib/types';

const sp = (s: string) => s.split(' ');

describe('repertoire', () => {
  it('adds a line and creates cards only for your own moves', () => {
    const { moves, added } = addLine([], 'w', sp('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'));
    expect(added).toHaveLength(7);
    const cards = repCards(moves, new Map());
    expect(cards.map((c) => c.san)).toEqual(['e4', 'Nf3', 'Bb5', 'Ba4']);
    expect(cards.every((c) => isUserMove({ color: c.color, fromKey: c.key }))).toBe(true);
    const asBlack = repCards(addLine([], 'b', sp('e4 e5 Nf3 Nc6 Bb5 a6')).moves, new Map());
    expect(asBlack.map((c) => c.san)).toEqual(['e5', 'Nc6', 'a6']);
  });

  it('allows many opponent replies but only one move of your own per position', () => {
    let rep: RepMove[] = addLine([], 'b', sp('e4 c5 Nf3 d6')).moves;
    rep = addLine(rep, 'b', sp('e4 c5 c3 Nf6')).moves; // a second White try: fine
    expect(indexRep(rep, 'b').get(playSans(['e4', 'c5'])[1].toKey)!.map((m) => m.san).sort()).toEqual(['Nf3', 'c3']);
    const clash = addLine(rep, 'b', sp('e4 c5 Nf3 Nc6'));
    expect(clash.conflicts).toEqual([expect.objectContaining({ existing: 'd6', proposed: 'Nc6', ply: 3 })]);
    expect(clash.moves).toBe(rep); // nothing changed
    const replaced = addLine(rep, 'b', sp('e4 c5 Nf3 Nc6'), { replace: true });
    expect(replaced.removed.map((m) => m.san)).toEqual(['d6']);
    expect(repCards(replaced.moves, new Map()).map((c) => c.san).sort()).toEqual(['Nc6', 'Nf6', 'c5']);
  });

  it('treats a transposed position as the same card', () => {
    let rep = addLine([], 'w', sp('d4 Nf6 c4 e6 Nc3')).moves;
    rep = addLine(rep, 'w', sp('c4 e6 d4 Nf6 Nc3')).moves;
    const nc3 = repCards(rep, new Map()).filter((c) => c.san === 'Nc3');
    expect(nc3).toHaveLength(1);
    // But 1.c4 is a second first move for White: a conflict at the start position.
    expect(addLine([], 'w', sp('d4 Nf6')).moves.length).toBe(2);
  });

  it('truncates to a depth in your own moves and drops trailing opponent moves', () => {
    expect(truncateLine(sp('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6'), 'w', 2)).toEqual(sp('e4 e5 Nf3'));
    expect(truncateLine(sp('e4 e5 Nf3 Nc6 Bb5 a6'), 'b', 2)).toEqual(sp('e4 e5 Nf3 Nc6'));
    expect(truncateLine(sp('e4 e5 Nf3 Nc6 Bb5'), 'b', 0)).toEqual(sp('e4 e5 Nf3 Nc6'));
  });

  it('prunes a branch and everything only reachable through it', () => {
    let rep = addLine([], 'b', sp('e4 c5 Nf3 d6 d4 cxd4')).moves;
    rep = addLine(rep, 'b', sp('e4 c5 c3 Nf6 e5 Nd5')).moves;
    const c3 = rep.find((m) => m.san === 'c3')!;
    const { moves, removed } = pruneMove(rep, c3.id);
    expect(removed.map((m) => m.san)).toEqual(['c3', 'Nf6', 'e5', 'Nd5']);
    expect(repLines(moves, 'b')).toHaveLength(1);
  });

  it('lists lines and finds a path to a position', () => {
    let rep = addLine([], 'b', sp('e4 c5 Nf3 d6 d4 cxd4')).moves;
    rep = addLine(rep, 'b', sp('e4 c5 c3 Nf6')).moves;
    rep = addLine(rep, 'b', sp('d4 Nf6')).moves;
    expect(repLines(rep, 'b').map((l) => l.map((m) => m.san).join(' ')).sort()).toEqual(['d4 Nf6', 'e4 c5 Nf3 d6 d4 cxd4', 'e4 c5 c3 Nf6']);
    const target = playSans(sp('e4 c5 Nf3 d6 d4'))[4].toKey;
    expect(pathTo(indexRep(rep, 'b'), target)!.map((m) => m.san)).toEqual(sp('e4 c5 Nf3 d6 d4'));
    expect(pathTo(indexRep(rep, 'b'), START_KEY)).toEqual([]);
    expect(lineStatus(rep, 'b', sp('e4 c5 Nf3 d6'))).toBe('in');
    expect(lineStatus(rep, 'b', sp('e4 c5 Nf3 Nc6'))).toBe('conflict');
  });
});
