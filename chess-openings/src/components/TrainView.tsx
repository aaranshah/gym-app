import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { Board } from './Board';
import { OpeningName } from './OpeningName';
import { MoveList, type MoveItem } from './MoveList';
import { Trainer, type Mode } from '../lib/trainer';
import { isAncestor, lineage, namedAncestor, positionKey, sideToMove, formatMoves, type Color, type Opening, type TreeNode } from '../lib/tree';
import { LIBRARY } from '../lib/library';
import { playMoveSound, sounds } from '../lib/sound';
import { Engine, ENGINE_LEVELS } from '../lib/engine';
import type { RunResult, Settings } from '../lib/progress';

export interface Session {
  key: number;
  target: TreeNode;
  color: Color;
  mode: Mode;
  seen: Set<string>;
  preferNew: boolean;
  reviewKey?: string;
  random?: boolean;
}

interface Props {
  session: Session;
  settings: Settings;
  dueCount: number;
  onSettings: (s: Partial<Settings>) => void;
  onRecord: (run: RunResult) => void;
  onRestart: (opts: { preferNew: boolean; mode?: Mode; color?: Color }) => void;
  onRandom: () => void;
  onNextReview: () => void;
  onLibrary: () => void;
}

interface FreeMove {
  san: string;
  from: string;
  to: string;
  fen: string;
}

const colorName = (c: Color) => (c === 'w' ? 'white' : 'black');

function destsFor(fen: string): Map<Key, Key[]> {
  const chess = new Chess(fen);
  const dests = new Map<Key, Key[]>();
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from as Key) ?? [];
    list.push(m.to as Key);
    dests.set(m.from as Key, list);
  }
  return dests;
}

function inCheck(fen: string) {
  return new Chess(fen).inCheck();
}

const EMPTY_DESTS = new Map<Key, Key[]>();

