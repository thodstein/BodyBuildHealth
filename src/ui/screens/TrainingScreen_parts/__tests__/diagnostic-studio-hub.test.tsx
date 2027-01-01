import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../BBDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    BBDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-bb', 'data-initial-tab': initialTab ?? '' }, 'BB stub'),
  };
});
vi.mock('../DiagnosticsHub', async () => {
  const R = await import('react');
  return {
    DiagnosticsHub: (props: { currentVolume?: number; readinessRecovery?: number }) =>
      R.createElement(
        'div',
        {
          'data-testid': 'stub-movement',
          'data-current-volume': String(props.currentVolume ?? ''),
          'data-readiness': String(props.readinessRecovery ?? ''),
        },
        'Movement stub',
      ),
  };
});
vi.mock('../WLDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    WLDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-wl', 'data-initial-tab': initialTab ?? '' }, 'WL stub'),
  };
});
vi.mock('../StrongmanDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    StrongmanDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-strongman', 'data-initial-tab': initialTab ?? '' }, 'SM stub'),
  };
});
vi.mock('../ArmDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    ArmDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-arm', 'data-initial-tab': initialTab ?? '' }, 'Arm stub'),
  };
});
vi.mock('../ArmliftingDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    ArmliftingDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-armlift', 'data-initial-tab': initialTab ?? '' }, 'Armlift stub'),
  };
});

// Адаптеры этапов в тесте оболочки не грузим (реальные движки — в adapter-тестах).
vi.mock('../diagnostic-studio-adapters', () => ({
  loadDirectionSnapshot: () => new Promise(() => {}),
}));

