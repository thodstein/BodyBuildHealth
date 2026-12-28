/**
 * arm-muscle-meshes.ts — карта индивидуальных мышц руки для локального 3D-ассета
 * `public/models/arm-muscles.glb` (атрибуция и лицензия — в
 * `public/models/ARM_MUSCLES_ATTRIBUTION.md`, в видимом UI бренды не показываются).
 *
 * Ассет собирается `scripts/build-arm-muscles-glb.mjs` (см. `arm-muscles-meta.json`):
 * 55 двусторонних мышц плеча/предплечья/кисти/плечевого пояса + 5 пар костей руки.
 * В отличие от группового слоя open-anatomy (6 крупных групп), здесь каждая мышца —
 * отдельный меш: бицепс (длинная/короткая головки), брахиалис, брахиорадиалис,
 * пронаторы, супинатор, сгибатели/разгибатели запястья и пальцев, тенар/гипотенар.
 *
 * Честные границы: широчайшие и мышцы корпуса (back_pressure / core_anchor) в набор
 * не входят — в 3D-руке они не подсвечиваются (только текстовая пометка). Модель
 * статична; это справочная анатомия, не диагноз.
 */
import { ARM_WRESTLING_TECHNIQUES, type ArmWrestlingTechniqueId } from '../arm-biomechanics-wrestling';

export type ArmMuscleSide = 'l' | 'r';
export type ArmMuscleLocale = 'ru' | 'en';

