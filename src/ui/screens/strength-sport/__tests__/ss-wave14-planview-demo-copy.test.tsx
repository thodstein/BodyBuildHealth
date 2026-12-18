/**
 * ss-wave14-planview-demo-copy.test.tsx — волна 14 (ТА/стронг UI):
 *  - StrengthSportPlanView: баннер происхождения ПМ [data-ss="demo-workmax-banner"] для
 *    плана на засеянных демо-ПМ (фильтр по режиму; userWorkMaxKeys покрывает seed-ключи →
 *    баннера нет; placeholder-баннер не дублируется, ключи не повторяются);
 *  - StrengthLogProgressCard: «Копировать аналитику» (formatSessionAnalyticsText);
 *  - StrengthMethodologyGuideCard: «Копировать гайд целиком» (methodologyGuideAsText);
 *  - StrengthSmCuePackCard: «Копировать кондицию» (smCuePackConditioningAsText),
 *    при condPack == null — честный отказ, не ложное «Скопировано».
 * Копирование проверяется через мок copyText.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import { StrengthMethodologyGuideCard } from '../StrengthMethodologyGuideCard';
import { StrengthSmCuePackCard } from '../StrengthSmCuePackCard';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  formatSessionAnalyticsText,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { methodologyGuideAsText } from '../../../../engines/strength-sport/strength-sport-methodology-guide.engine';
import {
  SM_CUE_PACK_CONDITIONING,
  smCuePackConditioningAsText,
} from '../../../../engines/strength-sport/strength-sport-sm-cue-pack.engine';
import { SS_DEMO_WORKMAX_SEEDS } from '../strength-sport-wizard-nav';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const copyTextMock = vi.hoisted(() => vi.fn());
vi.mock('../clipboard', () => ({ copyText: copyTextMock }));

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  localStorage.clear();
  copyTextMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

type SSMode = 'weightlifting' | 'strongman' | 'hybrid';

function buildDemoPlan(mode: SSMode = 'weightlifting', over: Record<string, unknown> = {}): any {
  return buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...SS_DEMO_WORKMAX_SEEDS },
    userWorkMaxKeys: [],
    ...over,
  } as any) as any;
}

function renderView(plan: any) {
  return render(
    <StrengthSportPlanView
      plan={plan}
      mode={plan.mode}
      modeColor="#00e68a"
      days={3}
      bodyweight={82}
      sex="male"
      outside={null}
      outsideMetrics={null}
      expandedWeek={0}
      onToggleWeek={vi.fn()}
      onUpdateEx={vi.fn()}
      onUpdateSet={vi.fn()}
      onMoveEx={vi.fn()}
      onMedleyChange={vi.fn()}
      annual={null}
      onAnnualChange={vi.fn()}
      annualCycleSel={null}
      onAnnualCycleSel={vi.fn()}
      rankedCycles={[]}
      msg=""
      setMsg={vi.fn()}
      seasonGppWeeks={4}
      setSeasonGppWeeks={vi.fn()}
      seasonTransWeeks={2}
      setSeasonTransWeeks={vi.fn()}
      onExportProgram={vi.fn()}
      onBuildSeason={vi.fn()}
      onBuildAnnualFromCycles={vi.fn()}
    />,
  );
}

function planFixture(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-w14-ui',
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

function logRow(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l-w14',
    planId: 'p-w14-ui',
    date: '2026-12-15',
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
    ts: Date.now() - 60_000,
    ...over,
  } as any;
}

describe('Волна 14: PlanView — баннер происхождения демо-ПМ', () => {
  it('weightlifting на seed-ПМ (userWorkMaxKeys: []) → demo-workmax-banner с WL-ключами, без strongman-ключей', () => {
    const plan = buildDemoPlan('weightlifting');
    expect(plan.inputSnapshot?.userWorkMaxKeys).toEqual([]);
    const { container } = renderView(plan);
    const banner = container.querySelector('[data-ss="demo-workmax-banner"]') as HTMLElement | null;
    expect(banner).toBeTruthy();
    const txt = textOf(banner);
    for (const k of ['backSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress']) {
      expect(txt, k).toContain(k);
    }
    expect(txt).toContain('демо-набором');
    expect(txt).toContain('веса плана неперсональные');
    expect(txt).not.toContain('yokeWalk');
    expect(txt).not.toContain('farmersWalk');
    expect(txt).not.toContain('atlasStone');
    expect(txt).not.toContain('frontSquat');
    // Неблокирующий: план остаётся на экране.
    expect(textOf(container)).toContain('Сводка плана');
  });

  it('strongman: только strongman-ключи (ивенты + backSquat/deadlift), без ТА-ключей', () => {
    const plan = buildDemoPlan('strongman');
    const { container } = renderView(plan);
    const banner = container.querySelector('[data-ss="demo-workmax-banner"]') as HTMLElement | null;
    expect(banner).toBeTruthy();
    const txt = textOf(banner);
    for (const k of ['backSquat', 'deadlift', 'yokeWalk', 'farmersWalk', 'atlasStone']) {
      expect(txt, k).toContain(k);
    }
    expect(txt).not.toContain('snatch');
    expect(txt).not.toContain('cleanJerk');
    expect(txt).not.toContain('overheadPress');
  });

  it('hybrid: объединение релевантных WL- и strongman-ключей', () => {
    const plan = buildDemoPlan('hybrid');
    const { container } = renderView(plan);
    const banner = container.querySelector('[data-ss="demo-workmax-banner"]') as HTMLElement | null;
    expect(banner).toBeTruthy();
    const txt = textOf(banner);
    for (const k of [
      'backSquat',
      'deadlift',
      'snatch',
      'cleanJerk',
      'overheadPress',
      'yokeWalk',
      'farmersWalk',
      'atlasStone',
    ]) {
      expect(txt, k).toContain(k);
    }
  });

  it('userWorkMaxKeys покрывает все seed-ключи → баннера нет (все режимы)', () => {
    for (const mode of ['weightlifting', 'strongman', 'hybrid'] as const) {
      const plan = buildDemoPlan(mode, { userWorkMaxKeys: Object.keys(SS_DEMO_WORKMAX_SEEDS) });
      const { container, unmount } = renderView(plan);
      expect(container.querySelector('[data-ss="demo-workmax-banner"]'), mode).toBeNull();
      unmount();
    }
  });

  it('частичные userWorkMaxKeys: пользовательский ключ не попадает в баннер, остальные демо — попадают', () => {
    const plan = buildDemoPlan('weightlifting', { userWorkMaxKeys: ['snatch'] });
    const { container } = renderView(plan);
    const banner = container.querySelector('[data-ss="demo-workmax-banner"]') as HTMLElement | null;
    expect(banner).toBeTruthy();
    const txt = textOf(banner);
    expect(txt).toContain('backSquat');
    expect(txt).not.toContain('snatch');
  });

  it('старый план без inputSnapshot → fallback на plan.workMax (seed-совпадения считаются демо)', () => {
    const plan = buildDemoPlan('weightlifting');
    delete plan.inputSnapshot;
    const { container } = renderView(plan);
    const banner = container.querySelector('[data-ss="demo-workmax-banner"]') as HTMLElement | null;
    expect(banner).toBeTruthy();
    expect(textOf(banner)).toContain('snatch');
    expect(textOf(banner)).toContain('backSquat');
  });

  it('placeholder-баннер и demo-workmax-banner не дублируют ключ (snatch без ПМ — только placeholder)', () => {
    const plan = buildDemoPlan('weightlifting');
    delete plan.workMax.snatch;
    if (plan.inputSnapshot?.workMax) delete plan.inputSnapshot.workMax.snatch;
    const { container } = renderView(plan);
    const placeholder = container.querySelector('[data-ss="demo-banner"]') as HTMLElement | null;
    const demo = container.querySelector('[data-ss="demo-workmax-banner"]') as HTMLElement | null;
    expect(placeholder).toBeTruthy();
    expect(textOf(placeholder)).toContain('snatch');
    expect(demo).toBeTruthy();
    const demoTxt = textOf(demo);
    expect(demoTxt).toContain('backSquat');
    expect(demoTxt).not.toContain('snatch');
  });
});

describe('Волна 14: копирование аналитики журнала, гайда методики и кондиции', () => {
  it('StrengthLogProgressCard: «Копировать аналитику» копирует formatSessionAnalyticsText, статус с label', async () => {
    const plan = planFixture();
    const logs = [logRow()];
    copyTextMock.mockResolvedValueOnce(true);
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const btn = container.querySelector('[data-ss="log-progress-copy-analytics"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute('type')).toBe('button');
    expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(btn)).toContain('Копировать аналитику');
    expect(container.querySelector('[data-ss="log-progress-copy-status"]')).toBeNull();

    fireEvent.click(btn!);
    await waitFor(() => {
      const st = container.querySelector('[data-ss="log-progress-copy-status"]');
      expect(st?.getAttribute('data-copy-ok')).toBe('ok');
    });
    const status = container.querySelector('[data-ss="log-progress-copy-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(textOf(status)).toBe('Скопировано: аналитика сессий');
    expect(container.querySelectorAll('[data-ss="log-progress-copy-status"]')).toHaveLength(1);
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    expect(copyTextMock.mock.calls[0][0]).toBe(formatSessionAnalyticsText(plan, logs));

    // Старая кнопка отчёта сохраняет свой текст статуса и не дублирует live-region.
    copyTextMock.mockResolvedValueOnce(true);
    fireEvent.click(container.querySelector('[data-ss="log-progress-copy"]') as HTMLButtonElement);
    await waitFor(() => {
      expect(textOf(container.querySelector('[data-ss="log-progress-copy-status"]'))).toBe(
        'Скопировано: отчёт прогресса',
      );
    });
    expect(container.querySelectorAll('[data-ss="log-progress-copy-status"]')).toHaveLength(1);
    expect(String(copyTextMock.mock.calls[1][0])).toContain('Прогресс по журналу');

    // Отказ буфера — честный fail, не «Скопировано».
    copyTextMock.mockResolvedValueOnce(false);
    fireEvent.click(btn!);
    await waitFor(() => {
      const st = container.querySelector('[data-ss="log-progress-copy-status"]');
      expect(st?.getAttribute('data-copy-ok')).toBe('fail');
    });
    expect(textOf(container.querySelector('[data-ss="log-progress-copy-status"]'))).toBe(
      'Не удалось скопировать — буфер недоступен',
    );
  });

  it('StrengthLogProgressCard: «Копировать аналитику» доступна при пустом журнале и копирует честный текст', async () => {
    const plan = planFixture();
    copyTextMock.mockResolvedValueOnce(true);
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={[]} defaultOpen />);
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();
    const btn = container.querySelector('[data-ss="log-progress-copy-analytics"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-copy-status"]')?.getAttribute('data-copy-ok')).toBe('ok');
    });
    expect(textOf(container.querySelector('[data-ss="log-progress-copy-status"]'))).toBe(
      'Скопировано: аналитика сессий',
    );
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    const copied = String(copyTextMock.mock.calls[0][0]);
    expect(copied).toBe(formatSessionAnalyticsText(plan, []));
    expect(copied).toContain('Make/miss: сделано 0/0 (—)');
    expect(copied).toContain('Объём 7 д: нет данных');
  });

  it('StrengthMethodologyGuideCard: «Копировать гайд целиком» копирует methodologyGuideAsText, статус «Скопировано: гайд методики»', async () => {
    copyTextMock.mockResolvedValueOnce(true);
    const { container } = render(<StrengthMethodologyGuideCard />);
    const btn = container.querySelector('[data-ss="methodology-guide-copy-all"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute('type')).toBe('button');
    expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(btn)).toBe('📋 Копировать гайд целиком');
    expect(btn!.getAttribute('aria-label')).toBe('Скопировать гайд методики целиком');
    expect(container.querySelector('[data-ss="methodology-guide-copy-status"]')).toBeNull();

    fireEvent.click(btn!);
    await waitFor(() => {
      expect(textOf(container.querySelector('[data-ss="methodology-guide-copy-status"]'))).toBe(
        'Скопировано: гайд методики',
      );
    });
    const status = container.querySelector('[data-ss="methodology-guide-copy-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('data-copy-ok')).toBe('ok');
    expect(container.querySelectorAll('[data-ss="methodology-guide-copy-status"]')).toHaveLength(1);
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    expect(copyTextMock.mock.calls[0][0]).toBe(methodologyGuideAsText());

    // Отказ буфера — честный fail.
    copyTextMock.mockResolvedValueOnce(false);
    fireEvent.click(btn!);
    await waitFor(() => {
      expect(textOf(container.querySelector('[data-ss="methodology-guide-copy-status"]'))).toBe(
        'Не удалось скопировать — буфер недоступен',
      );
    });
    expect(container.querySelector('[data-ss="methodology-guide-copy-status"]')?.getAttribute('data-copy-ok')).toBe(
      'fail',
    );
  });

  it('StrengthSmCuePackCard: «Копировать кондицию» копирует smCuePackConditioningAsText; null → честный отказ', async () => {
    copyTextMock.mockResolvedValueOnce(true);
    const { container } = render(<StrengthSmCuePackCard />);
    const btn = container.querySelector('[data-ss="sm-cue-pack-copy-conditioning"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute('type')).toBe('button');
    expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(btn)).toContain('Копировать кондицию');
    expect(btn!.getAttribute('aria-label')).toBe('Скопировать кондицию целиком');

    fireEvent.click(btn!);
    await waitFor(() => {
      expect(textOf(container.querySelector('[data-ss="sm-cue-pack-copy-status"]'))).toBe(
        'Скопировано: кондиция целиком',
      );
    });
    const status = container.querySelector('[data-ss="sm-cue-pack-copy-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('data-copy-ok')).toBe('ok');
    expect(container.querySelectorAll('[data-ss="sm-cue-pack-copy-status"]')).toHaveLength(1);
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    expect(copyTextMock.mock.calls[0][0]).toBe(smCuePackConditioningAsText(SM_CUE_PACK_CONDITIONING));

    // Запрос без совпадений в кондиции → condPack == null: копирование недоступно, не ложное «Скопировано».
    const input = container.querySelector('[data-ss="sm-cue-pack-search"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-ss="sm-cue-pack-copy-conditioning"]') as HTMLButtonElement);
    await waitFor(() => {
      const st = container.querySelector('[data-ss="sm-cue-pack-copy-status"]');
      expect(st?.getAttribute('data-copy-ok')).toBe('fail');
      expect(textOf(st)).toBe('Кондиция недоступна по текущему запросу поиска');
    });
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-copy-status"]'))).not.toContain('Скопировано');
  });
});
