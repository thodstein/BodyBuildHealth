import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../../../engines/pro/intel-signals.engine', () => ({
  collectIntelSignals: () => ({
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
  }),
  readHubBadgeMap: () => ({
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
  }),
}));

vi.mock('../UnifiedIntelligenceHub', () => ({
  UnifiedIntelligenceHub: () => <div data-testid="mock-intel">mock-intel</div>,
}));
vi.mock('../StrengthAnalysisHub', () => ({
  StrengthAnalysisHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-strength" data-mode={initialMode || ''}>
      mock-strength
    </div>
  ),
}));
vi.mock('../VolumeHub', () => ({
  VolumeHub: ({ initialMode, division }: { initialMode?: string; division?: string }) => (
    <div data-testid="mock-volume" data-mode={initialMode || ''} data-division={division || ''}>
      mock-volume
    </div>
  ),
}));
vi.mock('../QualityHub', () => ({
  QualityHub: ({ onBuildPlan }: { onBuildPlan?: () => void }) => (
    <button type="button" data-testid="mock-quality" onClick={onBuildPlan}>
      mock-quality
    </button>
  ),
}));
vi.mock('../PeriodizationHub', () => ({
  PeriodizationHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-period" data-mode={initialMode || ''}>
      mock-period
    </div>
  ),
}));
vi.mock('../ExerciseLabMerged', () => ({
  default: () => <div data-testid="mock-exercise">mock-exercise</div>,
}));
vi.mock('../TempoTab', () => ({
  TempoTab: () => <div data-testid="mock-tempo">mock-tempo</div>,
}));
vi.mock('../JointMasterCard', () => ({
  JointMasterCard: () => <div data-testid="mock-joints">mock-joints</div>,
}));
vi.mock('../StudioTriggerPoints', () => ({
  default: ({ onOpenStudio }: { onOpenStudio?: (tab: string) => void }) => (
    <button type="button" data-testid="mock-trigger-points" onClick={() => onOpenStudio?.('diagnostic_studio')}>
      mock-trigger-points
    </button>
  ),
}));
vi.mock('../StudioMovement', () => ({
  default: ({ onOpenTriggerPoints }: { onOpenTriggerPoints?: () => void }) => (
    <button type="button" data-testid="mock-movement" onClick={() => onOpenTriggerPoints?.()}>
      mock-movement
    </button>
  ),
}));
vi.mock('../StudioRecoveryMetabolicSection', () => ({
  default: () => <div data-testid="mock-metabolic">mock-metabolic</div>,
}));
vi.mock('../StudioProteinKidneySection', () => ({
  default: () => <div data-testid="mock-kidney">mock-kidney</div>,
}));
vi.mock('../StudioPeriMealSection', () => ({
  default: ({ focus }: { focus?: string }) => (
    <div data-testid="mock-peri" data-focus={focus || ''}>
      mock-peri
    </div>
  ),
}));
vi.mock('../MixHub', () => ({
  MixHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-mix" data-mode={initialMode || ''}>
      mock-mix
    </div>
  ),
}));

import { TrainingStudioHub } from '../TrainingStudioHub';
import {
  ActionRow,
  BarChart,
  EmptyState,
  InlineSheet,
  LedgerTable,
  MetricFigure,
  MetricRow,
  Note,
  SegTextTabs,
  SkeletonLines,
  StageTitle,
  StatusTag,
  Stepper,
  Worksheet,
  ZoneBar,
} from '../StudioKit';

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

