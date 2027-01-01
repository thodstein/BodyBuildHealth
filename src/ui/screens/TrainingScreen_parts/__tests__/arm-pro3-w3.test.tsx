import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';

describe('PRO-3 W3 UI: наука', () => {
  it('P8: чек-лист плеча — 5 чеков, сбой (2-й клик: pass→fail) даёт стоп', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    expect(document.body.textContent).toContain('Чек-лист плеча');
    const axisChip = () =>
      Array.from(document.querySelectorAll('[data-arm="humerus-checks"] button')).find((b) =>
        /Ось цела/.test(b.textContent || ''),
      ) as HTMLButtonElement;
    expect(axisChip().textContent).toContain('? Ось цела');
    fireEvent.click(axisChip());
    expect(axisChip().textContent).toContain('Ось цела');
    expect(axisChip().querySelector('[data-lx-icon="check"]')).toBeTruthy();
    expect(document.body.textContent).not.toContain('broken arm position');
    fireEvent.click(axisChip());
    expect(axisChip().textContent).toContain('Ось цела');
    expect(axisChip().querySelector('[data-lx-icon="x"]')).toBeTruthy();
    expect(document.body.textContent).toContain('broken arm position');
  });
  it('P9+P10: RFD-подпись, эвристики, дриллы старта/лямок, формат best-of-5', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Сила/ }));
    expect(document.body.textContent).toContain('~71%');
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    expect(document.body.textContent).toContain('Старт без фальстарта');
    expect(document.body.textContent).toContain('best-of-5');
  });
  it('P11: эталоны Zwerus в мобильности', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Сухожилие/ }));
    expect(document.body.textContent).toContain('Zwerus');
    expect(document.body.textContent).toContain('146°');
  });
});
