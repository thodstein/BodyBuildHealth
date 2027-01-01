/**
 * diagnostic-studio-model.ts — чистая модель «Студии диагностики».
 *
 * Один вход в шесть существующих диагностических хабов. Модель не тянет React,
 * движки и localStorage на этапе импорта: только типы, метаданные маршрута
 * «диагностика → причина → коррекция → упражнения → техника → динамика» и
 * безопасные функции чтения/записи последнего раздела.
 *
 * Важно: контент направлений не дублируется. Каждый пункт `stageTab` ведёт в
 * реальную внутреннюю вкладку существующего хаба, а `notes` описывают то, что
 * там уже есть, без обещаний будущих функций.
 */

import type { IconName } from '../../kit/Icon';

export type DiagDirectionId = 'bb' | 'movement' | 'wl' | 'strongman' | 'arm' | 'armlift';
export type DiagStudioTab = 'overview' | 'cases' | DiagDirectionId;
export type DiagStageId = 'diagnose' | 'cause' | 'correct' | 'exercise' | 'technique' | 'retest';

export interface DiagStageDef {
  id: DiagStageId;
  num: string;
  /** Иконка v2 (`Icon` из `src/ui/kit/Icon`) — эмодзи из модели убраны. */
  iconName: IconName;
  label: string;
  short: string;
}

export interface DiagDirectionTab {
  id: string;
  label: string;
}

export interface DiagDirectionMeta {
  id: DiagDirectionId;
  iconName: IconName;
  /** Короткая подпись для верхней ленты подвкладок. */
  tabLabel: string;
  /** Заголовок выбранного направления в шапке студии. */
  title: string;
  /** Короткое описание для карточки на маршруте. */
  short: string;
  subtitle: string;
  /** Внутренние вкладки существующего хаба (для честного счётчика модулей). */
  tabs: DiagDirectionTab[];
  /** Куда ведёт этап маршрута внутри хаба; пусто — хаб одностраничный (Мастер движения). */
  stageTab: Partial<Record<DiagStageId, string>>;
  /** Что уже есть в хабе на этом этапе (формулировки по фактическому коду). */
  notes: Record<DiagStageId, string>;
}

export const DIAG_STAGES: readonly DiagStageDef[] = [
  {
    id: 'diagnose',
    num: '01',
    iconName: 'search',
    label: 'Диагностика',
    short: 'Скрининг, тесты, замеры, видео и дневник — только факты.',
  },
  {
    id: 'cause',
    num: '02',
    iconName: 'flask',
    label: 'Причина',
    short: 'Слабое звено и механизм, а не ярлык «всё плохо».',
  },
  {
    id: 'correct',
    num: '03',
    iconName: 'target',
    label: 'Коррекция',
    short: 'Приоритет, доза, недели и куда встроить в план.',
  },
  {
    id: 'exercise',
    num: '04',
    iconName: 'dumbbell',
    label: 'Упражнения',
    short: 'Конкретные коррекционные упражнения, замены и протоколы.',
  },
  {
    id: 'technique',
    num: '05',
    iconName: 'camera',
    label: 'Техника',
    short: 'Ошибка → подсказка → изменение движения и повторная проверка.',
  },
  {
    id: 'retest',
    num: '06',
    iconName: 'refresh',
    label: 'Динамика',
    short: 'Повторный тест и сравнение «до / после», а не разовый вердикт.',
  },
] as const;

export const DIAG_STUDIO_TABS: ReadonlyArray<{
  id: DiagStudioTab;
  iconName: IconName;
  label: string;
}> = [
  { id: 'overview', iconName: 'home', label: 'Маршрут' },
  { id: 'cases', iconName: 'file', label: 'Кейсы' },
  { id: 'bb', iconName: 'dumbbell', label: 'ББ' },
  { id: 'movement', iconName: 'activity', label: 'ПЛ · Движение' },
  { id: 'wl', iconName: 'kettlebell', label: 'ТА' },
  { id: 'strongman', iconName: 'zap', label: 'Стронг' },
  { id: 'arm', iconName: 'target', label: 'Арм' },
  { id: 'armlift', iconName: 'award', label: 'Армлифтинг' },
] as const;

