-- Web Push (web/TG) для фоновых напоминаний.
--
-- Проблема: на web/TG нет системного планировщика, а service worker не живёт
-- без push-сервера. Схема: клиент (при включённом web push) регистрирует
-- PushManager-подписку через `web_push_register` и загружает ближайшие
-- запланированные уведомления через `web_push_sync_jobs`; edge-функция
-- `push-dispatch` (cron раз в минуту) забирает созревшие задания через
-- `web_push_due` (только service_role), отправляет их VAPID/web-push и отмечает
-- `web_push_complete`.
--
-- Безопасность: таблицы закрыты RLS без политик и без грантов anon/authenticated
-- (прямой доступ невозможен). Клиентские RPC работают только со своим токеном
-- (`p_token` = sync-токен tk_<sha256(...)>, тот же, что в user_kv), служебные
-- RPC (`web_push_due`, `web_push_complete`) доступны только роли service_role.
--
-- Применить: Supabase → SQL Editor → Run (идемпотентно). После применения:
--   * задать секреты edge-функции: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
--     VAPID_SUBJECT (mailto:...), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
--     (два последних доступны в Supabase Functions по умолчанию);
--   * задеплоить `supabase/functions/push-dispatch`;
--   * настроить cron (Supabase Scheduled Function / pg_cron) раз в минуту на
--     вызов push-dispatch (или Vercel Cron → URL функции);
--   * на клиенте задать VITE_WEB_PUSH_PUBLIC_KEY (только public key).

create table if not exists public.web_push_subscriptions (
  id bigint generated always as identity primary key,
  owner_token text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count integer not null default 0
);

create index if not exists idx_web_push_subscriptions_owner on public.web_push_subscriptions (owner_token);

create table if not exists public.web_push_jobs (
  owner_token text not null,
  job_key text not null,
  title text not null,
  body text not null,
  at_ms bigint not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  claimed_until timestamptz,
  attempts integer not null default 0,
  primary key (owner_token, job_key)
);

alter table public.web_push_jobs add column if not exists claimed_until timestamptz;
alter table public.web_push_jobs add column if not exists attempts integer not null default 0;

create index if not exists idx_web_push_jobs_due on public.web_push_jobs (at_ms)
  where sent_at is null;
create index if not exists idx_web_push_jobs_owner on public.web_push_jobs (owner_token, at_ms);

alter table public.web_push_subscriptions enable row level security;
alter table public.web_push_jobs enable row level security;

revoke all on table public.web_push_subscriptions from anon, authenticated, public;
revoke all on table public.web_push_jobs from anon, authenticated, public;

