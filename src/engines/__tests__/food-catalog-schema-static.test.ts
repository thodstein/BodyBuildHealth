import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');

describe('каталог продуктов 2.0 — миграция и edge-функции', () => {
  it('миграция: food_products/food_claims, pg_trgm, RPC food_search, RLS и закрытие anon insert', () => {
    const sql = read('supabase/migrations/20261220_food_catalog.sql');
    expect(sql).toContain('create table if not exists public.food_products');
    expect(sql).toContain('create table if not exists public.food_claims');
    expect(sql).toContain('create schema if not exists extensions');
    expect(sql).toContain('create extension if not exists pg_trgm with schema extensions');
    expect(sql).toContain('set search_path = public, extensions');
    expect(sql).toMatch(/set search_path = public, extensions\s+as \$\$/);
    expect(sql).toContain('using gin (lower(name) gin_trgm_ops)');
    expect(sql).toContain('create or replace function public.food_search');
    expect(sql).toContain('grant execute on function public.food_search');
    expect(sql).toContain('enable row level security');
    expect(sql).toContain("using (status = 'accepted')");
    expect(sql).toContain('revoke insert, update, delete on public.food_products from anon, authenticated');
    expect(sql).toContain('drop policy if exists "food_barcode_catalog_insert"');
    expect(sql).toContain('revoke insert, update, delete on public.food_barcode_catalog from anon, authenticated');
    // Не должно быть прямого anon-insert в новую таблицу claim'ов.
    expect(sql).not.toMatch(/create policy[^;]*for insert/i);
  });

  it('миграция: barcode — обычный unique-индекс (PostgREST on_conflict), не partial', () => {
    const sql = read('supabase/migrations/20261220_food_catalog.sql');
    expect(sql).toMatch(
      /create unique index if not exists food_products_barcode_uq\s+on public\.food_products\(barcode\);/,
    );
    expect(sql).not.toMatch(/food_products_barcode_uq[^;]*where\s+barcode\s+is\s+not\s+null/i);
  });

  it('миграция: legacy food_barcode_catalog идемпотентно переносится как community/accepted/confidence=50 с честными null', () => {
    const sql = read('supabase/migrations/20261220_food_catalog.sql');
    expect(sql).toContain('from public.food_barcode_catalog');
    expect(sql).toContain("'legacy:' || (l.j ->> 'barcode')");
    expect(sql).toMatch(/'community',\s*'accepted',\s*50,/);
    expect(sql).toContain('on conflict do nothing');
    expect(sql).toMatch(/not exists \(\s*select 1\s+from public\.food_claims fc/i);
    expect(sql).toMatch(/coalesce\(j ->> 'kcal', ''\)[\s\S]*?::numeric/);
    expect(sql).toMatch(/jsonb_typeof\(j -> 'micros'\) = 'object'/);
    expect(sql).toContain("case when jsonb_typeof(j -> 'micros') = 'object' then j -> 'micros' else '{}'::jsonb end");
  });

  it('edge food-search: только RPC, без секретов в ответе, null вместо 0 и без debug/сырых ошибок', () => {
    const fn = read('supabase/functions/food-search/index.ts');
    expect(fn).toContain('rpc/food_search');
    expect(fn).toContain('method_not_allowed');
    expect(fn).toContain('backend_not_configured');
    expect(fn).not.toMatch(/serviceKey\s*[,)]/i);
    expect(fn).toContain('function numOrNull');
    expect(fn).toMatch(/kcal:\s*numOrNull\(r\.kcal\)/);
    expect(fn).toMatch(/protein:\s*numOrNull\(r\.protein\)/);
    expect(fn).toMatch(/fat:\s*numOrNull\(r\.fat\)/);
    expect(fn).toMatch(/carbs:\s*numOrNull\(r\.carbs\)/);
    expect(fn).toMatch(/fiber:\s*numOrNull\(r\.fiber\)/);
    expect(fn).not.toContain('debug');
    expect(fn).not.toContain('rpc_http_');
    expect(fn).toContain('upstream_error');
    expect(fn).toContain('console.error');
  });

  it('edge food-contribute: EAN-чексумма, Atwater/диапазоны, honest nulls, on_conflict и service role', () => {
    const fn = read('supabase/functions/food-contribute/index.ts');
    expect(fn).toContain('isValidEan');
    expect(fn).toContain('invalid_barcode_checksum');
    expect(fn).toContain('macro_sum_too_high');
    expect(fn).toContain('atwater');
    expect(fn).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(fn).toContain('food_products?on_conflict=barcode');
    expect(fn).toContain('food_products?on_conflict=id');
    expect(fn).toContain('food_claims');
    expect(fn).toContain(
      "const status = barcode && nameSane && validation.complete && !badAtwater ? 'accepted' : 'pending';",
    );
    expect(fn).toContain('verified: false');
    // Неполные КБЖУ допустимы как null и всегда pending, без принудительных 0.
    expect(fn).not.toContain('kcal_required');
    expect(fn).not.toContain('macros_required');
    expect(fn).toMatch(/product_id: resolvedProductId,\s*per,\s*kcal,\s*protein,\s*fat,\s*carbs,\s*fiber,/);
    // Ошибки upstream не пробрасываются клиенту.
    expect(fn).not.toContain('debug:');
    expect(fn).not.toContain('product_http_');
    expect(fn).not.toContain('claim_http_');
    expect(fn).not.toMatch(/detail:\s*String/);
    expect(fn).toContain('product_write_failed');
    expect(fn).toContain('claim_write_failed');
    expect(fn).toContain('console.error');
  });

  it('edge food-contribute: input hardening и best-effort антиабуз', () => {
    const fn = read('supabase/functions/food-contribute/index.ts');
    expect(fn).toContain('MAX_BODY_BYTES');
    expect(fn).toContain('payload_too_large');
    expect(fn).toContain('MAX_MICROS_KEYS');
    expect(fn).toContain('MAX_ALIASES');
    expect(fn).toContain('ALLOWED_SOURCES');
    expect(fn).toContain("error: 'invalid_source'");
    expect(fn).toContain("error: 'invalid_per'");
    expect(fn).toContain("error: 'invalid_micros'");
    expect(fn).toContain("error: 'invalid_aliases'");
    expect(fn).toContain("error: 'invalid_source_url'");
    expect(fn).toContain('verified: false');
  });

  it('edge food-card-import: разбирает текст без запросов к маркетплейсам, null вместо 0 и ok=false при неполном per100', () => {
    const fn = read('supabase/functions/food-card-import/index.ts');
    expect(fn).toContain('parse');
    expect(fn).toContain('на порцию');
    expect(fn).toContain('пересчитано на 100 г');
    expect(fn).toContain('Atwater');
    expect(fn).toMatch(/kcal:\s*kcalRawNum == null \? null :/);
    expect(fn).toMatch(/protein:\s*protein == null \? null :/);
    expect(fn).toMatch(/fat:\s*fat == null \? null :/);
    expect(fn).toMatch(/carbs:\s*carbs == null \? null :/);
    expect(fn).not.toMatch(/\?\?\s*0\b/);
    expect(fn).toContain('const complete = pKcal !== null && pProtein !== null && pFat !== null && pCarbs !== null;');
    expect(fn).toContain('const ok = complete && errors.length === 0;');
    // Ккал не выводится из БЖУ (иначе неполная карточка становится ok:true).
    expect(fn).not.toContain('4 * per100.protein');
    expect(fn).not.toContain('рассчитана по БЖУ');
    expect(fn).toContain('MAX_TEXT_LENGTH = 8000');
    expect(fn).toContain('payload_too_large');
    expect(fn).toContain('text_too_long');
    // Никаких fetch к Ozon/WB — только переданный пользователем текст.
    expect(fn).not.toContain('fetch(');
    expect(fn).not.toContain('ozon.ru');
    expect(fn).not.toContain('wildberries');
  });

  it('клиент: remote-поиск и вклад идут через edge-функции, legacy-поиск не сломан', () => {
    const remote = read('src/engines/food-catalog-remote.ts');
    expect(remote).toContain('/functions/v1/${fn}');
    expect(remote).toContain('food-search');
    expect(remote).toContain('food-contribute');
    expect(remote).toContain('food-card-import');
    const legacy = read('src/engines/food-barcode-catalog.engine.ts');
    expect(legacy).toContain('food_barcode_catalog');
    expect(legacy).toContain('contributeFoodClaim');
    const shard = read('scripts/build-food-shard.mjs');
    expect(shard).toContain('ru-top.json');
    expect(shard).toContain('RU_RETAIL_FOODS');
  });
});