export const DIAG_DIRECTIONS: readonly DiagDirectionMeta[] = [
  {
    id: 'bb',
    iconName: 'dumbbell',
    tabLabel: 'ББ',
    title: 'Бодибилдинг',
    short: 'Движения, слабые зоны, пропорции и стимул',
    subtitle:
      'Скрининг, слабые зоны, разбор упражнения, стимул-карта, пропорции и объём · перенос коррекций в ББ-план.',
    tabs: [
      { id: 'weak', label: 'Слабые' },
      { id: 'screening', label: 'Скрининг' },
      { id: 'exercise', label: 'Разбор' },
      { id: 'stimulus', label: 'Стимул-карта' },
      { id: 'symmetry', label: 'Пропорции' },
      { id: 'volume', label: 'Объём · Recovery' },
    ],
    stageTab: {
      diagnose: 'screening',
      cause: 'weak',
      correct: 'weak',
      exercise: 'exercise',
      technique: 'exercise',
      retest: 'screening',
    },
    notes: {
      diagnose: 'OHS-скрининг, односторонние тесты, замеры и дневник',
      cause: 'слабые зоны, драйвер ограничения и разбор причины',
      correct: 'топ-3 коррекций, доза и вставка в ББ-план',
      exercise: 'разбор упражнения, замены, SFR, LVP и рабочий коридор',
      technique: 'PROF-техника, темп, амплитуда, углы и рисунок движения',
      retest: 'история балла, замеров и повторный скрининг',
    },
  },
  {
    id: 'movement',
    iconName: 'activity',
    tabLabel: 'ПЛ · Движение',
    title: 'ПЛ · Диагностика движения',
    short: '12 движений: фазы, углы, траектория, VBT',
    subtitle:
      'Мастер движения: выбери лифт, отметь фазу и ограничители — получи углы, траекторию, скорость и точечные коррекции.',
    tabs: [{ id: 'workspace', label: 'Мастер движения' }],
    stageTab: {},
    notes: {
      diagnose: '12 движений: фаза, углы, траектория штанги, VBT и видео',
      cause: 'слабая фаза, ограничители и геометрия техники',
      correct: 'коррекции по фазе и перенос выбранного в план',
      exercise: 'упражнения-лимитеры и протоколы под слабую фазу',
      technique: 'геометрия техники, траектория и разбор по фазам',
      retest: 'история, тренд и сравнение подходов',
    },
  },
  {
    id: 'wl',
    iconName: 'kettlebell',
    tabLabel: 'ТА',
    title: 'Тяжёлая атлетика',
    short: 'Рывок, взятие, толчок, база, VBT/FvR и видео',
    subtitle:
      'Фазы рывка, взятия и толчка, база, VBT/FvR, видео, мобильность и коррекция с переносом в ТА-конструктор.',
    tabs: [
      { id: 'snatch', label: 'Рывок' },
      { id: 'clean', label: 'Взятие' },
      { id: 'jerk', label: 'Толчок' },
      { id: 'aux', label: 'База' },
      { id: 'vbt', label: 'VBT/FvR' },
      { id: 'video', label: 'Видео' },
      { id: 'mobility', label: 'Мобильность' },
      { id: 'correction', label: 'Коррекция' },
    ],
    stageTab: {
      diagnose: 'snatch',
      cause: 'correction',
      correct: 'correction',
      exercise: 'correction',
      technique: 'video',
      retest: 'vbt',
    },
    notes: {
      diagnose: 'рывок, взятие, толчок, база, OHS, VBT и видео',
      cause: 'фаза → причина → уверенность',
      correct: 'топ-3 коррекции, доза и спец-блок',
      exercise: 'коррекционные упражнения, комплексы и праймеры',
      technique: 'траектория, углы, мобильность и темп',
      retest: 'VBT-тренд, история фаз и OHS',
    },
  },
  {
    id: 'strongman',
    iconName: 'zap',
    tabLabel: 'Стронг',
    title: 'Стронгмен',
    short: 'Жим, переноски, загрузки, хват, мобильность',
    subtitle: 'Жим, переноски, загрузки, хват/кор, мобильность, видео и коррекция с переносом в Стронг-конструктор.',
    tabs: [
      { id: 'press', label: 'Жим' },
      { id: 'carry', label: 'Переноски' },
      { id: 'load', label: 'Загрузки' },
      { id: 'grip', label: 'Хват/Кор' },
      { id: 'mobility', label: 'Мобильность' },
      { id: 'video', label: 'Видео' },
      { id: 'correction', label: 'Коррекция' },
    ],
    stageTab: {
      diagnose: 'press',
      cause: 'correction',
      correct: 'correction',
      exercise: 'correction',
      technique: 'video',
      retest: 'mobility',
    },
    notes: {
      diagnose: 'жим, переноски, загрузки, хват/кор и OHS',
      cause: 'слабая фаза → причина и уверенность',
      correct: 'топ-3, доза и спец-блок',
      exercise: 'коррекционные упражнения и сессии',
      technique: 'качание, траектория, углы и темп',
      retest: 'OHS-тренд, история и контроль прогресса',
    },
  },
  {
    id: 'arm',
    iconName: 'target',
    tabLabel: 'Арм',
    title: 'Армрестлинг',
    short: 'Хват, кисть/ротация, давление, сила, восстановление',
    subtitle:
      'Хват, сила, кисть/ротация, давление, сухожилие/восстановление и коррекция с переносом в Арм-конструктор.',
    tabs: [
      { id: 'grip', label: 'Хват' },
      { id: 'strength', label: 'Сила' },
      { id: 'wrist', label: 'Кисть/Ротация' },
      { id: 'pressure', label: 'Давление' },
      { id: 'recovery', label: 'Сухожилие/Восстановление' },
      { id: 'correction', label: 'Коррекция' },
    ],
    stageTab: {
      diagnose: 'grip',
      cause: 'correction',
      correct: 'correction',
      exercise: 'correction',
      technique: 'wrist',
      retest: 'strength',
    },
    notes: {
      diagnose: 'хват, кисть/ротация, давление, сила и восстановление',
      cause: 'мёртвая точка → причина',
      correct: 'топ-3, доза и спец-блок',
      exercise: 'коррекционные упражнения и дозировка',
      technique: 'углы РУ/РА/РН, кисть и техника стола',
      retest: 'история силы, F/t и асимметрии',
    },
  },
  {
    id: 'armlift',
    iconName: 'award',
    tabLabel: 'Армлифтинг',
    title: 'Армлифтинг',
    short: 'Снаряды, слабейшее звено, причина, коррекция',
    subtitle: 'Замеры снарядов, диагностика слабейшего звена, причина, коррекция и перенос в Арм-конструктор.',
    tabs: [
      { id: 'pomost', label: 'Замеры' },
      { id: 'diag', label: 'Диагностика' },
      { id: 'corr', label: 'Коррекция' },
    ],
    stageTab: {
      diagnose: 'pomost',
      cause: 'diag',
      correct: 'corr',
      exercise: 'corr',
      technique: 'diag',
      retest: 'diag',
    },
    notes: {
      diagnose: 'RT, Axle, Pinch, CoC, Hub, Excalibur — замеры снарядов',
      cause: 'слабейшее звено → причина и уверенность',
      correct: 'коррекции, доза и спец-блок',
      exercise: 'упражнения под слабое звено и порядок в сессии',
      technique: 'точка срыва, фолы, тесты и подсказки',
      retest: 'история диагнозов, дельта и полнота',
    },
  },
] as const;

