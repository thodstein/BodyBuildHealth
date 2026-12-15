/**
 * combat-start-session.test.tsx — G1: запуск сессии из плана единоборств.
 *
 * Проверяем два уровня:
 *  1) DOM: в теле сессии есть «▶ Выполнить», она отдаёт week/day/показанный план,
 *     блокируется на плане с мед-ошибками и не ломает APK-маркеры карточки;
 *  2) логика: buildCombatSessionLaunch собирает payload ровно одной недели с
 *     dayOfWeek = day-1 и находит индекс запрошенного дня, publishCombatSession
 *     пишет he_pl_runtime + sidecar + выбор дня и честно отказывает при квоте.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CombatPlanView } from '../CombatPlanView';
import { buildCombatSessionLaunch, publishCombatSession, COMBAT_SESSION_ORIGIN_KEY } from '../combat-start-session';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';
import { loadCombatVariants, variantFromPlan } from '../../../../engines/combat/combat-variants';
import { getUserProgram } from '../../../../engines/user-program/program-store';
import { PL_RUNTIME_KEY } from '../../../../core/pl-runtime-events';
import { PLAN_DAY_SELECTION_KEY, readPlanDaySelection } from '../../../../core/plan-day-selection';
import { PL_RUNTIME_SRC_KEY, readPlanRuntimeSource } from '../../../../engines/user-program/plan-auto-advance';

const noop = () => undefined;

const makePlan = (): CombatPlan =>
  buildCombatPlan({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
  } as any);

const PLAN = makePlan();

/** Тот же план, но с блокирующей мед-ошибкой (канон isCombatPlanBlocked). */
const blockPlan = (plan: CombatPlan): CombatPlan => ({
  ...plan,
  validation: { ok: false, errors: ['мед-флаг'], warnings: [] },
});

const renderPlanView = (props: Partial<React.ComponentProps<typeof CombatPlanView>> = {}) =>
  render(
    <CombatPlanView
      plan={PLAN}
      historyLen={0}
      onUndo={noop}
      onUpdateEx={noop}
      onMoveEx={noop}
      onSwapEx={noop}
      {...props}
    />,
  );

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

afterEach(() => cleanup());

describe('G1 CombatPlanView: «▶ Выполнить»', () => {
  it('кнопка в теле сессии отдаёт week/day и показанный план', () => {
    const onStartSession = vi.fn();
    renderPlanView({ onStartSession });
    const btn = screen.getByRole('button', { name: /Выполнить/ });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    const first = PLAN.weeksData[0]!.sessions[0]!;
    expect(onStartSession).toHaveBeenCalledTimes(1);
    expect(onStartSession).toHaveBeenCalledWith({ week: 1, day: first.day, plan: PLAN });
  });

  it('заблокированный план — кнопка disabled и колбэк не зовётся', () => {
    const onStartSession = vi.fn();
    renderPlanView({ plan: blockPlan(PLAN), onStartSession });
    const btn = screen.getByRole('button', { name: /Выполнить/ });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onStartSession).not.toHaveBeenCalled();
  });

  it('без колбэка кнопка disabled (просмотр вне конструктора)', () => {
    renderPlanView();
    expect(screen.getByRole('button', { name: /Выполнить/ })).toBeDisabled();
  });

  it('APK-маркеры карточки не сломаны', () => {
    const { container } = renderPlanView();
    for (const cls of [
      'cb-plan-actions',
      'cb-plan-week',
      'cb-plan-weekhead',
      'cb-plan-sess',
      'cb-plan-ex',
      'cb-plan-export',
    ]) {
      expect(container.querySelector(`.${cls}`), cls).not.toBeNull();
    }
  });

  it('G1 восстановленный вариант: «Выполнить» и «В программу» несут id/имя варианта', () => {
    const onStartSession = vi.fn();
    const onExportProgram = vi.fn();
    renderPlanView({ onStartSession, onExportProgram });
    fireEvent.change(screen.getByLabelText('Название варианта'), { target: { value: 'Вариант X' } });
    fireEvent.click(screen.getByText('💾 Сохранить вариант'));
    const variant = loadCombatVariants()[0]!;
    expect(variant).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Вернуть Вариант X'));
    expect(screen.getByText(/Показан сохранённый вариант/)).toBeTruthy();

    const first = PLAN.weeksData[0]!.sessions[0]!;
    fireEvent.click(screen.getByRole('button', { name: /Выполнить/ }));
    expect(onStartSession).toHaveBeenCalledWith(
      expect.objectContaining({ week: 1, day: first.day, programId: variant.id, title: 'Вариант X' }),
    );

    fireEvent.click(screen.getByText('✦ В программу'));
    expect(onExportProgram).toHaveBeenCalled();
    expect(onExportProgram.mock.calls[0]![1]).toMatchObject({ id: variant.id, name: 'Вариант X' });
  });
});

