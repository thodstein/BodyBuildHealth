/**
 * armlifting-consent-2026-12.test.tsx — consent/wipe/import-контракты хаба армлифтинга:
 *  - без явного marker '1' сохранённые данные здоровья не читаются и не пишутся;
 *  - без согласия экспорт/ICS/годовой overlay/мост заблокированы;
 *  - явное согласие '1' разрешает запись/чтение/экспорт;
 *  - wipe чистит storage + in-memory, повторное согласие не воскрешает старые данные;
 *  - импорт профиля сбрасывает value файлового input;
 *  - в исходнике нет нативного checkbox (kit-контрол AdChip).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { ArmliftingDiagnosticsHub } from '../ArmliftingDiagnosticsHub';

const saveTextFileApkMock = vi.hoisted(() => vi.fn(async () => 'saved' as const));
const saveCsvApkMock = vi.hoisted(() => vi.fn(async () => 'saved' as const));
const printHtmlApkMock = vi.hoisted(() => vi.fn(async () => 'saved' as const));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: saveTextFileApkMock,
    saveCsvApk: saveCsvApkMock,
    printHtmlApk: printHtmlApkMock,
  };
});

const STORAGE_KEY = 'he_armlifting_diag_v1';
const DIAG_KEY = 'he_armlifting_diag2_v1';
const CONSENT_KEY = 'he_arm_consent_v1';
const HISTORY_KEY = 'he_armlifting_diag_history';
const PREF_KEY = 'he_armlift_preferred_corr_v1';

const consentBtn = () => screen.getByRole('button', { name: 'Согласие на хранение данных здоровья' });
const rtInput = () => screen.getByLabelText(/RT кг/) as HTMLInputElement;
const bwInput = () => screen.getByLabelText(/Вес тела кг/) as HTMLInputElement;
const card = () => document.querySelector('[data-arm="lift-consent"]');

beforeEach(() => {
  localStorage.clear();
  saveTextFileApkMock.mockReset();
  saveCsvApkMock.mockReset();
  printHtmlApkMock.mockReset();
});

describe('ArmliftingDiagnosticsHub: consent 2026-12', () => {
  it('без marker согласие выключено, старая запись не читается и новый ввод не пишется', () => {
    const seedState = JSON.stringify({ rtKg: '77', bwKg: '90', consent: true });
    const seedDiag = JSON.stringify({ implement: 'rolling_thunder', pinchHoldSec: '50', painZones: ['thumb'] });
    localStorage.setItem(STORAGE_KEY, seedState);
    localStorage.setItem(DIAG_KEY, seedDiag);
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([{ date: '2026-08-01', implement: 'rolling_thunder', weakLink: 'fingers', cause: 'volume' }]),
    );
    render(<ArmliftingDiagnosticsHub />);

    expect(card()?.getAttribute('data-on')).toBe('false');
    expect(consentBtn().getAttribute('aria-pressed')).toBe('false');
    expect(document.body.textContent).toContain('только с вашего согласия');
    expect(document.querySelector('[data-arm="lift-consent-offer"]')).not.toBeNull();
    // Сохранённые значения не загружены (дефолты).
    expect(rtInput().value).toBe('');
    expect(bwInput().value).toBe('80');

    fireEvent.change(rtInput(), { target: { value: '80' } });
    expect(rtInput().value).toBe('80');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seedState);
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();

    fireEvent.click(screen.getByText('🔍 Диагностика'));
    expect(screen.getByLabelText(/Pinch-hold сек/)).toHaveValue('');
    expect(document.querySelector('[data-arm="lift-history"]')).toBeNull();
    expect(document.body.textContent).not.toContain('Прошлый замер');
    const thumb = screen.getByText('Палец (большой)').closest('button');
    expect(thumb?.getAttribute('aria-pressed')).toBe('false');
    fireEvent.change(screen.getByLabelText(/Pinch-hold сек/), { target: { value: '15' } });
    expect(localStorage.getItem(DIAG_KEY)).toBe(seedDiag);
    expect(localStorage.getItem(HISTORY_KEY)).not.toBeNull();
  });

  it('явный отказ marker «0»: старые данные скрыты, ввод не пишется, marker не меняется', () => {
    localStorage.setItem(CONSENT_KEY, '0');
    const seedState = JSON.stringify({ rtKg: '77', bwKg: '90' });
    localStorage.setItem(STORAGE_KEY, seedState);
    localStorage.setItem(DIAG_KEY, JSON.stringify({ implement: 'rolling_thunder', pinchHoldSec: '50' }));
    render(<ArmliftingDiagnosticsHub />);

    expect(rtInput().value).toBe('');
    expect(consentBtn().getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('[data-arm="lift-consent-offer"]')).not.toBeNull();
    fireEvent.change(rtInput(), { target: { value: '80' } });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seedState);
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
  });

  it('без согласия экспорт, ICS, годовой overlay и мост блокируются честным тостом', () => {
    render(<ArmliftingDiagnosticsHub />);
    fireEvent.change(rtInput(), { target: { value: '100' } });

    const clickBlocked = (el: Element | null, label: string) => {
      expect(el, `${label}: контрол`).toBeTruthy();
      fireEvent.click(el!);
      expect(document.body.textContent).toContain('Нет согласия');
    };

    clickBlocked(document.querySelector('[data-arm="export-html"]'), 'HTML');
    clickBlocked(document.querySelector('[data-arm="export-csv"]'), 'CSV');
    clickBlocked(document.querySelector('[data-arm="export-profile"]'), 'Профиль JSON');
    clickBlocked(document.querySelector('[data-arm="export-print"]'), 'Печать');
    clickBlocked(document.querySelector('[data-arm="lift-export-ics"]'), 'ICS');
    const annual = document.querySelector('[data-arm="lift-annual"]');
    const annualBtn = Array.from(annual?.querySelectorAll('button') ?? []).find((b) =>
      /В годовой план/.test(b.textContent || ''),
    );
    clickBlocked(annualBtn ?? null, 'Годовой overlay');
    clickBlocked(document.querySelector('[data-arm="lift-apply-bottom"]'), 'Мост');

    expect(saveTextFileApkMock).not.toHaveBeenCalled();
    expect(saveCsvApkMock).not.toHaveBeenCalled();
    expect(printHtmlApkMock).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    expect(localStorage.getItem('he_training_planning_track')).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DIAG_KEY)).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it('явное согласие «1» включает запись/чтение и экспорт', async () => {
    const first = render(<ArmliftingDiagnosticsHub />);
    fireEvent.change(rtInput(), { target: { value: '80' } });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(card()?.getAttribute('data-on')).toBe('true');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string).rtKg).toBe('80');

    fireEvent.change(rtInput(), { target: { value: '85' } });
    fireEvent.change(bwInput(), { target: { value: '95' } });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string).rtKg).toBe('85');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string).bwKg).toBe('95');

    fireEvent.click(screen.getByText('🔍 Диагностика'));
    fireEvent.click(screen.getByText('Палец (большой)'));
    expect(JSON.parse(localStorage.getItem(DIAG_KEY) as string).painZones).toEqual(['thumb']);
    expect(document.body.textContent).toContain('щипок стоп');

    first.unmount();
    render(<ArmliftingDiagnosticsHub />);
    expect(rtInput().value).toBe('85');
    expect(bwInput().value).toBe('95');
    fireEvent.click(screen.getByText('🔍 Диагностика'));
    expect(document.body.textContent).toContain('щипок стоп');

    fireEvent.click(document.querySelector('[data-arm="export-html"]')!);
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
  });

  it('wipe чистит storage и in-memory; повторное согласие не воскрешает старые данные', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ rtKg: '95', bwKg: '90', consent: true }));
    localStorage.setItem(
      DIAG_KEY,
      JSON.stringify({ implement: 'rolling_thunder', pinchHoldSec: '50', painZones: ['thumb'] }),
    );
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([{ date: '2026-08-01', implement: 'rolling_thunder', weakLink: 'fingers', cause: 'volume' }]),
    );
    localStorage.setItem(PREF_KEY, 'wrist_roller');
    const view = render(<ArmliftingDiagnosticsHub />);

    expect(rtInput().value).toBe('95');
    expect(bwInput().value).toBe('90');
    expect(consentBtn().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByText('🔍 Диагностика'));
    expect(document.querySelector('[data-arm="lift-history"]')).not.toBeNull();
    expect(document.body.textContent).toContain('щипок стоп');

    fireEvent.click(document.querySelector('[data-arm="lift-consent-wipe"]')!);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DIAG_KEY)).toBeNull();
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
    // P2-9: wipe ставит единый marker '0' (как ArmDiagnosticsHub), а не удаляет ключ.
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(document.body.textContent).toContain('Сохранённые данные здоровья удалены');
    expect(document.querySelector('[data-arm="lift-history"]')).toBeNull();
    expect(document.body.textContent).not.toContain('щипок стоп');
    expect(document.querySelector('[data-arm="lift-consent-offer"]')).toBeNull();

    fireEvent.click(screen.getByText('📏 Замеры'));
    expect(rtInput().value).toBe('');
    expect(bwInput().value).toBe('80');

    // Повторное согласие пишет дефолты и не возвращает старые значения.
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(rtInput().value).toBe('');
    expect(bwInput().value).toBe('80');
    const savedState = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    expect(savedState.rtKg).toBe('');
    expect(savedState.bwKg).toBe('80');
    const savedDiag = JSON.parse(localStorage.getItem(DIAG_KEY) as string);
    expect(savedDiag.pinchHoldSec).toBe('');
    expect(savedDiag.painZones).toEqual([]);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(localStorage.getItem(PREF_KEY)).toBeNull();

    view.unmount();
    render(<ArmliftingDiagnosticsHub />);
    expect(rtInput().value).toBe('');
    expect(bwInput().value).toBe('80');
    fireEvent.click(screen.getByText('🔍 Диагностика'));
    expect(document.querySelector('[data-arm="lift-history"]')).toBeNull();
    expect(document.body.textContent).not.toContain('щипок стоп');
    expect(screen.getByLabelText(/Pinch-hold сек/)).toHaveValue('');
  });

  it('импорт профиля сбрасывает value input, повторный выбор срабатывает, профиль не даёт согласие', async () => {
    const payload = JSON.stringify({
      schemaVersion: 1,
      state: { rtKg: '88', bwKg: '92', consent: true },
      diag: { implement: 'rolling_thunder', pinchHoldSec: '40', painZones: ['thumb'] },
    });
    const text = vi.fn(async () => payload);
    const file = { name: 'profile.json', size: payload.length, type: 'application/json', text };
    render(<ArmliftingDiagnosticsHub />);
    const input = document.querySelector('#lift-profile-import') as HTMLInputElement;
    Object.defineProperty(input, 'value', { value: 'profile.json', writable: true, configurable: true });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });

    fireEvent.change(input);
    expect(input.value).toBe('');
    await waitFor(() => expect(text).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.body.textContent).toContain('Профиль импортирован'));
    expect(rtInput().value).toBe('88');
    // Согласие — локальное: consent:true из файла не включает запись и marker '1'.
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DIAG_KEY)).toBeNull();

    fireEvent.change(input);
    await waitFor(() => expect(text).toHaveBeenCalledTimes(2));
  });

  it('исходник: consent-контрол — kit AdChip, нативного checkbox нет', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'ArmliftingDiagnosticsHub.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/<input\b[^>]*\btype\s*=\s*(?:"checkbox"|'checkbox'|\{\s*["']checkbox["']\s*\})/);
    expect(src).not.toContain('type="checkbox"');
    expect(src).toContain('data-arm="lift-consent"');
    expect(src).toContain('data-arm="lift-consent-toggle"');
    expect(src).toContain('aria-label="Согласие на хранение данных здоровья"');
    expect(src).toContain('<AdChip');
  });
  it('отзыв согласия без wipe очищает in-memory; повторное согласие не воскрешает старые данные', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ rtKg: '95', bwKg: '90', consent: true }));
    localStorage.setItem(
      DIAG_KEY,
      JSON.stringify({ implement: 'rolling_thunder', pinchHoldSec: '50', painZones: ['thumb'] }),
    );
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([{ date: '2026-08-01', implement: 'rolling_thunder', weakLink: 'fingers', cause: 'volume' }]),
    );
    // Скрытые ключи другого ARM-хаба под тем же общим marker.
    localStorage.setItem('he_arm_diagnostics_hub_v4', JSON.stringify({ rtKg: '77' }));
    localStorage.setItem('he_arm_diag_redflags', JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem('he_arm_platform_log', JSON.stringify([]));
    localStorage.setItem('he_arm_grip_card_v1', JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' }));
    localStorage.setItem('he_arm_technique_card_v1', JSON.stringify({ cup: true }));
    render(<ArmliftingDiagnosticsHub />);
    expect(rtInput().value).toBe('95');

    // отзыв: in-memory health-значения очищаются, маркер '0'
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(rtInput().value).toBe('');
    expect(bwInput().value).toBe('80');

    // повторное согласие без wipe: старые скрытые ключи удаляются, не воскресают
    fireEvent.click(consentBtn());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(rtInput().value).toBe('');
    expect(bwInput().value).toBe('80');
    const savedState = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    expect(savedState.rtKg).toBe('');
    const savedDiag = JSON.parse(localStorage.getItem(DIAG_KEY) as string);
    expect(savedDiag.pinchHoldSec).toBe('');
    expect(savedDiag.painZones).toEqual([]);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    // Общий marker: после повторного согласия скрытые ключи обоих хабов очищены.
    expect(localStorage.getItem('he_arm_diagnostics_hub_v4')).toBeNull();
    expect(localStorage.getItem('he_arm_diag_redflags')).toBeNull();
    expect(localStorage.getItem('he_arm_platform_log')).toBeNull();
    expect(localStorage.getItem('he_arm_grip_card_v1')).toBeNull();
    expect(localStorage.getItem('he_arm_technique_card_v1')).toBeNull();
  });
  it('маркер отозван другим хабом при смонтированном хабе: запись не идёт, честное сообщение', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ rtKg: '90', bwKg: '85', consent: true }));
    render(<ArmliftingDiagnosticsHub />);
    const before = localStorage.getItem(STORAGE_KEY);
    localStorage.setItem(CONSENT_KEY, '0');
    fireEvent.change(rtInput(), { target: { value: '95' } });
    expect(rtInput().value).toBe('95');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(document.body.textContent).toContain('Согласие ARM отозвано');
  });
  it('legacy marker армлифтинг-хаба мигрирует на общий ключ без потери данных', () => {
    localStorage.setItem('he_armlifting_consent_v1', '1');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ rtKg: '91', bwKg: '90', consent: true }));
    localStorage.setItem(DIAG_KEY, JSON.stringify({ implement: 'rolling_thunder', pinchHoldSec: '40' }));
    render(<ArmliftingDiagnosticsHub />);
    expect(rtInput().value).toBe('91');
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(localStorage.getItem('he_armlifting_consent_v1')).toBeNull();
  });
});

describe('ArmliftingDiagnosticsHub: consent-чип синхронизируется с реальным маркером', () => {
  const chip = () => screen.getByRole('button', { name: 'Согласие на хранение данных здоровья' });

  it('внешний отзыв «0» при смонтированном: чип off на focus, клик снова даёт согласие', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ rtKg: '90', bwKg: '85', consent: true }));
    render(<ArmliftingDiagnosticsHub />);
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(rtInput().value).toBe('90');

    localStorage.setItem(CONSENT_KEY, '0');
    act(() => {
      fireEvent(window, new Event('focus'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(chip().textContent).toContain('Дать согласие на локальное хранение');
    expect(card()?.getAttribute('data-on')).toBe('false');
    expect(rtInput().value).toBe('');

    fireEvent.click(chip());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(chip().textContent).toContain('✓ Согласие дано — выключить');
    expect(card()?.getAttribute('data-on')).toBe('true');
    expect(rtInput().value).toBe('');
  });

  it('внешний отзыв «0» без события: клик по показанному «выключить» отзывает, а не выдаёт согласие заново', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ rtKg: '90', bwKg: '85', consent: true }));
    render(<ArmliftingDiagnosticsHub />);
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(rtInput().value).toBe('90');

    localStorage.setItem(CONSENT_KEY, '0');
    // Чип ещё показывает «выключить» (рендер был до внешнего изменения) → клик отзывает.
    fireEvent.click(chip());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(card()?.getAttribute('data-on')).toBe('false');
    expect(rtInput().value).toBe('');
    // Теперь чип показывает «Дать согласие» → клик даёт согласие и чистит скрытые старые данные.
    fireEvent.click(chip());
    expect(localStorage.getItem(CONSENT_KEY)).toBe('1');
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(card()?.getAttribute('data-on')).toBe('true');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    expect(saved.rtKg).toBe('');
    expect(saved.bwKg).toBe('80');
  });

  it('внешний грант «1» гидратирует сохранённые данные: первая правка не затирает чужой state', () => {
    localStorage.setItem(CONSENT_KEY, '0');
    render(<ArmliftingDiagnosticsHub />);
    const stored = JSON.stringify({ rtKg: '77', bwKg: '85', consent: true });
    localStorage.setItem(STORAGE_KEY, stored);
    localStorage.setItem(CONSENT_KEY, '1');
    act(() => {
      fireEvent(window, new Event('storage'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(rtInput().value).toBe('77');
    fireEvent.change(rtInput(), { target: { value: '78' } });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    expect(saved.rtKg).toBe('78');
    expect(saved.bwKg).toBe('85');
  });

  it('внешнее согласие «1» после монтирования без согласия: чип on на storage, внешний отзыв — на visibilitychange', () => {
    render(<ArmliftingDiagnosticsHub />);
    expect(chip().getAttribute('aria-pressed')).toBe('false');

    localStorage.setItem(CONSENT_KEY, '1');
    act(() => {
      fireEvent(window, new Event('storage'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('true');
    expect(chip().textContent).toContain('✓ Согласие дано — выключить');
    expect(card()?.getAttribute('data-on')).toBe('true');

    localStorage.setItem(CONSENT_KEY, '0');
    act(() => {
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(card()?.getAttribute('data-on')).toBe('false');
  });

  it('маркер очистки истории: после «Очистить историю» показывается состояние «История очищена»', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([{ date: '2026-08-01', implement: 'rolling_thunder', weakLink: 'fingers', cause: 'volume' }]),
    );
    render(<ArmliftingDiagnosticsHub />);
    fireEvent.click(screen.getByText('🔍 Диагностика'));
    expect(document.querySelector('[data-arm="lift-history"]')).not.toBeNull();
    fireEvent.click(screen.getByText(/Очистить историю/));
    expect(document.querySelector('[data-arm="lift-history"]')).toBeNull();
    const cleared = document.querySelector('[data-arm="lift-history-cleared"]');
    expect(cleared).not.toBeNull();
    expect(cleared!.textContent).toContain('История очищена');
  });
});
