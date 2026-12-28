/**
 * arm-constructor-wave6-2026-12.test.tsx — wave 6 (финальный паритет с BB):
 *  - пересчёт остатка мезоцикла по факту дневника (`replan-from-fact` → `replan-result`);
 *  - undo/redo ручных правок (`edit-undo` / `edit-redo`, до 20 шагов, сброс чистит историю);
 *  - fallback-замены `swapCandidatesFor` по мышце/паттерну + метаданные снаряда/сложности;
 *  - JSON-бэкап плана (`export-json`) через core/apk-share;
 *  - read-only потребитель годового оверлея армлифтинга (`armlift-annual-overlay`) на шаге «Год».
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(async () => 'saved' as const),
  saveTextFileApk: vi.fn(async () => 'saved' as const),
  saveCsvApk: vi.fn(async () => 'saved' as const),
  copyOrShareText: vi.fn(async () => 'copied' as const),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, ...share };
});

import { ArmAutoConstructor, swapCandidatesFor } from '../ArmAutoConstructor';
import { ARM_EXERCISES } from '../../../../core/exercise-catalog-arm';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

function makePlan(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlan(plan: any, week1Iso: string) {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
      planStartWeek: week1Iso,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  localStorage.setItem('he_arm_plan_built_at', week1Iso);
  return saved;
}

/** Лёгкий факт по упражнению плана (wrist_flexors) — stalled → RIR+1 в остатке. */
function seedLightDiary(plan: any) {
  const ex = (plan?.weeks?.[0]?.sessions || [])
    .flatMap((s: any) => s.exercises || [])
    .find((e: any) => e.muscle === 'wrist_flexors');
  localStorage.setItem(
    'he_workout_log_v2',
    JSON.stringify([
      {
        date: localIsoDate(),
        exercises: [
          {
            exerciseName: ex?.name || 'Тест факта',
            muscle: 'wrist_flexors',
            sets: [{ weightKg: 1, reps: 1, rir: 4 }],
          },
        ],
      },
    ]),
  );
}

describe('ARM wave 6: source-guard', () => {
  it('хуки и импорты wave 6 на месте', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-replan.engine'");
    expect(SRC).toContain('replanArmMesoFromFact(');
    expect(SRC).toContain('armReplanLines(');
    expect(SRC).toContain('data-arm="replan-from-fact"');
    expect(SRC).toContain('data-arm="replan-result"');
    expect(SRC).toContain('data-arm="edit-undo"');
    expect(SRC).toContain('data-arm="edit-redo"');
    expect(SRC).toContain('data-arm="export-json"');
    expect(SRC).toContain('exportedAt: new Date().toISOString()');
    expect(SRC).toContain('version: 1');
    expect(SRC).toContain("from '../../../engines/arm/armlift-annual-bridge.engine'");
    expect(SRC).toContain('loadArmliftAnnualOverlay(');
    expect(SRC).toContain('data-arm="armlift-annual-overlay"');
    expect(SRC).toContain('data-arm="edit-history"');
  });
});