describe('G1 buildCombatSessionLaunch', () => {
  it('одна неделя: dayOfWeek = day-1, dayIdx запрошенного дня, id из плана', () => {
    const week = PLAN.weeksData[1]!;
    // План ставит сессии на конкретные дни недели (напр. Пн/Ср/Пт) — берём реальный день.
    const requested = week.sessions[1]!;
    const res = buildCombatSessionLaunch(PLAN, 2, requested.day, '2026-01-05');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.program.meta.id).toBe(PLAN.id);
    expect(res.runtime.track).toBe('combat');
    expect(res.runtime.week).toBe(2);
    expect(res.runtime.startDate).toBe('2026-01-05');
    expect(res.runtime.days).toHaveLength(week.sessions.length);
    week.sessions.forEach((session, i) => {
      expect(res.runtime.days[i]!.dayOfWeek, `день ${session.day}`).toBe(session.day - 1);
      // Дни недели — ровно сессии плана, без перестановок и пустых заглушек.
      expect(res.runtime.days[i]!.exercises).toHaveLength(session.exercises.length);
    });
    const expected = week.sessions.findIndex((session) => session.day === requested.day);
    expect(expected).toBeGreaterThanOrEqual(0);
    expect(res.dayIdx).toBe(expected);
    expect(res.runtime.days[res.dayIdx]!.dayOfWeek).toBe(requested.day - 1);
  });

  it('нет совпадения по dayOfWeek — фолбэк day-1 с клампом', () => {
    const res = buildCombatSessionLaunch(PLAN, 1, 9, '2026-01-05');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.dayIdx).toBe(res.runtime.days.length - 1);
  });

  it('блокирующий план не собирается', () => {
    const res = buildCombatSessionLaunch(blockPlan(PLAN), 1, 1, '2026-01-05');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toContain('Запуск заблокирован');
  });

  it('G1 A/B-вариант: meta.id варианта, id сессий/блоков — от plan.id, план не мутирован', () => {
    const variant = variantFromPlan(PLAN, 'Вариант A');
    expect(variant.plan).toBe(PLAN);
    const session = PLAN.weeksData[0]!.sessions[0]!;
    const res = buildCombatSessionLaunch(PLAN, 1, session.day, '2026-01-05', { id: variant.id, title: variant.name });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(PLAN.id).toBe(variant.plan.id);
    expect(res.programId).toBe(variant.id);
    expect(res.program.meta.id).toBe(variant.id);
    expect(res.program.meta.title).toContain('Вариант A');
    expect(res.program.combat.weeks[0].sessions[0].id).toBe(`cbs_${PLAN.id}_1_${session.day}`);
    expect(res.program.combat.weeks[0].sessions[0].blocks[0].id).toBe(`cbb_${PLAN.id}_1_${session.day}_0`);
  });
});

