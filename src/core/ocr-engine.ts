import {
  parseLabText as parseLabTextFromPdf,
  parseLabFile,
  ocrScannedPdf,
  type ParsedLabResult as PdfParsedLabResult,
} from '../engines/pdf-parser.engine';
import { parseNutritionText, type ParsedMeal } from '../engines/nutrition-ocr-parser';
import {
  parseLabText as parseLabTextProviderAware,
  detectProvider,
  parseLabTextFromWords,
  labTableTextFromWords,
} from './lab-auto-parser';
import { extractOcrWordsFromTesseract, type OcrWord } from './ocr-table-layout';
import { boundProvesSide } from './lab-bound';
import { parseLabResults as parseWithBiomarkerRegex, type ExtractedMarker } from '../engines/biomarker-regex-engine';
import { ucumInfo } from './constants';
import { mapToUcumCode, normalizeLabMeasurement } from './labs-mapping';
import { getLabNorm } from '../engines/lab-norms.engine';
import { detectLabProvider, isGroupHeaderLine, LAB_PROVIDER_LABELS, type LabProviderId } from './lab-providers';
import { adaptLabMeasurementAndRef, type ReferenceContext } from './lab-reference-adapter';
import { db } from './db';
import { notifyDataChange } from './data-link';
import { formatDate } from './utils/date-utils';
import { isDesktopApp, isNativeApp } from './app-platform';
import type { LabPoint } from './types';

/** Windows desktop (Electron): локальный хост без серверных ./api/*. */
function isDesktopHost(): boolean {
  try {
    return isDesktopApp() === true;
  } catch {
    // Частичные моки app-platform в тестах могут не отдавать isDesktopApp.
    return false;
  }
}

/**
 * Robust file-as-text reader. Uses Blob.text() when available (modern browsers),
 * falls back to FileReader + TextDecoder for older browsers / jsdom where
 * File.prototype.text is not implemented.
 */
async function readFileAsText(file: File | Blob): Promise<string> {
  if (typeof (file as any).text === 'function') {
    try {
      return await (file as any).text();
    } catch {
      // fall through to FileReader path
    }
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const result = reader.result;
        if (typeof result === 'string') resolve(result);
        else if (result instanceof ArrayBuffer) resolve(new TextDecoder('utf-8').decode(result));
        else resolve('');
      } catch (e) {
        reject(e);
      }
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsText(file);
  });
}

export async function readFileAsArrayBuffer(file: File | Blob): Promise<ArrayBuffer> {
  if (typeof (file as any).arrayBuffer === 'function') {
    try {
      return await (file as any).arrayBuffer();
    } catch {
      /* use FileReader */
    }
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error('FileReader returned an invalid buffer'));
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Уменьшает кадр до лимитов и кодирует JPEG. Экспортируется для vision-слоя:
 * AI-эндпоинту не нужен исходный 12-МП кадр, а повторять canvas-обвязку в
 * двух местах — два разных поведения на одном и том же WebView.
 */
export async function prepareImageForServer(
  file: File,
  limits?: { maxSide?: number; maxPixels?: number },
): Promise<Blob> {
  if (typeof document === 'undefined') return file;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return file;
  // Без рабочего 2d-контекста сжатие невозможно: раньше код всё равно шёл
  // в <img>-декодирование и висел 15 секунд на таймауте (jsdom, WebView без
  // canvas), из-за чего распознавание выглядело «зависшим».
  try {
    const probe = document.createElement('canvas');
    if (typeof probe.getContext !== 'function' || !probe.getContext('2d')) return file;
  } catch {
    return file;
  }
  // Дефолт (1280/1.6МП) заточен под аплоад на сервер: экономия трафика.
  // Для оффлайн-OCR бланка анализов разрешение — главный фактор точности:
  // цифры референсных колонок ~8-10pt, и на 1280px они становятся неразборчивы.
  // Лабовый режим повышает лимиты до 2400/4МП (А4-бланк 8pt-шрифт читается чётко,
  // память WebView удерживается); дефолт 1280/1.6МП — для серверного аплоада еды.
  const maxSide = limits?.maxSide ?? 1280;
  const maxPixels = limits?.maxPixels ?? 1_600_000;
  const jpegQuality = maxSide >= 2000 ? 0.85 : 0.65;
  const withTimeout = <T>(promise: Promise<T>, ms: number, message: string): Promise<T> =>
    Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);

  const encodeCanvas = async (canvas: HTMLCanvasElement): Promise<Blob | null> =>
    withTimeout(
      new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', jpegQuality)),
      10_000,
      'image encode timeout',
    );

  try {
    // Декодируем БЕЗ resize-хинтов: createImageBitmap с парой
    // resizeWidth+resizeHeight сплющивает высокий скриншот (1080×2400)
    // в квадрат 1280×1280 — текст сжимается по вертикали вдвое и OCR
    // не видит вообще ничего. Точный размер + canvas-кап ниже.
    const bitmap =
      typeof createImageBitmap === 'function'
        ? await withTimeout(createImageBitmap(file), 15_000, 'image decode timeout')
        : null;
    if (!bitmap) throw new Error('createImageBitmap unavailable');
    const scale = Math.min(
      1,
      maxSide / Math.max(bitmap.width, bitmap.height),
      Math.sqrt(maxPixels / Math.max(1, bitmap.width * bitmap.height)),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const compressed = await encodeCanvas(canvas);
    // Screenshots are already ~0.5 MB PNG — re-encoding to JPEG at 0.65 can hurt OCR.
    // Only use compressed if it's meaningfully smaller and original is large.
    return compressed && compressed.size < file.size * 0.85 && file.size > 2 * 1024 * 1024 ? compressed : file;
  } catch {
    // Older Telegram WebViews may not implement createImageBitmap. Decode via
    // an HTMLImageElement instead of falling back to the full camera file.
    try {
      if (typeof Image === 'undefined' || typeof URL?.createObjectURL !== 'function') {
        if (file.size > 5 * 1024 * 1024)
          throw new Error('Фото слишком большое и не удалось сжать. Сделайте скриншот экрана вместо фото камеры.');
        return file;
      }
      const url = URL.createObjectURL(file);
      try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
          const element = new Image();
          const timer = setTimeout(() => reject(new Error('image decode timeout')), 15_000);
          element.onload = () => {
            clearTimeout(timer);
            resolve(element);
          };
          element.onerror = () => {
            clearTimeout(timer);
            reject(new Error('image decode failed'));
          };
          element.src = url;
        });
        const scale = Math.min(
          1,
          maxSide / Math.max(image.width, image.height),
          Math.sqrt(maxPixels / Math.max(1, image.width * image.height)),
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          if (file.size > 5 * 1024 * 1024) throw new Error('Не удалось сжать фото. Сделайте скриншот.');
          return file;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const compressed = await encodeCanvas(canvas);
        if (compressed && compressed.size < file.size * 0.85 && file.size > 2 * 1024 * 1024) return compressed;
        if (file.size > 5 * 1024 * 1024)
          throw new Error('Фото слишком большое даже после сжатия. Сделайте скриншот экрана.');
        return file;
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      if (file.size > 5 * 1024 * 1024) throw e;
      return file;
    }
  }
}

export interface OCRResult {
  text: string;
  labs: ParsedLabValue[];
  meals: ParsedMeal[];
  source: 'pdf' | 'image' | 'text';
  confidence: number;
  warnings: string[];
  /**
   * Дата бланка в формате YYYY-MM-DD, если она распозналась (русский бланк
   * печатает «Дата …»).
   */
  date?: string;
  /** Распознанная лаборатория РФ (`gemotest`, `invitro`, `helix`, `kdl`, `cmd`, ...). */
  provider?: LabProviderId;
  /** Строки с числами, которые не удалось сопоставить с каталогом (для ручной проверки). */
  unmatchedLines?: string[];
}

export interface ParsedLabValue {
  code: string;
  name: string;
  value: number;
  unit: string;
  refLow?: number;
  refHigh?: number;
  isAbnormal?: boolean;
  raw?: string;
  confidence?: number;
  /**
   * Проход 138: знак границы из бланка («>1000», «<0.5»).
   */
  bound?: '<' | '>';
  /** Происхождение референсного диапазона. */
  refSource?: 'blank' | 'lab_preset' | 'app';
  /** Флаг отличия референса бланка от нормы приложения (>12%). */
  differsFromAppNorm?: boolean;
  /** Единица бланка несоизмерима с единицей хранения приложения. */
  unitIncompatible?: boolean;
  /** Исходные неконвертированные данные с бланка (provenance). */
  rawValue?: number;
  rawUnit?: string;
  rawRefLow?: number;
  rawRefHigh?: number;
  refUnit?: string;
  /** Была ли единица подставлена по умолчанию, а не найдена на бланке. */
  unitInferred?: boolean;
}

// Дедупликация DIVERGENT-пар из UCUM_MAP (`PROG`/`PROGESTERONE`, `P`/`PHOSPHORUS`):
// один и тот же маркер может прийти разными кодами от табличного, провайдерского
// и regex-парсеров. Не ломая UCUM_MAP, оставляем одну запись на пару.
const DIVERGENT_OCR_PAIRS: Array<[string, string]> = [
  ['PROG', 'PROGESTERONE'],
  ['P', 'PHOSPHORUS'],
];

