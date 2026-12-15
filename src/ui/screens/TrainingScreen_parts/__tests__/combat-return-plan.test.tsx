/**
 * combat-return-plan.test.tsx — G1: возврат к плану единоборств после сессии.
 *
 * Контракт:
 *  1. Завершённая боевая сессия (track==='combat') после закрытия плеера даёт
 *     баннер «Сессия записана · день · неделя» с кнопками «← В план» и «Скрыть».
 *  2. «← В план» пишет трек combat и одноразовый мост `combat_plan` с id
 *     программы/варианта, шлёт `planning-track-open` и убирает баннер.
 *  3. «Скрыть» снимает баннер, ничего не записывая в мост.
 *  4. CombatConstructor потребляет `combat_plan` через тот же загрузчик, что
 *     «📂 Загрузить»: находит план среди сохранённых и среди A/B-вариантов.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { ExecutionZone } from '../ExecutionZone';
import { CombatConstructor } from '../../combat/CombatConstructor';
import { publishCombatSession } from '../../combat/combat-start-session';
import { applyToPlanner, getPlannerApply } from '../planner-bridge';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { saveCombatPlan } from '../../../../engines/combat/combat-storage';
import { addCombatVariant } from '../../../../engines/combat/combat-variants';
import { localIsoDate } from '../../../../core/local-date';

const noop = () => undefined;

const makePlan = () =>
  buildCombatPlan({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
  } as any);

const Harness: React.FC<{ runtime: any }> = ({ runtime }) => {
  const [open, setOpen] = React.useState(false);
  const [started, setStarted] = React.useState(false);
  return (
    <ExecutionZone
      tab="runtime"
      goal=""
      level=""
      recovery={3}
      trainingOutput={null}
      macrocycle={{ name: 'Микроцикл' } as any}
      currentMicrocycle={null}
      selectedWeek={1}
      runtimeDay={0}
      setRuntimeDay={noop as any}
      runtimeExIdx={0}
      setRuntimeExIdx={noop as any}
      runtimeStarted={started}
      setRuntimeStarted={setStarted}
      plRuntime={runtime}
      plRunOpen={open}
      setPlRunOpen={setOpen}
      diary={{} as any}
      onRefresh={noop}
    />
  );
};

/** Опубликовать боевую неделю и вернуть рантайм + результат публикации. */
function seedCombatSession() {
  const plan = makePlan();
  const session = plan.weeksData[0]!.sessions[1] ?? plan.weeksData[0]!.sessions[0]!;
  const res = publishCombatSession(plan, 1, session.day, { startDate: localIsoDate(), today: localIsoDate() });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error(res.reason);
  const runtime = JSON.parse(localStorage.getItem('he_pl_runtime') || 'null');
  expect(runtime).not.toBeNull();
  return { plan, res, runtime };
}

const byText = (root: ParentNode, text: string): HTMLElement =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as HTMLElement;

