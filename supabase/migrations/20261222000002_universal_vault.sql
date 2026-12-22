-- Taffarus Universal Vault (Unified Saved Library) — Phase 1
-- Idempotent migration compatible with both Supabase PostgreSQL and YugabyteDB Aeon (PG 19.0).
-- Stores unified likes, saves, bookmarks, last_read positions, and mixed cross-module collections
-- with strict Last-Write-Wins (LWW) + tombstone (`deleted_at`) conflict resolution.

-- 1. user_vault_items
CREATE TABLE IF NOT EXISTS public.user_vault_items (
  user_id UUID NOT NULL,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN (
      'track', 'clip', 'ayah', 'hadith', 'fiqh',
      'dua', 'baby_name', 'book', 'book_page', 'poster'
    )
  ),
  entity_id TEXT NOT NULL CHECK (char_length(entity_id) >= 1 AND char_length(entity_id) <= 200),
  relation TEXT NOT NULL CHECK (relation IN ('like', 'save', 'bookmark', 'last_read')),
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, entity_type, entity_id, relation)
);

CREATE INDEX IF NOT EXISTS idx_user_vault_items_updated
  ON public.user_vault_items (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_vault_items_active_type
  ON public.user_vault_items (user_id, entity_type, deleted_at)
  WHERE deleted_at IS NULL;

-- 2. user_vault_collections
CREATE TABLE IF NOT EXISTS public.user_vault_collections (
  user_id UUID NOT NULL,
  id UUID NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 60),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_user_vault_collections_updated
  ON public.user_vault_collections (user_id, updated_at DESC);

-- 3. user_vault_collection_items
CREATE TABLE IF NOT EXISTS public.user_vault_collection_items (
  user_id UUID NOT NULL,
  collection_id UUID NOT NULL,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN (
      'track', 'clip', 'ayah', 'hadith', 'fiqh',
      'dua', 'baby_name', 'book', 'book_page', 'poster'
    )
  ),
  entity_id TEXT NOT NULL CHECK (char_length(entity_id) >= 1 AND char_length(entity_id) <= 200),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, collection_id, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_user_vault_collection_items_updated
  ON public.user_vault_collection_items (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_vault_collection_items_active_col
  ON public.user_vault_collection_items (user_id, collection_id)
  WHERE deleted_at IS NULL;

-- Conditional auth.users foreign keys (present on Supabase, absent on standalone YugabyteDB Aeon)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_vault_items_auth_user'
    ) THEN
      ALTER TABLE public.user_vault_items
        ADD CONSTRAINT fk_user_vault_items_auth_user
        FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_vault_collections_auth_user'
    ) THEN
      ALTER TABLE public.user_vault_collections
        ADD CONSTRAINT fk_user_vault_collections_auth_user
        FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_vault_collection_items_auth_user'
    ) THEN
      ALTER TABLE public.user_vault_collection_items
        ADD CONSTRAINT fk_user_vault_collection_items_auth_user
        FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- Row Level Security (SELECT own rows only; bulk mutations exclusively through SECURITY DEFINER RPCs)
ALTER TABLE public.user_vault_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_vault_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_vault_collection_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'auth' AND p.proname = 'uid'
  ) THEN
    DROP POLICY IF EXISTS vault_items_select_own ON public.user_vault_items;
    CREATE POLICY vault_items_select_own ON public.user_vault_items
      FOR SELECT USING (user_id = (SELECT auth.uid()));

    DROP POLICY IF EXISTS vault_collections_select_own ON public.user_vault_collections;
    CREATE POLICY vault_collections_select_own ON public.user_vault_collections
      FOR SELECT USING (user_id = (SELECT auth.uid()));

    DROP POLICY IF EXISTS vault_collection_items_select_own ON public.user_vault_collection_items;
    CREATE POLICY vault_collection_items_select_own ON public.user_vault_collection_items
      FOR SELECT USING (user_id = (SELECT auth.uid()));
  END IF;
