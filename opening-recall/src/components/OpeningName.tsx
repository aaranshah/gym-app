import { LIB } from '../data/library';
import { nameAt } from '../lib/library';

/** The live opening name: the deepest named position reached so far, so transpositions are recognised. */
export function OpeningName({ keys }: { keys: string[] }) {
  const o = nameAt(LIB, keys);
  return (
    <div className="opening-name" aria-live="polite">
      <div className="family">{o && o.name !== o.family ? o.family : '\u00a0'}</div>
      <div className="title" key={o?.id ?? 'none'}>
        {o ? (o.name === o.family ? o.name : o.name) : 'Starting position'}
        {o?.eco && <span className="eco">{o.eco}</span>}
        {o?.gambit && <span className="badge gambit">Gambit</span>}
        {o?.trap && <span className="badge trap">Trap</span>}
      </div>
    </div>
  );
}
