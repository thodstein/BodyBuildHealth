/**
 * Тесты калистеники (D-19): данные прогрессий (8 движений × 6 шагов, уникальные
 * id, непустые критерии), прогресс load/mark/clamp/мусор/reset и summary,
 * хранение в he_calisthenics_progress_v1.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CALISTHENICS_PROGRESS_KEY,
  calisthenicsSummary,
  getCalisthenicsProgress,
  listCalisthenicsProgressions,
  loadCalisthenicsProgress,
  markCalisthenicsStep,
  resetCalisthenicsProgress,
} from '../calisthenics.engine';
import { CALISTHENICS_PROGRESSIONS } from '../../../data/studios/calisthenics-progressions';

const STEP_IDS = CALISTHENICS_PROGRESSIONS.flatMap((p) => p.steps.map((s) => s.id));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('calisthenics-progressions: данные', () => {
  it('6–8 движений, у каждого 5–7 шагов, уникальные id движений и шагов', () => {
    const list = listCalisthenicsProgressions();
    expect(list.length).toBeGreaterThanOrEqual(6);
    expect(list.length).toBeLessThanOrEqual(8);
    const movementIds = new Set(list.map((p) => p.id));
    expect(movementIds.size).toBe(list.length);
    for (const movement of list) {
      expect(movement.id.length).toBeGreaterThan(0);
      expect(movement.name.trim().length).toBeGreaterThan(0);
      expect(movement.steps.length).toBeGreaterThanOrEqual(5);
      expect(movement.steps.length).toBeLessThanOrEqual(7);
    }
    expect(new Set(STEP_IDS).size).toBe(STEP_IDS.length);
  });

  it('шаги заполнены: имя, критерий «N повторов»/«N секунд»/«форма»; заметки необязательны', () => {
    for (const movement of CALISTHENICS_PROGRESSIONS) {
      for (const step of movement.steps) {
        expect(step.id.trim().length).toBeGreaterThan(0);
        expect(step.name.trim().length).toBeGreaterThan(0);
        expect(step.criterion).toMatch(/^(\d+ (повтор|повтора|повторов|секунда|секунды|секунд)|форма)$/);
        if (step.note !== undefined) expect(step.note.trim().length).toBeGreaterThan(0);
      }
    }
    const criteria = CALISTHENICS_PROGRESSIONS.flatMap((p) => p.steps.map((s) => s.criterion));
    expect(criteria.some((c) => c === 'форма')).toBe(true);
    expect(criteria.some((c) => c.endsWith('секунд'))).toBe(true);
    expect(criteria.some((c) => c.includes('повтор'))).toBe(true);
  });

  it('listCalisthenicsProgressions возвращает копии: мутация не портит справочник', () => {
    const list = listCalisthenicsProgressions();
    list[0].name = 'X';
    list[0].steps[0].name = 'Y';
    expect(listCalisthenicsProgressions()[0].name).not.toBe('X');
    expect(listCalisthenicsProgressions()[0].steps[0].name).not.toBe('Y');
  });
});

describe('calisthenics.engine: прогресс и хранение', () => {
  it('пустое хранилище → все движения на шаге 0; summary 0 из 8', () => {
    const map = loadCalisthenicsProgress();
    for (const progression of CALISTHENICS_PROGRESSIONS) {
      expect(map[progression.id]).toBe(0);
    }
    const states = getCalisthenicsProgress();
    expect(states).toHaveLength(CALISTHENICS_PROGRESSIONS.length);
    for (const state of states) {
      expect(state.stepIndex).toBe(0);
      expect(state.stepNumber).toBe(1);
      expect(state.completed).toBe(false);
      expect(state.steps.length).toBe(state.stepCount);
    }
    expect(calisthenicsSummary()).toEqual({ total: CALISTHENICS_PROGRESSIONS.length, completed: 0 });
  });

  it('markCalisthenicsStep сохраняет шаг в he_calisthenics_progress_v1 и читается заново', () => {
    const next = markCalisthenicsStep('pullups', 2);
    expect(next.pullups).toBe(2);
    expect(loadCalisthenicsProgress().pullups).toBe(2);
    expect(JSON.parse(localStorage.getItem(CALISTHENICS_PROGRESS_KEY) || '{}')).toEqual({ pullups: 2 });

    const states = getCalisthenicsProgress();
    const pullups = states.find((s) => s.id === 'pullups');
    expect(pullups?.stepIndex).toBe(2);
    expect(pullups?.stepNumber).toBe(3);
    expect(pullups?.completed).toBe(false);

    const other = states.find((s) => s.id === 'plank');
    expect(other?.stepIndex).toBe(0);
  });

  it('клэмп шага 0..steps.length: отрицательное → 0, больше длины → все шаги, дробное → floor', () => {
    const count = CALISTHENICS_PROGRESSIONS.find((p) => p.id === 'pullups')!.steps.length;
    expect(markCalisthenicsStep('pullups', 99).pullups).toBe(count);
    expect(markCalisthenicsStep('pullups', -5).pullups).toBe(0);
    expect(markCalisthenicsStep('pullups', 2.9).pullups).toBe(2);
    expect(markCalisthenicsStep('pullups', Number.NaN).pullups).toBe(0);
    // неизвестное движение ничего не меняет
    markCalisthenicsStep('pullups', 3);
    const afterUnknown = markCalisthenicsStep('nope', 5);
    expect(afterUnknown.pullups).toBe(3);
    expect(afterUnknown.nope).toBeUndefined();
  });

  it('освоение последнего шага → completed, summary.completed растёт', () => {
    const len = CALISTHENICS_PROGRESSIONS.find((p) => p.id === 'hang')!.steps.length;
    markCalisthenicsStep('hang', len - 1);
    let state = getCalisthenicsProgress().find((s) => s.id === 'hang');
    expect(state?.completed).toBe(false);
    expect(state?.stepNumber).toBe(len);

    markCalisthenicsStep('hang', len);
    state = getCalisthenicsProgress().find((s) => s.id === 'hang');
    expect(state?.completed).toBe(true);
    expect(state?.stepNumber).toBe(len);
    expect(calisthenicsSummary()).toEqual({ total: CALISTHENICS_PROGRESSIONS.length, completed: 1 });

    // сброс одного движения возвращает его на шаг 0, остальные не трогает
    markCalisthenicsStep('plank', 1);
    resetCalisthenicsProgress('hang');
    expect(loadCalisthenicsProgress().hang).toBe(0);
    expect(loadCalisthenicsProgress().plank).toBe(1);
    expect(calisthenicsSummary().completed).toBe(0);
  });

  it('resetCalisthenicsProgress без аргумента очищает весь прогресс', () => {
    markCalisthenicsStep('pullups', 3);
    markCalisthenicsStep('plank', 2);
    const cleared = resetCalisthenicsProgress();
    expect(cleared.pullups).toBe(0);
    expect(cleared.plank).toBe(0);
    expect(JSON.parse(localStorage.getItem(CALISTHENICS_PROGRESS_KEY) || '{}')).toEqual({});
  });

  it('мусор в storage: битый JSON, массив, строки, чужие id → безопасные нули', () => {
    localStorage.setItem(CALISTHENICS_PROGRESS_KEY, '{broken');
    expect(loadCalisthenicsProgress().pullups).toBe(0);

    localStorage.setItem(CALISTHENICS_PROGRESS_KEY, JSON.stringify(['pullups']));
    expect(loadCalisthenicsProgress().pullups).toBe(0);

    localStorage.setItem(
      CALISTHENICS_PROGRESS_KEY,
      JSON.stringify({ pullups: 'abc', plank: -3, dips: 999, hang: 2.7, nope: 4 }),
    );
    const map = loadCalisthenicsProgress();
    expect(map.pullups).toBe(0);
    expect(map.plank).toBe(0);
    expect(map.dips).toBe(CALISTHENICS_PROGRESSIONS.find((p) => p.id === 'dips')!.steps.length);
    expect(map.hang).toBe(2);
    expect(map.nope).toBeUndefined();
  });

  it('запись при ошибке localStorage (квота) не бросает', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => markCalisthenicsStep('pullups', 2)).not.toThrow();
    expect(() => resetCalisthenicsProgress()).not.toThrow();
    spy.mockRestore();
    expect(loadCalisthenicsProgress().pullups).toBe(0);
  });

  it('getCalisthenicsProgress принимает свой список прогрессий и пустой список', () => {
    const custom = [
      {
        id: 'custom',
        name: 'Своё движение',
        steps: [{ id: 'c1', name: 'Шаг 1', criterion: 'форма' }],
      },
    ];
    const rows = getCalisthenicsProgress(custom, { custom: 5 });
    expect(rows).toHaveLength(1);
    expect(rows[0].stepIndex).toBe(1);
    expect(rows[0].completed).toBe(true);
    expect(rows[0].stepNumber).toBe(1);
    expect(calisthenicsSummary(custom, { custom: 1 })).toEqual({ total: 1, completed: 1 });
    expect(getCalisthenicsProgress([], {})).toEqual([]);
  });
});
