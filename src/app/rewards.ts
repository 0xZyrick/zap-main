export type RewardKind = 'match' | 'bonus' | 'daily' | 'milestone';
export interface CoinReward { id: string; coins: number; label: string; kind: RewardKind }

export const MATCH_REWARD = 10;
export const WIN_BONUS = 5;
export const DAILY_CHALLENGE_REWARD = 15;
export const MATCH_MILESTONES = [
  { matches: 5, coins: 25 },
  { matches: 10, coins: 50 },
  { matches: 25, coins: 100 },
  { matches: 50, coins: 200 },
] as const;

export function validCoinReward(value: unknown): value is CoinReward {
  if (!value || typeof value !== 'object') return false;
  const reward = value as Partial<CoinReward>;
  return typeof reward.id === 'string' && Number.isSafeInteger(reward.coins) && reward.coins! > 0
    && typeof reward.label === 'string'
    && (reward.kind === 'match' || reward.kind === 'bonus' || reward.kind === 'daily' || reward.kind === 'milestone');
}

export const coinBalance = (rewards: CoinReward[]): number => rewards.reduce((total, reward) => total + reward.coins, 0);

export function dailyChallengeRewardId(date: Date, slug: string): string {
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `daily:${day}:${slug}`;
}

export function awardMatch(
  ledger: CoinReward[],
  matchId: string,
  score: { you: number; them: number },
  daily?: { id: string; cleared: boolean },
): { ledger: CoinReward[]; earned: CoinReward[] } {
  const next = [...ledger], earned: CoinReward[] = [];
  const add = (reward: CoinReward) => {
    if (next.some(entry => entry.id === reward.id)) return;
    next.push(reward);
    earned.push(reward);
  };
  const playedId = `match:${matchId}:played`;
  if (next.some(entry => entry.id === playedId)) return { ledger: next, earned };

  add({ id: playedId, coins: MATCH_REWARD, label: 'Match completed', kind: 'match' });
  if (score.you > score.them) {
    add({ id: `match:${matchId}:win`, coins: WIN_BONUS, label: 'Match win bonus', kind: 'bonus' });
  }
  if (daily?.cleared) {
    add({ id: daily.id, coins: DAILY_CHALLENGE_REWARD, label: 'Daily challenge cleared', kind: 'daily' });
  }

  const completed = next.filter(entry => entry.kind === 'match').length;
  for (const milestone of MATCH_MILESTONES) {
    if (completed >= milestone.matches) {
      add({
        id: `milestone:${milestone.matches}`,
        coins: milestone.coins,
        label: `${milestone.matches}-match milestone`,
        kind: 'milestone',
      });
    }
  }
  return { ledger: next, earned };
}
