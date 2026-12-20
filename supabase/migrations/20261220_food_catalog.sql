-- Каталог продуктов 2.0: канонические продукты + отдельные утверждения КБЖУ
-- из источников (этикетка/OFF/USDA/ВкусВилл/сообщество/карточка магазина).
-- Публичное чтение — только принятые claim'ы; запись — через edge-функцию
-- food-contribute (service role), прямой anon insert в legacy-таблицу закрыт.
-- Плюс поиск food_search (pg_trgm + FTS-индекс) для приложения и виджета.

-- На hosted Supabase pg_trgm живёт в схеме extensions; на vanilla Postgres
-- создаём схему сами. search_path сессии нужен, чтобы gin_trgm_ops резолвился
-- и при установке расширения в extensions, и если оно уже стоит в public.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set search_path = public, extensions;

create table if not exists public.food_products (
  id text primary key,
  barcode text,
  name text not null,
  brand text,
  category text,
  pack_g numeric,
  serving_g numeric,
  serving_label text,
  state text,
  aliases text[] not null default '{}',
  default_portion_g numeric,
  popularity int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint food_products_name_nonempty check (length(trim(name)) > 0)
);

-- Обычный unique-индекс (не partial): PostgREST on_conflict=barcode не умеет
-- выводить partial-индекс, а Postgres и так допускает несколько NULL в barcode.
drop index if exists public.food_products_barcode_uq;
create unique index if not exists food_products_barcode_uq
  on public.food_products(barcode);
create index if not exists food_products_name_trgm
  on public.food_products using gin (lower(name) gin_trgm_ops);
create index if not exists food_products_brand_trgm
  on public.food_products using gin (lower(coalesce(brand, '')) gin_trgm_ops);
-- Только IMMUTABLE-выражения: array_to_string() STABLE, поэтому алиасы в
-- FTS-индекс не включаем (RPC ищет их через unnest/like и trigram).
create index if not exists food_products_search_tsv
  on public.food_products using gin (
    to_tsvector('russian'::regconfig, coalesce(name, '') || ' ' || coalesce(brand, ''))
  );
create index if not exists food_products_popularity_idx
  on public.food_products(popularity desc, name);

create table if not exists public.food_claims (
  id bigserial primary key,
  product_id text not null references public.food_products(id) on delete cascade,
  per text not null default '100g' check (per in ('100g', '100ml')),
  kcal numeric,
  protein numeric,
  fat numeric,
  carbs numeric,
  fiber numeric,
  micros jsonb not null default '{}',
  source text not null,
  source_url text,
  license text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  confidence smallint check (confidence between 0 and 100),
  verified boolean not null default false,
  observed_at timestamptz not null default now(),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint food_claims_macros_range check (
    (kcal is null or (kcal >= 0 and kcal <= 900))
    and (protein is null or (protein >= 0 and protein <= 100))
    and (fat is null or (fat >= 0 and fat <= 100))
    and (carbs is null or (carbs >= 0 and carbs <= 100))
    and (fiber is null or (fiber >= 0 and fiber <= 100))
  )
);

create index if not exists food_claims_product_idx
  on public.food_claims(product_id, status, verified desc, observed_at desc);
create index if not exists food_claims_status_idx
  on public.food_claims(status, observed_at desc);

alter table public.food_products enable row level security;
alter table public.food_claims enable row level security;

drop policy if exists food_products_read on public.food_products;
create policy food_products_read on public.food_products
  for select to anon, authenticated using (true);

drop policy if exists food_claims_read on public.food_claims;
create policy food_claims_read on public.food_claims
  for select to anon, authenticated using (status = 'accepted');

-- Запись — только service role (edge-функции food-contribute / импорт).
revoke insert, update, delete on public.food_products from anon, authenticated;
revoke insert, update, delete on public.food_claims from anon, authenticated;
revoke usage, select on sequence public.food_claims_id_seq from anon, authenticated;
grant select on public.food_products to anon, authenticated;
grant select on public.food_claims to anon, authenticated;

-- Перенос legacy-строк food_barcode_catalog в канонический слой:
-- source='community', status='accepted', confidence=50 (требование плана).
-- Идемпотентно: продукт вставляется с on conflict do nothing (id стабильный
-- 'legacy:'||barcode), claim — только если такого legacy-claim ещё нет.
-- Поля читаются из to_jsonb, поэтому отсутствующие колонки и NULL сохраняются
-- как NULL (никаких 0 по умолчанию); micros переносится, только если колонка есть.
with legacy as (
  select
    to_jsonb(l) as j
  from public.food_barcode_catalog l
)
insert into public.food_products (
  id, barcode, name, brand, category, serving_label, serving_g, default_portion_g
)
select
  'legacy:' || (l.j ->> 'barcode'),
  l.j ->> 'barcode',
  btrim(l.j ->> 'name'),
  nullif(btrim(coalesce(l.j ->> 'brand', '')), ''),
  nullif(btrim(coalesce(l.j ->> 'category', '')), ''),
  nullif(btrim(coalesce(l.j ->> 'serving_size', '')), ''),
  case
    when (l.j ->> 'serving_g') ~ '^[0-9]+(\.[0-9]+)?$' then (l.j ->> 'serving_g')::numeric
    else null
  end,
  case
    when (l.j ->> 'serving_g') ~ '^[0-9]+(\.[0-9]+)?$' then (l.j ->> 'serving_g')::numeric
    else null
  end
from legacy l
where btrim(coalesce(l.j ->> 'barcode', '')) <> ''
  and btrim(coalesce(l.j ->> 'name', '')) <> ''
on conflict do nothing;

