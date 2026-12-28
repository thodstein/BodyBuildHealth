/**
 * biomechanics-export-en.ts — UI-side слой локализации данных CV-анализа для экспорта
 * (JSON/SVG/PDF/PNG). Движок и его схемы не меняются: ключи JSON/CSV остаются прежними,
 * RU-локаль возвращает исходный объект байт-в-байт, EN — поверхностную копию с переведёнными
 * строковыми полями через общие трансляторы `biomechanics-labhub-en.ts` и `biomechanics-cv-en.ts`.
 */
import type { Locale } from './BiomechanicsI18n';
import type { CvAnalysisResult } from '../../../engines/biomechanics/cv-pipeline';
import { translateCoachVerdict, translateDefects, translateRecommendations } from './biomechanics-labhub-en';
import { cvCalibrationNoteEn, cvFullBodyNoteEn, cvOcclusionMessageEn, translateCvWarning } from './biomechanics-cv-en';

/**
 * Локализация результата CV для экспорта: `ru` → тот же объект; `en` → поверхностная копия,
 * где переведены `verdict`, `defects`, `warnings`, `occlusion.message`, `fullBodyMetrics.noteRu`
 * (ключ `noteRu` схемы сохранён), `calibration.note` и вложенный `score` (`verdict`, `defects`,
 * `recommendations`; отсутствующие поля не добавляются). Остальные поля не изменяются.
 */
export function localizeCvResultForExport(result: CvAnalysisResult, locale: Locale): CvAnalysisResult {
  if (locale !== 'en') return result;
  const calibration =
    result.calibration && typeof result.calibration.note === 'string'
      ? { ...result.calibration, note: cvCalibrationNoteEn('en', result.calibration.note) }
      : result.calibration;
  const baseScore = result.score;
  const score = baseScore
    ? {
        ...baseScore,
        ...(baseScore.verdict ? { verdict: translateCoachVerdict(baseScore.verdict, locale) } : {}),
        ...(Array.isArray(baseScore.defects) ? { defects: translateDefects(baseScore.defects, locale) } : {}),
        ...(Array.isArray(baseScore.recommendations)
          ? { recommendations: translateRecommendations(baseScore.recommendations, locale) }
          : {}),
      }
    : baseScore;
  const verdict = result.verdict ? translateCoachVerdict(result.verdict, locale) : result.verdict;
  const defects = Array.isArray(result.defects) ? translateDefects(result.defects, locale) : result.defects;
  const warnings = Array.isArray(result.warnings)
    ? result.warnings.map((w) => translateCvWarning(locale, w))
    : result.warnings;
  const occlusion =
    result.occlusion && typeof result.occlusion.message === 'string'
      ? { ...result.occlusion, message: cvOcclusionMessageEn(locale, result.occlusion.message) }
      : result.occlusion;
  const fullBodyMetrics =
    result.fullBodyMetrics && typeof result.fullBodyMetrics.noteRu === 'string'
      ? { ...result.fullBodyMetrics, noteRu: cvFullBodyNoteEn(locale, result.fullBodyMetrics.noteRu) }
      : result.fullBodyMetrics;
  return {
    ...result,
    verdict,
    defects,
    score,
    calibration,
    warnings,
    occlusion,
    fullBodyMetrics,
  };
}
