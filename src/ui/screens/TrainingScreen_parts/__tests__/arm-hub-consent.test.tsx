/**
 * arm-hub-consent.test.tsx — согласие на локальное хранение тестовых замеров
 * в хабе диагностики армрестлинга (паритет с ArmliftingDiagnosticsHub):
 * без согласия ничего не пишется, при согласии — пишется, отзыв даёт marker '0'.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';

const DIAG_KEY = 'he_arm_diagnostics_hub_v4';
const CONSENT_KEY = 'he_arm_consent_v1';

const consentBtn = () => screen.getByRole('button', { name: 'Согласие на хранение замеров' });
const rtInput = () => screen.getByLabelText('RT кг') as HTMLInputElement;

beforeEach(() => {
  localStorage.clear();
});

describe('ArmDiagnosticsHub: consent gate', () => {
  it('по умолчанию: контрол есть, согласие выключено, замеры не пишутся', () => {
    const { container } = render(<ArmDiagnosticsHub />);
    expect(container.querySelector('[data-arm="arm-consent"]')).not.toBeNull();
    expect(consentBtn().getAttribute('aria-pressed')).toBe('false');
    fireEvent.change(rtInput(), { target: { value: '70' } });
    expect(localStorage.getItem(DIAG_KEY)).toBeNull();
    // без согласия хаб работает в памяти
    expect(rtInput().value).toBe('70');
  });

  it('согласие включено → последующие изменения пишутся', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    fireEvent.change(rtInput(), { target: { value: '71' } });
    expect(localStorage.getItem(DIAG_KEY)).toContain('"rtKg":"71"');
  });

  it('отзыв согласия: marker «0» и новых записей нет', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(consentBtn());
    fireEvent.change(rtInput(), { target: { value: '72' } });
    const written = localStorage.getItem(DIAG_KEY);
    expect(written).toContain('"rtKg":"72"');
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    fireEvent.change(rtInput(), { target: { value: '90' } });
    expect(localStorage.getItem(DIAG_KEY)).toBe(written);
    expect(rtInput().value).toBe('90');
  });

  it('отказ «0» на загрузке: старые замеры не читаются', () => {
    localStorage.setItem(DIAG_KEY, JSON.stringify({ rtKg: '88' }));
    localStorage.setItem(CONSENT_KEY, '0');
    render(<ArmDiagnosticsHub />);
    expect(consentBtn().getAttribute('aria-pressed')).toBe('false');
    expect(rtInput().value).toBe('');
  });

  it('без согласия снапшот не пишет историю замеров', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.change(screen.getByPlaceholderText('60'), { target: { value: '68' } });
    fireEvent.click(screen.getByText('📸 Снапшот замеров'));
    expect(localStorage.getItem('he_arm_measure_history')).toBeNull();
  });
});
