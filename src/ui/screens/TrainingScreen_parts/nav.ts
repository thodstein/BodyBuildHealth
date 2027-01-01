/** nav.ts — единая 5-зонная навигация тренировочного блока.
 * Заменяет хаос из 3 групп x ~25 вкладок + SRCBBScreen + TrainingToolkitScreen.
 * Каждый инструмент (вкладка) принадлежит ровно одной зоне — дублей нет.
 */
import type { TrainingTab } from './shared';
import type { NativeIconName } from '../../native/NativeIcons';
import { makeAlpha } from '../../native/accent';
import { allStudioLegacyTabs, studioZoneTabs } from './training-studios';

export type TrainingZone = 'planner' | 'training' | 'diary' | 'calculators' | 'library';

/** Бренд-акцент зоны планировщика: в APK за темой, в TG/web — минт. */
export const TRAIN_ACCENT_VAR = 'var(--train-accent, #00e68a)';
export const TRAIN_ACCENT_RGB = 'var(--train-accent-rgb, 0,230,138)';
/** Единая реализация — native/accent.makeAlpha (сигнатура и выхлоп те же).
 * Лениво: прямой вызов на топ-левеле ронял прод-билд (TDZ — makeAlpha живёт
 * в main-чанке; порядок evaluation чанков не гарантирован). */
let trainAlphaCache: ((c: string, hexAlpha: string) => string) | null = null;
export const trainAlpha = (c: string, hexAlpha: string): string => {
  if (!trainAlphaCache) trainAlphaCache = makeAlpha(TRAIN_ACCENT_VAR, TRAIN_ACCENT_RGB);
  return trainAlphaCache(c, hexAlpha);
};

export interface ZoneCategory {
  label: string;
  icon: NativeIconName;
  tabs: TrainingTab[];
}

export interface ZoneDef {
  title: string;
  icon: NativeIconName;
  color: string;
  subtitle: string;
  /** Вкладки, которые рендерятся в этой зоне. У зоны 'planner' нет вкладок —
   *  она использует сегментированный переключатель (ПЛ-авто / ББ-авто / Ручной сбор). */
  tabs: TrainingTab[];
  /** Опциональная группировка вкладок по категориям (для аккуратного поднава). */
  categories?: ZoneCategory[];
}

export const ZONES: Record<TrainingZone, ZoneDef> = {
  planner: {
    title: 'Планировщик',
    icon: 'layers',
    color: TRAIN_ACCENT_VAR,
    subtitle: 'ПЛ-авто / ББ-авто / Арм / Стронг+ТА / Единоборства — построение плана',
    tabs: [],
  },
  training: {
    title: 'Тренировка',
    icon: 'play',
    color: '#22c55e',
    subtitle: 'Проведение тренировки, таймеры отдыха, учёт подходов',
    tabs: ['runtime', 'timers'],
  },
  diary: {
    title: 'Дневник',
    icon: 'notebook',
    color: '#a855f7',
    subtitle: 'Дневник тренировок: сегодня, история, итоги, прогресс и данные',
    tabs: ['diary', 'history', 'progress', 'analytics_lite', 'rituals', 'tools'],
    // Навигация дневника живёт внутри TrainingDiaryHub (5 разделов + «Ещё»):
    // вторая лента категорий зоны над хабом дублировала меню и съедала первый экран.
  },
  calculators: {
    title: 'Интеллект тренировки',
    icon: 'zap',
    color: '#3b82f6',
    // 7 студий: 2 frozen (диагностика/биомеханика) + 5 новых (реестр training-studios.ts).
    // Единственный реестр студий — дашборд; вторая лента категорий здесь не нужна.
    subtitle: '7 студий: диагностика → биомеханика → нагрузка → упражнение → суставы → восстановление → здоровье',
    tabs: studioZoneTabs(),
  },
  library: {
    title: 'Библиотека',
    icon: 'bookOpen',
    color: '#f59e0b',
    subtitle: 'Каталог процессов: циклы, программы, методики, упражнения + мои',
    tabs: ['library', 'programs', 'mytraining', 'methods', 'exercises'],
    categories: [
      { label: 'Процессы', icon: 'grid', tabs: ['library', 'programs', 'mytraining'] },
      { label: 'Знания и методики', icon: 'cpu', tabs: ['methods', 'exercises'] },
    ],
  },
};

