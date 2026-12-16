-- ============================================================================
-- Taffarus Phase 7 — Community Moderation, Atomic Single-Pin & Channel Blocks
-- Idempotent, transactional, RLS-hardened SQL migration
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.creator_blocked_users (
  creator_id uuid NOT NULL,
  blocked_user_id uuid NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, blocked_user_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_blocked_users_blocked
  ON public.creator_blocked_users (blocked_user_id);

ALTER TABLE public.creator_blocked_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS creator_blocked_users_owner_all ON public.creator_blocked_users;
CREATE POLICY creator_blocked_users_owner_all
  ON public.creator_blocked_users
  FOR ALL
  TO authenticated
  USING (creator_id = auth.uid())
  WITH CHECK (creator_id = auth.uid());

-- Prevent blocked users from inserting comments on any track owned by the blocking creator
DROP POLICY IF EXISTS track_comments_insert_not_blocked ON public.track_comments;
CREATE POLICY track_comments_insert_not_blocked
  ON public.track_comments
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1
      FROM public.tracks t
      JOIN public.creator_blocked_users b
        ON b.creator_id = t.uploaded_by
       AND b.blocked_user_id = auth.uid()
      WHERE t.id = track_comments.track_id
    )
  );

-- Enforce max 1 pinned comment per track at the database index level as well
CREATE UNIQUE INDEX IF NOT EXISTS idx_track_comments_single_pinned
  ON public.track_comments (track_id)
  WHERE is_pinned = true;

-- Atomic Single-Pin RPC: unpins any prior pinned comment on the same track and toggles target
CREATE OR REPLACE FUNCTION public.pin_track_comment(
  p_comment_id uuid,
  p_creator_id uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_track_id uuid;
  v_owner_id uuid;
  v_currently_pinned boolean;
  v_next_pinned boolean;
BEGIN
  IF p_creator_id IS NULL OR p_creator_id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT c.track_id, t.uploaded_by, c.is_pinned
    INTO v_track_id, v_owner_id, v_currently_pinned
    FROM public.track_comments c
    JOIN public.tracks t ON t.id = c.track_id
   WHERE c.id = p_comment_id
   FOR UPDATE OF c;

  IF v_track_id IS NULL THEN
    RAISE EXCEPTION 'Comment not found';
  END IF;

  IF v_owner_id <> p_creator_id THEN
    RAISE EXCEPTION 'Forbidden: track ownership required';
  END IF;

  v_next_pinned := NOT COALESCE(v_currently_pinned, false);

  -- Atomically unpin every previously pinned comment on this track first
  UPDATE public.track_comments
     SET is_pinned = false, updated_at = now()
   WHERE track_id = v_track_id
     AND is_pinned = true;

  IF v_next_pinned THEN
    UPDATE public.track_comments
       SET is_pinned = true, updated_at = now()
     WHERE id = p_comment_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'comment_id', p_comment_id,
    'track_id', v_track_id,
    'is_pinned', v_next_pinned
  );
END;
$$;

-- Creator Heart RPC: toggles is_creator_hearted + dispatches creator_heart notification
CREATE OR REPLACE FUNCTION public.toggle_comment_heart(
  p_comment_id uuid,
  p_creator_id uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_track_id uuid;
  v_owner_id uuid;
  v_author_id uuid;
  v_hearted boolean;
  v_next boolean;
  v_track_title text;
BEGIN
  IF p_creator_id IS NULL OR p_creator_id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT c.track_id, t.uploaded_by, c.user_id, c.is_creator_hearted, t.title
    INTO v_track_id, v_owner_id, v_author_id, v_hearted, v_track_title
    FROM public.track_comments c
    JOIN public.tracks t ON t.id = c.track_id
   WHERE c.id = p_comment_id
   FOR UPDATE OF c;

  IF v_track_id IS NULL THEN
    RAISE EXCEPTION 'Comment not found';
  END IF;
  IF v_owner_id <> p_creator_id THEN
    RAISE EXCEPTION 'Forbidden: track ownership required';
  END IF;

  v_next := NOT COALESCE(v_hearted, false);
  UPDATE public.track_comments
     SET is_creator_hearted = v_next, updated_at = now()
   WHERE id = p_comment_id;

  IF v_next AND v_author_id IS NOT NULL AND v_author_id <> p_creator_id THEN
    INSERT INTO public.user_notifications (user_id, type, title, message, payload, is_read)
    VALUES (
      v_author_id,
      'creator_heart',
      'Creator hearted your comment',
      COALESCE(v_track_title, 'Track'),
      jsonb_build_object('track_id', v_track_id, 'comment_id', p_comment_id),
      false
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'comment_id', p_comment_id, 'is_creator_hearted', v_next);
END;
$$;

-- Creator Comment Moderation Status RPC (published / hidden / removed)
CREATE OR REPLACE FUNCTION public.moderate_track_comment(
  p_comment_id uuid,
  p_status text,
  p_creator_id uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  IF p_creator_id IS NULL OR p_creator_id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_status NOT IN ('published', 'held_for_review', 'hidden', 'removed') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  SELECT t.uploaded_by
    INTO v_owner_id
    FROM public.track_comments c
    JOIN public.tracks t ON t.id = c.track_id
   WHERE c.id = p_comment_id;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Comment not found';
  END IF;
  IF v_owner_id <> p_creator_id THEN
    RAISE EXCEPTION 'Forbidden: track ownership required';
  END IF;

  UPDATE public.track_comments
     SET status = p_status,
         is_pinned = CASE WHEN p_status IN ('hidden', 'removed') THEN false ELSE is_pinned END,
         updated_at = now()
   WHERE id = p_comment_id;

  RETURN jsonb_build_object('ok', true, 'comment_id', p_comment_id, 'status', p_status);
END;
$$;

-- Block user from channel RPC
CREATE OR REPLACE FUNCTION public.block_user_from_channel(
  p_blocked_user_id uuid,
  p_reason text DEFAULT NULL,
  p_creator_id uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_creator_id IS NULL OR p_creator_id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_blocked_user_id IS NULL OR p_blocked_user_id = p_creator_id THEN
    RAISE EXCEPTION 'Invalid target user';
  END IF;

  INSERT INTO public.creator_blocked_users (creator_id, blocked_user_id, reason)
  VALUES (p_creator_id, p_blocked_user_id, left(COALESCE(p_reason, ''), 240))
  ON CONFLICT (creator_id, blocked_user_id) DO NOTHING;

  -- Also hide existing comments by that user on creator tracks
  UPDATE public.track_comments c
     SET status = 'hidden', is_pinned = false, updated_at = now()
    FROM public.tracks t
   WHERE c.track_id = t.id
     AND t.uploaded_by = p_creator_id
     AND c.user_id = p_blocked_user_id;

  RETURN jsonb_build_object('ok', true, 'blocked_user_id', p_blocked_user_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.pin_track_comment(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_comment_heart(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_track_comment(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_user_from_channel(uuid, text, uuid) TO authenticated;

COMMIT;
