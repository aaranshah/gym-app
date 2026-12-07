import { Chess } from 'chess.js';
import { fullName, posKey, START_FEN, START_KEY, turnOf, type Color } from './pos';

/**
 * Opening library: a move graph keyed by POSITION, not by move sequence.
 *
 * Every authored line is replayed with chess.js. Each position becomes one node, so
 * transpositions (the same position reached by different move orders) merge into a
 * single node automatically, and anything attached to a position (its name, the
 * user's card for it) applies however the position was reached.
 */

export type Tag = 'gambit' | 'trap' | 'sharp' | 'positional' | 'main line' | 'sideline';
export const ALL_TAGS: Tag[] = ['gambit', 'trap', 'sharp', 'positional', 'main line', 'sideline'];

/** Authoring format (src/data/openings/*.json, documented in README.md). */
export interface Entry {
  id: string;
  name: string;
  family: string;
  eco?: string;
  /** SAN from the start position to the named position. `{text}` after a move is its idea. */
  moves: string;
  /** 1–10, how often it is played. Weights the bot's choices. Default 3. */
  popularity?: number;
  /** Inherited from the nearest named position before this one unless set. */
  gambit?: boolean;
  tags?: Tag[];
  /** The side that chooses this opening. Defaults to the side that made the last move. */
  side?: Color;
  summary?: string;
  ideas?: string[];
  /** Continuations played FROM the named position. */
  lines?: (string | { moves: string; weight?: number })[];
}

export interface Edge {
  from: string;
  to: string;
  san: string;
  uci: string;
  /** Popularity weight: the sum of the weights of the lines through this move. */
  weight: number;
  /** One-line explanation of why the move is played. */
  idea?: string;
}

export interface PosNode {
  key: string;
  fen: string;
  /** Shortest distance from the start position, in plies. */
  ply: number;
  out: Edge[];
  /** The opening named at exactly this position, if any. */
  opening?: Opening;
}

export interface Opening {
  id: string;
  name: string;
  family: string;
  fullName: string;
  eco?: string;
  side: Color;
  gambit: boolean;
  trap: boolean;
  tags: Tag[];
  popularity: number;
  summary: string;
  ideas: string[];
  /** SAN from the start to the named position. */
  path: string[];
  key: string;
  /** Authored lines that pass through this position, most popular first. */
  lines: Line[];
}

export interface Line {
  id: string;
  sans: string[];
  /** keys[0] is the start position; keys[i] is the position after sans[i-1]. */
  keys: string[];
  weight: number;
  /** Deepest named opening along the line. */
  opening: Opening;
}

export interface Library {
  nodes: Map<string, PosNode>;
  openings: Opening[];
  byId: Map<string, Opening>;
  lines: Line[];
}

export class LibraryError extends Error {}

export interface ParsedMove {
  san: string;
  comment?: string;
}

/** Parse "1. e4 {comment} e5 2.Nf3" into SAN moves with their comments. */
export function parseMoveText(text: string): ParsedMove[] {
  const out: ParsedMove[] = [];
  const re = /\{([^}]*)\}|([^\s{}]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      const last = out[out.length - 1];
      if (!last) throw new LibraryError(`Comment before any move: {${m[1]}}`);
      last.comment = last.comment ? `${last.comment} ${m[1].trim()}` : m[1].trim();
      continue;
    }
    const tok = m[2].replace(/^\d+\.(\.\.)?/, '');
    if (!tok || /^\d+\.+$/.test(tok)) continue;
    out.push({ san: tok });
  }
  return out;
}

export function edgeOf(lib: Library, fromKey: string, san: string): Edge | undefined {
  return lib.nodes.get(fromKey)?.out.find((e) => e.san === san);
}

/** The deepest named opening among a sequence of position keys (e.g. a game so far). */
export function nameAt(lib: Library, keys: string[]): Opening | undefined {
  for (let i = keys.length - 1; i >= 0; i--) {
    const o = lib.nodes.get(keys[i])?.opening;
    if (o) return o;
  }
  return undefined;
}

