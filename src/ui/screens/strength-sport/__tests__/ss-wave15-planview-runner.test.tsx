/**
 * ss-wave15-planview-runner.test.tsx — волна 15 (ТА/стронг UI, PlanView/раннер/MeetDay/kit):
 *  - живая валидация плана: заголовок/пояснение, статические баннеры без live-region;
 *  - калибровка ПМ по журналу: предложения, выбор чипами, apply → onUpdatePlan/undo/отказ,
 *    закрытый цикл (items/blockers/canScaleUp/note, без кнопок);
 *  - черновики чисел в PlanView: стирание/ввод (пустое не коммитит 0), Enter/blur — один
 *    коммит и один шаг undo, невалидное → откат + честное сообщение, без изменений — без коммита;
 *  - сброс локального состояния при смене плана (PlanView: replace/collapsed/runner; раннер: drafts/индекс);
 *  - раннер: видимая кнопка «Закрыть», открытие из «Прогресса по журналу» (focus/scrollIntoView),
 *    дедлайн-таймеры (fake timers + visibilitychange), отдельный undoError, upsert сета без дублей;
 *  - MeetDay: дедлайн-таймеры попытки/разминки, устойчивые к фону;
 *  - raw enum/теги: SESSION_TAG_RU (cond_day/mock_meet), копируемая неделя без `accumulation`,
 *    EventCard меdley из недели с event_day + единая подпись 90с переход/cap.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import { StrengthMeetDay } from '../StrengthMeetDay';
import { EventCard, InfoBanner, SESSION_TAG_RU } from '../StrengthUI';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { validateStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  applyWorkMaxSuggestions,
  calibrateWorkMaxFromLogs,
} from '../../../../engines/strength-sport/strength-sport-pm-calibration.engine';
import { buildClosedLoopAdvice } from '../../../../engines/strength-sport/strength-sport-closed-loop.engine';
import {
  SESSION_LOG_KEY,
  makeSetLog,
  upsertSessionSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { MEET_SESSION_KEY } from '../../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const copyTextMock = vi.hoisted(() => vi.fn());
vi.mock('../clipboard', () => ({ copyText: copyTextMock }));

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WORK_MAX = {
  snatch: 100,
  cleanJerk: 120,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 190,
  overheadPress: 70,
};

function makeWlPlan(id = 'p-w15', over: Record<string, any> = {}): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WORK_MAX },
    ...over,
  } as any) as StrengthSportPlan;
  return { ...built, id };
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

/** Родитель-обёртка как реальный конструктор: план, msg, правки сетов/упражнений и whole-plan. */
function renderHarness(initial: StrengthSportPlan) {
  const control = {
    reject: false,
    calls: [] as StrengthSportPlan[],
    current: initial,
    msg: '',
    exCalls: 0,
    setCalls: 0,
    setPlan: (_p: StrengthSportPlan) => {},
    setMsg: (_s: string) => {},
  };
  function Harness() {
    const [plan, setPlanState] = React.useState<StrengthSportPlan>(initial);
    const [msg, setMsgState] = React.useState('');
    control.current = plan;
    control.msg = msg;
    control.setPlan = (p: StrengthSportPlan) => setPlanState(p);
    control.setMsg = (s: string) => setMsgState(s);
    const onUpdateEx: PlanViewProps['onUpdateEx'] = (wkIdx, day, exId, patch) => {
      control.exCalls += 1;
      setPlanState((prev) => {
        const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
        const ex = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day)?.exercises.find((e) => e.id === exId);
        if (!ex) return prev;
        if (patch.weight != null) {
          ex.weight = patch.weight;
          ex.workSets = ex.workSets.map((s) => ({ ...s, weight: patch.weight! }));
        }
        if (patch.reps != null) ex.reps = patch.reps;
        if (patch.rir != null) ex.rir = patch.rir;
        return copy;
      });
    };
    const onUpdateSet: PlanViewProps['onUpdateSet'] = (wkIdx, day, exId, setIdx, patch) => {
      control.setCalls += 1;
      setPlanState((prev) => {
        const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
        const ex = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day)?.exercises.find((e) => e.id === exId);
        const ws = ex?.workSets?.[setIdx] as any;
        if (!ex || !ws) return prev;
        if (patch.weight != null) {
          ws.weight = patch.weight;
          const nums = ex.workSets.map((s) => Number(s.weight)).filter((n) => Number.isFinite(n));
          if (nums.length) ex.weight = Math.max(...nums);
        }
        if (patch.reps != null) ws.reps = patch.reps;
        if (patch.rir != null) ws.rir = patch.rir;
        if (patch.distanceM != null) ws.distanceM = patch.distanceM;
        if (patch.timeCapS != null) ws.timeCapS = patch.timeCapS;
        return copy;
      });
    };
    const onUpdatePlan = (next: StrengthSportPlan) => {
      control.calls.push(next);
      if (control.reject) return false;
      setPlanState(next);
      return true;
    };
    return (
      <StrengthSportPlanView
        {...baseProps(plan, {
          msg,
          setMsg: (s: string) => {
            control.msg = s;
            setMsgState(s);
          },
          onUpdateEx,
          onUpdateSet,
          onUpdatePlan,
        })}
      />
    );
  }
  const view = render(<Harness />);
  return { ...view, control };
}

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function logEntry(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: `log-${over.setIndex ?? 0}`,
    planId: 'p-w15',
    date: '2026-12-15',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 95,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1000,
    ...over,
  } as SSessionSetLog;
}

function meetPlan(): StrengthSportPlan {
  return {
    id: 'plan-w15-meet',
    mode: 'weightlifting',
    goal: 'peaking',
    wlMeetPlan: {
      strategy: 'balanced',
      snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
      cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
      total: 200,
    },
  } as unknown as StrengthSportPlan;
}

