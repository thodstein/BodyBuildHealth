/**
 * biomechanics-cv-en.ts — UI-side EN-трансляторы движковых строк CV-студии
 * (`BiomechanicsVideoPanel.tsx`): предупреждения `cv-pipeline.ts` (`result.warnings[]` и первый
 * warning в статусе), подпись полного тела (`CvFullBodySummary.noteRu`), сообщение окклюзии
 * (`occlusion.message`) и voice/live-куи `live.ts` (`buildLiveVbtCues`, `depthFeedbackCue`).
 *
 * Движок CV не меняется: RU-поля/строки остаются байт-в-байт RU. RU-локаль → исходная строка
 * байт-в-байт; EN → перевод по точному словарю/шаблону с сохранением чисел/единиц; неизвестный
 * шаблон → честный RU-fallback (EN не выдумывается).
 */
import type { Locale } from './BiomechanicsI18n';
import { CV_FULL_BODY_NOTE_RU } from '../../../engines/biomechanics/cv-pipeline';
import { translateSafeZoneFlagMessage } from './biomechanics-labhub-en';

/** EN-подпись сводки полного тела (`CV_FULL_BODY_NOTE_RU`): без новых порогов/чисел. */
export const CV_FULL_BODY_NOTE_EN =
  'Descriptive measurements from 2D MediaPipe points (33 points): head, shoulder and pelvic tilt, trunk lateral lean, ' +
  'knee and hip asymmetry. No thresholds and no verdict, not a diagnosis; null/n/a — points not visible. ' +
  '2D angles depend on camera view.';

/**
 * EN для `result.occlusion.message` (простые шаблоны cv-pipeline.ts; неизвестное → RU-fallback).
 * Общий хелпер: используется и панелью (`videoOcclusionMessageEn`), и massLoss-предупреждением
 * в `translateCvWarning`, чтобы не дублировать шаблоны.
 */
export function cvOcclusionMessageEn(locale: Locale, message: string): string {
  if (locale !== 'en') return message;
  if (message === 'Окклюзий ключевых суставов не обнаружено.') {
    return 'No key-joint occlusions detected.';
  }
  let m =
    /^Критическая потеря узлов: visibility < 0\.5 на (\d+)% кадров\. Данные не штрафуются; переснимите ракурс\/свет\.$/.exec(
      message,
    );
  if (m) {
    return `Critical joint loss: visibility < 0.5 on ${m[1]}% of frames. Data is not penalized; re-shoot the angle/lighting.`;
  }
  m = /^Окклюзия суставов на (\d+) кадрах — координаты восстановлены сплайном без ложных штрафов\.$/.exec(message);
  if (m) return `Joint occlusion on ${m[1]} frames — coordinates reconstructed by spline without false penalties.`;
  return message;
}

/** Точные предупреждения `cv-pipeline.ts` без чисел/вложенных сообщений. */
const CV_WARNING_EXACT_EN: Record<string, string> = {
  'Целевой атлет потерян (Subject Lock): кадры без ROI исключены из метрик':
    'Target athlete lost (Subject Lock): frames without ROI excluded from metrics',
  'Калибровка приближённая: нет диска/измеренной высоты силуэта в кадре':
    'Approximate calibration: no disc / measured silhouette height in frame',
  'Диск не найден — трекер переключился на центр запястий (fallback)':
    'Disc not found — tracker switched to wrist midpoint (fallback)',
  'Трек грифа: fallback на центр запястий (инициализируйте 1-Tap по диску для точности)':
    'Bar track: fallback to wrist midpoint (initialize 1-Tap on a disc for accuracy)',
  'Повторы не распознаны: в кадре менее одного полного повторения или низкая видимость — переснимите подход':
    'No reps detected: less than one full rep in frame or low visibility — re-shoot the set',
  'CoP: опасный «клевок на носки» в нижней точке — держи давление на середине стопы':
    'CoP: risky “toe dive” at the bottom — keep pressure at midfoot',
};

/**
 * EN для предупреждений `cv-pipeline.ts` (`result.warnings[]`): обрезка сета, PTS/VFR,
 * massLoss-окклюзия, Subject Lock, калибровка, fallback трекера, повторы, CoP, Safe Zone.
 * RU-локаль → исходная строка; неизвестный шаблон → исходная строка (честный RU-fallback).
 */
export function translateCvWarning(locale: Locale, warning: string): string {
  if (locale !== 'en') return warning;
  // Только собственные ключи словаря: `constructor`/`__proto__`/`toString` — не предупреждения.
  const exact = Object.prototype.hasOwnProperty.call(CV_WARNING_EXACT_EN, warning)
    ? CV_WARNING_EXACT_EN[warning]
    : undefined;
  if (exact !== undefined) return exact;
  let m = /^Анализ ограничен первыми (\d+) с сета \(обрезаны хвосты\)$/.exec(warning);
  if (m) return `Analysis limited to the first ${m[1]} s of the set (tails trimmed)`;
  m = /^PTS не монотонен на (\d+) кадрах — использована сортировка по аппаратным меткам$/.exec(warning);
  if (m) return `PTS is non-monotonic on ${m[1]} frames — sorting by hardware timestamps used`;
  m = /^VFR: переменный шаг кадров \((\d+)–(\d+) мс\) — dt берётся по PTS$/.exec(warning);
  if (m) return `VFR: variable frame interval (${m[1]}–${m[2]} ms) — dt is taken from PTS`;
  // massLoss-окклюзия — тот же шаблон, что и `result.occlusion.message`.
  const occlusionEn = cvOcclusionMessageEn('en', warning);
  if (occlusionEn !== warning) return occlusionEn;
  // Safe Zone (видео): «Safe Zone (видео): N опасных фаз — Фаза P%: …».
  m = /^Safe Zone \(видео\): (\d+) опасных фаз — (.*)$/.exec(warning);
  if (m) {
    const inner = m[2];
    const innerEn = inner ? translateSafeZoneFlagMessage(inner, 'en') : '';
    // Внутреннее сообщение не переведено (неизвестный шаблон) → честный RU-fallback всего warning.
    if (inner && innerEn === inner) return warning;
    return `Safe Zone (video): ${m[1]} risk phases — ${innerEn}`;
  }
  return warning;
}

