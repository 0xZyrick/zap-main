# ZAP FC

**Play different.** Football Strategy Game Onchain.

ZAP is a turn-based strategy football game built in a real 3D world. Every turn you and your rival each pick a **read** — commit yours before he does, watch both flip at the reveal, and swing the momentum. Read him right and you march the ball from midfield to the box; read him wrong and you're chasing shadows. Eight community-made clubs, seven matchdays, one season. Play free, no wallet needed.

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

The dev server serves the landing page at `/` and the game at `/play`.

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
| `DATABASE_URL` | Server-only Neon pooled PostgreSQL connection string for the signed-in ZAP Coins ledger. Apply `db/migrations/001_zap_coin_rewards.sql` to the Neon database first. |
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
- The match stays connected on the pitch: every situation starts where the last one ended — wide play stays wide, counters start from where the ball was won, the midfield carries up the pitch turn by turn — and when the opponent has the ball the whole board mirrors, so their attack runs at your goal with your keeper on his line. Real restarts (kick-off, after a goal, half-time) stage like real matches: the taker stands over a ball placed ON the centre spot, everyone else waits in his own half, and the beat develops out of the circle (`src/director/match-director.ts` → `stageSituation` / `kickoffEnd`). The rules engine is untouched: this is pure staging.
- Between situations nobody teleports: once a beat dies, the cast jogs from where they stand into the next shape — staggered starts, and the pace scales with the distance (a turnover sprint across the pitch takes longer than a stroll into shape) — while the dead ball glides to the taker (`src/scene/match.ts` → `repoStep`). Keepers and real restarts stay instant.
- The camera always films the action from your side: every shot is authored in the attack frame and the rig flips its x axis when the play is mirrored. The defending shots are ball-anchored on YOUR goal's side of the ball, so the camera settles behind your half within a second or two instead of hanging behind the opponent's attack; the goal-line shot cuts in fast and frames the ball hitting the net, the celebration orbits the scorer, and kick-offs get the full-stadium establishing view (`src/scene/camera-rig.ts`, `src/data/shots.json`).
- The animation library actually plays in matches: beats carry `clips` cues (`src/data/beats2.json`, resolved in `src/director/match-director.ts`, fired by `src/scene/beat-player.ts`) so the keeper dives at every shot and dives the way the ball goes, the scorer and his mates celebrate with `victory`/`fist` while the beaten defender sulks (`defeated`), defenders slide into challenges on `SURVIVED`, tackled carriers `trip`, and the jockeying defender `brace`s. Between plays the jog into shape picks `run`/`jog`/`walk` from the distance, so a group moves like people, not like a swarm. A `gk_dive` cue resolves left/right at play time from the keeper's own frame, so one cue serves both goals.
- The LED perimeter boards are 1.4 m tall (`BOARD_H` in `src/scene/props.ts`) — tall enough to read the sponsor banners from the broadcast camera, still under crossbar height. The banner sheet's repeat count adapts so the art never stretches.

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
| `/` | Public landing page (sections, club cards, FAQ, CTA). |
| `/play` | The game shell: sign-in, club pick, hub, fixtures, result cards. Embeds the match. |
| `/play.html` | The live match view — also usable standalone with URL parameters. |
| `/vs/[id]` (`vs.html`) | The shared match report card — renders from the link payload alone, no backend (Vercel rewrite `/vs/:id`). |
| `/daily`, `/challenge/[slug]` (`challenge.html`) | The challenge board: today's scenario pinned on top, the full board below, one scenario per `?c=slug`. |
| `/scene.html`, `/moment.html`, `/players.html`, `/kit.html` | Developer harnesses (scene test, moment replay, kit sheets). |

### Useful `play.html` parameters

| Parameter | Effect |
| --- | --- |
| `?manual=1` | Match advances only when driven (used by tests and captures). |
| `?seed=42` | Deterministic match seed — same seed, same match. |
| `?tier=low` / `?tier=high` | Force asset tier; default auto-detects. |
| `?fast=4` | Dev only: run the match clock at 4x (1–8). |
| `?scenario=slug` | Config-driven short scenario (see `src/challenges/scenarios.ts`) — starts mid-story with a win condition. |
| `?cm` / `?cp` | Chain match id / player id — the app sets these for on-chain matches. |
| `?chainslow` / `?chainfail` | Debug flags for the stand-in settle path (see `CHAIN.md`). |

