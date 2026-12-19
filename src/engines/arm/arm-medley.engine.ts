/**
 * arm-medley.engine.ts — медли/форматы (ротация + симуляция + официальные очки).
 *
 * Официальная групповая модель очков Medley (Armlifting USA — «Medley Scoring
 * explained», 2026 World Armlifting Championships; Google Doc, сверено
 * 2026-12-19) реализована чистыми функциями `scoreMedleyGroup` и
 * `simulateMedleyOfficial`:
 *  - больше выполненных снарядов всегда выше;
 *  - 1/2/3 снаряда = 50/70/80 очков;
 *  - после всех 3 снарядов повторы на финальном (3-м) снаряде добавляют до +20
 *    (10 повторов = полные +20, максимум 100);
 *  - если 3-й снаряд не сделал никто, лучший результат группы (2-й снаряд +
 *    повторы) = 100: сделавшие 2-й снаряд в диапазоне 80–100 (бонус +20
 *    пропорционально повторам относительно лучшего), сделавшие только 1-й — 70;
 *  - лучший результат группы при наличии повторов получает 100; если повторов
 *    нет ни у кого — действует базовая таблица 50/70/80.
 * Границы, которых нет в документе (0 снарядов, группа с максимумом 1 снаряд),
 * обработаны детерминированно и явно помечены в note/ограничении.
 *
 * ВАЖНО: шаблоны ниже — упрощённые модели приложения для планирования, НЕ
 * дословный регламент соревнований; `simulateMedley` намеренно упрощена (промах
 * закрывает событие, сумма лучших кг) и не является официальной системой очков —
 * для официальных очков используйте `scoreMedleyGroup`/`simulateMedleyOfficial`.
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

/** Честная оговорка о модели: официальный групповой скоринг есть; шаблоны и `simulateMedley` — упрощение приложения. */
export const MEDLEY_MODEL_NOTE =
  'Официальный групповой скоринг Medley (Armlifting USA «Medley Scoring explained», 2026 Worlds): `scoreMedleyGroup`/`simulateMedleyOfficial` — больше снарядов всегда выше; 1/2/3 снаряда = 50/70/80; после 3 снарядов повторы на финальном добавляют до +20 (10 повторов = 100); если 3-й снаряд не сделал никто, лучший результат группы = 100 (сделавшие 2-й — 80–100 пропорционально повторам, только 1-й — 70); без повторов — базовая таблица. Упрощённой остаётся только симуляция попыток/веса `simulateMedley` (miss закрывает событие, сумма лучших кг) и шаблоны медли — они не официальный регламент. Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты). Worlds 2026: 60мм Axle (60с на завершение, без miss=eliminate) + SSE Anvil + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).';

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

/* ── Официальная модель очков Medley (Armlifting USA, 2026 Worlds) ───────── */

export interface MedleyPerformanceInput {
  /** Необязательный идентификатор участника (возвращается как есть). */
  id?: string;
  /** Сколько снарядов (0–3) атлет успешно завершил. */
  implementsCompleted: number;
  /** Повторы на финальном снаряде (3-м после всех 3; 2-м, если 3-й не сделал никто). */
  repsOnFinal?: number;
}

export interface MedleyPerformanceScore {
  id?: string;
  implementsCompleted: number;
  repsOnFinal: number;
  /** Очки 0–100 по официальной групповой модели (local group relative). */
  points: number;
  /** Лучший результат группы (при наличии прогресса — 100 очков). */
  isGroupBest: boolean;
}

export interface MedleyGroupScoreResult {
  scores: MedleyPerformanceScore[];
  /** Максимум выполненных снарядов в группе (0–3). */
  topImplements: number;
  /** Лучшие повторы на финальном снаряде среди группы. */
  groupBestReps: number;
  /** Лучшие очки группы (0–100). */
  topPoints: number;
  note: string;
}

function medleyScoreRound(points: number): number {
  return Math.round(points * 100) / 100;
}

function sanitizeMedleyPerformance(raw: MedleyPerformanceInput | null | undefined): {
  id?: string;
  implementsCompleted: number;
  repsOnFinal: number;
} {
  const r = raw && typeof raw === 'object' ? (raw as Partial<MedleyPerformanceInput>) : {};
  const rawImpl = Number(r.implementsCompleted);
  const implementsCompleted = Number.isFinite(rawImpl) ? Math.max(0, Math.min(3, Math.trunc(rawImpl))) : 0;
  const rawReps = Number(r.repsOnFinal);
  const repsOnFinal = implementsCompleted > 0 && Number.isFinite(rawReps) && rawReps > 0 ? Math.floor(rawReps) : 0;
  const id = typeof r.id === 'string' && r.id ? r.id : undefined;
  return id !== undefined ? { id, implementsCompleted, repsOnFinal } : { implementsCompleted, repsOnFinal };
}

