/**
 * bb-provenance.ts — детерминированный провенанс и трассировка решений ББ-авто (M-02, 2026-12-21).
 *
 * Инварианты:
 *  - никаких `Date.now()`/`Math.random()` — одинаковый вход + версия алгоритма → одинаковые
 *    `inputSnapshotHash` и `planId`;
 *  - каноническая сериализация сортирует ключи и отбрасывает `undefined`/функции;
 *  - модуль не тянет UI/DOM — безопасен в Web Worker.
 */
import {
  bbEvidenceCitation,
  bbEvidenceEntry,
  bbEvidenceLevelLabelRu,
  bbEvidenceSourceLine,
} from './bb-evidence-registry';
import { methodologySpecFor } from './bb-methodology-spec';

export const BB_PLAN_PROVENANCE_SCHEMA = 'bb-plan-provenance-v1';
export const BB_AUTO_ALGORITHM_VERSION = 'bb-auto-2026.12';

export type BBPlanSourceKind = 'bb_auto_generic' | 'bb_auto_program' | 'bb_auto_cycle' | 'legacy' | 'unknown';

export interface BBPlanProvenance {
  schema: typeof BB_PLAN_PROVENANCE_SCHEMA;
  source: BBPlanSourceKind;
  mode?: string;
  programId?: string;
  cycleId?: string;
  algorithmVersion: string;
  inputSnapshotHash: string;
  planId: string;
}

export interface BBDecisionTraceItem {
  key: string;
  labelRu: string;
  value: string;
  reasonRu: string;
  evidenceId?: string;
}

/** Стабильная каноническая сериализация (сортировка ключей, без undefined/функций). */
export function stableCanonicalStringify(value: unknown, depth = 0): string {
  if (depth > 12) return '"[max-depth]"';
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'function' || typeof value === 'symbol') return 'null';
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableCanonicalStringify(v, depth + 1)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined && typeof obj[k] !== 'function' && typeof obj[k] !== 'symbol')
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableCanonicalStringify(obj[k], depth + 1)}`).join(',')}}`;
  }
  return 'null';
}

/** Детерминированный 64-битный FNV-1a-подобный хеш (две 32-битные половины → 16 hex). */
export function hashBBStable(input: unknown): string {
  const s = typeof input === 'string' ? input : stableCanonicalStringify(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i * 31) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}

export interface BuildBBProvenanceOpts {
  source: BBPlanSourceKind;
  mode?: string;
  programId?: string;
  cycleId?: string;
  /** Канонизируемый вход/снапшот (сортировка ключей — стабильно). */
  inputSnapshot?: unknown;
  /** Доп. детерминированные поля, влияющие на идентичность плана. */
  extra?: Record<string, unknown>;
}

export function buildBBPlanProvenance(opts: BuildBBProvenanceOpts): BBPlanProvenance {
  const payload = {
    schema: BB_PLAN_PROVENANCE_SCHEMA,
    version: BB_AUTO_ALGORITHM_VERSION,
    source: opts.source,
    mode: opts.mode,
    programId: opts.programId,
    cycleId: opts.cycleId,
    inputSnapshot: opts.inputSnapshot,
    extra: opts.extra,
  };
  const inputSnapshotHash = hashBBStable(payload);
  return {
    schema: BB_PLAN_PROVENANCE_SCHEMA,
    source: opts.source,
    ...(opts.mode ? { mode: opts.mode } : {}),
    ...(opts.programId ? { programId: opts.programId } : {}),
    ...(opts.cycleId ? { cycleId: opts.cycleId } : {}),
    algorithmVersion: BB_AUTO_ALGORITHM_VERSION,
    inputSnapshotHash,
    planId: `bb-${inputSnapshotHash.slice(0, 16)}`,
  };
}

interface PlanLike {
  pattern?: { id?: string; name?: string };
  goal?: string;
  level?: string;
  weeks?: Array<{ week?: number; phase?: string; deload?: boolean }>;
  methodology?: string;
  volumeGoal?: string;
  volumeRamp?: string;
  volumeWave?: boolean;
  mrvMultiplier?: number;
  maxWorkingSets?: number;
  onCourse?: boolean;
  pedAdaptation?: { activePEDs?: string[]; combinedMrvMultiplier?: number };
  specializationSchedule?: { active?: boolean; blocks?: unknown[] };
  priorityMuscles?: string[];
  planStartWeek?: string;
  inputSnapshot?: Record<string, unknown>;
  bestIntervals?: unknown;
  [key: string]: unknown;
}

