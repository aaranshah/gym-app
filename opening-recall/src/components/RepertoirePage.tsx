import { useMemo, useState } from 'react';
import { LIB } from '../data/library';
import { clearRepertoire, pruneMove } from '../lib/actions';
import { cardsOpening } from '../lib/session';
import { ideaFor } from '../lib/ideas';
import { nameAt } from '../lib/library';
import { colorName, formatMoves, START_KEY, type Color } from '../lib/pos';
import { indexRep, isUserMove, pathTo, repLines } from '../lib/repertoire';
import { repCards } from '../lib/cards';
import { isLeech, lapsesSinceRelearn, untilText } from '../lib/scheduler';
import { useStore } from '../lib/store';
import type { RepMove } from '../lib/types';
import { RepTree, StrengthLegend } from './RepTree';
import { PgnPanel } from './PgnPanel';

/** Your White and Black repertoires as move trees, with pruning and PGN import/export. */
export function RepertoirePage({ onLibrary, onRelearn }: { onLibrary: () => void; onRelearn: (cardId: string) => void }) {
  const rep = useStore((s) => s.rep);
  const states = useStore((s) => s.cards);
  const [color, setColor] = useState<Color>('w');
  const [sel, setSel] = useState<RepMove | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const now = Date.now();

  const mine = useMemo(() => rep.filter((m) => m.color === color), [rep, color]);
  const cards = useMemo(() => repCards(mine, states), [mine, states]);
  const lines = useMemo(() => repLines(mine, color), [mine, color]);
  const learned = cards.filter((c) => c.state).length;
  const selected = sel && mine.some((m) => m.id === sel.id) ? sel : null;
  const selPath = useMemo(() => (selected ? pathTo(indexRep(mine, color), selected.fromKey) : null), [selected, mine, color]);
  const st = selected ? states.get(selected.id) : undefined;

  return (
    <div className="page">
      <header className="page-head row-head">
        <div>
          <h1>Repertoire</h1>
          <p className="lede">One move of your own per position, and the replies you expect. Each of your moves is a card; colours show how well you know it.</p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Colour">
          {(['w', 'b'] as Color[]).map((c) => (
            <button key={c} role="radio" aria-checked={color === c} className={color === c ? 'on' : ''} onClick={() => { setColor(c); setSel(null); }}>
              {colorName(c)} ({rep.filter((m) => m.color === c && isUserMove(m)).length})
            </button>
          ))}
        </div>
      </header>

      {mine.length === 0 ? (
        <div className="empty big-empty">
          <h2>No {colorName(color)} lines yet</h2>
          <p>Add lines from the library. Start small: three or four lines you actually play.</p>
          <button className="primary" onClick={onLibrary}>Open the library</button>
        </div>
      ) : (
        <div className="rep-layout">
          <section className="panel rep-panel">
            <div className="rep-stats">
              <span><b>{lines.length}</b> {lines.length === 1 ? 'line' : 'lines'}</span>
              <span><b>{cards.length}</b> cards</span>
              <span><b>{learned}</b> learned</span>
              <span><b>{cards.length - learned}</b> to learn</span>
            </div>
            <StrengthLegend />
            <RepTree color={color} moves={mine} cards={states} now={now} selectedId={selected?.id} onSelect={(m) => setSel(selected?.id === m.id ? null : m)} />
          </section>
          <aside className="rep-side">
            {selected ? (
              <div className="panel">
                <div className="muted small">{nameAt(LIB, [START_KEY, ...(selPath ?? []).map((m) => m.toKey), selected.toKey])?.fullName ?? 'Your repertoire'}</div>
                <h2>
                  {selPath ? formatMoves([...selPath.map((m) => m.san), selected.san]).split(' ').slice(-2).join(' ') : selected.san}
                </h2>
                <p className="small muted">{formatMoves([...(selPath ?? []).map((m) => m.san), selected.san])}</p>
                {isUserMove(selected) ? (
                  st ? (
                    <dl className="facts">
                      <div><dt>Stability</dt><dd>{st.fsrs.stability.toFixed(1)} days</dd></div>
                      <div><dt>Next review</dt><dd>{untilText(st.fsrs.due, now)}</dd></div>
                      <div><dt>Reviews</dt><dd>{st.fsrs.reps}</dd></div>
                      <div><dt>Lapses</dt><dd>{st.fsrs.lapses}</dd></div>
                    </dl>
                  ) : (
                    <p className="small">Your move. Not learned yet: it will come up in Learn.</p>
                  )
                ) : (
                  <p className="small">An opponent reply you're prepared for. The bot plays it; it is not a card.</p>
                )}
                {ideaFor(selected.fromKey, selected.san) && <p className="idea-text">{ideaFor(selected.fromKey, selected.san)}</p>}
                {isLeech(st) && (
                  <div className="flash warn">
                    Missed {lapsesSinceRelearn(st!)} times. <button className="link" onClick={() => onRelearn(selected.id)}>Re-learn it</button>
                  </div>
                )}
                <div className="actions">
                  <button className="danger-btn" onClick={() => { pruneMove(selected.id); setSel(null); }}>
                    Prune {selected.san} and what follows
                  </button>
                </div>
              </div>
            ) : (
              <div className="panel muted small">Select a move to see its card, its idea, or to prune the branch.</div>
            )}
            <OpeningsSummary color={color} />
            <PgnPanel color={color} />
            <div className="confirm-row">
              {confirmClear ? (
                <>
                  <span>Remove every {colorName(color)} line? Card history is kept if you add them back.</span>
                  <button className="danger-btn" onClick={() => { clearRepertoire(color); setConfirmClear(false); }}>Remove all</button>
                  <button onClick={() => setConfirmClear(false)}>Keep</button>
                </>
              ) : (
                <button className="link danger" onClick={() => setConfirmClear(true)}>Remove all {colorName(color)} lines</button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function OpeningsSummary({ color }: { color: Color }) {
  const rep = useStore((s) => s.rep);
  const states = useStore((s) => s.cards);
  const groups = useMemo(() => {
    const cards = repCards(rep.filter((m) => m.color === color), states);
    const by = cardsOpening(cards, rep);
    const m = new Map<string, number>();
    for (const c of cards) {
      const f = by.get(c.id) ?? 'Other';
      m.set(f, (m.get(f) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rep, states, color]);
  if (!groups.length) return null;
  return (
    <div className="panel">
      <h3>Openings in this repertoire</h3>
      <ul className="plain">
        {groups.map(([f, n]) => (
          <li key={f}><span>{f}</span><span className="muted">{n} {n === 1 ? 'card' : 'cards'}</span></li>
        ))}
      </ul>
    </div>
  );
}
