/**
 * combat-pro5-apk-export.test.ts — PRO-5: экспорт единоборств идёт только через
 * единый АПК-слой (Documents+Share), а не через <a download>/window.open/clipboard.
 *
 * Контракт: download-функции возвращают Promise<boolean> и честно сообщают
 * 'failed'; CSV/ICS/HTML-печать/бинарный XLSX не теряются в WebView.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { downloadCombatCsv, downloadCombatIcs, printCombatPlan } from '../combat-print.engine';
import { downloadCombatXlsx } from '../combat-xlsx.engine';

const shareMocks = vi.hoisted(() => ({
  saveCsvApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveBlobApk: vi.fn(),
  printHtmlApk: vi.fn(),
}));

vi.mock('../../../core/apk-share', () => ({
  saveCsvApk: shareMocks.saveCsvApk,
  saveTextFileApk: shareMocks.saveTextFileApk,
  saveBlobApk: shareMocks.saveBlobApk,
  printHtmlApk: shareMocks.printHtmlApk,
}));

type Outcome = 'saved' | 'failed';

function setShareOutcomes(o: Partial<Record<'csv' | 'text' | 'blob' | 'print', Outcome>> = {}): void {
  shareMocks.saveCsvApk.mockResolvedValue(o.csv ?? 'saved');
  shareMocks.saveTextFileApk.mockResolvedValue(o.text ?? 'saved');
  shareMocks.saveBlobApk.mockResolvedValue(o.blob ?? 'saved');
  shareMocks.printHtmlApk.mockResolvedValue(o.print ?? 'saved');
}

const plan = finalizeCombatPlan(
  buildCombatPlan({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    bodyweight: 80,
    startDate: '2026-01-05',
  } as any),
);

describe('PRO-5 CSV: saveCsvApk вместо <a download>', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setShareOutcomes();
  });

  it('saved → true, один вызов с .csv и CSV-заголовком', async () => {
    await expect(downloadCombatCsv(plan)).resolves.toBe(true);

    expect(shareMocks.saveCsvApk).toHaveBeenCalledTimes(1);
    const [name, csv] = shareMocks.saveCsvApk.mock.calls[0];
    expect(String(name)).toMatch(/^combat-mma-6w\.csv$/);
    expect(String(csv).split('\n')[0]).toContain('week,phase,day,sessionTag');
    // BOM добавляет сам saveTextFileApk — движок его не дублирует
    expect(String(csv).startsWith('\uFEFF')).toBe(false);
  });

  it('failed → false', async () => {
    setShareOutcomes({ csv: 'failed' });
    await expect(downloadCombatCsv(plan)).resolves.toBe(false);
  });
});

describe('PRO-5 XLSX: saveBlobApk + HTML-фолбэк .xls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setShareOutcomes();
  });

  it('бинарный saved → true, .xlsx и правильный mime, фолбэк не тронут', async () => {
    await expect(downloadCombatXlsx(plan)).resolves.toBe(true);

    expect(shareMocks.saveBlobApk).toHaveBeenCalledTimes(1);
    const [name, blob] = shareMocks.saveBlobApk.mock.calls[0];
    expect(String(name)).toMatch(/^combat-mma-6w\.xlsx$/);
    expect(blob).toBeInstanceOf(Blob);
    expect((blob as Blob).type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect((blob as Blob).size).toBeGreaterThan(1000);
    expect(shareMocks.saveTextFileApk).not.toHaveBeenCalled();
  });

  it('бинарный failed → HTML-фолбэк .xls работает и даёт true', async () => {
    setShareOutcomes({ blob: 'failed', text: 'saved' });
    await expect(downloadCombatXlsx(plan)).resolves.toBe(true);

    expect(shareMocks.saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, html, mime] = shareMocks.saveTextFileApk.mock.calls[0];
    expect(String(name)).toMatch(/^combat-mma-6w\.xls$/);
    expect(mime).toBe('application/vnd.ms-excel');
    expect(String(html)).toContain('<html');
  });

  it('оба пути failed → false', async () => {
    setShareOutcomes({ blob: 'failed', text: 'failed' });
    await expect(downloadCombatXlsx(plan)).resolves.toBe(false);
  });
});

describe('PRO-5 ICS: saveTextFileApk с text/calendar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setShareOutcomes();
  });

  it('saved → true, имя .ics, mime text/calendar, BOM отсутствует', async () => {
    await expect(downloadCombatIcs(plan, '2026-01-05')).resolves.toBe(true);

    expect(shareMocks.saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, ics, mime] = shareMocks.saveTextFileApk.mock.calls[0];
    expect(String(name)).toMatch(/^combat-plan-mma-6w\.ics$/);
    expect(String(name).endsWith('.ics')).toBe(true);
    expect(mime).toBe('text/calendar');
    expect(String(ics)).toContain('BEGIN:VCALENDAR');
    expect(String(ics)).toContain('DTSTART:20260105');
    expect(String(ics).startsWith('\uFEFF')).toBe(false);
  });

  it('failed → false', async () => {
    setShareOutcomes({ text: 'failed' });
    await expect(downloadCombatIcs(plan, '2026-01-05')).resolves.toBe(false);
  });
});

describe('PRO-5 печать: printHtmlApk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setShareOutcomes();
  });

  it('saved → true, html содержит <html>, fallback-текст — отчёт', async () => {
    await expect(printCombatPlan(plan)).resolves.toBe(true);

    expect(shareMocks.printHtmlApk).toHaveBeenCalledTimes(1);
    const [html, name, fallback] = shareMocks.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('<html');
    expect(String(name)).toMatch(/^combat-plan-mma-6w\.html$/);
    expect(String(fallback)).toContain('Единоборства');
  });

  it('failed → false', async () => {
    setShareOutcomes({ print: 'failed' });
    await expect(printCombatPlan(plan)).resolves.toBe(false);
  });
});

describe('PRO-5 source-guard: нативные браузерные пути не вернулись', () => {
  it.each(['combat-print.engine.ts', 'combat-xlsx.engine.ts'])('%s без hostile-API', (file) => {
    const src = readFileSync(`src/engines/combat/${file}`, 'utf8');
    expect(src).not.toContain('a.download');
    expect(src).not.toContain('window.open(');
    expect(src).not.toContain('navigator.clipboard');
    expect(src).not.toContain('createObjectURL');
    expect(src).not.toContain("document.createElement('a')");
  });
});
