import { useEffect, useState } from 'react';

/**
 * The bundled movie archive is about half of the app's JavaScript. The browser only needs it
 * for autocomplete and as an offline fallback, so it is downloaded as a separate chunk after
 * the first screen is up instead of blocking the initial page load.
 */

type MovieDataModule = typeof import('./movies');
export type CatalogItem = MovieDataModule['POPULAR_TITLES_CATALOG'][number];

let modulePromise: Promise<MovieDataModule> | null = null;
let loadedCatalog: CatalogItem[] = [];
const listeners = new Set<(catalog: CatalogItem[]) => void>();

export function loadMovieData(): Promise<MovieDataModule> {
  if (!modulePromise) {
    modulePromise = import('./movies').then((mod) => {
      loadedCatalog = mod.POPULAR_TITLES_CATALOG;
      listeners.forEach((fn) => fn(loadedCatalog));
      return mod;
    });
    modulePromise.catch(() => {
      // Allow a retry after a failed chunk download
      modulePromise = null;
    });
  }
  return modulePromise;
}

/** The autocomplete catalog if it has loaded, otherwise an empty list. */
export function getLoadedCatalog(): CatalogItem[] {
  return loadedCatalog;
}

/** React hook: the autocomplete catalog, re-rendering once it finishes loading. */
export function usePopularTitlesCatalog(): CatalogItem[] {
  const [catalog, setCatalog] = useState<CatalogItem[]>(loadedCatalog);
  useEffect(() => {
    if (loadedCatalog.length > 0 && catalog !== loadedCatalog) setCatalog(loadedCatalog);
    listeners.add(setCatalog);
    loadMovieData().catch(() => {});
    return () => {
      listeners.delete(setCatalog);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return catalog;
}