describe('ARM wave 6: пересчёт остатка по факту дневника', () => {
  it('кнопка пересчитывает остаток (stalled → RIR+1), показывает результат и сохраняет план', async () => {
    const plan = makePlan();
    const week1Iso = shiftIsoDate(localIsoDate(), -2);
    seedSavedPlan(plan, week1Iso);
    // Заведомо лёгкий факт по сгибателям кисти → stalled → RIR+1 в остатке.
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: localIsoDate(),
          exercises: [
            {
              exerciseName: 'Тест факта',
              muscle: 'wrist_flexors',
              sets: [{ weightKg: 1, reps: 1, rir: 4 }],
            },
          ],
        },
      ]),
    );

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const btn = document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка пересчёта').not.toBeNull();
    expect(btn!.disabled).toBe(false);

    fireEvent.click(btn!);
    const result = document.querySelector('[data-arm="replan-result"]') as HTMLElement | null;
    expect(result, 'блок результата пересчёта').not.toBeNull();
    expect(result!.textContent).toContain('Пересчитано с Н1');
    expect(result!.textContent).toContain('RIR+1');

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 1 по факту');
    });
  }, 30000);

  it('без дневника кнопка disabled, блока результата нет', () => {
    const plan = makePlan();
    seedSavedPlan(plan, localIsoDate());
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const btn = document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка пересчёта').not.toBeNull();
    expect(btn!.disabled).toBe(true);
    expect(document.querySelector('[data-arm="replan-result"]')).toBeNull();
  }, 30000);

  it('P1a: повторный пересчёт (другая неделя) перезаписывает he_arm_last_plan последним планом', async () => {
    const plan = makePlan();
    seedSavedPlan(plan, shiftIsoDate(localIsoDate(), -2));
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const replanBtn = () => document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement;
    expect(replanBtn().disabled).toBe(false);

    fireEvent.click(replanBtn());
    expect(document.querySelector('[data-arm="replan-result"]')?.textContent || '').toContain('Пересчитано с Н1');
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 1 по факту');
    });

    const week2 = document.querySelectorAll('[data-arm="week-pills"] button')[1] as HTMLButtonElement | undefined;
    expect(week2, 'пилюля недели 2').toBeTruthy();
    fireEvent.click(week2!);
    fireEvent.click(replanBtn());
    await waitFor(() => {
      expect(document.querySelector('[data-arm="replan-result"]')?.textContent || '').toContain('Пересчитано с Н2');
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 2 по факту');
    });
  }, 30000);

  it('P1b: weekSel=1 не фиксирует fromWeek — календарь замораживает прожитые недели', async () => {
    const plan = makePlan();
    // План стартовал 10 дней назад: неделя 1 прожита, первая незавершённая — неделя 2.
    seedSavedPlan(plan, shiftIsoDate(localIsoDate(), -10));
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const btn = document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    const result = document.querySelector('[data-arm="replan-result"]') as HTMLElement | null;
    expect(result?.textContent || '').toContain('Пересчитано с Н2');
    expect(result?.textContent || '').toContain('заморожено нед 1');
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 2 по факту');
    });
  }, 30000);

  it('P1c: «Добить худшую точку» при активном replan не теряет overlay пересчёта', async () => {
    const plan = makePlan();
    // Освобождаем бюджет недели (убираем по одному упражнению), чтобы инъекция
    // худшей точки реально добавила коррекцию, а не упёрлась в budget 85.
    for (const wk of plan.weeks) {
      let removed = false;
      for (const sess of wk.sessions) {
        const idx = (sess.exercises || []).findIndex((e: any) => e.muscle !== 'wrist_flexors' && Number(e.sets) >= 3);
        if (idx >= 0 && !removed) {
          sess.exercises.splice(idx, 1);
          removed = true;
        }
      }
    }
    seedSavedPlan(plan, shiftIsoDate(localIsoDate(), -2));
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    fireEvent.click(document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement);
    expect(document.querySelector('[data-arm="replan-result"]')?.textContent || '').toContain('Пересчитано с Н1');

    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const worstBtn = document.querySelector('[data-arm="plan-audit-worst"]') as HTMLButtonElement | null;
    expect(worstBtn, 'кнопка добивки худшей точки').not.toBeNull();
    fireEvent.click(worstBtn!);
    expect(document.body.textContent).toContain('Добито');
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      const rationale = (storedPlan.rationale || []).join(' ');
      expect(rationale).toContain('Пересчёт с недели 1 по факту');
      expect(rationale).toContain('Арм-диагностика: инъецировано');
    });
  }, 30000);
});

