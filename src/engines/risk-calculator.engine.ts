/**
 * Legacy per-substance risk score (HealthDiary `computeRealHealthScore`:
 * pharmaRisk = 100 - result.score).
 *
 * Canonical source is PHARMA_DB (src/core/pharma-database.ts) — the same catalog
 * the Pharma screen and risk engines use. Ids are resolved through resolvePedAlias
 * (`tren_ace` → `tren_acet`, `turinabol` → `trena`, `sustanon250` → `sustanon`, …).
 * Раньше здесь читался MASTER_DB.substances (10 БАДов из substances.json с
 * верхним регистром id) — ни один ААС-id не находился, organLoad был пуст,
 * score всегда 100, а pharmaRisk в дневнике всегда 0.
 *
 * Axes and units:
 *  - 1 point = 1% of the legacy 0–100 risk budget; all loads are on this scale.
 *  - organLoad[system]: damage load from PHARMA_DB `linkedRisks` with
 *    direction 'up'/'both' — strength × 10 points (strength is the 0..1
 *    relative weight used across PHARMA_DB, same scale as score-pharma.ts
 *    strength × 30). `direction: 'down'` is axis suppression and is not added
 *    here as organ damage (the substance's `risks` texts are still flagged).
 *  - systemLoad[system]: total per-system load = organLoad[system] plus a
 *    structural exposure marker of 1 point for each system listed in
 *    `targetSystems` (a modeled substance that only suppresses an axis —
 *    e.g. primobolan — must not read as «healthy 100»). This is not a clinical
 *    dose/effect estimate; it only records canonical target coverage.
 *  - flags: substance `risks` texts (prefixed with canonical id), abnormal labs
 *    and unmodeled-substance notices.
 *  - risks: RiskEntry[] for abnormal labs (detected against canonical
 *    UCUM_MAP uln/lln after unit normalization) — same as before, where labs
 *    pushed risk entries; each adds a flat legacy 10-point penalty.
 *  - Unmodeled id (not in PHARMA_DB): no canonical fields exist, so we do not
 *    pretend it is healthy: deterministic conservative fallback = +10 points
 *    (the legacy per-risk unit) under `unknown`, plus an explicit flag. No
 *    medical numbers are invented for it.
 *  - totalRisk = Σ systemLoad + 10 × abnormal lab entries; score = clamp(100 - totalRisk).
 */
import { PHARMA_DB } from '../core/pharma-database';
import { resolvePedAlias } from '../data/ped-alias-map';
import { ucumInfo } from '../core/constants';
import { mapToUcumCode, readLabInUnit } from '../core/labs-mapping';
import { boundProvesSide } from '../core/lab-bound';
import type { LabPoint, RiskEntry } from '../core/types';

export interface RiskScoreResult {
  organLoad: Record<string, number>;
  systemLoad: Record<string, number>;
  totalRisk: number;
  flags: string[];
  score: number;
  risks: RiskEntry[];
}

const UNMODELED_FALLBACK_POINTS = 10;
const LAB_PENALTY_POINTS = 10;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function calculateRiskScore(substanceIds: string[], labs: LabPoint[] = []): RiskScoreResult {
  const organLoad: Record<string, number> = {};
  const systemLoad: Record<string, number> = {};
  const flags: string[] = [];
  const activeRisks: RiskEntry[] = [];

  // Нагрузка от веществ (канонические поля PHARMA_DB)
  for (const rawId of substanceIds || []) {
    if (typeof rawId !== 'string') continue;
    const raw = rawId.trim();
    if (!raw) continue;
    const id = resolvePedAlias(raw);
    const sub = PHARMA_DB[id];
    if (!sub) {
      // Нет канонического профиля: не возвращаем «здоровые» 100 баллов.
      organLoad.unknown = round1((organLoad.unknown || 0) + UNMODELED_FALLBACK_POINTS);
      flags.push(`${raw}: нет профиля в PHARMA_DB — риск не рассчитан, консервативно +${UNMODELED_FALLBACK_POINTS}`);
      continue;
    }
    for (const lr of sub.linkedRisks || []) {
      if (!lr || (lr.direction !== 'up' && lr.direction !== 'both')) continue;
      const strength = Number(lr.strength);
      if (!Number.isFinite(strength) || strength <= 0) continue;
      organLoad[lr.system] = round1((organLoad[lr.system] || 0) + strength * 10);
    }
    for (const sys of sub.targetSystems || []) {
      if (!sys) continue;
      systemLoad[sys] = round1((systemLoad[sys] || 0) + 1);
    }
    for (const r of sub.risks || []) {
      if (typeof r === 'string' && r.trim()) flags.push(`${id}: ${r.trim()}`);
    }
  }

  // systemLoad = organLoad + структурная экспозиция по targetSystems
  for (const [sys, val] of Object.entries(organLoad)) {
    systemLoad[sys] = round1((systemLoad[sys] || 0) + val);
  }

  // Корректировка по анализам: канон кода + единица через UCUM_MAP.
  for (const lab of labs || []) {
    if (!lab || typeof lab.code !== 'string') continue;
    const value = Number(lab.value);
    if (!Number.isFinite(value)) continue;
    const code = mapToUcumCode(lab.code);
    const info = ucumInfo(code);
    if (!info) continue;
    const unit = String(lab.unit || '').trim();
    // Без единицы значение уже в каноне склада (prefUnit); старый порог
    // `value > 100` удалён — он был бессмысленным для мг/дл, нмоль/л и т.п.
    // С единицей — только пересчёт в единицу нормы (`readLabInUnit`): несовместимую
    // величину (КФК-МВ нг/мл против нормы Е/л) не сравниваем с чужим порогом.
    const normalized = unit ? readLabInUnit(code, value, unit, info.prefUnit || '') : value;
    if (normalized === null || !Number.isFinite(normalized)) continue;
    // Граница бланка («>5», «<0.5») доказывает только одну сторону (`boundProvesSide`):
    // недоказанная сторона — не отклонение и не штраф.
    const side = boundProvesSide(
      lab.bound,
      normalized,
      Number.isFinite(info.lln) ? info.lln : undefined,
      Number.isFinite(info.uln) ? info.uln : undefined,
    );
    if (!side) continue;
    const high = side === 'high';
    const arrow = high ? '↑' : '↓';
    flags.push(`${code} ${arrow} (${normalized} ${info.prefUnit || ''})`.trim());
    activeRisks.push({
      id: code,
      title: `Отклонение: ${info.name || code}`,
      text: `${info.name || code}: ${normalized} ${info.prefUnit || ''} (референс ${info.lln}–${info.uln})`.trim(),
      level: 'MEDIUM',
      triggerType: 'lab',
    });
  }

  const substanceLoad = Object.values(systemLoad).reduce((a, b) => a + b, 0);
  const totalRisk = round1(substanceLoad + activeRisks.length * LAB_PENALTY_POINTS);
  const score = Math.min(100, Math.max(0, round1(100 - totalRisk)));

  return { organLoad, systemLoad, totalRisk, flags, score, risks: activeRisks };
}
