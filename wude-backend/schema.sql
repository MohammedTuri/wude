-- Wude Sovereign Data Schema
-- Designed for high-performance matching and monetization.

CREATE TABLE IF NOT EXISTS wude_users (
    id SERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    age INTEGER NOT NULL,
    gender TEXT NOT NULL, -- 'man', 'woman'
    looking_for TEXT NOT NULL, -- 'man', 'woman'
    bio TEXT,
    location TEXT,
    photo_url TEXT,
    is_premium BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wude_likes (
    id SERIAL PRIMARY KEY,
    sender_id INTEGER REFERENCES wude_users(id),
    receiver_id INTEGER REFERENCES wude_users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(sender_id, receiver_id)
);

CREATE TABLE IF NOT EXISTS wude_matches (
    id SERIAL PRIMARY KEY,
    user_one INTEGER REFERENCES wude_users(id),
    user_two INTEGER REFERENCES wude_users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_one, user_two)
);

CREATE INDEX IF NOT EXISTS idx_wude_gender_looking ON wude_users(gender, looking_for);

CREATE TABLE IF NOT EXISTS wude_messages (
    id SERIAL PRIMARY KEY,
    match_id INTEGER REFERENCES wude_matches(id),
    sender_id INTEGER REFERENCES wude_users(id),
    content TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS marriage_timeline TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS profession TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS education TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS income TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS marital_status TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS religion_practice TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS height TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS children_plans TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS ethnicity TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS country_of_origin TEXT;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS photo_private BOOLEAN DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS wude_interests (
    id SERIAL PRIMARY KEY,
    sender_id INTEGER REFERENCES wude_users(id),
    receiver_id INTEGER REFERENCES wude_users(id),
    status TEXT DEFAULT 'pending', -- 'pending', 'accepted', 'declined'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(sender_id, receiver_id)
);

ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS wude_blocks (
    id SERIAL PRIMARY KEY,
    blocker_id INTEGER NOT NULL REFERENCES wude_users(id) ON DELETE CASCADE,
    blocked_id INTEGER NOT NULL REFERENCES wude_users(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(blocker_id, blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_wude_blocks_pair ON wude_blocks(blocker_id, blocked_id);

CREATE TABLE IF NOT EXISTS wude_reports (
    id SERIAL PRIMARY KEY,
    reporter_id INTEGER NOT NULL REFERENCES wude_users(id) ON DELETE CASCADE,
    reported_id INTEGER NOT NULL REFERENCES wude_users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    details TEXT,
    status TEXT DEFAULT 'pending', -- 'pending', 'reviewed', 'action_taken', 'dismissed'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_wude_reports_status ON wude_reports(status, created_at DESC);

ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS premium_until TIMESTAMP;
ALTER TABLE wude_users ADD COLUMN IF NOT EXISTS premium_plan TEXT;

CREATE TABLE IF NOT EXISTS wude_concierge_requests (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES wude_users(id) ON DELETE CASCADE,
    criteria TEXT NOT NULL,
    preferred_call_time TEXT,
    contact_phone TEXT,
    status TEXT DEFAULT 'pending', -- 'pending', 'contacted', 'matched', 'closed'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_wude_concierge_user ON wude_concierge_requests(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS wude_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES wude_users(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL,
    provider TEXT NOT NULL, -- 'google_play', 'dev_test', 'admin'
    purchase_token TEXT,
    status TEXT DEFAULT 'active',
    starts_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_wude_subscriptions_user ON wude_subscriptions(user_id, expires_at DESC);
