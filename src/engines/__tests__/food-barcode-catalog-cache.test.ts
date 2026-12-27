/**
 * food-barcode-catalog-cache.test.ts — замки кэша/дедупликации общей базы штрихкодов.
 *
 * Повторные одинаковые поиски и сканы не должны каждый раз ходить в Supabase:
 * кэш по штрихкоду (попадание 10 мин / промах 60 с), кэш поисковых запросов (2 мин, ≤40),
 * склейка одновременных одинаковых запросов и дедупликация одинаковых успешных POST.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OFFProduct } from '../openfoodfacts.engine';

type CatalogModule = typeof import('../food-barcode-catalog.engine');

const BASE_TIME = new Date('2026-12-27T12:00:00.000Z');

const OFF_ROW = {
  barcode: '4600680251387',
  name: 'Овсянка по-новому',
  brand: 'Ясно',
  kcal: 370,
  protein: 11,
  fat: 6.2,
  carbs: 63,
  fiber: 8,
  serving_size: '100 г',
  category: 'cereal',
};

function okResponse(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
}

function product(over: Partial<OFFProduct> = {}): OFFProduct {
  return {
    id: '4600680251387',
    barcode: '4600680251387',
    name: 'Овсянка по-новому',
    brand: 'Ясно',
    category: 'cereal',
    kcal: 370,
    protein: 11,
    fat: 6.2,
    carbs: 63,
    fiber: 8,
    servingSize: '100 г',
    cachedAt: BASE_TIME.getTime(),
    ...over,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let mod: CatalogModule;
let fetchMock: ReturnType<typeof vi.fn>;

async function loadCatalogModule(): Promise<CatalogModule> {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  return import('../food-barcode-catalog.engine');
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(BASE_TIME);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  mod = await loadCatalogModule();
  mod._resetFoodBarcodeCatalogCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('searchSharedBarcode', () => {
  it('повторный тот же штрихкод → один запрос; другой код → новый запрос', async () => {
    fetchMock.mockResolvedValueOnce(okResponse([OFF_ROW])).mockResolvedValueOnce(okResponse([]));

    const first = await mod.searchSharedBarcode('4600680251387');
    const second = await mod.searchSharedBarcode(' 4600-6802-51387 ');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({
      barcode: '4600680251387',
      name: 'Овсянка по-новому',
      brand: 'Ясно',
      kcal: 370,
    });
    expect(second).toEqual(first);
    expect(String(fetchMock.mock.calls[0][0])).toContain('barcode=eq.4600680251387');

    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('barcode=eq.4610009511207');
  });

  it('отрицательный результат (пусто) тоже кэшируется и живёт 60 с', async () => {
    fetchMock.mockResolvedValue(okResponse([]));

    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + mod.BARCODE_MISS_CACHE_TTL_MS - 1);
    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('попадание живёт 10 минут, затем запрос повторяется', async () => {
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));

    const first = await mod.searchSharedBarcode('4600680251387');
    expect(first?.name).toBe('Овсянка по-новому');

    vi.setSystemTime(Date.now() + mod.BARCODE_CACHE_TTL_MS - 1);
    const cached = await mod.searchSharedBarcode('4600680251387');
    expect(cached).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    await mod.searchSharedBarcode('4600680251387');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('одновременные одинаковые запросы склеиваются в один fetch', async () => {
    const d = deferred<Response>();
    fetchMock.mockReturnValue(d.promise);

    const p1 = mod.searchSharedBarcode('4600680251387');
    const p2 = mod.searchSharedBarcode(' 4600 6802 51387 ');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    d.resolve(okResponse([OFF_ROW]));
    const [a, b] = await Promise.all([p1, p2]);
    expect(a).toMatchObject({ barcode: '4600680251387', name: 'Овсянка по-новому' });
    expect(b).toEqual(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Результат закэширован: следующий вызов уже не идёт в сеть.
    expect(await mod.searchSharedBarcode('4600680251387')).toEqual(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ошибка сети/HTTP не кэшируется — следующий вызов пробует снова', async () => {
    fetchMock
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(okResponse(null, false))
      .mockResolvedValueOnce(okResponse([OFF_ROW]));

    expect(await mod.searchSharedBarcode('4600680251387')).toBeNull();
    expect(await mod.searchSharedBarcode('4600680251387')).toBeNull();
    const third = await mod.searchSharedBarcode('4600680251387');
    expect(third?.name).toBe('Овсянка по-новому');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    expect(await mod.searchSharedBarcode('4600680251387')).toEqual(third);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('barcodeCache ограничен BARCODE_CACHE_MAX_ENTRIES и вытесняет самый старый штрихкод', async () => {
    fetchMock.mockResolvedValue(okResponse([]));
    const cap = mod.BARCODE_CACHE_MAX_ENTRIES;
    expect(cap).toBe(200);
    const code = (i: number) => String(4600000000000 + i);

    for (let i = 0; i < cap; i++) {
      expect(await mod.searchSharedBarcode(code(i))).toBeNull();
    }
    expect(fetchMock).toHaveBeenCalledTimes(cap);

    // 201-й код вытесняет первый.
    await mod.searchSharedBarcode(code(cap));
    expect(fetchMock).toHaveBeenCalledTimes(cap + 1);

    // Вытесненный первый код снова идёт в сеть, свежие — из кэша.
    await mod.searchSharedBarcode(code(0));
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2);
    await mod.searchSharedBarcode(code(cap));
    await mod.searchSharedBarcode(code(cap - 1));
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2);
  });

  it('часы откатились назад — кэш попадания и промаха не считается свежим', async () => {
    fetchMock.mockResolvedValueOnce(okResponse([OFF_ROW])).mockResolvedValueOnce(okResponse([OFF_ROW]));
    const t0 = Date.now();
    await mod.searchSharedBarcode('4600680251387');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(t0 - 60_000);
    await mod.searchSharedBarcode('4600680251387');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // То же для отрицательного кэша.
    const t1 = Date.now();
    fetchMock.mockResolvedValue(okResponse([]));
    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    vi.setSystemTime(t1 - 60_000);
    expect(await mod.searchSharedBarcode('4610009511207')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('searchSharedCatalogByName', () => {
  it('повторный тот же запрос (с нормализацией пробелов) → один fetch; лимит входит в ключ', async () => {
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));

    const first = await mod.searchSharedCatalogByName('овсянка');
    const second = await mod.searchSharedCatalogByName('  овсянка  ');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ barcode: '4600680251387', kcal: 370 });
    expect(second).toEqual(first);
    expect(String(fetchMock.mock.calls[0][0])).toContain('limit=12');

    await mod.searchSharedCatalogByName('овсянка', 5);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('limit=5');

    // Лимит клампится к 30 — 30 и 99 дают один и тот же ключ кэша.
    await mod.searchSharedCatalogByName('овсянка', 99);
    await mod.searchSharedCatalogByName('овсянка', 30);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[2][0])).toContain('limit=30');

    await mod.searchSharedCatalogByName('творог');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('одновременные одинаковые запросы склеиваются в один fetch', async () => {
    const d = deferred<Response>();
    fetchMock.mockReturnValue(d.promise);

    const p1 = mod.searchSharedCatalogByName('творог');
    const p2 = mod.searchSharedCatalogByName('творог', 12);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    d.resolve(okResponse([OFF_ROW]));
    const [a, b] = await Promise.all([p1, p2]);
    expect(a).toHaveLength(1);
    expect(b).toEqual(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await mod.searchSharedCatalogByName('творог');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('кэш живёт 2 минуты, затем запрос повторяется', async () => {
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));
    await mod.searchSharedCatalogByName('творог');

    vi.setSystemTime(Date.now() + mod.QUERY_CACHE_TTL_MS - 1);
    await mod.searchSharedCatalogByName('творог');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    await mod.searchSharedCatalogByName('творог');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('кэш ограничен 40 записями и вытесняет самый старый запрос', async () => {
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));
    const cap = mod.QUERY_CACHE_MAX_ENTRIES;
    expect(cap).toBe(40);

    for (let i = 0; i < cap; i++) {
      await mod.searchSharedCatalogByName(`товар ${i}`);
    }
    expect(fetchMock).toHaveBeenCalledTimes(cap);

    await mod.searchSharedCatalogByName('товар extra');
    expect(fetchMock).toHaveBeenCalledTimes(cap + 1);

    // Самый старый запрос вытеснен и снова идёт в сеть, а свежие — из кэша.
    await mod.searchSharedCatalogByName('товар 0');
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2);

    await mod.searchSharedCatalogByName('товар extra');
    await mod.searchSharedCatalogByName(`товар ${cap - 1}`);
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2);
  });

  it('ошибка HTTP не кэшируется, а пустая выдача кэшируется', async () => {
    fetchMock
      .mockResolvedValueOnce(okResponse(null, false))
      .mockResolvedValueOnce(okResponse([]))
      .mockResolvedValueOnce(okResponse([{ ...OFF_ROW, kcal: 0 }]));

    expect(await mod.searchSharedCatalogByName('творог')).toEqual([]);
    expect(await mod.searchSharedCatalogByName('творог')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Отрицательный результат закэширован — повтор не идёт в сеть.
    expect(await mod.searchSharedCatalogByName('творог')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Строки без КБЖУ отфильтрованы; пустой после фильтра ответ тоже кэшируется.
    expect(await mod.searchSharedCatalogByName('кефир')).toEqual([]);
    expect(await mod.searchSharedCatalogByName('кефир')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('часы откатились назад — кэш поискового запроса не считается свежим', async () => {
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));
    const t0 = Date.now();
    expect(await mod.searchSharedCatalogByName('творог')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(t0 - 60_000);
    expect(await mod.searchSharedCatalogByName('творог')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('saveSharedBarcode', () => {
  it('одинаковый товар дважды → один POST и true оба раза', async () => {
    fetchMock.mockResolvedValue(okResponse(null));

    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(await mod.saveSharedBarcode(product({ barcode: ' 4600-6802-51387 ' }))).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://proj.supabase.co/rest/v1/food_barcode_catalog');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toMatchObject({
      apikey: 'anon',
      Authorization: 'Bearer anon',
      'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      barcode: '4600680251387',
      name: 'Овсянка по-новому',
      brand: 'Ясно',
      kcal: 370,
      protein: 11,
      fat: 6.2,
      carbs: 63,
      fiber: 8,
      serving_size: '100 г',
      category: 'cereal',
    });
  });

  it('изменился payload (ккал) → новый POST; нормализованные поля дают тот же sig', async () => {
    fetchMock.mockResolvedValue(okResponse(null));

    await mod.saveSharedBarcode(product({ kcal: 370 }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await mod.saveSharedBarcode(product({ kcal: 380 }));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // brand: undefined → null — новый payload (раньше был бренд).
    await mod.saveSharedBarcode(product({ kcal: 380, brand: undefined, name: '  Овсянка по-новому ' }));
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // brand: '' → null и пробелы по краям имени срезаются — тот же sig, POST не нужен.
    await mod.saveSharedBarcode(product({ kcal: 380, brand: '', name: 'Овсянка по-новому' }));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('res.ok=false не считается сохранением — следующий вызов POSTит снова', async () => {
    fetchMock.mockResolvedValueOnce(okResponse(null, false)).mockResolvedValueOnce(okResponse(null, true));

    expect(await mod.saveSharedBarcode(product())).toBe(false);
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('исключение fetch не кэшируется — следующий вызов пробует снова', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(okResponse(null));

    expect(await mod.saveSharedBarcode(product())).toBe(false);
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('дедупликация живёт 30 минут, затем POST повторяется', async () => {
    fetchMock.mockResolvedValue(okResponse(null));

    expect(await mod.saveSharedBarcode(product())).toBe(true);
    vi.setSystemTime(Date.now() + mod.SAVE_DEDUPE_WINDOW_MS - 1);
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('одновременные одинаковые сохранения склеиваются в один POST', async () => {
    const d = deferred<Response>();
    fetchMock.mockReturnValue(d.promise);

    const p1 = mod.saveSharedBarcode(product());
    const p2 = mod.saveSharedBarcode(product());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    d.resolve(okResponse(null));
    expect(await Promise.all([p1, p2])).toEqual([true, true]);

    // Успешное сохранение запомнено — повтор не идёт в сеть.
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('валидация длины штрихкода сохранена', async () => {
    expect(await mod.saveSharedBarcode(product({ barcode: '12345', id: '12345' }))).toBe(false);
    expect(await mod.saveSharedBarcode(product({ barcode: '', id: '' }))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('savedSig ограничен SAVED_SIG_MAX_ENTRIES и вытесняет самый старый штрихкод', async () => {
    fetchMock.mockResolvedValue(okResponse(null));
    const cap = mod.SAVED_SIG_MAX_ENTRIES;
    expect(cap).toBe(200);
    const code = (i: number) => String(4600000000000 + i);
    const byCode = (i: number) => product({ id: code(i), barcode: code(i) });

    for (let i = 0; i < cap; i++) {
      expect(await mod.saveSharedBarcode(byCode(i))).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalledTimes(cap);

    // 201-й штрихкод вытесняет первый из savedSig.
    expect(await mod.saveSharedBarcode(byCode(cap))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(cap + 1);

    // Первый снова POSTит (его sig вытеснен), свежий 201-й — дедуплицируется.
    expect(await mod.saveSharedBarcode(byCode(0))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2);
    expect(await mod.saveSharedBarcode(byCode(cap))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2);
  });

  it('часы откатились назад — дедупликация сохранения не пропускает POST', async () => {
    fetchMock.mockResolvedValue(okResponse(null));
    const t0 = Date.now();
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(t0 - 60_000);
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Новый успешный POST запомнен от нового времени — повтор снова дедуплицируется.
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('успешное сохранение сбрасывает негативный кэш штрихкода и кэш поисков', async () => {
    fetchMock.mockResolvedValue(okResponse([]));

    // Негативный кэш штрихкода.
    expect(await mod.searchSharedBarcode('4600680251387')).toBeNull();
    expect(await mod.searchSharedBarcode('4600680251387')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Кэш пустого поиска по названию.
    expect(await mod.searchSharedCatalogByName('овсянка')).toEqual([]);
    expect(await mod.searchSharedCatalogByName('овсянка')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Сохранение товара в общую базу (POST).
    fetchMock.mockResolvedValueOnce(okResponse(null));
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [saveUrl, saveInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(saveUrl).toBe('https://proj.supabase.co/rest/v1/food_barcode_catalog');
    expect(saveInit.method).toBe('POST');

    // После успешного POST оба кэша инвалидированы: поиск снова идёт в сеть.
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));
    const afterSave = await mod.searchSharedBarcode('4600680251387');
    expect(afterSave?.name).toBe('Овсянка по-новому');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(await mod.searchSharedCatalogByName('овсянка')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('неуспешное сохранение не сбрасывает кэши', async () => {
    fetchMock.mockResolvedValueOnce(okResponse([])).mockResolvedValueOnce(okResponse(null, false));

    expect(await mod.searchSharedBarcode('4600680251387')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(await mod.saveSharedBarcode(product())).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Негативный кэш штрихкода на месте — повторный поиск не идёт в сеть.
    expect(await mod.searchSharedBarcode('4600680251387')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('окружение и сброс кэша', () => {
  it('без Supabase (пустые env) в сеть не ходит', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const unconf = await import('../food-barcode-catalog.engine');

    expect(await unconf.searchSharedBarcode('4600680251387')).toBeNull();
    expect(await unconf.searchSharedCatalogByName('овсянка')).toEqual([]);
    expect(await unconf.saveSharedBarcode(product())).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('_resetFoodBarcodeCatalogCacheForTests очищает кэши и дедупликацию', async () => {
    fetchMock.mockResolvedValue(okResponse([OFF_ROW]));

    expect((await mod.searchSharedBarcode('4600680251387'))?.name).toBe('Овсянка по-новому');
    expect(await mod.searchSharedCatalogByName('овсянка')).toHaveLength(1);
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    mod._resetFoodBarcodeCatalogCacheForTests();

    await mod.searchSharedBarcode('4600680251387');
    await mod.searchSharedCatalogByName('овсянка');
    await mod.saveSharedBarcode(product());
    expect(fetchMock).toHaveBeenCalledTimes(6);

    // После сброса и повторного успешного сохранения дедупликация снова работает.
    expect(await mod.saveSharedBarcode(product())).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
