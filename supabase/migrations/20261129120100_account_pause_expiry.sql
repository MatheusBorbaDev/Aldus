-- Fim automático das pausas com prazo (29/11/2026). A própria pessoa também libera a conta vencida ao abrir o app; o agendador
-- mantém o painel e a Comunidade corretos mesmo que ela não abra. Requer 20261129120000_account_moderation.sql e pg_cron
-- (já usado por 20261125120100_vestibular_watch.sql). Local até o dono autorizar.
begin;
create extension if not exists pg_cron;
select cron.schedule('aldus-account-pause-expiry', '*/10 * * * *', 'select aldus_admin_private.release_expired_pauses()');
commit;
