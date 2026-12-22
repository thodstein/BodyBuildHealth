/**
 * combat-storage.ts — сохранение планов единоборств (изолированно).
 */
import type { CombatPlan, CombatPlanSource } from './combat.types';
import { combatExplanationSummary } from './combat-explanations';
import { buildCombatPlan, MINOR_PED_ERROR, validateCombatPlan } from './combat-builder.engine';
import { finalizeCombatPlan } from './combat-finalize.engine';

const KEY = 'he_combat_plan_v1';
const LIST_KEY = 'he_combat_plans_v1';
/** Архив перезаписанных версий при коллизии id (readiness/facts/testWeekEvery
 *  не входят в id — см. §5 плана). Не «история планов», а страховка от потери. */
const ARCHIVE_KEY = 'he_combat_plan_archive_v1';
const ARCHIVE_CAP = 10;
// Связанные ключи плана (чистятся вместе с планом по planId)
const PAYLOAD_KEYS = ['he_combat_nutrition_payload', 'he_combat_cardio_payload'];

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
function sanitizeCombatPlanSource(raw: unknown): CombatPlanSource | undefined {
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

/** P2: сырой PED-контекст в снимке (peds или ключи pedDoses) — для минорного гейта. */
function hasRawCombatPedContext(snap: any): boolean {
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return false;
  if (Array.isArray(snap.peds) && snap.peds.some((p: any) => typeof p === 'string' && p.trim().length > 0)) {
    return true;
  }
  if (snap.pedDoses && typeof snap.pedDoses === 'object' && !Array.isArray(snap.pedDoses)) {
    if (Object.keys(snap.pedDoses).some((k) => String(k).trim().length > 0)) return true;
  }
  return false;
}

function writeWithQuotaFallback(list: CombatPlan[]): boolean {
  // P7: quota — режем список пополам до успеха (кап 20 → 10 → 5 → 1), честно без молчаливой потери текущего
  let cur = list.slice(0, 20);
  while (cur.length > 0) {
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(cur));
      return true;
    } catch {
      if (cur.length <= 1) return false;
      cur = cur.slice(0, Math.max(1, Math.floor(cur.length / 2)));
    }
  }
  return false;
}

function weeksSignature(weeks: any): string {
  const arr = Array.isArray(weeks) ? weeks : [];
  return JSON.stringify(
    arr.map((w: any) => ({
      week: w?.week,
      phase: w?.phase,
      deload: !!w?.deload,
      taper: !!w?.taper,
      testWeek: !!w?.testWeek,
      inSeason: !!w?.inSeason,
      postFight: !!w?.postFight,
      totalSets: w?.totalSets,
      sessions: (w?.sessions || []).map((s: any) => ({
        day: s?.day,
        sessionTag: s?.sessionTag,
        character: s?.character,
        exercises: (s?.exercises || []).map((e: any) => ({
          id: e?.id,
          sets: e?.sets,
          reps: e?.reps,
          weight: e?.weight,
          workSets: (e?.workSets || []).map((x: any) => [
            x?.weight,
            x?.reps,
            x?.rir,
            x?.pct,
            x?.holdSeconds,
            x?.targetVelocity,
          ]),
        })),
      })),
    })),
  );
}

export function saveCombatPlan(plan: CombatPlan, opts: { archive?: boolean } = {}): void {
  try {
    try {
      localStorage.setItem(KEY, JSON.stringify(plan));
    } catch {
      // текущий план важнее истории: квоту чистим за счёт списка, текущий пишем последним шансом
      try {
        localStorage.removeItem(LIST_KEY);
      } catch {
        /* no-op */
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(plan));
      } catch {
        return;
      }
    }
    const list: CombatPlan[] = loadCombatPlans();
    const idx = list.findIndex((p) => p.id === plan.id);
    if (idx >= 0) {
      // Коллизия id (readiness/дневниковый факт/testWeekEvery не в id): не
      // выбрасываем старую версию молча — кладём в bounded-архив, если
      // содержимое недель реально другое. Ручные правки (archive:false) архив
      // не засоряют — они не «другая сборка».
      try {
        const prev = list[idx];
        if (opts.archive !== false && prev && weeksSignature(prev.weeksData) !== weeksSignature(plan.weeksData)) {
          let archive: any[] = [];
          try {
            const raw = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]');
            if (Array.isArray(raw)) archive = raw;
          } catch {
            archive = [];
          }
          archive.push({ savedAt: new Date().toISOString(), reason: 'id-collision', plan: prev });
          localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive.slice(-ARCHIVE_CAP)));
        }
      } catch {
        /* архив — страховка, не блокер сохранения */
      }
      list[idx] = plan;
    } else list.unshift(plan);
    writeWithQuotaFallback(list);
  } catch {
    /* честно молчим только при полном провале — план живёт в памяти конструктора */
  }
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

