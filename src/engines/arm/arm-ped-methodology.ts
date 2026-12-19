/**
 * arm-ped-methodology.ts — ARM-методика планирования на фоне PED (off-label).
 *
 * ВАЖНО (честность):
 *  - это практика/эвристика, НЕ медицинская рекомендация и НЕ назначение;
 *  - PED (ААС, инсулин, ГР, MGF, IGF-1) применяются вне инструкции (off-label),
 *    только под наблюдением врача/эндокринолога; приложение не назначает дозы,
 *    не ставит диагнозы и не задаёт новые лабораторные пороги;
 *  - WAF anti-doping: запрещённые субстанции — проверяйте актуальный список
 *    WADA/WAF (waf-armwrestling.com).
 *
 * Числа и правила переиспользованы из существующих модулей репозитория:
 *  - `arm-builder.engine.ts:865-909` — PED-MRV через adaptForPEDs, кап сухожилий 1.5×,
 *    мягкое сжатие выше капа (0.4) и комбинированный потолок 1.7×, pedHonestyNote;
 *  - `bb-ped-adaptation.engine.ts` — adaptForPEDs / PED_EFFECTS / PED_META / risks;
 *  - `arm-methodology.ts` — RIR 1–2, техника/ось, tendon-heuristic, объём/частота;
 *  - `arm-volume-landmarks.engine.ts` — TENDON_CAP / tendonWeeklyLimit;
 *  - `arm-pain-monitor.engine.ts`, `arm-return-to-load.engine.ts` — стоп-правила;
 *  - `lab-training-adjust.ts` + `arm-builder.engine.ts` labMrvMultiplier — лаборатория.
 *
 * Чистая детерминированная функция: без системного времени, случайности, storage и UI.
 */
import { adaptForPEDs, PED_META, type PED } from '../bb/bb-ped-adaptation.engine';
import { classifyPed } from '../../data/ped-potency-table';

export type ArmPedType = 'AAS' | 'insulin' | 'MGF' | 'IGF1' | 'GH';

export const ARM_PED_TYPES: readonly ArmPedType[] = ['AAS', 'insulin', 'MGF', 'IGF1', 'GH'] as const;

/**
 * Поправка ARM-билдера (arm-builder.engine.ts:865-909): кап сухожилий 1.5×,
 * выше капа — только 40% прибавки (0.4), итоговый потолок 1.7×.
 * Не новые числа: зеркало констант локальной логики билдера.
 */
export const ARM_PED_TENDON_CAP = 1.5;
export const ARM_PED_SOFT_ABOVE_CAP = 0.4;
export const ARM_PED_COMBINED_CLAMP = 1.7;

export const ARM_PED_HONESTY_DISCLAIMER =
  'Практика/эвристика, не медицинская рекомендация; вне инструкции (off-label). ' +
  'Применение PED (ААС, инсулин, ГР, MGF, IGF-1) и любые дозы — только под наблюдением врача/эндокринолога, ' +
  'не самопропись. WAF anti-doping: запрещённые субстанции — проверяйте актуальный список WADA/WAF. ' +
  'Индивидуальные риски и противопоказания приложением не оцениваются.';

export type ArmPedSectionId = 'tendon' | 'intensity' | 'volume' | 'monitoring' | 'safety' | 'schemes';

export interface ArmPedMethodologySection {
  id: ArmPedSectionId;
  title: string;
  lines: string[];
  rationale: string;
}

export interface ArmPedMethodologyInput {
  peds?: Array<ArmPedType | string> | string | null;
  doses?: Record<string, number> | null;
  courseIntensity?: 'mild' | 'moderate' | 'heavy' | string | null;
  discipline?: string | null;
  level?: string | null;
  weeks?: number | null;
  tendonFlag?: boolean | null;
}

export interface ArmPedMethodologyResult {
  active: ArmPedType[];
  sections: ArmPedMethodologySection[];
  warnings: string[];
  honestyNotes: string[];
  sourceRefs: string[];
}

