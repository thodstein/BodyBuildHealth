import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  contributeFoodClaim,
  importFoodCardRemote,
  isFoodCatalogRemoteConfigured,
  searchFoodCatalogRemote,
} from '../food-catalog-remote';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubEnv() {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
}

describe('food-catalog-remote', () => {
  it('без Supabase не ходит в сеть и возвращает безопасный отказ', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(mod.isFoodCatalogRemoteConfigured()).toBe(false);
    expect(await mod.searchFoodCatalogRemote('творог')).toEqual({ ok: false, items: [], sources: [] });
    expect((await mod.contributeFoodClaim({ name: 'Творог', kcal: 121, protein: 16, fat: 5, carbs: 3 })).ok).toBe(
      false,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('food-search: маппит товары и передаёт barcode', async () => {
    stubEnv();
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: 'p:4810268033827',
            barcode: '4810268033827',
            name: 'Творог Савушкин 5%',
            brand: 'Савушкин',
            kcal: 121,
            protein: 16,
            fat: 5,
            carbs: 3,
            source: 'label',
            verified: true,
            trust: 'verified',
            serving_g: 200,
          },
        ],
        sources: ['label'],
      }),
    });
    vi.stubGlobal('fetch', fetchSpy);
    const res = await mod.searchFoodCatalogRemote('4810268033827', 5);
    expect(res.ok).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      name: 'Творог Савушкин 5%',
      kcal: 121,
      source: 'label',
      verified: true,
      trust: 'verified',
    });
    expect(res.items[0].fiber).toBeUndefined();
    const called = fetchSpy.mock.calls[0];
    expect(String(called[0])).toContain('/functions/v1/food-search');
    const body = JSON.parse(String((called[1] as RequestInit).body));
    expect(body.barcode).toBe('4810268033827');
    expect(body.query).toBe('');
  });

  it('food-search: пропускает неполные/битые КБЖУ и не подставляет fiber=0', async () => {
    stubEnv();
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: 'ok1',
            barcode: '4600000000001',
            name: 'С клетчаткой',
            kcal: 100,
            protein: 10,
            fat: 2,
            carbs: 5,
            fiber: 4,
          },
          {
            id: 'ok2',
            barcode: '4600000000002',
            name: 'Без клетчатки',
            kcal: 80,
            protein: 8,
            fat: 1,
            carbs: 6,
          },
          { id: 'bad1', name: 'Без белка', kcal: 100, fat: 2, carbs: 5 },
          { id: 'bad2', name: 'NaN', kcal: 'abc', protein: 1, fat: 1, carbs: 1 },
          { id: 'bad3', name: 'Отрицательный жир', kcal: 100, protein: 1, fat: -1, carbs: 1 },
          { id: 'bad4', name: 'Null carbs', kcal: 100, protein: 1, fat: 1, carbs: null },
          { id: 'bad5', name: 'Пустой белок', kcal: 100, protein: '', fat: 1, carbs: 1 },
        ],
        sources: ['label'],
      }),
    });
    vi.stubGlobal('fetch', fetchSpy);
    const res = await mod.searchFoodCatalogRemote('творог', 5);
    expect(res.ok).toBe(true);
    expect(res.items.map((i) => i.name)).toEqual(['С клетчаткой', 'Без клетчатки']);
    expect(res.items[0].fiber).toBe(4);
    expect(res.items[1].fiber).toBeUndefined();
    expect(res.items[1]).toMatchObject({ kcal: 80, protein: 8, fat: 1, carbs: 6 });
  });

  it('food-contribute: возвращает статус модерации', async () => {
    stubEnv();
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, status: 'accepted', verified: false, productId: 'p:1', claimId: 7 }),
    });
    vi.stubGlobal('fetch', fetchSpy);
    const res = await mod.contributeFoodClaim({
      barcode: '4810268033827',
      name: 'Творог',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
      source: 'label',
    });
    expect(res).toMatchObject({ ok: true, status: 'accepted', verified: false, productId: 'p:1', claimId: 7 });
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/functions/v1/food-contribute');
  });

  it('food-card-import: отдаёт разобранный черновик', async () => {
    stubEnv();
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          name: 'Протеин',
          per100: { kcal: 400, protein: 76.7, fat: 6.7, carbs: 3.3 },
          servingG: 30,
          warnings: ['Значения были на порцию 30 г — пересчитано на 100 г'],
          confidence: 1,
          source: 'card_text',
        }),
      }),
    );
    const res = await mod.importFoodCardRemote('Протеин …');
    expect(res.ok).toBe(true);
    expect(res.per100?.kcal).toBe(400);
    expect(res.servingG).toBe(30);
    expect(res.warnings?.[0]).toMatch(/порцию/);
    expect(res.fiber).toBeUndefined();
  });

  it('food-card-import: неполный per100 → ok:false, per100 undefined; fiber null не становится 0', async () => {
    stubEnv();
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          name: 'Протеин',
          per100: { kcal: 400, protein: 76.7, fat: null, carbs: 3.3 },
          servingG: 30,
          fiber: null,
          confidence: 0.75,
        }),
      }),
    );
    const res = await mod.importFoodCardRemote('Протеин …');
    expect(res.ok).toBe(false);
    expect(res.per100).toBeUndefined();
    expect(res.fiber).toBeUndefined();
    expect(res.error).toBe('incomplete_per100');
  });

  it('food-card-import: ok без per100 не считается успешным черновиком', async () => {
    stubEnv();
    vi.resetModules();
    const mod = await import('../food-catalog-remote');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, name: 'Протеин' }),
      }),
    );
    const res = await mod.importFoodCardRemote('Протеин …');
    expect(res.ok).toBe(false);
    expect(res.per100).toBeUndefined();
    expect(res.error).toBe('incomplete_per100');
  });

  it('конфиг определяется по env', () => {
    stubEnv();
    expect(typeof isFoodCatalogRemoteConfigured()).toBe('boolean');
  });
});

