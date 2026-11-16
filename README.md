# CineClue

> **Watched it? Prove it.**

CineClue is an interactive movie deduction game. Identify a film from progressive clues, including scene screenshots, emoji cryptograms, taglines, dialogue, minimalist artwork, cast archetypes, and movie trivia.

## Why CineClue?

- **Play solo:** Work through a 10-round Director's Cut campaign or race the clock in Fast & Furious mode.
- **Compete live:** Create or join a 1v1 Online Duel with a shareable room code.
- **Earn a higher score:** Earlier guesses and fewer hints are worth more points. Consecutive wins increase the streak multiplier.
- **Use the built-in archive offline:** The game includes a local movie catalog and falls back to it when TMDB is unavailable.
- **Personalize the challenge:** Filter movies by country and decade, and review your career statistics and streaks.
- **Keep the experience lightweight:** Movie history, filters, stats, and player names are stored locally in the browser.

## Getting started

### Play online

You can play the deployed game at [cineclue-pink.vercel.app](https://cineclue-pink.vercel.app/).

### Prerequisites

- Node.js 20 or newer, or [Bun](https://bun.sh/)
- A modern browser

### Install and run locally

```bash
git clone https://github.com/vaibhavlord/cineclue.git
cd cineclue
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The development server runs the Vite frontend and the Express API together.

With Bun, use:

```bash
bun install
bun run dev
```

## How to play

1. Choose **Director's Cut** for untimed play, **Fast & Furious** for a 15-second speedrun round, or **1v1 Online Duel** for a head-to-head match.
2. Reveal or study the available clues and enter a movie title.
3. Use filters before starting if you want to focus on particular countries or decades.
4. Guess early to preserve the highest score. The five scene tiers are worth 1,000, 800, 600, 400, and 200 base points.
5. In a duel, one player creates a room and shares the six-character code or invite link; the second player joins before the host starts the match.


## Project structure

```text
src/
├── components/       React screens, game views, and modals
├── data/              Bundled movie catalog and filter options
├── game/              Scoring, title matching, selection, and multiplayer rules
├── services/          TMDB, Firebase, and multiplayer API clients
├── types/             Shared TypeScript models
└── App.tsx            Main game state and screen flow
api/index.js           Bundled serverless API entrypoint
server.ts              Local Express/Vite server
vercel.json            Vercel build and routing configuration
```
