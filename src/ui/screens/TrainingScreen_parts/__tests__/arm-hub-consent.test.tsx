/**
 * arm-hub-consent.test.tsx — согласие на локальное хранение тестовых замеров
 * в хабе диагностики армрестлинга (паритет с ArmliftingDiagnosticsHub):
 * без согласия ничего не пишется, при согласии — пишется, отзыв даёт marker '0'.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { loadRedFlagLog, loadRedFlags, saveRedFlags } from '../../../../engines/arm/arm-redflags.store';
import {
  saveArmliftAnnualOverlay,
  loadArmliftAnnualOverlay,
  ARMLIFT_ANNUAL_SYNC_KEY,
} from '../../../../engines/arm/armlift-annual-bridge.engine';
import { clearArmHealthStorage } from '../../../../engines/arm/arm-consent';

const DIAG_KEY = 'he_arm_diagnostics_hub_v4';
const CONSENT_KEY = 'he_arm_consent_v1';
const P1_KEY = 'he_arm_diagnostics_hub_p1';
const TIQ_KEY = 'he_arm_table_iq';
const MU_KEY = 'he_arm_matchup';
const PREF_KEY = 'he_arm_preferred_corr_v1';
const REDFLAGS_KEY = 'he_arm_diag_redflags';
const SCEN_KEY = 'he_arm_diag_scenarios';
const CHECKINS_KEY = 'he_arm_checkins_v1';
const ANNOTATIONS_KEY = 'he_arm_annotations_v1';
const GRIP_KEY = 'he_arm_grip_card_v1';
const TECH_KEY = 'he_arm_technique_card_v1';
const SCENARIO_SEED = JSON.stringify([{ id: 'old', date: '01.12 10:00', fields: { rtKg: '88' }, weakPoints: [] }]);
const ADDED_HEALTH_KEYS = [
  'he_arm_diagnostics_hub_v2',
  'he_arm_diagnostics_hub_v3',
  'he_armlifting_consent_v1',
  'he_arm_last_diagnostics',
  'he_arm_last_weakpoints',
  'he_arm_last_causes',
  'he_arm_last_rankedids',
  'he_arm_last_tendon',
  'he_arm_last_wave',
  'he_arm_last_spec_sets',
  'he_arm_last_daymap',
  'he_arm_ortho_mobility',
  'he_arm_ortho_guards',
  'he_arm_ortho_flags',
  'he_armlifting_corrections',
];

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

  it('без marker согласия legacy v3/v2 не читаются', () => {
    localStorage.setItem('he_arm_diagnostics_hub_v3', JSON.stringify({ rtKg: '77', cup: true }));
    const first = render(<ArmDiagnosticsHub />);
    expect(rtInput().value).toBe('');
    first.unmount();
    localStorage.removeItem('he_arm_diagnostics_hub_v3');
    localStorage.setItem('he_arm_diagnostics_hub_v2', JSON.stringify({ rtKg: '66' }));
    render(<ArmDiagnosticsHub />);
    expect(rtInput().value).toBe('');
  });

  it('без marker согласия P1/TIQ/матчап не читаются', () => {
    localStorage.setItem(P1_KEY, JSON.stringify({ painElbow: '7' }));
    localStorage.setItem(TIQ_KEY, JSON.stringify([{ fouls: 1, win: true }]));
    localStorage.setItem(MU_KEY, JSON.stringify({ opp: 'hook', hand: 'right', wd: '5' }));
    localStorage.setItem(PREF_KEY, JSON.stringify({ pron_open: 'x' }));
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Сухожилие/ }));
    expect((screen.getByLabelText('Боль локоть 0-10') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    expect(document.body.textContent).toContain('Table-IQ: схватки (0)');
    expect(document.body.textContent).not.toContain('Матчап:');
    // ключи не тронуты: без согласия не читались и не перезаписывались
    expect(localStorage.getItem(TIQ_KEY)).not.toBeNull();
    expect(localStorage.getItem(MU_KEY)).not.toBeNull();
    expect(localStorage.getItem(PREF_KEY)).not.toBeNull();
  });

  it('⭐-предпочтение: без согласия не читается и не пишется, с согласием — пишется', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const first = render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    fireEvent.click(screen.getByText(/Pron откр/));
    fireEvent.click(screen.getByRole('button', { name: /Коррекция/ }));
    const pickConsent = document.querySelector('[data-arm="correction-pick"]') as HTMLButtonElement | null;
    expect(pickConsent).not.toBeNull();
    fireEvent.click(pickConsent!);
    expect(localStorage.getItem(PREF_KEY)).not.toBeNull();
    first.unmount();

    // Без marker старый ключ не читается: выбранного ⭐ нет, клик не перезаписывает storage.
    localStorage.removeItem(CONSENT_KEY);
    const stored = localStorage.getItem(PREF_KEY);
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    fireEvent.click(screen.getByText(/Pron откр/));
    fireEvent.click(screen.getByRole('button', { name: /Коррекция/ }));
    const pickNoConsent = document.querySelector('[data-arm="correction-pick"]') as HTMLButtonElement | null;
    expect(pickNoConsent).not.toBeNull();
    expect(document.querySelectorAll('[data-arm="correction-pick"][data-selected="true"]').length).toBe(0);
    fireEvent.click(pickNoConsent!);
    // выбор живёт в памяти, но в хранилище не попадает
    expect(document.querySelector('[data-arm="correction-pick"][data-selected="true"]')).not.toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBe(stored);
  });

  it('отзыв согласия без wipe чистит in-memory; повторное согласие не воскрешает старые данные', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(DIAG_KEY, JSON.stringify({ rtKg: '88', weakPoints: ['pron_open'] }));
    localStorage.setItem(P1_KEY, JSON.stringify({ painElbow: '7' }));
    localStorage.setItem(TIQ_KEY, JSON.stringify([{ fouls: 1, win: true }]));
    localStorage.setItem(MU_KEY, JSON.stringify({ opp: 'hook', hand: 'right', wd: '5' }));
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(PREF_KEY, JSON.stringify({ pron_open: 'x' }));
    localStorage.setItem('he_arm_diagnostics_hub_v3', JSON.stringify({ rtKg: '55' }));
    localStorage.setItem('he_arm_diagnostics_hub_v2', JSON.stringify({ rtKg: '44' }));
    render(<ArmDiagnosticsHub />);

    expect(rtInput().value).toBe('88');
    expect(document.body.textContent).toContain('Стоп: Острая боль');
    fireEvent.click(screen.getByRole('button', { name: /Сухожилие/ }));
    expect((screen.getByLabelText('Боль локоть 0-10') as HTMLInputElement).value).toBe('7');
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    expect(document.body.textContent).toContain('Table-IQ: схватки (1)');
    expect(document.body.textContent).toContain('Матчап:');

    // отзыв: marker '0' и in-memory health-значения сбрасываются
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(document.body.textContent).toContain('Table-IQ: схватки (0)');
    expect(document.body.textContent).not.toContain('Стоп: Острая боль');
    expect(document.body.textContent).not.toContain('Матчап:');

    // повторное согласие без wipe: старые ключи удалены и не воскресают
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: /Хват/ }));
    expect(rtInput().value).toBe('');
    expect(localStorage.getItem(TIQ_KEY)).toBeNull();
    expect(localStorage.getItem(MU_KEY)).toBeNull();
    expect(localStorage.getItem(REDFLAGS_KEY)).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
    expect(localStorage.getItem('he_arm_diagnostics_hub_v3')).toBeNull();
    expect(localStorage.getItem('he_arm_diagnostics_hub_v2')).toBeNull();
    const v4 = JSON.parse(localStorage.getItem(DIAG_KEY) || '{}');
    expect(v4.rtKg).toBe('');
    expect(v4.weakPoints).toEqual([]);
    const p1 = JSON.parse(localStorage.getItem(P1_KEY) || '{}');
    expect(p1.painElbow).toBe('');
    expect(document.body.textContent).not.toContain('Стоп: Острая боль');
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
    localStorage.setItem(PREF_KEY, JSON.stringify({ pron_open: 'x' }));
    for (const key of ADDED_HEALTH_KEYS) localStorage.setItem(key, JSON.stringify({ seeded: true }));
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
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
    for (const key of ADDED_HEALTH_KEYS) expect(localStorage.getItem(key), key).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(rtInput().value).toBe('');
    expect(screen.getByText('🗑 Сохранённые замеры удалены — согласие отозвано')).toBeTruthy();
  });

  it('маркер отозван другим хабом при смонтированном хабе: health-ключи не пишутся, честное сообщение', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(DIAG_KEY, JSON.stringify({ rtKg: '70' }));
    render(<ArmDiagnosticsHub />);
    const diagBefore = localStorage.getItem(DIAG_KEY);
    const p1Before = localStorage.getItem(P1_KEY);
    localStorage.setItem(CONSENT_KEY, '0');
    fireEvent.change(rtInput(), { target: { value: '81' } });
    expect(rtInput().value).toBe('81');
    expect(localStorage.getItem(DIAG_KEY)).toBe(diagBefore);
    expect(localStorage.getItem(P1_KEY)).toBe(p1Before);
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(document.body.textContent).toContain('Согласие ARM отозвано');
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

describe('ArmDiagnosticsHub: consent-чип синхронизируется с реальным маркером', () => {
  const chip = () => screen.getByRole('button', { name: 'Согласие на хранение замеров' });
  const cardEl = () => document.querySelector('[data-arm="arm-consent"]');

  it('внешний отзыв «0» при смонтированном: чип off на focus, клик снова даёт согласие', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(DIAG_KEY, JSON.stringify({ rtKg: '70' }));
    render(<ArmDiagnosticsHub />);
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(rtInput().value).toBe('70');

    localStorage.setItem(CONSENT_KEY, '0');
    act(() => {
      fireEvent(window, new Event('focus'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(chip().textContent).toContain('Дать согласие на локальное хранение');
    expect(cardEl()?.getAttribute('data-on')).toBe('false');
    expect(rtInput().value).toBe('');

    fireEvent.click(chip());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(chip().textContent).toContain('✓ Согласие дано — выключить');
    expect(cardEl()?.getAttribute('data-on')).toBe('true');
  });

  it('внешний отзыв «0» без события: клик по показанному «выключить» отзывает, не выдаёт согласие и не чистит storage', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(DIAG_KEY, JSON.stringify({ rtKg: '70' }));
    render(<ArmDiagnosticsHub />);
    expect(chip().getAttribute('aria-pressed')).toBe('true');

    localStorage.setItem(CONSENT_KEY, '0');
    fireEvent.click(chip());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(chip().textContent).toContain('Дать согласие на локальное хранение');
    expect(cardEl()?.getAttribute('data-on')).toBe('false');
    expect(localStorage.getItem(DIAG_KEY)).toContain('"rtKg":"70"');

    // Чип теперь показывает «Дать согласие» → повторный клик даёт согласие и чистит скрытые старые данные.
    fireEvent.click(chip());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(cardEl()?.getAttribute('data-on')).toBe('true');
    expect(localStorage.getItem(DIAG_KEY)).not.toContain('"rtKg":"70"');
  });

  it('внешнее согласие «1» после монтирования без согласия: чип on на storage, внешний отзыв — на visibilitychange', () => {
    render(<ArmDiagnosticsHub />);
    expect(chip().getAttribute('aria-pressed')).toBe('false');

    localStorage.setItem(CONSENT_KEY, '1');
    act(() => {
      fireEvent(window, new Event('storage'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(chip().textContent).toContain('✓ Согласие дано — выключить');
    expect(cardEl()?.getAttribute('data-on')).toBe('true');

    localStorage.setItem(CONSENT_KEY, '0');
    act(() => {
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(cardEl()?.getAttribute('data-on')).toBe('false');
  });

  it('внешний грант «1» не перезаписывает свежие данные другого хаба нашими дефолтами', () => {
    localStorage.setItem(CONSENT_KEY, '0');
    render(<ArmDiagnosticsHub />);
    const savedState = JSON.stringify({ rtKg: '77', sideKg: '44' });
    const savedP1 = JSON.stringify({ specWeeks: '9', painElbow: '3' });
    // Другой хаб/вкладка успел сохранить свежие данные и выдать согласие.
    localStorage.setItem(DIAG_KEY, savedState);
    localStorage.setItem(P1_KEY, savedP1);
    localStorage.setItem(CONSENT_KEY, '1');
    act(() => {
      fireEvent(window, new Event('storage'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem(DIAG_KEY)).toBe(savedState);
    expect(localStorage.getItem(P1_KEY)).toBe(savedP1);
    // Гидратация: первая правка после внешнего гранта сохраняет чужие поля (v4 + P1).
    expect(rtInput().value).toBe('77');
    fireEvent.change(rtInput(), { target: { value: '78' } });
    const nextState = JSON.parse(localStorage.getItem(DIAG_KEY) as string);
    expect(nextState.rtKg).toBe('78');
    expect(nextState.sideKg).toBe('44');
    const nextP1 = JSON.parse(localStorage.getItem(P1_KEY) as string);
    expect(nextP1.specWeeks).toBe('9');
    expect(nextP1.painElbow).toBe('3');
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

describe('arm-consent: общий список health-ключей и годовой overlay', () => {
  it('clearArmHealthStorage чистит добавленные health-ключи, но не plan-ключи', () => {
    for (const key of ADDED_HEALTH_KEYS) localStorage.setItem(key, '1');
    localStorage.setItem('he_arm_plan_saved', '{"plan":{}}');
    localStorage.setItem('he_arm_last_plan', '{"plan":{}}');
    localStorage.setItem('he_arm_plan_variants', '[]');
    localStorage.setItem('he_arm_plan_built_at', '2026-12-01');
    clearArmHealthStorage();
    for (const key of ADDED_HEALTH_KEYS) expect(localStorage.getItem(key), key).toBeNull();
    expect(localStorage.getItem('he_arm_plan_saved')).not.toBeNull();
    expect(localStorage.getItem('he_arm_last_plan')).not.toBeNull();
    expect(localStorage.getItem('he_arm_plan_variants')).not.toBeNull();
    expect(localStorage.getItem('he_arm_plan_built_at')).not.toBeNull();
  });

  it('armlift-annual-bridge: без согласия overlay не читается и не пишется; с «1» — roundtrip', () => {
    const weeks = [{ week: 1, focus: ['thumb'], note: 'n' }];
    expect(saveArmliftAnnualOverlay(weeks, 1)).toBe(false);
    expect(localStorage.getItem(ARMLIFT_ANNUAL_SYNC_KEY)).toBeNull();
    localStorage.setItem(ARMLIFT_ANNUAL_SYNC_KEY, JSON.stringify({ startWeek: 1, weeks }));
    expect(loadArmliftAnnualOverlay()).toBeNull();
    localStorage.setItem(CONSENT_KEY, '1');
    expect(loadArmliftAnnualOverlay()?.weeks.length).toBe(1);
    expect(saveArmliftAnnualOverlay(weeks, 2)).toBe(true);
    expect(loadArmliftAnnualOverlay()?.startWeek).toBe(2);
    localStorage.setItem(CONSENT_KEY, '0');
    expect(loadArmliftAnnualOverlay()).toBeNull();
  });
});