END $$;

-- 4. Atomic Push Implementation (scoped strictly to explicit p_user_id)
CREATE OR REPLACE FUNCTION public.rpc_vault_sync_push_for_user(
  p_user_id UUID,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_collections JSONB DEFAULT '[]'::jsonb,
  p_collection_items JSONB DEFAULT '[]'::jsonb,
  p_replace_all BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_items JSONB := CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END;
  v_cols JSONB := CASE WHEN jsonb_typeof(p_collections) = 'array' THEN p_collections ELSE '[]'::jsonb END;
  v_col_items JSONB := CASE WHEN jsonb_typeof(p_collection_items) = 'array' THEN p_collection_items ELSE '[]'::jsonb END;
  v_items_count INT := 0;
  v_cols_count INT := 0;
  v_col_items_count INT := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: user_id is required' USING ERRCODE = '42501';
  END IF;

  -- If user explicitly chose Import -> Replace, soft-delete existing active rows not in payload
  IF COALESCE(p_replace_all, false) THEN
    UPDATE public.user_vault_items existing
    SET deleted_at = v_now,
        updated_at = v_now
    WHERE existing.user_id = p_user_id
      AND existing.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_items) elem
        WHERE elem->>'entity_type' = existing.entity_type
          AND elem->>'entity_id' = existing.entity_id
          AND elem->>'relation' = existing.relation
          AND (elem->>'deleted_at' IS NULL OR elem->>'deleted_at' = '')
      );

    UPDATE public.user_vault_collections existing
    SET deleted_at = v_now,
        updated_at = v_now
    WHERE existing.user_id = p_user_id
      AND existing.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_cols) elem
        WHERE (elem->>'id')::uuid = existing.id
          AND (elem->>'deleted_at' IS NULL OR elem->>'deleted_at' = '')
      );

    UPDATE public.user_vault_collection_items existing
    SET deleted_at = v_now,
        updated_at = v_now
    WHERE existing.user_id = p_user_id
      AND existing.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_col_items) elem
        WHERE (elem->>'collection_id')::uuid = existing.collection_id
          AND elem->>'entity_type' = existing.entity_type
          AND elem->>'entity_id' = existing.entity_id
          AND (elem->>'deleted_at' IS NULL OR elem->>'deleted_at' = '')
      );
  END IF;

  -- LWW Upsert: user_vault_items (tombstone wins exact updated_at ties)
  WITH incoming AS (
    SELECT
      p_user_id AS user_id,
      elem->>'entity_type' AS entity_type,
      elem->>'entity_id' AS entity_id,
      elem->>'relation' AS relation,
      COALESCE(elem->'snapshot', '{}'::jsonb) AS snapshot,
      COALESCE(NULLIF(elem->>'created_at', '')::timestamptz, v_now) AS created_at,
      COALESCE(NULLIF(elem->>'updated_at', '')::timestamptz, v_now) AS updated_at,
      NULLIF(elem->>'deleted_at', '')::timestamptz AS deleted_at
    FROM jsonb_array_elements(v_items) elem
    WHERE elem->>'entity_type' IN (
      'track', 'clip', 'ayah', 'hadith', 'fiqh',
      'dua', 'baby_name', 'book', 'book_page', 'poster'
    )
      AND elem->>'relation' IN ('like', 'save', 'bookmark', 'last_read')
      AND char_length(COALESCE(elem->>'entity_id', '')) BETWEEN 1 AND 200
  ),
  deduped AS (
    SELECT DISTINCT ON (user_id, entity_type, entity_id, relation) *
    FROM incoming
    ORDER BY user_id, entity_type, entity_id, relation, updated_at DESC, (deleted_at IS NOT NULL) DESC
  )
  INSERT INTO public.user_vault_items AS existing (
    user_id, entity_type, entity_id, relation, snapshot, created_at, updated_at, deleted_at
  )
  SELECT user_id, entity_type, entity_id, relation, snapshot, created_at, updated_at, deleted_at
  FROM deduped
  ON CONFLICT (user_id, entity_type, entity_id, relation) DO UPDATE
  SET snapshot = EXCLUDED.snapshot,
      updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at
  WHERE EXCLUDED.updated_at > existing.updated_at
     OR (
       EXCLUDED.updated_at = existing.updated_at
       AND EXCLUDED.deleted_at IS NOT NULL
       AND existing.deleted_at IS NULL
     )
     OR COALESCE(p_replace_all, false);
  GET DIAGNOSTICS v_items_count = ROW_COUNT;

  -- LWW Upsert: user_vault_collections
  WITH incoming_cols AS (
    SELECT
      p_user_id AS user_id,
      (elem->>'id')::uuid AS id,
      left(btrim(COALESCE(elem->>'name', '')), 60) AS name,
      NULLIF(left(btrim(COALESCE(elem->>'description', '')), 120), '') AS description,
      COALESCE(NULLIF(elem->>'created_at', '')::timestamptz, v_now) AS created_at,
      COALESCE(NULLIF(elem->>'updated_at', '')::timestamptz, v_now) AS updated_at,
      NULLIF(elem->>'deleted_at', '')::timestamptz AS deleted_at
    FROM jsonb_array_elements(v_cols) elem
    WHERE NULLIF(elem->>'id', '') IS NOT NULL
      AND char_length(btrim(COALESCE(elem->>'name', ''))) >= 1
  ),
  deduped_cols AS (
    SELECT DISTINCT ON (user_id, id) *
    FROM incoming_cols
    ORDER BY user_id, id, updated_at DESC, (deleted_at IS NOT NULL) DESC
  )
  INSERT INTO public.user_vault_collections AS existing (
    user_id, id, name, description, created_at, updated_at, deleted_at
  )
  SELECT user_id, id, name, description, created_at, updated_at, deleted_at
  FROM deduped_cols
  ON CONFLICT (user_id, id) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at
  WHERE EXCLUDED.updated_at > existing.updated_at
     OR (
       EXCLUDED.updated_at = existing.updated_at
       AND EXCLUDED.deleted_at IS NOT NULL
       AND existing.deleted_at IS NULL
     )
     OR COALESCE(p_replace_all, false);
  GET DIAGNOSTICS v_cols_count = ROW_COUNT;

  -- LWW Upsert: user_vault_collection_items
  WITH incoming_ci AS (
    SELECT
      p_user_id AS user_id,
      (elem->>'collection_id')::uuid AS collection_id,
      elem->>'entity_type' AS entity_type,
      elem->>'entity_id' AS entity_id,
      COALESCE(NULLIF(elem->>'added_at', '')::timestamptz, v_now) AS added_at,
      COALESCE(NULLIF(elem->>'updated_at', '')::timestamptz, v_now) AS updated_at,
      NULLIF(elem->>'deleted_at', '')::timestamptz AS deleted_at
    FROM jsonb_array_elements(v_col_items) elem
    WHERE NULLIF(elem->>'collection_id', '') IS NOT NULL
      AND elem->>'entity_type' IN (
        'track', 'clip', 'ayah', 'hadith', 'fiqh',
        'dua', 'baby_name', 'book', 'book_page', 'poster'
      )
      AND char_length(COALESCE(elem->>'entity_id', '')) BETWEEN 1 AND 200
  ),
  deduped_ci AS (
    SELECT DISTINCT ON (user_id, collection_id, entity_type, entity_id) *
    FROM incoming_ci
    ORDER BY user_id, collection_id, entity_type, entity_id, updated_at DESC, (deleted_at IS NOT NULL) DESC
  )
  INSERT INTO public.user_vault_collection_items AS existing (
    user_id, collection_id, entity_type, entity_id, added_at, updated_at, deleted_at
  )
  SELECT user_id, collection_id, entity_type, entity_id, added_at, updated_at, deleted_at
  FROM deduped_ci
  ON CONFLICT (user_id, collection_id, entity_type, entity_id) DO UPDATE
  SET updated_at = EXCLUDED.updated_at,
      deleted_at = EXCLUDED.deleted_at
  WHERE EXCLUDED.updated_at > existing.updated_at
     OR (
       EXCLUDED.updated_at = existing.updated_at
       AND EXCLUDED.deleted_at IS NOT NULL
       AND existing.deleted_at IS NULL
     )
     OR COALESCE(p_replace_all, false);
  GET DIAGNOSTICS v_col_items_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'merged_items_count', v_items_count,
    'merged_collections_count', v_cols_count,
    'merged_collection_items_count', v_col_items_count,
    'server_time', v_now
  );
