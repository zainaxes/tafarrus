CREATE OR REPLACE FUNCTION taffarus_api.cosine_distance(a real[],b real[]) RETURNS double precision
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN cardinality(a)=cardinality(b) THEN
   1-sum(x::float8*y)/nullif(sqrt(sum(x::float8*x)*sum(y::float8*y)),0) END
 FROM unnest(a,b) AS u(x,y)
$$;
CREATE OR REPLACE FUNCTION taffarus_api.vec_sum(s double precision[],v real[])
RETURNS double precision[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN v IS NULL THEN s WHEN s IS NULL THEN array_prepend(1::float8,v::float8[])
  ELSE array_prepend(s[1]+1,ARRAY(SELECT x+y FROM unnest(s[2:],v) AS u(x,y))) END
$$;
CREATE OR REPLACE FUNCTION taffarus_api.vec_final(s double precision[]) RETURNS real[]
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT ARRAY(SELECT (x/s[1])::real FROM unnest(s[2:]) AS t(x))
$$;
CREATE OR REPLACE AGGREGATE taffarus_api.mean_vec(real[]) (
 SFUNC=taffarus_api.vec_sum, STYPE=double precision[], FINALFUNC=taffarus_api.vec_final
);
CREATE UNIQUE INDEX IF NOT EXISTS aeon_lyrics_per_track ON public.track_lyrics(track_id) WHERE track_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS aeon_playback_session ON public.playback_sessions(session_id);
DO $$
DECLARE t text; start_at bigint;
BEGIN
 FOREACH t IN ARRAY ARRAY['impression_logs','user_events'] LOOP
  IF to_regclass('taffarus_api.'||t||'_id_seq') IS NULL THEN
    EXECUTE format('SELECT coalesce(max(id),0)+1 FROM public.%I',t) INTO start_at;
    EXECUTE format('CREATE SEQUENCE taffarus_api.%I START WITH %s',t||'_id_seq',start_at);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN id SET DEFAULT nextval(%L)',t,'taffarus_api.'||t||'_id_seq');
  END IF;
 END LOOP;
END $$;
