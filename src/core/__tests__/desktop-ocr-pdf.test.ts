/**
 * desktop-ocr-pdf.test.ts — PDF на Windows desktop не уходит в серверный
 * ./api/ocr-scanned-pdf даже если UA похож на мобильный: под app:// этого
 * эндпоинта нет, идёт локальный путь pdf-parser/ocr.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

describe('Windows desktop: PDF не идёт в серверный OCR', () => {
  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new TypeError('offline desktop test'));
  });

  it('mobile-UA + desktop: /api/ocr-scanned-pdf не вызывается', async () => {
    vi.doMock('../app-platform', () => ({
      isNativeApp: () => false,
      isCapacitorNative: () => false,
      isDesktopApp: () => true,
    }));
    vi.doMock('../../engines/pdf-parser.engine', () => ({
      parseLabText: () => ({ values: [], warnings: [], date: undefined }),
      parseLabFile: async () => ({ values: [], rawText: '', source: 'pdf', warnings: [] }),
      ocrScannedPdf: async () => '',
    }));
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; Pixel 8)');
    try {
      const { processUploadedFile } = await import('../ocr-engine');
      const file = new File(['%PDF-1.7 fake'], 'scan.pdf', { type: 'application/pdf' });
      const result = await processUploadedFile(file);
      expect(result.source).toBe('pdf');
      const calls = (fetchMock.mock.calls as any[]).map((call) => String(call[0]));
      expect(calls.some((url) => url.includes('/api/ocr-scanned-pdf'))).toBe(false);
    } finally {
      ua.mockRestore();
      vi.doUnmock('../app-platform');
      vi.doUnmock('../../engines/pdf-parser.engine');
    }
  });
});
