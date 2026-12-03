-- Apoio, selo de apoiador e botão "Comprar" (decisões e autorização do dono, 03/12/2026: C1, D1 e o card de 03/12).
-- APLICADA em 03/12/2026 (ledger 20261203131625).
-- Duas configurações novas no painel, que valem no app sem publicar: o link do apoio (o botão só aparece com ele preenchido) e o código
-- de afiliado da Amazon (vazio: o "Comprar" abre a busca sem código). E uma função só de leitura para o selo: diz se uma pessoa com
-- perfil visível na Comunidade tem o plano Pro ativo (dado pelo Admin). Nenhuma tabela nova; nada de ninguém é gravado.

insert into public.aldus_system_settings(key,value,requires_deploy) values
 ('app.support_url','""',false),
 ('commerce.amazon_affiliate_tag','""',false)
on conflict (key) do nothing;
insert into public.aldus_setting_history(key,value,revision)
 select key,value,revision from public.aldus_system_settings where key in ('app.support_url','commerce.amazon_affiliate_tag')
 and not exists(select 1 from public.aldus_setting_history h where h.key=aldus_system_settings.key);

-- Mesmas regras de antes, mais: link do apoio só HTTPS (ou vazio) e código de afiliado só letras, números e hífen (ou vazio).
create or replace function aldus_admin_private.validate_setting(p_key text,p_value jsonb) returns void
language plpgsql set search_path='' as $$ begin
 if not exists(select 1 from public.aldus_system_settings where key=p_key) then raise exception 'setting not allowed' using errcode='22023'; end if;
 if p_key like 'features.%' then
  if jsonb_typeof(p_value)<>'boolean' then raise exception 'boolean setting required' using errcode='22023'; end if;
 elsif jsonb_typeof(p_value)<>'string' or length(p_value#>>'{}')>2000 then raise exception 'text setting required' using errcode='22023';
 end if;
 if p_key='app.public_name' and length(trim(p_value#>>'{}')) not between 1 and 80 then raise exception 'invalid app name' using errcode='22023'; end if;
 if p_key in ('app.institutional_url','app.support_url') and (p_value#>>'{}')<>'' and (p_value#>>'{}') !~ '^https://[^[:space:]]+$' then raise exception 'HTTPS URL required' using errcode='22023'; end if;
 if p_key='operation.supported_version' and (p_value#>>'{}')<>'' and (p_value#>>'{}') !~ '^[1-9][0-9]{0,5}$' then raise exception 'APK number like 22 required' using errcode='22023'; end if;
 if p_key='commerce.amazon_affiliate_tag' and (p_value#>>'{}')<>'' and (p_value#>>'{}') !~ '^[A-Za-z0-9][A-Za-z0-9-]{0,39}$' then raise exception 'affiliate tag like aldus-20 required' using errcode='22023'; end if;
end $$;
revoke all on function aldus_admin_private.validate_setting(text,jsonb) from public,anon,authenticated;

-- Leitura pública: as quatro de antes e as duas novas.
create or replace function public.aldus_public_settings() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'maintenanceNotice',(select value from public.aldus_system_settings where key='operation.maintenance_notice'),
  'supportedVersion',(select value from public.aldus_system_settings where key='operation.supported_version'),
  'policyNotice',(select value from public.aldus_system_settings where key='app.policy_notice'),
  'communityEnabled',(select value from public.aldus_system_settings where key='features.community_enabled'),
  'supportUrl',(select value from public.aldus_system_settings where key='app.support_url'),
  'amazonAffiliateTag',(select value from public.aldus_system_settings where key='commerce.amazon_affiliate_tag'))
$$;
revoke all on function public.aldus_public_settings() from public;
grant execute on function public.aldus_public_settings() to anon,authenticated;

-- Selo de apoiador: só para perfis que a pessoa deixou visíveis (ou para ela mesma), e só o sim/não, nunca o plano em si.
create function public.community_is_supporter(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.saas_account_subscriptions s
  where s.user_id=p_user and s.plan_id='pro' and s.status in ('active','trialing') and (s.ends_at is null or s.ends_at>now()))
 and (p_user=auth.uid() or exists(select 1 from public.community_profiles p where p.user_id=p_user and p.privacy<>'PRIVATE'))
$$;
revoke all on function public.community_is_supporter(uuid) from public;
grant execute on function public.community_is_supporter(uuid) to anon,authenticated;

notify pgrst,'reload schema';
