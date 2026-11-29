-- >>>>>>>> 000_initial_schema.sql <<<<<<<<
-- ============================================================
-- 000_initial_schema.sql
-- EHS Advocacia â€” Baseline schema for bootstrapping a fresh
-- Supabase project (e.g., SÃ£o Paulo sa-east-1 region migration).
-- Idempotent: safe to run on an empty or existing database.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authors
CREATE TABLE IF NOT EXISTS public.authors (
  id text PRIMARY KEY,
  full_name text NOT NULL,
  slug text UNIQUE NOT NULL,
  bio text NULL,
  oab text NULL,
  specialties text[] NULL,
  avatar_url text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Categories
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  color_hex text NULL DEFAULT '#E8D49A',
  description text NULL
);

-- 3. Tags
CREATE TABLE IF NOT EXISTS public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL
);

-- 4. Posts
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text UNIQUE NOT NULL,
  content text NOT NULL DEFAULT '',
  excerpt text NULL,
  cover_image_url text NULL,
  author_id text NULL REFERENCES public.authors(id) ON DELETE SET NULL,
  category_id uuid NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz NULL,
  reading_time_min integer NULL DEFAULT 1,
  views integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_posts_status_published_at
  ON public.posts (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_category_id
  ON public.posts (category_id);

CREATE INDEX IF NOT EXISTS idx_posts_author_id
  ON public.posts (author_id);

-- 5. Post <-> Tags join table
CREATE TABLE IF NOT EXISTS public.post_tags (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

-- 6. Instagram Config (single-row table)
CREATE TABLE IF NOT EXISTS public.instagram_config (
  id integer PRIMARY KEY DEFAULT 1,
  access_token text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT check_single_row CHECK (id = 1)
);

-- 7. Storage bucket "blog-covers" (public read, 15MB max, image MIME allowlist)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'blog-covers',
  'blog-covers',
  true,
  15728640,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 15728640,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];


-- >>>>>>>> 001_security_rls_and_rpc.sql <<<<<<<<
-- ============================================================
-- 001_security_rls_and_rpc.sql
-- EHS Advocacia â€” Row-Level Security policies, Storage guidance,
-- and secure RPC for incrementing post views.
-- ============================================================

-- 1. Protect Instagram credentials table (server-only via service_role)
ALTER TABLE public.instagram_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.instagram_config FROM anon, authenticated;

-- 2. Enable RLS on all blog tables
ALTER TABLE public.authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read authors" ON public.authors;
DROP POLICY IF EXISTS "Public can read categories" ON public.categories;
DROP POLICY IF EXISTS "Public can read published posts" ON public.posts;
DROP POLICY IF EXISTS "Public can read tags" ON public.tags;
DROP POLICY IF EXISTS "Public can read tags for published posts" ON public.post_tags;

CREATE POLICY "Public can read authors"
ON public.authors
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Public can read categories"
ON public.categories
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Public can read published posts"
ON public.posts
FOR SELECT
TO anon, authenticated
USING (status = 'published');

CREATE POLICY "Public can read tags"
ON public.tags
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Public can read tags for published posts"
ON public.post_tags
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.posts
    WHERE posts.id = post_tags.post_id
      AND posts.status = 'published'
  )
);

-- 3. Storage bucket "blog-covers"
-- Public users may only read cover images; uploads/deletes happen exclusively
-- server-side via SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS).
DROP POLICY IF EXISTS "Public can read blog covers" ON storage.objects;
CREATE POLICY "Public can read blog covers"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'blog-covers');

-- 4. Atomic & safe view counter RPC for published posts
CREATE OR REPLACE FUNCTION public.increment_post_views(post_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.posts
  SET views = COALESCE(views, 0) + 1
  WHERE id = post_id
    AND status = 'published';
$$;

REVOKE ALL ON FUNCTION public.increment_post_views(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_post_views(uuid) TO anon, authenticated;


-- >>>>>>>> 002_contact_leads.sql <<<<<<<<
-- ============================================================
-- 002_contact_leads.sql
-- EHS Advocacia â€” Persistent storage for contact form leads
-- with attribution metadata and strict server-only access.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.contact_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  phone text,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'archived')),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  gclid text,
  fbclid text,
  source_page text,
  email_sent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Server-only access via SUPABASE_SERVICE_ROLE_KEY (bypasses RLS)
