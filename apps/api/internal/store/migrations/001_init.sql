CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE,
    username text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    display_name text NOT NULL,
    avatar_url text NOT NULL DEFAULT '',
    bio text NOT NULL DEFAULT '',
    home_city text NOT NULL DEFAULT '',
    watermark_template text NOT NULL DEFAULT 'classic',
    watermark_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pois (
    id uuid PRIMARY KEY,
    name text NOT NULL,
    city text NOT NULL,
    district text NOT NULL DEFAULT '',
    category text NOT NULL DEFAULT '',
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    description text NOT NULL DEFAULT '',
    cover_url text NOT NULL DEFAULT '',
    rating double precision NOT NULL DEFAULT 4.5,
    ticket_price text NOT NULL DEFAULT '',
    opening_hours text NOT NULL DEFAULT '',
    best_season text NOT NULL DEFAULT '',
    tags text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pois_city_idx ON pois (city);
CREATE INDEX IF NOT EXISTS pois_category_idx ON pois (category);
CREATE INDEX IF NOT EXISTS pois_name_trgm_idx ON pois USING gin (name gin_trgm_ops);

CREATE TABLE IF NOT EXISTS posts (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type text NOT NULL CHECK (type IN ('photo', 'video', 'text', 'guide')),
    title text NOT NULL DEFAULT '',
    content text NOT NULL DEFAULT '',
    city text NOT NULL DEFAULT '',
    location_name text NOT NULL DEFAULT '',
    lat double precision,
    lng double precision,
    poi_id uuid REFERENCES pois(id) ON DELETE SET NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    tags text[] NOT NULL DEFAULT '{}',
    visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
    like_count integer NOT NULL DEFAULT 0,
    comment_count integer NOT NULL DEFAULT 0,
    save_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS posts_feed_idx ON posts (visibility, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS posts_user_idx ON posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_city_idx ON posts (city);
CREATE INDEX IF NOT EXISTS posts_poi_idx ON posts (poi_id);
CREATE INDEX IF NOT EXISTS posts_title_trgm_idx ON posts USING gin (title gin_trgm_ops);

CREATE TABLE IF NOT EXISTS post_media (
    id uuid PRIMARY KEY,
    post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('image', 'video')),
    url text NOT NULL,
    original_url text NOT NULL DEFAULT '',
    width integer NOT NULL DEFAULT 0,
    height integer NOT NULL DEFAULT 0,
    duration_sec double precision NOT NULL DEFAULT 0,
    filter text NOT NULL DEFAULT 'original',
    exif jsonb NOT NULL DEFAULT '{}'::jsonb,
    size_bytes bigint NOT NULL DEFAULT 0,
    sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS post_media_post_idx ON post_media (post_id, sort_order);

CREATE TABLE IF NOT EXISTS guides (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
    title text NOT NULL,
    city text NOT NULL,
    days integer NOT NULL,
    budget numeric NOT NULL DEFAULT 0,
    interests text[] NOT NULL DEFAULT '{}',
    content jsonb NOT NULL,
    generated_by text NOT NULL DEFAULT 'builtin',
    is_public boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guides_user_idx ON guides (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS guides_city_idx ON guides (city);

CREATE TABLE IF NOT EXISTS route_plans (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
    title text NOT NULL,
    city text NOT NULL DEFAULT '',
    travel_mode text NOT NULL DEFAULT 'driving',
    waypoints jsonb NOT NULL,
    polyline text NOT NULL DEFAULT '',
    distance_meters integer NOT NULL DEFAULT 0,
    duration_seconds integer NOT NULL DEFAULT 0,
    summary text NOT NULL DEFAULT '',
    is_public boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS likes (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, post_id)
);
CREATE INDEX IF NOT EXISTS likes_post_idx ON likes (post_id);

CREATE TABLE IF NOT EXISTS saves (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, post_id)
);

CREATE TABLE IF NOT EXISTS comments (
    id uuid PRIMARY KEY,
    post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comments_post_idx ON comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS follows (
    follower_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (follower_id, followee_id),
    CONSTRAINT no_self_follow CHECK (follower_id <> followee_id)
);
CREATE INDEX IF NOT EXISTS follows_followee_idx ON follows (followee_id);
