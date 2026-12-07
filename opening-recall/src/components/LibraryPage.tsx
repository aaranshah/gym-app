import { useState } from 'react';
import { LIB } from '../data/library';
import { addLine } from '../lib/actions';
import type { Line } from '../lib/library';
import { colorName, moveNumber, type Color } from '../lib/pos';
import { isUserMove, lineStatus, truncateLine, type AddResult } from '../lib/repertoire';
import { useSettings, useStore } from '../lib/store';
import { LibraryBrowser } from './LibraryView';

interface Flash {
  kind: 'ok' | 'warn';
  text: string;
  replace?: () => void;
}

const DEPTHS = [
  [4, 'First 4 of my moves'],
  [8, 'First 8 of my moves'],
  [12, 'First 12 of my moves'],
  [0, 'Full line'],
] as const;

/** Browse the library and add lines to your White or Black repertoire. */
export function LibraryPage({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const rep = useStore((s) => s.rep);
  const settings = useSettings();
  const [color, setColor] = useState<Color>(() => (selectedId ? LIB.byId.get(selectedId)?.side ?? 'w' : 'w'));
  const [depth, setDepth] = useState<number>(settings.defaultDepth);
  const [flash, setFlash] = useState<Flash | null>(null);

  const select = (id: string | null) => {
    onSelect(id);
    setFlash(null);
    if (id) setColor(LIB.byId.get(id)!.side);
  };

  const describe = (res: AddResult) => {
    const cards = res.added.filter(isUserMove).length;
    return `Added ${res.added.length} ${res.added.length === 1 ? 'move' : 'moves'} to your ${colorName(color)} repertoire (${cards} new ${cards === 1 ? 'card' : 'cards'} to learn).`;
  };

  const add = (line: Line, replace = false) => {
    const sans = truncateLine(line.sans, color, depth);
    const res = addLine(color, sans, { replace });
    if (res.conflicts.length && !replace) {
      const c = res.conflicts[0];
      setFlash({
        kind: 'warn',
        text: `This line plays ${moveNumber(c.ply)} ${c.proposed}, but your repertoire plays ${c.existing} in that position. You play one move per position.`,
        replace: () => add(line, true),
      });
      return;
    }
    const removed = res.removed.length ? ` Replaced ${res.removed.length} ${res.removed.length === 1 ? 'move' : 'moves'}.` : '';
    setFlash({ kind: 'ok', text: res.added.length ? describe(res) + removed : 'Already in your repertoire.' });
  };

  const addAll = (lines: Line[]) => {
    let added = 0;
    let skipped = 0;
    for (const l of lines) {
      const res = addLine(color, truncateLine(l.sans, color, depth));
      if (res.conflicts.length) skipped++;
      else added += res.added.length;
    }
    setFlash({
      kind: skipped ? 'warn' : 'ok',
      text: `Added ${added} moves.${skipped ? ` Skipped ${skipped} ${skipped === 1 ? 'line' : 'lines'} that ask for a different move than one you already play.` : ''}`,
    });
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Library</h1>
        <p className="lede">{LIB.openings.length} openings and {LIB.lines.length} lines, every move checked with chess.js. Pick lines for your repertoire: one move of your own per position, and as many opponent replies as you want to prepare for.</p>
      </header>
      <LibraryBrowser
        selectedId={selectedId}
        onSelect={select}
        detailTools={(o) => (
          <div className="tools">
            <label>
              Add to
              <span className="segmented small" role="radiogroup" aria-label="Repertoire colour">
                {(['w', 'b'] as Color[]).map((c) => (
                  <button key={c} role="radio" aria-checked={color === c} className={color === c ? 'on' : ''} onClick={() => { setColor(c); setFlash(null); }}>
                    {colorName(c)}
                  </button>
                ))}
              </span>
            </label>
            <label>
              Depth
              <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                {DEPTHS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <button onClick={() => addAll(o.lines)}>Add all {o.lines.length} lines</button>
            {color !== o.side && <p className="muted small full">You're adding this as {colorName(color)}: your cards will be {colorName(color)}'s moves, and {colorName(o.side)}'s choices become replies you prepare for.</p>}
            {flash && (
              <div className={`flash ${flash.kind} full`} role="status">
                {flash.text}
                {flash.replace && (
                  <button className="link" onClick={flash.replace}>Use this line's move instead</button>
                )}
              </div>
            )}
          </div>
        )}
        lineBadge={(l) => {
          const st = lineStatus(rep, color, truncateLine(l.sans, color, depth));
          return st === 'in' ? <span className="in-rep">In repertoire</span> : st === 'conflict' ? <span className="conflict">Different move</span> : st === 'partial' ? <span className="muted small">Partly in</span> : null;
        }}
        lineActions={(l) => {
          const st = lineStatus(rep, color, truncateLine(l.sans, color, depth));
          return (
            <button onClick={() => add(l)} disabled={st === 'in'} className={st === 'in' ? '' : 'primary'}>
              {st === 'in' ? 'Added' : 'Add'}
            </button>
          );
        }}
      />
    </div>
  );
}
