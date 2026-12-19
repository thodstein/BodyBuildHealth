/**
 * arm-pro5-ui.test.tsx — PRO-5 P7 поверхность: consent-превью + фикс сплита в 1 клик.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { ArmliftingDiagnosticsHub } from '../ArmliftingDiagnosticsHub';
import { applyToPlanner, clearPlannerApply } from '../planner-bridge';

beforeEach(() => {
  localStorage.clear();
  try {
    clearPlannerApply();
  } catch {
    /* noop */
  }
});

function goSplit(container: Element) {
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  const head = screen
    .getAllByRole('button', { name: /Именной цикл/ })
    .find((b) => b.getAttribute('aria-expanded') != null);
  expect(head).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  return container;
}

describe('Arm PRO-5 UI (P7)', () => {
  it('выбор цикла показывает consent-превью и кнопку-фикс сплита', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    fireEvent.click(screen.getByRole('button', { name: 'Цикл StrengthLog 8-week (стол + база)' }));
    const previews = container.querySelectorAll('[data-arm="consent-preview"]');
    expect(previews.length).toBeGreaterThan(0);
    expect(previews[0].textContent).toContain('StrengthLog 8-week');
    const fix = container.querySelector('[data-arm="split-fix"]');
    expect(fix).not.toBeNull();
    expect(fix!.textContent).toContain('Подходит сплит');
  });

  it('клик по фиксу применяет сплит и гасит кнопку', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    fireEvent.click(screen.getByRole('button', { name: 'Цикл StrengthLog 8-week (стол + база)' }));
    const fix = container.querySelector('[data-arm="split-fix"]');
    expect(fix).not.toBeNull();
    fireEvent.click(fix!);
    expect(container.querySelector('[data-arm="split-fix"]')).toBeNull();
  });

  it('без цикла — ни превью, ни фикса', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    expect(container.querySelector('[data-arm="consent-preview"]')).toBeNull();
    expect(container.querySelector('[data-arm="split-fix"]')).toBeNull();
  });
});

describe('Arm PRO-5 UI (P2 hub rules)', () => {
  it('соревы удалены: нет правил-2026 и LMS-канона', () => {
    const { container } = render(<ArmliftingDiagnosticsHub />);
    expect(container.querySelector('[data-arm="lift-rule-2026"]')).toBeNull();
    expect(container.querySelector('[data-arm="lift-rules-2026"]')).toBeNull();
    expect(container.querySelector('[data-arm="lift-lms-rules"]')).toBeNull();
  });

  it('диагностика движений на месте: табы и фолы per-implement', () => {
    const { container } = render(<ArmliftingDiagnosticsHub />);
    expect(container.querySelector('[data-arm="lift-tabs"]')).not.toBeNull();
    fireEvent.click(screen.getByText('🔍 Диагностика'));
    expect(screen.getByLabelText('Диагностика: снаряд')).toBeTruthy();
    expect(screen.getByLabelText('Диагностика: фолы')).toBeTruthy();
  });
});

describe('Arm PRO-5 UI (controls + blocked)', () => {
  it('контролы PRO-5 видны в именном цикле', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    expect(screen.getByRole('switch', { name: 'PRO-5: RIR по StrengthLog' })).toBeTruthy();
    expect(screen.getByLabelText('Цикл процентов в неделю')).toBeTruthy();
    expect(screen.getByLabelText('Мезо-ставка процентов')).toBeTruthy();
    expect(screen.getByLabelText('Hook-кап сетов в неделю')).toBeTruthy();
  });

  it('RPE-паритет сквозит в сборку', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    fireEvent.click(screen.getByRole('switch', { name: 'PRO-5: RIR по StrengthLog' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    expect(container.querySelector("[data-arm='rationale']")?.textContent).toContain('StrengthLog');
  });

  it('ось high: безопасный план — warning в гейтах, не blocked', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    fireEvent.click(screen.getByRole('switch', { name: 'Ось humerus-2026' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Скрут корпуса в атаку' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Запястье позади плеча' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Кисть разогнута назад' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    fireEvent.click(screen.getByRole('button', { name: /Веса и качество/ }));
    expect(container.querySelector('[data-arm="gates-blocked"]')).toBeNull();
    const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
    const plan = stored.plan || stored;
    expect((plan.validation?.blocked || []).some((b: string) => b.includes('Ось: высокий риск'))).toBe(false);
    expect((plan.validation?.warnings || []).some((w: string) => w.includes('Ось: высокий риск'))).toBe(true);
  });

  it('hook-кап: значение сквозит в гейты', () => {
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    fireEvent.change(screen.getByLabelText('Hook-кап сетов в неделю'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    fireEvent.click(screen.getByRole('button', { name: /Веса и качество/ }));
    expect(container.querySelector("[data-arm='gates']")?.textContent).toContain('hook-объём');
  });

  it('warmup: без флажка — требование, с флажком — тихо', () => {
    const c1 = render(<ArmAutoConstructor />);
    goSplit(c1.container);
    fireEvent.click(screen.getByRole('switch', { name: 'Ось humerus-2026' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Холод без разминки' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    fireEvent.click(screen.getByRole('button', { name: /Веса и качество/ }));
    expect(c1.container.querySelector("[data-arm='gates']")?.textContent).toContain('Холод без разминки');
    c1.unmount();
    // 28.11.2026: конструктор теперь восстанавливает сохранённый план после
    // перезагрузки (P0), поэтому второй сценарий должен стартовать с чистого
    // хранилища — иначе флаги оси придут из первого плана.
    localStorage.clear();
    const c2 = render(<ArmAutoConstructor />);
    goSplit(c2.container);
    fireEvent.click(screen.getAllByRole('switch', { name: 'Ось humerus-2026' })[0]);
    fireEvent.click(screen.getAllByRole('switch', { name: 'Холод без разминки' })[0]);
    fireEvent.click(screen.getAllByRole('switch', { name: /разминка 10–15 мин выполнена/ })[0]);
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    fireEvent.click(screen.getByRole('button', { name: /Веса и качество/ }));
    expect(c2.container.querySelector("[data-arm='gates']")?.textContent).not.toContain('Холод без разминки');
  });
});

describe('Arm PRO-5 bridge (ось/warmup из хаба)', () => {
  it('payload armAxisCheck включает свитчи оси + флеш', () => {
    applyToPlanner({
      kind: 'weakpoints',
      label: 'Арм диагностика: ось',
      data: {
        groups: [],
        armAxisCheck: { trunkRotatedTowardAttack: true, wristBehindShoulder: true, coldNoWarmup: true },
        armWarmupDone: true,
      },
      source: 'intellectual',
    });
    const { container } = render(<ArmAutoConstructor />);
    expect(document.body.textContent).toContain('Ось из диагностики');
    goSplit(container);
    const axisHead = screen.getAllByRole('switch', { name: 'Ось humerus-2026' })[0];
    expect(axisHead.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Скрут корпуса в атаку' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Запястье позади плеча' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Холод без разминки' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: /разминка 10–15 мин выполнена/ }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('без armAxisCheck — свитчи не трогаем', () => {
    applyToPlanner({
      kind: 'weakpoints',
      label: 'Арм диагностика',
      data: { groups: ['wrist_flexors'] },
      source: 'intellectual',
    });
    const { container } = render(<ArmAutoConstructor />);
    goSplit(container);
    expect(screen.getAllByRole('switch', { name: 'Ось humerus-2026' })[0].getAttribute('aria-checked')).toBe('false');
    expect(document.body.textContent).not.toContain('Ось из диагностики');
  });
});
