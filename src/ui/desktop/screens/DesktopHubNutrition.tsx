/**
 * DesktopHubNutrition.tsx — landing-хаб раздела «Питание» Windows-оболочки
 * (Precision Glass Workspace).
 *
 * Сводка дня из локальных хранилищ (только чтение): дневник питания v2
 * (`nutrition_diary_v2`), вода (`he_water_log`) и цель плана
 * (`he_plan_kbju_targets`). Битое значение хранилища даёт честные нули, а
 * реальный сбой чтения (исключение) показывает `DesktopErrorState` с retry,
 * который перезапускает чтение (тик состояния). Заголовок — через
 * `DesktopPageHeader`, строки переключаются `useLocale()`/`pick()` (RU/EN).
 * В bento-сетке за широкой карточкой дневника идёт summary-панель «Сегодня».
 */
import React from 'react';
import type { Locale } from '../../../data/interactions-labels';
import { pick, useLocale } from '../../../data/interactions-labels';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { RU_ENTRIES, ruCount } from '../../../engines/ru-plural';
import { readDiaryV2 } from '../../screens/NutritionScreen_parts/diary-storage-v2';
import {
  PLAN_TARGETS_KEY,
  readPlanTargets,
} from '../../screens/NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { DesktopErrorState } from '../DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopPageHeader } from '../DesktopPageHeader';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

const WATER_LOG_KEY = 'he_water_log';
const NUT_OPEN_KEY = 'he:nut-open';

interface NutritionCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  titleEn: string;
  text: string;
  textEn: string;
  meta: string;
  metaEn: string;
  subTab: string;
  routeTitle: string;
  routeTitleEn: string;
  wide?: boolean;
  half?: boolean;
}

const NUTRITION_CARDS: readonly NutritionCardDef[] = [
  {
    id: 'diary',
    icon: 'journal',
    title: 'Дневник и аналитика',
    titleEn: 'Diary & analytics',
    text: 'Дневник питания: калории, БЖУ, вода и приёмы пищи по дням',
    textEn: 'Nutrition diary: calories, macros, water and meals by day',
    meta: 'Записи · КБЖУ · вода',
    metaEn: 'Entries · macros · water',
    subTab: 'diary',
    routeTitle: 'Дневник питания',
    routeTitleEn: 'Nutrition diary',
    wide: true,
  },
  {
    id: 'mealplan',
    icon: 'plan',
    title: 'Мой рацион',
    titleEn: 'My meal plan',
    text: 'Индивидуальный план питания: цели КБЖУ и меню на день',
    textEn: 'Personal meal plan: macro targets and daily menu',
    meta: 'План · цели · меню',
    metaEn: 'Plan · targets · menu',
    subTab: 'mealplan',
    routeTitle: 'Мой рацион',
    routeTitleEn: 'My meal plan',
  },
  {
    id: 'catalog',
    icon: 'meal',
    title: 'Кухня и каталог',
    titleEn: 'Kitchen & catalog',
    text: 'Каталог продуктов, рецепты, свои продукты и корзина',
    textEn: 'Food catalog, recipes, custom foods and basket',
    meta: 'Продукты · блюда · рецепты',
    metaEn: 'Foods · dishes · recipes',
    subTab: 'catalog',
    routeTitle: 'Кухня и каталог',
    routeTitleEn: 'Kitchen & catalog',
  },
  {
    id: 'reference',
    icon: 'articles',
    title: 'Знания и анализ',
    titleEn: 'Knowledge & analysis',
    text: 'Справочник, калькуляторы и разбор питания',
    textEn: 'Reference, calculators and nutrition review',
    meta: 'Справочник · калькуляторы',
    metaEn: 'Reference · calculators',
    subTab: 'reference',
    routeTitle: 'Знания и анализ',
    routeTitleEn: 'Knowledge & analysis',
  },
  {
    id: 'charts',
    icon: 'reports',
    title: 'Графики',
    titleEn: 'Charts',
    text: 'Графики калорий и белка по дням и неделям',
    textEn: 'Calorie and protein charts by day and week',
    meta: 'Динамика · цели · тренды',
    metaEn: 'Dynamics · targets · trends',
    subTab: 'charts',
    routeTitle: 'Графики',
    routeTitleEn: 'Charts',
    half: true,
  },
  {
    id: 'reports',
    icon: 'notes',
    title: 'Отчёты',
    titleEn: 'Reports',
    text: 'Отчёты за день, неделю и месяц: оценка, микронутриенты, архив',
    textEn: 'Daily, weekly and monthly reports: score, micronutrients, archive',
    meta: 'Период · оценка · архив',
    metaEn: 'Period · score · archive',
    subTab: 'reports',
    routeTitle: 'Отчёты',
    routeTitleEn: 'Reports',
    half: true,
  },
];

