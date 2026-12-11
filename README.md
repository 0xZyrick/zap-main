# ZAP FC, Pass 2: playable with plain buttons

**The game is `app.html` (opens at `/`). Sign-in setup: `server/README.md`.**

Pass 1 rules engine plus the computer opponent, the turn flow and a plain mobile screen.

    npm install
    npm run dev          # open on your phone via the network URL Vite prints
    npm test             # 56 tests: rules, opponent, turn flow
    npm run typecheck
    npm run build

Dev URL options: `?fast` shortens every pause except the 5 second commit clock, `?seed=7` repeats a match.

## Layout
- `src/rules`: match engine (Pass 1, unchanged).
- `src/opponent`: computer opponent. Four invented clubs in `src/data/opponents.json`. After 6 turns it also leans 35% toward countering your most frequent recent read. It only ever sees past turns, never your current choice.
- `src/league`: Starknet League season and club playing styles (see BUILD_LOG section 9).
- `src/game`: turn flow. Broadcast 2 s, commit 5 s, lock, reveal 1 s, consequence 3 s, reset. Timer out plays WIDE in midfield and HOLD in attack. Timings are in `src/data/timing.json`.
- `src/hud`: plain HTML and CSS screen. Score and minute top left, caption top centre, opponent's last 3 reads top right, meter under them, timer bar, three buttons at 15% of screen height.
- `src/data`: settings, timing, captions, opponents.
- `legacy/zap-v1`: the old game, untouched, not imported.

Keys: 1, 2, 3 or the arrow keys pick the left, middle and right button.

Not in this pass: swipe input, 3D scene, momentum, crowd sound, animations. Those come in Passes 3 to 6.
