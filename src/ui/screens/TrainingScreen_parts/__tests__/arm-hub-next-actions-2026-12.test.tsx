/**
 * arm-hub-next-actions-2026-12.test.tsx — wave 6:
 *  - карточка «Что делать дальше» (armDiagNextActions) в хабе ARM: safety-first
 *    порядок, сводка, переход по targetTab, отсутствие утечки red-flags без согласия;
 *  - журнал плана (N-шаговые снимки) в хабе: инъекция кладёт снимок, «Откатить»
 *    возвращает сохранённый план, 1-шаговый откат (prev first) не сломан.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';

const CONSENT_KEY = 'he_arm_consent_v1';
const REDFLAGS_KEY = 'he_arm_diag_redflags';
const HISTORY_KEY = 'he_arm_plan_saved_history';

const mkPlanRaw = (n: number) =>
  JSON.stringify({
    plan: {
      pattern: { id: `p${n}`, name: `План-${n}` },
      weeks: [
        {
          week: 1,
          sessions: [
            {
              day: 1,
              sessionTag: 'TablePronation',
              exercises: [{ exerciseId: 'pronation_cable', name: 'Пронация', sets: n, muscle: 'pronators' }],
            },
          ],
        },
      ],
    },
  });

const nextCard = (): HTMLElement => document.querySelector('[data-arm="hub-next-actions"]') as HTMLElement;
const nextRows = (): Element[] => Array.from(document.querySelectorAll('[data-arm="next-action"]'));

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('ArmDiagnosticsHub: wave 6 — «что делать дальше»', () => {
  it('пустой хаб: карточка есть, честные info-действия пробелов данных, без краша', () => {
    render(<ArmDiagnosticsHub />);
    const card = nextCard();
    expect(card).not.toBeNull();
    const rows = nextRows();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(5);
    expect(document.querySelector('[data-action-id="plan-missing"]')).not.toBeNull();
    expect(document.querySelector('[data-action-id="data-missing"]')).not.toBeNull();
    expect(document.querySelector('[data-action-id="consent-missing"]')).not.toBeNull();
    // без данных нет кнопок-переходов по вкладкам (только подпись шага)
    expect(card.querySelectorAll('[data-arm="next-action-go"]').length).toBe(0);
    const summary = document.querySelector('[data-arm="hub-next-actions-summary"]');
    expect(summary).not.toBeNull();
    expect(summary!.textContent).toContain('[info]');
  });

  it('safety-first: red flags + blocked/warnings плана → стоп первым, сводка и порядок', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [
                {
                  day: 1,
                  sessionTag: 'TablePronation',
                  exercises: [{ exerciseId: 'pronation_cable', name: 'Пронация', sets: 3, muscle: 'pronators' }],
                },
              ],
            },
          ],
          validation: {
            valid: true,
            status: 'blocked',
            warnings: ['Кондиционирование сухожилий 14 > лимита 8 (внутренняя эвристика)'],
            blocked: ['Ось humerus high: side_pressure только техника'],
            errors: [],
          },
        },
      }),
    );
    render(<ArmDiagnosticsHub />);
    const card = nextCard();
    const rows = nextRows();
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.length).toBeLessThanOrEqual(5);
    // первый шаг — стоп по red-flags, с меткой и деталью
    expect(rows[0].getAttribute('data-action-id')).toBe('red-flags');
    expect(rows[0].getAttribute('data-severity')).toBe('stop');
    expect(rows[0].textContent).toContain('Стоп');
    expect(rows[0].textContent).toContain('Острая боль');
    // safety-first: stop раньше warn (порядок движка не нарушен)
    const sev = rows.map((r) => r.getAttribute('data-severity'));
    expect(sev.indexOf('stop')).toBeLessThan(sev.indexOf('warn'));
    const ids = rows.map((r) => r.getAttribute('data-action-id'));
    expect(ids.indexOf('red-flags')).toBeLessThan(ids.indexOf('humerus-warnings'));
    expect(ids.indexOf('red-flags')).toBeLessThan(ids.indexOf('tendon-warnings'));
    expect(card.textContent).toContain('Кондиционирование сухожилий');
    expect(card.textContent).toContain('Ось humerus high');
    const summary = document.querySelector('[data-arm="hub-next-actions-summary"]')!;
    expect(summary.textContent).toContain('1. [stop]');
    expect(summary.textContent).toContain('Стоп');
  });

  it('клик по действию с targetTab переключает вкладку хаба (recovery, pressure)', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [
                {
                  day: 1,
                  sessionTag: 'TablePronation',
                  exercises: [{ exerciseId: 'pronation_cable', name: 'Пронация', sets: 3, muscle: 'pronators' }],
                },
              ],
            },
          ],
          validation: {
            valid: true,
            warnings: [],
            blocked: ['Ось humerus high: side_pressure только техника'],
            errors: [],
          },
        },
      }),
    );
    render(<ArmDiagnosticsHub />);
    const activeTab = () => document.querySelector('[data-arm="hub-tabs"] [data-active="true"]')?.textContent || '';
    expect(activeTab()).toContain('Хват');

    const redGo = document.querySelector('[data-action-id="red-flags"] [data-arm="next-action-go"]') as HTMLElement;
    expect(redGo).not.toBeNull();
    expect(redGo.getAttribute('data-target-tab')).toBe('recovery');
    fireEvent.click(redGo);
    expect(activeTab()).toContain('Сухожилие');
    expect(document.querySelector('[data-arm="hub-tabpanel"]')!.textContent).toContain('Return-to-pull');

    const humerusGo = document.querySelector(
      '[data-action-id="humerus-warnings"] [data-arm="next-action-go"]',
    ) as HTMLElement;
    expect(humerusGo).not.toBeNull();
    expect(humerusGo.getAttribute('data-target-tab')).toBe('pressure');
    fireEvent.click(humerusGo);
    expect(activeTab()).toContain('Давление');
    expect(document.querySelector('[data-arm="hub-tabpanel"]')!.textContent).toContain('TOP: матчап + Table-IQ журнал');
  });

  it('без согласия red-flags из хранилища не утекают в карточку', () => {
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    render(<ArmDiagnosticsHub />);
    const card = nextCard();
    expect(card.textContent).not.toContain('Острая боль');
    expect(document.querySelector('[data-action-id="red-flags"]')).toBeNull();
    expect(document.querySelector('[data-action-id="consent-missing"]')).not.toBeNull();
    // ключ не тронут
    expect(localStorage.getItem(REDFLAGS_KEY)).toContain('pain');
  });

  it('readiness (сон из P1) и returnToLoad из inputSnapshot плана доезжают до next-actions', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_diagnostics_hub_p1', JSON.stringify({ sleepHours: '4' }));
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [
                {
                  day: 1,
                  sessionTag: 'TablePronation',
                  exercises: [{ exerciseId: 'pronation_cable', name: 'Пронация', sets: 3, muscle: 'pronators' }],
                },
              ],
            },
          ],
          inputSnapshot: {
            returnToLoad: { phase: 'isometric', allowed: true, maxLoadPct: 25, minRir: 3, maxHoldSeconds: 20 },
          },
        },
      }),
    );
    render(<ArmDiagnosticsHub />);

    const rtl = document.querySelector('[data-action-id="return-to-load-caution"]') as HTMLElement;
    expect(rtl).not.toBeNull();
    expect(rtl.getAttribute('data-severity')).toBe('warn');
    expect(rtl.textContent).toContain('изометрия');
    expect(rtl.textContent).toContain('25%');
    expect(rtl.textContent).toContain('RIR ≥ 3');

    const readiness = document.querySelector('[data-action-id="readiness-red"]') as HTMLElement;
    expect(readiness).not.toBeNull();
    expect(readiness.getAttribute('data-severity')).toBe('stop');
    expect(readiness.textContent).toContain('Сон 4');
  });

  it('hasData: без плана, но есть дневник/ACWR/readiness → data-missing нет; пусто → есть', () => {
    const renderEmpty = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="data-missing"]')).not.toBeNull();
    renderEmpty.unmount();

    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_diagnostics_hub_p1', JSON.stringify({ sleepHours: '4' }));
    const byReadiness = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="data-missing"]')).toBeNull();
    expect(document.querySelector('[data-action-id="readiness-red"]')).not.toBeNull();
    expect(document.querySelector('[data-action-id="plan-missing"]')).not.toBeNull();
    byReadiness.unmount();

    localStorage.clear();
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_diagnostics_hub_p1', JSON.stringify({ sleepHours: '4' }));
    const sessions: Array<{ date: string; sRPE: number; durationMin: number }> = [];
    for (let i = 0; i < 3; i++) sessions.push({ date: `2026-08-0${i + 1}`, sRPE: 4, durationMin: 60 });
    localStorage.setItem('he_srpe_sessions', JSON.stringify(sessions));
    const bySrpe = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="data-missing"]')).toBeNull();
    bySrpe.unmount();

    localStorage.clear();
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: '2026-08-01',
          exercises: [{ exerciseName: 'Пронация', muscleGroup: 'pronators', sets: [{ weightKg: 10, reps: 10 }] }],
        },
      ]),
    );
    const byDiary = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="data-missing"]')).toBeNull();
    byDiary.unmount();
  });

  it('readiness: боль/сон вне диапазона и sRPE > 10 игнорируются (не зелёный/не красный)', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      'he_arm_diagnostics_hub_p1',
      JSON.stringify({ painElbow: '-3', painWrist: '15', sleepHours: '99' }),
    );
    const first = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="readiness-red"]')).toBeNull();
    expect(document.querySelector('[data-action-id="readiness-yellow"]')).toBeNull();
    expect(document.querySelector('[data-action-id="pain-caution"]')).toBeNull();
    expect(document.querySelector('[data-action-id="data-missing"]')).not.toBeNull();
    first.unmount();

    localStorage.clear();
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_srpe_sessions', JSON.stringify([{ date: '2026-08-01', sRPE: 99, durationMin: 60 }]));
    const badSrpe = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="readiness-red"]')).toBeNull();
    expect(document.querySelector('[data-action-id="data-missing"]')).not.toBeNull();
    badSrpe.unmount();

    localStorage.clear();
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_srpe_sessions', JSON.stringify([{ date: '2026-08-01', sRPE: 9, durationMin: 60 }]));
    render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="readiness-red"]')).not.toBeNull();
  });

  it('returnToLoad hold (allowed=false) → стоп-действие return-to-load-hold', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [
                {
                  day: 1,
                  sessionTag: 'TablePronation',
                  exercises: [{ exerciseId: 'pronation_cable', name: 'Пронация', sets: 3, muscle: 'pronators' }],
                },
              ],
            },
          ],
          inputSnapshot: {
            returnToLoad: { phase: 'hold', allowed: false, reasons: ['острая боль'] },
          },
        },
      }),
    );
    render(<ArmDiagnosticsHub />);
    const row = document.querySelector('[data-action-id="return-to-load-hold"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.getAttribute('data-severity')).toBe('stop');
    expect(row.textContent).toContain('Стоп-нагрузка');
    expect(row.textContent).toContain('острая боль');
    expect(document.querySelector('[data-action-id="return-to-load-caution"]')).toBeNull();
  });

  it('ACWR в next-actions реактивен: дневник sRPE изменился → storage-событие пересчитывает', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="acwr-danger"]')).toBeNull();
    expect(document.querySelector('[data-action-id="acwr-caution"]')).toBeNull();

    const sessions: Array<{ date: string; sRPE: number; durationMin: number }> = [];
    const iso = (day: number) => `2026-08-${String(day).padStart(2, '0')}`;
    for (let i = 0; i < 21; i++) sessions.push({ date: iso(1 + i), sRPE: 4, durationMin: 100 });
    for (let i = 0; i < 7; i++) sessions.push({ date: iso(22 + i), sRPE: 5, durationMin: 200 });
    localStorage.setItem('he_srpe_sessions', JSON.stringify(sessions));

    fireEvent(window, new Event('storage'));
    await waitFor(() => expect(document.querySelector('[data-action-id="acwr-danger"]')).not.toBeNull());
    const row = document.querySelector('[data-action-id="acwr-danger"]') as HTMLElement;
    expect(row.getAttribute('data-severity')).toBe('warn');
    expect(row.textContent).toContain('ACWR 2.5 — зона «опасно»');
  });
});

describe('ArmDiagnosticsHub: wave 6 — журнал плана', () => {
  it('карточка журнала рендерит снимки (новые сверху), «Откатить» у 3 новейших, откат обновляет план', () => {
    const raws = [1, 2, 3, 4].map(mkPlanRaw);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(raws));
    localStorage.setItem('he_arm_plan_saved', mkPlanRaw(5));
    render(<ArmDiagnosticsHub />);
    const block = document.querySelector('[data-arm="plan-history"]')!;
    expect(block).not.toBeNull();
    const entries = Array.from(block.querySelectorAll('[data-arm="plan-history-entry"]'));
    expect(entries.length).toBe(4);
    expect(entries[0].textContent).toContain('Снимок 4');
    expect(entries[0].textContent).toContain('План-4');
    // кнопка «Откатить» только у 3 новейших
    expect(block.querySelectorAll('[data-arm="plan-history-rollback"]').length).toBe(3);
    expect(entries[3].querySelector('[data-arm="plan-history-rollback"]')).toBeNull();

    const fired = vi.fn();
    window.addEventListener('he-arm-plan-saved', fired);
    try {
      fireEvent.click(entries[0].querySelector('[data-arm="plan-history-rollback"]')!);
      expect(localStorage.getItem('he_arm_plan_saved')).toBe(raws[3]);
      expect(localStorage.getItem('he_arm_last_plan')).toBe(raws[3]);
      expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')).toEqual(raws.slice(0, 3));
      expect(fired).toHaveBeenCalled();
      expect(document.body.textContent).toContain('План восстановлен из журнала (снимок 4)');
      expect(document.querySelectorAll('[data-arm="plan-history-entry"]').length).toBe(3);
    } finally {
      window.removeEventListener('he-arm-plan-saved', fired);
    }
  });

  it('инъекция коррекций кладёт снимок плана в журнал; «Откатить» возвращает исходный план', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_diagnostics_hub_v4', JSON.stringify({ weakPoints: ['pron_open'] }));
    const rawOrig = JSON.stringify({
      plan: {
        level: 'intermediate',
        weeks: [
          {
            week: 1,
            sessions: [{ day: 1, sessionTag: 'TablePronation', character: 'тяж', exercises: [] }],
          },
        ],
      },
    });
    localStorage.setItem('he_arm_plan_saved', rawOrig);
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByText(/Вставить коррекции в план/));
    const savedAfter = localStorage.getItem('he_arm_plan_saved') || '';
    expect(savedAfter).not.toBe(rawOrig);
    const savedJson = JSON.parse(savedAfter);
    expect(savedJson.plan.weeks[0].sessions[0].exercises.length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')).toEqual([rawOrig]);

    const block = document.querySelector('[data-arm="plan-history"]')!;
    const entries = block.querySelectorAll('[data-arm="plan-history-entry"]');
    expect(entries.length).toBe(1);
    expect(entries[0].textContent).toContain('Снимок 1');
    const rollback = block.querySelector('[data-arm="plan-history-rollback"]') as HTMLElement;
    expect(rollback).not.toBeNull();
    fireEvent.click(rollback);
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawOrig);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(rawOrig);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')).toEqual([]);
    expect(document.body.textContent).toContain('План восстановлен из журнала (снимок 1)');
  });

  it('инъекция без согласия: health-данные не пишутся в план, честное сообщение', () => {
    const rawOrig = mkPlanRaw(1);
    localStorage.setItem('he_arm_plan_saved', rawOrig);
    localStorage.setItem('he_arm_last_plan', rawOrig);
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    fireEvent.click(screen.getAllByText(/Pron откр/).find((el) => el.tagName === 'BUTTON')!);
    fireEvent.click(screen.getByText(/Вставить коррекции в план/));
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawOrig);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(rawOrig);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(localStorage.getItem('he_arm_plan_saved_prev')).toBeNull();
    expect(document.body.textContent).toContain('Инъекция использует health-данные — включите согласие ARM');
  });

  it('инъекция при отозванном внешнем marker: блок и без записи', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_diagnostics_hub_v4', JSON.stringify({ weakPoints: ['pron_open'] }));
    const rawOrig = mkPlanRaw(1);
    localStorage.setItem('he_arm_plan_saved', rawOrig);
    localStorage.setItem('he_arm_last_plan', rawOrig);
    render(<ArmDiagnosticsHub />);
    localStorage.setItem(CONSENT_KEY, '0');
    fireEvent.click(screen.getByText(/Вставить коррекции в план/));
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawOrig);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(rawOrig);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(localStorage.getItem('he_arm_plan_saved_prev')).toBeNull();
    expect(document.body.textContent).toContain('Инъекция использует health-данные — включите согласие ARM');
  });

  it('инъекция: скип по травме/мобильности входит в счётчик «Не вставлено»', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_diagnostics_hub_v4', JSON.stringify({ weakPoints: ['pron_open'] }));
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          level: 'intermediate',
          inputSnapshot: { injuries: [{ muscle: 'pronators', exclude: true }] },
          weeks: [
            {
              week: 1,
              sessions: [{ day: 1, sessionTag: 'TablePronation', character: 'тяж', exercises: [] }],
            },
          ],
        },
      }),
    );
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByText(/Вставить коррекции в план/));
    const text = document.body.textContent || '';
    expect(text).toMatch(/Не вставлено \(скипов: 1/);
    expect(text).toContain('травма-мобильность');
  });

  it('1-шаговый откат: сбой записи в хранилище — честный тост, план и prev не тронуты', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const rawPrev = mkPlanRaw(1);
    const rawCur = mkPlanRaw(2);
    localStorage.setItem('he_arm_plan_saved', rawCur);
    localStorage.setItem('he_arm_last_plan', rawCur);
    localStorage.setItem('he_arm_plan_saved_prev', rawPrev);
    render(<ArmDiagnosticsHub />);
    const realSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'he_arm_plan_saved') throw new Error('QuotaExceededError');
      return realSet(k, v);
    });
    try {
      const btn = document.querySelector('[data-arm="hub-rollback"]') as HTMLElement;
      expect(btn).not.toBeNull();
      fireEvent.click(btn);
    } finally {
      spy.mockRestore();
    }
    const text = document.body.textContent || '';
    expect(text).toContain('Не удалось записать план');
    expect(text).not.toContain('План восстановлен до инъекции');
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawCur);
    expect(localStorage.getItem('he_arm_plan_saved_prev')).toBe(rawPrev);
  });

  it('1-шаговый откат (prev first) работает и сохраняет текущий план снимком в журнал', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const rawPrev = mkPlanRaw(1);
    const rawCur = mkPlanRaw(2);
    localStorage.setItem('he_arm_plan_saved', rawCur);
    localStorage.setItem('he_arm_last_plan', rawCur);
    localStorage.setItem('he_arm_plan_saved_prev', rawPrev);
    render(<ArmDiagnosticsHub />);
    const btn = document.querySelector('[data-arm="hub-rollback"]') as HTMLElement;
    expect(btn).not.toBeNull();
    fireEvent.click(btn);
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawPrev);
    expect(localStorage.getItem('he_arm_plan_saved_prev')).toBeNull();
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')).toEqual([rawCur]);
    expect(document.body.textContent).toContain('План восстановлен до инъекции');
  });

  it('1-шаговый откат: сбой записи he_arm_last_plan — честный тост, saved откатан, prev/журнал не тронуты', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const rawPrev = mkPlanRaw(1);
    const rawCur = mkPlanRaw(2);
    localStorage.setItem('he_arm_plan_saved', rawCur);
    localStorage.setItem('he_arm_last_plan', rawCur);
    localStorage.setItem('he_arm_plan_saved_prev', rawPrev);
    render(<ArmDiagnosticsHub />);
    const realSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'he_arm_last_plan') throw new Error('QuotaExceededError');
      return realSet(k, v);
    });
    try {
      const btn = document.querySelector('[data-arm="hub-rollback"]') as HTMLElement;
      expect(btn).not.toBeNull();
      fireEvent.click(btn);
    } finally {
      spy.mockRestore();
    }
    const text = document.body.textContent || '';
    expect(text).toContain('Не удалось записать план (хранилище недоступно/переполнено)');
    expect(text).not.toContain('План восстановлен до инъекции');
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawCur);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(rawCur);
    expect(localStorage.getItem('he_arm_plan_saved_prev')).toBe(rawPrev);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(document.querySelector('[data-arm="hub-rollback"]')).not.toBeNull();
  });

  it('инъекция: сбой записи плана (saved/last_plan) — честный тост, без истории/prev и без «вставлено»', () => {
    const rawOrig = JSON.stringify({
      plan: {
        level: 'intermediate',
        weeks: [{ week: 1, sessions: [{ day: 1, sessionTag: 'TablePronation', character: 'тяж', exercises: [] }] }],
      },
    });
    for (const failKey of ['he_arm_plan_saved', 'he_arm_last_plan']) {
      localStorage.clear();
      localStorage.setItem(CONSENT_KEY, '1');
      localStorage.setItem('he_arm_diagnostics_hub_v4', JSON.stringify({ weakPoints: ['pron_open'] }));
      localStorage.setItem('he_arm_plan_saved', rawOrig);
      localStorage.setItem('he_arm_last_plan', rawOrig);
      const { unmount } = render(<ArmDiagnosticsHub />);
      const realSet = localStorage.setItem.bind(localStorage);
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k === failKey) throw new Error('QuotaExceededError');
        return realSet(k, v);
      });
      try {
        fireEvent.click(screen.getByText(/Вставить коррекции в план/));
      } finally {
        spy.mockRestore();
      }
      const text = document.body.textContent || '';
      expect(text).toContain('Не удалось записать план');
      expect(text).not.toContain('Вставлено коррекций');
      expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawOrig);
      expect(localStorage.getItem('he_arm_last_plan')).toBe(rawOrig);
      expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
      expect(localStorage.getItem('he_arm_plan_saved_prev')).toBeNull();
      unmount();
    }
  });

  it('откат из журнала: сбой записи в хранилище — честный тост, план/журнал не тронуты', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const rawSnap = mkPlanRaw(1);
    const rawCur = mkPlanRaw(2);
    localStorage.setItem(HISTORY_KEY, JSON.stringify([rawSnap]));
    localStorage.setItem('he_arm_plan_saved', rawCur);
    localStorage.setItem('he_arm_last_plan', rawCur);
    render(<ArmDiagnosticsHub />);
    const realSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'he_arm_plan_saved') throw new Error('QuotaExceededError');
      return realSet(k, v);
    });
    try {
      const btn = document.querySelector('[data-arm="plan-history-rollback"]') as HTMLElement;
      expect(btn).not.toBeNull();
      fireEvent.click(btn);
    } finally {
      spy.mockRestore();
    }
    const text = document.body.textContent || '';
    expect(text).toContain('Не удалось восстановить снимок плана');
    expect(text).not.toContain('План восстановлен из журнала');
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(rawCur);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(rawCur);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')).toEqual([rawSnap]);
  });
});
