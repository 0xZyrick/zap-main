# ZAP FC rules v2: the Game Design Concept PDF as code (Pass 6A)

Update: random clock and a v2 matchup grid are in use. Regular matches last 14 turns, with half-time after turn 7.

Lives in `src/rules2/`, used by the live match scene and challenge mode.
    npx vitest run src/rules2          # 22 tests
    npx vite-node scripts/sim2.ts 3000 # balance report

## Built straight from the PDF
Phases (midfield, attack, defend, goal), blind commit, the one grid (section 6), zone modifiers (section 5), the formula
`min(95, max(5, base + 0.5*(your stat - their stat) + zone + 2*momentum - 0.3*fatigue))`, the roll-outcome table, the momentum table
(+2/-2, +1, -1, -3/+3, goal resets both), four formations with hidden unlocks at 80, 14 turns, half-time after turn 7, turn 14 = 90',
conceding side kicks off, AI tracking your last three same-phase reads. Randomness is stateless and seeded (`unit(seed, key)`), so every match replays exactly.
Every worked example in the PDF (91%, 55%, 50%, 36%, the 5% and 95% caps) is a test.

## Things the PDF does not say (my assumptions, all in `settings.ts` or flagged here)
1. Fatigue size per read: DRIVE/PRESS/SPLIT +10, FINISH/LONG +6, DROP +4, WIDE/COVER/HOLD -3. No natural recovery.
2. Formula uses only the attacker's own momentum and fatigue. A tired defender does not help the attacker (switch: `defenderFatigueMirror`).
3. "Stay in attack with an advantage" after HOLD beats COVER = +10 chance on the next attack read, spent after one turn.
4. Losing the ball (turnover, goal conceded) gives the opponent the ball in midfield, centre zone.
5. After a midfield win: DRIVE and LONG land in the centre, WIDE in the left or right zone (seeded coin).
6. Half-time (after turn 7): away kicks off the second half in midfield, centre. Momentum and fatigue carry over.
7. Timeout picks the safest read on offer.
8. Random clock (your call): each turn takes a seeded 60 to 140% share of its half. Regular matches reach 45' after turn 7 and 90' after turn 14; stoppage is 1 to 4 minutes. The clock never depends on the roll or the reads, so it cannot leak a result.
9. AI follows its prediction 15% / 50% / 85% of the time when 1 / 2 / 3 of your last three same-phase reads match; otherwise it mixes uniformly.

## Balance findings
In a 1,000-match simulation, always playing LONG won 21% and lost 40% against the adaptive AI; it beats PRESS but loses to both set defences. The live balance guardrails are in `src/rules2/balance.test.ts`. Re-run `npx vite-node scripts/sim3.ts 2000` after a grid change.

## The decision: v2 grid (4 cells changed)
I searched all 19,683 possible grids for each phase and counted dominated or duplicate reads in every formation matchup.
- No grid can be clean everywhere, because formations with only two buttons force dominance. So the rule is: be clean in what v1 ships (4-3-3, all stats 70), and make the tests fail if that ever breaks.
- Midfield, PDF grid: only DRIVE vs LONG was broken (LONG never worse). Attack, PDF grid: PRESS beat everything (16 findings).
- Chosen changes: LONG beats PRESS but loses to COVER and DROP (a long ball goes over a press, but set defences read it); SPLIT beats PRESS (runner goes in behind the press) and loses to COVER (COVER reads the pass).
  Everything else is the PDF. The PDF's own mind-game (opponent assumes FINISH-only and picks the counter, hidden SPLIT beats it) now actually works: PRESS stops FINISH, SPLIT beats PRESS.
- Result: the updated grid is checked by the balance tests and simulation script above; old v2 measurements are not representative.
- Not solved yet, by design: once HOLD, DROP or the other formations are in play, the grid must be re-checked. `scripts/gridsearch.ts` and `scripts/gridsearch2.ts` do that; `src/rules2/balance.test.ts` is the guard.
