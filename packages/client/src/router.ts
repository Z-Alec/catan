import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

export function navigate(path: string): void {
  window.history.pushState(null, '', path);
  listeners.forEach((l) => l());
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export type Route =
  | { kind: 'home' }
  | { kind: 'room'; id: string }
  | { kind: 'dev'; screen: string }
  | { kind: 'notFound' };

export function parseRoute(path: string): Route {
  if (path === '/' || path === '') return { kind: 'home' };
  const room = /^\/room\/([\w-]+)\/?$/.exec(path);
  if (room?.[1]) return { kind: 'room', id: room[1] };
  const dev = /^\/dev\/([\w-]+)\/?$/.exec(path);
  if (dev?.[1]) return { kind: 'dev', screen: dev[1] };
  return { kind: 'notFound' };
}
