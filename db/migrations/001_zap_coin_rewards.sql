CREATE TABLE IF NOT EXISTS zap_coin_rewards (
  privy_user_id TEXT NOT NULL,
  reward_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('match', 'bonus', 'daily', 'milestone')),
  coins INTEGER NOT NULL CHECK (coins > 0),
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (privy_user_id, reward_id)
);

CREATE INDEX IF NOT EXISTS zap_coin_rewards_user_created_idx
  ON zap_coin_rewards (privy_user_id, created_at);