/** Режимы зоны 'planner' — сегментированный переключатель.
 *  PL-авто и BB-авто — авто-планировщики.
 *  Manual ("Ручной конструктор") — пустая UserProgram, которую пользователь сам
 *  редактирует (program-store.ts).
 *  Cardio ("Кардио-конструктор") — отдельный CardioCycle (cardio.engine).
 *  Strength ("Стронг+ТА") и Combat ("Единоборства") — изолированные силовые конструкторы,
 *  только заловая часть, внезальная нагрузка — декларация OutsideLoad. */
export type PlannerMode = 'pl' | 'bb' | 'manual' | 'cardio' | 'strength' | 'combat' | 'arm';
export const PLANNER_MODES: { id: PlannerMode; label: string; icon: NativeIconName; hint: string }[] = [
  { id: 'pl', label: 'ПЛ-авто', icon: 'award', hint: 'Пауэрлифтинг: LMS-циклы, ПМ-прогрессия, пик-протоколы' },
  {
    id: 'bb',
    label: 'ББ-авто',
    icon: 'dumbbell',
    hint: 'Бодибилдинг: сплиты, объём по группам, PED-адаптация, прогрессия',
  },
  { id: 'manual', label: 'Ручной', icon: 'plus', hint: 'Своя программа: создать с нуля, загрузить для правки' },
  { id: 'cardio', label: 'Кардио', icon: 'activity', hint: 'Кардио-цикл: Zone 2/HIIT, фазы, taper' },
  {
    id: 'strength',
    label: 'Стронг+ТА',
    icon: 'target',
    hint: 'Тяжёлая атлетика / Стронг: рывок, толчок, лог, камни, outside-load',
  },
  {
    id: 'combat',
    label: 'Единоборства',
    icon: 'shield',
    hint: 'Бокс/ММА/Борьба: шея, хват, ротация, внезальная 4-5×/нед',
  },
  { id: 'arm', label: 'Арм', icon: 'move', hint: 'Армрестлинг / Армлифтинг: стол + хваты, РУ/РА, сухожильный лимит' },
];

/** Порядок вывода зон на hero-экране. */
export const ZONE_ORDER: TrainingZone[] = ['planner', 'training', 'diary', 'calculators', 'library'];

/** Карта: какая вкладка в какой зоне живёт (для внешней навигации по имени вкладки). */
const TAB_TO_ZONE: Partial<Record<TrainingTab, TrainingZone>> = {};
for (const z of ZONE_ORDER) for (const t of ZONES[z].tabs) TAB_TO_ZONE[t] = z;
// алиасы дневника (старые подвкладки → новые 6)
(TAB_TO_ZONE as Record<string, TrainingZone>)['analytics'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['calendar'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['checkin'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['mmc_tracking'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['mindset'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['mobility'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['warmup'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['cooldown'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['reports'] = 'diary';
(TAB_TO_ZONE as Record<string, TrainingZone>)['import_data'] = 'diary';
// mytraining живёт в зоне «Библиотека» (ZONES.library.tabs): это раздел библиотеки
// «Мои тренировки». Раньше алиас уводил вкладку в дневник, а guard TrainingScreen
// сбрасывал её на «Сегодня» — клик из Библиотеки открывал дневник.
(TAB_TO_ZONE as Record<string, TrainingZone>)['history'] = 'diary';
// Единый источник алиасов зоны «Интеллект тренировки» — training-studios.ts:
// все легаси-вкладки/нутритивные алиасы + 4 новых студийных id резолвятся
// в 'calculators' (включая ранее потерянный calc_vbt и load_safety/pri_reppat/
// tools_hub/rir_forecast_hub — см. мастер-план §4.2).
for (const t of allStudioLegacyTabs()) {
  (TAB_TO_ZONE as Record<string, TrainingZone>)[t] = 'calculators';
}

export function zoneForTab(tab: TrainingTab): TrainingZone {
  return TAB_TO_ZONE[tab] ?? 'planner';
}
