/**
 * arm-hub-shared.ts — общие константы хаба диагностики (табы, группы точек).
 * Вынесены из ArmDiagnosticsHub для переиспользования в arm-hub-tabs/panels
 * без циклических импортов. Значения 1-в-1.
 */
import type { ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ARM_MATCH_PHASE_RU } from '../../../engines/arm/arm-match-phases.engine';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';

export type HubTab = 'grip' | 'wrist' | 'pressure' | 'strength' | 'recovery' | 'correction';

export interface TiqBout {
  fouls?: number;
  slip?: boolean;
  strap?: boolean;
  centerHoldSec?: number;
  win?: boolean;
  finishSec?: number;
  dateIso?: string;
  /** Движение P1: фаза срыва setup/readygo/start/mid/pin + деталь. */
  failPhase?: string | null;
  failDetail?: string | null;
}

export const LEVEL_OPTS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
  { id: 'enhanced', label: 'На курсе' },
];

export const TAB_DEFS: Array<{ id: HubTab; label: string; icon: string; desc: string }> = [
  { id: 'grip', label: 'Хват', icon: '✊', desc: 'RT/Axle/Pinch + нормативы IronMind' },
  { id: 'strength', label: 'Сила', icon: '⚡', desc: 'F/t F100/F500 + асимметрия + бенчмарки' },
  { id: 'wrist', label: 'Кисть/Ротация', icon: '🤚', desc: '12 мёртвых точек + РУ/РА + VBT' },
  { id: 'pressure', label: 'Давление', icon: '💥', desc: 'Боковое/тяга + плечо + стол 3/2/1' },
  { id: 'recovery', label: 'Сухожилие/Восстановление', icon: '🛡️', desc: 'Сухожилие + ACWR + усталость' },
  { id: 'correction', label: 'Коррекция', icon: '🛠️', desc: 'Точка → причина → топ-3 → доза → вставка' },
];

export const WEAK_GROUPS: Array<{ title: string; points: ArmWeakPoint[] }> = [
  { title: 'Кисть', points: ['cup_start', 'cup_hold', 'rising_top', 'contain_fingers'] },
  { title: 'Ротация', points: ['pron_open', 'pron_lock', 'sup_cup', 'sup_drag'] },
  { title: 'Давление', points: ['side_mid', 'side_pin', 'back_start', 'back_drag'] },
];

export const WP_LABEL_SHORT: Record<ArmWeakPoint, string> = {
  cup_start: 'Cup старт',
  cup_hold: 'Cup hold',
  rising_top: 'Rising',
  pron_open: 'Pron откр',
  pron_lock: 'Pron lock',
  sup_cup: 'Sup cup',
  sup_drag: 'Sup drag',
  side_mid: 'Side mid',
  side_pin: 'Side pin',
  back_start: 'Back старт',
  back_drag: 'Back drag',
  contain_fingers: 'Пальцы',
};

/** Уровни бенчмарков (arm-benchmarks BenchLevel) по-русски для подписей хаба. */
export const BENCH_LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  competitive: 'Соревновательный',
  elite: 'Элита',
};

export function benchLevelRu(level: unknown): string {
  const key = String(level ?? '');
  return BENCH_LEVEL_RU[key] || key;
}

/** Русские подписи техники/направления кисти для сводок хаба (без сырых токенов). */
export const HUB_TECHNIQUE_RU: Record<string, string> = {
  balanced: 'Сбалансировано',
  hook: 'Хук',
  toproll: 'Топролл',
  press: 'Пресс',
  unknown: 'не выбран',
};
export const HUB_DIRECTION_RU: Record<string, string> = {
  to_little: 'к мизинцу',
  to_middle: 'к середине',
  to_thumb: 'к большому',
};

/** Фазы срыва движения схватки (arm-movement-intake) → русские подписи.
 *  Единый источник — `ARM_MATCH_PHASE_RU` (arm-match-phases), не локальный дубль. */
export const MATCH_PHASE_RU: Record<string, string> = ARM_MATCH_PHASE_RU;
export function matchPhaseRu(phase: unknown): string {
  const key = String(phase ?? '');
  if (!key) return '—';
  return MATCH_PHASE_RU[key] || key;
}

/* ─── Русские подписи для отображения (сырые id движков не показываем) ─── */

const WP_LABEL_BY_ID = WP_LABEL_SHORT as Record<string, string>;

export function wpLabelShort(wp: unknown): string {
  const key = String(wp ?? '');
  return WP_LABEL_BY_ID[key] || key;
}

export function muscleRu(m: unknown): string {
  const key = String(m ?? '');
  return ARM_MUSCLE_RU[key] || key;
}

/** Причины отставания мёртвой точки (arm-weak-cause). */
export const ARM_CAUSE_RU: Record<string, string> = {
  volume: 'объём',
  technique: 'техника',
  mobility: 'мобильность',
  fatigue: 'усталость',
  strength: 'сила',
};

export function causeRu(cause: unknown): string {
  const key = String(cause ?? '');
  return ARM_CAUSE_RU[key] || key;
}

/** Тип недели спец-блока (arm-spec-block: moderate/heavy/stress). */
export const SPEC_KIND_RU: Record<string, string> = {
  moderate: 'умеренная',
  heavy: 'тяжёлая',
  stress: 'стресс',
};

export function specKindRu(kind: unknown): string {
  const key = String(kind ?? '');
  return SPEC_KIND_RU[key] || key;
}

