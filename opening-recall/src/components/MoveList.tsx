import { useEffect, useRef } from 'react';

interface Props {
  sans: string[];
  /** Moves after this many plies are hidden (not played yet). */
  upto?: number;
  /** Plies to mark as missed. */
  missed?: Set<number>;
  /** Placeholder for the move the user is about to play. */
  pending?: boolean;
  /** Plies before this were not played in this run (drop-in context): shown muted. */
  context?: number;
}

/** Numbered move list: 1. e4 e5 2. Nf3 ... */
export function MoveList({ sans, upto = sans.length, missed, pending, context = 0 }: Props) {
  const end = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [upto]);
  const shown = sans.slice(0, upto);
  const rows: React.ReactNode[] = [];
  for (let i = 0; i < shown.length || (pending && i === shown.length); i += 2) {
    rows.push(
      <li key={i}>
        <span className="num">{i / 2 + 1}.</span>
        <Cell san={shown[i]} miss={missed?.has(i)} pending={pending && i === shown.length} muted={i < context} />
        <Cell san={shown[i + 1]} miss={missed?.has(i + 1)} pending={pending && i + 1 === shown.length} muted={i + 1 < context} />
      </li>,
    );
  }
  return (
    <ol className="move-list" aria-label="Moves">
      {rows}
      <span ref={end} />
    </ol>
  );
}

function Cell({ san, miss, pending, muted }: { san?: string; miss?: boolean; pending?: boolean; muted?: boolean }) {
  if (pending) return <span className="mv pending">?</span>;
  if (!san) return <span className="mv" />;
  return <span className={`mv${miss ? ' miss' : ''}${muted ? ' context' : ''}`}>{san}</span>;
}