export const DIAG_DIRECTIONS_BY_ID: Record<DiagDirectionId, DiagDirectionMeta> = Object.fromEntries(
  DIAG_DIRECTIONS.map((d) => [d.id, d]),
) as Record<DiagDirectionId, DiagDirectionMeta>;

export const DIAG_STUDIO_LAST_KEY = 'he_diag_studio_last_v1';

const STUDIO_TAB_IDS = new Set<string>(DIAG_STUDIO_TABS.map((t) => t.id));

export function isDiagStudioTab(value: unknown): value is DiagStudioTab {
  return typeof value === 'string' && STUDIO_TAB_IDS.has(value);
}

/**
 * Обратная совместимость deep-link: старые вкладки тренировочного блока ведут
 * в тот же хаб, но открывают студию сразу на нужном направлении.
 */
export function studioModeFromLegacyTab(tab: string | null | undefined): DiagDirectionId | null {
  switch (String(tab ?? '')) {
    case 'bb_diagnostics':
    case 'bb_diagnostics_hub':
      return 'bb';
    case 'diagnostics':
    case 'diagnostics_hub':
      return 'movement';
    case 'wl_diagnostics':
    case 'wl_diagnostics_hub':
      return 'wl';
    case 'strongman_diagnostics':
    case 'strongman_diagnostics_hub':
      return 'strongman';
    case 'arm_diagnostics':
    case 'arm_diagnostics_hub':
      return 'arm';
    case 'arm_lifting_diagnostics':
      return 'armlift';
    default:
      return null;
  }
}

export function studioTabLabel(tab: DiagStudioTab): string {
  const def = DIAG_STUDIO_TABS.find((t) => t.id === tab);
  return def ? def.label : 'Маршрут';
}

export function stageTabFor(directionId: DiagDirectionId, stage: DiagStageId | null | undefined): string | undefined {
  if (!stage) return undefined;
  const meta = DIAG_DIRECTIONS_BY_ID[directionId];
  const tab = meta?.stageTab?.[stage];
  if (!tab) return undefined;
  return meta.tabs.some((t) => t.id === tab) ? tab : undefined;
}

export function stageTabLabelFor(
  directionId: DiagDirectionId,
  stage: DiagStageId | null | undefined,
): string | undefined {
  const tab = stageTabFor(directionId, stage);
  if (!tab) return undefined;
  return DIAG_DIRECTIONS_BY_ID[directionId]?.tabs.find((t) => t.id === tab)?.label;
}

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

/** Последний открытый раздел студии; повреждённое/чужое значение → null. */
export function readLastStudioMode(storage?: ReadableStorage): DiagStudioTab | null {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!store) return null;
    const raw = store.getItem(DIAG_STUDIO_LAST_KEY);
    if (!raw || !isDiagStudioTab(raw)) return null;
    return raw;
  } catch {
    return null;
  }
}

export function saveLastStudioMode(mode: DiagStudioTab, storage?: WritableStorage): void {
  if (!isDiagStudioTab(mode)) return;
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    store?.setItem(DIAG_STUDIO_LAST_KEY, mode);
  } catch {
    /* приватный режим/переполнение: навигация продолжает работать без памяти раздела */
  }
}
