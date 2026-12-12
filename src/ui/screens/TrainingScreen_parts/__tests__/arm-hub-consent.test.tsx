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
const P1_KEY = 'he_arm_diagnostics_hub_p1';
const TIQ_KEY = 'he_arm_table_iq';
const MU_KEY = 'he_arm_matchup';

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

  it('повторное согласие после отказа: старые скрытые замеры удаляются явно', () => {
    localStorage.setItem(DIAG_KEY, JSON.stringify({ rtKg: '88' }));
    localStorage.setItem(P1_KEY, JSON.stringify({ painElbow: '7' }));
    localStorage.setItem(TIQ_KEY, JSON.stringify([{ fouls: 1, win: true }]));
    localStorage.setItem(MU_KEY, JSON.stringify({ opp: 'hook', hand: 'right', wd: '5' }));
    localStorage.setItem(CONSENT_KEY, '0');
    render(<ArmDiagnosticsHub />);
    expect(screen.getByText('Старые скрытые замеры будут удалены при включении согласия')).toBeTruthy();
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    // Старый v4 не переписан молча дефолтами — он удалён, а дефолт записан заново.
    const v4 = localStorage.getItem(DIAG_KEY);
    expect(v4).not.toBeNull();
    expect(v4).not.toContain('"rtKg":"88"');
    expect((JSON.parse(v4 as string) as any).rtKg).toBe('');
    // P1 перезаписан дефолтами, TIQ/матчап удалены до первого действия.
    expect(localStorage.getItem(P1_KEY)).not.toContain('"painElbow":"7"');
    expect(localStorage.getItem(TIQ_KEY)).toBeNull();
    expect(localStorage.getItem(MU_KEY)).toBeNull();
  });

  it('явное удаление: чистит ключи, ставит marker «0» и сбрасывает ввод', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(consentBtn());
    fireEvent.change(rtInput(), { target: { value: '75' } });
    expect(localStorage.getItem(DIAG_KEY)).toContain('"rtKg":"75"');
    expect(localStorage.getItem(P1_KEY)).not.toBeNull();
    localStorage.setItem('he_arm_measure_history', JSON.stringify([{ date: '2026-12-01', rtKg: 70 }]));
    localStorage.setItem(
      'he_arm_platform_log',
      JSON.stringify([{ date: '2026-12-01', implement: 'rolling_thunder', weightKg: 70, success: true, wrPct: 50 }]),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённые замеры' }));
    expect(localStorage.getItem(DIAG_KEY)).toBeNull();
    expect(localStorage.getItem(P1_KEY)).toBeNull();
    expect(localStorage.getItem(TIQ_KEY)).toBeNull();
    expect(localStorage.getItem(MU_KEY)).toBeNull();
    expect(localStorage.getItem('he_arm_measure_history')).toBeNull();
    expect(localStorage.getItem('he_arm_platform_log')).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(rtInput().value).toBe('');
    expect(screen.getByText('🗑 Сохранённые замеры удалены — согласие отозвано')).toBeTruthy();
  });

  it('без согласия снапшот не пишет историю замеров', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.change(screen.getByPlaceholderText('60'), { target: { value: '68' } });
    fireEvent.click(screen.getByText('📸 Снапшот замеров'));
    expect(localStorage.getItem('he_arm_measure_history')).toBeNull();
  });
});
