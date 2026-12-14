import { describe, expect, it } from 'vitest';
import { awardMatch, coinBalance, dailyChallengeRewardId, MATCH_MILESTONES, type CoinReward } from './rewards';

describe('ZAP Coins', () => {
  it('rewards completed matches even when the player loses, with a separate win bonus', () => {
    const loss = awardMatch([], 'loss', { you: 0, them: 1 });
    expect(loss.earned.map(reward => reward.coins)).toEqual([10]);
    expect(awardMatch([], 'win', { you: 2, them: 1 }).earned.map(reward => reward.coins)).toEqual([10, 5]);
    expect(awardMatch(loss.ledger, 'loss', { you: 0, them: 1 }).earned).toEqual([]);
  });

  it('pays a daily challenge bonus once, and only when its objective is cleared', () => {
    const day = new Date(2026, 11, 14);
    const id = dailyChallengeRewardId(day, 'final-minutes');
    const failed = awardMatch([], 'failed-daily', { you: 1, them: 2 }, { id, cleared: false });
    expect(failed.earned.map(reward => reward.coins)).toEqual([10]);

    const cleared = awardMatch(failed.ledger, 'cleared-daily', { you: 1, them: 1 }, { id, cleared: true });
    expect(cleared.earned.map(reward => reward.coins)).toEqual([10, 15]);
    expect(awardMatch(cleared.ledger, 'replay-daily', { you: 2, them: 0 }, { id, cleared: true }).earned.map(reward => reward.coins)).toEqual([10, 5]);
    expect(coinBalance(cleared.ledger)).toBe(35);
  });

  it('grants each match milestone once at its threshold', () => {
    let ledger: CoinReward[] = [];
    const earnedMilestones: { coins: number; label: string }[] = [];
    for (let match = 1; match <= MATCH_MILESTONES.at(-1)!.matches; match++) {
      const result = awardMatch(ledger, String(match), { you: 0, them: 0 });
      ledger = result.ledger;
      earnedMilestones.push(...result.earned.filter(reward => reward.kind === 'milestone').map(({ coins, label }) => ({ coins, label })));
    }
    expect(earnedMilestones).toEqual([
      { coins: 25, label: '5-match milestone' },
      { coins: 50, label: '10-match milestone' },
      { coins: 100, label: '25-match milestone' },
      { coins: 200, label: '50-match milestone' },
    ]);
    expect(awardMatch(ledger, 'fifty-first', { you: 0, them: 0 }).earned.filter(reward => reward.kind === 'milestone')).toEqual([]);
  });
});
