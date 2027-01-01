/**
 * weekly-report-print.test.ts — D-30: печать недельного отчёта на Windows
 * desktop идёт через desktop-мост (desktopPrintHtml) полным HTML-документом;
 * на web остаётся прежний скрытый iframe + print().
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ desktop: true }));
vi.mock('../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/app-platform')>();
  return { ...actual, isDesktopApp: () => platform.desktop };
});

const bridge = vi.hoisted(() => ({
  desktopPrintHtml: vi.fn(async (_html: string): Promise<{ printed: boolean }> => ({ printed: true })),
}));
vi.mock('../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/desktop-bridge')>();
  return { ...actual, desktopPrintHtml: (html: string) => bridge.desktopPrintHtml(html) };
});

import { triggerPrintReport } from '../weekly-report.engine';

beforeEach(() => {
  platform.desktop = true;
  vi.clearAllMocks();
  bridge.desktopPrintHtml.mockResolvedValue({ printed: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('D-30: triggerPrintReport', () => {
  it('desktop: полный HTML-документ уходит в desktopPrintHtml, iframe не создаётся', () => {
    triggerPrintReport('<p>week</p>', 'weekly-report.html');
    expect(bridge.desktopPrintHtml).toHaveBeenCalledTimes(1);
    const html = String(bridge.desktopPrintHtml.mock.calls[0][0]);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>weekly-report.html</title>');
    expect(html).toContain('<p>week</p>');
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  });

  it('web: прежний путь — скрытый iframe + print(), мост не вызывается', () => {
    platform.desktop = false;
    const writes: string[] = [];
    const print = vi.fn();
    const fakeIframe = {
      style: { cssText: '' },
      contentWindow: { document: { open: vi.fn(), write: (h: string) => writes.push(h), close: vi.fn() }, print },
      remove: vi.fn(),
    };
    const createSpy = vi.spyOn(document, 'createElement').mockReturnValue(fakeIframe as unknown as HTMLElement);
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation(<T extends Node>(node: T): T => node);

    triggerPrintReport('<p>week</p>', 'weekly-report.html');
    expect(createSpy).toHaveBeenCalledWith('iframe');
    expect(appendSpy).toHaveBeenCalledWith(fakeIframe);
    expect(writes.join('')).toContain('<title>weekly-report.html</title>');
    expect(writes.join('')).toContain('<p>week</p>');
    expect(bridge.desktopPrintHtml).not.toHaveBeenCalled();
  });
});
