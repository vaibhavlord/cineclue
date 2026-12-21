import { Movie, MovieFilters } from '../types/movie';
import { loadMovieData } from '../data/movieDataLoader';
import { DEFAULT_FILTERS } from '../data/filterOptions';
import { matchesMovieFilters, normalizeTitle, selectNonRepeatingMovie } from '../game/rules';

const SEEN_MOVIES_STORAGE_KEY = 'cineclue_seen_tmdb_ids_v1';
const SEEN_TITLES_STORAGE_KEY = 'cineclue_seen_titles_v1';

// In-memory seen tracking ensures non-repetition even on devices/webviews where localStorage is restricted
const inMemorySeenIds = new Set<string>();
const inMemorySeenTitles = new Set<string>();

function normalizeMovieId(id: string): string {
  return id.trim().replace(/^tmdb-/, '');
}

export function getSeenMovieTitles(): string[] {
  const combined = new Set<string>(inMemorySeenTitles);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(SEEN_TITLES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.trim()) {
              const norm = normalizeTitle(item);
              if (norm) {
                combined.add(norm);
                inMemorySeenTitles.add(norm);
              }
            }
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return Array.from(combined);
}

export function getSeenMovieIds(): string[] {
  const combined = new Set<string>(inMemorySeenIds);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(SEEN_MOVIES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.trim()) {
              const id = item.trim();
              combined.add(id);
              inMemorySeenIds.add(id);
            }
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return Array.from(combined);
}

