/**
 * arm-build-plan-async.test.ts — сборка одного ARM-плана через Worker + fallback.
 *
 * Покрывает:
 *  • обработчик `runArmBuildTask` и протокол `arm-build.worker.ts`
 *    (build по kind, year без kind, ошибка сборки, clone-failed);
 *  • `buildArmPlanAsync` без Worker (jsdom) — синхронный fallback, JSON-паритет
 *    с `buildArmPlan(input)`; структурную клонируемость ArmPlan;
 *  • мок-Worker: успешный ответ и точный payload, {ok:false} / onerror /
 *    onmessageerror / DataCloneError / таймаут → sync fallback;
 *  • смешанные конкурентные build+year задачи изолированы по id; таймаут
 *    одной задачи прибивает воркер и переводит все ожидающие в sync;
 *  • семантику `isArmBuildWorkerSupported()` и `prewarmArmBuildWorker()`.
 *
 * Детерминизм: вход фиксирует `planStartWeek` (без дат старта), чтобы
 * wall-clock `new Date()` в PRO-5 safety builder'а не влиял на паритет.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { runArmBuildTask, runArmYearTask, type ArmYearTaskBlock } from '../arm-build-worker-handler';
import {
  buildArmPlanAsync,
  buildArmYearAsync,
  isArmBuildWorkerSupported,
  prewarmArmBuildWorker,
  __resetArmBuildAsyncForTests,
} from '../arm-build-async';
import type { ArmBuilderInput } from '../arm-types';

const YEAR_CFG: any = {
  discipline: 'armwrestling',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
};

const YEAR_BLOCKS: ArmYearTaskBlock[] = [
  {
    blockKey: 'plan-async-year-1',
    weeks: 4,
    phase: 'base',
    priority: 'C',
    cfg: { ...YEAR_CFG, workMax: { wrist_flexors: 80, pronators: 60 }, taperEnabled: false },
  },
  {
    blockKey: 'plan-async-year-2',
    weeks: 4,
    phase: 'strength',
    priority: 'B',
    cfg: { ...YEAR_CFG, workMax: {}, taperEnabled: false },
  },
];

/** Детерминированный вход с фиксированной неделей старта (см. шапку файла). */
function makeInput(overrides: Partial<ArmBuilderInput> = {}): ArmBuilderInput {
  return {
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 4,
    planStartWeek: '2026-01-05',
    workMax: { wrist_flexors: 80, pronators: 60 },
    ...overrides,
  };
}

function expectedYearRows() {
  const out = runArmYearTask({ blocks: YEAR_BLOCKS, level: 'intermediate' });
  if (!out.ok) throw new Error(out.error);
  return out.result;
}

/** `program.meta` (id/createdAt/updatedAt) генерируется временем/случайностью — исключаем. */
function stableYearRows(rows: any[]) {
  return rows.map((r) => ({
    blockKey: r.blockKey,
    kind: r.kind,
    phase: r.phase,
    priority: r.priority,
    weeks: r.weeks,
    armPlan: r.armPlan,
    warnings: r.warnings,
    taperApplied: r.taperApplied,
    peakApplied: r.peakApplied,
    workMaxUsed: r.workMaxUsed,
    workMaxSource: r.workMaxSource,
    workMaxExplicit: r.workMaxExplicit,
  }));
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static onPost: ((w: FakeWorker, msg: any) => void) | null = null;
  onmessage: ((e: any) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  posted: any[] = [];
  constructor(_url?: any, _opts?: any) {
    FakeWorker.instances.push(this);
  }
  postMessage(msg: any) {
    this.posted.push(msg);
    FakeWorker.onPost?.(this, msg);
  }
  terminate() {
    this.terminated = true;
  }
  static reset() {
    FakeWorker.instances = [];
    FakeWorker.onPost = null;
  }
}

afterEach(() => {
  __resetArmBuildAsyncForTests();
  vi.unstubAllGlobals();
  FakeWorker.reset();
});

describe('ARM plan build: worker handler', () => {
  it('runArmBuildTask возвращает buildArmPlan(input) и честный {ok:false,error}', () => {
    const input = makeInput();
    const out = runArmBuildTask({ kind: 'build', input });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const direct = buildArmPlan(makeInput());
    expect(out.plan).toEqual(direct);
    expect(JSON.stringify(out.plan)).toBe(JSON.stringify(direct));

    const bad: any = makeInput();
    Object.defineProperty(bad, 'weeks', {
      get() {
        throw new Error('boom-build-input');
      },
    });
    const failed = runArmBuildTask({ kind: 'build', input: bad });
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error).toContain('boom-build-input');
  });
});

