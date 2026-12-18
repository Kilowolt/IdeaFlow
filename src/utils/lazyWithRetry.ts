import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_GUARD_KEY = 'ideaflow_chunk_reload_at';

export function isDynamicImportFetchError(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|error loading dynamically imported module/i.test(
    message
  );
}

/**
 * Wraps React.lazy with automatic retry + backoff for transient dev-server / network
 * hiccups and a single guarded reload if stale chunk URLs remain after a rebuild.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    const delays = [400, 1000, 2000, 3500];
    let lastError: unknown;

    for (let attempt = 0; attempt <= delays.length; attempt += 1) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportFetchError(err)) {
          throw err;
        }
        if (attempt < delays.length) {
          await new Promise((resolve) => window.setTimeout(resolve, delays[attempt]));
        }
      }
    }

    try {
      const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
      if (!lastReload || Date.now() - lastReload > 15_000) {
        window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
        return await new Promise<never>(() => {});
      }
    } catch {
      // sessionStorage may be unavailable in restricted iframe contexts
    }

    throw lastError;
  });
}