ALTER TABLE public.contact_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_leads FROM anon, authenticated;

-- Indexes for admin inbox ordering and status filtering
CREATE INDEX IF NOT EXISTS idx_contact_leads_created_at_desc
  ON public.contact_leads (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_leads_status
  ON public.contact_leads (status);


-- >>>>>>>> 003_article_analytics.sql <<<<<<<<
-- ============================================================
-- 003_article_analytics.sql
-- EHS Advocacia â€” Privacy-preserving, anti-inflation article
-- analytics schema, RLS policies, and atomic service_role RPCs.
-- ============================================================

-- 1. Backward-compatible extension of public.posts
--    posts.views remains deduplicated unique views; raw_views tracks total impressions.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS raw_views integer NOT NULL DEFAULT 0;

UPDATE public.posts
SET raw_views = GREATEST(COALESCE(raw_views, 0), COALESCE(views, 0));

-- 2. Daily visitor deduplication table (zero PII: daily rotating HMAC-SHA256 hash)
CREATE TABLE IF NOT EXISTS public.article_view_dedup (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  view_date date NOT NULL,
  visitor_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, view_date, visitor_hash)
);

CREATE INDEX IF NOT EXISTS idx_article_view_dedup_view_date
  ON public.article_view_dedup (view_date);

-- 3. Per-article reading sessions (engagement, scroll depth, attribution)
CREATE TABLE IF NOT EXISTS public.article_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  view_date date NOT NULL,
  visitor_hash text NOT NULL,
  is_unique boolean NOT NULL DEFAULT false,
  engaged_seconds integer NOT NULL DEFAULT 0
    CHECK (engaged_seconds >= 0 AND engaged_seconds <= 7200),
  max_scroll_pct smallint NOT NULL DEFAULT 0
    CHECK (max_scroll_pct >= 0 AND max_scroll_pct <= 100),
  reached_25 boolean NOT NULL DEFAULT false,
  reached_50 boolean NOT NULL DEFAULT false,
  reached_75 boolean NOT NULL DEFAULT false,
  reached_100 boolean NOT NULL DEFAULT false,
  device_type text NOT NULL DEFAULT 'desktop'
    CHECK (device_type IN ('desktop', 'mobile', 'tablet')),
  referrer_domain text,
  traffic_source text NOT NULL DEFAULT 'direct'
    CHECK (traffic_source IN ('direct', 'organic', 'social', 'referral', 'campaign', 'internal')),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_article_sessions_view_date
  ON public.article_sessions (view_date);

CREATE INDEX IF NOT EXISTS idx_article_sessions_post_date
  ON public.article_sessions (post_id, view_date);

-- 4. Article interaction events (shares, CTAs, related clicks)
CREATE TABLE IF NOT EXISTS public.article_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  session_id text,
  event_date date NOT NULL,
  event_type text NOT NULL
    CHECK (event_type IN (
      'share_whatsapp',
      'share_linkedin',
      'share_copy',
      'cta_whatsapp',
      'cta_primary',
      'related_click'
    )),
  target text,
  device_type text NOT NULL DEFAULT 'desktop'
    CHECK (device_type IN ('desktop', 'mobile', 'tablet')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_article_events_event_date
  ON public.article_events (event_date);

CREATE INDEX IF NOT EXISTS idx_article_events_post_date
  ON public.article_events (post_id, event_date);

-- 5. Pre-aggregated daily rollups for fast 7d / 30d / 90d admin charts
CREATE TABLE IF NOT EXISTS public.article_analytics_daily (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  raw_views integer NOT NULL DEFAULT 0,
  unique_views integer NOT NULL DEFAULT 0,
  engaged_sessions integer NOT NULL DEFAULT 0,
  total_engaged_seconds bigint NOT NULL DEFAULT 0,
  scroll_25_count integer NOT NULL DEFAULT 0,
  scroll_50_count integer NOT NULL DEFAULT 0,
  scroll_75_count integer NOT NULL DEFAULT 0,
  scroll_100_count integer NOT NULL DEFAULT 0,
  share_clicks integer NOT NULL DEFAULT 0,
  cta_clicks integer NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, metric_date)
);

