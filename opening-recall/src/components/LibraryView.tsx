import { useMemo, useState } from 'react';
import { LIB } from '../data/library';
import { ALL_TAGS, type Line, type Opening, type Tag } from '../lib/library';
import { colorName, formatMoves, type Color } from '../lib/pos';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "1.e4 c5 2.Nf3" → ["e4","c5","Nf3"] when the query looks like moves. */
function moveTokens(q: string): string[] | null {
  const toks = q.replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,]+/).filter(Boolean);
  if (!toks.length) return null;
  const san = /^([NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](=[NBRQ])?|O-O(-O)?)[+#]?$/;
  return toks.every((t) => san.test(t)) ? toks : null;
}

export function searchOpenings(query: string, side: 'all' | Color, tags: Set<Tag>): Opening[] {
  const q = fold(query.trim());
  const toks = moveTokens(query.trim());
  return LIB.openings.filter((o) => {
    if (side !== 'all' && o.side !== side) return false;
    for (const t of tags) if (!o.tags.includes(t)) return false;
    if (!q) return true;
    if (toks && toks.length <= o.path.length && toks.every((t, i) => o.path[i].replace(/[+#]/g, '') === t.replace(/[+#]/g, ''))) return true;
    return fold(o.fullName).includes(q) || (o.eco ?? '').toLowerCase() === q;
  });
}

const TAG_LABEL: Record<Tag, string> = { gambit: 'Gambits', trap: 'Traps', sharp: 'Sharp', positional: 'Positional', 'main line': 'Main lines', sideline: 'Sidelines' };

interface Props {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Rendered for each line of the selected opening (actions such as Add or Practise). */
  lineActions: (line: Line, opening: Opening) => React.ReactNode;
  /** Rendered above the lines (e.g. colour and depth pickers). */
  detailTools?: (opening: Opening) => React.ReactNode;
  lineBadge?: (line: Line) => React.ReactNode;
}

/** Search and browse the library: by name, ECO, moves, side and tags. */
export function LibraryBrowser({ selectedId, onSelect, lineActions, detailTools, lineBadge }: Props) {
  const [query, setQuery] = useState('');
  const [side, setSide] = useState<'all' | Color>('all');
  const [tags, setTags] = useState<Set<Tag>>(new Set());
  const results = useMemo(() => searchOpenings(query, side, tags), [query, side, tags]);
  const families = useMemo(() => {
    const m = new Map<string, Opening[]>();
    for (const o of results) {
      if (!m.has(o.family)) m.set(o.family, []);
      m.get(o.family)!.push(o);
    }
    for (const l of m.values()) l.sort((a, b) => a.path.length - b.path.length || b.popularity - a.popularity);
    return [...m.entries()].sort((a, b) => Math.max(...b[1].map((o) => o.popularity)) - Math.max(...a[1].map((o) => o.popularity)));
  }, [results]);
  const selected = selectedId ? LIB.byId.get(selectedId) : undefined;
  const toggle = (t: Tag) =>
    setTags((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });

  return (
    <div className={`browser${selected ? ' open' : ''}`}>
      <div className="browser-list">
        <input className="search" type="search" placeholder="Search: Najdorf, B90, 1.e4 c5 2.Nf3" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search openings" />
        <div className="chips" role="group" aria-label="Filters">
          <div className="segmented small" role="radiogroup" aria-label="Side">
            {(['all', 'w', 'b'] as const).map((v) => (
              <button key={v} role="radio" aria-checked={side === v} className={side === v ? 'on' : ''} onClick={() => setSide(v)}>
                {v === 'all' ? 'Both sides' : v === 'w' ? 'For White' : 'For Black'}
              </button>
            ))}
          </div>
          {ALL_TAGS.map((t) => (
            <button key={t} className={`chip${tags.has(t) ? ' on' : ''} chip-${t.replace(' ', '-')}`} aria-pressed={tags.has(t)} onClick={() => toggle(t)}>
              {TAG_LABEL[t]}
            </button>
          ))}
        </div>
        <p className="muted small">{results.length} of {LIB.openings.length} openings</p>
        {families.length === 0 && (
          <div className="empty">
            No openings match. <button className="link" onClick={() => { setQuery(''); setTags(new Set()); setSide('all'); }}>Clear search and filters</button>
          </div>
        )}
        {families.map(([family, list]) => (
          <section key={family} className="fam">
            <h3>{family}</h3>
            <ul>
              {list.map((o) => (
                <li key={o.id}>
                  <button className={`op${o.id === selectedId ? ' sel' : ''}`} onClick={() => onSelect(o.id === selectedId ? null : o.id)} aria-expanded={o.id === selectedId}>
                    <span className="op-name">
                      {o.name}
                      {o.gambit && <span className="badge gambit">Gambit</span>}
                      {o.trap && <span className="badge trap">Trap</span>}
                    </span>
                    <span className="op-moves">{formatMoves(o.path)}</span>
                    <span className="op-meta">
                      {o.eco && <span>{o.eco}</span>}
                      <span>{colorName(o.side)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {selected && (
        <div className="browser-detail" key={selected.id}>
          <div className="detail-head">
            <div>
              <div className="muted small">{selected.family}{selected.eco ? ` · ${selected.eco}` : ''}</div>
              <h2>{selected.name}</h2>
            </div>
            <button className="ghost" onClick={() => onSelect(null)} aria-label="Close">Close</button>
          </div>
          <div className="tag-row">
            {selected.tags.map((t) => (
              <span key={t} className={`badge ${t.replace(' ', '-')}`}>{t}</span>
            ))}
            <span className="muted small">Chosen by {colorName(selected.side)}</span>
          </div>
          <p className="op-path">{formatMoves(selected.path)}</p>
          <p>{selected.summary}</p>
          <ul className="ideas">
            {selected.ideas.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          {detailTools?.(selected)}
          <h3>Lines ({selected.lines.length})</h3>
          <ol className="lines">
            {selected.lines.map((l) => (
              <li key={l.id}>
                <div className="line-text">
                  {l.opening.id !== selected.id && <span className="line-name">{l.opening.name}</span>}
                  {lineBadge?.(l)}
                  <span className="line-moves">{formatMoves(l.sans)}</span>
                </div>
                <div className="line-actions">{lineActions(l, selected)}</div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