import { DiagnosticStudioHub } from '../DiagnosticStudioHub';
import { DIAG_STUDIO_LAST_KEY } from '../diagnostic-studio-model';

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('DiagnosticStudioHub: единая студия с подвкладками', () => {
  it('рендерит маршрут: 6 этапов, 6 направлений, шапку и подвкладки', () => {
    const { container } = render(<DiagnosticStudioHub />);
    expect(screen.getByText('Студия диагностики')).toBeTruthy();
    expect(container.querySelector('[data-testid="diagnostic-studio"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-diag-stage]')).toHaveLength(6);
    expect(container.querySelectorAll('[data-diag-direction]')).toHaveLength(6);
    expect(container.querySelectorAll('[role="tab"][data-diag-tab]')).toHaveLength(8);
    // aria-controls только у активной вкладки — IDREF не висит в пустоту.
    expect(container.querySelector('[data-diag-tab="overview"]')?.getAttribute('aria-controls')).toBe(
      'diag-studio-panel-overview',
    );
    expect(container.querySelector('[data-diag-tab="bb"]')?.getAttribute('aria-controls')).toBeNull();
    expect(container.textContent).toContain('Маршрут: от факта к действию');
    expect(container.textContent).toContain('Диагностика');
    expect(container.textContent).toContain('Причина');
    expect(container.textContent).toContain('Коррекция');
    expect(container.textContent).toContain('Упражнения');
    expect(container.textContent).toContain('Техника');
    expect(container.textContent).toContain('Динамика');
    expect(container.querySelector('[data-diag-cta="bb"]')?.textContent).toContain('Открыть направление');
    // v2-оболочка: серифная обложка, стеклянная лента вкладок с Icon (без эмодзи)
    expect(container.querySelector('.dg-hero')).toBeTruthy();
    expect(container.querySelectorAll('.dg-tab')).toHaveLength(8);
    expect(container.querySelectorAll('.dg-tab .lx-icon')).toHaveLength(8);
    expect(container.querySelector('.dg-tab')?.textContent?.trim()).not.toMatch(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
    );
    expect(container.querySelectorAll('.dg-stage')).toHaveLength(6);
  });

  it('фокус этапа «Причина» → карточка ББ открывает хаб сразу на вкладке «Слабые»', async () => {
    const { container } = render(<DiagnosticStudioHub />);
    fireEvent.click(container.querySelector('[data-diag-stage="cause"]') as Element);
    expect(container.querySelector('[data-diag-stage="cause"]')?.getAttribute('data-active')).toBe('1');
    expect(container.querySelector('[data-diag-cta="bb"]')?.textContent).toContain('Открыть: Слабые');
    fireEvent.click(container.querySelector('[data-diag-cta="bb"]') as Element);
    const stub = await screen.findByTestId('stub-bb');
    expect(stub.getAttribute('data-initial-tab')).toBe('weak');
    expect(container.querySelector('[data-testid="diagnostic-studio"]')?.getAttribute('data-diag-mode')).toBe('bb');
    expect(container.querySelector('[data-diag-tab="bb"]')?.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('[data-diag-tab="bb"]')?.getAttribute('aria-controls')).toBe('diag-studio-panel-bb');
    expect(document.activeElement).toBe(container.querySelector('[data-diag-panel="bb"]'));
    expect(localStorage.getItem(DIAG_STUDIO_LAST_KEY)).toBe('bb');
  });

  it('клик по ячейке этапа в карточке открывает нужную внутреннюю вкладку (ТА → Коррекция)', async () => {
    const { container } = render(<DiagnosticStudioHub />);
    fireEvent.click(container.querySelector('[data-diag-direction="wl"] [data-diag-cell="correct"]') as Element);
    const stub = await screen.findByTestId('stub-wl');
    expect(stub.getAttribute('data-initial-tab')).toBe('correction');
    expect(container.querySelector('[data-diag-panel="wl"]')).toBeTruthy();
  });

  it('«← Маршрут» возвращает обзор, а «Продолжить» ведёт в последний раздел', async () => {
    const { container } = render(<DiagnosticStudioHub />);
    fireEvent.click(container.querySelector('[data-diag-cta="arm"]') as Element);
    await screen.findByTestId('stub-arm');
    fireEvent.click(container.querySelector('[data-diag="to-route"]') as Element);
    expect(container.querySelector('[data-diag-panel="overview"]')).toBeTruthy();
    const cont = container.querySelector('[data-diag="continue"]') as HTMLElement;
    expect(cont.textContent).toContain('Продолжить: Арм');
    fireEvent.click(cont);
    await screen.findByTestId('stub-arm');
    expect(document.activeElement).toBe(container.querySelector('[data-diag-panel="arm"]'));
    // Рабочая область сохраняет scope-класс хабов ds-workspace и получает v2-класс dg-workspace.
    const armPanel = container.querySelector('[data-diag-panel="arm"]');
    expect(armPanel?.className).toContain('ds-workspace');
    expect(armPanel?.className).toContain('dg-workspace');
  });

  it('одностраничный «Мастер движения» открывается без внутренней вкладки и получает живые props', async () => {
    const { container } = render(
      <DiagnosticStudioHub
        movementProps={{
          sessions: [],
          tprofile: { weakPoints: [] } as any,
          readinessRecovery: 83,
          readinessFatigue: 30,
          mesoWeeks: 12,
          missedSessions: 0,
          currentVolume: 4,
          currentRir: 2,
        }}
      />,
    );
    fireEvent.click(container.querySelector('[data-diag-cta="movement"]') as Element);
    const stub = await screen.findByTestId('stub-movement');
    expect(stub.getAttribute('data-current-volume')).toBe('4');
    expect(stub.getAttribute('data-readiness')).toBe('83');
    expect(container.querySelector('[data-diag-panel="movement"]')).toBeTruthy();
    expect(container.querySelector('[data-diag="safety-note"]')?.textContent).toContain('не диагноз');
  });

  it('без movementProps «Мастер движения» получает безопасные дефолты, а не падает', async () => {
    const { container } = render(<DiagnosticStudioHub initialMode="movement" />);
    const stub = await screen.findByTestId('stub-movement');
    expect(stub.getAttribute('data-current-volume')).toBe('0');
    expect(stub.getAttribute('data-readiness')).toBe('70');
    expect(container.querySelector('[data-diag-mode="movement"]')).toBeTruthy();
  });

  it('повторный запрос (requestId) сбрасывает студию к присланному разделу', async () => {
    const first = render(<DiagnosticStudioHub initialMode="wl" requestId={1} />);
    await screen.findByTestId('stub-wl');
    fireEvent.click(first.container.querySelector('[data-diag-tab="bb"]') as Element);
    await screen.findByTestId('stub-bb');
    expect(first.container.querySelector('[data-diag-mode="bb"]')).toBeTruthy();
    first.rerender(<DiagnosticStudioHub initialMode="wl" requestId={2} />);
    await waitFor(() => {
      expect(first.container.querySelector('[data-diag-mode="wl"]')).toBeTruthy();
    });
    const wl = await screen.findByTestId('stub-wl');
    expect(wl.getAttribute('data-initial-tab')).toBe('');
  });

  it('initialMode/initialStage из deep-link открывают нужное направление и вкладку', async () => {
    const { container } = render(<DiagnosticStudioHub initialMode="armlift" initialStage="correct" />);
    const stub = await screen.findByTestId('stub-armlift');
    expect(stub.getAttribute('data-initial-tab')).toBe('corr');
    expect(container.querySelector('[data-diag-mode="armlift"]')).toBeTruthy();
  });

  it('клавиатура: стрелки и Home/End переключают подвкладки (roving focus)', async () => {
    const { container } = render(<DiagnosticStudioHub />);
    const tablist = container.querySelector('[role="tablist"]') as Element;
    fireEvent.click(container.querySelector('[data-diag-tab="overview"]') as Element);
    fireEvent.click(container.querySelector('[data-diag-tab="bb"]') as Element);
    await screen.findByTestId('stub-bb');
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(container.querySelector('[data-diag-mode="movement"]')).toBeTruthy();
    expect(document.activeElement).toBe(container.querySelector('[data-diag-tab="movement"]'));
    await screen.findByTestId('stub-movement');
    fireEvent.keyDown(tablist, { key: 'End' });
    expect(container.querySelector('[data-diag-mode="armlift"]')).toBeTruthy();
    await screen.findByTestId('stub-armlift');
    fireEvent.keyDown(tablist, { key: 'Home' });
    expect(container.querySelector('[data-diag-mode="overview"]')).toBeTruthy();
    await screen.findByText('Маршрут: от факта к действию');
  });
});
