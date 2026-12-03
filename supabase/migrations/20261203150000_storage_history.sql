-- Histórico do armazenamento no painel (03/12/2026, pedido do dono: "Painel Admin" entre as pendências).
-- APLICADA em 03/12/2026 (ledger 20261203160946).
-- Não existe histórico antes desta data e nada é estimado: a cada consulta do painel, o servidor guarda o retrato do dia (o mesmo número
-- que o painel já mostra, de aldus_admin_private.usage) e devolve os dias medidos. Dia em que ninguém abriu o painel fica sem medida.
-- Só agregados: nenhum caminho, nome de arquivo, livro ou conta.

create table public.aldus_storage_daily (
 day date primary key,
 storage_bytes bigint check (storage_bytes is null or storage_bytes >= 0),
 objects integer not null check (objects >= 0),
 unknown_size_objects integer not null check (unknown_size_objects >= 0),
 books integer not null check (books >= 0),
 recorded_at timestamptz not null default now()
);
alter table public.aldus_storage_daily enable row level security;
revoke all on public.aldus_storage_daily from public, anon, authenticated;

create function public.aldus_admin_storage_history(p_days integer default 90) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u jsonb; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
 perform aldus_admin_private.require_permission('metrics.read');
 if p_days is null or p_days < 1 or p_days > 366 then raise exception 'invalid days' using errcode = '22023'; end if;
 u := aldus_admin_private.usage();
 -- Vale a última consulta do dia: o retrato mais recente daquela data.
 insert into public.aldus_storage_daily (day, storage_bytes, objects, unknown_size_objects, books)
 values (today, (u->>'storageBytes')::bigint, (u->>'objects')::integer, (u->>'unknownSizeObjects')::integer, (u->>'books')::integer)
 on conflict (day) do update set storage_bytes = excluded.storage_bytes, objects = excluded.objects,
  unknown_size_objects = excluded.unknown_size_objects, books = excluded.books, recorded_at = now();
 return jsonb_build_object('version', 1, 'today', today, 'firstDay', (select min(day) from public.aldus_storage_daily),
  'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'storageBytes', storage_bytes, 'objects', objects, 'books', books) order by day), '[]'::jsonb)
           from public.aldus_storage_daily where day > today - p_days));
end $$;
revoke all on function public.aldus_admin_storage_history(integer) from public, anon, authenticated;
grant execute on function public.aldus_admin_storage_history(integer) to authenticated;

notify pgrst, 'reload schema';
