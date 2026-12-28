/**
 * biomechanics-poses-en.ts — UI-side EN-словарь и pattern-переводчик строк движка `poses.ts`
 * для панели «Позы» (`BiomechanicsPosesPanel`).
 *
 * Ключ словаря — точная русская строка движка, значение — английский перевод. Динамические
 * строки с числами/углами (summary, criteria notes, warnings, tips) переводятся pattern-правилами
 * с сохранением чисел и единиц (°, %). Неизвестная строка → честный RU-fallback: EN не
 * выдумывается. Сам движок `poses.ts` не меняется; RU-ветка возвращает исходную строку
 * байт-в-байт. Экспорт JSON/CSV использует `poseEn('en', ...)` только в EN-ветке.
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

function ownLookup(dict: Record<string, string>, key: string): string | null {
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null;
}

const VIEW_WORD_EN: Record<string, string> = {
  спереди: 'front',
  сзади: 'back',
};

const SIDE_WORD_EN: Record<string, string> = {
  слева: 'left',
  справа: 'right',
};

const SIDE_CAP_EN: Record<string, string> = {
  слева: 'Left',
  справа: 'Right',
};

const PART_EN: Record<string, string> = {
  локтей: 'Elbow',
  плеч: 'Shoulder',
};

const BODY_PART_EN: Record<string, string> = {
  локоть: 'elbow',
  плечо: 'shoulder',
};

const POINT_EN: Record<string, string> = {
  'левое плечо': 'left shoulder',
  'правое плечо': 'right shoulder',
  'левый локоть': 'left elbow',
  'правый локоть': 'right elbow',
  'левое запястье': 'left wrist',
  'правое запястье': 'right wrist',
  'левое бедро': 'left hip',
  'правое бедро': 'right hip',
  'левое колено': 'left knee',
  'правое колено': 'right knee',
  'левая лодыжка': 'left ankle',
  'правая лодыжка': 'right ankle',
};

const FAILED_LABEL_EN: Record<string, string> = {
  'Угол локтя слева': 'Left elbow angle',
  'Угол локтя справа': 'Right elbow angle',
  'Угол плеча слева': 'Left shoulder angle',
  'Угол плеча справа': 'Right shoulder angle',
};

const TRANSFER_SUMMARY_EN = ' (thresholds transferred from the prototype front view to the back; not a judging score)';

function symmetryPartsEn(raw: string): string | null {
  const out: string[] = [];
  for (const part of raw.split(', ')) {
    let matched = false;
    for (const [label, en] of [
      ['локти', 'elbows'],
      ['плечи', 'shoulders'],
      ['колени', 'knees'],
      ['ТБС', 'hips'],
    ] as const) {
      const prefix = `${label} Δ `;
      if (part.startsWith(prefix)) {
        const value = part.slice(prefix.length);
        if (!/^[0-9.]+°$/.test(value)) return null;
        out.push(`${en} Δ ${value}`);
        matched = true;
        break;
      }
    }
    if (!matched) return null;
  }
  return out.join(', ');
}

function missingPointsEn(raw: string): string | null {
  const out: string[] = [];
  for (const item of raw.split(', ')) {
    const known = ownLookup(POINT_EN, item);
    if (known !== null) {
      out.push(known);
      continue;
    }
    const m = item.match(/^точка ([0-9]+)$/);
    if (!m) return null;
    out.push(`point ${m[1]}`);
  }
  return out.join(', ');
}

function failedAnglesEn(raw: string): string | null {
  const out: string[] = [];
  // Внутри requiredRu тоже бывает «; » («…; не судейская оценка»), поэтому режем только
  // перед началом следующего пункта «Угол локтя/плеча слева/справа:».
  for (const item of raw.split(/; (?=Угол (?:локтя|плеча) (?:слева|справа): )/)) {
    const m = item.match(/^(.+?): (—|[0-9.]+°) \(нужно (.+)\)$/);
    if (!m) return null;
    const label = ownLookup(FAILED_LABEL_EN, m[1]);
    const required = ownLookup(POSES_EN_DICT, m[3]);
    if (label === null || required === null) return null;
    out.push(`${label}: ${m[2]} (needed ${required})`);
  }
  return out.join('; ');
}

/**
 * Pattern-перевод динамических строк `poses.ts` (числа/углы сохраняются, имена — из словаря).
 * Возвращает null, если строка не совпала ни с одним шаблоном или содержит неизвестную часть
 * (тогда `poseEn` отдаёт честный RU-fallback, не выдумывая перевод).
 */
