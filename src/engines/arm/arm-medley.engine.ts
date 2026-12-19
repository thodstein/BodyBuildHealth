/**
 * arm-medley.engine.ts — медли/форматы (ротация + симуляция).
 *
 * ВАЖНО: шаблоны ниже — упрощённые модели приложения для планирования, НЕ
 * дословный регламент соревнований; симуляция намеренно упрощена (промах
 * закрывает событие, сумма лучших кг) и не является официальной системой очков.
 *
 * Сверено 2026-12-19: живой сайт Armlifting USA на 2026-12-19 недоступен
 * (зависает ~14.9KB); страницы — Wayback 2026-09-05 + официальные Google Docs /
 * Drive PDF / Sheets live 2026-12-19.
 *  - Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue
 *    Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue
 *    Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL. «All for max weight
 *    in one minute»; при промахе — закончил и не может идти на меньший вес;
 *    без лимита попыток (хост обязан объявить лимит, если он есть),
 *    минимального шага увеличения нет (хост объявляет).
 *  - Worlds 2026: 60мм (2 3/8") Axle — 60с на завершение подъёма после вызова
 *    (без пункта miss=eliminate); SSE (Staniewicz) Anvil max; Saxon 2"×5" DL
 *    Medley — 60с, обычно 3 пина; промах на верхнем не выключает: можно
 *    вернуться на предыдущий пин и делать повторы; 1 повтор на 2-м пине весит
 *    больше 100 повторов на 1-м; очки 50/70/80 за 1/2/3 снаряд, все 3 →
 *    повторы на финальном до максимума 100.
 *  - Flights/Rounds: 3 раунда; 2.5 кг (5#) — только правило увеличения при
 *    неотправленной заявке.
 *
 * Чистый модуль без импортов.
 */

export type MedleyFormat = 'last_man' | 'flights_rounds' | 'max_single';

export interface MedleyEvent {
  implement: string; // rolling_thunder | apollon_axle | saxon_bar | hub | ...
  mode: 'max' | 'medley' | 'hold';
  attempts: number; // заявок/раундов
}

export interface MedleyTemplate {
  id: string;
  name: string;
  events: MedleyEvent[];
  format: MedleyFormat;
  clockSec: number;
  note: string;
}

/** Честная оговорка о модели: шаблоны — упрощение приложения, не регламент. */
export const MEDLEY_MODEL_NOTE =
  'Шаблоны медли — упрощённая модель приложения (miss закрывает событие, сумма лучших кг), не официальный регламент. Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты). Worlds 2026: 60мм Axle (60с на завершение, без miss=eliminate) + SSE Anvil + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).';

export const ARM_MEDLEYS: MedleyTemplate[] = [
  {
    id: 'worlds_2026',
    name: 'Worlds 2026 (Axle + Anvil + Saxon medley)',
    events: [
      { implement: 'apollon_axle', mode: 'max', attempts: 3 },
      { implement: 'anvil', mode: 'max', attempts: 3 },
      { implement: 'saxon_bar', mode: 'medley', attempts: 3 },
    ],
    format: 'flights_rounds',
    clockSec: 60,
    note: 'Упрощённая модель приложения: 60мм Axle (60с на завершение; без miss=eliminate) + SSE Anvil max + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).',
  },
  {
    id: 'arnold_2026',
    name: 'Arnold 2026 (Rogue Axle + Saxon + Clock)',
    events: [
      { implement: 'apollon_axle', mode: 'max', attempts: 3 },
      { implement: 'saxon_bar', mode: 'max', attempts: 3 },
      { implement: 'grandfather_clock', mode: 'max', attempts: 3 },
    ],
    format: 'flights_rounds',
    clockSec: 60,
    note: 'Упрощённая модель приложения (не официальный регламент): Rogue Axle DOH + Saxon 3"×4" + Grandfather Clock; 60с; в правилах Grandfather Clock ссылки на Arnold нет.',
  },
  {
    id: 'super_series_2026',
    name: 'Super Series 2026 (one-hand + Saxon + Hub)',
    events: [
      { implement: 'rolling_thunder', mode: 'max', attempts: 3 },
      { implement: 'saxon_bar', mode: 'max', attempts: 3 },
      { implement: 'hub', mode: 'max', attempts: 3 },
    ],
    format: 'last_man',
    clockSec: 60,
    note: 'Упрощённая модель: официально Super Series 2026 Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты).',
  },
  {
    id: 'rt_saxon_hub',
    name: 'Классика (RT + Saxon + Hub)',
    events: [
      { implement: 'rolling_thunder', mode: 'max', attempts: 3 },
      { implement: 'saxon_bar', mode: 'max', attempts: 3 },
      { implement: 'hub', mode: 'hold', attempts: 2 },
    ],
    format: 'max_single',
    clockSec: 60,
    note: 'Базовая тройка USA: support → pinch → hub. Hub — удержание на время. Упрощённая модель приложения.',
  },
];

export function getMedley(id: string): MedleyTemplate | undefined {
  return ARM_MEDLEYS.find((m) => m.id === id);
}

export interface MedleyAttempt {
  eventIdx: number;
  weightKg: number;
  success: boolean;
}

/**
 * Симуляция медли: промах закрывает событие (miss = выбыл), сумма — по лучшим.
 * Возвращает best по событиям + общий скор + строку.
 */
export function simulateMedley(
  medleyId: string,
  attempts: MedleyAttempt[],
): { best: number[]; total: number; done: boolean[]; note: string } {
  const m = getMedley(medleyId);
  if (!m) return { best: [], total: 0, done: [], note: 'Медли не найден.' };
  const best = m.events.map(() => 0);
  const done = m.events.map(() => false);
  const sorted = (attempts || []).slice().sort((a, b) => a.eventIdx - b.eventIdx);
  for (const a of sorted) {
    const i = Math.round(Number(a.eventIdx));
    if (i < 0 || i >= m.events.length || done[i]) continue;
    const w = Number(a.weightKg || 0);
    if (a.success && w > 0) best[i] = Math.max(best[i], w);
    else done[i] = true; // промах = выбыл из события
  }
  const total = Math.round(best.reduce((s, v) => s + v, 0) * 10) / 10;
  return {
    best,
    total,
    done,
    note: `${m.name}: лучшие ${best.join(' + ')} = ${total} (${m.format === 'last_man' ? 'Last Man Standing' : m.format === 'flights_rounds' ? 'Flights+Rounds' : 'Max single'}, ${m.clockSec}с на выход).`,
  };
}

/** Ротация снарядов по неделям под медли (support → pinch → hub/crush цикл). */
export function medleyRotationForWeek(medleyId: string, week: number): string {
  const m = getMedley(medleyId);
  if (!m || !m.events.length) return 'rolling_thunder';
  const idx = (((Math.max(1, Math.round(week)) - 1) % m.events.length) + m.events.length) % m.events.length;
  return m.events[idx].implement;
}
