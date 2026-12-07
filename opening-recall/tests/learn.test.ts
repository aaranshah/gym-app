import { describe, expect, it } from 'vitest';
import { learnPlan } from '../src/lib/learn';
import { addLine } from '../src/lib/repertoire';

const sp = (s: string) => s.split(' ');
// 12 White moves.
const LONG = sp('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4');

describe('learn plan', () => {
  it('teaches a short line in one go', () => {
    const line = addLine([], 'w', sp('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6')).added;
    expect(learnPlan(line, () => false)).toEqual([{ newFromPly: 0, endPly: 7 }]);
  });

  it('splits lines with more than 8 new moves into chunks that build up from move 1', () => {
    const line = addLine([], 'w', LONG).added;
    const plan = learnPlan(line, () => false);
    // Your moves 1–4, 1–8, 1–12; each chunk is played from the start.
    expect(plan.map((c) => c.endPly)).toEqual([7, 15, 23]);
    expect(plan.map((c) => c.newFromPly)).toEqual([0, 8, 16]);
  });

  it('skips moves you already know', () => {
    const line = addLine([], 'w', LONG).added;
    const known = new Set(line.slice(0, 10).map((m) => m.id)); // first 5 White moves known
    const plan = learnPlan(line, (id) => known.has(id));
    expect(plan).toEqual([{ newFromPly: 10, endPly: 23 }]);
  });

  it('re-learns a leech: stops at the card and re-teaches the two moves before it', () => {
    const line = addLine([], 'w', LONG).added;
    const leech = line[12]; // 7.Nb3 (ply 12 is White's 7th move)
    expect(learnPlan(line, () => true, leech.id)).toEqual([{ newFromPly: 8, endPly: 13 }]);
  });
});
