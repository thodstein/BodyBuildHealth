/**
 * Clinical Pathology Analyzer — Integration Engine
 *
 * Connects clinical-pathology-db.ts with existing drug-mapper.engine.ts.
 * Runs Hill + Monte Carlo + Sigmoid pipeline on the expanded 28-pathology database.
 *
 * Used by: PharmaScreen mapper tab, RiskScreen clinical subtab
 *
 * @module clinical-analyzer-engine
 */

import {
  CLINICAL_PATHOLOGIES, CLINICAL_MARKERS, COMPOUND_RISK_MAP, SYSTEM_GROUPS,
  type ClinicalPathology, type CompoundRiskMapping,
} from '../data/clinical-pathology-db';
import { ruAdjCount, ruForm, RU_ADJ_CRITICAL_M, RU_ADJ_HIGH, RU_RISKS } from './ru-plural';
import { readLabInUnit } from '../core/labs-mapping';
import { labStorageCode } from '../core/lab-storage-code';
import { resolvePedAlias } from '../data/ped-alias-map';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface UserMarker {
  code: string;
  value: number;
  /**
   * Проход 199: единица, в которой пришло число. Реестр патологий держит свою
   * (`CLINICAL_MARKERS[code].unit`, у ДГТ — нмоль/л), а склад отдаёт канон
   * (пг/мл): без единицы 500 пг/мл ДГТ считались 500 нмоль/л и любая запись
   * выглядела тяжёлой. Без поля число читается в единице реестра (как раньше).
   */
  unit?: string;
}

/** Маркер, который пришёл, но в единице реестра не читается (проход 199). */
export interface UnreadMarker {
  code: string;
  value: number;
  unit: string;
  expectedUnit: string;
}

export interface PathologyResult {
  pathologyId: string;
  pathologyName: string;
  systemName: string;
  systemIcon: string;
  hillScore: number;
  severity95: number;
  riskPercent: number;
  status: string;
  alertLevel: number; // 0-3
  markersUsed: string[];
  pharmaTriggers: string[];
  instrumental: string;
  contributingCompounds: string[];
}

export interface ClinicalAnalysisInput {
  compounds: string[];       // drug names from user's course
  markers: UserMarker[];     // lab values from user
  tWeeks: number;            // weeks on cycle
  weeksSinceLab: number;     // compliance penalty
  genetics: string[];        // patient genetics
  /** Л11 (фаза 2 женского слоя): женские ec50 гемато (HCT/Hb/RBC). Без sex — мужская база 1-в-1. */
  sex?: 'male' | 'female';
}

/**
 * Л11: женские ec50 гематологических маркеров — честный сепаратор.
 * Общая база (CLINICAL_MARKERS) НЕ меняется; женские значения = женские ULN
 * из единого лаб-слоя (HCT 48%, Hb 15.0 г/дл, RBC 5.2) — паритет с LAB_REFERENCES_FEMALE.
 */
const FEMALE_MARKER_EC50: Record<string, number> = {
  Hematocrit: 48,
  Hemoglobin: 15.0,
  RBC: 5.2,
};

