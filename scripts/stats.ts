import { buildMatchPlan, createMatch, legalReads, mulberry32, playTurn, startSecondHalf, type Read } from '../src/rules';

// Random-play sanity numbers. Not a balance study.
const n = 3000;
let goals = 0, attacks = 0, turns = 0, draws = 0, scoreless = 0;
for (let seed = 1; seed <= n; seed++) {
  const plan = buildMatchPlan(seed);
  const rng = mulberry32(seed * 17 + 3);
  let s = createMatch(plan);
  while (s.status !== 'FULL_TIME') {
    if (s.status === 'HALF_TIME') { s = startSecondHalf(s); continue; }
    const l = legalReads(s) as readonly Read[];
    const p = () => l[Math.floor(rng() * l.length)];
    const r = playTurn(s, plan, { home: p(), away: p() });
    if (r.events.includes('ENTERED_ATTACK')) attacks++;
    s = r.state;
  }
  goals += s.score.home + s.score.away;
  turns += s.turn;
  if (s.score.home === s.score.away) draws++;
  if (s.score.home + s.score.away === 0) scoreless++;
}
console.log({
  matches: n,
  avgGoals: (goals / n).toFixed(2),
  avgTurns: (turns / n).toFixed(1),
  attacksPerMatch: (attacks / n).toFixed(2),
  drawPct: ((100 * draws) / n).toFixed(0),
  scorelessPct: ((100 * scoreless) / n).toFixed(0),
});