describe('ARM build worker: протокол сообщений', () => {
  it('build по kind, year без kind, ошибка сборки и clone-failed', async () => {
    const fakeSelf: any = { postMessage: vi.fn(), onmessage: null };
    vi.stubGlobal('self', fakeSelf);
    vi.resetModules();
    await import('../arm-build.worker');
    expect(typeof fakeSelf.onmessage).toBe('function');

    // build-задача → {id, ok:true, plan}
    fakeSelf.onmessage({ data: { id: 11, kind: 'build', input: makeInput() } });
    const buildCall = fakeSelf.postMessage.mock.calls.at(-1)?.[0];
    expect(buildCall.id).toBe(11);
    expect(buildCall.ok).toBe(true);
    expect(buildCall.plan).toEqual(buildArmPlan(makeInput()));

    // годовая задача без kind не сломана → {id, ok:true, result}
    const expectedYear = expectedYearRows();
    fakeSelf.onmessage({ data: { id: 12, blocks: YEAR_BLOCKS, level: 'intermediate' } });
    const yearCall = fakeSelf.postMessage.mock.calls.at(-1)?.[0];
    expect(yearCall.id).toBe(12);
    expect(yearCall.ok).toBe(true);
    expect(stableYearRows(yearCall.result)).toEqual(stableYearRows(expectedYear));

    // ошибка сборки → {id, ok:false, error}
    const bad: any = makeInput();
    Object.defineProperty(bad, 'weeks', {
      get() {
        throw new Error('boom-worker-build');
      },
    });
    fakeSelf.onmessage({ data: { id: 13, kind: 'build', input: bad } });
    const failCall = fakeSelf.postMessage.mock.calls.at(-1)?.[0];
    expect(failCall).toMatchObject({ id: 13, ok: false });
    expect(String(failCall.error)).toContain('boom-worker-build');

    // сбой клонирования результата → {id, ok:false, error:'clone-failed: ...'}
    const origPost = fakeSelf.postMessage;
    let throwOnce = true;
    fakeSelf.postMessage = vi.fn((payload: any) => {
      if (throwOnce && payload?.ok === true) {
        throwOnce = false;
        throw new Error('DataCloneError');
      }
      origPost(payload);
    });
    fakeSelf.onmessage({ data: { id: 14, kind: 'build', input: makeInput() } });
    const cloneCall = fakeSelf.postMessage.mock.calls.at(-1)?.[0];
    expect(cloneCall).toMatchObject({ id: 14, ok: false });
    expect(String(cloneCall.error)).toMatch(/^clone-failed: .*DataCloneError/);
  });
});

describe('ARM plan build: async client fallback и клон-безопасность', () => {
  it('без Worker (jsdom) считает синхронно и JSON-совпадает с buildArmPlan', async () => {
    vi.stubGlobal('Worker', undefined);
    __resetArmBuildAsyncForTests();
    expect(isArmBuildWorkerSupported()).toBe(false);

    const plan = await buildArmPlanAsync(makeInput());
    const direct = buildArmPlan(makeInput());
    expect(plan).toEqual(direct);
    expect(JSON.stringify(plan)).toBe(JSON.stringify(direct));
  });

  it('ArmPlan структурно клонируем: без функций и Date', () => {
    const plan = buildArmPlan(makeInput());
    const seen = new WeakSet<object>();
    const walk = (v: any, path: string) => {
      expect(typeof v, `${path}: function`).not.toBe('function');
      expect(v instanceof Date, `${path}: Date`).toBe(false);
      if (v && typeof v === 'object') {
        if (seen.has(v)) return;
        seen.add(v);
        if (Array.isArray(v)) v.forEach((item, i) => walk(item, `${path}[${i}]`));
        else for (const [k, val] of Object.entries(v)) walk(val, `${path}.${k}`);
      }
    };
    walk(plan, 'plan');
    if (typeof structuredClone === 'function') {
      const cloned = structuredClone(plan);
      expect(cloned).toEqual(plan);
      expect(JSON.stringify(cloned)).toBe(JSON.stringify(plan));
    }
  });
});

