import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { buildArmAnnualCsv, buildArmAnnualIcs, buildArmAnnualTimeline } from '../../../../engines/arm/arm-annual-model';
import { icsUnfold } from '../../../../engines/ics-format';
import { saveTextFileApk } from '../../../../core/apk-share';
import { setLocale } from '../../../../data/interactions-labels';
import { ArmAnnualTimelineV2 } from '../arm-annual-timeline-v2';

vi.mock('../../../../core/apk-share', () => ({
  saveCsvApk: vi.fn(async () => 'saved'),
  saveTextFileApk: vi.fn(async () => 'saved'),
  shareOutcomeLabel: vi.fn(() => 'сохранено'),
}));

describe('ARM annual timeline v2: CSV/ICS export', () => {
  const model = buildArmAnnualTimeline({
    weeks: 16,
    startDate: '2027-01-04',
    peaks: [
      { week: 8, priority: 'A', name: 'Главный старт' },
      { week: 16, priority: 'B', name: 'Второй старт' },
    ],
  });

  it('CSV contains week rows, dates, phases and escaped peaks', () => {
    const csv = buildArmAnnualCsv(model);
    expect(csv.split('\n')[0]).toBe('week,dateIso,phase,peakPriority,peakName');
    expect(csv).toContain('8,2027-02-22,peaking,A,Главный старт');
    expect(csv).toContain('16,2027-04-19,peaking,B,Второй старт');
    const withComma = buildArmAnnualTimeline({
      weeks: 4,
      startDate: '2027-01-04',
      peaks: [{ week: 4, priority: 'C', name: 'Старт, "тест"' }],
    });
    expect(buildArmAnnualCsv(withComma)).toContain('4,2027-01-25,peaking,C,"Старт, ""тест"""');
  });

  it('ICS contains valid all-day peak and block events; without start date is empty calendar with comment', () => {
    const ics = buildArmAnnualIcs(model);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270222');
    expect(ics).toContain('SUMMARY:ARM старт A: Главный старт');
    expect(ics).toContain('SUMMARY:ARM блок 1–');
    expect(ics).toContain('END:VEVENT');
    expect(ics).toContain('DTSTAMP:20270222T000000Z');
    expect(ics).not.toContain('undefined');
    // RFC 5545 §3.1: каждая физическая строка ≤75 октетов UTF-8, unfold возвращает контент.
    const enc = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(enc.encode(line).length, `octets > 75: ${line}`).toBeLessThanOrEqual(75);
    }
    expect(icsUnfold(ics)).toContain('ARM блок 1–');
    expect(icsUnfold(ics)).toContain('Фокус блока\\; план — практика/эвристика приложения.');
    const noDates = buildArmAnnualTimeline({ weeks: 8, peaks: [{ week: 4, priority: 'A', name: 'X' }] });
    const icsNo = buildArmAnnualIcs(noDates);
    expect(icsNo).not.toContain('BEGIN:VEVENT');
    for (const line of icsNo.split('\r\n')) {
      expect(enc.encode(line).length, `octets > 75: ${line}`).toBeLessThanOrEqual(75);
    }
    expect(icsUnfold(icsNo)).toContain('COMMENT:Даты не рассчитаны');
  });

  it('guards CSV formula injection, validates dates and warns on clamped peaks/priority', () => {
    const injected = buildArmAnnualTimeline({
      weeks: 8,
      startDate: '2027-01-04',
      peaks: [{ week: 4, priority: 'A', name: '=HYPERLINK("http://evil")' }],
    });
    expect(buildArmAnnualCsv(injected)).toContain('"\'=HYPERLINK(""http://evil"")"');
    const badDate = buildArmAnnualTimeline({ weeks: 8, startDate: '2027-02-31' });
    expect(badDate.startDate).toBeUndefined();
    expect(badDate.warnings.join(' ')).toContain('Дата старта некорректна');
    expect(badDate.weeks.every((w) => !w.dateIso)).toBe(true);
    const clamped = buildArmAnnualTimeline({
      weeks: 8,
      startDate: '2027-01-04',
      peaks: [
        { week: 99, priority: 'Z' as any, name: 'Поздний' },
        { week: 4, priority: 'C', name: 'Обычный' },
      ],
    });
    expect(clamped.peaks.find((p) => p.name === 'Поздний')?.week).toBe(8);
    expect(clamped.peaks.find((p) => p.name === 'Поздний')?.priority).toBe('B');
    expect(clamped.warnings.join(' ')).toContain('вне 1–8');
    expect(clamped.warnings.join(' ')).toContain('не A/B/C');
  });

  it('UI buttons export CSV/ICS via apk-share and still applies peaks', async () => {
    const onApplyPeaks = vi.fn();
    render(<ArmAnnualTimelineV2 initialWeeks={16} initialStartDate="2027-01-04" onApplyPeaks={onApplyPeaks} />);
    fireEvent.click(screen.getByRole('button', { name: 'CSV года' }));
    await waitFor(() => expect(screen.getByText(/CSV года: сохранено/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Календарь ICS' }));
    await waitFor(() => expect(screen.getByText(/Календарь ICS: сохранено/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Применить пики к плану' }));
    expect(onApplyPeaks).toHaveBeenCalled();
  });

  it('weeks input allows typing multi-digit values and zero-peaks with start date exports block ICS', async () => {
    vi.mocked(saveTextFileApk).mockClear();
    const { container } = render(<ArmAnnualTimelineV2 initialWeeks={16} initialStartDate="2027-01-04" />);
    const weeksInput = screen.getByLabelText('Недель в году') as HTMLInputElement;
    fireEvent.change(weeksInput, { target: { value: '1' } });
    expect(weeksInput.value).toBe('1');
    fireEvent.change(weeksInput, { target: { value: '12' } });
    expect(weeksInput.value).toBe('12');
    expect(container.querySelectorAll('[role="listitem"]').length).toBe(12);
    fireEvent.change(container.querySelector('textarea[aria-label="Пики года"]')!, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Календарь ICS' }));
    await waitFor(() => expect(screen.getByText(/Календарь ICS: сохранено/)).toBeTruthy());
    expect(vi.mocked(saveTextFileApk)).toHaveBeenCalled();
  });
  it('EN locale переводит подписи, предупреждения и кнопки годового таймлайна', () => {
    act(() => setLocale('en'));
    try {
      render(<ArmAnnualTimelineV2 initialWeeks={8} initialStartDate="2027-02-31" />);
      expect(screen.getByRole('button', { name: 'Annual CSV' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'ICS calendar' })).toBeTruthy();
      expect(screen.getByLabelText('Year start date')).toBeTruthy();
      expect(screen.getByText(/Start date is invalid/)).toBeTruthy();
      expect(screen.getByText('Annual plan and multi-peak')).toBeTruthy();
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('EN locale: блоки (title/focus) и rationale переведены; RU-дефолт сохранён', () => {
    const ruModel = buildArmAnnualTimeline({
      weeks: 16,
      startDate: '2027-01-04',
      peaks: [{ week: 8, priority: 'A', name: 'Main meet' }],
    });
    expect(ruModel.blocks[0].title).toBe('Блок 1–4 нед');
    expect(ruModel.blocks[0].titleEn).toBe('Block 1–4 wk');
    expect(ruModel.blocks[0].focus).toBe('База: объём и техника');
    expect(ruModel.blocks[0].focusEn).toBe('Base: volume and technique');
    expect(ruModel.rationale.join(' ')).toContain('Годовой таймлайн: 16 нед');
    expect((ruModel.rationaleEn || []).join(' ')).toContain('Annual timeline: 16 wk');
    expect(ruModel.blocks.find((b) => b.phase === 'peaking')?.focusEn).toBe('Peak/meet (taper)');
    expect(ruModel.blocks.find((b) => b.phase === 'intensification')?.focusEn).toBe('Intensification: strength/table');

    act(() => setLocale('en'));
    try {
      const { container } = render(<ArmAnnualTimelineV2 initialWeeks={16} initialStartDate="2027-01-04" />);
      const text = container.textContent || '';
      expect(text).toContain('Block 1–4 wk');
      expect(text).toContain('Base: volume and technique');
      expect(text).toContain('Peak/meet (taper)');
      expect(text).toContain('Annual timeline: 16 wk');
      expect(text).not.toContain('Годовой таймлайн');
      expect(text).not.toContain('Блок 1–4 нед');
      expect(text).not.toContain('База: объём и техника');
    } finally {
      act(() => setLocale('ru'));
    }
  });
});

beforeEach(() => {
  cleanup();
});
