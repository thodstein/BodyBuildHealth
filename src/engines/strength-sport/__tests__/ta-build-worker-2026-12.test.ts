/**
 * ta-build-worker-2026-12.test.ts — контракт выноса параметрической сборки
 * ТА/стронга в Web Worker (паритет с BB: bb-build-async / handler / worker).
 *
 * Держим под замком:
 *  1. Волна 2A: сборка storage-free (не читает localStorage; HRV — снимком входа
 *     `hrvHistory`), `SS_WORKER_STORAGE_KEYS` оставлен для совместимости снимка;
 *  2. `handleStrengthSportWorkerRequest` без снимка возвращает план, побайтно
 *     равный синхронной сборке (id/source детерминированы — без Date.now/Math.random;
 *     `savedAt` сборкой не создаётся, но нормализуем);
 *  3. `buildStrengthPlanAsync` в jsdom (без Worker) считает синхронно и
 *     отдаёт `usedWorker:false` + `fallbackReason`; с фейковым воркером —
 *     `usedWorker:true` и тот же план; любые сбои воркера (DataCloneError,
 *     `{ok:false}`, таймаут, `onerror`/`onmessageerror`) → честный sync
 *     fallback; `_resetSSBuildWorkerForTests` сбрасывает состояние;
 *  4. worker-файл импортируется без исключения в jsdom и без `self`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { SS_WORKER_STORAGE_KEYS, handleStrengthSportWorkerRequest } from '../strength-sport-build-worker-handler';
import {
  _resetSSBuildWorkerForTests,
  buildStrengthPlanAsync,
  isSSBuildWorkerSupported,
} from '../strength-sport-build-async';
import type {
  StrengthSportGoal,
  StrengthSportInput,
  StrengthSportLevel,
  StrengthSportMode,
  StrengthSportPlan,
  StrengthSportWorkMax,
} from '../strength-sport.types';

const WM_FULL: StrengthSportWorkMax = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

/** Частичный workMax: часть лифтов не задана → placeholder-фолбэк и warnings. */
const WM_PARTIAL: StrengthSportWorkMax = {
  snatch: 70,
  cleanJerk: 90,
  backSquat: 120,
  yokeWalk: 200,
};

const DATES = { startDate: '2026-11-02', competitionDate: '2026-12-20' };

/** 8 замеров HRV (объекты `{ date, hrvMs }` — формат legacy-лога), последний в «опасной» зоне (< mean − SD) → readinessMult 0.85. */
const HRV_VALUES = [60, 60, 60, 60, 60, 60, 60, 30];
const HRV_DANGEROUS = JSON.stringify(
  HRV_VALUES.map((hrvMs, i) => ({
    date: `2026-11-0${i + 1}`,
    hrvMs,
  })),
);

type WorkMaxKind = 'full' | 'partial';

function makeInput(m: {
  mode: StrengthSportMode;
  goal: StrengthSportGoal;
  level: StrengthSportLevel;
  weeks: number;
  workMaxKind: WorkMaxKind;
  withDates: boolean;
}): StrengthSportInput {
  return {
    mode: m.mode,
    goal: m.goal,
    level: m.level,
    weeks: m.weeks,
    daysPerWeek: 3,
    workMax: { ...(m.workMaxKind === 'full' ? WM_FULL : WM_PARTIAL) },
    ...(m.withDates ? DATES : {}),
  } as StrengthSportInput;
}

/**
 * Стабильная сериализация плана для сравнения.
 * Волна 2A: id и source детерминированы, поэтому сравниваются verbatim.
 * `savedAt` добавляет только `saveStrengthSportPlan`, сборка его не пишет —
 * удаляем на случай обёртки. Все поля (id, source, weeksData, workMax,
 * validation, rationale, inputSnapshot, weeklyBudget, аудиты) сравниваются verbatim.
 */
function stablePlanJson(plan: StrengthSportPlan): string {
  const copy: any = JSON.parse(JSON.stringify(plan));
  delete copy.savedAt;
  return JSON.stringify(copy);
}

const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const hadWorker = 'Worker' in globalThis;
const originalWorker = (globalThis as any).Worker;

