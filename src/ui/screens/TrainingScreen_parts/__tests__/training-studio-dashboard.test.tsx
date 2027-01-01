import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const sharedSignals = {
  acwrRatio: 1.42,
  acwrZone: 'caution',
  readinessRecovery: 64,
  strengthTotalKg: 480,
  strengthDots: 312,
  jointPainMax: 6,
  jointPhase: 'acute',
  jointName: 'колено',
  qualityScore: 78,
  volumeSets: 12,
  volumeTonnageKg: 4200,
  tempoLabel: '3-1-1-0',
  periodMode: 'Дизайнер',
  metabolicKcal: 2450,
  metabolicWaterMl: 2100,
  bbWeakCount: null,
  armWeakCount: null,
  armliftActiveCount: null,
  wlWeakCount: null,
  smWeakCount: null,
  labSelectedCount: 1,
  mixSavedCount: 2,
};
const sharedBadges = {
  intelligence_hub: { text: '64% · ACWR 1.42', color: '#fff' },
  strength_analysis: { text: '480 кг · 312 DOTS', color: '#fff' },
  volume_hub: { text: '12 сетов · 4 200 кг', color: '#fff' },
  quality_hub: { text: '78/100', color: '#fff' },
  periodization_taper_hub: { text: 'Дизайнер', color: '#fff' },
  exercise_lab: { text: '1 выбр.', color: '#fff' },
  tempo_hub: { text: '3-1-1-0', color: '#fff' },
  joints_ortho: { text: 'колено · боль 6/10', color: '#fff' },
  metabolic_hub: { text: '2450 ккал · 2.1 л', color: '#fff' },
  mix_hub: { text: '2 сохр.', color: '#fff' },
  video_lab_hub: { text: '82/100 · 3 разб.', color: '#fff' },
};
const brief = [
  {
    id: 'knee',
    icon: '🦴',
    title: 'Боль в колене 6/10',
    detail: 'Проверьте нагрузку и прехаб',
    ctaLabel: 'Суставы',
    targetTab: 'joints_ortho',
    severity: 'warning' as const,
  },
  {
    id: 'acwr',
    icon: '📉',
    title: 'ACWR 1.42',
    detail: 'Риск перегруза — откройте тейпер',
    ctaLabel: 'Тейпер',
    targetTab: 'taper_planner',
    severity: 'critical' as const,
  },
];

vi.mock('../../../../engines/pro/intel-signals.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/pro/intel-signals.engine')>();
  return {
    ...actual,
    collectIntelSignals: () => sharedSignals,
    readHubBadgeMap: () => sharedBadges,
    buildIntelDailyBrief: () => brief,
  };
});

import TrainingIntelligenceDashboard from '../TrainingIntelligenceDashboard';

const baseProps = {
  manualResult: null,
  level: 'intermediate',
  historyWorkouts: [],
  tprofile: null,
  readinessRecovery: 64,
  readinessFatigue: 32,
  mesoLength: 4,
  onBuildPlan: () => {},
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderDash(onOpenTool = vi.fn()) {
  render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={onOpenTool as any} />);
  return onOpenTool;
}

