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

-- ARM club server P2-2/P2-5 (миграция 20261228_arm_club_server.sql): членство в
-- клубе, одноразовые приглашения, роли и оценки программ. Additive; личность
-- вызывающего — только из заголовка x-user-token, member_token других участников
-- не возвращается.

create table if not exists public.arm_club_members (
  member_id uuid primary key default gen_random_uuid(),
  club_id text not null check (length(club_id) between 4 and 40 and club_id ~ '^[A-Za-z0-9_-]+$'),
  member_token text not null check (member_token ~ '^tk_[0-9a-f]{32,64}$'),
  role text not null check (role in ('owner', 'coach', 'athlete', 'viewer')),
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (club_id, member_token)
);

create index if not exists idx_arm_club_members_token on public.arm_club_members (member_token);

-- В клубе ровно один owner (защита от гонки arm_club_create с разными токенами).
create unique index if not exists idx_arm_club_members_one_owner
  on public.arm_club_members (club_id)
  where role = 'owner';

create table if not exists public.arm_club_invites (
  code text primary key check (code ~ '^[A-Za-z0-9_-]{8,64}$'),
  club_id text not null check (length(club_id) between 4 and 40 and club_id ~ '^[A-Za-z0-9_-]+$'),
  role text not null check (role in ('coach', 'athlete', 'viewer')),
  created_by_token text not null check (created_by_token ~ '^tk_[0-9a-f]{32,64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by_token text check (used_by_token is null or used_by_token ~ '^tk_[0-9a-f]{32,64}$'),
  check (expires_at > created_at)
);

create index if not exists idx_arm_club_invites_club on public.arm_club_invites (club_id);

create table if not exists public.arm_program_ratings (
  program_id text not null check (length(program_id) between 1 and 80 and program_id ~ '^[a-z0-9_]+$'),
  rater_token text not null check (rater_token ~ '^tk_[0-9a-f]{32,64}$'),
  stars smallint not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (program_id, rater_token)
);

create index if not exists idx_arm_program_ratings_program on public.arm_program_ratings (program_id);

-- Запрет prototype-опасных id (идемпотентно: на существующей таблице пересоздаём check).
alter table public.arm_program_ratings drop constraint if exists arm_program_ratings_program_id_check;
alter table public.arm_program_ratings
  add constraint arm_program_ratings_program_id_check
  check (
    length(program_id) between 1 and 80
    and program_id ~ '^[a-z0-9_]+$'
    and program_id not in ('__proto__', 'constructor', 'prototype')
  );

alter table public.arm_club_members enable row level security;
alter table public.arm_club_invites enable row level security;
alter table public.arm_program_ratings enable row level security;

-- Снимаем дефолтные гранты Supabase: в schema public роли anon/authenticated
-- по умолчанию получают полный доступ к таблицам. Прямой записи нет ни у кого,
-- кроме владельца таблиц и security definer функций.
revoke all on table public.arm_club_members from anon, authenticated, public;
revoke all on table public.arm_club_invites from anon, authenticated, public;
revoke all on table public.arm_program_ratings from anon, authenticated, public;

-- Участник может напрямую прочитать ТОЛЬКО свои строки членства (self-select ниже).
grant select on table public.arm_club_members to anon, authenticated;

-- Инвайты и оценки: грантов нет и политик нет — прямое чтение/запись невозможны,
-- доступ только через security definer RPC.

drop policy if exists "arm_club_members_self_read" on public.arm_club_members;
create policy "arm_club_members_self_read" on public.arm_club_members
  for select
  to anon, authenticated
  using (member_token = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', ''));

-- Создать клуб: вызывающий (x-user-token) становится owner. Клуб уникален по
-- club_id: любая существующая строка членства запрещает повторное создание.
create or replace function public.arm_club_create(p_club_id text, p_display_name text default '')
returns table (club_id text, member_id uuid, role text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_member_id uuid;
  v_display_name text;
  v_role text := 'owner';
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_club_id is null
     or length(p_club_id) not between 4 and 40
     or p_club_id !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'invalid club id';
  end if;
  if exists (
    select 1 from public.arm_club_members m where m.club_id = p_club_id
  ) then
    raise exception 'club already exists';
  end if;

  v_display_name := left(coalesce(p_display_name, ''), 80);

  begin
    insert into public.arm_club_members as m (club_id, member_token, role, display_name)
    values (p_club_id, v_token, v_role, v_display_name)
    returning m.member_id into v_member_id;
  exception when unique_violation then
    -- Гонка двух create (в т.ч. частичный unique-индекс одного owner на клуб).
    raise exception 'club already exists';
  end;

  return query select p_club_id, v_member_id, v_role;
end;
$$;

revoke all on function public.arm_club_create(text, text) from public;
grant execute on function public.arm_club_create(text, text) to anon, authenticated;

-- Активация одноразового инвайта: личность вызывающего — только из x-user-token,
-- валидация кода, срока и одноразовости, upsert участника, пометка инвайта
-- использованным. Возвращает club_id, member_id, role, display_name (без токена).
-- Роль owner инвайтом не переписывается.
create or replace function public.arm_club_accept_invite(p_code text)
returns table (club_id text, member_id uuid, role text, display_name text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_invite public.arm_club_invites%rowtype;
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_code text := upper(trim(coalesce(p_code, '')));
  v_member_id uuid;
  v_member_role text;
  v_member_name text;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if v_code !~ '^[A-Z0-9_-]{8,64}$' then
    raise exception 'invalid invite code';
  end if;

  select i.* into v_invite
  from public.arm_club_invites i
  where i.code = v_code
  for update;
  if not found then
    raise exception 'invite is invalid or expired';
  end if;
  if v_invite.used_by_token is not null or v_invite.expires_at <= now() then
    raise exception 'invite is invalid or expired';
  end if;

  -- Роль owner нельзя переписать принятием инвайта.
  if exists (
    select 1 from public.arm_club_members m
    where m.club_id = v_invite.club_id
      and m.member_token = v_token
      and m.role = 'owner'
  ) then
    raise exception 'owner role cannot be changed by invite';
  end if;

  insert into public.arm_club_members as m (club_id, member_token, role)
  values (v_invite.club_id, v_token, v_invite.role)
  on conflict (club_id, member_token) do update set role = excluded.role, updated_at = now()
  returning m.member_id, m.role, m.display_name
    into v_member_id, v_member_role, v_member_name;

  -- Одноразовость: строка инвайта уже под for update, повторная пометка невозможна.
  update public.arm_club_invites as i
     set used_by_token = v_token
   where i.code = v_code and i.used_by_token is null;
  if not found then
    raise exception 'invite is invalid or expired';
  end if;

  return query select v_invite.club_id, v_member_id, v_member_role, v_member_name;
end;
$$;

revoke all on function public.arm_club_accept_invite(text) from public;
grant execute on function public.arm_club_accept_invite(text) to anon, authenticated;

-- Список участников клубов, где вызывающий (x-user-token) сам является участником.
-- Для чужого/невалидного токена возвращает 0 строк. member_token НЕ возвращается:
-- токен участника — bearer для user_kv и не должен быть виден другим участникам.
-- Колонки квалифицированы алиасами, чтобы выходные параметры returns table не
-- давали ambiguous column reference.
create or replace function public.arm_club_members_list()
returns table (
  club_id text,
  member_id uuid,
  role text,
  display_name text,
  joined_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    return;
  end if;
  return query
    select m.club_id,
           m.member_id,
           m.role,
           m.display_name,
           m.joined_at
    from public.arm_club_members m
    where m.club_id in (
      select mine.club_id
      from public.arm_club_members mine
      where mine.member_token = v_token
    )
    order by m.club_id, m.joined_at, m.display_name;
end;
$$;

revoke all on function public.arm_club_members_list() from public;
grant execute on function public.arm_club_members_list() to anon, authenticated;

-- Создать одноразовый инвайт: owner может пригласить coach/athlete/viewer,
-- coach — только athlete/viewer. Код 12 hex-символов, TTL 1..168 часов.
create or replace function public.arm_club_invite_create(p_club_id text, p_role text, p_ttl_hours integer default 24)
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_caller_role text;
  v_code text;
  v_expires_at timestamptz;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_role is null or p_role not in ('coach', 'athlete', 'viewer') then
    raise exception 'invalid role';
  end if;
  if p_ttl_hours is null or p_ttl_hours < 1 or p_ttl_hours > 168 then
    raise exception 'invalid ttl';
  end if;

  select m.role into v_caller_role
  from public.arm_club_members m
  where m.club_id = p_club_id
    and m.member_token = v_token;

  if v_caller_role is null or v_caller_role not in ('owner', 'coach') then
    raise exception 'forbidden';
  end if;
  if v_caller_role = 'coach' and p_role = 'coach' then
    raise exception 'forbidden';
  end if;

  v_code := upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 12));
  v_expires_at := now() + make_interval(hours => p_ttl_hours);

  insert into public.arm_club_invites as i (code, club_id, role, created_by_token, expires_at)
  values (v_code, p_club_id, p_role, v_token, v_expires_at);

  return query select v_code, v_expires_at;
end;
$$;

revoke all on function public.arm_club_invite_create(text, text, integer) from public;
grant execute on function public.arm_club_invite_create(text, text, integer) to anon, authenticated;

-- Отозвать инвайт: создатель инвайта или owner клуба.
create or replace function public.arm_club_invite_revoke(p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;

  delete from public.arm_club_invites i
  where i.code = p_code
    and (
      i.created_by_token = v_token
      or exists (
        select 1
        from public.arm_club_members m
        where m.club_id = i.club_id
          and m.member_token = v_token
          and m.role = 'owner'
      )
    );

  return found;
end;
$$;

revoke all on function public.arm_club_invite_revoke(text) from public;
grant execute on function public.arm_club_invite_revoke(text) to anon, authenticated;

-- Сменить роль участника: только owner клуба; роль owner не меняется.
create or replace function public.arm_club_member_set_role(p_member_id uuid, p_role text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_club_id text;
  v_target_role text;
  v_caller_role text;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_role is null or p_role not in ('coach', 'athlete', 'viewer') then
    raise exception 'invalid role';
  end if;

  select m.club_id, m.role
    into v_club_id, v_target_role
  from public.arm_club_members m
  where m.member_id = p_member_id;
  if not found then
    raise exception 'forbidden';
  end if;

  select m.role into v_caller_role
  from public.arm_club_members m
  where m.club_id = v_club_id
    and m.member_token = v_token;

  if v_caller_role is distinct from 'owner' then
    raise exception 'forbidden';
  end if;
  if v_target_role = 'owner' then
    raise exception 'owner role cannot be changed';
  end if;

  update public.arm_club_members m
     set role = p_role,
         updated_at = now()
   where m.member_id = p_member_id;

  return found;
end;
$$;

revoke all on function public.arm_club_member_set_role(uuid, text) from public;
grant execute on function public.arm_club_member_set_role(uuid, text) to anon, authenticated;

-- Удалить участника: owner может удалить coach/athlete/viewer, coach — только
-- athlete/viewer; owner и сам coach не удаляются.
create or replace function public.arm_club_member_remove(p_member_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_club_id text;
  v_target_role text;
  v_target_token text;
  v_caller_role text;
  v_removed boolean := false;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;

  select m.club_id, m.role, m.member_token
    into v_club_id, v_target_role, v_target_token
  from public.arm_club_members m
  where m.member_id = p_member_id;
  if not found then
    raise exception 'forbidden';
  end if;

  select m.role into v_caller_role
  from public.arm_club_members m
  where m.club_id = v_club_id
    and m.member_token = v_token;

  if v_caller_role is null or v_caller_role not in ('owner', 'coach') then
    raise exception 'forbidden';
  end if;
  if v_target_role = 'owner' then
    raise exception 'forbidden';
  end if;
  if v_caller_role = 'coach' and v_target_role = 'coach' then
    raise exception 'forbidden';
  end if;

  delete from public.arm_club_members m
  where m.member_id = p_member_id;
  v_removed := found;

  -- Удалённый участник не должен оставлять «висящие» активные инвайты своего токена в клубе.
  delete from public.arm_club_invites i
  where i.club_id = v_club_id
    and i.created_by_token = v_target_token
    and i.used_by_token is null;

  return v_removed;
end;
$$;

revoke all on function public.arm_club_member_remove(uuid) from public;
grant execute on function public.arm_club_member_remove(uuid) to anon, authenticated;

-- Выйти из всех клубов, где вызывающий не owner; возвращает число удалённых строк.
create or replace function public.arm_club_leave()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_count integer := 0;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;

  -- Сначала гасим активные инвайты токена в клубах, откуда он выходит (не owner).
  delete from public.arm_club_invites i
  where i.created_by_token = v_token
    and i.used_by_token is null
    and exists (
      select 1 from public.arm_club_members m
      where m.club_id = i.club_id
        and m.member_token = v_token
        and m.role <> 'owner'
    );

  delete from public.arm_club_members m
  where m.member_token = v_token
    and m.role <> 'owner';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.arm_club_leave() from public;
grant execute on function public.arm_club_leave() to anon, authenticated;

-- Оценить программу 1..5 звёзд (одна оценка на токен, upsert).
create or replace function public.arm_program_rate(p_program_id text, p_stars integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_program_id is null
     or p_program_id !~ '^[a-z0-9_]{1,80}$'
     or p_program_id in ('__proto__', 'constructor', 'prototype') then
    raise exception 'invalid program id';
  end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then
    raise exception 'invalid stars';
  end if;
  -- Потолок на программу (новые голоса сверх 500 отклоняются; смена своей оценки разрешена).
  if not exists (
    select 1 from public.arm_program_ratings r
    where r.program_id = p_program_id and r.rater_token = v_token
  ) and (
    select count(*) from public.arm_program_ratings r where r.program_id = p_program_id
  ) >= 500 then
    raise exception 'program rating limit reached';
  end if;

  insert into public.arm_program_ratings as r (program_id, rater_token, stars)
  values (p_program_id, v_token, p_stars)
  on conflict (program_id, rater_token) do update set stars = excluded.stars, updated_at = now();

  return true;
end;
$$;

revoke all on function public.arm_program_rate(text, integer) from public;
grant execute on function public.arm_program_rate(text, integer) to anon, authenticated;

-- Публичный агрегат оценок программ: только program_id, число голосов и среднее,
-- без токенов и без требования caller-токена.
create or replace function public.arm_program_rating_summary()
returns table (program_id text, votes integer, avg numeric)
language sql
stable
security definer
set search_path = public
as $$
  select r.program_id,
         count(*)::integer as votes,
         round(avg(r.stars)::numeric, 2) as avg
  from public.arm_program_ratings r
  group by r.program_id
  order by count(*) desc, r.program_id
  limit 200;
$$;

revoke all on function public.arm_program_rating_summary() from public;
grant execute on function public.arm_program_rating_summary() to anon, authenticated;

-- ============================================================================
-- ARM club server v2 — caller role/self flag, active invites list, display name,
-- рейтинги программ: allowlist program_id + анти-сибил rate limit
-- ============================================================================
-- Additive-миграция поверх 20261228_arm_club_server.sql (идемпотентна:
-- create table if not exists, create index if not exists, drop function if exists
-- перед сменой сигнатуры/возвращаемых колонок, create or replace function,
-- drop constraint if exists, drop policy if exists).
--
-- Что меняется:
--   1. arm_club_members_list(): в конец возвращаемых колонок добавлены
--      is_self boolean и caller_role text (роль вызывающего в этом клубе);
--      прежние колонки club_id, member_id, role, display_name, joined_at
--      остаются на своих местах. member_token по-прежнему не возвращается.
--   2. arm_club_invites_list(): активные (неиспользованные и неистёкшие)
--      приглашения клубов, где вызывающий owner/coach: club_id, code, role,
--      created_at, expires_at. Токены (created_by_token/used_by_token) не
--      возвращаются. Для не-owner/coach — пустой список (без раскрытия ошибок).
--   3. arm_club_accept_invite(p_code, p_display_name default ''): имя участника
--      при принятии инвайта (trim, 1..40, без управляющих символов; пустое —
--      сохранить прежнее имя). Старый вызов с одним аргументом совместим.
--      arm_club_set_display_name(p_display_name): переименовать себя во всех
--      своих клубах (валидация та же, пустое → invalid_display_name).
--      arm_club_invite_revoke(p_code): теперь также coach своего клуба.
--   4. arm_program_rate(p_program_id, p_stars): строгий allowlist program_id
--      ^[a-z0-9][a-z0-9_-]{2,47}$ (невалидный → invalid_program_id), плюс
--      анти-сибил лимит: не более 20 НОВЫХ оценок в час и 100 в сутки на
--      member_token (таблица событий arm_rating_events); переоценка
--      существующей оценки лимит не расходует. Превышение → rate_limited.
--      Лимиты и потолок 500 сериализованы транзакционными advisory-lock'ами
--      (arm_rate_member:<token> → arm_rate_program:<program_id>), чтобы
--      параллельные RPC не обходили проверку. Сохранены: запрет prototype-ключей,
--      потолок 500 оценок на программу, проверка stars 1..5, публичный агрегат
--      без токенов.
--
-- Безопасность:
--   * личность вызывающего берётся ТОЛЬКО из заголовка x-user-token
--     (токен не принимается параметром RPC);
--   * все функции security definer с фиксированным search_path = public;
--   * новая таблица arm_rating_events под RLS, без политик и без прямых
--     грантов (доступ только через RPC);
--   * RPC не возвращают member_token/rater_token/created_by_token/used_by_token.
-- ============================================================================

create table if not exists public.arm_rating_events (
  event_id bigint generated always as identity primary key,
  member_token text not null check (member_token ~ '^tk_[0-9a-f]{32,64}$'),
  program_id text not null check (
    length(program_id) between 3 and 48
    and program_id ~ '^[a-z0-9][a-z0-9_-]{2,47}$'
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_arm_rating_events_token_created
  on public.arm_rating_events (member_token, created_at desc);

alter table public.arm_rating_events enable row level security;

revoke all on table public.arm_rating_events from anon, authenticated, public;

-- Строгий allowlist program_id для оценок (согласован с клиентскими id
-- ARM_READY_PROGRAMS: al_rt_base_4w, aw_hook_beginner_4w, ...). Идемпотентно:
-- на существующей таблице пересоздаём check. NOT VALID: старые (legacy) строки
-- с program_id по правилам v1 не проверяются, но все новые записи/обновления
-- обязаны пройти строгий allowlist v2.
alter table public.arm_program_ratings drop constraint if exists arm_program_ratings_program_id_check;
alter table public.arm_program_ratings
  add constraint arm_program_ratings_program_id_check
  check (
    length(program_id) between 3 and 48
    and program_id ~ '^[a-z0-9][a-z0-9_-]{2,47}$'
    and program_id not in ('__proto__', 'constructor', 'prototype')
  ) not valid;

-- Список участников клубов, где вызывающий (x-user-token) сам состоит.
-- Новые колонки is_self/caller_role добавлены в конец; member_token НЕ
-- возвращается. Для чужого/невалидного токена — 0 строк.
drop function if exists public.arm_club_members_list();
create or replace function public.arm_club_members_list()
returns table (
  club_id text,
  member_id uuid,
  role text,
  display_name text,
  joined_at timestamptz,
  is_self boolean,
  caller_role text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    return;
  end if;
  return query
    select m.club_id,
           m.member_id,
           m.role,
           m.display_name,
           m.joined_at,
           (m.member_id = mine.member_id) as is_self,
           mine.role as caller_role
    from public.arm_club_members m
    join public.arm_club_members mine
      on mine.club_id = m.club_id
     and mine.member_token = v_token
    order by m.club_id, m.joined_at, m.display_name;
end;
$$;

revoke all on function public.arm_club_members_list() from public;
grant execute on function public.arm_club_members_list() to anon, authenticated;

-- Активные приглашения клубов, где вызывающий — owner или coach.
-- Возвращаются только безопасные поля (без created_by_token/used_by_token).
-- Для не-owner/coach и невалидного токена — пустой результат.
create or replace function public.arm_club_invites_list()
returns table (
  club_id text,
  code text,
  role text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    return;
  end if;
  return query
    select i.club_id,
           i.code,
           i.role,
           i.created_at,
           i.expires_at
    from public.arm_club_invites i
    where i.used_by_token is null
      and i.expires_at > now()
      and exists (
        select 1
        from public.arm_club_members m
        where m.club_id = i.club_id
          and m.member_token = v_token
          and m.role in ('owner', 'coach')
      )
    order by i.club_id, i.expires_at, i.code;
end;
$$;

revoke all on function public.arm_club_invites_list() from public;
grant execute on function public.arm_club_invites_list() to anon, authenticated;

-- Активация одноразового инвайта: личность вызывающего — только из x-user-token,
-- валидация кода, срока и одноразовости, upsert участника, пометка инвайта
-- использованным. Необязательное p_display_name (trim, 1..40, без управляющих
-- символов) записывает имя участника; пустое значение сохраняет прежнее имя
-- (для нового участника — пустая строка, как в v1). Старый вызов с одним
-- аргументом работает благодаря default ''.
drop function if exists public.arm_club_accept_invite(text);
create or replace function public.arm_club_accept_invite(p_code text, p_display_name text default '')
returns table (club_id text, member_id uuid, role text, display_name text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_invite public.arm_club_invites%rowtype;
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_code text := upper(trim(coalesce(p_code, '')));
  v_name text := trim(coalesce(p_display_name, ''));
  v_member_id uuid;
  v_member_role text;
  v_member_name text;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if v_code !~ '^[A-Z0-9_-]{8,64}$' then
    raise exception 'invalid invite code';
  end if;
  if v_name <> '' and (length(v_name) > 40 or v_name ~ '[[:cntrl:]]') then
    raise exception 'invalid_display_name';
  end if;

  select i.* into v_invite
  from public.arm_club_invites i
  where i.code = v_code
  for update;
  if not found then
    raise exception 'invite is invalid or expired';
  end if;
  if v_invite.used_by_token is not null or v_invite.expires_at <= now() then
    raise exception 'invite is invalid or expired';
  end if;

  -- Роль owner нельзя переписать принятием инвайта.
  if exists (
    select 1 from public.arm_club_members m
    where m.club_id = v_invite.club_id
      and m.member_token = v_token
      and m.role = 'owner'
  ) then
    raise exception 'owner role cannot be changed by invite';
  end if;

  if v_name = '' then
    insert into public.arm_club_members as m (club_id, member_token, role, display_name)
    values (v_invite.club_id, v_token, v_invite.role, '')
    on conflict (club_id, member_token) do update
      set role = excluded.role,
          updated_at = now()
    returning m.member_id, m.role, m.display_name
      into v_member_id, v_member_role, v_member_name;
  else
    insert into public.arm_club_members as m (club_id, member_token, role, display_name)
    values (v_invite.club_id, v_token, v_invite.role, v_name)
    on conflict (club_id, member_token) do update
      set role = excluded.role,
          display_name = excluded.display_name,
          updated_at = now()
    returning m.member_id, m.role, m.display_name
      into v_member_id, v_member_role, v_member_name;
  end if;

  -- Одноразовость: строка инвайта уже под for update, повторная пометка невозможна.
  update public.arm_club_invites as i
     set used_by_token = v_token
   where i.code = v_code and i.used_by_token is null;
  if not found then
    raise exception 'invite is invalid or expired';
  end if;

  return query select v_invite.club_id, v_member_id, v_member_role, v_member_name;
end;
$$;

revoke all on function public.arm_club_accept_invite(text, text) from public;
grant execute on function public.arm_club_accept_invite(text, text) to anon, authenticated;

-- Переименовать себя (display_name) во всех клубах, где вызывающий состоит.
-- trim, 1..40 символов, запрет управляющих символов; пустое/длинное → ошибка.
-- Возвращает true, если обновлена хотя бы одна строка членства.
create or replace function public.arm_club_set_display_name(p_display_name text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_name text := trim(coalesce(p_display_name, ''));
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if v_name = '' or length(v_name) > 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_display_name';
  end if;

  update public.arm_club_members m
     set display_name = v_name,
         updated_at = now()
   where m.member_token = v_token;

  return found;
end;
$$;

revoke all on function public.arm_club_set_display_name(text) from public;
grant execute on function public.arm_club_set_display_name(text) to anon, authenticated;

-- Отозвать инвайт: создатель инвайта, owner или coach клуба.
create or replace function public.arm_club_invite_revoke(p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;

  delete from public.arm_club_invites i
  where i.code = p_code
    and (
      i.created_by_token = v_token
      or exists (
        select 1
        from public.arm_club_members m
        where m.club_id = i.club_id
          and m.member_token = v_token
          and m.role in ('owner', 'coach')
      )
    );

  return found;
end;
$$;

revoke all on function public.arm_club_invite_revoke(text) from public;
grant execute on function public.arm_club_invite_revoke(text) to anon, authenticated;

-- Оценить программу 1..5 звёзд (одна оценка на токен, upsert).
-- Анти-сибил: строгий allowlist program_id и лимит НОВЫХ оценок на member_token
-- (20 в час / 100 в сутки); переоценка существующей оценки лимит не расходует.
-- Превышение лимита → 'rate_limited', невалидный id → 'invalid_program_id'.
create or replace function public.arm_program_rate(p_program_id text, p_stars integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_existing boolean := false;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_program_id is null
     or length(p_program_id) not between 3 and 48
     or p_program_id !~ '^[a-z0-9][a-z0-9_-]{2,47}$'
     or p_program_id in ('__proto__', 'constructor', 'prototype') then
    raise exception 'invalid_program_id';
  end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then
    raise exception 'invalid stars';
  end if;

  -- Сериализуем конкурентные RPC транзакционными advisory-lock'ами:
  -- сначала member (rate-limit 20/час, 100/сутки), затем program (потолок 500).
  -- Порядок member → program одинаков для всех вызовов — дедлоков нет.
  -- Блокировки берутся до любого select/delete/insert, поэтому параллельные
  -- вызовы не обходят лимиты (проверка и вставка атомарны в пределах транзакции).
  perform pg_advisory_xact_lock(hashtext('arm_rate_member:' || v_token));
  perform pg_advisory_xact_lock(hashtext('arm_rate_program:' || p_program_id));

  select exists (
    select 1 from public.arm_program_ratings r
    where r.program_id = p_program_id
      and r.rater_token = v_token
  ) into v_existing;

  if not v_existing then
    -- Чистим собственные события старше 2 суток, чтобы таблица не росла бесконечно.
    delete from public.arm_rating_events e
    where e.member_token = v_token
      and e.created_at <= now() - interval '2 days';

    if (
      select count(*) from public.arm_rating_events e
      where e.member_token = v_token
        and e.created_at > now() - interval '1 hour'
    ) >= 20 then
      raise exception 'rate_limited';
    end if;
    if (
      select count(*) from public.arm_rating_events e
      where e.member_token = v_token
        and e.created_at > now() - interval '1 day'
    ) >= 100 then
      raise exception 'rate_limited';
    end if;
    -- Потолок на программу (новые голоса сверх 500 отклоняются; смена своей оценки разрешена).
    if (
      select count(*) from public.arm_program_ratings r
      where r.program_id = p_program_id
    ) >= 500 then
      raise exception 'program rating limit reached';
    end if;
  end if;

  insert into public.arm_program_ratings as r (program_id, rater_token, stars)
  values (p_program_id, v_token, p_stars)
  on conflict (program_id, rater_token) do update set stars = excluded.stars, updated_at = now();

  if not v_existing then
    insert into public.arm_rating_events as e (member_token, program_id)
    values (v_token, p_program_id);
  end if;

  return true;
end;
$$;

revoke all on function public.arm_program_rate(text, integer) from public;
grant execute on function public.arm_program_rate(text, integer) to anon, authenticated;

-- ============================================================================
-- ARM club server v2.1 (2026-12-29): ретенция rate-limit событий и истёкших инвайтов
-- ============================================================================
-- Зачем: проверка роста БД 29.12.2026 показала, что ARM-таблицы малы (≈232 kB при 23 MB
-- всей БД), но две таблицы росли бы без ограничения по времени:
--   * arm_rating_events: события лимита чистились только для ТЕКУЩЕГО токена при его
--     новой оценке (2 суток) — «забытые» токены копили бы события вечно;
--   * arm_club_invites: истёкшие неиспользованные инвайты оставались в таблице навсегда.
-- Миграция additive/идемпотентна (create index if not exists, create or replace function):
--   * индекс по arm_rating_events(created_at) — глобальная чистка идёт по индексу;
--   * arm_program_rate — та же функция v2 (advisory-lock'и member→program до любых
--     select/delete/insert, allowlist program_id, лимиты 20/час и 100/сутки, потолок
--     500/программа, переоценка лимит не тратит) + глобальная чистка событий старше
--     2 суток (окнам лимита нужны только последние час и сутки);
--   * arm_club_invite_create — та же функция v1 (owner/coach, роли, TTL 1..168 ч) +
--     чистка истёкших неиспользованных инвайтов (принять их уже нельзя).
-- Совместимость: сигнатуры, гранты и возвращаемые поля не меняются; RLS/политики не
-- затрагиваются. Применено live 29.12.2026 (db query --linked --file).
-- ============================================================================

-- Индекс по created_at: глобальная чистка старых событий лимита идёт по нему, а не
-- seq-scan; таблица остаётся маленькой (события только за последние 2 суток).
create index if not exists idx_arm_rating_events_created
  on public.arm_rating_events (created_at);

-- Оценить программу 1..5 звёзд (одна оценка на токен, upsert).
-- Анти-сибил: строгий allowlist program_id и лимит НОВЫХ оценок на member_token
-- (20 в час / 100 в сутки); переоценка существующей оценки лимит не расходует.
-- Превышение лимита → 'rate_limited', невалидный id → 'invalid_program_id'.
-- Ретенция: события старше 2 суток удаляются для всех токенов (не нужны ни окну
-- «час», ни окну «сутки»), поэтому таблица событий ограничена ~2 сутками активности.
create or replace function public.arm_program_rate(p_program_id text, p_stars integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_existing boolean := false;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_program_id is null
     or length(p_program_id) not between 3 and 48
     or p_program_id !~ '^[a-z0-9][a-z0-9_-]{2,47}$'
     or p_program_id in ('__proto__', 'constructor', 'prototype') then
    raise exception 'invalid_program_id';
  end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then
    raise exception 'invalid stars';
  end if;

  -- Сериализуем конкурентные RPC транзакционными advisory-lock'ами:
  -- сначала member (rate-limit 20/час, 100/сутки), затем program (потолок 500).
  -- Порядок member → program одинаков для всех вызовов — дедлоков нет.
  -- Блокировки берутся до любого select/delete/insert, поэтому параллельные
  -- вызовы не обходят лимиты (проверка и вставка атомарны в пределах транзакции).
  perform pg_advisory_xact_lock(hashtext('arm_rate_member:' || v_token));
  perform pg_advisory_xact_lock(hashtext('arm_rate_program:' || p_program_id));

  -- Глобальная ретенция: события старше 2 суток не нужны ни одному окну лимита —
  -- подчищаем для всех токенов (идёт по idx_arm_rating_events_created).
  delete from public.arm_rating_events e
  where e.created_at <= now() - interval '2 days';

  select exists (
    select 1 from public.arm_program_ratings r
    where r.program_id = p_program_id
      and r.rater_token = v_token
  ) into v_existing;

  if not v_existing then
    -- Чистим собственные события старше 2 суток (страховка к глобальной чистке).
    delete from public.arm_rating_events e
    where e.member_token = v_token
      and e.created_at <= now() - interval '2 days';

    if (
      select count(*) from public.arm_rating_events e
      where e.member_token = v_token
        and e.created_at > now() - interval '1 hour'
    ) >= 20 then
      raise exception 'rate_limited';
    end if;
    if (
      select count(*) from public.arm_rating_events e
      where e.member_token = v_token
        and e.created_at > now() - interval '1 day'
    ) >= 100 then
      raise exception 'rate_limited';
    end if;
    -- Потолок на программу (новые голоса сверх 500 отклоняются; смена своей оценки разрешена).
    if (
      select count(*) from public.arm_program_ratings r
      where r.program_id = p_program_id
    ) >= 500 then
      raise exception 'program rating limit reached';
    end if;
  end if;

  insert into public.arm_program_ratings as r (program_id, rater_token, stars)
  values (p_program_id, v_token, p_stars)
  on conflict (program_id, rater_token) do update set stars = excluded.stars, updated_at = now();

  if not v_existing then
    insert into public.arm_rating_events as e (member_token, program_id)
    values (v_token, p_program_id);
  end if;

  return true;
end;
$$;

revoke all on function public.arm_program_rate(text, integer) from public;
grant execute on function public.arm_program_rate(text, integer) to anon, authenticated;

-- Создать одноразовый инвайт: owner может пригласить coach/athlete/viewer,
-- coach — только athlete/viewer. Код 12 hex-символов, TTL 1..168 часов.
-- Ретенция: истёкшие неиспользованные инвайты (expires_at <= now()) принять уже
-- нельзя — удаляем их перед вставкой, чтобы таблица не росла от старых кодов.
create or replace function public.arm_club_invite_create(p_club_id text, p_role text, p_ttl_hours integer default 24)
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
  v_caller_role text;
  v_code text;
  v_expires_at timestamptz;
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_role is null or p_role not in ('coach', 'athlete', 'viewer') then
    raise exception 'invalid role';
  end if;
  if p_ttl_hours is null or p_ttl_hours < 1 or p_ttl_hours > 168 then
    raise exception 'invalid ttl';
  end if;

  select m.role into v_caller_role
  from public.arm_club_members m
  where m.club_id = p_club_id
    and m.member_token = v_token;

  if v_caller_role is null or v_caller_role not in ('owner', 'coach') then
    raise exception 'forbidden';
  end if;
  if v_caller_role = 'coach' and p_role = 'coach' then
    raise exception 'forbidden';
  end if;

  -- Ретенция: истёкшие неиспользованные инвайты удаляем (принять их уже нельзя).
  delete from public.arm_club_invites i
  where i.expires_at <= now()
    and i.used_by_token is null;

  v_code := upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 12));
  v_expires_at := now() + make_interval(hours => p_ttl_hours);

  insert into public.arm_club_invites as i (code, club_id, role, created_by_token, expires_at)
  values (v_code, p_club_id, p_role, v_token, v_expires_at);

  return query select v_code, v_expires_at;
end;
$$;

revoke all on function public.arm_club_invite_create(text, text, integer) from public;
grant execute on function public.arm_club_invite_create(text, text, integer) to anon, authenticated;
