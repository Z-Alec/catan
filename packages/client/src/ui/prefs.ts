import { useSyncExternalStore } from 'react';

export interface Prefs {
  volume: number;
  muted: boolean;
  shortcuts: boolean;
}

const KEY = 'hexlands:prefs';
const DEFAULTS: Prefs = { volume: 70, muted: false, shortcuts: true };
const listeners = new Set<() => void>();

function load(): Prefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof raw === 'object' && raw !== null ? { ...DEFAULTS, ...(raw as Partial<Prefs>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let current = load();

export function prefs(): Prefs {
  return current;
}

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, prefs);
}