/** Канонические имена мешей без суффикса стороны (в GLB — `<name>_r` / `<name>_l`). */
export const ARM_MUSCLE_MESH_LABELS: Record<string, { ru: string; en: string }> = {
  biceps_long: { ru: 'Двуглавая плеча — длинная головка', en: 'Biceps brachii — long head' },
  biceps_short: { ru: 'Двуглавая плеча — короткая головка', en: 'Biceps brachii — short head' },
  triceps_long: { ru: 'Трёхглавая плеча — длинная головка', en: 'Triceps brachii — long head' },
  triceps_lateral: { ru: 'Трёхглавая плеча — латеральная головка', en: 'Triceps brachii — lateral head' },
  triceps_medial: { ru: 'Трёхглавая плеча — медиальная головка', en: 'Triceps brachii — medial head' },
  coracobrachialis: { ru: 'Клювовидно-плечевая', en: 'Coracobrachialis' },
  brachialis: { ru: 'Плечевая мышца', en: 'Brachialis' },
  brachioradialis: { ru: 'Плечелучевая', en: 'Brachioradialis' },
  anconeus: { ru: 'Локтевая мышца', en: 'Anconeus' },
  deltoid_acromial: { ru: 'Дельтовидная — акромиальная часть', en: 'Deltoid — acromial part' },
  deltoid_clavicular: { ru: 'Дельтовидная — ключичная часть', en: 'Deltoid — clavicular part' },
  deltoid_spinal: { ru: 'Дельтовидная — остистая часть', en: 'Deltoid — spinal part' },
  supraspinatus: { ru: 'Надостная', en: 'Supraspinatus' },
  infraspinatus: { ru: 'Подостная', en: 'Infraspinatus' },
  teres_minor: { ru: 'Малая круглая', en: 'Teres minor' },
  teres_major: { ru: 'Большая круглая', en: 'Teres major' },
  subscapularis: { ru: 'Подлопаточная', en: 'Subscapularis' },
  serratus_anterior: { ru: 'Передняя зубчатая', en: 'Serratus anterior' },
  trapezius_ascending: { ru: 'Трапециевидная — восходящая часть', en: 'Trapezius — ascending part' },
  trapezius_transverse: { ru: 'Трапециевидная — поперечная часть', en: 'Trapezius — transverse part' },
  trapezius_descending: { ru: 'Трапециевидная — нисходящая часть', en: 'Trapezius — descending part' },
  levator_scapulae: { ru: 'Мышца, поднимающая лопатку', en: 'Levator scapulae' },
  pronator_teres_humeral: { ru: 'Круглый пронатор — плечевая головка', en: 'Pronator teres — humeral head' },
  pronator_teres_ulnar: { ru: 'Круглый пронатор — локтевая головка', en: 'Pronator teres — ulnar head' },
  pronator_quadratus: { ru: 'Квадратный пронатор', en: 'Pronator quadratus' },
  supinator: { ru: 'Супинатор', en: 'Supinator' },
  flexor_carpi_radialis: { ru: 'Лучевой сгибатель запястья', en: 'Flexor carpi radialis' },
  flexor_carpi_ulnaris_humeral: {
    ru: 'Локтевой сгибатель запястья — плечевая головка',
    en: 'Flexor carpi ulnaris — humeral head',
  },
  flexor_carpi_ulnaris_ulnar: {
    ru: 'Локтевой сгибатель запястья — локтевая головка',
    en: 'Flexor carpi ulnaris — ulnar head',
  },
  palmaris_longus: { ru: 'Длинная ладонная', en: 'Palmaris longus' },
  flexor_digitorum_superficialis_1: {
    ru: 'Поверхностный сгибатель пальцев (часть 1)',
    en: 'Flexor digitorum superficialis (part 1)',
  },
  flexor_digitorum_superficialis_2: {
    ru: 'Поверхностный сгибатель пальцев (часть 2)',
    en: 'Flexor digitorum superficialis (part 2)',
  },
  flexor_digitorum_profundus: { ru: 'Глубокий сгибатель пальцев', en: 'Flexor digitorum profundus' },
  flexor_pollicis_longus: { ru: 'Длинный сгибатель большого пальца', en: 'Flexor pollicis longus' },
  extensor_carpi_radialis_longus: {
    ru: 'Длинный лучевой разгибатель запястья',
    en: 'Extensor carpi radialis longus',
  },
  extensor_carpi_radialis_brevis: {
    ru: 'Короткий лучевой разгибатель запястья',
    en: 'Extensor carpi radialis brevis',
  },
  extensor_carpi_ulnaris_1: { ru: 'Локтевой разгибатель запястья (часть 1)', en: 'Extensor carpi ulnaris (part 1)' },
  extensor_carpi_ulnaris_2: { ru: 'Локтевой разгибатель запястья (часть 2)', en: 'Extensor carpi ulnaris (part 2)' },
  extensor_digitorum: { ru: 'Разгибатель пальцев', en: 'Extensor digitorum' },
  extensor_indicis: { ru: 'Разгибатель указательного пальца', en: 'Extensor indicis' },
  extensor_pollicis_longus: { ru: 'Длинный разгибатель большого пальца', en: 'Extensor pollicis longus' },
  extensor_pollicis_brevis: { ru: 'Короткий разгибатель большого пальца', en: 'Extensor pollicis brevis' },
  abductor_pollicis_longus: {
    ru: 'Длинная мышца, отводящая большой палец',
    en: 'Abductor pollicis longus',
  },
  abductor_pollicis_brevis: {
    ru: 'Короткая мышца, отводящая большой палец',
    en: 'Abductor pollicis brevis',
  },
  flexor_pollicis_brevis: { ru: 'Короткий сгибатель большого пальца', en: 'Flexor pollicis brevis' },
  flexor_pollicis_brevis_superficial: {
    ru: 'Короткий сгибатель большого пальца — поверхностная головка',
    en: 'Flexor pollicis brevis — superficial head',
  },
  opponens_pollicis: { ru: 'Противопоставляющая большой палец', en: 'Opponens pollicis' },
  adductor_pollicis_oblique: {
    ru: 'Приводящая большой палец — косая головка',
    en: 'Adductor pollicis — oblique head',
  },
  adductor_pollicis_transverse: {
    ru: 'Приводящая большой палец — поперечная головка',
    en: 'Adductor pollicis — transverse head',
  },
  abductor_digiti_minimi: { ru: 'Мышца, отводящая мизинец', en: 'Abductor digiti minimi' },
  flexor_digiti_minimi_brevis: { ru: 'Короткий сгибатель мизинца', en: 'Flexor digiti minimi brevis' },
  opponens_digiti_minimi: { ru: 'Противопоставляющая мизинец', en: 'Opponens digiti minimi' },
  dorsal_interossei: { ru: 'Тыльные межкостные', en: 'Dorsal interossei' },
  lumbricals: { ru: 'Червеобразные', en: 'Lumbricals' },
  palmar_interossei: { ru: 'Ладонные межкостные', en: 'Palmar interossei' },
};

