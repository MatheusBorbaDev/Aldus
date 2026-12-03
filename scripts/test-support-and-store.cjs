// Apoio, selo de apoiador e "Comprar" (03/12/2026, decisões do dono). Servidor: a migration nova num PostgreSQL local (PGlite) sobre as
// reais; regras do link do apoio e do código de afiliado, leitura pública e o selo (só sim/não, só perfil visível). App: links das lojas
// só com título e autor, botão do apoio só com link. Nenhuma conta, loja ou servidor real.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');

(async () => {
  // --- Servidor ---
  const f = await fixture(); await f.db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, f.ids.owner]);
  await f.db.exec('reset role');
  for (const file of ['20261202120000_public_settings.sql', '202610130001_community_foundation.sql', '20261112120000_community_social_graph.sql', '20261203120000_support_and_store.sql'])
    await f.db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
  const publicRead = async who => { await f.as(who); return (await f.db.query('select public.aldus_public_settings() as v')).rows[0].v; };
  assert.deepEqual(await publicRead(null), { maintenanceNotice: '', supportedVersion: '', policyNotice: '', communityEnabled: true, supportUrl: '', amazonAffiliateTag: '' });
  await f.as('owner'); const revisions = {};
  const change = async (key, value) => { const r = await f.change('setting', key, revisions[key] ?? 0, { value }); if (r.ok) revisions[key] = r.revision; return r; };
  for (const bad of ['http://apoia.se/aldus', 'javascript:alert(1)', 'https://a b', 'apoia.se/aldus']) assert.equal((await change('app.support_url', bad)).ok, false, bad);
  for (const bad of ['aldus 20', '-aldus', 'aldus_20', 'a'.repeat(41), 'x"y']) assert.equal((await change('commerce.amazon_affiliate_tag', bad)).ok, false, bad);
  assert.equal((await change('app.support_url', 'https://apoia.se/aldus')).ok, true); assert.equal((await change('commerce.amazon_affiliate_tag', 'aldus-20')).ok, true);
  const read = await publicRead(null); assert.equal(read.supportUrl, 'https://apoia.se/aldus'); assert.equal(read.amazonAffiliateTag, 'aldus-20');
  await f.as('owner'); assert.equal((await change('app.support_url', '')).ok, true, 'apagar o link tira o botão'); assert.equal((await publicRead(null)).supportUrl, '');
  await f.as('user'); assert.equal((await f.change('setting', 'app.support_url', revisions['app.support_url'], { value: 'https://golpe.example' })).ok, false, 'só o Admin muda');
  // As regras de antes seguem valendo.
  await f.as('owner'); assert.equal((await change('operation.supported_version', '1.0.0')).ok, false); assert.equal((await change('app.institutional_url', 'http://x')).ok, false);

  // Selo: só o sim/não, só para quem tem o Pro ativo, e só se o perfil estiver visível (ou para a própria pessoa).
  await f.db.exec('reset role');
  const profile = async (id, privacy) => f.db.query("insert into public.community_profiles(user_id, display_name, privacy) values($1,'Leitora',$2) on conflict (user_id) do update set privacy=excluded.privacy", [id, privacy]);
  const plan = async (id, planId, status = 'active', endsAt = null) => f.db.query("insert into public.saas_account_subscriptions(user_id, plan_id, status, starts_at, ends_at) values($1,$2,$3,now()-interval '1 day',$4) on conflict (user_id) do update set plan_id=excluded.plan_id, status=excluded.status, starts_at=excluded.starts_at, ends_at=excluded.ends_at", [id, planId, status, endsAt]);
  const supporter = async (who, target) => { await f.as(who); const r = (await f.db.query('select public.community_is_supporter($1) as v', [target])).rows[0].v; await f.db.exec('reset role'); return r; };
  await f.db.query("update public.profiles set username='leitora_ficticia' where id=$1", [f.ids.second]);
  await profile(f.ids.second, 'PUBLIC'); await plan(f.ids.second, 'pro');
  assert.equal(await supporter(null, f.ids.second), true, 'visível para quem não entrou'); assert.equal(await supporter('user', f.ids.second), true);
  await plan(f.ids.second, 'free'); assert.equal(await supporter('user', f.ids.second), false, 'plano grátis: sem selo');
  await plan(f.ids.second, 'pro', 'expired'); assert.equal(await supporter('user', f.ids.second), false, 'Pro vencido: sem selo');
  await plan(f.ids.second, 'pro', 'active', new Date(Date.now() - 1000).toISOString()); assert.equal(await supporter('user', f.ids.second), false, 'Pro com prazo passado: sem selo');
  await plan(f.ids.second, 'pro'); await profile(f.ids.second, 'PRIVATE');
  assert.equal(await supporter('user', f.ids.second), false, 'perfil privado: ninguém vê'); assert.equal(await supporter('second', f.ids.second), true, 'a própria pessoa vê');
  assert.equal(await supporter('second', f.ids.user), false, 'Pro sem perfil na Comunidade: ninguém mais vê o selo'); assert.equal(await supporter('user', f.ids.user), true, 'a própria pessoa vê o seu');
  await f.as('user'); assert.equal((await f.db.query('select * from public.saas_account_subscriptions where user_id=$1', [f.ids.second]).catch(() => ({ rows: [] }))).rows.length, 0, 'o plano de outra pessoa continua fechado');
  await f.db.close();

  // --- App ---
  const load = require('./community-test-loader.cjs')({});
  const { storeLinks, storeQuery } = load('src/domain/catalog/storeLinks.ts');
  const settings = load('src/domain/settings/publicSettings.ts');
  assert.equal(storeQuery('  Dom\nCasmurro ', ' Machado de Assis '), 'Dom Casmurro Machado de Assis');
  const [amazon, estante] = storeLinks('Memórias Póstumas de Brás Cubas', 'Machado de Assis', 'aldus-20');
  const a = new URL(amazon.url), e = new URL(estante.url);
  assert.equal(a.origin + a.pathname, 'https://www.amazon.com.br/s'); assert.equal(a.searchParams.get('k'), 'Memórias Póstumas de Brás Cubas Machado de Assis');
  assert.equal(a.searchParams.get('tag'), 'aldus-20'); assert.equal(a.searchParams.get('i'), 'stripbooks');
  assert.equal(e.origin + e.pathname, 'https://www.estantevirtual.com.br/busca'); assert.equal(e.searchParams.get('q'), 'Memórias Póstumas de Brás Cubas Machado de Assis'); assert.equal(e.searchParams.get('tag'), null);
  assert.deepEqual([...a.searchParams.keys()].sort(), ['i', 'k', 'tag'], 'só a busca e o código: nada da conta ou da leitura');
  assert.equal(new URL(storeLinks('T', '', null)[0].url).searchParams.get('tag'), null, 'sem código, sem tag');
  assert.equal(new URL(storeLinks('T', '', 'bad tag&x=1')[0].url).searchParams.get('tag'), null, 'código inválido não entra');
  assert.deepEqual(storeLinks('', '', 'aldus-20'), [], 'sem título nem autor, sem botão');
  const parsed = settings.readPublicSettings({ supportUrl: 'https://apoia.se/aldus', amazonAffiliateTag: 'aldus-20' });
  assert.equal(parsed.supportUrl, 'https://apoia.se/aldus'); assert.equal(parsed.amazonAffiliateTag, 'aldus-20');
  for (const bad of ['http://apoia.se', 'javascript:alert(1)', 'https://a b', '', null, 3]) assert.equal(settings.readPublicSettings({ supportUrl: bad }).supportUrl, null, String(bad));
  assert.equal(settings.readPublicSettings({ amazonAffiliateTag: 'x y' }).amazonAffiliateTag, null);
  assert.equal(settings.DEFAULT_PUBLIC_SETTINGS.supportUrl, null);
  console.log('PASS support and store: link do apoio só HTTPS e código de afiliado validado no servidor e no app, leitura pública com as duas chaves; selo só sim/não, só Pro ativo e perfil visível (ou a própria pessoa); Comprar abre a busca da Amazon (com código, se houver) e da Estante Virtual só com título e autor. PGlite local; sem loja real.');
})().catch(error => { console.error(error); process.exitCode = 1; });
