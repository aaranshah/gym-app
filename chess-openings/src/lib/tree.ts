import { Chess } from 'chess.js';

/**
 * Authoring format for an opening (see src/data/openings/*.json and README.md).
 *
 * `moves` is the full move sequence from the start position to the named position.
 * Each entry in `lines` is a continuation played *from* that named position.
 * Both use SAN; move numbers are optional and `{text}` after a move is a comment
 * that the app shows when that move is played.
 */
export interface OpeningEntry {
  id: string;
  name: string;
  family: string;
  eco?: string;
  moves: string;
  /** Rough popularity 1–10. Used to weight the bot towards common lines. Default 3. */
  popularity?: number;
  /** Gambit tag. Inherited from the nearest named ancestor unless set explicitly. */
  gambit?: boolean;
  /** Which side "chooses" this opening. Defaults to the side that made the last move of `moves`. */
  side?: 'w' | 'b';
  summary?: string;
  ideas?: string[];
  lines?: (string | { moves: string; weight?: number })[];
}

export type Color = 'w' | 'b';

export interface Opening {
  id: string;
  name: string;
  family: string;
  fullName: string;
  eco?: string;
  side: Color;
  gambit: boolean;
  popularity: number;
  summary: string;
  ideas: string[];
  node: TreeNode;
  /** SAN moves leading to the named position. */
  path: string[];
  /** Number of distinct lines (leaves) below the named position. */
  lineCount: number;
}

export interface TreeNode {
  /** Stable id: the SAN path from the start, space-separated ("" for the root). */
  id: string;
  san: string;
  from: string;
  to: string;
  ply: number;
  /** FEN after this move. */
  fen: string;
  parent: TreeNode | null;
  children: TreeNode[];
  weight: number;
  comment?: string;
  opening?: Opening;
  leafCount: number;
}

export interface ParsedMove {
  san: string;
  comment?: string;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Parse "1. e4 {comment} e5 2.Nf3" into SAN moves with attached comments. */
export function parseMoveText(text: string): ParsedMove[] {
  const out: ParsedMove[] = [];
  const re = /\{([^}]*)\}|([^\s{}]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      const last = out[out.length - 1];
      if (!last) throw new Error(`Comment before any move: {${m[1]}}`);
      last.comment = last.comment ? `${last.comment} ${m[1].trim()}` : m[1].trim();
      continue;
    }
    let tok = m[2];
    tok = tok.replace(/^\d+\.(\.\.)?/, '');
    if (!tok) continue;
    if (/^\d+\.+$/.test(tok)) continue;
    out.push({ san: tok });
  }
  return out;
}

export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function fullOpeningName(name: string, family: string): string {
  return name === family ? family : `${family}: ${name}`;
}

export interface OpeningTree {
  root: TreeNode;
  openings: Opening[];
  byId: Map<string, Opening>;
  nodes: Map<string, TreeNode>;
  byPosition: Map<string, TreeNode>;
}

export class TreeBuildError extends Error {}

function makeRoot(): TreeNode {
  return { id: '', san: '', from: '', to: '', ply: 0, fen: START_FEN, parent: null, children: [], weight: 0, leafCount: 0 };
}

/**
 * Build the opening tree. Every move is replayed with chess.js, so an illegal
 * move anywhere in the data throws a TreeBuildError naming the entry and move.
 */
