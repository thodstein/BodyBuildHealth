/**
 * planner-achievements.ts — прогресс «Достижений» из данных, которые уже есть.
 *
 * До этого модуля `he_achievements` читался панелью, но нигде в репозитории не
 * писался: все 12 достижений навсегда оставались 0, а фильтр «В процессе» был
 * пуст. Здесь считаем только реальные следы пользователя в localStorage и не
 * выдумываем числа: если условие достижения нигде не сохраняется, прогресс 0.
 *
 * Источники:
 *  • дневник питания (`readDiaryV2`) — дни с записями, серия подряд, продукты;
 *  • квесты (`he_quests_completed`, `he_quest_score`);
 *  • сохранённые планы (`he_saved_nutrition_plans`);
 *  • журнал веса (`he_weight_log`).
 */

import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { readDiaryV2 } from './diary-storage-v2';

export interface AchievementProgress {
  progress: number;
  unlocked: boolean;
}

const ACHIEVEMENTS_KEY = 'he_achievements';

/**
 * Цели синхронизированы с ACHIEVEMENTS в `Achievements.tsx` (id → target).
 * Дублирование осознанное: UI-массив остаётся в UI, а модуль расчёта не должен
 * тянуть React-компонент (иначе циклический импорт).
 */
const TARGETS: Readonly<Record<string, number>> = {
  iron_will: 7,
  biochemist: 3,
  mtor_master: 5,
  peak_form: 7,
  gourmet: 50,
  detox_master: 14,
  omega_balance: 30,
  clean_kidneys: 30,
  anti_ammonia: 7,
  insulin_control: 30,
  vitamin_balance: 30,
  omega_check: 30,
};

interface AchievementCounters {
  streak: number;
  diaryDays: number;
  diaryEntries: number;
  uniqueFoods: number;
  questsCompleted: number;
  questScore: number;
  savedPlans: number;
  weightEntries: number;
  /** FIX button-audit: дни, где ≥3 приёма содержат ≥25 г белка (MPS-триггер по факту дневника). */
  mtorDays: number;
  /** FIX button-audit: дни с клетчаткой ≥25 г по факту дневника. */
  fiberDays: number;
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readJsonArray(key: string): unknown[] {
  const parsed = readJson(key);
  return Array.isArray(parsed) ? parsed : [];
}

function readDiaryCounters(
  now: Date,
): Pick<AchievementCounters, 'streak' | 'diaryDays' | 'diaryEntries' | 'uniqueFoods' | 'mtorDays' | 'fiberDays'> {
  const diary = readDiaryV2();
  const loggedDays = new Set<string>();
  const foods = new Set<string>();
  let diaryEntries = 0;
  // FIX button-audit: два достижения считаются по ФАКТУ дневника:
  //  • mTOR — дни, где ≥3 приёма содержат ≥25 г белка (порог MPS на приём);
  //  • детокс — дни с клетчаткой ≥25 г (поле fiber записи, если есть, иначе FOOD_DB).
  let mtorDays = 0;
  let fiberDays = 0;

  for (const [date, day] of Object.entries(diary)) {
    const meals = day?.meals;
    if (!meals || typeof meals !== 'object') continue;
    let dayEntries = 0;
    let highProteinMeals = 0;
    let dayFiberG = 0;
    for (const items of Object.values(meals)) {
      if (!Array.isArray(items)) continue;
      let mealProteinG = 0;
      let mealFiberG = 0;
      for (const rawItem of items as unknown[]) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        dayEntries++;
        diaryEntries++;
        const pVal = Number(item['p']);
        if (Number.isFinite(pVal) && pVal > 0) mealProteinG += pVal;
        // FIX (аудит NUT-15): дневник хранит клетчатку в `micros.fiber_g` (на порцию),
        // top-level `fiber` пишут только снапшоты фаворитов. Раньше достижение «Детокс»
        // не видело обычных записей.
        const micros = item['micros'];
        const microFiber =
          micros && typeof micros === 'object' ? Number((micros as Record<string, unknown>)['fiber_g']) : NaN;
        const fiberVal = Number(item['fiber']);
        const qty = Number(item['qty']);
        const grams = Number.isFinite(qty) && qty > 0 ? qty : 100;
        if (Number.isFinite(microFiber) && microFiber > 0) {
          mealFiberG += microFiber;
        } else if (Number.isFinite(fiberVal) && fiberVal > 0) {
          // top-level — на 100 г (как FOOD_DB).
          mealFiberG += (fiberVal * grams) / 100;
        }
        const foodId = item['foodId'];
        const name = typeof item['name'] === 'string' ? item['name'].trim().toLowerCase() : '';
        if (typeof foodId === 'string' && foodId.trim()) foods.add(`id:${foodId.trim()}`);
        else if (typeof foodId === 'number' && Number.isFinite(foodId)) foods.add(`id:${foodId}`);
        else if (name) foods.add(`name:${name}`);
      }
      if (mealProteinG >= 25) highProteinMeals++;
      dayFiberG += mealFiberG;
    }
    if (highProteinMeals >= 3) mtorDays++;
    if (dayFiberG >= 25) fiberDays++;
    if (dayEntries > 0) loggedDays.add(date);
  }

