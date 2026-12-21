import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import {
  matchesMovieFilters,
  selectDistinctSceneScreenshots,
  selectNonRepeatingMovie,
  normalizeTitle,
  foldForSearch,
} from './game/rules';
import { MOVIE_DATABASE, POPULAR_TITLES_CATALOG } from './data/movies';
import {
  createMultiplayerRoom,
  joinMultiplayerRoom,
  startMultiplayerMatch,
  submitMultiplayerGuess,
  leaveMultiplayerRoom,
  getMultiplayerRoom,
} from './game/multiplayerManager';

dotenv.config();

const app = express();

app.use(express.json());

// Normalize incoming request URLs across Vercel serverless and local dev environments
app.use((req, res, next) => {
  const forwarded =
    (req.headers['x-forwarded-uri'] as string) ||
    (req.headers['x-original-url'] as string) ||
    (req.headers['x-matched-path'] as string);

  if (forwarded && (forwarded.startsWith('/api') || forwarded.startsWith('/tmdb') || forwarded.startsWith('/firebase') || forwarded.startsWith('/multiplayer'))) {
    req.url = forwarded;
  } else if (req.url.startsWith('/api/index/')) {
    req.url = req.url.replace(/^\/api\/index/, '') || '/';
  } else if (req.url.startsWith('/index/')) {
    req.url = req.url.replace(/^\/index/, '') || '/';
  }
  next();
});

// Root API Health & Diagnostic Endpoint for Vercel
app.get(['/', '/api', '/api/index'], (req: Request, res: Response, next) => {
  // Locally the same Express app also serves the game (Vite/static are mounted after these routes),
  // so a browser page load of "/" must fall through to the frontend instead of getting this JSON.
  if (req.path === '/' && req.accepts(['html', 'json']) === 'html') {
    next();
    return;
  }
  const hasKey = Boolean(process.env.TMDB_API_KEY && process.env.TMDB_API_KEY.trim().length > 0);
  res.json({
    status: 'ok',
    liveTmdb: hasKey,
    archiveCount: MOVIE_DATABASE.length,
    message: hasKey
      ? 'CineClue API is running with live TMDB connected.'
      : 'CineClue API is running. TMDB_API_KEY is not set in Vercel Environment Variables.',
  });
});

// Check TMDB connection status
app.get(['/api/tmdb/status', '/tmdb/status'], (req: Request, res: Response) => {
  const hasKey = Boolean(process.env.TMDB_API_KEY && process.env.TMDB_API_KEY.trim().length > 0);
  res.json({
    connected: hasKey,
    liveTmdb: hasKey,
    archiveCount: MOVIE_DATABASE.length,
    message: hasKey
      ? 'TMDB API is connected successfully with live movie database access.'
      : 'TMDB_API_KEY is not configured on the server. Please add TMDB_API_KEY to your Vercel Environment Variables.',
  });
});

// Provide public Firebase config to client (with and without VITE_ prefix support)
app.get(['/api/firebase/config', '/firebase/config'], (req: Request, res: Response) => {
  res.json({
    apiKey: process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || 'AIzaSyBePT2O2pGqdKL-xpT2kIubk35_XA4UGM4',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || 'cinefight.firebaseapp.com',
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'cinefight',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.VITE_FIREBASE_STORAGE_BUCKET || 'cinefight.firebasestorage.app',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '550374740039',
    appId: process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || '1:550374740039:web:0b7b4e4f994b6b31536162',
  });
});

// Proxy TMDB Movie Search with Built-in Catalog Fallback
app.get(['/api/tmdb/search', '/tmdb/search'], async (req: Request, res: Response) => {
  const query = ((req.query.q as string) || '').trim();
  if (!query) {
    res.json({ results: [] });
    return;
  }

  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    const qLower = foldForSearch(query);
    const localMatches = POPULAR_TITLES_CATALOG.filter((m) =>
      foldForSearch(m.title).includes(qLower)
    ).slice(0, 10);
    res.json({ results: localMatches });
    return;
  }

  try {
    const tmdbRes = await fetch(
      `https://api.themoviedb.org/3/search/movie?api_key=${apiKey}&query=${encodeURIComponent(
        query
      )}&include_adult=false&page=1`
    );

    if (!tmdbRes.ok) {
      const qLower = foldForSearch(query);
      const localMatches = POPULAR_TITLES_CATALOG.filter((m) =>
        foldForSearch(m.title).includes(qLower)
      ).slice(0, 10);
      res.json({ results: localMatches });
      return;
    }

    const data = await tmdbRes.json();
    const results = (data.results || []).slice(0, 8).map((m: any) => ({
      title: m.title,
      year: m.release_date ? parseInt(m.release_date.split('-')[0], 10) : 0,
      posterUrl: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
      id: String(m.id),
    }));

    res.json({ results });
  } catch (error) {
    const qLower = foldForSearch(query);
    const localMatches = POPULAR_TITLES_CATALOG.filter((m) =>
      foldForSearch(m.title).includes(qLower)
    ).slice(0, 10);
    res.json({ results: localMatches });
  }
});