export function TrainView({ session, settings, dueCount, onSettings, onRecord, onRestart, onRandom, onNextReview, onLibrary }: Props) {
  const trainer = useMemo(
    () => new Trainer(LIBRARY.root, { target: session.target, color: session.color, mode: session.mode, weighted: settings.weighted, seenLeaves: session.seen, preferNew: session.preferNew }),
    // A new session key means a new run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.key],
  );
  const [, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [orientation, setOrientation] = useState<Color>(session.color);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [free, setFree] = useState<{ moves: FreeMove[]; thinking: boolean; error?: string; over?: string } | null>(null);
  const recorded = useRef(false);
  const engine = useRef<Engine | null>(null);
  const targetOpening = session.target.opening ?? namedAncestor(session.target)!;

  useEffect(() => {
    setOrientation(session.color);
  }, [session.key, session.color]);

  // Record the run once: when the line ends, or when the user leaves mid-way.
  const record = useCallback(
    (completed: boolean) => {
      if (recorded.current) return;
      if (!completed && trainer.userMoveCount === 0 && trainer.mistakes === 0) return;
      recorded.current = true;
      const learn = session.mode === 'learn';
      const moves = learn
        ? []
        : trainer.history
            .filter((n) => sideToMove(n.parent!) === session.color)
            .map((n) => ({ openingId: attributeTo(n.parent!, session.target, targetOpening), correct: !trainer.mistakeNodes.has(n.parent!.id) && !trainer.assistedNodes.has(n.parent!.id) }));
      // A mistake that was never resolved (user left while wrong) still counts.
      if (!learn && trainer.status === 'wrong') moves.push({ openingId: attributeTo(trainer.current, session.target, targetOpening), correct: false });
      onRecord({
        openingId: targetOpening.id,
        moves,
        completed,
        leafId: completed ? trainer.current.id : null,
        color: session.color,
        mistakeNodes: learn
          ? []
          : [...trainer.mistakeNodes].map((id) => {
              const node = LIBRARY.nodes.get(id)!;
              // A miss on the way to the opening is reviewed by replaying the whole opening line.
              const reviewTarget = isAncestor(node, session.target) ? session.target : node;
              return { nodeId: id, openingId: attributeTo(node, session.target, targetOpening), targetId: reviewTarget.id };
            }),
        reviewKey: session.reviewKey,
      });
    },
    [trainer, session, targetOpening, onRecord],
  );

  useEffect(() => {
    recorded.current = false;
    setViewPly(null);
    setFree(null);
    return () => record(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainer]);

  useEffect(() => () => engine.current?.terminate(), []);

  // The bot replies after a short pause.
  useEffect(() => {
    if (trainer.status !== 'bot' || free) return;
    const t = setTimeout(
      () => {
        const n = trainer.botMove();
        if (n) playMoveSound(n.san);
        if (trainer.ended) {
          session.seen.add(trainer.current.id);
          record(true);
          sounds.done();
        }
        setViewPly(null);
        bump();
      },
      trainer.history.length === 0 ? 350 : 550,
    );
    return () => clearTimeout(t);
  });

  const userMove = (from: string, to: string) => {
    if (free) return freeMove(from, to);
    setViewPly(null);
    const r = trainer.userMove(from, to);
    if (r.kind === 'book') {
      playMoveSound(r.node.san);
      if (trainer.ended) {
        session.seen.add(trainer.current.id);
        record(true);
        sounds.done();
      }
    } else if (r.kind === 'wrong') {
      sounds.wrong();
    }
    bump();
  };

  // ---- Free play after the book runs out, against Stockfish (or both sides if it can't load).
  const freeFen = free?.moves.length ? free.moves[free.moves.length - 1].fen : trainer.current.fen;

  const startFree = () => {
    setFree({ moves: [], thinking: false });
    setViewPly(null);
    if (sideToMove(trainer.current) !== session.color) void engineReply(trainer.current.fen, []);
  };

  const engineReply = async (fen: string, moves: FreeMove[]) => {
    const chess = new Chess(fen);
    if (chess.isGameOver()) return;
    setFree({ moves, thinking: true });
    try {
      engine.current ??= new Engine();
      const uci = await engine.current.bestMove(fen, ENGINE_LEVELS[settings.engineLevel]);
      const mv = chess.move({ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci[4] });
      playMoveSound(mv.san);
      const next = [...moves, { san: mv.san, from: mv.from, to: mv.to, fen: chess.fen() }];
      setFree({ moves: next, thinking: false, over: gameOverText(chess) });
    } catch (e) {
      setFree({ moves, thinking: false, error: `${(e as Error).message} You can keep moving both sides yourself.` });
    }
  };

  const freeMove = (from: string, to: string) => {
    if (!free || free.thinking) return;
    const chess = new Chess(freeFen);
    let mv;
    try {
      mv = chess.move({ from: from as Square, to: to as Square, promotion: 'q' });
    } catch {
      bump();
      return;
    }
    playMoveSound(mv.san);
    const moves = [...free.moves, { san: mv.san, from: mv.from, to: mv.to, fen: chess.fen() }];
    const over = gameOverText(chess);
    setFree({ moves, thinking: false, error: free.error, over });
    setViewPly(null);
    if (!over && !free.error) void engineReply(chess.fen(), moves);
  };

  const freeUndo = () => {
    if (!free || free.thinking) return;
    engine.current?.stop();
    const moves = [...free.moves];
    // Take back to the user's previous turn.
    const userToMove = (n: number) => ((trainer.current.ply + n) % 2 === 0 ? 'w' : 'b') === session.color;
    do moves.pop();
    while (moves.length && !userToMove(moves.length));
    setFree({ moves, thinking: false, error: free.error });
    // If the book ended on the user's move, the engine moved first: let it move again.
    if (!userToMove(moves.length) && !free.error) {
      void engineReply(moves.length ? moves[moves.length - 1].fen : trainer.current.fen, moves);
    }
  };

  // ---- What the board shows.
  const bookItems: MoveItem[] = trainer.history.map((n) => ({ san: n.san, fen: n.fen, from: n.from, to: n.to, book: true, comment: n.comment }));
  const freeItems: MoveItem[] = (free?.moves ?? []).map((m) => ({ ...m, book: false }));
  const items = [...bookItems, ...freeItems];
  const livePly = items.length;
  const viewing = viewPly !== null && viewPly < livePly ? viewPly : null;

  let fen: string;
  let lastMove: [string, string] | undefined;
  if (viewing !== null) {
    fen = viewing === 0 ? LIBRARY.root.fen : items[viewing - 1].fen;
    lastMove = viewing === 0 ? undefined : [items[viewing - 1].from, items[viewing - 1].to];
  } else if (trainer.status === 'wrong' && trainer.wrong && !free) {
    fen = trainer.wrong.fen;
    lastMove = [trainer.wrong.from, trainer.wrong.to];
  } else {
    fen = free ? freeFen : trainer.current.fen;
    const last = items[items.length - 1];
    lastMove = last ? [last.from, last.to] : undefined;
  }
  const turn: Color = fen.split(' ')[1] as Color;

  let movable: Color | undefined;
  if (viewing === null) {
    if (free) movable = free.thinking ? undefined : free.error ? turn : turn === session.color ? session.color : undefined;
    else if (trainer.status === 'user') movable = session.color;
  }
  if (free?.over) movable = undefined;

  const shapes: DrawShape[] = [];
  if (viewing === null && !free) {
    const s = trainer.suggestion;
    if (trainer.status === 'user' && s) {
      if (session.mode === 'learn') {
        shapes.push({ orig: s.from as Key, dest: s.to as Key, brush: 'book' });
        for (const alt of trainer.bookMoves()) if (alt !== s) shapes.push({ orig: alt.from as Key, dest: alt.to as Key, brush: 'alt' });
      } else if (trainer.hintLevel === 1) {
        shapes.push({ orig: s.from as Key, brush: 'hint' });
      } else if (trainer.hintLevel >= 2) {
        shapes.push({ orig: s.from as Key, dest: s.to as Key, brush: 'hint' });
      }
    }
    if (trainer.status === 'wrong' && trainer.wrong) {
      shapes.push({ orig: trainer.wrong.to as Key, brush: 'wrong' });
    }
  }

  const dests = useMemo(() => (movable ? destsFor(fen) : EMPTY_DESTS), [fen, movable]);

  // ---- Opening name: follow the tree, or look the position up when off-book (transpositions).
  const nameNode = useMemo(() => {
    if (viewing !== null) {
      if (viewing <= trainer.history.length) return viewing === 0 ? LIBRARY.root : trainer.history[viewing - 1];
      return lookupNode(items.slice(0, viewing), trainer.current);
    }
    if (free) return lookupNode(items, trainer.current);
    return trainer.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewing, free, trainer.current, items.length]);
  const chain = lineage(nameNode);

  // ---- Keyboard: arrows step through moves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') {
        setViewPly((v) => Math.max(0, (v ?? livePly) - 1));
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        setViewPly((v) => (v === null || v + 1 >= livePly ? null : v + 1));
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [livePly]);

  const justPlayed = trainer.history[trainer.history.length - 1];
  const upcoming = session.mode === 'learn' && trainer.status === 'user' ? trainer.suggestion : null;
  const reachedTarget = isAncestor(session.target, trainer.current);

  const hint = () => {
    trainer.hint();
    bump();
  };

  return (
    <div className="train">
      <div className="train-board">
        <OpeningName chain={chain} />
        <Board
          fen={fen}
          orientation={colorName(orientation)}
          turnColor={colorName(turn)}
          movableColor={movable ? colorName(movable) : undefined}
          dests={dests}
          lastMove={lastMove}
          check={inCheck(fen)}
          shapes={shapes}
          showDests={settings.showDests}
          onMove={userMove}
        />
        <div className="board-controls" role="toolbar" aria-label="Board controls">
          <button onClick={() => (free ? freeUndo() : (trainer.undo(), setViewPly(null), bump()))} disabled={free ? !free.moves.length || free.thinking : !trainer.history.length} title="Take back your last move">
            Undo
          </button>
          <button onClick={hint} disabled={!!free || trainer.status !== 'user' || session.mode === 'learn' || trainer.hintLevel >= 2} title="First shows the piece to move, then the square">
            {trainer.hintLevel === 0 ? 'Hint' : 'Show square'}
          </button>
          <button onClick={() => onRestart({ preferNew: false })} title="Start this line again">
            Reset
          </button>
          <button onClick={() => onRestart({ preferNew: true })} title="Restart, steering towards a line you haven't seen">
            Next line
          </button>
          <button onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} title="Flip the board">
            Flip
          </button>
        </div>
      </div>

      <aside className="train-panel">
        <div className="session-bar">
          <div>
            <div className="session-title">{targetOpening.fullName}</div>
            <div className="session-meta">
              You play {session.color === 'w' ? 'White' : 'Black'}
              {session.reviewKey ? ', review' : session.random ? ', random opening' : ''}
            </div>
          </div>
          <div className="segmented small" role="radiogroup" aria-label="Practice mode">
            {(['learn', 'drill'] as Mode[]).map((m) => (
              <button key={m} role="radio" aria-checked={session.mode === m} className={session.mode === m ? 'on' : ''} onClick={() => session.mode !== m && onRestart({ preferNew: false, mode: m })}>
                {m === 'learn' ? 'Learn' : 'Drill'}
              </button>
            ))}
          </div>
        </div>

        {viewing !== null && (
          <div className="notice viewing">
            Viewing move {viewing}. <button className="link" onClick={() => setViewPly(null)}>Back to the current position</button>
          </div>
        )}

        {!free && trainer.status === 'wrong' && trainer.wrong && (
          <div className="coach wrong" role="status">
            <p className="coach-head">Not the book move</p>
            <p>
              {trainer.wrong.san} isn't in this line. {trainer.wrong.book.length === 1 ? 'The book move is ' : 'Book moves here: '}
              <strong>{trainer.wrong.book.map((b) => moveLabel(b)).join(', ')}</strong>.
            </p>
            {trainer.wrong.book[0]?.comment && <p className="why">{trainer.wrong.book[0].comment}</p>}
            <div className="row">
              <button className="primary" onClick={() => (trainer.retry(), bump())}>Try again</button>
              <button onClick={() => { const n = trainer.playBookMove(); if (n) playMoveSound(n.san); if (trainer.ended) { session.seen.add(trainer.current.id); record(true); } bump(); }}>
                Play the book move
              </button>
            </div>
          </div>
        )}

        {!free && trainer.status === 'user' && (
          <div className="coach" role="status">
            <p className="coach-head">
              {session.mode === 'learn' && upcoming ? (
                <>Play <strong>{moveLabel(upcoming)}</strong></>
              ) : trainer.hintLevel === 2 && trainer.suggestion ? (
                <>Hint: <strong>{moveLabel(trainer.suggestion)}</strong></>
              ) : trainer.hintLevel === 1 ? (
                'Hint: move the highlighted piece'
              ) : trainer.history.length === 0 ? (
                'Your move'
              ) : (
                `Your move, ${trainer.bookMoves().length > 1 ? `${trainer.bookMoves().length} book moves here` : 'find the book move'}`
              )}
            </p>
            {upcoming?.comment ? <p className="why">{upcoming.comment}</p> : justPlayed?.comment ? <p className="why"><strong>{moveLabel(justPlayed)}</strong> {justPlayed.comment}</p> : null}
            {!reachedTarget && <p className="muted small">Heading for {targetOpening.fullName}.</p>}
          </div>
        )}

        {!free && trainer.status === 'bot' && (
          <div className="coach" role="status">
            <p className="coach-head muted">Opponent is thinking…</p>
            {justPlayed?.comment && <p className="why"><strong>{moveLabel(justPlayed)}</strong> {justPlayed.comment}</p>}
          </div>
        )}

        {!free && trainer.ended && (
          <Summary
            opening={chain[chain.length - 1] ?? targetOpening}
            moves={trainer.history.map((n) => n.san)}
            accuracy={session.mode === 'learn' ? null : trainer.accuracy}
            mistakes={trainer.mistakes}
            hints={trainer.hints}
            isReview={!!session.reviewKey}
            isRandom={!!session.random}
            dueCount={dueCount}
            onReplay={() => onRestart({ preferNew: false })}
            onAnother={() => onRestart({ preferNew: true })}
            onContinue={startFree}
            onRandom={onRandom}
            onNextReview={onNextReview}
            onLibrary={onLibrary}
            engineLevel={settings.engineLevel}
            onEngineLevel={(l) => onSettings({ engineLevel: l })}
          />
        )}

        {free && (
          <div className="coach" role="status">
            <p className="coach-head">
              {free.over ?? (free.error ? 'Free play' : free.thinking ? 'Stockfish is thinking…' : `Your move against Stockfish (${ENGINE_LEVELS[settings.engineLevel].label})`)}
            </p>
            {free.error && <p className="muted small">{free.error}</p>}
            <div className="row">
              <label className="inline">
                Strength
                <select value={settings.engineLevel} onChange={(e) => onSettings({ engineLevel: Number(e.target.value) })}>
                  {ENGINE_LEVELS.map((l, i) => (
                    <option key={l.label} value={i}>{l.label}</option>
                  ))}
                </select>
              </label>
              <button onClick={() => onRestart({ preferNew: true })}>Try another variation</button>
            </div>
          </div>
        )}

        <MoveList items={items} startPly={0} current={viewing ?? livePly} onSelect={(ply) => setViewPly(ply >= livePly ? null : ply)} />

        {!trainer.ended && !free && (
          <details className="about">
            <summary>About {targetOpening.fullName}</summary>
            <p>{targetOpening.summary}</p>
            <ul>{targetOpening.ideas.map((i) => <li key={i}>{i}</li>)}</ul>
          </details>
        )}
      </aside>
    </div>
  );
}

