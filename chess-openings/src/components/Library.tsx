import { useMemo, useState } from 'react';
import { LIBRARY } from '../lib/library';
import { formatMoves, type Color, type Opening } from '../lib/tree';
import type { Mode } from '../lib/trainer';
import { accuracy, type Progress, type Settings } from '../lib/progress';

type ColourFilter = 'all' | 'w' | 'b';
type GambitFilter = 'all' | 'gambit' | 'solid';

interface Props {
  progress: Progress;
  dueCount: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onStart: (opening: Opening, color: Color | 'random', mode: Mode) => void;
  onRandom: () => void;
  onReview: () => void;
  sort: Settings['librarySort'];
  onSort: (sort: Settings['librarySort']) => void;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Turn "1.e4 c5 2.Nf3" into ["e4","c5","Nf3"] if it looks like moves. */
function moveTokens(q: string): string[] | null {
  const toks = q
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);
  if (!toks.length) return null;
  const san = /^([NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](=[NBRQ])?|O-O(-O)?)[+#]?$/;
  return toks.every((t) => san.test(t)) ? toks : null;
}

function sectionOf(o: Opening): string {
  const first = o.path[0];
  if (first === 'e4') return '1.e4';
  if (first === 'd4') return '1.d4';
  return 'Flank openings';
}

const SECTION_NOTES: Record<string, string> = {
  '1.e4': 'Open and semi-open games after the king’s pawn.',
  '1.d4': 'Closed games and the Indian defences after the queen’s pawn.',
  'Flank openings': 'White fights for the centre from the wings: c4, Nf3, f4 and b3.',
};

export function Library({ progress, dueCount, selectedId, onSelect, onStart, onRandom, onReview, sort, onSort }: Props) {
  const [query, setQuery] = useState('');
  const [colour, setColour] = useState<ColourFilter>('all');
  const [gambit, setGambit] = useState<GambitFilter>('all');

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    const toks = moveTokens(query.trim());
    return LIBRARY.openings.filter((o) => {
      if (colour !== 'all' && o.side !== colour) return false;
      if (gambit === 'gambit' && !o.gambit) return false;
      if (gambit === 'solid' && o.gambit) return false;
      if (!q) return true;
      if (toks && toks.length <= o.path.length && toks.every((t, i) => o.path[i].replace(/[+#]/g, '') === t.replace(/[+#]/g, ''))) return true;
      return fold(o.fullName).includes(q) || (o.eco ?? '').toLowerCase() === q;
    });
  }, [query, colour, gambit]);

  const sections = useMemo(() => {
    const out = new Map<string, Map<string, Opening[]>>();
    for (const name of ['1.e4', '1.d4', 'Flank openings']) out.set(name, new Map());
    for (const o of filtered) {
      const fam = out.get(sectionOf(o))!;
      if (!fam.has(o.family)) fam.set(o.family, []);
      fam.get(o.family)!.push(o);
    }
    for (const fams of out.values()) for (const list of fams.values()) list.sort((a, b) => a.node.ply - b.node.ply || b.popularity - a.popularity);
    return out;
  }, [filtered]);

  // Most played first; among equals, the earlier (broader) position first.
  const ranked = useMemo(
    () => [...filtered].sort((a, b) => b.popularity - a.popularity || a.node.ply - b.node.ply || a.fullName.localeCompare(b.fullName)),
    [filtered],
  );

  const row = (o: Opening, rank?: number) => {
    const acc = accuracy(progress.openings[o.id]);
    return (
      <li key={o.id}>
        <button className={`op-row${selectedId === o.id ? ' sel' : ''}${rank ? ' ranked' : ''}`} onClick={() => onSelect(selectedId === o.id ? null : o.id)} aria-expanded={selectedId === o.id}>
          {rank && <span className="op-rank" aria-label={`Rank ${rank}`}>{rank}</span>}
          <span className="op-name">
            {rank && o.name !== o.family ? <><span className="op-family">{o.family}:</span> {o.name}</> : o.name}
            {o.gambit && <span className="tag gambit">Gambit</span>}
          </span>
          <span className="op-moves">{formatMoves(o.path)}</span>
          <span className="op-meta">
            {rank && <span className="pop" title="How often it is played, out of 10">{'●'.repeat(Math.ceil(o.popularity / 2))}<span className="pop-off">{'●'.repeat(5 - Math.ceil(o.popularity / 2))}</span></span>}
            {o.eco && <span>{o.eco}</span>}
            <span>{o.lineCount} {o.lineCount === 1 ? 'line' : 'lines'}</span>
            {acc !== null && <span className="acc" title="Your accuracy">{Math.round(acc * 100)}%</span>}
          </span>
        </button>
      </li>
    );
  };

  const selected = selectedId ? LIBRARY.byId.get(selectedId) ?? null : null;

  return (
    <div className={`library${selected ? ' has-detail' : ''}`}>
      <div className="library-main">
        <div className="library-intro">
          <h1>Choose an opening</h1>
          <p>Pick a line, choose a colour, and play your side while the bot answers from opening theory.</p>
          <div className="row wrap">
            <button className="primary" onClick={onRandom}>Surprise me</button>
            <button onClick={onReview} disabled={dueCount === 0}>
              {dueCount ? `Review ${dueCount} ${dueCount === 1 ? 'position' : 'positions'}` : 'Nothing to review'}
            </button>
          </div>
        </div>

        <div className="filters">
          <input
            type="search"
            className="search"
            placeholder="Search by name, ECO or moves (e.g. Najdorf, B90, 1.e4 c5)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search openings"
          />
          <div className="filter-row">
            <div className="segmented" role="radiogroup" aria-label="Colour">
              {([
                ['all', 'Both sides'],
                ['w', 'White openings'],
                ['b', 'Black defences'],
              ] as [ColourFilter, string][]).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={colour === v} className={colour === v ? 'on' : ''} onClick={() => setColour(v)}>{l}</button>
              ))}
            </div>
            <div className="segmented" role="radiogroup" aria-label="Gambits">
              {([
                ['all', 'All'],
                ['gambit', 'Gambits only'],
                ['solid', 'No gambits'],
              ] as [GambitFilter, string][]).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={gambit === v} className={gambit === v ? 'on' : ''} onClick={() => setGambit(v)}>{l}</button>
              ))}
            </div>
            <div className="segmented" role="radiogroup" aria-label="Sort">
              {([
                ['family', 'By family'],
                ['popular', 'Most played'],
              ] as [Settings['librarySort'], string][]).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={sort === v} className={sort === v ? 'on' : ''} onClick={() => onSort(v)}>{l}</button>
              ))}
            </div>
          </div>
          <p className="muted small">
            {filtered.length} of {LIBRARY.openings.length} openings
            {sort === 'popular' && ', most played first (an approximate rating of how often each is seen in club and master games)'}
          </p>
        </div>

        {filtered.length === 0 && (
          <div className="empty">
            <p>No openings match. Try a shorter search, or clear the filters.</p>
            <button onClick={() => { setQuery(''); setColour('all'); setGambit('all'); }}>Clear search and filters</button>
          </div>
        )}

        {sort === 'popular' && ranked.length > 0 && (
          <section className="lib-section">
            <ol className="ranked-list">{ranked.map((o, i) => row(o, i + 1))}</ol>
          </section>
        )}

        {sort === 'family' &&
          [...sections.entries()].map(([section, fams]) =>
            fams.size === 0 ? null : (
              <section key={section} className="lib-section">
                <header className="lib-section-head">
                  <h2>{section}</h2>
                  <p>{SECTION_NOTES[section]}</p>
                </header>
                {[...fams.entries()].map(([family, list]) => (
                  <div key={family} className="family">
                    <h3>{family}</h3>
                    <ul>{list.map((o) => row(o))}</ul>
                  </div>
                ))}
              </section>
            ),
          )}
      </div>
      {selected && <Detail key={selected.id} opening={selected} progress={progress} onClose={() => onSelect(null)} onStart={onStart} />}
    </div>
  );
}

