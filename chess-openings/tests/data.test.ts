import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { ENTRIES } from '../src/data/index';
import { buildTree, leavesUnder, lineage, parseMoveText, pathTo, TreeBuildError } from '../src/lib/tree';

const tree = buildTree(ENTRIES);

describe('opening data', () => {
  it('builds without errors and covers the required openings', () => {
    const names = tree.openings.map((o) => o.fullName.toLowerCase());
    const required = [
      'berlin', 'marshall', 'exchange variation', 'closed defence', 'open defence',
      'giuoco piano', 'evans gambit', 'two knights', 'fried liver', 'traxler',
      'najdorf', 'dragon', 'accelerated dragon', 'sveshnikov', 'taimanov', 'scheveningen', 'alapin', 'smith-morra', 'grand prix',
      'winawer', 'french defence: classical', 'french defence: tarrasch', 'french defence: advance', 'french defence: exchange',
      'caro-kann defence: advance', 'caro-kann defence: classical', 'panov',
      'scandinavian', 'pirc', 'modern defence', 'alekhine', 'scotch game', 'scotch gambit', 'petrov', 'philidor',
      'vienna game', 'vienna gambit', "king's gambit accepted", "king's gambit declined", 'danish', 'latvian', 'elephant',
      "queen's gambit accepted", "queen's gambit declined", 'slav defence', 'semi-slav', 'catalan',
      "king's indian defence", 'grünfeld', 'nimzo-indian', "queen's indian", 'bogo-indian', 'benoni', 'benko', 'budapest',
      'dutch defence: leningrad', 'stonewall', 'staunton', 'london', 'trompowsky', 'albin', 'blackmar-diemer',
      'english', 'réti', "king's indian attack", "bird's opening", "from's gambit", 'larsen',
    ];
    for (const r of required) expect(names.some((n) => n.includes(r)), r).toBe(true);
  });

  it('replays every line legally with chess.js', () => {
    for (const leaf of leavesUnder(tree.root)) {
      const chess = new Chess();
      for (const n of pathTo(leaf)) expect(chess.move(n.san).san).toBe(n.san);
      expect(chess.fen()).toBe(leaf.fen);
    }
  });

  it('tags gambits and lets sub-variations inherit the tag', () => {
    expect(tree.byId.get('kings-gambit')!.gambit).toBe(true);
    expect(tree.byId.get('kga')!.gambit).toBe(true); // inherited
    expect(tree.byId.get('qgd')!.gambit).toBe(false); // explicit override
    expect(tree.byId.get('najdorf')!.gambit).toBe(false);
  });

  it('names positions from general to specific', () => {
    const najdorf = tree.byId.get('najdorf')!.node;
    const chain = lineage(najdorf.children[0]).map((o) => o.id);
    expect(chain.slice(0, 2)).toEqual(['kings-pawn', 'sicilian']);
    expect(chain).toContain('najdorf');
  });
});

describe('tree builder', () => {
  it('parses move numbers and comments', () => {
    expect(parseMoveText('1. e4 {centre} e5 2.Nf3 Nc6 3...a6')).toEqual([
      { san: 'e4', comment: 'centre' },
      { san: 'e5' },
      { san: 'Nf3' },
      { san: 'Nc6' },
      { san: 'a6' },
    ]);
  });

  it('rejects illegal and non-canonical moves', () => {
    expect(() => buildTree([{ id: 'x', name: 'X', family: 'X', moves: 'e4 e5 Ke3' }])).toThrow(TreeBuildError);
    expect(() => buildTree([{ id: 'x', name: 'X', family: 'X', moves: 'e4 e5 Ngf3' }])).toThrow(/Nf3/);
  });

  it('rejects two names for one position', () => {
    expect(() => buildTree([{ id: 'a', name: 'A', family: 'A', moves: 'e4' }, { id: 'b', name: 'B', family: 'B', moves: '1.e4' }])).toThrow(/already named/);
  });
});