/** Кости руки/плечевого пояса в ассете (для контекста сцены). */
export const ARM_MUSCLE_MESH_BONES: Record<string, { ru: string; en: string }> = {
  humerus: { ru: 'Плечевая кость', en: 'Humerus' },
  radius: { ru: 'Лучевая кость', en: 'Radius' },
  ulna: { ru: 'Локтевая кость', en: 'Ulna' },
  scapula: { ru: 'Лопатка', en: 'Scapula' },
  clavicle: { ru: 'Ключица', en: 'Clavicle' },
};

/**
 * ARM-ключ (ArmMuscle) → канонические имена мешей (без стороны).
 * Одна мышца может входить в несколько функциональных ключей (например, брахиорадиалис —
 * и в risers, и в radial_deviators): это нормально для подсветки по технике.
 */
export const ARM_KEY_TO_MUSCLE_MESHES: Record<string, readonly string[]> = {
  wrist_flexors: [
    'flexor_carpi_radialis',
    'flexor_carpi_ulnaris_humeral',
    'flexor_carpi_ulnaris_ulnar',
    'palmaris_longus',
    'flexor_digitorum_superficialis_1',
    'flexor_digitorum_superficialis_2',
    'flexor_digitorum_profundus',
    'flexor_pollicis_longus',
  ],
  wrist_extensors: [
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'extensor_carpi_ulnaris_1',
    'extensor_carpi_ulnaris_2',
    'extensor_digitorum',
    'extensor_indicis',
    'extensor_pollicis_longus',
    'extensor_pollicis_brevis',
    'abductor_pollicis_longus',
  ],
  pronators: ['pronator_teres_humeral', 'pronator_teres_ulnar', 'pronator_quadratus'],
  supinators: ['supinator'],
  risers: [
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'brachioradialis',
    'abductor_pollicis_longus',
  ],
  ulnar_deviators: [
    'flexor_carpi_ulnaris_humeral',
    'flexor_carpi_ulnaris_ulnar',
    'extensor_carpi_ulnaris_1',
    'extensor_carpi_ulnaris_2',
  ],
  radial_deviators: [
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'flexor_carpi_radialis',
    'abductor_pollicis_longus',
    'brachioradialis',
  ],
  brachialis: ['brachialis'],
  biceps_long: ['biceps_long', 'biceps_short'],
  biceps_short: ['biceps_short'],
  brachioradialis: ['brachioradialis'],
  back_pressure: [],
  side_pressure: [
    'deltoid_acromial',
    'deltoid_clavicular',
    'deltoid_spinal',
    'triceps_long',
    'triceps_lateral',
    'triceps_medial',
    'anconeus',
    'supraspinatus',
    'infraspinatus',
    'teres_minor',
    'teres_major',
    'subscapularis',
  ],
  grip_support: [
    'flexor_digitorum_superficialis_1',
    'flexor_digitorum_superficialis_2',
    'flexor_digitorum_profundus',
    'palmaris_longus',
  ],
  grip_pinch: [
    'flexor_pollicis_longus',
    'flexor_digitorum_profundus',
    'flexor_digitorum_superficialis_1',
    'flexor_digitorum_superficialis_2',
    'abductor_pollicis_brevis',
    'flexor_pollicis_brevis',
    'flexor_pollicis_brevis_superficial',
    'opponens_pollicis',
    'adductor_pollicis_oblique',
    'adductor_pollicis_transverse',
  ],
  grip_crush: [
    'flexor_digitorum_profundus',
    'flexor_digitorum_superficialis_1',
    'flexor_digitorum_superficialis_2',
    'flexor_pollicis_longus',
    'abductor_pollicis_brevis',
    'flexor_pollicis_brevis',
    'flexor_pollicis_brevis_superficial',
    'opponens_pollicis',
    'adductor_pollicis_oblique',
    'adductor_pollicis_transverse',
    'lumbricals',
    'dorsal_interossei',
    'palmar_interossei',
    'abductor_digiti_minimi',
    'flexor_digiti_minimi_brevis',
    'opponens_digiti_minimi',
  ],
  thumb: [
    'abductor_pollicis_brevis',
    'flexor_pollicis_brevis',
    'flexor_pollicis_brevis_superficial',
    'opponens_pollicis',
    'adductor_pollicis_oblique',
    'adductor_pollicis_transverse',
    'abductor_pollicis_longus',
    'extensor_pollicis_brevis',
    'extensor_pollicis_longus',
    'flexor_pollicis_longus',
  ],
  shoulder_stab: [
    'supraspinatus',
    'infraspinatus',
    'teres_minor',
    'subscapularis',
    'teres_major',
    'coracobrachialis',
    'serratus_anterior',
    'trapezius_ascending',
    'trapezius_transverse',
    'trapezius_descending',
    'levator_scapulae',
  ],
  core_anchor: [],
};