interface DiaryTotals {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  entries: number;
}

interface NutritionSnapshot {
  totals: DiaryTotals;
  waterMl: number;
  targetKcal: number | null;
}

const EMPTY_TOTALS: DiaryTotals = { kcal: 0, protein: 0, fat: 0, carbs: 0, entries: 0 };
const EMPTY_NUTRITION_SNAPSHOT: NutritionSnapshot = {
  totals: { ...EMPTY_TOTALS },
  waterMl: 0,
  targetKcal: null,
};

/** Конечное неотрицательное число; мусор/NaN/минус → 0. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Английский счёт: «1 entry» / «3 entries» (для RU — `ruCount`). */
function enCount(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Локаль для дат: ru-RU по умолчанию, en-US для английского. */
function localeTag(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'ru-RU';
}

/** Сумма КБЖУ и числа записей за сегодня из дневника питания v2; ошибки чтения пробрасывает. */
function readDiaryTotals(today: string): DiaryTotals {
  if (!today) return { ...EMPTY_TOTALS };
  const data = readDiaryV2();
  const day = data && typeof data === 'object' ? data[today] : undefined;
  const meals = day && day.meals && typeof day.meals === 'object' ? day.meals : null;
  if (!meals) return { ...EMPTY_TOTALS };

  let kcal = 0;
  let protein = 0;
  let fat = 0;
  let carbs = 0;
  let entries = 0;
  for (const items of Object.values(meals)) {
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      entries += 1;
      kcal += num(item.kcal);
      protein += num(item.p);
      fat += num(item.f);
      carbs += num(item.c);
    }
  }
  return {
    kcal: Math.round(kcal),
    protein: Math.round(protein),
    fat: Math.round(fat),
    carbs: Math.round(carbs),
    entries,
  };
}

/** Вода за сегодня из `he_water_log` (массив `{date, amountMl}`, старый одиночный объект тоже читаем). */
function readWaterMl(today: string): number {
  if (!today) return 0;
  // Доступ к хранилищу может бросить (запрет/security) — это реальная ошибка чтения.
  const raw = localStorage.getItem(WATER_LOG_KEY);
  if (!raw) return 0;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Битый JSON — честные нули, а не ошибка загрузки (retry не починит строку).
    return 0;
  }
  const rows: unknown[] = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
  let total = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const entry = row as { date?: unknown; amountMl?: unknown };
    if (entry.date !== today) continue;
    total += num(entry.amountMl);
  }
  return Math.round(total);
}

/** Цель по калориям из плана: мост `readPlanTargets`, затем сырой `he_plan_kbju_targets.kcal`. */
function readTargetKcal(): number | null {
  try {
    const targets = readPlanTargets();
    if (targets && Number.isFinite(targets.kcal) && targets.kcal > 0) return Math.round(targets.kcal);
  } catch {
    /* мост недоступен — пробуем сырой ключ */
  }
  // Доступ к хранилищу может бросить — реальная ошибка чтения уходит наверх.
  const raw = localStorage.getItem(PLAN_TARGETS_KEY);
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Битый JSON цели — «без цели», а не ошибка загрузки.
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const kcal = num((parsed as { kcal?: unknown }).kcal);
  return kcal > 0 ? Math.round(kcal) : null;
}

/** Снимок хаба «Питание» из локальных хранилищ; ошибки чтения пробрасывает. */
function readNutritionSnapshot(today: string): NutritionSnapshot {
  return {
    totals: readDiaryTotals(today),
    waterMl: readWaterMl(today),
    targetKcal: readTargetKcal(),
  };
}