describe('ARM plan build: мок-Worker', () => {
  it('успешный ответ: постит {kind:"build", input, id}, резолвит план и переиспользует воркер', async () => {
    const expected = buildArmPlan(makeInput());
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: true, plan: expected } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    expect(isArmBuildWorkerSupported()).toBe(true);
    expect(FakeWorker.instances).toHaveLength(0); // проверка поддержки не создаёт воркер

    const input = makeInput();
    const plan = await buildArmPlanAsync(input);
    expect(plan).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
    const posted = FakeWorker.instances[0].posted[0];
    expect(posted).toEqual({ kind: 'build', input, id: expect.any(Number) });
    expect(posted).not.toHaveProperty('blocks');
    expect(posted).not.toHaveProperty('level');
    expect(FakeWorker.instances[0].terminated).toBe(false);

    const again = await buildArmPlanAsync(makeInput());
    expect(again).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('{ok:false,error} воркера → синхронный fallback', async () => {
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: false, error: 'worker boom' } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const plan = await buildArmPlanAsync(makeInput());
    const direct = buildArmPlan(makeInput());
    expect(plan).toEqual(direct);
    expect(JSON.stringify(plan)).toBe(JSON.stringify(direct));
  });

  it('{ok:true} без plan (ответ не того вида) → синхронный fallback', async () => {
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: true, result: [] } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const plan = await buildArmPlanAsync(makeInput());
    expect(plan).toEqual(buildArmPlan(makeInput()));
  });

  it('ошибка sync-сборки после {ok:false} → reject честно', async () => {
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: false, error: 'worker boom' } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const bad: any = makeInput();
    Object.defineProperty(bad, 'weeks', {
      get() {
        throw new Error('boom-sync-fallback');
      },
    });
    await expect(buildArmPlanAsync(bad)).rejects.toThrow(/boom-sync-fallback/);
  });

  it('onerror воркера → fallback всех ожидающих, воркер прибит и помечен недоступным', async () => {
    FakeWorker.onPost = (w) => {
      queueMicrotask(() => w.onerror?.());
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const plan = await buildArmPlanAsync(makeInput());
    expect(plan).toEqual(buildArmPlan(makeInput()));
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(isArmBuildWorkerSupported()).toBe(false);

    // После пометки недоступности новый воркер не создаётся — сразу sync.
    const again = await buildArmPlanAsync(makeInput());
    expect(again).toEqual(buildArmPlan(makeInput()));
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('onmessageerror → fallback и воркер помечен недоступным', async () => {
    FakeWorker.onPost = (w) => {
      queueMicrotask(() => w.onmessageerror?.());
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const plan = await buildArmPlanAsync(makeInput());
    expect(plan).toEqual(buildArmPlan(makeInput()));
    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(isArmBuildWorkerSupported()).toBe(false);
  });

  it('DataCloneError в postMessage → fallback; воркер остаётся доступным', async () => {
    FakeWorker.onPost = () => {
      throw new Error('DataCloneError: input');
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const plan = await buildArmPlanAsync(makeInput());
    expect(plan).toEqual(buildArmPlan(makeInput()));
    const w = FakeWorker.instances[0];
    expect(w.terminated).toBe(false);
    expect(isArmBuildWorkerSupported()).toBe(true);

    // Следующий вызов использует тот же живой воркер.
    const expected = buildArmPlan(makeInput());
    FakeWorker.onPost = (worker, msg) => {
      queueMicrotask(() => worker.onmessage?.({ data: { id: msg.id, ok: true, plan: expected } }));
    };
    const next = await buildArmPlanAsync(makeInput());
    expect(next).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('падение конструктора Worker → sync fallback и isArmBuildWorkerSupported=false', async () => {
    class BrokenWorker {
      constructor() {
        throw new Error('no worker ctor');
      }
    }
    vi.stubGlobal('Worker', BrokenWorker);
    __resetArmBuildAsyncForTests();
    // Глоб есть и воркер ещё не пробовали создать — проверка не создаёт его сама.
    expect(isArmBuildWorkerSupported()).toBe(true);
    const plan = await buildArmPlanAsync(makeInput());
    expect(plan).toEqual(buildArmPlan(makeInput()));
    expect(isArmBuildWorkerSupported()).toBe(false);
  });

  it('таймаут → sync fallback, воркер прибит; следующий вызов создаёт новый', async () => {
    const expected = buildArmPlan(makeInput());
    FakeWorker.onPost = () => {
      /* молчим — имитируем зависание */
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const plan = await buildArmPlanAsync(makeInput(), { timeoutMs: 25 });
    expect(plan).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].terminated).toBe(true);

    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: true, plan: expected } }));
    };
    const again = await buildArmPlanAsync(makeInput());
    expect(again).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(2);
  });
});

