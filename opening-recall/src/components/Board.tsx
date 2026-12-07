import { useEffect, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  turnColor: 'white' | 'black';
  /** Side the user may move, or undefined to lock the board. */
  movableColor?: 'white' | 'black';
  dests: Map<Key, Key[]>;
  lastMove?: [string, string];
  check?: boolean;
  shapes?: DrawShape[];
  showDests: boolean;
  onMove: (from: string, to: string) => void;
  /** Bump to force the board back to `fen`, e.g. after a rejected move. */
  sync?: number;
}

/**
 * Chessground board. Drag-and-drop and tap-to-move both work out of the box;
 * the parent stays the source of truth and re-renders the position after every move.
 */
export function Board(props: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onMove = useRef(props.onMove);
  onMove.current = props.onMove;

  const config = (): Config => ({
    fen: props.fen,
    orientation: props.orientation,
    turnColor: props.turnColor,
    check: props.check,
    lastMove: props.lastMove as Key[] | undefined,
    coordinates: true,
    animation: { enabled: true, duration: 180 },
    highlight: { lastMove: true, check: true },
    movable: {
      free: false,
      color: props.movableColor,
      dests: props.dests,
      showDests: props.showDests,
      events: { after: (from, to) => onMove.current(from, to) },
    },
    premovable: { enabled: false },
    draggable: { enabled: true, showGhost: true },
    selectable: { enabled: true },
    drawable: {
      enabled: true,
      visible: true,
      autoShapes: props.shapes ?? [],
      brushes: {
        green: { key: 'g', color: '#15781B', opacity: 1, lineWidth: 10 },
        red: { key: 'r', color: '#882020', opacity: 1, lineWidth: 10 },
        blue: { key: 'b', color: '#003088', opacity: 1, lineWidth: 10 },
        yellow: { key: 'y', color: '#e68f00', opacity: 1, lineWidth: 10 },
        book: { key: 'bk', color: '#c08a1e', opacity: 0.9, lineWidth: 11 },
        alt: { key: 'al', color: '#c08a1e', opacity: 0.4, lineWidth: 8 },
        hint: { key: 'hn', color: '#2f7a6b', opacity: 0.85, lineWidth: 11 },
        faint: { key: 'fa', color: '#2f7a6b', opacity: 0.32, lineWidth: 9 },
        wrong: { key: 'wr', color: '#b23a3f', opacity: 0.8, lineWidth: 10 },
      },
    },
  });

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, config());
    return () => api.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.set(config());
    a.setAutoShapes(props.shapes ?? []);
    if (!props.lastMove) a.state.lastMove = undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fen, props.orientation, props.turnColor, props.movableColor, props.dests, props.lastMove?.join(), props.check, props.shapes, props.showDests, props.sync]);

  return (
    <div className="board-wrap">
      <div ref={el} className="board cg-wrap" />
    </div>
  );
}
