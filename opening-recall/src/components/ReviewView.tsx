import { useEffect, useMemo, useRef, useState } from 'react';
import { Rating, type Grade } from 'ts-fsrs';
import type { DrawShape } from 'chessground/draw';
import { LIB } from '../data/library';
import { addLog, bumpActivity, saveCards } from '../lib/actions';
import { arrow, ring, sameSan } from '../lib/board';
import { repCards } from '../lib/cards';
import { ideaFor } from '../lib/ideas';
import { edgeOf } from '../lib/library';
import { useKeys } from '../lib/keys';
import { colorName, moveNumber, START_FEN, START_KEY, turnOf, type Color, type PlayedMove } from '../lib/pos';
import { indexRep, pathTo, type RepIndex } from '../lib/repertoire';
import { chooseOpponentMove, dropInStart, dueAhead, makeReach } from '../lib/review';
import { dueCards, gradeFor, interleave, RATING_LABEL, retrievability, reviewCard, untilText } from '../lib/scheduler';
import { cardsOpening } from '../lib/session';
import { playMoveSound, sounds } from '../lib/sound';
import { getState } from '../lib/store';
import type { Card, RepMove } from '../lib/types';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';
import { OpeningName } from './OpeningName';
import { WhyCheck } from './WhyCheck';

type Mode = 'context' | 'replay' | 'live';

interface Run {
  color: Color;
  target: string;
  hist: PlayedMove[];
  ply: number;
  mode: Mode;
  /** First ply shown on the board (drop-in starts mid-line). */
  start: number;
  dropIn: boolean;
  /** In replay mode, where the replay ends. */
  replayEnd: number;
}

interface Attempt {
  key: string;
  mistakes: number;
  hinted: boolean;
  revealed: boolean;
  start: number;
}

const BOT_MS = 520;
const CONTEXT_MS = 560;

const toPlayed = (m: RepMove): PlayedMove => ({ san: m.san, uci: m.uci, from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), fromKey: m.fromKey, fenBefore: m.fenBefore, toKey: m.toKey, fenAfter: m.fenAfter });

interface Props {
  onExit: () => void;
  /** Rendered on the summary screen. */
  doneActions: (dueNow: number) => React.ReactNode;
}

/**
 * Review: all due cards across both repertoires, interleaved. For each card the bot
 * plays towards it (or drops you into the position), and only due cards are graded.
 */
