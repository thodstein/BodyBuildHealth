/**
 * strength-sport-planview-helpers.ts — module-level хелперы StrengthSportPlanView
 * (вынесены из StrengthSportPlanView.tsx без изменения поведения).
 */
import type { CSSProperties } from 'react';
import { canonicalPlanLogs } from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { SSessionSetLog } from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { basePmFallbackKey, SS_EX_META } from '../../../engines/strength-sport/strength-sport-pool.engine';
import { isBodyweightExerciseSS } from '../../../engines/strength-sport/strength-sport-load-model';
import {
  SS_PAIN_LOG_KEY,
  assessPainSS,
  assessRedFlagsSS,
  evaluateReturnCriteriaSS,
  scaleUpGateSS,
  type PainCheckInputSS,
  type RedFlagsSS,
  type ReturnCriteriaSSInput,
} from '../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { PHASE_RU, SESSION_TAG_RU, TEXT_2, ruLabel } from './StrengthUI';
import { SS_SM_EVENT_KEYS, SS_WL_ALL_LIFTS } from './strength-sport-wizard-nav';

export const sessionTagRu = (t: string) => SESSION_TAG_RU[t] || t;

const CONTEST_STRATEGY_RU: Record<string, string> = {
  conservative: 'осторожная',
  balanced: 'сбалансированная',
  aggressive: 'агрессивная',
};
export const contestStrategyRu = (s: unknown): string => {
  const key = String(s ?? 'balanced');
  return CONTEST_STRATEGY_RU[key] || key;
};

/** Волна 6: подпись фазы/типа недели для таблицы сравнения. */
export function weekComparePhaseLabel(row: { phase: string; deload: boolean; taper: boolean }): string {
  const base = ruLabel(PHASE_RU, row.phase) || '—';
  const extras: string[] = [];
  if (row.deload) extras.push('разгрузка');
  if (row.taper) extras.push('тапер');
  return extras.length ? `${base} · ${extras.join(' · ')}` : base;
}

export function signedDelta(n: number): string {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return `${v > 0 ? '+' : ''}${v}`;
}

/** Волна 14 (ревью): сигнатура недель плана — отличить нашу пересборку остатка от внешней правки. */
export function planWeeksSignature(p: StrengthSportPlan): string {
  return JSON.stringify([p.id, p.weeksData]);
}

/** Волна 15 (ревью): общий ключ подтверждения демо-весов PlanView ↔ Constructor (значение — plan.id). */
export const SS_DEMO_ACK_STORAGE_KEY = 'he_ss_demo_ack_v1';
/** Волна 15 (ревью): честная строка после явного применения калибровки ПМ. */
export const PM_CALIBRATION_APPLIED_TEXT = 'ПМ применены к текущему плану и синхронизируются с мастером.';
/** Волна 20 (B-25): честный статус, если факт журнала изменился после применённой пересборки. */
export const REPLAN_FACT_STALE_TEXT = 'Факт журнала изменился после пересборки — можно пересобрать остаток ещё раз.';

/**
 * Волна 20 (B-25): детерминированный отпечаток факта журнала плана.
 * Берёт канонические записи этого planId (canonicalPlanLogs) и смешивает число записей,
 * max ts и состав (id/ts/нагрузка/made/порядок): новый, исправленный или удалённый лог
 * меняет отпечаток, чужие planId и проигравшие дубли — нет. План-маркер [sig:…] не трогается.
 */
export function planLogsFactSig(plan: StrengthSportPlan, logs: SSessionSetLog[]): string {
  try {
    const rows = canonicalPlanLogs(plan, logs);
    let maxTs = -Infinity;
    let hash = 0;
    for (let i = 0; i < rows.length; i++) {
      const row: any = rows[i];
      if (!row || typeof row !== 'object') continue;
      const rawTs = Number(row.ts);
      const ts = Number.isFinite(rawTs) ? rawTs : null;
      if (ts !== null && ts > maxTs) maxTs = ts;
      const seed = `${ts ?? ''}|${String(row.id ?? '')}|${String(row.exerciseId ?? '')}|${Number(
        row.setIndex ?? 0,
      )}|${Number(row.actualWeightKg ?? 0)}|${Number(row.actualReps ?? 0)}|${row.made ? 1 : 0}|${i}`;
      for (let c = 0; c < seed.length; c++) hash = (Math.imul(hash, 31) + seed.charCodeAt(c)) | 0;
      hash = (Math.imul(hash, 31) + i) | 0;
    }
    return `${rows.length}:${Number.isFinite(maxTs) ? maxTs : 'x'}:${hash}`;
  } catch {
    return 'err';
  }
}

/**
 * Волна 20 (B-17): фильтр сессий в панели копирования упражнения.
 * Понимает «нед 2»/«неделя 2»/«week 2»/«w2», «день 3»/«дн 3»/«day 3»/«d3», тег (raw и RU-подпись);
 * пустой запрос — все сессии; несколько токенов — каждый должен совпасть.
 */
