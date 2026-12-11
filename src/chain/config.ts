/** Chain settings come from Vite env vars. If any of the required ones is empty the game plays offline exactly as before.
 *  The wallet itself is the signed-in player's Privy/Starkzap wallet (account.ts); there is no separate account class or session key here. */
const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>;
export const CHAIN = {
  /** The zap_game contract address. */
  zapGame: env.VITE_ZAP_GAME ?? '',
  /** Optional: overrides the network preset's RPC. Used for reads and by the Starkzap SDK. */
  rpcUrl: env.VITE_RPC_URL ?? '',
  /** The sponsor gateway (a SNIP-29 / AVNU-style paymaster endpoint). Every on-chain call is sent through it, so players never need STRK. */
  gatewayUrl: (env.VITE_GATEWAY_URL ?? '').replace(/\/$/, ''),
  /** The bot service that plays the away side, signs each turn and keeps the secrets rule. */
  botUrl: (env.VITE_BOT_URL ?? '').replace(/\/$/, ''),
  get enabled(): boolean { return !!(this.zapGame && this.gatewayUrl && this.botUrl); },
};
/** Index order of formations in the contract (reference/rules-int.ts FORMATION_IDS). */
export const FORMATION_IDX: Record<string, number> = { '4-3-3': 0, '4-5-1': 1, '4-4-2': 2, '3-5-2': 3 };
/** The contract's read numbers (READ_NAMES order). */
export const READ_IDX: Record<string, number> = { DRIVE: 0, WIDE: 1, LONG: 2, FINISH: 3, SPLIT: 4, HOLD: 5, PRESS: 6, COVER: 7, DROP: 8 };
export const READ_NAMES = ['DRIVE', 'WIDE', 'LONG', 'FINISH', 'SPLIT', 'HOLD', 'PRESS', 'COVER', 'DROP'] as const;
