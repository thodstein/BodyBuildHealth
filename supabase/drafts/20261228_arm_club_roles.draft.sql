-- ============================================================================
-- DRAFT — ARM club roles: memberships + invites + RLS + RPC (2026-12-28)
-- ============================================================================
-- ЭТО ЧЕРНОВИК (DRAFT). Файл лежит вне supabase/migrations/ намеренно, чтобы не
-- примениться автоматически при следующем db push. НЕ ПРИМЕНЯТЬ без ревью
-- безопасности и проверки на тестовом проекте: доступа к живому Supabase в этой
-- среде нет.
--
-- Модель: одна таблица членства public.arm_club_members (клуб + sync-токен
-- участника tk_<hex> + роль) и таблица одноразовых приглашений
-- public.arm_club_invites (код, клуб, роль, срок, кто использовал).
-- Данные клуба остаются в user_kv: участник читает только свои строки user_kv,
-- а клубный обмен идёт через security definer RPC, проверяющие членство и роль.
--
-- Безопасность:
--   * обе таблицы под RLS; прямых грантов на запись нет;
--   * личность вызывающего берётся ТОЛЬКО из заголовка x-user-token (как в
--     revoke_link_code из 20261220_link_codes_rls_hardening.sql); токен НЕ
--     принимается параметром RPC, поэтому подставить чужой токен нельзя;
--   * RPC никогда не возвращают member_token других участников (токен — bearer
--     для user_kv, его утечка равна доступу к облачным данным владельца);
--   * приглашения без политик и без грантов — доступ только через RPC;
--   * функции security definer с фиксированным search_path = public;
--   * создание инвайта с проверкой role = 'owner' — отдельная функция до ревью.
-- ============================================================================

create table if not exists public.arm_club_members (
  club_id text not null check (length(club_id) between 1 and 80),
  member_token text not null check (member_token ~ '^tk_[0-9a-f]{32,64}$'),
  role text not null check (role in ('owner', 'coach', 'athlete', 'viewer')),
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (club_id, member_token)
);

create index if not exists idx_arm_club_members_token on public.arm_club_members (member_token);

create table if not exists public.arm_club_invites (
  code text primary key check (code ~ '^[A-Za-z0-9_-]{8,64}$'),
  club_id text not null check (length(club_id) between 1 and 80),
  role text not null check (role in ('coach', 'athlete', 'viewer')),
  created_by_token text not null check (created_by_token ~ '^tk_[0-9a-f]{32,64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by_token text check (used_by_token is null or used_by_token ~ '^tk_[0-9a-f]{32,64}$'),
  check (expires_at > created_at)
);

create index if not exists idx_arm_club_invites_club on public.arm_club_invites (club_id);

alter table public.arm_club_members enable row level security;
alter table public.arm_club_invites enable row level security;

-- Снимаем дефолтные гранты Supabase: в schema public роли anon/authenticated
-- по умолчанию получают полный доступ к таблицам. Прямой записи нет ни у кого,
-- кроме владельца таблиц и security definer функций.
revoke all on table public.arm_club_members from anon, authenticated, public;
revoke all on table public.arm_club_invites from anon, authenticated, public;

-- Участник может напрямую прочитать ТОЛЬКО свои строки членства (self-select ниже).
grant select on table public.arm_club_members to anon, authenticated;

-- Инвайты: грантов нет и политик нет — прямое чтение/запись невозможны,
-- активация только через security definer RPC arm_club_accept_invite.

drop policy if exists "arm_club_members_self_read" on public.arm_club_members;
create policy "arm_club_members_self_read" on public.arm_club_members
  for select
  to anon, authenticated
  using (member_token = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', ''));

-- Активация одноразового инвайта: личность вызывающего — только из x-user-token,
-- валидация кода, срока и одноразовости, upsert участника, пометка инвайта
-- использованным. Возвращает club_id. Роль owner инвайтом не переписывается.
create or replace function public.arm_club_accept_invite(p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.arm_club_invites%rowtype;
  v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');
begin
  if v_token !~ '^tk_[0-9a-f]{32,64}$' then
    raise exception 'invalid caller token';
  end if;
  if p_code is null or p_code !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'invalid invite code';
  end if;

  select * into v_invite from public.arm_club_invites where code = p_code for update;
  if not found then
    raise exception 'invite is invalid or expired';
  end if;
  if v_invite.used_by_token is not null or v_invite.expires_at <= now() then
    raise exception 'invite is invalid or expired';
  end if;

  -- Роль owner нельзя переписать принятием инвайта.
  if exists (
    select 1 from public.arm_club_members m
    where m.club_id = v_invite.club_id and m.member_token = v_token and m.role = 'owner'
  ) then
    raise exception 'owner role cannot be changed by invite';
  end if;

  insert into public.arm_club_members (club_id, member_token, role)
  values (v_invite.club_id, v_token, v_invite.role)
  on conflict (club_id, member_token) do update set role = excluded.role;

  -- Одноразовость: строка инвайта уже под for update, повторная пометка невозможна.
  update public.arm_club_invites
     set used_by_token = v_token
   where code = p_code and used_by_token is null;
  if not found then
    raise exception 'invite is invalid or expired';
  end if;

  return v_invite.club_id;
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