END;
$$;

-- 5. Delta Pull Implementation (includes tombstones so deletions propagate)
CREATE OR REPLACE FUNCTION public.rpc_vault_sync_pull_for_user(
  p_user_id UUID,
  p_since TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_items JSONB;
  v_cols JSONB;
  v_col_items JSONB;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: user_id is required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'entity_type', entity_type,
        'entity_id', entity_id,
        'relation', relation,
        'snapshot', snapshot,
        'created_at', created_at,
        'updated_at', updated_at,
        'deleted_at', deleted_at
      ) ORDER BY updated_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.user_vault_items
  WHERE user_id = p_user_id
    AND (p_since IS NULL OR updated_at > p_since);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'name', name,
        'description', description,
        'created_at', created_at,
        'updated_at', updated_at,
        'deleted_at', deleted_at
      ) ORDER BY updated_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_cols
  FROM public.user_vault_collections
  WHERE user_id = p_user_id
    AND (p_since IS NULL OR updated_at > p_since);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'collection_id', collection_id,
        'entity_type', entity_type,
        'entity_id', entity_id,
        'added_at', added_at,
        'updated_at', updated_at,
        'deleted_at', deleted_at
      ) ORDER BY updated_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_col_items
  FROM public.user_vault_collection_items
  WHERE user_id = p_user_id
    AND (p_since IS NULL OR updated_at > p_since);

  RETURN jsonb_build_object(
    'items', v_items,
    'collections', v_cols,
    'collection_items', v_col_items,
    'server_time', v_now
  );
