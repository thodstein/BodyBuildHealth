/**
 * arm-build-async.test.ts — годовая ARM-сборка: чистый handler и воркер-клиент.
 *
 *  • runArmYearTask повторяет последовательный цикл buildArmBlock + nextArmWorkMax
 *    (перенос workMax между блоками, тейпер/пик);
 *  • buildArmYearAsync без Worker (jsdom) считает синхронно;
 *  • с мок-Worker: успешный ответ, {ok:false} → sync fallback, ошибка sync → reject,
 *    таймаут → fallback + terminate, DataCloneError/падение конструктора → fallback.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { runArmYearTask, canonicalExplicitWorkMax, type ArmYearTaskBlock } from '../arm-build-worker-handler';
import { buildArmYearAsync, __resetArmBuildAsyncForTests } from '../arm-build-async';
import { buildArmBlock, nextArmWorkMax } from '../arm-annual';

const ARM_CFG: any = {
  discipline: 'armwrestling',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
};

const BLOCKS: ArmYearTaskBlock[] = [
  {
    blockKey: 'arm-test-1',
    weeks: 4,
    phase: 'base',
    priority: 'C',
    cfg: { ...ARM_CFG, workMax: { wrist_flexors: 80, pronators: 60 }, taperEnabled: false },
  },
  {
    blockKey: 'arm-test-2',
    weeks: 4,
    phase: 'strength',
    priority: 'B',
    cfg: { ...ARM_CFG, workMax: {}, taperEnabled: false },
  },
  {
    blockKey: 'arm-test-3',
    weeks: 3,
    phase: 'peaking',
    priority: 'A',
    cfg: { ...ARM_CFG, workMax: {}, taperEnabled: true },
  },
];

/** Эталон: тот же последовательный цикл, что был в обработчике года до выноса в воркер. */
function directBuild(blocks: ArmYearTaskBlock[], level: string) {
  const res: any[] = [];
  let prevArmPlan: any = null;
  for (const b of blocks) {
    const cfg: any = b.cfg || {};
    const explicitRaw = (cfg.workMax || {}) as Record<string, number>;
    const workMaxExplicit = canonicalExplicitWorkMax(explicitRaw);
    const wmForBlock = nextArmWorkMax(prevArmPlan, explicitRaw);
    const explicitKeys = new Set(Object.keys(workMaxExplicit));
    const hasInherited = Object.keys(wmForBlock).some((k) => !explicitKeys.has(k));
    const workMaxSource: 'profile' | 'prev' | 'mixed' | 'none' = explicitKeys.size
      ? hasInherited
        ? 'mixed'
        : 'profile'
      : hasInherited
        ? 'prev'
        : 'none';
    const autoInherit = workMaxSource === 'prev' || workMaxSource === 'mixed';
    const built = buildArmBlock(
      { blockKey: b.blockKey, weeks: b.weeks, phase: b.phase },
      {
        ...cfg,
        workMax: wmForBlock,
        workMaxAuto: autoInherit ? true : undefined,
        ...(workMaxSource === 'mixed' ? { workMaxExplicit } : {}),
      },
      { level },
    );
    res.push({
      ...built,
      blockKey: b.blockKey,
      phase: b.phase,
      priority: b.priority,
      workMaxUsed: wmForBlock,
      workMaxSource,
      workMaxExplicit,
    });
    prevArmPlan = built.armPlan;
  }
  return res;
}

/** program.meta (id/createdAt/updatedAt) генерируется с временем/случайностью при создании
 *  программы, поэтому в сравнении сборок его исключаем — остальное должно совпадать байт-в-байт. */