describe('ARM build: смешанные конкурентные задачи (build + year)', () => {
  it('уникальные id и ответы в обратном порядке — каждая задача получает своё', async () => {
    const expectedPlan = buildArmPlan(makeInput());
    const expectedRows = expectedYearRows();
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();

    const replies: Array<() => void> = [];
    FakeWorker.onPost = (w, msg) => {
      if (msg.kind === 'build') {
        replies.push(() => w.onmessage?.({ data: { id: msg.id, ok: true, plan: expectedPlan } }));
      } else {
        replies.push(() => w.onmessage?.({ data: { id: msg.id, ok: true, result: expectedRows } }));
      }
    };

    const buildP = buildArmPlanAsync(makeInput());
    const yearP = buildArmYearAsync(YEAR_BLOCKS, { level: 'intermediate' });
    expect(replies).toHaveLength(2);
    const posted = FakeWorker.instances[0].posted;
    expect(posted.map((m) => m.id)).toEqual([1, 2]);
    expect(posted[0]).toEqual({ kind: 'build', input: makeInput(), id: 1 });
    expect(posted[1]).toMatchObject({ blocks: YEAR_BLOCKS, level: 'intermediate', id: 2 });
    expect(posted[1].kind).toBeUndefined();

    // Ответы в обратном порядке — изоляция по id.
    replies[1]();
    replies[0]();
    const [plan, rows] = await Promise.all([buildP, yearP]);
    expect(plan).toEqual(expectedPlan);
    expect(rows).toEqual(expectedRows);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('{ok:false} одной задачи (build) не ломает соседнюю year-задачу', async () => {
    const expectedPlan = buildArmPlan(makeInput());
    const expectedRows = expectedYearRows();
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();

    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => {
        if (msg.kind === 'build') {
          w.onmessage?.({ data: { id: msg.id, ok: false, error: 'build failed in worker' } });
        } else {
          w.onmessage?.({ data: { id: msg.id, ok: true, result: expectedRows } });
        }
      });
    };

    const [plan, rows] = await Promise.all([
      buildArmPlanAsync(makeInput()),
      buildArmYearAsync(YEAR_BLOCKS, { level: 'intermediate' }),
    ]);
    expect(plan).toEqual(expectedPlan); // sync fallback
    expect(rows).toEqual(expectedRows); // worker result
    expect(FakeWorker.instances[0].terminated).toBe(false);
  });

  it('таймаут одной задачи прибивает воркер и переводит все ожидающие (build+year) в sync', async () => {
    const expectedPlan = buildArmPlan(makeInput());
    const expectedRows = expectedYearRows();
    FakeWorker.onPost = () => {
      /* зависший воркер */
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();

    const buildP = buildArmPlanAsync(makeInput(), { timeoutMs: 25 });
    const yearP = buildArmYearAsync(YEAR_BLOCKS, { level: 'intermediate' }, { timeoutMs: 5000 });
    const [plan, rows] = await Promise.all([buildP, yearP]);
    expect(plan).toEqual(expectedPlan);
    expect(stableYearRows(rows)).toEqual(stableYearRows(expectedRows));
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].terminated).toBe(true);

    // Очередь пуста: следующий вызов создаёт новый воркер и завершается успешно.
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: true, plan: expectedPlan } }));
    };
    const next = await buildArmPlanAsync(makeInput());
    expect(next).toEqual(expectedPlan);
    expect(FakeWorker.instances).toHaveLength(2);
  });
});

describe('isArmBuildWorkerSupported / prewarmArmBuildWorker', () => {
  it('без Worker — false и prewarm=false без исключения', () => {
    vi.stubGlobal('Worker', undefined);
    __resetArmBuildAsyncForTests();
    expect(isArmBuildWorkerSupported()).toBe(false);
    expect(prewarmArmBuildWorker()).toBe(false);
    expect(isArmBuildWorkerSupported()).toBe(false);
  });

  it('с Worker — true без создания; prewarm создаёт singleton; reset очищает и возвращает базу', () => {
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    expect(isArmBuildWorkerSupported()).toBe(true);
    expect(FakeWorker.instances).toHaveLength(0);

    expect(prewarmArmBuildWorker()).toBe(true);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(isArmBuildWorkerSupported()).toBe(true);

    __resetArmBuildAsyncForTests();
    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(isArmBuildWorkerSupported()).toBe(true);
  });
});
