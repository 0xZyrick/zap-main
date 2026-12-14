# Sign-in and wallets

Season pass flow: Privy social sign-in in the browser, then this service creates the player's Starknet wallet, then the Starkzap SDK
(`starknetWallet()` in `src/chain/account.ts`) uses it.

## Set up
1. At dashboard.privy.io create an app. Turn on **Email** and **Google** login.
2. Add your site to **Allowed origins** (and `http://localhost:5173` for development). If you restrict redirect URLs, add `<site>/app.html` and `<site>/`.
3. `cp .env.example .env` and fill in the app ID (twice) and the app secret.
4. Create a Neon PostgreSQL database, run [`db/migrations/001_zap_coin_rewards.sql`](../db/migrations/001_zap_coin_rewards.sql) in its SQL editor, and set `DATABASE_URL` to the pooled connection string in `.env` and the deployment environment.
5. Development: `npm run server` in one terminal, `npm run dev` in another.
6. Production: `npm run build && npm run server`. One process serves the game and the API. Put it behind HTTPS.

With no keys the app runs in **demo mode**: sign-in is a clearly labelled practice account, with no wallet and no address.

## Not done yet
- Not tested against a live Privy app (no keys were available).
- The wallet is deployed by its first sponsored call (`register_club`), through the gateway set in `VITE_GATEWAY_URL`.
- `settle_match` is wired: with the chain env vars set, `main.ts` registers the real settler through `useSettler`. See `CHAIN.md`. The stand-in in `src/chain/settle.ts` only runs with `?chainslow` or `?chainfail`.
- The season pass is free and is not stored on a server or on chain.
- Signed-in ZAP Coin claims are stored in Neon, keyed by the user ID verified from the Privy access token. The browser never supplies the database account key. Guest/demo coins remain on the device until a guest signs in and merges them.
