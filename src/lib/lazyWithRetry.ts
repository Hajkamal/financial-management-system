import { lazy, type ComponentType } from 'react';

const CHUNK_RELOAD_KEY = 'app:chunk-reload-at';
const RELOAD_COOLDOWN_MS = 10_000;

/**
 * `lazy()` with a recovery path for stale chunks.
 *
 * Every deployment replaces the hashed chunk files, so a tab that was opened before
 * the deploy fails to fetch the chunk it lazy-loads ("Failed to fetch dynamically
 * imported module") and the view never mounts. Reloading once picks up the new
 * index.html with the current hashes; the cooldown keeps a persistent failure from
 * turning into a reload loop.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (typeof window !== 'undefined') {
        try {
          const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0);
          if (!Number.isFinite(lastReload) || Date.now() - lastReload > RELOAD_COOLDOWN_MS) {
            window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
            window.location.reload();
            // Stay suspended while the browser unloads the document.
            return await new Promise<{ default: T }>(() => {});
          }
        } catch {
          // sessionStorage can be blocked; surface the original failure instead.
        }
      }
      throw error;
    }
  });
}
