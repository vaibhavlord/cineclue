/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense, lazy } from 'react';
import confetti from 'canvas-confetti';
import { Analytics } from '@vercel/analytics/react';
import { getLoadedCatalog, loadMovieData } from './data/movieDataLoader';
import { GameMode, GuessRecord, GameStats, Movie, MovieFilters } from './types/movie';
import {
  calculateScore,
  checkTitleMatch,
  compareReleaseYear,
  findMatchingGenres,
  calculateStarRating,
  getAvailableLetterHints,
  selectNonRepeatingMovie,
} from './game/rules';
import {
  isSoundEnabled,
  setSoundEnabled,
  playProjectorClick,
  playClueRevealSound,
  playCorrectGuessFanfare,
  playWrongGuessSound,
  playLosingMusic,
  stopSpeaking,
} from './utils/audio';
import { Film } from 'lucide-react';
import {
  clearMoviePrefetchCache,
  fetchRandomTmdbMovie,
  prefetchNextTmdbMovie,
  markMovieAsSeen,
  getSeenMovieIds,
  resetSeenMovies,
} from './services/tmdbService';
import { DEFAULT_FILTERS } from './data/filterOptions';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { ClueReel } from './components/ClueReel';
import { GuessInput } from './components/GuessInput';
import { StatusModal } from './components/StatusModal';
import { StatsModal } from './components/StatsModal';
import { HowToPlayModal } from './components/HowToPlayModal';
import { TmdbInfoModal } from './components/TmdbInfoModal';
import { FilterModal } from './components/FilterModal';
// Duel screens (and the Firebase SDK they use) load only when a player opens multiplayer
const MultiplayerLobby = lazy(() =>
  import('./components/MultiplayerLobby').then((m) => ({ default: m.MultiplayerLobby }))
);
const MultiplayerArena = lazy(() =>
  import('./components/MultiplayerArena').then((m) => ({ default: m.MultiplayerArena }))
);
const MultiplayerGameOverModal = lazy(() =>
  import('./components/MultiplayerGameOverModal').then((m) => ({ default: m.MultiplayerGameOverModal }))
);
import { RoomState } from './types/multiplayer';

const STATS_STORAGE_KEY = 'cineclue_stats_v1';
const MAX_GUESSES_PER_ROUND = 5;

// Never displayed (the board waits for a real movie); only satisfies the initial state type
const PLACEHOLDER_MOVIE: Movie = {
  id: 'placeholder',
  title: '',
  year: 2000,
  decade: '2000s',
  director: '',
  genres: [],
  difficulty: 'Novice',
  emojiCryptogram: '',
  tagline: { prompt: '', blank: '', full: '' },
  quote: { dialogue: '', speakerRole: '', context: '' },
  minimalistArt: { primaryBg: '#1C1C1B', accentColor: '#EC5A49', themeSymbol: 'Film', description: '' },
  castDossier: [],
  boxOfficeTrivia: { oscars: '', budgetOrGross: '', secretTrivia: '' },
  screenshots: [],
};

const INITIAL_STATS: GameStats = {
  gamesPlayed: 0,
  gamesWon: 0,
  currentStreak: 0,
  bestStreak: 0,
  totalScore: 0,
  clueDistribution: {
    clue1: 0,
    clue2: 0,
    clue3: 0,
    clue4: 0,
    clue5: 0,
    clue6: 0,
  },
  solvedMovies: [],
};

