/**
 * ta-p1b-ui-2026-12.test.tsx — P1 UI-гейты PlanView/аудита (docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §5.2/§5.1):
 *  P1-1: «🏋 Тренировка» → StrengthSessionRunner (открытие/закрытие по onClose).
 *  P1-2: «🏁 Старт» → StrengthMeetDay только для ТА / плана с wlMeetPlan.
 *  P1-10: «✈ Telegram» → copyOrShareText(buildStrengthTelegramUrl) через apk-share, футер про Telegram-шаринг.
 *  P1-3: редактор года в PlanView («−1/+1 нед», «✕ Удалить») → updateAnnualBlockWeeks / removeAnnualBlock.
 *  P1-8: «⇄ Заменить» → подсказки альтернатив, replaceExerciseInPlan, персистентность.
 *  P1-11: контест-пакет считает ПМ через basePmFor/basePmFallbackKey (без дублей, с демо-пометкой).
 *  P1-12/P1-8: карточки трендов и библиотеки техники в PlanView.
 *  P0-5: уровни доказательности в TaAuditCards (auto.evidence + блок порогов).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { TaAuditCards } from '../TaAuditCards';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { basePmFor, basePmFallbackKey } from '../../../../engines/strength-sport/strength-sport-pool.engine';
import { buildWLMeetPlan } from '../../../../engines/strength-sport/strength-sport-attempts.engine';
import { evidenceTagText, EVIDENCE_TAPER } from '../../../../engines/strength-sport/strength-sport-evidence';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import type { StrengthSportInput } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WL_WORKMAX = {
  snatch: 100,
  cleanJerk: 125,
  backSquat: 170,
  frontSquat: 145,
  deadlift: 200,
  overheadPress: 80,
};

function buildPlan(input: Partial<StrengthSportInput> & Record<string, unknown>): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: WL_WORKMAX,
    ...input,
  } as StrengthSportInput) as StrengthSportPlan;
}

function wlPlan(over: Record<string, unknown> = {}): StrengthSportPlan {
  return { ...buildPlan({}), ...over } as StrengthSportPlan;
}

function strongmanPlan(): StrengthSportPlan {
  const plan = buildPlan({
    mode: 'strongman',
    bodyweight: 95,
    workMax: {
      deadlift: 220,
      backSquat: 170,
      overheadPress: 90,
      logPress: 90,
      yokeWalk: 230,
      farmersWalk: 150,
      atlasStone: 110,
    },
  });
  return { ...plan, wlMeetPlan: null } as StrengthSportPlan;
}

function renderView(plan: StrengthSportPlan, overrides: Partial<PlanViewProps> = {}) {
  const props: PlanViewProps = {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 3,
    bodyweight: 80,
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
    ...overrides,
  };
  return { ...render(<StrengthSportPlanView {...props} />), props };
}

const originalOpen = window.open;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.open = originalOpen;
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('PlanView P1-1: тренажёр тренировки', () => {
  it('«🏋 Тренировка» открывает StrengthSessionRunner и закрывается по onClose', () => {
    const { container } = renderView(wlPlan());
    expect(container.querySelector('[data-ss="session-runner"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /🏋 Тренировка/ }));
    expect(container.querySelector('[data-ss="session-runner"]')).not.toBeNull();

    const close = container.querySelector('[data-ss="close-runner"]') as HTMLButtonElement | null;
    expect(close).toBeTruthy();
    fireEvent.click(close!);
    expect(container.querySelector('[data-ss="session-runner"]')).toBeNull();
  });
});

describe('PlanView P1-2: экран старта', () => {
  it('ТА-план: «🏁 Старт» открывает StrengthMeetDay и закрывается; стронг без wlMeetPlan — кнопки нет', () => {
    const wl = wlPlan({
      wlMeetPlan: {
        strategy: 'balanced',
        snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
        cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
        total: 200,
      },
    });
    const first = renderView(wl);
    fireEvent.click(screen.getByRole('button', { name: /🏁 Старт/ }));
    const meet = first.container.querySelector('[data-ss="meet-day"]') as HTMLElement | null;
    expect(meet).not.toBeNull();
    fireEvent.click(within(meet!).getByRole('button', { name: 'Закрыть' }));
    expect(first.container.querySelector('[data-ss="meet-day"]')).toBeNull();
    cleanup();

    const sm = strongmanPlan();
    expect(sm.wlMeetPlan).toBeNull();
    const second = renderView(sm, { mode: 'strongman', bodyweight: 95 });
    expect(second.container.querySelector('[data-ss="meet-day"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /🏁 Старт/ })).toBeNull();
  });
});

describe('PlanView P1-10: Telegram-шаринг', () => {
  it('«✈ Telegram» отдаёт t.me/share/url через copyOrShareText без window.open, футер — Telegram-шаринг', async () => {
    const openSpy = vi.fn();
    window.open = openSpy as any;
    const writeText = vi.fn().mockResolvedValue(undefined);
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      const { container, props } = renderView(wlPlan());
      fireEvent.click(screen.getByRole('button', { name: /Поделиться в Telegram/ }));
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      const url = String(writeText.mock.calls[0][0]);
      expect(url.startsWith('https://t.me/share/url?')).toBe(true);
      await waitFor(() => expect(props.setMsg).toHaveBeenCalledWith('Ссылка скопирована — вставьте в Telegram'));

      expect(openSpy).not.toHaveBeenCalled();
      expect(container.textContent).toContain('Telegram-шаринг');
      expect(container.textContent).not.toContain('шаринг в ТГ');
    } finally {
      if (orig) Object.defineProperty(navigator, 'clipboard', orig);
      else {
        try {
          delete (navigator as any).clipboard;
        } catch {
          /* noop */
        }
      }
    }
  });
});