function Detail({ opening, progress, onClose, onStart }: { opening: Opening; progress: Progress; onClose: () => void; onStart: Props['onStart'] }) {
  const [color, setColor] = useState<Color | 'random'>(opening.side);
  const [mode, setMode] = useState<Mode>(progress.openings[opening.id] ? 'drill' : 'learn');
  const stats = progress.openings[opening.id];
  const acc = accuracy(stats);
  return (
    <aside className="detail" aria-label={opening.fullName}>
      <button className="close" onClick={onClose} aria-label="Close">×</button>
      <p className="detail-family">{opening.family}{opening.eco ? `, ${opening.eco}` : ''}</p>
      <h2>{opening.name}{opening.gambit && <span className="tag gambit">Gambit</span>}</h2>
      <p className="detail-moves">{formatMoves(opening.path)}</p>
      <p>{opening.summary}</p>
      <ul className="ideas">{opening.ideas.map((i) => <li key={i}>{i}</li>)}</ul>
      <p className="muted small">
        {opening.lineCount} {opening.lineCount === 1 ? 'line' : 'lines'} to learn. Usually chosen by {opening.side === 'w' ? 'White' : 'Black'}.
        {stats ? ` You've tried it ${stats.attempts} ${stats.attempts === 1 ? 'time' : 'times'}${acc !== null ? `, ${Math.round(acc * 100)}% accuracy` : ''}.` : ''}
      </p>
      <div className="field">
        <span className="field-label">Play as</span>
        <div className="segmented" role="radiogroup" aria-label="Play as">
          {([
            ['w', 'White'],
            ['b', 'Black'],
            ['random', 'Random'],
          ] as [Color | 'random', string][]).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={color === v} className={color === v ? 'on' : ''} onClick={() => setColor(v)}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Mode</span>
        <div className="segmented" role="radiogroup" aria-label="Mode">
          <button role="radio" aria-checked={mode === 'learn'} className={mode === 'learn' ? 'on' : ''} onClick={() => setMode('learn')}>Learn</button>
          <button role="radio" aria-checked={mode === 'drill'} className={mode === 'drill' ? 'on' : ''} onClick={() => setMode('drill')}>Drill</button>
        </div>
        <span className="muted small">{mode === 'learn' ? 'Each book move is shown with an arrow before you play it.' : 'Play from memory. Mistakes go into your review queue.'}</span>
      </div>
      <button className="primary big" onClick={() => onStart(opening, color, mode)}>
        {mode === 'learn' ? 'Start learning' : 'Start drilling'}
      </button>
    </aside>
  );
}