/**
 * Официальная групповая оценка Medley (чистая, детерминированная, без Date/random).
 *
 * Правила по документу Armlifting USA «Medley Scoring explained» (2026 Worlds):
 *  1. Больше выполненных снарядов всегда выше: 1/2/3 снаряда = 50/70/80.
 *  2. После всех 3 снарядов повторы на 3-м добавляют до +20: 10 повторов = +20
 *     (максимум 100). Если лучший в группе сделал <10 повторов, его результат
 *     принимается за 100 (принцип «лучший результат группы всегда 100»), а
 *     остальные получают +20 пропорционально его повторам.
 *  3. Если 3-й снаряд не сделал никто: 2-й снаряд становится финальным —
 *     сделавшие его в диапазоне 80–100 (+20 пропорционально лучшим повторам на
 *     2-м, лучший = 100 по примеру документа: 1 повтор = 82.5, 3 = 87.5, 8 = 100),
 *     сделавшие только 1-й — 70.
 *  4. Если повторов на финальном снаряде нет ни у кого — +20 не начисляется,
 *     действует базовая таблица.
 *  5. Границы вне документа: 0 снарядов = 0 очков; группа с максимумом 1 снаряд
 *     расширена той же логикой (80–100 пропорционально лучшим повторам, 0 — 0).
 */
export function scoreMedleyGroup(
  performances: readonly MedleyPerformanceInput[] | null | undefined,
): MedleyGroupScoreResult {
  const list = (Array.isArray(performances) ? performances : []).map(sanitizeMedleyPerformance);
  if (list.length === 0) {
    return {
      scores: [],
      topImplements: 0,
      groupBestReps: 0,
      topPoints: 0,
      note: 'Нет результатов — очков нет (официальная модель Armlifting USA Medley Scoring).',
    };
  }
  const topImplements = list.reduce((m, p) => Math.max(m, p.implementsCompleted), 0);
  const atTop = list.filter((p) => topImplements > 0 && p.implementsCompleted === topImplements);
  const groupBestReps = atTop.reduce((m, p) => Math.max(m, p.repsOnFinal), 0);

  let scores: MedleyPerformanceScore[] = list.map((p) => {
    let points = 0;
    if (topImplements >= 2) {
      if (p.implementsCompleted === topImplements) {
        if (groupBestReps > 0) {
          const cappedReps = topImplements === 3 ? Math.min(p.repsOnFinal, 10) : p.repsOnFinal;
          const referenceReps = topImplements === 3 ? Math.min(groupBestReps, 10) : groupBestReps;
          const bonus = referenceReps > 0 ? (20 * cappedReps) / referenceReps : 0;
          points = 80 + Math.min(20, bonus);
        } else {
          points = 80;
        }
      } else if (p.implementsCompleted === topImplements - 1) {
        points = 70;
      } else if (topImplements >= 3 && p.implementsCompleted === topImplements - 2) {
        // 50 — только за 1 выполненный снаряд при топ-3; при топ-2 «топ-2»
        // означает 0 снарядов → 0 очков (контракт: 0 снарядов = 0).
        points = 50;
      }
    } else if (topImplements === 1) {
      if (p.implementsCompleted === 1) {
        // Верхняя граница 10 повторов применяется и к числителю, и к
        // знаменателю: при >10 повторах у лучшего он всё равно получает 100.
        const cappedReps = Math.min(p.repsOnFinal, 10);
        const referenceReps = Math.min(groupBestReps, 10);
        const bonus = referenceReps > 0 ? (20 * cappedReps) / referenceReps : 0;
        points = 80 + Math.min(20, bonus);
      }
    }
    return { ...p, points: medleyScoreRound(points), isGroupBest: false };
  });

  const topPoints = scores.reduce((m, s) => Math.max(m, s.points), 0);
  scores = scores.map((s) => ({ ...s, isGroupBest: topPoints > 0 && s.points === topPoints }));

  const regime =
    topImplements === 3
      ? '3 снаряда сделаны: 1/2/3 = 50/70/80, повторы на 3-м добавляют до +20 (10 повторов = 100)'
      : topImplements === 2
        ? '3-й снаряд не сделал никто: 2-й — 80–100 пропорционально лучшим повторам, только 1-й — 70'
        : topImplements === 1
          ? '2-й снаряд не сделал никто: 1-й — 80–100 пропорционально лучшим повторам (расширение модели; в документе только случай без 3-го снаряда)'
          : 'ни одного снаряда не выполнено — 0 очков (в документе не описано)';
  const noRepsNote =
    topImplements >= 2 && groupBestReps === 0
      ? ' Повторов на финальном снаряде нет — бонус +20 не начислен, действует базовая таблица.'
      : '';
  const note = `Официальная модель Armlifting USA Medley Scoring (2026 Worlds Google Doc): ${regime}; лучший результат группы — ${topPoints}${groupBestReps > 0 ? ' (лучший = 100)' : ''}.${noRepsNote}`;
  return { scores, topImplements, groupBestReps, topPoints, note };
}

/**
 * Официальная симуляция группы Medley: псевдоним-обёртка над `scoreMedleyGroup`
 * (без попыток/весов — на входе итог по снарядам и повторам).
 */
export function simulateMedleyOfficial(
  performances: readonly MedleyPerformanceInput[] | null | undefined,
): MedleyGroupScoreResult {
  return scoreMedleyGroup(performances);
}

export interface MedleyAttempt {
  eventIdx: number;
  weightKg: number;
  success: boolean;
}

/**
 * Упрощённая симуляция медли (модель приложения, НЕ официальные очки):
 * промах закрывает событие (miss = выбыл), сумма — по лучшим кг.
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