function migrateCombatPlan(raw: any): CombatPlan {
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
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // P7: битый weeksData отбраковывается (раньше пропускался как есть)
    if (!isCombatPlanShape(parsed)) return null;
    return migrateCombatPlan(parsed);
  } catch {
    return null;
  }
}

export function loadCombatPlans(): CombatPlan[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    const list = Array.isArray(arr) ? arr : [];
    // P7: отбраковка битых записей списка
    return list.filter(isCombatPlanShape).map(migrateCombatPlan);
  } catch {
    return [];
  }
}

export function migrateAllCombatStorage(): void {
  try {
    const cur = loadCombatPlan();
    if (cur) localStorage.setItem(KEY, JSON.stringify(cur));
    const list = loadCombatPlans();
    if (list.length) localStorage.setItem(LIST_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {}
}

export function removeCombatPlan(id: string): void {
  try {
    const list = loadCombatPlans().filter((p) => p.id !== id);
    localStorage.setItem(LIST_KEY, JSON.stringify(list));
    const cur = loadCombatPlan();
    if (cur?.id === id) localStorage.removeItem(KEY);
    // P7: чистим связанные payload-ключи этого плана (питание/кардио), чужие планы не трогаем
    for (const k of PAYLOAD_KEYS) {
      try {
        const raw = localStorage.getItem(k);
        if (raw && JSON.parse(raw)?.planId === id) localStorage.removeItem(k);
      } catch {
        /* no-op */
      }
    }
  } catch {}
}

// ─── C-P1-6 / C-P2-4: JSON-бэкап одного плана (детерминированный, без timestamp) ──

export const COMBAT_PLAN_BACKUP_SCHEMA = 'combat-plan-backup-v1';

export interface CombatPlanJsonOptions {
  pretty?: boolean;
  /** Включать текстовую сводку пояснений (по умолчанию true). */
  includeExplanations?: boolean;
}

export type CombatPlanJsonParseResult = { ok: true; plan: CombatPlan } | { ok: false; error: string };

const BACKUP_DISCIPLINES = new Set(['boxing', 'mma', 'wrestling', 'kickboxing', 'general']);

/** Глубокая JSON-санитизация: undefined/function/символы отбрасываются,
 *  NaN/Infinity → null (в JSON нет NaN). Циклы → null. План не мутируется. */
function sanitizeJsonValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value === 'bigint') return String(value);
  if (Array.isArray(value)) {
    return value.map((v) => {
      const s = sanitizeJsonValue(v, seen);
      return s === undefined ? null : s;
    });
  }
  if (typeof value === 'object') {
    if (seen.has(value as object)) return null;
    seen.add(value as object);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const s = sanitizeJsonValue(v, seen);
      if (s !== undefined) out[k] = s;
    }
    seen.delete(value as object);
    return out;
  }
  return undefined;
}

/**
 * Детерминированный JSON одного плана: `{ schema, plan, source, explanationSummary? }`.
 * Без Date.now/createdAt — одинаковый план даёт одинаковую строку. `plan` проходит
 * JSON-санитизацию (нет undefined/NaN), поэтому `parseCombatPlanJson` возвращает
 * эквивалентный план (после migrateCombatPlan).
 */
export function buildCombatPlanJson(plan: CombatPlan, opts: CombatPlanJsonOptions = {}): string {
  const safePlan = sanitizeJsonValue(plan, new WeakSet<object>());
  const planObj = safePlan && typeof safePlan === 'object' && !Array.isArray(safePlan) ? (safePlan as any) : null;
  const payload: Record<string, unknown> = {
    schema: COMBAT_PLAN_BACKUP_SCHEMA,
    plan: planObj,
    source: planObj ? (planObj.source ?? null) : null,
  };
  if (opts.includeExplanations !== false) {
    try {
      const summary = combatExplanationSummary(plan);
      if (typeof summary === 'string' && summary.length) payload.explanationSummary = summary;
    } catch {
      /* пояснения — не блокер экспорта */
    }
  }
  return JSON.stringify(payload, null, opts.pretty ? 2 : undefined);
}

/**
 * Разбор JSON-бэкапа плана (raw plan или wrapper с `plan`). Ничего не пишет
 * в localStorage. Валидирует форму (`isCombatPlanShape`) + базовые
 * дисциплину/длину, затем прогоняет `migrateCombatPlan`.
 */
