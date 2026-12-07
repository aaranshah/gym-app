import { useCallback, useEffect, useState } from 'react';
import { Library } from './components/Library';
import { ProgressView } from './components/ProgressView';
import { TrainView, type Session } from './components/TrainView';
import { LIBRARY } from './lib/library';
import { dueReviews, emptyProgress, loadProgress, recordRun, saveProgress, type Progress, type ReviewItem, type RunResult, type Settings } from './lib/progress';
import { setMuted } from './lib/sound';
import type { Color, Opening } from './lib/tree';
import type { Mode } from './lib/trainer';

type View = 'library' | 'train' | 'progress';

let sessionCounter = 0;

function pickRandomOpening(): Opening {
  // Skip the broad structural entries (1.e4, 1.e4 e5, ...) so the surprise is a real opening.
  const pool = LIBRARY.openings.filter((o) => o.node.ply >= 3 && o.lineCount > 0);
  const total = pool.reduce((s, o) => s + o.popularity, 0);
  let r = Math.random() * total;
  for (const o of pool) {
    r -= o.popularity;
    if (r <= 0) return o;
  }
  return pool[pool.length - 1];
}

const randomColor = (): Color => (Math.random() < 0.5 ? 'w' : 'b');

export function App() {
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [view, setView] = useState<View>('library');
  const [session, setSession] = useState<Session | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const settings = progress.settings;

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);
  useEffect(() => {
    setMuted(settings.muted);
  }, [settings.muted]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Theme: follow the system unless the user picked one.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = settings.theme;
  }, [settings.theme]);

  // Each new run (and each switch of tab) starts at the top of the page.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [session?.key, view]);

  // Recomputed on every render (cheap); the minute tick below keeps the badge fresh while idle.
  const due = dueReviews(progress, Date.now()).filter((r) => LIBRARY.nodes.has(r.nodeId));
  void now;

  const updateSettings = useCallback((s: Partial<Settings>) => setProgress((p) => ({ ...p, settings: { ...p.settings, ...s } })), []);
  const onRecord = useCallback((run: RunResult) => {
    setProgress((p) => recordRun(p, run));
    setNow(Date.now());
  }, []);

  const start = (opening: Opening, color: Color | 'random', mode: Mode, extra: Partial<Session> = {}) => {
    setSession({
      key: ++sessionCounter,
      target: opening.node,
      color: color === 'random' ? randomColor() : color,
      mode,
      seen: new Set(),
      preferNew: false,
      ...extra,
    });
    setView('train');
  };

  const startRandom = () => start(pickRandomOpening(), 'random', 'drill', { random: true });

  const startReview = (item?: ReviewItem) => {
    const r = item ?? due[0];
    if (!r) return;
    const node = LIBRARY.nodes.get(r.targetId ?? r.nodeId) ?? LIBRARY.nodes.get(r.nodeId);
    if (!node) return;
    setSession({
      key: ++sessionCounter,
      target: node,
      color: r.color,
      mode: 'drill',
      seen: new Set(),
      preferNew: false,
      reviewKey: `${r.color}|${r.nodeId}`,
    });
    setView('train');
  };

  const restart = (opts: { preferNew: boolean; mode?: Mode; color?: Color }) => {
    if (!session) return;
    setSession({ ...session, key: ++sessionCounter, preferNew: opts.preferNew, mode: opts.mode ?? session.mode, color: opts.color ?? session.color });
  };

  const cycleTheme = () => {
    const order: Settings['theme'][] = ['system', 'light', 'dark'];
    updateSettings({ theme: order[(order.indexOf(settings.theme) + 1) % order.length] });
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setView('library')}>
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M5 3h4v4H5zm10 0h4v4h-4zM9 7h6v4H9zm-4 4h4v4H5zm10 0h4v4h-4zM9 15h6v4H9z" opacity=".9"/></svg>
          </span>
          Opening Trainer
        </button>
        <nav className="tabs" aria-label="Main">
          <button className={view === 'library' ? 'on' : ''} aria-current={view === 'library' ? 'page' : undefined} onClick={() => setView('library')}>Library</button>
          <button className={view === 'train' ? 'on' : ''} aria-current={view === 'train' ? 'page' : undefined} onClick={() => setView('train')}>Train</button>
          <button className={view === 'progress' ? 'on' : ''} aria-current={view === 'progress' ? 'page' : undefined} onClick={() => setView('progress')}>
            Progress{due.length > 0 && <span className="badge" aria-label={`${due.length} due`}>{due.length}</span>}
          </button>
        </nav>
        <div className="toggles">
          <button onClick={() => updateSettings({ muted: !settings.muted })} aria-pressed={settings.muted} title={settings.muted ? 'Sound off' : 'Sound on'}>
            {settings.muted ? 'Sound off' : 'Sound on'}
          </button>
          <button onClick={cycleTheme} title="Theme">
            {settings.theme === 'system' ? 'Auto theme' : settings.theme === 'light' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <main>
        {view === 'library' && (
          <Library
            progress={progress}
            dueCount={due.length}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onStart={(o, c, m) => start(o, c, m)}
            onRandom={startRandom}
            onReview={() => startReview()}
            sort={settings.librarySort}
            onSort={(librarySort) => updateSettings({ librarySort })}
          />
        )}
        {view === 'train' &&
          (session ? (
            <TrainView
              key={session.key}
              session={session}
              settings={settings}
              dueCount={due.length}
              onSettings={updateSettings}
              onRecord={onRecord}
              onRestart={restart}
              onRandom={startRandom}
              onNextReview={() => startReview()}
              onLibrary={() => setView('library')}
            />
          ) : (
            <div className="empty-train">
              <h1>No line in progress</h1>
              <p>Pick an opening in the library, or let the app choose one for you.</p>
              <div className="row">
                <button className="primary" onClick={() => setView('library')}>Open the library</button>
                <button onClick={startRandom}>Surprise me</button>
              </div>
            </div>
          ))}
        {view === 'progress' && (
          <ProgressView
            progress={progress}
            onReview={startReview}
            onOpen={(id) => {
              setSelectedId(id);
              setView('library');
            }}
            onReset={() => setProgress({ ...emptyProgress(), settings })}
          />
        )}
      </main>
      <footer className="foot">
        <span>
          {LIBRARY.openings.length} openings, {LIBRARY.root.leafCount} lines. Progress is saved in this browser.
        </span>
        <label className="inline">
          <input type="checkbox" checked={settings.weighted} onChange={(e) => updateSettings({ weighted: e.target.checked })} />
          Bot favours popular lines
        </label>
        <label className="inline">
          <input type="checkbox" checked={settings.showDests} onChange={(e) => updateSettings({ showDests: e.target.checked })} />
          Show legal moves
        </label>
      </footer>
    </div>
  );
}
