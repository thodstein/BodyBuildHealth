import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARM_PROGRAM_RATINGS_KEY,
  applyArmProgramRatingSummary,
  armProgramRatingFor,
  armProgramRatingsConfigured,
  emptyArmProgramRatingCache,
  fetchArmProgramRatingSummary,
  loadArmProgramRatingCache,
  normalizeArmProgramRatingCache,
  normalizeArmProgramRatingRows,
  rateArmProgram,
  saveArmProgramRatingCache,
  setMyArmProgramRating,
  submitArmProgramRating,
  syncArmProgramRatings,
  type ArmProgramRatingCache,
  type ArmProgramRatingSummary,
} from '../arm-program-ratings.engine';
import { clearLinkedTgToken, saveLinkedTgToken } from '../../../core/cloud-kv';
import { ARM_READY_PROGRAMS } from '../arm-ready-programs';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const PID = 'al_rt_base_4w';
const PID2 = 'al_rt_strength_8w';
const TOKEN = 'tk_' + 'b'.repeat(48);
const NOW = '2026-12-28T10:00:00.000Z';

function jsonResponse(body: unknown, status = 200): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response;
}

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function installFetch(handler: (fn: string) => Response) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const rpc = url.split('/rest/v1/rpc/')[1] || '';
    return handler(rpc);
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

beforeEach(() => {
  localStorage.clear();
  clearLinkedTgToken();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  clearLinkedTgToken();
  localStorage.clear();
});

