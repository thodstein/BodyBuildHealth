/**
 * ss-wave14-planview-integration.test.tsx — волна 14 (ТА/стронг UI, WS-G):
 *  - замена упражнения в StrengthSportPlanView использует suggestExerciseAlternativesForPlan
 *    (оборудование/ограничения из plan.inputSnapshot), показывает reason/note и «сменит паттерн»,
 *    пустой список — честная строка;
 *  - компактный блок валидации [data-ss="plan-validation"]: errors/warnings из
 *    validateStrengthSportPlan, лимит 6 пунктов + «ещё K», чистый план — без блока;
 *  - «♻ Пересобрать остаток по журналу»: replanRemainder, прожитая неделя не меняется,
 *    будущие веса масштабируются, отказ родителя → warn, нет логов/1 неделя → disabled,
 *    ok:false и «изменений нет» — честные сообщения, undo откатывает пересборку.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import {
  buildStrengthSportPlan,
  validateStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { replanRemainder } from '../../../../engines/strength-sport/strength-sport-replan.engine';
import {
  suggestExerciseAlternatives,
  suggestExerciseAlternativesForPlan,
} from '../../../../engines/strength-sport/strength-sport-exercise-replace.engine';
import { SS_EX_META } from '../../../../engines/strength-sport/strength-sport-pool.engine';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WORK_MAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function baseProps(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}): PlanViewProps {
  return {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 2,
    bodyweight: 82,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: 0,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
    onMedleyChange: vi.fn(),
    annual: null,
    onAnnualChange: vi.fn(),
    annualCycleSel: null,
    onAnnualCycleSel: vi.fn(),
    rankedCycles: [],
    msg: '',
    setMsg: vi.fn(),
    seasonGppWeeks: 4,
    setSeasonGppWeeks: vi.fn(),
    seasonTransWeeks: 2,
    setSeasonTransWeeks: vi.fn(),
    onExportProgram: vi.fn(),
    onBuildSeason: vi.fn(),
    onBuildAnnualFromCycles: vi.fn(),
    ...over,
  };
}

function renderView(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}) {
  return render(<StrengthSportPlanView {...baseProps(plan, over)} />);
}

/** Родитель-обёртка: хранит plan и msg, как реальный конструктор. */
function renderHarness(initial: StrengthSportPlan) {
  const control = {
    reject: false,
    calls: [] as StrengthSportPlan[],
    current: initial,
    msg: '',
    setPlan: (_p: StrengthSportPlan) => {},
  };
  function Harness() {
    const [plan, setPlanState] = React.useState<StrengthSportPlan>(initial);
    const [msg, setMsgState] = React.useState('');
    control.current = plan;
    control.msg = msg;
    control.setPlan = (p: StrengthSportPlan) => setPlanState(p);
    const props = baseProps(plan, {
      msg,
      setMsg: setMsgState,
      onUpdatePlan: (next: StrengthSportPlan) => {
        control.calls.push(next);
        if (control.reject) return false;
        setPlanState(next);
        return true;
      },
    });
    return <StrengthSportPlanView {...props} />;
  }
  const view = render(<Harness />);
  return { ...view, control };
}

/** Ручной план для проверки замены: одно упражнение back_squat, оборудование только штанга. */
function replacePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-w14-replace',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'back_squat',
                name: 'Присед со штангой',
                group: 'legs',
                pattern: 'squat',
                role: 'primary',
                character: 'тяж',
                sets: 2,
                reps: '3',
                rir: 2,
                weight: 120,
                workSets: [
                  { weight: 120, reps: 3, pct: 80, rir: 2 },
                  { weight: 120, reps: 3, pct: 80, rir: 2 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { ...WORK_MAX },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 1,
      equipment: ['barbell'],
    },
    ...over,
  } as any;
}

