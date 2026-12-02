-- 02/12/2026, pedido do dono: "tira por enquanto, mais pra frente vemos".
-- O código do autenticador (TOTP) deixa de ser exigido nas alterações do Admin.
-- Continua igual em toda chamada: conta ativa, e-mail confirmado, sessão válida, membro ativo do Admin
-- e a permissão da ação (aldus_admin_private.allowed / require_permission), além da auditoria e dos limites.
-- Para voltar a exigir o código, recrie esta função com o corpo de 20261015194604_aldus_admin.sql.
create or replace function aldus_admin_private.recent_mfa() returns boolean
language sql stable security definer set search_path='' as $$
 select true;
$$;
