import { useState } from 'react';
import { LIB } from '../data/library';
import { addLine } from '../lib/actions';
import { ideaFor } from '../lib/ideas';
import { edgeOf } from '../lib/library';
import { legalLine, parsePgn, repToPgn } from '../lib/pgn';
import { colorName, type Color } from '../lib/pos';
import { indexRep } from '../lib/repertoire';
import { getState } from '../lib/store';
import { CopyBox } from './CopyBox';

/** Export a repertoire as PGN (with variations and ideas), or import lines from PGN. */
export function PgnPanel({ color }: { color: Color }) {
  const [mode, setMode] = useState<'none' | 'export' | 'import'>('none');
  const [text, setText] = useState('');
  const [into, setInto] = useState<Color>(color);
  const [replace, setReplace] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const exportText = () => {
    const rep = getState().rep;
    const w = (m: { fromKey: string; san: string }) => edgeOf(LIB, m.fromKey, m.san)?.weight ?? 0;
    return repToPgn(indexRep(rep, color), color, (m) => ideaFor(m.fromKey, m.san), (a, b) => w(b) - w(a) || a.addedAt - b.addedAt);
  };

  const runImport = () => {
    const games = parsePgn(text);
    let lines = 0;
    let moves = 0;
    let conflicts = 0;
    const bad: string[] = [];
    for (const g of games) {
      if (g.headers.FEN || g.headers.SetUp === '1') {
        bad.push(`"${g.headers.Event ?? 'a game'}" starts from a set-up position`);
        continue;
      }
      for (const l of g.lines) {
        const legal = legalLine(l);
        if (!legal.ok) {
          bad.push(legal.error);
          continue;
        }
        const res = addLine(into, legal.sans, { replace, ideas: l.comments });
        if (res.conflicts.length && !replace) conflicts++;
        else {
          lines++;
          moves += res.added.length;
        }
      }
    }
    if (!games.length) {
      setResult('No moves found. Paste PGN text such as "1. e4 c5 2. Nf3 d6 (2... Nc6) 3. d4".');
      return;
    }
    setResult(
      `Imported ${lines} ${lines === 1 ? 'line' : 'lines'} (${moves} new moves) into your ${colorName(into)} repertoire.` +
        (conflicts ? ` ${conflicts} ${conflicts === 1 ? 'line asks' : 'lines ask'} for a different move than one you already play and ${conflicts === 1 ? 'was' : 'were'} skipped; tick "replace" to use the PGN's moves.` : '') +
        (bad.length ? ` Skipped ${bad.length}: ${bad.slice(0, 2).join('; ')}${bad.length > 2 ? '…' : ''}` : ''),
    );
  };

  return (
    <div className="panel">
      <h3>PGN</h3>
      <div className="row wrap">
        <button className={mode === 'export' ? 'on-btn' : ''} onClick={() => setMode(mode === 'export' ? 'none' : 'export')}>Export {colorName(color)}</button>
        <button className={mode === 'import' ? 'on-btn' : ''} onClick={() => { setMode(mode === 'import' ? 'none' : 'import'); setInto(color); setResult(null); }}>Import PGN</button>
      </div>
      {mode === 'export' && <CopyBox text={exportText()} filename={`repertoire-${color === 'w' ? 'white' : 'black'}.pgn`} type="application/x-chess-pgn" />}
      {mode === 'import' && (
        <div className="import">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="Paste PGN here: variations and {comments} are kept" aria-label="PGN to import" />
          <label className="file">
            Or choose a .pgn file <input type="file" accept=".pgn,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
          </label>
          <div className="row wrap">
            <span className="segmented small" role="radiogroup" aria-label="Import into">
              {(['w', 'b'] as Color[]).map((c) => (
                <button key={c} role="radio" aria-checked={into === c} className={into === c ? 'on' : ''} onClick={() => setInto(c)}>Into {colorName(c)}</button>
              ))}
            </span>
            <label className="inline"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace my moves where they differ</label>
          </div>
          <button className="primary" disabled={!text.trim()} onClick={runImport}>Import</button>
          {result && <p className="flash" role="status">{result}</p>}
        </div>
      )}
    </div>
  );
}