function moveLabel(n: TreeNode) {
  return formatMoves([n.san], n.ply - 1);
}

function attributeTo(node: TreeNode, target: TreeNode, fallback: Opening): string {
  if (isAncestor(target, node)) return namedAncestor(node)?.id ?? fallback.id;
  return fallback.id;
}

/** Find the deepest book position matching the moves played, for naming after leaving the book. */
function lookupNode(items: MoveItem[], fallback: TreeNode): TreeNode {
  for (let i = items.length - 1; i >= 0; i--) {
    const n = LIBRARY.byPosition.get(positionKey(items[i].fen));
    if (n) return n;
  }
  return fallback;
}

function gameOverText(chess: Chess): string | undefined {
  if (chess.isCheckmate()) return `Checkmate. ${chess.turn() === 'w' ? 'Black' : 'White'} wins.`;
  if (chess.isStalemate()) return 'Stalemate.';
  if (chess.isDraw()) return 'Draw.';
  return undefined;
}

interface SummaryProps {
  opening: Opening;
  moves: string[];
  accuracy: number | null;
  mistakes: number;
  hints: number;
  isReview: boolean;
  isRandom: boolean;
  dueCount: number;
  engineLevel: number;
  onEngineLevel: (l: number) => void;
  onReplay: () => void;
  onAnother: () => void;
  onContinue: () => void;
  onRandom: () => void;
  onNextReview: () => void;
  onLibrary: () => void;
}

