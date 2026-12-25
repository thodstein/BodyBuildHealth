/**
 * lab-reference-adapter.ts — интеллектуальный парсер и адаптер референсов РФ-лабораторий.
 *
 * Решает главную проблему реальных бланков РФ (Гемотест, ИНВИТРО, Хеликс, КДЛ, CMD,
 * Ситилаб, ДНКОМ, ЕМИАС):
 *  1) У разных лабораторий разные референсные диапазоны и единицы измерения.
 *  2) В графе референса часто бывают многострочные половозрастные/фазовые таблицы
 *     («18–40 лет: 12.3–46.6», «Мужчины: …; Женщины: …», «Фолликулярная фаза: …»),
 *     либо отсылка «Смотри текст» / «См. комм.» к строкам комментария ниже.
 *  3) Односторонние референсы («<41», «<5.0», «>1.0», «до 21», «>15.0») должны
 *     сохраняться и переводиться в нашу каноническую единицу хранения вместе со значением.
 *
 * Иерархия источников нормы (строго по `LAB-NORMS-SINGLE-SOURCE.md` и `lab-ocr/SKILL.md`):
 *   1. Референс с бланка (`blank`) — переведённый тем же преобразованием, что и значение;
 *   2. Проверенный пресет распознанной РФ-лаборатории (`lab_preset`) из `LAB_REFERENCE_PRESETS`;
 *   3. Норма приложения (`app`) из `getLabNorm(code, sex)`.
 * Клинические пороги действий (`LAB_TIERS`, `HCT_THRESHOLDS`, `criticalHigh`) никогда не перезаписываются.
 */

import { ucumInfo } from './constants';
import { boundProvesSide, type LabBound } from './lab-bound';
import { normalizeLabMeasurement, unitsIncommensurable } from './labs-mapping';
import { getLabNorm } from '../engines/lab-norms.engine';
import { labPreset, type LabId } from '../data/lab-reference-presets';
import type { LabProviderId } from './lab-providers';

export type CyclePhaseKey = 'follicular' | 'ovulatory' | 'luteal' | 'menstrual' | null | undefined;

export interface ReferenceContext {
  sex?: 'male' | 'female';
  age?: number;
  cyclePhase?: CyclePhaseKey;
  pregnant?: boolean;
  trimester?: 1 | 2 | 3;
  postmenopausal?: boolean;
}

export interface ParsedContextualRef {
  low?: number;
  high?: number;
  text?: string;
  sourceNote?: string;
  refUnit?: string;
}

const KNOWN_PRESET_LABS = new Set<string>(['helix', 'invitro', 'gemotest', 'kdl', 'cmd']);

function toNum(raw: string): number {
  return parseFloat(raw.trim().replace(/\s+/g, '').replace(',', '.'));
}

/** Проверяет, попадает ли возраст пациента в строку возрастной подгруппы РФ-бланка. */
function ageMatchesLine(line: string, age: number): boolean | null {
  const s = line.toLowerCase().replace(/[‐‑‒–—]/g, '-').replace(/,/g, '.');
  // Диапазон «18-40 лет», «18 - 60»
  const range = s.match(/(\d{1,3})\s*-\s*(\d{1,3})\s*(?:лет|года|год|г\.?)/);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    if (lo <= 120 && hi <= 120 && lo < hi) return age >= lo && age <= hi;
  }
  // «старше 14 лет», «> 19 лет», «≥ 20 лет», «от 18 лет»
  const gt = s.match(/(?:старше|более|от|>|≥|>=)\s*(\d{1,3})\s*(?:лет|года|год|г\.?)/);
  if (gt) {
    const lo = Number(gt[1]);
    if (lo <= 120) return age >= lo;
  }
  // «до 18 лет», «младше 14 лет», «< 18 лет»
  const lt = s.match(/(?:до|младше|менее|<|≤|<=)\s*(\d{1,3})\s*(?:лет|года|год|г\.?)/);
  if (lt) {
    const hi = Number(lt[1]);
    if (hi <= 120) return age <= hi;
  }
  if (/взросл/.test(s)) return age >= 18;
  return null;
}

