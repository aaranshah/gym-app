import { useState } from 'react';
import { LIBRARY } from '../lib/library';
import { accuracy, dueReviews, INTERVALS, type Progress, type ReviewItem } from '../lib/progress';
import { formatMoves } from '../lib/tree';

interface Props {
  progress: Progress;
  onReview: (item?: ReviewItem) => void;
  onOpen: (openingId: string) => void;
  onReset: () => void;
}

function when(ts: number, now: number) {
  const d = ts - now;
  if (d <= 0) return 'Due now';
  const h = d / 3_600_000;
  if (h < 1) return `In ${Math.max(1, Math.round(d / 60_000))} min`;
  if (h < 24) return `In ${Math.round(h)} h`;
  const days = Math.round(h / 24);
  return `In ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** The last few moves before the position, e.g. "… 6. d4 exd4 7. Nxd4 ?" */
function tailMoves(id: string) {
  const sans = id ? id.split(' ') : [];
  if (!sans.length) return 'Your first move';
  const start = Math.max(0, sans.length - 5);
  const text = formatMoves(sans.slice(start), start);
  const next = sans.length % 2 === 0 ? `${sans.length / 2 + 1}. ?` : '?';
  return `${start ? '… ' : ''}${text} ${next}`;
}

/** Two-step reset: no browser dialogs, which sandboxed frames block. */
function ResetButton({ onReset }: { onReset: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <div className="confirm-reset"><button className="link danger" onClick={() => setAsking(true)}>Reset all progress</button></div>;
  return (
    <div className="confirm-reset" role="alert">
      <span>Delete all stats and the review queue? Settings are kept.</span>
      <button className="danger-btn" onClick={() => { onReset(); setAsking(false); }}>Delete progress</button>
      <button onClick={() => setAsking(false)}>Keep it</button>
    </div>
  );
}

export function ProgressView({ progress, onReview, onOpen, onReset }: Props) {
  const now = Date.now();
  const stats = Object.entries(progress.openings).filter(([id]) => LIBRARY.byId.has(id));
  const totals = stats.reduce(
    (t, [, s]) => ({ attempts: t.attempts + s.attempts, completed: t.completed + s.completed, correct: t.correct + s.correct, missed: t.missed + s.missed }),
    { attempts: 0, completed: 0, correct: 0, missed: 0 },
  );
  const lines = Object.values(progress.lines);
  const cleanLines = Object.entries(progress.lines).filter(([, l]) => l.clean > 0).length;
  const reviews = Object.values(progress.review)
    .filter((r) => LIBRARY.nodes.has(r.nodeId))
    .sort((a, b) => a.due - b.due);
  const due = dueReviews(progress, now).filter((r) => LIBRARY.nodes.has(r.nodeId));
  const overall = totals.correct + totals.missed ? Math.round((totals.correct / (totals.correct + totals.missed)) * 100) : null;

  const byFamily = new Map<string, { id: string; name: string; s: (typeof stats)[number][1] }[]>();
  for (const [id, s] of stats) {
    const o = LIBRARY.byId.get(id)!;
    if (!byFamily.has(o.family)) byFamily.set(o.family, []);
    byFamily.get(o.family)!.push({ id, name: o.name, s });
  }

  return (
    <div className="progress-view">
      <h1>Your progress</h1>
      <dl className="totals">
        <div><dt>Lines attempted</dt><dd>{totals.attempts}</dd></div>
        <div><dt>Lines completed</dt><dd>{totals.completed}</dd></div>
        <div><dt>Distinct lines played cleanly</dt><dd>{cleanLines}<span className="of"> of {lines.length} seen</span></dd></div>
        <div><dt>Drill accuracy</dt><dd>{overall === null ? '–' : `${overall}%`}</dd></div>
      </dl>

      <section className="review-queue">
        <header>
          <h2>Review queue</h2>
          <button className="primary" disabled={!due.length} onClick={() => onReview()}>
            {due.length ? `Review ${due.length} due` : 'Nothing due'}
          </button>
        </header>
        <p className="muted small">
          Positions where you missed the book move come back here. Each clean review pushes the next one further away ({INTERVALS.slice(1).join(', ')} days).
        </p>
        {reviews.length === 0 ? (
          <p className="empty">No mistakes to review yet. Drill an opening and any move you miss will appear here.</p>
        ) : (
          <ul className="review-list">
            {reviews.map((r) => {
              const node = LIBRARY.nodes.get(r.nodeId)!;
              const o = LIBRARY.byId.get(r.openingId);
              return (
                <li key={`${r.color}|${r.nodeId}`}>
                  <button className="review-row" onClick={() => onReview(r)}>
                    <span className="op-name">{o?.fullName ?? 'Opening'}</span>
                    <span className="op-moves">{tailMoves(node.id)}</span>
                    <span className="op-meta">
                      <span>as {r.color === 'w' ? 'White' : 'Black'}</span>
                      <span>Box {r.box}</span>
                      <span className={r.due <= now ? 'due' : ''}>{when(r.due, now)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2>Accuracy by opening</h2>
        {byFamily.size === 0 ? (
          <p className="empty">Nothing here yet. Play a line from the library and your accuracy for each opening shows up here.</p>
        ) : (
          [...byFamily.entries()].sort().map(([family, list]) => (
            <div key={family} className="family">
              <h3>{family}</h3>
              <table className="acc-table">
                <thead>
                  <tr><th>Variation</th><th>Tries</th><th>Done</th><th>Accuracy</th></tr>
                </thead>
                <tbody>
                  {list.map(({ id, name, s }) => {
                    const a = accuracy(s);
                    return (
                      <tr key={id}>
                        <td><button className="link" onClick={() => onOpen(id)}>{name}</button></td>
                        <td>{s.attempts}</td>
                        <td>{s.completed}</td>
                        <td>
                          {a === null ? <span className="muted">Learn only</span> : (
                            <span className="bar" style={{ ['--v' as string]: `${Math.round(a * 100)}%` }}>
                              <span>{Math.round(a * 100)}%</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))
        )}
      </section>

      <ResetButton onReset={onReset} />
    </div>
  );
}
