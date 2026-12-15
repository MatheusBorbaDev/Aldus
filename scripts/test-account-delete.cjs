// Account deletion (owner's request, 17/11/2026). Edge Function handler with a controlled Supabase client (session, admin refusal,
// file removal page by page and verified, Auth deletion only after files are gone, no secrets in replies) and the migration in PGlite
// with the real migrations (a user with an upload reservation can be deleted; before it, the reference blocked the deletion).
// TURMA 01 (15/12/2026): the files of the classes the account teaches leave too, before the login; over the real school migrations the
// teacher's class rows leave by cascade without blocking the deletion, and the students keep their accounts.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { loader } = require('./library-test-utils.cjs');
const { createAccountDeleteHandler, ACCOUNT_DELETE_CONFIRMATION, PRIVATE_LIBRARY_BUCKET, SCHOOL_FILES_BUCKET } = loader()('supabase/functions/account-delete/handler.ts');
const { fixture } = require('./admin-test-fixture.cjs');
const USER = '33333333-3333-4333-8333-333333333333';
const CLASS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', CLASS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', OTHER_CLASS = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const envValues = { SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'SERVER_SECRET_CANARY' };

// Storage API of one bucket over a set of paths; folders come back with id null, as Supabase lists them. `state.fail` names one failure.
function bucket(state, kind, tree) {
  const failing = what => state.fail === `${kind}:${what}`;
  return {
    list: async (folder, { limit, offset }) => {
      if (failing('list')) return { data: null, error: { message: 'x' } };
      state.lists.push(folder);
      const prefix = folder + '/', names = new Map();
      for (const path of tree) if (path.startsWith(prefix)) { const rest = path.slice(prefix.length), [head, ...tail] = rest.split('/'); names.set(head, tail.length ? null : 'file'); }
      const entries = [...names].sort().map(([name, entry]) => ({ name, id: entry ? 'object-' + name : null }));
      return { data: entries.slice(offset, offset + limit), error: null };
    },
    remove: async paths => {
      state.steps.push(kind); state.batches[kind].push(paths.length);
      if (!failing('keep')) for (const p of paths) tree.delete(p);
      return { error: failing('remove') ? { message: 'x' } : null };
    },
  };
}
function fakeClient(state) {
  return {
    auth: {
      getUser: async token => token === 'valid-session' ? { data: { user: { id: USER } }, error: null } : { data: { user: null }, error: { message: 'bad' } },
      admin: { deleteUser: async id => { state.steps.push('auth'); state.deleted.push(id); return { error: state.deleteError ? { message: 'x' } : null }; } },
    },
    from: table => ({ select: () => ({ eq: (column, value) => {
      if (table === 'school_classes') {
        assert.equal(column, 'teacher_id'); state.steps.push('classes');
        return Promise.resolve(state.fail === 'classes' ? { data: null, error: { message: 'x' } } : { data: (state.classes[value] ?? []).map(id => ({ id })), error: null });
      }
      assert.equal(table, 'aldus_admin_members');
      return { maybeSingle: async () => state.memberError ? { data: null, error: { message: 'x' } } : { data: state.admins.includes(value) ? { user_id: value } : null, error: null } };
    } }) }),
    storage: { from: name => {
      if (name === SCHOOL_FILES_BUCKET) return bucket(state, 'school', state.school);
      assert.equal(name, PRIVATE_LIBRARY_BUCKET); return bucket(state, 'private', state.tree);
    } },
  };
}
const run = async (state, init = {}) => {
  const created = [];
  const handler = createAccountDeleteHandler((url, key) => { created.push(key); return fakeClient(state); }, name => envValues[name]);
  const response = await handler(new Request('https://example.invalid/functions/v1/account-delete', {
    method: init.method ?? 'POST', headers: { 'content-type': 'application/json', ...(init.auth === false ? {} : { authorization: 'Bearer ' + (init.token ?? 'valid-session') }) },
    body: init.method === 'GET' || init.method === 'OPTIONS' ? undefined : (init.body ?? JSON.stringify({ confirmation: init.confirmation ?? 'excluir minha conta' })),
  }));
  const text = response.status === 204 ? '' : await response.text();
  assert.ok(!text.includes('SERVER_SECRET_CANARY') && !text.includes(USER), 'no secret or account id in the reply');
  return { status: response.status, body: text ? JSON.parse(text) : null, created };
};
const newState = extra => ({ tree: new Set(), school: new Set(), classes: {}, deleted: [], lists: [], steps: [], batches: { private: [], school: [] }, admins: [], ...extra });

