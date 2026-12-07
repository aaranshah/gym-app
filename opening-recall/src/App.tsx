import { useEffect, useState } from 'react';
import { LearnView } from './components/LearnView';
import { LibraryPage } from './components/LibraryPage';
import { DrillView } from './components/DrillView';
import { PlayView } from './components/PlayView';
import { SettingsPage } from './components/SettingsPage';
import { ReviewView } from './components/ReviewView';
import { TodayPage } from './components/TodayPage';
import { RepertoirePage } from './components/RepertoirePage';
import { boot, updateSettings } from './lib/actions';
import { setMuted } from './lib/sound';
import { getState, useSettings, useStore } from './lib/store';
import { indexRep, pathTo } from './lib/repertoire';
import { learnedToday, linesToLearn } from './lib/session';
import type { Color } from './lib/pos';
import type { RepMove } from './lib/types';

export type Session =
  | { kind: 'learn'; key: number; color: Color; line: RepMove[]; relearnId?: string }
  | { kind: 'review'; key: number };

let sessionKey = 0;

/** The next line to learn: keep to the same colour (and so the same block of openings) while it has lines. */
export function nextLine(prefer?: Color): { color: Color; line: RepMove[] } | null {
  const s = getState();
  for (const c of prefer === 'b' ? (['b', 'w'] as Color[]) : (['w', 'b'] as Color[])) {
    const lines = linesToLearn(s.rep, c, s.cards);
    if (lines.length) return { color: c, line: lines[0] };
  }
  return null;
}

/** The path to a card plus the card's own move, for re-learning it. */
function lineToCard(cardId: string): { color: Color; line: RepMove[] } | null {
  const s = getState();
  const m = s.rep.find((x) => x.id === cardId);
  if (!m) return null;
  const path = pathTo(indexRep(s.rep, m.color), m.fromKey);
  return path ? { color: m.color, line: [...path, m] } : null;
}

const TABS = [
  ['today', 'Today'],
  ['repertoire', 'Repertoire'],
  ['library', 'Library'],
  ['play', 'Play it out'],
  ['drill', 'Drill'],
  ['settings', 'Settings'],
] as const;
type Tab = (typeof TABS)[number][0];

function readHash(): Tab {
  const h = location.hash.slice(1);
  return (TABS.find(([t]) => t === h)?.[0] ?? 'today') as Tab;
}

export function App() {
  const ready = useStore((s) => s.ready);
  const storage = useStore((s) => s.storage);
  const settings = useSettings();
  const [tab, setTabState] = useState<Tab>(readHash);
  const [libSel, setLibSel] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const learnedCount = useStore((s) => learnedToday(s.learned, Date.now()));

  const startLearn = (prefer?: Color) => {
    const next = nextLine(prefer);
    setSession(next ? { kind: 'learn', key: ++sessionKey, ...next } : null);
  };
  const startRelearn = (cardId: string) => {
    const l = lineToCard(cardId);
    if (l) setSession({ kind: 'learn', key: ++sessionKey, ...l, relearnId: cardId });
  };
  const startReview = () => setSession({ kind: 'review', key: ++sessionKey });

  useEffect(() => {
    void boot();
    const on = () => setTabState(readHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    setMuted(settings.muted);
  }, [settings.muted]);
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = settings.theme;
  }, [settings.theme]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  const go = (t: Tab) => {
    if (location.hash.slice(1) !== t) location.hash = t;
    setTabState(t);
    setSession(null);
  };
  const exit = () => setSession(null);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#today" onClick={() => go('today')}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M5 3h4v4H5zm10 0h4v4h-4zM9 7h6v4H9zm-4 4h4v4H5zm10 0h4v4h-4zM9 15h6v4H9z" /></svg>
          Opening Recall
        </a>
        <nav className="tabs" aria-label="Main">
          {TABS.map(([t, label]) => (
            <a key={t} href={`#${t}`} className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}>
              {label}
            </a>
          ))}
        </nav>
        <div className="toggles">
          <button onClick={() => updateSettings({ muted: !settings.muted })} aria-pressed={settings.muted}>{settings.muted ? 'Sound off' : 'Sound on'}</button>
        </div>
      </header>
      {storage === 'unavailable' && <div className="storage-warning" role="alert">This browser isn't letting the app save. Everything works, but progress is lost when you close the page. Use Settings → Back up to keep it.</div>}
      <main>
        {!ready ? (
          <p className="muted">Loading…</p>
        ) : session?.kind === 'learn' ? (
          <LearnView
            key={session.key}
            color={session.color}
            line={session.line}
            relearnId={session.relearnId}
            onExit={exit}
            doneActions={
              <>
                {!session.relearnId && learnedCount < settings.newPerDay && nextLine(session.color) && (
                  <button className="primary" onClick={() => startLearn(session.color)}>Learn the next line</button>
                )}
                <button onClick={exit}>Back to today</button>
              </>
            }
          />
        ) : session?.kind === 'review' ? (
          <ReviewView
            key={session.key}
            onExit={exit}
            doneActions={(dueNow) => (
              <>
                {dueNow > 0 && <button className="primary" onClick={startReview}>Review {dueNow} more</button>}
                <button onClick={exit}>Back to today</button>
              </>
            )}
          />
        ) : tab === 'today' ? (
          <TodayPage onLearn={() => startLearn()} onReview={startReview} onRelearn={startRelearn} onLibrary={() => go('library')} />
        ) : tab === 'repertoire' ? (
          <RepertoirePage onLibrary={() => go('library')} onRelearn={startRelearn} />
        ) : tab === 'library' ? (
          <LibraryPage selectedId={libSel} onSelect={setLibSel} />
        ) : tab === 'play' ? (
          <PlayView />
        ) : tab === 'drill' ? (
          <DrillView />
        ) : (
          <SettingsPage />
        )}
      </main>
    </div>
  );
}
