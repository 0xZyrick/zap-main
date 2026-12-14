import { get, put } from '@vercel/blob';

const MILESTONES = new Map([[5, 25], [10, 50], [25, 100], [50, 200]]);
const fail = (status, message) => Object.assign(new Error(message), { status });

function rewardPath(userId) {
  return `zap-rewards/${Buffer.from(userId).toString('base64url')}.json`;
}

async function readRewardLedger(userId) {
  try {
    const result = await get(rewardPath(userId), { access: 'private', useCache: false });
    if (result.statusCode !== 200 || !result.stream) return { rewards: [], etag: null };
    const text = await new Response(result.stream).text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return { rewards: [], etag: result.blob.etag };
    const rewards = parsed.filter(item => {
      const expected = rewardDetails(item?.kind, item?.id);
      return expected && item.coins === expected.coins && item.label === expected.label;
    });
    return { rewards: deduplicateRewards(rewards), etag: result.blob.etag };
  } catch (error) {
    if (error?.code === 'BLOB_NOT_FOUND') return { rewards: [], etag: null };
    throw error;
  }
}

function deduplicateRewards(rewards) {
  const unique = new Map();
  for (const reward of rewards) unique.set(reward.id, reward);
  return [...unique.values()];
}

function rewardDetails(kind, id) {
  if (kind === 'match' && /^match:.+:played$/.test(id)) return { coins: 10, label: 'Match completed' };
  if (kind === 'bonus' && /^match:.+:win$/.test(id)) return { coins: 5, label: 'Match win bonus' };
  if (kind === 'daily' && /^daily:\d{4}-\d{2}-\d{2}:[a-z0-9-]+$/.test(id)) return { coins: 15, label: 'Daily challenge cleared' };
  if (kind === 'milestone') {
    const matches = /^milestone:(\d+)$/.exec(id)?.[1];
    const coins = matches ? MILESTONES.get(Number(matches)) : undefined;
    if (coins) return { coins, label: `${matches}-match milestone` };
  }
  return null;
}

export function validateRewardClaims(value) {
  if (!Array.isArray(value) || value.length > 2000) throw fail(400, 'Reward claims must be an array of at most 2000 items');
  const claims = new Map();
  for (const item of value) {
    if (!item || typeof item.id !== 'string' || item.id.length > 200 || typeof item.kind !== 'string') {
      throw fail(400, 'Invalid reward claim');
    }
    const expected = rewardDetails(item.kind, item.id);
    if (!expected || item.coins !== expected.coins || item.label !== expected.label) throw fail(400, 'Invalid reward claim');
    claims.set(item.id, { id: item.id, kind: item.kind, coins: expected.coins, label: expected.label });
  }
  return [...claims.values()];
}

export async function syncRewardClaims(userId, claims) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw fail(503, 'Vercel Blob reward storage is not configured');

  for (let attempt = 0; attempt < 5; attempt++) {
    const stored = await readRewardLedger(userId);
    const rewards = deduplicateRewards([...stored.rewards, ...claims]);

    try {
      await put(rewardPath(userId), JSON.stringify(rewards), {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        ...(stored.etag ? { ifMatch: stored.etag } : {}),
        contentType: 'application/json',
        cacheControlMaxAge: 0,
      });
      return rewards;
    } catch (error) {
      if (error?.statusCode !== 412 && error?.status !== 412) throw error;
    }
  }

  throw fail(409, 'Reward storage changed repeatedly; please retry');
}
