/**
 * exercise-lab-core.ts — Pure domain constants & scoring helpers extracted from
 * ExerciseLabShared.tsx so engine modules do not import from UI screens.
 */
import { getExerciseBio } from '../../data/exercise-biomechanics-db';
import { getMappedIds } from '../../data/exercise-id-mapping';
import { classifyMovement, estimateDifficulty, getJointStress } from '../movement-engines';
import type { Exercise } from '../../core/types';

export const SUBREGION_DEFS: Record<string, { id: string; name: string; keywords: string[]; description: string }[]> = {
  chest: [
    {
      id: 'chest_upper',
      name: 'Верхняя часть груди',
      keywords: ['верх', 'верхняя', 'upper'],
      description: 'Клавикулярная порция большой грудной. Жимы на наклонной скамье (30°), сведения снизу.',
    },
    {
      id: 'chest_mid',
      name: 'Центр / середина груди',
      keywords: ['центр', 'средн', 'середин', 'большая грудная'],
      description: 'Стернальная порция. Жим лёжа, сведения в кроссовере, баттерфляй.',
    },
    {
      id: 'chest_lower',
      name: 'Нижняя часть груди',
      keywords: ['низ', 'нижн', 'lower', 'decline'],
      description: 'Абдоминальная порция. Брусья грудным стилем, жим с отрицательным уклоном.',
    },
    {
      id: 'chest_inner',
      name: 'Внутренняя / внешняя часть',
      keywords: ['внутрен', 'внешн', 'inner', 'outer'],
      description: 'Сведение рук, кроссовер — акцент на внутренний край. Жимы с широким хватом — внешний.',
    },
    {
      id: 'chest_stretch',
      name: 'Растяжение / изоляция',
      keywords: ['растяж', 'stretch', 'изол'],
      description: 'Разводка гантелей, кроссовер — фокус на растяжение фасции и пиковое сокращение.',
    },
    {
      id: 'chest_other',
      name: 'Взрывная сила / комби',
      keywords: ['взрыв', 'explosive', 'трицепс', 'плечи', 'кор', 'стабил'],
      description: 'Жимы с акцентом на взрывную силу, комбинированные движения грудь+трицепс+плечи.',
    },
  ],
  back: [
    {
      id: 'back_lats',
      name: 'Широчайшие мышцы',
      keywords: ['широчайш', 'lats', 'lat'],
      description: 'Тяги вертикальные и горизонтальные с локтями вдоль тела. Придают V-образную форму спины.',
    },
    {
      id: 'back_mid',
      name: 'Центр спины / ромбовидные',
      keywords: ['центр спин', 'ромбовид', 'mid back', 'rhomboid'],
      description: 'Тяги с локтями в стороны, сведение лопаток. Т-гриф, тяга блока к животу.',
    },
    {
      id: 'back_traps',
      name: 'Трапециевидные мышцы',
      keywords: ['трапец', 'trap'],
      description: 'Шраги, становая тяга (верхняя фаза), тяга к подбородку. Верхняя/средняя порция.',
    },
    {
      id: 'back_erectors',
      name: 'Разгибатели позвоночника',
      keywords: ['разгибател', 'erector', 'позвоночник', 'поясниц'],
      description: 'Становая тяга, гиперэкстензия, гудморнинг. Задняя цепь, защита позвоночника.',
    },
    {
      id: 'back_rear_delt',
      name: 'Задняя дельта / верх спины',
      keywords: ['задн', 'rear delt', 'верх спин'],
      description: 'Тяга к лицу, махи в наклоне. Задняя дельта + ромбовидные + низ трапеций.',
    },
    {
      id: 'back_other',
      name: 'Хват / шея / прочее',
      keywords: ['хват', 'ше', 'grip', 'neck', 'кор', 'плечи'],
      description: 'Упражнения на хват, мышцы шеи, комбинированные движения.',
    },
  ],
  legs: [
    {
      id: 'legs_quads',
      name: 'Квадрицепсы',
      keywords: ['квадрицепс', 'quad', 'прямая мышца'],
      description: 'Приседания, жим ногами, гакк-присед, разгибания ног. Передняя поверхность бедра.',
    },
    {
      id: 'legs_hams',
      name: 'Бицепс бедра / задняя поверхность',
      keywords: ['бицепс бедр', 'задн', 'hamstring', 'румын'],
      description: 'Румынская тяга, сгибания ног, гудморнинг. Задняя цепь бедра.',
    },
    {
      id: 'legs_glutes',
      name: 'Ягодичные мышцы',
      keywords: ['ягодиц', 'glute', 'hip thrust'],
      description: 'Ягодичный мост, выпады (широкий шаг), румынская тяга. Большая/средняя/малая ягодичные.',
    },
    {
      id: 'legs_calves',
      name: 'Икроножные / голень',
      keywords: ['икронож', 'камбаловид', 'calf', 'передн'],
      description: 'Подъёмы на носки стоя/сидя, жим носками. Гастрокнемиус + камбаловидная + передняя большеберцовая.',
    },
    {
      id: 'legs_adductors',
      name: 'Приводящие мышцы',
      keywords: ['приводящ', 'adductor'],
      description: 'Сумо-тяга, сведения ног, выпады в сторону. Внутренняя поверхность бедра.',
    },
    {
      id: 'legs_other',
      name: 'Взрывная сила / всё тело',
      keywords: ['взрыв', 'explosive', 'всё тело', 'мобильн', 'баланс', 'стабильн'],
      description: 'Взятия на грудь, рывок, толчок, прыжки — взрывная сила всего тела.',
    },
  ],
  shoulders: [
    {
      id: 'sh_front',
      name: 'Передняя дельта',
      keywords: ['передн', 'front', 'передняя'],
      description: 'Жимы над головой (армейский, гантелями), фронтальные подъёмы.',
    },
    {
      id: 'sh_side',
      name: 'Средняя дельта',
      keywords: ['средн', 'side', 'lateral'],
      description: 'Махи гантелями/в блоке в стороны, тяга к подбородку (до уровня сосков). Ширина плеч.',
    },
    {
      id: 'sh_rear',
      name: 'Задняя дельта',
      keywords: ['задн', 'rear', 'задняя дельт'],
      description: 'Махи в наклоне, тяга к лицу, обратные сведения в тренажёре.',
    },
    {
      id: 'sh_cuff',
      name: 'Ротаторная манжета',
      keywords: ['ротатор', 'cuff', 'rotator'],
      description: 'Внешняя/внутренняя ротация с резинкой/гантелью. Профилактика травм плеча.',
    },
    {
      id: 'sh_other',
      name: 'Мобильность / комби',
      keywords: ['мобильн', 'стабильн', 'кор', 'дельты'],
      description: 'Мобилизация плечевого пояса, комбинированные жимы дельты+ноги.',
    },
  ],
  arms: [
    {
      id: 'arms_biceps',
      name: 'Бицепс',
      keywords: ['бицепс', 'bicep', 'длинная головка', 'короткая головк', 'пик'],
      description: 'Подъёмы штанги/гантелей, молотки, сгибания на скамье Скотта. Длинная + короткая головки.',
    },
    {
      id: 'arms_triceps',
      name: 'Трицепс',
      keywords: ['трицепс', 'tricep'],
      description: 'Французский жим, разгибания в блоке, отжимания на брусьях трицепсовым стилем.',
    },
    {
      id: 'arms_brachialis',
      name: 'Брахиалис / брахирадиалис',
      keywords: ['брахиалис', 'брахирадиал', 'brachial', 'плечелуч'],
      description: 'Молотки нейтральным хватом, обратные подъёмы. Мышца под бицепсом — визуально толще рука.',
    },
    {
      id: 'arms_forearms',
      name: 'Предплечья / хват',
      keywords: ['предплеч', 'forearm', 'сгибател', 'разгибател', 'пронатор', 'хват', 'grip'],
      description: 'Сгибания/разгибания запястий, пронация/супинация, удержание. Сила и объём предплечий.',
    },
  ],
  core: [
    {
      id: 'core_rectus',
      name: 'Прямая мышца живота',
      keywords: ['прям', 'пресс', 'rectus', 'живот'],
      description: 'Скручивания, подъёмы ног, планка. Верхняя и нижняя порции прямой мышцы.',
    },
    {
      id: 'core_obliques',
      name: 'Косые мышцы живота',
      keywords: ['кос', 'oblique'],
      description: 'Боковые скручивания, повороты с блоком/грифом, «дровосек». Внутренние + наружные косые.',
    },
    {
      id: 'core_deep',
      name: 'Глубокие стабилизаторы',
      keywords: ['глубок', 'стабил', 'трансверс', 'deep', 'кор'],
      description: 'Поперечная мышца живота, мультифидус. Вакуум, «мёртвый жук», анти-ротация.',
    },
    {
      id: 'core_erectors',
      name: 'Разгибатели спины',
      keywords: ['разгибател', 'erector', 'спин'],
      description: 'Гиперэкстензия, «супермен», удержание корпуса. Защита и стабилизация позвоночника.',
    },
    {
      id: 'core_other',
      name: 'Мобильность / полный кор',
      keywords: ['мобильн', 'все', 'плечи', 'грудной отдел', 'mobility'],
      description: 'Мобилизация позвоночника, ротация грудного отдела, комплексные упражнения на кор.',
    },
  ],
};

