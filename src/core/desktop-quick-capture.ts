/**
 * desktop-quick-capture.ts — чистый парсер грамматики Quick Capture
 * (Spotlight Windows-версии, план 3.0 §6.3): вес, давление, сон, вода, приём
 * пищи, заметка, тренировка, напоминание. Без побочных эффектов и без
 * медицинских выводов: только разбор строки в типизированный черновик,
 * который UI показывает на подтверждение и пишет в существующие хранилища.
 *
 * Формат ввода (RU/EN-алиасы):
 *   вес 82,5 | weight 82.5 kg
 *   давление 120/80 пульс 64 | bp 120-80 pulse 64
 *   сон 7.5 | sleep 7.5 h
 *   вода 300 | 0,5 л | water 500 ml
 *   еда 450 ккал 40 б 20 ж 55 у | meal 450 kcal 40 protein 20 fat 55 carbs
 *   заметка: текст | note: text
 *   тренировка: текст | workout: text
 *   напомнить текст | remind text
 */

export type QuickCaptureKind = 'weight' | 'bp' | 'sleep' | 'water' | 'meal' | 'note' | 'workout' | 'reminder';

export type QuickCapturePayload =
  | { kind: 'weight'; kg: number }
  | { kind: 'bp'; systolic: number; diastolic: number; pulse: number | null }
  | { kind: 'sleep'; hours: number }
  | { kind: 'water'; ml: number }
  | {
      kind: 'meal';
      kcal: number | null;
      protein: number | null;
      fat: number | null;
      carbs: number | null;
      name: string;
    }
  | { kind: 'note'; text: string }
  | { kind: 'workout'; text: string }
  | { kind: 'reminder'; text: string };

export type QuickCaptureError = 'empty' | 'unknown' | 'invalid';

export interface QuickCaptureParse {
  ok: boolean;
  kind: QuickCaptureKind | 'unknown';
  raw: string;
  payload?: QuickCapturePayload;
  error?: QuickCaptureError;
}

/** Примеры для подсказки в оверлее (RU). */
export const QUICK_CAPTURE_EXAMPLES = [
  'вес 82,5',
  'давление 120/80 пульс 64',
  'сон 7.5',
  'вода 300',
  'еда 450 ккал 40 б 20 ж 55 у',
  'заметка: идея для тренировки',
  'тренировка: жим лёжа 5x5',
  'напомнить позвонить тренеру',
] as const;

const LIMITS = {
  weightKg: [20, 400] as const,
  systolic: [60, 260] as const,
  diastolic: [30, 180] as const,
  pulse: [25, 220] as const,
  sleepHours: [0.25, 24] as const,
  waterMl: [1, 5000] as const,
  kcal: [0, 10000] as const,
  macroG: [0, 1000] as const,
};

