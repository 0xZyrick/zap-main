# Chain integration

Who does what:
- **The player's wallet** is the Privy wallet from sign-in (Google or email). `src/chain/account.ts` builds the Starkzap wallet on top of it, with the sponsor gateway as its paymaster. Nothing else signs.
- **Parent page (`src/app/main.ts`)** drives the wallet through `src/chain/wallet.ts`: `register_club` once (the first sponsored call also deploys the account), `start_match` before each league match, `settle_match` at full time. Privy signs on the server, so there are no popups and no session keys.
- **Match iframe (`src/scene/match.ts`)** is the view. In an on-chain match every turn goes through the bot (`src/chain/bot-client.ts`: commit the hash, check the bot's signature, reveal). The roll and the zone coin come from both salts. At full time the signed transcript is stored (`src/chain/transcript.ts`) before `settle_match` is sent, so a failed call or a closed tab retries on the next visit.
- **Result card** shows the real settle: "Match ending…" then "Recorded" with the transaction. Matches that were not on-chain say "Not saved on-chain".

When a match is on-chain: league matches of a signed-in pass holder, with `VITE_ZAP_GAME`, `VITE_GATEWAY_URL` and `VITE_BOT_URL` all set. Free play and demo mode never touch the chain. If the bot is down or `start_match` fails, that match plays offline and the player is told.
The current Sepolia `zap_game` deployment is `0x66bc72edd9089c0c6460e50f43dfb469a408a655cef2932ec556421c0a24dd`; set `VITE_ZAP_GAME` to this address in the frontend deployment environment.
Ending a match early simulates the rest locally, so it is never settled.

Secrets rule: a read and its salt never leave the browser before the reveal request. The commit request carries only the hash.

Setup: copy `.env.example` to `.env`, fill it in, `npm install`, then run `npm run server` and `npm run dev` (see `server/README.md` for Privy).

Check the bot first, with no chain and no browser:
    in game-wallet/services/bot:  ALLOW_NO_CHAIN=1 PORT=8787 npm run dev
    here:                         BOT_URL=http://localhost:8787 OPP=0 npm run e2e:bot
