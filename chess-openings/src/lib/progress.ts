import type { Color } from './tree';

export interface OpeningStats {
  attempts: number;
  completed: number;
  /** User moves found without help. */
  correct: number;
  /** User moves that needed a retry, the answer, or a hint. */
  missed: number;
  last: number;
}

export interface LineStats {
  attempts: number;
  clean: number;
  last: number;
}

export interface ReviewItem {
  /** Node id (SAN path) of the position where the user has to find the move. */
  nodeId: string;
  /** Position the review run aims for (defaults to nodeId); keeps reviews inside the opening that was drilled. */
  targetId?: string;
  color: Color;
  openingId: string;
  /** Leitner box: 0 = just failed. */
  box: number;
  due: number;
  lapses: number;
  added: number;
}

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  muted: boolean;
  weighted: boolean;
  showDests: boolean;
  engineLevel: number;
  librarySort: 'family' | 'popular';
}

export interface Progress {
  v: 1;
  openings: Record<string, OpeningStats>;
  lines: Record<string, LineStats>;
  review: Record<string, ReviewItem>;
  settings: Settings;
}

const KEY = 'opening-trainer:v1';
const DAY = 24 * 60 * 60 * 1000;
/** Days until the next review for each Leitner box. */
export const INTERVALS = [0, 1, 3, 7, 16, 35, 90];

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  muted: false,
  weighted: true,
  showDests: true,
  engineLevel: 4,
  librarySort: 'family',
};

export function emptyProgress(): Progress {
  return { v: 1, openings: {}, lines: {}, review: {}, settings: { ...DEFAULT_SETTINGS } };
}

export function loadProgress(storage: Storage | undefined = globalThis.localStorage): Progress {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw) as Progress;
    if (p.v !== 1) return emptyProgress();
    return { ...emptyProgress(), ...p, settings: { ...DEFAULT_SETTINGS, ...p.settings } };
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(p: Progress, storage: Storage | undefined = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or unavailable: progress stays in memory */
  }
}

export function reviewKey(color: Color, nodeId: string) {
  return `${color}|${nodeId}`;
}

export interface RunResult {
  openingId: string;
  /** Per-opening move counts; a run may touch several named variations. */
  moves: { openingId: string; correct: boolean }[];
  completed: boolean;
  leafId: string | null;
  color: Color;
  mistakeNodes: { nodeId: string; openingId: string; targetId?: string }[];
  /** Set when this run was a review of that item. */
  reviewKey?: string;
}

/** Fold a finished (or abandoned) run into the stored progress. Pure: returns a new object. */
export function recordRun(p: Progress, run: RunResult, now = Date.now()): Progress {
  const next: Progress = {
    ...p,
    openings: { ...p.openings },
    lines: { ...p.lines },
    review: { ...p.review },
  };
  const bump = (id: string) => (next.openings[id] = { ...(next.openings[id] ?? { attempts: 0, completed: 0, correct: 0, missed: 0, last: 0 }) });

  const target = bump(run.openingId);
  target.attempts++;
  if (run.completed) target.completed++;
  target.last = now;
  for (const m of run.moves) {
    const s = next.openings[m.openingId] ?? bump(m.openingId);
    if (m.correct) s.correct++;
    else s.missed++;
    s.last = now;
  }

  if (run.leafId && run.completed) {
    const l = { ...(next.lines[run.leafId] ?? { attempts: 0, clean: 0, last: 0 }) };
    l.attempts++;
    if (run.mistakeNodes.length === 0) l.clean++;
    l.last = now;
    next.lines[run.leafId] = l;
  }

  // Review queue: every mistake schedules its position for review right away.
  for (const m of run.mistakeNodes) {
    const key = reviewKey(run.color, m.nodeId);
    const prev = next.review[key];
    next.review[key] = {
      nodeId: m.nodeId,
      targetId: m.targetId,
      color: run.color,
      openingId: m.openingId,
      box: 0,
      due: prev && run.reviewKey === key ? now + 10 * 60 * 1000 : now,
      lapses: (prev?.lapses ?? 0) + (prev ? 1 : 0),
      added: prev?.added ?? now,
    };
  }
  // A clean review promotes the item to the next box.
  if (run.reviewKey && run.completed && run.mistakeNodes.length === 0) {
    const item = next.review[run.reviewKey];
    if (item) {
      const box = Math.min(item.box + 1, INTERVALS.length - 1);
      next.review[run.reviewKey] = { ...item, box, due: now + INTERVALS[box] * DAY };
    }
  }
  return next;
}

export function dueReviews(p: Progress, now = Date.now()): ReviewItem[] {
  return Object.values(p.review)
    .filter((r) => r.due <= now)
    .sort((a, b) => a.due - b.due);
}

export function accuracy(s: OpeningStats | undefined): number | null {
  if (!s) return null;
  const t = s.correct + s.missed;
  return t ? s.correct / t : null;
}