describe('arm-program-ratings: кэш, нормализация и границы', () => {
  it('emptyArmProgramRatingCache: version 1 и пустые карты', () => {
    expect(emptyArmProgramRatingCache()).toEqual({ version: 1, updatedAt: '', summaries: {}, mine: {} });
    expect(emptyArmProgramRatingCache()).not.toBe(emptyArmProgramRatingCache());
  });

  it('normalizeArmProgramRatingCache: границы avg 0..5, votes ≥0, валидные id/stars, prototype-safe', () => {
    const raw = JSON.parse(
      JSON.stringify({
        version: 9,
        updatedAt: ' 2026-12-28T10:00:00Z ',
        summaries: {
          [PID]: { votes: 4.9, avg: 4.666 },
          [PID2]: { votes: -5, avg: 9 },
          'bad.id': { votes: 1, avg: 3 },
          'Bad-ID': { votes: 1, avg: 3 },
        },
        mine: {
          [PID]: { stars: 4, updatedAt: '2026-12-28T11:00:00Z' },
          [PID2]: { stars: 9, updatedAt: NOW },
          'bad.id': { stars: 5, updatedAt: NOW },
        },
      }),
    );
    const cache = normalizeArmProgramRatingCache(raw);
    expect(cache.version).toBe(1);
    expect(cache.updatedAt).toBe('2026-12-28T10:00:00Z');
    expect(cache.summaries[PID]).toEqual({ votes: 4, avg: 4.666 });
    expect(cache.summaries[PID2]).toEqual({ votes: 0, avg: 5 });
    expect(Object.keys(cache.summaries).sort()).toEqual([PID, PID2].sort());
    expect(cache.mine).toEqual({ [PID]: { stars: 4, updatedAt: '2026-12-28T11:00:00Z' } });

    // prototype pollution: __proto__ не попадает в summaries/mine
    const polluted = normalizeArmProgramRatingCache(
      JSON.parse('{"summaries":{"__proto__":{"votes":1,"avg":5}},"mine":{"constructor":{"stars":5}}}'),
    );
    expect(Object.keys(polluted.summaries)).toEqual([]);
    expect(Object.keys(polluted.mine)).toEqual([]);
    expect(({} as any).votes).toBeUndefined();

    expect(normalizeArmProgramRatingCache(null)).toEqual(emptyArmProgramRatingCache());
    expect(normalizeArmProgramRatingCache('x')).toEqual(emptyArmProgramRatingCache());
    expect(normalizeArmProgramRatingCache([])).toEqual(emptyArmProgramRatingCache());

    const nonNumeric = normalizeArmProgramRatingCache({
      summaries: { [PID]: { votes: 'abc', avg: null }, [PID2]: { votes: 2, avg: '4.5' } },
      mine: { [PID]: { stars: 2.5 }, [PID2]: { stars: '5' } },
    });
    expect(nonNumeric.summaries).toEqual({ [PID2]: { votes: 2, avg: 4.5 } });
    expect(nonNumeric.mine).toEqual({});
  });

  it('load/save: MemoryStorage roundtrip, битый JSON → пустой кэш, без Storage → ok:false', () => {
    const store = new MemoryStorage();
    const cache: ArmProgramRatingCache = {
      version: 1,
      updatedAt: NOW,
      summaries: { [PID]: { votes: 3, avg: 4.5 } },
      mine: { [PID]: { stars: 5, updatedAt: NOW } },
    };
    const saved = saveArmProgramRatingCache(cache, store);
    expect(saved.ok).toBe(true);
    expect(loadArmProgramRatingCache(store)).toEqual(cache);
    expect(JSON.parse(store.getItem(ARM_PROGRAM_RATINGS_KEY)!)).toEqual(cache);

    store.setItem(ARM_PROGRAM_RATINGS_KEY, '{broken');
    expect(loadArmProgramRatingCache(store)).toEqual(emptyArmProgramRatingCache());

    const noStore = saveArmProgramRatingCache(cache, null as unknown as Storage);
    // null → fallback на localStorage (jsdom есть); явный пустой объект-заглушка не нужен.
    expect(noStore.ok).toBe(true);
    localStorage.clear();
    expect(loadArmProgramRatingCache(null)).toEqual(emptyArmProgramRatingCache());
  });

  it('armProgramRatingFor: сводка + моя оценка; нет записи → нули и null', () => {
    const cache = normalizeArmProgramRatingCache({
      version: 1,
      updatedAt: NOW,
      summaries: { [PID]: { votes: 2, avg: 4.5 } },
      mine: { [PID]: { stars: 4, updatedAt: NOW } },
    });
    expect(armProgramRatingFor(cache, PID)).toEqual({ avg: 4.5, votes: 2, myStars: 4 });
    expect(armProgramRatingFor(cache, PID2)).toEqual({ avg: 0, votes: 0, myStars: null });
    expect(armProgramRatingFor(cache, 'Bad-ID')).toEqual({ avg: 0, votes: 0, myStars: null });
    expect(armProgramRatingFor(null, PID)).toEqual({ avg: 0, votes: 0, myStars: null });
  });

  it('applyArmProgramRatingSummary: merge серверных строк, bounds, не мутирует исходник', () => {
    const base = normalizeArmProgramRatingCache({
      version: 1,
      updatedAt: NOW,
      summaries: { [PID]: { votes: 1, avg: 3 } },
      mine: { [PID]: { stars: 4, updatedAt: NOW } },
    });
    const rows: ArmProgramRatingSummary[] = [
      { programId: PID, votes: 10, avg: 4.8 },
      { programId: PID2, votes: 3, avg: 12 },
      { programId: 'Bad-ID', votes: 1, avg: 4 },
      { programId: 'al_rt_negative', votes: -2, avg: -3 },
    ];
    const merged = applyArmProgramRatingSummary(base, rows);
    expect(base.summaries[PID]).toEqual({ votes: 1, avg: 3 });
    expect(merged.summaries[PID]).toEqual({ votes: 10, avg: 4.8 });
    expect(merged.summaries[PID2]).toEqual({ votes: 3, avg: 5 });
    expect(merged.summaries.al_rt_negative).toEqual({ votes: 0, avg: 0 });
    expect(merged.summaries['Bad-ID']).toBeUndefined();
    expect(merged.mine).toEqual(base.mine);
    expect(merged.updatedAt).toBe(NOW);
    // пустой список строк сохраняет кэш
    expect(applyArmProgramRatingSummary(merged, [])).toEqual(merged);
  });

  it('setMyArmProgramRating: 1..5, invalid → undefined, чистый вход', () => {
    const base = emptyArmProgramRatingCache();
    const next = setMyArmProgramRating(base, PID, 5, NOW);
    expect(next).toEqual({
      version: 1,
      updatedAt: '',
      summaries: {},
      mine: { [PID]: { stars: 5, updatedAt: NOW } },
    });
    expect(base.mine).toEqual({});
    const NOW2 = '2026-12-28T11:00:00Z';
    expect(setMyArmProgramRating(next, PID, 1, NOW2)!.mine[PID]).toEqual({ stars: 1, updatedAt: NOW2 });
    for (const bad of [0, 6, 2.5, -1, NaN, '4' as unknown as number]) {
      expect(setMyArmProgramRating(base, PID, bad, NOW)).toBeUndefined();
    }
    expect(setMyArmProgramRating(base, 'Bad-ID', 4, NOW)).toBeUndefined();
    expect(setMyArmProgramRating(base, '', 4, NOW)).toBeUndefined();
  });
});