/** Зона VBT-потери скорости (arm-vbt-capture). */
export const VBT_ZONE_RU: Record<string, string> = {
  ok: 'норма',
  warn: 'внимание',
  stop: 'стоп',
};

export function vbtZoneRu(zone: unknown): string {
  const key = String(zone ?? '');
  return VBT_ZONE_RU[key] || key;
}

/** Уровень находки диагностики (critical/warn/ok). */
export const FINDING_LEVEL_RU: Record<string, string> = {
  ok: 'норма',
  warn: 'внимание',
  critical: 'критично',
};

export function findingLevelRu(level: unknown): string {
  const key = String(level ?? '');
  return FINDING_LEVEL_RU[key] || key;
}

/** Статус тренда дневника (arm-diary-weak-detection). */
export const DIARY_STATUS_RU: Record<string, string> = {
  weak: 'слабо',
  plateau: 'плато',
  ok: 'норма',
};

export function diaryStatusRu(status: unknown): string {
  const key = String(status ?? '');
  return DIARY_STATUS_RU[key] || key;
}

export function sideRu(side: unknown): string {
  const key = String(side ?? '');
  if (key === 'left') return 'левая';
  if (key === 'right') return 'правая';
  return key || '—';
}

/** Фазы return-to-pull: английские title движка → русские подписи. */
export const REHAB_PHASE_RU: Record<string, string> = {
  'Passive ROM': 'Пассивная амплитуда',
  'Light pron/sup + iso': 'Лёгкие пронация/супинация + изометрия',
  'Loaded grip': 'Хват с нагрузкой',
  'Return-to-pull': 'Возврат к тяге',
};

export function rehabPhaseRu(title: unknown): string {
  const key = String(title ?? '');
  return REHAB_PHASE_RU[key] || key;
}

export const REHAB_INJURY_RU: Record<string, string> = {
  none: 'Скрининг',
  humerus: 'Перелом плеча',
  ucl: 'Связка локтя (UCL)',
  biceps: 'Бицепс',
  elbow_tendon: 'Тендинопатия локтя',
  wrist: 'Кисть/запястье',
};

export function rehabInjuryRu(injury: unknown): string {
  const key = String(injury ?? '');
  return REHAB_INJURY_RU[key] || key;
}

/** Провалы ROM-теста (arm-mobility: wrist/forearm/elbow). */
export const MOBILITY_FAIL_RU: Record<string, string> = {
  wrist: 'кисть',
  forearm: 'предплечье',
  elbow: 'локоть',
};

export function mobilityFailRu(fail: unknown): string {
  const key = String(fail ?? '');
  return MOBILITY_FAIL_RU[key] || key;
}

/** Группы подстановки коррекций (ARM_CORRECTIONS.substitutionGroup и каталог ARM). */
export const ARM_SUBGROUP_RU: Record<string, string> = {
  back_drag: 'тяга на себя',
  bicep_curl: 'сгибание бицепса',
  bicep_curl_long: 'бицепс (длинная головка)',
  bicep_curl_short: 'бицепс (короткая головка)',
  core_anti: 'антиротация кора',
  cup_iso: 'кисть (cup)',
  endurance_iso: 'выносливость (изометрия)',
  grip_crush: 'хват — дробление',
  grip_pinch: 'хват — щипок',
  grip_support: 'хват — поддержка',
  hammer: 'молот',
  hook_drag: 'крюк — тяга',
  pron_sup: 'пронация/супинация',
  pronation: 'пронация',
  radial_iso: 'лучевые (изометрия)',
  reverse_curl: 'обратное сгибание',
  rising: 'разгибатели (rising)',
  shoulder_ext: 'плечо — разгибание',
  shoulder_int: 'плечо — внутренняя ротация',
  side_press: 'боковое давление',
  supination: 'супинация',
  test: 'тест',
  thumb_iso: 'большой палец (изометрия)',
  ulnar_iso: 'локтевые (изометрия)',
  wrist_ext: 'разгибание кисти',
  wrist_roll: 'прокатка кисти',
};

export function subGroupRu(group: unknown): string {
  const key = String(group ?? '');
  return ARM_SUBGROUP_RU[key] || key;
}

/** Названия 4 тестов силы (arm-dynamic-force). */
export const F_TEST_RU: Record<string, string> = {
  finger_flex: 'Сгибание пальцев',
  hammer: 'Молот',
  hook: 'Крюк',
  cup: 'Кисть',
};

export function fTestRu(id: unknown): string {
  const key = String(id ?? '');
  return F_TEST_RU[key] || key;
}

/** Показатели бенчмарков (arm-benchmarks). */
export const BENCH_METRIC_RU: Record<string, string> = {
  wrist_curl_1rm_lb: 'Сгибание кисти 1ПМ',
  pron_hold_sec: 'Удержание пронации',
  cup_hold_sec: 'Удержание cup',
  coc_level: 'CoC',
  rt_kg: 'Rolling Thunder',
  side_kg_rel: 'Боковое / вес',
};

export function benchMetricRu(id: unknown): string {
  const key = String(id ?? '');
  return BENCH_METRIC_RU[key] || key;
}

const ARM_EX_NAME_BY_ID: Record<string, string> = Object.fromEntries(ARM_EXERCISES.map((e) => [e.id, e.name]));

/** Человеческое название упражнения из каталога ARM; неизвестный id остаётся как есть. */
export function armExerciseRu(id: unknown): string {
  const key = String(id ?? '');
  return ARM_EX_NAME_BY_ID[key] || key;
}
