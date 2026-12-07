import Dexie, { type Table } from 'dexie';
import type { Activity, CardState, LearnedRow, LogRow, RepMove, Settings, WhyRow } from './types';

/** IndexedDB via Dexie: the repertoire, card states and the full review log. */
export class RecallDB extends Dexie {
  rep!: Table<RepMove, string>;
  cards!: Table<CardState, string>;
  log!: Table<LogRow, number>;
  why!: Table<WhyRow, number>;
  learned!: Table<LearnedRow, number>;
  activity!: Table<Activity, string>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(name = 'opening-recall') {
    super(name);
    this.version(1).stores({
      rep: 'id, color',
      cards: 'id, color',
      log: '++id, cardId, review',
      why: '++id, cardId',
      learned: '++id, date',
      activity: 'date',
      meta: 'key',
    });
  }
}

export const db = new RecallDB();

export interface Snapshot {
  app: 'opening-recall';
  version: 1;
  exportedAt: string;
  settings: Settings;
  rep: RepMove[];
  cards: CardState[];
  log: LogRow[];
  why: WhyRow[];
  learned: LearnedRow[];
  activity: Activity[];
}