function pullupPlan(): StrengthSportPlan {
  return replacePlan({
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'pull_day',
            character: 'тяж',
            exercises: [
              {
                id: 'pullup',
                name: 'Подтягивания',
                group: 'back',
                pattern: 'vertical_pull',
                role: 'accessory',
                character: 'памп',
                sets: 2,
                reps: '5',
                rir: 2,
                weight: 0,
                workSets: [
                  { weight: 0, reps: 5, rir: 2 },
                  { weight: 0, reps: 5, rir: 2 },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
}

function replanPlan(): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WORK_MAX },
  } as any) as StrengthSportPlan;
  return { ...built, id: 'p-w14-replan' };
}

/** Валидные записи журнала за неделю плана: факт = план × weightScale. */
function logsForPlanWeek(plan: StrengthSportPlan, weekNo: number, weightScale = 1): SSessionSetLog[] {
  const out: SSessionSetLog[] = [];
  const wk = plan.weeksData.find((w) => Number(w.week) === weekNo);
  if (!wk) return out;
  let seq = 0;
  for (const sess of wk.sessions) {
    for (const ex of sess.exercises) {
      ex.workSets.forEach((ws, setIndex) => {
        const targetWeightKg = Number(ws.weight) || 0;
        const targetReps = Number(ws.reps) || 0;
        const actualWeightKg = targetWeightKg > 0 ? targetWeightKg * weightScale : targetWeightKg;
        out.push({
          id: `${plan.id}|w${weekNo}|d${sess.day}|${ex.id}|s${setIndex}`,
          planId: plan.id,
          date: '2026-01-05',
          week: weekNo,
          day: sess.day,
          sessionTag: sess.sessionTag,
          exerciseId: ex.id,
          exerciseName: ex.name,
          setIndex,
          targetWeightKg,
          targetReps,
          actualWeightKg,
          actualReps: targetReps,
          missedReps: 0,
          made: true,
          ts: 1000 + seq,
        });
        seq += 1;
      });
    }
  }
  return out;
}

/** Успешная пересборка остатка в harness (логи недели 1 с фактом ×1.1). */
async function renderSuccessfulReplan() {
  const plan = replanPlan();
  const logs = logsForPlanWeek(plan, 1, 1.1);
  const expected = replanRemainder(plan, logs, {});
  localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
  const rendered = renderHarness(plan);
  fireEvent.click(rendered.container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement);
  await waitFor(() => expect(rendered.control.msg).toContain('♻ Остаток пересобран: нед'));
  expect(rendered.container.querySelector('[data-ss="replan-status"]')).toBeTruthy();
  return { ...rendered, expected };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Волна 14: PlanView — умная замена упражнений', () => {
  it('альтернативы из suggestExerciseAlternativesForPlan (оборудование из snapshot), с reason/note и заменой', async () => {
    const plan = replacePlan();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    const legacyIds = suggestExerciseAlternatives(ex).map((a) => a.id);
    const expected = suggestExerciseAlternativesForPlan(plan, ex);
    expect(legacyIds).toContain('hack_squat');
    expect(expected.map((a) => a.id)).not.toContain('hack_squat');
    expect(expected.length).toBeGreaterThan(0);
    const before = JSON.stringify(plan);

    const { container, control } = renderHarness(plan);
    fireEvent.click(
      container.querySelector('[data-ss="exercise"] button[aria-label^="Заменить: "]') as HTMLButtonElement,
    );
    const menu = container.querySelector('[data-replace-for="1:1:back_squat"]') as HTMLElement | null;
    expect(menu).toBeTruthy();
    const btns = Array.from(menu!.querySelectorAll('[data-replace-alt]')) as HTMLButtonElement[];
    expect(btns.map((b) => b.getAttribute('data-replace-alt'))).toEqual(expected.map((a) => a.id));

    btns.forEach((btn, i) => {
      const alt = expected[i];
      expect(btn.getAttribute('type')).toBe('button');
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(btn.getAttribute('aria-label')).toBe(`Заменить на ${alt.name}`);
      expect(btn.getAttribute('title')).toBe(alt.reason || alt.note);
      expect(btn.getAttribute('data-replace-priority')).toBe(String(alt.priority));
      expect(textOf(btn)).toContain(alt.name);
      expect(textOf(btn)).toContain(alt.reason || alt.note || '');
    });

    const first = btns[0];
    const alt = expected[0];
    fireEvent.click(first);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    const replaced = next.weeksData[0].sessions[0].exercises[0];
    expect(replaced.id).toBe(alt.id);
    expect(replaced.name).toBe(alt.name);
    expect(JSON.stringify(plan)).toBe(before);
    await waitFor(() => expect(control.msg).toContain(`Заменено на «${alt.name}»`));
  });

  it('альтернатива с другим паттерном помечена «сменит паттерн» в видимой подписи, title остаётся reason', () => {
    const plan = pullupPlan();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    const expected = suggestExerciseAlternativesForPlan(plan, ex);
    const patternChanged = expected.filter((a) => a.pattern && a.pattern !== ex.pattern);
    expect(patternChanged.length).toBeGreaterThan(0);

    const { container } = renderView(plan);
    fireEvent.click(
      container.querySelector('[data-ss="exercise"] button[aria-label^="Заменить: "]') as HTMLButtonElement,
    );
    for (const alt of patternChanged) {
      const btn = container.querySelector(`[data-replace-alt="${alt.id}"]`) as HTMLButtonElement | null;
      expect(btn, alt.id).toBeTruthy();
      expect(textOf(btn)).toContain(`сменит паттерн: ${ex.pattern} → ${alt.pattern}`);
      expect(btn!.getAttribute('title')).toBe(alt.reason || alt.note);
    }
  });

  it('пустой список альтернатив → честная строка «Нет подходящих альтернатив…»', () => {
    const base = replacePlan();
    const plan: StrengthSportPlan = {
      ...base,
      inputSnapshot: {
        ...(base.inputSnapshot as any),
        excludedExercises: Object.keys(SS_EX_META),
      },
    };
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    expect(suggestExerciseAlternativesForPlan(plan, ex)).toEqual([]);
    const { container } = renderView(plan);
    fireEvent.click(
      container.querySelector('[data-ss="exercise"] button[aria-label^="Заменить: "]') as HTMLButtonElement,
    );
    expect(container.querySelectorAll('[data-replace-alt]').length).toBe(0);
    const empty = container.querySelector('[data-ss="replace-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(textOf(empty)).toBe('Нет подходящих альтернатив под оборудование/ограничения');
  });
});

const LIVE_VALIDATION_NOTE =
  'Проверяется текущий план (после ручных правок, замены и пересборки остатка); предупреждения — ориентир, не медицинская норма.';

/** План с реальной ошибкой (sets ≠ workSets.length) и устаревшими агрегатами недели (warn) живого движка. */
function liveValidationPlan(): StrengthSportPlan {
  const plan = replacePlan();
  const ex = plan.weeksData[0].sessions[0].exercises[0];
  ex.sets = 3; // workSets.length = 2 → ошибка живой проверки; пересчёт недели идёт по workSets (2)
  (plan.weeksData[0] as any).totalSets = 0;
  (plan.weeksData[0] as any).totalTonnage = 0;
  return plan;
}

describe('Волна 14/15: PlanView — блок живой проверки плана', () => {
  it('errors + warnings → [data-ss="plan-validation"] с заголовком, ⛔/⚠ и списком без дублей; статический баннер не live-region', () => {
    const plan = liveValidationPlan();
    const live = validateStrengthSportPlan(plan);
    expect(live.errors.length).toBe(1);
    expect(live.errors[0]).toContain('sets=3 ≠ workSets.length=2');
    expect(live.warnings.length).toBe(2);
    expect(live.warnings.join(' | ')).toContain('totalSets=0 ≠ пересчёт 2');
    expect(live.warnings.join(' | ')).toContain('totalTonnage=0 ≠ пересчёт 720');

    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="plan-validation"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const txt = textOf(block);
    expect(txt).toContain(`Проверка плана: ошибок ${live.errors.length} · предупреждений ${live.warnings.length}`);
    expect(txt).toContain('sets=3 ≠ workSets.length=2');
    expect(txt).toContain('totalSets=0 ≠ пересчёт 2');
    const note = block!.querySelector('[data-ss="plan-validation-note"]') as HTMLElement | null;
    expect(note).toBeTruthy();
    expect(note!.textContent).toBe(LIVE_VALIDATION_NOTE);
    const errRow = block!.querySelector('[data-validation-kind="error"]') as HTMLElement | null;
    expect(errRow).toBeTruthy();
    expect(textOf(errRow)).toContain('⛔');
    expect(textOf(errRow)).toContain(live.errors[0]);
    const warnRow = block!.querySelector('[data-validation-kind="warn"]') as HTMLElement | null;
    expect(warnRow).toBeTruthy();
    expect(textOf(warnRow)).toContain('⚠');
    // Предупреждение движка показывается один раз (старые отдельные баннеры убраны).
    expect((container.textContent || '').split('totalSets=0 ≠ пересчёт 2').length - 1).toBe(1);
    // Статический баннер проверки не создаёт live-region (role=status) — только динамический msg.
    expect(block!.querySelector('[role="status"]')).toBeNull();
  });

  it('больше 6 пунктов → первые 6 (ошибки первыми) и «ещё K»', () => {
    const plan = replanPlan();
    const exs = plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
    expect(exs.length).toBeGreaterThanOrEqual(9);
    for (const ex of exs.slice(0, 9)) ex.sets = (Number(ex.sets) || 0) + 1;
    const live = validateStrengthSportPlan(plan);
    expect(live.errors.length).toBeGreaterThanOrEqual(9);
    const total = live.errors.length + live.warnings.length;

    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="plan-validation"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const txt = textOf(block);
    expect(txt).toContain(`Проверка плана: ошибок ${live.errors.length} · предупреждений ${live.warnings.length}`);
    expect(txt).toContain('Проверяется текущий план');
    const rows = Array.from(block!.querySelectorAll('[data-validation-kind]')) as HTMLElement[];
    expect(rows).toHaveLength(6);
    expect(rows[0].getAttribute('data-validation-kind')).toBe('error');
    expect(rows[0].textContent || '').toContain(live.errors[0]);
    expect(rows[5].textContent || '').toContain(live.errors[5]);
    expect(txt).not.toContain(live.errors[6]);
    expect(textOf(container.querySelector('[data-ss="plan-validation-more"]'))).toBe(`ещё ${total - 6}`);
  });

  it('чистый план → блока нет; снимок plan.validation игнорируется (проверяется текущий план)', () => {
    const cleanPlan = replanPlan();
    const live = validateStrengthSportPlan(cleanPlan);
    expect(live.errors).toEqual([]);
    expect(live.warnings).toEqual([]);
    const clean = renderView(cleanPlan);
    expect(clean.container.querySelector('[data-ss="plan-validation"]')).toBeNull();
    clean.unmount();

    // Старый снимок с ошибкой не показывается, если текущий план чистый (живая проверка).
    const stale: StrengthSportPlan = {
      ...cleanPlan,
      validation: { ok: false, errors: ['старая ошибка снимка'], warnings: ['старое предупреждение'] } as any,
    };
    const noVal = renderView(stale);
    expect(noVal.container.querySelector('[data-ss="plan-validation"]')).toBeNull();
  });

  it('живая проверка: правка плана убирает/добавляет замечания без пересборки', () => {
    const plan = liveValidationPlan();
    const { container } = renderView(plan);
    expect(container.querySelector('[data-ss="plan-validation"]')).toBeTruthy();
    const fixed: StrengthSportPlan = {
      ...plan,
      weeksData: plan.weeksData.map((w) => ({ ...w, totalSets: 2, totalTonnage: 720 })),
    };
    fixed.weeksData[0].sessions[0].exercises[0].sets = 2;
    expect(validateStrengthSportPlan(fixed).errors).toEqual([]);
    expect(validateStrengthSportPlan(fixed).warnings).toEqual([]);
    const rerendered = renderView(fixed);
    expect(rerendered.container.querySelector('[data-ss="plan-validation"]')).toBeNull();
  });
});

describe('Волна 14: PlanView — пересборка остатка по журналу', () => {
  it('клик: неделя 1 не меняется, будущие веса масштабируются, статус/подсказка/undo работают', async () => {
    const plan = replanPlan();
    const logs = logsForPlanWeek(plan, 1, 1.1);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const expected = replanRemainder(plan, logs, {});
    expect(expected.ok).toBe(true);
    expect(expected.changedWeeks.length).toBeGreaterThan(0);
    const initialJson = JSON.stringify(plan);

    const { container, control } = renderHarness(plan);
    const btn = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute('type')).toBe('button');
    expect(btn!.getAttribute('aria-label')).toBe('Пересобрать остаток по журналу');
    expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btn!.disabled).toBe(false);
    expect(btn!.style.cursor).toBe('pointer');
    const root = container.querySelector('[data-ss="replan-remainder"]') as HTMLElement | null;
    expect(root).toBeTruthy();
    expect(textOf(container.querySelector('[data-ss="replan-hint"]'))).toContain(
      'Прожитые недели не меняются; веса будущих недель масштабируются по факту e1RM (эвристика приложения)',
    );

    fireEvent.click(btn!);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next).toEqual(expected.plan);
    expect(next.weeksData[0]).toEqual(plan.weeksData[0]);
    expect(JSON.stringify(next.weeksData.slice(1))).not.toBe(JSON.stringify(plan.weeksData.slice(1)));
    expect(JSON.stringify(plan)).toBe(initialJson);

    await waitFor(() => expect(control.msg).toContain('♻ Остаток пересобран: нед'));
    expect(control.msg).toContain(`(упр ${expected.changedExercises.length})`);
    const status = container.querySelector('[data-ss="replan-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.getAttribute('role')).toBe('status');
    expect(status!.textContent || '').toContain('♻ Остаток пересобран: нед');
    expect(status!.style.color).toBe('rgb(48, 209, 88)');
    if (expected.warnings.length > 0) {
      const warnings = container.querySelector('[data-ss="replan-warnings"]') as HTMLElement | null;
      expect(warnings).toBeTruthy();
      expect(warnings!.textContent || '').toContain('факт e1RM');
    }

    // Пересборка записана в историю как правка и откатывается undo.
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    fireEvent.click(undoBtn);
    expect(control.calls).toHaveLength(2);
    expect(control.current).toEqual(plan);
    // Ревью: устаревший статус пересборки не остаётся рядом с «Правка отменена».
    expect(container.querySelector('[data-ss="replan-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="replan-warnings"]')).toBeNull();
    await waitFor(() => expect(control.msg).toContain('↶ Правка отменена'));
    expect(container.textContent || '').not.toContain('Остаток пересобран');
  });

  it('отказ onUpdatePlan (false) → warn-сообщение, план не меняется, правка не в истории', async () => {
    const plan = replanPlan();
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logsForPlanWeek(plan, 1, 1.1)));
    const { container, control } = renderHarness(plan);
    control.reject = true;
    const before = JSON.stringify(plan);

    fireEvent.click(container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(JSON.stringify(plan)).toBe(before);
    expect(control.current).toBe(plan);
    await waitFor(() => expect(control.msg).toContain('⚠ Пересборка не сохранена (квота)'));
    const status = container.querySelector('[data-ss="replan-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.textContent || '').toContain('Пересборка не сохранена (квота)');
    expect(status!.style.color).toBe('rgb(255, 159, 10)');
    const toast = (Array.from(container.querySelectorAll('[role="status"]')) as HTMLElement[]).find((el) =>
      (el.textContent || '').includes('⚠ Пересборка не сохранена (квота)'),
    );
    expect(toast).toBeTruthy();
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('факт совпадает с планом → честное «изменений нет», onUpdatePlan не вызывается', async () => {
    const plan = replanPlan();
    const logs = logsForPlanWeek(plan, 1, 1);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const expected = replanRemainder(plan, logs, {});
    expect(expected.ok).toBe(true);
    expect(expected.changedWeeks).toEqual([]);

    const { container, control } = renderHarness(plan);
    fireEvent.click(container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(0);
    await waitFor(() => expect(control.msg).toContain(expected.note || 'Изменений нет'));
    expect(control.msg).toMatch(/изменений в остатке|Изменений нет/);
    const status = container.querySelector('[data-ss="replan-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.textContent || '').toMatch(/изменений в остатке|Изменений нет/);
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('ok:false (невалидные записи журнала) → warn с причиной, onUpdatePlan не вызывается', async () => {
    const plan = replanPlan();
    const invalidLogs = [{ ...logsForPlanWeek(plan, 1, 1.1)[0], week: 0 }];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(invalidLogs));
    const check = replanRemainder(plan, invalidLogs as any, {});
    expect(check.ok).toBe(false);

    const { container, control } = renderHarness(plan);
    const btn = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(control.calls).toHaveLength(0);
    await waitFor(() => expect(control.msg).toContain(`⚠ ${check.error}`));
    expect(control.msg).toContain('Нет валидных записей журнала по плану');
    const status = container.querySelector('[data-ss="replan-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.textContent || '').toContain('Нет валидных записей журнала по плану');
  });

  it('без логов этого плана или plan.weeks < 2 кнопка disabled (opacity/not-allowed)', () => {
    const plan = replanPlan();
    const first = renderView(plan);
    const btnEmpty = first.container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(btnEmpty.disabled).toBe(true);
    expect(btnEmpty.style.opacity).toBe('0.45');
    expect(btnEmpty.style.cursor).toBe('not-allowed');
    expect(btnEmpty.getAttribute('title')).toBe('В журнале нет записей по этому плану');
    first.unmount();

    // Записи есть, но от другого плана — кнопка всё ещё disabled.
    localStorage.setItem(
      SESSION_LOG_KEY,
      JSON.stringify(logsForPlanWeek(plan, 1, 1.1).map((l) => ({ ...l, planId: 'other-plan' }))),
    );
    const second = renderView(plan);
    expect((second.container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement).disabled).toBe(true);
    second.unmount();

    // Одна неделя: даже с логами пересобирать остаток нечего — disabled.
    const oneWeekBase = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 2,
      bodyweight: 82,
      sex: 'male',
      workMax: { ...WORK_MAX },
    } as any) as StrengthSportPlan;
    const oneWeek: StrengthSportPlan = {
      ...oneWeekBase,
      id: 'p-w14-one-week',
      weeks: 1,
      weeksData: [oneWeekBase.weeksData[0]],
    };
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logsForPlanWeek(oneWeek, 1, 1.1)));
    const third = renderView(oneWeek);
    const btnOne = third.container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(btnOne.disabled).toBe(true);
    expect(btnOne.getAttribute('title')).toBe('Нужно минимум 2 недели');
    third.unmount();
  });

  it('статус пересборки сбрасывается после ручной правки сета', async () => {
    const { container, expected } = await renderSuccessfulReplan();
    if (expected.warnings.length > 0) {
      expect(container.querySelector('[data-ss="replan-warnings"]')).toBeTruthy();
    }
    const weightInput = container.querySelector(
      '[data-ss="exercise"] input[aria-label^="Вес: "]',
    ) as HTMLInputElement | null;
    expect(weightInput).toBeTruthy();
    fireEvent.change(weightInput!, { target: { value: '77.5' } });
    expect(container.querySelector('[data-ss="replan-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="replan-warnings"]')).toBeNull();
  });

  it('статус пересборки сбрасывается после замены упражнения', async () => {
    const { container, control } = await renderSuccessfulReplan();
    const replaceToggle = container.querySelector(
      '[data-ss="exercise"] button[aria-label^="Заменить: "]',
    ) as HTMLButtonElement | null;
    expect(replaceToggle).toBeTruthy();
    fireEvent.click(replaceToggle!);
    const altBtn = container.querySelector('[data-replace-alt]') as HTMLButtonElement | null;
    expect(altBtn).toBeTruthy();
    fireEvent.click(altBtn!);
    expect(control.calls).toHaveLength(2);
    expect(container.querySelector('[data-ss="replan-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="replan-warnings"]')).toBeNull();
    await waitFor(() => expect(control.msg).toContain('Заменено на «'));
    expect(container.textContent || '').not.toContain('Остаток пересобран');
  });

  it('внешнее изменение plan с тем же id сбрасывает статус; клон без изменений — нет', async () => {
    const { container, control } = await renderSuccessfulReplan();

    // Тот же контент новым объектом — это не изменение плана, статус остаётся.
    act(() => {
      control.setPlan({ ...control.current });
    });
    expect(container.querySelector('[data-ss="replan-status"]')).toBeTruthy();

    // Реальное внешнее изменение с тем же id — статус пересборки устарел.
    act(() => {
      control.setPlan({
        ...control.current,
        rationale: [...(control.current.rationale || []), 'внешняя правка'],
      });
    });
    expect(container.querySelector('[data-ss="replan-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="replan-warnings"]')).toBeNull();
  });
});
