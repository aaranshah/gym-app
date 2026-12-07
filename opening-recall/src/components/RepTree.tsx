import { useMemo } from 'react';
import { LIB } from '../data/library';
import { edgeOf } from '../lib/library';
import { indexRep, isUserMove, type RepIndex } from '../lib/repertoire';
import { isDue, isLeech, strengthLevel } from '../lib/scheduler';
import { START_KEY, type Color } from '../lib/pos';
import type { CardState, RepMove } from '../lib/types';

interface Props {
  color: Color;
  moves: RepMove[];
  cards: Map<string, CardState>;
  now: number;
  selectedId?: string | null;
  onSelect?: (m: RepMove) => void;
}

interface Run {
  moves: { m: RepMove; ply: number }[];
  branches: Run[];
  /** The run ends in a position already shown elsewhere in the tree. */
  transposes?: boolean;
}

const weight = (m: RepMove) => edgeOf(LIB, m.fromKey, m.san)?.weight ?? 0;

function build(idx: RepIndex): Run[] {
  const seen = new Set<string>([START_KEY]);
  const kidsOf = (key: string) => [...(idx.get(key) ?? [])].sort((a, b) => weight(b) - weight(a) || a.addedAt - b.addedAt);
  const runFrom = (first: RepMove, ply: number): Run => {
    const run: Run = { moves: [], branches: [] };
    let m: RepMove | undefined = first;
    let p = ply;
    while (m) {
      run.moves.push({ m, ply: p });
      p++;
      if (seen.has(m.toKey)) {
        run.transposes = true;
        return run;
      }
      seen.add(m.toKey);
      const kids = kidsOf(m.toKey);
      if (kids.length === 1) m = kids[0];
      else {
        run.branches = kids.map((k) => runFrom(k, p));
        m = undefined;
      }
    }
    return run;
  };
  return kidsOf(START_KEY).map((k) => runFrom(k, 0));
}

/**
 * The repertoire as a move tree. Your moves are coloured by memory strength (FSRS
 * stability), so weak branches stand out; opponent moves are plain.
 */
export function RepTree({ color, moves, cards, now, selectedId, onSelect }: Props) {
  const runs = useMemo(() => build(indexRep(moves, color)), [moves, color]);
  if (!runs.length) return null;
  const chip = ({ m, ply }: { m: RepMove; ply: number }, first: boolean) => {
    const mine = isUserMove(m);
    const st = mine ? cards.get(m.id) : undefined;
    const lvl = mine ? strengthLevel(st) : null;
    const num = ply % 2 === 0 ? `${ply / 2 + 1}.` : first ? `${Math.floor(ply / 2) + 1}…` : '';
    const cls = ['mchip', mine ? `mine s${lvl}` : 'theirs', isLeech(st) ? 'leech' : '', isDue(st, now) ? 'due' : '', selectedId === m.id ? 'sel' : ''].filter(Boolean).join(' ');
    const label = mine ? (st ? `${m.san}: your move, stability ${st.fsrs.stability.toFixed(1)} days` : `${m.san}: your move, not learned yet`) : `${m.san}: opponent reply`;
    return (
      <button key={m.id} className={cls} onClick={() => onSelect?.(m)} title={label} aria-label={label} aria-pressed={selectedId === m.id}>
        {num && <span className="n">{num}</span>}
        {m.san}
      </button>
    );
  };
  const renderRun = (run: Run, depth: number): React.ReactNode => (
    <div className="run" key={run.moves[0].m.id}>
      <div className="run-moves">
        {run.moves.map((x, i) => chip(x, i === 0))}
        {run.transposes && <span className="transposes">transposes</span>}
      </div>
      {run.branches.length > 0 && <div className={`branches${depth > 6 ? ' flat' : ''}`}>{run.branches.map((b) => renderRun(b, depth + 1))}</div>}
    </div>
  );
  return <div className="rep-tree" aria-label={`${color === 'w' ? 'White' : 'Black'} repertoire tree`}>{runs.length > 1 ? <div className="branches root">{runs.map((r) => renderRun(r, 0))}</div> : renderRun(runs[0], 0)}</div>;
}

export function StrengthLegend() {
  return (
    <div className="legend" aria-label="Strength legend">
      <span><i className="mchip mine s-1" />Not learned</span>
      <span><i className="mchip mine s0" />Under 2 days</span>
      <span><i className="mchip mine s1" />Under a week</span>
      <span><i className="mchip mine s2" />Under 3 weeks</span>
      <span><i className="mchip mine s3" />Under 2 months</span>
      <span><i className="mchip mine s4" />Longer</span>
    </div>
  );
}
