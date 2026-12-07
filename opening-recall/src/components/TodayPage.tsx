import { useMemo, useState } from 'react';
import { repCards } from '../lib/cards';
import { colorName, moveNumber, type Color } from '../lib/pos';
import { indexRep, pathTo } from '../lib/repertoire';
import { dueCards, forecast, isLeech, lapsesSinceRelearn, mastery, streak, trueRetention, untilText } from '../lib/scheduler';
import { cardOpenings, learnedToday, linesToLearn } from '../lib/session';
import { useStore } from '../lib/store';
import { useKeys } from '../lib/keys';
import type { Card } from '../lib/types';
import { RepTree, StrengthLegend } from './RepTree';

interface Props {
  onLearn: () => void;
  onReview: () => void;
  onRelearn: (cardId: string) => void;
  onLibrary: () => void;
}

const DAY = 86_400_000;
const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

/** Today: one-tap review, new material within the daily cap, and how memory is holding up. */
export function TodayPage({ onLearn, onReview, onRelearn, onLibrary }: Props) {
  const rep = useStore((s) => s.rep);
  const states = useStore((s) => s.cards);
  const logs = useStore((s) => s.logs);
  const learned = useStore((s) => s.learned);
  const activity = useStore((s) => s.activity);
  const settings = useStore((s) => s.settings);
  const [now] = useState(() => Date.now());
  const [heat, setHeat] = useState<Color>('w');

  const cards = useMemo(() => repCards(rep, states), [rep, states]);
  const learnedCards = cards.filter((c) => c.state);
  const due = useMemo(() => dueCards(cards, now), [cards, now]);
  const newLines = useMemo(() => linesToLearn(rep, 'w', states).length + linesToLearn(rep, 'b', states).length, [rep, states]);
  const newCards = cards.length - learnedCards.length;
  const doneToday = learnedToday(learned, now);
  const left = Math.max(0, settings.newPerDay - doneToday);
  const fc = useMemo(() => forecast(learnedCards.map((c) => c.state!), now, 30), [learnedCards, now]);
  const ret = trueRetention(logs, now, 30);
  const days = streak(activity, now);
  const openings = useMemo(() => cardOpenings(cards, rep), [cards, rep]);
  const leeches = cards.filter((c) => isLeech(c.state));
  const laterToday = learnedCards.filter((c) => c.state!.fsrs.due > now && c.state!.fsrs.due < now + 18 * 3_600_000 && new Date(c.state!.fsrs.due).getDate() === new Date(now).getDate()).length;
  const nextDue = learnedCards.filter((c) => c.state!.fsrs.due > now).sort((a, b) => a.state!.fsrs.due - b.state!.fsrs.due)[0];

  useKeys({
    r: () => due.length && onReview(),
    l: () => newLines && left && !due.length && onLearn(),
  });

  const groups = useMemo(() => {
    const m = new Map<string, Card[]>();
    for (const c of cards) {
      const name = `${openings.get(c.id)?.family ?? 'Other'}|${c.color}`;
      if (!m.has(name)) m.set(name, []);
      m.get(name)!.push(c);
    }
    return [...m.entries()].map(([k, list]) => ({ family: k.split('|')[0], color: k.split('|')[1] as Color, list, m: mastery(list) ?? 0 })).sort((a, b) => b.list.length - a.list.length);
  }, [cards, openings]);

  if (!rep.length) {
    return (
      <div className="page today">
        <h1>Learn openings you can play from memory</h1>
        <p className="lede">Build a repertoire, learn each line once, then review a few minutes a day. Every move you play is its own card, scheduled just before you would forget it.</p>
        <ol className="how">
          <li><b>Pick lines</b><span>Choose a few lines you actually play, for White and for Black.</span></li>
          <li><b>Learn them</b><span>Watch once, play with hints, then twice from memory.</span></li>
          <li><b>Review daily</b><span>The bot plays the other side; you produce your moves. Misses come back soon, known moves rarely.</span></li>
        </ol>
        <button className="primary big-cta" onClick={onLibrary}>Choose lines from the library</button>
      </div>
    );
  }

  const peak = Math.max(1, ...fc);
  const blockedByDue = due.length > 0;
  return (
    <div className="page today">
      <section className="hero">
        <div>
          <h1>{due.length ? `${due.length} ${due.length === 1 ? 'move' : 'moves'} to review` : 'All caught up'}</h1>
          <p className="lede">
            {due.length
              ? 'Clear these first: they are the moves you are closest to forgetting.'
              : nextDue
                ? `Next review ${untilText(nextDue.state!.fsrs.due, now)}.${laterToday ? ` ${laterToday} more come due later today.` : ''}`
                : 'Learn a line to start your reviews.'}
          </p>
        </div>
        <div className="hero-actions">
          <button className="primary big-cta" disabled={!due.length} onClick={onReview}>
            {due.length ? 'Start review' : 'Nothing due'} <span className="kbd">R</span>
          </button>
          <button className="big-cta secondary" disabled={!newLines || !left || blockedByDue} onClick={onLearn}>
            Learn a new line <span className="kbd">L</span>
          </button>
          <p className="small muted">
            {!newLines ? (
              <>No new lines waiting. <button className="link" onClick={onLibrary}>Add some</button></>
            ) : !left ? (
              `You've learned ${doneToday} new ${doneToday === 1 ? 'line' : 'lines'} today, your daily limit. More tomorrow.`
            ) : blockedByDue ? (
              <>New lines unlock once today's reviews are done. <button className="link" onClick={onLearn}>Learn anyway</button></>
            ) : (
              `${newLines} ${newLines === 1 ? 'line' : 'lines'} (${newCards} moves) waiting · ${left} of ${settings.newPerDay} left today`
            )}
          </p>
        </div>
      </section>

      <dl className="stats">
        <div><dt>Due now</dt><dd>{due.length}</dd></div>
        <div><dt>New available</dt><dd>{newLines}<small> lines</small></dd></div>
        <div>
          <dt>Retention, 30 days</dt>
          <dd>{pct(ret.rate)}<small> target {Math.round(settings.retention * 100)}%</small></dd>
        </div>
        <div><dt>Streak</dt><dd>{days}<small> {days === 1 ? 'day' : 'days'}</small></dd></div>
      </dl>

      <div className="dash-grid">
        <section className="panel">
          <h2>Coming reviews</h2>
          <p className="small muted">Moves due each day for the next 30 days. New lines add to the next few days.</p>
          <div className="forecast" role="img" aria-label={`Forecast: ${fc.slice(0, 7).join(', ')} reviews over the next week`}>
            {fc.map((n, i) => {
              const d = new Date(now + i * DAY);
              return (
                <div key={i} className="fc-col" title={`${i === 0 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${n}`}>
                  <span className="fc-area">
                    <span className="fc-n">{n || ''}</span>
                    <span className="fc-bar" style={{ height: `${(n / peak) * 85}%` }} />
                  </span>
                  <span className="fc-d">{i === 0 ? 'Today' : i % 7 === 0 ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}</span>
                </div>
              );
            })}
          </div>
          <p className="small muted">Next 7 days: {fc.slice(0, 7).reduce((a, b) => a + b, 0)} · next 30: {fc.reduce((a, b) => a + b, 0)}</p>
        </section>

        <section className="panel">
          <h2>Mastery by opening</h2>
          <p className="small muted">Share of your moves you'd likely still know in three weeks (memory stability over 21 days).</p>
          {groups.length === 0 ? <p className="muted">Nothing yet.</p> : (
            <ul className="mastery">
              {groups.map((g) => (
                <li key={`${g.family}${g.color}`}>
                  <div className="m-label"><span>{g.family}</span><span className="muted small">{colorName(g.color)} · {g.list.filter((c) => c.state && c.state.fsrs.stability > 21).length}/{g.list.length}</span></div>
                  <div className="m-track"><span style={{ width: `${g.m * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {leeches.length > 0 && (
        <section className="panel leeches">
          <h2>Leeches</h2>
          <p className="small muted">Moves you've missed four or more times. Re-learn them with the idea in front of you rather than failing them again.</p>
          <ul className="plain">
            {leeches.map((c) => (
              <LeechRow key={c.id} card={c} name={openings.get(c.id)?.fullName ?? 'Your repertoire'} onRelearn={() => onRelearn(c.id)} />
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <div className="row-head">
          <div>
            <h2>Repertoire strength</h2>
            <p className="small muted">Each of your moves, coloured by how long it will stay in memory. Weak branches stand out.</p>
          </div>
          <div className="segmented small" role="radiogroup" aria-label="Colour">
            {(['w', 'b'] as Color[]).map((c) => (
              <button key={c} role="radio" aria-checked={heat === c} className={heat === c ? 'on' : ''} onClick={() => setHeat(c)}>{colorName(c)}</button>
            ))}
          </div>
        </div>
        <StrengthLegend />
        {rep.some((m) => m.color === heat) ? <RepTree color={heat} moves={rep.filter((m) => m.color === heat)} cards={states} now={now} /> : <p className="muted">No {colorName(heat)} lines yet.</p>}
      </section>
    </div>
  );
}

function LeechRow({ card, name, onRelearn }: { card: Card; name: string; onRelearn: () => void }) {
  const rep = useStore((s) => s.rep);
  const ply = useMemo(() => pathTo(indexRep(rep, card.color), card.key)?.length ?? 0, [rep, card]);
  return (
    <li>
      <span>
        <b>{moveNumber(ply)} {card.san}</b> <span className="muted">· {name} · missed {lapsesSinceRelearn(card.state!)} times</span>
      </span>
      <button onClick={onRelearn}>Re-learn</button>
    </li>
  );
}
