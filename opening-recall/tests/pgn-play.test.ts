import { describe, expect, it } from 'vitest';
import { LIB } from '../src/data/library';
import { analyseGame, botBookMove } from '../src/lib/play';
import { legalLine, parsePgn, repToPgn } from '../src/lib/pgn';
import { playSans } from '../src/lib/pos';
import { addLine, indexRep, repLines } from '../src/lib/repertoire';

const sp = (s: string) => s.split(' ');

describe('PGN', () => {
  const PGN = `[Event "Test"]
[White "?"]

1. e4 c5 {The Sicilian.} 2. Nf3 (2. c3 Nf6 3. e5 Nd5 $1) 2... d6 3. d4!? cxd4 4. Nxd4 Nf6 5. Nc3 a6 ; Najdorf
*

[Event "Second"]
1.d4 Nf6 2.c4 e6 (2...g6 3.Nc3 Bg7) 3.Nc3 Bb4 1-0`;

  it('parses games, variations, comments and annotations', () => {
    const games = parsePgn(PGN);
    expect(games).toHaveLength(2);
    expect(games[0].headers.Event).toBe('Test');
    expect(games[0].lines.map((l) => l.sans.join(' '))).toEqual(['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'e4 c5 c3 Nf6 e5 Nd5']);
    expect(games[0].lines[0].comments[1]).toBe('The Sicilian.');
    expect(games[0].lines[0].comments[9]).toBe('Najdorf');
    expect(games[1].lines.map((l) => l.sans.join(' ')).sort()).toEqual(['d4 Nf6 c4 e6 Nc3 Bb4', 'd4 Nf6 c4 g6 Nc3 Bg7']);
    expect(games[0].lines.every((l) => legalLine(l).ok)).toBe(true);
    expect(legalLine({ sans: sp('e4 e5 Ke3'), comments: [] }).ok).toBe(false);
  });

  it('round-trips a repertoire through PGN', () => {
    let rep = addLine([], 'b', sp('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6')).moves;
    rep = addLine(rep, 'b', sp('e4 c5 c3 Nf6 e5 Nd5')).moves;
    rep = addLine(rep, 'b', sp('d4 Nf6 c4 e6')).moves;
    const pgn = repToPgn(indexRep(rep, 'b'), 'b', (m) => (m.san === 'c5' ? 'Fights for d4.' : undefined), (a, b) => a.addedAt - b.addedAt || a.san.localeCompare(b.san));
    expect(pgn).toContain('[Event "Opening Recall repertoire: Black"]');
    expect(pgn).toContain('{Fights for d4.}');
    expect(pgn).not.toMatch(/\d\.\n/);
    const back = parsePgn(pgn)[0].lines.map((l) => l.sans.join(' ')).sort();
    expect(back).toEqual(repLines(rep, 'b').map((l) => l.map((m) => m.san).join(' ')).sort());
  });
});

describe('Play it out', () => {
  let rep = addLine([], 'b', sp('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6')).moves;
  rep = addLine(rep, 'b', sp('e4 c5 c3 Nf6')).moves;
  const idx = indexRep(rep, 'b');

  it('opens from your prepared replies or from library sidelines', () => {
    const afterE4c5 = playSans(sp('e4 c5'))[1].toKey;
    expect(['Nf3', 'c3']).toContain(botBookMove(afterE4c5, idx, LIB, () => 0.1)!.san);
    const lib = botBookMove(afterE4c5, idx, LIB, () => 0.99);
    expect(lib!.source).toBe('library');
    expect(LIB.nodes.get(afterE4c5)!.out.map((e) => e.san)).toContain(lib!.san);
  });

  it('reports where you deviated, where the opponent left your preparation and where book ended', () => {
    const dev = analyseGame(sp('e4 c5 Nf3 Nc6 d4'), 'b', idx, LIB);
    expect(dev.deviation).toEqual({ ply: 3, played: 'Nc6', expected: 'd6' });
    expect(dev.followed).toBe(1);
    const unprep = analyseGame(sp('e4 c5 Nc3 Nc6 g3'), 'b', idx, LIB);
    expect(unprep.unprepared).toEqual({ ply: 2, san: 'Nc3' });
    expect(unprep.prepEnd!.reason).toBe('unprepared');
    const out = analyseGame(sp('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 h4 h5 a4 a5'), 'b', idx, LIB);
    expect(out.followed).toBe(5);
    expect(out.prepEnd!.reason).toBe('line-end');
    expect(out.unprepared).toEqual({ ply: 10, san: 'h4' });
    expect(out.bookEndPly).toBe(10);
  });
});
