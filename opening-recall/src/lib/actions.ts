import { db, type Snapshot } from './db';
import { addLine as addLineTo, pruneMove as pruneFrom } from './repertoire';
import { getState, setState } from './store';
import { DEFAULT_SETTINGS, localDate, type Activity, type CardState, type LearnedRow, type LogRow, type RepMove, type Settings, type WhyRow } from './types';
import { turnOf, type Color } from './pos';
import { learnCard } from './scheduler';

/** Run a write against IndexedDB; if storage fails, keep working in memory and say so. */
function persist(fn: () => Promise<unknown>) {
  if (getState().storage !== 'ok') return;
  fn().catch((e) => {
    console.warn('Storage failed', e);
    setState({ storage: 'unavailable' });
  });
}

export async function boot() {
  try {
    await db.open();
    const [rep, cards, logs, why, learned, activity, meta] = await Promise.all([
      db.rep.toArray(),
      db.cards.toArray(),
      db.log.toArray(),
      db.why.toArray(),
      db.learned.toArray(),
      db.activity.toArray(),
      db.meta.get('settings'),
    ]);
    setState({
      ready: true,
      rep,
      cards: new Map(cards.map((c) => [c.id, c])),
      logs,
      why,
      learned,
      activity: Object.fromEntries(activity.map((a) => [a.date, a])),
      settings: { ...DEFAULT_SETTINGS, ...((meta?.value as Partial<Settings>) ?? {}) },
    });
    // Ask the browser not to evict this site's data under storage pressure.
    void navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    console.warn('IndexedDB unavailable', e);
    setState({ ready: true, storage: 'unavailable' });
  }
}

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...getState().settings, ...patch };
  setState({ settings });
  persist(() => db.meta.put({ key: 'settings', value: settings }));
}

/** Add a line to a repertoire. Returns the result so the UI can show conflicts. */
export function addLine(color: Color, sans: string[], opts: { replace?: boolean; ideas?: (string | undefined)[] } = {}) {
  const res = addLineTo(getState().rep, color, sans, opts);
  if (res.added.length || res.removed.length) {
    setState({ rep: res.moves });
    persist(() => db.transaction('rw', db.rep, async () => {
      if (res.removed.length) await db.rep.bulkDelete(res.removed.map((m) => m.id));
      if (res.added.length) await db.rep.bulkPut(res.added);
    }));
  }
  return res;
}

export function pruneMove(id: string) {
  const res = pruneFrom(getState().rep, id);
  setState({ rep: res.moves });
  persist(() => db.rep.bulkDelete(res.removed.map((m) => m.id)));
  return res;
}

export function clearRepertoire(color: Color) {
  const removed = getState().rep.filter((m) => m.color === color);
  setState((s) => ({ rep: s.rep.filter((m) => m.color !== color) }));
  persist(() => db.rep.bulkDelete(removed.map((m) => m.id)));
}

export function bumpActivity(kind: keyof Omit<Activity, 'date'>, n = 1, ts = Date.now()) {
  const date = localDate(ts);
  const prev = getState().activity[date] ?? { date, reviews: 0, learned: 0, drills: 0, games: 0 };
  const next = { ...prev, [kind]: prev[kind] + n };
  setState((s) => ({ activity: { ...s.activity, [date]: next } }));
  persist(() => db.activity.put(next));
}

/** Save new or changed card states (after learning or a graded review). */
export function saveCards(states: CardState[]) {
  setState((s) => {
    const cards = new Map(s.cards);
    for (const c of states) cards.set(c.id, c);
    return { cards };
  });
  persist(() => db.cards.bulkPut(states));
}

export function addLog(rows: LogRow[]) {
  setState((s) => ({ logs: [...s.logs, ...rows] }));
  persist(() => db.log.bulkAdd(rows));
}

export function addWhy(row: WhyRow) {
  setState((s) => ({ why: [...s.why, row] }));
  persist(() => db.why.add(row));
}

export function addLearned(row: LearnedRow) {
  setState((s) => ({ learned: [...s.learned, row] }));
  persist(() => db.learned.add(row));
}

export function exportSnapshot(): Snapshot {
  const s = getState();
  return {
    app: 'opening-recall',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: s.settings,
    rep: s.rep,
    cards: [...s.cards.values()],
    log: s.logs,
    why: s.why,
    learned: s.learned,
    activity: Object.values(s.activity),
  };
}

/** Replace everything with a backup. Throws if the file is not a backup from this app. */
export async function importSnapshot(snap: Snapshot) {
  if (snap?.app !== 'opening-recall' || !Array.isArray(snap.rep) || !Array.isArray(snap.cards)) throw new Error('This file is not an Opening Recall backup.');
  setState({
    settings: { ...DEFAULT_SETTINGS, ...snap.settings },
    rep: snap.rep,
    cards: new Map(snap.cards.map((c) => [c.id, c])),
    logs: snap.log ?? [],
    why: snap.why ?? [],
    learned: snap.learned ?? [],
    activity: Object.fromEntries((snap.activity ?? []).map((a) => [a.date, a])),
  });
  persist(() =>
    db.transaction('rw', [db.rep, db.cards, db.log, db.why, db.learned, db.activity, db.meta], async () => {
      await Promise.all([db.rep.clear(), db.cards.clear(), db.log.clear(), db.why.clear(), db.learned.clear(), db.activity.clear()]);
      await db.rep.bulkPut(snap.rep);
      await db.cards.bulkPut(snap.cards);
      await db.log.bulkPut(snap.log ?? []);
      await db.why.bulkPut(snap.why ?? []);
      await db.learned.bulkPut(snap.learned ?? []);
      await db.activity.bulkPut(snap.activity ?? []);
      await db.meta.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, ...snap.settings } });
    }),
  );
}

export function resetProgress() {
  setState({ cards: new Map(), logs: [], why: [], learned: [], activity: {} });
  persist(() => Promise.all([db.cards.clear(), db.log.clear(), db.why.clear(), db.learned.clear(), db.activity.clear()]));
}

/** A line passed its clean recall passes: schedule every one of your moves on it that isn't yet. */
export function markLineLearned(color: Color, line: RepMove[], now = Date.now()) {
  const s = getState();
  const fresh = line.filter((m) => m.color === color && turnOf(m.fromKey) === color && !s.cards.has(m.id));
  saveCards(fresh.map((m) => learnCard({ id: m.id, color, key: m.fromKey, san: m.san }, now, s.settings.retention)));
  addLearned({ color, lineKey: line[line.length - 1].toKey, date: localDate(now), ts: now, relearn: false });
  bumpActivity('learned', 1, now);
  return fresh.length;
}

/** A leech was re-learned: clear its flag (its FSRS history is kept). */
export function markRelearned(cardId: string, now = Date.now()) {
  const st = getState().cards.get(cardId);
  if (!st) return;
  saveCards([{ ...st, leechBase: st.fsrs.lapses }]);
  addLearned({ color: st.color, lineKey: st.key, date: localDate(now), ts: now, relearn: true });
  bumpActivity('learned', 1, now);
}
