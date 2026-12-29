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