function restoreLocalStorage(): void {
  try {
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDescriptor);
    } else {
      delete (globalThis as any).localStorage;
    }
  } catch {
    /* ignore */
  }
}

function restoreWorkerGlobal(): void {
  try {
    if (hadWorker) (globalThis as any).Worker = originalWorker;
    else delete (globalThis as any).Worker;
  } catch {
    /* ignore */
  }
}

function removeGlobalWorker(): void {
  try {
    delete (globalThis as any).Worker;
  } catch {
    /* ignore */
  }
  if (typeof (globalThis as any).Worker !== 'undefined') {
    try {
      Object.defineProperty(globalThis, 'Worker', { value: undefined, configurable: true, writable: true });
    } catch {
      /* ignore */
    }
  }
}

/** Временно убрать глобальный localStorage (как в Worker-контексте). */
async function withoutLocalStorage<T>(fn: () => T | Promise<T>): Promise<T> {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      value: undefined,
      configurable: true,
      writable: true,
      enumerable: false,
    });
    return await fn();
  } finally {
    try {
      if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
      else delete (globalThis as any).localStorage;
    } catch {
      /* ignore */
    }
  }
}

type FakeWorkerMode = 'ok' | 'throw' | 'error' | 'silent';

function makeFakeWorker(opts: { mode?: FakeWorkerMode; clearHrvOnPost?: boolean } = {}) {
  const mode = opts.mode ?? 'ok';
  const sent: any[] = [];
  let terminated = 0;
  const w: any = {
    onmessage: null as ((e: any) => void) | null,
    onerror: null as ((e: any) => void) | null,
    onmessageerror: null as ((e: any) => void) | null,
    postMessage(msg: any) {
      sent.push(msg);
      if (mode === 'throw') {
        throw new DOMException('could not be cloned', 'DataCloneError');
      }
      if (mode === 'silent') return;
      // Асинхронно, как настоящий воркер.
      queueMicrotask(() => {
        if (mode === 'error') {
          w.onmessage?.({ data: { id: msg.id, ok: false, error: 'boom' } });
          return;
        }
        try {
          // Имитация Worker-контекста: к моменту запуска handler в основном
          // потоке ключа уже нет — он должен прийти только через snapshot.
          if (opts.clearHrvOnPost) {
            try {
              localStorage.removeItem('he_hrv_log');
            } catch {
              /* ignore */
            }
          }
          const result = handleStrengthSportWorkerRequest(msg.req, msg.storage);
          w.onmessage?.({ data: { id: msg.id, ok: true, result } });
        } catch (e: any) {
          w.onmessage?.({ data: { id: msg.id, ok: false, error: String(e?.message || e) } });
        }
      });
    },
    terminate() {
      terminated++;
    },
  };
  return { w, sent, getTerminated: () => terminated };
}