describe('PlanView P1-3: редактор года', () => {
  const annual = {
    id: 'annual-p1b-test',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    totalWeeks: 16,
    blocks: [
      { id: 'b1', startWeek: 1, weeks: 8, mode: 'weightlifting', status: 'planned', taperWeeks: 0 },
      { id: 'b2', startWeek: 9, weeks: 6, mode: 'strongman', status: 'planned', taperWeeks: 0 },
      { id: 'b3', startWeek: 15, weeks: 2, mode: 'weightlifting', status: 'planned', taperWeeks: 0 },
    ],
  };

  it('«+1 нед» и «✕ Удалить» пересчитывают недели/старт/тотал через движок', () => {
    const onAnnualChange = vi.fn();
    const { container } = renderView(wlPlan(), { annual, onAnnualChange });
    expect(container.textContent).toContain('Годовой план');

    const incBtns = screen.getAllByText('+1 нед');
    expect(incBtns.length).toBe(3);
    const inc1 = screen.getByRole('button', { name: 'Увеличить недели блока 1' }) as HTMLButtonElement;
    expect(parseFloat(inc1.style.minHeight)).toBeGreaterThanOrEqual(44);

    fireEvent.click(incBtns[0]);
    expect(onAnnualChange).toHaveBeenCalledTimes(1);
    const grown = onAnnualChange.mock.calls[0][0];
    expect(grown.blocks[0].weeks).toBe(9);
    expect(grown.totalWeeks).toBe(17);
    expect(grown.blocks[1].startWeek).toBe(10);
    expect(grown.blocks[2].startWeek).toBe(16);

    const delBtns = screen.getAllByText('✕ Удалить');
    expect(delBtns.length).toBe(3);
    const del1 = screen.getByRole('button', { name: 'Удалить блок 1' }) as HTMLButtonElement;
    expect(parseFloat(del1.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(delBtns[0]);
    expect(onAnnualChange).toHaveBeenCalledTimes(2);
    const removed = onAnnualChange.mock.calls[1][0];
    expect(removed.blocks.map((b: any) => b.id)).toEqual(['b2', 'b3']);
    expect(removed.blocks[0].startWeek).toBe(1);
    expect(removed.blocks[1].startWeek).toBe(7);
    expect(removed.totalWeeks).toBe(8);
  });
});

describe('PlanView P1-8: замена упражнения', () => {
  it('«⇄ Заменить» показывает альтернативы, заменяет упражнение, не мутирует план и сохраняется', () => {
    const plan = wlPlan();
    const onReplaceExercise = vi.fn((next: StrengthSportPlan) => {
      saveStrengthSportPlan(next);
    });
    const { container } = renderView(plan, { expandedWeek: 0, onReplaceExercise });

    const buttons = container.querySelectorAll(
      '[data-ss="exercise"] button[aria-label^="Заменить: "]',
    ) as NodeListOf<HTMLButtonElement>;
    expect(buttons.length).toBeGreaterThan(0);
    expect(parseFloat(buttons[0].style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(buttons[0]);

    const alts = Array.from(container.querySelectorAll('[data-replace-alt]')) as HTMLButtonElement[];
    expect(alts.length).toBeGreaterThan(0);
    const altBtn = alts[0];
    const altId = altBtn.getAttribute('data-replace-alt')!;
    const altName = (altBtn.getAttribute('aria-label') || '').replace(/^Заменить на /, '');
    expect(altName.length).toBeGreaterThan(0);

    fireEvent.click(altBtn);
    expect(onReplaceExercise).toHaveBeenCalledTimes(1);
    const next = onReplaceExercise.mock.calls[0][0] as StrengthSportPlan;
    expect(next).not.toBe(plan);

    const targetBefore = plan.weeksData[0].sessions[0].exercises[0];
    const replaced = next.weeksData[0].sessions[0].exercises[0];
    expect(replaced.id).toBe(altId);
    expect(replaced.name).toBe(altName);
    // Исходный план не мутирован
    expect(plan.weeksData[0].sessions[0].exercises[0].id).toBe(targetBefore.id);
    expect(plan.weeksData[0].sessions[0].exercises[0].name).toBe(targetBefore.name);

    // Инвариант: число подходов совпадает с длиной workSets у всех упражнений нового плана
    for (const wk of next.weeksData) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          expect(ex.sets, `${ex.id}: sets=${ex.sets}, workSets=${ex.workSets.length}`).toBe(ex.workSets.length);
        }
      }
    }

    // Персистентность: колбэк сохранил план в хранилище
    const loaded = loadStrengthSportPlan();
    expect(loaded).not.toBeNull();
    expect(loaded!.weeksData[0].sessions[0].exercises[0].id).toBe(altId);
    expect(loaded!.weeksData[0].sessions[0].exercises[0].name).toBe(altName);
  });

  it('колбэк вернул false → предупреждение «не сохранена», а не «Заменено»', () => {
    const plan = wlPlan();
    const setMsg = vi.fn();
    const view = renderView(plan, {
      expandedWeek: 0,
      onReplaceExercise: () => false,
      setMsg,
    });
    const { container } = view;
    const buttons = container.querySelectorAll(
      '[data-ss="exercise"] button[aria-label^="Заменить: "]',
    ) as NodeListOf<HTMLButtonElement>;
    expect(buttons.length).toBeGreaterThan(0);
    fireEvent.click(buttons[0]);
    const altBtn = container.querySelector('[data-replace-alt]') as HTMLButtonElement | null;
    expect(altBtn).toBeTruthy();
    fireEvent.click(altBtn!);

    const calls = setMsg.mock.calls.map((c) => String(c[0]));
    expect(calls).toContain('⚠ Замена не сохранена (квота)');
    expect(calls.join(' | ')).not.toContain('Заменено на');
    const lastMsg = calls.filter(Boolean).pop() || '';
    view.rerender(<StrengthSportPlanView {...view.props} msg={lastMsg} setMsg={setMsg} />);
    expect(container.textContent || '').toContain('Замена не сохранена');
    expect(container.textContent || '').not.toContain('Заменено на');
  });
});

describe('PlanView: отказ сохранения в StrengthSessionRunner', () => {
  it('throw в localStorage.setItem → data-runner-save-error, onLogChange не вызван; успех снимает', () => {
    const plan = buildPlan({});
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={plan} onLogChange={onLogChange} />);
    const madeBtns = Array.from(container.querySelectorAll('[data-ss="made-btn"]')) as HTMLButtonElement[];
    expect(madeBtns.length).toBeGreaterThanOrEqual(2);

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    fireEvent.click(madeBtns[0]);
    const err = container.querySelector('[data-runner-save-error]');
    expect(err).toBeTruthy();
    expect(err!.textContent || '').toContain('Не сохранено локально');
    expect(onLogChange).not.toHaveBeenCalled();

    spy.mockRestore();
    fireEvent.click(madeBtns[1]);
    expect(container.querySelector('[data-runner-save-error]')).toBeNull();
    expect(onLogChange).toHaveBeenCalledTimes(1);
  });
});