function findDivergentTwin(code: string): string | undefined {
  for (const [a, b] of DIVERGENT_OCR_PAIRS) {
    if (code === a) return b;
    if (code === b) return a;
  }
  return undefined;
}

/**
 * Merge results from both parsers, preferring provider-aware results.
 * Auto-convert units using UCUM_MAP coefficients.
 */
function mergeParsedResults(
  pdfResults: ParsedLabValue[],
  providerResults: {
    marker: string;
    value: number;
    unit: string;
    confidence: number;
    refLow?: number;
    refHigh?: number;
    bound?: '<' | '>';
  }[],
  provider: string | undefined,
  ctx?: ReferenceContext,
): { labs: ParsedLabValue[]; warnings: string[] } {
  const warnings: string[] = [];
  const tableByCode = new Map<string, ParsedLabValue>();
  for (const pv of pdfResults) {
    const code = mapToUcumCode(pv.code);
    if (!tableByCode.has(code)) tableByCode.set(code, { ...pv, code });
  }
  const providerByCode = new Map<string, (typeof providerResults)[number]>();
  for (const pr of providerResults) {
    const code = mapToUcumCode(pr.marker);
    if (!providerByCode.has(code)) providerByCode.set(code, pr);
  }

  // Дедупликация DIVERGENT-пар из UCUM_MAP (`PROG`/`PROGESTERONE`, `P`/`PHOSPHORUS`):
  const hasExplicitRef = (code: string): boolean => {
    const t = tableByCode.get(code);
    const p = providerByCode.get(code);
    return t?.refLow !== undefined || t?.refHigh !== undefined || p?.refLow !== undefined || p?.refHigh !== undefined;
  };
  for (const [primary, secondary] of DIVERGENT_OCR_PAIRS) {
    const hasPrimary = tableByCode.has(primary) || providerByCode.has(primary);
    const hasSecondary = tableByCode.has(secondary) || providerByCode.has(secondary);
    if (hasPrimary && hasSecondary) {
      const winner = !hasExplicitRef(primary) && hasExplicitRef(secondary) ? secondary : primary;
      const loser = winner === primary ? secondary : primary;
      tableByCode.delete(loser);
      providerByCode.delete(loser);
    }
  }

  const codes = new Set([...tableByCode.keys(), ...providerByCode.keys()]);
  const labs = [...codes].map((code) => {
    const table = tableByCode.get(code);
    const providerValue = providerByCode.get(code);
    // Provider parser is useful for split OCR rows, while the table parser
    // carries the authoritative unit and reference range when available.
    const source = table?.refLow !== undefined || table?.refHigh !== undefined ? table : providerValue || table!;
    const sourceUnit = source.unit || '';
    const refUnit = table?.unit || source.unit || '';
    const rawRefLow =
      table?.refLow !== undefined
        ? table.refLow
        : providerValue?.refLow !== undefined
          ? providerValue.refLow
          : undefined;
    const rawRefHigh =
      table?.refHigh !== undefined
        ? table.refHigh
        : providerValue?.refHigh !== undefined
          ? providerValue.refHigh
          : undefined;
    const effectiveUnit =
      table?.refLow !== undefined || table?.refHigh !== undefined
        ? sourceUnit
        : providerValue?.refLow !== undefined || providerValue?.refHigh !== undefined
          ? providerValue.unit || refUnit
          : sourceUnit;

    const normalized = normalizeLabMeasurement(code, source.value, sourceUnit);
    const providerNormalized = providerValue
      ? normalizeLabMeasurement(code, providerValue.value, providerValue.unit || sourceUnit).value
      : undefined;
    const bound =
      source.bound ??
      (providerNormalized !== undefined && Math.abs(providerNormalized - normalized.value) < 1e-9
        ? providerValue?.bound
        : undefined);

    const adapted = adaptLabMeasurementAndRef({
      code,
      value: source.value,
      unit: effectiveUnit || sourceUnit,
      unitInferred: table?.unitInferred,
      refLow: rawRefLow,
      refHigh: rawRefHigh,
      refUnit: table?.refUnit,
      bound,
      provider,
      sex: ctx?.sex,
      age: ctx?.age,
      cyclePhase: ctx?.cyclePhase,
    });
    if (adapted.decimalShiftWarning) warnings.push(adapted.decimalShiftWarning);
    if (adapted.unitIncompatible) {
      warnings.push(`Несовместимые единицы для ${adapted.name}: бланк в «${adapted.rawUnit}» — проверьте вручную.`);
    }

    const result: ParsedLabValue = {
      code,
      name: adapted.name,
      value: adapted.value,
      unit: adapted.unit,
      refLow: adapted.refLow,
      refHigh: adapted.refHigh,
      refSource: adapted.refSource,
      differsFromAppNorm: adapted.differsFromAppNorm,
      unitIncompatible: adapted.unitIncompatible,
      rawValue: adapted.rawValue,
      rawUnit: adapted.rawUnit,
      rawRefLow: adapted.rawRefLow,
      rawRefHigh: adapted.rawRefHigh,
      unitInferred: table?.unitInferred,
      isAbnormal: adapted.isAbnormal ?? table?.isAbnormal,
      bound,
      confidence: table?.confidence ?? providerValue?.confidence,
      raw: isUsefulRawLine(table?.raw) ? table?.raw : undefined,
    };
    if (table && providerValue) {
      const providerVal = normalizeLabMeasurement(code, providerValue.value, providerValue.unit).value;
      if (Math.abs(providerVal - adapted.value) > Math.max(0.01, Math.abs(adapted.value) * 0.05)) {
        warnings.push(`Разные варианты распознавания для ${result.name}; выбран табличный результат.`);
      }
    }
    return result;
  });
  const bounded = labs.filter((l) => l.bound);
  if (bounded.length > 0) {
    warnings.push(
      'Границы вместо чисел: ' +
        bounded.map((l) => `${l.name} ${l.bound}${l.value}`).join(', ') +
        ' — сохранено по числу из бланка, знак границы показан рядом.',
    );
  }
  return { labs, warnings };
}

function collectUnmatchedNumericLines(rawText: string, labs: ParsedLabValue[]): string[] {
  const matchedRaws = new Set(labs.map((l) => (l.raw || '').replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean));
  const out: string[] = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (line.length < 4 || line.length > 160) continue;
    if (isGroupHeaderLine(line)) continue;
    if (!/\d+(?:[.,]\d+)?/.test(line)) continue;
    if (/^(?:тел\.?|8\s*800|\d{6}|инн|огрн|гост|лиценз|сертификат|стр\.|страница|печать|дата)/i.test(line)) continue;
    if (matchedRaws.has(line.toLowerCase())) continue;
    // Пропускаем уже распознанные строки по наличию числа рядом с известной единицей
    const hasLabUnit =
      /(?:ммоль|мкмоль|нмоль|пмоль|мкг|мг|нг|пг|мкме|мед|ме|ед|е|г|мл|л|%|мм\/ч|фл|сек|x10\*?\d+|10\^?\d+|ng|pg|mg|ug|mmol|umol|nmol|pmol|u\/l|g\/l)/i.test(
        line,
      );
    if (!hasLabUnit) continue;
    if ([...matchedRaws].some((r) => r.includes(line.toLowerCase().slice(0, 18)))) continue;
    out.push(line);
    if (out.length >= 25) break;
  }
  return out;
}