export function parseCombatPlanJson(text: string): CombatPlanJsonParseResult {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'Пустой JSON плана' };
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Некорректный JSON плана' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'JSON плана должен быть объектом' };
  }
  let rawPlan: any;
  let wrapperSource: any = null;
  const hasWrapperPlan = !!parsed.plan && typeof parsed.plan === 'object' && !Array.isArray(parsed.plan);
  if (parsed.schema !== undefined && parsed.schema !== COMBAT_PLAN_BACKUP_SCHEMA) {
    return { ok: false, error: `Неизвестная схема бэкапа: ${String(parsed.schema)}` };
  }
  if (hasWrapperPlan) {
    rawPlan = parsed.plan;
    wrapperSource = parsed.source ?? null;
  } else {
    rawPlan = parsed;
  }
  if (!isCombatPlanShape(rawPlan)) {
    return { ok: false, error: 'Некорректная структура плана (weeksData)' };
  }
  let plan: CombatPlan;
  try {
    plan = migrateCombatPlan(rawPlan);
  } catch {
    return { ok: false, error: 'Не удалось мигрировать план' };
  }
  if (!BACKUP_DISCIPLINES.has(String(plan.discipline))) {
    return { ok: false, error: `Неизвестная дисциплина плана: ${String(plan.discipline)}` };
  }
  const weeks = Number(plan.weeks);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
    return { ok: false, error: `Некорректная длина плана (weeks): ${String(plan.weeks)}` };
  }
  if (plan.weeksData.length !== weeks) {
    return { ok: false, error: `Число недель в weeksData (${plan.weeksData.length}) ≠ plan.weeks (${weeks})` };
  }
  // Wrapper and plan source are untrusted JSON: sanitize both so UI never gets
  // object/array notes or unknown keys; non-object source is dropped.
  const safePlanSource = sanitizeCombatPlanSource(plan.source);
  const safeWrapperSource = sanitizeCombatPlanSource(wrapperSource);
  const safeSource = safePlanSource ?? safeWrapperSource;
  if (safeSource) plan.source = safeSource;
  else delete plan.source;

  // P2: import does not trust saved `validation` (it can be forged in JSON):
  // rebuild the authoritative gates from inputSnapshot, then run structural
  // validation separately without trusting the stored result.
  const snap: any = plan.inputSnapshot;
  const ageRaw = Number(snap?.age);
  if (Number.isFinite(ageRaw) && ageRaw > 0 && ageRaw < 18 && hasRawCombatPedContext(snap)) {
    return { ok: false, error: `План не прошёл проверки безопасности: ${MINOR_PED_ERROR}` };
  }
  let rebuiltWarnings: string[] = [];
  let rebuiltErrors: string[] = [];
  if (snap !== undefined && snap !== null) {
    if (typeof snap !== 'object' || Array.isArray(snap)) {
      return { ok: false, error: 'Некорректный снимок входа плана (inputSnapshot)' };
    }
    try {
      const rebuilt = finalizeCombatPlan(buildCombatPlan(snap));
      rebuiltWarnings = Array.isArray(rebuilt?.validation?.warnings) ? rebuilt.validation.warnings : [];
      rebuiltErrors = Array.isArray(rebuilt?.validation?.errors) ? rebuilt.validation.errors : [];
    } catch {
      return { ok: false, error: 'Не удалось пересобрать проверки безопасности плана' };
    }
    if (rebuiltErrors.length) {
      return {
        ok: false,
        error: 'План не прошёл проверки безопасности: ' + rebuiltErrors.slice(0, 2).join('; '),
      };
    }
  }
  // Structural validation must not read forged warnings/errors back from the
  // imported payload, so clear validation before calling validateCombatPlan.
  delete plan.validation;
  let structural: { ok: boolean; warnings: string[]; errors: string[] };
  try {
    structural = validateCombatPlan(plan);
  } catch {
    return { ok: false, error: 'Не удалось проверить план' };
  }
  const errors = [...new Set([...rebuiltErrors, ...(structural.errors || [])])];
  const warnings = [...new Set([...rebuiltWarnings, ...(structural.warnings || [])])];
  if (errors.length) {
    return { ok: false, error: 'План не прошёл проверки безопасности: ' + errors.slice(0, 2).join('; ') };
  }
  plan.validation = { ok: errors.length === 0, warnings, errors };
  return { ok: true, plan };
}

/**
 * Импорт JSON-бэкапа: parse → saveCombatPlan(plan, { archive: false }). Ручной
 * импорт не засоряет архив коллизий id; результат — как у parseCombatPlanJson.
 */
export function importCombatPlanJson(text: string): CombatPlanJsonParseResult {
  const parsed = parseCombatPlanJson(text);
  if (!parsed.ok) return parsed;
  saveCombatPlan(parsed.plan, { archive: false });
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || saved.id !== parsed.plan.id) {
      return { ok: false, error: 'Не удалось сохранить план в локальное хранилище' };
    }
  } catch {
    return { ok: false, error: 'Не удалось проверить сохранение плана' };
  }
  return parsed;
}