// TMDB Genre Map
const TMDB_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

// Map ISO 3166-1 country codes to our filter IDs
function normalizeOriginCountry(originCountries?: string[], productionCountries?: any[]): string {
  if (originCountries && originCountries.length > 0) {
    return originCountries[0].toUpperCase();
  }
  if (productionCountries && productionCountries.length > 0) {
    return (productionCountries[0].iso_3166_1 || 'US').toUpperCase();
  }
  return 'US';
}

// Replace occurrences of the movie title (case-insensitive) in clue text so clues never give away the answer
function redactTitle(text: string, title: string): string {
  if (!text || !title || title.trim().length < 2) return text;
  const escaped = title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(escaped, 'gi'), '______');
}

function deriveDecade(year: number): string {
  if (year < 1970) return 'classic';
  const decStart = Math.floor(year / 10) * 10;
  return `${decStart}s`;
}

// --- TMDB helpers -----------------------------------------------------------

const TMDB_TIMEOUT_MS = 4500;
const TMDB_HEADERS = {
  'User-Agent': 'CineClue/1.0 (Mystery Movie Deduction Game)',
  Accept: 'application/json',
};

// Fetch TMDB JSON with a hard timeout so one slow TMDB call can never stall a round
async function tmdbJson(url: string): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers: TMDB_HEADERS,
      signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function backdropFilePath(url?: string | null): string | null {
  if (!url) return null;
  const file = url.split('/').pop();
  return file ? `/${file}` : null;
}

function hasFiveUniqueShots(shots: string[]): boolean {
  return shots.length >= 5 && new Set(shots.slice(0, 5)).size === 5;
}

// Warm serverless instances remember results so repeat work is skipped
const discoverPageCountCache = new Map<string, number>();
const textlessStillsCache = new Map<string, string[]>();

/**
 * Returns exactly 5 distinct, text-free scene stills for a TMDB movie id, or [] if TMDB
 * doesn't have enough. Only images TMDB tags as "no language" (no title/logo text) are used,
 * and the movie's main promotional backdrop is always skipped.
 */
async function fetchTextlessStills(tmdbId: string, primaryBackdropPath: string | null, apiKey: string): Promise<string[]> {
  const id = tmdbId.replace(/^tmdb-/, '');
  const cached = textlessStillsCache.get(id);
  if (cached) return cached;

  const data = await tmdbJson(`https://api.themoviedb.org/3/movie/${id}/images?api_key=${apiKey}`);
  const stills = data ? selectDistinctSceneScreenshots(data.backdrops || [], primaryBackdropPath, 5) : [];
  const result = hasFiveUniqueShots(stills) ? stills : [];
  if (data) {
    if (textlessStillsCache.size > 3000) textlessStillsCache.clear();
    textlessStillsCache.set(id, result);
  }
  return result;
}

/**
 * Archive movies carry pre-baked screenshots, and Scene 5 is usually the main promotional
 * backdrop (which can show the title). When a TMDB key is available, swap in verified
 * text-free stills; otherwise drop to the archive data as-is.
 */
async function withVerifiedStills<T extends { id: string; screenshots?: string[]; backdropUrl?: string | null }>(
  movie: T,
  apiKey?: string
): Promise<T> {
  if (!apiKey || !/^tmdb-\d+$/.test(movie.id)) return movie;
  const stills = await fetchTextlessStills(movie.id, backdropFilePath(movie.backdropUrl), apiKey);
  return stills.length === 5 ? { ...movie, screenshots: stills } : movie;
}

async function prepareArchiveMovies<T extends { id: string; screenshots?: string[]; backdropUrl?: string | null }>(
  movies: T[]
): Promise<T[]> {
  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!apiKey) return movies;
  return Promise.all(movies.map((m) => withVerifiedStills(m, apiKey)));
}

