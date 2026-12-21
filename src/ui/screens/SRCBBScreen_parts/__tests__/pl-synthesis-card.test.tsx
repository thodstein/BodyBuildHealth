/**
 * pl-synthesis-card.test.tsx — UI второго пути ПЛ-авто:
 *  - обычный/быстрый режимы на одном движке;
 *  - расчёт и явное применение (согласие) с провенансом;
 *  - цель по разряду считается из нормативов;
 *  - тач-цели новых контролов ≥44px.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PLSynthesisCard } from '../PLSynthesisCard';
import type { LMSBuildOutput } from '../../../../engines/lms/lms-builder.engine';

const PM = { Присед: 150, 'Жим лежа': 110, 'Становая тяга': 180 };

function renderCard(overrides: Partial<React.ComponentProps<typeof PLSynthesisCard>> = {}) {
  const onApply = vi.fn<(out: LMSBuildOutput) => void>();
  const onModeChange = vi.fn();
  const utils = render(
    <PLSynthesisCard
      level="II-KMS"
      goal="strength"
      dir="powerlifting"
      days={3}
      bw={83}
      pmMap={PM}
      defaultWeeks={4}
      meets={[{ id: 'm1', name: 'Кубок', weeksToStart: 10 }]}
      mode="standard"
      onModeChange={onModeChange}
      onApply={onApply}
      sex="male"
      bodyWeight={83}
      federation="fpr"
      gear="classic"
      {...overrides}
    />,
  );
  return { ...utils, onApply, onModeChange };
}

describe('PLSynthesisCard', () => {
  it('обычный режим: цель по разряду, расчёт, провенанс и применение по кнопке', () => {
    const { onApply } = renderCard();
    expect(screen.getByText(/Синтез из реальных блоков \(путь B\)/)).toBeTruthy();
    expect(screen.getByText(/Цель по разряду/)).toBeTruthy();
    // норматив ФПР классика 83 кг: в цели КМС есть порог
    expect(screen.getByText(/Плановый тотал:/).textContent).toContain('440');
    expect(screen.getByText(/разрыв|достигнута/)).toBeTruthy();

    fireEvent.click(screen.getByText('⚙ Рассчитать синтез'));
    const resultEl = document.querySelector('[data-pl="synth-result"]');
    expect(resultEl).toBeTruthy();
    expect(resultEl!.textContent).toContain('Композиция блоков');
    expect(resultEl!.textContent).toContain('Провенанс по неделям (4)');
    const applyBtn = document.querySelector('[data-pl="synth-apply"]') as HTMLButtonElement;
    expect(applyBtn).toBeTruthy();
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
    const out = onApply.mock.calls[0][0];
    expect(out.weeks.length).toBe(4);
    expect(out.synthProvenance?.mode).toBe('compose');
    expect(out.synthProvenance?.weeks.length).toBe(4);
  });

  it('быстрый режим: один компактный сценарий, тот же движок и применение', () => {
    const { onApply, onModeChange } = renderCard({ mode: 'fast' });
    expect(document.querySelector('[data-pl="synth-goal"]')).toBeNull();
    expect(document.querySelector('[data-pl="synth-path-auto"]')).toBeNull();
    fireEvent.click(document.querySelector('[data-pl="synth-run"]') as HTMLElement);
    expect(document.querySelector('[data-pl="synth-result"]')?.textContent).toContain('Быстрый вариант');
    const applyBtn = document.querySelector('[data-pl="synth-apply"]') as HTMLButtonElement;
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0].synthProvenance?.mode).toBe('compose');
    fireEvent.click(document.querySelector('[data-pl="synth-mode-standard"]') as HTMLElement);
    expect(onModeChange).toHaveBeenCalledWith('standard');
  });

  it('старт из реестра: календарь 10 нед = 7 обучения + 2 тапера + старт', () => {
    renderCard({ defaultWeeks: 4 });
    fireEvent.click(document.querySelector('[data-pl="synth-use-meet"]') as HTMLElement);
    fireEvent.click(screen.getByText('⚙ Рассчитать синтез'));
    const text = document.querySelector('[data-pl="synth-result"]')!.textContent || '';
    expect(text).toContain('Композиция блоков: 7 нед обучения + тапер 2 нед + старт (нед 10)');
    expect(text).toContain('нед 1–7:');
  });

  it('невозможное окно: честный blocked, кнопки применения нет', () => {
    renderCard({ defaultWeeks: 4, meets: [] });
    fireEvent.click(document.querySelector('[data-pl="synth-use-meet"]') as HTMLElement);
    const meetWeeksInput = screen.getByLabelText('Недель до старта') as HTMLInputElement;
    fireEvent.change(meetWeeksInput, { target: { value: '2' } });
    fireEvent.click(screen.getByText('⚙ Рассчитать синтез'));
    const resultEl = document.querySelector('[data-pl="synth-result"]')!;
    expect(resultEl.textContent).toContain('Синтез заблокирован');
    expect(resultEl.textContent).toContain('не остаётся тренировочных недель');
    expect(document.querySelector('[data-pl="synth-apply"]')).toBeNull();
  });

  it('сезон по нескольким стартам: кнопка в обычном режиме, расчёт и применение', () => {
    const onApply = vi.fn<(out: LMSBuildOutput) => void>();
    render(
      <PLSynthesisCard
        level="KMS-MS"
        goal="strength"
        dir="powerlifting"
        days={3}
        bw={83}
        pmMap={PM}
        defaultWeeks={8}
        meets={[
          { id: 'm1', name: 'Кубок', weeksToStart: 10 },
          { id: 'm2', name: 'Чемпионат', weeksToStart: 22 },
        ]}
        mode="standard"
        onModeChange={() => {}}
        onApply={onApply}
        sex="male"
        bodyWeight={83}
        federation="fpr"
        gear="classic"
      />,
    );
    fireEvent.click(document.querySelector('[data-pl="synth-run-season"]') as HTMLElement);
    const result = document.querySelector('[data-pl="synth-season-result"]');
    expect(result?.textContent).toContain('Сезон по стартам: 22 нед');
    expect(result?.textContent).toContain('Кубок (нед 10)');
    expect(result?.textContent).toContain('Чемпионат (нед 22)');
    fireEvent.click(document.querySelector('[data-pl="synth-apply-season"]') as HTMLElement);
    expect(onApply).toHaveBeenCalledTimes(1);
    const out = onApply.mock.calls[0][0];
    expect(out.weeks.length).toBe(22);
    expect(out.weeks[9].meetWeek).toBe(true);
    expect(out.weeks[21].meetWeek).toBe(true);
  });

  it('тач-цели новых кнопок ≥44px', () => {
    renderCard();
    const controls = document.querySelectorAll('[data-pl="pl-synth-card"] button');
    expect(controls.length).toBeGreaterThan(3);
    controls.forEach((el) => {
      const style = (el as HTMLElement).style;
      const minH = Number.parseFloat(style.minHeight || '0');
      expect(minH).toBeGreaterThanOrEqual(44);
    });
  });
});
