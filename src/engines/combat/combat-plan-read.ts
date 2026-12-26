/**
 * combat-plan-read.ts — лёгкое чтение сохранённого плана единоборств.
 *
 * Листовой модуль (только типы из `combat.types`): его статически импортируют
 * `combat-reminders.ts` и, через авто-пересборку уведомлений, `core/notifications`,
 * чтобы не тянуть тяжёлый граф `combat-storage` (builder/finalize) в чанк уведомлений.
 */
import type { CombatPlan, CombatPlanSource } from './combat.types';

export const COMBAT_PLAN_KEY = 'he_combat_plan_v1';

/** P7: проверка формы плана (битый стор отбраковывается, а не пропускается). id не требуем — legacy без id мигрируется.
 *  P2: проверяем вложенность, которую реально читает UI/движок (неделя → сессия →
 *  упражнение), иначе `{sessions:[{}]}` или мусор в exercises проходил импорт. */
export function isCombatPlanShape(raw: any): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (!Array.isArray(raw.weeksData) || raw.weeksData.length === 0) return false;
  for (const w of raw.weeksData) {
    if (!w || typeof w !== 'object' || Array.isArray(w)) return false;
    if (typeof w.week !== 'number' || !Number.isFinite(w.week) || !Number.isInteger(w.week)) return false;
    if (!Array.isArray(w.sessions)) return false;
    for (const s of w.sessions) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
      if (typeof s.day !== 'number' || !Number.isFinite(s.day)) return false;
      if (!Array.isArray(s.exercises)) return false;
      for (const e of s.exercises) {
        if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
        if (typeof e.id !== 'string' || !e.id.trim()) return false;
        if (typeof e.sets !== 'number' || !Number.isFinite(e.sets)) return false;
        if (!Array.isArray(e.workSets)) return false;
        for (const set of e.workSets) {
          if (!set || typeof set !== 'object' || Array.isArray(set)) return false;
          if (typeof set.weight !== 'number' || !Number.isFinite(set.weight)) return false;
          if (typeof set.reps !== 'number' || !Number.isFinite(set.reps)) return false;
          if (typeof set.rir !== 'number' || !Number.isFinite(set.rir)) return false;
        }
      }
    }
  }
  return true;
}

/** P2: sanitize source from JSON/wrapper — only known string fields and string[] notes. */
export function sanitizeCombatPlanSource(raw: unknown): CombatPlanSource | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: CombatPlanSource = {
    kind: src.kind === 'ready_template' ? 'ready_template' : 'data',
  };
  for (const key of ['templateId', 'templateName', 'author'] as const) {
    const value = src[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  if (src.mode === 'faithful' || src.mode === 'adapted') out.mode = src.mode;
  if (Array.isArray(src.notes)) {
    out.notes = src.notes
      .filter((n): n is string => typeof n === 'string')
      .map((n) => n.trim())
      .filter((n) => n.length > 0);
  }
  return out;
}

/** P1-24: legacy-план без id получает УНИКАЛЬНЫЙ (по содержимому) id —
 *  раньше все legacy-планы получали один 'cb_legacy_migrated' и сливались в один. */
function legacyPlanHash(raw: any): string {
  const src = `${raw?.discipline || ''}|${raw?.weeks || raw?.weeksData?.length || 0}|${raw?.patternId || ''}|${raw?.createdAt || ''}|${JSON.stringify(raw?.weeksData?.map((w: any) => [w?.week, w?.phase, w?.totalSets])) || ''}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'cb_legacy_' + h.toString(36);
}

export function migrateCombatPlan(raw: any): CombatPlan {
  if (!raw || typeof raw !== 'object') return raw;
  // P7: legacy без id — детерминированный id (иначе список/удаление не работает)
  if (typeof raw.id !== 'string' || !raw.id) raw.id = legacyPlanHash(raw);
  if (raw.source !== undefined) {
    const safeSource = sanitizeCombatPlanSource(raw.source);
    if (safeSource) raw.source = safeSource;
    else delete raw.source;
  }
  // v1→v2: normDiscipline
  const discMap: Record<string, string> = {
    boxing: 'boxing',
    бокс: 'boxing',
    mma: 'mma',
    мма: 'mma',
    wrestling: 'wrestling',
    борьба: 'wrestling',
    kickboxing: 'kickboxing',
    кик: 'kickboxing',
    general: 'general',
  };
  if (typeof raw.discipline === 'string') {
    const low = raw.discipline.toLowerCase();
    if (discMap[low]) raw.discipline = discMap[low];
  }
  // phase remap: gpp→accumulation для ATR (для linear gpp валиден). Для старых без модели — считаем ATR по умолчанию.
  const model = raw.inputSnapshot?.periodizationModel || raw.periodizationModel;
  if (Array.isArray(raw.weeksData)) {
    for (const w of raw.weeksData) {
      if (w.phase === 'gpp' && (!model || model === 'atr_10' || model === 'atr')) w.phase = 'accumulation';
    }
  }
  // ensure conditioning field exists (null for old)
  if (!('conditioning' in raw)) raw.conditioning = null;
  // ensure inputSnapshot new fields defaults (v3)
  if (raw.inputSnapshot) {
    if (!('periodizationModel' in raw.inputSnapshot)) raw.inputSnapshot.periodizationModel = 'atr_10';
    if (!('conditioningMode' in raw.inputSnapshot)) raw.inputSnapshot.conditioningMode = 'auto';
    if (!('fightStyle' in raw.inputSnapshot)) raw.inputSnapshot.fightStyle = 'hybrid';
    if (!('weighInType' in raw.inputSnapshot) && raw.inputSnapshot.weightCutProtocol) {
      raw.inputSnapshot.weightCutProtocol.weighInType =
        raw.inputSnapshot.weightCutProtocol.weighInType || 'day_before_24h';
    }
    if (raw.inputSnapshot.weightCutProtocol) {
      if (!('fiberGPerDay' in raw.inputSnapshot.weightCutProtocol))
        raw.inputSnapshot.weightCutProtocol.fiberGPerDay = 10;
      if (!('orsSodiumMmolPerDl' in raw.inputSnapshot.weightCutProtocol))
        raw.inputSnapshot.weightCutProtocol.orsSodiumMmolPerDl = 65;
      if (!('confirmedManipulation' in raw.inputSnapshot.weightCutProtocol))
        raw.inputSnapshot.weightCutProtocol.confirmedManipulation = false;
    }
    if (!('sparringLoad' in raw.inputSnapshot)) raw.inputSnapshot.sparringLoad = null;
  }
  // tag version
  const v = Number(raw.version) || 1;
  if (v < 2) raw.version = 2;
  if (v < 3) raw.version = 3;
  if (!raw.version) raw.version = 3;
  return raw as CombatPlan;
}

export function loadCombatPlan(): CombatPlan | null {
  try {
    const raw = localStorage.getItem(COMBAT_PLAN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // P7: битый weeksData отбраковывается (раньше пропускался как есть)
    if (!isCombatPlanShape(parsed)) return null;
    return migrateCombatPlan(parsed);
  } catch {
    return null;
  }
}
