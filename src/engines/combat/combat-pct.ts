/**
 * combat-pct.ts — G2: %1RM единоборств от РЕАЛЬНОГО якоря пользователя.
 *
 * Проблема: `CombatSet` хранил только кг, выведенные из `workMax`/BW-эвристик/
 * дефолтов движка. Подпись UI «% от ПМ» при этом врала: процента в плане не было.
 *
 * Решение (аддитивное): кг остаются как есть, каждому рабочему сету с весом
 * добавляется `pct` — только если у пользователя есть настоящий максимум ПО ЭТОМУ
 * упражнению: `inputSnapshot.workMaxByExercise[id]`. Групповой `workMax` якорем НЕ
 * считается: максимум группы (например, shoulders) — это не 1ПМ произвольного
 * аксессуара (face_pull 25 кг при shoulders=100 — не 30% 1ПМ). Эвристики
 * (BW-коэффициенты, DEFAULTS) якорем тем более не считаются: без введённого
 * максимума `pct` не ставится вовсе, а не выдумывается.
 *
 * `pct` здесь — семантическая разметка, без клампа: значение может выйти за
 * 30..110, если введённый максимум устарел или вес нестандартный. Границы store
 * (0.3..1.1) проверяет только мост в UserSet (combat-integration): неправдоподобный
 * процент он не публикует, но кг сохраняет.
 *
 * Модуль чистый и идемпотентный: повторный вызов не меняет уже размеченные сеты.
 */
import type { CombatPlan } from './combat.types';

/** Границы pct для МОСТА в UserSet / store (0.3..1.1), не физиологическая норма.
 *  Сама аннотация их не применяет: см. комментарий модуля. */
export const COMBAT_PCT_MIN = 30;
export const COMBAT_PCT_MAX = 110;

/**
 * Движения без внешнего 1RM: собственный вес, резинки, прыжки, холды ядра.
 * Для них «% от максимума» не имеет смысла; нулевой вес отсекается отдельно.
 */
const NO_EXTERNAL_1RM = new Set<string>([
  'pullup',
  'gi_grip_pullup',
  'towel_pullup',
  'rope_climb',
  'box_jump',
  'depth_jump',
  'broad_jump',
  'deadbug',
  'hollow_hold',
  'side_plank',
  'ab_wheel',
  'copenhagen_plank',
  'band_external_rotation',
  'band_pull_apart',
  'ytw_raise',
  'neck_bridge_wrestler',
  'nordic_curl',
  'glute_ham_raise',
]);

function isNoExternal1RM(id: string): boolean {
  const s = String(id || '').toLowerCase();
  if (!s) return true;
  if (NO_EXTERNAL_1RM.has(s)) return true;
  // сани и переноски грузятся не «1ПМ штанги» — процент от максимума не считается
  return s.includes('sled') || s.includes('carry');
}

function positiveNumber(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Реальный якорь пользователя: ТОЛЬКО точный `workMaxByExercise[id]` (id и
 * lower-case). Групповой `workMax` намеренно не используется — он не является
 * 1ПМ произвольного упражнения группы и давал ложные проценты аксессуарам.
 * Нет положительного числа — null: дефолты/BW-эвристики якорем не считаются.
 */
export function combatPctAnchor(
  exId: string,
  snapshot: { workMaxByExercise?: Record<string, number> | null } | null | undefined,
): number | null {
  if (!snapshot || isNoExternal1RM(exId)) return null;
  const byExercise = snapshot.workMaxByExercise;
  if (byExercise && typeof byExercise === 'object') {
    const exact = positiveNumber(byExercise[exId]) ?? positiveNumber(byExercise[String(exId).toLowerCase()]);
    if (exact != null) return exact;
  }
  return null;
}

/** pct = weight/anchor, округление до целого. Без клампа: мост сам отбросит
 *  значения вне 30..110 (границы store). */
export function combatPctOfAnchor(weight: unknown, anchor: unknown): number | null {
  const w = Number(weight);
  const a = Number(anchor);
  if (!Number.isFinite(w) || !Number.isFinite(a) || w <= 0 || a <= 0) return null;
  const pct = Math.round((w / a) * 100);
  // 0% при ненулевом весе — не процент, а артефакт округления: не ставим.
  return pct > 0 ? pct : null;
}

/**
 * Проставляет `pct` рабочим сетам с весом и точным якорем упражнения. Изометрические
 * холды/сеты с reps=1 не выделяются: процент от 1ПМ для них — тот же вес.
 * Тёплые сеты (warmupSets) не трогаем: разминка не прескрибируется в %1RM.
 */
export function annotateCombatPct(plan: CombatPlan): CombatPlan {
  if (!plan?.weeksData?.length) return plan;
  const snapshot = plan.inputSnapshot;
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        const workSets = ex.workSets || [];
        let anchorResolved = false;
        let anchor: number | null = null;
        for (const set of workSets) {
          const weight = Number(set?.weight);
          if (!Number.isFinite(weight) || weight <= 0 || set.pct != null) continue;
          if (!anchorResolved) {
            anchor = combatPctAnchor(ex.id, snapshot);
            anchorResolved = true;
          }
          if (anchor == null) break;
          const pct = combatPctOfAnchor(weight, anchor);
          if (pct != null) set.pct = pct;
        }
        // Зеркало на упражнение: только когда ВСЕ рабочие сеты несут один pct.
        if (ex.pct == null && workSets.length > 0) {
          const pcts = workSets.map((s) => (typeof s.pct === 'number' ? s.pct : null));
          const first = pcts[0];
          if (first != null && pcts.every((p) => p != null && p === first)) ex.pct = first;
        }
      }
    }
  }
  return plan;
}
