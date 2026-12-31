/**
 * desktop-export.test.ts — экспорт/печать из Command Center Windows-версии
 * (W5-56): бэкап JSON через существующий билдер, тренировки CSV (канонический
 * exportToCSV + buildCsv с BOM), печать «Сводки недели» через desktopPrintHtml.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  desktopSaveTextFile: vi.fn(),
  desktopPrintHtml: vi.fn(),
  backupFile: vi.fn(),
  exportToCSV: vi.fn(),
  loadDesktopHomeData: vi.fn(),
}));

vi.mock('../../core/desktop-bridge', () => ({
  desktopSaveTextFile: mocks.desktopSaveTextFile,
  desktopPrintHtml: mocks.desktopPrintHtml,
}));
vi.mock('../../core/data-backup', () => ({ backupFile: mocks.backupFile }));
vi.mock('../../engines/workout-logger.engine', () => ({ exportToCSV: mocks.exportToCSV }));
vi.mock('../../core/desktop-home-data', () => ({ loadDesktopHomeData: mocks.loadDesktopHomeData }));

import { exportBackupJson, exportTrainingCsv, printWeeklyReport } from '../desktop/desktop-export';

const BACKUP = {
  name: 'health-engine-backup-2026-12-31.json',
  text: '{"app":"health-engine","version":1}',
  info: {},
};

function homeData(overrides: Record<string, unknown> = {}) {
  return {
    date: '2026-12-31',
    greetingKey: 'day',
    name: 'Алекс & Co',
    macros: { date: '2026-12-31', kcal: 2450, protein: 165, fat: 70, carbs: 310, waterMl: 2500, entries: 5 },
    workout: { weekSessions: 4, weekVolumeKg: 12345, trainedToday: true, lastSession: null },
    reminders: [],
    alerts: { activeSymptoms: 0, adherence7d: 86, drugWarnings: 0, drugHigh: 0 },
    streakDays: 3,
    weekKcal: [2100, 2200, 2300, 2400, 2500, 2600, 2450],
    weekProtein: [150, 155, 160, 165, 170, 162, 165],
    ...overrides,
  };
}

beforeEach(() => {
  mocks.desktopSaveTextFile.mockReset().mockResolvedValue({ saved: true, path: 'C:/out/file' });
  mocks.desktopPrintHtml.mockReset().mockResolvedValue({ printed: true });
  mocks.backupFile.mockReset().mockResolvedValue(BACKUP);
  mocks.exportToCSV.mockReset().mockReturnValue({ headers: [], rows: [] });
  mocks.loadDesktopHomeData.mockReset().mockReturnValue(homeData());
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('exportBackupJson — резервная копия JSON', () => {
  it('вызывает существующий backupFile и сохраняет через desktopSaveTextFile', async () => {
    await expect(exportBackupJson()).resolves.toEqual({ ok: true });
    expect(mocks.backupFile).toHaveBeenCalledTimes(1);
    expect(mocks.desktopSaveTextFile).toHaveBeenCalledTimes(1);
    expect(mocks.desktopSaveTextFile).toHaveBeenCalledWith(BACKUP.name, BACKUP.text);
  });

  it('без имени от билдера подставляет health-engine-backup-YYYY-MM-DD.json', async () => {
    mocks.backupFile.mockResolvedValueOnce({ name: '', text: '{"app":"health-engine"}' });
    await expect(exportBackupJson()).resolves.toEqual({ ok: true });
    const [name, text] = mocks.desktopSaveTextFile.mock.calls[0];
    expect(name).toMatch(/^health-engine-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(text).toBe('{"app":"health-engine"}');
  });

  it('отмена диалога сохранения → { ok: false, cancelled: true }', async () => {
    mocks.desktopSaveTextFile.mockResolvedValueOnce({ saved: false, canceled: true });
    await expect(exportBackupJson()).resolves.toEqual({ ok: false, cancelled: true });
  });

  it('пустой текст копии → no-data, диалог не открывается', async () => {
    mocks.backupFile.mockResolvedValueOnce({ name: 'x.json', text: '' });
    await expect(exportBackupJson()).resolves.toEqual({ ok: false, error: 'no-data' });
    expect(mocks.desktopSaveTextFile).not.toHaveBeenCalled();
  });

  it('ошибки сохранения и билдера возвращаются как { ok: false, error }', async () => {
    mocks.desktopSaveTextFile.mockResolvedValueOnce({ saved: false, error: 'disk full' });
    await expect(exportBackupJson()).resolves.toEqual({ ok: false, error: 'disk full' });

    mocks.backupFile.mockRejectedValueOnce(new Error('quota'));
    await expect(exportBackupJson()).resolves.toEqual({ ok: false, error: 'quota' });
  });
});

describe('exportTrainingCsv — журнал тренировок CSV', () => {
  it('собирает CSV с BOM, заголовком, RFC-экранированием и защитой от формул', async () => {
    mocks.exportToCSV.mockReturnValueOnce({
      headers: ['Date', 'Exercise', 'Set', 'Weight', 'Reps', 'RPE', 'RIR', '1RM', 'PR', 'Session Focus'],
      rows: [
        ['2026-12-31', 'Жим, лёжа', '1', '100', '5', '8', '2', '116.7', 'No', 'Грудь'],
        ['2026-12-30', '=HYPERLINK("http://evil")', '1', '50', '10', '7', '3', '66.7', 'No', 'Спина'],
      ],
    });
    await expect(exportTrainingCsv()).resolves.toEqual({ ok: true });
    expect(mocks.exportToCSV).toHaveBeenCalledTimes(1);
    expect(mocks.desktopSaveTextFile).toHaveBeenCalledTimes(1);
    const [name, csv] = mocks.desktopSaveTextFile.mock.calls[0];
    expect(name).toMatch(/^trainings-\d{8}\.csv$/);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = (csv as string).slice(1).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('Date,Exercise,Set,Weight,Reps,RPE,RIR,1RM,PR,Session Focus');
    expect(lines[1]).toBe('2026-12-31,"Жим, лёжа",1,100,5,8,2,116.7,No,Грудь');
    expect(lines[2]).toContain('"\'=HYPERLINK(""http://evil"")"');
  });

  it('нет подходов/заголовков → { ok: false, error: "no-data" }, мост не вызывается', async () => {
    mocks.exportToCSV.mockReturnValueOnce({ headers: ['Date'], rows: [] });
    await expect(exportTrainingCsv()).resolves.toEqual({ ok: false, error: 'no-data' });
    expect(mocks.desktopSaveTextFile).not.toHaveBeenCalled();

    mocks.exportToCSV.mockReturnValueOnce({ headers: [], rows: [['2026-12-31']] });
    await expect(exportTrainingCsv()).resolves.toEqual({ ok: false, error: 'no-data' });
    expect(mocks.desktopSaveTextFile).not.toHaveBeenCalled();
  });

  it('отмена, ошибка сохранения и падение движка → безопасный результат', async () => {
    mocks.exportToCSV.mockReturnValue({
      headers: ['Date'],
      rows: [['2026-12-31']],
    });
    mocks.desktopSaveTextFile.mockResolvedValueOnce({ saved: false, canceled: true });
    await expect(exportTrainingCsv()).resolves.toEqual({ ok: false, cancelled: true });

    mocks.desktopSaveTextFile.mockResolvedValueOnce({ saved: false, error: 'denied' });
    await expect(exportTrainingCsv()).resolves.toEqual({ ok: false, error: 'denied' });

    mocks.exportToCSV.mockImplementationOnce(() => {
      throw new Error('broken session');
    });
    await expect(exportTrainingCsv()).resolves.toEqual({ ok: false, error: 'broken session' });
  });
});

describe('printWeeklyReport — печать сводки недели', () => {
  it('передаёт desktopPrintHtml HTML с заголовком, KPI и таблицей 7 дней', async () => {
    await expect(printWeeklyReport()).resolves.toEqual({ ok: true });
    expect(mocks.loadDesktopHomeData).toHaveBeenCalledTimes(1);
    expect(mocks.desktopPrintHtml).toHaveBeenCalledTimes(1);
    const html = mocks.desktopPrintHtml.mock.calls[0][0] as string;
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('<title>Сводка недели</title>');
    expect(html).toContain('<h1>Сводка недели</h1>');
    expect(html).toContain('Дата: 2026-12-31');
    expect(html).toContain('Атлет: Алекс &amp; Co');
    expect(html).toContain('2450 ккал');
    expect(html).toContain('165 г');
    expect(html).toContain('2,5 л');
    expect(html).toContain('<strong>4</strong>');
    expect(html).toContain('12345 кг');
    expect(html).toContain('86%');
    expect(html).toContain('<style>');
    expect(html).toContain('<tr><td>2026-12-25</td><td>Пт</td><td>2100</td><td>150</td></tr>');
    expect(html).toContain('<tr><td>2026-12-31</td><td>Чт</td><td>2450</td><td>165</td></tr>');
    const tbody = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));
    expect(tbody.match(/<tr><td>/g)).toHaveLength(7);
  });

  it('короткие/пустые недельные массивы → нули без падения; вода < 1 л в мл', async () => {
    mocks.loadDesktopHomeData.mockReturnValueOnce(
      homeData({
        name: '',
        weekKcal: [],
        weekProtein: null,
        macros: { date: '2026-12-31', kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 750, entries: 0 },
      }),
    );
    await expect(printWeeklyReport()).resolves.toEqual({ ok: true });
    const html = mocks.desktopPrintHtml.mock.calls[0][0] as string;
    expect(html).toContain('750 мл');
    expect(html).not.toContain('Атлет:');
    expect(html).toContain('<tr><td>2026-12-31</td><td>Чт</td><td>0</td><td>0</td></tr>');
    const tbody = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));
    expect(tbody.match(/<tr><td>/g)).toHaveLength(7);
  });

  it('отмена печати → cancelled; ошибки печати и снапшота → { ok: false, error }', async () => {
    mocks.desktopPrintHtml.mockResolvedValueOnce({ printed: false, canceled: true });
    await expect(printWeeklyReport()).resolves.toEqual({ ok: false, cancelled: true });

    mocks.desktopPrintHtml.mockResolvedValueOnce({ printed: false, error: 'printer offline' });
    await expect(printWeeklyReport()).resolves.toEqual({ ok: false, error: 'printer offline' });

    mocks.desktopPrintHtml.mockRejectedValueOnce(new Error('ipc failed'));
    await expect(printWeeklyReport()).resolves.toEqual({ ok: false, error: 'ipc failed' });

    mocks.desktopPrintHtml.mockClear();
    mocks.loadDesktopHomeData.mockImplementationOnce(() => {
      throw new Error('broken snapshot');
    });
    await expect(printWeeklyReport()).resolves.toEqual({ ok: false, error: 'broken snapshot' });
    expect(mocks.desktopPrintHtml).not.toHaveBeenCalled();
  });
});
