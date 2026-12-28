/**
 * biomechanics-poses-en.ts — UI-side EN-словарь точных статических строк движка `poses.ts`
 * для панели «Позы» (`BiomechanicsPosesPanel`).
 *
 * Ключ — точная русская строка движка, значение — английский перевод. Неизвестная строка
 * (в т.ч. динамические summary/tips/warnings с числами и измеренными углами) → честный
 * RU-fallback: EN не выдумывается. Сам движок `poses.ts` не меняется; RU-ветка возвращает
 * исходную строку байт-в-байт. Экспорт JSON/CSV остаётся RU и этот словарь не использует.
 */
import type { Locale } from '../../../data/interactions-labels';

export const POSES_EN_DICT: Record<string, string> = {
  // ── Названия 9 поз (POSE_DEFINITIONS[*].labelRu) ──
  'Двойной бицепс спереди': 'Front double biceps',
  'Двойной бицепс сзади': 'Back double biceps',
  'Боковая грудь': 'Side chest',
  'Трицепс сбоку': 'Side triceps',
  'Широчайшие спереди': 'Front lat spread',
  'Широчайшие сзади': 'Back lat spread',
  'Пресс и бедро': 'Abs and thigh',
  'Самая мускулистая': 'Most muscular',
  'Свободная поза': 'Free pose',

  // ── Подсказки ракурса (poseViewHintRu) ──
  'спереди (или произвольный ракурс, где видны точки)': 'from the front (or any angle where the points are visible)',
  сзади: 'from the back',
  сбоку: 'from the side',
  спереди: 'from the front',
  'произвольный ракурс': 'any angle',

  // ── referenceNoteRu ──
  'Ориентиры из референсного прототипа (не судейские нормы и не медицинские нормативы).':
    'References from the reference prototype (not judging standards and not medical norms).',
  'Пороги перенесены с переднего ракурса прототипа на задний: ориентиры для скрининга, не судейская оценка и не медицинские нормативы.':
    'Thresholds transferred from the prototype front view to the back: screening references, not a judging score and not medical norms.',
  'Ориентиры не калиброваны; только измерения, без оценки.':
    'References are not calibrated; measurements only, no scoring.',
  'Свободная поза: измерения без вердикта; ориентиры не заданы — выберите «Двойной бицепс спереди» для проверки.':
    'Free pose: measurements without a verdict; no references set — choose “Front double biceps” to check.',

  // ── BODYBUILDING_POSES_SOURCE_NOTE ──
  'Ориентиры двойного бицепса спереди взяты из референсного прототипа (без указания репозитория и автора): это ориентиры для скрининга, не судейские нормы и не медицинские нормативы. Для двойного бицепса сзади те же пороги перенесены с переднего ракурса на задний — это эвристика, не судейская оценка. Остальные позы — измерения без калиброванных ориентиров и без вердикта. Порог симметрии L/R ≤15° — скрининговая эвристика приложения, не норматив.':
    'Front double biceps references are taken from the reference prototype (without naming the repository or author): these are screening references, not judging standards and not medical norms. For back double biceps the same thresholds were transferred from the front view to the back — this is a heuristic, not a judging score. Other poses are measurements without calibrated references and without a verdict. The L/R symmetry threshold ≤15° is an app screening heuristic, not a standard.',

  // ── headlineRu ──
  'Нет человека': 'Person not detected',
  Хорошо: 'Good',
  'Хорошо · проверьте симметрию': 'Good · check symmetry',
  'Проверьте углы': 'Check the angles',
  'Измерения без вердикта': 'Measurements without a verdict',
  'Измерения позы (без вердикта)': 'Pose measurements (no verdict)',

  // ── Критерии: статические labelRu ──
  'Угол локтя слева (плечо–локоть–запястье)': 'Left elbow angle (shoulder–elbow–wrist)',
  'Угол локтя справа (плечо–локоть–запястье)': 'Right elbow angle (shoulder–elbow–wrist)',
  'Угол плеча слева (локоть–плечо–плечо)': 'Left shoulder angle (elbow–shoulder–shoulder)',
  'Угол плеча справа (локоть–плечо–плечо)': 'Right shoulder angle (elbow–shoulder–shoulder)',
  'Симметрия локтей L/R (разница)': 'L/R elbow symmetry (difference)',
  'Симметрия плеч L/R (разница)': 'L/R shoulder symmetry (difference)',
  'Угол колена слева (бедро–колено–лодыжка)': 'Left knee angle (hip–knee–ankle)',
  'Угол колена справа (бедро–колено–лодыжка)': 'Right knee angle (hip–knee–ankle)',
  'Угол ТБС слева (плечо–бедро–колено)': 'Left hip angle (shoulder–hip–knee)',
  'Угол ТБС справа (плечо–бедро–колено)': 'Right hip angle (shoulder–hip–knee)',
  'Симметрия коленей L/R (разница)': 'L/R knee symmetry (difference)',
  'Симметрия ТБС L/R (разница)': 'L/R hip symmetry (difference)',

  // ── Критерии: статические requiredRu ──
  '60–110° (ориентир прототипа)': '60–110° (prototype reference)',
  '≥140° (ориентир прототипа)': '≥140° (prototype reference)',
  '≤15° (скрининговая эвристика приложения)': '≤15° (app screening heuristic)',
  '60–110° (ориентир прототипа, перенесён с переднего ракурса на задний; не судейская оценка)':
    '60–110° (prototype reference transferred from the front view to the back; not a judging score)',
  '≥140° (ориентир прототипа, перенесён с переднего ракурса на задний; не судейская оценка)':
    '≥140° (prototype reference transferred from the front view to the back; not a judging score)',
  'Без ориентира: свободная поза': 'No reference: free pose',
  'Без порога: свободная поза': 'No threshold: free pose',

  // ── Критерии: статические noteRu (без измеренных чисел) ──
  'Угол локтя слева не рассчитан: точки вырождены или не видны.':
    'Left elbow angle not calculated: points are degenerate or not visible.',
  'Угол локтя справа не рассчитан: точки вырождены или не видны.':
    'Right elbow angle not calculated: points are degenerate or not visible.',
  'Угол плеча слева не рассчитан: точки вырождены или не видны.':
    'Left shoulder angle not calculated: points are degenerate or not visible.',
  'Угол плеча справа не рассчитан: точки вырождены или не видны.':
    'Right shoulder angle not calculated: points are degenerate or not visible.',
  'Угол локтя слева в ориентире 60–110°.': 'Left elbow angle is within the 60–110° reference.',
  'Угол локтя справа в ориентире 60–110°.': 'Right elbow angle is within the 60–110° reference.',
  'Угол плеча слева в ориентире ≥140°.': 'Left shoulder angle is within the ≥140° reference.',
  'Угол плеча справа в ориентире ≥140°.': 'Right shoulder angle is within the ≥140° reference.',
  'Недостаточно данных для сравнения локтей слева и справа.': 'Not enough data to compare left and right elbows.',
  'Недостаточно данных для сравнения плеч слева и справа.': 'Not enough data to compare left and right shoulders.',
  'Измерение без оценки: выберите позу «Двойной бицепс спереди» для проверки по ориентирам.':
    'Measurement without scoring: choose the “Front double biceps” pose to check against the references.',
  'Разница L/R измерена; в свободной позе вердикт и порог не применяются.':
    'The L/R difference is measured; in the free pose neither verdict nor threshold applies.',

  // ── Статические tipsRu / warningsRu (без чисел и измеренных значений) ──
  'Убедитесь, что плечи, локти и запястья не обрезаны краем кадра и видны полностью.':
    'Make sure the shoulders, elbows and wrists are not cropped by the frame edge and are fully visible.',
  'Ориентиры выполнены — сравните кадр с эталоном и проверьте симметрию на следующем фото.':
    'References met — compare the frame with the reference and check symmetry in the next photo.',
  'Снимите кадр ещё раз после коррекции и сравните углы и симметрию.':
    'Capture the frame again after correction and compare angles and symmetry.',
  'Выберите «Двойной бицепс спереди» для проверки по ориентирам прототипа.':
    'Choose “Front double biceps” to check against the prototype references.',
  'Свободная поза показывает только измерения — вердикт «хорошо/исправить» не выносится.':
    'The free pose shows measurements only — no “good/fix” verdict is made.',
  'Для проверки по ориентирам прототипа выберите «Двойной бицепс спереди» или «Двойной бицепс сзади» (пороги перенесены с переднего ракурса).':
    'To check against the prototype references, choose “Front double biceps” or “Back double biceps” (thresholds transferred from the front view).',
  'Точки позы не найдены: человек не распознан на кадре.': 'Pose points not found: person not recognized in the frame.',
};

/**
 * EN-перевод точной статической RU-строки движка `poses.ts`.
 * RU-локаль → строка возвращается байт-в-байт; неизвестная строка в EN → честный RU-fallback.
 */
export function poseEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return POSES_EN_DICT[ru] ?? ru;
}