export function copySessionMatchesFilter(week: number, day: number, tag: string, query: string): boolean {
  const raw = String(query ?? '')
    .trim()
    .toLowerCase();
  if (!raw) return true;
  const tagStr = String(tag ?? '');
  const tokens = raw.split(/\s+/).filter(Boolean);
  let wantWeek: number | null = null;
  let wantDay: number | null = null;
  const rest: string[] = [];
  const stripNum = (s: string) => s.replace(/[.,;:]/g, '');
  for (let i = 0; i < tokens.length; i++) {
    const tok = stripNum(tokens[i]);
    if (!tok) continue;
    const nextRaw = i + 1 < tokens.length ? stripNum(tokens[i + 1]) : '';
    if (/^(?:нед|неделя|неделю|недели|week|wk)$/.test(tok)) {
      if (/^\d+$/.test(nextRaw)) {
        wantWeek = Number(nextRaw);
        i += 1;
        continue;
      }
      rest.push('нед');
      continue;
    }
    if (/^(?:день|дня|дней|дню|дн|day)$/.test(tok)) {
      if (/^\d+$/.test(nextRaw)) {
        wantDay = Number(nextRaw);
        i += 1;
        continue;
      }
      rest.push('день');
      continue;
    }
    const wOnly = /^(?:нед|неделя|w|week|wk)(\d+)$/.exec(tok);
    if (wOnly) {
      wantWeek = Number(wOnly[1]);
      continue;
    }
    const dOnly = /^(?:день|дня|дн|d|day)(\d+)$/.exec(tok);
    if (dOnly) {
      wantDay = Number(dOnly[1]);
      continue;
    }
    rest.push(tok);
  }
  if (wantWeek !== null && wantWeek !== week) return false;
  if (wantDay !== null && wantDay !== day) return false;
  if (rest.length === 0) return true;
  const hay = `нед ${week} неделя ${week} день ${day} дн ${day} ${tagStr} ${sessionTagRu(tagStr)}`.toLowerCase();
  return rest.every((t) => hay.includes(t));
}
/** Волна 17 (P2-5): почему кнопки повышения заблокированы safety-сигналом (стоп/осторожно). */
export const SAFETY_RAISE_HINT = 'Повышение отложено по безопасности/боли — см. блок Закрытый цикл';

/**
 * Волна 16 (P2-3): сохранённая отметка боли/красные флаги (SS_PAIN_LOG_KEY) →
 * safety для closed-loop. Поддерживает формат PainLogState (плоский объект) и
 * { input, flags }; битый/пустой JSON → null (отметки нет — safety не передаём).
 */
export function savedPainSafetySS(): { level: 'ok' | 'caution' | 'stop'; reason: string } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SS_PAIN_LOG_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const inputSrc: any = o.input && typeof o.input === 'object' && !Array.isArray(o.input) ? o.input : o;
    const f: any = o.flags && typeof o.flags === 'object' && !Array.isArray(o.flags) ? o.flags : {};
    const painInput: PainCheckInputSS = {
      location: inputSrc.location,
      during010: inputSrc.during010 ?? null,
      nextMorning010: inputSrc.nextMorning010 ?? null,
      nightPain: inputSrc.nightPain === true,
      sharp: inputSrc.sharp === true,
      weeksRising: inputSrc.weeksRising === true,
    };
    const flags: RedFlagsSS = {
      acutePain: f.acutePain === true,
      swelling: f.swelling === true,
      numbness: f.numbness === true,
      jointClickPain: f.jointClickPain === true,
    };
    const criteriaInput: ReturnCriteriaSSInput = {
      painDuringLoad: painInput.during010 ?? null,
      painNextMorning: painInput.nextMorning010 ?? null,
      morningStiffness:
        inputSrc.morningStiffness === 'better' ||
        inputSrc.morningStiffness === 'same' ||
        inputSrc.morningStiffness === 'worse'
          ? inputSrc.morningStiffness
          : null,
      plyoTolerated: inputSrc.plyoTolerated === true ? true : inputSrc.plyoTolerated === false ? false : null,
    };
    const pain = assessPainSS(painInput);
    const flagsRes = assessRedFlagsSS(flags);
    const criteria = evaluateReturnCriteriaSS(criteriaInput);
    // Стоп по безопасности/боли: red-боль, hard red flags или проваленные критерии
    // возврата (утренняя скованность растёт / плиометрика не переносится) — как в
    // StrengthPainAdvisoryCard, без дублирования порогов.
    const gate = scaleUpGateSS({ pain: painInput, flags, returnCriteria: criteriaInput });
    if (gate.level === 'stop' || flagsRes.blocked || pain.level === 'red' || criteria.blocked) {
      const reasons: string[] = [];
      if (flagsRes.blocked) reasons.push(flagsRes.text);
      if (pain.level === 'red') reasons.push(pain.text);
      if (criteria.blocked) {
        const failed = criteria.criteria
          .filter((c) => c.state === 'not_met')
          .map((c) => c.label)
          .join(', ');
        reasons.push(`критерии возврата не выполнены${failed ? `: ${failed}` : ''}`);
      }
      return { level: 'stop', reason: reasons.filter(Boolean).join(' · ') };
    }
    if (pain.level === 'yellow') return { level: 'caution', reason: pain.text };
    const morningRaw = painInput.nextMorning010;
    const morningUnmeasured =
      morningRaw == null ||
      (typeof morningRaw === 'number'
        ? !Number.isFinite(morningRaw)
        : String(morningRaw).trim() === '' || !Number.isFinite(Number(morningRaw)));
    // Зелёная боль без замера утра — прогрессию не разрешаем «вслепую» (правило Silbernagel).
    if (pain.level === 'green' && morningUnmeasured) {
      return { level: 'caution', reason: `утро не замерено — ${pain.text}` };
    }
    // Мягкий красный флаг (например, щелчки с болью) не даёт stop, но повышение откладываем.
    if (flagsRes.active) {
      const itemsText = flagsRes.items.join(', ');
      return { level: 'caution', reason: `красный флаг: ${itemsText} — повышение отложить` };
    }
    return null;
  } catch {
    return null;
  }
}

