import { useMemo, useState } from 'react';
import { LIB } from '../data/library';
import { markLineLearned, markRelearned } from '../lib/actions';
import { CLEAN_PASSES, learnPlan } from '../lib/learn';
import { nameAt } from '../lib/library';
import { colorName, formatMoves, START_KEY, type Color } from '../lib/pos';
import { isUserMove } from '../lib/repertoire';
import { getState } from '../lib/store';
import { sounds } from '../lib/sound';
import type { RepMove } from '../lib/types';
import { LineRunner } from './LineRunner';
import { PreviewPlayer } from './PreviewPlayer';

type Phase = 'preview' | 'guided' | 'recall';

interface Props {
  color: Color;
  line: RepMove[];
  /** Re-learning one card (a leech): stop at it and show its idea. */
  relearnId?: string;
  onExit: () => void;
  /** Buttons for the finished screen (next line, back to today). */
  doneActions: React.ReactNode;
}

/**
 * Learn a new line in a focused block: watch it once, play it with faint hints, then
 * recall it with no hints until two clean passes. Long lines are taught in chunks.
 */
export function LearnView({ color, line, relearnId, onExit, doneActions }: Props) {
  const plan = useMemo(() => learnPlan(line, (id) => getState().cards.has(id), relearnId), [line, relearnId]);
  const sans = useMemo(() => line.map((m) => m.san), [line]);
  const opening = useMemo(() => nameAt(LIB, [START_KEY, ...line.map((m) => m.toKey)]), [line]);
  const [chunk, setChunk] = useState(0);
  const [phase, setPhase] = useState<Phase>('preview');
  const [clean, setClean] = useState(0);
  const [pass, setPass] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<{ cards: number } | null>(null);

  if (!plan.length) return <div className="empty">This line has none of your moves to learn.</div>;
  const c = plan[chunk];
  const userMovesIn = (end: number) => line.slice(0, end).filter(isUserMove).length;

  const finishChunk = () => {
    if (chunk + 1 < plan.length) {
      setChunk(chunk + 1);
      setPhase('preview');
      setClean(0);
      setMsg(`Part ${chunk + 1} learned. Next: the following moves, again from the start.`);
      return;
    }
    sounds.done();
    if (relearnId) {
      markRelearned(relearnId);
      setDone({ cards: 0 });
    } else setDone({ cards: markLineLearned(color, line) });
  };

  const header = (
    <div className="learn-head">
      <div className="session-head">
        <div>
          <div className="what">{relearnId ? 'Re-learning' : 'Learning'} · {opening?.fullName ?? 'Your line'}</div>
          <div className="meta">
            As {colorName(color)}
            {plan.length > 1 && ` · part ${chunk + 1} of ${plan.length}: your moves 1–${userMovesIn(c.endPly)}`}
          </div>
        </div>
        <button className="ghost" onClick={onExit}>Exit</button>
      </div>
      <ol className="steps" aria-label="Steps">
        <li className={phase === 'preview' ? 'on' : 'past'}>Watch</li>
        <li className={phase === 'guided' ? 'on' : phase === 'recall' ? 'past' : ''}>Guided</li>
        <li className={phase === 'recall' ? 'on' : ''}>
          Recall
          <span className="pips" aria-label={`${clean} of ${CLEAN_PASSES} clean passes`}>
            {Array.from({ length: CLEAN_PASSES }, (_, i) => <i key={i} className={i < clean ? 'full' : ''} />)}
          </span>
        </li>
      </ol>
      {msg && <div className="flash" role="status">{msg}</div>}
    </div>
  );

  if (done) {
    return (
      <div className="done-card panel">
        <div className="kicker">{relearnId ? 'Re-learned' : 'Learned'}</div>
        <h1>{opening?.fullName ?? 'Your line'}</h1>
        <p className="op-path">{formatMoves(sans)}</p>
        {relearnId ? (
          <p>The card is no longer flagged. It stays on its schedule, so you'll meet it again in a normal review.</p>
        ) : (
          <p>
            {done.cards} new {done.cards === 1 ? 'card joins' : 'cards join'} your reviews. You'll see them again in about two days, then at growing intervals as long as you keep remembering them.
          </p>
        )}
        <div className="actions">{doneActions}</div>
      </div>
    );
  }

  if (phase === 'preview') {
    return <PreviewPlayer key={`p${chunk}`} sans={sans} color={color} fromPly={c.newFromPly} toPly={c.endPly} header={header} onDone={() => { setMsg(null); setPhase('guided'); }} />;
  }
  if (phase === 'guided') {
    return (
      <LineRunner
        key={`g${chunk}`}
        sans={sans}
        color={color}
        endPly={c.endPly}
        ideasBefore
        hintAt={(p) => (p >= c.newFromPly ? 'faint' : 'none')}
        header={header}
        onDone={() => {
          setMsg('Now from memory: no hints. Two clean passes and the line is yours.');
          setPhase('recall');
        }}
      />
    );
  }
  return (
    <LineRunner
      key={`r${chunk}-${pass}`}
      sans={sans}
      color={color}
      endPly={c.endPly}
      header={header}
      onDone={(r) => {
        const n = r.mistakes === 0 ? clean + 1 : clean;
        setClean(n);
        if (n >= CLEAN_PASSES) {
          finishChunk();
          return;
        }
        setMsg(r.mistakes === 0 ? `Clean pass ${n} of ${CLEAN_PASSES}. Once more from the start.` : `${r.mistakes} ${r.mistakes === 1 ? 'slip' : 'slips'} that time, so it doesn't count. Again from the start.`);
        setPass(pass + 1);
      }}
    />
  );
}