/** Локальная дата `YYYY-MM-DD`; ошибки системных часов пробрасываются наверх. */
function readToday(): string {
  return localIsoDate();
}

/** Локальная дата `YYYY-MM-DD` → «23 нояб.» / «Nov 23»; невалидная → пустая строка. */
function formatShortDate(value: unknown, locale: Locale): string {
  if (typeof value !== 'string') return '';
  const date = parseLocalIsoDate(value);
  if (!date || localIsoDate(date) !== value) return '';
  return date.toLocaleDateString(localeTag(locale), { day: 'numeric', month: 'short' });
}

/** Класс карточки в 12-колоночной bento-сетке: wide → 7, half → 6, обычная → 4. */
function cardClassName(card: NutritionCardDef): string {
  if (card.wide) return 'd-hub-card d-hub-card--wide';
  if (card.half) return 'd-hub-card d-hub-card--half';
  return 'd-hub-card';
}

export const DesktopHubNutrition: React.FC<DesktopHubProps> = ({ onOpen }) => {
  const locale = useLocale();
  const [, setReloadTick] = React.useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  let today = '';
  let snapshot: NutritionSnapshot = EMPTY_NUTRITION_SNAPSHOT;
  let loadError = false;
  try {
    today = readToday();
    snapshot = readNutritionSnapshot(today);
  } catch {
    today = '';
    snapshot = EMPTY_NUTRITION_SNAPSHOT;
    loadError = true;
  }

  const { totals, waterMl, targetKcal } = snapshot;
  const gramUnit = pick(locale, 'г', 'g');
  const mlUnit = pick(locale, 'мл', 'ml');
  const kcalLabel =
    targetKcal != null
      ? pick(locale, `Сегодня: ${totals.kcal} / ${targetKcal} ккал`, `Today: ${totals.kcal} / ${targetKcal} kcal`)
      : pick(locale, `Сегодня: ${totals.kcal} ккал`, `Today: ${totals.kcal} kcal`);
  const macrosLabel = pick(
    locale,
    `Б ${totals.protein} г · Ж ${totals.fat} г · У ${totals.carbs} г`,
    `P ${totals.protein} g · F ${totals.fat} g · C ${totals.carbs} g`,
  );
  const waterLabel = pick(locale, `Вода ${waterMl} мл`, `Water ${waterMl} ml`);
  const entriesLabel =
    locale === 'en' ? enCount(totals.entries, 'entry', 'entries') : ruCount(totals.entries, RU_ENTRIES);
  const todayBadge = formatShortDate(today, locale) || pick(locale, 'сегодня', 'today');
  const kcalValue =
    targetKcal != null ? `${totals.kcal} / ${targetKcal}` : pick(locale, `${totals.kcal} ккал`, `${totals.kcal} kcal`);
  const kcalPercent = targetKcal != null ? Math.min(100, Math.round((totals.kcal / targetKcal) * 100)) : null;

  const open = (subTab: string, title: string) => {
    onOpen({ tab: 'nutrition', subTab, title });
  };

  const openDiary = () => open('diary', pick(locale, 'Дневник питания', 'Nutrition diary'));

  const openAddMeal = () => {
    try {
      sessionStorage.setItem(NUT_OPEN_KEY, 'add');
    } catch {
      /* приватный режим/квота: переход всё равно выполняем */
    }
    openDiary();
  };

  const summaryPanel = (
    <aside
      className="d-hub-card d-hub-card--summary"
      data-hub-summary="nutrition-today"
      aria-label={pick(locale, 'Сегодня', 'Today')}
    >
      <div className="d-hub-summary-head">
        <span className="d-hub-summary-title">{pick(locale, 'Сегодня', 'Today')}</span>
        <span className="d-hub-summary-badge">{todayBadge}</span>
      </div>
      <div className="d-hub-summary-body">
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">{pick(locale, 'Калории', 'Calories')}</span>
          <span className="d-hub-metric-value">{kcalValue}</span>
        </div>
        {targetKcal != null && kcalPercent != null && (
          <div
            className="d-hub-meter"
            role="img"
            aria-label={
              locale === 'en' ? `Calories: ${totals.kcal} of ${targetKcal}` : `Калории: ${totals.kcal} из ${targetKcal}`
            }
          >
            <span className="d-hub-meter-fill" style={{ width: `${kcalPercent}%` }} />
          </div>
        )}
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">{pick(locale, 'Белок', 'Protein')}</span>
          <span className="d-hub-metric-value">
            {totals.protein} {gramUnit}
          </span>
        </div>
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">{pick(locale, 'Жиры', 'Fat')}</span>
          <span className="d-hub-metric-value">
            {totals.fat} {gramUnit}
          </span>
        </div>
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">{pick(locale, 'Углеводы', 'Carbs')}</span>
          <span className="d-hub-metric-value">
            {totals.carbs} {gramUnit}
          </span>
        </div>
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">{pick(locale, 'Вода', 'Water')}</span>
          <span className="d-hub-metric-value">
            {waterMl} {mlUnit}
          </span>
        </div>
      </div>
      <div className="d-hub-summary-foot">
        <button type="button" className="d-btn d-btn-ghost" onClick={openDiary}>
          {pick(locale, 'Дневник питания', 'Nutrition diary')}
        </button>
      </div>
    </aside>
  );

  return (
    <section className="d-hub" data-desktop-hub="nutrition" aria-label={pick(locale, 'Питание', 'Nutrition')}>
      <DesktopPageHeader
        eyebrow={pick(locale, 'ПИТАНИЕ', 'NUTRITION')}
        title={pick(locale, 'Питание', 'Nutrition')}
        subtitle={pick(
          locale,
          'Дневник калорий и БЖУ, план рациона, рецепты и разбор питания — цель и факт в одном месте.',
          'Calorie and macro diary, meal plan, recipes and nutrition review — goal and actuals in one place.',
        )}
        meta={
          <>
            <span className="d-chip" data-chip="kcal">
              {kcalLabel}
            </span>
            <span className="d-chip" data-chip="macros">
              {macrosLabel}
            </span>
            <span className="d-chip" data-chip="water">
              {waterLabel}
            </span>
            <span className="d-chip" data-chip="entries">
              {entriesLabel}
            </span>
          </>
        }
        actions={
          <>
            <button type="button" className="d-btn d-btn-primary" onClick={openAddMeal}>
              <DesktopIcon name="plus" size={16} />
              {pick(locale, 'Записать приём пищи', 'Log a meal')}
            </button>
            <button type="button" className="d-btn" onClick={() => open('recipes', pick(locale, 'Рецепты', 'Recipes'))}>
              <DesktopIcon name="meal" size={16} />
              {pick(locale, 'Рецепты', 'Recipes')}
            </button>
          </>
        }
      />

      {loadError ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить питание', "Couldn't load nutrition")}
          text={pick(
            locale,
            'Не получилось прочитать локальный дневник питания. Попробуйте ещё раз.',
            "Couldn't read the local nutrition diary. Please try again.",
          )}
          onRetry={reload}
          retryLabel={pick(locale, 'Повторить', 'Retry')}
        />
      ) : (
        <div className="d-hub-grid">
          {NUTRITION_CARDS.map((card) => (
            <React.Fragment key={card.id}>
              <button
                type="button"
                className={cardClassName(card)}
                data-hub-card={card.id}
                onClick={() => open(card.subTab, pick(locale, card.routeTitle, card.routeTitleEn))}
              >
                <span className="d-hub-card-icon">
                  <DesktopIcon name={card.icon} size={22} />
                </span>
                <span className="d-hub-card-body">
                  <span className="d-hub-card-title">{pick(locale, card.title, card.titleEn)}</span>
                  <span className="d-hub-card-text">{pick(locale, card.text, card.textEn)}</span>
                  <span className="d-hub-card-meta">{pick(locale, card.meta, card.metaEn)}</span>
                </span>
                <DesktopIcon name="chevronRight" size={16} className="d-hub-card-arrow" />
              </button>
              {card.wide ? summaryPanel : null}
            </React.Fragment>
          ))}
        </div>
      )}
    </section>
  );
};

export default DesktopHubNutrition;
