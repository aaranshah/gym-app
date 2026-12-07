import { useState } from 'react';
import { addWhy } from '../lib/actions';
import { useKeys } from '../lib/keys';

interface Props {
  cardId: string;
  san: string;
  idea: string;
  moveNo: string;
  onDone: () => void;
}

/** Self-explanation: say why the move is played before the idea is revealed, then rate yourself. */
export function WhyCheck({ cardId, san, idea, moveNo, onDone }: Props) {
  const [answer, setAnswer] = useState('');
  const [shown, setShown] = useState(false);
  const rate = (self: number) => {
    addWhy({ cardId, answer: answer.trim(), self, ts: Date.now() });
    onDone();
  };
  useKeys(shown ? { '1': () => rate(2), '2': () => rate(1), '3': () => rate(0) } : { Enter: () => setShown(true) });
  return (
    <div className="note why-check" role="dialog" aria-label="Why is this played?">
      <strong>Correct. Why is {moveNo} {san} played here?</strong>
      {!shown ? (
        <>
          <p>Say it to yourself or type it. Explaining the idea makes the move stick.</p>
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Optional: your reason"
            rows={2}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                setShown(true);
              }
            }}
          />
          <div className="row">
            <button className="primary" onClick={() => setShown(true)}>Reveal the idea <span className="kbd">Enter</span></button>
            <button className="ghost" onClick={onDone}>Skip</button>
          </div>
        </>
      ) : (
        <>
          {answer.trim() && <p className="your-answer">You said: {answer.trim()}</p>}
          <p className="idea-text">{idea}</p>
          <p className="small">How close were you?</p>
          <div className="row">
            <button onClick={() => rate(2)}>Knew it <span className="kbd">1</span></button>
            <button onClick={() => rate(1)}>Partly <span className="kbd">2</span></button>
            <button onClick={() => rate(0)}>Didn't know <span className="kbd">3</span></button>
          </div>
        </>
      )}
    </div>
  );
}