## Challenges, sharing and tracking

**Config-driven scenarios** (`src/challenges/scenarios.ts`) — a challenge is a data object, never a fork of the engine:
`slug, title, tagline, brief, formation, opponent, pace, stars, turns, start (minute / score / possession / phase / momentum), opponentStyle (press | balanced | counter | deep-block), win (kind + label), sponsor?`.
The engine supports it natively: `createMatch(..., { start, totalTurns })` seeds the clock from the scenario minute (`clockPlan(seed, total, startMinute)`, bit-identical to the classic plan at start 0), and `styleRead` gives the AI its scenario personality. Win conditions are judged from the full-time score alone (`judge`), so a shared link stays verifiable. Add an object to `SCENARIOS` and the board, the app shell and the share card all pick it up — no progression locks, no leaderboards, every challenge stands alone.

**Challenge board** — `/daily` (and `/challenge/[slug]` on Vercel rewrites) renders the coach's clipboard: today's challenge pinned on top (rotates by day of year), the full board below. PLAY CHALLENGE hands off to `/play/challenge/slug`, which plays the scenario with no sign-in, no league writes and no free-play meter.

**ZAP Coins** — a participation-first game-points system: each completed league, free-play, or challenge match earns **10 coins**, with **5 extra for a match win** (losses and draws still earn participation coins). Clearing the featured daily challenge earns **15 extra coins once per local calendar day**. Match milestones award **25 at 5 matches, 50 at 10, 100 at 25, and 200 at 50**. Guest/demo claims stay on this device; signing in syncs them to the Neon ledger keyed to the verified Privy account, so the balance follows that social login across devices. The balance appears in the hub, club record, and full-time results. Claims are deduplicated, but match results are client-reported and not independently verified. These points are not transferable, redeemable, or an on-chain token; tournaments are not implemented yet, so tournament bonuses are not active.

**Shareable match card + link** — every full-time card (league, free play, challenge) has **Share match card** and **Copy link**. The card is a 1080 x 1350 canvas poster (verdict headline, score, the two signals, the dare-a-friend banner); the link carries the whole result as a compact base64url payload (`src/app/share.ts` → `matchPayload`), so `/vs/[id]?d=…` renders the snapshot on any device with no backend. The hub's MATCH REPORT slot shows the compact verdict card after a match (scoreline + reads + momentum peak) or the empty-state hook with PLAY MATCH / DAILY CHALLENGE before the first one.

**Sponsor slots** — a scenario or matchday card can carry `sponsor: { name, tagline, badge? }`; names map onto the existing LED-board sponsors (`scripts/make-ads.py`: ZAP, STARKNET, WIPPO) plus `/sponsors/zyrick.png`. The chip renders on the board card, the challenge launch screen and the share-card footer — small, never over the pitch.

**Core traction events** (PostHog, `src/app/analytics.ts`): `app_open`, `free_play_click`, `sign_in_started`, `sign_in_completed`, `club_picked`, `kickoff_click`, `match_started`, `turn_committed`, `match_completed`, `full_time` (league funnel continuity), `share_clicked`, `challenge_link_opened`, `starknet_tx`. `turn_committed` rides postMessage from the match iframe so it is counted exactly once. All of them are no-ops until `VITE_POSTHOG_KEY` exists — set it in `.env` (local) or the deploy environment, then restart, and the gameplay funnel starts flowing.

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

PostHog is wired through thin wrappers (`src/landing/analytics.ts`, `src/app/analytics.ts`). Pageviews (including in-app route changes) and anonymous visitor profiles are enabled so PostHog can populate its visitor and session analytics; broad click autocapture stays off. After real sign-in, the app identifies the user with Privy's opaque user ID (no email or wallet address), and resets the PostHog identity on sign-out.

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
