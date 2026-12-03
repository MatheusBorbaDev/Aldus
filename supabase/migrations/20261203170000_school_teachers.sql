-- Módulo Escolas, etapa 1 (03/12/2026; plano em docs/context/community-estudo.md §13.6, decisões do dono): pedido para ser professor e
-- APLICADA em 03/12/2026 (ledger 20261203164635).
-- aprovação pelo dono no Admin; na aprovação, o dono decide também se a escola é pública e ganha o plano grátis. Só o próprio pedido é
-- visível para quem pediu; o Admin vê a lista com a permissão de usuários. Toda decisão fica na auditoria.

create table public.school_teachers (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 full_name text not null check (char_length(btrim(full_name)) between 3 and 120),
 school_name text not null check (char_length(btrim(school_name)) between 3 and 160),
 network text not null check (network in ('public', 'private')),
 city text not null check (char_length(btrim(city)) between 2 and 80),
 state text not null check (state ~ '^[A-Z]{2}$'),
 message text not null default '' check (char_length(message) <= 600),
 status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
 public_plan boolean not null default false,
 requested_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid,
 revision bigint not null default 1,
 check (public_plan = false or (status = 'approved' and network = 'public'))
);
alter table public.school_teachers enable row level security;
revoke all on public.school_teachers from public, anon, authenticated;

create function public.school_teacher_json(t public.school_teachers) returns jsonb language sql stable set search_path = '' as $$
 select jsonb_build_object('fullName', t.full_name, 'schoolName', t.school_name, 'network', t.network, 'city', t.city, 'state', t.state,
  'message', t.message, 'status', t.status, 'publicPlan', t.public_plan, 'requestedAt', t.requested_at, 'decidedAt', t.decided_at, 'revision', t.revision)
$$;
revoke all on function public.school_teacher_json(public.school_teachers) from public, anon, authenticated;

-- Pedido (ou novo pedido depois de recusado). Professor já aprovado não muda os dados por aqui.
create function public.school_request_teacher(p_full_name text, p_school_name text, p_network text, p_city text, p_state text, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); current public.school_teachers;
begin
 if not public.library_account_active() then raise exception 'active account required' using errcode = '42501'; end if;
 select * into current from public.school_teachers where user_id = actor for update;
 if found and current.status = 'approved' then raise exception 'already approved' using errcode = '22023'; end if;
 insert into public.school_teachers (user_id, full_name, school_name, network, city, state, message)
 values (actor, btrim(p_full_name), btrim(p_school_name), p_network, btrim(p_city), upper(btrim(p_state)), btrim(coalesce(p_message, '')))
 on conflict (user_id) do update set full_name = excluded.full_name, school_name = excluded.school_name, network = excluded.network,
  city = excluded.city, state = excluded.state, message = excluded.message, status = 'pending', public_plan = false,
  requested_at = now(), decided_at = null, decided_by = null, revision = school_teachers.revision + 1
 returning * into current;
 return public.school_teacher_json(current);
end $$;

create function public.school_my_teacher() returns jsonb language sql stable security definer set search_path = '' as $$
 select public.school_teacher_json(t) from public.school_teachers t where t.user_id = auth.uid()
$$;

-- Admin: lista com o @ da conta (para conferir), nunca e-mail nem outros dados.
create function public.school_admin_teachers(p_status text default 'pending') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
 perform aldus_admin_private.require_permission('users.read');
 if p_status is null or p_status not in ('pending', 'approved', 'rejected', 'all') then raise exception 'invalid status' using errcode = '22023'; end if;
 return coalesce((select jsonb_agg(public.school_teacher_json(t) || jsonb_build_object('userId', t.user_id, 'username', p.username) order by t.requested_at)
  from public.school_teachers t join public.profiles p on p.id = t.user_id where p_status = 'all' or t.status = p_status), '[]'::jsonb);
end $$;

-- Decisão do dono: aprovar (com ou sem o plano grátis de escola pública), recusar ou retirar a aprovação. Revisão conferida e auditoria.
create function public.school_admin_decide(p_request_id uuid, p_user uuid, p_expected_revision bigint, p_decision text, p_public_plan boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare current public.school_teachers; reason text := btrim(coalesce(p_reason, ''));
begin
 perform aldus_admin_private.require_permission('users.write');
 if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
 if p_request_id is null or p_user is null or p_expected_revision is null or p_decision is null or p_decision not in ('approve', 'reject', 'revoke')
  or p_public_plan is null or char_length(reason) not between 8 and 500 then raise exception 'invalid command' using errcode = '22023'; end if;
 -- Pedido repetido (mesmo identificador): devolve o resultado já gravado, sem decidir de novo.
 if exists (select 1 from public.aldus_admin_audit where actor = auth.uid() and request_id = p_request_id and resource = 'school_teacher' and outcome = 'success') then
  select * into current from public.school_teachers where user_id = p_user;
  return jsonb_build_object('ok', true, 'revision', current.revision, 'replayed', true);
 end if;
 select * into current from public.school_teachers where user_id = p_user for update;
 if not found then raise exception 'not found' using errcode = '22023'; end if;
 if current.revision <> p_expected_revision then return jsonb_build_object('ok', false, 'code', 'conflict', 'revision', current.revision); end if;
 if p_decision = 'approve' and p_public_plan and current.network <> 'public' then raise exception 'public plan needs a public school' using errcode = '22023'; end if;
 if p_decision = 'revoke' and current.status <> 'approved' then raise exception 'not approved' using errcode = '22023'; end if;
 update public.school_teachers set status = case p_decision when 'approve' then 'approved' else 'rejected' end,
  public_plan = (p_decision = 'approve' and p_public_plan), decided_at = now(), decided_by = auth.uid(), revision = revision + 1
 where user_id = p_user returning * into current;
 insert into public.aldus_admin_audit (actor, resource, action, outcome, reason, changes, request_id)
 values (auth.uid(), 'school_teacher', p_decision, 'success', reason,
  jsonb_build_object('user', p_user, 'status', current.status, 'publicPlan', current.public_plan, 'revision', current.revision), p_request_id);
 return jsonb_build_object('ok', true, 'revision', current.revision);
end $$;

revoke all on function public.school_request_teacher(text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.school_my_teacher() from public, anon, authenticated;
revoke all on function public.school_admin_teachers(text) from public, anon, authenticated;
revoke all on function public.school_admin_decide(uuid, uuid, bigint, text, boolean, text) from public, anon, authenticated;
grant execute on function public.school_request_teacher(text, text, text, text, text, text) to authenticated;
grant execute on function public.school_my_teacher() to authenticated;
grant execute on function public.school_admin_teachers(text) to authenticated;
grant execute on function public.school_admin_decide(uuid, uuid, bigint, text, boolean, text) to authenticated;

notify pgrst, 'reload schema';
