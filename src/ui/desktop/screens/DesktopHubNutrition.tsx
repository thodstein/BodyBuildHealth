/**
 * DesktopHubNutrition.tsx — landing-хаб раздела «Питание» Windows-оболочки
 * (Precision Glass Workspace).
 *
 * Сводка дня из локальных хранилищ (только чтение): дневник питания v2
 * (`nutrition_diary_v2`), вода (`he_water_log`) и цель плана
 * (`he_plan_kbju_targets`). Каждое чтение обёрнуто в try/catch: пустое или
 * битое хранилище даёт честные нули и «без цели», без выдуманных чисел.
 * В bento-сетке за широкой карточкой дневника идёт summary-панель «Сегодня».
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { RU_ENTRIES, ruCount } from '../../../engines/ru-plural';
import { readDiaryV2 } from '../../screens/NutritionScreen_parts/diary-storage-v2';
import {
  PLAN_TARGETS_KEY,
  readPlanTargets,
} from '../../screens/NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

const WATER_LOG_KEY = 'he_water_log';
const NUT_OPEN_KEY = 'he:nut-open';

interface NutritionCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  subTab: string;
  routeTitle: string;
  wide?: boolean;
  half?: boolean;
}

const NUTRITION_CARDS: readonly NutritionCardDef[] = [
  {
    id: 'diary',
    icon: 'journal',
    title: 'Дневник и аналитика',
    text: 'Дневник питания: калории, БЖУ, вода и приёмы пищи по дням',
    meta: 'Записи · КБЖУ · вода',
    subTab: 'diary',
    routeTitle: 'Дневник питания',
    wide: true,
  },
  {
    id: 'mealplan',
    icon: 'plan',
    title: 'Мой рацион',
    text: 'Индивидуальный план питания: цели КБЖУ и меню на день',
    meta: 'План · цели · меню',
    subTab: 'mealplan',
    routeTitle: 'Мой рацион',
  },
  {
    id: 'catalog',
    icon: 'meal',
    title: 'Кухня и каталог',
    text: 'Каталог продуктов, рецепты, свои продукты и корзина',
    meta: 'Продукты · блюда · рецепты',
    subTab: 'catalog',
    routeTitle: 'Кухня и каталог',
  },
  {
    id: 'reference',
    icon: 'articles',
    title: 'Знания и анализ',
    text: 'Справочник, калькуляторы и разбор питания',
    meta: 'Справочник · калькуляторы',
    subTab: 'reference',
    routeTitle: 'Знания и анализ',
  },
  {
    id: 'charts',
    icon: 'reports',
    title: 'Графики',
    text: 'Графики калорий и белка по дням и неделям',
    meta: 'Динамика · цели · тренды',
    subTab: 'charts',
    routeTitle: 'Графики',
    half: true,
  },
  {
    id: 'reports',
    icon: 'notes',
    title: 'Отчёты',
    text: 'Отчёты за день, неделю и месяц: оценка, микронутриенты, архив',
    meta: 'Период · оценка · архив',
    subTab: 'reports',
    routeTitle: 'Отчёты',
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

/** Конечное неотрицательное число; мусор/NaN/минус → 0. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Сумма КБЖУ и числа записей за сегодня из дневника питания v2; не бросает. */
function readDiaryTotals(today: string): DiaryTotals {
  if (!today) return { ...EMPTY_TOTALS };
  try {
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
  } catch {
    return { ...EMPTY_TOTALS };
  }
}

/** Вода за сегодня из `he_water_log` (массив `{date, amountMl}`, старый одиночный объект тоже читаем). */
function readWaterMl(today: string): number {
  if (!today) return 0;
  try {
    const raw = localStorage.getItem(WATER_LOG_KEY);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    const rows: unknown[] = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
    let total = 0;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const entry = row as { date?: unknown; amountMl?: unknown };
      if (entry.date !== today) continue;
      total += num(entry.amountMl);
    }
    return Math.round(total);
  } catch {
    return 0;
  }
}