beforeEach(() => {
  _resetSSBuildWorkerForTests();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  _resetSSBuildWorkerForTests();
  restoreLocalStorage();
  restoreWorkerGlobal();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('TA/Strong build worker — handler и снимок хранилища', () => {
  it('ратчет: сборка storage-free (localStorage не читает); SS_WORKER_STORAGE_KEYS оставлен для совместимости', () => {
    const seen = new Set<string>();
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => {
          seen.add(k);
          return null;
        },
        setItem: () => {},
        removeItem: () => {},
        clear: () => {},
        key: () => null,
        length: 0,
      },
      configurable: true,
      writable: true,
    });
    try {
      buildStrengthSportPlan(
        makeInput({
          mode: 'weightlifting',
          goal: 'peaking',
          level: 'intermediate',
          weeks: 6,
          workMaxKind: 'full',
          withDates: true,
        }),
      );
      buildStrengthSportPlan(
        makeInput({
          mode: 'strongman',
          goal: 'strength',
          level: 'advanced',
          weeks: 2,
          workMaxKind: 'partial',
          withDates: false,
        }),
      );
      buildStrengthSportPlan(
        makeInput({
          mode: 'hybrid',
          goal: 'strength',
          level: 'beginner',
          weeks: 6,
          workMaxKind: 'full',
          withDates: false,
        }),
      );
    } finally {
      try {
        if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
        else delete (globalThis as any).localStorage;
      } catch {
        /* ignore */
      }
    }
    const actual = [...seen].sort();
    // Волна 2A (TP-B-12): HRV-история приходит снимком входа `hrvHistory`,
    // builder больше не обращается к localStorage — worker = sync без снимка.
    expect(actual).toEqual([]);
    // Исторический список ключей сохранён для совместимости снапшота/ратчета.
    expect([...SS_WORKER_STORAGE_KEYS]).toEqual(['he_hrv_log']);
  });

  const MODES: StrengthSportMode[] = ['weightlifting', 'strongman', 'hybrid'];
  const LEVELS: StrengthSportLevel[] = ['beginner', 'intermediate', 'advanced'];
  const GOALS: StrengthSportGoal[] = ['strength', 'peaking'];
  const WEEKS = [2, 6];
  const WM_KINDS: WorkMaxKind[] = ['full', 'partial'];
  const DATE_VARIANTS = [false, true];

  for (const mode of MODES) {
    it(`паритет handler ↔ buildStrengthSportPlan: ${mode} × уровни × цели × недели × workMax × даты`, () => {
      let checked = 0;
      for (const level of LEVELS) {
        for (const goal of GOALS) {
          for (const weeks of WEEKS) {
            for (const workMaxKind of WM_KINDS) {
              for (const withDates of DATE_VARIANTS) {
                const direct = buildStrengthSportPlan(makeInput({ mode, level, goal, weeks, workMaxKind, withDates }));
                const res = handleStrengthSportWorkerRequest(
                  {
                    kind: 'build',
                    input: makeInput({ mode, level, goal, weeks, workMaxKind, withDates }),
                  },
                  {},
                );
                const label = `${mode}/${level}/${goal}/${weeks}w/${workMaxKind}/${withDates ? 'dates' : 'nodates'}`;
                expect(stablePlanJson(res.plan), label).toBe(stablePlanJson(direct));
                checked++;
              }
            }
          }
        }
      }
      expect(checked).toBe(48);
    }, 30000);
  }

  it('результат handler структурно клонируется (пригоден для postMessage)', () => {
    for (const mode of MODES) {
      const res = handleStrengthSportWorkerRequest(
        {
          kind: 'build',
          input: makeInput({
            mode,
            level: 'intermediate',
            goal: 'peaking',
            weeks: 6,
            workMaxKind: 'full',
            withDates: true,
          }),
        },
        {},
      );
      expect(res.plan.weeksData.length).toBe(6);
      expect(() => structuredClone(res)).not.toThrow();
    }
  });

  it('hrvHistory в input влияет на план; handler без снимка = sync в среде без localStorage', async () => {
    const mk = (over: Record<string, unknown> = {}) =>
      ({
        ...makeInput({
          mode: 'weightlifting',
          goal: 'strength',
          level: 'intermediate',
          weeks: 6,
          workMaxKind: 'full',
          withDates: false,
        }),
        ...over,
      }) as StrengthSportInput;

    const expectedWithoutHrv = buildStrengthSportPlan(mk());
    const expectedWithHrv = buildStrengthSportPlan(mk({ hrvHistory: [...HRV_VALUES] }));
    // Санити: HRV-снимок входа реально влияет на план (recovery × readinessMult).
    expect(stablePlanJson(expectedWithHrv)).not.toBe(stablePlanJson(expectedWithoutHrv));

    // Глобальный localStorage (legacy-лог) больше не влияет на builder.
    localStorage.setItem('he_hrv_log', HRV_DANGEROUS);
    expect(stablePlanJson(buildStrengthSportPlan(mk()))).toBe(stablePlanJson(expectedWithoutHrv));
    localStorage.removeItem('he_hrv_log');

    const snapshot = {
      he_hrv_log: HRV_DANGEROUS,
      he_ss_checkin_v1: JSON.stringify([
        { eventFatigue: 5, grip: 5, back: 5, sleep: 5, appetite: 5, date: '2026-11-01' },
      ]),
    };
    const resInWorkerEnv = await withoutLocalStorage(() => {
      expect(typeof localStorage).toBe('undefined');
      const res = handleStrengthSportWorkerRequest(
        { kind: 'build', input: mk({ hrvHistory: [...HRV_VALUES] }) },
        snapshot,
      );
      // Шим снят в finally — глобальный localStorage не появился.
      expect(typeof localStorage).toBe('undefined');
      return res;
    });
    expect(stablePlanJson(resInWorkerEnv.plan)).toBe(stablePlanJson(expectedWithHrv));

    // Без hrvHistory и без снимка — тот же план, что и sync без HRV.
    const resNoHrv = await withoutLocalStorage(() =>
      handleStrengthSportWorkerRequest({ kind: 'build', input: mk() }, {}),
    );
    expect(stablePlanJson(resNoHrv.plan)).toBe(stablePlanJson(expectedWithoutHrv));
  });

  it('handler не читает и не мутирует глобальный localStorage (legacy-снимок не влияет)', () => {
    const input = makeInput({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 6,
      workMaxKind: 'full',
      withDates: false,
    });
    const expected = buildStrengthSportPlan(input);

    localStorage.setItem('he_hrv_log', HRV_DANGEROUS);
    const before = localStorage;
    const beforeRaw = localStorage.getItem('he_hrv_log');
    const res = handleStrengthSportWorkerRequest(
      { kind: 'build', input },
      { he_hrv_log: null, he_ss_checkin_v1: '[]' },
    );
    expect(stablePlanJson(res.plan)).toBe(stablePlanJson(expected));
    expect(localStorage).toBe(before);
    expect(localStorage.getItem('he_hrv_log')).toBe(beforeRaw);
  });

  it('handler бросает на неизвестной задаче (caller ловит и отдаёт ошибку/fallback)', () => {
    expect(() => handleStrengthSportWorkerRequest({ kind: 'nope' } as any, {})).toThrow();
    expect(() => handleStrengthSportWorkerRequest(null as any, {})).toThrow();
  });
});