  // Серия — строго назад от сегодняшнего локального дня.
  let streak = 0;
  let cursor = localIsoDate(now);
  while (loggedDays.has(cursor)) {
    streak++;
    cursor = shiftIsoDate(cursor, -1);
  }

  return { streak, diaryDays: loggedDays.size, diaryEntries, uniqueFoods: foods.size, mtorDays, fiberDays };
}

function readQuestCounters(): Pick<AchievementCounters, 'questsCompleted' | 'questScore'> {
  let questsCompleted = 0;
  const raw = readJson('he_quests_completed');
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const ids of Object.values(raw as Record<string, unknown>)) {
      if (!Array.isArray(ids)) continue;
      const unique = new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0));
      questsCompleted += unique.size;
    }
  }

  const scoreRaw = readJson('he_quest_score');
  const scoreNum = typeof scoreRaw === 'number' ? scoreRaw : Number(scoreRaw);
  const questScore = Number.isFinite(scoreNum) && scoreNum > 0 ? Math.floor(scoreNum) : 0;
  return { questsCompleted, questScore };
}

function readAchievementCounters(now: Date): AchievementCounters {
  const diary = readDiaryCounters(now);
  const quests = readQuestCounters();
  const savedPlans = readJsonArray('he_saved_nutrition_plans').filter(
    (p) => p !== null && typeof p === 'object',
  ).length;
  const weightEntries = readJsonArray('he_weight_log').filter((e) => e !== null && typeof e === 'object').length;
  return { ...diary, ...quests, savedPlans, weightEntries };
}

/**
 * id → реальный счётчик. Остальные достижения (биохимик, mTOR, пик формы,
 * детокс, омега, почки, аммиак, инсулин, витамины) не перечислены: в приложении
 * нигде не хранится их условие, поэтому честный прогресс — 0, а не подстановка
 * «сколько-то дней дневника».
 *
 * Счётчики diaryDays/diaryEntries/savedPlans/weightEntries тоже читаются, но в
 * прогресс не идут: ни одно условие ACHIEVEMENTS не про них. Подставлять их
 * (например, планы в «пик формы») — значит показывать выдуманное достижение.
 */
function progressFromCounters(c: AchievementCounters): Record<string, number> {
  return {
    iron_will: c.streak,
    gourmet: c.uniqueFoods,
    // Основной источник — карта выполнений; баллы/10 — резерв на случай,
    // если карту чистили, а накопленный score остался.
    omega_check: Math.max(c.questsCompleted, Math.floor(c.questScore / 10)),
    // FIX button-audit: два достижения больше не «мертвы» — считаются по факту дневника:
    // mTOR (дни, где ≥3 приёма с ≥25 г белка) и детокс (дни с клетчаткой ≥25 г).
    mtor_master: c.mtorDays,
    detox_master: c.fiberDays,
  };
}

export function computeAchievements(now: Date = new Date()): Record<string, AchievementProgress> {
  // FIX button-audit: «биохимик» больше не мёртвое достижение — считаем записи дневника анализов.
  const _labEntries = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem('he_lab_diary') || '[]');
      if (Array.isArray(raw)) return raw.length;
      if (raw && typeof raw === 'object') return Object.keys(raw).length;
      return 0;
    } catch {
      return 0;
    }
  })();
  const counters = readAchievementCounters(now);
  const sources = progressFromCounters(counters);
  // FIX (аудит NUT-14): счётчик анализов считался, но не попадал в прогресс.
  sources.biochemist = _labEntries;
  const result: Record<string, AchievementProgress> = {};
  for (const [id, target] of Object.entries(TARGETS)) {
    const raw = sources[id];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
    const progress = Math.min(target, Math.max(0, Math.floor(value)));
    result[id] = { progress, unlocked: progress >= target };
  }
  return result;
}

/** Считает прогресс и сохраняет его в `he_achievements` для следующих запусков. */
export function syncAchievements(now: Date = new Date()): Record<string, AchievementProgress> {
  const progress = computeAchievements(now);
  try {
    const payload = JSON.stringify(progress);
    // Сравнение не даёт двум вкладкам бесконечно переписывать ключ и слать
    // друг другу storage-события.
    if (localStorage.getItem(ACHIEVEMENTS_KEY) !== payload) {
      localStorage.setItem(ACHIEVEMENTS_KEY, payload);
    }
  } catch {
    /* quota/private mode: UI всё равно получает посчитанный прогресс */
  }
  return progress;
}