/** Цель по калориям из плана: мост `readPlanTargets`, затем сырой `he_plan_kbju_targets.kcal`. */
function readTargetKcal(): number | null {
  try {
    const targets = readPlanTargets();
    if (targets && Number.isFinite(targets.kcal) && targets.kcal > 0) return Math.round(targets.kcal);
  } catch {
    /* мост недоступен — пробуем сырой ключ */
  }
  try {
    const raw = localStorage.getItem(PLAN_TARGETS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const kcal = num((parsed as { kcal?: unknown }).kcal);
    return kcal > 0 ? Math.round(kcal) : null;
  } catch {
    return null;
  }
}

/** Снимок хаба «Питание» из локальных хранилищ; не бросает. */
function readNutritionSnapshot(today: string): NutritionSnapshot {
  return {
    totals: readDiaryTotals(today),
    waterMl: readWaterMl(today),
    targetKcal: readTargetKcal(),
  };
}

function readToday(): string {
  try {
    return localIsoDate();
  } catch {
    return '';
  }
}

/** Локальная дата `YYYY-MM-DD` → «23 нояб.»; невалидная → пустая строка. */
function formatShortDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const date = parseLocalIsoDate(value);
  if (!date || localIsoDate(date) !== value) return '';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

/** Класс карточки в 12-колоночной bento-сетке: wide → 7, half → 6, обычная → 4. */
function cardClassName(card: NutritionCardDef): string {
  if (card.wide) return 'd-hub-card d-hub-card--wide';
  if (card.half) return 'd-hub-card d-hub-card--half';
  return 'd-hub-card';
}

export const DesktopHubNutrition: React.FC<DesktopHubProps> = ({ onOpen }) => {
  let today = '';
  let snapshot: NutritionSnapshot;
  try {
    today = readToday();
    snapshot = readNutritionSnapshot(today);
  } catch {
    snapshot = { totals: { ...EMPTY_TOTALS }, waterMl: 0, targetKcal: null };
  }

  const { totals, waterMl, targetKcal } = snapshot;
  const kcalLabel =
    targetKcal != null ? `Сегодня: ${totals.kcal} / ${targetKcal} ккал` : `Сегодня: ${totals.kcal} ккал`;
  const todayBadge = formatShortDate(today) || 'сегодня';
  const kcalValue = targetKcal != null ? `${totals.kcal} / ${targetKcal}` : `${totals.kcal} ккал`;
  const kcalPercent = targetKcal != null ? Math.min(100, Math.round((totals.kcal / targetKcal) * 100)) : null;

  const open = (subTab: string, title: string) => {
    onOpen({ tab: 'nutrition', subTab, title });
  };

  const openAddMeal = () => {
    try {
      sessionStorage.setItem(NUT_OPEN_KEY, 'add');
    } catch {
      /* приватный режим/квота: переход всё равно выполняем */
    }
    open('diary', 'Дневник питания');
  };

  const summaryPanel = (
    <aside className="d-hub-card d-hub-card--summary" data-hub-summary="nutrition-today" aria-label="Сегодня">
      <div className="d-hub-summary-head">
        <span className="d-hub-summary-title">Сегодня</span>
        <span className="d-hub-summary-badge">{todayBadge}</span>
      </div>
      <div className="d-hub-summary-body">
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">Калории</span>
          <span className="d-hub-metric-value">{kcalValue}</span>
        </div>
        {targetKcal != null && kcalPercent != null && (
          <div className="d-hub-meter" role="img" aria-label={`Калории: ${totals.kcal} из ${targetKcal}`}>
            <span className="d-hub-meter-fill" style={{ width: `${kcalPercent}%` }} />
          </div>
        )}
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">Белок</span>
          <span className="d-hub-metric-value">{totals.protein} г</span>
        </div>
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">Жиры</span>
          <span className="d-hub-metric-value">{totals.fat} г</span>
        </div>
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">Углеводы</span>
          <span className="d-hub-metric-value">{totals.carbs} г</span>
        </div>
        <div className="d-hub-metric">
          <span className="d-hub-metric-label">Вода</span>
          <span className="d-hub-metric-value">{waterMl} мл</span>
        </div>
      </div>
      <div className="d-hub-summary-foot">
        <button type="button" className="d-btn d-btn-ghost" onClick={() => open('diary', 'Дневник питания')}>
          Дневник питания
        </button>
      </div>
    </aside>
  );

  return (
    <section className="d-hub" data-desktop-hub="nutrition" aria-labelledby="d-hub-nutrition-title">
      <header className="d-page-header">
        <div className="d-page-header-text">
          <div className="d-page-eyebrow">ПИТАНИЕ</div>
          <h1 className="d-page-title" id="d-hub-nutrition-title">
            Питание
          </h1>
          <p className="d-page-sub">
            Дневник калорий и БЖУ, план рациона, рецепты и разбор питания — цель и факт в одном месте.
          </p>
          <div className="d-page-meta">
            <span className="d-chip" data-chip="kcal">
              {kcalLabel}
            </span>
            <span className="d-chip" data-chip="macros">
              Б {totals.protein} г · Ж {totals.fat} г · У {totals.carbs} г
            </span>
            <span className="d-chip" data-chip="water">
              Вода {waterMl} мл
            </span>
            <span className="d-chip" data-chip="entries">
              {ruCount(totals.entries, RU_ENTRIES)}
            </span>
          </div>
        </div>
        <div className="d-page-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={openAddMeal}>
            <DesktopIcon name="plus" size={16} />
            Записать приём пищи
          </button>
          <button type="button" className="d-btn" onClick={() => open('recipes', 'Рецепты')}>
            <DesktopIcon name="meal" size={16} />
            Рецепты
          </button>
        </div>
      </header>

      <div className="d-hub-grid">
        {NUTRITION_CARDS.map((card) => (
          <React.Fragment key={card.id}>
            <button
              type="button"
              className={cardClassName(card)}
              data-hub-card={card.id}
              onClick={() => open(card.subTab, card.routeTitle)}
            >
              <span className="d-hub-card-icon">
                <DesktopIcon name={card.icon} size={22} />
              </span>
              <span className="d-hub-card-body">
                <span className="d-hub-card-title">{card.title}</span>
                <span className="d-hub-card-text">{card.text}</span>
                <span className="d-hub-card-meta">{card.meta}</span>
              </span>
              <DesktopIcon name="chevronRight" size={16} className="d-hub-card-arrow" />
            </button>
            {card.wide ? summaryPanel : null}
          </React.Fragment>
        ))}
      </div>
    </section>
  );
};

export default DesktopHubNutrition;
