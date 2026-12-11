/// <reference types="vite/client" />

/** Typed import.meta.env for ZAP. All VITE_ vars are public by design (they reach the browser). */
interface ImportMetaEnv {
  /** Privy app id (dashboard.privy.io). Empty/absent = demo mode, no real sign-in. */
  readonly VITE_PRIVY_APP_ID?: string;
  readonly VITE_PRIVY_CLIENT_ID?: string;
  /** 'sepolia' (default) or 'mainnet'. */
  readonly VITE_STARKNET_NETWORK?: string;
  /** Wallet gateway base URL; the host part is pinged on page load to hide the ~1 min cold start. */
  readonly VITE_GATEWAY_URL?: string;
  /** Bot service base URL, pinged on page load alongside the gateway. */
  readonly VITE_BOT_URL?: string;
  /** The zap_game contract address. With the gateway and bot URLs it switches on-chain league play (src/chain/config.ts). */
  readonly VITE_ZAP_GAME?: string;
  /** Optional RPC override for reads and the Starkzap SDK. */
  readonly VITE_RPC_URL?: string;
  /** PostHog project key. Without it analytics is a no-op. `VITE_POSTHOG_PROJECT_TOKEN` (the
   *  wizard's name) works too — same value, either name. */
  readonly VITE_POSTHOG_KEY?: string;
  readonly VITE_POSTHOG_PROJECT_TOKEN?: string;
  /** PostHog ingestion host, default https://us.i.posthog.com. */
  readonly VITE_POSTHOG_HOST?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv & { [key: string]: string | boolean | undefined };
}
