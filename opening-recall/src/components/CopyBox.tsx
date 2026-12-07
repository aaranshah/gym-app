import { useState } from 'react';

/** Read-only text with Copy and Download buttons (download may be blocked in embedded viewers; Copy always works). */
export function CopyBox({ text, filename, type }: { text: string; filename: string; type: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('Copied.');
    } catch {
      setCopied('Copy failed: select the text and copy it by hand.');
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <div className="copybox">
      <textarea readOnly value={text} rows={8} onFocus={(e) => e.currentTarget.select()} aria-label={filename} />
      <div className="row">
        <button className="primary" onClick={copy}>Copy</button>
        <button onClick={download}>Download {filename}</button>
        {copied && <span className="small muted" role="status">{copied}</span>}
      </div>
    </div>
  );
}