function num(raw: string): number | null {
  const value = Number.parseFloat(raw.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function inRange(value: number | null, range: readonly [number, number]): value is number {
  return value !== null && value >= range[0] && value <= range[1];
}

function invalid(raw: string, kind?: QuickCaptureKind): QuickCaptureParse {
  return { ok: false, kind: kind ?? 'unknown', raw, error: 'invalid' };
}

function ok(payload: QuickCapturePayload, raw: string): QuickCaptureParse {
  return { ok: true, kind: payload.kind, raw, payload };
}

function parseWeight(text: string, raw: string): QuickCaptureParse | null {
  const m = /^(?:вес|weight)\s+(\d+(?:[.,]\d+)?)\s*(?:кг|kg)?$/i.exec(text);
  if (!m) return null;
  const kg = num(m[1]);
  if (!inRange(kg, LIMITS.weightKg)) return invalid(raw, 'weight');
  return ok({ kind: 'weight', kg: Math.round(kg * 100) / 100 }, raw);
}

function parseBp(text: string, raw: string): QuickCaptureParse | null {
  const m =
    /^(?:давление|ад|bp|pressure)\s+(\d{2,3})\s*[/\\-]\s*(\d{2,3})(?:\s*(?:пульс|пульса|pulse|чсс|hr)\s*(\d{2,3}))?$/i.exec(
      text,
    );
  if (!m) return null;
  const systolic = num(m[1]);
  const diastolic = num(m[2]);
  const pulse = m[3] ? num(m[3]) : null;
  if (!inRange(systolic, LIMITS.systolic) || !inRange(diastolic, LIMITS.diastolic)) {
    return invalid(raw, 'bp');
  }
  if (m[3] && !inRange(pulse, LIMITS.pulse)) return invalid(raw, 'bp');
  return ok({ kind: 'bp', systolic, diastolic, pulse: pulse ?? null }, raw);
}

function parseSleep(text: string, raw: string): QuickCaptureParse | null {
  const m = /^(?:сон|sleep)\s+(\d+(?:[.,]\d+)?)\s*(?:ч\.?|час(?:а|ов)?|h|hrs?)?$/i.exec(text);
  if (!m) return null;
  const hours = num(m[1]);
  if (!inRange(hours, LIMITS.sleepHours)) return invalid(raw, 'sleep');
  return ok({ kind: 'sleep', hours: Math.round(hours * 100) / 100 }, raw);
}

function parseWater(text: string, raw: string): QuickCaptureParse | null {
  const withWord = /^(?:вода|water|выпил[аи]?)\s+(\d+(?:[.,]\d+)?)\s*(мл|ml|л|l)?$/i.exec(text);
  const unitOnly = /^(\d+(?:[.,]\d+)?)\s*(мл|ml|л|l)$/i.exec(text);
  const m = withWord || unitOnly;
  if (!m) return null;
  const amount = num(m[1]);
  const unit = (m[2] || 'мл').toLowerCase();
  const ml = amount === null ? null : unit === 'л' || unit === 'l' ? amount * 1000 : amount;
  if (!inRange(ml, LIMITS.waterMl)) return invalid(raw, 'water');
  return ok({ kind: 'water', ml: Math.round(ml) }, raw);
}

function extractMetric(text: string, keys: string): { value: number | null; rest: string } {
  // RU-порядок «40 б» и EN-порядок «protein 45» — поддерживаем оба.
  const after = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:г\\s*)?(?:${keys})(?![а-яёa-z])`, 'i');
  const before = new RegExp(`(?:^|[\\s;,])(${keys})\\s*[:=]?\\s*(\\d+(?:[.,]\\d+)?)`, 'i');
  const m = after.exec(text);
  if (m) {
    return { value: num(m[1]), rest: text.replace(m[0], ' ') };
  }
  const b = before.exec(text);
  if (b) {
    return { value: num(b[2]), rest: text.replace(b[0], ' ') };
  }
  return { value: null, rest: text };
}

function parseMeal(text: string, raw: string): QuickCaptureParse | null {
  const lead = /^(?:еда|приём|прием|meal|food)(?![а-яёa-z])[:\s]*(.*)$/i.exec(text);
  const hasKcal = /(?:ккал|kcal)(?![а-яёa-z])/i.test(text);
  if (!lead && !hasKcal) return null;
  let rest = lead ? lead[1] : text;
  const kcalMatch = /(\d+(?:[.,]\d+)?)\s*(?:ккал\.?|kcal)(?![а-яёa-z])/i.exec(rest);
  let kcal: number | null = null;
  if (kcalMatch) {
    kcal = num(kcalMatch[1]);
    rest = rest.replace(kcalMatch[0], ' ');
  }
  const protein = extractMetric(rest, 'б|бел(?:ок|ка)?|protein|p');
  rest = protein.rest;
  const fat = extractMetric(rest, 'ж|жир(?:ы|а|ов)?|fat|f');
  rest = fat.rest;
  const carbs = extractMetric(rest, 'у|угл(?:и|ев|еводов)?|carbs?|c');
  rest = carbs.rest;
  if (kcal === null && protein.value === null && fat.value === null && carbs.value === null) {
    return invalid(raw, 'meal');
  }
  if (kcal !== null && !inRange(kcal, LIMITS.kcal)) return invalid(raw, 'meal');
  for (const v of [protein.value, fat.value, carbs.value]) {
    if (v !== null && !inRange(v, LIMITS.macroG)) return invalid(raw, 'meal');
  }
  const name = rest
    .replace(/[,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:\-–—]+|[\s:\-–—]+$/g, '');
  return ok(
    {
      kind: 'meal',
      kcal: kcal === null ? null : Math.round(kcal),
      protein: protein.value === null ? null : Math.round(protein.value * 10) / 10,
      fat: fat.value === null ? null : Math.round(fat.value * 10) / 10,
      carbs: carbs.value === null ? null : Math.round(carbs.value * 10) / 10,
      name: name.slice(0, 120),
    },
    raw,
  );
}

function parseTextKind(
  text: string,
  raw: string,
  re: RegExp,
  kind: 'note' | 'workout' | 'reminder',
): QuickCaptureParse | null {
  const m = re.exec(text);
  if (!m) return null;
  const value = m[1].trim();
  if (!value) return invalid(raw, kind);
  return ok({ kind, text: value.slice(0, 500) }, raw);
}

/**
 * Разбирает строку Quick Capture. Возвращает `ok:false` для пустого ввода
 * (`empty`), нераспознанного формата (`unknown`) и значений вне диапазона
 * (`invalid`) — UI показывает подсказку и не сохраняет ничего молча.
 */
export function parseQuickCapture(input: string): QuickCaptureParse {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, kind: 'unknown', raw, error: 'empty' };
  const text = raw.replace(/\s+/g, ' ');

  const parsers: Array<(text: string, raw: string) => QuickCaptureParse | null> = [
    parseWeight,
    parseBp,
    parseSleep,
    parseWater,
    parseMeal,
    (t, r) => parseTextKind(t, r, /^(?:заметка|заметки|note)\s*:?\s*([\s\S]*)$/i, 'note'),
    (t, r) => parseTextKind(t, r, /^(?:тренировка|тренировки|training|workout)\s*:?\s*([\s\S]*)$/i, 'workout'),
    (t, r) => parseTextKind(t, r, /^(?:напомнить|напоминание|remind)\s*:?\s*([\s\S]*)$/i, 'reminder'),
  ];
  for (const parser of parsers) {
    const result = parser(text, raw);
    if (result) return result;
  }
  return { ok: false, kind: 'unknown', raw, error: 'unknown' };
}

/** Тип записи по распознанному черновику (для иконки/подписи в оверлее). */
export function quickCaptureKindLabel(kind: QuickCaptureKind, locale: 'ru' | 'en' = 'ru'): string {
  const labels: Record<QuickCaptureKind, [string, string]> = {
    weight: ['Вес', 'Weight'],
    bp: ['Давление', 'Blood pressure'],
    sleep: ['Сон', 'Sleep'],
    water: ['Вода', 'Water'],
    meal: ['Приём пищи', 'Meal'],
    note: ['Заметка', 'Note'],
    workout: ['Тренировка', 'Workout'],
    reminder: ['Напоминание', 'Reminder'],
  };
  const pair = labels[kind];
  return locale === 'en' ? pair[1] : pair[0];
}
