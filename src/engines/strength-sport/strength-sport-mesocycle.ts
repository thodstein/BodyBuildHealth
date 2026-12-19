/**
 * strength-sport-mesocycle.ts — кросс-мезоцикл прогрессия (изолировано).
 * PRO: % прогрессия, не фикс +2.5кг — snatch 2%, squat 2.5%, dead 2%, press 2% (разные стимулы)
 */
import type { StrengthSportPlan } from './strength-sport.types';
const MESO_PCT: Record<string, number> = {
  snatch: 0.02,
  clean: 0.02,
  cleanJerk: 0.02,
  jerk: 0.02,
  backSquat: 0.025,
  frontSquat: 0.022,
  squat: 0.025,
  hack_squat: 0.022,
  deadlift: 0.02,
  sumo_dl: 0.02,
  axleDeadlift: 0.02,
  rdl: 0.015,
  overheadPress: 0.02,
  logPress: 0.02,
  bench: 0.02,
  circusDbPress: 0.02,
  yokeWalk: 0.015,
  farmersWalk: 0.015,
  atlasStone: 0.015,
};
/**
 * Масса снаряда — не «лифт»: прогрессировать её процентами нельзя (покрышка
 * 300 кг не становится 306 кг от успешного мезо, а Math.max не давал поставить
 * исправленный меньший вес). Такие ключи берём из ввода пользователя как есть.
 */
const IMPLEMENT_WEIGHT_KEYS = new Set(['tire', 'sled']);
export function applyMesocycleProgression(prev: StrengthSportPlan, nextInput: any): any {
  if (!prev) return nextInput;
  // Волна 16 (P2-2): гейт считает снимок предупреждений сборки/финализации (buildWarnings),
  // а не plan.validation: refreshStrengthSportDerived перезаписывает validation живой
  // структурной проверкой, и build/finalize warnings (ratio/volume/taper/оборудование)
  // там исчезают. Старые планы без поля — fallback на validation.warnings как раньше.
  // Только непустой массив: строка/число/объект и пустой [] (импорт/старые данные/край
  // finalize) не должны отключать fallback на validation.warnings.
  // Волна 21 (B-8): после ручных правок снимок помечен buildWarningsStale — он устарел,
  // гейт не должен на него опираться (fallback на живые validation.warnings).
  const bw =
    !prev.buildWarningsStale && Array.isArray(prev.buildWarnings) && prev.buildWarnings.length
      ? prev.buildWarnings
      : Array.isArray(prev.validation?.warnings)
        ? prev.validation.warnings
        : [];
  const buildWarnCount = bw.length;
  const hasDangerous = (prev as any).inputSnapshot?.acwr?.zone === 'dangerous';
  const hasTaperFail = prev.rationale?.some((r: string) => r.includes('перебор') || r.includes('> MRV'));
  if (buildWarnCount > 4 || hasDangerous || hasTaperFail) {
    return {
      ...nextInput,
      workMax: { ...(nextInput.workMax || {}) },
      previousPlanId: prev.id,
      mesocycleNote: 'Без прогрессии: предыдущий мезо перегружен',
    };
  }
  const wm = { ...(nextInput.workMax || {}) };
  for (const k of Object.keys(prev.workMax || {})) {
    // Масса снаряда не прогрессируется (см. IMPLEMENT_WEIGHT_KEYS).
    if (IMPLEMENT_WEIGHT_KEYS.has(k)) continue;
    const pv = (prev.workMax as any)[k];
    if (typeof pv === 'number' && pv > 0) {
      const pct = MESO_PCT[k] ?? 0.02;
      const bump = Math.max(1, Math.round((pv * pct) / 1) * 1);
      wm[k] = Math.max(wm[k] || 0, pv + bump);
    }
  }
  const pctNote = Object.keys(prev.workMax || {})
    .filter((k) => !IMPLEMENT_WEIGHT_KEYS.has(k))
    .map((k) => `${k} +${Math.round((MESO_PCT[k] ?? 0.02) * 100)}%`)
    .join(', ');
  return { ...nextInput, workMax: wm, previousPlanId: prev.id, mesocycleNote: `Прогрессия ${pctNote} (успешный мезо)` };
}
export function wasInPreviousMeso(prev: StrengthSportPlan, exId: string): boolean {
  return prev.weeksData?.some((w) => w.sessions.some((s) => s.exercises.some((e) => e.id === exId))) || false;
}