describe('G1: баннер «← В план» после боевой сессии', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* приватный режим */
    }
  });
  afterEach(() => cleanup());

  it('после сохранения и закрытия плеера показывает день/неделю, «← В план» пишет мост и трек', () => {
    const { res, runtime } = seedCombatSession();
    const trackEvents: string[] = [];
    const onTrack = (e: Event) => trackEvents.push((e as CustomEvent).detail as string);
    window.addEventListener('planning-track-open', onTrack);
    try {
      const { container } = render(<Harness runtime={runtime} />);
      // До завершения тренировки возврата нет.
      expect(container.querySelector('[data-pl="combat-return"]')).toBeNull();

      // async-шаги плеера — fireEvent достаточно: состояние успевает примениться.
      fireEvent.click(container.querySelector('[data-act="session-start"]') as HTMLElement);
      const holder = container.querySelector('[data-session="player"]') as HTMLElement;
      fireEvent.click(byText(holder, 'Начать тренировку'));
      fireEvent.click(byText(holder, 'К основной части'));
      fireEvent.click(byText(holder, 'OK') || byText(holder, 'ОК'));
      fireEvent.click(byText(holder, 'Завершить'));
      fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
      act(() => {
        window.dispatchEvent(new Event('he-workout-close'));
      });

      const banner = container.querySelector('[data-pl="combat-return"]') as HTMLElement;
      expect(banner).not.toBeNull();
      expect(banner.textContent).toContain('Сессия записана');
      expect(banner.textContent).toContain(`неделя ${res.week}`);
      const button = container.querySelector('[data-act="combat-return-plan"]') as HTMLElement;
      expect(button).not.toBeNull();
      // APK-требование: тач-цель 44px.
      expect(button.style.minHeight).toBe('44px');

      fireEvent.click(button);
      expect(localStorage.getItem('he_training_planning_track')).toBe('combat');
      expect(trackEvents).toContain('combat');
      const payload = getPlannerApply();
      expect(payload?.kind).toBe('combat_plan');
      expect(payload?.data?.planId).toBe(res.programId);
      // Мост одноразовый по смыслу: баннер снят, чтобы не возвращаться дважды.
      expect(container.querySelector('[data-pl="combat-return"]')).toBeNull();
    } finally {
      window.removeEventListener('planning-track-open', onTrack);
    }
  });

  it('«Скрыть» убирает баннер и не пишет мост', () => {
    const { runtime } = seedCombatSession();
    const { container } = render(<Harness runtime={runtime} />);
    fireEvent.click(container.querySelector('[data-act="session-start"]') as HTMLElement);
    const holder = container.querySelector('[data-session="player"]') as HTMLElement;
    fireEvent.click(byText(holder, 'Начать тренировку'));
    fireEvent.click(byText(holder, 'К основной части'));
    fireEvent.click(byText(holder, 'OK') || byText(holder, 'ОК'));
    fireEvent.click(byText(holder, 'Завершить'));
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    act(() => {
      window.dispatchEvent(new Event('he-workout-close'));
    });

    expect(container.querySelector('[data-pl="combat-return"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-act="combat-return-hide"]') as HTMLElement);
    expect(container.querySelector('[data-pl="combat-return"]')).toBeNull();
    expect(getPlannerApply()).toBeNull();
  });
});

describe('G1: CombatConstructor потребляет combat_plan', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* приватный режим */
    }
  });
  afterEach(() => cleanup());

  it('сохранённый план по id: сообщение возврата, шаг «План», мост снят', () => {
    const plan = makePlan();
    saveCombatPlan(plan);
    applyToPlanner({ kind: 'combat_plan', label: 'return', data: { planId: plan.id } });

    const { container } = render(<CombatConstructor />);
    expect(container.querySelector('.cb-msg')?.textContent).toContain('Возврат к плану');
    expect(container.querySelector('.cb-plan-summary')).not.toBeNull();
    // Одноразовость: payload не переживает применение.
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
  });

  it('A/B-вариант по id: находит план среди вариантов (не среди сохранённых)', () => {
    const plan = makePlan();
    const list = addCombatVariant(plan, 'Вариант возврата');
    const variant = list[list.length - 1]!;
    applyToPlanner({ kind: 'combat_plan', label: 'return', data: { planId: variant.id } });

    const { container } = render(<CombatConstructor />);
    expect(container.querySelector('.cb-msg')?.textContent).toContain('Возврат к плану');
    expect(container.querySelector('.cb-plan-summary')).not.toBeNull();
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
  });

  it('неизвестный id — честная ошибка, payload снят (без повторов при монтировании)', () => {
    applyToPlanner({ kind: 'combat_plan', label: 'return', data: { planId: 'nope' } });
    const { container } = render(<CombatConstructor />);
    expect(container.querySelector('.cb-msg')?.textContent).toContain('не найден');
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
  });
});
