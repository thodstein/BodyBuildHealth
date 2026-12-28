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