describe('TrainingStudioHub — оболочка новых студий', () => {
  it('рендерит h1 студии, линейку показаний и обзор из 5 разделов', async () => {
    const { container } = render(
      <TrainingStudioHub studioId="load" requestId={1} onExit={() => {}} onOpenTool={() => {}} />,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Студия нагрузки');
    expect(screen.getByText('Готовность')).not.toBeNull();
    expect(screen.getByText('64')).not.toBeNull();
    expect(screen.getByText('1.42')).not.toBeNull();
    expect(screen.getByText('480')).not.toBeNull();
    expect(screen.getByText('78')).not.toBeNull();
    const rows = container.querySelectorAll('.tstudio-seq-row');
    expect(rows.length).toBe(5);
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(6); // обзор + 5 разделов
    expect(container.querySelectorAll('.ds-').length).toBe(0);
    expect(container.querySelector('[class*="ds-"]')).toBeNull();
    expect(screen.getByText(/← Все студии/)).not.toBeNull();
  });

  it('клик по разделу монтирует ленивый экран, обновляет aria-selected и пишет память', async () => {
    const onSectionChange = vi.fn();
    const { container } = render(
      <TrainingStudioHub studioId="load" requestId={1} onSectionChange={onSectionChange} onExit={() => {}} />,
    );
    const strengthTab = container.querySelector('#tstudio-tab-load-strength') as HTMLButtonElement;
    expect(strengthTab).not.toBeNull();
    fireEvent.click(strengthTab);
    expect(await screen.findByTestId('mock-strength')).not.toBeNull();
    expect(strengthTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('mock-strength').getAttribute('data-mode')).toBe('1rm');
    expect(onSectionChange).toHaveBeenCalledWith('strength');
    expect(JSON.parse(localStorage.getItem('he_studio_nav_v1') || '{}').load).toBe('strength');
    expect(screen.getByRole('tabpanel', { name: /Сила/ })).not.toBeNull();
  });

  it('keep-alive: посещённые разделы остаются в DOM, неактивный скрыт; обзор тоже', async () => {
    const { container } = render(
      <TrainingStudioHub studioId="load" initialSection="volume" initialMode="tonnage" requestId={2} />,
    );
    expect(await screen.findByTestId('mock-volume')).not.toBeNull();
    expect(screen.getByTestId('mock-volume').getAttribute('data-mode')).toBe('tonnage');
    const intelTab = container.querySelector('#tstudio-tab-load-intelligence') as HTMLButtonElement;
    fireEvent.click(intelTab);
    expect(await screen.findByTestId('mock-intel')).not.toBeNull();
    const volumePanel = container.querySelector('#tstudio-panel-load-volume') as HTMLElement;
    const intelPanel = container.querySelector('#tstudio-panel-load-intelligence') as HTMLElement;
    expect(volumePanel.hidden).toBe(true);
    expect(intelPanel.hidden).toBe(false);
    expect(volumePanel.contains(screen.getByTestId('mock-volume'))).toBe(true);
    expect(container.querySelector('#tstudio-panel-load-overview')).not.toBeNull();
  });

  it('клавиатура: стрелки/Home/End перемещают roving focus и активируют раздел', async () => {
    const { container } = render(<TrainingStudioHub studioId="load" requestId={3} />);
    const overviewTab = container.querySelector('#tstudio-tab-load-overview') as HTMLButtonElement;
    overviewTab.focus();
    fireEvent.keyDown(overviewTab, { key: 'ArrowRight' });
    const intelTab = container.querySelector('#tstudio-tab-load-intelligence') as HTMLButtonElement;
    expect(document.activeElement).toBe(intelTab);
    expect(intelTab.getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByTestId('mock-intel')).not.toBeNull();
    fireEvent.keyDown(intelTab, { key: 'End' });
    const lastTab = container.querySelector('#tstudio-tab-load-periodization') as HTMLButtonElement;
    expect(document.activeElement).toBe(lastTab);
    expect(lastTab.getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByTestId('mock-period')).not.toBeNull();
    fireEvent.keyDown(lastTab, { key: 'Home' });
    expect(document.activeElement).toBe(overviewTab);
    expect(overviewTab.getAttribute('aria-selected')).toBe('true');
  });

  it('requestId: повторный deep-link меняет раздел и сохраняет память', async () => {
    const { rerender } = render(<TrainingStudioHub studioId="load" initialSection="strength" requestId={1} />);
    expect(await screen.findByTestId('mock-strength')).not.toBeNull();
    rerender(<TrainingStudioHub studioId="load" initialSection="quality" requestId={2} />);
    expect(await screen.findByTestId('mock-quality')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('he_studio_nav_v1') || '{}').load).toBeTruthy();
  });

  it('модули: exercise (2 раздела), joints (3: суставы + триггерные точки + движение), recovery (4)', async () => {
    const ex = render(<TrainingStudioHub studioId="exercise" requestId={1} />);
    expect(ex.container.querySelectorAll('.tstudio-toc-btn').length).toBe(2);
    expect(await screen.findByTestId('mock-exercise')).not.toBeNull();
    cleanup();

    const jt = render(<TrainingStudioHub studioId="joints" requestId={1} onOpenTool={() => {}} />);
    expect(jt.container.querySelectorAll('.tstudio-toc-btn').length).toBe(3);
    expect(jt.container.querySelectorAll('[role="tablist"]').length).toBe(2);
    expect(await screen.findByTestId('mock-joints')).not.toBeNull();
    expect(screen.getByText('Открыть в Студии диагностики')).not.toBeNull();
    fireEvent.click(jt.container.querySelector('#tstudio-tab-joints-trigger_points') as HTMLButtonElement);
    expect(await screen.findByTestId('mock-trigger-points')).not.toBeNull();
    fireEvent.click(jt.container.querySelector('#tstudio-tab-joints-movement') as HTMLButtonElement);
    expect(await screen.findByTestId('mock-movement')).not.toBeNull();
    cleanup();

    const rec = render(<TrainingStudioHub studioId="recovery" requestId={1} />);
    expect(rec.container.querySelectorAll('.tstudio-toc-btn').length).toBe(4);
    expect(await screen.findByTestId('mock-metabolic')).not.toBeNull();
    fireEvent.click(rec.container.querySelector('#tstudio-tab-recovery-protein_kidney') as HTMLButtonElement);
    expect(await screen.findByTestId('mock-kidney')).not.toBeNull();
    fireEvent.click(rec.container.querySelector('#tstudio-tab-recovery-peri') as HTMLButtonElement);
    expect(await screen.findByTestId('mock-peri')).not.toBeNull();
    fireEvent.click(rec.container.querySelector('#tstudio-tab-recovery-mix') as HTMLButtonElement);
    expect(await screen.findByTestId('mock-mix')).not.toBeNull();
  });

  it('deep-link режимы: volume/division/quality onBuildPlan', async () => {
    render(
      <TrainingStudioHub studioId="load" initialSection="volume" initialMode="plates" division="bb" requestId={5} />,
    );
    const vol = await screen.findByTestId('mock-volume');
    expect(vol.getAttribute('data-mode')).toBe('plates');
    expect(vol.getAttribute('data-division')).toBe('bb');
    cleanup();

    const onBuildPlan = vi.fn();
    const q = render(
      <TrainingStudioHub studioId="load" initialSection="quality" requestId={6} onBuildPlan={onBuildPlan} />,
    );
    fireEvent.click(await screen.findByTestId('mock-quality'));
    expect(onBuildPlan).toHaveBeenCalledTimes(1);
    expect(q.container.querySelectorAll('.tstudio-toc-btn').length).toBe(6);
  });

  it('память раздела: при повторном входе открывается последний раздел', async () => {
    localStorage.setItem('he_studio_nav_v1', JSON.stringify({ load: 'periodization' }));
    render(<TrainingStudioHub studioId="load" requestId={1} />);
    expect(await screen.findByTestId('mock-period')).not.toBeNull();
    const activeTab = document.querySelector('#tstudio-tab-load-periodization') as HTMLButtonElement;
    expect(activeTab.getAttribute('aria-selected')).toBe('true');
  });

  it('onExit вызывается по «← Все студии»', () => {
    const onExit = vi.fn();
    render(<TrainingStudioHub studioId="joints" requestId={1} onExit={onExit} />);
    fireEvent.click(screen.getByText(/← Все студии/));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe('StudioKit — примитивы внутренних экранов', () => {
  it('StageTitle/Worksheet/MetricRow/MetricFigure/Note/StatusTag/EmptyState/SkeletonLines', () => {
    const { container } = render(
      <div>
        <StageTitle title="Пульт" hint="Нагрузка и восстановление" />
        <Worksheet label="Нагрузка" desc="ACWR и монотонность">
          <MetricRow
            items={[
              { label: 'ACWR', value: '1.42', tone: 'warn' },
              { label: 'Тотал', value: '480', unit: 'кг' },
            ]}
          />
          <MetricFigure value="64" unit="%" label="Готовность" />
          <Note tone="warn" source="ACWR 7/28 days">
            Осторожно
          </Note>
          <StatusTag tone="danger">Перегруз</StatusTag>
          <EmptyState title="Нет данных" hint="Добавьте замер" />
          <SkeletonLines lines={2} />
        </Worksheet>
      </div>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Пульт' })).not.toBeNull();
    expect(container.querySelectorAll('.tstudio-worksheet').length).toBe(1);
    expect(container.querySelectorAll('.tstudio-metric').length).toBe(2);
    expect(screen.getByText('1.42')).not.toBeNull();
    expect(screen.getByText('Источник: ACWR 7/28 days')).not.toBeNull();
    expect(container.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('danger');
    expect(screen.getByText('Нет данных')).not.toBeNull();
    expect(container.querySelectorAll('.tstudio-skeleton span').length).toBe(2);
  });

  it('SegTextTabs — roving focus и переключение', () => {
    function Harness() {
      const [v, setV] = React.useState<'a' | 'b' | 'c'>('a');
      return (
        <SegTextTabs
          ariaLabel="Режимы"
          idPrefix="demo"
          value={v}
          onChange={setV}
          items={[
            { id: 'a', label: 'Первый' },
            { id: 'b', label: 'Второй' },
            { id: 'c', label: 'Третий' },
          ]}
        />
      );
    }
    const { container } = render(<Harness />);
    const a = container.querySelector('#demo-tab-a') as HTMLButtonElement;
    const b = container.querySelector('#demo-tab-b') as HTMLButtonElement;
    expect(a.getAttribute('aria-selected')).toBe('true');
    expect(a.tabIndex).toBe(0);
    expect(b.tabIndex).toBe(-1);
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(b);
    expect(b.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(b, { key: 'End' });
    const c = container.querySelector('#demo-tab-c') as HTMLButtonElement;
    expect(document.activeElement).toBe(c);
    expect(c.getAttribute('aria-selected')).toBe('true');
  });

  it('LedgerTable — строки, пустое состояние, data-label на мобильных', () => {
    render(
      <LedgerTable
        ariaLabel="Подходы"
        rowKey={(r) => r.id}
        columns={[
          { key: 'name', label: 'Упражнение', render: (r) => r.name },
          { key: 'sets', label: 'Подходы', align: 'right', render: (r) => r.sets },
        ]}
        rows={[
          { id: '1', name: 'Присед', sets: 4 },
          { id: '2', name: 'Жим', sets: 3 },
        ]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Подходы' });
    expect(table.querySelectorAll('tbody tr').length).toBe(2);
    expect(table.querySelectorAll('td[data-label="Упражнение"]').length).toBe(2);
    cleanup();
    render(<LedgerTable columns={[]} rows={[]} rowKey={() => 'x'} empty="Пусто" />);
    expect(screen.getByText('Пусто')).not.toBeNull();
  });

  it('Stepper — границы и шаг', () => {
    function Harness() {
      const [v, setV] = React.useState(10);
      return <Stepper label="Вес" value={v} onChange={setV} min={0} max={20} step={2.5} unit="кг" />;
    }
    render(<Harness />);
    const input = screen.getByLabelText('Вес') as HTMLInputElement;
    fireEvent.click(screen.getByLabelText('Вес: увеличить'));
    expect(input.value).toBe('12.5');
    fireEvent.click(screen.getByLabelText('Вес: увеличить'));
    expect(input.value).toBe('15');
    fireEvent.change(input, { target: { value: '99' } });
    expect(input.value).toBe('20');
    fireEvent.click(screen.getByLabelText('Вес: уменьшить'));
    expect(input.value).toBe('17.5');
  });

  it('InlineSheet — открытие, Escape и закрытие', () => {
    function Harness() {
      const [open, setOpen] = React.useState(true);
      return (
        <InlineSheet open={open} onClose={() => setOpen(false)} title="Выбор упражнения">
          <div>Тело листа</div>
        </InlineSheet>
      );
    }
    render(<Harness />);
    expect(screen.getByRole('dialog', { name: 'Выбор упражнения' })).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('BarChart/ZoneBar/ActionRow — доступные подписи и значения', () => {
    const { container } = render(
      <div>
        <BarChart
          ariaLabel="Нагрузка 7 дней"
          unit="кг"
          data={[
            { label: 'Пн', value: 1000 },
            { label: 'Вт', value: 500 },
          ]}
        />
        <ZoneBar ariaLabel="MEV–MAV" min={10} max={20} value={15} valueLabel="15 сетов" />
        <ActionRow>Действие</ActionRow>
      </div>,
    );
    expect(screen.getByRole('img', { name: /Нагрузка 7 дней/ }).getAttribute('aria-label')).toContain('Пн: 1000 кг');
    expect(container.querySelectorAll('.tstudio-barchart-bar').length).toBe(2);
    expect(screen.getByRole('img', { name: /MEV–MAV: 15 сетов/ })).not.toBeNull();
    expect(container.querySelector('.tstudio-actionrow')).not.toBeNull();
  });
});
