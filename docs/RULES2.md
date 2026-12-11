# ZAP FC rules v2: the Game Design Concept PDF as code (Pass 6A)

Update: random clock added, and the grid is now "v2" (the PDF grid with 3 cells changed, see the end). 97 tests pass.

Lives in `src/rules2/` (the Pass 1 rules stay until the scene is switched over in the next step).
    npx vitest run src/rules2          # 22 tests
    npx vite-node scripts/sim2.ts 3000 # balance report

## Built straight from the PDF
Phases (midfield, attack, defend, goal), blind commit, the one grid (section 6), zone modifiers (section 5), the formula
`min(95, max(5, base + 0.5*(your stat - their stat) + zone + 2*momentum - 0.3*fatigue))`, the roll-outcome table, the momentum table
(+2/-2, +1, -1, -3/+3, goal resets both), four formations with hidden unlocks at 80, 20 turns, turn 1 = 5', turn 10 = 45', turn 20 = 90',
conceding side kicks off, AI tracking your last three same-phase reads. Randomness is stateless and seeded (`unit(seed, key)`), so every match replays exactly.
Every worked example in the PDF (91%, 55%, 50%, 36%, the 5% and 95% caps) is a test.

## Things the PDF does not say (my assumptions, all in `settings.ts` or flagged here)
1. Fatigue size per read: DRIVE/PRESS/SPLIT +10, FINISH/LONG +6, DROP +4, WIDE/COVER/HOLD -3. No natural recovery.
2. Formula uses only the attacker's own momentum and fatigue. A tired defender does not help the attacker (switch: `defenderFatigueMirror`).
3. "Stay in attack with an advantage" after HOLD beats COVER = +10 chance on the next attack read, spent after one turn.
4. Losing the ball (turnover, goal conceded) gives the opponent the ball in midfield, centre zone.
5. After a midfield win: DRIVE and LONG land in the centre, WIDE in the left or right zone (seeded coin).
6. Half-time (after turn 10): away kicks off the second half in midfield, centre. Momentum and fatigue carry over.
7. Timeout picks the safest read on offer.
8. Random clock (your call): each turn takes a seeded 60 to 140% share of the 90 minutes, turn 20 always ends on 90', half-time is the first turn that reaches 45', stoppage 1 to 4 minutes is shown at 45+ and 90+. The clock never depends on the roll or the reads, so it cannot leak a result.
9. AI follows its prediction 15% / 50% / 85% of the time when 1 / 2 / 3 of your last three same-phase reads match; otherwise it mixes uniformly.

## Balance findings (3,000 matches each, 4-3-3, all stats 70)
- AI vs AI: 1.47 goals a match, 30% / 39% / 31% home / draw / away. That scoreline is healthy.
- Attack phase: PRESS beats every attacking read in the grid, and in a 4-3-3 FINISH and SPLIT are identical rows. So the defender's best reply is always PRESS and the attacker's pick does not matter.
  A defender who always PRESSes concedes 0.00 goals a match (home never lost in 3,000 matches). Fatigue cannot fix this, because a goal needs a "win" cell and PRESS never gives one.
- Midfield: with no DROP in a 4-3-3, LONG is never worse than DRIVE against any defence. Always-LONG beats the AI (26.7% wins vs 18.4% losses, 0.50 vs 0.40 goals) while always-DRIVE or always-WIDE lose about 60% of the time.
- 4-5-1 with Pace 80: FINISH dominates SPLIT, PRESS dominates DROP and COVER.

## The decision: v2 grid (3 cells changed)
I searched all 19,683 possible grids for each phase and counted dominated or duplicate reads in every formation matchup.
- No grid can be clean everywhere, because formations with only two buttons force dominance. So the rule is: be clean in what v1 ships (4-3-3, all stats 70), and make the tests fail if that ever breaks.
- Midfield, PDF grid: only DRIVE vs LONG was broken (LONG never worse). Attack, PDF grid: PRESS beat everything (16 findings).
- Chosen changes, each justified by what the read means: LONG vs COVER win -> neutral (COVER reads the long ball); SPLIT vs PRESS lose -> win (runner goes in behind the press); SPLIT vs COVER win -> lose (COVER reads the pass).
  Everything else is the PDF. The PDF's own mind-game (opponent assumes FINISH-only and picks the counter, hidden SPLIT beats it) now actually works: PRESS stops FINISH, SPLIT beats PRESS.
- Result (2,000 matches): AI vs AI 1.42 goals, 33% / 38% / 29%. Always PRESS loses 86%, always COVER loses 79%. Random vs AI is 31% wins, 30% losses. No fixed attacking read beats the AI.
- Known limit: always LONG never loses the ball, so it is a draw-farming loop (0% wins, 16% losses). Fatigue and the wasted-turn momentum penalty are the levers if it feels dull.
- Not solved yet, by design: once HOLD, DROP or the other formations are in play, the grid must be re-checked. `scripts/gridsearch.ts` and `scripts/gridsearch2.ts` do that; `src/rules2/balance.test.ts` is the guard.
