/**
 * macrocycle-panel-arm-chrome-2026-12.test.tsx — ARM-волна 3: APK-безопасная
 * хромированная обвязка общей годовой панели MacrocyclePanel.
 *
 * Держит контракт:
 *  - экспорт/печать/копирование идут через core/apk-share (printHtmlApk /
 *    saveTextFileApk / copyOrShareText + честный shareOutcomeLabel), без
 *    window.open / a.download / navigator.clipboard.writeText / execCommand;
 *  - настройки вида: PopupSelect + role="switch" (никаких нативных select/checkbox),
 *    44px тач-цели и та же персистентность he_macrocycle_ui_prefs;
 *  - macrocycle-control-popup: aria-modal + aria-labelledby, начальный фокус,
 *    Escape, Tab-ловушка, возврат фокуса на открывший контрол, Android back;
 *  - ARM-контролы и кнопки годовой сборки — minHeight 44px;
 *  - в ARM-специфичном блоке нет сырых hex (любых).
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MacrocyclePanel } from '../MacrocyclePanel';
import { buildBbMacrocycle, serializeBbMacro } from '../../../../engines/lms/macrocycle.engine';
import { annualPlanFromMacro } from '../../../../engines/annual-training/block-builders.engine';
import { saveAnnualTrainingPlan } from '../../../../engines/annual-training/annual-training-storage';
import { ARM_CONSENT_KEY } from '../../../../engines/arm/arm-consent';
import { ARMLIFT_ANNUAL_SYNC_KEY } from '../../../../engines/arm/armlift-annual-bridge.engine';
import type { ApkShareOutcome } from '../../../../core/apk-share';

const printHtmlApkMock = vi.hoisted(() => vi.fn(async (): Promise<ApkShareOutcome> => 'saved'));
const saveTextFileApkMock = vi.hoisted(() => vi.fn(async (): Promise<ApkShareOutcome> => 'saved'));
const copyOrShareTextMock = vi.hoisted(() => vi.fn(async (): Promise<ApkShareOutcome> => 'copied'));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    printHtmlApk: printHtmlApkMock,
    saveTextFileApk: saveTextFileApkMock,
    copyOrShareText: copyOrShareTextMock,
  };
});

vi.mock('../../../../core/profile-manager', () => ({
  getProfile: () => ({ settings: { personal: { weight: 80, sex: 'male' }, goals: {} } }),
}));

const SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'MacrocyclePanel.tsx'), 'utf8');
const stripComments = (text: string): string =>
  text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\/\/.*$/, ''))
    .join('\n');
const CODE = stripComments(SOURCE);

function seedBbMacro() {
  const macro = buildBbMacrocycle({ level: 'advanced', totalWeeks: 12, trainingFocus: 'hypertrophy' });
  localStorage.setItem('he_bb_macro', serializeBbMacro(macro));
  return macro;
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  printHtmlApkMock.mockReset();
  printHtmlApkMock.mockResolvedValue('saved');
  saveTextFileApkMock.mockReset();
  saveTextFileApkMock.mockResolvedValue('saved');
  copyOrShareTextMock.mockReset();
  copyOrShareTextMock.mockResolvedValue('copied');
});

describe('MacrocyclePanel — APK-safe source guards', () => {
  it('нет нативных опасных API: window.open / a.download / clipboard.writeText / select / checkbox', () => {
    expect(CODE).not.toMatch(/window\.open\s*\(/);
    expect(CODE).not.toMatch(/a\.download\s*=/);
    expect(CODE).not.toMatch(/navigator\.clipboard\.writeText/);
    expect(CODE).not.toContain('execCommand');
    expect(CODE).not.toMatch(/<select\b/);
    expect(CODE).not.toMatch(/<input\b[^>]*type\s*=\s*(?:"|'|\{\s*["'])checkbox/);
  });

  it('экспорт идёт через core/apk-share + useAndroidBackHandler подключён к попапу', () => {
    expect(SOURCE).toMatch(/import \{[^}]*printHtmlApk[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(SOURCE).toMatch(/import \{[^}]*copyOrShareText[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(SOURCE).toMatch(/import \{[^}]*saveTextFileApk[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(SOURCE).toMatch(/import \{[^}]*shareOutcomeLabel[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(SOURCE).toMatch(/useAndroidBackHandler\(activePopup !== null/);
    expect(SOURCE).toContain('aria-modal="true"');
    expect(SOURCE).toContain('aria-labelledby={CONTROL_POPUP_TITLE_ID}');
    expect(SOURCE).toMatch(/role="switch"\s+aria-checked=\{uiPrefs\.showIcons\}/);
    expect(SOURCE).not.toContain('--macro-card-border');
  });

  it('ARM-специфичный блок без сырых hex; годовые кнопки ≥44px', () => {
    const armStart = SOURCE.match(/b\.ref\.kind === 'ARM' &&\s*\(\(\) => \{/)?.index ?? -1;
    const armEnd = SOURCE.indexOf("b.ref.kind === 'BB' && (", armStart);
    expect(armStart).toBeGreaterThan(0);
    expect(armEnd).toBeGreaterThan(armStart);
    const armBlock = SOURCE.slice(armStart, armEnd);
    expect(armBlock).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const annualStart = SOURCE.indexOf('{/* 🧩 Сборка года по конструкторам');
    const annualEnd = SOURCE.indexOf('{/* 📖 Обоснование (rationale)');
    expect(annualStart).toBeGreaterThan(0);
    expect(annualEnd).toBeGreaterThan(annualStart);
    const annualRegion = SOURCE.slice(annualStart, annualEnd);
    const low = Array.from(annualRegion.matchAll(/minHeight:\s*(\d+)/g))
      .map((m) => Number(m[1]))
      .filter((n) => n < 44);
    expect(low).toEqual([]);
  });
});

describe('MacrocyclePanel — выдача через core/apk-share', () => {
  it('«📋 Сводка» → copyOrShareText, флеш и честный статус', async () => {
    seedBbMacro();
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByText('📋 Сводка'));
    await waitFor(() => expect(copyOrShareTextMock).toHaveBeenCalledTimes(1));
    const [text, title] = copyOrShareTextMock.mock.calls[0] as unknown as [string, string];
    expect(text).toContain('Макроцикл: 12 нед');
    expect(title).toBe('Макроцикл');
    await waitFor(() => expect(screen.getByText('✅ Сводка скопирована')).toBeTruthy());
    expect(screen.getByText('📋 Скопировано')).toBeTruthy();
  });

  it('«📋 Сводка» при shared: «Отправлено», без ложной «Скопирована»', async () => {
    copyOrShareTextMock.mockResolvedValueOnce('shared');
    seedBbMacro();
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByText('📋 Сводка'));
    await waitFor(() => expect(copyOrShareTextMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: /Отправлено/ })).toBeTruthy());
    expect(screen.queryByText(/Скопирована/)).toBeNull();
    expect(screen.queryByText(/Скопировано/)).toBeNull();
  });

  it('«📅 Календарь (.ics)» → saveTextFileApk с ICS и MIME, статус исхода', async () => {
    seedBbMacro();
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByText('📅 Календарь (.ics)'));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [name, ics, mime] = saveTextFileApkMock.mock.calls[0] as unknown as [string, string, string];
    expect(name).toBe('macrocycle.ics');
    expect(mime).toBe('text/calendar;charset=utf-8');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    await waitFor(() => expect(screen.getByText('💾 Сохранено')).toBeTruthy());
  });

  it('«🖨 Печать макроцикла» → printHtmlApk, без window.open', async () => {
    seedBbMacro();
    const openSpy = vi.spyOn(window, 'open');
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByText('🖨 Печать макроцикла'));
    await waitFor(() => expect(printHtmlApkMock).toHaveBeenCalledTimes(1));
    const [html, filename] = printHtmlApkMock.mock.calls[0] as unknown as [string, string];
    expect(html).toContain('Годовой макроцикл');
    expect(filename).toMatch(/^macrocycle-\d{4}-\d{2}-\d{2}\.html$/);
    expect(openSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('💾 Сохранено')).toBeTruthy());
    openSpy.mockRestore();
  });

  it('«🖨 Сводка (PDF)» годового плана → printHtmlApk с HTML плана', async () => {
    const macro = seedBbMacro();
    saveAnnualTrainingPlan(annualPlanFromMacro(macro, { daysPerWeek: 4, level: 'advanced' }));
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByText('🖨 Сводка (PDF)'));
    await waitFor(() => expect(printHtmlApkMock).toHaveBeenCalledTimes(1));
    const [html, filename] = printHtmlApkMock.mock.calls[0] as unknown as [string, string];
    expect(html).toContain('Годовой план по конструкторам');
    expect(filename).toMatch(/^macrocycle-year-\d{4}-\d{2}-\d{2}\.html$/);
    await waitFor(() => expect(screen.getByText('💾 Сохранено')).toBeTruthy());
  });

  it('«💾 Сохранить» при ошибке хранилища показывает «Не сохранено», не «Сохранено»', async () => {
    seedBbMacro();
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);
    const setItemSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    fireEvent.click(screen.getByText('💾 Сохранить'));
    await waitFor(() => expect(screen.getByTestId('macro-save-error')).toBeTruthy());
    expect(screen.getByText(/Не сохранено: хранилище недоступно/)).toBeTruthy();
    expect(screen.queryByText('✅ Сохранено')).toBeNull();
    setItemSpy.mockRestore();
  });

  it('failed-исход не врёт: честный статус «⚠ Не удалось»', async () => {
    printHtmlApkMock.mockResolvedValueOnce('failed');
    seedBbMacro();
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByText('🖨 Печать макроцикла'));
    await waitFor(() => expect(screen.getByText('⚠ Не удалось')).toBeTruthy());
    expect(screen.queryByText('💾 Сохранено')).toBeNull();
  });
});

describe('MacrocyclePanel — UI prefs без нативных контролов', () => {
  it('Плотность/Контраст (PopupSelect) и Иконки фаз (role=switch) меняют и сохраняют he_macrocycle_ui_prefs', async () => {
    seedBbMacro();
    const { container } = render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /Вид/ }));
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();

    const density = screen.getByRole('button', { name: /Плотность/ });
    expect(density.tagName).toBe('BUTTON');
    fireEvent.click(density);
    fireEvent.click(screen.getByRole('button', { name: 'Компактная' }));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_macrocycle_ui_prefs') || '{}').density).toBe('compact');
    });
    expect(screen.getByRole('button', { name: /Плотность\s+Компактная/ })).toBeTruthy();

    const contrast = screen.getByRole('button', { name: /Контраст/ });
    expect(contrast.tagName).toBe('BUTTON');
    fireEvent.click(contrast);
    fireEvent.click(screen.getByRole('button', { name: 'Высокий' }));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_macrocycle_ui_prefs') || '{}').contrast).toBe('high');
    });
    expect(screen.getByRole('button', { name: /Контраст\s+Высокий/ })).toBeTruthy();

    const sw = screen.getByRole('switch', { name: 'Иконки фаз' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(sw.style.minHeight).toBe('44px');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_macrocycle_ui_prefs') || '{}')).toEqual({
        density: 'compact',
        contrast: 'high',
        showIcons: false,
      });
    });
  });
});

describe('MacrocyclePanel — macrocycle-control-popup a11y', () => {
  it('aria-modal/aria-labelledby, начальный фокус на активной опции, Tab-ловушка, Escape и возврат фокуса', () => {
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    const opener = screen.getByRole('button', { name: /Уровень спортсмена/ });
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: /Уровень спортсмена/ });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.getAttribute('tabindex')).toBe('-1');

    const initial = document.activeElement as HTMLElement;
    expect(dialog.contains(initial)).toBe(true);
    expect(initial.className).toContain('is-active');

    const buttons = Array.from(dialog.querySelectorAll('button'));
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    last.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    first.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Уровень спортсмена/ })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('duration: фокус на input, «Готово» закрывает и возвращает фокус на карточку', () => {
    render(<MacrocyclePanel level="advanced" goal="bodybuilding" onApplyCycle={() => {}} />);

    const opener = screen.getByRole('button', { name: /Горизонт/ });
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: /Горизонт планирования/ });
    const input = dialog.querySelector('input[type="number"]') as HTMLInputElement;
    expect(document.activeElement).toBe(input);

    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(screen.queryByRole('dialog', { name: /Горизонт планирования/ })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

describe('MacrocyclePanel — ARM touch targets', () => {
  it('кнопки ARM-конфига (включая «Применить цикл» и RIR-паритет) имеют minHeight 44px', async () => {
    render(<MacrocyclePanel level="II-KMS" goal="powerlifting" onApplyCycle={() => {}} />);
    fireEvent.click(screen.getByText('Построить макроцикл'));
    await waitFor(() => expect(screen.getByText('Сборка года по конструкторам')).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/^Блок .*недели 1-/));
    await waitFor(() => expect(screen.getByText('💪 Арм (арм-авто)')).toBeTruthy());
    fireEvent.click(screen.getByText('💪 Арм (арм-авто)'));
    await waitFor(() => expect(screen.getByText(/Конструктор блока изменён на .*Арм/)).toBeTruthy());

    const config = document.querySelector('.macrocycle-annual-block-config') as HTMLElement;
    expect(config).toBeTruthy();
    const sized = Array.from(config.querySelectorAll('button')).filter((b) => (b as HTMLElement).style.minHeight);
    expect(sized.length).toBeGreaterThan(4);
    for (const b of sized) {
      expect(parseFloat((b as HTMLElement).style.minHeight)).toBeGreaterThanOrEqual(44);
    }

    const applyBtn = screen.getByRole('button', { name: 'Применить цикл' });
    expect(applyBtn.style.minHeight).toBe('44px');
    const rirBtn = screen.getByRole('button', { name: 'PRO-5 RIR-паритет' });
    expect(rirBtn.style.minHeight).toBe('44px');
    expect(screen.getByLabelText('Переместить блок влево').style.minWidth).toBe('44px');
    expect(screen.getByLabelText('Переместить блок вправо').style.minWidth).toBe('44px');
  });
});

async function openArmBlockForOverlay(): Promise<void> {
  render(<MacrocyclePanel level="II-KMS" goal="powerlifting" onApplyCycle={() => {}} />);
  fireEvent.click(screen.getByText('Построить макроцикл'));
  await waitFor(() => expect(screen.getByText('Сборка года по конструкторам')).toBeTruthy());
  fireEvent.click(screen.getByLabelText(/^Блок .*недели 1-/));
  await waitFor(() => expect(screen.getByText('💪 Арм (арм-авто)')).toBeTruthy());
  fireEvent.click(screen.getByText('💪 Арм (арм-авто)'));
  await waitFor(() => expect(screen.getByText(/Конструктор блока изменён на .*Арм/)).toBeTruthy());
}

describe('MacrocyclePanel — armlift annual overlay (read-only)', () => {
  it('показывает компактный ориентир из he_armlift_annual_sync_v1 для ARM-блока', async () => {
    localStorage.setItem(ARM_CONSENT_KEY, '1');
    localStorage.setItem(
      ARMLIFT_ANNUAL_SYNC_KEY,
      JSON.stringify({
        updatedAt: '2026-12-01T00:00:00.000Z',
        startWeek: 3,
        weeks: [
          { week: 3, focus: ['thumb', 'pronation'], note: 'Армлифтинг спец: Rolling Thunder' },
          { week: 4, focus: [], note: 'Армлифтинг: поддержание фаз' },
        ],
      }),
    );
    await openArmBlockForOverlay();
    const overlay = document.querySelector('[data-arm="armlift-annual-overlay"]') as HTMLElement | null;
    expect(overlay).toBeTruthy();
    expect(overlay!.textContent).toContain('старт с нед 3');
    expect(overlay!.textContent).toContain('thumb, pronation');
    expect(overlay!.textContent).toContain('Армлифтинг спец: Rolling Thunder');
    expect(overlay!.textContent).toMatch(/учтено как ориентир для ARM-блока/i);
  });

  it('без overlay блок ориентира отсутствует', async () => {
    await openArmBlockForOverlay();
    expect(document.querySelector('[data-arm="armlift-annual-overlay"]')).toBeNull();
  });

  it('без согласия ARM overlay не читается и не показывается', async () => {
    localStorage.setItem(
      ARMLIFT_ANNUAL_SYNC_KEY,
      JSON.stringify({ startWeek: 3, weeks: [{ week: 3, focus: ['thumb'], note: 'Армлифтинг спец: RT' }] }),
    );
    await openArmBlockForOverlay();
    expect(document.querySelector('[data-arm="armlift-annual-overlay"]')).toBeNull();
  });
});
