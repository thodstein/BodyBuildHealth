/**
 * ta-wave5-apk-share-2026-12.test.tsx — Волна 5 после повторного аудита:
 * P0-паритет с BB-Auto — весь экспорт/печать/шаринг SS идут через core/apk-share
 * (native → Documents+Share), без window.open / a.download / clipboard.writeText.
 *
 * Покрытие:
 *  - Constructor: JSON, печать, Telegram, XLSX (xlsx + fallback xls + fail), статусы;
 *  - PlanView: печать (вкл. demoBlocked guard), Telegram, копирование отчёта/дайджеста;
 *  - CalendarCard: onExportIcs async false/true и default downloadStrengthIcs;
 *  - движок: downloadStrengthCsv/Ics/Xlsx (outcomes mocked apk-share).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthCalendarCard } from '../StrengthCalendarCard';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  downloadStrengthCsv,
  downloadStrengthIcs,
  downloadStrengthXlsx,
} from '../../../../engines/strength-sport/strength-sport-export';
import type { StrengthSportPlan, StrengthSportInput } from '../../../../engines/strength-sport/strength-sport.types';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveCsvApk: vi.fn(),
  saveBlobApk: vi.fn(),
  copyOrShareText: vi.fn(),
  shareOutcomeLabel: vi.fn((o: string) =>
    o === 'shared'
      ? '📤 Отправлено'
      : o === 'saved'
        ? '💾 Сохранено'
        : o === 'copied'
          ? '📋 Скопировано'
          : '⚠ Не удалось',
  ),
}));

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: share.printHtmlApk,
  saveTextFileApk: share.saveTextFileApk,
  saveCsvApk: share.saveCsvApk,
  saveBlobApk: share.saveBlobApk,
  copyOrShareText: share.copyOrShareText,
  shareOutcomeLabel: share.shareOutcomeLabel,
}));

const PLAN_KEY = 'he_strength_sport_plan_v1';
const WL_WORKMAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function buildPlan(over: Partial<StrengthSportInput> & Record<string, unknown> = {}): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: WL_WORKMAX,
    ...over,
  } as StrengthSportInput) as StrengthSportPlan;
}

function renderView(plan: StrengthSportPlan, overrides: Record<string, unknown> = {}) {
  const props: any = {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 3,
    bodyweight: 80,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: 0,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
    onMedleyChange: vi.fn(),
    annual: null,
    onAnnualChange: vi.fn(),
    annualCycleSel: null,
    onAnnualCycleSel: vi.fn(),
    rankedCycles: [],
    msg: '',
    setMsg: vi.fn(),
    seasonGppWeeks: 4,
    setSeasonGppWeeks: vi.fn(),
    seasonTransWeeks: 2,
    setSeasonTransWeeks: vi.fn(),
    onExportProgram: vi.fn(),
    onBuildSeason: vi.fn(),
    onBuildAnnualFromCycles: vi.fn(),
    ...overrides,
  };
  const Wrapper = () => {
    const [msg, setMsg] = React.useState('');
    return <StrengthSportPlanView {...props} msg={msg} setMsg={setMsg} />;
  };
  return { ...render(<Wrapper />), props };
}

function openSection(container: HTMLElement, title: string) {
  const el = Array.from(container.querySelectorAll('section')).find((s) => (s.textContent || '').includes(title));
  if (!el) throw new Error(`Секция не найдена: ${title}`);
  const head = el.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  return el;
}

async function openExportStep(container: HTMLElement) {
  await waitFor(
    () => {
      const b = container.querySelector('[data-ss="steps"] button[data-step="export"]') as HTMLButtonElement | null;
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
    { timeout: 5000 },
  );
  fireEvent.click(container.querySelector('[data-ss="steps"] button[data-step="export"]')!);
  await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
}

let openSpy: ReturnType<typeof vi.fn>;
const origOpen = window.open;

beforeEach(() => {
  localStorage.clear();
  share.printHtmlApk.mockReset().mockResolvedValue('saved');
  share.saveTextFileApk.mockReset().mockResolvedValue('saved');
  share.saveCsvApk.mockReset().mockResolvedValue('saved');
  share.saveBlobApk.mockReset().mockResolvedValue('saved');
  share.copyOrShareText.mockReset().mockResolvedValue('copied');
  share.shareOutcomeLabel.mockClear();
  openSpy = vi.fn();
  window.open = openSpy as any;
});

afterEach(() => {
  cleanup();
  window.open = origOpen;
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Constructor: экспорт/печать/шаринг → core/apk-share', () => {
  it('JSON: saveTextFileApk(.json, application/json); saved → успех, failed → предупреждение', async () => {
    const plan = buildPlan();
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    const { container } = render(<StrengthSportConstructor />);
    await openExportStep(container);

    fireEvent.click(screen.getByText(/📦 JSON/));
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('JSON сохранён'),
    );
    expect(share.saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, json, mime] = share.saveTextFileApk.mock.calls[0];
    expect(name).toBe(`strength-plan-${plan.id}.json`);
    expect(mime).toBe('application/json');
    expect(String(json)).toContain('"weeksData"');

    share.saveTextFileApk.mockResolvedValueOnce('failed');
    fireEvent.click(screen.getByText(/📦 JSON/));
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('⚠ JSON не сохранён'),
    );
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('Печать: printHtmlApk(html, strength-plan-<id>.html, digest); saved/failed → сообщения', async () => {
    const plan = buildPlan();
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    const { container } = render(<StrengthSportConstructor />);
    await openExportStep(container);

    const printBtn = screen.getByRole('button', { name: /🖨 Печать/ }) as HTMLButtonElement;
    fireEvent.click(printBtn);
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = share.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('Методика тренинга');
    expect(filename).toBe(`strength-plan-${plan.id}.html`);
    expect(String(fallback)).toContain('#strength-');
    await waitFor(() => expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Печать'));
    expect(openSpy).not.toHaveBeenCalled();

    share.printHtmlApk.mockResolvedValueOnce('failed');
    fireEvent.click(printBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('⚠ Не удалось напечатать план'),
    );
  });

  it('Telegram: copyOrShareText(t.me/share/url, "Telegram") и статусы; window.open не вызывается', async () => {
    const plan = buildPlan();
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    const { container } = render(<StrengthSportConstructor />);
    await openExportStep(container);

    const tg = screen.getByRole('button', { name: /Поделиться в Telegram/ }) as HTMLButtonElement;
    fireEvent.click(tg);
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    const [url, title] = share.copyOrShareText.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/t\.me\/share\/url\?/);
    expect(String(url)).toContain('strength-');
    expect(title).toBe('Telegram');
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain(
        'Ссылка скопирована — вставьте в Telegram',
      ),
    );
    expect(openSpy).not.toHaveBeenCalled();

    share.copyOrShareText.mockResolvedValueOnce('shared');
    fireEvent.click(tg);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Ссылка отправлена'),
    );

    share.copyOrShareText.mockResolvedValueOnce('failed');
    fireEvent.click(tg);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain(
        '⚠ Не удалось поделиться ссылкой',
      ),
    );
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('XLSX: saved → «XLSX сохранён»; failed xlsx → HTML-XLS «XLS сохранён (HTML)»; оба failed → ошибка', async () => {
    const plan = buildPlan();
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    const { container } = render(<StrengthSportConstructor />);
    await openExportStep(container);

    const xlsxBtn = screen.getByRole('button', { name: /📗 XLSX/ }) as HTMLButtonElement;
    fireEvent.click(xlsxBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('XLSX сохранён'),
    );
    expect(share.saveBlobApk).toHaveBeenCalledTimes(1);
    const [xlsxName, blob] = share.saveBlobApk.mock.calls[0];
    expect(xlsxName).toBe(`strength_${plan.mode}_${plan.weeks}w.xlsx`);
    expect((blob as Blob).type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    share.saveBlobApk.mockResolvedValueOnce('failed');
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    fireEvent.click(xlsxBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('XLS сохранён (HTML)'),
    );
    expect(share.saveTextFileApk).toHaveBeenCalledWith(
      `strength_${plan.mode}_${plan.weeks}w.xls`,
      expect.stringContaining('<table'),
      'application/vnd.ms-excel',
    );

    share.saveBlobApk.mockResolvedValueOnce('failed');
    share.saveTextFileApk.mockResolvedValueOnce('failed');
    fireEvent.click(xlsxBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('⚠ XLSX/XLS не сохранён'),
    );
  });
});

describe('PlanView: печать, Telegram и копирование идут через apk-share', () => {
  it('Печать: printHtmlApk с fallback-дайджестом; saved → готово, failed → предупреждение; demoBlocked блокирует', async () => {
    const plan = buildPlan();
    const { container } = renderView(plan);
    const exp = openSection(container, 'Экспорт и шаринг');

    fireEvent.click(within(exp).getByRole('button', { name: /🖨 Печать/ }));
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = share.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('Методика тренинга');
    expect(filename).toBe(`strength-plan-${plan.id}.html`);
    expect(String(fallback)).toContain('#strength-');
    await waitFor(() => expect(container.textContent || '').toContain('🖨 Печать готова'));
    expect(openSpy).not.toHaveBeenCalled();

    share.printHtmlApk.mockResolvedValueOnce('failed');
    fireEvent.click(within(exp).getByRole('button', { name: /🖨 Печать/ }));
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(container.textContent || '').toContain('⚠ Не удалось напечатать план'));

    // P0-3: demoBlocked — кнопка disabled, printHtmlApk не вызывается.
    cleanup();
    share.printHtmlApk.mockClear();
    const demo = buildPlan();
    delete (demo as any).workMax.snatch;
    if ((demo as any).inputSnapshot?.workMax) delete (demo as any).inputSnapshot.workMax.snatch;
    const second = renderView(demo);
    const exp2 = openSection(second.container, 'Экспорт и шаринг');
    const btn = within(exp2).getByRole('button', { name: /🖨 Печать/ }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(share.printHtmlApk).not.toHaveBeenCalled();
  });

  it('Telegram: copyOrShareText(t.me/share/url), статус; window.open не вызывается', async () => {
    const plan = buildPlan();
    const { container } = renderView(plan);
    const exp = openSection(container, 'Экспорт и шаринг');

    share.copyOrShareText.mockResolvedValueOnce('copied');
    fireEvent.click(within(exp).getByRole('button', { name: /Поделиться в Telegram/ }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    const [url, title] = share.copyOrShareText.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/t\.me\/share\/url\?/);
    expect(title).toBe('Telegram');
    await waitFor(() => expect(container.textContent || '').toContain('вставьте в Telegram'));
    expect(openSpy).not.toHaveBeenCalled();

    share.copyOrShareText.mockResolvedValueOnce('failed');
    fireEvent.click(within(exp).getByRole('button', { name: /Поделиться в Telegram/ }));
    await waitFor(() => expect(container.textContent || '').toContain('⚠ Не удалось поделиться ссылкой'));
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('копирование отчёта/дайджеста: copyText → true «Скопировано» / false «⚠ Не удалось скопировать»', async () => {
    const plan = buildPlan();
    const { container } = renderView(plan);
    const exp = openSection(container, 'Экспорт и шаринг');

    share.copyOrShareText.mockResolvedValueOnce('copied');
    fireEvent.click(within(exp).getByRole('button', { name: '⎙ Копировать' }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    expect(String(share.copyOrShareText.mock.calls[0][0])).toContain('weightlifting');
    await waitFor(() => expect(container.textContent || '').toContain('Скопировано'));

    share.copyOrShareText.mockResolvedValueOnce('copied');
    fireEvent.click(within(exp).getByRole('button', { name: /📋 Дайджест/ }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(2));
    expect(String(share.copyOrShareText.mock.calls[1][0])).toContain('Стронг+ТА');

    share.copyOrShareText.mockResolvedValueOnce('failed');
    fireEvent.click(within(exp).getByRole('button', { name: /📋 Дайджест/ }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(container.textContent || '').toContain('⚠ Не удалось скопировать'));
  });
});

describe('CalendarCard: .ics через apk-share и честный статус onExportIcs', () => {
  it('onExportIcs async false → «⚠ .ics не сформирован»; true → «Файл .ics сформирован»', async () => {
    const plan = buildPlan();
    const onExportIcs = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { container } = render(<StrengthCalendarCard plan={plan} onExportIcs={onExportIcs} />);
    openSection(container, 'Календарь плана');
    const btn = container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() =>
      expect(container.querySelector('[data-calendar-ics-status]')?.textContent || '').toContain(
        '⚠ .ics не сформирован',
      ),
    );
    fireEvent.click(btn);
    await waitFor(() =>
      expect(container.querySelector('[data-calendar-ics-status]')?.textContent || '').toContain(
        'Файл .ics сформирован',
      ),
    );
    expect(onExportIcs).toHaveBeenCalledTimes(2);
  });

  it('без onExportIcs → downloadStrengthIcs → saveTextFileApk(.ics, text/calendar); failed → warning', async () => {
    const plan = buildPlan();
    const { container } = render(<StrengthCalendarCard plan={plan} />);
    openSection(container, 'Календарь плана');
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    fireEvent.click(container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement);
    await waitFor(() =>
      expect(container.querySelector('[data-calendar-ics-status]')?.textContent || '').toContain(
        'Файл .ics сформирован',
      ),
    );
    expect(share.saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, ics, mime] = share.saveTextFileApk.mock.calls[0];
    expect(name).toMatch(/^strength_weightlifting_2w\.ics$/);
    expect(String(ics)).toContain('BEGIN:VCALENDAR');
    expect(mime).toBe('text/calendar;charset=utf-8');

    share.saveTextFileApk.mockResolvedValueOnce('failed');
    fireEvent.click(container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement);
    await waitFor(() =>
      expect(container.querySelector('[data-calendar-ics-status]')?.textContent || '').toContain(
        '⚠ .ics не сформирован',
      ),
    );
  });
});

describe('Движок выдачи: downloadStrengthCsv/Ics/Xlsx → apk-share outcomes', () => {
  const plan = buildPlan();

  it('CSV/ICS: saved/shared/copied → true, failed → false', async () => {
    share.saveCsvApk.mockResolvedValueOnce('saved');
    await expect(downloadStrengthCsv(plan)).resolves.toBe(true);
    expect(share.saveCsvApk).toHaveBeenCalledWith(
      `strength_${plan.mode}_${plan.weeks}w.csv`,
      expect.stringContaining('Неделя'),
    );
    share.saveCsvApk.mockResolvedValueOnce('failed');
    await expect(downloadStrengthCsv(plan)).resolves.toBe(false);

    share.saveTextFileApk.mockResolvedValueOnce('saved');
    await expect(downloadStrengthIcs(plan, '2027-01-04')).resolves.toBe(true);
    expect(share.saveTextFileApk).toHaveBeenCalledWith(
      `strength_${plan.mode}_${plan.weeks}w.ics`,
      expect.stringContaining('BEGIN:VCALENDAR'),
      'text/calendar;charset=utf-8',
    );
    share.saveTextFileApk.mockResolvedValueOnce('failed');
    await expect(downloadStrengthIcs(plan)).resolves.toBe(false);
  });

  it('XLSX: blob saved → "xlsx"; blob failed → HTML-XLS "xls"; оба failed → false', async () => {
    share.saveBlobApk.mockResolvedValueOnce('saved');
    await expect(downloadStrengthXlsx(plan)).resolves.toBe('xlsx');
    expect(share.saveBlobApk.mock.calls[0][0]).toBe(`strength_${plan.mode}_${plan.weeks}w.xlsx`);
    expect((share.saveBlobApk.mock.calls[0][1] as Blob).size).toBeGreaterThan(500);

    share.saveBlobApk.mockResolvedValueOnce('failed');
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    await expect(downloadStrengthXlsx(plan)).resolves.toBe('xls');
    const lastTextCall = share.saveTextFileApk.mock.calls.at(-1)!;
    expect(lastTextCall[0]).toBe(`strength_${plan.mode}_${plan.weeks}w.xls`);
    expect(lastTextCall[2]).toBe('application/vnd.ms-excel');

    share.saveBlobApk.mockResolvedValueOnce('failed');
    share.saveTextFileApk.mockResolvedValueOnce('failed');
    await expect(downloadStrengthXlsx(plan)).resolves.toBe(false);
  });
});