describe('food-barcode-catalog (клиент каталога 2.0)', () => {
  const validProduct = {
    id: 'off:4810268033827',
    barcode: '4810268033827',
    name: 'Творог Савушкин 5%',
    brand: 'Савушкин',
    category: 'dairy',
    kcal: 121,
    protein: 16,
    fat: 5,
    carbs: 3,
    fiber: 2,
    servingSize: '100 г',
    cachedAt: 1,
  };

  it('searchSharedBarcode сначала спрашивает новый каталог по точному штрихкоду и не выдумывает fiber', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: 'p:4810268033827',
            barcode: '4810268033827',
            name: 'Творог из нового каталога',
            kcal: 121,
            protein: 16,
            fat: 5,
            carbs: 3,
          },
        ],
        sources: ['label'],
      }),
    });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    const res = await mod.searchSharedBarcode('4810268033827');
    expect(res).toMatchObject({
      barcode: '4810268033827',
      name: 'Творог из нового каталога',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
    });
    expect(res?.fiber).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/functions/v1/food-search');
  });

  it('searchSharedBarcode падает в legacy, если food-search недоступен или пуст', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [
          {
            barcode: '4810268033827',
            name: 'Творог из legacy',
            kcal: 121,
            protein: 16,
            fat: 5,
            carbs: 3,
            serving_size: '100 г',
            category: 'dairy',
          },
        ],
      });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    const res = await mod.searchSharedBarcode('4810268033827');
    expect(res).toMatchObject({
      barcode: '4810268033827',
      name: 'Творог из legacy',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
    });
    expect(res?.fiber).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/functions/v1/food-search');
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/rest/v1/food_barcode_catalog');
  });

  it('searchSharedBarcode: неполный ответ нового каталога не даёт нулей, идёт фолбэк', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          items: [{ id: 'p:bad', barcode: '4810268033827', name: 'Без жира', kcal: 121, protein: 16, carbs: 3 }],
          sources: [],
        }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    await expect(mod.searchSharedBarcode('4810268033827')).resolves.toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/rest/v1/food_barcode_catalog');
  });

  it('mapRow: пропуск/отрицательные макросы → null, явные нули остаются incomplete-продуктом', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [], sources: [] }) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ barcode: '4810268033827', name: 'Без жира', kcal: 121, protein: 16, carbs: 3 }],
      });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    await expect(mod.searchSharedBarcode('4810268033827')).resolves.toBeNull();

    const fetchSpy2 = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [], sources: [] }) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ barcode: '4810268033827', name: 'Вода', kcal: 0, protein: 0, fat: 0, carbs: 0 }],
      });
    vi.stubGlobal('fetch', fetchSpy2);
    vi.resetModules();
    const mod2 = await import('../food-barcode-catalog.engine');
    const water = await mod2.searchSharedBarcode('4810268033827');
    expect(water).toMatchObject({ barcode: '4810268033827', name: 'Вода', kcal: 0, protein: 0, fat: 0, carbs: 0 });
    expect(water?.fiber).toBeUndefined();
  });

  it('saveSharedBarcode: при отказе food-contribute пишет в legacy-таблицу', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ ok: false, error: 'edge_down' }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => null });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    await expect(mod.saveSharedBarcode(validProduct as any)).resolves.toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/functions/v1/food-contribute');
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/rest/v1/food_barcode_catalog');
    const body = JSON.parse(String((fetchSpy.mock.calls[1][1] as RequestInit).body));
    expect(body).toMatchObject({
      barcode: '4810268033827',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
      fiber: 2,
    });
  });

  it('saveSharedBarcode: сетевой сбой edge тоже уходит в legacy; успешный edge не дублирует', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => null });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    await expect(mod.saveSharedBarcode(validProduct as any)).resolves.toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/rest/v1/food_barcode_catalog');

    const fetchSpy2 = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, status: 'accepted' }) });
    vi.stubGlobal('fetch', fetchSpy2);
    vi.resetModules();
    const mod2 = await import('../food-barcode-catalog.engine');
    await expect(mod2.saveSharedBarcode(validProduct as any)).resolves.toBe(true);
    expect(fetchSpy2).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy2.mock.calls[0][0])).toContain('/functions/v1/food-contribute');
  });

  it('saveSharedBarcode: неполный продукт не отправляется с нулями', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    await expect(mod.saveSharedBarcode({ ...validProduct, protein: undefined } as any)).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('searchSharedCatalogByName: строки без КБЖУ отбрасываются, fiber не выдумывается', async () => {
    stubEnv();
    vi.resetModules();
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          barcode: '4601234567890',
          name: 'Творожок',
          brand: 'Самокат',
          kcal: 112,
          protein: 9.5,
          fat: 4.5,
          carbs: 8.2,
          serving_size: '130 г',
          category: 'dairy',
        },
        { barcode: '4601234567891', name: 'Без жира', kcal: 112, protein: 9.5, carbs: 8.2 },
      ],
    });
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('../food-barcode-catalog.engine');
    const res = await mod.searchSharedCatalogByName('Самокат');
    expect(res).toHaveLength(1);
    expect(res[0].name).toBe('Творожок');
    expect(res[0].fiber).toBeUndefined();
  });
});