export interface ClinicalAnalysisOutput {
  results: PathologyResult[];
  systems: {
    systemKey: string;
    systemName: string;
    icon: string;
    maxRisk: number;
    pathologies: PathologyResult[];
  }[];
  overallMaxRisk: number;
  requiredLabPanel: string[];
  requiredInstrumental: string[];
  markersAnalyzed: number;
  markersMissing: string[];
  /** Пришли, но в единице реестра не прочитались — не «в норме» и не «нет записи». */
  markersUnread: UnreadMarker[];
  summary: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// Hill function
// ═══════════════════════════════════════════════════════════════════════════

function hillScore(value: number, ec50: number, inverted: boolean): number {
  const x2 = value * value;
  const e2 = ec50 * ec50;
  return inverted ? e2 / (x2 + e2) : x2 / (e2 + x2);
}

// ═══════════════════════════════════════════════════════════════════════════
// Box-Muller normal noise
// ═══════════════════════════════════════════════════════════════════════════

function boxMuller(): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function monteCarlo95(hillVal: number, iterations = 10000): number {
  const results: number[] = [];
  for (let i = 0; i < iterations; i++) {
    results.push(Math.max(0, Math.min(1.2, hillVal + boxMuller() * 0.15)));
  }
  results.sort((a, b) => a - b);
  return results[Math.floor(iterations * 0.95)];
}

// ═══════════════════════════════════════════════════════════════════════════
// Sigmoid
// ═══════════════════════════════════════════════════════════════════════════

function logisticRisk(zTotal: number, k: number, zCrit: number): number {
  const exp = -k * (zTotal - zCrit);
  if (exp > 50) return 100;
  if (exp < -50) return 0;
  return 100 / (1 + Math.exp(exp));
}

function stratify(pct: number): { status: string; alertLevel: number } {
  if (pct >= 80) return { status: 'КРАСНАЯ ЗОНА — Немедленное вмешательство', alertLevel: 3 };
  if (pct >= 50) return { status: 'ОРАНЖЕВАЯ ЗОНА — Повышенный риск', alertLevel: 2 };
  if (pct >= 20) return { status: 'ЖЁЛТАЯ ЗОНА — Мониторинг', alertLevel: 1 };
  return { status: 'ЗЕЛЁНАЯ ЗОНА — Низкий риск', alertLevel: 0 };
}

// ═══════════════════════════════════════════════════════════════════════════
// Compound name normalization (match PHARMA_DB → COMPOUND_RISK_MAP)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Канонические id PHARMA_DB → профиль COMPOUND_RISK_MAP.
 * Явная таблица вместо подстрочных эвристик: `trena` — это туринабол
 * (17α-орал), а не тренболон; `sustanon`/`test_susp` — тестостерон;
 * `winny` (алиас → `stan`) — станозолол; `anadrol`/`superdrol`/`prim_enan`
 * сохраняют прежние ближайшие профили (дианобол/метилтриенолон/мастерон).
 * Столбцы профилей берутся из существующего COMPOUND_RISK_MAP без новых
 * клинических записей.
 */
const CANONICAL_COMPOUND_PROFILE: Record<string, string> = {
  // Тестостерон и смеси эфиров
  test_prop: 'testosterone', test_enan: 'testosterone', test_cyp: 'testosterone',
  test_undec: 'testosterone', test_susp: 'testosterone', sustanon: 'testosterone',
  // Тренболоны
  tren_acet: 'trenbolone', tren_enan: 'trenbolone', tren_hex: 'trenbolone',
  // 19-нор (нандролон/трестолон)
  npp: 'nandrolone', deca: 'nandrolone', trest_acet: 'nandrolone', trest_enan: 'nandrolone',
  // Болденон
  bold_undec: 'boldenone',
  // Примоболан/метенолон — ближайший профиль (как и раньше: masteron)
  prim_enan: 'masteron', methenolone_acetate: 'masteron',
  // Дростанолон/провирон
  drostanolone_prop: 'masteron', drostanolone_enan: 'masteron', mesterolone: 'masteron',
  // 17α-оралы: trena = туринабол (17α-алкилированный орал, профиль dianabol, НЕ trenbolone)
  methand: 'dianabol', trena: 'dianabol', anadrol: 'dianabol',
  superdrol: 'methyltrienolone',
  stan: 'stanozolol', oxan: 'oxandrolone', halo: 'halotestin',
  // Гормон роста / пептиды / инсулин / IGF-1
  hgh: 'growth_hormone',
  ins_short: 'insulin', ins_long: 'insulin', ins_aspart: 'insulin', ins_detemir: 'insulin',
  ghrp6: 'peptides_ghrp', ipamorelin: 'peptides_ghrp',
  cjc1295: 'peptides_ghrh', mk677: 'peptides_ghrh',
  igf1_lr3: 'igf1', igf1_des: 'igf1',
};

function normalizeCompoundName(name: string): string {
  if (!name) return '';
  const n = name.toLowerCase().trim();
  // Direct matches in COMPOUND_RISK_MAP
  if (COMPOUND_RISK_MAP[n]) return n;
  // Canonical PHARMA_DB id сначала через единый резолвер алиасов
  const canonical = resolvePedAlias(name);
  if (COMPOUND_RISK_MAP[canonical]) return canonical;
  if (CANONICAL_COMPOUND_PROFILE[canonical]) return CANONICAL_COMPOUND_PROFILE[canonical];
  // Free-text / легаси-имена, которых нет в alias-map (старые снапшоты)
  if (n.includes('test') || n.includes('sust') || n.includes('omnadren')) return 'testosterone';
  if (n.includes('tren') && !n.includes('trena') && !n.includes('turinabol')) return 'trenbolone';
  if (n === 'npp' || n === 'deca' || n.includes('nandrolone')) return 'nandrolone';
  if (n.includes('bold') || n === 'eq') return 'boldenone';
  if (n.includes('drostanolone') || n.includes('masteron')) return 'masteron';
  if (n.includes('prim') || n.includes('methenolone')) return 'masteron'; // closest match
  if (n === 'methand' || n.includes('dianabol') || n === 'dbol' || n === 'trena' || n.includes('turinabol')) return 'dianabol';
  if (n.includes('stan') || n.includes('winstrol') || n.includes('winny')) return 'stanozolol';
  if (n.includes('oxan') || n.includes('anavar')) return 'oxandrolone';
  if (n.includes('anadrol') || n.includes('oxymetholone')) return 'dianabol'; // closest
  if (n === 'halo' || n.includes('halotestin') || n.includes('fluoxymesterone')) return 'halotestin';
  if (n === 'superdrol' || n.includes('methyltrien') || n.includes('metribolone')) return 'methyltrienolone';
  if (n.includes('proviron') || n.includes('mesterolone')) return 'masteron';
  if (n.includes('hgh') || n.includes('growth') || n.includes('somatropin')) return 'growth_hormone';
  if (n.includes('insulin') || n.startsWith('ins_')) return 'insulin';
  if (n.includes('ghrp') || n.includes('hexarelin') || n.includes('ipamorelin')) return 'peptides_ghrp';
  if (n.includes('cjc') || n.includes('sermorelin') || n.includes('tesamorelin') || n.includes('mk677')) return 'peptides_ghrh';
  if (n.includes('igf')) return 'igf1';
  return n;
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Analysis Pipeline
// ═══════════════════════════════════════════════════════════════════════════

export function analyzeClinicalRisks(input: ClinicalAnalysisInput): ClinicalAnalysisOutput {
  if (!input) {
    return { results: [], systems: [], overallMaxRisk: 0, requiredLabPanel: [], requiredInstrumental: [], markersAnalyzed: 0, markersMissing: [], markersUnread: [], summary: 'Нет данных для анализа.' };
  }
  const results: PathologyResult[] = [];
  const markers = input.markers || [];
  // Проход 199: реестр патологий зовёт анализы по-английски (`Hematocrit`,
  // `Testosterone_Total`), склад — кодами (`HCT`, `TT`). Это один анализ под
  // двумя именами, и мост уже есть — `labStorageCode`. Без него панель
  // «гематокрит + гемоглобин + эритроциты» читала только RBC, а остальные
  // маркеры молча числились отсутствующими.
  const markerByCode = new Map<string, UserMarker>();
  for (const m of markers) {
    if (!m || typeof m.code !== 'string') continue;
    markerByCode.set(labStorageCode(m.code), m);
  }
  const markerCodes = new Set(markerByCode.keys());
  const markersUnread: UnreadMarker[] = [];

  // Collect required panels from user's compounds
  const requiredLab = new Set<string>();
  const requiredInst = new Set<string>();
  const rawCompounds = input.compounds || [];
  const normalizedCompounds = rawCompounds.map(normalizeCompoundName).filter(n => n && COMPOUND_RISK_MAP[n]);

  for (const c of normalizedCompounds) {
    const map = COMPOUND_RISK_MAP[c];
    if (map) {
      (map.labPanel || []).forEach(l => requiredLab.add(l));
      (map.instrumentalPanel || []).forEach(i => requiredInst.add(i));
    }
  }

  // Analyze each pathology
  for (const [id, pathology] of Object.entries(CLINICAL_PATHOLOGIES || {})) {
    // Find which markers the user has for this pathology
    const userMarkers: { code: string; value: number }[] = [];
    for (const mc of (pathology?.linkedMarkers || [])) {
      const found = markerByCode.get(labStorageCode(mc));
      if (!found) continue;
      const markerDef = CLINICAL_MARKERS[mc];
      if (!markerDef) continue;
      // Проход 199: число читается в единице реестра. Не прочиталось — маркер
      // не «в норме» и не «отсутствует»: он называется отдельным списком.
      const read = found.unit
        ? readLabInUnit(mc, found.value, found.unit, markerDef.unit)
        : found.value;
      if (read === null) {
        if (!markersUnread.some(u => u.code === mc)) {
          markersUnread.push({ code: mc, value: found.value, unit: found.unit || '', expectedUnit: markerDef.unit });
        }
        continue;
      }
      userMarkers.push({ code: mc, value: read });
    }

    if (userMarkers.length === 0) continue;

    // Hill scores for all matched markers
    const hillScores: number[] = [];
    for (const m of userMarkers) {
      const markerDef = CLINICAL_MARKERS[m.code];
      if (!markerDef) continue;
      // Л11: женский ec50 гемато (только sex=female; без sex — база 1-в-1).
      const ec50 = (input.sex === 'female' && FEMALE_MARKER_EC50[m.code] !== undefined)
        ? FEMALE_MARKER_EC50[m.code]
        : markerDef.ec50;
      hillScores.push(hillScore(m.value, ec50, markerDef.isInverted));
    }

    if (hillScores.length === 0) continue;

    // Worst-case Hill
    const maxHill = Math.max(...hillScores);

    // Monte Carlo 95th
    const sev95 = monteCarlo95(maxHill);

    // Genetic factor
    let genFactor = 1.0;
    const genetics = input.genetics || [];
    for (const g of genetics) {
      const gf = (pathology?.genetics || {})[g];
      if (gf) genFactor = Math.max(genFactor, gf);
    }

    // Compliance penalty
    const wsl = input.weeksSinceLab ?? 0;
    const compliancePenalty = wsl > 4
      ? Math.min(3.0, 1.0 + (wsl - 4) * 0.15)
      : 1.0;

    // Z_total
    const tw = input.tWeeks ?? 0;
    const zTotal = sev95 * Math.max(1, tw) * genFactor * compliancePenalty;

    // Sigmoid
    const kAgg = pathology?.kAggression ?? 1;
    const zCrit = (pathology?.zCrit && pathology.zCrit > 0) ? pathology.zCrit : 1;
    const riskPct = logisticRisk(zTotal, kAgg, zCrit);
    const { status, alertLevel } = stratify(riskPct);

    // Which user compounds trigger this pathology
    const contributingCompounds = normalizedCompounds.filter(c => {
      const map = COMPOUND_RISK_MAP[c];
      return map?.riskIds?.includes(id);
    });

    results.push({
      pathologyId: id,
      pathologyName: pathology?.name || id,
      systemName: pathology?.systemName || '',
      systemIcon: pathology?.systemIcon || '',
      hillScore: Math.round(maxHill * 100) / 100,
      severity95: Math.round(sev95 * 100) / 100,
      riskPercent: Math.round(riskPct * 10) / 10,
      status,
      alertLevel,
      markersUsed: userMarkers.map(m => m.code),
      pharmaTriggers: pathology?.pharmaTriggers || [],
      instrumental: pathology?.instrumentalVerification || '',
      contributingCompounds,
    });
  }

  // Sort by risk
  results.sort((a, b) => b.riskPercent - a.riskPercent);

  // ── Add drug-only pathologies (from compound mapping, no lab markers needed) ──
  const seenPathologyIds = new Set(results.map(r => r.pathologyId));
  const wsl2 = input.weeksSinceLab ?? 0;
  const compliancePenalty2 = wsl2 > 4
    ? Math.min(3.0, 1.0 + (wsl2 - 4) * 0.15)
    : 1.0;

  for (const compoundName of normalizedCompounds) {
    const riskMap = COMPOUND_RISK_MAP[compoundName];
    if (!riskMap) continue;

    for (const riskId of (riskMap.riskIds || [])) {
      if (seenPathologyIds.has(riskId)) continue;
      seenPathologyIds.add(riskId);

      const pathology = CLINICAL_PATHOLOGIES[riskId];
      if (!pathology) continue;

      const zCrit2 = (pathology.zCrit && pathology.zCrit > 0) ? pathology.zCrit : 1;
      const baseRisk = Math.min(40, Math.max(10, (15 / zCrit2) * 50));
      const tw2 = input.tWeeks ?? 0;
      const exposureMod = Math.min(1.5, 1 + (tw2 - 4) * 0.02);
      const drugRisk = Math.min(95, Math.round(baseRisk * exposureMod * compliancePenalty2 * 10) / 10);

      const { status, alertLevel } = stratify(drugRisk);

      results.push({
        pathologyId: riskId,
        pathologyName: pathology.name || riskId,
        systemName: pathology.systemName || '',
        systemIcon: pathology.systemIcon || '',
        hillScore: 0,
        severity95: 0,
        riskPercent: drugRisk,
        status,
        alertLevel,
        markersUsed: [],
        pharmaTriggers: pathology.pharmaTriggers || [],
        instrumental: pathology.instrumentalVerification || '',
        contributingCompounds: [compoundName],
      });
    }
  }

  // Re-sort after adding drug-only pathologies
  results.sort((a, b) => b.riskPercent - a.riskPercent);

  // Group by system
  const systemMap = new Map<string, PathologyResult[]>();
  for (const r of results) {
    const sysKey = (SYSTEM_GROUPS || []).find(g => (g.pathologyIds || []).includes(r.pathologyId))?.systemKey || 'other';
    if (!systemMap.has(sysKey)) systemMap.set(sysKey, []);
    systemMap.get(sysKey)!.push(r);
  }

  const systems = (SYSTEM_GROUPS || []).map(g => ({
    systemKey: g.systemKey,
    systemName: g.systemName,
    icon: g.icon,
    maxRisk: Math.max(0, ...(systemMap.get(g.systemKey) || []).map(r => r.riskPercent)),
    pathologies: systemMap.get(g.systemKey) || [],
  })).filter(s => s.pathologies.length > 0);

  // Markers missing (in DB but not in user's labs)
  const allLabMarkers = new Set<string>();
  for (const [, p] of Object.entries(CLINICAL_PATHOLOGIES || {})) {
    (p?.linkedMarkers || []).forEach(m => allLabMarkers.add(m));
  }
  const markersMissing = [...allLabMarkers].filter(m => !markerCodes.has(labStorageCode(m))).sort();

  // Summary: жёлтая зона (alertLevel 1, 20–50%) — тоже отклонение, а не «в норме».
  const criticalCount = results.filter(r => r.alertLevel >= 3).length;
  const highCount = results.filter(r => r.alertLevel === 2).length;
  const yellowCount = results.filter(r => r.alertLevel === 1).length;
  const drugOnlyCount = results.filter(r => r.markersUsed.length === 0).length;
  const unreadCount = markersUnread.length;
  // Непрочитанные маркеры (единица другой величины) — не «в норме» и не теряются,
  // когда уже есть красные/оранжевые/жёлтые находки: хвост дописывается в каждую
  // ветвь summary, иначе оценка выглядит полной.
  const unreadNote = unreadCount > 0 ? ` ${unreadCount} маркеров не прочитано.` : '';
  const summary = criticalCount > 0
    ? `🔴 ${ruAdjCount(criticalCount, RU_ADJ_CRITICAL_M, RU_RISKS)}, ${highCount} повышенных${yellowCount > 0 ? `, ${yellowCount} в жёлтой зоне` : ''}. ${drugOnlyCount > 0 ? `${drugOnlyCount} — оценка по препаратам (без анализов).` : ''} Требуется внимание.${unreadNote}`
    : highCount > 0
      ? `🟡 ${ruAdjCount(highCount, RU_ADJ_HIGH, RU_RISKS)}${yellowCount > 0 ? `, ${yellowCount} в жёлтой зоне` : ''}. ${drugOnlyCount > 0 ? `${drugOnlyCount} — по препаратам.` : ''} Рекомендуется коррекция.${unreadNote}`
      : yellowCount > 0
        ? `🟡 Жёлтая зона (20–50%): ${yellowCount} ${ruForm(yellowCount, RU_RISKS)} — мониторинг.${drugOnlyCount > 0 ? ` ${drugOnlyCount} — по препаратам.` : ''}${unreadNote}`
        : drugOnlyCount > 0
          ? `📋 ${drugOnlyCount} патологий оценено по препаратам. Сдайте анализы для точного прогноза.${unreadNote}`
          : results.length === 0
            ? (unreadCount > 0
              ? `⚠️ ${unreadCount} маркеров не прочитано в единице реестра — оценка не выполнена.`
              : '📋 Нет данных для оценки: сдайте анализы.')
            : unreadCount > 0
              ? `⚠️ Отклонений по прочитанным маркерам не выявлено, но ${unreadCount} маркеров не прочитано — оценка неполная.`
              : `✅ Все показатели в норме.`;

  return {
    results,
    systems,
    overallMaxRisk: results.length > 0 ? results[0].riskPercent : 0,
    requiredLabPanel: [...requiredLab].sort(),
    requiredInstrumental: [...requiredInst].sort(),
    markersAnalyzed: new Set(results.flatMap(r => r.markersUsed || [])).size,
    markersMissing,
    markersUnread,
    summary,
  };
}
