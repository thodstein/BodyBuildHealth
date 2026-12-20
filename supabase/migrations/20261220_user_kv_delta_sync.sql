-- user_kv delta-sync RPC: дешёвая проверка версии + манифест отпечатков ключей.
--
-- Зачем: клиент cloud-kv каждые 30 с (и на focus/visibility/online/app-active)
-- делал полный SELECT * user_kv, скачивая все значения (включая base64-аватар,
-- отчёты, записи IndexedDB) — при открытой вкладке это легко съедало квоту
-- egress (Free: 5 ГБ на организацию за цикл).
--
-- Теперь клиент раз в 30 с спрашивает public.user_kv_sync(p_token, p_known_version):
--   * версия совпала  → { "same": true, "version": "..." } (~60 байт), строки не качаются;
--   * версия изменилась → { "same": false, "version": "...", "manifest": { key: fp } },
--     где fp = '<updated_ms>:<chunk_count>:<chunks>'; клиент докачивает строки
--     только для изменившихся ключей (user_kv?key=eq.<key>).
-- Версия — md5 от всех отпечатков, поэтому ловит и перезапись ключа, и удаление.
--
-- Функция SECURITY INVOKER: RLS user_kv (id = x-user-token) ограничивает выборку
-- своим токеном; чужой p_token вернёт пустой манифест. Проверка версии — один
-- индексный проход по idx_user_kv_id_key без чтения колонки value.
--
-- Применение: Supabase → SQL Editor → Run (идемпотентно, create or replace).
-- Пока функция не применена, новый клиент автоматически откатывается на полный pull.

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