describe('TA/Strong build worker — клиент и fallback', () => {
  beforeEach(() => {
    removeGlobalWorker();
  });

  it('без Worker (jsdom): синхронный fallback, usedWorker:false, fallbackReason:"no-worker"', async () => {
    removeGlobalWorker();
    _resetSSBuildWorkerForTests();
    expect(isSSBuildWorkerSupported()).toBe(false);
    const input = makeInput({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      workMaxKind: 'full',
      withDates: false,
    });
    const res = await buildStrengthPlanAsync(input);
    expect(res.usedWorker).toBe(false);
    expect(res.fallbackReason).toBe('no-worker');
    expect(stablePlanJson(res.plan)).toBe(stablePlanJson(buildStrengthSportPlan(input)));
    expect(typeof res.ms).toBe('number');
    expect(res.ms).toBeGreaterThanOrEqual(0);
  });

  it('через воркер: result.plan с hrvHistory, снимок he_hrv_log уходит, живой воркер переиспользуется', async () => {
    const input: StrengthSportInput = {
      ...makeInput({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 6,
        workMaxKind: 'full',
        withDates: false,
      }),
      hrvHistory: [...HRV_VALUES],
    };
    localStorage.setItem('he_hrv_log', HRV_DANGEROUS);
    const expected = buildStrengthSportPlan({
      ...makeInput({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 6,
        workMaxKind: 'full',
        withDates: false,
      }),
      hrvHistory: [...HRV_VALUES],
    } as StrengthSportInput);
    const fake = makeFakeWorker({ clearHrvOnPost: true });
    let created = 0;
    const deps = {
      createWorker: () => {
        created++;
        return fake.w;
      },
    };

    const r1 = await buildStrengthPlanAsync(input, { deps });
    expect(r1.usedWorker).toBe(true);
    expect(r1.fallbackReason).toBeUndefined();
    expect(stablePlanJson(r1.plan)).toBe(stablePlanJson(expected));
    expect(r1.ms).toBeGreaterThanOrEqual(0);
    expect(created).toBe(1);
    expect(fake.sent.length).toBe(1);
    const msg = fake.sent[0];
    expect(msg.req).toEqual({ kind: 'build', input });
    expect(Object.keys(msg.storage).sort()).toEqual([...SS_WORKER_STORAGE_KEYS].sort());
    expect(msg.storage.he_hrv_log).toBe(HRV_DANGEROUS);
    expect(typeof msg.id).toBe('number');

    // Фейк удалил ключ из localStorage при «отправке в воркер» — вернём для 2-го вызова.
    localStorage.setItem('he_hrv_log', HRV_DANGEROUS);
    const r2 = await buildStrengthPlanAsync(input, { deps });
    expect(r2.usedWorker).toBe(true);
    expect(stablePlanJson(r2.plan)).toBe(stablePlanJson(expected));
    expect(created).toBe(1); // воркер переиспользован
    expect(fake.sent.length).toBe(2);
    expect(fake.sent[1].id).not.toBe(fake.sent[0].id); // seq растёт
  });

  it('postMessage бросает DataCloneError → fallback sync, воркер закрыт/помечен', async () => {
    const input = makeInput({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      workMaxKind: 'partial',
      withDates: false,
    });
    const expected = buildStrengthSportPlan(input);
    const fake = makeFakeWorker({ mode: 'throw' });
    let syncCalls = 0;
    const res = await buildStrengthPlanAsync(input, {
      deps: {
        createWorker: () => fake.w,
        buildSync: (i) => {
          syncCalls++;
          return buildStrengthSportPlan(i);
        },
      },
    });
    expect(res.usedWorker).toBe(false);
    expect(res.fallbackReason).toBeTruthy();
    expect(syncCalls).toBe(1);
    expect(stablePlanJson(res.plan)).toBe(stablePlanJson(expected));
    expect(fake.getTerminated()).toBeGreaterThanOrEqual(1);
    expect(isSSBuildWorkerSupported()).toBe(false);
  });

  it('ответ { ok:false } → fallback sync', async () => {
    const input = makeInput({
      mode: 'hybrid',
      goal: 'peaking',
      level: 'advanced',
      weeks: 2,
      workMaxKind: 'full',
      withDates: true,
    });
    const expected = buildStrengthSportPlan(input);
    const fake = makeFakeWorker({ mode: 'error' });
    const res = await buildStrengthPlanAsync(input, { deps: { createWorker: () => fake.w } });
    expect(res.usedWorker).toBe(false);
    expect(res.fallbackReason).toBeTruthy();
    expect(stablePlanJson(res.plan)).toBe(stablePlanJson(expected));
    expect(fake.getTerminated()).toBeGreaterThanOrEqual(1);
  });

  it('воркер молчит → таймаут (timeoutMs: 20) → fallback sync', async () => {
    const input = makeInput({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 2,
      workMaxKind: 'full',
      withDates: true,
    });
    const expected = buildStrengthSportPlan(input);
    const fake = makeFakeWorker({ mode: 'silent' });
    const res = await buildStrengthPlanAsync(input, {
      timeoutMs: 20,
      deps: { createWorker: () => fake.w },
    });
    expect(res.usedWorker).toBe(false);
    expect(res.fallbackReason).toBeTruthy();
    expect(stablePlanJson(res.plan)).toBe(stablePlanJson(expected));
    expect(fake.getTerminated()).toBeGreaterThanOrEqual(1);
  });

  it('onerror / onmessageerror воркера → fallback sync', async () => {
    const input = makeInput({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      weeks: 2,
      workMaxKind: 'partial',
      withDates: false,
    });
    const expected = buildStrengthSportPlan(input);
    for (const evt of ['onerror', 'onmessageerror'] as const) {
      _resetSSBuildWorkerForTests();
      let terminated = 0;
      const w: any = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        postMessage(_msg: any) {
          queueMicrotask(() => w[evt]?.(new Error('boom')));
        },
        terminate() {
          terminated++;
        },
      };
      const res = await buildStrengthPlanAsync(input, { deps: { createWorker: () => w } });
      expect(res.usedWorker).toBe(false);
      expect(res.fallbackReason).toBeTruthy();
      expect(stablePlanJson(res.plan)).toBe(stablePlanJson(expected));
      expect(terminated).toBeGreaterThanOrEqual(1);
    }
  });

  it('_resetSSBuildWorkerForTests сбрасывает воркер, очередь и seq', async () => {
    const input = makeInput({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      workMaxKind: 'full',
      withDates: false,
    });

    const fake1 = makeFakeWorker({});
    const r1 = await buildStrengthPlanAsync(input, { deps: { createWorker: () => fake1.w } });
    expect(r1.usedWorker).toBe(true);
    expect(fake1.sent[0].id).toBe(1);
    expect(isSSBuildWorkerSupported()).toBe(true);

    _resetSSBuildWorkerForTests();
    expect(fake1.getTerminated()).toBeGreaterThanOrEqual(1);
    // В jsdom глобального Worker нет → после сброса снова синхронный fallback.
    expect(isSSBuildWorkerSupported()).toBe(false);
    const noWorker = await buildStrengthPlanAsync(input);
    expect(noWorker.usedWorker).toBe(false);
    expect(noWorker.fallbackReason).toBe('no-worker');

    _resetSSBuildWorkerForTests();
    const fake2 = makeFakeWorker({});
    const r2 = await buildStrengthPlanAsync(input, { deps: { createWorker: () => fake2.w } });
    expect(r2.usedWorker).toBe(true);
    expect(fake2.sent[0].id).toBe(1); // seq сброшен
    expect(stablePlanJson(r2.plan)).toBe(stablePlanJson(buildStrengthSportPlan(input)));
  });
});