const SOURCE_REFS: string[] = [
  'src/engines/arm/arm-builder.engine.ts:865-909 (adaptForPEDs, кап сухожилий 1.5×, clamp 1.7×, pedHonestyNote)',
  'src/engines/bb/bb-ped-adaptation.engine.ts (adaptForPEDs, PED_EFFECTS, PED_META, risks)',
  'src/engines/arm/arm-methodology.ts (specificity-technique, rir-proximity, tendon-heuristic, volume-frequency)',
  'src/engines/arm/arm-volume-landmarks.engine.ts (TENDON_CAP, tendonWeeklyLimit)',
  'src/engines/arm/arm-pain-monitor.engine.ts; src/engines/arm/arm-return-to-load.engine.ts',
  'src/engines/arm/arm-pro5-core.engine.ts (pedHonestyNote)',
  'src/data/ped-potency-table.ts (classifyPed); src/data/ped-alias-map.ts (resolvePedAlias)',
  'src/core/pharma-database.ts (канон id веществ)',
  'WAF anti-doping — waf-armwrestling.com (запрещённые субстанции: список WADA/WAF)',
];

function fmt2(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

/** Канонический тип PED: 5 типов ARM-билдера или id вещества через classifyPed. */
function canonicalPedType(raw: string): ArmPedType | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const low = s.toLowerCase();
  if (low === 'aas') return 'AAS';
  if (low === 'insulin') return 'insulin';
  if (low === 'mgf') return 'MGF';
  if (low === 'igf1' || low === 'igf-1' || low === 'igf_1' || low === 'igf') return 'IGF1';
  if (low === 'gh') return 'GH';
  let cls = '';
  try {
    cls = classifyPed(s);
  } catch {
    cls = '';
  }
  if (cls.startsWith('aas_')) return 'AAS';
  if (cls === 'insulin') return 'insulin';
  if (cls === 'mgf') return 'MGF';
  if (cls === 'igf') return 'IGF1';
  if (cls === 'gh') return 'GH';
  return null;
}

function emptyResult(warnings: string[] = []): ArmPedMethodologyResult {
  return {
    active: [],
    sections: [],
    warnings,
    honestyNotes: [ARM_PED_HONESTY_DISCLAIMER],
    sourceRefs: [],
  };
}

/**
 * ARM-методика на фоне PED: сухожилия, интенсивность/техника, объём/MRV,
 * мониторинг, безопасность/антидопинг, схемы/RIR.
 * Детерминированно; пустой/битый вход → честный минимальный результат.
 */