CREATE INDEX IF NOT EXISTS idx_article_analytics_daily_metric_date
  ON public.article_analytics_daily (metric_date);

-- 6. Lock down all analytics tables (RLS enabled, service_role only)
ALTER TABLE public.article_view_dedup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_analytics_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.article_view_dedup FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.article_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.article_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.article_analytics_daily FROM PUBLIC, anon, authenticated;

-- 7. Atomic RPC: record_article_view
CREATE OR REPLACE FUNCTION public.record_article_view(
  p_post_id uuid,
  p_session_id text,
  p_view_date date,
  p_visitor_hash text,
  p_device_type text DEFAULT 'desktop',
  p_referrer_domain text DEFAULT NULL,
  p_traffic_source text DEFAULT 'direct',
  p_utm_source text DEFAULT NULL,
  p_utm_medium text DEFAULT NULL,
  p_utm_campaign text DEFAULT NULL,
  p_count_raw boolean DEFAULT true
)
RETURNS TABLE(counted_unique boolean, counted_raw boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_exists boolean;
  v_dedup_inserted integer := 0;
  v_session_inserted integer := 0;
  v_is_unique boolean := false;
  v_is_raw boolean := false;
  v_device text;
  v_source text;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.posts
    WHERE id = p_post_id
      AND status = 'published'
  ) INTO v_post_exists;

  IF NOT v_post_exists THEN
    RETURN QUERY SELECT false, false;
    RETURN;
  END IF;

  v_device := CASE
    WHEN p_device_type IN ('desktop', 'mobile', 'tablet') THEN p_device_type
    ELSE 'desktop'
  END;

  v_source := CASE
    WHEN p_traffic_source IN ('direct', 'organic', 'social', 'referral', 'campaign', 'internal') THEN p_traffic_source
    ELSE 'direct'
  END;

  INSERT INTO public.article_view_dedup (post_id, view_date, visitor_hash)
  VALUES (p_post_id, p_view_date, p_visitor_hash)
  ON CONFLICT (post_id, view_date, visitor_hash) DO NOTHING;

  GET DIAGNOSTICS v_dedup_inserted = ROW_COUNT;
  v_is_unique := (v_dedup_inserted > 0);

  INSERT INTO public.article_sessions (
    session_id,
    post_id,
    view_date,
    visitor_hash,
    is_unique,
    device_type,
    referrer_domain,
    traffic_source,
    utm_source,
    utm_medium,
    utm_campaign
  )
  VALUES (
    p_session_id,
    p_post_id,
    p_view_date,
    p_visitor_hash,
    v_is_unique,
    v_device,
    p_referrer_domain,
    v_source,
    p_utm_source,
    p_utm_medium,
    p_utm_campaign
  )
  ON CONFLICT (post_id, session_id) DO NOTHING;

  GET DIAGNOSTICS v_session_inserted = ROW_COUNT;
  v_is_raw := (v_session_inserted > 0) AND (p_count_raw OR v_is_unique);

  IF v_is_unique OR v_is_raw THEN
    UPDATE public.posts
    SET
      views = COALESCE(views, 0) + (CASE WHEN v_is_unique THEN 1 ELSE 0 END),
      raw_views = COALESCE(raw_views, 0) + (CASE WHEN v_is_raw THEN 1 ELSE 0 END)
    WHERE id = p_post_id;

    INSERT INTO public.article_analytics_daily (
      post_id,
      metric_date,
      raw_views,
      unique_views
    )
    VALUES (
      p_post_id,
      p_view_date,
      CASE WHEN v_is_raw THEN 1 ELSE 0 END,
      CASE WHEN v_is_unique THEN 1 ELSE 0 END
    )
    ON CONFLICT (post_id, metric_date) DO UPDATE
    SET
      raw_views = public.article_analytics_daily.raw_views + EXCLUDED.raw_views,
      unique_views = public.article_analytics_daily.unique_views + EXCLUDED.unique_views;
  END IF;

  RETURN QUERY SELECT v_is_unique, v_is_raw;
END;
$$;

