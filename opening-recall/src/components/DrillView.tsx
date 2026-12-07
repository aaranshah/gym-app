import { useEffect, useMemo, useState } from 'react';
import type { DrawShape } from 'chessground/draw';
import { bumpActivity } from '../lib/actions';
import { arrow, sameSan } from '../lib/board';
import { repCards } from '../lib/cards';
import { ideaFor } from '../lib/ideas';
import { useKeys } from '../lib/keys';
import { colorName, START_FEN, START_KEY, type Color, type PlayedMove } from '../lib/pos';
import { indexRep, pathTo } from '../lib/repertoire';
import { cardOpenings } from '../lib/session';
import { playMoveSound, sounds } from '../lib/sound';
import { useStore } from '../lib/store';
import type { Card, RepMove } from '../lib/types';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';
import { OpeningName } from './OpeningName';

const toPlayed = (m: RepMove): PlayedMove => ({ san: m.san, uci: m.uci, from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), fromKey: m.fromKey, fenBefore: m.fenBefore, toKey: m.toKey, fenAfter: m.fenAfter });

interface Item {
  card: Card;
  path: PlayedMove[];
  start: number;
}

/** Cram: endless random positions from one opening. Outside the schedule: nothing here changes FSRS. */
export function DrillView() {
  const rep = useStore((s) => s.rep);
  const states = useStore((s) => s.cards);
  const [group, setGroup] = useState<string | null>(null);

  const groups = useMemo(() => {
    const cards = repCards(rep, states);
    const names = cardOpenings(cards, rep);
    const m = new Map<string, Card[]>();
    for (const c of cards) {
      const g = `${c.color}|${names.get(c.id)?.family ?? 'Other'}`;
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(c);
    }
    const all: [string, Card[]][] = [['all|Everything', cards]];
    return [...all, ...[...m.entries()].sort((a, b) => b[1].length - a[1].length)];
  }, [rep, states]);

  if (group) {
    const pool = groups.find(([g]) => g === group)?.[1] ?? [];
    return <DrillRun key={group} pool={pool} label={group.split('|')[1]} onExit={() => setGroup(null)} />;
  }
  return (
    <div className="page narrow">
      <h1>Drill</h1>
      <p className="lede">Endless random positions from one opening, for revision before a game or tournament. Drilling never changes your review schedule, so it can't make your reviews come later than they should.</p>
      {groups[0][1].length === 0 ? (
        <div className="empty">Add lines to your repertoire first: drills use your own moves.</div>
      ) : (
        <ul className="drill-list">
          {groups.map(([g, cards]) => {
            const [c, name] = g.split('|');
            return (
              <li key={g}>
                <button className="drill-pick" onClick={() => setGroup(g)}>
                  <span className="op-name">{name}</span>
                  <span className="muted small">{c === 'all' ? 'Both colours' : colorName(c as Color)} · {cards.length} {cards.length === 1 ? 'position' : 'positions'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function DrillRun({ pool, label, onExit }: { pool: Card[]; label: string; onExit: () => void }) {
  const rep = useStore((s) => s.rep);
  const idx = useMemo(() => ({ w: indexRep(rep, 'w'), b: indexRep(rep, 'b') }), [rep]);
  const [item, setItem] = useState<Item | null>(null);
  const [ply, setPly] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [missed, setMissed] = useState(false);
  const [stats, setStats] = useState({ n: 0, right: 0, run: 0, best: 0 });
  const [sync, setSync] = useState(0);
  const [solved, setSolved] = useState(false);

  const next = (prev?: string) => {
    const options = pool.length > 1 ? pool.filter((c) => c.id !== prev) : pool;
    const card = options[Math.floor(Math.random() * options.length)];
    const path = (pathTo(idx[card.color], card.key) ?? []).map(toPlayed);
    const start = Math.max(0, path.length - (Math.random() < 0.5 ? 4 : 5));
    setItem({ card, path, start });
    setPly(start);
    setWrong(false);
    setMissed(false);
    setSolved(false);
  };
  useEffect(() => {
    if (pool.length) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Animate the context moves up to the card's position.
  useEffect(() => {
    if (!item || ply >= item.path.length) return;
    const t = setTimeout(() => setPly((p) => p + 1), ply === item.start ? 500 : 480);
    return () => clearTimeout(t);
  }, [item, ply]);
  useEffect(() => {
    if (item && ply > item.start && ply <= item.path.length) playMoveSound(item.path[ply - 1].san);
  }, [item, ply]);

  useKeys({ Escape: onExit, s: () => item && !solved && setWrong(true) });

  if (!item) return <div className="empty">Nothing to drill here.</div>;
  const atCard = ply === item.path.length && !solved;
  const fen = ply > 0 ? item.path[ply - 1].fenAfter : START_FEN;
  const shownFen = solved ? item.card.fen : fen;
  const expected = rep.find((m) => m.id === item.card.id);
  const idea = ideaFor(item.card.key, item.card.san);

  const onMove = (pm: PlayedMove) => {
    if (!atCard || !expected) return;
    if (sameSan(pm.san, expected.san)) {
      playMoveSound(pm.san);
      const first = !missed;
      setStats((s) => {
        const run = first ? s.run + 1 : 0;
        return { n: s.n + 1, right: s.right + (first ? 1 : 0), run, best: Math.max(s.best, run) };
      });
      bumpActivity('drills');
      setSolved(true);
      setTimeout(() => next(item.card.id), first ? 650 : 1400);
    } else {
      sounds.wrong();
      setWrong(true);
      setMissed(true);
      setSync((n) => n + 1);
    }
  };

  const shapes: DrawShape[] = atCard && wrong && expected ? [arrow(toPlayed(expected), 'hint')] : [];
  const keys = [START_KEY, ...item.path.slice(0, ply).map((m) => m.toKey)];
  return (
    <div className="trainer">
      <div className="trainer-board">
        <OpeningName keys={keys} />
        <GameBoard fen={solved && expected ? expected.fenAfter : shownFen} color={item.card.color} lastMove={solved && expected ? toPlayed(expected) : ply > 0 ? item.path[ply - 1] : undefined} canMove={atCard} shapes={shapes} expectedSan={expected?.san} sync={sync} onMove={onMove} />
      </div>
      <aside className="trainer-side">
        <div className="session-head">
          <div>
            <div className="what">Drill · {label}</div>
            <div className="meta">Not scheduled: drilling doesn't change your reviews</div>
          </div>
          <button className="ghost" onClick={onExit}>Done <span className="kbd">Esc</span></button>
        </div>
        <dl className="drill-stats">
          <div><dt>Positions</dt><dd>{stats.n}</dd></div>
          <div><dt>First try</dt><dd>{stats.n ? Math.round((stats.right / stats.n) * 100) : 0}%</dd></div>
          <div><dt>Run</dt><dd>{stats.run}</dd></div>
          <div><dt>Best run</dt><dd>{stats.best}</dd></div>
        </dl>
        {solved ? (
          <div className="note good"><strong>{missed ? 'There it is.' : 'Correct.'}</strong>{idea && <p>{idea}</p>}</div>
        ) : !atCard ? (
          <div className="note idea"><p>Watch the moves leading here…</p></div>
        ) : wrong ? (
          <div className="note miss"><strong>The move is {expected?.san}.</strong>{idea && <p>{idea}</p>}</div>
        ) : (
          <div className="note brass"><strong>Your move as {colorName(item.card.color)}</strong><p>Find your repertoire move. <button className="link" onClick={() => setWrong(true)}>Show it</button></p></div>
        )}
        <MoveList sans={item.path.map((m) => m.san)} upto={ply} pending={atCard} context={item.start} />
      </aside>
    </div>
  );
}