export function buildTree(entries: OpeningEntry[]): OpeningTree {
  const root = makeRoot();
  const nodes = new Map<string, TreeNode>([['', root]]);
  const chess = new Chess();

  const insert = (start: TreeNode, moves: ParsedMove[], weight: number, where: string): TreeNode => {
    chess.load(start.fen);
    let node = start;
    node.weight += weight;
    moves.forEach((pm, i) => {
      let mv;
      try {
        mv = chess.move(pm.san);
      } catch {
        mv = null;
      }
      if (!mv) {
        throw new TreeBuildError(`${where}: illegal move "${pm.san}" (move ${i + 1} of the sequence) in position ${node.fen}`);
      }
      if (mv.san.replace(/[+#]/g, '') !== pm.san.replace(/[+#!?]/g, '')) {
        throw new TreeBuildError(`${where}: "${pm.san}" should be written "${mv.san}"`);
      }
      if (mv.san !== pm.san.replace(/[!?]/g, '')) {
        throw new TreeBuildError(`${where}: "${pm.san}" should be written "${mv.san}" (check/mate marker)`);
      }
      let child = node.children.find((c) => c.san === mv.san);
      if (!child) {
        const id = node.id ? `${node.id} ${mv.san}` : mv.san;
        child = {
          id,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          ply: node.ply + 1,
          fen: chess.fen(),
          parent: node,
          children: [],
          weight: 0,
          leafCount: 0,
        };
        node.children.push(child);
        nodes.set(id, child);
      }
      if (pm.comment && !child.comment) child.comment = pm.comment;
      child.weight += weight;
      node = child;
    });
    return node;
  };

  const openings: Opening[] = [];
  const byId = new Map<string, Opening>();
  const pending: { entry: OpeningEntry; node: TreeNode }[] = [];

  for (const entry of entries) {
    if (byId.has(entry.id)) throw new TreeBuildError(`Duplicate opening id "${entry.id}"`);
    const popularity = entry.popularity ?? 3;
    const lines = (entry.lines ?? []).map((l) => (typeof l === 'string' ? { moves: l, weight: 1 } : { moves: l.moves, weight: l.weight ?? 1 }));
    let parsed: ParsedMove[];
    try {
      parsed = parseMoveText(entry.moves);
    } catch (e) {
      throw new TreeBuildError(`${entry.id}: ${(e as Error).message}`);
    }
    const node = insert(root, parsed, lines.length ? 0 : popularity, entry.id);
    if (node.opening) throw new TreeBuildError(`${entry.id}: position already named by "${node.opening.id}"`);
    const totalLineWeight = lines.reduce((s, l) => s + l.weight, 0);
    lines.forEach((l, i) => {
      let lm: ParsedMove[];
      try {
        lm = parseMoveText(l.moves);
      } catch (e) {
        throw new TreeBuildError(`${entry.id} line ${i + 1}: ${(e as Error).message}`);
      }
      if (!lm.length) throw new TreeBuildError(`${entry.id} line ${i + 1}: empty line`);
      // Line weights are shared out of the entry's popularity, and must also flow up the path.
      const w = (popularity * l.weight) / totalLineWeight;
      let p: TreeNode | null = node;
      while (p) {
        p.weight += w;
        p = p.parent;
      }
      node.weight -= w; // insert() adds it again
      insert(node, lm, w, `${entry.id} line ${i + 1}`);
    });
    const ply = node.ply;
    const opening: Opening = {
      id: entry.id,
      name: entry.name,
      family: entry.family,
      fullName: fullOpeningName(entry.name, entry.family),
      eco: entry.eco,
      side: entry.side ?? (ply % 2 === 1 ? 'w' : 'b'),
      gambit: false,
      popularity,
      summary: entry.summary ?? '',
      ideas: entry.ideas ?? [],
      node,
      path: node.id ? node.id.split(' ') : [],
      lineCount: 0,
    };
    node.opening = opening;
    openings.push(opening);
    byId.set(entry.id, opening);
    pending.push({ entry, node });
  }

  // Root weight is not meaningful for path-only entries; normalise by recomputing from leaves isn't needed.
  const countLeaves = (n: TreeNode): number => {
    n.leafCount = n.children.length ? n.children.reduce((s, c) => s + countLeaves(c), 0) : 1;
    return n.leafCount;
  };
  countLeaves(root);

  // Gambit inheritance: explicit flag wins, otherwise copy from the nearest named ancestor.
  const sorted = [...pending].sort((a, b) => a.node.ply - b.node.ply);
  for (const { entry, node } of sorted) {
    const o = node.opening!;
    o.lineCount = node.leafCount;
    if (entry.gambit !== undefined) o.gambit = entry.gambit;
    else {
      const anc = namedAncestor(node.parent);
      o.gambit = anc ? anc.gambit : false;
    }
  }

  const byPosition = new Map<string, TreeNode>();
  const walk = (n: TreeNode) => {
    const k = positionKey(n.fen);
    const prev = byPosition.get(k);
    if (!prev || (!prev.opening && n.opening)) byPosition.set(k, n);
    n.children.forEach(walk);
  };
  walk(root);

  return { root, openings, byId, nodes, byPosition };
}

/** Nearest named opening at or above this node. */
export function namedAncestor(node: TreeNode | null): Opening | null {
  let n = node;
  while (n) {
    if (n.opening) return n.opening;
    n = n.parent;
  }
  return null;
}

/** Named openings from the most general to the most specific along this node's path. */
export function lineage(node: TreeNode | null): Opening[] {
  const out: Opening[] = [];
  let n = node;
  while (n) {
    if (n.opening) out.unshift(n.opening);
    n = n.parent;
  }
  return out;
}

export function pathTo(node: TreeNode): TreeNode[] {
  const out: TreeNode[] = [];
  let n: TreeNode | null = node;
  while (n && n.parent) {
    out.unshift(n);
    n = n.parent;
  }
  return out;
}

export function isAncestor(a: TreeNode, b: TreeNode): boolean {
  let n: TreeNode | null = b;
  while (n) {
    if (n === a) return true;
    n = n.parent;
  }
  return false;
}

export function leavesUnder(node: TreeNode): TreeNode[] {
  if (!node.children.length) return [node];
  return node.children.flatMap(leavesUnder);
}

/** Side to move at a node. */
export function sideToMove(node: TreeNode): Color {
  return node.ply % 2 === 0 ? 'w' : 'b';
}

/** Format a list of nodes as numbered move text, e.g. "1. e4 c5 2. Nf3". */
export function formatMoves(sans: string[], startPly = 0): string {
  const parts: string[] = [];
  sans.forEach((san, i) => {
    const ply = startPly + i;
    if (ply % 2 === 0) parts.push(`${ply / 2 + 1}.`);
    else if (i === 0) parts.push(`${Math.floor(ply / 2) + 1}...`);
    parts.push(san);
  });
  return parts.join(' ');
}