export function recommendArmPedMethodology(input?: ArmPedMethodologyInput | null): ArmPedMethodologyResult {
  const src: ArmPedMethodologyInput = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const warnings: string[] = [];

  // peds: массив (или одиночная строка — безопасно), иначе пусто
  const rawPedList: unknown[] = Array.isArray(src.peds) ? src.peds : typeof src.peds === 'string' ? [src.peds] : [];
  const declaredIds: string[] = rawPedList.map((x) => (typeof x === 'string' ? x.trim() : '')).filter((x) => x !== '');

  // doses: только plain-объект с finite числами
  const rawDoses: Record<string, unknown> =
    src.doses && typeof src.doses === 'object' && !Array.isArray(src.doses)
      ? (src.doses as Record<string, unknown>)
      : {};
  const doseKeys = Object.keys(rawDoses);

  // Кандидаты id: заявленные peds + ключи доз (peds может быть пуст — берём дозы).
  const candidateIds: string[] = [];
  const seenId = new Set<string>();
  for (const id of [...declaredIds, ...doseKeys]) {
    const key = id.toLowerCase();
    if (seenId.has(key)) continue;
    seenId.add(key);
    candidateIds.push(id);
  }

  const foundTypes = new Set<ArmPedType>();
  const unknownIds: string[] = [];
  for (const id of candidateIds) {
    const t = canonicalPedType(id);
    if (t) foundTypes.add(t);
    else if (!unknownIds.some((u) => u.toLowerCase() === id.toLowerCase())) unknownIds.push(id);
  }
  const active: ArmPedType[] = ARM_PED_TYPES.filter((t) => foundTypes.has(t));

  if (unknownIds.length > 0) {
    warnings.push(
      `⚠ PED id не распознан: ${unknownIds.join(', ')} — в расчёт не входит ` +
        '(ожидаются AAS/insulin/MGF/IGF1/GH или канон pharma-db); оценка по ним не выдумывается. ' +
        'В ARM-билдере при неизвестном PED MRV-буст отключается целиком (pedHonestyNote).',
    );
  }

  // Дозы по каноническим типам (как в arm-builder.engine.ts:868-885).
  const canonicalDoses: Record<string, number> = {};
  for (const k of doseKeys) {
    const raw = rawDoses[k];
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(n)) {
      warnings.push(`⚠ Доза «${k}» не число — не учитывается.`);
      continue;
    }
    if (n < 0) {
      warnings.push(`⚠ Доза «${k}» отрицательная — не учитывается.`);
      continue;
    }
    if (n === 0) continue;
    const t = canonicalPedType(k);
    if (!t) continue;
    canonicalDoses[t] = (canonicalDoses[t] || 0) + n;
  }

  // courseIntensity: mild/moderate/heavy (как adaptForPEDs); мусор → moderate с пометкой.
  let intensity: 'mild' | 'moderate' | 'heavy' = 'moderate';
  if (src.courseIntensity != null && src.courseIntensity !== '') {
    const ci = String(src.courseIntensity).toLowerCase();
    if (ci === 'mild' || ci === 'moderate' || ci === 'heavy') intensity = ci;
    else warnings.push(`⚠ courseIntensity «${String(src.courseIntensity)}» не распознан — используется moderate.`);
  }

  if (active.length === 0) {
    return emptyResult(warnings);
  }

  const level = typeof src.level === 'string' ? src.level.trim().toLowerCase() : '';
  const discipline = typeof src.discipline === 'string' ? src.discipline.trim() : '';
  const weeksNum = Number(src.weeks);
  const weeks = Number.isFinite(weeksNum) && weeksNum > 0 ? Math.round(weeksNum) : null;
  const tendonFlag = src.tendonFlag === true;

  // Адаптация MRV через тот же движок, что у ARM-билдера.
  let adaptation: ReturnType<typeof adaptForPEDs> | null = null;
  try {
    adaptation = adaptForPEDs(active as PED[], { default: 10 }, canonicalDoses, intensity);
  } catch {
    adaptation = null;
    warnings.push('⚠ PED-адаптация недоступна — MRV-множитель не рассчитан (как при сбое adaptForPEDs в ARM-билдере).');
  }
  const rawMrv = adaptation && Number.isFinite(adaptation.combinedMrvMultiplier) ? adaptation.combinedMrvMultiplier : 1;
  // Копия локальной логики ARM-билдера (arm-builder.engine.ts:894-896):
  // выше кап сухожилий 1.5× — только 40% прибавки, итог клампится в [1, 1.7].
  let pedMult =
    rawMrv <= ARM_PED_TENDON_CAP ? rawMrv : ARM_PED_TENDON_CAP + (rawMrv - ARM_PED_TENDON_CAP) * ARM_PED_SOFT_ABOVE_CAP;
  pedMult = Math.max(1, Math.min(ARM_PED_COMBINED_CLAMP, pedMult));
  if (!Number.isFinite(pedMult)) pedMult = 1;

  if (unknownIds.length > 0) {
    warnings.push(
      `⚠ В ARM-билдере при неизвестном PED MRV-множитель отключается (×1.00); значение ×${fmt2(pedMult)} выше — справочное для известной части (pedHonestyNote, arm-builder.engine.ts:899-909).`,
    );
  }

  const activeLabel = active.join(', ');
  const doseSummary = Object.entries(canonicalDoses)
    .filter(([, v]) => Number.isFinite(v) && v > 0)
    .map(([t, v]) => {
      const unit = PED_META[t as PED]?.unit || '';
      return `${t} ${Math.round(v * 100) / 100}${unit ? ` ${unit}` : ''}`;
    })
    .join('; ');

  if (tendonFlag) {
    warnings.push(
      '⚠ Флаг сухожилий/боли активен: не поднимайте объём сухожильных групп на курсе; ' +
        'при острой боли — не тренировочный план, а врач (arm-methodology: tendon-heuristic; arm-pain-monitor).',
    );
  }

  const sections: ArmPedMethodologySection[] = [];

  // 1) Сухожилия
  sections.push({
    id: 'tendon',
    title: '🦵 Сухожилия и связки на курсе',
    lines: [
      `Потолок сухожилий в ARM-билдере: кап сухожилий ${ARM_PED_TENDON_CAP}× к MRV и комбинированный потолок ${ARM_PED_COMBINED_CLAMP}× — мышцы на PED растут быстрее, чем адаптируются сухожилия (arm-builder.engine.ts:865-909).`,
      'Приоритет сухожильной работы: эксцентрика и изометрия (arm-methodology: tendon-heuristic — практика/эвристика); недельный лимит кондиционирования сухожилий ведёт tendonWeeklyLimit(level) из arm-volume-landmarks — на курсе его не поднимаем вручную.',
      'Боль контролируем по 24/48ч правилу arm-pain-monitor (пороги из BB pain-monitor): ночная/резкая боль — стоп-нагрузка и врач.',
      tendonFlag
        ? 'tendonFlag: true — сухожильные группы идут в щадящем режиме, объём не добиваем до MRV.'
        : 'Сухожильный флаг не поднят: это не значит «сухожилия готовы» — следите за локтем/плечом (arm-pain-monitor).',
    ],
    rationale:
      'Источник: arm-builder.engine.ts:865-909 (кап сухожилий 1.5×, потолок 1.7×); arm-methodology.ts (tendon-heuristic — практика/эвристика); arm-volume-landmarks.engine.ts (TENDON_CAP, tendonWeeklyLimit); arm-pain-monitor.engine.ts.',
  });

  // 2) Интенсивность и техника
  const intensityLine =
    intensity === 'heavy'
      ? 'Тяжёлый курс: избегайте максимального времени на столе и предельных схваток; приоритет техники, изометрии/холдов и восстановления (практика/эвристика, не медицинская рекомендация).'
      : intensity === 'mild'
        ? 'Мягкий курс: интенсивность стола можно сохранять по плану, но без гонки за максимумом времени на столе (практика/эвристика).'
        : 'Средний курс: стол — дозированно, максимум времени на столе не самоцель; следите за локтем/плечом (практика/эвристика).';
  sections.push({
    id: 'intensity',
    title: '⚡ Интенсивность и техника',
    lines: [
      'На курсе рост силы может опережать технику и готовность связок: приоритет техники и контроля оси кисть–локоть–плечо, а не максимумов на столе (arm-methodology: specificity-technique — наблюдательные данные/практика).',
      intensityLine,
      'Изометрия/статические холды — способ добрать специфическую нагрузку без лишнего объёма стола; дозы — из плана/ARM_CORRECTIONS, не повышайте «на курсе».',
      'RIR — ориентир для подбора веса и авторегуляции: рабочий коридор RIR 1–2 (arm-methodology: Refalo 2024 / Robinson 2024), отказ (RIR 0) не самоцель; в ARM-движениях (стол, side-давление, hook) подходы с запасом — практика безопасности.',
      ...(discipline
        ? [`Дисциплина: ${discipline} — PED-методика не меняет специфику дисциплины и упражнения плана.`]
        : []),
    ],
    rationale:
      'Источник: arm-methodology.ts (specificity-technique, rir-proximity); arm-corrective-block.engine.ts (изометрия — практика); arm-body-region.engine.ts / arm-return-to-load.engine.ts (стоп-правила).',
  });

  // 3) Объём и MRV
  const volumeLines: string[] = [
    `Адаптация MRV: adaptForPEDs (bb-ped-adaptation) + поправка ARM-билдера — сырой множитель ×${fmt2(rawMrv)} → с кап сухожилий ${ARM_PED_TENDON_CAP}× и потолком ${ARM_PED_COMBINED_CLAMP}× итог MRV ×${fmt2(pedMult)} (arm-builder.engine.ts:865-909).`,
    doseSummary
      ? `Распознанные PED: ${activeLabel}; канонические дозы: ${doseSummary} (сумма по типам, как в ARM-билдере).`
      : `Распознанные PED: ${activeLabel}; дозы не заданы — оценка по базовым PED_EFFECTS (как adaptForPEDs без доз), дозы не выдумываются.`,
    `Интенсивность курса: ${intensity} (множитель из bb-ped-adaptation; в ARM-билдере применяется к MRV вместе с PED-стеком).`,
    'Объём — потолок, а не цель: не добивайте до MRV автоматически; при усталости/росте боли снижайте объём (практика/эвристика).',
  ];
  if (unknownIds.length > 0) {
    volumeLines.push(
      `Неизвестные id (${unknownIds.join(', ')}) в расчёт не включены; в ARM-билдере при неизвестном PED MRV-буст отключается целиком (pedHonestyNote, arm-builder.engine.ts:899-909).`,
      `В ARM-билдере при неизвестном PED MRV-множитель отключается (×1.00); значение ×${fmt2(pedMult)} выше — справочное для известной части.`,
    );
  }
  if (level) {
    volumeLines.push(`Уровень «${level}»: PED-множитель не отменяет уровень-зависимые лимиты ARM-билдера.`);
  }
  sections.push({
    id: 'volume',
    title: '📈 Объём и MRV',
    lines: volumeLines,
    rationale:
      'Источник: bb-ped-adaptation.engine.ts (adaptForPEDs, PED_EFFECTS, COURSE_INTENSITY_MULT, PED_META); arm-builder.engine.ts:865-909 (кап сухожилий 1.5×, clamp 1.7×, pedHonestyNote).',
  });

  // 4) Мониторинг и лаборатория
  const risks = adaptation?.risks?.length ? adaptation.risks : [];
  const monitoringLines: string[] = [
    'Лаборатория уже влияет на MRV в ARM-билдере: labTrainingAdjust/сывороточные сигналы → labMrvMultiplier в конструкторе (шаг «На курсе (PED)», arm-builder.engine.ts:917); PED-методика этот множитель не заменяет и не пересчитывает.',
    'Контроль АД, гематокрита, липидов, печёночных/гормональных показателей и оси HPTA — по назначению врача; приложение не назначает анализы и не задаёт здесь новых порогов — обсудите с врачом/эндокринологом.',
    'Боль/готовность: 24/48ч мониторинг (arm-pain-monitor) и возврат к нагрузке (arm-return-to-load) по плану; при красных флагах — стоп и врач.',
    ...risks.map((r) => `• ${r}`),
  ];
  sections.push({
    id: 'monitoring',
    title: '🩺 Мониторинг и лаборатория',
    lines: monitoringLines,
    rationale:
      'Источник: arm-builder.engine.ts (labMrvMultiplier); lab-training-adjust.ts (лабораторный множитель); bb-ped-adaptation.engine.ts (risks); arm-pain-monitor.engine.ts; arm-return-to-load.engine.ts.',
  });

  // 5) Безопасность и антидопинг
  sections.push({
    id: 'safety',
    title: '🛡 Безопасность и антидопинг',
    lines: [
      'Вне инструкции (off-label): AAS/инсулин/ГР/MGF/IGF-1 не назначаются приложением; любое применение и дозы — только под наблюдением врача/эндокринолога, самостоятельное назначение запрещено.',
      'WAF anti-doping: запрещённые субстанции — проверяйте актуальный список WADA/WAF (waf-armwrestling.com); участие в соревнованиях WAF/WADA несовместимо с приёмом запрещённых препаратов.',
      'Индивидуальные риски и противопоказания (сердце, печень, почки, сухожилия, психика, гипогликемия) этим модулем не оцениваются — обсудите с врачом до начала.',
      'При острых симптомах/боли/отёках/одышке — прекратить нагрузку и обратиться к врачу (arm-return-to-load: hold; arm-pain-monitor: stop).',
    ],
    rationale:
      'Источник: WAF anti-doping (waf-armwrestling.com, policy); arm-methodology.ts (консервативные практики); arm-return-to-load.engine.ts / arm-pain-monitor.engine.ts (стоп-правила); bb-ped-adaptation.engine.ts (risks).',
  });

  // 6) Схемы и RIR
  const schemesLines: string[] = [
    'RIR/RPE — ориентир для подбора веса и авторегуляции (arm-methodology: RIR 1–2 за 8 недель сопоставим с отказом — Refalo 2024; Robinson 2024); в ARM-специфичных движениях (стол, side-давление, hook) подходы с запасом — практика безопасности.',
    'Схемы ARM-билдера (тяж/техника/памп и проценты workMax из плана) PED-модуль не переписывает: PED влияет на MRV-множитель и потолок сухожилий, а не на выбор упражнений/схем.',
    'Отказ (RIR 0) не обязателен и не «усиливает курс»: в ARM-движениях приоритет техники и запаса; в тяжёлых базовых — RIR 1–2 (практика/эвристика).',
    'Недельная прогрессия объёма/веса — по плану и факту (arm-plan-feedback/arm-replan), без «догона» дозами препаратов; при недосыпе/боли — делод по плану.',
  ];
  if (weeks != null) {
    schemesLines.push(`Длина плана: ${weeks} нед — PED-методика не меняет периодизацию и делоды ARM-билдера.`);
  }
  sections.push({
    id: 'schemes',
    title: '🏋️ Схемы и RIR',
    lines: schemesLines,
    rationale:
      'Источник: arm-methodology.ts (rir-proximity, volume-frequency, deload); arm-builder.engine.ts (схемы/проценты workMax); arm-replan.engine.ts (коррекция по факту).',
  });

  const honestyNotes = [
    ARM_PED_HONESTY_DISCLAIMER,
    'Оценки MRV/T-equiv ориентировочные (harm-reduction модель, не медназначение) — корректируйте объём по восстановлению и анализам (bb-ped-adaptation.engine.ts).',
  ];

  return {
    active,
    sections,
    warnings,
    honestyNotes,
    sourceRefs: [...SOURCE_REFS],
  };
}