describe('G1 publishCombatSession', () => {
  it('пишет he_pl_runtime, sidecar и выбор дня на сегодня', () => {
    const requested = PLAN.weeksData[0]!.sessions[1]!;
    const res = publishCombatSession(PLAN, 1, requested.day, { startDate: '2026-01-05', today: '2026-01-05' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const raw = localStorage.getItem(PL_RUNTIME_KEY);
    expect(raw).toBeTruthy();
    const payload = JSON.parse(raw!);
    expect(payload.week).toBe(1);
    expect(payload.track).toBe('combat');
    expect(payload.days.length).toBeGreaterThan(0);
    const expected = payload.days.findIndex((d: { dayOfWeek?: number }) => d.dayOfWeek === requested.day - 1);
    expect(expected).toBeGreaterThanOrEqual(0);
    expect(res.dayIdx).toBe(expected);
    expect(res.daySelected).toBe(true);
    expect(res.sidecar).toBe(true);
    expect(readPlanDaySelection()).toMatchObject({ date: '2026-01-05', dayIndex: expected });
    const source = readPlanRuntimeSource();
    expect(source).toMatchObject({ programId: PLAN.id, week: 1, startDate: '2026-01-05', enabled: true });
    expect(source?.token).toBeTruthy();
  });

  it('G1 A/B-вариант: программа под id варианта, plan.id не переписан, sidecar/origin = вариант', () => {
    const variant = variantFromPlan(PLAN, 'Вариант A');
    const requested = PLAN.weeksData[0]!.sessions[1]!;
    const res = publishCombatSession(PLAN, 1, requested.day, {
      startDate: '2026-01-05',
      today: '2026-01-05',
      programId: variant.id,
      title: variant.name,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // План — источник, а не программа: его id и id сессий не переписаны.
    expect(PLAN.id).toBe(variant.plan.id);
    expect(res.programId).toBe(variant.id);
    expect(getUserProgram(variant.id)).not.toBeNull();
    expect(getUserProgram(PLAN.id)).toBeNull();
    const source = readPlanRuntimeSource();
    expect(source).toMatchObject({ programId: variant.id, week: 1, startDate: '2026-01-05' });
    // Origin: откуда вернуться в план — id варианта, неделя и день.
    expect(res.origin).toMatchObject({ planId: variant.id, week: 1, dayIndex: res.dayIdx });
    expect(res.origin.dayLabel).toBeTruthy();
    const storedOrigin = JSON.parse(localStorage.getItem(COMBAT_SESSION_ORIGIN_KEY) || 'null');
    expect(storedOrigin).toMatchObject({ planId: variant.id, week: 1, dayIndex: res.dayIdx });
  });

  it('выбор дня не записался — ok:true, daySelected:false, рантайм и sidecar на месте', () => {
    // setup.ts подменяет window.localStorage обычным объектом — спай по прототипу
    // Storage его не перехватывает.
    const originalSetItem = window.localStorage.setItem;
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PLAN_DAY_SELECTION_KEY) throw new DOMException('quota', 'QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      const requested = PLAN.weeksData[0]!.sessions[1]!;
      const res = publishCombatSession(PLAN, 1, requested.day, { startDate: '2026-01-05', today: '2026-01-05' });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      // День не закреплён — вызывающий обязан сказать «не удалось», а не делать вид.
      expect(res.daySelected).toBe(false);
      expect(readPlanDaySelection()).toBeNull();
      // Публикация при этом состоялась: рантайм и sidecar записаны.
      expect(res.sidecar).toBe(true);
      expect(localStorage.getItem(PL_RUNTIME_KEY)).toBeTruthy();
      expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('sidecar не записался — ok:true, sidecar:false, рантайм опубликован', () => {
    const data = new Map<string, string>();
    let writes = 0;
    const refusingSecond = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        writes += 1;
        if (writes > 1) throw new DOMException('quota', 'QuotaExceededError');
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    } as unknown as Storage;
    const res = publishCombatSession(PLAN, 1, 1, {
      startDate: '2026-01-05',
      today: '2026-01-05',
      storage: refusingSecond,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Первая запись (he_pl_runtime) прошла, вторая (sidecar) — нет: авто-переход
    // недель не обещаем, но запуск остаётся успешным.
    expect(res.sidecar).toBe(false);
    expect(res.daySelected).toBe(true);
    expect(data.get(PL_RUNTIME_KEY)).toBeTruthy();
    expect(data.get(PL_RUNTIME_SRC_KEY)).toBeUndefined();
    expect(JSON.parse(data.get(PL_RUNTIME_KEY)!).week).toBe(1);
  });

  it('квота хранилища — отказ с сообщением, he_pl_runtime не перезаписан', () => {
    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    } as unknown as Storage;
    const res = publishCombatSession(PLAN, 1, 1, {
      startDate: '2026-01-05',
      today: '2026-01-05',
      storage: failing,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toContain('места');
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBeNull();
  });
});
