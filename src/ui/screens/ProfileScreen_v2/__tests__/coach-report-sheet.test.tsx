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
import * as XLSXNS from 'xlsx';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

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
  blobs: [] as { name: string; blob: Blob }[],
  printed: [] as string[],
  copied: [] as string[],
  blobOutcome: 'saved' as 'saved' | 'shared' | 'failed',
  textOutcome: 'saved' as 'saved' | 'shared' | 'failed',
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    if (shareMock.textOutcome === 'failed') return 'failed';
    shareMock.saved.push({ name, text, mime });
    return shareMock.textOutcome;
  }),
  saveBlobApk: vi.fn(async (name: string, blob: Blob) => {
    shareMock.blobs.push({ name, blob });
    return shareMock.blobOutcome;
  }),
  printHtmlApk: vi.fn(async (html: string, name: string) => {
    shareMock.printed.push(`${name}\n${html}`);
    return 'saved';
  }),
  copyOrShareText: vi.fn(async (text: string) => {
    shareMock.copied.push(text);
    return 'copied';
  }),
  // Как реальный core/apk-share: RU-подпись приходит с эмодзи-префиксом, UI тренера его снимает.
  shareOutcomeLabel: (o: string) => `⚠ [${o}]`,
}));

import {
  COACH_REPORT_XLSX_MIME,
  CoachReportSheet,
  buildCoachReportXlsHtml,
  buildCoachReportXlsxBuffer,
  customCoachReportPeriod,
  presetCoachReportPeriod,
} from '../CoachReportSheet';
import { buildCoachReport } from '../../../../engines/coach/coach-report.engine';
import { addCoachAthlete, emptyCoachState } from '../../../../engines/coach/coach-mode.engine';
import { addCoachNote, emptyCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { toPhysicalKey } from '../../../../core/data-space';

const makeAthlete = (name = 'Иван') => addCoachAthlete(emptyCoachState(), { name }, { id: 'a1' }).athlete!;

beforeEach(() => {
  dbMock.readSpaceStores.mockReset();
  dbMock.readSpaceStores.mockResolvedValue({});
  shareMock.saved.length = 0;
  shareMock.blobs.length = 0;
  shareMock.printed.length = 0;
  shareMock.copied.length = 0;
  shareMock.blobOutcome = 'saved';
  shareMock.textOutcome = 'saved';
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

  it('30д/90д принимают якорь листания, а без него и с невалидным — считают от сегодня', () => {
    const d30 = presetCoachReportPeriod('30d', '2026-04-01', '2026-03-02');
    expect(d30.from).toBe('2026-02-01');
    expect(d30.to).toBe('2026-03-02');
    expect(d30.label).toBe('30 дней 01.02–02.03');
    const d90 = presetCoachReportPeriod('90d', '2026-04-01', '2026-02-01');
    expect(d90.from).toBe('2025-11-04');
    expect(d90.to).toBe('2026-02-01');
    expect(d90.label).toBe('90 дней 04.11.2025–01.02.2026');
    expect(presetCoachReportPeriod('30d', '2026-04-01', 'not-a-date')).toEqual(
      presetCoachReportPeriod('30d', '2026-04-01'),
    );
    expect(presetCoachReportPeriod('7d', '2026-04-01', 'not-a-date')).toEqual(
      presetCoachReportPeriod('7d', '2026-04-01'),
    );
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

  it('30 дней: переход назад/вперёд сдвигает период на 30 дней и меняет подпись', async () => {
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-coach="report-period-30d"]') as HTMLElement);
    const today = localIsoDate();
    const currentExpected = presetCoachReportPeriod('30d', today);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
    );

    const prevExpected = presetCoachReportPeriod('30d', today, shiftIsoDate(today, -30));
    expect(prevExpected.from).toBe(shiftIsoDate(currentExpected.from, -30));
    expect(prevExpected.to).toBe(shiftIsoDate(currentExpected.to, -30));
    const prevBtn = container.querySelector('[data-coach="report-prev-week"]') as HTMLElement;
    expect(prevBtn.getAttribute('aria-label')).toContain('30 дней');
    expect(prevBtn.style.minHeight).toBe('44px');
    fireEvent.click(prevBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(prevExpected.label),
    );
    expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
      `${prevExpected.from} — ${prevExpected.to}`,
    );

    const nextBtn = container.querySelector('[data-coach="report-next-week"]') as HTMLElement;
    expect(nextBtn.getAttribute('aria-label')).toContain('30 дней');
    fireEvent.click(nextBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
    );
    expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
      `${currentExpected.from} — ${currentExpected.to}`,
    );
  });

  it('90 дней: переход назад/вперёд сдвигает период на 90 дней и меняет подпись', async () => {
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-coach="report-period-90d"]') as HTMLElement);
    const today = localIsoDate();
    const currentExpected = presetCoachReportPeriod('90d', today);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
    );

    const prevExpected = presetCoachReportPeriod('90d', today, shiftIsoDate(today, -90));
    expect(prevExpected.from).toBe(shiftIsoDate(currentExpected.from, -90));
    expect(prevExpected.to).toBe(shiftIsoDate(currentExpected.to, -90));
    const prevBtn = container.querySelector('[data-coach="report-prev-week"]') as HTMLElement;
    expect(prevBtn.getAttribute('aria-label')).toContain('90 дней');
    expect(prevBtn.style.minHeight).toBe('44px');
    fireEvent.click(prevBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(prevExpected.label),
    );
    expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
      `${prevExpected.from} — ${prevExpected.to}`,
    );

    const nextBtn = container.querySelector('[data-coach="report-next-week"]') as HTMLElement;
    expect(nextBtn.getAttribute('aria-label')).toContain('90 дней');
    fireEvent.click(nextBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
    );
    expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
      `${currentExpected.from} — ${currentExpected.to}`,
    );
  });

  it('7 дней: на текущей неделе «→» заблокирована, после ← и → возврат на текущую неделю', async () => {
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    const today = localIsoDate();
    const currentExpected = presetCoachReportPeriod('7d', today);
    const prevExpected = presetCoachReportPeriod('7d', today, shiftIsoDate(today, -7));
    const nextBtn = container.querySelector('[data-coach="report-next-week"]') as HTMLButtonElement;
    const prevBtn = container.querySelector('[data-coach="report-prev-week"]') as HTMLElement;

    expect(nextBtn.disabled).toBe(true);
    expect(nextBtn.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(nextBtn);
    expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label);

    fireEvent.click(prevBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(prevExpected.label),
    );
    expect(nextBtn.disabled).toBe(false);
    expect(nextBtn.getAttribute('aria-disabled')).not.toBe('true');

    fireEvent.click(nextBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
    );
    expect(nextBtn.disabled).toBe(true);
  });

  for (const { kind, days } of [
    { kind: '30d' as const, days: 30 },
    { kind: '90d' as const, days: 90 },
  ]) {
    it(`${kind}: «→» не уходит в будущее и ограничена сегодня, повторные шаги тоже`, async () => {
      const { container } = render(
        <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
      );
      await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
      fireEvent.click(container.querySelector(`[data-coach="report-period-${kind}"]`) as HTMLElement);
      const today = localIsoDate();
      const currentExpected = presetCoachReportPeriod(kind, today);
      const prevExpected = presetCoachReportPeriod(kind, today, shiftIsoDate(today, -days));
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
      );
      const prevBtn = container.querySelector('[data-coach="report-prev-week"]') as HTMLButtonElement;
      const nextBtn = container.querySelector('[data-coach="report-next-week"]') as HTMLButtonElement;

      // Текущее окно заканчивается сегодня; «→» заблокирована и якорь не двигает.
      expect(currentExpected.to).toBe(today);
      expect(nextBtn.disabled).toBe(true);
      expect(nextBtn.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(nextBtn);
      expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label);
      expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
        `${currentExpected.from} — ${currentExpected.to}`,
      );

      // Шаг назад открывает прошлое окно, шаг вперёд возвращает ровно сегодня.
      fireEvent.click(prevBtn);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(prevExpected.label),
      );
      expect(nextBtn.disabled).toBe(false);
      fireEvent.click(nextBtn);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
      );
      expect(nextBtn.disabled).toBe(true);

      // Серия назад и серия «→» упираются в сегодня, а не копят будущее.
      fireEvent.click(prevBtn);
      fireEvent.click(prevBtn);
      const twoBack = presetCoachReportPeriod(kind, today, shiftIsoDate(today, -2 * days));
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(twoBack.label),
      );
      for (let i = 0; i < 5; i++) fireEvent.click(nextBtn);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(currentExpected.label),
      );
      expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(
        `${currentExpected.from} — ${currentExpected.to}`,
      );
      expect(nextBtn.disabled).toBe(true);
    });
  }

  it('смена суток: якорь следует за новым «сегодня», а не остаётся датой монтирования', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 2, 10, 12, 0, 0));
      const athlete = makeAthlete();
      const { container, rerender } = render(
        <CoachReportSheet athlete={athlete} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
      );
      await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
      fireEvent.click(container.querySelector('[data-coach="report-period-30d"]') as HTMLElement);
      const day1 = presetCoachReportPeriod('30d', '2026-03-10');
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(day1.label),
      );

      // Полночь: пользователь не листал — якорь равен новым суткам.
      vi.setSystemTime(new Date(2026, 2, 11, 0, 5, 0));
      rerender(<CoachReportSheet athlete={athlete} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />);
      const day2 = presetCoachReportPeriod('30d', '2026-03-11');
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(day2.label),
      );
      expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain(`${day2.from} — ${day2.to}`);

      // После листания назад смещение сохраняется относительно нового «сегодня».
      fireEvent.click(container.querySelector('[data-coach="report-prev-week"]') as HTMLElement);
      const day2Prev = presetCoachReportPeriod('30d', '2026-03-11', shiftIsoDate('2026-03-11', -30));
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(day2Prev.label),
      );
      vi.setSystemTime(new Date(2026, 2, 12, 0, 5, 0));
      rerender(<CoachReportSheet athlete={athlete} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />);
      const day3Prev = presetCoachReportPeriod('30d', '2026-03-12', shiftIsoDate('2026-03-12', -30));
      await waitFor(() =>
        expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toBe(day3Prev.label),
      );
      expect(day3Prev.to).toBe('2026-02-10');
    } finally {
      vi.useRealTimers();
    }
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

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof (blob as any).arrayBuffer === 'function') {
    return new Uint8Array(await (blob as any).arrayBuffer());
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error || new Error('blob read failed'));
    reader.readAsArrayBuffer(blob);
  });
}

