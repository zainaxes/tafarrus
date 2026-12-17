// Requires pg and a private disposable PostgreSQL cluster on a Unix socket.
// Fixtures replace the vector ranking engine, retaining the playlist upsert.
const { Client } = require('pg');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const socket = process.env.BLEND_TEST_SOCKET;
assert.ok(socket && path.isAbsolute(socket), 'Set BLEND_TEST_SOCKET to an isolated socket directory');
const client = () => new Client({ host:socket, user:'test_runner', database:'postgres', port:5432, statement_timeout:6000 });
const read = name => fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8');
(async()=>{
  const first=client(), second=client();
  await first.connect();
  await second.connect();
  try {
    const legacy=read('lawaih_phase3_social_studio.sql');
    const tables=legacy.slice(legacy.indexOf('CREATE TABLE IF NOT EXISTS public.blend_invites'),legacy.indexOf('CREATE INDEX IF NOT EXISTS idx_blend_playlists_users'));
    assert.equal((await first.query("SELECT to_regclass('public.blend_invites') AS existing")).rows[0].existing,null);
    await first.query(`BEGIN;
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      ${tables.replace('vector(1024)','text')}
      GRANT SELECT,UPDATE ON public.blend_invites TO service_role;
      CREATE FUNCTION public.generate_blend_playlist(a text,b text,an text,bn text,t text) RETURNS jsonb
      LANGUAGE plpgsql SECURITY DEFINER AS $$
      DECLARE item uuid;
      BEGIN
        INSERT INTO public.blend_playlists(invite_token,user_a,user_b) VALUES(t,a,b)
        ON CONFLICT(invite_token) DO UPDATE SET user_b=EXCLUDED.user_b RETURNING id INTO item;
        RETURN jsonb_build_object('id',item,'user_b',b);
      END $$;
      ${read('20261215000001_accept_blend_invite.sql')}
      ${read('20261217000001_blend_generator_permissions.sql')}
      INSERT INTO public.blend_invites(invite_token,creator_user_id)
        VALUES('race','owner'),('rollback','owner');
      CREATE FUNCTION fail_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF new.invite_token='rollback' THEN RAISE EXCEPTION 'forced update failure'; END IF;
        RETURN new;
      END $$;
      CREATE TRIGGER reject_update BEFORE UPDATE ON public.blend_invites FOR EACH ROW EXECUTE FUNCTION fail_update();
      COMMIT;`);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const fn of ['accept_blend_invite(text,text,text)', 'generate_blend_playlist(text,text,text,text,text)']) {
        const result = await first.query('SELECT has_function_privilege($1, $2, $3) AS allowed',
          [role, 'public.' + fn, 'EXECUTE']);
        assert.equal(result.rows[0].allowed, role === 'service_role', role + ' ' + fn);
      }
    }
    console.log('PASS Blend execution privileges');
    const accept=(c,token,user)=>c.query('SELECT public.accept_blend_invite($1,$2,$2) AS result',[token,user]).then(r=>r.rows[0].result);
    await first.query('SET ROLE service_role; BEGIN');
    await second.query('SET ROLE service_role');
    assert.equal((await accept(first,'race','first')).status,'created');
    const competing=accept(second,'race','second');
    let blocked=false;
    for(let i=0;i<50 && !blocked;i++){
      const r=await first.query('SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS blocked',[second.processID]);
      blocked=r.rows[0].blocked;
      if(!blocked) await new Promise(resolve=>setTimeout(resolve,10));
    }
    await first.query('COMMIT');
    assert.equal((await competing).status,'accepted');
    assert.ok(blocked,'Second connection must wait on the first transaction');
    await assert.rejects(accept(second,'rollback','second'),/forced update failure/);
    await first.query('RESET ROLE');
    const rows=await first.query(`SELECT i.status,i.accepted_by_user_id,p.user_b FROM blend_invites i
      LEFT JOIN blend_playlists p USING(invite_token) ORDER BY i.invite_token`);
    assert.deepEqual(rows.rows,[{status:'accepted',accepted_by_user_id:'first',user_b:'first'},
      {status:'pending',accepted_by_user_id:null,user_b:null}]);
    await first.query('DROP TRIGGER reject_update ON blend_invites');
    assert.equal((await accept(second,'rollback','second')).status,'created');
    console.log('PASS PostgreSQL lock contention, one winner, rollback after playlist write and retry');
  } finally {await first.end();await second.end();}
})().catch(e=>{console.error(e);process.exitCode=1});