describe('ARM wave 6: undo/redo правок', () => {
  it('правка → отмена возвращает сеты → повтор применяет снова; сброс чистит историю', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });

    const undoBtn = () => document.querySelector('[data-arm="edit-undo"]') as HTMLButtonElement;
    const redoBtn = () => document.querySelector('[data-arm="edit-redo"]') as HTMLButtonElement;
    expect(undoBtn(), 'кнопка отмены').not.toBeNull();
    expect(redoBtn(), 'кнопка повтора').not.toBeNull();
    expect(undoBtn().disabled).toBe(true);
    expect(redoBtn().disabled).toBe(true);

    const rowText = () =>
      (screen.getAllByRole('button', { name: /Править / })[0].closest('.ad-ex') as HTMLElement).textContent || '';
    const toggle = screen.getAllByRole('button', { name: /Править / })[0];
    const exName = (toggle.getAttribute('aria-label') || '').replace('Править ', '');
    expect(rowText()).not.toContain('9×');
    fireEvent.click(toggle);
    const setsInput = screen.getByLabelText(`Сеты ${exName}`) as HTMLInputElement;
    fireEvent.change(setsInput, { target: { value: '9' } });
    expect(rowText()).toContain('9×');
    expect(undoBtn().disabled).toBe(false);
    expect(redoBtn().disabled).toBe(true);

    fireEvent.click(undoBtn());
    expect(rowText()).not.toContain('9×');
    expect(undoBtn().disabled).toBe(true);
    expect(redoBtn().disabled).toBe(false);

    fireEvent.click(redoBtn());
    expect(rowText()).toContain('9×');
    expect(undoBtn().disabled).toBe(false);
    expect(redoBtn().disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить правки' }));
    expect(rowText()).not.toContain('9×');
    expect(undoBtn().disabled).toBe(true);
    expect(redoBtn().disabled).toBe(true);
    expect(document.body.textContent).not.toContain('✏️ Правки:');
  }, 90000);
});

describe('ARM wave 6: fallback-замены по мышце/паттерну', () => {
  it('одиночная substitutionGroup → fallback без себя, с уважением снаряда и детерминизмом', () => {
    const sgCounts = new Map<string | undefined, number>();
    for (const e of ARM_EXERCISES) sgCounts.set(e.substitutionGroup, (sgCounts.get(e.substitutionGroup) || 0) + 1);
    const lone: any = ARM_EXERCISES.find((e) => sgCounts.get(e.substitutionGroup) === 1);
    expect(lone, 'упражнение одиночной группы').toBeTruthy();
    const ex = {
      exerciseId: lone.id,
      name: lone.name,
      muscle: 'wrist_flexors',
      movementPattern: lone.movementPattern,
      substitutionGroup: lone.substitutionGroup,
      equipment: lone.equipment,
    };
    const first = swapCandidatesFor(ex);
    const second = swapCandidatesFor(ex);
    expect(first.length).toBeGreaterThan(0);
    expect(first).toEqual(second);
    expect(first.some((c) => c.id === lone.id || c.name === lone.name)).toBe(false);
    expect(first.every((c) => c.fallback === true)).toBe(true);
    expect(first.every((c) => c.equipment === lone.equipment)).toBe(true);
    expect(first.every((c) => !!c.equipment && !!c.difficulty)).toBe(true);
  });

  it('большая substitutionGroup — только своя группа, без fallback', () => {
    const ex = {
      exerciseId: 'wrist_curl_bb',
      name: 'Сгибание кисти со штангой',
      muscle: 'wrist_flexors',
      equipment: 'barbell',
      substitutionGroup: 'cup_iso',
    };
    const cands = swapCandidatesFor(ex);
    expect(cands.length).toBeGreaterThanOrEqual(2);
    expect(cands.every((c) => ARM_EXERCISES.find((e) => e.id === c.id)?.substitutionGroup === 'cup_iso')).toBe(true);
    expect(cands.every((c) => !c.fallback)).toBe(true);
  });

  it('в редакторе есть поиск замены, сброс запроса при открытии и метаданные', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    const toggle = screen.getAllByRole('button', { name: /Править / })[0];
    const exName = (toggle.getAttribute('aria-label') || '').replace('Править ', '');
    fireEvent.click(toggle);
    expect(screen.getByLabelText(`Поиск замены для ${exName}`)).toBeTruthy();
    expect(document.querySelector('[data-arm="swap-meta"]')?.textContent || '').toMatch(/·/);
    fireEvent.change(screen.getByLabelText(`Поиск замены для ${exName}`), { target: { value: 'нет-такого-снаряда' } });
    expect(document.querySelector('[data-arm="swap-no-match"]')?.textContent || '').toContain('Нет замен по запросу');
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect((screen.getByLabelText(`Поиск замены для ${exName}`) as HTMLInputElement).value).toBe('');
  }, 90000);
});

