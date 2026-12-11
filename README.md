# ZAP FC

**Play different.** Football mind-games in the Starknet League.

ZAP is a turn-based football mind-game rendered live in a real 3D stadium. Every turn you and your rival each pick a **read** — commit yours before he does, watch both flip at the reveal, and swing the momentum. Read him right and you march the ball from midfield to the box; read him wrong and you're chasing shadows. Eight community-made clubs, seven matchdays, one season. Play free, no wallet needed.

- **Live 3D engine** — Babylon.js stadium (high/low tier models), 22 players with kits, numbers and natural skin tones, broadcast camera, crowd audio.
- **The read duel** — you and the opponent pick reads simultaneously; the result is resolved by a deterministic, seeded rules engine, then played out on the pitch.
- **A league that fights back** — every club has its own formation, read weights and an `adapt` factor that chases your habits. Predictable players get punished.
- **Optional on-chain season** — league matches of signed-in players can be committed, revealed and settled on Starknet with sponsored fees. Everything works offline without any of it.

## Quick start

Prerequisites: Node.js (recent LTS, 20+; we develop on 22) and npm.

```bash
npm install
cp .env.example .env   # every value is optional — empty .env = offline demo mode
npm run dev            # game on http://localhost:5173
```

The dev server serves the landing page at `/` and the game at `/app.html`.

Production:

```bash
npm run build          # outputs dist/
npm run server         # one process serves dist/ + the /api on PORT (default 8787)
```

