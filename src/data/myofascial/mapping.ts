/**
 * mapping.ts — соответствие 16 областей боли (MyofascialPain.com) нашим системам:
 *  - 9 зон дневника `PAIN_ZONE_LIST` (дневник здоровья);
 *  - 8 суставов `JointId` (студия «Суставы», JointMasterCard);
 *  - RU/EN подписи и ключевые слова поиска.
 *
 * Чистые данные без React; используется движками `trigger-point-*` и UI раздела.
 * Маппинг областей на зоны/суставы задан вручную по смыслу (1-к-1/1-ко-многим)
 * и не является медицинской классификацией.
 */
import type { BodyPainRegionId } from './types';

export interface PainRegionMeta {
  id: BodyPainRegionId;
  labelEn: string;
  labelRu: string;
  /** Зоны дневника `PAIN_ZONE_LIST` (id). */
  zones: string[];
  /** Суставы `JointId`. */
  joints: string[];
  /** Ключевые слова для поиска по фразе (RU/EN). */
  keywords: string[];
}

export const BODY_PAIN_REGIONS: PainRegionMeta[] = [
  {
    id: 'head',
    labelEn: 'Head',
    labelRu: 'Голова / лицо',
    zones: [],
    joints: [],
    keywords: ['голова', 'висок', 'лицо', 'челюсть', 'глаз', 'затылок', 'лоб', 'head', 'temple', 'face', 'jaw'],
  },
  {
    id: 'neck',
    labelEn: 'Neck',
    labelRu: 'Шея',
    zones: ['neck'],
    joints: ['neck'],
    keywords: ['шея', 'затылок', 'жёсткая шея', 'поворот головы', 'neck', 'cervical'],
  },
  {
    id: 'shoulder',
    labelEn: 'Shoulder',
    labelRu: 'Плечо',
    zones: ['shoulders'],
    joints: ['shoulder'],
    keywords: ['плечо', 'лопатка', 'надостная', 'плечевой сустав', 'shoulder', 'scapula'],
  },
  {
    id: 'upper_arm',
    labelEn: 'Upper arm',
    labelRu: 'Плечо–предплечье (верх руки)',
    zones: [],
    joints: [],
    keywords: ['бицепс', 'трицепс', 'верх руки', 'плечо вниз', 'upper arm', 'biceps', 'triceps'],
  },
  {
    id: 'forearm',
    labelEn: 'Forearm',
    labelRu: 'Предплечье',
    zones: [],
    joints: [],
    keywords: ['предплечье', 'локоть', 'лучезапястный', 'forearm', 'elbow', 'wrist'],
  },
  {
    id: 'hand',
    labelEn: 'Hand',
    labelRu: 'Кисть',
    zones: [],
    joints: [],
    keywords: ['кисть', 'ладонь', 'пальцы', 'запястье', 'hand', 'palm', 'fingers'],
  },
  {
    id: 'chest',
    labelEn: 'Chest',
    labelRu: 'Грудь',
    zones: [],
    joints: [],
    keywords: ['грудь', 'грудная клетка', 'ключица', 'chest', 'pectoral'],
  },
  {
    id: 'upper_back',
    labelEn: 'Upper back',
    labelRu: 'Верх спины / лопатки',
    zones: ['upper_back'],
    joints: [],
    keywords: [
      'верх спины',
      'между лопаток',
      'между лопатками',
      'лопатки',
      'межлопаточная',
      'upper back',
      'between shoulder blades',
    ],
  },
  {
    id: 'mid_back',
    labelEn: 'Mid back',
    labelRu: 'Середина спины',
    zones: ['upper_back'],
    joints: ['spine'],
    keywords: ['середина спины', 'грудной отдел', 'mid back', 'thoracic'],
  },
  {
    id: 'lower_back',
    labelEn: 'Lower back',
    labelRu: 'Поясница',
    zones: ['lower_back'],
    joints: ['spine'],
    keywords: ['поясница', 'низ спины', 'крестец', 'lower back', 'lumbar'],
  },
  {
    id: 'abdomen',
    labelEn: 'Abdomen',
    labelRu: 'Живот',
    zones: [],
    joints: [],
    keywords: ['живот', 'пресс', 'косые', 'abdomen', 'core'],
  },
  {
    id: 'hip',
    labelEn: 'Hip',
    labelRu: 'Тазобедренный сустав',
    zones: ['hips'],
    joints: ['hip'],
    keywords: ['таз', 'тбс', 'ягодица', 'бедро сбоку', 'hip', 'glute'],
  },
  {
    id: 'thigh',
    labelEn: 'Thigh',
    labelRu: 'Бедро',
    zones: [],
    joints: [],
    keywords: ['бедро', 'квадрицепс', 'задняя поверхность бедра', 'thigh', 'quad', 'hamstring'],
  },
  {
    id: 'knee',
    labelEn: 'Knee',
    labelRu: 'Колено',
    zones: ['knees'],
    joints: ['knee'],
    keywords: ['колено', 'колени', 'подколенная', 'knee'],
  },
  {
    id: 'lower_leg',
    labelEn: 'Lower leg',
    labelRu: 'Голень',
    zones: [],
    joints: ['ankle'],
    keywords: ['голень', 'икра', 'икроножная', 'камбаловидная', 'lower leg', 'calf', 'shin'],
  },
  {
    id: 'foot',
    labelEn: 'Foot',
    labelRu: 'Стопа',
    zones: ['ankles'],
    joints: ['ankle'],
    keywords: ['стопа', 'подошва', 'пятка', 'голеностоп', 'foot', 'ankle', 'heel'],
  },
];

const REGION_BY_ID = new Map(BODY_PAIN_REGIONS.map((r) => [r.id, r]));

export const PAIN_REGION_IDS: BodyPainRegionId[] = BODY_PAIN_REGIONS.map((r) => r.id);

export function painRegionMeta(id: string): PainRegionMeta | undefined {
  return REGION_BY_ID.get(id as BodyPainRegionId);
}

export function painRegionLabelRu(id: string): string {
  return REGION_BY_ID.get(id as BodyPainRegionId)?.labelRu || id;
}

export function painRegionLabelEn(id: string): string {
  return REGION_BY_ID.get(id as BodyPainRegionId)?.labelEn || id;
}

export function painRegionLabel(id: string, locale: string): string {
  return locale === 'en' ? painRegionLabelEn(id) : painRegionLabelRu(id);
}

/** Группы областей упражнений сайта (8) → RU-подписи. */
export const EXERCISE_REGION_RU: Record<string, string> = {
  shoulder: 'Плечо',
  'lower-leg': 'Голень',
  hip: 'Тазобедренный сустав',
  knee: 'Колено',
  cervical: 'Шея',
  'elbow-hand': 'Локоть и кисть',
  'thoracic-core': 'Грудь и верх спины',
  'lumbar-pelvis': 'Поясница и таз',
};

/** Ключевые слова области (RU+EN) для поиска по фразе. */
export function painRegionKeywords(id: string): string[] {
  const r = REGION_BY_ID.get(id as BodyPainRegionId);
  return r ? [r.labelRu, r.labelEn, ...r.keywords] : [];
}

/** Есть ли область-источник у сустава (для ссылки «в дневник сустава»). */
export function regionsForJoint(jointId: string): BodyPainRegionId[] {
  return BODY_PAIN_REGIONS.filter((r) => r.joints.includes(jointId)).map((r) => r.id);
}

/** Зоны дневника здоровья, связанные с областью. */
export function zonesForRegion(id: string): string[] {
  return REGION_BY_ID.get(id as BodyPainRegionId)?.zones || [];
}
