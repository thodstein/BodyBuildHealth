-- bootstrap.sql — минимальная схема облачной синхронизации с нуля.
--
-- Зачем: в новом/восстановленном проекте Supabase таблиц ещё нет, и приложение
-- получает `PGRST205 Could not find the table 'public.user_kv'`. Выполните этот
-- файл целиком в Supabase → SQL Editor → Run. Он идемпотентен (if not exists /
-- drop policy if exists), повторный запуск безопасен.
--
-- Доступа к данным вне вашего токена нет: RLS сверяет строку `id` с заголовком
-- `x-user-token`, который клиент выводит из Telegram-аккаунта или id устройства.
-- Подробности: supabase/migrations/20260818_user_kv.sql и 20260912_link_codes.sql.

-- ─── user_kv: key-value хранилище localStorage (ключи he_*) ───────────────────
create table if not exists user_kv (
  id text not null,                -- sync-токен пользователя (tk_<sha256>)
  key text not null,               -- localStorage-ключ (he_*)
  chunk_index integer not null default 0,
  chunk_count integer not null default 1,
  value text not null,             -- содержимое чанка (~100k символов)
  updated_at timestamptz not null default now(),
  primary key (id, key, chunk_index)
);

create index if not exists idx_user_kv_id_key on user_kv (id, key);

alter table user_kv enable row level security;

drop policy if exists "kv_self_all" on user_kv;
create policy "kv_self_all" on user_kv for all
  using (id = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', ''))
  with check (id = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', ''));

grant select, insert, update, delete on table user_kv to anon, authenticated;

-- ─── link_codes: одноразовые коды привязки АПК к Telegram ────────────────────
create table if not exists link_codes (
  code text primary key,              -- '482-913', нормализованный формат
  tg_token text not null,             -- tk_<sha256(...)> владельца
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used boolean not null default false
);

create index if not exists idx_link_codes_expires on link_codes (expires_at);

alter table link_codes enable row level security;

drop policy if exists "link_insert_owner" on link_codes;
create policy "link_insert_owner" on link_codes for insert
  with check (
    tg_token = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '')
  );

-- Безопасность: прямые SELECT/UPDATE/DELETE для anon закрыты (иначе можно
-- перечислить все живые коды и забрать tg_token). Погашение/отзыв — через RPC.
drop policy if exists "link_select_by_code" on link_codes;
drop policy if exists "link_consume_by_code" on link_codes;
drop policy if exists "link_delete_by_code" on link_codes;

revoke select, update, delete on table link_codes from anon, authenticated;
grant insert on table link_codes to anon, authenticated;

create or replace function public.claim_link_code(p_code text)
returns table (tg_token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tg text;
  v_exp timestamptz;
begin
  if p_code is null or p_code !~ '^\d{3}-\d{3}$' then
    return;
  end if;

  select lc.tg_token, lc.expires_at
    into v_tg, v_exp
  from link_codes lc
  where lc.code = p_code
    and lc.used = false
    and lc.expires_at > now()
  for update;

  if not found then
    return;
  end if;

  if v_tg is null or left(v_tg, 3) <> 'tk_' then
    return;
  end if;

  delete from link_codes lc where lc.code = p_code;

  return query select v_tg, v_exp;
end;
$$;

revoke all on function public.claim_link_code(text) from public;
grant execute on function public.claim_link_code(text) to anon, authenticated;

create or replace function public.revoke_link_code(p_code text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tg text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_count integer := 0;
begin
  if p_code is null or v_tg = '' then
    return 0;
  end if;

  delete from link_codes lc
  where lc.code = p_code
    and lc.tg_token = v_tg
    and lc.used = false
    and lc.expires_at > now();

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.revoke_link_code(text) from public;
grant execute on function public.revoke_link_code(text) to anon, authenticated;

create or replace function public.purge_expired_link_codes()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  delete from link_codes lc where lc.expires_at <= now() or lc.used = true;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.purge_expired_link_codes() from public;

-- user_kv delta-sync (миграция 20261220_user_kv_delta_sync.sql): дешёвая проверка
-- версии + манифест отпечатков ключей, чтобы клиент не качал весь блоб каждые 30 с.
create or replace function public.user_kv_sync(p_token text, p_known_version text default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with per_key as (
    select
      kv.key,
      -- floor: те же миллисекунды, что Date.parse() на клиенте (микросекунды отбрасываются)
      floor(extract(epoch from max(kv.updated_at)) * 1000)::bigint as updated_ms,
      -- как keyFingerprint в cloud-kv: при отсутствии чанка 0 запасное значение — число строк
      coalesce(max(kv.chunk_count) filter (where kv.chunk_index = 0), count(*)::integer)::integer as chunk_count,
      count(*)::integer as chunks
    from public.user_kv kv
    where kv.id = p_token
    group by kv.key
  ),
  manifest as (
    select
      coalesce(
        jsonb_object_agg(
          key,
          updated_ms::text || ':' || chunk_count::text || ':' || chunks::text
        ),
        '{}'::jsonb
      ) as keys_json,
      md5(
        coalesce(
          string_agg(
            key || '|' || updated_ms::text || '|' || chunk_count::text || '|' || chunks::text,
            ','
            order by key
          ),
          ''
        )
      ) as version
    from per_key
  )
  select case
    when p_known_version is not distinct from manifest.version
      then jsonb_build_object('same', true, 'version', manifest.version)
    else jsonb_build_object('same', false, 'version', manifest.version, 'manifest', manifest.keys_json)
  end
  from manifest;
$$;

revoke all on function public.user_kv_sync(text, text) from public;
grant execute on function public.user_kv_sync(text, text) to anon, authenticated;