// Build the full game payload from a TMDB details response, or null if it can't make 5 clean clues
function buildMovieFromDetails(details: any, screenshots: string[]) {
  if (!details?.id || !details.title || !hasFiveUniqueShots(screenshots)) return null;

  const credits = details.credits || { cast: [], crew: [] };
  const directorObj = (credits.crew || []).find((c: any) => c.job === 'Director');
  const directorName = directorObj ? directorObj.name : 'Unknown Director';

  const movieYear = details.release_date ? parseInt(details.release_date.split('-')[0], 10) : 2000;
  const movieCountry = normalizeOriginCountry(details.origin_country, details.production_countries);
  const movieDecade = deriveDecade(movieYear);
  const genres = (details.genres || []).map((g: any) => g.name);

  // Overview/tagline text is shown as a clue, so hide the movie's own title inside it
  const overview = redactTitle(details.overview || '', details.title || '');
  const tagline = redactTitle(details.tagline || '', details.title || '');

  let taglinePrompt = tagline || (overview ? `${overview.slice(0, 90)}...` : 'A story worth remembering.');
  let blankWord = 'cinema';
  let fullTagline = taglinePrompt;

  if (tagline && tagline.trim().length > 10) {
    // Blank out the longest purely alphabetic word so the regex always matches the original text
    const words: string[] = tagline.match(/[A-Za-z]+/g) || [];
    const longest = [...words].sort((a, b) => b.length - a.length)[0];
    if (longest && longest.length >= 3) {
      blankWord = longest;
      taglinePrompt = tagline.replace(new RegExp(`\\b${longest}\\b`), '______');
    }
    fullTagline = tagline;
  }

  const castDossier = (credits.cast || []).slice(0, 3).map((member: any) => {
    const nameParts = (member.name || '').split(' ');
    const initials = nameParts.map((p: string) => p[0]).join('').toUpperCase().slice(0, 3);
    return {
      archetype: member.character || 'Supporting Role',
      characterDescription: `Portrayed by ${initials} in a defining performance.`,
      actorInitials: initials,
    };
  });

  const budgetFormatted =
    details.budget > 0
      ? `$${Math.round(details.budget / 1000000)}M Budget`
      : details.revenue > 0
        ? `$${Math.round(details.revenue / 1000000)}M Box Office`
        : 'Box office undisclosed';

  return {
    id: `tmdb-${details.id}`,
    title: details.title,
    year: movieYear,
    decade: movieDecade,
    country: movieCountry,
    director: directorName,
    genres: genres.length > 0 ? genres : ['Drama'],
    difficulty: 'Cinephile',
    emojiCryptogram: '🎬 ⭐ 🍿',
    tagline: { prompt: taglinePrompt, blank: blankWord, full: fullTagline },
    quote: {
      dialogue: overview ? overview.slice(0, 140) + '...' : 'A remarkable scene.',
      speakerRole: 'Narrative Voice',
      context: `Released in ${movieYear}`,
    },
    minimalistArt: {
      primaryBg: '#1C1C1B',
      accentColor: '#EC5A49',
      themeSymbol: 'Film',
      description: overview || 'A cinema masterwork.',
    },
    castDossier:
      castDossier.length > 0
        ? castDossier
        : [{ archetype: 'Lead Character', characterDescription: 'The central protagonist.', actorInitials: 'PRO' }],
    boxOfficeTrivia: {
      oscars: details.vote_average ? `${details.vote_average.toFixed(1)}/10 TMDB Rating` : 'Critically Acclaimed',
      budgetOrGross: budgetFormatted,
      secretTrivia: overview ? overview.slice(0, 160) + '...' : 'A must-see cinematic experience.',
    },
    screenshots: screenshots.slice(0, 5),
    posterUrl: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : null,
    backdropUrl: details.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : null,
  };
}

// Resolve with the first promise that yields a value; null if none do
function firstNonNull<T>(promises: Promise<T | null>[]): Promise<T | null> {
  return new Promise((resolve) => {
    let pending = promises.length;
    if (pending === 0) resolve(null);
    for (const p of promises) {
      p.then((value) => {
        if (value) resolve(value);
      })
        .catch(() => {})
        .finally(() => {
          pending -= 1;
          if (pending === 0) resolve(null);
        });
    }
  });
}

