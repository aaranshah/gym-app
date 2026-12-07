import { useEffect, useRef } from 'react';

export interface MoveItem {
  san: string;
  fen: string;
  from: string;
  to: string;
  /** False for moves played after leaving the book. */
  book: boolean;
  comment?: string;
}

interface Props {
  items: MoveItem[];
  startPly: number;
  /** Ply currently shown on the board (0 = start position). */
  current: number;
  onSelect: (ply: number) => void;
}

/** Move list in numbered pairs. Click a move to view that position; the arrow keys step through. */
export function MoveList({ items, current, onSelect }: Props) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  }, [current, items.length]);

  const rows: { n: number; w?: [MoveItem, number]; b?: [MoveItem, number] }[] = [];
  items.forEach((m, i) => {
    const n = Math.floor(i / 2) + 1;
    if (i % 2 === 0) rows.push({ n, w: [m, i + 1] });
    else rows[rows.length - 1].b = [m, i + 1];
  });
  const cell = (c?: [MoveItem, number]) =>
    c ? (
      <button
        className={`mv${c[1] === current ? ' cur' : ''}${c[0].book ? '' : ' off-book'}`}
        onClick={() => onSelect(c[1])}
        aria-current={c[1] === current ? 'step' : undefined}
        title={c[0].book ? undefined : 'Played after the book line'}
      >
        {c[0].san}
      </button>
    ) : (
      <span />
    );
  return (
    <div className="moves">
      <div className="moves-head">
        <span>Moves</span>
        <span className="moves-nav">
          <button aria-label="First move" onClick={() => onSelect(0)} disabled={current === 0}>«</button>
          <button aria-label="Previous move" onClick={() => onSelect(Math.max(0, current - 1))} disabled={current === 0}>‹</button>
          <button aria-label="Next move" onClick={() => onSelect(current + 1)} disabled={current >= items.length}>›</button>
          <button aria-label="Current position" onClick={() => onSelect(items.length)} disabled={current >= items.length}>»</button>
        </span>
      </div>
      {items.length === 0 ? (
        <p className="muted small moves-empty">No moves yet.</p>
      ) : (
        <ol ref={ref} className="move-rows">
          {rows.map((r) => (
            <li key={r.n}>
              <span className="num">{r.n}.</span>
              {cell(r.w)}
              {cell(r.b)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