export function markMovieAsSeen(id: string, title?: string): void {
  if (!id) return;
  const trimmedId = id.trim();
  inMemorySeenIds.add(trimmedId);

  let normTitle = '';
  if (title) {
    normTitle = normalizeTitle(title);
    if (normTitle) inMemorySeenTitles.add(normTitle);
  }

  if (typeof window === 'undefined') return;
  try {
    const norm = normalizeMovieId(trimmedId);
    const seen = getSeenMovieIds().filter((s) => s !== trimmedId && s !== norm);
    seen.push(trimmedId);
    while (seen.length > 500) {
      seen.shift();
    }
    localStorage.setItem(SEEN_MOVIES_STORAGE_KEY, JSON.stringify(seen));

    if (normTitle) {
      const seenTitles = getSeenMovieTitles().filter((t) => t !== normTitle);
      seenTitles.push(normTitle);
      while (seenTitles.length > 500) {
        seenTitles.shift();
      }
      localStorage.setItem(SEEN_TITLES_STORAGE_KEY, JSON.stringify(seenTitles));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function resetSeenMovies(): void {
  inMemorySeenIds.clear();
  inMemorySeenTitles.clear();
  clearMoviePrefetchCache();
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SEEN_MOVIES_STORAGE_KEY);
    localStorage.removeItem(SEEN_TITLES_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

let cachedNextMovie: Movie | null = null;
let cachedFiltersKey = '';
let prefetchGeneration = 0;
// The prefetch request currently in flight, so a fast "Next Movie" click can reuse it
// instead of firing a second, slower request.
let inflightPrefetch: { key: string; generation: number; promise: Promise<Movie | null> } | null = null;

// How many recently seen ids/titles are sent to the server so it never serves them again
const MAX_EXCLUDED_IDS = 400;
const MAX_EXCLUDED_TITLES = 150;

/** Download a movie's 5 scene photos in the background so they appear instantly. */
export function preloadMovieImages(movie: Movie | null | undefined): void {
  if (typeof window === 'undefined' || !movie?.screenshots) return;
  for (const url of movie.screenshots) {
    if (!url) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

function buildFilterKey(filters?: MovieFilters): string {
  if (!filters) return '|';
  const countries = [...(filters.countries || [])]
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean)
    .sort()
    .join(',');
  const decades = [...(filters.decades || [])]
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join(',');
  return `${countries}|${decades}`;
}

export function clearMoviePrefetchCache(): void {
  cachedNextMovie = null;
  cachedFiltersKey = '';
  prefetchGeneration += 1;
  inflightPrefetch = null;
}

function isUsableCachedMovie(movie: Movie | null, excluded: string[], filters: MovieFilters): movie is Movie {
  return Boolean(
    movie &&
      !isMovieAlreadyExcluded(movie, excluded) &&
      matchesMovieFilters(movie, filters)
  );
}

function isMovieAlreadyExcluded(movie: Movie, excludedIds: Iterable<string>): boolean {
  const rawId = movie.id.trim();
  const cleanId = normalizeMovieId(rawId);
  const normTitle = normalizeTitle(movie.title);

  for (const ex of excludedIds) {
    if (!ex) continue;
    const exTrim = ex.trim();
    const exClean = normalizeMovieId(exTrim);
    if (exTrim === rawId || exClean === cleanId || `tmdb-${exClean}` === rawId) {
      return true;
    }
  }

  if (normTitle && inMemorySeenTitles.has(normTitle)) {
    return true;
  }

  return false;
}

/**
 * Fetches a fresh, random, unrepeated movie from TMDB matching active filters.
 */
export async function fetchRandomTmdbMovie(
  customExcludeIds: string[] = [],
  filters: MovieFilters = DEFAULT_FILTERS
): Promise<Movie> {
  const activeFilters: MovieFilters = {
    countries: filters?.countries || [],
    decades: filters?.decades || [],
  };
  const currentKey = buildFilterKey(activeFilters);
  const seenIds = getSeenMovieIds();
  const seenTitles = getSeenMovieTitles();
  const allExcluded = Array.from(new Set([...seenIds, ...customExcludeIds]));

  const takeMovie = (movie: Movie): Movie => {
    cachedNextMovie = null;
    markMovieAsSeen(movie.id, movie.title);
    prefetchNextTmdbMovie([...allExcluded, movie.id], activeFilters);
    return movie;
  };

  // 1. If we already have a pre-fetched movie matching active filters and not excluded, use it
  if (cachedFiltersKey === currentKey && isUsableCachedMovie(cachedNextMovie, allExcluded, activeFilters)) {
    return takeMovie(cachedNextMovie);
  }

  // 2. A prefetch for these filters is still loading: wait for it rather than starting over
  if (inflightPrefetch && inflightPrefetch.key === currentKey) {
    const pending = inflightPrefetch;
    const prefetched = await pending.promise;
    if (pending.generation === prefetchGeneration && isUsableCachedMovie(prefetched, allExcluded, activeFilters)) {
      return takeMovie(prefetched);
    }
  }

  // Clear any stale cached movie that did not match current filters or exclusions
  cachedNextMovie = null;

  const excludeParam = allExcluded.slice(-MAX_EXCLUDED_IDS).join(',');
  const excludeTitlesParam = seenTitles.slice(-MAX_EXCLUDED_TITLES).map((t) => encodeURIComponent(t)).join('|');

  const queryParams = new URLSearchParams();
  if (excludeParam) queryParams.set('exclude', excludeParam);
  if (excludeTitlesParam) queryParams.set('excludeTitles', excludeTitlesParam);
  if (activeFilters.countries.length > 0) {
    queryParams.set('countries', activeFilters.countries.join(','));
  }
  if (activeFilters.decades.length > 0) {
    queryParams.set('decades', activeFilters.decades.join(','));
  }
  // Cache-busting timestamp prevents intermediate proxies/browsers from caching GET responses across rounds
  queryParams.set('_t', String(Date.now()));

  try {
    const res = await fetch(`/api/tmdb/random-movie?${queryParams.toString()}`, {
      cache: 'no-store',
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.movie) {
        markMovieAsSeen(data.movie.id, data.movie.title);
        prefetchNextTmdbMovie([...allExcluded, data.movie.id], activeFilters);
        return data.movie;
      }
    }
  } catch (err) {
    console.warn('TMDB endpoint fetch error, using fallback archive:', err);
  }

  // Seamless fallback so the game never stalls or displays an error popup
  const { MOVIE_DATABASE } = await loadMovieData();
  const fallback = selectNonRepeatingMovie(
    MOVIE_DATABASE,
    activeFilters,
    allExcluded,
    customExcludeIds.slice(-10)
  ).movie;

  markMovieAsSeen(fallback.id, fallback.title);
  prefetchNextTmdbMovie([...allExcluded, fallback.id], activeFilters);
  return fallback;
}

/**
 * Pre-fetches the next movie in the background to ensure instantaneous round transitions
 */
export async function prefetchNextTmdbMovie(
  excludedIds: string[] = [],
  filters: MovieFilters = DEFAULT_FILTERS
): Promise<void> {
  const activeFilters: MovieFilters = {
    countries: filters?.countries || [],
    decades: filters?.decades || [],
  };
  const targetKey = buildFilterKey(activeFilters);
  const myGeneration = ++prefetchGeneration;
  cachedNextMovie = null;

  const promise = (async (): Promise<Movie | null> => {
    try {
      const seenIds = getSeenMovieIds();
      const seenTitles = getSeenMovieTitles();
      const allExcluded = Array.from(new Set([...seenIds, ...excludedIds]));
      const excludeParam = allExcluded.slice(-MAX_EXCLUDED_IDS).join(',');
      const excludeTitlesParam = seenTitles.slice(-MAX_EXCLUDED_TITLES).map((t) => encodeURIComponent(t)).join('|');

      const queryParams = new URLSearchParams();
      if (excludeParam) queryParams.set('exclude', excludeParam);
      if (excludeTitlesParam) queryParams.set('excludeTitles', excludeTitlesParam);
      if (activeFilters.countries.length > 0) {
        queryParams.set('countries', activeFilters.countries.join(','));
      }
      if (activeFilters.decades.length > 0) {
        queryParams.set('decades', activeFilters.decades.join(','));
      }
      queryParams.set('_t', String(Date.now() + 1));

      const res = await fetch(`/api/tmdb/random-movie?${queryParams.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      const movie: Movie | null = data?.movie || null;
      if (!isUsableCachedMovie(movie, allExcluded, activeFilters)) return null;
      return movie;
    } catch {
      // Ignore prefetch background errors
      return null;
    }
  })();

  inflightPrefetch = { key: targetKey, generation: myGeneration, promise };
  const movie = await promise;
  if (inflightPrefetch?.promise === promise) inflightPrefetch = null;

  if (movie && myGeneration === prefetchGeneration) {
    cachedNextMovie = movie;
    cachedFiltersKey = targetKey;
    // Warm the browser cache so the next round's photos show instantly
    preloadMovieImages(movie);
  }
}
