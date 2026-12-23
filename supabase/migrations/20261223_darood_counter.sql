-- Taffarus: 1 Billion Darood Shareef Global Counter & Top 11 Countries Tracker
-- Target: YugabyteDB Aeon (YSQL) — zero auth tables, zero per-tap row logs.

-- 1. Live sharded write table (10 shards per country to prevent hot-row lock contention)
CREATE TABLE IF NOT EXISTS darood_country_shards (
  country_code CHAR(2) NOT NULL,
  shard_id SMALLINT NOT NULL CHECK (shard_id BETWEEN 1 AND 10),
  count BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (country_code, shard_id)
);

-- 2. Daily Top 11 snapshot table (updated once daily at 00:00 PKT / 19:00 UTC)
CREATE TABLE IF NOT EXISTS darood_daily_leaderboard (
  rank SMALLINT PRIMARY KEY CHECK (rank BETWEEN 1 AND 11),
  country_code CHAR(2) NOT NULL UNIQUE,
  total_count BIGINT NOT NULL DEFAULT 0,
  previous_rank SMALLINT, -- NULL if not in previous day's Top 11
  movement VARCHAR(4) NOT NULL DEFAULT 'same' CHECK (movement IN ('up', 'down', 'same')),
  snapshot_date DATE NOT NULL, -- PKT date (YYYY-MM-DD)
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Metadata row storing the last snapshot timestamp
CREATE TABLE IF NOT EXISTS darood_meta (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_snapshot_date DATE,
  last_snapshot_at TIMESTAMPTZ
);
