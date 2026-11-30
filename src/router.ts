import { useSyncExternalStore } from 'react';

// 정적 파일로 어디에 올려도 돌도록 주소의 # 뒤만 쓴다.
export type Route = { name: 'home' } | { name: 'new' } | { name: 'edit'; id: string } | { name: 'images' } | { name: 'pdf' } | { name: 'settings' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (parts[0]) {
    case 'new':
      return { name: 'new' };
    case 'edit':
      return parts[1] ? { name: 'edit', id: parts[1] } : { name: 'home' };
    case 'images':
      return { name: 'images' };
    case 'pdf':
      return { name: 'pdf' };
    case 'settings':
      return { name: 'settings' };
    default:
      return { name: 'home' };
  }
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

export function navigate(path: string): void {
  window.location.hash = path;
}
