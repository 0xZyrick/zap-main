import { buildMatchPlan, createMatch, displayClock, legalReads, mulberry32, playTurn, startSecondHalf, type Read } from '../src/rules';

const seed = Number(process.argv[2] ?? 1);
const plan = buildMatchPlan(seed);
const rng = mulberry32(seed * 31 + 5);
let s = createMatch(plan);
console.log(`seed ${seed}, ${plan.totalTurns} turns planned, stoppage ${plan.stoppage.join('/')}`);
while (s.status !== 'FULL_TIME') {
  if (s.status === 'HALF_TIME') { console.log('--- half-time', s.score); s = startSecondHalf(s); continue; }
  const l = legalReads(s) as readonly Read[];
  const pick = () => l[Math.floor(rng() * l.length)];
  const r = playTurn(s, plan, { home: pick(), away: pick() });
  const c = displayClock(r.state, plan);
  const t = r.result.phase === 'MIDFIELD'
    ? `MID  ${r.result.reads.home}/${r.result.reads.away} meter ${r.result.meterBefore}->${r.result.meterAfter}`
    : `ATT  ${r.result.attacker} ${r.result.attackRead} vs ${r.result.defendRead} -> ${r.result.outcome} (${r.result.pointsTotal} pts)`;
  console.log(`${String(c.minute).padStart(2)}${c.added ? '+' + c.added : '  '}'  ${t}  ${r.events.join(',')}`);
  s = r.state;
}
console.log('FT', s.score, 'turns', s.turn);
