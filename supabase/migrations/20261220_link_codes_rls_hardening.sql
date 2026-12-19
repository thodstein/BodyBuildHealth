-- link_codes: закрыть перечисление live-кодов через SELECT-политику.
--
-- Было: политика link_select_by_code (using used = false and expires_at > now())
-- разрешала anon читать ВСЕ живые строки link_codes (включая tg_token) без
-- предъявления кода — 6-значный код + TTL не защищали от перебора/дампа.
--
-- Стало: прямые SELECT/UPDATE/DELETE для anon/authenticated отозваны,
-- погашение и отзыв идут только через SECURITY DEFINER RPC:
--   • claim_link_code(p_code)  — атомарно находит live-код, проверяет его и
--     удаляет, возвращая tg_token + expires_at (one-time, без гонок);
--   • revoke_link_code(p_code) — удаляет код владельца (x-user-token = tg_token).
-- INSERT остаётся владельцу по политике link_insert_owner (x-user-token = tg_token).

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

-- Удалить истёкшие/использованные коды (можно вызывать из cron/SQL Editor).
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