function sectionByTitle(container: HTMLElement, title: string): HTMLElement {
  const sections = Array.from(container.querySelectorAll<HTMLElement>('section[data-ss="section"]'));
  const found = sections.find((s) => (s.textContent || '').includes(title));
  if (!found) throw new Error(`Секция не найдена: ${title}`);
  return found;
}

beforeEach(() => {
  localStorage.clear();
  copyTextMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Волна 15: живая валидация и статические баннеры', () => {
  it('PlanView: живой заголовок/пояснение, статический баннер без role=status; исправление убирает блок', () => {
    const plan = makeWlPlan('p-w15-val');
    const broken: StrengthSportPlan = JSON.parse(JSON.stringify(plan));
    broken.weeksData[0].sessions[0].exercises[0].sets = (broken.weeksData[0].sessions[0].exercises[0].sets || 0) + 1;
    const live = validateStrengthSportPlan(broken);
    expect(live.errors.length).toBeGreaterThan(0);

    const { container } = renderView(broken);
    const block = container.querySelector('[data-ss="plan-validation"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    expect(textOf(block)).toContain(
      `Проверка плана: ошибок ${live.errors.length} · предупреждений ${live.warnings.length}`,
    );
    expect(textOf(block!.querySelector('[data-ss="plan-validation-note"]'))).toBe(
      'Проверяется текущий план (после ручных правок, замены и пересборки остатка); предупреждения — ориентир, не медицинская норма.',
    );
    // Статический баннер проверки не плодит live-region.
    expect(block!.querySelector('[role="status"]')).toBeNull();
    cleanup();

    const fixed: StrengthSportPlan = JSON.parse(JSON.stringify(plan));
    const clean = renderView(fixed);
    expect(clean.container.querySelector('[data-ss="plan-validation"]')).toBeNull();

    // Демо-баннеры тоже статические (без role=status).
    const demo: StrengthSportPlan = JSON.parse(JSON.stringify(fixed));
    delete (demo.workMax as any).snatch;
    if (demo.inputSnapshot?.workMax) delete (demo.inputSnapshot.workMax as any).snatch;
    const demoView = renderView(demo);
    const demoBanner = demoView.container.querySelector('[data-ss="demo-banner"]') as HTMLElement | null;
    expect(demoBanner).toBeTruthy();
    expect(demoBanner!.querySelector('[role="status"]')).toBeNull();
  });

  it('InfoBanner: по умолчанию live (role=status), live={false} — без live-region', () => {
    const live = render(<InfoBanner tone="warn">Динамика</InfoBanner>);
    expect(live.container.querySelector('[role="status"]')).toBeTruthy();
    live.unmount();
    const stat = render(
      <InfoBanner tone="warn" live={false}>
        Статика
      </InfoBanner>,
    );
    expect(stat.container.querySelector('[role="status"]')).toBeNull();
  });
});

