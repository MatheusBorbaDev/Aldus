// Escolas, etapas 2 a 7 (03/12/2026): servidor real das turmas num PostgreSQL local (PGlite). Convite, idade e consentimento; só o
// professor aprovado cria; livros (acervo e arquivo com declaração) e Storage; painel só com números (posição, tempo, quantos grifos,
// acertos), nunca trecho; decks de verdadeiro ou falso; campeonato por período e ao vivo corrigidos no servidor; sair apaga tudo da pessoa.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');

(async () => {
  const f = await fixture(); const { db, ids } = f;
  await db.exec('reset role');
  for (const file of ['20261130120000_reading_sessions.sql', '20261203170000_school_teachers.sql', '20261203190000_school_classes.sql', '20261208120000_school_report_progress.sql'])
    await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
  await db.query("update public.profiles set username='prof_ficticia', display_name='Prof. Fictícia' where id=$1", [ids.second]);
  await db.query("update public.profiles set username='ana_ficticia', display_name='Ana' where id=$1", [ids.user]);
  await db.query("update public.profiles set username='bia_ficticia', display_name='' where id=$1", [ids.admin]);
  const call = async (who, sql, params = []) => { await f.as(who); try { return (await db.query(sql, params)).rows[0]?.v; } finally { await db.exec('reset role'); } };
  const fails = (promise, pattern, message) => assert.rejects(promise, pattern, message);

  // Etapa 2 — só professor aprovado cria turma; convite; idade e consentimento; papéis.
  await fails(call('second', "select public.school_create_class('8º ano A') as v"), /teacher approval required/, 'pedido pendente não cria turma');
  await db.query("insert into public.school_teachers(user_id,full_name,school_name,network,city,state,status) values($1,'Prof. Fictícia','Escola Exemplo','public','Cidade','SC','approved')", [ids.second]);
  const created = await call('second', "select public.school_create_class('8º ano A') as v");
  assert.match(created.inviteCode, /^[A-HJ-NP-Z2-9]{8}$/); const classId = created.id;
  await fails(call('user', "select public.school_join_class($1,'13-17',false,true) as v", [created.inviteCode]), /consent required/, 'menor sem o responsável saber não entra');
  await fails(call('user', "select public.school_join_class($1,'18+',false,false) as v", [created.inviteCode]), /consent required/, 'sem consentimento não entra');
  await fails(call('user', "select public.school_join_class($1,'12',true,true) as v", [created.inviteCode]), /consent required/, 'menos de 13 não existe');
  await fails(call('user', "select public.school_join_class('ZZZZZZZZ','18+',false,true) as v"), /invite not found/);
  await fails(call('second', "select public.school_join_class($1,'18+',false,true) as v", [created.inviteCode]), /teacher cannot join/);
  assert.equal(await call('user', "select public.school_join_class($1,'13-17',true,true) as v", [created.inviteCode.toLowerCase()]), classId, 'código sem diferença de maiúsculas');
  assert.equal(await call('admin', "select public.school_join_class($1,'18+',false,true) as v", [created.inviteCode]), classId);
  const mineTeacher = await call('second', 'select public.school_my_classes() as v'), mineStudent = await call('user', 'select public.school_my_classes() as v');
  assert.equal(mineTeacher[0].role, 'teacher'); assert.equal(mineTeacher[0].members, 2); assert.equal(mineStudent[0].role, 'student'); assert.equal(mineStudent[0].teacher, 'Prof. Fictícia');
  assert.ok(!('inviteCode' in mineStudent[0]), 'aluno não recebe o código'); assert.equal(await call('owner', 'select public.school_my_classes() as v').then(v => v.length), 0, 'quem não é da turma não a vê');
  await fails(call('owner', 'select public.school_class_detail($1) as v', [classId]), /not allowed/, 'detalhe só para a turma');
  for (const table of ['school_classes', 'school_class_members', 'school_class_books', 'school_championship_answers']) {
    await f.as('second'); await fails(db.query(`select * from public.${table}`), /permission denied/, 'tabela fechada: ' + table); await db.exec('reset role');
  }

  // Etapa 3 — livros: acervo, arquivo com declaração, Storage só da turma, ligação do aluno.
  await fails(call('user', "select public.school_add_book($1,'Dom Casmurro','Machado de Assis','acervo',null,false) as v", [classId]), /not allowed/, 'aluno não adiciona livro');
  const acervo = await call('second', "select public.school_add_book($1,'Dom Casmurro','Machado de Assis','acervo',null,false) as v", [classId]);
  assert.equal(acervo.uploadPath, null);
  await fails(call('second', "select public.school_add_book($1,'Apostila','Prof.','upload','pdf',false) as v", [classId]), /rights declaration required/, 'arquivo exige a declaração');
  const upload = await call('second', "select public.school_add_book($1,'Apostila','Prof.','upload','pdf',true) as v", [classId]);
  assert.match(upload.uploadPath, new RegExp(`^${classId}/[a-f0-9-]{36}\\.pdf$`));
  await f.as('user'); await fails(db.query("insert into storage.objects(bucket_id,name,metadata) values('aldus-school-files',$1,'{}')", [upload.uploadPath]), /row-level security/, 'aluno não envia arquivo'); await db.exec('reset role');
  await f.as('second'); await db.query("insert into storage.objects(bucket_id,name,metadata) values('aldus-school-files',$1,'{}')", [upload.uploadPath]); await db.exec('reset role');
  await f.as('user'); assert.equal((await db.query("select name from storage.objects where bucket_id='aldus-school-files'")).rows.length, 1, 'aluno da turma baixa'); await db.exec('reset role');
  await f.as('owner'); assert.equal((await db.query("select name from storage.objects where bucket_id='aldus-school-files'")).rows.length, 0, 'quem não é da turma não vê'); await db.exec('reset role');
  await f.as('second'); await fails(db.query("insert into storage.objects(bucket_id,name,metadata) values('aldus-school-files',$1,'{}')", [`${classId}/${'0'.repeat(8)}-0000-4000-8000-000000000000.pdf`]), /row-level security/, 'só o arquivo anunciado'); await db.exec('reset role');
  await call('user', "select public.school_link_book($1,'livro-da-ana') as v", [acervo.id]);
  await fails(call('second', "select public.school_link_book($1,'x') as v", [acervo.id]), /not allowed/, 'professor não liga livro de aluno');
  const detailStudent = await call('user', 'select public.school_class_detail($1) as v', [classId]);
  assert.equal(detailStudent.inviteCode, null); assert.equal(detailStudent.books.find(b => b.id === acervo.id).linkedBookId, 'livro-da-ana');

  // Etapa 4 — painel: posição, tempo e quantidade de grifos do livro ligado; sem ligação, null; nunca o trecho. A posição fica no item
  // `progress` do livro, como o leitor sincroniza (`payload.percentage`, de 0 a 1); o item `book` não guarda posição (auditoria 08/12/2026, M31).
  const t = Date.now();
  await db.query("insert into public.user_library_items(user_id,kind,id,book_id,payload) values($1,'book','livro-da-ana','livro-da-ana','{\"title\":\"Dom\"}'),($1,'progress','livro-da-ana','livro-da-ana','{\"id\":\"livro-da-ana\",\"bookId\":\"livro-da-ana\",\"currentChapterId\":\"c3\",\"cfiPosition\":null,\"percentage\":0.42,\"pageNumber\":12}'),($1,'highlight','g1','livro-da-ana','{\"quote\":\"SEGREDO DO TRECHO\",\"note\":\"NOTA SECRETA\"}'),($1,'highlight','g2','livro-da-ana','{\"quote\":\"x\"}'),($1,'highlight','g3','outro-livro','{\"quote\":\"y\"}')", [ids.user]);
  await db.query("insert into public.user_reading_sessions(user_id,id,book_id,format,started_at,ended_at,active_seconds) values($1,'s1','livro-da-ana','epub',$2,$3,600),($1,'s2','livro-da-ana','epub',$4,$5,300),($1,'s3','outro-livro','epub',$2,$3,500)", [ids.user, t, t + 700000, t + 800000, t + 1200000]);
  await fails(call('user', 'select public.school_class_report($1) as v', [classId]), /not allowed/, 'só o professor vê o painel');
  const report = await call('second', 'select public.school_class_report($1) as v', [classId]);
  const ana = report.find(r => r.name === 'Ana'), bia = report.find(r => r.name === '@bia_ficticia');
  const anaBook = ana.books.find(b => b.classBookId === acervo.id);
  assert.deepEqual([anaBook.linked, Number(anaBook.progress), anaBook.seconds, anaBook.highlights], [true, 0.42, 900, 2], 'só o livro ligado: posição, tempo e 2 grifos');
  assert.deepEqual(bia.books.map(b => [b.linked, b.progress, b.seconds, b.highlights]), [[false, null, null, null], [false, null, null, null]], 'sem ligação: nada inventado');
  const anaPosition = async () => (await call('second', 'select public.school_class_report($1) as v', [classId])).find(r => r.name === 'Ana').books.find(b => b.classBookId === acervo.id);
  const setPosition = (sql) => db.query(`update public.user_library_items set ${sql} where user_id=$1 and kind='progress' and id='livro-da-ana'`, [ids.user]);
  await setPosition('deleted_at=now()');
  assert.deepEqual(await anaPosition().then(b => [b.progress, b.seconds]), [null, 900], 'posição apagada: sem medida; o tempo continua');
  await setPosition(`deleted_at=null, payload=payload || '{"percentage":1.5}'`); assert.equal((await anaPosition()).progress, null, 'fora de 0 a 1: sem medida');
  await setPosition(`payload=payload || '{"percentage":0.42}'`); assert.equal(Number((await anaPosition()).progress), 0.42);
  assert.ok(!JSON.stringify(report).includes('SEGREDO') && !JSON.stringify(report).includes('NOTA SECRETA') && !JSON.stringify(report).includes('@'.repeat(2)), 'nunca o trecho nem a nota');
  assert.ok(!JSON.stringify(report).toLowerCase().includes('example.invalid'), 'nunca o e-mail');

  // Etapa 5 — decks de verdadeiro ou falso; resultados do aluno.
  const cards = [{ statement: 'Capitu tem olhos de ressaca.', isTrue: true, explanation: 'Capítulo XXXII.' }, { statement: 'Bentinho vira padre.', isTrue: false }, { statement: 'Escobar morre afogado.', isTrue: true }];
  await fails(call('second', "select public.school_add_deck($1,'Dom Casmurro',$2) as v", [classId, JSON.stringify([{ statement: 'x', isTrue: true }])]), /invalid cards/);
  const deck = await call('second', "select public.school_add_deck($1,'Dom Casmurro',$2) as v", [classId, JSON.stringify(cards)]);
  assert.equal((await call('user', 'select public.school_class_detail($1) as v', [classId])).decks[0].cards.length, 3, 'sem campeonato, o aluno estuda o deck');
  await fails(call('user', 'select public.school_submit_deck_result($1,4,3) as v', [deck]), /invalid result/);
  await call('user', 'select public.school_submit_deck_result($1,2,3) as v', [deck]); await call('user', 'select public.school_submit_deck_result($1,3,3) as v', [deck]);

  // Etapa 6 — campeonato por período: perguntas sem resposta certa, uma resposta por card, correção no servidor, ranking no fim.
  await fails(call('second', "select public.school_create_championship($1,'period',now() - interval '1 hour') as v", [deck]), /invalid championship/);
  const period = await call('second', "select public.school_create_championship($1,'period',now() + interval '1 hour') as v", [deck]);
  const hidden = await call('user', 'select public.school_class_detail($1) as v', [classId]); assert.equal(hidden.decks[0].cards, null, 'campeonato aberto: o aluno não vê as respostas');
  const open = await call('user', 'select public.school_championship_state($1) as v', [period]);
  assert.deepEqual(open.questions, cards.map(c => c.statement)); assert.ok(!JSON.stringify(open).includes('isTrue'), 'perguntas sem a resposta'); assert.equal(open.ranking, null, 'ranking só no fim');
  assert.equal((await call('user', 'select public.school_answer($1,0,true) as v', [period])).correct, true);
  await fails(call('user', 'select public.school_answer($1,0,false) as v', [period]), /already answered/, 'uma resposta por card');
  assert.equal((await call('user', 'select public.school_answer($1,1,true) as v', [period])).correct, false);
  assert.equal((await call('admin', 'select public.school_answer($1,0,true) as v', [period])).correct, true);
  await fails(call('second', 'select public.school_answer($1,2,true) as v', [period]), /not allowed/, 'professor não joga');
  assert.equal((await call('second', 'select public.school_championship_state($1) as v', [period])).ranking.length, 2, 'professor acompanha');
  await db.query("update public.school_championships set ends_at = now() - interval '1 second' where id=$1", [period]);
  await fails(call('user', 'select public.school_answer($1,2,true) as v', [period]), /closed/, 'prazo encerrado');
  const finished = await call('user', 'select public.school_championship_state($1) as v', [period]);
  assert.equal(finished.status, 'finished'); assert.equal(finished.ranking.find(r => r.mine).name, 'Ana', 'o aluno se acha no ranking');
  assert.deepEqual(finished.ranking.map(r => r.correct), [1, 1]);

  // Etapa 7 — ao vivo: só a pergunta da vez, só enquanto ela está aberta, o professor controla, desempate pelo tempo.
  const live = await call('second', "select public.school_create_championship($1,'live',null) as v", [deck]);
  await fails(call('user', 'select public.school_answer($1,0,true) as v', [live]), /not this question/, 'antes de começar');
  await fails(call('user', "select public.school_live_control($1,'start') as v", [live]), /not allowed/, 'aluno não controla');
  await call('second', "select public.school_live_control($1,'start') as v", [live]);
  const q0 = await call('user', 'select public.school_championship_state($1) as v', [live]); assert.deepEqual(q0.questions, [cards[0].statement]); assert.equal(q0.currentIndex, 0);
  await call('admin', 'select public.school_answer($1,0,true) as v', [live]); await call('user', 'select public.school_answer($1,0,true) as v', [live]);
  await fails(call('user', 'select public.school_answer($1,1,false) as v', [live]), /not this question/, 'não responde adiantado');
  await call('second', "select public.school_live_control($1,'next') as v", [live]);
  await call('user', 'select public.school_answer($1,1,false) as v', [live]); await call('admin', 'select public.school_answer($1,1,true) as v', [live]);
  await call('second', "select public.school_live_control($1,'next') as v", [live]); await call('second', "select public.school_live_control($1,'next') as v", [live]);
  const ended = await call('user', 'select public.school_championship_state($1) as v', [live]);
  assert.equal(ended.status, 'finished', 'passar da última pergunta encerra'); assert.deepEqual(ended.ranking.map(r => [r.name, r.correct]), [['Ana', 2], ['@bia_ficticia', 1]]);
  await fails(call('second', "select public.school_live_control($1,'next') as v", [live]), /invalid action/);

  // Painel com decks e campeonatos; sair apaga tudo da pessoa na turma; o professor deixa de ver.
  const full = await call('second', 'select public.school_class_report($1) as v', [classId]);
  const anaFull = full.find(r => r.name === 'Ana'); assert.deepEqual([anaFull.decks[0].best, anaFull.decks[0].total, anaFull.decks[0].attempts], [3, 3, 2]);
  assert.deepEqual(anaFull.championships.map(c => c.correct).sort(), [1, 2]);
  await call('user', 'select public.school_leave_class($1) as v', [classId]);
  const afterLeave = await call('second', 'select public.school_class_report($1) as v', [classId]); assert.equal(afterLeave.length, 1); assert.ok(!JSON.stringify(afterLeave).includes('Ana'));
  for (const table of ['school_member_books', 'school_deck_results', 'school_championship_answers'])
    assert.equal((await db.query(`select count(*)::int as n from public.${table} where user_id=$1`, [ids.user])).rows[0].n, 0, 'apagado ao sair: ' + table);
  // Aprovação retirada: o professor perde a turma (sem apagar nada).
  await db.query("update public.school_teachers set status='rejected' where user_id=$1", [ids.second]);
  await fails(call('second', 'select public.school_class_report($1) as v', [classId]), /not allowed/);
  await db.query("update public.school_teachers set status='approved' where user_id=$1", [ids.second]);
  // O app apaga o arquivo pela API do Storage (o Supabase recusa apagar direto na tabela) e depois chama a função: só o professor pode.
  await f.as('user'); await db.query("delete from storage.objects where bucket_id='aldus-school-files'"); await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int as n from storage.objects where bucket_id='aldus-school-files'")).rows[0].n, 1, 'quem não é o professor não apaga');
  await f.as('second'); await db.query("delete from storage.objects where bucket_id='aldus-school-files'"); await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int as n from storage.objects where bucket_id='aldus-school-files'")).rows[0].n, 0, 'o professor apaga o arquivo da turma');
  await call('second', 'select public.school_delete_class($1) as v', [classId]);
  assert.equal((await db.query('select count(*)::int as n from public.school_class_books')).rows[0].n, 0, 'excluir a turma apaga os livros');
  assert.doesNotMatch(fs.readFileSync('supabase/migrations/20261203190000_school_classes.sql', 'utf8'), /delete from storage\.objects/, 'o banco nunca apaga direto no Storage');
  await db.close();
  console.log('PASS school classes (servidor): só professor aprovado cria; convite, 13+ e consentimento; tabelas fechadas; livros do acervo e arquivo com declaração, Storage só da turma; painel com posição, tempo e quantidade de grifos, nunca trecho, nota ou e-mail; decks V/F; período e ao vivo corrigidos no servidor, respostas escondidas, ranking; sair apaga tudo da pessoa. PGlite local.');
})().catch(error => { console.error(error); process.exitCode = 1; });