export interface TechniqueScore {
  total: number;
  breakdown: { label: string; value: number; max: number }[];
  level: 'low' | 'medium' | 'high';
  label: string;
}

export function calcTechniqueScore(ex: Exercise): TechniqueScore {
  const map = getMappedIds(ex.id);
  const lookupId = map.bio || map.movement || ex.id;
  const bio = getExerciseBio(lookupId);
  const difficulty = estimateDifficulty(lookupId);
  const stress = getJointStress(map.joint || lookupId);
  const cls = classifyMovement(map.movement || lookupId);
  const jointScore = Object.values(stress).reduce((s: number, j: any) => {
    const vals = typeof j === 'object' ? (Object.values(j).filter((v: any) => typeof v === 'number') as number[]) : [];
    return s + vals.reduce((a: number, b: number) => a + b, 0);
  }, 0);
  const jointMax = Math.min(25, jointScore / 2);
  const complexityScore = cls.complexity === 'high' ? 25 : cls.complexity === 'medium' ? 15 : 8;
  const cnsScore = bio ? Math.min(25, bio.cnsDemand * 5) : Math.min(25, difficulty.cnsDemand * 5);
  const stabilityScore = bio ? Math.min(15, bio.difficulty * 3) : 8;
  const mobilityScore = bio ? Math.min(10, bio.difficulty * 2) : 5;
  const total = Math.min(100, Math.round(jointMax + complexityScore + cnsScore + stabilityScore + mobilityScore));
  return {
    total,
    breakdown: [
      { label: 'Суставная нагрузка', value: Math.round(jointMax), max: 25 },
      { label: 'Сложность движения', value: Math.round(complexityScore), max: 25 },
      { label: 'ЦНС-нагрузка', value: Math.round(cnsScore), max: 25 },
      { label: 'Стабильность', value: Math.round(stabilityScore), max: 15 },
      { label: 'Мобильность', value: Math.round(mobilityScore), max: 10 },
    ],
    level: total >= 60 ? 'high' : total >= 30 ? 'medium' : 'low',
    label: total >= 60 ? 'Сложное' : total >= 30 ? 'Среднее' : 'Простое',
  };
}