describe('Волна 15: калибровка ПМ и замкнутый цикл в PlanView', () => {
  it('предложения калибровки: чипы (дефолт все выбраны), apply → onUpdatePlan, недели не тронуты, undo в один шаг', async () => {
    const plan = makeWlPlan('p-w15-cal');
    const logs = [logEntry({ planId: plan.id, actualWeightKg: 95, actualReps: 3 })];
    const expected = calibrateWorkMaxFromLogs(plan, logs);
    expect(expected.suggestions.length).toBeGreaterThanOrEqual(1);
    const sug = expected.suggestions.find((s) => s.key === 'snatch');
    expect(sug).toBeTruthy();
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));

    const { container, control } = renderHarness(plan);
    const block = container.querySelector('[data-ss="pm-calibration"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const item = block!.querySelector('[data-ss="pm-calibration-item"][data-key="snatch"]') as HTMLButtonElement | null;
    expect(item).toBeTruthy();
    const chip = item!;
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(parseFloat(chip.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    const itemText = textOf(item);
    expect(itemText).toContain(`snatch: ${sug!.currentMaxKg} → ${sug!.suggestedMaxKg} кг`);
    expect(itemText).toContain(
      `факт e1RM ${sug!.basis[0].e1rmKg} кг по ${sug!.basis[0].weightKg}×${sug!.basis[0].reps}`,
    );
    expect(itemText).toContain('×');

    const applyBtn = block!.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement;
    expect(applyBtn).toBeTruthy();
    expect(applyBtn.getAttribute('type')).toBe('button');
    expect(applyBtn.textContent).toBe('Применить выбранные ПМ');
    expect(parseFloat(applyBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(applyBtn.disabled).toBe(false);
    const note = textOf(block!.querySelector('[data-ss="pm-calibration-note"]'));
    expect(note).toContain(expected.note);
    expect(note).toContain('Веса недель не пересчитываются автоматически');

    // Снятие чипа → кнопка disabled; возврат → снова можно применить.
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(applyBtn.disabled).toBe(true);
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(applyBtn.disabled).toBe(false);

    const weeksBefore = JSON.stringify(plan.weeksData);
    fireEvent.click(applyBtn);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.workMax.snatch).toBe(sug!.suggestedMaxKg);
    expect(next.inputSnapshot?.workMax?.snatch).toBe(sug!.suggestedMaxKg);
    expect(next.inputSnapshot?.userWorkMaxKeys || []).toContain('snatch');
    // Веса недель не пересчитываются: это ответственность replan/ручной правки.
    expect(JSON.stringify(next.weeksData)).toBe(weeksBefore);
    await waitFor(() =>
      expect(control.msg).toContain('ПМ обновлены (веса недель не пересчитаны — пересоберите остаток)'),
    );
    // Честная строка: ПМ применены к плану и синхронизируются с мастером; note о непересчёте недель остаётся.
    const applied = container.querySelector('[data-ss="pm-calibration-applied"]') as HTMLElement | null;
    expect(applied).toBeTruthy();
    expect(textOf(applied)).toBe('ПМ применены к текущему плану и синхронизируются с мастером.');
    expect(textOf(container.querySelector('[data-ss="pm-calibration-note"]'))).toContain(
      'Веса недель не пересчитываются автоматически',
    );
    // История: один шаг undo возвращает исходный ПМ.
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    fireEvent.click(undoBtn);
    expect(control.calls).toHaveLength(2);
    expect(control.current.workMax.snatch).toBe(sug!.currentMaxKg);
    expect(control.current.inputSnapshot?.workMax?.snatch).toBe(sug!.currentMaxKg);
    expect(JSON.stringify(control.current.weeksData)).toBe(weeksBefore);
    expect(container.querySelector('[data-ss="pm-calibration-applied"]')).toBeNull();
    expect((container.querySelector('[data-ss="plan-redo"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('отказ onUpdatePlan при калибровке → warn-сообщение, план не меняется, история пуста', async () => {
    const plan = makeWlPlan('p-w15-cal-reject');
    const logs = [logEntry({ planId: plan.id })];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const { container, control } = renderHarness(plan);
    const before = JSON.stringify(plan.weeksData);
    control.reject = true;
    fireEvent.click(container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(control.current.workMax.snatch).toBe(100);
    expect(JSON.stringify(control.current.weeksData)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('⚠'));
    expect(control.msg).toContain('Калибровка ПМ не сохранена');
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-ss="pm-calibration-applied"]')).toBeNull();
  });

  it('warnings калибровки: лог без маппинга и нулевой ПМ → честный блок с warning, без предложений/кнопки', () => {
    const plan = makeWlPlan('p-w15-cal-warn');
    (plan.workMax as any).snatch = 0;
    if (plan.inputSnapshot?.workMax) (plan.inputSnapshot.workMax as any).snatch = 0;
    const logs: SSessionSetLog[] = [
      logEntry({
        id: 'log-unmapped',
        planId: plan.id,
        exerciseId: 'unknown_lift_x',
        exerciseName: 'Неизвестное',
        actualWeightKg: 90,
        actualReps: 3,
      }),
      logEntry({ id: 'log-zero-pm', planId: plan.id, exerciseId: 'snatch', actualWeightKg: 95, actualReps: 3 }),
    ];
    const expected = calibrateWorkMaxFromLogs(plan, logs);
    expect(expected.suggestions).toEqual([]);
    expect(expected.warnings.join(' | ')).toContain('unknown_lift_x');
    expect(expected.warnings.join(' | ')).toContain('snatch');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));

    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="pm-calibration"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    expect(block!.querySelector('[data-ss="pm-calibration-item"]')).toBeNull();
    expect(block!.querySelector('[data-ss="pm-calibration-apply"]')).toBeNull();
    const warnings = block!.querySelector('[data-ss="pm-calibration-warnings"]') as HTMLElement | null;
    expect(warnings).toBeTruthy();
    const wtxt = textOf(warnings);
    expect(wtxt).toContain('упражнение «unknown_lift_x» не сопоставлено с ключом workMax — пропущено');
    expect(wtxt).toContain('ключ workMax «snatch»: текущий ПМ не задан (> 0) — пропущено');
    expect(textOf(block)).toContain(expected.note);
  });

  it('warnings калибровки: показываются первые 4 и «ещё K»', () => {
    const plan = makeWlPlan('p-w15-cal-warn-many');
    const logs: SSessionSetLog[] = Array.from({ length: 6 }, (_, i) =>
      logEntry({
        id: `log-unmapped-${i}`,
        planId: plan.id,
        exerciseId: `unknown_lift_${i}`,
        exerciseName: `Неизвестное ${i}`,
        setIndex: i,
      }),
    );
    const expected = calibrateWorkMaxFromLogs(plan, logs);
    expect(expected.suggestions).toEqual([]);
    // «нет засчитанных подходов» + 6 несопоставленных упражнений.
    expect(expected.warnings).toHaveLength(7);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));

    const { container } = renderView(plan);
    const warnings = container.querySelector('[data-ss="pm-calibration-warnings"]') as HTMLElement | null;
    expect(warnings).toBeTruthy();
    const rows = Array.from(warnings!.children).map((el) => textOf(el));
    expect(rows.slice(0, 4).join(' | ')).toContain('unknown_lift_0');
    expect(rows[4]).toBe('ещё 3');
    expect(textOf(warnings)).not.toContain('unknown_lift_5');
  });

  it('без логов: предложений калибровки нет, но warning виден; closed-loop без ложного зелёного', () => {
    const plan = makeWlPlan('p-w15-cal-empty');
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="pm-calibration"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    expect(block!.querySelector('[data-ss="pm-calibration-item"]')).toBeNull();
    expect(block!.querySelector('[data-ss="pm-calibration-apply"]')).toBeNull();
    const warnings = block!.querySelector('[data-ss="pm-calibration-warnings"]') as HTMLElement | null;
    expect(warnings).toBeTruthy();
    expect(textOf(warnings)).toContain('журнал сессий пуст — калибровка ПМ недоступна');

    const closed = container.querySelector('[data-ss="closed-loop"]') as HTMLElement | null;
    expect(closed).toBeTruthy();
    expect(textOf(closed)).not.toContain('Можно повышать');
    const neutral = closed!.querySelector('[data-ss="closed-loop-no-data"]') as HTMLElement | null;
    expect(neutral).toBeTruthy();
    expect(textOf(neutral)).toBe('Нет данных журнала для оценки — сигналы появятся после тренировок');
    expect(closed!.querySelector('[data-ss="closed-loop-scale"]')).toBeNull();
  });

  it('закрытый цикл: чек-ин ниже порога (inputSnapshot.checkinScore: 1) без журнала → warning checkin_deload и блокировка', () => {
    const plan = makeWlPlan('p-w15-loop-checkin');
    const withCheckin: StrengthSportPlan = {
      ...plan,
      inputSnapshot: { ...(plan.inputSnapshot as any), checkinScore: 1 },
    };
    const advice = buildClosedLoopAdvice(withCheckin, [], { checkinScore: 1 });
    expect(advice.items.map((i) => i.id)).toContain('checkin_deload');
    expect(advice.blockers).toContain('checkin_deload');
    expect(advice.canScaleUp).toBe(false);

    const { container } = renderView(withCheckin);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block).toBeTruthy();
    expect(block.querySelectorAll('button').length).toBe(0);
    const item = block.querySelector('[data-closed-loop-item="checkin_deload"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('warn');
    expect(textOf(item)).toContain('чек-ин');
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('Повышение нагрузки отложить');
    expect(scale).toContain('чек-ин: низкая готовность');
    expect(scale).not.toContain('checkin_deload');
    expect(textOf(block)).not.toContain('Можно повышать');
  });

  it('подтверждение демо-весов: ключ he_ss_demo_ack_v1 с plan.id разблокирует экспорт без клика; клик пишет ключ', () => {
    const plan = makeWlPlan('p-w15-demo-ack');
    delete (plan.workMax as any).snatch;
    if (plan.inputSnapshot?.workMax) delete (plan.inputSnapshot.workMax as any).snatch;

    // Без ключа «В программу» и печать заблокированы, чип не активен.
    const first = renderView(plan);
    const head1 = screen.getByRole('button', { name: /Экспорт и шаринг/ });
    if (head1.getAttribute('aria-expanded') === 'false') fireEvent.click(head1);
    const chip1 = screen.getByRole('button', { name: 'Понимаю, что план на демо-весах' }) as HTMLButtonElement;
    expect(chip1.getAttribute('aria-pressed')).toBe('false');
    const prog1 = screen.getByRole('button', { name: /В программу/ }) as HTMLButtonElement;
    const print1 = first.container.querySelector('[data-ss="export-print"]') as HTMLButtonElement;
    expect(prog1.disabled).toBe(true);
    expect(print1.disabled).toBe(true);
    expect(first.container.querySelector('[data-ss="export-demo-hint"]')).toBeTruthy();

    // Подтверждение в PlanView пишет общий ключ и разблокирует.
    fireEvent.click(chip1);
    expect(localStorage.getItem('he_ss_demo_ack_v1')).toBe(plan.id);
    expect(chip1.getAttribute('aria-pressed')).toBe('true');
    expect(prog1.disabled).toBe(false);
    expect(print1.disabled).toBe(false);
    expect(first.container.querySelector('[data-ss="export-demo-hint"]')).toBeNull();

    // Снятие подтверждения убирает ключ и возвращает блокировку.
    fireEvent.click(chip1);
    expect(localStorage.getItem('he_ss_demo_ack_v1')).toBeNull();
    expect(prog1.disabled).toBe(true);
    expect(print1.disabled).toBe(true);
    first.unmount();

    // Ключ уже в localStorage с plan.id (подтвердили в мастере) → разблокировано без клика в PlanView.
    localStorage.setItem('he_ss_demo_ack_v1', plan.id);
    const second = renderView(plan);
    const head2 = screen.getByRole('button', { name: /Экспорт и шаринг/ });
    if (head2.getAttribute('aria-expanded') === 'false') fireEvent.click(head2);
    const chip2 = screen.getByRole('button', { name: 'Понимаю, что план на демо-весах' }) as HTMLButtonElement;
    expect(chip2.getAttribute('aria-pressed')).toBe('true');
    const prog2 = screen.getByRole('button', { name: /В программу/ }) as HTMLButtonElement;
    const print2 = second.container.querySelector('[data-ss="export-print"]') as HTMLButtonElement;
    expect(prog2.disabled).toBe(false);
    expect(print2.disabled).toBe(false);
    expect(second.container.querySelector('[data-ss="export-demo-hint"]')).toBeNull();
  });

  it('закрытый цикл: плохой make → warn-пункт без кнопок, «Повышение нагрузки отложить», note движка', () => {
    const plan = makeWlPlan('p-w15-loop');
    const logs: SSessionSetLog[] = Array.from({ length: 6 }, (_, i) =>
      logEntry({
        planId: plan.id,
        setIndex: i,
        made: false,
        actualReps: 2,
        missedReps: 1,
        actualWeightKg: 80,
      }),
    );
    const advice = buildClosedLoopAdvice(plan, logs);
    expect(advice.items.some((i) => i.id === 'backoff_snatch' && i.kind === 'warn')).toBe(true);
    expect(advice.canScaleUp).toBe(false);
    expect(advice.blockers).toContain('backoff_snatch');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));

    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block).toBeTruthy();
    expect(block.querySelectorAll('button').length).toBe(0);
    const item = block.querySelector('[data-closed-loop-item="backoff_snatch"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('warn');
    expect(textOf(item)).toContain('эвристика');
    expect(block.querySelector('[role="status"]')).toBeNull();
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('Повышение нагрузки отложить');
    expect(scale).toContain('низкий make: Рывок');
    expect(scale).not.toContain('backoff_snatch');
    expect(textOf(block.querySelector('[data-ss="closed-loop-note"]'))).toContain(advice.note);
  });
});

