import React from 'react';
import { GameMode, MovieFilters } from '../types/movie';
import {
  SlidersHorizontal,
  BarChart2,
  HelpCircle,
  Volume2,
  VolumeX,
  Pause,
  Home,
} from 'lucide-react';
import { BrandMark } from './TitleScreen';
import { isFilterActive } from '../data/filterOptions';

interface GameHudProps {
  score: number;
  scoreYield: number;
  streak: number;
  mode: GameMode;
  currentRound: number;
  totalRounds: number;
  timeRemaining?: number;
  soundEnabled: boolean;
  filters?: MovieFilters;
  onOpenFilters?: () => void;
  onOpenStats?: () => void;
  onOpenHowToPlay?: () => void;
  onToggleSound: () => void;
  onPause: () => void;
  onRestart: () => void;
  onQuitToTitle?: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  score,
  scoreYield,
  mode,
  currentRound,
  timeRemaining,
  soundEnabled,
  filters,
  onOpenFilters,
  onOpenStats,
  onOpenHowToPlay,
  onToggleSound,
  onPause,
  onQuitToTitle,
}) => {
  const hasActiveFilters = filters ? isFilterActive(filters) : false;
  const modeTitle = mode === 'speedrun' ? 'Fast & Furious' : "Director's Cut";
  const iconButton =
    'w-9 h-9 rounded-lg bg-[#1A1A19] border border-white/[0.1] hover:border-white/25 text-[#FDF5E1] hover:text-[#EC5A49] flex items-center justify-center transition-colors cursor-pointer relative';

  return (
    // One slim bar: brand, round, timer, score, points at stake and controls
    <header className="w-full shrink-0 border-b border-white/[0.08] bg-[#141413] select-none">
      <div className="max-w-[1500px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <span className="hidden sm:flex">
            <BrandMark onClick={onQuitToTitle} />
          </span>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="sm:hidden w-9 h-9 rounded-lg flex items-center justify-center text-[#EC5A49] cursor-pointer"
            aria-label="Return to CineClue Home"
          >
            <Home className="w-5 h-5" />
          </button>

          <span className="hidden sm:block w-px h-7 bg-white/[0.1]" />

          <div className="min-w-0 leading-none">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#EC5A49] inline-block" />
              <span className="font-mono-code text-[10px] tracking-[0.16em] text-[#EC5A49] uppercase font-medium">
                FILM #{currentRound}
              </span>
            </div>
            <div className="font-cinema text-[18px] sm:text-[22px] text-[#FDF5E1] tracking-[0.02em] mt-1 truncate">
              {modeTitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          {mode === 'speedrun' && timeRemaining !== undefined && (
            <div
              className={`h-9 px-2.5 rounded-lg border flex items-center font-cinema text-[22px] leading-none tabular-nums ${
                timeRemaining <= 5
                  ? 'border-[#EC5A49] text-[#EC5A49] bg-[#EC5A49]/10'
                  : 'border-white/[0.12] text-[#FDF5E1]'
              }`}
              aria-label={`${timeRemaining} seconds left`}
            >
              {timeRemaining}s
            </div>
          )}

          <div className="text-right leading-none">
            <div className="hidden sm:block font-mono-code text-[9px] tracking-[0.16em] text-[#8E8A82] uppercase">
              SCORE
            </div>
            <div className="font-cinema text-[22px] text-[#FDF5E1] sm:mt-1 tabular-nums">
              {score.toLocaleString()}
            </div>
          </div>

          <div className="h-10 rounded-xl bg-[#241715] border border-[#EC5A49]/85 px-2.5 sm:px-3.5 flex items-center gap-2 leading-none">
            <svg viewBox="0 0 24 24" className="hidden sm:block w-4 h-4 text-[#EC5A49] shrink-0" fill="none">
              <path d="M11 3L12.8 9.2L19 11L12.8 12.8L11 19L9.2 12.8L3 11L9.2 9.2L11 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            <div>
              <div className="hidden sm:block font-mono-code text-[9px] tracking-[0.16em] text-[#EC5A49] uppercase">
                PLAYING FOR
              </div>
              <div className="font-cinema text-[18px] sm:text-[20px] text-[#FDF5E1] tracking-[0.02em] sm:mt-0.5 tabular-nums whitespace-nowrap">
                +{scoreYield} PTS
              </div>
            </div>
          </div>

          <nav className="flex items-center gap-1.5">
            {onOpenFilters && (
              <button type="button" onClick={onOpenFilters} className={`hidden md:flex ${iconButton}`} aria-label="Cinema filters" title="Filters">
                <SlidersHorizontal className="w-4 h-4" />
                {hasActiveFilters && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#EC5A49]" />}
              </button>
            )}
            {onOpenStats && (
              <button type="button" onClick={onOpenStats} className={`hidden md:flex ${iconButton}`} aria-label="View career game statistics" title="Stats">
                <BarChart2 className="w-4 h-4" />
              </button>
            )}
            {onOpenHowToPlay && (
              <button type="button" onClick={onOpenHowToPlay} className={`hidden md:flex ${iconButton}`} aria-label="How to play guide" title="Rules">
                <HelpCircle className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSound}
              className={iconButton}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#EC5A49]" />}
            </button>
            <button type="button" onClick={onPause} className={iconButton} aria-label="Pause Game" title="Pause">
              <Pause className="w-4 h-4" />
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
};