export const compareRowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1.3fr 1fr 1fr 0.9fr',
  gap: 6,
  alignItems: 'center',
  fontSize: 11.5,
  color: TEXT_2,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 8,
  padding: '8px 10px',
  fontVariantNumeric: 'tabular-nums',
};

/**
 * Фактический список placeholder-ПМ по упражнениям недель; без недель —
 * fallback на устаревшее поле плана. Поле плана не мутируется.
 */
export function collectPlaceholderWorkMax(p: StrengthSportPlan | null | undefined): string[] {
  if (!p) return [];
  const out = new Set<string>();
  let sawWeek = false;
  for (const wk of p.weeksData || []) {
    sawWeek = true;
    for (const s of wk.sessions || []) {
      for (const ex of s.exercises || []) {
        if (isBodyweightExerciseSS(ex.id)) continue;
        if (!Object.prototype.hasOwnProperty.call(SS_EX_META, ex.id)) continue;
        const k = basePmFallbackKey(ex.id, p.workMax || {});
        if (k) out.add(k);
      }
    }
  }
  if (sawWeek) return [...out].sort();
  return Array.isArray((p as any).usedPlaceholderWorkMax)
    ? ((p as any).usedPlaceholderWorkMax as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
}

/** Режимная релевантность ключа ПМ — как в buildSSReadinessChecks (wizard-nav). */
export function isModeWorkMaxKey(mode: 'weightlifting' | 'strongman' | 'hybrid', key: string): boolean {
  const wl = (SS_WL_ALL_LIFTS as readonly string[]).includes(key);
  const sm = (SS_SM_EVENT_KEYS as readonly string[]).includes(key) || key === 'backSquat' || key === 'deadlift';
  if (mode === 'strongman') return sm;
  if (mode === 'hybrid') return wl || sm;
  return wl;
}

const MEDLEY_CARRY_IDS = [
  'yoke_walk',
  'farmers_walk_heavy',
  'frame_carry',
  'husafell_carry',
  'sandbag_carry',
  'zercher_carry',
];
const MEDLEY_STONE_IDS = ['atlas_stone_load', 'sandbag_load', 'stone_lift', 'sandbag_shoulder', 'keg_toss'];

/**
 * События/медли для EventCard: первая неделя, где есть event_day с переносками/камнем;
 * уникальные id (не дублируются). Раньше бралась только weeksData[0] — при event_day
 * в другой неделе карточка оставалась пустой.
 */
export function medleyEventsForPlan(plan: StrengthSportPlan): Array<{
  id: string;
  label: string;
  distanceM: number;
  timeCapS: number;
  weight?: number;
}> {
  for (const wk of plan?.weeksData || []) {
    const ev = (wk.sessions || []).find(
      (s) =>
        s.sessionTag === 'event_day' &&
        (s.exercises || []).some((e) => MEDLEY_CARRY_IDS.includes(e.id) || MEDLEY_STONE_IDS.includes(e.id)),
    );
    if (!ev) continue;
    const carries = (ev.exercises || []).filter((e) => MEDLEY_CARRY_IDS.includes(e.id)).slice(0, 2);
    const stones = (ev.exercises || []).filter((e) => MEDLEY_STONE_IDS.includes(e.id)).slice(0, 1);
    const seen = new Set<string>();
    const out: Array<{ id: string; label: string; distanceM: number; timeCapS: number; weight?: number }> = [];
    for (const e of [...carries, ...stones]) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      out.push({
        id: e.id,
        label: e.name,
        distanceM: (e.workSets?.[0] as any)?.distanceM ?? (e.id.includes('yoke') ? 20 : 40),
        timeCapS: (e.workSets?.[0] as any)?.timeCapS ?? 60,
        weight: e.weight,
      });
    }
    if (out.length > 0) return out;
  }
  return [];
}
