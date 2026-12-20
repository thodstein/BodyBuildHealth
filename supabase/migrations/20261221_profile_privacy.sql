-- Профиль: видимость private/friends/public + граф друзей (каркас серверной модели).
--
-- Модель:
--   * profile_privacy — выбранный уровень владельца (private по умолчанию);
--   * profile_friends — направленные связи owner_token → friend_token со статусом
--     pending/accepted/blocked; подтверждение создаёт accepted в обе стороны;
--   * клиентские RPC работают по sync-токену `tk_...` (тот же, что в user_kv),
--     служебные таблицы закрыты RLS без политик и без грантов anon/authenticated;
--   * profile_public_card отдаёт только заранее подготовленную клиентом карточку
--     `user_kv[he_public_profile_v1]`, а не весь профиль/облако, и только если
--     profile_can_view(owner, viewer) = true (private → нет; friends → accepted;
--     public → да; блокировка → нет).
--
-- Применить: Supabase → SQL Editor → Run (идемпотентно). Включение на клиенте:
-- VITE_PROFILE_PRIVACY_SERVER=1 (без флага UI честно оставляет только «Только я»,
-- т.к. friends/public без серверного ACL были бы имитацией).

create table if not exists public.profile_privacy (
  owner_token text primary key,
  level text not null default 'private' check (level in ('private', 'friends', 'public')),
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_friends (
  owner_token text not null,
  friend_token text not null,
  status text not null check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_token, friend_token)
);

create index if not exists idx_profile_friends_friend on public.profile_friends (friend_token, status);

alter table public.profile_privacy enable row level security;
alter table public.profile_friends enable row level security;

revoke all on table public.profile_privacy from anon, authenticated, public;
revoke all on table public.profile_friends from anon, authenticated, public;

create or replace function public.profile_privacy_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level text := 'private';
  v_accepted integer := 0;
  v_incoming integer := 0;
  v_outgoing integer := 0;
begin
  if p_token is null or left(p_token, 3) <> 'tk_' or length(p_token) > 200 then
    return jsonb_build_object('level', 'private', 'friends_accepted', 0, 'requests_incoming', 0, 'requests_outgoing', 0);
  end if;
  select pp.level into v_level from public.profile_privacy pp where pp.owner_token = p_token;
  select count(*) into v_accepted from public.profile_friends pf where pf.owner_token = p_token and pf.status = 'accepted';
  select count(*) into v_incoming from public.profile_friends pf where pf.friend_token = p_token and pf.status = 'pending';
  select count(*) into v_outgoing from public.profile_friends pf where pf.owner_token = p_token and pf.status = 'pending';
  return jsonb_build_object(
    'level', coalesce(v_level, 'private'),
    'friends_accepted', v_accepted,
    'requests_incoming', v_incoming,
    'requests_outgoing', v_outgoing
  );
end;
$$;

revoke all on function public.profile_privacy_state(text) from public;
grant execute on function public.profile_privacy_state(text) to anon, authenticated;