function parseLabTextAllWays(
  rawText: string,
  extractionMethod: string,
  ctx?: ReferenceContext,
  words?: OcrWord[],
): { labs: ParsedLabValue[]; provider: LabProviderId; warnings: string[]; date?: string; unmatchedLines: string[] } {
  const parsed = parseLabTextFromPdf(rawText, ctx);
  let pdfLabs = parsed.values.map((v) => ({ ...v }));
  let providerResults: ReturnType<typeof parseLabTextProviderAware> = parseLabTextProviderAware(rawText, ctx);
  let formDate = parsed.date;
  // Если Tesseract вернул слова с боксами, табличная реконструкция даёт чистые
  // строки «название / значение / единица / референс». Её результаты идут
  // первыми при дедупликации по коду, а сырой текст остаётся fallback'ом для
  // строк, которые раскладка не восстановила.
  if (words && words.length > 0) {
    const tableResults = parseLabTextFromWords(words, ctx);
    const tableText = labTableTextFromWords(words);
    if (tableResults.length > 0) {
      const tablePdf = tableText ? parseLabTextFromPdf(tableText, ctx) : undefined;
      if (tablePdf && tablePdf.values.length > 0) {
        const pdfByCode = new Map<string, (typeof pdfLabs)[number]>();
        for (const value of [...tablePdf.values, ...pdfLabs]) {
          const code = mapToUcumCode(value.code);
          if (!pdfByCode.has(code)) pdfByCode.set(code, value);
        }
        pdfLabs = [...pdfByCode.values()];
        if (!formDate && tablePdf.date) formDate = tablePdf.date;
      }
      const providerByCode = new Map<string, (typeof providerResults)[number]>();
      for (const item of [...tableResults, ...providerResults]) {
        const code = mapToUcumCode(item.marker);
        if (!providerByCode.has(code)) providerByCode.set(code, item);
      }
      providerResults = [...providerByCode.values()];
    }
  }
  const provider = detectLabProvider(rawText);
  const merged = mergeParsedResults(pdfLabs, providerResults, provider !== 'unknown' ? provider : undefined, ctx);
  const labs = merged.labs;
  const regexResults = parseWithBiomarkerRegex(rawText, extractionMethod);

  // Build a lookup of existing labs by canonical code so the regex parser can
  // augment rather than be blocked by earlier (possibly lower-quality) results.
  const labsByCode = new Map<string, ParsedLabValue>();
  for (const l of labs) labsByCode.set(mapToUcumCode(l.code), l);

  for (const marker of regexResults.extractedMarkers) {
    const code = mapToUcumCode(marker.code);
    const normalized = normalizeLabMeasurement(code, marker.value, marker.unit);
    // ec50 from biomarker-regex is a statistical bound, NOT a clinical reference.
    // Only use it as refHigh when the catalog provides no reference (rare markers).
    const info = ucumInfo(code);
    const refHigh =
      marker.ec50 > 0 && !info ? normalizeLabMeasurement(code, marker.ec50, marker.unit).value : undefined;
    const newLab: ParsedLabValue = {
      code,
      name: marker.name,
      value: normalized.value,
      unit: normalized.unit,
      refHigh,
      isAbnormal: info
        ? normalized.value > info.uln || normalized.value < info.lln
        : refHigh !== undefined
          ? normalized.value > refHigh
          : undefined,
      raw: isUsefulRawLine(marker.sourceLine) ? marker.sourceLine : undefined,
    };
    const existing = labsByCode.get(code);
    if (!existing) {
      // Не добавляем второй код из DIVERGENT-пары (`PROG`/`PROGESTERONE`, `P`/`PHOSPHORUS`),
      // если первый уже принят табличным/провайдерским парсером.
      const twin = findDivergentTwin(code);
      if (twin && labsByCode.has(twin)) continue;
      // New marker not found by other parsers — add it.
      labsByCode.set(code, newLab);
      labs.push(newLab);
      continue;
    }
    // Marker already found — only override if the new result is strictly better
    // (has a reference range when the existing one doesn't, or has a unit when
    // the existing one doesn't).
    const existingHasRange = existing.refLow !== undefined || existing.refHigh !== undefined;
    const newHasRange = newLab.refHigh !== undefined;
    if (newHasRange && !existingHasRange) {
      const idx = labs.indexOf(existing);
      if (idx >= 0) labs[idx] = newLab;
      labsByCode.set(code, newLab);
    }
  }
  const unmatchedLines = collectUnmatchedNumericLines(rawText, labs);
  return {
    labs,
    provider,
    warnings: [...merged.warnings, ...regexResults.warnings],
    date: formDate,
    unmatchedLines,
  };
}

/**
 * Rank OCR passes for a lab report by parsed, canonical biomarkers instead of
 * generic text length. Food-oriented OCR scoring rewards kcal/macros and can
 * prefer a noisy page over a shorter but useful lab table on Android.
 */
function labOcrCandidateQuality(text: string): { score: number; labCount: number } {
  if (!text.trim()) return { score: 0, labCount: 0 };
  try {
    const parsed = parseLabTextAllWays(text, 'tesseract.js');
    const labs = finalizeLabCandidates(parsed.labs);
    const withReference = labs.filter((lab) => lab.refLow !== undefined || lab.refHigh !== undefined).length;
    const withUnit = labs.filter((lab) => Boolean(lab.unit)).length;
    // Recognized markers dominate; reference ranges and units break ties.
    return {
      score: labs.length * 100 + withReference * 15 + withUnit * 5,
      labCount: labs.length,
    };
  } catch {
    return { score: 0, labCount: 0 };
  }
}

/** Deterministic selector used by the on-device lab OCR pipeline. */
function pickBestLabOcrTextIndex(texts: string[]): number {
  let bestIndex = -1;
  let bestScore = -1;
  for (let i = 0; i < texts.length; i++) {
    const score = labOcrCandidateQuality(texts[i] || '').score;
    if (score > bestScore) {
      bestIndex = i;
      bestScore = score;
    }
  }
  return bestIndex;
}

export function pickBestLabOcrText(texts: string[]): string {
  const bestIndex = pickBestLabOcrTextIndex(texts);
  return bestIndex >= 0 ? texts[bestIndex] || '' : '';
}

function shouldRetryPdfWithOcr(text: string, labs: ParsedLabValue[]): boolean {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  if (!cleanText || cleanText.length < 80 || /�|\uFFFD|invalid pdf|pdf parsing/i.test(cleanText)) return true;
  if (labs.length === 0) return true;
  const headerHits =
    cleanText.match(/анализ|показател|результат|референ|единиц|наименование|лаборатор|гемотест|инвитро|хеликс|kdl/gi)
      ?.length ?? 0;
  const numericTokens = cleanText.match(/\d+(?:[.,]\d+)?/g)?.length ?? 0;
  return labs.length < 2 && (headerHits === 0 || numericTokens < 2);
}

export function finalizeLabCandidates(labs: ParsedLabValue[], warnings?: string[]): ParsedLabValue[] {
  const byCode = new Map<string, ParsedLabValue>();
  for (const lab of labs) {
    const code = mapToUcumCode(lab.code);
    if (!code || !Number.isFinite(lab.value) || lab.value < 0) continue;
    // Reject OCR fragments (units, footer words, order numbers) that are not
    // canonical marker codes. Real canonical codes are ASCII identifiers;
    // Cyrillic/space/slash fragments must never reach the diary.
    if (!/^[A-Z][A-Z0-9_]*$/i.test(code)) continue;
    // Zero is a valid result for urine microscopy and test-strip markers
    // (e.g. "лейкоциты: 0", "белок: отрицательно"). It used to be removed
    // here after the parsers had already recognized it.
    const isUrineMarker =
      code.startsWith('URINE_') ||
      code.startsWith('NECHIP_') ||
      code === 'UROBILINOGEN' ||
      code === 'UROBILINOGEN_QR' ||
      code === 'PROTEIN_24H' ||
      code === 'CREATININE_URINE';
    const explicitZero =
      lab.value === 0 &&
      /(?:^|\s)0(?:[.,]0*)?\s*[+*]*\s*(?:%|[а-яa-z]+\s*\/\s*[а-яa-z]+|[а-яa-z]+\s*[а-яa-z]+)/i.test(lab.raw || '');
    if (lab.value === 0 && !isUrineMarker && !explicitZero) continue;
    // Skip false-positive codes from combined-line parsing: section headers
    // concatenated with marker names (e.g. "ОБЩИЙ АНАЛИЗ КРОВИ ГЕМОГЛОБИН")
    // produce codes that are clearly not canonical marker identifiers.
    if (code.includes(' ') || code.length > 30) continue;
    // Infer unit from canonical defaults when OCR couldn't extract one.
    // Previously, labs without a unit were silently dropped, which caused
    // many valid markers to be lost when the OCR split units into separate
    // columns or failed to recognize abbreviated unit forms.
    let unit = lab.unit;
    if (!unit) {
      // Проход 174: каталог ищется одним правилом (`ucumInfo`) — смешанный
      // регистр ключа (`HbA1c`) больше не оставляет анализ без единицы, а
      // значит и не выбрасывает его из результата распознавания.
      const info = ucumInfo(code);
      if (info?.prefUnit) unit = info.prefUnit;
      else {
        // Fall back to the biomarker-regex UNIT_MAP defaults by canonical code.
        const biomarkerUnit = INFERRED_UNITS_BY_CODE[code.toUpperCase()];
        if (biomarkerUnit) unit = biomarkerUnit;
      }
    }
    if (unit === undefined || unit === null) {
      // Неизвестный маркер без единицы раньше исчезал молча. Не подставляем
      // норму/единицу от себя, но говорим пользователю, что строка не
      // сопоставлена с каталогом и её нужно проверить вручную.
      const label = String(lab.name || lab.code || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      if (label.length >= 2) warnings?.push(`Показатель «${label}» не сопоставлен с каталогом — проверьте вручную.`);
      continue;
    }
    const current = byCode.get(code);
    if (!current) {
      byCode.set(code, { ...lab, code, unit });
      continue;
    }
    const currentHasRange = current.refLow !== undefined || current.refHigh !== undefined;
    const nextHasRange = lab.refLow !== undefined || lab.refHigh !== undefined;
    if (nextHasRange && !currentHasRange) byCode.set(code, { ...lab, code, unit });
    else if (nextHasRange === currentHasRange && lab.value === current.value && !current.isAbnormal && lab.isAbnormal) {
      byCode.set(code, { ...lab, code, unit });
    }
  }
  return [...byCode.values()];
}

// Fallback unit lookup for codes that are in the biomarker dictionary but
// not in UCUM_MAP. This keeps markers alive even when OCR loses the unit.
const INFERRED_UNITS_BY_CODE: Record<string, string> = {
  TSH: 'mIU/L',
  E2: 'pmol/L',
  PRL: 'mIU/L',
  LH: 'IU/L',
  FSH: 'IU/L',
  'IGF-1': 'ng/mL',
  PSA: 'ng/mL',
  HGB: 'g/L',
  HCT: '%',
  WBC: '10^9/L',
  RBC: '10^12/L',
  PLT: '10^9/L',
  FERRITIN: 'ng/mL',
  VITD: 'ng/mL',
  B12: 'pg/mL',
  FOL: 'ng/mL',
  INS: 'mIU/L',
  HbA1c: '%',
  D_DIMER: 'ng/mL',
  FIBRINOGEN: 'g/L',
  TROPONIN: 'ng/mL',
  HOMOCYSTEINE: 'mcmol/L',
  CORTISOL: 'nmol/L',
  AMYLASE: 'U/L',
  LIPASE: 'U/L',
  C_PEPTIDE: 'ng/mL',
  ACTH: 'pg/mL',
  ALDOSTERONE: 'pg/mL',
  PTH: 'pg/mL',
  MPV: 'fL',
  TPO_AB: 'IU/mL',
  TG_AB: 'IU/mL',
  APTT: 's',
  PT: 's',
  INR: '',
};

function isUsefulRawLine(raw: string | undefined): boolean {
  if (!raw) return false;
  const line = raw.replace(/\s+/g, ' ').trim();
  return line.length >= 3 && !/^(?:error|warning|invalid pdf|pdf parsing)/i.test(line);
}

function isMobileClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900)
  );
}