export default function App() {
  const [gameState, setGameState] = useState<
    'title' | 'playing' | 'paused' | 'gameover' | 'multiplayer-lobby' | 'multiplayer-arena'
  >('title');
  const [gameMode, setGameMode] = useState<GameMode>('campaign');
  const [multiplayerRoom, setMultiplayerRoom] = useState<RoomState | null>(null);
  const [multiplayerPlayerId, setMultiplayerPlayerId] = useState<string>('');
  const [multiplayerGameOverRoom, setMultiplayerGameOverRoom] = useState<RoomState | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState<string>('');
  const [currentMovieIndex, setCurrentMovieIndex] = useState<number>(0);
  const [revealedTiers, setRevealedTiers] = useState<number>(1);
  const [guesses, setGuesses] = useState<GuessRecord[]>([]);
  const [unlockedLetters, setUnlockedLetters] = useState<Set<string>>(new Set());
  const [roundStatus, setRoundStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [sessionScore, setSessionScore] = useState<number>(0);
  const [lastRoundPoints, setLastRoundPoints] = useState<number>(0);
  const [solvedClueTier, setSolvedClueTier] = useState<number>(1);
  const [streak, setStreak] = useState<number>(0);
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [showStatsModal, setShowStatsModal] = useState<boolean>(false);
  const [showHowToPlayModal, setShowHowToPlayModal] = useState<boolean>(false);
  const [showTmdbModal, setShowTmdbModal] = useState<boolean>(false);
  const [showFilterModal, setShowFilterModal] = useState<boolean>(false);
  const [speedrunTimer, setSpeedrunTimer] = useState<number>(15);
  // A replay of a movie whose clues or answer were already seen: playable, but awards no points/stats
  const [isPracticeRound, setIsPracticeRound] = useState<boolean>(false);

  const handleMovieFetchError = useCallback((err: any) => {
    console.warn('Movie fetch error handled gracefully:', err);
  }, []);

  // Filter state persisted in localStorage
  const [filters, setFilters] = useState<MovieFilters>(() => {
    if (typeof window === 'undefined') return DEFAULT_FILTERS;
    try {
      const saved = localStorage.getItem('cineclue_filters_v1');
      return saved ? JSON.parse(saved) : DEFAULT_FILTERS;
    } catch {
      return DEFAULT_FILTERS;
    }
  });

  // Load lifetime stats
  const [stats, setStats] = useState<GameStats>(() => {
    if (typeof window === 'undefined') return INITIAL_STATS;
    try {
      const saved = localStorage.getItem(STATS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : INITIAL_STATS;
    } catch {
      return INITIAL_STATS;
    }
  });

  // Save lifetime stats
  const saveStats = useCallback((updated: GameStats) => {
    setStats(updated);
    try {
      localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }, []);

  // Update document.body.dataset.state for ultra-mode compliance
  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  const filtersRef = useRef<MovieFilters>(filters);
  filtersRef.current = filters;

  const sessionPlayedIds = useRef<Set<string>>(new Set());
  const startGameRef = useRef<(mode: GameMode) => void>(() => {});

  // Initial title screen placeholder movie (not marked as seen until actually played)
  const [currentMovie, setCurrentMovie] = useState<Movie>(PLACEHOLDER_MOVIE);

  const [isLoadingMovie, setIsLoadingMovie] = useState<boolean>(false);
  // False until a real movie has been fetched, so the placeholder film is never shown
  // (or has its photos downloaded) behind the loading spinner.
  const [movieReady, setMovieReady] = useState<boolean>(false);

  // Start fetching the first movie (and its photos) while the player is still on the title screen,
  // then pull in the autocomplete catalog in the background
  useEffect(() => {
    prefetchNextTmdbMovie(Array.from(sessionPlayedIds.current), filtersRef.current);
    const idle = window.setTimeout(() => {
      loadMovieData().catch(() => {});
    }, 300);
    return () => window.clearTimeout(idle);
  }, []);

  // Apply filters handler
  const handleApplyFilters = async (newFilters: MovieFilters) => {
    filtersRef.current = newFilters;
    setFilters(newFilters);
    clearMoviePrefetchCache();
    try {
      localStorage.setItem('cineclue_filters_v1', JSON.stringify(newFilters));
    } catch {
      // Ignore
    }

    // If currently in active gameplay (playing, paused, or post-round modal), load a fresh film matching the updated filters!
    if ((gameState === 'playing' || gameState === 'paused' || gameState === 'gameover') && gameMode !== 'daily') {
      setIsLoadingMovie(true);
      try {
        const excludeList = Array.from(sessionPlayedIds.current);
        const movie = await fetchRandomTmdbMovie(excludeList, newFilters);
        if (movie) {
          sessionPlayedIds.current.add(movie.id);
          setCurrentMovie(movie);
          setMovieReady(true);
          setIsPracticeRound(false);
          setRevealedTiers(1);
          setGuesses([]);
          setUnlockedLetters(new Set());
          setRoundStatus('playing');
          setLastRoundPoints(0);
          if (gameMode === 'speedrun') {
            setSpeedrunTimer(15);
          }
          setGameState('playing');
        }
      } catch (err: any) {
        handleMovieFetchError(err);
      } finally {
        setIsLoadingMovie(false);
      }
    } else {
      // On title screen, warm the prefetch cache for the newly selected filters
      prefetchNextTmdbMovie(Array.from(sessionPlayedIds.current), newFilters);
    }
  };

  // Check URL params (?autostart=1 or ?room=CODE) once on first load.
  // This used to depend on `filters`, so every filter change re-ran it: players were thrown
  // back into the lobby (room links) or had a new movie loaded mid-round (autostart).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    const autostart = params.get('autostart') === '1';

    if (roomParam || autostart) {
      // Consume the params so leaving the lobby/game doesn't re-trigger them on reload
      params.delete('room');
      params.delete('autostart');
      const query = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
      );
    }

    if (roomParam) {
      setInitialRoomCode(roomParam.trim().toUpperCase());
      setGameState('multiplayer-lobby');
    } else if (autostart) {
      // Same flow as pressing Start (shows the loader instead of the placeholder movie)
      startGameRef.current('campaign');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Timer for Speedrun mode
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (gameState === 'playing' && gameMode === 'speedrun' && roundStatus === 'playing' && !isLoadingMovie) {
      // Only count down here; the timeout itself is handled in the effect below. Calling the
      // forfeit handler inside a state updater ran side effects (sounds, stats writes) from a
      // pure function and used a stale closure of the movie/stats.
      interval = setInterval(() => {
        setSpeedrunTimer((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [gameState, gameMode, roundStatus, isLoadingMovie]);

  const forfeitRef = useRef<() => void>(() => {});
  const restartRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (
      speedrunTimer <= 0 &&
      gameState === 'playing' &&
      gameMode === 'speedrun' &&
      roundStatus === 'playing' &&
      !isLoadingMovie
    ) {
      forfeitRef.current();
    }
  }, [speedrunTimer, gameState, gameMode, roundStatus, isLoadingMovie]);

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if user is typing in search input
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea') return;

      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (gameState === 'playing') {
          stopSpeaking();
          setGameState('paused');
        } else if (gameState === 'paused') {
          setGameState('playing');
        }
      } else if (e.key.toLowerCase() === 'm') {
        const next = !soundOn;
        setSoundOn(next);
        setSoundEnabled(next);
      } else if (e.key.toLowerCase() === 'r') {
        if (gameState === 'playing') {
          restartRef.current();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [gameState, soundOn]);

  const handleStartGame = async (mode: GameMode) => {
    playProjectorClick();
    setGameMode(mode);
    setIsPracticeRound(false);
    setCurrentMovieIndex(0);
    setRevealedTiers(1);
    setGuesses([]);
    setUnlockedLetters(new Set());
    setRoundStatus('playing');
    setLastRoundPoints(0);
    if (mode === 'speedrun') {
      setSpeedrunTimer(15);
    }
    setGameState('playing');
    setIsLoadingMovie(true);

    try {
      const activeFilters = filtersRef.current;
      const excludeList = Array.from(sessionPlayedIds.current);
      const movie = await fetchRandomTmdbMovie(excludeList, activeFilters);
      if (movie) {
        sessionPlayedIds.current.add(movie.id);
        setCurrentMovie(movie);
        setMovieReady(true);
      }
    } catch (err: any) {
      handleMovieFetchError(err);
    } finally {
      setIsLoadingMovie(false);
    }
  };

  startGameRef.current = handleStartGame;

  const handleRestartCurrentMovie = () => {
    // Restarting after the answer was revealed, or after extra scenes/letters/guesses were used,
    // would let the player re-guess from Scene #1 for full points. Make that a practice replay.
    const infoAlreadyRevealed =
      roundStatus !== 'playing' ||
      revealedTiers > 1 ||
      guesses.length > 0 ||
      unlockedLetters.size > 0 ||
      (gameMode === 'speedrun' && speedrunTimer < 15);
    if (infoAlreadyRevealed) {
      if (roundStatus === 'playing' && !isPracticeRound) {
        // Abandoning a scored attempt mid-round counts as a forfeit, so restart can't dodge a streak loss
        setStreak(0);
        saveStats({ ...stats, gamesPlayed: stats.gamesPlayed + 1, currentStreak: 0 });
      }
      setIsPracticeRound(true);
    }
    playProjectorClick();
    stopSpeaking();
    setRevealedTiers(1);
    setGuesses([]);
    setUnlockedLetters(new Set());
    setRoundStatus('playing');
    setLastRoundPoints(0);
    if (gameMode === 'speedrun') {
      setSpeedrunTimer(15);
    }
    setGameState('playing');
  };

  restartRef.current = handleRestartCurrentMovie;

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
  };

  const handleRevealNextTier = () => {
    if (revealedTiers < 5) {
      setRevealedTiers((prev) => prev + 1);
    }
  };

  const availableLetters = useMemo(() => {
    return getAvailableLetterHints(currentMovie.title, unlockedLetters);
  }, [currentMovie.title, unlockedLetters]);

  const handleUnlockLetter = () => {
    if (availableLetters.length === 0) return;
    playProjectorClick();
    // Pick 1 random available letter
    const randomIndex = Math.floor(Math.random() * availableLetters.length);
    const chosenLetter = availableLetters[randomIndex];
    setUnlockedLetters((prev) => {
      const next = new Set(prev);
      next.add(chosenLetter);
      return next;
    });
  };

  const currentPointsYield = useMemo(() => {
    if (isPracticeRound) return 0;
    return calculateScore({
      clueTierRevealed: revealedTiers,
      incorrectGuesses: guesses.filter((g) => !g.isCorrect).length,
      streakCount: streak + 1,
      usedLetterHintCount: unlockedLetters.size,
    });
  }, [revealedTiers, guesses, streak, unlockedLetters.size, isPracticeRound]);

  const handleMakeGuess = (guessedTitle: string) => {
    if (roundStatus !== 'playing') return;

    const isMatch = checkTitleMatch(guessedTitle, currentMovie.title);

    // Look up year and genres from catalog or guess string
    const catalogEntry = getLoadedCatalog().find(
      (m) => checkTitleMatch(m.title, guessedTitle)
    );
    const guessYear = catalogEntry ? catalogEntry.year : 0;
    const guessGenres = catalogEntry ? catalogEntry.genres : [];

    const yearRelation = guessYear ? compareReleaseYear(guessYear, currentMovie.year) : 'exact';
    const genreMatches = guessGenres.length > 0 ? findMatchingGenres(guessGenres, currentMovie.genres) : [];
    const decadeMatch = guessYear ? Math.floor(guessYear / 10) === Math.floor(currentMovie.year / 10) : false;

    const newRecord: GuessRecord = {
      title: catalogEntry ? catalogEntry.title : guessedTitle,
      year: guessYear,
      genres: guessGenres,
      isCorrect: isMatch,
      yearRelation,
      decadeMatch,
      genreMatches,
      guessNumber: guesses.length + 1,
    };

    const updatedGuesses = [...guesses, newRecord];
    setGuesses(updatedGuesses);

    if (isMatch) {
      // VICTORY!
      playCorrectGuessFanfare();
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#E50914', '#ffffff', '#b3b3b3'],
      });

      if (currentMovie?.id) {
        sessionPlayedIds.current.add(currentMovie.id);
        markMovieAsSeen(currentMovie.id, currentMovie.title);
      }

      const earned = currentPointsYield;
      const newStreak = streak + 1;
      const tierAtSolve = revealedTiers;
      setSolvedClueTier(tierAtSolve);
      setLastRoundPoints(earned);
      setRoundStatus('won');
      setRevealedTiers(5); // unlock all 5 screenshots on win so player can view all scenes
      setGameState('gameover');

      if (isPracticeRound) {
        // Practice replay: no points, streak or career stats
        return;
      }

      setSessionScore((prev) => prev + earned);
      setStreak(newStreak);

      // Update career stats
      const clueKey = `clue${Math.min(tierAtSolve, 5)}` as keyof GameStats['clueDistribution'];
      const updatedStats: GameStats = {
        ...stats,
        gamesPlayed: stats.gamesPlayed + 1,
        gamesWon: stats.gamesWon + 1,
        currentStreak: newStreak,
        bestStreak: Math.max(stats.bestStreak, newStreak),
        totalScore: stats.totalScore + earned,
        clueDistribution: {
          ...stats.clueDistribution,
          [clueKey]: (stats.clueDistribution[clueKey] || 0) + 1,
        },
        solvedMovies: Array.from(new Set([...stats.solvedMovies, currentMovie.title])),
      };
      saveStats(updatedStats);
    } else {
      // WRONG GUESS
      playWrongGuessSound();

      if (updatedGuesses.length >= MAX_GUESSES_PER_ROUND) {
        // Round Lost (Out of 5 guesses after all 5 clues)
        handleForfeitOrTimeout();
      } else {
        // Automatically unlock next screenshot and deduct points step-by-step
        if (revealedTiers < 5) {
          setRevealedTiers((prev) => prev + 1);
        }
      }
    }
  };

  const handleForfeitOrTimeout = () => {
    playLosingMusic();
    stopSpeaking();
    if (currentMovie?.id) {
      sessionPlayedIds.current.add(currentMovie.id);
      markMovieAsSeen(currentMovie.id, currentMovie.title);
    }
    confetti({
      particleCount: 60,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#E50914', '#ffffff', '#737373'],
    });
    setSolvedClueTier(5);
    setLastRoundPoints(0);
    setRoundStatus('lost');
    setRevealedTiers(5);
    setGameState('gameover');

    if (isPracticeRound) {
      // The original attempt already counted; a practice replay must not count again
      return;
    }

    setStreak(0);
    const updatedStats: GameStats = {
      ...stats,
      gamesPlayed: stats.gamesPlayed + 1,
      currentStreak: 0,
    };
    saveStats(updatedStats);
  };
  forfeitRef.current = handleForfeitOrTimeout;

  const handleNextFilm = async () => {
    playProjectorClick();
    stopSpeaking();

    if (gameMode === 'daily') {
      setGameState('title');
      return;
    }

    setIsLoadingMovie(true);
    try {
      if (currentMovie?.id) {
        sessionPlayedIds.current.add(currentMovie.id);
        markMovieAsSeen(currentMovie.id, currentMovie.title);
      }
      const activeFilters = filtersRef.current;
      const excludeList = Array.from(sessionPlayedIds.current);
      const nextMovie = await fetchRandomTmdbMovie(excludeList, activeFilters);
      if (nextMovie) {
        sessionPlayedIds.current.add(nextMovie.id);
        setCurrentMovie(nextMovie);
        setMovieReady(true);
        setIsPracticeRound(false);
        setCurrentMovieIndex((prev) => prev + 1);
        setRevealedTiers(1);
        setGuesses([]);
        setUnlockedLetters(new Set());
        setRoundStatus('playing');
        setLastRoundPoints(0);
        if (gameMode === 'speedrun') {
          setSpeedrunTimer(15);
        }
        setGameState('playing');
      }
    } catch (err: any) {
      handleMovieFetchError(err);
    } finally {
      setIsLoadingMovie(false);
    }
  };

  const starsWon = useMemo(() => {
    const wrongCount = guesses.filter((g) => !g.isCorrect).length;
    return calculateStarRating(solvedClueTier, wrongCount);
  }, [solvedClueTier, guesses]);

  return (
    // Every screen is sized to exactly one window; this outer box only scrolls as a last resort
    <div className="h-[100dvh] bg-[#141413] text-[#FDF5E1] flex flex-col relative overflow-x-hidden overflow-y-auto selection:bg-[#EC5A49] selection:text-[#141413]">
      {/* Screen 1: Title Screen */}
      {gameState === 'title' && (
        <TitleScreen
          onStartGame={handleStartGame}
          onOpenMultiplayer={() => setGameState('multiplayer-lobby')}
          onOpenStats={() => setShowStatsModal(true)}
          onOpenHowToPlay={() => setShowHowToPlayModal(true)}
          onOpenTmdb={() => setShowTmdbModal(true)}
          onOpenFilters={() => setShowFilterModal(true)}
          currentFilters={filters}
          soundEnabled={soundOn}
          onToggleSound={handleToggleSound}
          isModalOpen={showFilterModal || showStatsModal || showHowToPlayModal || showTmdbModal}
        />
      )}

      {/* Screen 1.5: 1v1 Multiplayer Lobby */}
      <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]"><div className="w-10 h-10 border-3 border-[#EC5A49] border-t-transparent rounded-full animate-spin" /></div>}>
        {gameState === 'multiplayer-lobby' && (
          <MultiplayerLobby
            currentFilters={filters}
            onOpenFilters={() => setShowFilterModal(true)}
            onBackToTitle={() => {
              setGameState('title');
              setMultiplayerRoom(null);
            }}
            onMatchStarted={(room, myPlayerId) => {
              setMultiplayerRoom(room);
              setMultiplayerPlayerId(myPlayerId);
              setGameState('multiplayer-arena');
            }}
            initialRoomCode={initialRoomCode}
          />
        )}
      </Suspense>

      {/* Screen 1.8: 1v1 Multiplayer In-Match Arena */}
      <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]"><div className="w-10 h-10 border-3 border-[#EC5A49] border-t-transparent rounded-full animate-spin" /></div>}>
        {gameState === 'multiplayer-arena' && multiplayerRoom && (
          <MultiplayerArena
            initialRoom={multiplayerRoom}
            myPlayerId={multiplayerPlayerId}
            onMatchFinished={(finalRoom) => {
              setMultiplayerGameOverRoom(finalRoom);
            }}
            onLeaveMatch={() => {
              setMultiplayerRoom(null);
              setMultiplayerPlayerId('');
              setGameState('title');
            }}
            soundEnabled={soundOn}
            onToggleSound={handleToggleSound}
          />
        )}
      </Suspense>

      {/* Screen 2: Active Gameplay Screen */}
      {movieReady && (gameState === 'playing' || gameState === 'paused' || gameState === 'gameover') && (
        <div className="relative z-10 w-full h-[100dvh] flex flex-col overflow-hidden">
          <GameHud
            score={sessionScore}
            scoreYield={currentPointsYield}
            streak={streak}
            mode={gameMode}
            currentRound={currentMovieIndex + 1}
            totalRounds={gameMode === 'campaign' ? 10 : 99}
            timeRemaining={gameMode === 'speedrun' ? speedrunTimer : undefined}
            soundEnabled={soundOn}
            filters={filters}
            onOpenFilters={() => setShowFilterModal(true)}
            onOpenStats={() => setShowStatsModal(true)}
            onOpenHowToPlay={() => setShowHowToPlayModal(true)}
            onToggleSound={handleToggleSound}
            onPause={() => {
              stopSpeaking();
              setGameState('paused');
            }}
            onRestart={handleRestartCurrentMovie}
            onQuitToTitle={() => {
              stopSpeaking();
              setGameState('title');
            }}
          />

          <main className="flex-1 min-h-0 w-full max-w-[1500px] mx-auto px-3 sm:px-6 py-3 lg:py-[clamp(12px,2.2vh,24px)] flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)] gap-3 lg:gap-5">
            <div className="shrink-0 lg:h-full lg:min-h-0 w-full flex flex-col">
              <ClueReel
                movie={currentMovie}
                revealedTiers={revealedTiers}
                onRevealNextTier={handleRevealNextTier}
                onRevealAnswer={handleForfeitOrTimeout}
                isSolved={roundStatus === 'won'}
                isRoundOver={roundStatus !== 'playing'}
                scoreYield={currentPointsYield}
                unlockedLetters={unlockedLetters}
                onUnlockLetter={handleUnlockLetter}
                availableLetterCount={availableLetters.length}
              />
            </div>

            <div className="flex-1 min-h-0 lg:h-full w-full flex flex-col">
              <GuessInput
                movie={currentMovie}
                guesses={guesses}
                maxGuesses={MAX_GUESSES_PER_ROUND}
                onMakeGuess={handleMakeGuess}
                onGiveUp={handleForfeitOrTimeout}
                isGameOver={roundStatus !== 'playing'}
                unlockedLetters={unlockedLetters}
                revealedTiers={revealedTiers}
                onRevealNextTier={handleRevealNextTier}
                onUnlockLetter={handleUnlockLetter}
                availableLetterCount={availableLetters.length}
              />
            </div>
          </main>
        </div>
      )}

      {/* Loading Spinner */}
      {isLoadingMovie && (
        <div className={`fixed inset-0 z-50 flex items-center justify-center ${movieReady ? 'bg-black/80' : 'bg-[#141413]'}`}>
          <div className="w-10 h-10 border-3 border-[#EC5A49] border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Status Modals: Victory, Defeat, Paused */}
      {(gameState === 'paused' || gameState === 'gameover') && (
        <StatusModal
          status={gameState === 'paused' ? 'paused' : roundStatus === 'won' ? 'won' : 'lost'}
          movie={currentMovie}
          pointsEarned={lastRoundPoints}
          cluesUsed={solvedClueTier}
          attemptsUsed={guesses.length}
          stars={starsWon}
          streak={streak}
          isLastRound={gameMode === 'campaign' ? currentMovieIndex >= 9 : false}
          onNextFilm={handleNextFilm}
          onResume={() => setGameState('playing')}
          onRestart={handleRestartCurrentMovie}
          onQuitToTitle={() => {
            stopSpeaking();
            setGameState('title');
          }}
        />
      )}

      {/* Statistics Career Modal */}
      {showStatsModal && (
        <StatsModal stats={stats} onClose={() => setShowStatsModal(false)} />
      )}

      {/* How to Play Rulebook Modal */}
      {showHowToPlayModal && (
        <HowToPlayModal onClose={() => setShowHowToPlayModal(false)} />
      )}

      {/* TMDB API Setup & Connection Modal */}
      {showTmdbModal && (
        <TmdbInfoModal onClose={() => setShowTmdbModal(false)} />
      )}

      {/* Cinema Filters Modal */}
      {showFilterModal && (
        <FilterModal
          currentFilters={filters}
          onApplyFilters={handleApplyFilters}
          onClose={() => setShowFilterModal(false)}
        />
      )}

      {/* Vercel Web Analytics */}
      <Analytics />

      {/* 1v1 Multiplayer Post-Match Outcome Modal */}
      <Suspense fallback={null}>
        {multiplayerGameOverRoom && (
          <MultiplayerGameOverModal
            room={multiplayerGameOverRoom}
            myPlayerId={multiplayerPlayerId}
            onPlayAgain={() => {
              setMultiplayerGameOverRoom(null);
              setGameState('multiplayer-lobby');
            }}
            onReturnToMenu={() => {
              setMultiplayerGameOverRoom(null);
              setMultiplayerRoom(null);
              setMultiplayerPlayerId('');
              setGameState('title');
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