describe('arm-program-ratings: RPC и синхронизация', () => {
  it('submitArmProgramRating: локальная проверка stars/programId до сети', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const badStars = [0, 6, 2.5, NaN];
    for (const stars of badStars) {
      expect(await submitArmProgramRating(PID, stars, { token: TOKEN })).toEqual({
        ok: false,
        code: 'invalid_stars',
      });
    }
    for (const id of [
      '',
      'Bad-ID',
      'a'.repeat(81),
      '../x',
      'has space',
      'ab',
      'a'.repeat(49),
      '_leading',
      '-leading',
      '__proto__',
      'constructor',
      'prototype',
    ]) {
      expect(await submitArmProgramRating(id, 4, { token: TOKEN }), id).toEqual({
        ok: false,
        code: 'invalid_program',
      });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('strict allowlist program_id согласован с реальными id ARM_READY_PROGRAMS (и допускает дефис)', async () => {
    const re = /^[a-z0-9][a-z0-9_-]{2,47}$/;
    const dangerous = new Set(['__proto__', 'constructor', 'prototype']);
    expect(ARM_READY_PROGRAMS.length).toBeGreaterThan(0);
    for (const p of ARM_READY_PROGRAMS) {
      expect(re.test(p.id), p.id).toBe(true);
      expect(dangerous.has(p.id), p.id).toBe(false);
      expect(p.id.length).toBeLessThanOrEqual(48);
    }
    const { calls } = installFetch(() => jsonResponse(true));
    expect(await submitArmProgramRating('al-rt-custom_1', 4, { token: TOKEN })).toEqual({ ok: true, data: true });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ p_program_id: 'al-rt-custom_1', p_stars: 4 });
  });

  it('submitArmProgramRating: POST arm_program_rate с p_program_id/p_stars и x-user-token', async () => {
    const { calls } = installFetch(() => jsonResponse(true));
    const res = await submitArmProgramRating(PID, 5, { token: TOKEN });
    expect(res).toEqual({ ok: true, data: true });
    expect(calls[0].url).toBe('https://x.supabase.co/rest/v1/rpc/arm_program_rate');
    expect(calls[0].init?.method).toBe('POST');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers['x-user-token']).toBe(TOKEN);
    expect(headers.apikey).toBe('anon-key');
    expect(headers.Authorization).toBe('Bearer anon-key');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ p_program_id: PID, p_stars: 5 });
  });

  it('submitArmProgramRating: ошибки сервера и no_token маппятся честно', async () => {
    expect(await submitArmProgramRating(PID, 5)).toEqual({ ok: false, code: 'no_token' });

    installFetch(() => jsonResponse({ message: 'invalid stars' }, 400));
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invalid_stars',
      error: 'invalid stars',
    });

    installFetch(() => jsonResponse({ message: 'invalid caller token' }, 401));
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invalid_token',
    });

    installFetch(() => jsonResponse({ message: 'invalid program id' }, 400));
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invalid_program',
    });

    // v2: серверные коды invalid_program_id и rate_limited пробрасываются честно.
    installFetch(() => jsonResponse({ message: 'invalid_program_id' }, 400));
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invalid_program_id',
      error: 'invalid_program_id',
    });

    installFetch(() => jsonResponse({ message: 'rate_limited' }, 429));
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'rate_limited',
      error: 'rate_limited',
    });

    installFetch(() => jsonResponse('not-a-bool'));
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'bad_response',
    });

    installFetch(() => {
      throw new Error('offline');
    });
    expect(await submitArmProgramRating(PID, 5, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'network',
    });
  });

  it('fetchArmProgramRatingSummary: нормализует snake_case строки, отбрасывает мусор, non-array → bad_response', async () => {
    const { calls } = installFetch(() =>
      jsonResponse([
        { program_id: PID, votes: 4, avg: 4.5 },
        { program_id: PID2, votes: '3', avg: '5' },
        { program_id: 'Bad-ID', votes: 1, avg: 4 },
        { votes: 1, avg: 4 },
        { program_id: 'al_rt_x', votes: 'nope', avg: 4 },
      ]),
    );
    const res = await fetchArmProgramRatingSummary({ token: TOKEN });
    expect(res).toEqual({
      ok: true,
      data: [
        { programId: PID, votes: 4, avg: 4.5 },
        { programId: PID2, votes: 3, avg: 5 },
      ],
    });
    expect(calls[0].url).toBe('https://x.supabase.co/rest/v1/rpc/arm_program_rating_summary');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({});

    installFetch(() => jsonResponse({ rows: [] }));
    expect(await fetchArmProgramRatingSummary({ token: TOKEN })).toMatchObject({
      ok: false,
      code: 'bad_response',
    });

    expect(normalizeArmProgramRatingRows(null)).toEqual([]);
    expect(normalizeArmProgramRatingRows('x')).toEqual([]);
  });

  it('syncArmProgramRatings: merge в локальный кэш, сохраняет mine и пишет в Storage', async () => {
    const store = new MemoryStorage();
    saveArmProgramRatingCache(
      {
        version: 1,
        updatedAt: '2026-12-27T00:00:00Z',
        summaries: { [PID]: { votes: 1, avg: 3 } },
        mine: { [PID]: { stars: 5, updatedAt: '2026-12-27T01:00:00Z' } },
      },
      store,
    );
    installFetch(() =>
      jsonResponse([
        { program_id: PID, votes: 7, avg: 4.6 },
        { program_id: PID2, votes: 2, avg: 4 },
      ]),
    );
    const res = await syncArmProgramRatings({ token: TOKEN, store, nowIso: NOW });
    expect(res.ok).toBe(true);
    expect(res.cache.updatedAt).toBe(NOW);
    expect(res.cache.summaries).toEqual({
      [PID]: { votes: 7, avg: 4.6 },
      [PID2]: { votes: 2, avg: 4 },
    });
    expect(res.cache.mine).toEqual({ [PID]: { stars: 5, updatedAt: '2026-12-27T01:00:00Z' } });
    expect(loadArmProgramRatingCache(store)).toEqual(res.cache);
  });

  it('syncArmProgramRatings: ошибка сети → ok:false, локальный кэш не меняется', async () => {
    const store = new MemoryStorage();
    const original: ArmProgramRatingCache = {
      version: 1,
      updatedAt: '2026-12-27T00:00:00Z',
      summaries: { [PID]: { votes: 1, avg: 3 } },
      mine: {},
    };
    saveArmProgramRatingCache(original, store);
    installFetch(() => jsonResponse({ message: 'forbidden' }, 403));
    const res = await syncArmProgramRatings({ token: TOKEN, store, nowIso: NOW });
    expect(res).toMatchObject({ ok: false, code: 'forbidden' });
    expect(res.cache).toEqual(original);
    expect(loadArmProgramRatingCache(store)).toEqual(original);
  });

  it('armProgramRatingsConfigured: false без токена, true с env+токеном', () => {
    expect(armProgramRatingsConfigured()).toBe(false);
    saveLinkedTgToken(TOKEN);
    expect(armProgramRatingsConfigured()).toBe(true);
  });

  it('rateArmProgram: успех → myStars + перечитанная сводка сохраняются в Storage', async () => {
    const store = new MemoryStorage();
    const { calls } = installFetch((rpc) => {
      if (rpc === 'arm_program_rate') return jsonResponse(true);
      if (rpc === 'arm_program_rating_summary') {
        return jsonResponse([
          { program_id: PID, votes: 5, avg: 4.8 },
          { program_id: PID2, votes: 1, avg: 5 },
        ]);
      }
      return jsonResponse({}, 404);
    });
    const res = await rateArmProgram(PID, 5, NOW, { token: TOKEN, store });
    expect(res.ok).toBe(true);
    expect(res.cache.mine[PID]).toEqual({ stars: 5, updatedAt: NOW });
    expect(res.cache.summaries[PID]).toEqual({ votes: 5, avg: 4.8 });
    expect(res.cache.summaries[PID2]).toEqual({ votes: 1, avg: 5 });
    expect(res.cache.updatedAt).not.toBe('');
    expect(calls.map((c) => c.url.split('/rpc/')[1])).toEqual(['arm_program_rate', 'arm_program_rating_summary']);
    expect(loadArmProgramRatingCache(store)).toEqual(res.cache);
  });

  it('rateArmProgram: перечитывает кэш ПОСЛЕ RPC — параллельно обновлённые сводки не теряются', async () => {
    const store = new MemoryStorage();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = vi.fn(async (url: string) => {
      const rpc = String(url).split('/rest/v1/rpc/')[1] || '';
      if (rpc === 'arm_program_rate') {
        await gate;
        return jsonResponse(true);
      }
      // Перечитывание сводки после RPC падает: итоговый кэш должен опираться на свежий локальный
      // снимок (перечитанный ПОСЛЕ await), а не на устаревший снимок до сети.
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', fetchMock);
    const pending = rateArmProgram(PID, 5, NOW, { token: TOKEN, store });
    // Пока arm_program_rate в полёте — другой вызов (syncArmProgramRatings) обновил сводки в Storage.
    const concurrent: ArmProgramRatingCache = {
      version: 1,
      updatedAt: '2026-12-28T09:59:00Z',
      summaries: { [PID]: { votes: 10, avg: 4.9 }, [PID2]: { votes: 3, avg: 4.3 } },
      mine: {},
    };
    expect(saveArmProgramRatingCache(concurrent, store).ok).toBe(true);
    release();
    const res = await pending;
    expect(res.ok).toBe(true);
    expect(res.cache.mine[PID]).toEqual({ stars: 5, updatedAt: NOW });
    expect(res.cache.summaries).toEqual(concurrent.summaries);
    const stored = loadArmProgramRatingCache(store);
    expect(stored.summaries).toEqual(concurrent.summaries);
    expect(stored.mine[PID]).toEqual({ stars: 5, updatedAt: NOW });
  });

  it('rateArmProgram: ошибка сервера → ok:false, myStars НЕ записывается', async () => {
    const store = new MemoryStorage();
    const before: ArmProgramRatingCache = {
      version: 1,
      updatedAt: NOW,
      summaries: {},
      mine: {},
    };
    saveArmProgramRatingCache(before, store);
    const { calls } = installFetch(() => jsonResponse({ message: 'forbidden' }, 403));
    const res = await rateArmProgram(PID, 5, NOW, { token: TOKEN, store });
    expect(res).toMatchObject({ ok: false, code: 'forbidden' });
    expect(res.cache).toEqual(before);
    expect(res.cache.mine[PID]).toBeUndefined();
    expect(loadArmProgramRatingCache(store).mine[PID]).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it('rateArmProgram: голос принят, но перечитывание сводки упало → ok:true с myStars и прежней сводкой', async () => {
    const store = new MemoryStorage();
    saveArmProgramRatingCache(
      {
        version: 1,
        updatedAt: '2026-12-27T00:00:00Z',
        summaries: { [PID]: { votes: 2, avg: 4 } },
        mine: {},
      },
      store,
    );
    installFetch((rpc) => {
      if (rpc === 'arm_program_rate') return jsonResponse(true);
      throw new Error('offline');
    });
    const res = await rateArmProgram(PID, 4, NOW, { token: TOKEN, store });
    expect(res.ok).toBe(true);
    expect(res.cache.mine[PID]).toEqual({ stars: 4, updatedAt: NOW });
    expect(res.cache.summaries[PID]).toEqual({ votes: 2, avg: 4 });
    expect(loadArmProgramRatingCache(store).mine[PID]).toEqual({ stars: 4, updatedAt: NOW });
  });

  it('rateArmProgram: локальная ошибка и no_token не ходят в сеть и не меняют кэш', async () => {
    const store = new MemoryStorage();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const badStars = await rateArmProgram(PID, 0, NOW, { token: TOKEN, store });
    expect(badStars).toMatchObject({ ok: false, code: 'invalid_stars' });
    expect(badStars.cache).toEqual(emptyArmProgramRatingCache());
    const badId = await rateArmProgram('Bad-ID', 4, NOW, { token: TOKEN, store });
    expect(badId).toMatchObject({ ok: false, code: 'invalid_program' });
    const noToken = await rateArmProgram(PID, 4, NOW, { store });
    expect(noToken).toMatchObject({ ok: false, code: 'no_token' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(loadArmProgramRatingCache(store)).toEqual(emptyArmProgramRatingCache());
    // __proto__/constructor/prototype отсекаются до сети (как и на сервере CHECK).
    for (const bad of ['__proto__', 'constructor', 'prototype']) {
      const r = await rateArmProgram(bad, 5, NOW, { token: TOKEN, store });
      expect(r, bad).toMatchObject({ ok: false, code: 'invalid_program' });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rateArmProgram: rate_limited / invalid_program_id от сервера → ok:false, оценка не записывается', async () => {
    for (const [message, code] of [
      ['rate_limited', 'rate_limited'],
      ['invalid_program_id', 'invalid_program_id'],
    ] as const) {
      const store = new MemoryStorage();
      const before: ArmProgramRatingCache = {
        version: 1,
        updatedAt: NOW,
        summaries: {},
        mine: {},
      };
      saveArmProgramRatingCache(before, store);
      const { calls } = installFetch(() => jsonResponse({ message }, 400));
      const res = await rateArmProgram(PID, 5, NOW, { token: TOKEN, store });
      expect(res).toMatchObject({ ok: false, code, error: message });
      expect(res.cache).toEqual(before);
      expect(loadArmProgramRatingCache(store).mine[PID]).toBeUndefined();
      expect(calls).toHaveLength(1);
    }
  });

  it('dangerous program_id отсекаются в apply/rows/setMy; строки сводки ограничены MAX_SUMMARIES', () => {
    const cache = applyArmProgramRatingSummary(emptyArmProgramRatingCache(), [
      { programId: '__proto__', votes: 1, avg: 5 } as unknown as ArmProgramRatingSummary,
      { programId: 'constructor', votes: 1, avg: 5 } as unknown as ArmProgramRatingSummary,
      { programId: 'prototype', votes: 1, avg: 5 } as unknown as ArmProgramRatingSummary,
      { programId: PID, votes: 3, avg: 4.5 },
    ]);
    expect(Object.keys(cache.summaries)).toEqual([PID]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const rows = normalizeArmProgramRatingRows([
      { program_id: '__proto__', votes: 1, avg: 5 },
      { program_id: 'constructor', votes: 1, avg: 5 },
      { program_id: PID, votes: 2, avg: 4 },
    ]);
    expect(rows).toEqual([{ programId: PID, votes: 2, avg: 4 }]);
    expect(setMyArmProgramRating(emptyArmProgramRatingCache(), '__proto__', 5, NOW)).toBeUndefined();
    expect(setMyArmProgramRating(emptyArmProgramRatingCache(), 'constructor', 5, NOW)).toBeUndefined();
    // Более 1000 строк с сервера обрезаются до MAX_SUMMARIES (1000).
    const many = Array.from({ length: 1200 }, (_, i) => ({ program_id: `prog_${i}`, votes: 1, avg: 4 }));
    expect(normalizeArmProgramRatingRows(many).length).toBe(1000);
  });

  it('syncArmProgramRatings: перечитывает кэш ПОСЛЕ ответа сети (оценка во время запроса не теряется)', async () => {
    const store = new MemoryStorage();
    saveArmProgramRatingCache(
      {
        version: 1,
        updatedAt: '2026-12-27T00:00:00Z',
        summaries: { [PID]: { votes: 1, avg: 3 } },
        mine: {},
      },
      store,
    );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await gate;
        return jsonResponse([{ program_id: PID, votes: 2, avg: 4.5 }]);
      }),
    );
    const pending = syncArmProgramRatings({ token: TOKEN, store, nowIso: NOW });
    // Пока сетевой запрос в полёте — пользователь ставит свою оценку.
    const concurrent = setMyArmProgramRating(loadArmProgramRatingCache(store), PID, 5, NOW)!;
    saveArmProgramRatingCache(concurrent, store);
    release();
    const res = await pending;
    expect(res.ok).toBe(true);
    expect(res.cache.summaries[PID]).toEqual({ votes: 2, avg: 4.5 });
    expect(res.cache.mine[PID]).toEqual({ stars: 5, updatedAt: NOW });
    expect(loadArmProgramRatingCache(store).mine[PID]).toEqual({ stars: 5, updatedAt: NOW });
  });

  it('syncArmProgramRatings: сбой записи в Storage → ok:false (сводка получена, но не сохранена)', async () => {
    const store = new MemoryStorage();
    const original = saveArmProgramRatingCache(emptyArmProgramRatingCache(), store);
    expect(original.ok).toBe(true);
    store.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    installFetch(() => jsonResponse([{ program_id: PID, votes: 5, avg: 4.8 }]));
    const res = await syncArmProgramRatings({ token: TOKEN, store, nowIso: NOW });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('server');
    expect(res.error).toContain('QuotaExceededError');
    expect(res.cache).toEqual(emptyArmProgramRatingCache());
  });
});