-- 8. Atomic RPC: record_article_engagement (monotonic GREATEST deltas)
CREATE OR REPLACE FUNCTION public.record_article_engagement(
  p_post_id uuid,
  p_session_id text,
  p_engaged_seconds integer,
  p_max_scroll_pct smallint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.article_sessions%ROWTYPE;
  v_clamped_seconds integer;
  v_clamped_scroll smallint;
  v_new_seconds integer;
  v_delta_seconds integer;
  v_delta_engaged_sessions integer;
  v_new_scroll smallint;
  v_new_25 boolean;
  v_new_50 boolean;
  v_new_75 boolean;
  v_new_100 boolean;
  v_delta_25 integer;
  v_delta_50 integer;
  v_delta_75 integer;
  v_delta_100 integer;
BEGIN
  v_clamped_seconds := LEAST(GREATEST(COALESCE(p_engaged_seconds, 0), 0), 7200);
  v_clamped_scroll := LEAST(GREATEST(COALESCE(p_max_scroll_pct, 0), 0), 100)::smallint;

  SELECT *
  INTO v_row
  FROM public.article_sessions
  WHERE post_id = p_post_id
    AND session_id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_new_seconds := GREATEST(v_row.engaged_seconds, v_clamped_seconds);
  v_delta_seconds := v_new_seconds - v_row.engaged_seconds;
  v_delta_engaged_sessions := CASE
    WHEN v_row.engaged_seconds = 0 AND v_new_seconds > 0 THEN 1
    ELSE 0
  END;

  v_new_scroll := GREATEST(v_row.max_scroll_pct, v_clamped_scroll);
  v_new_25 := v_row.reached_25 OR (v_new_scroll >= 25);
  v_new_50 := v_row.reached_50 OR (v_new_scroll >= 50);
  v_new_75 := v_row.reached_75 OR (v_new_scroll >= 75);
  v_new_100 := v_row.reached_100 OR (v_new_scroll >= 100);

  v_delta_25 := CASE WHEN NOT v_row.reached_25 AND v_new_25 THEN 1 ELSE 0 END;
  v_delta_50 := CASE WHEN NOT v_row.reached_50 AND v_new_50 THEN 1 ELSE 0 END;
  v_delta_75 := CASE WHEN NOT v_row.reached_75 AND v_new_75 THEN 1 ELSE 0 END;
  v_delta_100 := CASE WHEN NOT v_row.reached_100 AND v_new_100 THEN 1 ELSE 0 END;

  IF v_delta_seconds = 0
     AND v_new_scroll = v_row.max_scroll_pct
     AND v_delta_25 = 0
     AND v_delta_50 = 0
     AND v_delta_75 = 0
     AND v_delta_100 = 0 THEN
    RETURN;
  END IF;

  UPDATE public.article_sessions
  SET
    engaged_seconds = v_new_seconds,
    max_scroll_pct = v_new_scroll,
    reached_25 = v_new_25,
    reached_50 = v_new_50,
    reached_75 = v_new_75,
    reached_100 = v_new_100,
    updated_at = now()
  WHERE id = v_row.id;

  IF v_delta_seconds > 0
     OR v_delta_engaged_sessions > 0
     OR v_delta_25 > 0
     OR v_delta_50 > 0
     OR v_delta_75 > 0
     OR v_delta_100 > 0 THEN
    INSERT INTO public.article_analytics_daily (
      post_id,
      metric_date,
      engaged_sessions,
      total_engaged_seconds,
      scroll_25_count,
      scroll_50_count,
      scroll_75_count,
      scroll_100_count
    )
    VALUES (
      p_post_id,
      v_row.view_date,
      v_delta_engaged_sessions,
      v_delta_seconds,
      v_delta_25,
      v_delta_50,
      v_delta_75,
      v_delta_100
    )
    ON CONFLICT (post_id, metric_date) DO UPDATE
    SET
      engaged_sessions = public.article_analytics_daily.engaged_sessions + EXCLUDED.engaged_sessions,
      total_engaged_seconds = public.article_analytics_daily.total_engaged_seconds + EXCLUDED.total_engaged_seconds,
      scroll_25_count = public.article_analytics_daily.scroll_25_count + EXCLUDED.scroll_25_count,
      scroll_50_count = public.article_analytics_daily.scroll_50_count + EXCLUDED.scroll_50_count,
      scroll_75_count = public.article_analytics_daily.scroll_75_count + EXCLUDED.scroll_75_count,
      scroll_100_count = public.article_analytics_daily.scroll_100_count + EXCLUDED.scroll_100_count;
  END IF;
END;
$$;

-- 9. Atomic RPC: record_article_event
CREATE OR REPLACE FUNCTION public.record_article_event(
  p_post_id uuid,
  p_session_id text,
  p_event_date date,
  p_event_type text,
  p_target text DEFAULT NULL,
  p_device_type text DEFAULT 'desktop'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_exists boolean;
  v_device text;
  v_share_delta integer := 0;
  v_cta_delta integer := 0;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.posts
    WHERE id = p_post_id
      AND status = 'published'
  ) INTO v_post_exists;

  IF NOT v_post_exists THEN
    RETURN;
  END IF;

  IF p_event_type NOT IN (
    'share_whatsapp',
    'share_linkedin',
    'share_copy',
    'cta_whatsapp',
    'cta_primary',
    'related_click'
  ) THEN
    RETURN;
  END IF;

  v_device := CASE
    WHEN p_device_type IN ('desktop', 'mobile', 'tablet') THEN p_device_type
    ELSE 'desktop'
  END;

  INSERT INTO public.article_events (
    post_id,
    session_id,
    event_date,
    event_type,
    target,
    device_type
  )
  VALUES (
    p_post_id,
    p_session_id,
    p_event_date,
    p_event_type,
    left(p_target, 255),
    v_device
  );

  IF p_event_type IN ('share_whatsapp', 'share_linkedin', 'share_copy') THEN
    v_share_delta := 1;
  ELSIF p_event_type IN ('cta_whatsapp', 'cta_primary') THEN
    v_cta_delta := 1;
  END IF;

  IF v_share_delta > 0 OR v_cta_delta > 0 THEN
    INSERT INTO public.article_analytics_daily (
      post_id,
      metric_date,
      share_clicks,
      cta_clicks
    )
    VALUES (
      p_post_id,
      p_event_date,
      v_share_delta,
      v_cta_delta
    )
    ON CONFLICT (post_id, metric_date) DO UPDATE
    SET
      share_clicks = public.article_analytics_daily.share_clicks + EXCLUDED.share_clicks,
      cta_clicks = public.article_analytics_daily.cta_clicks + EXCLUDED.cta_clicks;
  END IF;
END;
$$;

-- 10. Restrict RPC execution strictly to service_role and lock down legacy increment_post_views
REVOKE ALL ON FUNCTION public.record_article_view(uuid, text, date, text, text, text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_article_view(uuid, text, date, text, text, text, text, text, text, text, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.record_article_engagement(uuid, text, integer, smallint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_article_engagement(uuid, text, integer, smallint) TO service_role;

REVOKE ALL ON FUNCTION public.record_article_event(uuid, text, date, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_article_event(uuid, text, date, text, text, text) TO service_role;

DO $$
BEGIN
  IF to_regprocedure('public.increment_post_views(uuid)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.increment_post_views(uuid) FROM PUBLIC, anon, authenticated';
  END IF;
END
$$;


-- >>>>>>>> 004_admin_auth.sql <<<<<<<<
-- Migration 004: Native Admin Authentication (admin_users)
-- Replaces external Clerk authentication with first-party scrypt password hashes
-- and HttpOnly signed session cookies.

CREATE TABLE IF NOT EXISTS public.admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  author_id text NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_lower_email
  ON public.admin_users (lower(email));

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_users FROM PUBLIC, anon, authenticated;


-- >>>>>>>> 005_security_and_analytics_rpc.sql <<<<<<<<
-- ============================================================
-- 005_security_and_analytics_rpc.sql
-- EHS Advocacia â€” Revocable admin sessions (token_version),
-- Supabase Storage bucket hardening (blog-covers), and
-- server-side SQL aggregation RPC for article analytics.
-- ============================================================

-- 1. Revocable admin sessions: add monotonic token_version to admin_users
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 1;

-- 2. Harden Supabase Storage bucket `blog-covers` (15MB max, image MIME allowlist)
UPDATE storage.buckets
SET file_size_limit = 15728640,
    allowed_mime_types = ARRAY[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
      'image/gif'
    ]
WHERE id = 'blog-covers';

-- 3. Server-side SQL aggregation RPC for analytics breakdowns (eliminates PostgREST 1,000-row cap)
CREATE OR REPLACE FUNCTION public.get_analytics_breakdowns(
  p_start date,
  p_end date,
  p_post_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH filtered_sessions AS (
    SELECT
      COALESCE(NULLIF(traffic_source, ''), 'direct') AS traffic_source,
      NULLIF(referrer_domain, '') AS referrer_domain,
      COALESCE(NULLIF(device_type, ''), 'desktop') AS device_type
    FROM public.article_sessions
    WHERE view_date >= p_start
      AND view_date <= p_end
      AND (p_post_id IS NULL OR post_id = p_post_id)
  ),
  filtered_events AS (
    SELECT
      NULLIF(event_type, '') AS event_type
    FROM public.article_events
    WHERE event_date >= p_start
      AND event_date <= p_end
      AND (p_post_id IS NULL OR post_id = p_post_id)
      AND event_type IS NOT NULL
      AND event_type <> ''
  ),
  traffic_sources AS (
    SELECT
      traffic_source AS label,
      COUNT(*)::int AS count
    FROM filtered_sessions
    GROUP BY traffic_source
    ORDER BY count DESC, label ASC
  ),
  top_referrers AS (
    SELECT
      referrer_domain AS label,
      COUNT(*)::int AS count
    FROM filtered_sessions
    WHERE referrer_domain IS NOT NULL
      AND traffic_source <> 'internal'
    GROUP BY referrer_domain
    ORDER BY count DESC, label ASC
    LIMIT 8
  ),
  devices AS (
    SELECT
      device_type AS label,
      COUNT(*)::int AS count
    FROM filtered_sessions
    GROUP BY device_type
    ORDER BY count DESC, label ASC
  ),
  events_breakdown AS (
    SELECT
      event_type AS label,
      COUNT(*)::int AS count
    FROM filtered_events
    GROUP BY event_type
    ORDER BY count DESC, label ASC
  )
  SELECT jsonb_build_object(
    'trafficSources', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM traffic_sources),
      '[]'::jsonb
    ),
    'topReferrers', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM top_referrers),
      '[]'::jsonb
    ),
    'devices', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM devices),
      '[]'::jsonb
    ),
    'eventsBreakdown', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM events_breakdown),
      '[]'::jsonb
    ),
    'totalSessions', COALESCE((SELECT COUNT(*)::int FROM filtered_sessions), 0),
    'totalEvents', COALESCE((SELECT COUNT(*)::int FROM filtered_events), 0)
  );