/** EN для `CvFullBodySummary.noteRu` (точное совпадение с `CV_FULL_BODY_NOTE_RU`; иначе RU-fallback). */
export function cvFullBodyNoteEn(locale: Locale, noteRu: string): string {
  if (locale !== 'en') return noteRu;
  return noteRu === CV_FULL_BODY_NOTE_RU ? CV_FULL_BODY_NOTE_EN : noteRu;
}

/**
 * EN для `result.calibration.note` (простые шаблоны cv-bar-tracker.ts; неизвестное → RU-fallback).
 * Общий хелпер: используется панелью (`videoCalibrationNoteEn`) и EN-экспортом JSON (`localizeCvResultForExport`).
 */
export function cvCalibrationNoteEn(locale: Locale, note: string): string {
  if (locale !== 'en') return note;
  let m = /^Диск ([\d.]+) мм = ([\d.]+) см \/ ([\d.]+) px$/.exec(note);
  if (m) return `Disc ${m[1]} mm = ${m[2]} cm / ${m[3]} px`;
  m = /^Рост ([\d.]+) см \/ (\d+) px$/.exec(note);
  if (m) return `Height ${m[1]} cm / ${m[2]} px`;
  m = /^([\d.]+) см \/ ([\d.]+) px$/.exec(note);
  if (m) return `${m[1]} cm / ${m[2]} px`;
  if (note === 'Масштаб оценён по высоте кадра и росту (нет разметки)') {
    return 'Scale estimated from frame height and body height (no markers)';
  }
  if (note === 'Нет калибровки: задайте диск, рост или отрезок') {
    return 'No calibration: set a disc, height or segment';
  }
  if (note === 'Диаметр диска не измерен') return 'Disc diameter not measured';
  if (note === 'Нет роста/высоты силуэта') return 'No height / silhouette height';
  if (note === 'Не задан отрезок') return 'No segment set';
  return note;
}

/** Точные сообщения ошибок движка/store, всплывающие в catch-статусах панели. */
const VIDEO_ENGINE_ERROR_EN: Record<string, string> = {
  'Нет кадров для CV-анализа': 'No frames for CV analysis',
  'Не удалось сохранить антропометрию: локальное хранилище недоступно или переполнено.':
    'Failed to save anthropometry: local storage is unavailable or full.',
  'Не удалось сохранить ограничения: локальное хранилище переполнено или недоступно.':
    'Failed to save restrictions: local storage is full or unavailable.',
  'persist failed': 'Failed to persist changes',
};

/**
 * EN для сообщений ошибок движка/store в catch-статусах (`e.message`): известные точные строки →
 * EN, неизвестное → исходная строка (честный RU-fallback). RU-локаль → passthrough байт-в-байт.
 * Только собственные ключи словаря (`constructor`/`__proto__`/`toString` не переводятся).
 */
export function translateVideoEngineError(locale: Locale, msg: string): string {
  if (locale !== 'en') return msg;
  return Object.prototype.hasOwnProperty.call(VIDEO_ENGINE_ERROR_EN, msg) ? VIDEO_ENGINE_ERROR_EN[msg] : msg;
}

/**
 * EN для voice/live-куи `live.ts`:
 * - `LiveRepCue.spoken` («0.64…» / «0.49 — стоп!»),
 * - `LiveCuePlan.summary` («Отсечка по Velocity Loss …» / «… не достигнут — продолжай подход» / «Нет повторений…»),
 * - `depthFeedbackCue().label` («Глубина норматива достигнута» / «Глубже»).
 * Числа/единицы не меняются; неизвестный шаблон → исходная строка (RU-fallback).
 */
export function translateLiveCue(locale: Locale, text: string): string {
  if (locale !== 'en') return text;
  if (text === 'Нет повторений для озвучки.') return 'No reps to speak.';
  if (text === 'Целевой порог Velocity Loss не достигнут — продолжай подход')
    return 'Target Velocity Loss threshold not reached — continue the set';
  if (text === 'Глубина норматива достигнута') return 'Required depth reached';
  if (text === 'Глубже') return 'Deeper';
  let m = /^([\d.]+) — стоп!$/.exec(text);
  if (m) return `${m[1]} — stop!`;
  if (/^[\d.]+…$/.test(text)) return text;
  m = /^Отсечка по Velocity Loss ([\d.]+)% на повторе (\d+)$/.exec(text);
  if (m) return `Velocity Loss cutoff ${m[1]}% at rep ${m[2]}`;
  return text;
}

/** Язык озвучки `speakCueQueue` по локали (RU — прежний `ru-RU`). */
export function liveCueSpeakLang(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'ru-RU';
}