function rowsOf(wb: any, name: string): any[][] {
  return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true }) as any[][];
}

describe('отчёт: XLSX-экспорт', () => {
  it('кнопка XLSX 44px; бинарный .xlsx с листами Сводка/Метрики/Текст и весом из архива', async () => {
    const today = localIsoDate();
    localStorage.setItem(toPhysicalKey('asp_a1', 'he_weight_log'), JSON.stringify([{ date: today, weight: 82.5 }]));
    localStorage.setItem(
      toPhysicalKey('asp_a1', 'he_weight_log_archive'),
      JSON.stringify([{ date: '2025-01-15', weight: 90 }]),
    );
    const { container } = render(
      <CoachReportSheet
        athlete={makeAthlete('Иван')}
        spaceId="asp_a1"
        notes={[]}
        coachLog={[]}
        adherenceLine="выполнение: 2 из 3 за неделю, 67% (неделя не закончена)"
        onClose={() => {}}
      />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-xlsx"]')).not.toBeNull());
    const btn = container.querySelector('[data-coach="report-xlsx"]') as HTMLButtonElement;
    expect(btn.textContent).toContain('XLSX');
    expect(Math.max(parseFloat(btn.style.minHeight) || 0, parseFloat(btn.style.height) || 0)).toBeGreaterThanOrEqual(
      44,
    );

    fireEvent.click(btn);
    await waitFor(() => expect(shareMock.blobs).toHaveLength(1));
    expect(shareMock.saved).toHaveLength(0);
    expect(shareMock.blobs[0].name).toMatch(/\.xlsx$/);
    expect(shareMock.blobs[0].blob.type).toBe(COACH_REPORT_XLSX_MIME);

    const wb = XLSX.read(await blobBytes(shareMock.blobs[0].blob), { type: 'array' });
    expect(wb.SheetNames).toEqual(['Сводка', 'Метрики', 'Текст']);

    const summary = rowsOf(wb, 'Сводка');
    const summaryByKey = new Map(summary.slice(1).map((r) => [String(r[0]), r[1]]));
    expect(summaryByKey.get('Атлет')).toBe('Иван');
    expect(String(summaryByKey.get('Период'))).toContain('неделя');
    expect(String(summaryByKey.get('Выполнение'))).toContain('2 из 3');
    expect(summaryByKey.get('План, тренировок')).toBe(3);
    expect(summaryByKey.get('Сделано, тренировок')).toBe(2);
    expect(summaryByKey.get('Процент выполнения, %')).toBe(67);
    expect(summaryByKey.get('Сформирован')).toBe(today);

    const metrics = rowsOf(wb, 'Метрики');
    expect(metrics.some((r) => r[0] === 'Вес' && r[1] === 'Взвешивание' && r[2] === 82.5 && r[3] === today)).toBe(true);
    expect(metrics.some((r) => r[0] === 'Вес' && r[1] === 'Взвешивание' && r[2] === 90 && r[3] === '2025-01-15')).toBe(
      true,
    );

    const textJoined = JSON.stringify(rowsOf(wb, 'Текст'));
    expect(textJoined).toContain('Отчёт: Иван');
    expect(textJoined).toContain('2 из 3');

    const outcome = container.querySelector('[data-coach="report-outcome"]');
    expect(outcome?.getAttribute('role')).toBe('status');
    expect(outcome?.textContent).toContain('[saved]');
    expect(outcome?.textContent ?? '').not.toContain('[failed]');
    // Эмодзи-префикс apk-share снят (UI-W2c).
    expect(outcome?.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('saveBlobApk вернул failed → резервный HTML-XLS .xls с экранированием и честной подписью', async () => {
    shareMock.blobOutcome = 'failed';
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete('<Иван>')} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-xlsx"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-coach="report-xlsx"]') as HTMLElement);
    await waitFor(() => expect(shareMock.saved).toHaveLength(1));

    expect(shareMock.blobs).toHaveLength(1);
    expect(shareMock.saved[0].name).toMatch(/\.xls$/);
    expect(shareMock.saved[0].mime).toContain('application/vnd.ms-excel');
    const html = shareMock.saved[0].text;
    expect(html).toContain('<html');
    expect(html).toContain('<meta charset="UTF-8"');
    expect(html).toContain('<table');
    expect(html).toContain('&lt;Иван&gt;');
    expect(html).not.toContain('<Иван>');

    const outcome = container.querySelector('[data-coach="report-outcome"]');
    expect(outcome?.getAttribute('role')).toBe('status');
    expect(outcome?.textContent).toContain('[saved]');
    expect(outcome?.textContent).toContain('резервн');
    expect(outcome?.textContent).toContain('.xls');
  });

  it('сбой SheetJS при сборке книги → saveBlobApk не зовётся, уходим в HTML-XLS', async () => {
    const spy = vi.spyOn(XLSX.utils, 'book_new').mockImplementation(() => {
      throw new Error('xlsx boom');
    });
    try {
      const { container } = render(
        <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
      );
      await waitFor(() => expect(container.querySelector('[data-coach="report-xlsx"]')).not.toBeNull());
      fireEvent.click(container.querySelector('[data-coach="report-xlsx"]') as HTMLElement);
      await waitFor(() => expect(shareMock.saved).toHaveLength(1));
      expect(shareMock.blobs).toHaveLength(0);
      expect(shareMock.saved[0].name).toMatch(/\.xls$/);
      expect(shareMock.saved[0].text).toContain('<table');
      expect(container.querySelector('[data-coach="report-outcome"]')?.textContent).toContain('резервн');
    } finally {
      spy.mockRestore();
    }
  });

  it("XLSX: формула-строка '=1+1' пишется плоской строкой без видимого апострофа", async () => {
    const report = buildCoachReport({
      athlete: { name: '=1+1', direction: '', goal: '', group: '', startedAt: '' },
      period: presetCoachReportPeriod('7d', localIsoDate()),
      sessions: [],
      weights: [],
      coachLog: [],
      notes: [],
      adherenceLine: null,
      generatedAt: localIsoDate(),
    });
    const wb = XLSX.read(await buildCoachReportXlsxBuffer(report, [], ''), { type: 'array' });
    const summary = rowsOf(wb, 'Сводка');
    const athleteRow = summary.find((r) => r[0] === 'Атлет');
    expect(athleteRow?.[1]).toBe('=1+1');
    expect(athleteRow?.[1]).not.toBe("'=1+1");
    const ws = wb.Sheets['Сводка'];
    const cell = Object.keys(ws)
      .filter((k) => !k.startsWith('!'))
      .map((k) => ws[k])
      .find((c: any) => c && c.v === '=1+1');
    expect(cell).toBeTruthy();
    expect(cell.t).toBe('s');
    expect(cell.f).toBeUndefined();
  });

  it('HTML-XLS: формульный префикс гасится апострофом, а <script> экранируется', () => {
    const report = buildCoachReport({
      athlete: { name: '=1+1', direction: '', goal: '', group: '', startedAt: '' },
      period: presetCoachReportPeriod('7d', localIsoDate()),
      sessions: [],
      weights: [],
      coachLog: [],
      notes: [{ createdAt: localIsoDate(), title: 'Заметка', body: '<script>alert(1)</script>' }],
      adherenceLine: null,
      generatedAt: localIsoDate(),
    });
    const html = buildCoachReportXlsHtml(report, [], '');
    expect(html).toContain("<td>'=1+1</td>");
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });

  it("HTML-XLS и XLSX: '-5'/'+5' остаются текстом и не получают апостроф", async () => {
    for (const name of ['-5', '+5']) {
      const report = buildCoachReport({
        athlete: { name, direction: '', goal: '', group: '', startedAt: '' },
        period: presetCoachReportPeriod('7d', localIsoDate()),
        sessions: [],
        weights: [],
        coachLog: [],
        notes: [],
        adherenceLine: null,
        generatedAt: localIsoDate(),
      });
      const html = buildCoachReportXlsHtml(report, [], '');
      expect(html).toContain(`<td>${name}</td>`);
      expect(html).not.toContain(`<td>'${name}</td>`);

      const wb = XLSX.read(await buildCoachReportXlsxBuffer(report, [], ''), { type: 'array' });
      const athleteRow = rowsOf(wb, 'Сводка').find((r) => r[0] === 'Атлет');
      expect(athleteRow?.[1]).toBe(name);
      expect(typeof athleteRow?.[1]).toBe('string');
    }
  });

  it('оба пути не сохранились → честная ошибка role=status без [saved]', async () => {
    shareMock.blobOutcome = 'failed';
    shareMock.textOutcome = 'failed';
    const { container } = render(
      <CoachReportSheet athlete={makeAthlete()} spaceId="asp_a1" notes={[]} coachLog={[]} onClose={() => {}} />,
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-xlsx"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-coach="report-xlsx"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-outcome"]')?.textContent).toContain('[failed]'),
    );
    const outcome = container.querySelector('[data-coach="report-outcome"]');
    expect(outcome?.getAttribute('role')).toBe('status');
    expect(outcome?.textContent).toContain('Не удалось сохранить XLSX');
    expect(outcome?.textContent ?? '').not.toContain('[saved]');
    expect(shareMock.saved).toHaveLength(0);
    expect(shareMock.blobs).toHaveLength(1);
  });
});