`npm run server` proxies nothing in dev — the Vite dev server forwards `/api` calls to `http://localhost:8787` (see `vite.config.ts`).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 |
| `npm run build` | Production build (all pages) into `dist/` |
| `npm test` | Vitest run (`src/**/*.test.ts`) — rules, league, chain and app units |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run server` | Sign-in API + static host on `PORT` (8787) |
| `npm run sim` | Headless match simulation (`scripts/sim.ts`) |
| `npm run stats` | Aggregate sim statistics (`scripts/stats.ts`) |
| `npm run e2e:bot` | End-to-end bot protocol check, no browser needed (see `CHAIN.md`) |
| `npm run stadium` | Re-optimize the source stadium GLB into `public/models` |

## Configuration

Copy `.env.example` to `.env`. **Everything is optional** — with an empty `.env` the game runs fully offline in demo mode. Only `VITE_`-prefixed values reach the browser.

| Variable | Purpose |
| --- | --- |
| `VITE_PRIVY_APP_ID` / `VITE_PRIVY_CLIENT_ID` | Privy sign-in (Google / email). Empty = clearly-labelled practice account, no wallet. |
| `VITE_STARKNET_NETWORK` | Network preset for the wallet (default `sepolia`). |
| `PRIVY_APP_ID` / `PRIVY_APP_SECRET` | Server-side Privy keys — never shipped to the browser. |
| `PORT` | Port for `npm run server` (default 8787). |
| `VITE_GATEWAY_URL` | Sponsor gateway: SNIP-29 / AVNU-style paymaster every on-chain call goes through. Also health-pinged on page load to wake it up. |
| `VITE_BOT_URL` | Bot service that plays the away side (must allow your origin and answer `GET /health`). Also health-pinged on load. |
| `VITE_ZAP_GAME` | The `zap_game` contract address. Setting it (together with the two URLs above) switches on-chain league play. |
| `VITE_RPC_URL` | Optional RPC override for reads and the Starkzap SDK. |
| `VITE_POSTHOG_KEY` or `VITE_POSTHOG_PROJECT_TOKEN` | PostHog project key (either name works). **Without a key nothing is tracked, no network call is made, and no SDK code ships.** |
| `VITE_POSTHOG_HOST` | Optional ingestion host for self-hosted / EU PostHog (default `us.i.posthog.com`). |

## The rules in one minute

- Each turn you pick one of nine reads: `LONG`, `DRIVE`, `WIDE` in midfield; `FINISH`, `SPLIT`, `HOLD` in attack; `PRESS`, `COVER`, `DROP` when defending.
- Both reads are committed hidden, then revealed together. A deterministic engine (seeded per match) resolves the duel: base chance, stat gap, zone bonus, momentum, fatigue and home advantage all feed the roll.
- Momentum swings with the result and is visible in the HUD, along with the opponent's last reads — watch for patterns, they're real.
- Half-time and stoppage time are derived from the match seed, not chosen.
- "Sim to end" fast-forwards the remaining turns with random picks and reports the result to the league — it exists so a decided match never blocks you. An early-simmed result is marked as such.
- The engine has two phases of play, `MIDFIELD` and `ATTACK` (defence is the same board seen from the other side); the pitch view advances zones as you win turns.

## The league

**Starknet League, Season 01** — eight community-made clubs (not official teams of the projects whose names they carry; crests and kits are original): **AVNU, READY, BRAAVOS, EKUBO, XVERSE, PARADEX, BRAMBLE, VERSE**.

Each club in `src/data/ecosystems.ts` defines:

- `strength` — stable rating used for opponent stats (kept under 80 on purpose);
- `formation` — e.g. `4-3-3`;
- `weights` — which reads the club likes to pick;
- `adapt` — how hard it chases *your* habits (1.0 = the standard opponent).

Pick a club at sign-in and you play the season's fixtures; free play is always available without signing in.

## Pages

| Page | What it is |
| --- | --- |
| `/` (`landing.html`) | Public landing page (sections, club cards, FAQ, CTA). |
| `/app.html` | The game shell: sign-in, club pick, hub, fixtures, result cards. Embeds the match. |
| `/play.html` | The live match view — also usable standalone with URL parameters. |
| `/index.html` | The pre-3D HTML-HUD match runner from the early passes, still shipped. |
| `/scene.html`, `/moment.html`, `/players.html`, `/kit.html` | Developer harnesses (scene test, moment replay, kit sheets). |

### Useful `play.html` parameters

| Parameter | Effect |
| --- | --- |
| `?manual=1` | Match advances only when driven (used by tests and captures). |
| `?seed=42` | Deterministic match seed — same seed, same match. |
| `?tier=low` / `?tier=high` | Force asset tier; default auto-detects. |
| `?fast=4` | Dev only: run the match clock at 4x (1–8). |
| `?cm` / `?cp` | Chain match id / player id — the app sets these for on-chain matches. |
| `?chainslow` / `?chainfail` | Debug flags for the stand-in settle path (see `CHAIN.md`). |

## On-chain play (optional)

On-chain mode turns on only for **league matches of a signed-in pass holder** when `VITE_ZAP_GAME`, `VITE_GATEWAY_URL` and `VITE_BOT_URL` are all set. Then:

1. `register_club` runs once — the player's first sponsored call also deploys the wallet (no funds needed, the paymaster covers fees).
2. `start_match` opens the on-chain match; the bot plays the away side through commit/reveal (your read and salt never leave the browser before the reveal — only the hash does).
3. At full time the signed transcript is stored first, then `settle_match` is sent with spaced retries — a failed call or closed tab retries on the next visit.
4. The result card shows **"Recorded"** with the transaction for on-chain matches, and "Not saved on-chain" otherwise.

If the bot is down or `start_match` fails, that match simply plays offline and you're told. Free play and demo mode never touch the chain. Full details: [`CHAIN.md`](CHAIN.md).

Quick check that the bot protocol works, no browser required:

```bash
# in the bot service repo:
ALLOW_NO_CHAIN=1 PORT=8787 npm run dev
# here:
BOT_URL=http://localhost:8787 OPP=0 npm run e2e:bot
```

## Sign-in and the server

Season pass flow: Privy social sign-in in the browser, then the local service (`npm run server`) creates the player's Starknet wallet; the Starkzap SDK uses it with the sponsor gateway as paymaster. The season pass is free and is not stored on a server or on chain. Without Privy keys the app runs in demo mode. Full setup: [`server/README.md`](server/README.md).

## Analytics

PostHog is wired through thin wrappers (`src/landing/analytics.ts`, `src/app/analytics.ts`) with `capture_pageview: false` and `autocapture: false` — only named events are sent:

- Landing: `landing_view`, `section_view`, `scroll_depth`, `cta_click`, `club_card_click`, `faq_open`
- App: `app_open`, `free_play_click`, `sign_in_started`, `sign_in_completed`, `club_picked`, `kickoff_click`, `full_time`

No key configured → nothing tracked, no requests, no SDK in the bundle (dead-code eliminated at build time).

## Project layout

```
zap-fc/
├─ CHAIN.md                # on-chain integration deep-dive
├─ server/                 # sign-in API + static host (see server/README.md)
├─ legacy/zap-v1/          # the original prototype, untouched, kept for reference
├─ public/
│  ├─ models/              # stadium_high/low.glb, player.glb, player_lod.glb, remy.glb, ball.glb, crowd.json
│  └─ art/ audio/ brand/ fonts/ shots/ sponsors/ tex/
├─ scripts/                # sim, stats, stadium optimizer, e2e bot
└─ src/
   ├─ app/                 # game shell: routes, hub, sign-in, store, intro, share
   ├─ scene/               # Babylon.js match: stadium, actors, kits, camera, match.ts phase machine
   ├─ rules2/              # deterministic match engine (reads, turns, momentum, stoppage)
   ├─ league/              # season, fixtures, standings
   ├─ opponent/            # opponent AI
   ├─ hud/                 # HUD components, crests, moment HUD
   ├─ chain/               # wallet, bot client, transcript, settle, config
   ├─ landing/             # landing page
   ├─ data/                # clubs, beats, timing, shots, extras (JSON/TS data)
   ├─ director/ audio/ kit/ game/  # camera direction, sound, kit painting, HTML-session turn flow
   └─ vite-env.d.ts        # Vite env typings
```

## Testing

```bash
npm test          # unit tests (rules engine, league, chain, app)
npm run typecheck # strict TypeScript, zero errors expected
npm run sim       # headless batch simulations for balance checks
```

## Notes

- Typefaces: Anton (display) and Inter (body), loaded from Google Fonts.
- The stadium model is optimized from the Metasiberia stadium source (`npm run stadium`).
- Clubs are community-made game clubs and are not affiliated with or endorsed by the projects whose names they carry.