create or replace function public.web_push_register(
  p_token text,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_ua text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token is null or left(p_token, 3) <> 'tk_' or length(p_token) > 200 then
    raise exception 'invalid token';
  end if;
  if p_endpoint is null or length(p_endpoint) < 8 or length(p_endpoint) > 2048 then
    raise exception 'invalid endpoint';
  end if;
  if p_p256dh is null or length(p_p256dh) < 16 or length(p_p256dh) > 300 then
    raise exception 'invalid p256dh';
  end if;
  if p_auth is null or length(p_auth) < 8 or length(p_auth) > 300 then
    raise exception 'invalid auth';
  end if;

  insert into public.web_push_subscriptions (owner_token, endpoint, p256dh, auth, user_agent)
  values (p_token, p_endpoint, p_p256dh, p_auth, left(coalesce(p_ua, ''), 200))
  on conflict (endpoint) do update
    set owner_token = excluded.owner_token,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        updated_at = now(),
        failure_count = 0;

  -- Не больше 5 устройств на владельца: самые старые подписки удаляем.
  delete from public.web_push_subscriptions
  where id in (
    select id from public.web_push_subscriptions
    where owner_token = p_token
    order by updated_at desc, id desc
    offset 5
  );
end;
$$;

revoke all on function public.web_push_register(text, text, text, text, text) from public;
grant execute on function public.web_push_register(text, text, text, text, text) to anon, authenticated;

create or replace function public.web_push_unregister(p_token text, p_endpoint text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if p_token is null or p_endpoint is null then
    return 0;
  end if;
  delete from public.web_push_subscriptions
  where owner_token = p_token and endpoint = p_endpoint;
  get diagnostics v_count = row_count;
  delete from public.web_push_jobs where owner_token = p_token;
  return v_count;
end;
$$;

revoke all on function public.web_push_unregister(text, text) from public;
grant execute on function public.web_push_unregister(text, text) to anon, authenticated;

create or replace function public.web_push_sync_jobs(p_token text, p_jobs jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_now_ms bigint := floor(extract(epoch from now()) * 1000)::bigint;
begin
  if p_token is null or left(p_token, 3) <> 'tk_' or length(p_token) > 200 then
    return 0;
  end if;
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' then
    return 0;
  end if;

  -- Пересинхронизация (включая пустой список при выключении уведомлений) снимает
  -- все незавершённые задания владельца: устаревшие/отменённые тоже не должны уйти.
  delete from public.web_push_jobs
  where owner_token = p_token and sent_at is null;

  insert into public.web_push_jobs (owner_token, job_key, title, body, at_ms)
  select p_token,
         left(coalesce(e->>'job_key', ''), 120),
         left(coalesce(nullif(e->>'title', ''), 'Напоминание'), 120),
         left(coalesce(e->>'body', ''), 200),
         (e->>'at_ms')::bigint
  from jsonb_array_elements(p_jobs) as e
  where coalesce(e->>'job_key', '') <> ''
    and (e->>'at_ms') ~ '^[0-9]{10,16}$'
    and (e->>'at_ms')::bigint > v_now_ms
  order by (e->>'at_ms')::bigint asc
  limit 200
  on conflict (owner_token, job_key) do update
    set title = excluded.title,
        body = excluded.body,
        at_ms = excluded.at_ms,
        created_at = now(),
        sent_at = null,
        claimed_until = null,
        attempts = 0;

  get diagnostics v_count = row_count;

  delete from public.web_push_jobs where sent_at is not null and sent_at < now() - interval '7 days';
  return v_count;
end;
$$;

revoke all on function public.web_push_sync_jobs(text, jsonb) from public;
grant execute on function public.web_push_sync_jobs(text, jsonb) to anon, authenticated;

create or replace function public.web_push_due(p_limit integer default 100)
returns table (
  owner_token text,
  job_key text,
  title text,
  body text,
  at_ms bigint,
  endpoint text,
  p256dh text,
  auth text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now_ms bigint := floor(extract(epoch from now()) * 1000)::bigint;
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
begin
  -- Протухшие задания старше 10 минут не отправляем пачкой после паузы.
  -- Колонки квалифицированы: выходные параметры (at_ms и др.) в PL/pgSQL
  -- видны как переменные и без алиаса дают «column reference is ambiguous».
  delete from public.web_push_jobs j
    where j.sent_at is null and j.at_ms < v_now_ms - 600000;
  -- Атомарный захват: FOR UPDATE SKIP LOCKED + claimed_until (2 минуты),
  -- поэтому параллельные cron-вызовы не отправят одно задание дважды.
  return query
  with due as (
    select j.owner_token, j.job_key
    from public.web_push_jobs j
    where j.sent_at is null
      and j.at_ms <= v_now_ms + 60000
      and j.at_ms >= v_now_ms - 600000
      and (j.claimed_until is null or j.claimed_until < now())
    order by j.at_ms asc, j.job_key asc
    limit v_limit
    for update skip locked
  ),
  claimed as (
    update public.web_push_jobs j
      set claimed_until = now() + interval '2 minutes'
    from due d
    where j.owner_token = d.owner_token and j.job_key = d.job_key
    returning j.owner_token, j.job_key, j.title, j.body, j.at_ms
  )
  select c.owner_token, c.job_key, c.title, c.body, c.at_ms, s.endpoint, s.p256dh, s.auth
  from claimed c
  join public.web_push_subscriptions s on s.owner_token = c.owner_token;
end;
$$;

revoke all on function public.web_push_due(integer) from public, anon, authenticated;
grant execute on function public.web_push_due(integer) to service_role;

create or replace function public.web_push_complete(
  p_owner_token text,
  p_job_key text,
  p_endpoint text,
  p_ok boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_ok then
    update public.web_push_jobs
      set sent_at = now(), claimed_until = null, attempts = attempts + 1
    where owner_token = p_owner_token and job_key = p_job_key;
    update public.web_push_subscriptions
      set last_success_at = now(), failure_count = 0
    where owner_token = p_owner_token and endpoint = p_endpoint;
  else
    -- Временная ошибка: до 3 попыток, затем задание считается отработанным.
    update public.web_push_jobs
      set attempts = attempts + 1,
          claimed_until = null,
          sent_at = case when attempts + 1 >= 3 then now() else sent_at end
    where owner_token = p_owner_token and job_key = p_job_key;
    update public.web_push_subscriptions
      set failure_count = failure_count + 1
    where owner_token = p_owner_token and endpoint = p_endpoint;
    delete from public.web_push_subscriptions
    where owner_token = p_owner_token and endpoint = p_endpoint and failure_count >= 5;
    -- Подписка удалена (все dead) — осиротевшие задания владельца не копим.
    delete from public.web_push_jobs
    where owner_token = p_owner_token
      and sent_at is null
      and not exists (
        select 1 from public.web_push_subscriptions s where s.owner_token = p_owner_token
      );
  end if;
end;
$$;

revoke all on function public.web_push_complete(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.web_push_complete(text, text, text, boolean) to service_role;