/**
 * Трассировка ключевых решений плана «почему так» с id реестра доказательности.
 * Не заменяет подробные rationale — это компактный машинно-читаемый слой.
 */
export function buildBBDecisionTrace(
  plan: PlanLike,
  opts?: { source?: BBPlanSourceKind; mode?: string; programId?: string },
): BBDecisionTraceItem[] {
  const trace: BBDecisionTraceItem[] = [];
  const patternName = plan.pattern?.name || plan.pattern?.id || 'сплит';
  trace.push({
    key: 'split',
    labelRu: 'Сплит и распределение дней',
    value: String(patternName),
    reasonRu:
      'Сплит подобран под цель, дни/нед, уровень и оборудование; порядок упражнений и частота при равном объёме — не «магия роста», а способ распределить объём.',
    evidenceId: 'exercise_order_small_effect',
  });
  if (plan.goal) {
    trace.push({
      key: 'goal',
      labelRu: 'Цель',
      value: String(plan.goal),
      reasonRu:
        plan.goal === 'cut'
          ? 'Дефицит снижает переносимый объём; guardrail темпа 0.5–1%/нед и белок 1.6–2.4 г/кг — ориентиры, не назначение.'
          : plan.goal === 'recomp'
            ? 'Рекомпозиция возможна, но скромнее у тренированных/стройных; объём ×0.92 — эвристика.'
            : plan.goal === 'mass'
              ? 'Профицит поддерживает рост, но «оптимальные 250–500 ккал» не валидированы — ориентир, не догма.'
              : 'Цель задаёт множители объёма и фаз — практическая эвристика движка.',
      evidenceId: 'body_recomposition',
    });
  }
  trace.push({
    key: 'volume',
    labelRu: 'Объём и MEV/MAV/MRV',
    value: `${plan.volumeGoal || 'MAV'}${plan.mrvMultiplier ? ` · MRV×${Number(plan.mrvMultiplier).toFixed(2)}` : ''}${plan.maxWorkingSets ? ` · кап ${plan.maxWorkingSets} сетов/сессию` : ''}`,
    reasonRu:
      'Стартовый ориентир 12–20 сетов/мышцу/нед и ≥10 — из обзоров; конкретные MEV/MAV/MRV и капы — практическая эвристика с индивидуальной калибровкой.',
    evidenceId: 'volume_start_range',
  });
  const meth = String(plan.methodology || 'compound_first');
  const spec = methodologySpecFor(meth);
  trace.push({
    key: 'methodology',
    labelRu: 'Методика порядка/протокола',
    value: spec.labelRu,
    reasonRu: spec.honestNote,
    evidenceId: `meth_${spec.id}`,
  });
  const phaseWeeks = (plan.weeks || []).map((w) => String(w.phase || (w.deload ? 'deload' : 'accumulation')));
  const deloadCount = phaseWeeks.filter((p) => p === 'deload').length;
  trace.push({
    key: 'periodization',
    labelRu: 'Периодизация мезоцикла',
    value: `${phaseWeeks.length} нед: ${[...new Set(phaseWeeks)].join(' → ') || 'accumulation'}${plan.volumeWave ? ' · волна объёма' : ''}${plan.volumeRamp ? ` · вход ${plan.volumeRamp}` : ''}`,
    reasonRu:
      'При уравненном объёме периодизация не меняет гипертрофию, но может помогать силе (UP/DUP); делод — инструмент утомления с низким уровнем доказательности (РКИ только у новичков).',
    evidenceId:
      deloadCount > 0 || plan.inputSnapshot?.autoDeload ? 'deload_weak_evidence' : 'periodization_hypertrophy',
  });
  trace.push({
    key: 'rir_rest',
    labelRu: 'Усилие и отдых',
    value: 'RIR 1–3 (база), отдых 90–180 с (база)',
    reasonRu:
      'Отказ не обязателен при достаточном объёме; RIR 1–3/скоростная потеря 25–40% — ориентир; отдых >60–90 с не хуже короткого.',
    evidenceId: 'proximity_to_failure',
  });
  const pedActive = !!(
    plan.onCourse ||
    plan.pedAdaptation?.activePEDs?.length ||
    (plan.inputSnapshot?.peds as string[] | undefined)?.length
  );
  if (pedActive) {
    trace.push({
      key: 'ped',
      labelRu: 'ПЭД-контекст',
      value:
        (plan.pedAdaptation?.activePEDs || (plan.inputSnapshot?.peds as string[]) || []).join(', ') ||
        'контекст активного курса',
      reasonRu:
        'PED-слой — только контекст и harm-reduction, не назначение и не оптимизация дозировок; коэффициенты MRV/tEq — эвристики, вред здоровью реален.',
      evidenceId: 'ped_harms',
    });
  }
  const snap = plan.inputSnapshot || {};
  if (snap.cycleDay != null || snap.cycleVolumeOptIn) {
    trace.push({
      key: 'menstrual_cycle',
      labelRu: 'Женский цикл',
      value: snap.cycleVolumeOptIn ? 'модуляция объёма включена (opt-in)' : 'модуляция выключена (по умолчанию ×1.0)',
      reasonRu:
        'Влияние фазы цикла тривиально/неоднозначно, качество доказательств низкое — поправка только по осознанному opt-in, не автоматически.',
      evidenceId: 'menstrual_cycle',
    });
  }
  if (opts?.source) {
    trace.push({
      key: 'source',
      labelRu: 'Источник плана',
      value: opts.programId
        ? `${opts.source}: ${opts.programId}`
        : `${opts.source}${opts.mode ? ` (${opts.mode})` : ''}`,
      reasonRu:
        opts.source === 'bb_auto_program'
          ? 'Готовая программа из библиотеки/цикла: faithful — дословно с safety-фильтрами; adapt — с добором слабых групп.'
          : 'Автогенерация по параметрам пользователя детерминированным движком (без RNG/времени).',
    });
  }
  return trace;
}