describe('TA/Strong build worker — worker-файл импортируется безопасно', () => {
  it('worker-файл отвечает {id, ok:true, result} / {id, ok:false, error} на {id, req, storage}', async () => {
    const g: any = globalThis;
    const onMsgDesc = Object.getOwnPropertyDescriptor(g, 'onmessage');
    const postMsgDesc = Object.getOwnPropertyDescriptor(g, 'postMessage');
    const posted: any[] = [];
    try {
      Object.defineProperty(g, 'postMessage', {
        value: (msg: any) => {
          posted.push(msg);
        },
        configurable: true,
        writable: true,
      });
      vi.resetModules();
      await import('../strength-sport-build.worker');
      expect(typeof g.onmessage).toBe('function');

      const input = makeInput({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        workMaxKind: 'full',
        withDates: false,
      });
      g.onmessage({ data: { id: 7, req: { kind: 'build', input }, storage: {} } });
      expect(posted.length).toBe(1);
      expect(posted[0].id).toBe(7);
      expect(posted[0].ok).toBe(true);
      expect(stablePlanJson(posted[0].result.plan)).toBe(stablePlanJson(buildStrengthSportPlan(input)));

      g.onmessage({ data: { id: 8, req: { kind: 'nope' }, storage: {} } });
      expect(posted.length).toBe(2);
      expect(posted[1].id).toBe(8);
      expect(posted[1].ok).toBe(false);
      expect(typeof posted[1].error).toBe('string');
    } finally {
      try {
        if (onMsgDesc) Object.defineProperty(g, 'onmessage', onMsgDesc);
        else delete g.onmessage;
      } catch {
        /* ignore */
      }
      try {
        if (postMsgDesc) Object.defineProperty(g, 'postMessage', postMsgDesc);
        else delete g.postMessage;
      } catch {
        /* ignore */
      }
      vi.resetModules();
    }
  });

  it('импорт в jsdom и в среде без self не бросает', async () => {
    const prevOnMessage = (globalThis as any).onmessage;
    try {
      vi.resetModules();
      const mod1 = await import('../strength-sport-build.worker');
      expect(mod1).toBeTruthy();

      const selfDesc = Object.getOwnPropertyDescriptor(globalThis, 'self');
      try {
        Object.defineProperty(globalThis, 'self', {
          value: undefined,
          configurable: true,
          writable: true,
          enumerable: false,
        });
        expect(typeof self).toBe('undefined');
        vi.resetModules();
        const mod2 = await import('../strength-sport-build.worker');
        expect(mod2).toBeTruthy();
      } finally {
        try {
          if (selfDesc) Object.defineProperty(globalThis, 'self', selfDesc);
          else delete (globalThis as any).self;
        } catch {
          /* ignore */
        }
        vi.resetModules();
      }
    } finally {
      try {
        (globalThis as any).onmessage = prevOnMessage;
      } catch {
        /* ignore */
      }
    }
  });
});