function stableRows(rows: any[]) {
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

function expectedSync() {
  const out = runArmYearTask({ blocks: BLOCKS, level: 'intermediate' });
  if (!out.ok) throw new Error('handler failed: ' + out.error);
  return stableRows(out.result);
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

describe('ARM year build: worker handler', () => {
  it('runArmYearTask повторяет последовательную сборку buildArmBlock + nextArmWorkMax', () => {
    const out = runArmYearTask({ blocks: BLOCKS, level: 'intermediate' });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(stableRows(out.result)).toEqual(stableRows(directBuild(BLOCKS, 'intermediate')));
    expect(out.result).toHaveLength(3);
    expect(out.result.map((r) => r.blockKey)).toEqual(['arm-test-1', 'arm-test-2', 'arm-test-3']);
    expect(out.result.map((r) => r.priority)).toEqual(['C', 'B', 'A']);
    expect(out.result[0].workMaxSource).toBe('profile');
    expect(out.result[1].workMaxSource).toBe('prev');
    expect(out.result[2].workMaxSource).toBe('prev');
    expect(out.result[1].workMaxUsed.wrist_flexors).toBeGreaterThan(0);
    expect(out.result[2].workMaxUsed.wrist_flexors).toBeGreaterThan(0);
    expect(out.result[2].taperApplied).toBe(true);
    expect(out.result[2].peakApplied).toBe(true);
    expect(out.result[0].peakApplied).toBe(false);
  });

  it('mixed workMax: явные ключи профиля сохраняются вместе с переносом из прошлого блока', () => {
    const blocks: ArmYearTaskBlock[] = [
      {
        blockKey: 'mix-1',
        weeks: 4,
        phase: 'base',
        priority: 'C',
        cfg: { ...ARM_CFG, workMax: { wrist_flexors: 80 }, taperEnabled: false },
      },
      {
        blockKey: 'mix-2',
        weeks: 4,
        phase: 'strength',
        priority: 'B',
        cfg: { ...ARM_CFG, workMax: { pronators: 60 }, taperEnabled: false },
      },
    ];
    const out = runArmYearTask({ blocks, level: 'intermediate' });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result[0].workMaxSource).toBe('profile');
    expect(out.result[0].workMaxExplicit).toEqual({ wrist_flexors: 80 });
    expect(out.result[1].workMaxSource).toBe('mixed');
    expect(out.result[1].workMaxExplicit).toEqual({ pronators: 60 });
    expect(out.result[1].workMaxUsed.pronators).toBe(60);
    expect(out.result[1].workMaxUsed.wrist_flexors).toBeGreaterThanOrEqual(80);
    expect(stableRows(out.result)).toEqual(stableRows(directBuild(blocks, 'intermediate')));
  });

  it('workMaxExplicit канонизирует legacy-алиас; exact-ключ важнее алиаса', () => {
    expect(canonicalExplicitWorkMax({ wrist: 70, chest: 100, grip_pinch: 0 } as any)).toEqual({
      wrist_flexors: 70,
    });
    expect(canonicalExplicitWorkMax({ wrist: 70, wrist_flexors: 60 } as any)).toEqual({
      wrist_flexors: 60,
    });
  });

  it('ошибка сборки возвращается честным {ok:false,error}', () => {
    const bad: any = [
      {
        blockKey: 'bad',
        weeks: 4,
        phase: 'base',
        priority: 'C',
        cfg: {
          ...ARM_CFG,
          get workMax(): Record<string, number> {
            throw new Error('boom-cfg');
          },
        },
      },
    ];
    const out = runArmYearTask({ blocks: bad, level: 'intermediate' });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toContain('boom-cfg');
  });
});

describe('ARM year build: async client', () => {
  it('в jsdom без Worker считает синхронно (fallback) и не падает', async () => {
    vi.stubGlobal('Worker', undefined);
    __resetArmBuildAsyncForTests();
    const rows = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(stableRows(rows)).toEqual(expectedSync());
  });

  it('мок-Worker: ответ {ok:true,result} резолвит и переиспользует воркер', async () => {
    const expected = expectedSync();
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: true, result: expected } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const rows = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(rows).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].terminated).toBe(false);
    const again = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(again).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('мок-Worker: {ok:false,error} уходит в синхронный fallback', async () => {
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: false, error: 'worker boom' } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const rows = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(stableRows(rows)).toEqual(expectedSync());
  });

  it('мок-Worker: {ok:false} + ошибка синхронной сборки → reject', async () => {
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: false, error: 'worker boom' } }));
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const bad: any = [
      {
        blockKey: 'bad',
        weeks: 4,
        phase: 'base',
        priority: 'C',
        cfg: {
          ...ARM_CFG,
          get workMax(): Record<string, number> {
            throw new Error('boom-cfg');
          },
        },
      },
    ];
    await expect(buildArmYearAsync(bad, { level: 'intermediate' })).rejects.toThrow(/boom-cfg/);
  });

  it('мок-Worker: таймаут → синхронный fallback, воркер прибит, очередь чиста', async () => {
    const expected = expectedSync();
    FakeWorker.onPost = () => {
      /* молчим — имитируем зависание */
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const rows = await buildArmYearAsync(BLOCKS, { level: 'intermediate' }, { timeoutMs: 25 });
    expect(stableRows(rows)).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].terminated).toBe(true);
    // Следующий вызов создаёт новый воркер и работает (старый pending не висит).
    FakeWorker.onPost = (w, msg) => {
      queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, ok: true, result: expected } }));
    };
    const again = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(again).toEqual(expected);
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('мок-Worker: DataCloneError / падение конструктора → синхронный fallback', async () => {
    FakeWorker.onPost = () => {
      throw new Error('DataCloneError');
    };
    vi.stubGlobal('Worker', FakeWorker);
    __resetArmBuildAsyncForTests();
    const rows = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(stableRows(rows)).toEqual(expectedSync());

    __resetArmBuildAsyncForTests();
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('no worker ctor');
        }
      },
    );
    const rows2 = await buildArmYearAsync(BLOCKS, { level: 'intermediate' });
    expect(stableRows(rows2)).toEqual(expectedSync());
  });
});