create or replace function public.profile_privacy_set(p_token text, p_level text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token is null or left(p_token, 3) <> 'tk_' or length(p_token) > 200 then
    raise exception 'invalid token';
  end if;
  if p_level not in ('private', 'friends', 'public') then
    raise exception 'invalid level';
  end if;
  insert into public.profile_privacy (owner_token, level, updated_at)
  values (p_token, p_level, now())
  on conflict (owner_token) do update set level = excluded.level, updated_at = now();
  return p_level;
end;
$$;

revoke all on function public.profile_privacy_set(text, text) from public;
grant execute on function public.profile_privacy_set(text, text) to anon, authenticated;

create or replace function public.profile_friend_request(p_token text, p_friend text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token is null or p_friend is null
     or left(p_token, 3) <> 'tk_' or left(p_friend, 3) <> 'tk_'
     or length(p_token) > 200 or length(p_friend) > 200 then
    raise exception 'invalid token';
  end if;
  if p_token = p_friend then
    raise exception 'self request';
  end if;
  if exists (
    select 1 from public.profile_friends
    where (owner_token = p_token and friend_token = p_friend and status in ('accepted', 'blocked'))
       or (owner_token = p_friend and friend_token = p_token and status in ('accepted', 'blocked'))
  ) then
    return 'exists';
  end if;
  insert into public.profile_friends (owner_token, friend_token, status, updated_at)
  values (p_token, p_friend, 'pending', now())
  on conflict (owner_token, friend_token) do update set status = 'pending', updated_at = now();
  return 'pending';
end;
$$;

revoke all on function public.profile_friend_request(text, text) from public;
grant execute on function public.profile_friend_request(text, text) to anon, authenticated;

create or replace function public.profile_friend_respond(p_token text, p_friend text, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token is null or p_friend is null then
    raise exception 'invalid token';
  end if;
  if not exists (
    select 1 from public.profile_friends
    where owner_token = p_friend and friend_token = p_token and status = 'pending'
  ) then
    return 'not_found';
  end if;
  if p_accept is true then
    insert into public.profile_friends (owner_token, friend_token, status, updated_at)
    values (p_friend, p_token, 'accepted', now())
    on conflict (owner_token, friend_token) do update set status = 'accepted', updated_at = now();
    insert into public.profile_friends (owner_token, friend_token, status, updated_at)
    values (p_token, p_friend, 'accepted', now())
    on conflict (owner_token, friend_token) do update set status = 'accepted', updated_at = now();
    return 'accepted';
  end if;
  delete from public.profile_friends where owner_token = p_friend and friend_token = p_token;
  return 'declined';
end;
$$;

revoke all on function public.profile_friend_respond(text, text, boolean) from public;
grant execute on function public.profile_friend_respond(text, text, boolean) to anon, authenticated;

create or replace function public.profile_can_view(p_owner text, p_viewer text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_level text := 'private';
begin
  if p_owner is null or p_owner = '' then
    return false;
  end if;
  if p_viewer is not null and p_viewer = p_owner then
    return true;
  end if;
  if p_viewer is not null and exists (
    select 1 from public.profile_friends
    where status = 'blocked'
      and ((owner_token = p_owner and friend_token = p_viewer) or (owner_token = p_viewer and friend_token = p_owner))
  ) then
    return false;
  end if;
  select pp.level into v_level from public.profile_privacy pp where pp.owner_token = p_owner;
  v_level := coalesce(v_level, 'private');
  if v_level = 'public' then
    return true;
  end if;
  if v_level = 'friends' and p_viewer is not null then
    return exists (
      select 1 from public.profile_friends
      where owner_token = p_owner and friend_token = p_viewer and status = 'accepted'
    );
  end if;
  return false;
end;
$$;

revoke all on function public.profile_can_view(text, text) from public;
grant execute on function public.profile_can_view(text, text) to anon, authenticated;

create or replace function public.profile_public_card(p_viewer text, p_owner text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level text := 'private';
  v_value text;
  v_card jsonb := null;
begin
  select pp.level into v_level from public.profile_privacy pp where pp.owner_token = p_owner;
  v_level := coalesce(v_level, 'private');
  if not public.profile_can_view(p_owner, p_viewer) then
    return jsonb_build_object('can_view', false, 'level', v_level, 'card', null);
  end if;
  begin
    select kv.value into v_value
    from public.user_kv kv
    where kv.id = p_owner and kv.key = 'he_public_profile_v1' and kv.chunk_index = 0
    limit 1;
    if v_value is not null then
      v_card := v_value::jsonb;
    end if;
  exception when others then
    v_card := null;
  end;
  return jsonb_build_object('can_view', true, 'level', v_level, 'card', v_card);
end;
$$;

revoke all on function public.profile_public_card(text, text) from public;
grant execute on function public.profile_public_card(text, text) to anon, authenticated;