describe('Волна 15: черновики чисел в PlanView', () => {
  it('стереть и ввести вес: промежуточное пустое не коммитит 0; Enter коммитит один раз и даёт один шаг undo', async () => {
    const plan = makeWlPlan('p-w15-draft');
    const ex0 = plan.weeksData[0].sessions[0].exercises[0];
    const oldWeight = Number(ex0.weight);
    const { container, control } = renderHarness(plan);
    const input = container.querySelector('[data-ss="exercise"] input[aria-label^="Вес: "]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe(String(oldWeight));
    expect(input.getAttribute('inputmode')).toBe('decimal');

    input.focus();
    expect(document.activeElement).toBe(input);

    // Стирание: пустое поле — черновик, не 0 и без коммита/ошибки.
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(control.exCalls).toBe(0);
    expect(control.msg).toBe('');
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);

    // Ввод нового значения — всё ещё черновик до Enter/blur.
    fireEvent.change(input, { target: { value: '77.5' } });
    expect(input.value).toBe('77.5');
    expect(control.exCalls).toBe(0);
    expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(oldWeight);

    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(control.exCalls).toBe(1);
    expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(77.5);
    expect(input.value).toBe('77.5');
    await waitFor(() =>
      expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(false),
    );

    // Blur после Enter не коммитит повторно (черновик уже сброшен).
    fireEvent.blur(input);
    expect(control.exCalls).toBe(1);
    expect((container.querySelector('[data-ss="plan-redo"]') as HTMLButtonElement).disabled).toBe(true);

    // Один шаг undo возвращает исходный вес.
    fireEvent.click(container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement);
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(oldWeight));
    expect(input.value).toBe(String(oldWeight));
  });

  it('blur коммитит один раз; неизменное значение не коммитится', () => {
    const plan = makeWlPlan('p-w15-draft-blur');
    const { container, control } = renderHarness(plan);
    const card = container.querySelector('[data-ss="exercise"]') as HTMLElement;
    const row = card.querySelector('[data-ss="set-row"]') as HTMLElement;
    const repsInput = within(row).getByLabelText('Подход 1 повторы') as HTMLInputElement;
    const oldReps = Number(repsInput.value);
    expect(repsInput.getAttribute('inputmode')).toBe('numeric');

    repsInput.focus();
    fireEvent.change(repsInput, { target: { value: String(oldReps) } });
    fireEvent.blur(repsInput);
    expect(control.setCalls).toBe(0);
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);

    repsInput.focus();
    fireEvent.change(repsInput, { target: { value: '5' } });
    expect(control.setCalls).toBe(0);
    fireEvent.blur(repsInput);
    expect(control.setCalls).toBe(1);
    expect(control.current.weeksData[0].sessions[0].exercises[0].workSets[0].reps).toBe(5);
    expect(repsInput.value).toBe('5');
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('невалидные значения: откат к prop + честное сообщение (вес/повторы/RIR/дистанция/cap), без коммита', () => {
    const plan = makeWlPlan('p-w15-draft-invalid');
    const ex0 = plan.weeksData[0].sessions[0].exercises[0];
    const oldWeight = Number(ex0.weight);
    const { container, control } = renderHarness(plan);
    const row = (container.querySelector('[data-ss="set-row"]') as HTMLElement) || null;

    const setWeight = within(row!).getByLabelText('Подход 1 вес') as HTMLInputElement;
    setWeight.focus();
    fireEvent.change(setWeight, { target: { value: '700' } });
    fireEvent.blur(setWeight);
    expect(control.setCalls).toBe(0);
    expect(setWeight.value).toBe(String(oldWeight));
    expect(control.msg).toBe('⚠ Вес 0–600');

    const exWeight = container.querySelector('[data-ss="exercise"] input[aria-label^="Вес: "]') as HTMLInputElement;
    exWeight.focus();
    fireEvent.change(exWeight, { target: { value: '501' } });
    fireEvent.blur(exWeight);
    expect(control.exCalls).toBe(0);
    expect(exWeight.value).toBe(String(oldWeight));
    expect(control.msg).toBe('⚠ Вес 0–500');

    const reps = within(row!).getByLabelText('Подход 1 повторы') as HTMLInputElement;
    reps.focus();
    fireEvent.change(reps, { target: { value: '0' } });
    fireEvent.blur(reps);
    expect(control.setCalls).toBe(0);
    expect(reps.value).toBe(String(ex0.workSets[0].reps));
    expect(control.msg).toBe('⚠ Повторы 1–20');

    const rir = within(row!).getByLabelText('Подход 1 RIR') as HTMLInputElement;
    rir.focus();
    fireEvent.change(rir, { target: { value: '9' } });
    fireEvent.blur(rir);
    expect(control.setCalls).toBe(0);
    expect(rir.value).toBe(String(ex0.workSets[0].rir));
    expect(control.msg).toBe('⚠ RIR 0–5');

    // Дистанция/cap — только для carry/stone-подобных id; отдельный ручной план с yoke_walk.
    const carryPlan: StrengthSportPlan = JSON.parse(JSON.stringify(makeWlPlan('p-w15-carry')));
    const carryEx = {
      id: 'yoke_walk',
      name: 'Йок',
      group: 'strongman',
      pattern: 'carry',
      role: 'accessory',
      character: 'тяж',
      sets: 1,
      reps: '1×20м',
      rir: 2,
      weight: 200,
      workSets: [{ reps: 1, rir: 2, weight: 200, distanceM: 20, timeCapS: 60 }],
    };
    carryPlan.weeksData[0].sessions[0].exercises = [carryEx as any];
    const carryView = renderHarness(carryPlan);
    const carryRow = carryView.container.querySelector('[data-ss="set-row"]') as HTMLElement;
    const dist = within(carryRow).getByLabelText('Подход 1 дистанция, м') as HTMLInputElement;
    dist.focus();
    fireEvent.change(dist, { target: { value: '120' } });
    fireEvent.blur(dist);
    expect(carryView.control.setCalls).toBe(0);
    expect(dist.value).toBe('20');
    expect(carryView.control.msg).toBe('⚠ Дистанция 5–100 м');
    const cap = within(carryRow).getByLabelText('Подход 1 лимит, с') as HTMLInputElement;
    cap.focus();
    fireEvent.change(cap, { target: { value: '301' } });
    fireEvent.blur(cap);
    expect(carryView.control.setCalls).toBe(0);
    expect(cap.value).toBe('60');
    expect(carryView.control.msg).toBe('⚠ Лимит 10–300 с');

    // Валидная дистанция коммитится по blur.
    dist.focus();
    fireEvent.change(dist, { target: { value: '30' } });
    fireEvent.blur(dist);
    expect(carryView.control.setCalls).toBe(1);
    expect(carryView.control.current.weeksData[0].sessions[0].exercises[0].workSets[0].distanceM).toBe(30);
  });
});

