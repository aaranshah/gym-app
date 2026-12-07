import { useSyncExternalStore } from 'react';
import type { AppState, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';

/**
 * A tiny global store. Everything lives in memory for instant reads; actions (actions.ts)
 * update it immutably and write through to IndexedDB (db.ts).
 */
let state: AppState = {
  ready: false,
  storage: 'ok',
  settings: { ...DEFAULT_SETTINGS },
  rep: [],
  cards: new Map(),
  logs: [],
  why: [],
  learned: [],
  activity: {},
};
const listeners = new Set<() => void>();

export const getState = () => state;
export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  for (const l of listeners) l();
}
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}
export const useSettings = (): Settings => useStore((s) => s.settings);