// Random TMDB Movie Endpoint
app.get(['/api/tmdb/random-movie', '/tmdb/random-movie'], async (req: Request, res: Response) => {
  const apiKey = process.env.TMDB_API_KEY?.trim();

  const reqFilters = { countries: [] as string[], decades: [] as string[] };
  if (req.query.countries) {
    reqFilters.countries = (req.query.countries as string).split(',').filter(Boolean);
  }
  if (req.query.decades) {
    reqFilters.decades = (req.query.decades as string).split(',').filter(Boolean);
  }

  const rawExcludes = ((req.query.exclude as string) || '').split(',').filter(Boolean);
  const excludedIds = new Set<string>();
  for (const raw of rawExcludes) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const clean = trimmed.replace(/^tmdb-/, '');
    excludedIds.add(trimmed);
    excludedIds.add(clean);
    excludedIds.add(`tmdb-${clean}`);
  }

  const excludedTitles = new Set<string>();
  if (req.query.excludeTitles) {
    const rawTitles = (req.query.excludeTitles as string).split('|').filter(Boolean);
    for (const t of rawTitles) {
      let decoded = t;
      try {
        decoded = decodeURIComponent(t);
      } catch {
        // keep raw value
      }
      const norm = normalizeTitle(decoded);
      if (norm) excludedTitles.add(norm);
    }
  }

  const isExcluded = (m: any) => {
    const idStr = String(m.id).replace(/^tmdb-/, '');
    if (excludedIds.has(idStr) || excludedIds.has(`tmdb-${idStr}`)) return true;
    const norm = normalizeTitle(m.title || '');
    return Boolean(norm && excludedTitles.has(norm));
  };

  const serveOfflineFallback = async () => {
    const selection = selectNonRepeatingMovie(MOVIE_DATABASE, reqFilters, excludedIds, rawExcludes.slice(-10));
    const movie = await withVerifiedStills(selection.movie, apiKey);
    res.json({ movie, source: 'offline-archive' });
  };

  if (!apiKey) {
    await serveOfflineFallback();
    return;
  }

  try {
    const hasCountryFilter = reqFilters.countries.length > 0;
    const hasDecadeFilter = reqFilters.decades.length > 0;

    const originCountryParam = hasCountryFilter
      ? `&with_origin_country=${reqFilters.countries.map((c) => encodeURIComponent(c.trim())).join('|')}`
      : '';

    let releaseDateFilter = '';
    if (hasDecadeFilter) {
      const selectedDecade = reqFilters.decades[Math.floor(Math.random() * reqFilters.decades.length)];
      if (selectedDecade === 'classic') {
        releaseDateFilter = '&primary_release_date.lte=1969-12-31';
      } else {
        const startYear = parseInt(selectedDecade, 10);
        if (!isNaN(startYear)) {
          releaseDateFilter = `&primary_release_date.gte=${startYear}-01-01&primary_release_date.lte=${startYear + 9}-12-31`;
        }
      }
    }

    const sortOptions = ['popularity.desc', 'vote_count.desc'];
    const chosenSort = sortOptions[Math.floor(Math.random() * sortOptions.length)];
    // Well-known films only: obscure titles rarely have 5 clean stills and are near-impossible to guess
    const voteCountThreshold = hasCountryFilter || hasDecadeFilter ? 40 : 300;

    const discoverUrl = (page: number) =>
      `https://api.themoviedb.org/3/discover/movie?api_key=${apiKey}&sort_by=${chosenSort}&vote_count.gte=${voteCountThreshold}&include_adult=false&include_video=false&page=${page}${originCountryParam}${releaseDateFilter}`;
    const queryKey = `${chosenSort}|${voteCountThreshold}|${originCountryParam}|${releaseDateFilter}`;

    // 1. Learn how many result pages exist (cached on warm instances to skip a round trip)
    let totalPages = discoverPageCountCache.get(queryKey);
    let firstPageResults: any[] | null = null;
    if (!totalPages) {
      const first = await tmdbJson(discoverUrl(1));
      if (!first) {
        await serveOfflineFallback();
        return;
      }
      firstPageResults = first.results || [];
      totalPages = Math.max(1, Math.min(Number(first.total_pages) || 1, 200));
      discoverPageCountCache.set(queryKey, totalPages);
    }

    // 2. Sample random pages until one has films the player hasn't seen (avoids repeats)
    const triedPages = new Set<number>();
    let candidates: any[] = [];
    for (let attempt = 0; attempt < 4 && candidates.length === 0; attempt++) {
      if (triedPages.size >= totalPages) break;
      let page = Math.floor(Math.random() * totalPages) + 1;
      while (triedPages.has(page)) page = (page % totalPages) + 1;
      triedPages.add(page);

      const results =
        page === 1 && firstPageResults ? firstPageResults : ((await tmdbJson(discoverUrl(page)))?.results ?? []);
      candidates = results.filter((m: any) => m.backdrop_path && m.poster_path && !isExcluded(m));
    }

    // 3. Fetch details for several candidates in parallel; take the first with 5 clean stills
    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    for (let batchStart = 0; batchStart < Math.min(shuffled.length, 12); batchStart += 6) {
      const batch = shuffled.slice(batchStart, batchStart + 6);
      const movie = await firstNonNull(
        batch.map(async (candidate: any) => {
          const details = await tmdbJson(
            `https://api.themoviedb.org/3/movie/${candidate.id}?api_key=${apiKey}&append_to_response=credits,images`
          );
          if (!details) return null;
          const stills = selectDistinctSceneScreenshots(details.images?.backdrops || [], details.backdrop_path, 5);
          return buildMovieFromDetails(details, stills);
        })
      );
      if (movie) {
        res.json({ movie, source: 'tmdb-live' });
        return;
      }
    }

    // Nothing fresh with 5 clean stills: use the non-repeating archive instead of repeating a film
    await serveOfflineFallback();
  } catch (err: any) {
    console.error('TMDB selection error, serving fallback:', err);
    await serveOfflineFallback();
  }
});