$$;

REVOKE ALL ON FUNCTION public.get_analytics_breakdowns(date, date, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_analytics_breakdowns(date, date, uuid) TO service_role;


-- >>>>>>>> 006_leads_crm_and_redirects.sql <<<<<<<<
-- ============================================================
-- 006_leads_crm_and_redirects.sql
-- EHS Advocacia â€” Mini-CRM fields for contact_leads
-- (internal_notes, assigned_to) and 301 blog slug redirects.
-- ============================================================

-- 1. Mini-CRM columns on contact_leads
ALTER TABLE public.contact_leads
  ADD COLUMN IF NOT EXISTS internal_notes text NULL;

ALTER TABLE public.contact_leads
  ADD COLUMN IF NOT EXISTS assigned_to text NULL;

CREATE INDEX IF NOT EXISTS idx_contact_leads_assigned_to
  ON public.contact_leads (assigned_to);

-- 2. Blog 301 slug redirects table
CREATE TABLE IF NOT EXISTS public.blog_redirects (
  old_slug text PRIMARY KEY,
  new_slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.blog_redirects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.blog_redirects FROM anon, authenticated;
GRANT SELECT ON public.blog_redirects TO anon, authenticated;
GRANT ALL ON public.blog_redirects TO service_role;

DROP POLICY IF EXISTS "Public can read blog redirects" ON public.blog_redirects;
CREATE POLICY "Public can read blog redirects"
  ON public.blog_redirects
  FOR SELECT
  USING (true);