describe('TrainingIntelligenceDashboard — реестр 7 студий', () => {
  it('7 строк-студий: 2 frozen + 5 новых; копия «7 студий · 22 калькуляторов»; нет 16 хабов', () => {
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(container.querySelector('.train-inteldash')).not.toBeNull();
    const rows = container.querySelectorAll('[data-studio-row]');
    expect(rows.length).toBe(7);
    expect(container.querySelector('[data-studio-row="diagnostic"]')?.textContent).toContain('Студия диагностики');
    expect(container.querySelector('[data-studio-row="biomechanics"]')?.textContent).toContain('Биомеханика');
    expect(container.querySelector('[data-studio-row="load"]')?.textContent).toContain('Студия нагрузки');
    expect(container.querySelector('[data-studio-row="exercise"]')?.textContent).toContain('Студия упражнения');
    expect(container.querySelector('[data-studio-row="joints"]')?.textContent).toContain('Студия суставов');
    expect(container.querySelector('[data-studio-row="recovery"]')?.textContent).toContain('Студия восстановления');
    expect(container.querySelector('[data-studio-row="health"]')?.textContent).toContain('Студия здоровья');
    const text = (container.textContent || '').replace(/\s+/g, ' ');
    expect(text).toContain('7 студий · 22 калькуляторов');
    expect(text).not.toContain('16 хабов');
    // 22 ссылки-раздела в новых студиях (5+2+3+4+8 «Здоровье»)
    const sectionLinks = Array.from(container.querySelectorAll('[data-studio-row] .tstudio-link')).filter((b) =>
      [
        'Пульт',
        'Сила',
        'Объём',
        'Качество',
        'Периодизация',
        'Упражнение',
        'Темп',
        'Суставы и ортопедия',
        'Триггерные точки',
        'Движение',
        'Метаболика',
        'Белок и почки',
        'До и после тренировки',
        'Миксы',
        'Анализы',
        'Тело и боль',
        'БАД и препараты',
        'Профилактика',
        'Динамика',
        'Визит и документы',
        'Устройства',
      ].includes((b.textContent || '').trim()),
    );
    expect(sectionLinks.length).toBe(22);
  });

  it('поиск находит разделы по ключевым словам и открывает нужный раздел', () => {
    const onOpen = renderDash();
    const input = screen.getByLabelText('Поиск по студиям и калькуляторам');
    const cases: Array<[string, string, string]> = [
      ['1RM', 'strength_analysis', 'Сила'],
      ['DOTS', 'strength_analysis', 'Сила'],
      ['тоннаж', 'volume_hub', 'Объём'],
      ['блины', 'volume_hub', 'Объём'],
      ['TUT', 'tempo_hub', 'Темп'],
      ['JSI', 'joints_ortho', 'Суставы и ортопедия'],
      ['КБЖУ', 'metabolic_hub', 'Метаболика'],
      ['почки', 'protein_kidney', 'Белок и почки'],
      ['СКФ', 'protein_kidney', 'Белок и почки'],
      ['до тренировки', 'peri', 'До и после тренировки'],
      ['после тренировки', 'peri', 'До и после тренировки'],
      ['симметрия', 'strength_analysis', 'Сила'],
    ];
    for (const [q, alias, label] of cases) {
      onOpen.mockClear();
      fireEvent.change(input, { target: { value: q } });
      const results = document.querySelectorAll('[aria-label="Результаты поиска"] button');
      expect(results.length, q).toBeGreaterThan(0);
      const link = Array.from(results).find(
        (b) =>
          (b.textContent || '').includes(label) &&
          !(b.getAttribute('aria-label') || '').includes('избранного') &&
          !(b.getAttribute('aria-label') || '').startsWith('Закрепить'),
      );
      expect(link, `${q} → ${label}`).toBeTruthy();
      fireEvent.click(link as HTMLElement);
      expect(onOpen, q).toHaveBeenCalledWith(alias);
    }
  });

  it('миграция избранного/недавних v1 → v2 и возврат по избранному', () => {
    localStorage.setItem('he_intel_dash_favorites_v1', JSON.stringify(['volume_hub', 'calc_vbt', 'proteinkidney']));
    localStorage.setItem('he_intel_dash_recent_v1', JSON.stringify(['calc_vbt', 'tonnage']));
    const onOpen = renderDash();
    expect(JSON.parse(localStorage.getItem('he_intel_dash_favorites_v2') || '[]')).toEqual([
      'load:volume',
      'load:strength',
      'recovery:protein_kidney',
    ]);
    expect(JSON.parse(localStorage.getItem('he_intel_dash_recent_v2') || '[]')).toEqual([
      'load:strength',
      'load:volume',
    ]);
    const favBtn = screen.getAllByText(/Студия нагрузки › Объём/)[0];
    fireEvent.click(favBtn);
    expect(onOpen).toHaveBeenCalledWith('volume_hub');
  });

  it('спорт-фильтр скрывает неподходящие разделы, frozen-студии видны всегда', () => {
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    fireEvent.click(screen.getByRole('button', { name: 'Арм' }));
    expect(container.querySelectorAll('[data-studio-row]').length).toBe(7);
    const loadText = container.querySelector('[data-studio-row="load"]')?.textContent || '';
    expect(loadText).not.toContain('Качество');
    expect(loadText).not.toContain('Периодизация');
    expect(loadText).toContain('Пульт');
    const exText = container.querySelector('[data-studio-row="exercise"]')?.textContent || '';
    expect(exText).not.toContain('Темп');
    expect(exText).toContain('Упражнение');
  });

  it('«Умные действия» ведут в студию/раздел (joints_ortho, taper_planner)', () => {
    const onOpen = renderDash();
    fireEvent.click(screen.getByText(/Суставы →/));
    expect(onOpen).toHaveBeenCalledWith('joints_ortho');
    fireEvent.click(screen.getByText(/Тейпер →/));
    expect(onOpen).toHaveBeenCalledWith('taper_planner');
  });

  it('клик по строке студии открывает каноническую вкладку студии', () => {
    const onOpen = renderDash();
    const row = document.querySelector('[data-studio-row="load"] button') as HTMLElement;
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith('load_studio');
    const recoveryRow = document.querySelector('[data-studio-row="recovery"] button') as HTMLElement;
    fireEvent.click(recoveryRow);
    expect(onOpen).toHaveBeenCalledWith('recovery_studio');
  });

  it('избранное v2 сохраняется после перезагрузки (повторный маунт)', () => {
    const { unmount } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    fireEvent.click(screen.getByLabelText('Закрепить Студия нагрузки'));
    expect(JSON.parse(localStorage.getItem('he_intel_dash_favorites_v2') || '[]')).toContain('load');
    unmount();
    render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(screen.getByLabelText('Убрать Студия нагрузки из избранного')).toBeTruthy();
  });

  it('на дашборде смонтирована карточка «Напоминания студий» (StudioRemindersCard)', () => {
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(screen.getByText('Напоминания студий')).toBeTruthy();
    const card = container.querySelector('[data-testid="studio-reminders"]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('Недельный чек-ин');
    expect(card!.textContent).toContain('Тихие часы');
    expect(card!.textContent).not.toMatch(/NaN|undefined/);
  });

  it('пустой v2-список не воскрешает v1 после удаления всех закладок', () => {
    localStorage.setItem('he_intel_dash_favorites_v1', JSON.stringify(['volume_hub']));
    localStorage.setItem('he_intel_dash_favorites_v2', JSON.stringify([]));
    localStorage.setItem('he_intel_dash_recent_v1', JSON.stringify(['tonnage']));
    localStorage.setItem('he_intel_dash_recent_v2', JSON.stringify([]));
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    // Наличие ключа v2 (даже с []) означает, что миграция уже была: блоки
    // избранного/недавних пусты, v1-данные не импортированы.
    expect(container.textContent || '').not.toContain('Студия нагрузки › Объём');
    expect(container.textContent || '').not.toContain('Студия нагрузки › Сила');
    expect(JSON.parse(localStorage.getItem('he_intel_dash_favorites_v2') || '[]')).toEqual([]);
  });
});
