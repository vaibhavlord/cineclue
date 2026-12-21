import React, { useEffect, useState } from 'react';
import { GameMode, MovieFilters } from '../types/movie';
import {
  SlidersHorizontal,
  BarChart2,
  HelpCircle,
  Volume2,
  VolumeX,
  Check,
  Zap,
  Flame,
  Users,
  Trophy,
} from 'lucide-react';
import { playProjectorClick } from '../utils/audio';
import { isFilterActive } from '../data/filterOptions';

interface TitleScreenProps {
  onStartGame: (mode: GameMode) => void;
  onOpenMultiplayer: () => void;
  onOpenStats: () => void;
  onOpenHowToPlay: () => void;
  onOpenTmdb: () => void;
  onOpenFilters: () => void;
  currentFilters: MovieFilters;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isModalOpen?: boolean;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStartGame,
  onOpenMultiplayer,
  onOpenStats,
  onOpenHowToPlay,
  onOpenFilters,
  currentFilters,
  soundEnabled,
  onToggleSound,
  isModalOpen = false,
}) => {
  const [selectedMode, setSelectedMode] = useState<GameMode | 'multiplayer'>('campaign');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !isModalOpen) {
        if (selectedMode === 'multiplayer') {
          onOpenMultiplayer();
        } else {
          onStartGame(selectedMode);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onStartGame, onOpenMultiplayer, selectedMode, isModalOpen]);

  const isDirectorCut = selectedMode === 'campaign';
  const isFastFurious = selectedMode === 'speedrun';
  const isMultiplayer = selectedMode === 'multiplayer';
  const hasActiveFilters = isFilterActive(currentFilters);

  const selectMode = (mode: GameMode | 'multiplayer') => {
    playProjectorClick();
    setSelectedMode(mode);
  };

  const navButton =
    'flex items-center gap-2 h-9 px-2 sm:px-2.5 rounded-lg hover:bg-white/[0.06] hover:text-[#EC5A49] transition-colors cursor-pointer whitespace-nowrap';

  return (
    // The whole title screen is exactly one window tall: nothing below the fold, no scrolling
    <div className="h-[100dvh] w-full bg-[#141413] text-[#FDF5E1] flex flex-col overflow-hidden select-none">
      {/* Top Navigation Bar */}
      <header className="w-full border-b border-white/[0.08] shrink-0">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-5 min-w-0">
            <BrandMark />
            <span className="hidden lg:inline-block font-mono-code text-[11px] tracking-[0.18em] text-[#8E8A82] uppercase">
              WATCHED IT? PROVE IT.
            </span>
          </div>

          <nav className="flex items-center gap-1 sm:gap-2 text-[14px] font-medium text-[#FDF5E1]">
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="hidden sm:flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#EC5A49]/15 border border-[#EC5A49]/35 text-[#EC5A49] hover:bg-[#EC5A49]/25 transition-colors cursor-pointer text-[13px] font-semibold whitespace-nowrap"
              aria-label="1v1 Online Multiplayer"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>1v1 Duel</span>
            </button>

            <button type="button" onClick={onOpenStats} className={navButton} aria-label="View career game statistics" title="Stats">
              <BarChart2 className="w-4 h-4 text-[#C9C3B8]" />
              <span className="hidden md:inline">Stats</span>
            </button>

            <button type="button" onClick={onOpenHowToPlay} className={navButton} aria-label="How to play guide" title="Rules">
              <HelpCircle className="w-4 h-4 text-[#C9C3B8]" />
              <span className="hidden md:inline">Rules</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              className="w-10 h-9 rounded-lg bg-[#1A1A19] border border-white/[0.1] hover:border-white/25 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="w-4 h-4 text-[#FDF5E1]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#EAF18A]" />
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-[#EC5A49]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#EC5A49]" />
                </>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* Main: hero + mode picker + play, distributed over the remaining height */}
      <main className="flex-1 min-h-0 w-full max-w-[1180px] mx-auto px-4 sm:px-8 py-[clamp(12px,2.5vh,32px)] flex flex-col justify-between gap-[clamp(10px,2.2vh,28px)]">
        {/* Hero */}
        <section className="flex-1 min-h-0 flex items-center justify-between gap-4 overflow-hidden">
          <div className="flex flex-col items-start min-w-0">
            <div className="flex items-center gap-2.5 mb-[clamp(4px,1.2vh,14px)]">
              <span className="w-2 h-2 rounded-full bg-[#EC5A49] inline-block" />
              <span className="font-mono-code text-[11px] sm:text-xs tracking-[0.2em] text-[#D7D0C3] uppercase font-medium">
                THE FILM TRIVIA GAME
              </span>
            </div>

            <h1 className="font-cinema uppercase leading-[0.94] tracking-[0.015em] text-[clamp(42px,min(9vh,12vw),108px)]">
              <span className="block text-[#FDF5E1]">SEEN IT?</span>
              <span className="block text-[#EC5A49]">PROVE IT.</span>
            </h1>

            <p className="mt-[clamp(6px,1.6vh,20px)] text-[#C2BCB0] text-[clamp(13px,2vh,19px)]">
              A few frames. One film. Time to put your movie brain to work.
            </p>
          </div>

          {/* Mascot fills whatever height the hero has (never pushes content off-screen) */}
          <div className="h-full min-h-0 max-h-[420px] flex items-center justify-end shrink">
            <img
              src="/assets/popcorn-mascot.png"
              alt="CineClue Popcorn Mascot wearing 3D glasses with Movie Night ticket and film strip"
              className="h-full max-h-full w-auto max-w-[38vw] object-contain"
            />
          </div>
        </section>

        {/* Mode picker */}
        <section className="shrink-0">
          <div className="flex items-center justify-between mb-[clamp(6px,1.2vh,14px)]">
            <span className="font-mono-code text-[11px] sm:text-[13px] font-semibold tracking-[0.16em] text-[#FDF5E1] uppercase">
              CHOOSE YOUR FEATURE
            </span>
            <span className="hidden sm:inline text-[13px] text-[#9A948A]">
              Solo speedruns or live head-to-head battles.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 sm:gap-4">
            <ModeCard
              selected={isDirectorCut}
              onSelect={() => selectMode('campaign')}
              ariaLabel="Director's Cut Campaign Mode"
              kicker="THE ORIGINAL"
              kickerIcon={<FilmStripIcon />}
              title="Director's Cut"
              meta="5 Scenes · 5 Guesses"
              description="The slow burn. Study the scenes and name that film. No clock, just instinct."
              accent="#EC5A49"
              selectedClasses="bg-gradient-to-br from-[#33201C] via-[#2C1C19] to-[#231715] border-[#EC5A49] shadow-[0_4px_0_0_#823328]"
              medallionBg="bg-[#532B22]/90"
              medallion={<ClapperIcon />}
            />
            <ModeCard
              selected={isFastFurious}
              onSelect={() => selectMode('speedrun')}
              ariaLabel="Fast & Furious 15s Blitz Mode"
              kicker="AGAINST THE CLOCK"
              kickerIcon={<Zap className="w-3.5 h-3.5 text-[#C2B6EF] fill-[#C2B6EF] shrink-0" />}
              title="Fast & Furious"
              meta="15s Timer"
              description="The adrenaline cut. Beat the clock before your movie brain goes blank."
              accent="#C2B6EF"
              selectedClasses="bg-gradient-to-br from-[#282438] via-[#221F30] to-[#1B1924] border-[#C2B6EF] shadow-[0_4px_0_0_#594F82]"
              medallionBg="bg-[#33303E]"
              medallion={<StopwatchIcon />}
            />
            <ModeCard
              selected={isMultiplayer}
              onSelect={() => selectMode('multiplayer')}
              ariaLabel="1v1 Online Multiplayer Mode"
              kicker="LIVE MULTIPLAYER"
              kickerIcon={<Flame className="w-3.5 h-3.5 text-[#EAF18A] fill-[#EAF18A] shrink-0" />}
              title="1v1 Online Duel"
              meta="60s Speed Duel · Live Code"
              description="Real-time head-to-head. Same movie, same clues. First buzzer to submit wins the point."
              accent="#EAF18A"
              selectedClasses="bg-gradient-to-br from-[#382618] via-[#2D1F14] to-[#22170F] border-[#EAF18A] shadow-[0_4px_0_0_#757A33]"
              medallionBg="bg-[#42391F]"
              medallion={<Trophy className="w-[55%] h-[55%] text-[#EAF18A]" />}
            />
          </div>
        </section>

        {/* Play + Filters */}
        <section className="shrink-0">
          <div className="grid grid-cols-12 gap-2 sm:gap-4">
            <button
              type="button"
              data-start="true"
              onClick={() => {
                if (isMultiplayer) {
                  onOpenMultiplayer();
                } else {
                  onStartGame(selectedMode as GameMode);
                }
              }}
              aria-label="Start Game"
              className="col-span-9 h-[clamp(48px,7vh,64px)] rounded-[14px] bg-[#EC5A49] hover:bg-[#F26655] active:translate-y-[2px] text-[#141413] shadow-[0_4px_0_0_#873329] flex items-center justify-center gap-3 transition-all cursor-pointer px-4"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#141413] shrink-0" fill="none">
                <path d="M6 4.5L19 12L6 19.5V4.5Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
              </svg>
              <span className="font-cinema text-[clamp(24px,3.6vh,32px)] tracking-[0.03em] leading-none text-[#141413]">
                PLAY
              </span>
              <span className="hidden sm:inline text-[15px] font-semibold text-[#141413] tracking-[-0.01em] truncate">
                &mdash; {isDirectorCut ? "Director's Cut" : isFastFurious ? 'Fast & Furious' : '1v1 Online Duel'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenFilters}
              aria-label="Cinema Filters"
              className={`col-span-3 h-[clamp(48px,7vh,64px)] rounded-[14px] border flex items-center justify-center gap-2 text-[15px] font-semibold transition-all cursor-pointer ${
                hasActiveFilters
                  ? 'bg-[#2B201E] border-[#EC5A49] text-[#FDF5E1] shadow-[0_4px_0_0_#823328]'
                  : 'bg-[#20201F] hover:bg-[#282827] border-white/[0.1] text-[#FDF5E1] shadow-[0_4px_0_0_#0D0D0C]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 text-[#FDF5E1]" />
              <span className="hidden sm:inline">Filters{hasActiveFilters ? ' •' : ''}</span>
              {hasActiveFilters && <span className="sm:hidden w-1.5 h-1.5 rounded-full bg-[#EC5A49]" />}
            </button>
          </div>

          {/* Micro footer only when there is room for it */}
          <div className="hidden tall:flex items-center justify-between gap-2 mt-4 text-xs">
            <span className="font-mono-code text-[11px] tracking-[0.16em] text-[#8E8A82] uppercase">
              ALL GENRES. ALL ERAS. ALL YOU.
            </span>
            <div className="hidden sm:flex items-center gap-2 text-[#8E8A82] text-[12px]">
              <span>Ready when you are.</span>
              <kbd className="px-2 py-0.5 rounded bg-[#1C1C1B] border border-white/[0.12] font-mono-code text-[10px] tracking-[0.08em] text-[#C9C3B8]">
                ENTER ↵
              </kbd>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

interface ModeCardProps {
  selected: boolean;
  onSelect: () => void;
  ariaLabel: string;
  kicker: string;
  kickerIcon: React.ReactNode;
  title: string;
  meta: string;
  description: string;
  accent: string;
  selectedClasses: string;
  medallionBg: string;
  medallion: React.ReactNode;
}

/** A mode card: a compact row on phones, a card on wider screens; text trims on short windows. */
const ModeCard: React.FC<ModeCardProps> = ({
  selected,
  onSelect,
  ariaLabel,
  kicker,
  kickerIcon,
  title,
  meta,
  description,
  accent,
  selectedClasses,
  medallionBg,
  medallion,
}) => (
  <button
    type="button"
    onClick={onSelect}
    aria-label={ariaLabel}
    aria-pressed={selected}
    className={`group relative rounded-[16px] sm:rounded-[20px] text-left transition-all cursor-pointer overflow-hidden border-2 px-3.5 py-2.5 md:p-[clamp(14px,2.2vh,26px)] flex md:flex-col items-center md:items-stretch gap-3 md:gap-0 md:justify-between md:h-[clamp(132px,22vh,232px)] ${
      selected ? selectedClasses : 'bg-[#20201F] hover:bg-[#262625] border-white/[0.08] shadow-[0_3px_0_0_#0D0D0C]'
    }`}
  >
    {/* Phone: small medallion at the left of the row */}
    <span className={`md:hidden w-11 h-11 rounded-full ${medallionBg} flex items-center justify-center shrink-0 [&>svg]:w-6 [&>svg]:h-6`}>
      {medallion}
    </span>

    {/* Kicker row (cards) */}
    <div className="hidden md:flex items-center justify-between w-full">
      <div className="flex items-center gap-1.5">
        {kickerIcon}
        <span className="font-mono-code text-[11px] font-semibold tracking-[0.14em] uppercase" style={{ color: accent }}>
          {kicker}
        </span>
      </div>
      <SelectedDot selected={selected} accent={accent} />
    </div>

    <div className="relative z-10 min-w-0 flex-1 md:flex-none md:pr-[clamp(64px,9vh,112px)]">
      <h2 className="font-cinema text-[22px] md:text-[clamp(26px,4vh,40px)] text-[#FDF5E1] leading-none tracking-[0.02em] truncate">
        {title}
      </h2>
      <p className="font-mono-code text-[12px] md:text-[13px] mt-1 md:mt-[clamp(4px,0.9vh,8px)] font-medium" style={{ color: accent }}>
        {meta}
      </p>
      <p className="hidden md:block short:hidden text-[13px] lg:text-[14px] text-[#B8B1A6] leading-snug mt-2 max-w-[330px] line-clamp-2">
        {description}
      </p>
    </div>

    <span className="md:hidden flex">
      <SelectedDot selected={selected} accent={accent} />
    </span>

    {/* Card medallion, sized to the card */}
    <div className="hidden md:flex pointer-events-none absolute right-[clamp(12px,2vh,24px)] bottom-[clamp(12px,2vh,24px)]">
      <div className={`w-[clamp(56px,10vh,108px)] h-[clamp(56px,10vh,108px)] rounded-full ${medallionBg} flex items-center justify-center [&>svg]:w-[55%] [&>svg]:h-[55%]`}>
        {medallion}
      </div>
    </div>
  </button>
);

const SelectedDot: React.FC<{ selected: boolean; accent: string }> = ({ selected, accent }) =>
  selected ? (
    <span className="w-6 h-6 rounded-full text-[#141413] flex items-center justify-center shrink-0" style={{ backgroundColor: accent }}>
      <Check className="w-3.5 h-3.5 stroke-[3]" />
    </span>
  ) : (
    <span className="block w-6 h-6 rounded-full border border-white/25 shrink-0" />
  );

export const BrandMark: React.FC<{ onClick?: () => void }> = ({ onClick }) => {
  const content = (
    <>
      <svg viewBox="0 0 28 28" className="w-6 h-6 text-[#EC5A49] shrink-0" fill="none">
        <rect x="3" y="12" width="22" height="13" rx="2.5" stroke="currentColor" strokeWidth="2" />
        <g transform="rotate(-12 3 11)">
          <rect x="3" y="6" width="22" height="5" rx="1.5" stroke="currentColor" strokeWidth="2" />
          <path d="M8 6L6.5 11M15 6L13.5 11M22 6L20.5 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </g>
      </svg>
      <span className="font-cinema text-[24px] sm:text-[26px] tracking-[0.03em] text-[#EC5A49] leading-none">CINECLUE</span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="flex items-center gap-2.5 cursor-pointer hover:opacity-90 transition-opacity" aria-label="Return to CineClue Home">
      {content}
    </button>
  ) : (
    <div className="flex items-center gap-2.5">{content}</div>
  );
};

const FilmStripIcon = () => (
  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 text-[#EC5A49] shrink-0" fill="currentColor">
    <path d="M2 2a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H2zm1 2h2v2H3V4zm0 3h2v2H3V7zm0 3h2v2H3v-2zm8-6h2v2h-2V4zm0 3h2v2h-2V7zm0 3h2v2h-2v-2z" />
  </svg>
);

const ClapperIcon = () => (
  <svg viewBox="0 0 64 64" className="text-[#EC5A49]" fill="none">
    <g transform="rotate(-10 32 36)">
      <rect x="13" y="29" width="38" height="23" rx="4" stroke="currentColor" strokeWidth="2.4" />
      <g transform="rotate(-18 13 27)">
        <rect x="13" y="19" width="38" height="8" rx="2.5" stroke="currentColor" strokeWidth="2.4" />
        <path d="M22 19L19 27M34 19L31 27M46 19L43 27" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </g>
  </svg>
);

const StopwatchIcon = () => (
  <svg viewBox="0 0 64 64" className="text-[#C2B6EF]" fill="none">
    <path d="M25 12L39 14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="32" cy="36" r="17" stroke="currentColor" strokeWidth="2.5" />
    <path d="M32 36L40 31" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);
