/**
 * E2E-тесты реального бинарного PDF (`parsePDF` через `pdfjs-dist`)
 * и координатной группировки текстового слоя в `api/ocr-scanned-pdf.ts`.
 * Все данные строго синтетические, без ПДн.
 */
import { describe, expect, it } from 'vitest';
import { parsePDF, parseLabText } from '../../engines/pdf-parser.engine';
import { groupPdfTextItemsToLines } from '../../../api/ocr-scanned-pdf';

interface PdfTextLine {
  x: number;
  y: number;
  text: string;
}

function escapePdfString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Собирает минимальный валидный бинарный PDF 1.4 с точными X/Y-координатами текста. */
function buildMinimalTextPdf(pages: PdfTextLine[][]): ArrayBuffer {
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjIds: number[] = [];
  const nextIdStart = 4;

  pages.forEach((_, idx) => {
    pageObjIds.push(nextIdStart + idx * 2);
  });

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

  pages.forEach((lines, idx) => {
    const pageId = nextIdStart + idx * 2;
    const contentId = pageId + 1;
    const streamBody = lines
      .map((l) => `BT /F1 10 Tf 1 0 0 1 ${l.x} ${l.y} Tm (${escapePdfString(l.text)}) Tj ET`)
      .join('\n');
    const streamBytes = new TextEncoder().encode(streamBody).length;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    );
  });

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let cursor = 0;

  const push = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    cursor += bytes.length;
  };

  push('%PDF-1.4\n');
  for (const obj of objects) {
    offsets.push(cursor);
    push(obj);
  }

  const xrefStart = cursor;
  push(`xref\n0 ${offsets.length}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const total = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    total.set(c, pos);
    pos += c.length;
  }
  return total.buffer;
}

describe('E2E бинарного PDF: parsePDF и координатная группировка', () => {
  it('parsePDF корректно разбирает многостраничный бинарный PDF с колонками X/Y', async () => {
    // В Node/vitest подключаем локальный fake-worker pdfjs без CDN.
    // @ts-expect-error — pdfjs не публикует типы для модуля воркера.
    const workerModule = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
    (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = workerModule;

    const row = (y: number, cols: [string, string, string, string]): PdfTextLine[] => [
      { x: 40, y, text: cols[0] },
      { x: 200, y, text: cols[1] },
      { x: 280, y, text: cols[2] },
      { x: 370, y, text: cols[3] },
    ];

    const pdfBuffer = buildMinimalTextPdf([
      [
        { x: 40, y: 780, text: 'Laboratory Report' },
        ...row(740, ['ALT', '42', 'U/L', '< 41']),
        ...row(715, ['AST', '38', 'U/L', '< 40']),
        ...row(690, ['Glucose', '5.2', 'mmol/L', '4.1 - 6.1']),
        ...row(665, ['Hemoglobin', '148', 'g/L', '132 - 172']),
        ...row(640, ['WBC', '7.4', '10^9/L', '3.9 - 10.9']),
      ],
      [
        { x: 40, y: 780, text: 'Page 2' },
        ...row(740, ['Creatinine', '88', 'umol/L', '62 - 106']),
        ...row(715, ['TSH', '1.85', 'mIU/L', '0.27 - 4.2']),
        ...row(690, ['Ferritin', '128', 'ng/mL', '30 - 400']),
        ...row(665, ['LDL', '2.1', 'mmol/L', '< 2.59']),
      ],
    ]);

    const res = await parsePDF(pdfBuffer);
    const byCode = (code: string) => res.values.find((v) => v.code === code);

    expect(res.values.length).toBeGreaterThanOrEqual(9);
    expect(byCode('ALT')?.value).toBe(42);
    expect(byCode('ALT')?.refHigh).toBe(41);
    expect(byCode('AST')?.value).toBe(38);
    expect(byCode('AST')?.refHigh).toBe(40);
    expect(byCode('GLU')?.value).toBeCloseTo(5.2, 2);
    expect(byCode('GLU')?.refLow).toBeCloseTo(4.1, 2);
    expect(byCode('GLU')?.refHigh).toBeCloseTo(6.1, 2);
    expect(byCode('HGB')?.value).toBe(148);
    expect(byCode('WBC')?.value).toBeCloseTo(7.4, 2);
    expect(byCode('CREAT')?.value).toBe(88);
    expect(byCode('TSH')?.value).toBeCloseTo(1.85, 2);
    expect(byCode('FER')?.value).toBe(128);
    expect(byCode('LDL')?.value).toBeCloseTo(2.1, 2);
    expect(byCode('LDL')?.refHigh).toBeCloseTo(2.59, 2);
  }, 30_000);

  it('groupPdfTextItemsToLines сохраняет порядок строк (Y↓) и колонки (\\t) для кириллицы РФ', () => {
    const items = [
      // Строка 2 перемешана по порядку, чтобы проверить сортировку по Y и X
      { str: '62 - 106', x: 360, y: 690, width: 45, height: 10 },
      { str: 'Креатинин', x: 40, y: 691, width: 70, height: 10 },
      { str: 'мкмоль/л', x: 270, y: 690, width: 48, height: 10 },
      { str: '88', x: 210, y: 689, width: 15, height: 10 },
      // Строка 1 (выше по странице — больше Y)
      { str: 'АЛТ', x: 40, y: 720, width: 25, height: 10 },
      { str: '42', x: 210, y: 720, width: 15, height: 10 },
      { str: 'Ед/л', x: 270, y: 720, width: 25, height: 10 },
      { str: '< 41', x: 360, y: 720, width: 25, height: 10 },
      // Пустой шум должен быть отфильтрован
      { str: '   ', x: 10, y: 710, width: 5, height: 10 },
    ];

    const lines = groupPdfTextItemsToLines(items);
    expect(lines).toEqual([
      'АЛТ\t42\tЕд/л\t< 41',
      'Креатинин\t88\tмкмоль/л\t62 - 106',
    ]);

    const parsed = parseLabText(lines.join('\n'));
    expect(parsed.values.find((v) => v.code === 'ALT')?.value).toBe(42);
    expect(parsed.values.find((v) => v.code === 'CREAT')?.value).toBe(88);
    expect(parsed.values.find((v) => v.code === 'CREAT')?.refLow).toBe(62);
    expect(parsed.values.find((v) => v.code === 'CREAT')?.refHigh).toBe(106);
  });
});
