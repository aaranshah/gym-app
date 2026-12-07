import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { LIB } from '../src/data/library';
import { ENTRIES } from '../src/data/index';
import { buildLibrary, edgeOf, LibraryError, nameAt } from '../src/lib/library';
import { playSans, posKey, START_KEY } from '../src/lib/pos';

describe('opening library', () => {
  it('replays every authored line legally with chess.js', () => {
    expect(LIB.lines.length).toBeGreaterThan(200);
    for (const line of LIB.lines) {
      const chess = new Chess();
      for (const san of line.sans) expect(() => chess.move(san), `${line.id}: ${san}`).not.toThrow();
      expect(posKey(chess.fen())).toBe(line.keys[line.keys.length - 1]);
    }
  });

  it('has every edge pointing at an existing position', () => {
    for (const node of LIB.nodes.values()) {
      for (const e of node.out) {
        expect(LIB.nodes.has(e.to)).toBe(true);
        const chess = new Chess(node.fen);
        expect(posKey((chess.move(e.san), chess.fen()))).toBe(e.to);
      }
    }
  });

  it('rejects an illegal move, a non-canonical SAN and a position named twice', () => {
    const base = { family: 'Test', summary: 'x'.repeat(40), ideas: ['a', 'b'] };
    expect(() => buildLibrary([{ ...base, id: 'a', name: 'A', moves: 'e4 e5 Ke3' }])).toThrow(LibraryError);
    expect(() => buildLibrary([{ ...base, id: 'a', name: 'A', moves: 'e4 e5 Ngf3' }])).toThrow(/should be written "Nf3"/);
    expect(() =>
      buildLibrary([
        { ...base, id: 'a', name: 'A', moves: 'd4 Nf6 c4 e6' },
        { ...base, id: 'b', name: 'B', moves: 'c4 e6 d4 Nf6' },
      ]),
    ).toThrow(/already named/);
  });

  it('merges transpositions into one position node', () => {
    const base = { family: 'Test', summary: 'x'.repeat(40), ideas: ['a', 'b'] };
    const lib = buildLibrary([
      { ...base, id: 'qg', name: 'Via d4', moves: 'd4 Nf6 c4 e6', lines: ['Nc3 Bb4'] },
      { ...base, id: 'eng', name: 'Via c4', moves: 'c4 e6 d4', lines: ['Nf6 Nc3 d5'] },
    ]);
    const viaD4 = playSans(['d4', 'Nf6', 'c4', 'e6']).at(-1)!.toKey;
    const viaC4 = playSans(['c4', 'e6', 'd4', 'Nf6']).at(-1)!.toKey;
    expect(viaD4).toBe(viaC4);
    const node = lib.nodes.get(viaD4)!;
    // One node, with the continuations of both move orders.
    expect(node.out.map((e) => e.san).sort()).toEqual(['Nc3']);
    expect(edgeOf(lib, node.key, 'Nc3')!.weight).toBeGreaterThan(0);
    expect(lib.nodes.get(edgeOf(lib, node.key, 'Nc3')!.to)!.out.map((e) => e.san).sort()).toEqual(['Bb4', 'd5']);
  });

  it('recognises the Caro-Kann smothered-mate trap reached with Nd2 instead of Nc3', () => {
    const keys = playSans(['e4', 'c6', 'd4', 'd5', 'Nd2', 'dxe4', 'Nxe4', 'Nd7', 'Qe2', 'Ngf6']).map((m) => m.toKey);
    expect(nameAt(LIB, [START_KEY, ...keys])?.id).toBe('caro-smothered-trap');
  });

  it('covers the openings in the brief', () => {
    const want = ['ruy-berlin', 'ruy-marshall', 'ruy-closed', 'ruy-open', 'ruy-exchange', 'giuoco-piano', 'giuoco-pianissimo', 'evans-gambit', 'two-knights', 'fried-liver', 'traxler',
      'najdorf', 'dragon', 'accelerated-dragon', 'sveshnikov', 'taimanov', 'scheveningen', 'kan', 'alapin', 'smith-morra', 'grand-prix',
      'french-winawer', 'french-classical', 'french-tarrasch', 'french-advance', 'french-exchange', 'caro-advance', 'caro-classical', 'caro-panov', 'caro-two-knights',
      'scandinavian', 'pirc', 'modern', 'alekhine', 'scotch', 'scotch-gambit', 'petrov', 'philidor', 'vienna', 'vienna-gambit', 'kga', 'kgd', 'falkbeer', 'danish-gambit',
      'latvian-gambit', 'elephant-gambit', 'englund-gambit', 'englund-trap', 'qgd', 'qga', 'slav', 'semi-slav', 'catalan', 'kings-indian', 'grunfeld', 'nimzo-indian',
      'queens-indian', 'bogo-indian', 'benoni', 'benko-gambit', 'budapest-gambit', 'dutch-leningrad', 'dutch-stonewall', 'staunton-gambit', 'london', 'jobava-london',
      'trompowsky', 'albin', 'blackmar-diemer', 'english', 'english-kings', 'reti', 'kia', 'bird', 'froms-gambit', 'larsen'];
    for (const id of want) expect(LIB.byId.has(id), id).toBe(true);
    expect(ENTRIES.length).toBe(LIB.openings.length);
  });

  it('tags gambits and traps', () => {
    expect(LIB.byId.get('smith-morra')!.tags).toContain('gambit');
    expect(LIB.byId.get('elephant-trap')!.tags).toContain('trap');
    expect(LIB.byId.get('najdorf')!.tags).toContain('main line');
    expect(LIB.byId.get('london')!.gambit).toBe(false);
  });
});
