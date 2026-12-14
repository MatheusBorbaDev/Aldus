// Denunciar o arquivo de uma turma (14/12/2026): migrações reais num PostgreSQL local (PGlite), contas fictícias. A denúncia entra na fila de
// denúncias que o Admin já usa; ocultar tira o arquivo dos alunos, sem apagar nada, e restaurar devolve. Desligado no app até a migração ser aplicada.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');
const MIGRATION = 'supabase/migrations/20261214190000_school_file_reports.sql';

(async () => {
  const f = await fixture({ quota: true }), { db, as, ids, id } = f;
  for (const file of ['20261117120000_account_deletion', '20261129120000_account_moderation', '202610130001_community_foundation', '20261112120000_community_social_graph', '20261116120000_community_clubs_forums',
    '20261130120000_reading_sessions', '20261130180000_community_moderation', '20261201120000_community_reading_together', '20261203170000_school_teachers', '20261203190000_school_classes'])
    await db.exec(fs.readFileSync(`supabase/migrations/${file}.sql`, 'utf8'));
  await db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, ids.owner]);
  for (const name of ['owner', 'user', 'second', 'unverified']) await db.query('update public.profiles set username=$1 where id=$2', [name + '_ficticio', ids[name]]);
  const raw = async (sql, args = []) => { await db.exec('reset role'); return (await db.query(sql, args)).rows; };
  const call = async (who, name, ...args) => { await as(who); try { return Object.values((await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0])[0]; } finally { await db.exec('reset role'); } };
  const fails = (promise, pattern, message) => assert.rejects(promise, pattern, message);
  const files = async who => { await as(who); try { return (await db.query("select name from storage.objects where bucket_id='aldus-school-files'")).rows.length; } finally { await db.exec('reset role'); } };

  await raw("insert into public.school_teachers(user_id,full_name,school_name,network,city,state,status) values($1,'Prof. Fictícia','Escola Exemplo','public','Cidade','SC','approved')", [ids.second]);
  const room = await call('second', 'school_create_class', '8º ano A');
  await call('user', 'school_join_class', room.inviteCode, '13-17', true, true);
  const shelf = await call('second', 'school_add_book', room.id, 'Dom Casmurro', 'Machado de Assis', 'acervo', null, false);
  const book = await call('second', 'school_add_book', room.id, 'Apostila', 'Prof. Fictícia', 'upload', 'pdf', true);
  await as('second'); await db.query("insert into storage.objects(bucket_id,name,metadata) values('aldus-school-files',$1,'{}')", [book.uploadPath]);

  // As funções trocadas mantêm nome, parâmetros e permissões; o Supabase dá a função nova ao visitante por padrão, e a migração tira.
  const grants = () => raw("select p.oid::regprocedure::text as f, coalesce(array_to_string(array(select a::text from unnest(p.proacl) a order by 1), ','), '') as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','aldus_admin_private')");
  const before = await grants();
  await raw('alter default privileges in schema public grant execute on functions to anon');
  await db.exec(fs.readFileSync(MIGRATION, 'utf8'));
  const after = new Map((await grants()).map(row => [row.f, row.acl]));
  for (const row of before) assert.equal(after.get(row.f), row.acl, 'mesmo nome, parâmetros e permissões: ' + row.f);
  assert.equal(after.size, before.length + 1, 'só uma função nova');
  assert.equal((await raw("select has_function_privilege('anon','public.school_report_book(uuid,text,text)','execute') as ok"))[0].ok, false, 'visitante não denuncia');
  assert.equal(await files('user'), 1, 'sem decisão nenhuma, o aluno continua baixando');

  // Quem pode, e o quê.
  const report = (who, target = book.id, reason = 'illegal_content', details = '') => call(who, 'school_report_book', target, reason, details);
  await fails(report('second'), /not allowed/, 'o professor não denuncia o próprio arquivo');
  await fails(report('unverified'), /not allowed|active account/, 'quem não é da turma não denuncia');
  await fails(report('user', shelf.id), /invalid report/, 'livro do acervo não tem arquivo da turma');
  await fails(report('user', id()), /not found/); await fails(report('user', book.id, 'qualquer'), /invalid report/); await fails(report('user', book.id, null), /invalid report/);
  await fails(report('user', book.id, 'other', 'x'.repeat(1001)), /invalid report/);
  await report('user', book.id, 'other', 'primeira versão'); await report('user', book.id, 'illegal_content', '  É um livro à venda.  ');
  const stored = await raw("select kind, reason, details from public.community_content_reports");
  assert.deepEqual(stored, [{ kind: 'school_book', reason: 'illegal_content', details: 'É um livro à venda.' }], 'denunciar de novo corrige a mesma denúncia');

  // A fila do Admin mostra título, formato, turma e professor, e o app de hoje aceita a resposta inteira.
  const queue = (status = 'open') => call('owner', 'aldus_community_reports_read', status, 0);
  const row = (await queue()).rows[0];
  assert.equal(row.kind, 'school_book'); assert.equal(row.content.title, 'Apostila'); assert.match(row.content.body, /Prof\. Fictícia\nArquivo PDF da turma 8º ano A/);
  assert.equal(row.author.username, 'second_ficticio'); assert.equal(row.content.hidden, false);
  assert.ok(!JSON.stringify(row).includes(ids.user) && !JSON.stringify(row).includes('user_ficticio'), 'a fila não diz quem denunciou');
  const domain = require('./community-test-loader.cjs')({})('src/admin/domain/reports.ts');
  assert.equal(domain.isCommunityReports(await queue()), true, 'o Admin aceita a fila com o tipo novo'); assert.equal(domain.REPORT_KINDS[row.kind], 'Arquivo de turma');

  // Ocultar: o aluno perde o arquivo, o professor continua lendo e podendo apagar. Restaurar devolve.
  const decide = (item, action) => call('owner', 'aldus_community_moderate', id(), item.kind, item.target, action, item.revision, item.latest, 'Arquivo sem direito de distribuir');
  const seen = async who => (await call(who, 'school_class_detail', room.id)).books.find(item => item.id === book.id);
  assert.deepEqual(await decide(row, 'hide'), { ok: true, revision: 1 });
  assert.equal(await files('user'), 0, 'o aluno não baixa mais'); assert.equal(await files('second'), 1, 'o professor ainda pode ler e apagar o dele');
  const student = await seen('user'), teacher = await seen('second');
  assert.equal(student.hidden, true); assert.equal(student.filePath, null, 'o aluno não recebe o endereço'); assert.equal(teacher.hidden, true); assert.equal(teacher.filePath, book.uploadPath);
  assert.equal((await call('user', 'school_class_detail', room.id)).books.find(item => item.id === shelf.id).hidden, false, 'os outros livros não mudam');
  assert.equal((await queue()).rows.length, 0, 'a denúncia foi encerrada');
  const closed = (await queue('closed')).rows[0]; assert.equal(closed.content.hidden, true);
  assert.equal((await decide(closed, 'hide')).ok, false, 'ocultar o que já está oculto é recusado');
  assert.equal((await decide(closed, 'restore')).ok, true); assert.equal(await files('user'), 1); assert.equal((await seen('user')).filePath, book.uploadPath);

  // Livro tirado da turma: a denúncia fica, sem conteúdo, e só se encerra. E há um limite por dia.
  await report('user', book.id, 'spam'); await call('second', 'school_remove_book', book.id);
  const gone = (await queue()).rows[0]; assert.equal(gone.content, null); assert.equal((await decide(gone, 'close')).ok, true);
  const next = await call('second', 'school_add_book', room.id, 'Outra', '', 'upload', 'epub', true);
  await raw("insert into public.community_content_reports (reporter_id, kind, content_id, reason) select $1, 'school_book', gen_random_uuid(), 'spam' from generate_series(1, 19)", [ids.user]);
  await fails(report('user', next.id), /report limit/, 'até 20 denúncias por dia');
  console.log('PASS denunciar arquivo da turma: só aluno e só arquivo enviado, uma denúncia por pessoa, fila do Admin sem dizer quem denunciou, ocultar e restaurar sem apagar, permissões iguais.');
})().catch(error => { console.error(error); process.exitCode = 1; });