export function ReviewView({ onExit, doneActions }: Props) {
  // Session set-up, fixed at the start.
  const setup = useMemo(() => {
    const s = getState();
    const now = Date.now();
    const cards = repCards(s.rep, s.cards);
    const byId = new Map(cards.map((c) => [c.id, c]));
    const due = dueCards(cards, now);
    const fam = cardsOpening(due, s.rep);
    const queue = interleave(due, (c) => `${c.color}|${fam.get(c.id)}`).map((c) => c.id);
    const idx: Record<Color, RepIndex> = { w: indexRep(s.rep, 'w'), b: indexRep(s.rep, 'b') };
    const reach = { w: makeReach(idx.w), b: makeReach(idx.b) };
    return { byId, queue, idx, reach, total: queue.length };
  }, []);

  const [remaining, setRemaining] = useState<Set<string>>(() => new Set(setup.queue));
  const [results, setResults] = useState<{ id: string; grade: Grade; next: number }[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [ui, setUi] = useState<'play' | 'why' | 'between' | 'done'>('play');
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [retry, setRetry] = useState(false);
  const [why, setWhy] = useState<{ cardId: string; san: string; idea: string; moveNo: string } | null>(null);
  const [last, setLast] = useState<{ san: string; grade: Grade; next: number } | null>(null);
  const [sync, setSync] = useState(0);
  const started = useRef(Date.now());

  const settings = getState().settings;

  // --- Run control -------------------------------------------------------
  const startRun = (rem: Set<string>) => {
    const target = setup.queue.find((id) => rem.has(id));
    if (!target) {
      setRun(null);
      setUi('done');
      return;
    }
    const card = setup.byId.get(target)!;
    const path = pathTo(setup.idx[card.color], card.key);
    if (!path) {
      // Unreachable (should not happen): skip without grading.
      const next = new Set(rem);
      next.delete(target);
      setRemaining(next);
      startRun(next);
      return;
    }
    const start = dropInStart(path.length, settings.dropInRate);
    const dropIn = start > 0;
    setRun({ color: card.color, target, hist: dropIn ? path.map(toPlayed) : [], ply: start, mode: dropIn ? 'context' : 'live', start, dropIn, replayEnd: 0 });
    setAttempt(null);
    setShowAnswer(false);
    setRetry(false);
    setUi('play');
  };

  useEffect(() => {
    startRun(remaining);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fen = run && run.ply > 0 ? run.hist[run.ply - 1].fenAfter : START_FEN;
  const key = run && run.ply > 0 ? run.hist[run.ply - 1].toKey : START_KEY;
  const userTurn = !!run && turnOf(fen) === run.color;

  /** Your move at this position: from the planned history (context/replay) or the repertoire. */
  const expected: RepMove | undefined = useMemo(() => {
    if (!run || !userTurn) return undefined;
    const list = setup.idx[run.color].get(key) ?? [];
    if (run.ply < run.hist.length) return list.find((m) => m.san === run.hist[run.ply].san);
    return list[0];
  }, [run, userTurn, key, setup]);
  const card: Card | undefined = expected ? setup.byId.get(expected.id) : undefined;
  const graded = !!card?.state && remaining.has(card.id) && run?.mode === 'live';

  const endRun = () => {
    setUi('between');
  };

  // Automation: context animation, bot replies, replay and end-of-run detection.
  useEffect(() => {
    if (!run || ui !== 'play') return;
    if (run.mode === 'context') {
      if (run.ply < run.hist.length) {
        const t = setTimeout(() => setRun({ ...run, ply: run.ply + 1 }), run.ply === run.start ? 700 : CONTEXT_MS);
        return () => clearTimeout(t);
      }
      setRun({ ...run, mode: 'live' });
      return;
    }
    if (run.mode === 'replay') {
      if (run.ply >= run.replayEnd) {
        setRun({ ...run, mode: 'live' });
        return;
      }
      if (!userTurn) {
        const t = setTimeout(() => setRun({ ...run, ply: run.ply + 1 }), BOT_MS);
        return () => clearTimeout(t);
      }
      return;
    }
    // Live.
    if (!dueAhead(key, setup.reach[run.color], remaining)) {
      const t = setTimeout(endRun, 450);
      return () => clearTimeout(t);
    }
    if (userTurn) {
      if (!expected) {
        endRun();
        return;
      }
      if (attempt?.key !== key) setAttempt({ key, mistakes: 0, hinted: false, revealed: false, start: Date.now() });
      return;
    }
    const s = getState();
    const reply = chooseOpponentMove(key, {
      idx: setup.idx[run.color],
      reach: setup.reach[run.color],
      remaining,
      target: run.target,
      weakness: (id) => {
        const st = s.cards.get(id);
        return st ? 1 - retrievability(st, Date.now(), settings.retention) : 0.5;
      },
      popularity: (m) => edgeOf(LIB, m.fromKey, m.san)?.weight ?? 1,
    });
    if (!reply) {
      endRun();
      return;
    }
    const t = setTimeout(() => setRun({ ...run, hist: [...run.hist.slice(0, run.ply), toPlayed(reply)], ply: run.ply + 1 }), BOT_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ui, remaining, expected, userTurn, key]);

  useEffect(() => {
    if (run && run.ply > run.start) playMoveSound(run.hist[run.ply - 1].san);
  }, [run?.ply, run?.hist]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ui !== 'between') return;
    const t = setTimeout(() => startRun(remaining), 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui]);

  useEffect(() => {
    if (ui === 'done' && results.length) sounds.done();
  }, [ui]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Answering -----------------------------------------------------------
  const onMove = (pm: PlayedMove) => {
    if (!run || !userTurn || ui !== 'play' || !expected || run.mode === 'context') return;
    const correct = sameSan(pm.san, expected.san);
    if (run.mode === 'replay') {
      if (correct) {
        setShowAnswer(false);
        setRun({ ...run, ply: run.ply + 1 });
      } else {
        sounds.wrong();
        setShowAnswer(true);
        setSync((n) => n + 1);
      }
      return;
    }
    const att = attempt ?? { key, mistakes: 0, hinted: false, revealed: false, start: Date.now() };
    if (!correct) {
      sounds.wrong();
      setSync((n) => n + 1);
      if (graded) {
        const mistakes = att.mistakes + 1;
        const revealed = att.revealed || mistakes >= 2;
        setAttempt({ ...att, mistakes, revealed });
        setRetry(!revealed);
        setShowAnswer(revealed);
      } else setShowAnswer(true);
      return;
    }
    // Correct.
    const hist = [...run.hist.slice(0, run.ply), toPlayed(expected)];
    const P = run.ply;
    setShowAnswer(false);
    setRetry(false);
    setAttempt(null);
    if (graded && card?.state) {
      const now = Date.now();
      const grade = gradeFor({ mistakes: att.mistakes, hinted: att.hinted, revealed: att.revealed, ms: now - att.start });
      const res = reviewCard(card.state, grade, now, settings.retention, { duration: now - att.start, dropIn: run.dropIn, hinted: att.hinted, mistakes: att.mistakes });
      saveCards([res.state]);
      addLog([res.log]);
      bumpActivity('reviews', 1, now);
      card.state = res.state;
      const rem = new Set(remaining);
      rem.delete(card.id);
      setRemaining(rem);
      setResults((r) => [...r, { id: card.id, grade, next: res.state.fsrs.due }]);
      setLast({ san: expected.san, grade, next: res.state.fsrs.due });
      if (grade === Rating.Again) {
        // Corrected in context: rewind a couple of moves and play them again once.
        const from = Math.max(run.start, P - 4);
        setRun({ ...run, hist, ply: from, mode: 'replay', replayEnd: P + 1 });
        return;
      }
      const idea = ideaFor(expected.fromKey, expected.san);
      if (idea && Math.random() < settings.whyRate) {
        setWhy({ cardId: card.id, san: expected.san, idea, moveNo: moveNumber(P) });
        setRun({ ...run, hist, ply: P + 1 });
        setUi('why');
        return;
      }
    }
    setRun({ ...run, hist, ply: P + 1 });
  };

  const hint = () => attempt && graded && setAttempt({ ...attempt, hinted: true });
  const reveal = () => {
    if (!attempt || !graded) return;
    setAttempt({ ...attempt, revealed: true });
    setShowAnswer(true);
    setRetry(false);
  };

  useKeys({
    h: hint,
    s: reveal,
    Escape: () => (ui === 'done' ? onExit() : setUi('done')),
  });

  // --- Rendering -----------------------------------------------------------
  if (ui === 'done') return <Summary results={results} total={setup.total} started={started.current} doneActions={doneActions} />;
  if (!run) return null;

  const learnedHere = !!card?.state;
  const shapes: DrawShape[] = [];
  if (userTurn && expected && run.mode !== 'context') {
    const showArrow = showAnswer || !learnedHere;
    if (showArrow) shapes.push(arrow(toPlayed(expected), learnedHere ? 'hint' : 'faint'));
    if (attempt?.hinted && !showArrow) shapes.push(ring(toPlayed(expected).from, 'hint'));
  }
  const idea = expected ? ideaFor(expected.fromKey, expected.san) : undefined;
  const lastMove = run.ply > 0 ? run.hist[run.ply - 1] : undefined;
  const keys = [START_KEY, ...run.hist.slice(0, run.ply).map((m) => m.toKey)];
  const done = results.length;

  let note: React.ReactNode;
  if (ui === 'why' && why) {
    note = <WhyCheck {...why} onDone={() => { setWhy(null); setUi('play'); }} />;
  } else if (ui === 'between') {
    note = <div className="note good"><strong>Line done</strong><p>Next card…</p></div>;
  } else if (run.mode === 'context') {
    note = <div className="note idea"><strong>Dropped into the position</strong><p>Watch the last few moves, then it's your turn.</p></div>;
  } else if (run.mode === 'replay') {
    note = (
      <div className="note brass">
        <strong>Once more, in context</strong>
        <p>Play the moves again up to {expected && run.ply === run.replayEnd - 1 ? expected.san : 'the corrected move'}.</p>
      </div>
    );
  } else if (userTurn && expected) {
    if (showAnswer && graded) {
      note = (
        <div className="note miss" role="status">
          <strong>The move is {expected.san}.</strong>
          {idea && <p>{idea}</p>}
          <p className="small">Play it on the board. This card comes back soon.</p>
        </div>
      );
    } else if (showAnswer && !graded) {
      note = (
        <div className="note miss" role="status">
          <strong>Your repertoire plays {expected.san} here.</strong>
          {idea && <p>{idea}</p>}
          <p className="small">This move isn't due today, so it isn't graded.</p>
        </div>
      );
    } else if (!learnedHere) {
      note = <div className="note idea"><strong>New move: {expected.san}</strong>{idea && <p>{idea}</p>}<p className="small">Not learned yet, so it's shown, not tested.</p></div>;
    } else if (retry) {
      note = <div className="note miss" role="status"><strong>Not quite. One more try.</strong></div>;
    } else if (graded) {
      note = (
        <div className="note brass">
          <strong>Your move</strong>
          <p>{run.dropIn ? 'From this position, what do you play?' : 'Play your repertoire move.'}</p>
          <div className="row">
            <button onClick={hint} disabled={attempt?.hinted}>Hint <span className="kbd">H</span></button>
            <button className="ghost" onClick={reveal}>Show answer <span className="kbd">S</span></button>
          </div>
        </div>
      );
    } else {
      note = <div className="note idea"><strong>Your move</strong><p>Not due: just play it to continue.</p></div>;
    }
  } else {
    note = <div className="note idea"><p>Opponent to move…</p></div>;
  }

  return (
    <div className="trainer">
      <div className="trainer-board">
        <OpeningName keys={keys} />
        <GameBoard fen={fen} color={run.color} lastMove={lastMove} canMove={userTurn && ui === 'play' && run.mode !== 'context'} shapes={shapes} expectedSan={expected?.san} sync={sync} onMove={onMove} />
      </div>
      <aside className="trainer-side">
        <div className="session-head">
          <div>
            <div className="what">Review · as {colorName(run.color)}</div>
            <div className="meta">{done} of {setup.total} done{run.dropIn ? ' · dropped in' : ''}</div>
          </div>
          <button className="ghost" onClick={() => setUi('done')}>End <span className="kbd">Esc</span></button>
        </div>
        <div className="progress-track" aria-hidden="true"><span style={{ width: `${(done / Math.max(1, setup.total)) * 100}%` }} /></div>
        {note}
        {last && ui !== 'why' && (
          <div className={`graded g${last.grade}`}>
            <span>{last.san}</span>
            <b>{RATING_LABEL[last.grade]}</b>
            <span className="muted">next {untilText(last.next, Date.now())}</span>
          </div>
        )}
        <MoveList sans={run.hist.map((m) => m.san)} upto={run.ply} pending={userTurn && run.mode !== 'context' && ui === 'play'} context={run.start} />
      </aside>
    </div>
  );
}

function Summary({ results, total, started, doneActions }: { results: { id: string; grade: Grade; next: number }[]; total: number; started: number; doneActions: (dueNow: number) => React.ReactNode }) {
  const now = Date.now();
  const count = (g: Grade) => results.filter((r) => r.grade === g).length;
  const again = count(Rating.Again);
  const s = getState();
  const dueNow = dueCards(repCards(s.rep, s.cards), now).length;
  const mins = Math.max(1, Math.round((now - started) / 60000));
  return (
    <div className="done-card panel">
      <div className="kicker">Review finished</div>
      <h1>{results.length ? `${results.length} ${results.length === 1 ? 'card' : 'cards'} reviewed` : 'Nothing reviewed'}</h1>
      {results.length < total && <p className="muted">{total - results.length} of today's cards are still due.</p>}
      {results.length > 0 && (
        <>
          <div className="grade-bars" aria-label="Grades">
            {[Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((g) => (
              <div key={g} className={`gb g${g}`}>
                <b>{count(g as Grade)}</b>
                <span>{RATING_LABEL[g]}</span>
              </div>
            ))}
          </div>
          <p>
            {Math.round(((results.length - again) / results.length) * 100)}% recalled in about {mins} {mins === 1 ? 'minute' : 'minutes'}.
            {again > 0 && ` The ${again} you missed ${again === 1 ? 'comes' : 'come'} back in about 10 minutes.`}
          </p>
        </>
      )}
      <div className="actions">{doneActions(dueNow)}</div>
    </div>
  );
}
