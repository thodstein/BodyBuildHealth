/**
 * coach-report-sheet.test.tsx — заметки в отчёте фильтруются по ЛОКАЛЬНОМУ
 * дню createdAt, а не по UTC-срезу ISO-момента (иначе заметка у границы суток
 * выпадает из недели).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../../../core/db', () => ({
  readSpaceStores: vi.fn(async () => ({})),
  writeSpaceStores: vi.fn(async () => undefined),
  spaceDbRecordCount: vi.fn(async () => 0),
  listSpaceDatabaseIds: vi.fn(async () => null),
}));

import { CoachReportSheet } from '../CoachReportSheet';
import { addCoachAthlete, emptyCoachState } from '../../../../engines/coach/coach-mode.engine';
import { addCoachNote, emptyCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import { localIsoDate } from '../../../../core/local-date';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('отчёт: заметки по локальному дню', () => {
  it('заметка, созданная в начале недели по местному времени, попадает в неделю', async () => {
    const athlete = addCoachAthlete(emptyCoachState(), { name: 'Иван' }, { id: 'a1' }).athlete!;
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
