import type { Opening } from '../lib/tree';

/**
 * The live opening name. The most specific name is set large; above it sits the family
 * and any broader variations of that family it grew out of (e.g. Sicilian Defence › Open Sicilian).
 */
export function OpeningName({ chain }: { chain: Opening[] }) {
  const deepest = chain[chain.length - 1];
  const trail: string[] = [];
  if (deepest) {
    if (deepest.family !== deepest.name) trail.push(deepest.family);
    for (const o of chain.slice(0, -1)) {
      if (o.family === deepest.family && o.name !== o.family && !trail.includes(o.name)) trail.push(o.name);
    }
  }
  return (
    <div className="opening-name" aria-live="polite">
      <div className="opening-trail">{trail.join(' › ')}</div>
      <h1 key={deepest?.id ?? 'start'} className="opening-title">
        {deepest ? deepest.name : 'Starting position'}
        {deepest?.eco && <span className="eco">{deepest.eco}</span>}
      </h1>
    </div>
  );
}
