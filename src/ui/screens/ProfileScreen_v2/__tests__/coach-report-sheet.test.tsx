/**
 * coach-report-sheet.test.tsx — лист отчёта по атлету в профиле тренера.
 *
 * Проверяем то, что видит тренер:
 *  • заметки фильтруются по ЛОКАЛЬНОМУ дню createdAt, а не по UTC-срезу;
 *  • ошибка чтения базы — честная ошибка с «Повторить», а не пустой отчёт;
 *  • периоды 7/30/90д и свой диапазон с проверкой дат; на стыке лет — с годом;
 *  • выполнение недели видно даже без тренировок;
 *  • CSV экранируется и гасит формулы; подпись печати в APK честная;
 *  • pre доступен с клавиатуры (tabIndex/aria-label), исход — role=status.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';

const dbMock = vi.hoisted(() => ({
  readSpaceStores: vi.fn(async (_spaceId: string) => ({}) as Record<string, unknown[]>),
}));

vi.mock('../../../../core/db', () => ({
  readSpaceStores: (spaceId: string) => dbMock.readSpaceStores(spaceId),
  writeSpaceStores: vi.fn(async () => undefined),
  spaceDbRecordCount: vi.fn(async () => 0),
  listSpaceDatabaseIds: vi.fn(async () => null),
}));

const shareMock = vi.hoisted(() => ({
  saved: [] as { name: string; text: string; mime?: string }[],
  printed: [] as string[],
  copied: [] as string[],
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    shareMock.saved.push({ name, text, mime });
    return 'saved';
  }),
  printHtmlApk: vi.fn(async (html: string, name: string) => {
    shareMock.printed.push(`${name}\n${html}`);
    return 'saved';
  }),
  copyOrShareText: vi.fn(async (text: string) => {
    shareMock.copied.push(text);
    return 'copied';
  }),
  shareOutcomeLabel: (o: string) => `[${o}]`,
}));

import { CoachReportSheet, customCoachReportPeriod, presetCoachReportPeriod } from '../CoachReportSheet';
import { addCoachAthlete, emptyCoachState } from '../../../../engines/coach/coach-mode.engine';
import { addCoachNote, emptyCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { resetAppPlatformCache } from '../../../../core/app-platform';

const makeAthlete = (name = 'Иван') => addCoachAthlete(emptyCoachState(), { name }, { id: 'a1' }).athlete!;

beforeEach(() => {
  dbMock.readSpaceStores.mockReset();
  dbMock.readSpaceStores.mockResolvedValue({});
  shareMock.saved.length = 0;
  shareMock.printed.length = 0;
  shareMock.copied.length = 0;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('периоды отчёта', () => {
  it('7д на стыке лет подписывает неделю с годами, в пределах года — без них', () => {
    const cross = presetCoachReportPeriod('7d', '2026-01-01');
    expect(cross.from).toBe('2025-12-29');
    expect(cross.to).toBe('2026-01-04');
    expect(cross.label).toBe('неделя 29.12.2025–04.01.2026');
    const same = presetCoachReportPeriod('7d', '2026-11-05');
    expect(same).toMatchObject({ from: '2026-11-02', to: '2026-11-08', label: 'неделя 02.11–08.11' });
  });

  it('30д/90д считают диапазон и на стыке лет добавляют годы', () => {
    const d30 = presetCoachReportPeriod('30d', '2026-01-04');
    expect(d30.from).toBe('2025-12-06');
    expect(d30.to).toBe('2026-01-04');
    expect(d30.label).toBe('30 дней 06.12.2025–04.01.2026');
    const d90 = presetCoachReportPeriod('90d', '2026-04-01');
    expect(d90.from).toBe('2026-01-02');
    expect(d90.to).toBe('2026-04-01');
    expect(d90.label).toBe('90 дней 02.01–01.04');
  });

  it('свой период отклоняет пустые, несуществующие и перевёрнутые даты', () => {
    expect(customCoachReportPeriod('', '2026-12-31').error).toBeTruthy();
    expect(customCoachReportPeriod('2026-01-01', '').error).toBeTruthy();
    const bad = customCoachReportPeriod('2026-02-31', '2026-03-10');
    expect(bad.period).toBeNull();
    expect(bad.error).toContain('календарной');
    const reversed = customCoachReportPeriod('2026-12-31', '2026-01-01');
    expect(reversed.period).toBeNull();
    expect(reversed.error).toContain('позже');
    const ok = customCoachReportPeriod('2026-01-01', '2026-01-31');
    expect(ok.error).toBeNull();
    expect(ok.period).toEqual({
      from: '2026-01-01',
      to: '2026-01-31',
      label: 'свой период 01.01.2026–31.01.2026',
    });
    const future = customCoachReportPeriod('2026-01-01', shiftIsoDate(localIsoDate(), 10));
    expect(future.period).toBeNull();
    expect(future.error).toContain('будущем');
    const tooLong = customCoachReportPeriod('2020-01-01', '2025-12-31');
    expect(tooLong.period).toBeNull();
    expect(tooLong.error).toContain('366');
  });
});

describe('отчёт: заметки по локальному дню', () => {
  it('заметка, созданная в начале недели по местному времени, попадает в неделю', async () => {
    const athlete = makeAthlete();
    const now = new Date();
    const dow = (now.getDay() + 6) % 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow, 0, 15, 0, 0);
    const iso = monday.toISOString();
    const expectedLocalDay = localIsoDate(monday);
    const notes = addCoachNote(
      emptyCoachNotes(),
      { title: 'Сон', body: 'Проверка локального дня', athleteId: 'a1' },
      { id: 'n1', now: iso },
    ).store.items;

    const { container } = render(
      <CoachReportSheet athlete={athlete} spaceId="asp_a1" notes={notes} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => {
      const text = container.querySelector('[data-coach="report-text"]')?.textContent ?? '';
      expect(text).toContain('Проверка локального дня');
      expect(text).toContain(expectedLocalDay);
    });
  });
});

describe('отчёт: ошибка чтения и повтор', () => {
  it('ошибка чтения базы: ошибка с «Повторить», а не пустой отчёт; повтор собирает отчёт', async () => {
    dbMock.readSpaceStores.mockRejectedValueOnce(new Error('db down'));
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-error"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="report-error"]')?.textContent).toContain('Не удалось прочитать');
    expect(container.querySelector('[data-coach="report-error"]')?.getAttribute('role')).toBe('alert');
    expect(container.querySelector('[data-coach="report-text"]')).toBeNull();
    expect(container.querySelector('[data-coach="report-print"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-coach="report-retry"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="report-error"]')).toBeNull();
  });
});

describe('отчёт: периоды в интерфейсе', () => {
  it('свой период: ошибка при перевёрнутых датах, затем отчёт по диапазону', async () => {
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());

    fireEvent.click(container.querySelector('[data-coach="report-period-custom"]') as HTMLElement);
    const from = container.querySelector('[data-coach="report-custom-from"]') as HTMLInputElement;
    const to = container.querySelector('[data-coach="report-custom-to"]') as HTMLInputElement;
    fireEvent.change(from, { target: { value: '2026-12-31' } });
    fireEvent.change(to, { target: { value: '2026-01-01' } });
    expect(container.querySelector('[data-coach="report-period-error"]')?.textContent).toContain('позже');
    expect(container.querySelector('[data-coach="report-period-error"]')?.getAttribute('role')).toBe('alert');
    expect(container.querySelector('[data-coach="report-text"]')).toBeNull();

    // Будущая дата окончания отклоняется: отчёт строится по прошедшим дням.
    fireEvent.change(from, { target: { value: '2026-01-01' } });
    fireEvent.change(to, { target: { value: shiftIsoDate(localIsoDate(), 5) } });
    expect(container.querySelector('[data-coach="report-period-error"]')?.textContent).toContain('будущем');
    expect(container.querySelector('[data-coach="report-text"]')).toBeNull();

    fireEvent.change(from, { target: { value: '2025-01-01' } });
    fireEvent.change(to, { target: { value: '2025-12-31' } });
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    const text = container.querySelector('[data-coach="report-text"]')?.textContent ?? '';
    expect(text).toContain('2025-01-01 — 2025-12-31');
    expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toContain(
      '01.01.2025–31.12.2025',
    );
  });

  it('7 дней: переход на предыдущую и следующую неделю меняет период', async () => {
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    const today = localIsoDate();
    const prevExpected = presetCoachReportPeriod('7d', today, shiftIsoDate(today, -7));

    fireEvent.click(container.querySelector('[data-coach="report-prev-week"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(prevExpected.label),
    );
    expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
      `${prevExpected.from} — ${prevExpected.to}`,
    );

    fireEvent.click(container.querySelector('[data-coach="report-next-week"]') as HTMLElement);
    const todayExpected = presetCoachReportPeriod('7d', today);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(todayExpected.label),
    );
  });

  it('выполнение недели видно в отчёте даже без тренировок', async () => {
    const { container } = render(
      <CoachReportSheet
        athlete={makeAthlete()}
        spaceId="asp_a1"
        notes={[]}
        coachLog={[]}
        adherenceLine="выполнение: плана нет — не считаем"
        onClose={() => {}}
      />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    const text = container.querySelector('[data-coach="report-text"]')?.textContent ?? '';
    expect(text).toContain('Тренировок в дневнике за период нет');
    expect(text).toContain('выполнение: плана нет — не считаем');
  });
});

describe('отчёт: экспорт и доступность', () => {
  it('CSV: сохраняет .csv с экранированием формул, исход — role=status', async () => {
    const athlete = makeAthlete('=Иван');
    const { container } = render(
      <CoachReportSheet athlete={athlete} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-csv"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-coach="report-csv"]') as HTMLElement);
    await waitFor(() => expect(shareMock.saved).toHaveLength(1));
    expect(shareMock.saved[0].name).toMatch(/\.csv$/);
    expect(shareMock.saved[0].mime).toContain('text/csv');
    expect(shareMock.saved[0].text).toContain(`"'=Иван"`);
    const outcome = container.querySelector('[data-coach="report-outcome"]');
    expect(outcome?.getAttribute('role')).toBe('status');
    expect(outcome?.textContent).toContain('[saved]');
  });

  it('в APK кнопка печати честно называется «Печать / HTML», без PDF', async () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    resetAppPlatformCache();
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-print"]')).not.toBeNull());
    const label = container.querySelector('[data-coach="report-print"]')?.textContent ?? '';
    expect(label).toContain('Печать / HTML');
    expect(label).not.toContain('PDF');
  });

  it('доступность: pre с tabIndex/aria-label, кнопки 44px, без нативных select/checkbox', async () => {
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    const pre = container.querySelector('[data-coach="report-text"]') as HTMLElement;
    expect(pre.tagName).toBe('PRE');
    expect(pre.getAttribute('tabindex')).toBe('0');
    expect(pre.getAttribute('aria-label')).toBeTruthy();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    // На вебе подпись печати прежняя — «Печать / PDF».
    expect(container.querySelector('[data-coach="report-print"]')?.textContent).toContain('Печать / PDF');
    for (const b of Array.from(container.querySelectorAll('button'))) {
      const size = Math.max(parseFloat(b.style.minHeight) || 0, parseFloat(b.style.height) || 0);
      expect(size, b.outerHTML.slice(0, 100)).toBeGreaterThanOrEqual(44);
    }
  });
});
