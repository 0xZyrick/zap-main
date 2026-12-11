/**
 * Plays one full match through the real bot over HTTP using the same code the game uses, then prints the score and
 * how many turns were signed. Catches protocol, crypto and rules mismatches before the browser is involved.
 *
 *   1. in the game-wallet repo:  cd services/bot && ALLOW_NO_CHAIN=1 PORT=8787 npm run dev      (needs BOT_PRIVATE_KEY in .env)
 *   2. here:                     BOT_URL=http://localhost:8787 OPP=0 npx tsx scripts/e2e-bot.ts      (OPP = index of the club in ECOSYSTEMS)
 */
import { BotMatch } from '../src/chain/bot-client';
import { FORMATION_IDX, READ_IDX, READ_NAMES } from '../src/chain/config';
import { ECOSYSTEMS } from '../src/data/ecosystems';
import { teamOf } from '../src/league/styles';
import { clockPlan, createMatch, playTurn, readsFor } from '../src/rules2/engine';
import type { Read, Side } from '../src/rules2/types';

const botUrl = process.env.BOT_URL ?? 'http://localhost:8787', opp = ECOSYSTEMS[Number(process.env.OPP ?? 0)] ?? ECOSYSTEMS[0];
let seed = 1 + Math.floor(Math.random() * 1e6); while (clockPlan(seed).halfTurn !== 10) seed++;
const matchId = BigInt(Date.now()), player = 0x1111n;
const m = new BotMatch({ botUrl, matchId, player, devForms: { formation: 0, oppFormation: FORMATION_IDX[opp.formation] ?? 0 } });
await m.open();
// the same match the game builds for this club: its team is the club's formation and strength
let state = createMatch(seed, { away: teamOf(opp) });
while (!state.finished) {
  const mine = readsFor(state, 'home' as Side), read = mine[Math.floor(Math.random() * mine.length)];
  const { awayRead, roll10, zoneBit } = await m.turn(READ_IDX[read]);
  state = playTurn(state, { home: read, away: READ_NAMES[awayRead] as Read }, { roll: roll10 / 10, zoneBit }).next;
}
console.log(`OK vs ${opp.name}: ${m.turns.length} signed turns, final score ${state.score.home}-${state.score.away}`);
