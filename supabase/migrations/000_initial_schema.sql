-- ============================================================
-- 000_initial_schema.sql
-- EHS Advocacia — Baseline schema for bootstrapping a fresh
-- Supabase project (e.g., São Paulo sa-east-1 region migration).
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
