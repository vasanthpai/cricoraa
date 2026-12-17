import { useSyncExternalStore } from 'react';

/** Whether a CSS media query matches now, updated as the window is resized. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Tailwind's `lg`: the computer layout (ADR 0020). */
export const DESKTOP = '(min-width: 1024px)';