END;
$$;

-- Restrict service-role helper RPCs strictly (never directly callable by anon/authenticated)
REVOKE ALL ON FUNCTION public.rpc_vault_sync_push_for_user(UUID, JSONB, JSONB, JSONB, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_vault_sync_pull_for_user(UUID, TIMESTAMPTZ) FROM PUBLIC;

-- Direct Supabase authenticated RPC wrappers (verify auth.uid())
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'auth' AND p.proname = 'uid'
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.rpc_vault_sync_push(
        p_items JSONB DEFAULT '[]'::jsonb,
        p_collections JSONB DEFAULT '[]'::jsonb,
        p_collection_items JSONB DEFAULT '[]'::jsonb,
        p_replace_all BOOLEAN DEFAULT false
      )
      RETURNS JSONB
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $body$
      DECLARE
        v_uid UUID := auth.uid();
      BEGIN
        IF v_uid IS NULL THEN
          RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
        END IF;
        RETURN public.rpc_vault_sync_push_for_user(
          v_uid, p_items, p_collections, p_collection_items, p_replace_all
        );
      END;
      $body$;
    $fn$;

    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.rpc_vault_sync_pull(
        p_since TIMESTAMPTZ DEFAULT NULL
      )
      RETURNS JSONB
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $body$
      DECLARE
        v_uid UUID := auth.uid();
      BEGIN
        IF v_uid IS NULL THEN
          RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
        END IF;
        RETURN public.rpc_vault_sync_pull_for_user(v_uid, p_since);
      END;
      $body$;
    $fn$;
  END IF;
END $$;
