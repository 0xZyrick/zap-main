import { neon } from '@neondatabase/serverless';

const MILESTONES = new Map([[5, 25], [10, 50], [25, 100], [50, 200]]);
const fail = (status, message) => Object.assign(new Error(message), { status });
let database;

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
  if (!process.env.DATABASE_URL) throw fail(503, 'Reward database is not configured');
  database ??= neon(process.env.DATABASE_URL);
  if (claims.length) {
    await database`
      INSERT INTO zap_coin_rewards (privy_user_id, reward_id, kind, coins, label)
      SELECT ${userId}, claim.id, claim.kind, claim.coins, claim.label
      FROM jsonb_to_recordset(${JSON.stringify(claims)}::jsonb) AS claim(id text, kind text, coins integer, label text)
      ON CONFLICT (privy_user_id, reward_id) DO NOTHING
    `;
  }
  const rows = await database`
    SELECT reward_id, kind, coins, label
    FROM zap_coin_rewards
    WHERE privy_user_id = ${userId}
    ORDER BY created_at, reward_id
  `;
  return rows.map(row => ({ id: row.reward_id, kind: row.kind, coins: Number(row.coins), label: row.label }));
}
