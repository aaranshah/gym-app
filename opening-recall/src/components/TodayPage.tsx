import { useStore } from '../lib/store';
import { learnedToday, linesToLearn } from '../lib/session';
import { repCards } from '../lib/cards';
import { dueCards } from '../lib/scheduler';

interface Props {
  onLearn: () => void;
  onReview: () => void;
  onRelearn: (cardId: string) => void;
  onLibrary: () => void;
}

/** Today: what is due and what is new (stage 6 adds the dashboard). */
export function TodayPage({ onLearn, onReview, onLibrary }: Props) {
  const rep = useStore((s) => s.rep);
  const cards = useStore((s) => s.cards);
  const learned = useStore((s) => s.learned);
  const settings = useStore((s) => s.settings);
  const newLines = linesToLearn(rep, 'w', cards).length + linesToLearn(rep, 'b', cards).length;
  const due = dueCards(repCards(rep, cards), Date.now()).length;
  const left = Math.max(0, settings.newPerDay - learnedToday(learned, Date.now()));
  return (
    <div className="page">
      <h1>Today</h1>
      <p>{due} due. {newLines} lines to learn; {left} left today.</p>
      <div className="actions">
        <button className="primary" disabled={!due} onClick={onReview}>Start review</button>
        <button className="primary" disabled={!newLines || !left} onClick={onLearn}>Learn next line</button>
        <button onClick={onLibrary}>Library</button>
      </div>
    </div>
  );
}
