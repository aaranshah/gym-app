import { playSans, START_KEY, type Color } from './pos';
import type { RepIndex } from './repertoire';
import type { RepMove } from './types';

/** PGN import (with variations and comments) and export of a repertoire. */

export interface PgnLine {
  sans: string[];
  comments: (string | undefined)[];
}
export interface PgnGame {
  headers: Record<string, string>;
  lines: PgnLine[];
}

interface Node {
  san?: string;
  comment?: string;
  children: Node[];
  parent?: Node;
}

const TOKEN = /\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{([^}]*)\}|;([^\n]*)|(\()|(\))|(\$\d+)|(1-0|0-1|1\/2-1\/2|\*)|(\d+\.(?:\.\.)?)|([^\s(){}[\];]+)/g;

export function parsePgn(text: string): PgnGame[] {
  const games: PgnGame[] = [];
  let game: { headers: Record<string, string>; root: Node } | null = null;
  let cur: Node | null = null;
  let stack: Node[] = [];
  let moved = false;
  const finish = () => {
    if (game && moved) games.push({ headers: game.headers, lines: linesOf(game.root) });
    game = null;
    moved = false;
  };
  const begin = () => {
    game = { headers: {}, root: { children: [] } };
    cur = game.root;
    stack = [];
  };
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    const [, hk, hv, brace, semi, open, close, nag, result, , word] = m;
    if (hk) {
      if (moved) finish();
      if (!game) begin();
      game!.headers[hk] = hv.replace(/\\(.)/g, '$1');
      continue;
    }
    if (!game) begin();
    if (brace !== undefined || semi !== undefined) {
      const c = (brace ?? semi).replace(/\s+/g, ' ').trim();
      if (c && cur && cur !== game!.root) cur.comment = cur.comment ? `${cur.comment} ${c}` : c;
      continue;
    }
    if (open) {
      stack.push(cur!);
      cur = cur!.parent ?? game!.root;
      continue;
    }
    if (close) {
      cur = stack.pop() ?? cur;
      continue;
    }
    if (nag) continue;
    if (result) {
      finish();
      continue;
    }
    if (word) {
      const san = word.replace(/[!?]+$/, '').replace(/^\d+\.+/, '');
      if (!san || /^\d+$/.test(san)) continue;
      const n: Node = { san, children: [], parent: cur! };
      cur!.children.push(n);
      cur = n;
      moved = true;
    }
  }
  finish();
  return games;
}

function linesOf(root: Node): PgnLine[] {
  const out: PgnLine[] = [];
  const walk = (n: Node, sans: string[], comments: (string | undefined)[]) => {
    if (!n.children.length) {
      if (sans.length) out.push({ sans, comments });
      return;
    }
    for (const c of n.children) walk(c, [...sans, c.san!], [...comments, c.comment]);
  };
  walk(root, [], []);
  return out;
}

/** Write one repertoire as a PGN game with variations. Ideas go in as comments. */
export function repToPgn(idx: RepIndex, color: Color, ideaOf: (m: RepMove) => string | undefined, order: (a: RepMove, b: RepMove) => number, date = new Date()): string {
  const seen = new Set<string>([START_KEY]);
  const kids = (key: string) => [...(idx.get(key) ?? [])].sort(order);
  const num = (ply: number, force: boolean) => (ply % 2 === 0 ? `${ply / 2 + 1}. ` : force ? `${Math.floor(ply / 2) + 1}... ` : '');
  const comment = (m: RepMove) => {
    const c = ideaOf(m);
    return c ? ` {${c.replace(/[{}]/g, '')}}` : '';
  };
  const seq = (key: string, ply: number, force: boolean): string => {
    const list = kids(key);
    if (!list.length) return '';
    const [main, ...alts] = list;
    let out = `${num(ply, force)}${main.san}${comment(main)}`;
    for (const alt of alts) {
      let v = `${num(ply, true)}${alt.san}${comment(alt)}`;
      if (!seen.has(alt.toKey)) {
        seen.add(alt.toKey);
        const rest = seq(alt.toKey, ply + 1, !!comment(alt));
        if (rest) v += ` ${rest}`;
      }
      out += ` (${v})`;
    }
    if (seen.has(main.toKey)) return out;
    seen.add(main.toKey);
    const rest = seq(main.toKey, ply + 1, alts.length > 0 || !!comment(main));
    return rest ? `${out} ${rest}` : out;
  };
  const d = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  const side = color === 'w' ? 'White' : 'Black';
  const headers = [`[Event "Opening Recall repertoire: ${side}"]`, '[Site "?"]', `[Date "${d}"]`, '[Round "-"]', `[White "${color === 'w' ? 'Me' : '?'}"]`, `[Black "${color === 'b' ? 'Me' : '?'}"]`, '[Result "*"]'];
  const body = seq(START_KEY, 0, false);
  // Wrap at about 80 characters, never inside a comment.
  const words: string[] = [];
  for (const w of `${body} *`.split(' ')) {
    const prev = words[words.length - 1];
    if (prev && /^\d+\.(\.\.)?$/.test(prev)) words[words.length - 1] = `${prev} ${w}`;
    else words.push(w);
  }
  const lines: string[] = [];
  let line = '';
  let inComment = 0;
  for (const w of words) {
    if (line && line.length + w.length + 1 > 80 && !inComment) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
    inComment += (w.match(/\{/g)?.length ?? 0) - (w.match(/\}/g)?.length ?? 0);
  }
  if (line) lines.push(line);
  return `${headers.join('\n')}\n\n${lines.join('\n')}\n`;
}

/** Check a parsed line is legal from the start position. */
export function legalLine(line: PgnLine): { ok: true; sans: string[] } | { ok: false; error: string } {
  try {
    return { ok: true, sans: playSans(line.sans).map((m) => m.san) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
