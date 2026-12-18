/**
 * ss-wave15-cards.test.tsx — волна 15 (WS-U3): UI-карточки ТА/стронга.
 *  - adherence по лифтам/неделям из отчёта движка (без NaN/ложного 0);
 *  - русские подписи enum (sessionTag/phase) вместо сырых значений;
 *  - lazyBody у свёрнутых тяжёлых карточек (тело не монтируется до клика);
 *  - TaAuditCards: inline-подтверждение очистки дневника, честный mock без 3/3;
 *  - SmEventPlanCard: пометка демо-ПМ (data-demo-pm / «(демо-ПМ)»);
 *  - StrengthExportActions: компактная Telegram-кнопка в сетке.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import { StrengthPlanIntensityCard } from '../StrengthPlanIntensityCard';
import { TaAuditCards } from '../TaAuditCards';
import { StrengthTechniqueCard } from '../StrengthTechniqueCard';
import { StrengthTrendsCard } from '../StrengthTrendsCard';
import { StrengthPelvicFloorCard } from '../StrengthPelvicFloorCard';
import { StrengthRemindersCard } from '../StrengthRemindersCard';
import { StrengthExportActions } from '../StrengthExportActions';
import { SmEventPlanCard } from '../SmEventPlanCard';
import { SESSION_TAG_RU } from '../StrengthUI';

const ATTEMPT_LOG_KEY = 'he_ss_attempt_log_v1';

function textOf(el: Element | null | undefined): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function openSection(container: HTMLElement, title: string | RegExp): HTMLButtonElement {
  const re = typeof title === 'string' ? new RegExp(title) : title;
  const head = Array.from(container.querySelectorAll<HTMLButtonElement>('button.ss-sec-head')).find((h) =>
    re.test(h.textContent || ''),
  );
  if (!head) throw new Error(`Секция не найдена: ${String(title)}`);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
  return head;
}

function logProgressPlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'plan-w15',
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
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '3',
                workSets: [
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 2 },
    ...over,
  } as any;
}

function logRow(over: Record<string, any> = {}) {
  return {
    id: 'l1',
    planId: 'plan-w15',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: Date.now() - 86400000,
    ...over,
  } as any;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthLogProgressCard: adherence по лифтам и неделям (волна 15)', () => {
  it('блок log-progress-adherence: план/факт/тоннаж/adherence из отчёта движка', () => {
    const plan = logProgressPlan();
    const logs = [
      logRow({ id: 'a', setIndex: 0 }),
      logRow({ id: 'b', setIndex: 1, actualWeightKg: 85, actualReps: 2, made: false }),
    ];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const block = container.querySelector('[data-ss="log-progress-adherence"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const rows = Array.from(block!.querySelectorAll<HTMLElement>('[data-ss="log-progress-adherence-row"]'));
    expect(rows).toHaveLength(1);
    expect(rows[0].getAttribute('data-ex')).toBe('snatch');
    const text = textOf(rows[0]);
    expect(text).toContain('Рывок');
    // План: 2 сета × 80×3 = 480 кг; факт: 80×3 + 85×2 = 410 кг; adherence 2/2 = 100%.
    expect(text).toContain('план 2 сетов / 480 кг · факт 2 сетов / 410 кг · adherence 100%');
    expect(rows[0].getAttribute('data-adherence')).toBe('100');
  });

  it('лифт без плана: planned/adherence «—», без NaN и ложного 0%', () => {
    const plan = logProgressPlan();
    const logs = [
      logRow({
        id: 'cj',
        exerciseId: 'clean_and_jerk',
        exerciseName: 'Толчок',
        actualWeightKg: 100,
        actualReps: 2,
      }),
    ];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const row = container.querySelector(
      '[data-ss="log-progress-adherence-row"][data-ex="clean_and_jerk"]',
    ) as HTMLElement | null;
    expect(row).toBeTruthy();
    const text = textOf(row);
    expect(text).toContain('план — сетов / — кг');
    expect(text).toContain('факт 1 сетов / 200 кг');
    expect(text).toContain('adherence —');
    expect(text).not.toMatch(/NaN/);
    expect(text).not.toContain('adherence 0%');
    expect(row!.getAttribute('data-adherence')).toBeNull();
    // Неделя без плана в byWeek: компактно «план — / факт 1 · adherence —».
    const weekSpan = container.querySelector('[data-ss="log-progress-lift-week"]') as HTMLElement | null;
    expect(textOf(weekSpan)).toContain('план — / факт 1 · adherence —');
  });

  it('byWeek с планом: компактная строка «план N / факт K · adherence P%»', () => {
    const plan = logProgressPlan();
    const logs = [logRow({ id: 'a' })];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const weekSpan = container.querySelector('[data-ss="log-progress-lift-week"]') as HTMLElement | null;
    expect(textOf(weekSpan)).toBe('нед 1 — 88 кг · план 2 / факт 1 · adherence 50%');
  });

  it('пустой журнал: блока adherence нет', () => {
    const { container } = render(<StrengthLogProgressCard plan={logProgressPlan()} logs={[]} defaultOpen />);
    expect(container.querySelector('[data-ss="log-progress-adherence"]')).toBeNull();
  });
});

describe('Русские подписи enum вместо сырых значений (волна 15)', () => {
  it('LogProgressCard: sessionTag маппится в русские подписи (snatch_day/cond_day/mock_meet)', () => {
    const plan = logProgressPlan();
    const logs = [
      logRow({ id: 's1', week: 1, day: 1, sessionTag: 'snatch_day' }),
      logRow({ id: 's2', week: 1, day: 2, sessionTag: 'cond_day' }),
      logRow({ id: 's3', week: 1, day: 3, sessionTag: 'mock_meet' }),
    ];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const text = container.textContent || '';
    expect(text).toContain('Рывок');
    expect(text).toContain(SESSION_TAG_RU.cond_day ?? 'Кондиция');
    expect(text).toContain(SESSION_TAG_RU.mock_meet ?? 'Mock-старт');
    expect(text).not.toContain('snatch_day');
    expect(text).not.toContain('cond_day');
    expect(text).not.toContain('mock_meet');
  });

  it('StrengthPlanIntensityCard: phase через PHASE_RU (Накопление/Разгрузка), без сырых accumulation/deload', () => {
    const plan: StrengthSportPlan = {
      id: 'ui-plan-intensity-w15',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      patternId: 'test-pattern',
      workMax: {},
      rationale: [],
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  sets: 2,
                  reps: '3',
                  workSets: [
                    { weight: 80, reps: 3, pct: 80 },
                    { weight: 85, reps: 2, pct: 85 },
                  ],
                },
              ],
            },
          ],
        },
        {
          week: 2,
          phase: 'deload',
          deload: true,
          sessions: [
            {
              day: 1,
              week: 2,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  sets: 1,
                  reps: '3',
                  workSets: [{ weight: 60, reps: 3, pct: 60 }],
                },
              ],
            },
          ],
        },
      ],
    } as any;
    const { container } = render(<StrengthPlanIntensityCard plan={plan} defaultOpen />);
    const weeks = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="plan-intensity-week"]'));
    expect(weeks).toHaveLength(2);
    expect(textOf(weeks[0])).toContain('Накопление');
    expect(textOf(weeks[1])).toContain('Разгрузка');
    expect(container.textContent || '').not.toMatch(/accumulation|deload/);
  });

  it('TaAuditCards INOL: phase маппится в русскую подпись, без сырого accumulation', () => {
    const plan: any = {
      inputSnapshot: { sex: 'male', bodyweight: 85 },
      workMax: {},
      weeksData: [],
      ratioWarnings: [],
      validation: { ok: true, warnings: [], errors: [] },
      inolAudit: {
        weeks: [
          { week: 1, phase: 'accumulation', compInol: 1.2, status: 'ok', target: [0.8, 1.5] },
          { week: 2, phase: 'intensification', compInol: 2.1, status: 'high', target: null },
        ],
        note: 'эвристика INOL, не медицинская норма',
      },
    };
    const { container } = render(<TaAuditCards plan={plan} />);
    fireEvent.click(screen.getByRole('button', { name: /INOL/ }));
    const text = container.textContent || '';
    expect(text).toContain('Накопление');
    expect(text).toContain('Интенсификация');
    expect(text).not.toContain('accumulation');
    expect(text).not.toContain('intensification');
  });
});

describe('lazyBody свёрнутых тяжёлых карточек (волна 15)', () => {
  it('StrengthTechniqueCard: тело не в DOM до раскрытия, после клика — есть', () => {
    const { container } = render(<StrengthTechniqueCard exerciseId="back_squat" />);
    expect(container.querySelector('.ss-sec-body')).toBeNull();
    fireEvent.click(container.querySelector('button.ss-sec-head')!);
    expect(container.querySelector('.ss-sec-body')).toBeTruthy();
    expect(container.querySelector('[data-ss="technique-steps"]')).toBeTruthy();
  });

  it('StrengthTrendsCard: тело не в DOM до раскрытия, после клика — есть', () => {
    const { container } = render(<StrengthTrendsCard plan={null} />);
    expect(container.querySelector('.ss-sec-body')).toBeNull();
    fireEvent.click(container.querySelector('button.ss-sec-head')!);
    expect(container.querySelector('.ss-sec-body')).toBeTruthy();
    expect(container.querySelector('[data-trends-sleep]')).toBeTruthy();
  });

  it('StrengthPelvicFloorCard: тело не в DOM до раскрытия, после клика — есть', () => {
    const { container } = render(<StrengthPelvicFloorCard />);
    expect(container.querySelector('.ss-sec-body')).toBeNull();
    fireEvent.click(container.querySelector('button.ss-sec-head')!);
    expect(container.querySelector('.ss-sec-body')).toBeTruthy();
    expect(container.querySelector('[data-pelvic-level="2"]')).toBeTruthy();
  });

  it('StrengthRemindersCard: тело не в DOM до раскрытия, после клика — есть', () => {
    const { container } = render(<StrengthRemindersCard plan={null} />);
    expect(container.querySelector('.ss-sec-body')).toBeNull();
    fireEvent.click(container.querySelector('button.ss-sec-head')!);
    expect(container.querySelector('.ss-sec-body')).toBeTruthy();
    expect(container.querySelector('[data-reminders-empty]')).toBeTruthy();
  });
});

function auditPlan(over: Record<string, any> = {}): any {
  return {
    inputSnapshot: { sex: 'male', bodyweight: 85 },
    workMax: {},
    weeksData: [],
    ratioWarnings: [],
    validation: { ok: true, warnings: [], errors: [] },
    ...over,
  };
}

describe('TaAuditCards: честность дневника попыток (волна 15)', () => {
  it('«очистить» требует inline-подтверждения: первый клик не чистит, второй (Очистить) — чистит', () => {
    localStorage.setItem(ATTEMPT_LOG_KEY, JSON.stringify([{ date: '2026-12-01', snatchMade: 1, cleanJerkMade: 1 }]));
    const confirmSpy = vi.spyOn(window, 'confirm');
    const { container } = render(<TaAuditCards plan={auditPlan()} />);
    openSection(container, 'Дневник попыток');

    fireEvent.click(screen.getByRole('button', { name: 'очистить' }));
    expect(confirmSpy).not.toHaveBeenCalled();
    // Первый клик — только вопрос, данные на месте.
    expect(JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]')).toHaveLength(1);
    const confirmBox = container.querySelector('[data-ss="attempts-clear-confirm"]') as HTMLElement | null;
    expect(confirmBox).toBeTruthy();
    expect(textOf(confirmBox)).toContain('Точно очистить?');
    const yes = screen.getByRole('button', { name: 'Очистить' }) as HTMLButtonElement;
    const no = screen.getByRole('button', { name: 'Отмена' }) as HTMLButtonElement;
    for (const b of [yes, no]) {
      expect(b.getAttribute('type')).toBe('button');
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(confirmBox!.querySelector('[role="status"][aria-live="polite"]')).toBeTruthy();

    fireEvent.click(no);
    expect(container.querySelector('[data-ss="attempts-clear-confirm"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'очистить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    expect(container.querySelector('[data-ss="attempts-clear-confirm"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]')).toHaveLength(0);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('«взять из mock» не выдумывает 3/3: переключатели пустые, подсказка про ручную отметку', () => {
    const plan = auditPlan({
      mockMeet: {
        strategy: 'balanced',
        snatch: [92, 97, 102],
        cleanJerk: [115, 121, 127],
        total: 229,
        warnings: [],
        note: 'Mock-старт: 3+3 попытки',
      },
    });
    const { container } = render(<TaAuditCards plan={plan} />);
    openSection(container, 'Дневник попыток');
    fireEvent.click(screen.getByRole('button', { name: 'взять из mock' }));

    const chips = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[aria-label^="Рывок "], button[aria-label^="Толчок "]'),
    ).filter((b) => /\d-я$/.test(b.getAttribute('aria-label') || ''));
    expect(chips.length).toBe(6);
    for (const chip of chips) {
      expect(chip.getAttribute('aria-pressed'), chip.getAttribute('aria-label') || '').toBe('false');
    }
    const hint = container.querySelector('[data-attempts-mock-hint]') as HTMLElement | null;
    expect(hint).toBeTruthy();
    expect(textOf(hint)).toMatch(/вручную/);
    expect(textOf(hint)).toMatch(/mock/i);

    // Если сразу добавить старт — 0/3, а не подставленные 3/3.
    fireEvent.click(screen.getByRole('button', { name: '+ старт' }));
    const saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].snatchMade).toBe(0);
    expect(saved[0].cleanJerkMade).toBe(0);
  });

  it('клик по счёту дня циклит 0→1→2→3 и обновляет попыточные made-флаги', () => {
    localStorage.setItem(ATTEMPT_LOG_KEY, JSON.stringify([{ date: '2026-12-01', snatchMade: 1, cleanJerkMade: 1 }]));
    const { container } = render(<TaAuditCards plan={auditPlan()} />);
    openSection(container, 'Дневник попыток');
    const btn = container.querySelector('button[aria-label="Рывок 2026-12-01"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('title') || '').toContain('0→1→2→3');
    fireEvent.click(btn);
    let saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved[0].snatchMade).toBe(2);
    expect(saved[0].snatchWins).toEqual([1, 1, 0]);
    fireEvent.click(btn);
    saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved[0].snatchMade).toBe(3);
    expect(saved[0].snatchWins).toEqual([1, 1, 1]);
    fireEvent.click(btn);
    saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved[0].snatchMade).toBe(0);
    expect(saved[0].snatchWins).toEqual([0, 0, 0]);
  });
});

describe('SmEventPlanCard: демо-ПМ помечен (волна 15)', () => {
  function smPlan(): StrengthSportPlan {
    return {
      id: 'sm-event-plan-w15',
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      patternId: 'test',
      weeksData: [],
      workMax: { deadlift: 260 },
      rationale: [],
      inputSnapshot: {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 4,
        workMax: { deadlift: 260 },
        contestStrategy: 'balanced',
        contest: {
          name: 'Тестовый старт',
          events: [
            { id: 'log_press', format: 'max', weight: 110 },
            { id: 'yoke_walk', format: 'medley_distance', weight: 300, distanceM: 20, timeCapS: 60 },
          ],
        },
      },
    } as any;
  }

  it('событие с placeholder-фолбэком: data-demo-pm="1", «(демо-ПМ)» и title; реальный ПМ — как раньше', () => {
    const { container } = render(<SmEventPlanCard plan={smPlan()} />);
    openSection(container, 'Попытки стронг');

    const demoSpans = Array.from(container.querySelectorAll<HTMLElement>('[data-demo-pm="1"]'));
    expect(demoSpans).toHaveLength(1);
    const demo = demoSpans[0];
    // log_press без своего ПМ → placeholder 60 (fallbackKey logPress).
    expect(textOf(demo)).toBe('ПМ 60 кг (демо-ПМ)');
    expect(demo.getAttribute('title') || '').toContain('демо-ПМ basePmFor');
    expect(demo.getAttribute('title') || '').toContain('logPress');

    const spans = Array.from(container.querySelectorAll<HTMLElement>('span'));
    const real = spans.find((s) => textOf(s) === 'ПМ 260 кг');
    expect(real).toBeTruthy();
    expect(real!.getAttribute('data-demo-pm')).toBeNull();
    expect(real!.getAttribute('title')).toBeNull();
  });
});

describe('StrengthExportActions: компактная Telegram-кнопка для мобильной сетки (волна 15)', () => {
  it('«✈ Telegram»: переносимый текст, minWidth 0, тап ≥44px, aria-label сохранён', () => {
    const { container } = render(<StrengthExportActions plan={{ id: 'p-exp' } as any} />);
    const tg = container.querySelector('[data-ss="export-telegram"]') as HTMLButtonElement | null;
    expect(tg).toBeTruthy();
    expect(tg!.getAttribute('type')).toBe('button');
    expect(tg!.getAttribute('aria-label')).toBe('✈ Поделиться в Telegram');
    expect(textOf(tg)).toBe('✈ Telegram');
    expect(parseFloat(tg!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(tg!.style.minWidth || '0')).toBe(0);
    expect(['0', '0px']).toContain(tg!.style.minWidth);
    expect(tg!.style.whiteSpace).toBe('normal');
    // Доступное имя по-прежнему «Поделиться в Telegram» (тесты и скринридеры).
    expect(screen.getByRole('button', { name: /Поделиться в Telegram/ })).toBe(tg);
  });
});