with legacy as (
  select
    to_jsonb(l) as j
  from public.food_barcode_catalog l
),
parsed as (
  select
    btrim(coalesce(j ->> 'barcode', '')) as barcode,
    nullif(btrim(coalesce(j ->> 'kcal', '')), '')::numeric as kcal,
    nullif(btrim(coalesce(j ->> 'protein', '')), '')::numeric as protein,
    nullif(btrim(coalesce(j ->> 'fat', '')), '')::numeric as fat,
    nullif(btrim(coalesce(j ->> 'carbs', '')), '')::numeric as carbs,
    nullif(btrim(coalesce(j ->> 'fiber', '')), '')::numeric as fiber,
    case when jsonb_typeof(j -> 'micros') = 'object' then j -> 'micros' else '{}'::jsonb end as micros,
    coalesce(
      nullif(j ->> 'observed_at', '')::timestamptz,
      nullif(j ->> 'created_at', '')::timestamptz,
      nullif(j ->> 'updated_at', '')::timestamptz,
      now()
    ) as observed_at
  from legacy
)
insert into public.food_claims (
  product_id, per, kcal, protein, fat, carbs, fiber, micros,
  source, status, confidence, verified, observed_at
)
select
  p.id,
  '100g',
  s.kcal, s.protein, s.fat, s.carbs, s.fiber,
  s.micros,
  'community',
  'accepted',
  50,
  false,
  s.observed_at
from parsed s
join public.food_products p on p.barcode = s.barcode
where s.barcode <> ''
  and (s.kcal is null or s.kcal between 0 and 900)
  and (s.protein is null or s.protein between 0 and 100)
  and (s.fat is null or s.fat between 0 and 100)
  and (s.carbs is null or s.carbs between 0 and 100)
  and (s.fiber is null or s.fiber between 0 and 100)
  and not exists (
    select 1
    from public.food_claims fc
    where fc.product_id = p.id
      and fc.source = 'community'
      and fc.status = 'accepted'
      and fc.confidence = 50
  );

-- Поиск: один лучший claim на продукт, ранжирование совпадением и доверием.
create or replace function public.food_search(
  p_query text default '',
  p_barcode text default null,
  p_limit int default 20
)
returns table (
  id text,
  barcode text,
  name text,
  brand text,
  kcal numeric,
  protein numeric,
  fat numeric,
  carbs numeric,
  fiber numeric,
  serving_size text,
  serving_g numeric,
  default_portion_g numeric,
  category text,
  state text,
  source text,
  source_url text,
  verified boolean,
  license text,
  aliases text[],
  trust text
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with q as (
    select
      trim(coalesce(p_query, '')) as query,
      regexp_replace(coalesce(p_barcode, ''), '\D', '', 'g') as bc
  ),
  ranked as (
    select
      p.*,
      c.kcal, c.protein, c.fat, c.carbs, c.fiber,
      c.source, c.source_url, c.verified, c.license,
      case
        when q.bc <> '' and p.barcode = q.bc then 0
        when q.query <> '' and lower(p.name) = lower(q.query) then 1
        when q.query <> '' and lower(p.name) like lower(q.query) || ' %' then 2
        when q.query <> '' and lower(p.name) like '%' || lower(q.query) || '%' then 3
        else 4 + (1 - similarity(lower(p.name || ' ' || coalesce(p.brand, '')), lower(q.query)))
      end as rank
    from public.food_products p
    cross join q
    join lateral (
      select fc.*
      from public.food_claims fc
      where fc.product_id = p.id and fc.status = 'accepted'
      order by fc.verified desc,
        case fc.source
          when 'label' then 0 when 'manufacturer' then 1 when 'partner' then 2
          when 'vkusvill' then 3 when 'off' then 4 when 'usda' then 5
          when 'community' then 6 else 7
        end,
        fc.observed_at desc
      limit 1
    ) c on true
    where
      (q.bc <> '' and p.barcode = q.bc)
      or (
        q.bc = '' and q.query <> '' and (
          lower(p.name) like '%' || lower(q.query) || '%'
          or lower(coalesce(p.brand, '')) like '%' || lower(q.query) || '%'
          or exists (
            select 1 from unnest(p.aliases) a
            where lower(a) like '%' || lower(q.query) || '%'
          )
          or similarity(lower(p.name || ' ' || coalesce(p.brand, '')), lower(q.query)) > 0.2
        )
      )
  )
  select
    r.id, r.barcode, r.name, r.brand,
    r.kcal, r.protein, r.fat, r.carbs, r.fiber,
    r.serving_label as serving_size,
    r.serving_g, r.default_portion_g, r.category, r.state,
    r.source, r.source_url, r.verified, r.license, r.aliases,
    case
      when r.verified then 'verified'
      when r.source in ('label', 'manufacturer', 'partner') then 'label'
      when r.source in ('off', 'usda', 'vkusvill', 'db') then 'open'
      when r.source in ('community', 'legacy', 'manual') then 'community'
      when r.source in ('ozon_card', 'wb_card', 'card_text') then 'marketplace'
      when r.source = 'ai_estimate' then 'estimate'
      else 'unknown'
    end as trust
  from ranked r
  order by r.rank, r.popularity desc, r.name
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

grant execute on function public.food_search(text, text, int) to anon, authenticated;

-- Legacy-таблица сканов: чтение оставляем, прямую анонимную запись закрываем —
-- новые вклады идут через food-contribute с валидацией и модерацией.
drop policy if exists "food_barcode_catalog_insert" on public.food_barcode_catalog;
revoke insert, update, delete on public.food_barcode_catalog from anon, authenticated;
grant select on public.food_barcode_catalog to anon, authenticated;
