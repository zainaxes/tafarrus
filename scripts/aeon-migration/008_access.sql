-- Worker sets a transaction-local subject only after Supabase Auth validates the bearer.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='taffarus_member') THEN
    CREATE ROLE taffarus_member NOLOGIN;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='taffarus_member' AND (rolsuper OR rolbypassrls OR rolcanlogin)) THEN
    RAISE EXCEPTION 'Unexpected role privileges';
  END IF;
END $$;
GRANT taffarus_member TO CURRENT_USER;
GRANT USAGE ON SCHEMA public,taffarus_api TO taffarus_member;
CREATE OR REPLACE FUNCTION taffarus_api.subject() RETURNS uuid LANGUAGE sql STABLE
  SET search_path=pg_catalog AS $$ SELECT nullif(current_setting('app.subject',true),'')::uuid $$;
GRANT SELECT ON public.user_profiles TO taffarus_member;
GRANT UPDATE(display_name,preferred_languages,default_qari_id,audio_quality_pref,sleep_exclude_taste,updated_at)
  ON public.user_profiles TO taffarus_member;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.user_saved_tracks,public.user_playlists,
  public.user_push_tokens,public.playlist_tracks,public.user_playback_state TO taffarus_member;
GRANT SELECT ON public.user_subscriptions,public.user_notifications,public.user_recap_snapshots TO taffarus_member;
DO $$
DECLARE t text; predicate text;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_profiles','user_saved_tracks','user_playlists','user_push_tokens',
      'playlist_tracks','user_playback_state','user_subscriptions','user_notifications','user_recap_snapshots']
  LOOP
    predicate := CASE t
      WHEN 'user_profiles' THEN 'id=taffarus_api.subject()'
      WHEN 'user_recap_snapshots' THEN 'user_id=taffarus_api.subject()::text'
      WHEN 'user_notifications' THEN 'coalesce(recipient_id,user_id)=taffarus_api.subject()'
      WHEN 'playlist_tracks' THEN 'EXISTS (SELECT 1 FROM public.user_playlists p WHERE p.id=playlist_id AND p.user_id=taffarus_api.subject())'
      ELSE 'user_id=taffarus_api.subject()' END;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    IF NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='member_owner') THEN
      EXECUTE format('CREATE POLICY member_owner ON public.%I FOR ALL TO taffarus_member USING (%s) WITH CHECK (%s)',t,predicate,predicate);
    END IF;
  END LOOP;
END $$;