describe('ARM wave 6: JSON-бэкап плана', () => {
  it('export-json сохраняет { version, exportedAt, plan.inputSnapshot } без дубля inputSnapshot', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    const btn = document.querySelector('[data-arm="export-json"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка JSON').not.toBeNull();
    expect(btn!.disabled).toBe(false);

    fireEvent.click(btn!);
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const args = share.saveTextFileApk.mock.calls[0] as any[];
    expect(String(args[0])).toMatch(/^arm-plan-.+-8w\.json$/);
    expect(args[2]).toBe('application/json;charset=utf-8');
    const payload = JSON.parse(String(args[1]));
    expect(payload.version).toBe(1);
    expect(typeof payload.exportedAt).toBe('string');
    expect(payload.plan.weeks.length).toBe(8);
    expect('inputSnapshot' in payload).toBe(false);
    expect(payload.plan.inputSnapshot).toBeTruthy();
    await screen.findByText('💾 Сохранено');
  }, 60000);
});

describe('ARM wave 6: годовой оверлей армлифтинга (read-only)', () => {
  it('показывает старт/фокус оверлея и подсказку покрытия блоком года', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_armlift_annual_sync_v1',
      JSON.stringify({
        updatedAt: '2026-12-01T00:00:00.000Z',
        startWeek: 2,
        weeks: [
          { week: 2, focus: ['grip', 'pinch'], note: 'Армлифтинг спец: RT' },
          { week: 3, focus: ['grip'], note: 'Армлифтинг спец: Axle' },
        ],
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    const overlay = document.querySelector('[data-arm="armlift-annual-overlay"]') as HTMLElement | null;
    expect(overlay, 'блок оверлея').not.toBeNull();
    expect(overlay!.textContent).toContain('старт нед 2');
    expect(overlay!.textContent).toContain('grip/pinch');
    expect(overlay!.textContent).toContain('перенесите/учтите');
    const hint = overlay!.querySelector('[data-arm="armlift-annual-overlay-hint"]') as HTMLElement | null;
    expect(hint, 'подсказка покрытия блоком года').not.toBeNull();
    expect(hint!.textContent).toContain('покрывает недели оверлея 2–3');
  });

  it('без согласия блок не рендерится', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    expect(document.querySelector('[data-arm="armlift-annual-overlay"]')).toBeNull();
  });

  it('P3: фокус-недели — только спец (фокус/note «спец»), поддержание фаз не фокус', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_armlift_annual_sync_v1',
      JSON.stringify({
        updatedAt: '2026-12-01T00:00:00.000Z',
        startWeek: 2,
        weeks: [
          { week: 2, focus: ['grip'], note: 'Армлифтинг спец: RT' },
          { week: 3, focus: [], note: 'Армлифтинг: поддержание фаз' },
        ],
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    const overlay = document.querySelector('[data-arm="armlift-annual-overlay"]') as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain('Н2: grip — Армлифтинг спец: RT');
    expect(overlay!.textContent).not.toContain('Н3:');
    expect(overlay!.textContent).not.toContain('поддержание фаз');
  });

  it('P3: покрытие учитывает все пересекающиеся блоки года (WAF Worlds)', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_armlift_annual_sync_v1',
      JSON.stringify({
        updatedAt: '2026-12-01T00:00:00.000Z',
        startWeek: 40,
        weeks: [
          { week: 40, focus: ['grip'], note: 'Армлифтинг спец: RT' },
          { week: 50, focus: ['pinch'], note: 'Армлифтинг спец: Axle' },
        ],
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    const series = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'WAF Worlds',
    );
    expect(series, 'чип серии WAF Worlds').toBeTruthy();
    fireEvent.click(series!);
    const hint = document.querySelector('[data-arm="armlift-annual-overlay-hint"]') as HTMLElement | null;
    expect(hint, 'подсказка покрытия').not.toBeNull();
    expect(hint!.getAttribute('data-coverage')).toBe('full');
    expect(hint!.textContent).toContain('Сила');
    expect(hint!.textContent).toContain('Пик');
    expect(hint!.textContent).toContain('покрывают недели оверлея 40–50');
  });

  it('P3: оверлей вне года — честно частично покрыт/не покрыт', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_armlift_annual_sync_v1',
      JSON.stringify({
        updatedAt: '2026-12-01T00:00:00.000Z',
        startWeek: 50,
        weeks: [
          { week: 50, focus: ['grip'], note: 'Армлифтинг спец: RT' },
          { week: 60, focus: ['pinch'], note: 'Армлифтинг спец: Axle' },
        ],
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    const hint = document.querySelector('[data-arm="armlift-annual-overlay-hint"]') as HTMLElement | null;
    expect(hint, 'подсказка покрытия').not.toBeNull();
    expect(hint!.getAttribute('data-coverage')).toBe('partial');
    expect(hint!.textContent).toContain('частично');
    expect(hint!.textContent).toContain('покрыто 50–52');
    expect(hint!.textContent).toContain('не покрыто 53–60');
  });

  it('P3: отзыв согласия убирает оверлей без смены шага (перечитываем на рендере)', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_armlift_annual_sync_v1',
      JSON.stringify({
        updatedAt: '2026-12-01T00:00:00.000Z',
        startWeek: 2,
        weeks: [{ week: 2, focus: ['grip'], note: 'Армлифтинг спец: RT' }],
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    expect(document.querySelector('[data-arm="armlift-annual-overlay"]')).not.toBeNull();
    localStorage.setItem('he_arm_consent_v1', '0');
    fireEvent.click(screen.getByRole('button', { name: 'WAF Worlds' }));
    expect(document.querySelector('[data-arm="armlift-annual-overlay"]')).toBeNull();
  });
});

describe('ARM wave 6: post-review hardening (P2/P3)', () => {
  it('source-guard: persist-fail rollback, replan base/fromWeek, injection audit', () => {
    expect(SRC).toContain('const persistFailRef = React.useRef(');
    expect(SRC).toContain('Не удалось сохранить план в хранилище (доступно/переполнено)');
    expect(SRC).toContain('committedEditsRef.current = prevSignature');
    expect(SRC).toContain(
      'const baseForReplan = replanPlan && builtPlan ? applyArmEdits(builtPlan, armEdits, armWorkMax) : viewPlan;',
    );
    expect(SRC).toContain('const replanHasStartAnchor = (() => {');
    expect(SRC).toContain('fromWeek: weekSel > 1 ? weekSel : replanHasStartAnchor ? undefined : 1,');
    expect(SRC).toContain('data-arm="replan-hint"');
    expect(SRC).toContain('const injectionAudit = useMemo(');
    expect(SRC).toContain('injectionAudit?.missing ?? []');
    expect(SRC).toContain('worstArmPoint(injectionBase, injectionMissing)');
    expect(SRC).not.toContain('worstArmPoint(injectionBase, planAudit.missing)');
    expect(SRC).toContain('Добить худшую точку (');
    expect(SRC).toContain('{injectionMissing[0]}');
  });

  it('P2-2: сбой записи в хранилище не теряется молча — ошибка и повтор при следующем пересчёте', async () => {
    const plan = makePlan();
    seedSavedPlan(plan, shiftIsoDate(localIsoDate(), -2));
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const replanBtn = () => document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement;
    expect(replanBtn().disabled).toBe(false);

    const origSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_last_plan' || key === 'he_arm_plan_saved') {
        throw new DOMException('quota', 'QuotaExceededError');
      }
      origSetItem(key, value);
    });
    const storedBefore = localStorage.getItem('he_arm_last_plan');

    fireEvent.click(replanBtn());
    await waitFor(() => {
      expect(document.querySelector('[data-arm="msg"]')?.textContent || '').toContain(
        'Не удалось сохранить план в хранилище',
      );
    });
    expect(document.querySelector('[data-arm="replan-result"]')?.textContent || '').toContain('Пересчитано с Н1');
    expect(localStorage.getItem('he_arm_last_plan')).toBe(storedBefore);

    quota.mockRestore();
    fireEvent.click(replanBtn());
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 1 по факту');
    });
  }, 30000);

  it('P2-3: повторный пересчёт по тем же фактам идемпотентен — шаг RIR не накапливается', async () => {
    const plan = makePlan();
    seedSavedPlan(plan, shiftIsoDate(localIsoDate(), -2));
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const replanBtn = () => document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement;

    fireEvent.click(replanBtn());
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 1 по факту');
    });
    const afterFirst = localStorage.getItem('he_arm_last_plan');

    fireEvent.click(replanBtn());
    expect(document.querySelector('[data-arm="replan-result"]')?.textContent || '').toContain('Пересчитано с Н1');
    await waitFor(() => expect(localStorage.getItem('he_arm_last_plan')).toBe(afterFirst));
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(afterFirst);
  }, 30000);

  it('P2-4: без даты старта подсказка честная — пересчёт всего плана с недели 1', async () => {
    const plan = makePlan();
    if (plan.inputSnapshot) delete (plan.inputSnapshot as any).planStartWeek;
    const saved = {
      ...plan,
      inputSnapshot: {
        ...plan.inputSnapshot,
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
      },
    };
    // Дата сборки есть, но это не дата старта плана (план не привязан к календарю).
    localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
    localStorage.setItem('he_arm_plan_built_at', localIsoDate());
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    const hint = document.querySelector('[data-arm="replan-hint"]') as HTMLElement | null;
    expect(hint, 'подсказка пересчёта').not.toBeNull();
    expect(hint!.textContent || '').toMatch(/дата старта не задана/i);
    expect(hint!.textContent || '').toContain('пересчёт всего плана с недели 1');
    const btn = document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(document.querySelector('[data-arm="replan-result"]')?.textContent || '').toContain('Пересчитано с Н1');
  }, 30000);

  it('P3-7: фокус-недели >6 не обрезаются молча — показывается счётчик +N', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    const weeks = Array.from({ length: 8 }, (_, i) => ({
      week: i + 2,
      focus: ['grip'],
      note: `Армлифтинг спец: RT${i + 1}`,
    }));
    localStorage.setItem(
      'he_armlift_annual_sync_v1',
      JSON.stringify({ updatedAt: '2026-12-01T00:00:00.000Z', startWeek: 2, weeks }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    const overlay = document.querySelector('[data-arm="armlift-annual-overlay"]') as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain('Н7:');
    expect(overlay!.textContent).not.toContain('Н8:');
    expect(overlay!.textContent).not.toContain('Н9:');
    expect(overlay!.textContent).toContain('+2');
  });

  it('P3-10a: export-json вырезает inputSnapshot.previousPlan, оставляя inputSnapshot', async () => {
    const plan = makePlan();
    const marker = 'PREV_PLAN_MARKER_WAVE6';
    const saved = {
      ...plan,
      inputSnapshot: {
        ...plan.inputSnapshot,
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
        previousPlan: { marker },
      },
    };
    localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    const btn = document.querySelector('[data-arm="export-json"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка JSON').not.toBeNull();
    expect(btn!.disabled).toBe(false);
    fireEvent.click(btn!);
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const raw = String((share.saveTextFileApk.mock.calls[0] as any[])[1]);
    expect(raw).not.toContain(marker);
    const payload = JSON.parse(raw);
    expect(payload.plan.inputSnapshot).toBeTruthy();
    expect('previousPlan' in payload.plan.inputSnapshot).toBe(false);
  }, 60000);

  it('P3-10b: сброс правок после пересчёта возвращает в хранилище базовый план', async () => {
    const plan = makePlan();
    const saved = seedSavedPlan(plan, shiftIsoDate(localIsoDate(), -2));
    const baseWeeks = JSON.stringify(saved.weeks);
    seedLightDiary(plan);
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    fireEvent.click(document.querySelector('[data-arm="replan-from-fact"]') as HTMLButtonElement);
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).toContain('Пересчёт с недели 1 по факту');
      expect(JSON.stringify(storedPlan.weeks)).not.toBe(baseWeeks);
    });

    // Правка нужна, чтобы появилась кнопка «Сбросить правки»; она же снимает replan.
    const toggle = screen.getAllByRole('button', { name: /Править / })[0];
    const exName = (toggle.getAttribute('aria-label') || '').replace('Править ', '');
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText(`Сеты ${exName}`), { target: { value: '9' } });
    const resetBtn = document.querySelector('[data-arm="edits-reset"]') as HTMLButtonElement | null;
    expect(resetBtn, 'кнопка сброса правок').not.toBeNull();
    fireEvent.click(resetBtn!);
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect((storedPlan.rationale || []).join(' ')).not.toContain('Пересчёт с недели 1 по факту');
      expect(JSON.stringify(storedPlan.weeks)).toBe(baseWeeks);
    });
  }, 30000);
});
