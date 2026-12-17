-- The invite transaction invokes this legacy SECURITY DEFINER function as service_role.
-- A service_role grant alone leaves PostgreSQL's default PUBLIC execute privilege.
REVOKE EXECUTE ON FUNCTION public.generate_blend_playlist(text,text,text,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_blend_playlist(text,text,text,text,text)
  TO service_role;
