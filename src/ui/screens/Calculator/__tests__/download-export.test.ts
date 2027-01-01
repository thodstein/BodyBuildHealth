/**
 * download-export.test.ts — D-30: экспорт/печать калькулятора на Windows desktop
 * идут через desktop-мост (desktopSaveTextFile / desktopPrintHtml); на web —
 * прежние <a download> и print-окно.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ desktop: true }));
vi.mock('../../../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/app-platform')>();
  return { ...actual, isDesktopApp: () => platform.desktop };
});

const bridge = vi.hoisted(() => ({
  desktopSaveTextFile: vi.fn(async (_name: string, _text: string): Promise<{ saved: boolean }> => ({ saved: true })),
  desktopPrintHtml: vi.fn(async (_html: string): Promise<{ printed: boolean }> => ({ printed: true })),
}));
vi.mock('../../../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/desktop-bridge')>();
  return {
    ...actual,
    desktopSaveTextFile: (name: string, text: string) => bridge.desktopSaveTextFile(name, text),
    desktopPrintHtml: (html: string) => bridge.desktopPrintHtml(html),
  };
});

import { downloadTextFile, openPrintWindow } from '../download-export';

beforeEach(() => {
  platform.desktop = true;
  vi.clearAllMocks();
  bridge.desktopSaveTextFile.mockResolvedValue({ saved: true });
  bridge.desktopPrintHtml.mockResolvedValue({ printed: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('D-30: download-export на Windows desktop', () => {
  it('downloadTextFile → desktopSaveTextFile (без Blob/<a download>)', async () => {
    const createUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const ok = downloadTextFile('plan.ics', 'BEGIN:VCALENDAR', 'text/calendar;charset=utf-8');
    expect(ok).toBe(true);
    expect(bridge.desktopSaveTextFile).toHaveBeenCalledWith('plan.ics', 'BEGIN:VCALENDAR');
    await vi.waitFor(() => expect(bridge.desktopSaveTextFile).toHaveBeenCalledTimes(1));
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('openPrintWindow → desktopPrintHtml (без window.open)', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null as never);
    const ok = openPrintWindow('<html>scenario</html>');
    expect(ok).toBe(true);
    expect(bridge.desktopPrintHtml).toHaveBeenCalledWith('<html>scenario</html>');
    expect(openSpy).not.toHaveBeenCalled();
  });
});

describe('D-30: download-export на web — прежний фолбэк', () => {
  it('downloadTextFile использует Blob/<a download>, мост не трогает', () => {
    platform.desktop = false;
    const createUrl = vi.fn(() => 'blob:web');
    const revokeUrl = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const ok = downloadTextFile('plan.ics', 'BEGIN:VCALENDAR');
    expect(ok).toBe(true);
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalled();
    expect(bridge.desktopSaveTextFile).not.toHaveBeenCalled();
  });

  it('openPrintWindow открывает print-окно, мост не трогает', () => {
    platform.desktop = false;
    vi.useFakeTimers();
    try {
      const print = vi.fn();
      const openSpy = vi.spyOn(window, 'open').mockReturnValue({
        document: { write: vi.fn(), close: vi.fn() },
        focus: vi.fn(),
        print,
      } as unknown as Window);
      const ok = openPrintWindow('<html>web</html>');
      expect(ok).toBe(true);
      expect(openSpy).toHaveBeenCalled();
      expect(bridge.desktopPrintHtml).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(print).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