function translatePoseDynamic(ru: string): string | null {
  let m: RegExpMatchArray | null;

  // ── emptyResult: человек не найден ──
  m = ru.match(
    /^Человек не найден на кадре: ключевые точки \(плечи, локти, запястья\) не распознаны или не видны\. Вердикт не выносится — загрузите фото в полный рост, (.+), при ровном свете\.$/,
  );
  if (m) {
    const hint = ownLookup(POSES_EN_DICT, m[1]);
    return hint === null
      ? null
      : `Person not detected in the frame: key points (shoulders, elbows, wrists) were not recognized or are not visible. No verdict is made — upload a full-body photo, ${hint}, in even lighting.`;
  }
  m = ru.match(
    /^Человек не найден на кадре: часть ключевых точек \(плечи, локти, запястья\) не видна достаточно уверенно\. Вердикт не выносится — загрузите фото в полный рост, (.+), при ровном свете\.$/,
  );
  if (m) {
    const hint = ownLookup(POSES_EN_DICT, m[1]);
    return hint === null
      ? null
      : `Person not detected in the frame: some key points (shoulders, elbows, wrists) are not visible with enough confidence. No verdict is made — upload a full-body photo, ${hint}, in even lighting.`;
  }

  // ── emptyResult tips ──
  m = ru.match(/^Загрузите фото в полный рост, (.+), при ровном свете\.$/);
  if (m) {
    const hint = ownLookup(POSES_EN_DICT, m[1]);
    return hint === null ? null : `Upload a full-body photo, ${hint}, in even lighting.`;
  }
  m = ru.match(/^Снимите в полный рост, (.+), при ровном свете, чтобы все ключевые точки были видны\.$/);
  if (m) {
    const hint = ownLookup(POSES_EN_DICT, m[1]);
    return hint === null
      ? null
      : `Capture a full-body shot, ${hint}, in even lighting so that all key points are visible.`;
  }
  m = ru.match(/^Снимите кадр в полный рост, (.+), при ровном свете, чтобы все ключевые точки были видны\.$/);
  if (m) {
    const hint = ownLookup(POSES_EN_DICT, m[1]);
    return hint === null
      ? null
      : `Capture a full-body frame, ${hint}, in even lighting so that all key points are visible.`;
  }

  // ── warnings: видимость и точки ──
  m = ru.match(/^Не видны или отсутствуют ключевые точки: (.+) \(порог visibility ≥ ([0-9.]+)\)\.$/);
  if (m) {
    const list = missingPointsEn(m[1]);
    return list === null ? null : `Key points are not visible or missing: ${list} (visibility threshold ≥ ${m[2]}).`;
  }
  m = ru.match(/^Не видны ключевые точки тела \(порог visibility ≥ ([0-9.]+)\)\.$/);
  if (m) return `Body key points are not visible (visibility threshold ≥ ${m[1]}).`;
  m = ru.match(
    /^Точки видны, но углы не рассчитаны: пары точек вырождены \(совпадают\) или скрыты \(порог visibility ≥ ([0-9.]+)\)\.$/,
  );
  if (m) {
    return `Points are visible, but angles were not calculated: point pairs are degenerate (coincide) or hidden (visibility threshold ≥ ${m[1]}).`;
  }
  m = ru.match(
    /^Точки рук видны не полностью — часть углов рук не рассчитана \(нужно visibility ≥ ([0-9.]+) для плеч, локтей и запястий\)\.$/,
  );
  if (m) {
    return `Arm points are not fully visible — some arm angles were not calculated (visibility ≥ ${m[1]} is needed for shoulders, elbows and wrists).`;
  }
  m = ru.match(
    /^Точки ног видны не полностью — часть углов ног не рассчитана \(нужно visibility ≥ ([0-9.]+) для бёдер, коленей и лодыжек\)\.$/,
  );
  if (m) {
    return `Leg points are not fully visible — some leg angles were not calculated (visibility ≥ ${m[1]} is needed for hips, knees and ankles).`;
  }
  m = ru.match(/^Симметрия L\/R выходит за ([0-9.]+)° \((.+)\) — скрининговая эвристика приложения, не норматив\.$/);
  if (m) {
    const parts = symmetryPartsEn(m[2]);
    return parts === null
      ? null
      : `L/R symmetry exceeds ${m[1]}° (${parts}) — app screening heuristic, not a standard.`;
  }
  m = ru.match(
    /^Разница L\/R больше ([0-9.]+)° \((.+)\) — скрининговая эвристика приложения, не норматив; вердикт не выносится\.$/,
  );
  if (m) {
    const parts = symmetryPartsEn(m[2]);
    return parts === null
      ? null
      : `L/R difference exceeds ${m[1]}° (${parts}) — app screening heuristic, not a standard; no verdict is made.`;
  }

  // ── критерии double biceps: локти/плечи/симметрия ──
  m = ru.match(
    /^Локоть (слева|справа) слишком согнут: ([0-9.]+°) < ([0-9]+)° — немного разогните руку к диапазону ([0-9]+)–([0-9]+)°\.$/,
  );
  if (m) {
    return `${SIDE_CAP_EN[m[1]]} elbow is too bent: ${m[2]} < ${m[3]}° — straighten the arm slightly toward the ${m[4]}–${m[5]}° range.`;
  }
  m = ru.match(
    /^Локоть (слева|справа) слишком разогнут: ([0-9.]+°) > ([0-9]+)° — согните руку к диапазону ([0-9]+)–([0-9]+)°\.$/,
  );
  if (m) {
    return `${SIDE_CAP_EN[m[1]]} elbow is too straight: ${m[2]} > ${m[3]}° — bend the arm toward the ${m[4]}–${m[5]}° range.`;
  }
  m = ru.match(
    /^Плечо (слева|справа) раскрыто недостаточно: ([0-9.]+°) < ([0-9]+)° — поднимите и отведите локоть, чтобы увеличить угол до ([0-9]+)° и выше\.$/,
  );
  if (m) {
    return `${SIDE_CAP_EN[m[1]]} shoulder is not open enough: ${m[2]} < ${m[3]}° — raise and abduct the elbow to increase the angle to ${m[4]}° and above.`;
  }
  m = ru.match(/^Разница (локтей|плеч) L\/R ([0-9.]+°) — в пределах скрининговой эвристики ≤([0-9]+)°\.$/);
  if (m) {
    return `${PART_EN[m[1]]} L/R difference ${m[2]} is within the ≤${m[3]}° screening heuristic.`;
  }
  m = ru.match(
    /^Разница (локтей|плеч) L\/R ([0-9.]+°) больше ([0-9]+)° — проверьте симметрию положения рук \(скрининговая эвристика приложения, не норматив\)\.$/,
  );
  if (m) {
    return `${PART_EN[m[1]]} L/R difference ${m[2]} is greater than ${m[3]}° — check arm position symmetry (app screening heuristic, not a standard).`;
  }

  // ── tips double biceps ──
  m = ru.match(/^Угол не рассчитан — проверьте кадр и видимость точек \((локоть|плечо) (слева|справа)\)\.$/);
  if (m) {
    return `Angle not calculated — check the frame and point visibility (${SIDE_WORD_EN[m[2]]} ${BODY_PART_EN[m[1]]}).`;
  }
  m = ru.match(
    /^Разогните руку (слева|справа): угол локтя ([0-9.]+°) меньше ([0-9]+)° \(нужно ([0-9]+)–([0-9]+)°\)\.$/,
  );
  if (m) {
    return `Straighten the ${SIDE_WORD_EN[m[1]]} arm: elbow angle ${m[2]} is less than ${m[3]}° (needed ${m[4]}–${m[5]}°).`;
  }
  m = ru.match(/^Согните руку (слева|справа): угол локтя ([0-9.]+°) больше ([0-9]+)° \(нужно ([0-9]+)–([0-9]+)°\)\.$/);
  if (m) {
    return `Bend the ${SIDE_WORD_EN[m[1]]} arm: elbow angle ${m[2]} is greater than ${m[3]}° (needed ${m[4]}–${m[5]}°).`;
  }
  m = ru.match(
    /^Раскройте плечо (слева|справа): угол ([0-9.]+°) меньше ([0-9]+)° — поднимите локоть к уровню плеча\.$/,
  );
  if (m) {
    return `Open the ${SIDE_WORD_EN[m[1]]} shoulder: the angle ${m[2]} is less than ${m[3]}° — raise the elbow to shoulder level.`;
  }
  m = ru.match(/^Выровняйте левую и правую стороны: разница больше ([0-9]+)° \(скрининговая эвристика\)\.$/);
  if (m) {
    return `Level the left and right sides: the difference is greater than ${m[1]}° (screening heuristic).`;
  }
  m = ru.match(/^Проверьте кадр в полный рост (спереди|сзади) при ровном свете — так углы определяются точнее\.$/);
  if (m) {
    return `Check the full-body frame from the ${VIEW_WORD_EN[m[1]]} in even lighting — this makes angles more accurate.`;
  }

  // ── summary double biceps ──
  m = ru.match(
    /^Ориентиры двойного бицепса (спереди|сзади) выполнены( \(пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка\))?: локти ([^\s]+) и ([^\s]+) \(([0-9]+)–([0-9]+)°\), плечи ([^\s]+) и ([^\s]+) \(≥([0-9]+)°\), разница L\/R ≤([0-9]+)° \(скрининговая эвристика приложения\)\.$/,
  );
  if (m) {
    const pose = m[1] === 'сзади' ? 'Back double biceps' : 'Front double biceps';
    const transfer = m[2] ? TRANSFER_SUMMARY_EN : '';
    return `${pose} references met${transfer}: elbows ${m[3]} and ${m[4]} (${m[5]}–${m[6]}°), shoulders ${m[7]} and ${m[8]} (≥${m[9]}°), L/R difference ≤${m[10]}° (app screening heuristic).`;
  }
  m = ru.match(
    /^Углы локтей и плеч в ориентирах( \(пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка\))?, но симметрия L\/R выходит за ([0-9]+)° \((.+)\)\. Проверьте симметрию положения рук — это скрининговая эвристика приложения, не норматив\.$/,
  );
  if (m) {
    const parts = symmetryPartsEn(m[3]);
    if (parts === null) return null;
    const transfer = m[1] ? TRANSFER_SUMMARY_EN : '';
    return `Elbow and shoulder angles are within the references${transfer}, but L/R symmetry exceeds ${m[2]}° (${parts}). Check arm position symmetry — this is an app screening heuristic, not a standard.`;
  }
  m = ru.match(
    /^Есть отклонения от ориентиров( \(пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка\))?: (.+?)\.(?: (Также превышена симметрия L\/R \(скрининговая эвристика\)\.))?$/,
  );
  if (m) {
    const failed = failedAnglesEn(m[2]);
    if (failed === null) return null;
    const transfer = m[1] ? TRANSFER_SUMMARY_EN : '';
    const symSuffix = m[3] ? ' L/R symmetry is also exceeded (screening heuristic).' : '';
    return `There are deviations from the references${transfer}: ${failed}.${symSuffix}`;
  }

  // ── summary free / measure ──
  m = ru.match(
    /^Свободная поза: измерения без вердикта\. Рассчитано углов: ([0-9]+) из 8 \(локти, плечи, колени, ТБС\); разница L\/R показана в таблице\. Выберите позу «Двойной бицепс спереди» для проверки по ориентирам\.$/,
  );
  if (m) {
    return `Free pose: measurements without a verdict. Angles calculated: ${m[1]} of 8 (elbows, shoulders, knees, hips); the L/R difference is shown in the table. Choose the “Front double biceps” pose to check against the references.`;
  }
  m = ru.match(
    /^Поза «([^»]+)»\. Ориентиры не калиброваны; только измерения, без оценки\. Рассчитано углов: ([0-9]+) из 8 \(локти, плечи, колени, ТБС\); разница L\/R показана в таблице\. Порог симметрии ≤([0-9]+)° — скрининговая эвристика приложения, не вердикт и не норматив\.$/,
  );
  if (m) {
    const label = ownLookup(POSES_EN_DICT, m[1]);
    if (label === null) return null;
    return `Pose “${label}”. References are not calibrated; measurements only, no scoring. Angles calculated: ${m[2]} of 8 (elbows, shoulders, knees, hips); the L/R difference is shown in the table. The symmetry threshold ≤${m[3]}° is an app screening heuristic, not a verdict and not a standard.`;
  }
  m = ru.match(
    /^Поза «([^»]+)»: ориентиры не калиброваны — показываются только измерения, без вердикта «хорошо\/исправить»\.$/,
  );
  if (m) {
    const label = ownLookup(POSES_EN_DICT, m[1]);
    if (label === null) return null;
    return `Pose “${label}”: references are not calibrated — measurements only are shown, without a “good/fix” verdict.`;
  }

  return null;
}

/**
 * EN-перевод RU-строки движка `poses.ts` (статические — из словаря, динамические — по шаблонам).
 * RU-локаль → строка возвращается байт-в-байт; неизвестная строка в EN → честный RU-fallback.
 * Поиск только по собственным ключам словаря (`constructor`/`__proto__` → строка, не функция).
 */
export function poseEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  const staticEn = ownLookup(POSES_EN_DICT, ru);
  if (staticEn !== null) return staticEn;
  const dynamicEn = translatePoseDynamic(ru);
  return dynamicEn !== null ? dynamicEn : ru;
}