describe('PlanView P1-11: контест-пакет через basePmFor', () => {
  it('ratio считается от basePmFor; события с basePmFallbackKey помечены data-demo-pm и title', () => {
    const workMax = { deadlift: 180, backSquat: 150 };
    const events = [
      { id: 'yoke_walk', weight: 200 },
      { id: 'farmers_walk_heavy', weight: 120 },
      { id: 'atlas_stone_load', weight: 100 },
      { id: 'log_press', weight: 70 },
      { id: 'keg_toss', weight: 80 },
      { id: 'custom_event', weight: 100 },
    ];
    const built = wlPlan();
    const plan: StrengthSportPlan = {
      ...built,
      workMax: workMax as any,
      inputSnapshot: {
        ...(built.inputSnapshot as any),
        contest: { strategy: 'balanced', events },
      } as any,
    };
    const { container } = renderView(plan, { expandedWeek: null });

    const titleEl = screen.getByText('Контест-пакет');
    const section = titleEl.closest('section') as HTMLElement | null;
    expect(section).toBeTruthy();
    const head = section!.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
    expect(head).toBeTruthy();
    if (head!.getAttribute('aria-expanded') === 'false') fireEvent.click(head!);
    expect(head!.getAttribute('aria-expanded')).toBe('true');

    let demoCount = 0;
    for (const ev of events) {
      const badge = section!.querySelector(`[data-contest-event="${ev.id}"]`) as HTMLElement | null;
      expect(badge, ev.id).toBeTruthy();
      const pm = basePmFor(ev.id, plan.workMax);
      const ratio = Math.round((pm / ev.weight) * 100);
      const place = ratio >= 100 ? 1 : ratio >= 95 ? 2 : ratio >= 90 ? 3 : 4;
      expect(badge!.textContent).toContain(`${ratio}% · P${place}`);

      const fallback = basePmFallbackKey(ev.id, plan.workMax);
      if (fallback) {
        demoCount += 1;
        expect(badge!.getAttribute('data-demo-pm')).toBe('1');
        expect(badge!.getAttribute('title') || '').toContain(fallback);
        expect(badge!.getAttribute('title') || '').toContain('демо-ПМ basePmFor');
      } else {
        expect(badge!.getAttribute('data-demo-pm')).toBeNull();
      }
    }
    expect(demoCount).toBeGreaterThan(0);

    // atlas_stone_load без своего ПМ: basePmFor берёт deadlift 180 (а не старую самописную 100)
    const atlas = section!.querySelector('[data-contest-event="atlas_stone_load"]') as HTMLElement;
    expect(atlas.textContent).toContain('180%');
    expect(container.querySelector('[data-ss="exports"]')).toBeTruthy();
  });

  it('событие без веса → «нет данных» без фиктивных 100% · P1', () => {
    const built = wlPlan();
    const plan: StrengthSportPlan = {
      ...built,
      inputSnapshot: {
        ...(built.inputSnapshot as any),
        contestStrategy: 'balanced',
        contest: {
          strategy: 'balanced',
          events: [{ id: 'yoke_walk', weight: 0 }, { id: 'log_press' }, { id: 'farmers_walk_heavy', weight: 120 }],
        },
      } as any,
    };
    const { container } = renderView(plan, { expandedWeek: null });
    const section = screen.getByText('Контест-пакет').closest('section') as HTMLElement | null;
    expect(section).toBeTruthy();
    const head = section!.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
    if (head?.getAttribute('aria-expanded') === 'false') fireEvent.click(head);

    const yoke = section!.querySelector('[data-contest-event="yoke_walk"]') as HTMLElement | null;
    expect(yoke).toBeTruthy();
    expect(yoke!.textContent || '').toContain('нет данных');
    expect(yoke!.textContent || '').not.toContain('%');
    expect(yoke!.getAttribute('data-ratio')).toBeNull();

    const log = section!.querySelector('[data-contest-event="log_press"]') as HTMLElement | null;
    expect(log).toBeTruthy();
    expect(log!.textContent || '').toContain('нет данных');
    expect(log!.textContent || '').not.toContain('P1');

    const farmers = section!.querySelector('[data-contest-event="farmers_walk_heavy"]') as HTMLElement | null;
    expect(farmers).toBeTruthy();
    expect(farmers!.textContent || '').toContain('%');
    expect(farmers!.textContent || '').not.toContain('нет данных');
    expect(container.textContent).toContain('120кг');
  });

  it('weighInHours:2 при same_day_2h учитывается в расчёте заявок (если wlMeetPlan ещё не посчитан)', () => {
    const base = wlPlan({ wlMeetPlan: undefined as any });
    const plan: StrengthSportPlan = {
      ...base,
      inputSnapshot: {
        ...(base.inputSnapshot as any),
        weightCutProtocolSS: { weighInType: 'same_day_2h' },
      } as any,
    };
    const expected = buildWLMeetPlan(plan.workMax.snatch as number, plan.workMax.cleanJerk as number, 'balanced', {
      bodyweight: 80,
      sex: 'male',
      weighInHours: 2,
    });
    const plain = buildWLMeetPlan(plan.workMax.snatch as number, plan.workMax.cleanJerk as number, 'balanced', {
      bodyweight: 80,
      sex: 'male',
    });
    expect(expected).toBeTruthy();
    expect(plain).toBeTruthy();
    expect(expected!.snatch.opener).toBeLessThan(plain!.snatch.opener);

    const { container } = renderView(plan, { expandedWeek: null });
    const titleEl = screen.getByText('Попытки ТА · IWF 1кг');
    const section = titleEl.closest('section') as HTMLElement | null;
    expect(section).toBeTruthy();
    const head = section!.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
    if (head?.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
    expect(section!.textContent || '').toContain(`${expected!.snatch.opener}кг`);
    expect(container.querySelector('[data-ss="exports"]')).toBeTruthy();
  });
});

describe('PlanView P1-12/P1-8: карточки трендов и библиотеки техники', () => {
  it('рендерит [data-ss="trends-card"] и [data-ss="cue-library"]', () => {
    const { container } = renderView(wlPlan());
    expect(container.querySelector('[data-ss="trends-card"]')).not.toBeNull();
    expect(container.querySelector('[data-ss="cue-library"]')).not.toBeNull();
  });
});

/** Волна 13: свёрнутые секции TaAuditCards ленивые (lazyBody) — раскрываем перед проверкой тела. */
function openAllSections(container: HTMLElement) {
  for (let pass = 0; pass < 4; pass++) {
    const collapsed = Array.from(container.querySelectorAll<HTMLButtonElement>('button.ss-sec-head')).filter(
      (h) => h.getAttribute('aria-expanded') === 'false',
    );
    if (!collapsed.length) break;
    for (const h of collapsed) fireEvent.click(h);
  }
}

describe('TaAuditCards P0-5: уровни доказательности', () => {
  it('auto.evidence рендерит строки data-evidence-k, блок evidence-levels — теги порогов', () => {
    const base = wlPlan();
    const plan = {
      ...base,
      autoregulation: {
        level: 'ok',
        flags: [],
        advice: [],
        note: 'x',
        source: 's',
        evidence: {
          acwr: { source: 'ACWR-TEST-SRC', design: 'эвристика', level: 'heuristic' },
        },
      },
    } as unknown as StrengthSportPlan;
    const { container } = render(<TaAuditCards plan={plan} />);
    openAllSections(container);

    const row = container.querySelector('[data-evidence-k="acwr"]') as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.textContent).toContain('ACWR-TEST-SRC');
    expect(row!.textContent).toContain('уровень: эвристика');

    const levels = container.querySelector('[data-ss="evidence-levels"]') as HTMLElement | null;
    expect(levels).toBeTruthy();
    expect(levels!.textContent).toContain(evidenceTagText(EVIDENCE_TAPER));
    expect(levels!.textContent).toContain('низкий/эвристика — не автоправка веса');
  });

  it('legacy auto без evidence — строк data-evidence-k нет, блок уровней на месте', () => {
    const base = wlPlan();
    const plan = {
      ...base,
      autoregulation: { level: 'ok', flags: [], advice: [], note: 'x', source: 's' },
    } as unknown as StrengthSportPlan;
    const { container } = render(<TaAuditCards plan={plan} />);
    openAllSections(container);
    expect(container.querySelector('[data-evidence-k]')).toBeNull();
    expect(container.querySelector('[data-ss="evidence-levels"]')).not.toBeNull();
  });
});
