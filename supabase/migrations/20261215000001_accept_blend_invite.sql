-- Install after lawaih_phase3_social_studio.sql and before the Worker update.
-- A token can create only one pairing, even if two listeners respond at once.
CREATE OR REPLACE FUNCTION public.accept_blend_invite(
  p_invite_token text, p_user_b text, p_user_b_name text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  invitation public.blend_invites%ROWTYPE;
  playlist jsonb;
BEGIN
  SELECT * INTO invitation FROM public.blend_invites
    WHERE invite_token = p_invite_token FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'missing');
  ELSIF invitation.status <> 'pending' THEN
    RETURN jsonb_build_object('status', invitation.status);
  END IF;

  playlist := public.generate_blend_playlist(
    invitation.creator_user_id, p_user_b, invitation.creator_name, p_user_b_name, p_invite_token
  );
  IF playlist->>'id' IS NULL THEN
    RAISE EXCEPTION 'Blend generation returned no playlist';
  END IF;

  UPDATE public.blend_invites SET
    accepted_by_user_id = p_user_b, accepted_by_name = p_user_b_name,
    blend_playlist_id = (playlist->>'id')::uuid,
    status = 'accepted', accepted_at = now()
  WHERE id = invitation.id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Blend invitation update failed';
  END IF;
  RETURN jsonb_build_object('status', 'created', 'blend', playlist);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_blend_invite(text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_blend_invite(text,text,text) TO service_role;
