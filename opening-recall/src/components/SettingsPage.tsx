import { useState } from 'react';
import { exportSnapshot, importSnapshot, resetProgress, updateSettings } from '../lib/actions';
import type { Snapshot } from '../lib/db';
import { useSettings, useStore } from '../lib/store';
import { CopyBox } from './CopyBox';

export function SettingsPage() {
  const s = useSettings();
  const logs = useStore((st) => st.logs.length);
  const storage = useStore((st) => st.storage);
  const [backup, setBackup] = useState<string | null>(null);
  const [restoreText, setRestoreText] = useState('');
  const [confirm, setConfirm] = useState<'restore' | 'reset' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const restore = async () => {
    try {
      await importSnapshot(JSON.parse(restoreText) as Snapshot);
      setMsg('Backup restored.');
      setRestoreText('');
    } catch (e) {
      setMsg(e instanceof SyntaxError ? 'That is not valid JSON.' : (e as Error).message);
    }
    setConfirm(null);
  };

  return (
    <div className="page narrow settings">
      <h1>Settings</h1>

      <section className="panel">
        <h2>Learning</h2>
        <label className="field">
          <span>Target retention: <b>{Math.round(s.retention * 100)}%</b></span>
          <input type="range" min={80} max={95} step={1} value={Math.round(s.retention * 100)} onChange={(e) => updateSettings({ retention: Number(e.target.value) / 100 })} />
          <small className="muted">The chance you still remember a move when it comes up. Higher means more reviews: 95% costs roughly twice the reviews of 85%. Applies from each card's next review.</small>
        </label>
        <label className="field">
          <span>New lines per day: <b>{s.newPerDay}</b></span>
          <input type="range" min={1} max={10} step={1} value={s.newPerDay} onChange={(e) => updateSettings({ newPerDay: Number(e.target.value) })} />
          <small className="muted">Each new line brings reviews for weeks. Three to five a day keeps the load manageable.</small>
        </label>
        <label className="field">
          <span>Drop into the position: <b>{Math.round(s.dropInRate * 100)}%</b> of review runs</span>
          <input type="range" min={0} max={60} step={5} value={Math.round(s.dropInRate * 100)} onChange={(e) => updateSettings({ dropInRate: Number(e.target.value) / 100 })} />
          <small className="muted">The rest are played from move 1. Drop-ins teach you to recognise a position however you got there.</small>
        </label>
        <label className="field">
          <span>"Why is this played?" questions</span>
          <select value={s.whyRate} onChange={(e) => updateSettings({ whyRate: Number(e.target.value) })}>
            <option value={0}>Never</option>
            <option value={1 / 12}>About 1 in 12 answers</option>
            <option value={0.125}>About 1 in 8 answers</option>
            <option value={0.25}>About 1 in 4 answers</option>
          </select>
        </label>
        <label className="field">
          <span>Default depth when adding a library line</span>
          <select value={s.defaultDepth} onChange={(e) => updateSettings({ defaultDepth: Number(e.target.value) })}>
            <option value={4}>First 4 of my moves</option>
            <option value={8}>First 8 of my moves</option>
            <option value={12}>First 12 of my moves</option>
            <option value={0}>Full line</option>
          </select>
        </label>
      </section>

      <section className="panel">
        <h2>Board and sound</h2>
        <label className="field">
          <span>Theme</span>
          <span className="segmented" role="radiogroup" aria-label="Theme">
            {(['system', 'light', 'dark'] as const).map((t) => (
              <button key={t} role="radio" aria-checked={s.theme === t} className={s.theme === t ? 'on' : ''} onClick={() => updateSettings({ theme: t })}>
                {t === 'system' ? 'Match system' : t === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </span>
        </label>
        <label className="inline"><input type="checkbox" checked={!s.muted} onChange={(e) => updateSettings({ muted: !e.target.checked })} /> Move sounds</label>
        <label className="inline"><input type="checkbox" checked={s.showDests} onChange={(e) => updateSettings({ showDests: e.target.checked })} /> Show legal moves when a piece is picked up</label>
      </section>

      <section className="panel">
        <h2>Your data</h2>
        <p className="small muted">
          {storage === 'ok' ? 'Saved in this browser (IndexedDB).' : 'This browser is not saving data.'} {logs} reviews logged in full, so scheduling can later be tuned to your own memory. Back up now and then: browser data can be cleared.
        </p>
        <div className="row wrap">
          <button className="primary" onClick={() => setBackup(JSON.stringify(exportSnapshot()))}>Back up everything</button>
        </div>
        {backup && <CopyBox text={backup} filename={`opening-recall-${new Date().toISOString().slice(0, 10)}.json`} type="application/json" />}
        <h3>Restore a backup</h3>
        <textarea value={restoreText} onChange={(e) => setRestoreText(e.target.value)} rows={3} placeholder="Paste a backup here" aria-label="Backup to restore" />
        <label className="file">Or choose a backup file <input type="file" accept=".json,application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setRestoreText(await f.text()); }} /></label>
        <div className="confirm-row">
          {confirm === 'restore' ? (
            <>
              <span>Replace everything here with the backup?</span>
              <button className="danger-btn" onClick={restore}>Replace</button>
              <button onClick={() => setConfirm(null)}>Cancel</button>
            </>
          ) : (
            <button disabled={!restoreText.trim()} onClick={() => setConfirm('restore')}>Restore</button>
          )}
        </div>
        <div className="confirm-row">
          {confirm === 'reset' ? (
            <>
              <span>Forget all learning and review history? Your repertoire stays.</span>
              <button className="danger-btn" onClick={() => { resetProgress(); setConfirm(null); setMsg('Progress reset.'); }}>Reset progress</button>
              <button onClick={() => setConfirm(null)}>Keep it</button>
            </>
          ) : (
            <button className="link danger" onClick={() => setConfirm('reset')}>Reset learning progress</button>
          )}
        </div>
        {msg && <p className="flash" role="status">{msg}</p>}
      </section>

      <section className="panel">
        <h2>Keyboard</h2>
        <dl className="keys">
          <div><dt><span className="kbd">R</span> <span className="kbd">L</span></dt><dd>Start review / learn a line (Today)</dd></div>
          <div><dt><span className="kbd">H</span> <span className="kbd">S</span></dt><dd>Hint / show the answer (Review)</dd></div>
          <div><dt><span className="kbd">Enter</span> <span className="kbd">1</span>–<span className="kbd">3</span></dt><dd>Reveal the idea, then rate yourself (Why?)</dd></div>
          <div><dt><span className="kbd">Space</span> <span className="kbd">→</span></dt><dd>Pause / step the preview (Learn)</dd></div>
          <div><dt><span className="kbd">F</span></dt><dd>Flip the board</dd></div>
          <div><dt><span className="kbd">Esc</span></dt><dd>End a review or drill</dd></div>
        </dl>
      </section>
    </div>
  );
}