/** Прикрепить провенанс/трассу/id к плану (мутация объекта плана — как и остальные проходы движка). */
export function attachBBProvenance<T extends Record<string, any>>(
  plan: T,
  opts: BuildBBProvenanceOpts & {
    decisionTraceOpts?: { source?: BBPlanSourceKind; mode?: string; programId?: string };
  },
): T {
  const provenance = buildBBPlanProvenance(opts);
  const target = plan as Record<string, any>;
  target.provenance = provenance;
  target.id = provenance.planId;
  target.decisionTrace = buildBBDecisionTrace(plan as unknown as PlanLike, opts.decisionTraceOpts || opts);
  return plan;
}

export function buildBBPlanProvenanceLines(plan: Record<string, any> | null | undefined): string[] {
  const p = plan?.provenance as BBPlanProvenance | undefined;
  if (!p) return ['Происхождение не записано (legacy-план или импорт без провенанса).'];
  const lines = [
    `Источник: ${p.source}${p.mode ? ` · режим ${p.mode}` : ''}${p.programId ? ` · программа ${p.programId}` : ''}${p.cycleId ? ` · цикл ${p.cycleId}` : ''}`,
    `Версия алгоритма: ${p.algorithmVersion}`,
    `ID плана: ${p.planId}`,
    `Хеш входа (inputSnapshotHash): ${p.inputSnapshotHash}`,
    'Детерминизм: одинаковый вход и версия → одинаковый id; без RNG/времени.',
  ];
  return lines;
}

export function buildBBPlanEvidenceAppendix(plan: Record<string, any> | null | undefined): string[] {
  const out: string[] = [];
  const trace = Array.isArray(plan?.decisionTrace) ? (plan!.decisionTrace as BBDecisionTraceItem[]) : [];
  if (trace.length) {
    out.push('Ключевые решения и доказательная база:');
    for (const t of trace) {
      const src = t.evidenceId ? bbEvidenceSourceLine(t.evidenceId) : '';
      out.push(
        `• ${t.labelRu}: ${t.value} — ${t.reasonRu}${t.evidenceId ? ` [${t.evidenceId}]` : ''}${src ? ` · ${src}` : ''}`,
      );
    }
  } else {
    out.push('Трассировка решений отсутствует (legacy-план).');
  }
  const rationale = Array.isArray(plan?.rationale) ? (plan!.rationale as string[]) : [];
  if (rationale.length) {
    out.push('', 'Логика плана (rationale):');
    for (const line of rationale) out.push(`• ${line}`);
  }
  const ids = new Set<string>();
  if (trace.length) for (const t of trace) if (t.evidenceId) ids.add(t.evidenceId);
  out.push('', 'Реестр доказательности (использованные записи):');
  if (!ids.size) out.push('• нет данных (записи реестра не привязаны)');
  for (const id of [...ids].sort()) {
    const e = bbEvidenceEntry(id);
    if (e) out.push(`• [${e.id}] ${bbEvidenceLevelLabelRu(e.level)} — ${e.claimRu} (${bbEvidenceCitation(e)})`);
    else out.push(`• [${id}] нет данных`);
  }
  return out;
}