describe('Волна 15: сброс локального состояния при смене плана', () => {
  it('PlanView: смена plan.id сбрасывает replaceFor/свёрнутые дни/открытый раннер', async () => {
    const planA = makeWlPlan('p-w15-reset-a');
    const { container, control } = renderHarness(planA);
    const card = container.querySelector('[data-ss="exercise"]') as HTMLElement;
    fireEvent.click(card.querySelector('button[aria-label^="Заменить: "]') as HTMLButtonElement);
    expect(container.querySelector('[data-replace-for]')).toBeTruthy();
    const dayBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /День 1 · /.test(b.textContent || ''),
    ) as HTMLButtonElement | undefined;
    expect(dayBtn).toBeTruthy();
    fireEvent.click(dayBtn!);
    expect(dayBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(container.contains(card)).toBe(false);

    // Открываем раннер и меняем plan.id — состояние сбрасывается.
    const exportSection = screen.getByRole('button', { name: /Экспорт и шаринг/ });
    if (exportSection.getAttribute('aria-expanded') === 'false') fireEvent.click(exportSection);
    fireEvent.click(screen.getByRole('button', { name: /🏋 Тренировка/ }));
    expect(container.querySelector('[data-ss="session-runner"]')).toBeTruthy();

    act(() => {
      control.setPlan({ ...planA, id: 'p-w15-reset-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="session-runner"]')).toBeNull());
    expect(container.querySelector('[data-replace-for]')).toBeNull();
    const dayBtnAfter = Array.from(container.querySelectorAll('button')).find((b) =>
      /День 1 · /.test(b.textContent || ''),
    ) as HTMLButtonElement | undefined;
    expect(dayBtnAfter).toBeTruthy();
    expect(dayBtnAfter!.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-ss="exercise"]')).toBeTruthy();
  });

  it('раннер: смена planId сбрасывает черновики и выбранную неделю', () => {
    const planA = makeWlPlan('p-w15-runner-a');
    const planB = makeWlPlan('p-w15-runner-b');
    const { container, rerender } = render(<StrengthSessionRunner plan={planA} />);
    const weightInput = container.querySelector('[data-ss="exercise"] input[aria-label^="Вес: "]') as HTMLInputElement;
    expect(weightInput).toBeTruthy();
    const targetA = String(planA.weeksData[0].sessions[0].exercises[0].workSets[0].weight);
    expect(weightInput.value).toBe(targetA);

    weightInput.focus();
    fireEvent.change(weightInput, { target: { value: '999' } });
    expect(weightInput.value).toBe('999');
    // Уходим на неделю 2.
    const week2Btn = container.querySelector('[data-ss="week-chip"][data-week="2"] button') as HTMLButtonElement;
    expect(week2Btn).toBeTruthy();
    fireEvent.click(week2Btn);
    expect(textOf(container.querySelector('[data-ss="session-title"]'))).toContain('Нед. 2');

    rerender(<StrengthSessionRunner plan={planB} />);
    expect(textOf(container.querySelector('[data-ss="session-title"]'))).toContain('Нед. 1');
    const resetInput = container.querySelector('[data-ss="exercise"] input[aria-label^="Вес: "]') as HTMLInputElement;
    expect(resetInput.value).toBe(String(planB.weeksData[0].sessions[0].exercises[0].workSets[0].weight));
    expect(resetInput.value).not.toBe('999');
  });
});

describe('Волна 15: раннер — закрытие, таймеры, undoError, upsert', () => {
  it('видимая кнопка «Закрыть» в заголовке первой карточки (не только в свёрнутом отчёте)', () => {
    const onClose = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={makeWlPlan('p-w15-close')} onClose={onClose} />);
    const reportHead = Array.from(container.querySelectorAll('button.ss-sec-head')).find((b) =>
      (b.textContent || '').includes('Отчёт цикла'),
    ) as HTMLButtonElement;
    expect(reportHead.getAttribute('aria-expanded')).toBe('false');
    const closeBtn = container.querySelector('[data-ss="close-runner-header"]') as HTMLButtonElement | null;
    expect(closeBtn).toBeTruthy();
    expect(closeBtn!.getAttribute('type')).toBe('button');
    expect(closeBtn!.getAttribute('aria-label')).toBe('Закрыть тренажёр');
    expect(textOf(closeBtn)).toBe('Закрыть');
    expect(parseFloat(closeBtn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(closeBtn!.closest('section')?.textContent || '').toContain('Тренажёр сессии');
    fireEvent.click(closeBtn!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('открытие из «Прогресса по журналу»: scrollIntoView и фокус на кнопке закрытия (jsdom-safe)', async () => {
    const scrollSpy = vi.fn();
    const orig = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: scrollSpy,
      configurable: true,
      writable: true,
    });
    try {
      const { container } = renderHarness(makeWlPlan('p-w15-open-log'));
      fireEvent.click(screen.getByRole('button', { name: /Прогресс по журналу/ }));
      const openBtn = container.querySelector('[data-ss="log-progress-open-runner"]') as HTMLButtonElement | null;
      expect(openBtn).toBeTruthy();
      fireEvent.click(openBtn!);
      const runner = container.querySelector('[data-ss="session-runner"]') as HTMLElement | null;
      expect(runner).toBeTruthy();
      const close = container.querySelector('[data-ss="close-runner-header"]') as HTMLButtonElement;
      expect(close).toBeTruthy();
      await waitFor(() => expect(document.activeElement).toBe(close));
      expect(scrollSpy).toHaveBeenCalled();
      expect(scrollSpy.mock.calls[0][0]).toEqual({ behavior: 'smooth', block: 'start' });

      fireEvent.click(close);
      expect(container.querySelector('[data-ss="session-runner"]')).toBeNull();
    } finally {
      if (orig) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', orig);
      else delete (HTMLElement.prototype as any).scrollIntoView;
    }
  });

  it('таймер отдыха по дедлайну: возврат из фона даёт верный остаток (visibilitychange)', () => {
    vi.useFakeTimers();
    const plan = makeWlPlan('p-w15-rest-timer');
    const ex0 = plan.weeksData[0].sessions[0].exercises[0];
    ex0.restSeconds = 90;
    ex0.workSets[0].restSeconds = 90;
    const { container, unmount } = render(<StrengthSessionRunner plan={plan} />);
    const timerText = () => container.querySelector('[data-rest-timer]')!.textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(timerText()).toBe('01:30');
    act(() => {
      vi.setSystemTime(Date.now() + 10_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(timerText()).toBe('01:20');
    act(() => {
      vi.setSystemTime(Date.now() + 80_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(timerText()).toBe('00:00');
    expect(container.querySelector('[data-rest-timer]')!.getAttribute('data-running')).toBe('false');
    unmount();
  });

  it('отказ сохранения undo → отдельный undoError, без баннера «сет в памяти»', async () => {
    const plan = makeWlPlan('p-w15-undo-error');
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    fireEvent.click(container.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')).toHaveLength(1);

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(container.querySelector('[data-runner-undo]') as HTMLButtonElement);
      expect(container.querySelector('[data-runner-save-error]')).toBeNull();
      const err = container.querySelector('[data-ss="runner-undo-error"]') as HTMLElement | null;
      expect(err).toBeTruthy();
      expect(textOf(err)).toBe('⚠ Не удалось отменить сет: журнал не перезаписан (квота)');
      expect(textOf(container)).not.toContain('сет в памяти');
      expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
    // Новое действие очищает ошибку отмены.
    fireEvent.click(container.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);
    await waitFor(() => expect(container.querySelector('[data-ss="runner-undo-error"]')).toBeNull());
  });

  it('повторное «Сделано»/«Промах» по тому же сету заменяет запись (upsert), не плодит дубли', () => {
    const plan = makeWlPlan('p-w15-upsert-ui');
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    const madeBtn = container.querySelector('[data-ss="made-btn"]') as HTMLButtonElement;
    const missBtn = container.querySelector('[data-ss="miss-btn"]') as HTMLButtonElement;
    fireEvent.click(madeBtn);
    let stored = JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]') as SSessionSetLog[];
    expect(stored).toHaveLength(1);
    expect(stored[0].made).toBe(true);

    fireEvent.click(missBtn);
    stored = JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]') as SSessionSetLog[];
    expect(stored).toHaveLength(1);
    expect(stored[0].made).toBe(false);
    expect(stored[0].setIndex).toBe(0);
    expect(container.querySelector('[data-ss="set-status"]')?.getAttribute('data-status')).toBe('miss');

    fireEvent.click(madeBtn);
    stored = JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]') as SSessionSetLog[];
    expect(stored).toHaveLength(1);
    expect(stored[0].made).toBe(true);
  });

  it('upsertSessionSetLog: чистая замена по слоту planId|week|day|exerciseId|setIndex, без ключа — append', () => {
    const a = logEntry({ id: 'a', ts: 1000, actualWeightKg: 80, made: true });
    const b = logEntry({ id: 'b', ts: 2000, actualWeightKg: 85, made: true });
    const other = logEntry({ id: 'c', setIndex: 1, ts: 1500, actualWeightKg: 80 });
    const list = [a, other];
    const snapshot = JSON.stringify(list);

    const next1 = upsertSessionSetLog(list, b);
    expect(JSON.stringify(list)).toBe(snapshot); // вход не мутируется
    expect(next1.map((e) => e.id)).toEqual(['c', 'b']);
    expect(next1.find((e) => e.setIndex === 0)!.actualWeightKg).toBe(85);

    // Без ключа (нет exerciseId/id) — просто append, ничего не удаляем.
    const noKey = { ...logEntry({ id: '', setIndex: 7 }), exerciseId: '', id: '' } as SSessionSetLog;
    const appended = upsertSessionSetLog(next1, noKey);
    expect(appended.map((e) => e.id)).toEqual(['c', 'b', '']);
  });

  it('SESSION_TAG_RU: cond_day и mock_meet переведены (раннер не показывает сырые теги)', () => {
    expect(SESSION_TAG_RU.cond_day).toBe('Кондиция');
    expect(SESSION_TAG_RU.mock_meet).toBe('Mock-старт');
    const plan: StrengthSportPlan = JSON.parse(JSON.stringify(makeWlPlan('p-w15-tags')));
    plan.weeksData[0].sessions[0].sessionTag = 'cond_day';
    if (plan.weeksData[0].sessions[1]) plan.weeksData[0].sessions[1].sessionTag = 'mock_meet';
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    expect(textOf(container.querySelector('[data-ss="session-title"]'))).toContain('Кондиция');
    const text = textOf(container);
    expect(text).not.toContain('cond_day');
    expect(text).not.toContain('mock_meet');
    expect(
      container.querySelector('[data-ss="session-chip"][data-session-tag="mock_meet"]')?.textContent || '',
    ).toContain('Mock-старт');
  });
});

describe('Волна 15: MeetDay — дедлайн-таймеры устойчивы к фону', () => {
  it('таймер попытки: пауза в фоне (setSystemTime) + visibilitychange → корректный остаток и остановка на нуле', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<StrengthMeetDay plan={meetPlan()} />);
    const timerText = () => container.querySelector('[data-meet-timer]')?.textContent;
    const section = sectionByTitle(container, 'Таймер попытки');
    fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
    expect(timerText()).toBe('1:00');
    act(() => {
      vi.setSystemTime(Date.now() + 10_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(timerText()).toBe('0:50');
    act(() => {
      vi.setSystemTime(Date.now() + 50_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(timerText()).toBe('0:00');
    expect(section.textContent || '').toContain('Время вышло');
    const saved = JSON.parse(localStorage.getItem(MEET_SESSION_KEY) || '{}');
    expect(saved.timerRunning).toBe(false);
    expect(saved.timerElapsedSec).toBe(60);
    unmount();
  });

  it('обратный отсчёт разминки: возврат из фона пересчитывает остаток от дедлайна', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<StrengthMeetDay plan={meetPlan()} />);
    const display = () => container.querySelector('[data-setup-countdown]')?.textContent;
    const section = sectionByTitle(container, 'Обратный отсчёт разминки');
    fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
    expect(display()).toBe('1:30');
    act(() => {
      vi.setSystemTime(Date.now() + 30_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(display()).toBe('1:00');
    expect(JSON.parse(localStorage.getItem(MEET_SESSION_KEY) || '{}').setupCountdownSec).toBe(60);
    unmount();
  });
});

describe('Волна 15: raw enum labels, EventCard/medley', () => {
  it('PlanView: копируемая неделя — фаза и теги сессий по-русски (без accumulation/snatch_day); collapsed-чипы недель', async () => {
    const plan = makeWlPlan('p-w15-copy');
    const first = plan.weeksData[0].sessions[0];
    const w2 = plan.weeksData[1];
    w2.sessions[0].sessionTag = 'cond_day';
    if (w2.sessions[1]) w2.sessions[1].sessionTag = 'mock_meet';
    copyTextMock.mockResolvedValueOnce(true);
    const { container } = renderView(plan);
    const text = textOf(container);
    expect(text).toContain('Кондиция');
    expect(text).toContain('Mock-старт');
    expect(text).not.toContain('cond_day');
    expect(text).not.toContain('mock_meet');

    const copyBtn = container.querySelector('[data-ss="week"] button') as HTMLButtonElement | null;
    const weekCopy = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Копировать неделю'),
    ) as HTMLButtonElement;
    expect(weekCopy).toBeTruthy();
    expect(copyBtn).toBeTruthy();
    fireEvent.click(weekCopy);
    await waitFor(() => expect(copyTextMock).toHaveBeenCalledTimes(1));
    const copied = String(copyTextMock.mock.calls[0][0]);
    expect(copied.startsWith('Неделя 1 Накопление\n')).toBe(true);
    expect(copied).not.toContain('accumulation');
    expect(copied).toContain(`${SESSION_TAG_RU[first.sessionTag]} (`);
    expect(copied).not.toContain('snatch_day');
    expect(copied).not.toContain('cond_day');
  });

  it('PlanView: медли берётся из недели с event_day (не только weeksData[0]); подпись 90с переход/cap без «переход 5с»', () => {
    const base = makeWlPlan('p-w15-medley');
    const ex = (id: string, name: string, weight: number, distanceM: number, timeCapS: number) => ({
      id,
      name,
      group: 'strongman',
      pattern: 'carry',
      role: 'accessory',
      character: 'памп',
      sets: 1,
      reps: `1×${distanceM}м`,
      rir: 2,
      weight,
      workSets: [{ reps: 1, rir: 2, weight, distanceM, timeCapS }],
    });
    const eventSess = {
      day: 1,
      week: 2,
      sessionTag: 'event_day',
      character: 'тяж',
      exercises: [
        ex('yoke_walk', 'Йок', 200, 20, 90),
        ex('farmers_walk_heavy', 'Фермер', 140, 40, 90),
        ex('atlas_stone_load', 'Камень', 110, 10, 60),
      ],
    };
    const plan: StrengthSportPlan = {
      ...base,
      mode: 'strongman',
      inputSnapshot: { ...(base.inputSnapshot as any), mode: 'strongman' },
      weeksData: [
        {
          ...base.weeksData[0],
          sessions: base.weeksData[0].sessions.map((s) => ({
            ...s,
            sessionTag: s.sessionTag === 'event_day' ? 'strength_day' : s.sessionTag,
          })),
        },
        { ...base.weeksData[1], week: 2, sessions: [eventSess as any] },
      ],
    };
    const { container } = renderView(plan);
    const medley = container.querySelector('[data-ss="medley"]') as HTMLElement | null;
    expect(medley).toBeTruthy();
    const txt = textOf(medley);
    expect(txt).toContain('Йок');
    expect(txt).toContain('Фермер');
    expect(txt).toContain('70м / cap 90с');
    expect(txt).toContain('90с переход');
    expect(txt).not.toContain('переход 5с');
    expect(txt.split('Йок').length - 1).toBe(1);
    expect(txt).not.toContain('суммарный cap');
  });

  it('EventCard: превью — единый смысл «90с переход» и cap = максимум по ивентам (не сумма−10)', () => {
    const { container } = render(
      <EventCard
        preview
        events={[
          { id: 'yoke_walk', label: 'Йок', distanceM: 20, timeCapS: 90 },
          { id: 'farmers_walk_heavy', label: 'Фермер', distanceM: 40, timeCapS: 90 },
        ]}
      />,
    );
    const txt = textOf(container);
    expect(txt).toContain('60м / cap 90с');
    expect(txt).toContain('90с переход между ивентами');
    expect(txt).toContain('cap 90с (максимум по ивентам)');
    expect(txt).not.toContain('переход 5с');
  });
});
