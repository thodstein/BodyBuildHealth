/**
 * planner-desktop-print.test.ts — D-30: печать/экспорт плана на Windows desktop
 * идут через desktop-мост (desktopPrintHtml / desktopSaveTextFile), а не через
 * window.open/Blob-скачивание; результат async-обёрток — настоящий (не всегда true).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ desktop: true }));
vi.mock('../../../../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../core/app-platform')>();
  return {
    ...actual,
    isDesktopApp: () => platform.desktop,
    isCapacitorNative: () => false,
  };
});

type PrintResult = { printed: boolean; canceled?: boolean; error?: string };
type SaveResult = { saved: boolean; canceled?: boolean; error?: string };

const bridge = vi.hoisted(() => ({
  desktopPrintHtml: vi.fn(async (_html: string): Promise<PrintResult> => ({ printed: true })),
  desktopSaveTextFile: vi.fn(async (_name: string, _text: string): Promise<SaveResult> => ({ saved: true })),
}));
vi.mock('../../../../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../core/desktop-bridge')>();
  return {
    ...actual,
    desktopPrintHtml: (html: string) => bridge.desktopPrintHtml(html),
    desktopSaveTextFile: (name: string, text: string) => bridge.desktopSaveTextFile(name, text),
  };
});

import {
  downloadCoachExport,
  downloadCoachFile,
  printDayReport,
  printMealTimeline,
  printPlanHtml,
} from '../planner-day-print';

beforeEach(() => {
  platform.desktop = true;
  vi.clearAllMocks();
  bridge.desktopPrintHtml.mockResolvedValue({ printed: true });
  bridge.desktopSaveTextFile.mockResolvedValue({ saved: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('D-30: planner-day-print на Windows desktop идёт через desktop-мост', () => {
  it('printPlanHtml: desktopPrintHtml с HTML и реальный результат (true/false)', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null as never);
    await expect(printPlanHtml('День', '<html>menu</html>')).resolves.toBe(true);
    expect(bridge.desktopPrintHtml).toHaveBeenCalledWith('<html>menu</html>');
    expect(openSpy).not.toHaveBeenCalled();

    // Диалог отменён/ошибка — честный false (не оптимистичный true).
    bridge.desktopPrintHtml.mockResolvedValueOnce({ printed: false, canceled: true });
    await expect(printPlanHtml('День', '<html>x</html>')).resolves.toBe(false);
    bridge.desktopPrintHtml.mockRejectedValueOnce(new Error('ipc'));
    await expect(printPlanHtml('День', '<html>x</html>')).resolves.toBe(false);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('downloadCoachFile: desktopSaveTextFile и реальный результат (saved)', async () => {
    await expect(downloadCoachFile('<html>coach</html>', 'plan-coach.html')).resolves.toBe(true);
    expect(bridge.desktopSaveTextFile).toHaveBeenCalledWith('plan-coach.html', '<html>coach</html>');

    bridge.desktopSaveTextFile.mockResolvedValueOnce({ saved: false, canceled: true });
    await expect(downloadCoachFile('<html>x</html>', 'x.html')).resolves.toBe(false);
    bridge.desktopSaveTextFile.mockResolvedValueOnce({ saved: false, error: 'disk' });
    await expect(downloadCoachFile('<html>x</html>', 'x.html')).resolves.toBe(false);
    bridge.desktopSaveTextFile.mockRejectedValueOnce(new Error('ipc'));
    await expect(downloadCoachFile('<html>x</html>', 'x.html')).resolves.toBe(false);
  });

  it('легаси sync-функции печати/скачивания на desktop не открывают окна и не создают Blob', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null as never);
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');

    expect(printDayReport('<p>day</p>')).toBe(true);
    expect(printMealTimeline('<p>timeline</p>')).toBe(true);
    expect(downloadCoachExport('<p>coach</p>', 'coach.html')).toBe(true);

    await vi.waitFor(() => {
      expect(bridge.desktopPrintHtml).toHaveBeenCalledWith('<p>day</p>');
      expect(bridge.desktopPrintHtml).toHaveBeenCalledWith('<p>timeline</p>');
      expect(bridge.desktopSaveTextFile).toHaveBeenCalledWith('coach.html', '<p>coach</p>');
    });
    expect(openSpy).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
  });
});