/** Удаляет возрастные фрагменты («18–40 лет:», «> 19 лет», «до 60 лет»), чтобы возраст не стал нормой. */
function stripAgeClauses(text: string): string {
  return text
    .replace(/\b\d{1,3}\s*[-–—]\s*\d{1,3}\s*(?:лет|года|год|г\.?)\s*[:;,.]?/gi, ' ')
    .replace(/(?:старше|более|младше|менее|от|до|≥|≤|>=|<=|>|<)\s*\d{1,3}\s*(?:лет|года|год|г\.?)\s*[:;,.]?/gi, ' ')
    .replace(/\b\d{1,3}\s*(?:лет|года|год)\s*[:;,.]?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Парсит одиночный интервал или одностороннюю границу из очищенной строки. */
export function parseSingleRefExpression(rawText: string): { low?: number; high?: number; text?: string } {
  const s = stripAgeClauses(
    rawText
      .replace(/[‐‑‒–—]/g, '-')
      .replace(/,/g, '.')
      .replace(/\*/g, '')
      .replace(/\(\s*смотр[иьте]+\s+текст\s*\)/gi, '')
      .replace(/\(\s*см\.?\s*комм?\.?(?:ентари[йя])?\s*\)/gi, '')
      .replace(/смотр[иьте]+\s+текст/gi, '')
      .replace(/см\.?\s*комм?\.?(?:ентари[йя])?/gi, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  if (!s) return {};

  const num = '(\\d+(?:\\.\\d+)?)';

  // «от 3.5 до 5.1»
  const fromTo = s.match(new RegExp(`(?:от|from)\\s*${num}\\s*(?:до|to)\\s*${num}`, 'i'));
  if (fromTo) {
    const low = toNum(fromTo[1]);
    const high = toNum(fromTo[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && low < high && low >= 0 && high < 100000) {
      return { low, high, text: `${low}-${high}` };
    }
  }

  // «3.5 - 5.1» или «3.5..5.1»
  const range = s.match(new RegExp(`(?:^|[\\s(\\[])(\\d+(?:\\.\\d+)?)\\s*(?:-|\\.\\.)\\s*(\\d+(?:\\.\\d+)?)(?=$|[\\s)\\],;:%а-яa-z])`, 'i'));
  if (range) {
    const low = toNum(range[1]);
    const high = toNum(range[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && low < high && low >= 0 && high < 100000) {
      return { low, high, text: `${low}-${high}` };
    }
  }

  // «< 41», «<= 6.0», «≤ 6.0»
  const lt = s.match(new RegExp(`(?:^|[\\s(\\[])(<=|≤|<)\\s*${num}`));
  if (lt) {
    const high = toNum(lt[2]);
    if (Number.isFinite(high) && high > 0 && high < 100000) {
      return { high, text: `<${high}` };
    }
  }

  // «> 1.0», «>= 30», «≥ 30», «=/> 30»
  const gt = s.match(new RegExp(`(?:^|[\\s(\\[])(=\\/>|>=|≥|>)\\s*${num}`));
  if (gt) {
    const low = toNum(gt[2]);
    if (Number.isFinite(low) && low >= 0 && low < 100000) {
      return { low, text: `>${low}` };
    }
  }

  // Словесные односторонние границы РФ: «до 6.0% включительно», «не более 6.0», «не менее 3.5»
  const startBoundary = "(?:^|[\\s(\\[«»\"'])";
  const highOnly = s.match(new RegExp(`${startBoundary}(?:до|не\\s*более)\\s*${num}(?=$|[^0-9.,])`, 'i'));
  const lowOnly = s.match(new RegExp(`${startBoundary}(?:не\\s*менее|от)\\s*${num}(?=$|[^0-9.,])`, 'i'));
  const high = highOnly ? toNum(highOnly[1]) : undefined;
  const low = lowOnly ? toNum(lowOnly[1]) : undefined;
  if (high !== undefined && Number.isFinite(high) && high >= 0 && high < 100000 && (low === undefined || low < high)) {
    return { ...(low !== undefined ? { low } : {}), high, text: low !== undefined ? `${low}-${high}` : `<${high}` };
  }
  if (low !== undefined && Number.isFinite(low) && low >= 0 && low < 100000) {
    return { low, text: `>${low}` };
  }
  return {};
}

function extractCommentUnit(text: string): string | undefined {
  const m = text.match(
    /(?:мк\s*моль|н\s*моль|п\s*моль|ммоль|моль|мкг|мг|нг|пг|мк\s*МЕ|мк\s*Ед|м\s*[ЕEеe]д|мМЕ|МЕ|ЕД|Ед|Е|ед|г|мл|л)\s*\/\s*(?:дл|мл|л|мкл)|(?:umol|mmol|nmol|pmol|mg|ng|pg|ug|uIU|mIU|MIU|IU|U|g)\s*\/\s*(?:dL|mL|L|uL)/iu,
  );
  return m?.[0].replace(/\s+/g, '');
}

function splitContextualClauses(text: string): string[] {
  if (!text) return [];
  const separated = text.replace(
    /\s+(?=(?:мужчин|женщин|муж\.|жен\.|[мж]\s*[:\-]|♂|♀|фолликул|овулятор|лютеин|постменопауз|менопауз|(?<!триместр\s+)беременн|(?:[123]|I{1,3})\s*[-–]?\s*(?:й\s+)?триместр))/gi,
    '\n',
  );
  return separated
    .split(/[;\n]+/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Разбирает многострочные и комментарные референсы РФ-бланков («Смотри текст»,
 * половозрастные и фазовые таблицы ИНВИТРО/Гемотеста/Хеликса/КДЛ).
 */
export function parseContextualReference(
  refText: string,
  commentLines: string[] = [],
  ctx?: ReferenceContext,
): ParsedContextualRef {
  const age = typeof ctx?.age === 'number' && Number.isFinite(ctx.age) ? ctx.age : 30;
  const sex = ctx?.sex;
  const phase = ctx?.cyclePhase;
  const pregnant = ctx?.pregnant === true;
  const trimester = ctx?.trimester;
  const postmenopausal = ctx?.postmenopausal === true;

  const candidates = [
    ...splitContextualClauses(refText),
    ...commentLines.flatMap((l) => splitContextualClauses(l)),
  ];

  // 1) Если есть явные подстрочные комментарии Гемотеста/ИНВИТРО — ищем приоритетные строки:
  //    - «Биологические референсные интервалы: 30.0-400 нг/мл»
  //    - «Рекомендованный референсный интервал ... 30-100»
  //    - «Нормальный уровень <2,59» / «Нормальное содержание ... до 6.0%»
  //    - «>1.45 ммоль/л - риск отсутствует»
  //    - «При дополнительном употреблении фолатов <12 мкмоль/л» — НЕ основная норма (пропускаем если есть основная).
  if (commentLines.length > 0) {
    // Сначала прямо указанный референсный интервал (если в refText была заглушка «Смотри текст»).
    const isRefPlaceholder = !refText || /смотр[иьте]+\s+текст|см\.?\s*комм/i.test(refText);
    if (isRefPlaceholder) {
      const priorityPatterns: Array<{ re: RegExp; note: string }> = [
        { re: /биологическ\w*\s+референс\w*\s+интервал\w*[:\s\-]+(.+)/i, note: 'из текста бланка' },
        { re: /нормальн(?:ый|ое)\s+уровень\s+(.+)/i, note: 'нормальный уровень (бланк)' },
        { re: /^до\s+(\d+(?:[.,]\d+)?)\s*%?\s*(?:включительно)?[^.]*нормальн/i, note: 'нормальное содержание (бланк)' },
        { re: /([>≥]\s*\d+(?:[.,]\d+)?)\s*[^\n]*риск\s+отсутствует/i, note: 'риск отсутствует (бланк)' },
        { re: /(\d+(?:[.,]\d+)?\s*[-–—]\s*\d+(?:[.,]\d+)?)\s*[^\n]*рекомендованн\w*\s+референс/i, note: 'рекомендованный интервал (бланк)' },
      ];
      for (const { re, note } of priorityPatterns) {
        for (const cl of commentLines) {
          const m = cl.match(re);
          if (!m) continue;
          const expr = m[1].startsWith('до') || re.source.startsWith('^до') ? `до ${m[1]}` : m[1];
          const parsed = parseSingleRefExpression(expr);
          if (parsed.low !== undefined || parsed.high !== undefined) {
            const refUnit = extractCommentUnit(cl);
            return { ...parsed, sourceNote: note, ...(refUnit ? { refUnit } : {}) };
          }
        }
      }
    }
  }

  // 2) Многострочная таблица пол / фаза цикла / возраст / беременность / постменопауза.
  const hasSexLines = candidates.some((l) => /(?:^|[\s:;])(?:муж|жен|[мж]\s*[:\-]|♂|♀)/i.test(l));
  const hasPhaseLines = candidates.some((l) => /фолликул|овулятор|лютеин|постменопауз|менопауз/i.test(l));
  const hasPregLines = candidates.some((l) => /беременн|триместр|недел[яьи]\s+берем/i.test(l));

  if (hasSexLines || hasPhaseLines || hasPregLines || candidates.length > 1) {
    let best: { score: number; ref: ParsedContextualRef } | null = null;
    for (const line of candidates) {
      const lower = line.toLowerCase();
      // Пропускаем чисто описательные комментарии про «дефицит» / «высокий риск» / «серая зона» / «дополнительном употреблении».
      if (/дефицит|высок\w*\s+риск|умеренн\w*\s+повыш|повышенн\w*|серая\s+зона|токсичн|дополнительн\w*\s+употреблении|анеми|диабета|консультац/i.test(lower)) {
        continue;
      }
      const isNonPregLine = /небеременн/i.test(lower);
      const isPregLine = !isNonPregLine && /беременн|триместр|недел[яьи]\s+берем/i.test(lower);
      if (isPregLine && !pregnant) continue;
      if (isNonPregLine && pregnant) continue;

      const parsed = parseSingleRefExpression(line);
      if (parsed.low === undefined && parsed.high === undefined) continue;

      let score = 1;
      const isMaleLine = /(?:^|[\s:;])(?:мужчин|муж\.?|м\s*[:\-]|♂)/i.test(lower);
      const isFemaleLine = /(?:^|[\s:;])(?:женщин|жен\.?|ж\s*[:\-]|♀)/i.test(lower);
      if (sex === 'male') {
        if (isFemaleLine && !isMaleLine) continue;
        if (isMaleLine) score += 10;
      } else if (sex === 'female') {
        if (isMaleLine && !isFemaleLine) continue;
        if (isFemaleLine) score += 10;
      }

      if (isPregLine && pregnant) {
        score += 12;
        if (trimester) {
          const isT1 = /(?:^|[\s:(])(?:1|i)\s*[-–]?\s*(?:й\s+)?триместр|до\s*13/i.test(lower);
          const isT2 = /(?:^|[\s:(])(?:2|ii)\s*[-–]?\s*(?:й\s+)?триместр|13\s*[-–]\s*(?:27|28)/i.test(lower);
          const isT3 = /(?:^|[\s:(])(?:3|iii)\s*[-–]?\s*(?:й\s+)?триместр|(?:27|28)\s*[-–]\s*42/i.test(lower);
          if ((trimester === 1 && isT1) || (trimester === 2 && isT2) || (trimester === 3 && isT3)) {
            score += 8;
          } else if (isT1 || isT2 || isT3) {
            continue;
          }
        }
      }

      const isPostMenoLine = /постменопауз|менопауз/i.test(lower);
      if (isPostMenoLine) {
        if (sex === 'male') continue;
        if (postmenopausal || (sex === 'female' && age >= 55 && !phase)) {
          score += 9;
        } else if (age < 50 && !postmenopausal) {
          continue;
        }
      }

      if (phase && !isPostMenoLine) {
        const isFoll = /фолликул/i.test(lower);
        const isOvul = /овулятор/i.test(lower);
        const isLut = /лютеин/i.test(lower);
        if ((phase === 'follicular' || phase === 'menstrual') && isFoll) score += 8;
        else if (phase === 'ovulatory' && isOvul) score += 8;
        else if (phase === 'luteal' && isLut) score += 8;
        else if (isFoll || isOvul || isLut) continue;
      }

      const ageMatch = ageMatchesLine(line, age);
      if (ageMatch === false) continue;
      if (ageMatch === true) score += 5;

      // Предпочитаем двусторонний диапазон одностороннему при равном счёте.
      if (parsed.low !== undefined && parsed.high !== undefined) score += 2;

      if (!best || score > best.score) {
        const refUnit = extractCommentUnit(line);
        best = { score, ref: { ...parsed, ...(refUnit ? { refUnit } : {}) } };
      }
    }
    if (best) return best.ref;
  }

  // 3) Одиночная строка референса
  const direct = parseSingleRefExpression(refText);
  if (direct.low !== undefined || direct.high !== undefined) {
    const refUnit = extractCommentUnit(refText);
    return { ...direct, ...(refUnit ? { refUnit } : {}) };
  }

  return {};
}

export interface AdaptLabInput {
  code: string;
  value: number;
  unit: string;
  unitInferred?: boolean;
  refLow?: number;
  refHigh?: number;
  refUnit?: string;
  /** Принудительный выбор источника нормы из UI-переключателя. */
  forceRefSource?: 'blank' | 'lab_preset' | 'app';
  bound?: LabBound;
  provider?: LabProviderId | string;
  sex?: 'male' | 'female';
  age?: number;
  cyclePhase?: CyclePhaseKey;
}

export interface AdaptedLabResult {
  code: string;
  name: string;
  value: number;
  unit: string;
  refLow?: number;
  refHigh?: number;
  refSource: 'blank' | 'lab_preset' | 'app';
  isAbnormal?: boolean;
  differsFromAppNorm?: boolean;
  unitIncompatible?: boolean;
  decimalShiftWarning?: string;
  rawValue: number;
  rawUnit: string;
  rawRefLow?: number;
  rawRefHigh?: number;
}

function differsSignificantly(
  aLow: number | undefined,
  aHigh: number | undefined,
  bLow: number | undefined,
  bHigh: number | undefined,
): boolean {
  const relDiff = (x: number | undefined, y: number | undefined): boolean => {
    if (x === undefined || y === undefined) return false;
    const base = Math.max(Math.abs(y), 0.1);
    return Math.abs(x - y) / base > 0.12;
  };
  return relDiff(aLow, bLow) || relDiff(aHigh, bHigh);
}

/**
 * Проверка правдоподобия значения: ловит типичную потерю десятичной запятой при OCR
 * (например, «Глюкоза 54 ммоль/л» при норме 3.9–5.5 → 5.4 попадает в диапазон).
 * НЕ перезаписывает число молча — возвращает только предупреждение!
 */
export function detectDecimalShiftWarning(
  name: string,
  value: number,
  low: number | undefined,
  high: number | undefined,
  bound?: LabBound,
): string | undefined {
  if (bound || !Number.isFinite(value) || value <= 0) return undefined;
  const hi = high;
  const lo = low ?? 0;
  if (hi === undefined || !(hi > 0)) return undefined;
  if (value > hi * 4) {
    const div10 = value / 10;
    const div100 = value / 100;
    if (div10 >= lo && div10 <= hi) {
      return `Возможна потеря запятой для «${name}»: ${value} при норме ${low ?? '0'}–${hi} — проверьте ${div10}.`;
    }
    if (div100 >= lo && div100 <= hi) {
      return `Возможна потеря запятой для «${name}»: ${value} при норме ${low ?? '0'}–${hi} — проверьте ${div100}.`;
    }
  }
  return undefined;
}

/**
 * Адаптирует измерение и референсы из любого бланка РФ к единой системе приложения.
 */
export function adaptLabMeasurementAndRef(input: AdaptLabInput): AdaptedLabResult {
  const { code, value, unit, refLow, refHigh, bound, provider, sex } = input;
  const info = ucumInfo(code);
  const rawUnit = String(unit || '').trim();
  const effectiveSourceUnit = rawUnit || info?.prefUnit || '';

  const normVal = normalizeLabMeasurement(code, value, effectiveSourceUnit);
  const unitIncompatible = Boolean(
    info?.prefUnit && rawUnit && unitsIncommensurable(normVal.unit, info.prefUnit),
  );

  const refSourceUnit = input.refUnit?.trim() || effectiveSourceUnit;
  let adaptedRefLow =
    refLow !== undefined && Number.isFinite(refLow)
      ? normalizeLabMeasurement(code, refLow, refSourceUnit).value
      : undefined;
  let adaptedRefHigh =
    refHigh !== undefined && Number.isFinite(refHigh)
      ? normalizeLabMeasurement(code, refHigh, refSourceUnit).value
      : undefined;

  // Защита от инвертированных границ после некорректного OCR
  if (adaptedRefLow !== undefined && adaptedRefHigh !== undefined && adaptedRefLow >= adaptedRefHigh) {
    adaptedRefLow = undefined;
    adaptedRefHigh = undefined;
  }

  let refSource: 'blank' | 'lab_preset' | 'app' = 'app';
  const hasBlankRef = adaptedRefLow !== undefined || adaptedRefHigh !== undefined;

  if (input.forceRefSource === 'app') {
    adaptedRefLow = undefined;
    adaptedRefHigh = undefined;
    refSource = 'app';
  } else if (input.forceRefSource === 'lab_preset' && provider && KNOWN_PRESET_LABS.has(provider) && !unitIncompatible) {
    const preset = labPreset(provider as LabId, code);
    if (preset && (!info?.prefUnit || !unitsIncommensurable(preset.unit, info.prefUnit))) {
      adaptedRefLow = normalizeLabMeasurement(code, preset.lln, preset.unit).value;
      adaptedRefHigh = normalizeLabMeasurement(code, preset.uln, preset.unit).value;
      refSource = 'lab_preset';
    } else {
      adaptedRefLow = undefined;
      adaptedRefHigh = undefined;
      refSource = 'app';
    }
  } else if (hasBlankRef) {
    refSource = 'blank';
  } else if (provider && KNOWN_PRESET_LABS.has(provider) && !unitIncompatible) {
    const preset = labPreset(provider as LabId, code);
    if (preset && (!info?.prefUnit || !unitsIncommensurable(preset.unit, info.prefUnit))) {
      adaptedRefLow = normalizeLabMeasurement(code, preset.lln, preset.unit).value;
      adaptedRefHigh = normalizeLabMeasurement(code, preset.uln, preset.unit).value;
      refSource = 'lab_preset';
    }
  }

  const appNorm = getLabNorm(code, sex);
  const appLow = appNorm?.lln ?? info?.lln;
  const appHigh = appNorm?.uln ?? info?.uln;

  const useAdaptedRef = refSource === 'blank' || refSource === 'lab_preset';
  const evalLow = useAdaptedRef ? adaptedRefLow : appLow;
  const evalHigh = useAdaptedRef ? adaptedRefHigh : appHigh;

  let isAbnormal: boolean | undefined;
  if (unitIncompatible && refSource !== 'blank') {
    isAbnormal = undefined;
  } else if (bound) {
    isAbnormal = boundProvesSide(bound, normVal.value, evalLow, evalHigh) ? true : undefined;
  } else if (useAdaptedRef) {
    isAbnormal =
      (adaptedRefHigh !== undefined && normVal.value > adaptedRefHigh) ||
      (adaptedRefLow !== undefined && normVal.value < adaptedRefLow);
  } else if (evalLow !== undefined || evalHigh !== undefined) {
    isAbnormal =
      (evalHigh !== undefined && normVal.value > evalHigh) ||
      (evalLow !== undefined && normVal.value < evalLow);
  }

  const differsFromAppNorm =
    (refSource === 'blank' || refSource === 'lab_preset') && !unitIncompatible
      ? differsSignificantly(adaptedRefLow, adaptedRefHigh, appLow, appHigh)
      : false;

  const name = info?.name ?? code;
  const decimalShiftWarning = detectDecimalShiftWarning(name, normVal.value, evalLow, evalHigh, bound);

  return {
    code,
    name,
    value: normVal.value,
    unit: normVal.unit,
    refLow: adaptedRefLow,
    refHigh: adaptedRefHigh,
    refSource,
    isAbnormal,
    differsFromAppNorm,
    unitIncompatible,
    decimalShiftWarning,
    rawValue: value,
    rawUnit,
    rawRefLow: refLow,
    rawRefHigh: refHigh,
  };
}
