# ZAP brand pass: PLAY DIFFERENT

Palette: deep navy #0B1428, electric lime #A3F522, white #FFFFFF, steel grey #68758A (small text uses a lighter steel, #9AA7BC, for contrast). Cream #F1EEE4 stays for printed things only (tickets, reports, Club records). Gold only for wins.
Principles: bold geometry (slanted cuts, sharp corners), electric accents (lime is a highlight), dark gaming environments.

## One identity, different environments (`data-env` on `.shell`)
| Screen | Environment |
|---|---|
| Home | night stadium (portrait) / blue halftone stadium (landscape) behind the matchday ticket |
| Play (modes, ladder) | chalk tactics board |
| Club | carbon + cream printed records, stamp, serial |
| Formation | real pitch art: mown stripes, grass grain, chalk lines, coaching arrows, gliding tokens |
| Versus | club-colour lightning split over the stadium art |
| Match | chalk-board play cards, white dashed pitch arrows, lime player indicator with clock arc |

Art lives in `public/art/`. Fonts: Barlow Condensed is now also in `public/fonts/` (not yet wired as @font-face; the app still loads Google Fonts).

## Full time and settlement
Trigger: the 90' whistle or the End match button (needs a second tap). The match page posts the final score, both read lists and a per-turn log to the app shell, which shows the full-time report and calls `settleMatch()` in `src/chain/settle.ts`.
- Badge states: "Match ending…" (spinner), "Recorded ✓ 0x…" (lime), "Not recorded yet · Retry".
- `matchId` = club code + seed + ladder node, so a retry can never settle the same match twice. Confirmed tx ids are saved on the result and shown as a tick in Club history.
- Plug your SDK in with `useSettler(async input => ({ tx }))`. Until then a stand-in waits ~2 s. Dev switches: `?chainslow`, `?chainfail`.
- Stats card: duels won/even/lost, momentum swing with goal dots, key moments, most used read, read comparison. All derived from the turn log.

## Kitted player (character pack)
- `scripts/build-player.sh <unzipped pack>` builds `public/models/remy.glb` (1.3 MB): one skeleton, body LOD0 (5.9k tris) + hair (0.4k) + body LOD1 (1.8k), 24 in-place clips. Needs FBX2glTF on PATH. `scripts/audit-clips.mjs` and `audit-base.mjs` print the pack audit.
- No pack textures are shipped (the base had 27 MB). Each triangle takes one palette cell (skin, hair, jersey, shorts, socks, boots, trim, eyes, sole). A player = one mesh set + one material + one 128x128 atlas (`src/scene/remy.ts`, `paintAtlas`).
- Clips that travel (slide 4.4 m, trip 4.1, brace 5.1, dives 2.8, gk catch 1.2) are stored in place; the travel curve is in each animation's extras, read with `player.travel(clip)`.
- Kit sheet page: `players.html?view=front|back|side|face|squad|clips|lod` (add `&page=1` for the second page of clips on phones).
