/**
 * arm-hub-consent.test.tsx — согласие на локальное хранение тестовых замеров
 * в хабе диагностики армрестлинга (паритет с ArmliftingDiagnosticsHub):
 * без согласия ничего не пишется, при согласии — пишется, отзыв даёт marker '0'.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { loadRedFlagLog, loadRedFlags, saveRedFlags } from '../../../../engines/arm/arm-redflags.store';

const DIAG_KEY = 'he_arm_diagnostics_hub_v4';
const CONSENT_KEY = 'he_arm_consent_v1';
const P1_KEY = 'he_arm_diagnostics_hub_p1';
const TIQ_KEY = 'he_arm_table_iq';
const MU_KEY = 'he_arm_matchup';
const REDFLAGS_KEY = 'he_arm_diag_redflags';
const SCEN_KEY = 'he_arm_diag_scenarios';
const CHECKINS_KEY = 'he_arm_checkins_v1';
const ANNOTATIONS_KEY = 'he_arm_annotations_v1';
const GRIP_KEY = 'he_arm_grip_card_v1';
const TECH_KEY = 'he_arm_technique_card_v1';
const SCENARIO_SEED = JSON.stringify([{ id: 'old', date: '01.12 10:00', fields: { rtKg: '88' }, weakPoints: [] }]);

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
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(SCEN_KEY, SCENARIO_SEED);
    localStorage.setItem(CHECKINS_KEY, JSON.stringify([{ week: 1 }]));
    localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify([{ id: 'ann' }]));
    localStorage.setItem(GRIP_KEY, JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' }));
    localStorage.setItem(TECH_KEY, JSON.stringify({ cup: true }));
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
    // P1 перезаписан дефолтами, TIQ/матчап/red-flags/сценарии/чек-ины/заметки/карточки хвата и техники удалены до первого действия.
    expect(localStorage.getItem(P1_KEY)).not.toContain('"painElbow":"7"');
    expect(localStorage.getItem(TIQ_KEY)).toBeNull();
    expect(localStorage.getItem(MU_KEY)).toBeNull();
    expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
    expect(localStorage.getItem(SCEN_KEY)).toBeNull();
    expect(localStorage.getItem(CHECKINS_KEY)).toBeNull();
    expect(localStorage.getItem(ANNOTATIONS_KEY)).toBeNull();
    expect(localStorage.getItem(GRIP_KEY)).toBeNull();
    expect(localStorage.getItem(TECH_KEY)).toBeNull();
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
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(SCEN_KEY, SCENARIO_SEED);
    localStorage.setItem(CHECKINS_KEY, JSON.stringify([{ week: 1 }]));
    localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify([{ id: 'ann' }]));
    localStorage.setItem(GRIP_KEY, JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' }));
    localStorage.setItem(TECH_KEY, JSON.stringify({ cup: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённые замеры' }));
    expect(localStorage.getItem(DIAG_KEY)).toBeNull();
    expect(localStorage.getItem(P1_KEY)).toBeNull();
    expect(localStorage.getItem(TIQ_KEY)).toBeNull();
    expect(localStorage.getItem(MU_KEY)).toBeNull();
    expect(localStorage.getItem('he_arm_measure_history')).toBeNull();
    expect(localStorage.getItem('he_arm_platform_log')).toBeNull();
    expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
    expect(localStorage.getItem(SCEN_KEY)).toBeNull();
    expect(localStorage.getItem(CHECKINS_KEY)).toBeNull();
    expect(localStorage.getItem(ANNOTATIONS_KEY)).toBeNull();
    expect(localStorage.getItem(GRIP_KEY)).toBeNull();
    expect(localStorage.getItem(TECH_KEY)).toBeNull();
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

  it('red-flags стор: без согласия и при отказе не читает и не пишет he_arm_diag_redflags', () => {
    const seed = JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]);
    localStorage.setItem(REDFLAGS_KEY, seed);
    expect(loadRedFlagLog()).toEqual([]);
    expect(loadRedFlags()).toEqual([]);
    expect(saveRedFlags(['numb'])).toEqual([]);
    expect(localStorage.getItem(REDFLAGS_KEY)).toBe(seed);
    localStorage.setItem(CONSENT_KEY, '0');
    expect(loadRedFlagLog()).toEqual([]);
    expect(loadRedFlags()).toEqual([]);
    expect(saveRedFlags(['pain'])).toEqual([]);
    expect(localStorage.getItem(REDFLAGS_KEY)).toBe(seed);
  });

  it('red-flags стор: с согласием читает и пишет he_arm_diag_redflags', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    expect(loadRedFlags()).toEqual(['pain']);
    saveRedFlags(['numb']);
    expect(loadRedFlags()).toEqual(['numb']);
  });

  it('red-flags UI: без согласия клик не пишет ключ, с согласием — пишет', () => {
    const first = render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByText('Острая боль'));
    expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
    first.unmount();
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByText('Острая боль'));
    expect(localStorage.getItem(REDFLAGS_KEY)).toContain('"pain"');
  });

  it('сценарии: без согласия и при отказе не читают и не пишут he_arm_diag_scenarios', () => {
    localStorage.setItem(SCEN_KEY, SCENARIO_SEED);
    const first = render(<ArmDiagnosticsHub />);
    expect(document.body.textContent).toContain('Сценарии замеров (0/6)');
    fireEvent.click(screen.getByText('📸 Снапшот текущего'));
    expect(document.body.textContent).toContain('Сценарии замеров (1/6)');
    expect(localStorage.getItem(SCEN_KEY)).toBe(SCENARIO_SEED);
    first.unmount();
    localStorage.setItem(CONSENT_KEY, '0');
    render(<ArmDiagnosticsHub />);
    expect(document.body.textContent).toContain('Сценарии замеров (0/6)');
    fireEvent.click(screen.getByText('📸 Снапшот текущего'));
    expect(document.body.textContent).toContain('Сценарии замеров (1/6)');
    expect(localStorage.getItem(SCEN_KEY)).toBe(SCENARIO_SEED);
  });

  it('сценарии: с согласием читают и пишут he_arm_diag_scenarios', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(SCEN_KEY, SCENARIO_SEED);
    render(<ArmDiagnosticsHub />);
    expect(document.body.textContent).toContain('Сценарии замеров (1/6)');
    fireEvent.click(screen.getByText('📸 Снапшот текущего'));
    expect(document.body.textContent).toContain('Сценарии замеров (2/6)');
    const stored = JSON.parse(localStorage.getItem(SCEN_KEY) || '[]');
    expect(stored.length).toBe(2);
    expect(stored.some((s: any) => s.id === 'old')).toBe(true);
  });

  it('red-flags UI: сбой записи не показывает ложный выбор и честно сообщает; успех чистит ошибку', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === REDFLAGS_KEY) throw new Error('QuotaExceededError');
      return realSetItem(key, value);
    });
    try {
      fireEvent.click(screen.getByText('Острая боль'));
      expect(document.body.textContent).not.toContain('Стоп: Острая боль');
      expect(screen.getByText('Острая боль').getAttribute('aria-pressed')).toBe('false');
      expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
      const err = document.querySelector('[data-arm="redflags-save-error"]');
      expect(err, 'ошибка сохранения red-flags').not.toBeNull();
      expect(err!.textContent).toContain('Не сохранено');

      spy.mockRestore();
      fireEvent.click(screen.getByText('Острая боль'));
      expect(document.querySelector('[data-arm="redflags-save-error"]')).toBeNull();
      expect(screen.getByText('Острая боль').getAttribute('aria-pressed')).toBe('true');
      expect(document.body.textContent).toContain('Стоп: Острая боль');
      expect(localStorage.getItem(REDFLAGS_KEY)).toContain('"pain"');
    } finally {
      spy.mockRestore();
    }
  });

  it('сценарии UI: сбой записи оставляет снимок в памяти и показывает «не сохранено»; успех чистит ошибку', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === SCEN_KEY) throw new Error('QuotaExceededError');
      return realSetItem(key, value);
    });
    try {
      fireEvent.click(screen.getByText('📸 Снапшот текущего'));
      expect(document.body.textContent).toContain('Сценарии замеров (1/6)');
      expect(localStorage.getItem(SCEN_KEY)).toBeNull();
      const err = document.querySelector('[data-arm="scenarios-save-error"]');
      expect(err, 'ошибка сохранения сценариев').not.toBeNull();
      expect(err!.textContent).toContain('Не сохранено');

      spy.mockRestore();
      fireEvent.click(screen.getByText('📸 Снапшот текущего'));
      expect(document.body.textContent).toContain('Сценарии замеров (2/6)');
      expect(document.querySelector('[data-arm="scenarios-save-error"]')).toBeNull();
      expect(JSON.parse(localStorage.getItem(SCEN_KEY) || '[]').length).toBe(2);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('ArmDiagnosticsHub: wipe сбрасывает mounted state health-панелей', () => {
  it('wipe очищает видимые red-flags/сценарии; повторное согласие не воскрешает старые данные', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(SCEN_KEY, SCENARIO_SEED);
    localStorage.setItem(GRIP_KEY, JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' }));
    localStorage.setItem(TECH_KEY, JSON.stringify({ cup: true }));
    render(<ArmDiagnosticsHub />);
    expect(document.body.textContent).toContain('Стоп: Острая боль');
    expect(document.body.textContent).toContain('Сценарии замеров (1/6)');

    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённые замеры' }));
    expect(document.body.textContent).not.toContain('Стоп: Острая боль');
    expect(document.body.textContent).toContain('Сценарии замеров (0/6)');
    expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
    expect(localStorage.getItem(SCEN_KEY)).toBeNull();
    expect(localStorage.getItem(GRIP_KEY)).toBeNull();
    expect(localStorage.getItem(TECH_KEY)).toBeNull();

    // Повторное согласие: старые значения не должны всплыть из in-memory state.
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(document.body.textContent).not.toContain('Стоп: Острая боль');
    expect(document.body.textContent).toContain('Сценарии замеров (0/6)');
    expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
    expect(localStorage.getItem(SCEN_KEY)).toBeNull();
    expect(localStorage.getItem(GRIP_KEY)).toBeNull();
    expect(localStorage.getItem(TECH_KEY)).toBeNull();
  });
});
