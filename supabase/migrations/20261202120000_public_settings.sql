-- Configurações do painel que passam a valer no app (pedido e autorização do dono, 02/12/2026): aviso de manutenção,
-- versão mínima (só um aviso, não bloqueia), aviso de política e Comunidade ligada/desligada.
-- A função nova só lê essas quatro configurações; não lê nem grava dado de ninguém. As demais seguem sem efeito no app.

-- Mesmas regras de antes, mais o formato da versão mínima: vazia ou o número do APK (o "21" do v21), o mesmo que o Android informa.
-- O texto da versão ("1.0.0-beta.2") não muda entre os APKs, então não serve para comparar.
create or replace function aldus_admin_private.validate_setting(p_key text,p_value jsonb) returns void
language plpgsql set search_path='' as $$ begin
 if not exists(select 1 from public.aldus_system_settings where key=p_key) then raise exception 'setting not allowed' using errcode='22023'; end if;
 if p_key like 'features.%' then
  if jsonb_typeof(p_value)<>'boolean' then raise exception 'boolean setting required' using errcode='22023'; end if;
 elsif jsonb_typeof(p_value)<>'string' or length(p_value#>>'{}')>2000 then raise exception 'text setting required' using errcode='22023';
 end if;
 if p_key='app.public_name' and length(trim(p_value#>>'{}')) not between 1 and 80 then raise exception 'invalid app name' using errcode='22023'; end if;
 if p_key='app.institutional_url' and (p_value#>>'{}')<>'' and (p_value#>>'{}') !~ '^https://[^[:space:]]+$' then raise exception 'HTTPS URL required' using errcode='22023'; end if;
 if p_key='operation.supported_version' and (p_value#>>'{}')<>'' and (p_value#>>'{}') !~ '^[1-9][0-9]{0,5}$' then raise exception 'APK number like 22 required' using errcode='22023'; end if;
end $$;
revoke all on function aldus_admin_private.validate_setting(text,jsonb) from public,anon,authenticated;

-- Leitura pública e só destas quatro chaves: o aviso de manutenção também precisa chegar a quem está sem conta ou com a conta pausada.
create function public.aldus_public_settings() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'maintenanceNotice',(select value from public.aldus_system_settings where key='operation.maintenance_notice'),
  'supportedVersion',(select value from public.aldus_system_settings where key='operation.supported_version'),
  'policyNotice',(select value from public.aldus_system_settings where key='app.policy_notice'),
  'communityEnabled',(select value from public.aldus_system_settings where key='features.community_enabled'))
$$;
revoke all on function public.aldus_public_settings() from public;
grant execute on function public.aldus_public_settings() to anon,authenticated;

-- O painel deixa de dizer "depende de publicação" para as quatro que agora valem.
update public.aldus_system_settings set requires_deploy=false
 where key in ('operation.maintenance_notice','operation.supported_version','app.policy_notice','features.community_enabled');

notify pgrst,'reload schema';