/** Ключи, которых нет в мышечном ассете (корпус/широчайшие) — честная пометка в UI. */
export const ARM_MUSCLES_OUTSIDE_MESH_ASSET: readonly string[] = ['back_pressure', 'core_anchor'];

/** Имя меша в GLB: `<base>_r` / `<base>_l`. */
export function armMuscleMeshName(base: string, side: ArmMuscleSide): string {
  return `${base}_${side}`;
}

/** Разбор имени меша GLB на базу и сторону (только известные мышцы/кости ассета). */
export function parseArmMuscleMeshName(
  meshName: string,
): { base: string; side: ArmMuscleSide; group: 'muscle' | 'bone' } | null {
  const m = /^(.+)_([rl])$/.exec(meshName || '');
  if (!m) return null;
  const base = m[1];
  const side = m[2] as ArmMuscleSide;
  if (Object.prototype.hasOwnProperty.call(ARM_MUSCLE_MESH_LABELS, base)) return { base, side, group: 'muscle' };
  if (Object.prototype.hasOwnProperty.call(ARM_MUSCLE_MESH_BONES, base)) return { base, side, group: 'bone' };
  return null;
}

/** RU/EN подпись мышцы или кости по каноническому имени (без стороны). */
export function armMuscleMeshLabel(base: string, locale: ArmMuscleLocale = 'ru'): string {
  const own = Object.prototype.hasOwnProperty.call(ARM_MUSCLE_MESH_LABELS, base)
    ? ARM_MUSCLE_MESH_LABELS[base]
    : Object.prototype.hasOwnProperty.call(ARM_MUSCLE_MESH_BONES, base)
      ? ARM_MUSCLE_MESH_BONES[base]
      : undefined;
  if (!own) return base;
  return locale === 'en' ? own.en : own.ru;
}