async function serverOcrScannedPdf(file: File): Promise<string> {
  const bytes = new Uint8Array(await readFileAsArrayBuffer(file));
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  const response = await fetch('./api/ocr-scanned-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: btoa(binary) }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.ok) throw new Error(payload.error || `Server OCR HTTP ${response.status}`);
  return typeof payload.text === 'string' ? payload.text : '';
}

async function serverOcrImage(
  file: File,
  purpose: 'labs' | 'nutrition' = 'nutrition',
): Promise<{ text: string; meals?: ParsedMeal[] }> {
  // Бланк анализов: те же лимиты, что и у оффлайн-ветки (1800/2.6МП). Дефолтный
  // серверный аплоад (1280/1.6МП) делает цифры референсных колонок (~8-10pt)
  // неразборчивыми — повышаем разрешение именно для lab-режима.
  const upload =
    purpose === 'labs'
      ? await prepareImageForServer(file, { maxSide: 1800, maxPixels: 2_600_000 })
      : await prepareImageForServer(file);
  if (upload.size > 10 * 1024 * 1024) {
    throw new Error('Фото слишком большое для мобильного OCR. Уменьшите изображение или сделайте скриншот экрана.');
  }
  const bytes = new Uint8Array(await readFileAsArrayBuffer(upload));
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  const appBase = typeof document !== 'undefined' && document.baseURI ? document.baseURI : '';
  const resolveEndpoint = (path: string): string => {
    // In Telegram WebView window.location.origin can belong to Telegram,
    // while document.baseURI still points to the deployed Mini App.
    try {
      return appBase ? new URL(path, appBase).toString() : path;
    } catch {
      return path;
    }
  };
  // Лабовому режиму нужен image-эндпоинт первым: scanned-pdf для kind='image'
  // идёт через PSM 3 без препроцессинга и без lab-safe слияния проходов, поэтому
  // он остаётся только fallback'ом. Для питания порядок прежний (legacy).
  const endpoints =
    purpose === 'labs'
      ? [resolveEndpoint('./api/ocr-image'), resolveEndpoint('./api/ocr-scanned-pdf')]
      : [resolveEndpoint('./api/ocr-scanned-pdf'), resolveEndpoint('./api/ocr-image')];
  // Цифры мелкие, а сервер делает два языковых прохода. Держим ОДИН общий
  // бюджет на цепочку endpoint'ов: иначе UI (60с) обрывает fallback раньше,
  // чем он успевает начаться. Первый endpoint получает до 45с, второй —
  // только остаток бюджета (не меньше 5с); питание сохраняет свои 35с.
  const labDeadline = purpose === 'labs' ? Date.now() + 50_000 : 0;
  const errors: string[] = [];

  for (const endpoint of endpoints) {
    let attemptMs = 35_000;
    if (purpose === 'labs') {
      const remaining = labDeadline - Date.now();
      if (remaining < 5_000) break;
      attemptMs = Math.min(45_000, remaining);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), attemptMs);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          purpose === 'labs'
            ? {
                data: btoa(binary),
                filename: file.name || 'lab-image',
                mimeType: file.type || 'application/octet-stream',
                kind: 'image',
                mode: 'labs',
                purpose: 'labs',
              }
            : {
                data: btoa(binary),
                filename: file.name || 'nutrition-screenshot',
                mimeType: file.type || 'application/octet-stream',
                kind: 'image',
                mode: 'fatsecret',
              },
        ),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload.ok && typeof payload.text === 'string') {
        return { text: payload.text, meals: Array.isArray(payload.meals) ? payload.meals : undefined };
      }
      errors.push(`${endpoint}: ${payload.error || `HTTP ${response.status}`}`);
    } catch (error: any) {
      errors.push(
        `${endpoint}: ${error?.name === 'AbortError' ? `таймаут ${Math.round(attemptMs / 1000)} секунд` : error?.message || String(error)}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(`Серверный OCR недоступен. ${errors.join(' · ')}`);
}

/** Последняя ошибка запуска воркера — для экрана диагностики. */
let lastOcrBootError = '';
/** Механизм, на котором воркер поднялся (диагностика). */
let lastOcrWorkerSource = '';
/**
 * Последняя стадия, до которой дошёл старт движка (tesseract присылает их в
 * logger: `loading tesseract core` → `loading language traineddata` →
 * `initializing api`). Без неё «таймаут 83с» не говорит ничего: зависание в
 * загрузке воркера, ядра и языковой модели выглядит одинаково.
 */
let lastOcrBootStage = '';

/** Диагностика офлайн-OCR: что именно не читается в текущей сборке. */
export async function describeOcrFailure(error?: unknown): Promise<string> {
  const lines: string[] = [];
  try {
    const { isNativeApp: checkNative } = await import('./app-platform');
    const nativeNow = checkNative();
    const desktopNow = !nativeNow && isDesktopHost();
    lines.push(
      `platform: ${nativeNow ? 'native' : desktopNow ? 'desktop' : 'web'} | online: ${typeof navigator === 'undefined' ? '?' : navigator.onLine ? 'yes' : 'no'}`,
    );
  } catch {
    /* ignore */
  }
  try {
    lines.push(`ua: ${typeof navigator !== 'undefined' ? navigator.userAgent : '?'}`);
  } catch {
    /* ignore */
  }
  try {
    lines.push(`location: ${typeof location !== 'undefined' ? location.href : '?'}`);
  } catch {
    /* ignore */
  }
  try {
    const { probeOcrAssets } = await import('../engines/ocr-assets');
    const probes = await probeOcrAssets();
    for (const p of probes) {
      lines.push(`asset ${p.ok ? 'OK' : 'FAIL'} ${p.status ?? '-'} ${p.url}${p.error ? ` (${p.error})` : ''}`);
    }
  } catch (e) {
    lines.push(`asset probe failed: ${(e as Error)?.message || String(e)}`);
  }
  const msg = error instanceof Error ? error.message : error ? String(error) : '';
  if (msg) lines.push(`error: ${msg}`);
  if (lastOcrWorkerSource) lines.push(`worker: ${lastOcrWorkerSource}`);
  if (lastOcrBootStage) lines.push(`стадия: ${lastOcrBootStage}`);
  if (lastOcrBootError && lastOcrBootError !== msg) lines.push(`boot: ${lastOcrBootError}`);
  return lines.join('\n');
}

/**
 * Поднять воркер Tesseract по списку попыток (локальные ассеты → CDN).
 *
 * Раньше здесь была одна попытка «local-or-CDN» без запаса по времени:
 * на первом запуске в АПК компиляция wasm (3.4 МБ) и загрузка двух языковых
 * моделей (5.6 МБ) занимают десятки секунд, таймаут 45с срабатывал, и все
 * три языковых повтора стартовали воркер заново — приложение гарантированно
 * показывало «движок OCR не запустился», хотя ассеты на месте.
 */
async function openOcrWorker(
  Tesseract: any,
  cfg: { nativeLike: boolean; budgetMs: number; logger: (m: any) => void },
): Promise<{
  worker: any;
  used: { workerPath: string; corePath: string; langPath?: string; gzip: boolean; blobWorker: boolean };
}> {
  const { tesseractWorkerAttempts } = await import('../engines/ocr-assets');
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const attempts = await tesseractWorkerAttempts({ nativeLike: cfg.nativeLike, online });
  if (attempts.length === 0) {
    // Встроенных моделей нет, а сети тоже — поднимать воркер бессмысленно.
    // Раньше это стоило 80с ожидания и сообщало «движок не запустился» без
    // причины; теперь говорим прямо, что случилось.
    throw new Error(
      !online
        ? 'в сборке нет языковых моделей OCR (traineddata), а сети нет — переустановите APK'
        : 'не найдены доступные файлы OCR (ни встроенные, ни CDN)',
    );
  }
  let deadline = Date.now() + cfg.budgetMs;
  const errors: string[] = [];
  // Резерв: если воркер не отработал НИ ОДНОЙ стадии, сломан механизм его
  // создания, а не устройство. Даём одному другому механизму отдельное окно,
  // иначе первый таймаут съедает весь бюджет и запасные механизмы не пробуются
  // вообще (именно это и было видно на устройстве: «таймаут» и всё).
  const RESCUE_MS = 25_000;
  let rescueUsed = false;
  let lastAttemptBootedNothing = false;
  // Логгер tesseract: заодно запоминаем стадию старта движка — по ней видно,
  // где именно зависает (воркер / ядро / языковая модель).
  const trackStage = (m: any) => {
    try {
      const status = m && typeof m.status === 'string' ? m.status : '';
      if (status) {
        const pct =
          typeof m.progress === 'number' && Number.isFinite(m.progress) ? ` ${Math.round(m.progress * 100)}%` : '';
        lastOcrBootStage = `${status}${pct}`;
      }
    } catch {
      /* диагностика не должна ломать OCR */
    }
    cfg.logger(m);
  };
  const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`таймаут ${Math.round(ms / 1000)}с`)), ms)),
    ]);
  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i];
    let left = deadline - Date.now();
    // На повторный механизм нужно хотя бы 15с, иначе это только задержка.
    // Первая попытка не пропускается из-за короткого общего окна: иначе при
    // таймауте < 15с воркер не пробует запуститься ни разу.
    if ((i > 0 && left < 15_000) || left <= 0) {
      if (!rescueUsed && lastAttemptBootedNothing) {
        // Воркер вообще не поднялся — пробуем другой механизм в отдельном окне.
        rescueUsed = true;
        left = RESCUE_MS;
        deadline = Date.now() + left;
        errors.push(`${a.label}: запасная попытка (${Math.round(left / 1000)}с)`);
      } else {
        errors.push(`${a.label}: пропущено (бюджет времени)`);
        break;
      }
    }
    // Стадии относятся к текущей попытке.
    lastOcrBootStage = '';
    lastAttemptBootedNothing = false;
    // Первая попытка забирает почти всё окно: именно она платит за компиляцию.
    const perAttempt = i === 0 ? left : Math.min(left, 45_000);
    // Грузим только те модели, которые реально нашлись (если eng нет —
    // обходимся русской). Одиночный русский — быстрый повтор, если
    // двуязычная пачка упала до таймаута.
    const langs =
      a.langs.length > 1 ? [a.langs.join('+'), a.langs[0]] : a.langs.length === 1 ? [a.langs[0]] : ['rus+eng', 'rus'];
    let mechanismDead = false;
    for (let li = 0; li < langs.length; li++) {
      const leftForLang = deadline - Date.now();
      if (li > 0 && leftForLang < 20_000) break;
      const timeout = li === 0 ? perAttempt : Math.min(45_000, leftForLang);
      const startedAt = Date.now();
      try {
        const worker = await withTimeout(
          Tesseract.createWorker(langs[li], 1, {
            workerPath: a.workerPath,
            corePath: a.corePath,
            ...(a.langPath ? { langPath: a.langPath } : {}),
            // Формат моделей зависит от сборки: в APK AAPT распаковывает
            // `*.gz`, поэтому там модели лежат без суффикса и требуют gzip:false.
            gzip: a.gzip,
            workerBlobURL: a.blobWorker,
            logger: trackStage,
          }),
          timeout,
        );
        const used = {
          workerPath: a.workerPath,
          corePath: a.corePath,
          langPath: a.langPath,
          gzip: a.gzip,
          blobWorker: a.blobWorker,
        };
        return { worker, used };
      } catch (e) {
        const took = Date.now() - startedAt;
        const msg = (e as Error)?.message || String(e);
        const stage = lastOcrBootStage;
        // Стадия в тексте ошибки: иначе «таймаут» не отличает зависание на
        // воркере от зависания на ядре или на языковой модели.
        errors.push(`${a.label}/${langs[li]}: ${msg}${stage ? ` [стадия: ${stage}]` : ' [воркер не стартовал]'}`);
        // Долгий отказ ПОСЛЕ старта движка = медленное устройство/большая
        // модель. Менять механизм бессмысленно: следующая попытка снова
        // начнёт с нуля и снова не успеет.
        if (took > 20_000 && stage) {
          mechanismDead = true;
          break;
        }
        // А если движок не отработал ни одной стадии, сломан именно механизм
        // создания воркера (например, WebView не поднял Blob-воркер) — тогда
        // следующий механизм получает отдельное окно (см. RESCUE_MS выше).
        if (took > 20_000) {
          lastAttemptBootedNothing = !stage;
          break;
        }
        // Ошибка загрузки самого воркера/ядра — повтор с другим языком заведомо
        // даст тот же результат: сразу переходим к следующему механизму.
        if (/worker|importScripts|failed to fetch|network|404|not found|script/i.test(msg)) break;
      }
    }
    if (mechanismDead) break;
  }
  throw new Error(errors.join(' · ') || 'нет доступного механизма запуска OCR');
}

/**
 * Оффлайн-распознавание фото/скриншота еды (АПК и нет сети): локальный
 * tesseract.js rus+eng, ассеты из бандла (/tesseract, sync-ocr-assets) —
 * серверные ./api/* в WebView-АПК недоступны. Возвращает сырой текст
 * для parseNutritionText.
 *
 * Скриншоты идут через предобработку (ocr-preprocess): grayscale,
 * инверсия тёмной темы, контраст — варианты ранжируются по «текстовости»,
 * берётся лучший. Первый удачный вариант закрывает задачу досрочно
 * (ранний выход вместо двух всегда полных проходов), разреженный PSM-11
 * добирает строки FatSecret только когда PSM-6 дал мало.
 */
export interface OfflineOcrLayoutResult {
  text: string;
  /** Слова с боксами: заполняются для purpose='labs', если движок вернул blocks. */
  words: OcrWord[];
}

/**
 * Оффлайн-распознавание с раскладкой: для бланков (`purpose='labs'`) вместе с
 * текстом возвращает слова с боксами для табличной реконструкции. Питание идёт
 * прежним лёгким путём без blocks.
 */
export async function recognizeImageLayoutOffline(
  file: File,
  timeoutMs = 90_000,
  onProgress?: (fraction: number) => void,
  purpose: 'labs' | 'nutrition' = 'nutrition',
): Promise<OfflineOcrLayoutResult> {
  const fnStart = Date.now();
  const deadlineMs = fnStart + Math.max(1_000, timeoutMs);
  const report = (fraction: number) => {
    try {
      onProgress?.(Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0)));
    } catch {
      /* ignore */
    }
  };
  let Tesseract: any;
  try {
    Tesseract = (await import('tesseract.js')) as any;
  } catch {
    throw new Error('движок OCR не загрузился (tesseract.js). Пересоберите АПК: npm run build:native.');
  }
  let upload: Blob = file;
  // Разрешение — главный фактор точности OCR, а не экономии: для бланков
  // цифры мелкие (1800), для скриншотов еды текст 22-24px и тоже требует
  // нативного масштаба (2400 — типичный телефонный скрин 1080×2340).
  const imageLimits =
    purpose === 'labs' ? { maxSide: 2400, maxPixels: 4_000_000 } : { maxSide: 2400, maxPixels: 4_000_000 };
  try {
    upload = await prepareImageForServer(file, imageLimits);
  } catch {
    /* исходник как есть */
  }
  // Варианты кадра: предобработка (тёмная тема и т.д.) или сырой вход,
  // если canvas недоступен (jsdom/старый WebView).
  let inputs: Array<{ kind: string; blob: Blob }> = [{ kind: 'raw', blob: upload }];
  try {
    const { preprocessVariantsForOcr } = await import('../engines/ocr-preprocess');
    const variants = await preprocessVariantsForOcr(upload);
    if (variants.length > 0) inputs = variants.map((v) => ({ kind: v.kind, blob: v.blob }));
  } catch {
    /* сырой вход */
  }
  const progressWindow = { base: 0, span: 1 };
  let worker: any;
  try {
    // APK и Windows desktop — локальный хост без серверных ./api/*: ядро
    // выбираем явно (-lstm) и пробуем local-direct запасным механизмом.
    const nativeLike = isNativeApp() || isDesktopHost();
    // Бюджет на запуск воркера: на первом запуске в АПК это компиляция wasm
    // (3.4 МБ) + загрузка двух языковых моделей (5.6 МБ). Дальше модели уже
    // в кэше IndexedDB, и тот же путь проходится за секунды.
    const remainingForBoot = deadlineMs - Date.now();
    if (remainingForBoot <= 0) throw new Error('превышено время оффлайн-распознавания');
    const bootBudgetMs = Math.min(Math.max(Math.round(remainingForBoot * 0.55), 5_000), 85_000, remainingForBoot);
    const boot = await openOcrWorker(Tesseract, {
      nativeLike,
      budgetMs: bootBudgetMs,
      logger: (m: any) => {
        if (m?.status === 'recognizing text' && typeof m?.progress === 'number') {
          report(progressWindow.base + progressWindow.span * m.progress);
        }
      },
    });
    worker = boot.worker;
    lastOcrWorkerSource = `${boot.used.blobWorker ? 'blob' : 'direct'} ${boot.used.workerPath} (gzip:${boot.used.gzip ? 'on' : 'off'})`;
  } catch (e) {
    lastOcrBootError = (e as Error)?.message || String(e);
    throw new Error(`движок OCR не запустился (worker/core/lang): ${lastOcrBootError}`);
  }
  try {
    const {
      scoreOcrText,
      isGoodOcrText,
      isCompleteOcrText,
      isNutritionDiaryOcrText,
      pickBestOcrText,
      hasMacroLabels,
      mergeNutritionOcrPasses,
    } = await import('../engines/ocr-preprocess');
    const setPsm = async (mode: '6' | '11') => {
      if (typeof worker.setParameters === 'function') {
        await worker.setParameters({
          tessedit_pageseg_mode: mode,
          preserve_interword_spaces: '1',
          user_defined_dpi: '220',
        });
      }
    };
    // PSM-6 ставим ДО первого прохода (иначе первый recognize уйдёт с дефолтным).
    await setPsm('6');
    const wantWords = purpose === 'labs';
    const recognizePass = async (blob: Blob): Promise<OfflineOcrLayoutResult> => {
      // blocks — тяжёлый JSON: просим его только для бланков, где он нужен
      // табличной реконструкции; питание остаётся на прежнем вызове.
      const result = wantWords
        ? await worker.recognize(blob, {}, { text: true, blocks: true })
        : await worker.recognize(blob);
      return {
        text: String(result?.data?.text || ''),
        words: wantWords ? extractOcrWordsFromTesseract(result?.data) : [],
      };
    };
    const run: Promise<OfflineOcrLayoutResult> = (async () => {
      const blockTexts: string[] = [];
      const blockWords: OcrWord[][] = [];
      const startedAt = Date.now();
      // Остаток общего бюджета распознавания. Опциональные проходы (PSM-4,
      // отдельный английский воркер, PSM-11) выполняются только если на них
      // реально хватает времени: иначе телефон упирался в таймаут UI.
      const recDeadline = deadlineMs;
      const timeLeft = () => recDeadline - Date.now();
      // Бюджет nutrition-проходов по вариантам кадра: остаток времени
      // резервируем разреженному проходу, чтобы уложиться в timeoutMs.
      const nutritionBudgetMs = Math.max(15_000, Math.min(timeoutMs * 0.55, 55_000));
      // Лабы: берём до 3 вариантов (серый + адаптивный порог + инверсия/контраст)
      // и добираем недостающие маркеры из каждого прохода.
      const passInputs = purpose === 'labs' ? inputs.slice(0, 3) : inputs;
      const perPass = 0.85 / Math.max(1, passInputs.length);
      for (let i = 0; i < passInputs.length; i++) {
        progressWindow.base = i * perPass;
        progressWindow.span = perPass;
        const pass = await recognizePass(passInputs[i].blob);
        const text = pass.text;
        blockTexts.push(text);
        blockWords.push(pass.words);
        report((i + 1) * perPass);
        if (purpose === 'labs') {
          // Пробуем ВСЕ варианты кадра, а не останавливаемся на первых 4
          // маркерах: один вариант может дать 4 маркера, а другой — 20.
          // Выбор лучшего идёт по labOcrCandidateQuality после цикла.
        } else {
          // Nutrition: выходим досрочно, как только кадр дал осмысленный
          // текст со строками «… ккал» или полный макро-текст. Раньше гейт
          // требовал isCompleteOcrText && !isNutritionDiaryOcrText — для
          // скриншотов FatSecret/MyFitnessPal (колонки макросов отдельными
          // строками) он не срабатывал никогда: гонялись ВСЕ варианты кадра,
          // и на телефоне это выглядело как вечная «загрузка».
          if (isCompleteOcrText(text)) break;
          if (isGoodOcrText(text) && isNutritionDiaryOcrText(text) && /(?:ккал|kcal|cal\b)/i.test(text)) break;
          if (Date.now() - startedAt > nutritionBudgetMs) break;
        }
      }
      let best = purpose === 'labs' ? pickBestLabOcrText(blockTexts) : pickBestOcrText(blockTexts);
      let bestWords: OcrWord[] = [];
      if (purpose === 'labs') {
        const bestIndex = pickBestLabOcrTextIndex(blockTexts);
        bestWords = bestIndex >= 0 ? blockWords[bestIndex] || [] : [];
        // Не выходим досрочно: разреженный проход PSM-11 может добавить
        // недостающие строки, которых нет в блочном проходе.
      } else if (isCompleteOcrText(best) && !isNutritionDiaryOcrText(best)) {
        return { text: best, words: [] };
      } else if (hasMacroLabels(best) && /(?:\d+(?:[.,]\d+)?\s*(?:ккал|kcal|cal)\b)/i.test(best)) {
        // Строки с ккал и колонки макросов уже распознаны блочным проходом:
        // разреженный PSM-11 добавит только время (на телефоне — ещё ~минута
        // «загрузки»), а не новые данные.
        report(1);
        return { text: best, words: [] };
      }
      // PSM-4 (одна колонка) часто лучше PSM-6 для плотных таблиц бланков:
      // пробуем, если блочный проход дал мало маркеров.
      if (purpose === 'labs' && labOcrCandidateQuality(best).labCount < 10 && timeLeft() > 30_000) {
        try {
          await setPsm('4' as any);
          progressWindow.base = 0.82;
          progressWindow.span = 0.03;
          const psm4Text = (await recognizePass(passInputs[0].blob)).text;
          if (
            psm4Text.trim() &&
            labOcrCandidateQuality(`${best}\n${psm4Text}`).score > labOcrCandidateQuality(best).score
          ) {
            best = `${best}\n${psm4Text}`;
          }
        } catch {
          /* PSM-4 опционален */
        }
      }
      // Латинские аббревиатуры (ALT, AST, HbA1c, TSH) двуязычная модель
      // `rus+eng` читает корректно — отдельный английский проход не нужен.
      // Проверено на реальном бланке Хеликс: eng-воркер переписывал русский
      // текст латинскими двойниками («АЛТ» → «ANT», «Тестостерон общий» →
      // «TecTocTepoH obLumii»), склейка давала ложные маркеры (HGB 4 г/л,
      // ANION_GAP 120) и стоила ещё ~10–20с на телефоне.
      // FatSecret Android uses right-aligned macro columns. A sparse-text pass
      // recovers rows that PSM 6 commonly drops, especially on narrow screens.
      // Только когда блочный проход дал мало — иначе это лишний полный проход.
      // И только если на проход реально осталось время.
      if (timeLeft() < 12_000) {
        report(1);
        return { text: best, words: bestWords };
      }
      await setPsm('11');
      progressWindow.base = 0.85;
      progressWindow.span = 0.15;
      const sparsePass = await recognizePass(passInputs[0].blob);
      const sparseText = sparsePass.text;
      report(1);
      if (purpose === 'labs') {
        const mergedCandidate = `${best}\n${sparseText}`;
        if (labOcrCandidateQuality(mergedCandidate).labCount > labOcrCandidateQuality(best).labCount)
          return { text: mergedCandidate, words: bestWords };
        if (labOcrCandidateQuality(sparseText).score > labOcrCandidateQuality(best).score)
          return { text: sparseText, words: sparsePass.words.length > 0 ? sparsePass.words : bestWords };
        return { text: best, words: bestWords };
      }
      // Слияние без дублей: та же строка дня из двух проходов давала в
      // дневнике две позиции с разными ккал (см. mergeNutritionOcrPasses).
      return { text: mergeNutritionOcrPasses(best, sparseText), words: [] };
    })();
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) throw new Error('превышено время оффлайн-распознавания');
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        run,
        new Promise<OfflineOcrLayoutResult>((_, reject) => {
          timeoutId = setTimeout(() => {
            // Не оставляем воркер Tesseract работать после таймаута UI.
            try {
              void worker?.terminate?.();
            } catch {
              /* ignore */
            }
            reject(new Error('превышено время оффлайн-распознавания'));
          }, remainingMs);
        }),
      ]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  } finally {
    try {
      await worker.terminate();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Совместимая обёртка: только распознанный текст. Для табличной реконструкции
 * бланка нужен `recognizeImageLayoutOffline` (текст + слова с боксами).
 */
export async function recognizeImageTextOffline(
  file: File,
  timeoutMs = 90_000,
  onProgress?: (fraction: number) => void,
  purpose: 'labs' | 'nutrition' = 'nutrition',
): Promise<string> {
  const result = await recognizeImageLayoutOffline(file, timeoutMs, onProgress, purpose);
  return result.text;
}

/**
 * Process an uploaded file (PDF, image, or text) for lab analysis or nutrition data.
 * Returns parsed labs and meals ready for auto-input.
 * opts.onProgress (0..1) — прогресс оффлайн-OCR скриншотов (АПК).
 * opts.purpose — для каких данных оптимизировать оффлайн-OCR фото:
 * 'labs' включает лабовые проходы (PSM-4 плотной таблицы, английский
 * проход для латинских аббревиатур HbA1c/TSH/ALT, рейт проходов по числу
 * распознанных маркеров) и повышенное разрешение кадра; 'nutrition'
 * (дефолт) — ранний выход по макросам и рейт по «текстовости».
 */
export async function processUploadedFile(
  file: File,
  opts?: {
    onProgress?: (fraction: number) => void;
    purpose?: 'labs' | 'nutrition';
    context?: ReferenceContext;
  },
): Promise<OCRResult> {
  const warnings: string[] = [];
  let labs: ParsedLabValue[] = [];
  let meals: ParsedMeal[] = [];
  let rawText = '';
  let source: 'pdf' | 'image' | 'text' = 'text';
  let confidence = 0.5;
  let formDate: string | undefined;
  let detectedProvider: LabProviderId = 'unknown';
  let unmatchedLines: string[] = [];
  const ctx = opts?.context;

  const fileType = typeof file?.type === 'string' ? file.type : '';
  const fileName = typeof file?.name === 'string' ? file.name : '';
  const isPDF = fileType === 'application/pdf' || /\.pdf$/i.test(fileName);
  const isText = fileType.includes('text') || /\.(txt|csv)$/i.test(fileName);
  const isImage =
    fileType.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|gif|heic|heif)$/i.test(fileName) ||
    (!isPDF && !isText && (file as any)?.size > 0);

  if (!file) {
    return {
      text: '',
      labs: [],
      meals: [],
      source: 'text',
      confidence: 0,
      warnings: ['Файл изображения не выбран или недоступен.'],
    };
  }
  if (/\.(heic|heif)$/i.test(fileName)) {
    warnings.push('Формат HEIC/HEIF может не распознаться на этом устройстве — лучше JPG/PNG или скриншот экрана.');
  }

  if (isPDF) {
    source = 'pdf';
    try {
      // Android WebView may expose FileReader but not Blob/File.arrayBuffer().
      // Keep PDF import on the same compatibility path as scanned-PDF OCR.
      const arrayBuffer = await readFileAsArrayBuffer(file);
      // АПК и Windows desktop: серверных ./api/* нет — сразу локальный путь
      // (текстовый слой pdfjs + локальный tesseract по страницам). Серверный
      // OCR здесь только для Telegram-mobile, где бэкенд рядом.
      if (!isNativeApp() && !isDesktopHost() && isMobileClient()) {
        const ocrText = await serverOcrScannedPdf(file);
        rawText = ocrText;
        const parsedAll = parseLabTextAllWays(rawText, 'server-tesseract', ctx);
        labs = finalizeLabCandidates(parsedAll.labs, warnings);
        formDate = parsedAll.date;
        detectedProvider = parsedAll.provider;
        unmatchedLines = parsedAll.unmatchedLines;
        warnings.push('PDF обработан на сервере для Telegram Mobile.');
        warnings.push(...parsedAll.warnings);
        confidence = labs.length > 0 ? 0.85 : 0.3;
        return {
          text: rawText,
          labs,
          meals,
          source,
          confidence,
          warnings,
          date: formDate,
          provider: detectedProvider,
          unmatchedLines,
        };
      }
      let result;
      try {
        result = await parseLabFile(file, arrayBuffer);
      } catch (pdfParseError: any) {
        // parseLabFile can throw when pdfjs worker fails to load. Fall back to
        // direct OCR of the rendered pages so a broken PDF text-layer pipeline
        // does not turn a valid scanned PDF into "nothing recognized".
        warnings.push(
          `PDF text-layer extraction failed: ${pdfParseError?.message || String(pdfParseError)}. Пробую OCR страниц.`,
        );
        result = { values: [], rawText: '', source: 'pdf' as const, warnings: [] };
      }
      rawText = result.rawText;
      let parsedAll = parseLabTextAllWays(rawText, 'pdf-parse', ctx);
      formDate = parsedAll.date;
      // Scanned PDFs have no text layer. Render their pages and run the same
      // Russian/English OCR pipeline used for uploaded photos.
      if (shouldRetryPdfWithOcr(rawText, parsedAll.labs)) {
        try {
          // Если текстового слоя не было, предупреждения разбора пустой строки
          // («не найдено ни одного маркера») после успешного OCR только путают:
          // показатели находятся ниже по распознанным страницам.
          const textLayerWarnings = rawText.trim() ? parsedAll.warnings : [];
          const ocrText = await ocrScannedPdf(arrayBuffer);
          if (ocrText.trim()) {
            const ocrParsed = parseLabTextAllWays(ocrText, 'tesseract.js', ctx);
            // Keep valid text-layer rows and use page OCR to fill missing rows.
            // Replacing the text layer would discard correctly extracted values.
            parsedAll = {
              labs: finalizeLabCandidates([...parsedAll.labs, ...ocrParsed.labs]),
              provider: parsedAll.provider !== 'unknown' ? parsedAll.provider : ocrParsed.provider,
              warnings: [...textLayerWarnings, ...ocrParsed.warnings],
              date: parsedAll.date || ocrParsed.date,
              unmatchedLines: ocrParsed.unmatchedLines,
            };
            rawText = `${rawText}\n${ocrText}`.trim();
            warnings.push('PDF обработан через OCR страниц.');
          } else {
            warnings.push('OCR PDF вернул пустой текст. Возможно, файл защищён или изображение неразборчиво.');
          }
        } catch (ocrError: any) {
          warnings.push(
            `OCR PDF недоступен: ${ocrError?.message || 'неизвестная ошибка'}. Проверьте подключение к интернету или попробуйте скриншот.`,
          );
        }
      }
      labs = finalizeLabCandidates(parsedAll.labs, warnings);
      detectedProvider = parsedAll.provider;
      unmatchedLines = parsedAll.unmatchedLines;
      const providerName = parsedAll.provider;
      confidence = labs.length > 0 ? 0.85 : 0.3;
      if (providerName !== 'unknown') {
        warnings.push(`Распознан бланк: ${LAB_PROVIDER_LABELS[providerName] || providerName}`);
      }
      warnings.push(...parsedAll.warnings);
      if (result.warnings) warnings.push(...result.warnings);
      if (labs.length === 0 && rawText.length > 50) {
        warnings.push('PDF распознан, но показатели не найдены. Попробуйте скриншот или ручной ввод.');
      }
      if (labs.length === 0 && /ошибка|error|invalid pdf|pdf parsing/i.test(rawText)) {
        warnings.push('PDF не удалось открыть или прочитать. Проверьте, что файл не защищён паролем и не повреждён.');
      }
    } catch (err: any) {
      warnings.push('Ошибка чтения PDF: ' + (err?.message || String(err)));
    }
  } else if (isImage) {
    source = 'image';
    let imageWords: OcrWord[] = [];
    try {
      let serverResult: { text: string; meals?: ParsedMeal[] };
      // APK и Windows desktop: серверного OCR здесь нет в принципе — ./api/*
      // под capacitor:// / app:// недоступны. Поэтому только честный
      // локальный результат сразу, без 70 секунд ожидания двух таймаутов.
      const nativeHost = isNativeApp();
      const desktopHost = !nativeHost && isDesktopHost();
      if (nativeHost || desktopHost) {
        try {
          // Бюджет локального хоста: первый запуск платит за компиляцию wasm и
          // языковые модели; на повторных прогонах модели уже в кэше. Лабы
          // гоняют несколько проходов, поэтому им нужен запас больше.
          const offlineBudgetMs = opts?.purpose === 'labs' ? 150_000 : 120_000;
          const offline = await recognizeImageLayoutOffline(
            file,
            offlineBudgetMs,
            opts?.onProgress,
            opts?.purpose ?? 'nutrition',
          );
          const offlineText = offline.text;
          if (offlineText.trim().length > 2) {
            warnings.push(
              nativeHost
                ? 'Фото распознано оффлайн на устройстве (АПК-режим).'
                : 'Фото распознано оффлайн на устройстве (локальный OCR).',
            );
            if (opts?.purpose === 'labs') imageWords = offline.words;
            serverResult = { text: offlineText };
            rawText = offlineText;
          } else {
            return {
              text: '',
              labs: [],
              meals: [],
              source,
              confidence: 0,
              warnings: [
                ...warnings,
                'Оффлайн-распознавание вернуло пустой текст. Попробуйте более чёткое фото при хорошем освещении или вставьте текст вручную.',
              ],
            };
          }
        } catch (offlineError: any) {
          return {
            text: '',
            labs: [],
            meals: [],
            source,
            confidence: 0,
            warnings: [
              ...warnings,
              `Оффлайн-распознавание не удалось: ${offlineError?.message || String(offlineError)}`,
            ],
          };
        }
      } else {
        try {
          serverResult = await serverOcrImage(file, opts?.purpose ?? 'nutrition');
          rawText = serverResult.text;
          warnings.push('Фото обработано на сервере OCR.');
        } catch (serverError: any) {
          warnings.push(`Серверный OCR не завершился: ${serverError?.message || String(serverError)}`);
          // АПК/оффлайн: серверные ./api/* в WebView недоступны — пробуем
          // локальный tesseract, дальше общий парсинг rawText как обычно.
          try {
            // purpose: дефолт 'nutrition' — скриншоты приложений (FatSecret/
            // MyFitnessPal). Лабы передают opts.purpose='labs': лабовые
            // проходы (PSM-4, английский) идут только в этом режиме, а
            // разреженный проход склеивается с блочным корректным переводом
            // строки (раньше там был литеральный "\\n" — строки не разделялись
            // и колонки терялись).
            const offline = await recognizeImageLayoutOffline(
              file,
              90_000,
              opts?.onProgress,
              opts?.purpose ?? 'nutrition',
            );
            const offlineText = offline.text;
            if (offlineText.trim().length <= 2) {
              return { text: '', labs: [], meals: [], source, confidence: 0, warnings };
            }
            if (opts?.purpose === 'labs') imageWords = offline.words;
            warnings.push('Сервер недоступен — фото распознано оффлайн на устройстве.');
            serverResult = { text: offlineText };
            rawText = offlineText;
          } catch (offlineError: any) {
            warnings.push(`Оффлайн-распознавание не удалось: ${offlineError?.message || String(offlineError)}`);
            return {
              text: '',
              labs: [],
              meals: [],
              source,
              confidence: 0,
              warnings,
            };
          }
        }
      }

      if (rawText.trim().length > 2) {
        let parsedAll: ReturnType<typeof parseLabTextAllWays> = {
          labs: [],
          provider: 'unknown',
          warnings: [],
          unmatchedLines: [],
        };
        try {
          parsedAll = parseLabTextAllWays(rawText, 'tesseract.js', ctx, imageWords);
          formDate = parsedAll.date;
          detectedProvider = parsedAll.provider;
          unmatchedLines = parsedAll.unmatchedLines;
        } catch (labParseError: any) {
          warnings.push(`Лабораторный парсер пропущен: ${labParseError?.message || String(labParseError)}`);
        }
        labs = finalizeLabCandidates(parsedAll.labs, warnings);
        const providerName = parsedAll.provider;
        if (providerName !== 'unknown')
          warnings.push(`Распознан бланк: ${LAB_PROVIDER_LABELS[providerName] || providerName}`);

        warnings.push(...parsedAll.warnings);

        // Nutrition receives server-side meals when available. This keeps
        // mobile parsing independent from a stale frontend bundle.
        if (serverResult.meals?.length) meals = serverResult.meals;
        // Nutrition receives the original OCR layout as a fallback. This supports
        // FatSecret/MyFitnessPal screenshots independently of lab recognition.
        try {
          if (!meals.length) meals = parseNutritionText(rawText);
        } catch (nutritionError: any) {
          warnings.push(`Ошибка разбора питания: ${nutritionError?.message || String(nutritionError)}`);
          meals = [];
        }

        confidence = labs.length > 0 || meals.length > 0 ? 0.75 : 0.3;
        if (labs.length === 0 && meals.length === 0) {
          if (rawText.trim().length > 20) {
            warnings.push(
              `Текст распознан (${rawText.trim().length} символов), но показатели не найдены. Возможно, это не бланк анализов.`,
            );
          } else {
            warnings.push('Текст распознан, но данных недостаточно. Попробуйте более чёткое фото.');
          }
        }
      } else {
        warnings.push(
          'Не удалось распознать текст на изображении. Попробуйте более чёткое фото при хорошем освещении.',
        );
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      warnings.push(`Ошибка обработки изображения: ${msg}`);
      rawText = '';
    }
  } else if (isText) {
    source = 'text';
    try {
      rawText = await readFileAsText(file);
      const parsedAll = parseLabTextAllWays(rawText, 'text', ctx);
      labs = finalizeLabCandidates(parsedAll.labs, warnings);
      formDate = parsedAll.date;
      detectedProvider = parsedAll.provider;
      unmatchedLines = parsedAll.unmatchedLines;
      const providerName = parsedAll.provider;
      warnings.push(...parsedAll.warnings);

      if (providerName !== 'unknown')
        warnings.push(`Распознан бланк: ${LAB_PROVIDER_LABELS[providerName] || providerName}`);

      meals = parseNutritionText(rawText);

      confidence = labs.length > 0 || meals.length > 0 ? 0.9 : 0.3;
    } catch (err: any) {
      warnings.push('Ошибка чтения текстового файла: ' + (err?.message || String(err)));
    }
  }

  return {
    text: rawText,
    labs,
    meals,
    source,
    confidence,
    warnings,
    date: formDate,
    provider: detectedProvider,
    unmatchedLines,
  };
}

/**
 * Save parsed lab results to IndexedDB
 *
 * opts.date — дата БЛАНКА (YYYY-MM-DD) из распознанного текста. Без неё импорт
 * подставлял сегодняшнюю дату, и старый анализ оказывался «сделан сегодня»:
 * ломались тренды динамики и нормы, привязанные к дате.
 * opts.sex — пол пациента: без него отклонение считалось по мужским границам
 * (UCUM_MAP), а рядом UI показывал женскую норму — внутреннее противоречие.
 */
export async function saveParsedLabs(
  labs: ParsedLabValue[],
  phase: string,
  opts?: { date?: string; sex?: string; source?: string },
): Promise<number> {
  let saved = 0;
  try {
    await db.init();
    const validFormDate =
      typeof opts?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.date) ? opts.date : undefined;
    const saveDate = validFormDate || formatDate(new Date());
    for (const lab of labs) {
      // Явный референс из бланка — авторитетнее половых норм приложения:
      // лаборатория указывает диапазон для своей методики и единиц. Гендерные
      // нормы подставляем только когда бланк диапазона не дал, и проверяем
      // ОБЕ границы — раньше при наличии uln нижняя граница игнорировалась
      // (женский гемоглобин 110 при норме 120–160 считался нормальным).
      //
      // Проход 167: знак границы главнее любой нормы. «<0.5» при норме до 5 не
      // даёт вердикта, «>1000» при верхней границе 400 — даёт «высокий»: сторона
      // берётся из `boundProvesSide`, а не из обрезанного числа.
      let isAbnormal = lab.isAbnormal;
      const hasReportReference = lab.refLow !== undefined || lab.refHigh !== undefined;
      let low = lab.refLow;
      let high = lab.refHigh;
      if (!hasReportReference && opts?.sex) {
        try {
          const norm = getLabNorm(lab.code, opts.sex as 'male' | 'female');
          if (norm && (norm.uln != null || norm.lln != null)) {
            low = norm.lln;
            high = norm.uln;
          }
        } catch {
          /* нет нормы для кода — оставляем как распознали */
        }
      }
      if (lab.bound && (low !== undefined || high !== undefined)) {
        isAbnormal = boundProvesSide(lab.bound, lab.value, low, high) ? true : undefined;
      } else if (!hasReportReference && (low !== undefined || high !== undefined)) {
        isAbnormal = (high !== undefined && lab.value > high) || (low !== undefined && lab.value < low);
      }
      const point: LabPoint = {
        id:
          typeof globalThis.crypto?.randomUUID === 'function'
            ? globalThis.crypto.randomUUID()
            : `ocr-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        code: lab.code,
        name: lab.name,
        value: lab.value,
        unit: lab.unit,
        date: saveDate,
        phase,
        refLow: lab.refLow,
        refHigh: lab.refHigh,
        isAbnormal,
        bound: lab.bound,
        ...(opts?.source ? { source: opts.source } : {}),
        ...(lab.refSource ? { refSource: lab.refSource } : {}),
        ...(lab.rawValue !== undefined ? { rawValue: lab.rawValue } : {}),
        ...(lab.rawUnit ? { rawUnit: lab.rawUnit } : {}),
        ...(lab.rawRefLow !== undefined ? { rawRefLow: lab.rawRefLow } : {}),
        ...(lab.rawRefHigh !== undefined ? { rawRefHigh: lab.rawRefHigh } : {}),
      };
      await db.put('labs_log', point);
      saved++;
    }
    if (saved > 0) notifyDataChange();
  } catch (e) {
    console.error('Error saving parsed labs:', e);
  }
  return saved;
}

/**
 * Save parsed meals to localStorage nutrition diary
 */
export function saveParsedMeals(meals: ParsedMeal[], onSaved?: () => void): number {
  let saved = 0;
  try {
    const raw = localStorage.getItem('nutrition_diary_v2');
    const diary = raw ? JSON.parse(raw) : {};

    for (const meal of meals) {
      const date = meal.date || formatDate(new Date());
      if (!diary[date]) diary[date] = { meals: {} };

      const mealKey = meal.mealType || 'Приём пищи';
      if (!diary[date].meals[mealKey]) diary[date].meals[mealKey] = [];

      for (const item of meal.items) {
        diary[date].meals[mealKey].push({
          name: item.name,
          qty: item.qty,
          kcal: item.kcal,
          p: item.p,
          f: item.f,
          c: item.c,
          category: item.category,
          foodId: item.foodId,
          micros: item.micros,
        });
        saved++;
      }
    }

    localStorage.setItem('nutrition_diary_v2', JSON.stringify({ ...diary, __version: 2 }));
    onSaved?.();
  } catch (e) {
    console.error('Error saving parsed meals:', e);
  }
  return saved;
}