export function buildLibrary(entries: Entry[], styleTags: [string, Tag[]][] = []): Library {
  const nodes = new Map<string, PosNode>();
  nodes.set(START_KEY, { key: START_KEY, fen: START_FEN, ply: 0, out: [] });
  const openings: Opening[] = [];
  const byId = new Map<string, Opening>();
  const rawLines: { id: string; sans: string[]; keys: string[]; weight: number }[] = [];
  const chess = new Chess();

  /** Replay moves from the start, adding nodes and edges. Returns the SANs and keys. */
  const walk = (moves: ParsedMove[], where: string) => {
    chess.load(START_FEN);
    const keys = [START_KEY];
    const sans: string[] = [];
    const edges: Edge[] = [];
    for (const [i, pm] of moves.entries()) {
      const before = posKey(chess.fen());
      let mv;
      try {
        mv = chess.move(pm.san);
      } catch {
        throw new LibraryError(`${where}: illegal move "${pm.san}" (move ${i + 1}) in ${chess.fen()}`);
      }
      if (mv.san.replace(/[+#]/g, '') !== pm.san.replace(/[+#!?]/g, '')) {
        throw new LibraryError(`${where}: "${pm.san}" should be written "${mv.san}"`);
      }
      const fen = chess.fen();
      const key = posKey(fen);
      let node = nodes.get(key);
      if (!node) {
        node = { key, fen, ply: i + 1, out: [] };
        nodes.set(key, node);
      } else node.ply = Math.min(node.ply, i + 1);
      const from = nodes.get(before)!;
      let edge = from.out.find((e) => e.san === mv.san);
      if (!edge) {
        edge = { from: before, to: key, san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), weight: 0 };
        from.out.push(edge);
      }
      if (pm.comment && !edge.idea) edge.idea = pm.comment;
      edges.push(edge);
      sans.push(mv.san);
      keys.push(key);
    }
    return { sans, keys, edges };
  };

  const seenIds = new Set<string>();
  const named = new Map<string, Entry>();
  for (const e of entries) {
    if (seenIds.has(e.id)) throw new LibraryError(`Duplicate opening id "${e.id}"`);
    seenIds.add(e.id);
    const head = parseMoveText(e.moves);
    if (!head.length) throw new LibraryError(`${e.id}: no moves`);
    const { sans, keys } = walk(head, e.id);
    const key = keys[keys.length - 1];
    const clash = named.get(key);
    if (clash) throw new LibraryError(`${e.id}: this position is already named by "${clash.id}"`);
    named.set(key, e);

    const popularity = e.popularity ?? 3;
    const opening: Opening = {
      id: e.id,
      name: e.name,
      family: e.family,
      fullName: fullName(e.name, e.family),
      eco: e.eco,
      side: e.side ?? (sans.length % 2 === 1 ? 'w' : 'b'),
      gambit: e.gambit ?? false,
      trap: false,
      tags: [],
      popularity,
      summary: e.summary ?? '',
      ideas: e.ideas ?? [],
      path: sans,
      key,
      lines: [],
    };
    openings.push(opening);
    byId.set(e.id, opening);
    nodes.get(key)!.opening = opening;

    const lines = (e.lines ?? []).map((l) => (typeof l === 'string' ? { moves: l, weight: 1 } : { moves: l.moves, weight: l.weight ?? 1 }));
    const total = lines.reduce((s, l) => s + l.weight, 0);
    if (!lines.length) rawLines.push({ id: `${e.id}#0`, sans, keys, weight: popularity });
    lines.forEach((l, i) => {
      const walked = walk([...head, ...parseMoveText(l.moves)], `${e.id} line ${i + 1}`);
      rawLines.push({ id: `${e.id}#${i + 1}`, sans: walked.sans, keys: walked.keys, weight: (popularity * l.weight) / total });
    });
  }

  // Merge identical lines and drop lines that are a strict prefix of another line.
  const bySig = new Map<string, (typeof rawLines)[number]>();
  for (const l of rawLines) {
    const sig = l.sans.join(' ');
    const prev = bySig.get(sig);
    if (prev) prev.weight += l.weight;
    else bySig.set(sig, { ...l });
  }
  const sigs = [...bySig.keys()];
  const merged = [...bySig.values()].filter((l) => {
    const sig = l.sans.join(' ') + ' ';
    return !sigs.some((s) => s.length > sig.length && s.startsWith(sig));
  });

  // Gambit flags: inherit from the nearest named position before this one.
  const byDepth = [...openings].sort((a, b) => a.path.length - b.path.length);
  for (const o of byDepth) {
    const entry = named.get(o.key)!;
    if (entry.gambit !== undefined) continue;
    const keys = walk(parseMoveText(entry.moves), o.id).keys;
    for (let i = keys.length - 2; i >= 0; i--) {
      const parent = nodes.get(keys[i])?.opening;
      if (parent) {
        o.gambit = parent.gambit;
        break;
      }
    }
  }
  for (const o of openings) {
    const entry = named.get(o.key)!;
    const tags = new Set<Tag>(entry.tags ?? []);
    if (!entry.tags?.some((t) => t === 'sharp' || t === 'positional')) {
      for (const [prefix, t] of styleTags) if (o.id.startsWith(prefix)) t.forEach((x) => tags.add(x));
    }
    if (o.gambit) tags.add('gambit');
    if (o.popularity >= 6) tags.add('main line');
    if (o.popularity <= 2 && !tags.has('trap')) tags.add('sideline');
    o.tags = ALL_TAGS.filter((t) => tags.has(t));
    o.trap = tags.has('trap');
  }

  // Edge weights from line weights, then the final line objects.
  const lines: Line[] = merged.map((l) => {
    for (let i = 0; i < l.sans.length; i++) {
      const edge = nodes.get(l.keys[i])!.out.find((e) => e.san === l.sans[i])!;
      edge.weight += l.weight;
    }
    let opening: Opening | undefined;
    for (const k of l.keys) opening = nodes.get(k)?.opening ?? opening;
    return { id: l.id, sans: l.sans, keys: l.keys, weight: l.weight, opening: opening! };
  });
  // Moves only reached as the head of a named entry (with lines elsewhere) keep a small weight.
  for (const n of nodes.values()) for (const e of n.out) if (e.weight === 0) e.weight = 0.5;
  for (const n of nodes.values()) n.out.sort((a, b) => b.weight - a.weight);

  for (const o of openings) {
    o.lines = lines.filter((l) => l.keys.includes(o.key)).sort((a, b) => b.weight - a.weight);
  }
  return { nodes, openings, byId, lines };
}

/** Side to move at a library position. */
export const nodeTurn = (n: PosNode) => turnOf(n.key);