/** Меши ARM-ключа для выбранной стороны (с суффиксом стороны, без дублей, стабильный порядок). */
export function armKeyMuscleMeshNames(armKey: string, side: ArmMuscleSide): string[] {
  const bases = Object.prototype.hasOwnProperty.call(ARM_KEY_TO_MUSCLE_MESHES, armKey)
    ? ARM_KEY_TO_MUSCLE_MESHES[armKey]
    : [];
  const out: string[] = [];
  for (const b of bases) {
    const name = armMuscleMeshName(b, side);
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

export interface ArmTechniqueMuscleMeshes {
  /** Меши к подсветке (с суффиксом стороны). */
  meshNames: string[];
  /** ARM-ключи техники, для которых есть меши. */
  mappedArmKeys: string[];
  /** ARM-ключи техники вне мышечного ассета (back_pressure / core_anchor) — только пометка. */
  unmappedArmKeys: string[];
}

/** Какие индивидуальные мышцы подсвечивает техника hook/toproll/press для выбранной стороны. */
export function armTechniqueMuscleMeshes(
  techniqueId: ArmWrestlingTechniqueId | string,
  side: ArmMuscleSide,
): ArmTechniqueMuscleMeshes {
  const tech = ARM_WRESTLING_TECHNIQUES.find((t) => t.id === techniqueId);
  const muscles = tech ? tech.muscles : [];
  const meshNames: string[] = [];
  const mappedArmKeys: string[] = [];
  const unmappedArmKeys: string[] = [];
  for (const key of muscles) {
    const names = armKeyMuscleMeshNames(key, side);
    if (names.length === 0) {
      if (!unmappedArmKeys.includes(key)) unmappedArmKeys.push(key);
      continue;
    }
    if (!mappedArmKeys.includes(key)) mappedArmKeys.push(key);
    for (const n of names) if (!meshNames.includes(n)) meshNames.push(n);
  }
  return { meshNames, mappedArmKeys, unmappedArmKeys };
}

/** Все меши мышц и костей выбранной стороны, которые нужно показать в сцене (стабильный порядок). */
export function armMuscleVisibleMeshNames(side: ArmMuscleSide): string[] {
  const out: string[] = [];
  for (const base of Object.keys(ARM_MUSCLE_MESH_LABELS)) out.push(armMuscleMeshName(base, side));
  for (const base of Object.keys(ARM_MUSCLE_MESH_BONES)) out.push(armMuscleMeshName(base, side));
  return out;
}

/** Подписи индивидуальных мышц для списка подсвеченных (по мешам, в порядке техники). */
export function armTechniqueMuscleLabels(
  techniqueId: ArmWrestlingTechniqueId | string,
  side: ArmMuscleSide,
  locale: ArmMuscleLocale = 'ru',
): string[] {
  const { meshNames } = armTechniqueMuscleMeshes(techniqueId, side);
  const out: string[] = [];
  for (const name of meshNames) {
    const parsed = parseArmMuscleMeshName(name);
    const label = parsed ? armMuscleMeshLabel(parsed.base, locale) : name;
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

export const ARM_MUSCLE_BADGE_RU = '3D-мышцы руки (детально, локальный ассет)';
export const ARM_MUSCLE_BADGE_EN = 'Arm muscles 3D (detailed, local asset)';
export const ARM_MUSCLE_HINT_RU = 'Клик по мышце — подпись · перетаскивание — орбита · колесо — масштаб';
export const ARM_MUSCLE_HINT_EN = 'Click a muscle for its label · drag to orbit · wheel to zoom';
export const ARM_MUSCLE_FALLBACK_RU =
  'Детальная 3D-модель мышц руки недоступна: {reason}. Сцена отключена; список мышц и групп остаётся ниже — модель не подменяется примитивами.';
export const ARM_MUSCLE_FALLBACK_EN =
  'Detailed arm muscle 3D model is unavailable: {reason}. The scene is off; the muscle and group lists stay below — the model is not replaced with primitives.';
export const ARM_MUSCLE_GRANULARITY_RU =
  'Детальный режим: отдельные мышцы плеча, предплечья, кисти и плечевого пояса (бицепс — обе головки, брахиалис, плечелучевая, пронаторы, супинатор, сгибатели/разгибатели, тенар/гипотенар). Широчайшие и мышцы корпуса в этот ассет не входят — для них остаётся текстовая пометка; справочная анатомия, не диагноз.';
export const ARM_MUSCLE_GRANULARITY_EN =
  'Detailed mode: individual muscles of the upper arm, forearm, hand and shoulder girdle (both biceps heads, brachialis, brachioradialis, pronators, supinator, flexors/extensors, thenar/hypothenar). Latissimus and trunk muscles are not part of this asset — they stay as a text note; reference anatomy, not a diagnosis.';
export const ARM_MUSCLE_OUTSIDE_NOTE_RU =
  'Вне мышечного ассета (корпус): подсветка только текстом — в 3D-руке эти мышцы не показаны.';
export const ARM_MUSCLE_OUTSIDE_NOTE_EN =
  'Outside the muscle asset (trunk): highlighted as text only — these muscles are not shown in the arm 3D scene.';