function Summary(p: SummaryProps) {
  return (
    <section className="summary" aria-label="Line complete">
      <p className="summary-kicker">End of the book line</p>
      <h2>{p.opening.fullName}</h2>
      <p className="summary-moves">{formatMoves(p.moves)}</p>
      <p className="summary-score">
        {p.accuracy === null
          ? 'Learn mode: switch to Drill to test yourself.'
          : p.mistakes === 0 && p.hints === 0
            ? 'Clean run: every move from memory.'
            : `${Math.round(p.accuracy * 100)}% of your moves found first time${p.mistakes ? `, ${p.mistakes} ${p.mistakes === 1 ? 'mistake' : 'mistakes'} added to your review queue` : ''}.`}
      </p>
      {p.opening.summary && <p>{p.opening.summary}</p>}
      {p.opening.ideas.length > 0 && (
        <>
          <h3>Key ideas and plans</h3>
          <ul>{p.opening.ideas.map((i) => <li key={i}>{i}</li>)}</ul>
        </>
      )}
      <div className="row wrap">
        {p.isReview && p.dueCount > 0 ? (
          <button className="primary" onClick={p.onNextReview}>Next review ({p.dueCount} due)</button>
        ) : (
          <button className="primary" onClick={p.onAnother}>Try another variation</button>
        )}
        <button onClick={p.onReplay}>Replay this line</button>
        {p.isRandom && <button onClick={p.onRandom}>Another random opening</button>}
      </div>
      <div className="row wrap continue">
        <button onClick={p.onContinue}>Continue playing from here</button>
        <label className="inline">
          against Stockfish at
          <select value={p.engineLevel} onChange={(e) => p.onEngineLevel(Number(e.target.value))}>
            {ENGINE_LEVELS.map((l, i) => (
              <option key={l.label} value={i}>{l.label}</option>
            ))}
          </select>
        </label>
      </div>
      <button className="link" onClick={p.onLibrary}>Back to the library</button>
    </section>
  );
}
