import type { CoinReward } from '../src/app/rewards';

export function validateRewardClaims(value: unknown): CoinReward[];
export function syncRewardClaims(userId: string, claims: CoinReward[]): Promise<CoinReward[]>;