// --- 1v1 Online Multiplayer Authoritative Endpoints ---
app.post(['/api/multiplayer/room/create', '/multiplayer/room/create'], async (req: Request, res: Response) => {
  try {
    const { hostName, filters } = req.body || {};
    const result = await createMultiplayerRoom(hostName || 'Player 1', filters, prepareArchiveMovies);
    res.json(result);
  } catch (err: any) {
    console.error('Multiplayer create error:', err);
    res.status(500).json({ error: err?.message || 'Failed to create room.' });
  }
});

app.post(['/api/multiplayer/room/join', '/multiplayer/room/join'], async (req: Request, res: Response) => {
  try {
    const { code, playerName } = req.body || {};
    if (!code) {
      res.status(400).json({ error: 'Room code is required' });
      return;
    }
    const result = await joinMultiplayerRoom(code, playerName || 'Player 2');
    if ('error' in result) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err: any) {
    console.error('Multiplayer join error:', err);
    res.status(500).json({ error: err?.message || 'Failed to join room.' });
  }
});

app.post(['/api/multiplayer/room/start', '/multiplayer/room/start'], async (req: Request, res: Response) => {
  try {
    const { code, playerId } = req.body || {};
    if (!code || !playerId) {
      res.status(400).json({ error: 'Code and playerId are required' });
      return;
    }
    const result = await startMultiplayerMatch(code, playerId);
    if ('error' in result) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err: any) {
    console.error('Multiplayer start error:', err);
    res.status(500).json({ error: err?.message || 'Failed to start match.' });
  }
});

app.post(['/api/multiplayer/room/guess', '/multiplayer/room/guess'], async (req: Request, res: Response) => {
  try {
    const { code, playerId, guess, movieIndex } = req.body || {};
    if (!code || !playerId || typeof guess !== 'string') {
      res.status(400).json({ error: 'Invalid guess payload' });
      return;
    }
    const result = await submitMultiplayerGuess(code, playerId, guess, Number(movieIndex) || 0);
    res.json(result);
  } catch (err: any) {
    console.error('Multiplayer guess error:', err);
    res.status(500).json({ error: err?.message || 'Failed to submit guess.' });
  }
});

app.post(['/api/multiplayer/room/leave', '/multiplayer/room/leave'], async (req: Request, res: Response) => {
  try {
    const { code, playerId } = req.body || {};
    const result = await leaveMultiplayerRoom(code || '', playerId || '');
    res.json(result);
  } catch (err: any) {
    console.error('Multiplayer leave error:', err);
    res.status(500).json({ error: err?.message || 'Failed to leave room.' });
  }
});

app.get(['/api/multiplayer/room/:code', '/multiplayer/room/:code'], async (req: Request, res: Response) => {
  try {
    const { code } = req.params;
    const result = await getMultiplayerRoom(code);
    if ('error' in result) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  } catch (err: any) {
    console.error('Multiplayer fetch error:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch room.' });
  }
});

export default app;