(async () => {
  // 1. Handler.
  assert.equal(ACCOUNT_DELETE_CONFIRMATION, 'EXCLUIR MINHA CONTA');
  assert.equal((await run(newState(), { method: 'OPTIONS' })).status, 204);
  assert.equal((await run(newState(), { method: 'GET' })).status, 405);
  let state = newState();
  assert.deepEqual((await run(state, { auth: false })).body, { error: 'session' }); assert.deepEqual(state.deleted, []);
  assert.deepEqual((await run(state, { token: 'forged' })).body, { error: 'session' }); assert.deepEqual(state.deleted, []);
  assert.deepEqual((await run(state, { confirmation: 'excluir' })).body, { error: 'confirmation' }); assert.deepEqual(state.deleted, []);
  assert.deepEqual((await run(state, { body: 'x'.repeat(2000) })).body, { error: 'body' });
  state = newState({ admins: [USER] });
  assert.deepEqual(await run(state).then(r => [r.status, r.body]), [409, { error: 'admin' }]); assert.deepEqual(state.deleted, [], 'administration accounts are refused');
  // Files in nested folders, more than one page and more than one removal batch.
  const files = [];
  for (let book = 0; book < 3; book++) for (let i = 0; i < (book === 0 ? 1100 : 40); i++) files.push(`${USER}/book-${book}/${String(i).padStart(64, '0')}.epub`);
  state = newState({ tree: new Set(files) });
  const ok = await run(state);
  assert.deepEqual([ok.status, ok.body], [200, { deleted: true }]);
  assert.equal(state.tree.size, 0, 'every file removed'); assert.equal(state.batches.private.reduce((a, b) => a + b, 0), files.length);
  assert.ok(state.batches.private.every(size => size <= 100), 'batches of at most 100'); assert.deepEqual(state.deleted, [USER], 'Auth user deleted once, after the files');
  assert.deepEqual(ok.created, ['SERVER_SECRET_CANARY'], 'service role only inside the function');
  // TURMA 01: the classes this account teaches lose their files too, in batches, before the login; another teacher's class keeps its file.
  const classFiles = [`${CLASS_A}/${'1'.repeat(8)}-1111-4111-8111-111111111111.pdf`];
  for (let i = 0; i < 150; i++) classFiles.push(`${CLASS_B}/${String(i).padStart(8, '0')}-0000-4000-8000-000000000000.epub`);
  const otherFile = `${OTHER_CLASS}/${'2'.repeat(8)}-2222-4222-8222-222222222222.pdf`;
  state = newState({ tree: new Set(files.slice(0, 3)), school: new Set([...classFiles, otherFile]), classes: { [USER]: [CLASS_A, CLASS_B] } });
  const teacher = await run(state);
  assert.deepEqual([teacher.status, teacher.body], [200, { deleted: true }]);
  assert.deepEqual([...state.school], [otherFile], 'only the files of the classes this account teaches');
  assert.equal(state.tree.size, 0); assert.deepEqual(state.batches.school, [1, 100, 50], 'each class folder, at most 100 per batch');
  assert.deepEqual([state.steps.indexOf('auth'), state.steps.filter(step => step === 'auth').length], [state.steps.length - 1, 1], 'Auth user deleted once, after every file');
  for (const failure of ['private:list', 'private:remove', 'private:keep', 'classes', 'school:list', 'school:remove', 'school:keep']) {
    state = newState({ tree: new Set(files.slice(0, 5)), school: new Set(classFiles.slice(0, 3)), classes: { [USER]: [CLASS_A, CLASS_B] }, fail: failure });
    assert.deepEqual((await run(state)).body, { error: 'files' }, failure); assert.deepEqual(state.deleted, [], 'no deletion while files remain: ' + failure);
  }
  state = newState({ classes: { [USER]: ['../' + USER] } });
  assert.deepEqual((await run(state)).body, { error: 'files' }); assert.deepEqual(state.deleted, []);
  assert.ok(!state.lists.some(folder => folder.includes('..')), 'a malformed class id never becomes a folder');
  state = newState({ deleteError: true }); assert.deepEqual((await run(state)).body, { error: 'delete' });
  state = newState({ memberError: true }); assert.deepEqual((await run(state)).body, { error: 'unavailable' }); assert.deepEqual(state.deleted, []);

  // 2. Migration with the real migrations in PGlite.
  // Auth admin deleteUser removes sessions and factors itself; the PGlite stand-ins have no cascade, so the test does it first.
  const deleteUser = (db, id) => db.query('delete from auth.sessions where user_id=$1', [id]).then(() => db.query('delete from auth.mfa_factors where user_id=$1', [id])).then(() => db.query('delete from auth.users where id=$1', [id]));
  const reservation = "insert into saas_private.upload_reservations(user_id,path,bytes,expires_at,state) values($1::uuid,$1::text||'/book/abc.epub',100,now()+interval '1 day','committed')";
  let { db, ids } = await fixture({ quota: true });
  await db.query(reservation, [ids.user]);
  await assert.rejects(deleteUser(db, ids.user), /upload_reservations/, 'before: the reservation blocked deleting the account');
  ({ db, ids } = await fixture({ quota: true }));
  await db.exec(fs.readFileSync('supabase/migrations/20261117120000_account_deletion.sql', 'utf8'));
  await db.query(reservation, [ids.user]);
  await deleteUser(db, ids.user);
  const left = await db.query(`select (select count(*) from public.profiles where id=$1)::int profiles, (select count(*) from saas_private.upload_reservations where user_id=$1)::int reservations,
    (select count(*) from public.user_library_items where user_id=$1)::int library, (select count(*) from public.saas_account_subscriptions where user_id=$1)::int subscription`, [ids.user]);
  assert.deepEqual(left.rows[0], { profiles: 0, reservations: 0, library: 0, subscription: 0 }, 'account rows leave by cascade');
  const others = await db.query('select count(*)::int n from public.profiles');
  assert.ok(others.rows[0].n >= 4, 'other accounts untouched');

  // 3. TURMA 01 over the real school migrations: a teacher with a class, an uploaded file, a student, a deck, a result and a championship
  // answer is deleted through the handler; the class file goes before the login, every class row leaves by cascade, the student stays.
  const school = await fixture({ quota: true }); ({ db, ids } = school);
  for (const file of ['20261117120000_account_deletion.sql', '20261130120000_reading_sessions.sql', '20261203170000_school_teachers.sql', '20261203190000_school_classes.sql', '20261208120000_school_report_progress.sql'])
    await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
  const call = async (who, sql, params = []) => { await school.as(who); try { return (await db.query(sql, params)).rows[0]?.v; } finally { await db.exec('reset role'); } };
  await db.query("insert into public.school_teachers(user_id,full_name,school_name,network,city,state,status) values($1,'Prof. Fictícia','Escola Exemplo','public','Cidade','SC','approved')", [ids.second]);
  const created = await call('second', "select public.school_create_class('8º ano A') as v");
  const upload = await call('second', "select public.school_add_book($1,'Apostila','Prof.','upload','pdf',true) as v", [created.id]);
  await call('user', "select public.school_join_class($1,'18+',false,true) as v", [created.inviteCode]);
  const cards = [{ statement: 'Capitu tem olhos de ressaca.', isTrue: true }, { statement: 'Bentinho vira padre.', isTrue: false }, { statement: 'Escobar morre afogado.', isTrue: true }];
  const deck = await call('second', "select public.school_add_deck($1,'Dom Casmurro',$2) as v", [created.id, JSON.stringify(cards)]);
  await call('user', 'select public.school_submit_deck_result($1,2,3) as v', [deck]);
  const contest = await call('second', "select public.school_create_championship($1,'period',now() + interval '1 hour') as v", [deck]);
  await call('user', 'select public.school_answer($1,0,true) as v', [contest]);
  const real = { lists: [], steps: [], batches: { private: [], school: [] } };
  const schoolTree = new Set([upload.uploadPath, otherFile]), privateTree = new Set([`${ids.second}/livro/${'e'.repeat(64)}.epub`]);
  const handler = createAccountDeleteHandler(() => ({
    auth: {
      getUser: async () => ({ data: { user: { id: ids.second } }, error: null }),
      admin: { deleteUser: async id => { real.steps.push('auth'); await deleteUser(db, id); return { error: null }; } },
    },
    from: table => ({ select: column => ({ eq: (field, value) => {
      assert.ok(['aldus_admin_members.user_id', 'school_classes.teacher_id'].includes(`${table}.${field}`), `${table}.${field}`);
      const rows = db.query(`select ${column} from public.${table} where ${field} = $1`, [value]).then(r => ({ data: r.rows, error: null }));
      return Object.assign(rows, { maybeSingle: () => rows.then(r => ({ data: r.data[0] ?? null, error: null })) });
    } }) }),
    storage: { from: name => name === SCHOOL_FILES_BUCKET ? bucket(real, 'school', schoolTree) : bucket(real, 'private', privateTree) },
  }), name => envValues[name]);
  const response = await handler(new Request('https://example.invalid/functions/v1/account-delete', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer valid-session' }, body: JSON.stringify({ confirmation: ACCOUNT_DELETE_CONFIRMATION }) }));
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual([[...schoolTree], privateTree.size, real.steps.at(-1)], [[otherFile], 0, 'auth'], 'the class file and the private book left before the login');
  const count = async (table, column, value) => (await db.query(`select count(*)::int n from public.${table} where ${column}=$1`, [value])).rows[0].n;
  for (const table of ['school_class_books', 'school_class_members', 'school_class_decks', 'school_deck_results', 'school_championships', 'school_championship_answers'])
    assert.equal(await count(table, 'class_id', created.id), 0, table + ' leaves by cascade');
  assert.deepEqual([await count('school_classes', 'id', created.id), await count('school_teachers', 'user_id', ids.second), await count('profiles', 'id', ids.second)], [0, 0, 0]);
  assert.equal(await count('profiles', 'id', ids.user), 1, 'the student keeps the account');
  console.log('PASS account deletion: session required, exact confirmation, administration refused, every private file and every file of the classes the account teaches removed in batches and verified before the Auth user is deleted (another teacher\'s class untouched), no secret in replies; migration lets an account with upload reservations be deleted with all its rows (it was blocked before); over the real school migrations a teacher with a class, file, student, deck and championship is deleted, the class rows leave by cascade and the student stays. Edge Functions not deployed; Supabase real not exercised.');
})().catch(error => { console.error(error); process.exitCode = 1; });
