/**
 * StrengthSportPlanView.tsx — шаг «План» конструктора ТА/стронг (вынесен из StrengthSportConstructor для декомпозиции).
 * Презентационный слой: сводка, гант, попытки, контест, кондиция, heatmap, medley, недели, годовой, экспорты.
 * Логика (сборка, правки, годовые пересборки) — колбэки из конструктора; движки не тронуты.
 * Волна 21 (F-7): суперсеты — кнопка superset-toggle в ex-actions (связать со следующим /
 * разъединить; у последнего упражнения без группы disabled) и бейдж superset-badge на карточке.
 * Волна 22 (F-7): superset-add-next — у упражнения в группе добавить следующее упражнение
 * сессии в ту же группу (лимит SUPERSET_MAX_MEMBERS, причина отказа в title).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { OutsideLoad } from '../../../engines/outside-load.engine';
import { buildStrengthSportReport } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import { copyText } from './clipboard';
import {
  buildWLMeetPlan,
  wlAttemptRationale,
  WL_STRATEGY_PCT_LABEL,
} from '../../../engines/strength-sport/strength-sport-attempts.engine';
import { calcGAMX } from '../../../engines/strength-sport/strength-sport-gamx.engine';
import { attemptCardLine } from '../../../engines/strength-sport/strength-sport-ta-card.engine';
import { SM_STRATEGY_PCT } from '../../../engines/strength-sport/strength-sport-strongman-attempts.engine';
import { EVENT_META } from '../../../engines/strength-sport/strength-sport-event-types';
import { CONTEST_FORMAT_RU } from '../../../engines/strength-sport/strength-sport-contest.types';
import {
  TAPER_CESSATION_DAYS,
  cessationDaysFor,
  taperLengthDaysFor,
} from '../../../engines/strength-sport/strength-sport-taper.engine';
import { buildConditioningRationale } from '../../../engines/strength-sport/strength-sport-conditioning';
import {
  moveAnnualBlock,
  updateAnnualBlockWeeks,
  removeAnnualBlock,
  canRedoAnnualHistory,
  canUndoAnnualHistory,
  cloneAnnualSnapshot,
  createAnnualHistory,
  recordAnnualHistory,
  redoAnnualHistory,
  undoAnnualHistory,
  type AnnualSS,
  type AnnualSSHistory,
} from '../../../engines/strength-sport/strength-sport-annual';
import { basePmFor, basePmFallbackKey, SS_EX_META } from '../../../engines/strength-sport/strength-sport-pool.engine';
import { isBodyweightExerciseSS } from '../../../engines/strength-sport/strength-sport-load-model';
import {
  suggestExerciseAlternativesForPlan,
  replaceExerciseInPlan,
  type ExerciseAlternative,
} from '../../../engines/strength-sport/strength-sport-exercise-replace.engine';
import {
  addExerciseToSession,
  applyExerciseToWeeks,
  copyExerciseToSession,
  duplicateDayInPlan,
  duplicateWeekInPlan,
  moveDayInWeek,
  moveWeekInPlan,
  removeExerciseFromPlan,
  searchAddableExercisesSS,
  setWeekPhaseTitleInPlan,
  type AddableExerciseOptionSS,
} from '../../../engines/strength-sport/strength-sport-plan-edit.engine';
import {
  SUPERSET_MAX_MEMBERS,
  linkSupersetWithNext,
  normalizeSupersetGroup,
  sessionSupersetMembers,
  supersetGroupLabel,
  unlinkSuperset,
} from '../../../engines/strength-sport/strength-sport-supersets.engine';
import { remapLogsAfterWeekShift } from '../../../engines/strength-sport/strength-sport-log-remap.engine';
import { plannedTonnageForExerciseSS } from '../../../engines/strength-sport/strength-sport-aggregates';
import { validateStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-builder.engine';
import { replanRemainder } from '../../../engines/strength-sport/strength-sport-replan.engine';
import { activeSeasonBlockForDate } from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import { exerciseWhy } from '../../../engines/strength-sport/strength-sport-exercise-why';
import {
  explainPlan,
  explainWeek,
  explainDay,
  explainExercise,
  explainSet,
  type StrengthSportExplanationNode,
} from '../../../engines/strength-sport/strength-sport-plan-explanations.engine';
import {
  formatPlanSourceText,
  isPlanSourceShape,
} from '../../../engines/strength-sport/strength-sport-plan-source.engine';
import type { StrengthSportWorkMode } from './strength-sport-params-schema';
import { taMethodologyRows } from '../../../engines/strength-sport/strength-sport-ta-methodology';
import {
  buildWeekProgress,
  canRedoPlanHistory,
  canUndoPlanHistory,
  canonicalPlanLogs,
  clonePlanSnapshot,
  comparePlanWeeks,
  comparePlanWeeksActual,
  createPlanHistory,
  planStartDateIso,
  recordPlanHistory,
  redoPlanHistory,
  shiftPlanDates,
  undoPlanHistory,
  type SSPlanHistory,
} from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import {
  calibrateWorkMaxFromLogs,
  applyWorkMaxSuggestions,
} from '../../../engines/strength-sport/strength-sport-pm-calibration.engine';
import { buildClosedLoopAdvice } from '../../../engines/strength-sport/strength-sport-closed-loop.engine';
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
import {
  loadSessionLog,
  saveSessionLog,
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  INPUT,
  TEXT_2,
  TEXT_3,
  ACCENT,
  ACCENT_STRONG,
  ACCENT_SOFT,
  STRONG_SOFT,
  ACCENT_BORDER,
  STRONG_BORDER,
  SectionCard,
  StatTile,
  Badge,
  InfoBanner,
  GroupHeading,
  Highlight,
  HighlightStrong,
  ChipToggle,
  CHIP,
  CHIP_ACTIVE,
  StrengthPopupSelect,
  SsIcon,
  SsWhySheet,
} from './StrengthUI';
import { StrengthGantt, StrengthHeatmap, EventCard } from './StrengthUI';
import { MODE_RU, MODE_COLOR, LEVEL_RU, PHASE_RU, SESSION_TAG_RU, ruLabel } from './StrengthUI';
import { SmEventPlanCard } from './SmEventPlanCard';
import { StrengthSessionRunner } from './StrengthSessionRunner';
import { StrengthMeetDay } from './StrengthMeetDay';
import { StrengthExportActions } from './StrengthExportActions';
import { StrengthTrendsCard } from './StrengthTrendsCard';
import { StrengthLogProgressCard } from './StrengthLogProgressCard';
import { StrengthPlanIntensityCard } from './StrengthPlanIntensityCard';
import { StrengthPlanVisualsCard } from './StrengthPlanVisualsCard';
import { StrengthCueLibraryCard } from './StrengthCueLibraryCard';
import { StrengthCalendarCard } from './StrengthCalendarCard';
import { StrengthRemindersCard } from './StrengthRemindersCard';
import { StrengthTechniqueCard } from './StrengthTechniqueCard';
import { StrengthPedContextCard } from './StrengthPedContextCard';
import {
  ruCount,
  RU_SESSIONS,
  RU_SETS,
  RU_BLOCKS,
  RU_EVENTS,
  RU_EVENT_DAYS,
  RU_ENTRIES,
} from '../../../engines/ru-plural';
import { demoWorkMaxKeys, SS_SM_EVENT_KEYS, SS_WL_ALL_LIFTS } from './strength-sport-wizard-nav';

const sessionTagRu = (t: string) => SESSION_TAG_RU[t] || t;

const CONTEST_STRATEGY_RU: Record<string, string> = {
  conservative: 'осторожная',
  balanced: 'сбалансированная',
  aggressive: 'агрессивная',
};
const contestStrategyRu = (s: unknown): string => {
  const key = String(s ?? 'balanced');
  return CONTEST_STRATEGY_RU[key] || key;
};

/** Волна 6: подпись фазы/типа недели для таблицы сравнения. */
function weekComparePhaseLabel(row: { phase: string; deload: boolean; taper: boolean }): string {
  const base = ruLabel(PHASE_RU, row.phase) || '—';
  const extras: string[] = [];
  if (row.deload) extras.push('разгрузка');
  if (row.taper) extras.push('тапер');
  return extras.length ? `${base} · ${extras.join(' · ')}` : base;
}

function signedDelta(n: number): string {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return `${v > 0 ? '+' : ''}${v}`;
}

/** Волна 14 (ревью): сигнатура недель плана — отличить нашу пересборку остатка от внешней правки. */
function planWeeksSignature(p: StrengthSportPlan): string {
  return JSON.stringify([p.id, p.weeksData]);
}

/** Волна 15 (ревью): общий ключ подтверждения демо-весов PlanView ↔ Constructor (значение — plan.id). */
const SS_DEMO_ACK_STORAGE_KEY = 'he_ss_demo_ack_v1';
/** Волна 15 (ревью): честная строка после явного применения калибровки ПМ. */
const PM_CALIBRATION_APPLIED_TEXT = 'ПМ применены к текущему плану и синхронизируются с мастером.';
/** Волна 20 (B-25): честный статус, если факт журнала изменился после применённой пересборки. */
const REPLAN_FACT_STALE_TEXT = 'Факт журнала изменился после пересборки — можно пересобрать остаток ещё раз.';

/**
 * Волна 20 (B-25): детерминированный отпечаток факта журнала плана.
 * Берёт канонические записи этого planId (canonicalPlanLogs) и смешивает число записей,
 * max ts и состав (id/ts/нагрузка/made/порядок): новый, исправленный или удалённый лог
 * меняет отпечаток, чужие planId и проигравшие дубли — нет. План-маркер [sig:…] не трогается.
 */
function planLogsFactSig(plan: StrengthSportPlan, logs: SSessionSetLog[]): string {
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
function copySessionMatchesFilter(week: number, day: number, tag: string, query: string): boolean {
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
const SAFETY_RAISE_HINT = 'Повышение отложено по безопасности/боли — см. блок Закрытый цикл';

/**
 * Волна 16 (P2-3): сохранённая отметка боли/красные флаги (SS_PAIN_LOG_KEY) →
 * safety для closed-loop. Поддерживает формат PainLogState (плоский объект) и
 * { input, flags }; битый/пустой JSON → null (отметки нет — safety не передаём).
 */
function savedPainSafetySS(): { level: 'ok' | 'caution' | 'stop'; reason: string } | null {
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

const compareRowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1.3fr 1fr 1fr 0.9fr',
  gap: 6,
  alignItems: 'center',
  fontSize: 11.5,
  color: TEXT_2,
  background: 'rgba(255,255,255,0.04)',
  border: '0.5px solid rgba(255,255,255,0.08)',
  borderRadius: 8,
  padding: '8px 10px',
  fontVariantNumeric: 'tabular-nums',
};

/** Волна 21: компактная кнопка действий недели (≥44px, как duplicate-week). */
const weekActionBtnStyle: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
  padding: '6px 10px',
  fontSize: 11,
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
  border: '0.5px solid rgba(255,255,255,0.08)',
};

/**
 * Фактический список placeholder-ПМ по упражнениям недель; без недель —
 * fallback на устаревшее поле плана. Поле плана не мутируется.
 */
function collectPlaceholderWorkMax(p: StrengthSportPlan | null | undefined): string[] {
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
function isModeWorkMaxKey(mode: 'weightlifting' | 'strongman' | 'hybrid', key: string): boolean {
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
function medleyEventsForPlan(plan: StrengthSportPlan): Array<{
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

type DraftParseResult<T> = { ok: true; value: T } | { ok: false; msg: string };

/**
 * Локальный черновик поля: хранит строку, синхронизируется с prop вне фокуса, коммитит
 * на blur/Enter (пусто/невалидно → откат к prop + честное сообщение, без 0/мусора),
 * не коммитит при неизменном значении. Программный ввод без фокуса коммитится сразу.
 */
function DraftField<T>({
  value,
  toText,
  parse,
  same,
  onCommit,
  onMsg,
  type = 'number',
  inputMode,
  placeholder,
  title,
  ariaLabel,
  style,
}: {
  value: T;
  toText: (value: T) => string;
  parse: (raw: string) => DraftParseResult<T>;
  same: (a: T, b: T) => boolean;
  onCommit: (value: T) => void;
  onMsg: (msg: string) => void;
  type?: 'number' | 'text';
  inputMode?: 'decimal' | 'numeric';
  placeholder?: string;
  title?: string;
  ariaLabel: string;
  style: React.CSSProperties;
}) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const focusedRef = React.useRef(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const valueRef = React.useRef(value);
  valueRef.current = value;
  const isFocused = () =>
    focusedRef.current ||
    (typeof document !== 'undefined' && !!inputRef.current && document.activeElement === inputRef.current);
  React.useEffect(() => {
    if (!isFocused()) setDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // Нативные focus/blur слушатели: фокус мог прийти не через React-событие
  // (fireEvent.focus в тестах/автофокус), а черновик обязан ждать blur/Enter.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el || typeof el.addEventListener !== 'function') return;
    const onFocus = () => {
      focusedRef.current = true;
    };
    const onBlur = () => {
      focusedRef.current = false;
    };
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    return () => {
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
    };
  }, []);
  const text = draft ?? toText(value);
  const commit = (raw: string) => {
    const res = parse(raw);
    setDraft(null);
    if (!res.ok) {
      onMsg(res.msg);
      return;
    }
    if (same(res.value, valueRef.current)) return;
    onCommit(res.value);
  };
  return (
    <input
      ref={inputRef}
      type={type}
      inputMode={inputMode}
      value={text}
      placeholder={placeholder}
      title={title}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const next = e.target.value;
        const wasDrafting = draft != null;
        setDraft(next);
        // Программный ввод без фокуса (скрипт/старое e2e-ожидание) коммитим сразу,
        // но начатую серию правок (стёрли → перенабрали) доводим до blur/Enter.
        if (!isFocused() && !wasDrafting && next.trim() !== '') commit(next);
      }}
      onBlur={() => {
        focusedRef.current = false;
        if (draft != null) commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (draft != null) commit(draft);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(null);
        }
      }}
      style={style}
    />
  );
}

type DraftNumberInputProps = {
  value: number | undefined;
  commit: (next: number) => void;
  min: number;
  max: number;
  msg: string;
  integer?: boolean;
  inputMode?: 'decimal' | 'numeric';
  type?: 'number' | 'text';
  placeholder?: string;
  title?: string;
  ariaLabel: string;
  style: React.CSSProperties;
  doMsg: (msg: string) => void;
};

function DraftNumberInput(props: DraftNumberInputProps) {
  const { value, commit, min, max, msg, integer, doMsg, ...rest } = props;
  const parse = (raw: string): DraftParseResult<number | undefined> => {
    const s = String(raw ?? '')
      .trim()
      .replace(',', '.');
    if (s === '') return { ok: false, msg };
    const n = Number(s);
    if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
      return { ok: false, msg };
    }
    return { ok: true, value: n };
  };
  return (
    <DraftField<number | undefined>
      value={value}
      toText={(v) => (v == null ? '' : String(v))}
      parse={parse}
      same={(a, b) => a === b}
      onCommit={(n) => commit(n as number)}
      onMsg={doMsg}
      {...rest}
    />
  );
}

function DraftRepsInput(props: {
  value: string;
  commit: (next: string) => void;
  doMsg: (msg: string) => void;
  inputMode?: 'decimal' | 'numeric';
  placeholder?: string;
  title?: string;
  ariaLabel: string;
  style: React.CSSProperties;
}) {
  const { value, commit, doMsg, ...rest } = props;
  const parse = (raw: string): DraftParseResult<string> => {
    const s = String(raw ?? '')
      .replace(/[–—]/g, '-')
      .replace(/\s*-\s*/g, '-')
      .trim();
    const parts = s === '' ? [] : s.split('-');
    if (parts.length < 1 || parts.length > 2 || parts.some((p) => !/^\d+$/.test(p))) {
      return { ok: false, msg: '⚠ Повторы 1–20' };
    }
    const nums = parts.map(Number);
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 20)) {
      return { ok: false, msg: '⚠ Повторы 1–20' };
    }
    if (nums.length === 2 && nums[1] < nums[0]) return { ok: false, msg: '⚠ Повторы 1–20' };
    return { ok: true, value: s };
  };
  return (
    <DraftField<string>
      value={String(value ?? '')}
      toText={(v) => v}
      parse={parse}
      same={(a, b) => a === b}
      onCommit={commit}
      onMsg={doMsg}
      type="text"
      {...rest}
    />
  );
}

type Props = {
  plan: StrengthSportPlan;
  mode: 'weightlifting' | 'strongman' | 'hybrid';
  modeColor: string;
  days: number;
  bodyweight: number;
  sex: 'male' | 'female';
  outside: OutsideLoad | null;
  outsideMetrics: { volumeMultiplier: number } | null;
  expandedWeek: number | null;
  onToggleWeek: (w: number | null) => void;
  onUpdateEx: (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
    occurrence?: number,
  ) => void;
  onUpdateSet: (
    wkIdx: number,
    day: number,
    exId: string,
    setIdx: number,
    patch: Partial<{ weight: number; reps: number; rir: number; distanceM: number; timeCapS: number }>,
    occurrence?: number,
  ) => void;
  onMoveEx: (wkIdx: number, day: number, exId: string, dir: -1 | 1, occurrence?: number) => void;
  /** P1-8: замена упражнения — новый план (вход не мутирован) сохраняется как правка. */
  onReplaceExercise?: (next: StrengthSportPlan) => boolean | void;
  /** Волна 6: применить целый план (undo/redo, сдвиг дат); иначе fallback на onReplaceExercise. */
  onUpdatePlan?: (next: StrengthSportPlan) => boolean | void;
  onMedleyChange: (id: string, patch: { distanceM?: number; timeCapS?: number }) => void;
  annual: any;
  /** Волна 9: false — родитель отказал (квота/хранилище), правка не применена. */
  onAnnualChange: (ann: any) => boolean | void;
  annualCycleSel: string[] | null;
  onAnnualCycleSel: React.Dispatch<React.SetStateAction<string[] | null>>;
  rankedCycles: { cycle: { meta: { id: string; title: string } }; blocked?: string }[];
  msg?: string;
  setMsg: (s: string) => void;
  /** Длина межсезонья (GPP) сезона 2 пиков — реальный вход buildAnnualMultiPeak (был readOnly-заглушка). */
  seasonGppWeeks: number;
  setSeasonGppWeeks: (n: number) => void;
  /** Длина перехода между пиками. */
  seasonTransWeeks: number;
  setSeasonTransWeeks: (n: number) => void;
  onExportProgram: () => void;
  onBuildSeason: () => void;
  onBuildAnnualFromCycles: () => void;
  /** Волна 13: раннер записал сет/обновлён журнал — конструктор обновляет коуч по плану. */
  onLogChange?: () => void;
  /** W5A (E2-ui): глубина пояснений «Почему?» — quick (кратко) / normal / pro (развёрнуто). */
  workMode?: StrengthSportWorkMode;
};

const WHY_EVIDENCE_LEVEL_RU: Record<string, string> = {
  high: 'высокий',
  moderate: 'средний',
  low: 'низкий',
  very_low: 'очень низкий',
  expert: 'экспертное/правила',
  heuristic: 'эвристика',
  no_data: 'нет данных',
};

const WHY_PROVENANCE_RU: Record<string, string> = {
  trace: 'trace · decisionTrace',
  derived: 'derived · по фактам плана',
  manual: 'manual · ручная правка',
};

/** В «Быстром» детали сокращаются, но safety/предупреждения/пробелы не скрываются. */
const WHY_SAFETY_DETAIL_RE =
  /(safety|безопасн|травм|исключ|боль|красн|placeholder|демо|предупрежд|пробел|\bgap\b|ручн)/i;

function whyUncertaintyRu(level: string): string {
  if (level === 'derived') return 'производное (расчёт)';
  return WHY_EVIDENCE_LEVEL_RU[level] || level;
}

/** Безопасное построение узла пояснения: ошибка движка не должна ломать PlanView. */
function safeExplainNode(
  build: () => StrengthSportExplanationNode,
  fallbackTitle: string,
): StrengthSportExplanationNode {
  try {
    return build();
  } catch {
    return {
      id: 'why-unavailable',
      level: 'plan',
      title: fallbackTitle,
      summary: 'Пояснение недоступно: нет данных.',
      details: [],
      source: ['источник не указан'],
      provenance: 'derived',
      dataGaps: ['не удалось построить пояснение'],
    };
  }
}

/** Рендер узла L0–L5 в листе «Почему?» (summary всегда видим, детали по workMode). */
const SsWhyNodeView: React.FC<{ node: StrengthSportExplanationNode; workMode: StrengthSportWorkMode }> = ({
  node,
  workMode,
}) => {
  const isQuick = workMode === 'quick';
  const allDetails = Array.isArray(node.details) ? node.details.filter((d) => typeof d === 'string' && d.trim()) : [];
  let shownDetails: string[] = allDetails;
  if (isQuick) {
    const picked: string[] = [];
    for (const d of allDetails.slice(0, 2)) if (!picked.includes(d)) picked.push(d);
    for (const d of allDetails) {
      if (WHY_SAFETY_DETAIL_RE.test(d) && !picked.includes(d)) picked.push(d);
    }
    shownDetails = picked.slice(0, 8);
  }
  const hiddenDetails = allDetails.length - shownDetails.length;
  const handEdited = node.handEdited === true || node.provenance === 'manual';
  const sources = Array.isArray(node.source) ? node.source.filter((s) => typeof s === 'string' && s.trim()) : [];
  const shownSources = isQuick ? sources.slice(0, 1) : sources;
  const gaps = Array.isArray(node.dataGaps) ? node.dataGaps.filter((g) => typeof g === 'string' && g.trim()) : [];
  return (
    <div
      data-ss="why-node"
      data-node-id={node.id}
      data-level={node.level}
      data-provenance={node.provenance}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 12px',
        borderRadius: 12,
        background: 'var(--ss-neutral-soft, rgba(255,255,255,0.06))',
        border: '1px solid var(--ss-neutral-border, rgba(255,255,255,0.12))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <div
          data-ss="why-node-title"
          style={{
            flex: '1 1 160px',
            minWidth: 0,
            fontSize: 14,
            fontWeight: 800,
            color: '#fff',
            lineHeight: 1.3,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {node.title}
        </div>
        {handEdited && (
          <span
            data-ss="why-hand-edited"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--ss-warn)',
              border: '1px solid var(--ss-warn-border)',
              borderRadius: 999,
              padding: '2px 8px',
              whiteSpace: 'nowrap',
            }}
          >
            изменено вручную
          </span>
        )}
        <span
          data-ss="why-node-provenance"
          style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.4, opacity: 0.86, whiteSpace: 'nowrap' }}
        >
          {WHY_PROVENANCE_RU[node.provenance] || node.provenance}
        </span>
      </div>
      <div
        data-ss="why-node-summary"
        style={{ fontSize: 13.5, color: '#fff', lineHeight: 1.5, overflowWrap: 'anywhere' }}
      >
        {node.summary}
      </div>
      {handEdited && (
        <div data-ss="why-hand-edited-note" style={{ fontSize: 12.5, color: 'var(--ss-warn)', lineHeight: 1.45 }}>
          Значение изменено вручную относительно расчётного — формула может не совпадать с фактом сета.
        </div>
      )}
      {shownDetails.length > 0 && (
        <div data-ss="why-node-details" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {shownDetails.map((d, i) => (
            <div key={i} style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              {d}
            </div>
          ))}
          {hiddenDetails > 0 && (
            <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, opacity: 0.86 }}>
              Кратко: ещё {hiddenDetails} деталей — переключите режим «Про», чтобы увидеть всё.
            </div>
          )}
        </div>
      )}
      {node.evidence && (
        <div
          data-ss="why-node-evidence"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            fontSize: 12.5,
            color: TEXT_2,
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          <div data-ss="why-node-evidence-level">
            Уровень: {WHY_EVIDENCE_LEVEL_RU[node.evidence.level] || node.evidence.level}
            {node.evidence.tag ? ` · тег ${node.evidence.tag}` : ''}
          </div>
          {node.evidence.source ? <div>Источник: {node.evidence.source}</div> : null}
          {node.evidence.design ? <div>Дизайн: {node.evidence.design}</div> : null}
          {node.evidence.note ? <div>Оговорка: {node.evidence.note}</div> : null}
        </div>
      )}
      {node.uncertainty && (
        <div
          data-ss="why-node-uncertainty"
          style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, overflowWrap: 'anywhere' }}
        >
          Уровень/оговорка: {whyUncertaintyRu(node.uncertainty.level)}
          {node.uncertainty.note ? ` · ${node.uncertainty.note}` : ''}
        </div>
      )}
      {shownSources.length > 0 && (
        <div
          data-ss="why-node-sources"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            fontSize: 12,
            color: TEXT_2,
            lineHeight: 1.45,
            opacity: 0.86,
            overflowWrap: 'anywhere',
          }}
        >
          <div style={{ fontWeight: 700 }}>Источники (репозиторий):</div>
          {shownSources.map((s, i) => (
            <div key={i}>· {s}</div>
          ))}
          {isQuick && sources.length > shownSources.length && (
            <div>Кратко: ещё {sources.length - shownSources.length} источников — режим «Про».</div>
          )}
        </div>
      )}
      {gaps.length > 0 && (
        <div
          data-ss="why-node-gaps"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            fontSize: 12.5,
            color: 'var(--ss-warn)',
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          <div style={{ fontWeight: 700 }}>Пробелы / нет данных:</div>
          {gaps.map((g, i) => (
            <div key={i}>· {g}</div>
          ))}
        </div>
      )}
    </div>
  );
};

/** Тон сообщения: явный ⚠/⛔ (в любом месте строки) или валидационная/ошибочная фраза в начале. */
export function isSSWarnMsg(msg: string): boolean {
  const s = String(msg || '');
  if (/[⚠⛔]/.test(s)) return true;
  return /^\s*(?:Вес\s|RIR\s|Повторы\s|Дистанция\s|Лимит\s|Ошибка|Не удалось|Упражнение|Не указан|Замена не удалась)/.test(
    s,
  );
}

export const StrengthSportPlanView: React.FC<Props> = ({
  plan,
  mode: modeProp,
  modeColor: modeColorProp,
  days,
  bodyweight,
  sex,
  outside,
  outsideMetrics,
  expandedWeek,
  onToggleWeek,
  onUpdateEx: onUpdateExProp,
  onUpdateSet: onUpdateSetProp,
  onMoveEx: onMoveExProp,
  onReplaceExercise,
  onUpdatePlan,
  onMedleyChange: onMedleyChangeProp,
  annual,
  onAnnualChange,
  annualCycleSel,
  onAnnualCycleSel,
  rankedCycles,
  msg,
  setMsg,
  seasonGppWeeks,
  setSeasonGppWeeks,
  seasonTransWeeks,
  setSeasonTransWeeks,
  onExportProgram,
  onBuildSeason,
  onBuildAnnualFromCycles,
  onLogChange,
  workMode = 'normal',
}) => {
  // Стили/логика цветов и методики — по фактическому plan.mode (проп mode/modeColor оставлен
  // для совместимости: мастер мог не успеть синхронизироваться с загруженным/импортированным планом).
  const mode = plan.mode ?? modeProp;
  const modeColor = MODE_COLOR[mode] ?? modeColorProp;
  /** Волна 19 (B-11/B-20): фактическое число недель плана — weeksData приоритетнее устаревшего plan.weeks. */
  const weeksCount = Array.isArray(plan.weeksData) ? plan.weeksData.length : Number(plan.weeks) || 0;
  // Тост-таймер: один активный, чистим при unmount (иначе колбэк после teardown
  // среды/закрытия экрана дёргает setMsg у размонтированного родителя).
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    },
    [],
  );
  const doMsg = (m: string, ms = 1800) => {
    setMsg?.(m);
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => setMsg?.(''), ms);
  };
  /** Волна 6: история правок плана (undo/redo), сдвиг дат, прогресс недель, сравнение. */
  const [history, setHistoryState] = React.useState<SSPlanHistory>(() => createPlanHistory());
  const historyRef = React.useRef<SSPlanHistory>(history);
  const setHistory = (next: SSPlanHistory) => {
    historyRef.current = next;
    setHistoryState(next);
  };
  const [historyMsg, setHistoryMsg] = React.useState('');
  /** Волна 14: последний результат «Пересобрать остаток по журналу» (honest-статус под кнопкой). */
  const [replanInfo, setReplanInfo] = React.useState<{
    tone: 'ok' | 'warn' | 'info';
    text: string;
    warnings: string[];
    /** Волна 20 (B-25): отпечаток факта журнала плана на момент применённой пересборки. */
    factSig?: string;
  } | null>(null);
  /** Волна 19 (B-21): раскрытие полных списков buildWarnings и живой проверки плана. */
  const [buildWarningsExpanded, setBuildWarningsExpanded] = React.useState(false);
  const [validationExpanded, setValidationExpanded] = React.useState(false);
  React.useEffect(() => {
    setBuildWarningsExpanded(false);
    setValidationExpanded(false);
  }, [plan.id]);
  /** Волна 15 (ревью): подтверждение после «Применить выбранные ПМ» (честная синхронизация с мастером). */
  const [pmAppliedNote, setPmAppliedNote] = React.useState<string | null>(null);
  /** W5A: лист «Почему?» (L0–L5) — один экземпляр SsWhySheet на PlanView. */
  const [whySheet, setWhySheet] = React.useState<{
    title: string;
    level?: string;
    nodes: StrengthSportExplanationNode[];
  } | null>(null);
  const openWhyPlan = () =>
    setWhySheet({
      title: 'Почему такой план?',
      level: 'L0 · план',
      nodes: [safeExplainNode(() => explainPlan(plan, plan.inputSnapshot), 'Почему такой план?')],
    });
  const openWhyWeek = (weekNo: number) =>
    setWhySheet({
      title: `Почему неделя ${weekNo}?`,
      level: 'L1 · неделя',
      nodes: [safeExplainNode(() => explainWeek(plan, weekNo, plan.inputSnapshot), `Неделя ${weekNo}`)],
    });
  const openWhyDay = (weekNo: number, dayNo: number) =>
    setWhySheet({
      title: `Почему день ${dayNo}?`,
      level: 'L2 · день',
      nodes: [safeExplainNode(() => explainDay(plan, weekNo, dayNo, plan.inputSnapshot), `День ${dayNo}`)],
    });
  const openWhyExercise = (weekNo: number, dayNo: number, exIdx: number, exName: string) =>
    setWhySheet({
      title: `Почему: ${exName}`,
      level: 'L3 · упражнение',
      nodes: [
        safeExplainNode(() => explainExercise(plan, weekNo, dayNo, exIdx, plan.inputSnapshot), exName || 'Упражнение'),
      ],
    });
  const openWhyWeight = (weekNo: number, dayNo: number, exIdx: number, exName: string, setsCount: number) => {
    const total = Math.max(1, Number.isFinite(setsCount) ? Math.round(setsCount) : 0);
    const nodes = Array.from({ length: total }, (_, si) =>
      safeExplainNode(
        () => explainSet(plan, weekNo, dayNo, exIdx, si, plan.inputSnapshot),
        `Сет ${si + 1} · ${exName || 'упражнение'}`,
      ),
    );
    setWhySheet({ title: `Как получился вес: ${exName}`, level: 'L4 · сет/вес', nodes });
  };
  /** Волна 16 (P2-1/P2-3): своё применение калибровки не должно гаситься эффектом [plan]
   *  как «внешняя правка»; храним workMax-сигнатуру ожидаемого плана. */
  const calibrationPendingWmRef = React.useRef<string | null>(null);
  const pendingBeforeRef = React.useRef<StrengthSportPlan | null>(null);
  const lastPlanRef = React.useRef<StrengthSportPlan>(plan);
  const lastPlanIdRef = React.useRef<string>(plan.id);
  /** Волна 14 (ревью): сигнатура недель плана, который вернула наша же пересборка остатка.
   *  Любое другое изменение plan с тем же id (undo/redo/замена/ручная правка) сбрасывает статус. */
  const replanAppliedSigRef = React.useRef<string | null>(null);
  const clearReplanInfo = () => {
    replanAppliedSigRef.current = null;
    setReplanInfo(null);
  };

  React.useEffect(() => {
    if (lastPlanIdRef.current !== plan.id) {
      lastPlanIdRef.current = plan.id;
      lastPlanRef.current = plan;
      pendingBeforeRef.current = null;
      const reset = createPlanHistory();
      historyRef.current = reset;
      setHistoryState(reset);
      setHistoryMsg('');
      clearReplanInfo();
      calibrationPendingWmRef.current = null;
      setPmAppliedNote(null);
      return;
    }
    const before = pendingBeforeRef.current;
    pendingBeforeRef.current = null;
    if (before && lastPlanRef.current !== plan && JSON.stringify(before) !== JSON.stringify(plan)) {
      const nextHist = recordPlanHistory(historyRef.current, before);
      historyRef.current = nextHist;
      setHistoryState(nextHist);
    }
    if (lastPlanRef.current !== plan) {
      const appliedSig = replanAppliedSigRef.current;
      const matchesReplan = appliedSig !== null && planWeeksSignature(plan) === appliedSig;
      const planChangedJson = JSON.stringify(lastPlanRef.current) !== JSON.stringify(plan);
      if (matchesReplan) {
        // Это результат нашего же commitWholePlan(res.plan): статус «Остаток пересобран» остаётся.
        replanAppliedSigRef.current = null;
      } else if (planChangedJson) {
        // План изменился вне пересборки (внешняя правка/загрузка) — старый статус устарел.
        replanAppliedSigRef.current = null;
        setReplanInfo(null);
      }
      if (planChangedJson) {
        // Волна 16 (P2-3): внешняя правка плана (не наше применение калибровки) сбрасывает
        // устаревшую строку «ПМ применены…».
        const expectedWm = calibrationPendingWmRef.current;
        calibrationPendingWmRef.current = null;
        const curWm = JSON.stringify(plan.workMax || {});
        if (expectedWm === null || expectedWm !== curWm) {
          setPmAppliedNote(null);
        }
      }
    }
    lastPlanRef.current = plan;
  }, [plan]);

  const rememberBeforeEdit = () => {
    pendingBeforeRef.current = clonePlanSnapshot(plan);
    setPmAppliedNote(null);
  };

  const commitWholePlan = (next: StrengthSportPlan): boolean => {
    let res: boolean | void = false;
    if (onUpdatePlan) res = onUpdatePlan(next);
    else if (onReplaceExercise) res = onReplaceExercise(next);
    else res = false;
    return res !== false;
  };

  const handleUndo = () => {
    const res = undoPlanHistory(historyRef.current, plan);
    if (!res.plan) return;
    pendingBeforeRef.current = null;
    clearReplanInfo();
    setPmAppliedNote(null);
    const ok = commitWholePlan(res.plan);
    if (!ok) {
      doMsg('⚠ Правка не сохранена', 2400);
      setHistoryMsg('⚠ Правка не сохранена');
      return;
    }
    setHistory(res.state);
    doMsg('↶ Правка отменена', 1800);
    setHistoryMsg('↶ Правка отменена');
  };

  const handleRedo = () => {
    const res = redoPlanHistory(historyRef.current, plan);
    if (!res.plan) return;
    pendingBeforeRef.current = null;
    clearReplanInfo();
    setPmAppliedNote(null);
    const ok = commitWholePlan(res.plan);
    if (!ok) {
      doMsg('⚠ Правка не сохранена', 2400);
      setHistoryMsg('⚠ Правка не сохранена');
      return;
    }
    setHistory(res.state);
    doMsg('↷ Правка повторена', 1800);
    setHistoryMsg('↷ Правка повторена');
  };

  /** Волна 9: история правок годового плана (undo/redo) — та же семантика, что у плана. */
  const [annualHistory, setAnnualHistoryState] = React.useState<AnnualSSHistory>(() => createAnnualHistory());
  const annualHistoryRef = React.useRef<AnnualSSHistory>(annualHistory);
  const setAnnualHistory = (next: AnnualSSHistory) => {
    annualHistoryRef.current = next;
    setAnnualHistoryState(next);
  };
  const [annualMsg, setAnnualMsg] = React.useState('');
  /** Очередь «до/после» коммитов годового редактора: history пишется только
   *  если пришедший annual совпал с ожидаемым «после» (отказ родителя/внешнее
   *  изменение → снимок отбрасывается, устаревшие снимки в историю не попадают). */
  const pendingAnnualQueueRef = React.useRef<Array<{ before: AnnualSS; after: AnnualSS }>>([]);
  const lastAnnualRef = React.useRef<any>(annual ?? null);
  const lastAnnualIdRef = React.useRef<string | null>(annual?.id ?? null);

  React.useEffect(() => {
    const cur = annual ?? null;
    const curId = cur?.id ?? null;
    if (lastAnnualIdRef.current !== curId) {
      lastAnnualIdRef.current = curId;
      lastAnnualRef.current = cur;
      pendingAnnualQueueRef.current = [];
      const reset = createAnnualHistory();
      annualHistoryRef.current = reset;
      setAnnualHistoryState(reset);
      setAnnualMsg('');
      return;
    }
    const queue = pendingAnnualQueueRef.current;
    pendingAnnualQueueRef.current = [];
    if (queue.length && lastAnnualRef.current !== cur) {
      const curJson = JSON.stringify(cur);
      let matched = -1;
      for (let i = 0; i < queue.length; i++) {
        if (JSON.stringify(queue[i].after) === curJson) matched = i;
      }
      if (matched >= 0) {
        let hist = annualHistoryRef.current;
        let prevAfter = '';
        for (let i = 0; i <= matched; i++) {
          const beforeJson = JSON.stringify(queue[i].before);
          if (i > 0 && beforeJson !== prevAfter) break;
          if (beforeJson !== JSON.stringify(queue[i].after)) hist = recordAnnualHistory(hist, queue[i].before);
          prevAfter = JSON.stringify(queue[i].after);
        }
        annualHistoryRef.current = hist;
        setAnnualHistoryState(hist);
      }
    }
    lastAnnualRef.current = cur;
  }, [annual]);

  const commitAnnualChange = (next: AnnualSS | null): boolean => {
    if (!next) return false;
    const before = annual && typeof annual === 'object' ? cloneAnnualSnapshot(annual as AnnualSS) : null;
    const entry = before ? { before, after: cloneAnnualSnapshot(next) } : null;
    if (entry) pendingAnnualQueueRef.current.push(entry);
    const res = onAnnualChange(next);
    if (res === false) {
      if (entry) {
        const q = pendingAnnualQueueRef.current;
        const i = q.lastIndexOf(entry);
        if (i >= 0) q.splice(i, 1);
      }
      setAnnualMsg('⚠ Правка не сохранена');
      return false;
    }
    return true;
  };
  const annualCanUndo = canUndoAnnualHistory(annualHistory);
  const annualCanRedo = canRedoAnnualHistory(annualHistory);
  const applyAnnualHistoryStep = (kind: 'undo' | 'redo') => {
    if (!annual) return;
    const res =
      kind === 'undo'
        ? undoAnnualHistory(annualHistoryRef.current, annual as AnnualSS)
        : redoAnnualHistory(annualHistoryRef.current, annual as AnnualSS);
    if (!res.annual) return;
    pendingAnnualQueueRef.current = [];
    const applied = onAnnualChange(res.annual);
    if (applied === false) {
      // Родитель отказал (квота/хранилище): историю не двигаем, success-тост не показываем.
      setAnnualMsg('⚠ Правка не сохранена');
      return;
    }
    setAnnualHistory(res.state);
    const msg = kind === 'undo' ? '↶ Годовая правка отменена' : '↷ Годовая правка повторена';
    setAnnualMsg(msg);
    doMsg(msg, 1800);
  };
  const handleAnnualUndo = () => applyAnnualHistoryStep('undo');
  const handleAnnualRedo = () => applyAnnualHistoryStep('redo');

  const handleShiftDates = (days: number) => {
    const next = shiftPlanDates(plan, days);
    if (!next) {
      doMsg('⚠ Дата старта не задана или некорректна', 2200);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const ok = commitWholePlan(next);
    if (!ok) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Правка не сохранена', 2400);
      return;
    }
    doMsg(`Даты сдвинуты: старт ${planStartDateIso(next) || '—'}`, 2400);
  };

  const onUpdateEx: Props['onUpdateEx'] = (wkIdx, day, exId, patch, occurrence) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onUpdateExProp(wkIdx, day, exId, patch, occurrence);
  };
  const onUpdateSet: Props['onUpdateSet'] = (wkIdx, day, exId, setIdx, patch, occurrence) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onUpdateSetProp(wkIdx, day, exId, setIdx, patch, occurrence);
  };
  const onMoveEx: Props['onMoveEx'] = (wkIdx, day, exId, dir, occurrence) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onMoveExProp(wkIdx, day, exId, dir, occurrence);
  };
  const onMedleyChange: Props['onMedleyChange'] = (id, patch) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onMedleyChangeProp(id, patch);
  };

  const canUndoHistory = canUndoPlanHistory(history);
  const canRedoHistory = canRedoPlanHistory(history);
  // Волна 6 (fix ревью): журнал сессий пишется раннером в localStorage — тик
  // перечитывает его после onLogChange, иначе полосы прогресса остаются старыми.
  const [logTick, setLogTick] = React.useState(0);
  const onLogChangeRef = React.useRef(onLogChange);
  onLogChangeRef.current = onLogChange;
  const bumpLogs = () => {
    setLogTick((t) => t + 1);
    onLogChange?.();
  };

  const sessionLogs = React.useMemo<SSessionSetLog[]>(() => {
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
  }, [plan, logTick]);
  /**
   * Волна 20 (B-25 + контракт импорта журнала): журнал пишут раннер, импорт в карточке
   * прогресса (событие he-ss-session-log-updated) и другой таб (storage). Перечитываем
   * localStorage по событию/хранилищу/фокусу — от нового факта пересчитываются replan-статус,
   * closed-loop, прогресс по журналу, интенсивность и кнопки раннера. Cleanup снимает слушатели.
   */
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const reloadLogs = () => {
      setLogTick((t) => t + 1);
      onLogChangeRef.current?.();
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev && ev.key === SESSION_LOG_KEY) reloadLogs();
    };
    // Волна 21: фокус тоже перечитывает журнал и уведомляет родителя (onLogChange),
    // как события updated/storage — иначе коуч/родитель не узнают о новом факте.
    const onFocus = () => reloadLogs();
    window.addEventListener('he-ss-session-log-updated', reloadLogs);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('he-ss-session-log-updated', reloadLogs);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  /** Волна 20 (B-25): отпечаток факта журнала этого плана — база честного статуса пересборки. */
  const planFactSig = React.useMemo(() => planLogsFactSig(plan, sessionLogs), [plan, sessionLogs]);
  /** Волна 20 (B-25): факт журнала изменился после применённой пересборки — статус «применено» устарел. */
  const replanFactStale = replanInfo !== null && replanInfo.factSig != null && replanInfo.factSig !== planFactSig;
  /** Волна 15: калибровка ПМ по журналу (advisory, применяется только явно) и замкнутый цикл. */
  const pmCalibration = React.useMemo(
    () => calibrateWorkMaxFromLogs(plan || ({} as StrengthSportPlan), sessionLogs),
    [plan, sessionLogs],
  );
  /** Волна 17 (P2-5): тик перечитывания отметки боли после сохранения в карточке боли/другом табе. */
  const [painTick, setPainTick] = React.useState(0);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPainUpdated = () => setPainTick((t) => t + 1);
    const onStorage = (ev: StorageEvent) => {
      if (ev && ev.key === SS_PAIN_LOG_KEY) setPainTick((t) => t + 1);
    };
    const onFocus = () => setPainTick((t) => t + 1);
    window.addEventListener('he-ss-pain-updated', onPainUpdated);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('he-ss-pain-updated', onPainUpdated);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  const closedLoop = React.useMemo(
    () =>
      buildClosedLoopAdvice(plan || ({} as StrengthSportPlan), sessionLogs, {
        checkinScore: plan?.inputSnapshot?.checkinScore ?? null,
        // Волна 16 (P2-3): сохранённая отметка боли/красные флаги → stop/caution.
        safety: savedPainSafetySS(),
      }),
    // painTick: перечитать сохранённую отметку боли без ремаунта (событие/фокус/другой таб).
    [plan, sessionLogs, painTick],
  );
  /** Волна 17 (P2-5): safety-блокеры (стоп/осторожно) гейтят действия повышения; override — только явный.
   *  Волна 18: ключ включает id и текст сигнала — смена причины внутри того же id
   *  (красная боль → hard red flag; жёлтая боль → мягкий флаг) сбрасывает override. */
  const safetyItems = closedLoop.items.filter((b) => b.id === 'safety_stop' || b.id === 'safety_caution');
  const safetyBlockers = safetyItems.map((b) => b.id);
  const safetyBlockerKey = safetyItems.map((b) => `${b.id}:${b.text}`).join('|');
  const safetyBlockedLive = safetyBlockers.length > 0;
  const [safetyOverride, setSafetyOverride] = React.useState<{ planId: string; key: string } | null>(null);
  const [safetyOverrideConfirm, setSafetyOverrideConfirm] = React.useState(false);
  React.useEffect(() => {
    setSafetyOverride(null);
    setSafetyOverrideConfirm(false);
  }, [plan.id, safetyBlockerKey]);
  const safetyOverrideActive =
    safetyBlockedLive &&
    safetyOverride != null &&
    safetyOverride.planId === plan.id &&
    safetyOverride.key === safetyBlockerKey;
  const safetyGated = safetyBlockedLive && !safetyOverrideActive;
  /** Снятые пользователем ключи калибровки (дефолт — все предложения выбраны). */
  const [pmDeselected, setPmDeselected] = React.useState<Set<string>>(new Set());
  const togglePmKey = (key: string) =>
    setPmDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const selectedPmSuggestions = pmCalibration.suggestions.filter((s) => !pmDeselected.has(s.key));
  const weekProgress = React.useMemo(() => buildWeekProgress(plan, sessionLogs), [plan, sessionLogs]);
  const progressByWeek = React.useMemo(() => {
    const map = new Map<number, ReturnType<typeof buildWeekProgress>[number]>();
    for (const p of weekProgress) map.set(p.week, p);
    return map;
  }, [weekProgress]);

  const weekOptions = React.useMemo(
    () =>
      plan.weeksData.map((w) => ({
        id: String(w.week),
        label: `Неделя ${w.week}`,
        desc: `${ruLabel(PHASE_RU, w.phase)}${w.deload ? ' · разгрузка' : ''}${(w as any).taper ? ' · тапер' : ''}`,
      })),
    [plan.weeksData],
  );
  const [cmpWeekA, setCmpWeekA] = React.useState<string | null>(null);
  const [cmpWeekB, setCmpWeekB] = React.useState<string | null>(null);
  React.useEffect(() => {
    setCmpWeekA(null);
    setCmpWeekB(null);
  }, [plan.id]);
  const weekIds = plan.weeksData.map((w) => String(w.week));
  const compareA = cmpWeekA && weekIds.includes(cmpWeekA) ? cmpWeekA : (weekIds[0] ?? '');
  const compareB = cmpWeekB && weekIds.includes(cmpWeekB) ? cmpWeekB : (weekIds[weekIds.length - 1] ?? '');
  const weekCompare = React.useMemo(
    () => comparePlanWeeks(plan, Number(compareA), Number(compareB)),
    [plan, compareA, compareB],
  );
  const weekCompareActual = React.useMemo(
    () => comparePlanWeeksActual(plan, Number(compareA), Number(compareB), sessionLogs),
    [plan, compareA, compareB, sessionLogs],
  );
  /** Раскрытие дней/упражнений — как в ББ-плане: по умолчанию всё открыто. */
  const [collapsedDays, setCollapsedDays] = React.useState<Set<string>>(new Set());
  const [collapsedEx, setCollapsedEx] = React.useState<Set<string>>(new Set());
  const toggleDay = (key: string) =>
    setCollapsedDays((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const toggleEx = (key: string) =>
    setCollapsedEx((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  /** P1-1/P1-2: тренажёр тренировки и экран старта (открываются из экспортной карточки). */
  const [runnerOpen, setRunnerOpen] = React.useState(false);
  const [runnerFromLog, setRunnerFromLog] = React.useState(false);
  const [meetOpen, setMeetOpen] = React.useState(false);
  /** P1-8: ключ `${week}:${day}:${exerciseId}` упражнения, для которого открыт выбор замены. */
  const [replaceFor, setReplaceFor] = React.useState<string | null>(null);
  /** Волна 16: ключ упражнения, для которого открыто inline-подтверждение удаления. */
  const [removeFor, setRemoveFor] = React.useState<string | null>(null);
  /** Волна 17: ключ сессии `${week}:${day}`, где открыта панель «＋ Упражнение» из каталога. */
  const [addFor, setAddFor] = React.useState<string | null>(null);
  /** Волна 21 (B-5): inline-подтверждение дубля недели, когда в журнале есть логи недель > N. */
  const [dupWeekConfirm, setDupWeekConfirm] = React.useState<{ week: number; sourceIdx: number } | null>(null);
  /** Волна 21 (F-8): inline-редактор названия блока недели (номер недели + черновик). */
  const [phaseTitleFor, setPhaseTitleFor] = React.useState<number | null>(null);
  const [phaseTitleDraft, setPhaseTitleDraft] = React.useState('');
  const closePhaseTitleEditor = () => {
    setPhaseTitleFor(null);
    setPhaseTitleDraft('');
  };
  const [addQuery, setAddQuery] = React.useState('');
  const [addStatus, setAddStatus] = React.useState<{
    sessionKey: string;
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const ADD_LIMIT = 12;
  const addResults: AddableExerciseOptionSS[] = React.useMemo(
    () => searchAddableExercisesSS(addQuery, ADD_LIMIT, plan),
    [addQuery, plan],
  );
  const addPanelId = React.useId();
  const addSearchRef = React.useRef<HTMLInputElement | null>(null);
  const addBtnRefs = React.useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const addOpenerRef = React.useRef<{ key: string; el: HTMLButtonElement | null } | null>(null);
  const addReturnFocusRef = React.useRef(false);
  const addWasOpenRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const prev = addWasOpenRef.current;
    if (addFor) {
      if (prev !== addFor) {
        try {
          addSearchRef.current?.focus();
        } catch {}
      }
    } else if (prev && addReturnFocusRef.current) {
      addReturnFocusRef.current = false;
      const opener = addOpenerRef.current;
      if (opener && opener.key === prev) {
        try {
          opener.el?.focus();
        } catch {}
      }
    }
    addWasOpenRef.current = addFor;
    if (!addFor) addReturnFocusRef.current = false;
  }, [addFor]);
  /** Волна 18: inline-панель «Копировать в другую сессию» (ключ карточки, как removeKey). */
  const [copyFor, setCopyFor] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState<{
    key: string;
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  /** Волна 20 (B-17): фильтр целевых/исходных сессий в панели копирования упражнения. */
  const [copyFilter, setCopyFilter] = React.useState('');
  /** Волна 20 (F-12): выбор источника «из другой сессии» внутри панели копирования. */
  const [copySourceMode, setCopySourceMode] = React.useState(false);
  const [copySourceSession, setCopySourceSession] = React.useState<{ week: number; day: number } | null>(null);
  const [copySourcePick, setCopySourcePick] = React.useState<{
    week: number;
    day: number;
    exerciseId: string;
    occurrence: number;
    name: string;
  } | null>(null);
  const clearCopySource = () => {
    setCopySourceMode(false);
    setCopySourceSession(null);
    setCopySourcePick(null);
  };
  const closeCopyPanel = () => {
    setCopyFor(null);
    setCopyFilter('');
    clearCopySource();
  };
  const [demoAckForId, setDemoAckForId] = React.useState<string | null>(() => {
    try {
      return localStorage.getItem(SS_DEMO_ACK_STORAGE_KEY) === plan.id ? plan.id : null;
    } catch {
      return null;
    }
  });
  // Волна 15 (ревью): подтверждение демо-весов общее с Constructor (ключ хранит plan.id).
  const toggleDemoAck = () => {
    const next = demoAckForId === plan.id ? null : plan.id;
    setDemoAckForId(next);
    try {
      if (next) localStorage.setItem(SS_DEMO_ACK_STORAGE_KEY, next);
      else if (localStorage.getItem(SS_DEMO_ACK_STORAGE_KEY) === plan.id)
        localStorage.removeItem(SS_DEMO_ACK_STORAGE_KEY);
    } catch {
      // Хранилище недоступно — остаётся локальное состояние.
    }
  };
  // Сброс локального состояния при смене плана: иначе свёрнутые дни/упражнения,
  // открытый выбор замены, выбор калибровки и раннер/старт переезжают в чужой план.
  React.useEffect(() => {
    setCollapsedDays(new Set());
    setCollapsedEx(new Set());
    setReplaceFor(null);
    setRemoveFor(null);
    setAddFor(null);
    setAddQuery('');
    setAddStatus(null);
    setDupWeekConfirm(null);
    setPhaseTitleFor(null);
    setPhaseTitleDraft('');
    setCopyFor(null);
    setCopyStatus(null);
    setCopyFilter('');
    setCopySourceMode(false);
    setCopySourceSession(null);
    setCopySourcePick(null);
    addReturnFocusRef.current = false;
    addOpenerRef.current = null;
    setPmDeselected(new Set());
    try {
      setDemoAckForId(localStorage.getItem(SS_DEMO_ACK_STORAGE_KEY) === plan.id ? plan.id : null);
    } catch {
      setDemoAckForId(null);
    }
    setRunnerOpen(false);
    setRunnerFromLog(false);
    setMeetOpen(false);
  }, [plan.id]);
  // Волна 21: inline-подтверждение дубля недели и редактор названия блока закрываются
  // при смене/сворачивании недели и при любой правке плана (другом действии).
  React.useEffect(() => {
    setDupWeekConfirm(null);
    setPhaseTitleFor(null);
    setPhaseTitleDraft('');
  }, [expandedWeek, plan]);
  const applyExerciseReplace = (
    week: number,
    day: number,
    exId: string,
    alt: ExerciseAlternative,
    occurrence?: number,
  ) => {
    const res = replaceExerciseInPlan(plan, { week, day, exerciseId: exId, occurrence }, alt);
    if (res.ok && res.plan) {
      rememberBeforeEdit();
      clearReplanInfo();
      const saved = commitWholePlan(res.plan);
      if (!saved) {
        pendingBeforeRef.current = null;
        doMsg('⚠ Замена не сохранена (квота)', 2400);
      } else {
        doMsg(`Заменено на «${alt.name}»${res.warnings.length ? ' · ' + res.warnings.join('; ') : ''}`, 2400);
      }
      setReplaceFor(null);
    } else {
      doMsg(res.error || 'Замена не удалась', 2400);
    }
  };
  /** Есть ли канонические записи журнала этого плана для недель > source.week. */
  const hasPlanLogsAfterWeek = (roundNo: number): boolean =>
    canonicalPlanLogs(plan, sessionLogs).some((l) => {
      const w = Number(l?.week);
      return Number.isFinite(w) && w > roundNo;
    });
  /**
   * Волна 18/21 (B-5): продублировать неделю (undo/отказ — как у остальных правок плана).
   * remapLogs=false — прежний путь (логи не трогаем); remapLogs=true — после успешного
   * сохранения плана сдвинуть записи журнала недель > source на +1 (remapLogsAfterWeekShift)
   * и честно сообщить, если журнал не сохранён (квота).
   */
  const performDuplicateWeek = (week: number, sourceIdx: number, remapLogs: boolean) => {
    setDupWeekConfirm(null);
    closePhaseTitleEditor();
    const res = duplicateWeekInPlan(plan, { week });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось продублировать неделю'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Дублирование не сохранено (квота)', 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    const overLimitNote = Number(res.plan.weeks) > 16 ? ' · План длиннее 16 недель — мастер ограничен 16' : '';
    if (remapLogs) {
      const allLogs = loadSessionLog();
      const remap = remapLogsAfterWeekShift(allLogs, { planId: plan.id, sourceWeek: week, delta: 1 });
      const remapWarnings = remap.warnings.length ? ` · ⚠ ${remap.warnings.join('; ')}` : '';
      if (remap.moved > 0) {
        const logsSaved = saveSessionLog(remap.logs);
        if (!logsSaved) {
          doMsg('⚠ План продублирован, но журнал не сохранён (квота) — логи не перенумерованы' + overLimitNote, 4000);
        } else {
          doMsg(
            `✅ Неделя продублирована · журнал сдвинут: ${ruCount(remap.moved, RU_ENTRIES)}${warnings}${overLimitNote}${remapWarnings}`,
            4000,
          );
          try {
            window.dispatchEvent(new Event('he-ss-session-log-updated'));
          } catch {
            /* noop */
          }
        }
      } else {
        // moved === 0: журнал не меняли — событие не шлём, сообщение обычное.
        doMsg(`✅ Неделя продублирована${warnings}${overLimitNote}${remapWarnings}`, 2400);
      }
    } else {
      // Журнал/прогресс привязаны к номерам недель: при сдвиге недель > source их записи
      // остаются на старых номерах — честно предупреждаем, если такие записи уже есть.
      const logsShiftWarning = hasPlanLogsAfterWeek(week)
        ? ` · ⚠ В журнале есть записи для недель > ${week} — их номера не сдвинуты: проверьте прогресс или не дублируйте прожитые недели.`
        : '';
      doMsg(`✅ Неделя продублирована${warnings}${overLimitNote}${logsShiftWarning}`, logsShiftWarning ? 4000 : 2400);
    }
    // Копия вставлена сразу после исходной недели (индекс sourceIdx + 1 в новом массиве).
    onToggleWeek(sourceIdx + 1);
  };
  /** Клик «⧉ Дублировать неделю»: при логах недель > N — inline-confirm (B-5), иначе дубль сразу. */
  const duplicateWeek = (week: number, sourceIdx: number) => {
    // Волна 19 (B-20): лимит плана 16 недель — дубль сверх лимита запрещён на уровне UI.
    if (weeksCount >= 16) {
      doMsg('⚠ Лимит плана — 16 недель', 2400);
      return;
    }
    if (dupWeekConfirm && dupWeekConfirm.week === week) {
      setDupWeekConfirm(null);
      return;
    }
    if (hasPlanLogsAfterWeek(week)) {
      closePhaseTitleEditor();
      setDupWeekConfirm({ week, sourceIdx });
      return;
    }
    setDupWeekConfirm(null);
    performDuplicateWeek(week, sourceIdx, false);
  };
  /** Волна 21 (F-1): перестановка недели (undo/квота как у остальных правок; safety не гейтит). */
  const moveWeek = (week: number, dir: -1 | 1) => {
    const res = moveWeekInPlan(plan, { week, dir });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось переместить неделю'), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || 'Перемещение не требуется'), 2400);
      return;
    }
    const oldIdx = plan.weeksData.findIndex((w) => w && Number(w.week) === week);
    const targetIdx = oldIdx + dir;
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Перемещение не сохранено (квота)', 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`✅ Неделя перемещена${warnings}`, 2400);
    // Перемещённый контент теперь на позиции targetIdx; раскрываем его новый индекс в plan.weeksData.
    const movedWeekNo = res.plan.weeksData[targetIdx]?.week;
    if (movedWeekNo !== undefined) {
      const newIdx = res.plan.weeksData.findIndex((w) => w && Number(w.week) === Number(movedWeekNo));
      if (newIdx >= 0) onToggleWeek(newIdx);
    }
    setDupWeekConfirm(null);
    closePhaseTitleEditor();
  };
  /** Волна 21 (F-1): перестановка дня в неделе; expandedWeek не меняется (как и выбор дня). */
  const moveDay = (week: number, day: number, dir: -1 | 1) => {
    const res = moveDayInWeek(plan, { week, day, dir });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось переместить день'), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || 'Перемещение не требуется'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Перемещение не сохранено (квота)', 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`✅ День перемещён${warnings}`, 2400);
    setDupWeekConfirm(null);
    closePhaseTitleEditor();
  };
  /** Волна 21 (F-8): открыть/закрыть inline-редактор названия блока недели. */
  const openPhaseTitleEditor = (weekNo: number, currentTitle: string) => {
    if (phaseTitleFor === weekNo) {
      closePhaseTitleEditor();
      return;
    }
    setDupWeekConfirm(null);
    setAddFor(null);
    setAddQuery('');
    setAddStatus(null);
    setRemoveFor(null);
    setReplaceFor(null);
    setCopyFor(null);
    setCopyStatus(null);
    setPhaseTitleFor(weekNo);
    setPhaseTitleDraft(currentTitle);
  };
  /** Волна 21 (F-8): сохранить/очистить название блока (пустая строка → снять поле). */
  const savePhaseTitle = (weekNo: number, override?: string) => {
    const raw = override !== undefined ? override : phaseTitleDraft;
    const trimmed = raw.trim();
    const res = setWeekPhaseTitleInPlan(plan, { week: weekNo, title: trimmed === '' ? null : trimmed });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось сохранить название блока'), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      closePhaseTitleEditor();
      doMsg('ℹ ' + (res.warnings[0] || 'Название блока не изменилось'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Название блока не сохранено (квота)', 2400);
      return;
    }
    closePhaseTitleEditor();
    doMsg(trimmed === '' ? '✅ Название блока очищено' : '✅ Название блока сохранено', 2400);
  };
  /** Волна 18: продублировать день (сессию) недели — inline-кнопка в шапке дня. */
  const duplicateDay = (week: number, day: number) => {
    const res = duplicateDayInPlan(plan, { week, day });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось продублировать день'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Дублирование не сохранено (квота)', 2400);
      return;
    }
    const targetWeek = res.plan.weeksData.find((w) => w && w.week === week);
    const days = targetWeek ? targetWeek.sessions.map((s) => Number(s.day)).filter((n) => Number.isFinite(n)) : [];
    const newDay = days.length ? Math.max(...days) : day + 1;
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`✅ День продублирован (нед ${week} · день ${day}→${newDay})${warnings}`, 2400);
  };
  /**
   * Волна 18/20: скопировать упражнение (любой источник, с учётом occurrence) в целевую
   * сессию плана — общий путь для копирования текущей карточки и источника из другой сессии.
   */
  const runCopyExercise = (
    src: { week: number; day: number; exerciseId: string; occurrence: number },
    srcKey: string,
    dstWeek: number,
    dstDay: number,
  ) => {
    const res = copyExerciseToSession(plan, src, { week: dstWeek, day: dstDay });
    if (!res.ok || !res.plan) {
      const text = '⚠ ' + (res.error || 'Не удалось скопировать упражнение');
      setCopyStatus({ key: srcKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      const text = 'ℹ ' + (res.warnings[0] || 'Упражнение уже есть в этой сессии');
      setCopyStatus({ key: srcKey, tone: 'warn', text });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      const text = '⚠ Копирование не сохранено (квота)';
      setCopyStatus({ key: srcKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    const text = `✅ Скопировано в нед ${dstWeek} · дн ${dstDay}${warnings}`;
    setCopyStatus({ key: srcKey, tone: res.warnings.length ? 'warn' : 'ok', text });
    doMsg(text, 2400);
    closeCopyPanel();
  };
  /** Волна 18: копирование текущего упражнения карточки (источник = wk.week/sess.day/ex/occurrence). */
  const handleCopyExercise = (
    srcWeek: number,
    srcDay: number,
    ex: { id: string; name: string },
    occurrence: number,
    srcKey: string,
    dstWeek: number,
    dstDay: number,
  ) => runCopyExercise({ week: srcWeek, day: srcDay, exerciseId: ex.id, occurrence }, srcKey, dstWeek, dstDay);
  /**
   * Волна 16: применить упражнение из этой недели/дня ко всем другим неделям плана.
   * Волна 17: occurrence — 0-based вхождение среди дублей id в сессии (импортированные
   * планы), чтобы источник выбирался однозначно; в целевых неделях обновляются все вхождения.
   */
  const applyExerciseToAllWeeks = (week: number, day: number, ex: { id: string; name: string }, occurrence: number) => {
    const res = applyExerciseToWeeks(plan, { week, day, exerciseId: ex.id, occurrence }, 'all');
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось применить упражнение к неделям'), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg(
        'ℹ ' + (res.warnings[0] || 'Изменений нет: упражнение уже применено или не найдено в других неделях'),
        2400,
      );
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Применение не сохранено (квота)', 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`✅ Схема применена в ${res.changedWeeks.length} нед.${warnings}`, 2400);
  };
  /**
   * Волна 21 (F-7): переключить суперсет упражнения — в группе → разъединить
   * (unlinkSuperset), вне группы → связать со следующим упражнением сессии
   * (linkSupersetWithNext). Обработка результата/undo/квота — как у остальных правок;
   * safety не гейтит; панели не открывает.
   */
  const handleToggleSuperset = (
    week: number,
    day: number,
    ex: { id: string; name: string; supersetGroup?: string },
    occurrence: number,
  ) => {
    const inGroup = normalizeSupersetGroup(ex.supersetGroup) !== null;
    const res = inGroup
      ? unlinkSuperset(plan, { week, day, exerciseId: ex.id, occurrence })
      : linkSupersetWithNext(plan, { week, day, exerciseId: ex.id, occurrence });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось изменить суперсет'), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || 'Изменений нет'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Суперсет не сохранён (квота)', 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`⛓ Суперсет: ${inGroup ? 'разъединено' : 'связано'}${warnings}`, 2400);
  };
  /**
   * Волна 22 (F-7): расширить существующий суперсет — добавить следующее упражнение
   * сессии в группу текущего (linkSupersetWithNext). Обработка результата/undo/квота —
   * как у handleToggleSuperset; движок сам проверяет лимит 4 и чужую группу.
   */
  const handleAddNextToSuperset = (
    week: number,
    day: number,
    ex: { id: string; name: string; supersetGroup?: string },
    occurrence: number,
  ) => {
    const res = linkSupersetWithNext(plan, { week, day, exerciseId: ex.id, occurrence });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось добавить в суперсет'), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || 'Изменений нет'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Суперсет не сохранён (квота)', 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`⛓ Суперсет: добавлено в группу${warnings}`, 2400);
  };
  /**
   * Волна 16: удалить упражнение из сессии после inline-подтверждения.
   * Волна 17: occurrence — 0-based вхождение среди дублей id в сессии; удаляется
   * ровно выбранная карточка, остальные дубли остаются.
   */
  const confirmRemoveExercise = (week: number, day: number, ex: { id: string; name: string }, occurrence: number) => {
    const res = removeExerciseFromPlan(plan, { week, day, exerciseId: ex.id, occurrence });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || 'Не удалось удалить упражнение'), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Удаление не сохранено (квота)', 2400);
      return;
    }
    setRemoveFor(null);
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`🗑 Удалено: ${ex.name}${warnings}`, 2400);
  };
  /** Волна 17: добавить упражнение из каталога ТА/стронга в сессию (undo как у остальных правок). */
  const handleAddExerciseInSession = (week: number, day: number, opt: { id: string; name: string }) => {
    const sessionKey = `${week}:${day}`;
    const res = addExerciseToSession(plan, { week, day, exerciseId: opt.id }, opt.id);
    if (!res.ok || !res.plan) {
      const text = '⚠ ' + (res.error || 'Не удалось добавить упражнение');
      setAddStatus({ sessionKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      const text = '⚠ Добавление не сохранено (квота)';
      setAddStatus({ sessionKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    const name = res.exerciseName || opt.name;
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    const text = `✅ Добавлено: ${name}${warnings}`;
    setAddStatus({ sessionKey, tone: res.warnings.length ? 'warn' : 'ok', text });
    doMsg(text, 2400);
    addReturnFocusRef.current = true;
    setAddFor(null);
    setAddQuery('');
  };
  /** Волна 14: пересборка остатка плана по журналу — прожитые недели не меняются. */
  const hasPlanLogs = sessionLogs.some((l) => l && l.planId === plan.id);
  const canReplanRemainder = weeksCount >= 2 && hasPlanLogs;
  const handleReplanRemainder = () => {
    replanAppliedSigRef.current = null;
    const res = replanRemainder(plan, sessionLogs, {});
    if (!res.ok || !res.plan) {
      const text = res.error || 'Пересборка недоступна';
      setReplanInfo({ tone: 'warn', text, warnings: [] });
      doMsg('⚠ ' + text, 2600);
      return;
    }
    if (res.changedWeeks.length === 0) {
      const text = res.note || 'Изменений нет: факт совпадает с планом';
      setReplanInfo({ tone: 'info', text, warnings: res.warnings || [], factSig: planFactSig });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      setReplanInfo({ tone: 'warn', text: 'Пересборка не сохранена (квота)', warnings: [] });
      doMsg('⚠ Пересборка не сохранена (квота)', 2400);
      return;
    }
    // Ревью волны 14: эффект [plan] не должен принять этот же результат за внешнюю правку.
    replanAppliedSigRef.current = planWeeksSignature(res.plan);
    // Волна 18: успешное gated-действие сбрасывает ручной override — сигнал нужно подтверждать заново.
    setSafetyOverride(null);
    setSafetyOverrideConfirm(false);
    const text = `♻ Остаток пересобран: нед ${res.changedWeeks.join(', ')} (упр ${res.changedExercises.length})`;
    setReplanInfo({ tone: 'ok', text, warnings: res.warnings || [], factSig: planFactSig });
    doMsg(text, 2800);
  };
  /** Волна 15: явное применение выбранных предложений калибровки ПМ (веса недель не пересчитываются). */
  const applyCalibration = () => {
    if (selectedPmSuggestions.length === 0) return;
    rememberBeforeEdit();
    clearReplanInfo();
    const next = applyWorkMaxSuggestions(plan, selectedPmSuggestions);
    calibrationPendingWmRef.current = JSON.stringify(next.workMax || {});
    const saved = commitWholePlan(next);
    if (!saved) {
      calibrationPendingWmRef.current = null;
      pendingBeforeRef.current = null;
      doMsg('⚠ Калибровка ПМ не сохранена (квота)', 2600);
      return;
    }
    setPmAppliedNote(PM_CALIBRATION_APPLIED_TEXT);
    // Волна 18: после успешной калибровки ручной override сбрасывается.
    setSafetyOverride(null);
    setSafetyOverrideConfirm(false);
    doMsg('ПМ обновлены (веса недель не пересчитаны — пересоберите остаток)', 2800);
  };
  /** «Где я в сезоне»: активный блок по дате старта годового плана. */
  const seasonNow = React.useMemo(() => {
    try {
      return activeSeasonBlockForDate(annual);
    } catch {
      return null;
    }
  }, [annual]);
  const methodology = taMethodologyRows(plan.mode);
  const planProvenanceText = formatPlanSourceText(
    plan.source && isPlanSourceShape(plan.source) ? plan.source : undefined,
  );
  // W6B: вещества из снимка входа (только строки-названия; дозы не читаются/не показываются).
  const planPedSubstances = React.useMemo<string[]>(() => {
    const raw = (plan.inputSnapshot as any)?.peds;
    return Array.isArray(raw) ? raw.filter((x: unknown): x is string => typeof x === 'string') : [];
  }, [plan.inputSnapshot]);
  const planPedContext = (plan.inputSnapshot as any)?.pedContext as
    { phase?: 'none' | 'on_cycle' | 'pct' | 'trt' | 'unknown'; contested?: boolean } | undefined;
  const placeholderWorkMax: string[] = collectPlaceholderWorkMax(plan);
  const hasPlaceholderWorkMax = placeholderWorkMax.length > 0;
  // Волна 14: происхождение ПМ по ключам — seed-значения, не отмеченные пользовательскими
  // (включая план на засеянных демо-ПМ, который не ловит placeholder-баннер).
  const demoWorkMax: string[] = (() => {
    const snap = plan.inputSnapshot;
    const wm = snap?.workMax ?? plan.workMax;
    if (!wm) return [];
    const placeholderSet = new Set(placeholderWorkMax);
    return demoWorkMaxKeys(wm, snap?.userWorkMaxKeys)
      .filter((k) => {
        const v = Number((wm as any)[k]);
        return Number.isFinite(v) && v > 0;
      })
      .filter((k) => isModeWorkMaxKey(plan.mode, k))
      .filter((k) => !placeholderSet.has(k));
  })();
  const demoBlocked = hasPlaceholderWorkMax && demoAckForId !== plan.id;
  // Волна 14/15: сводная ПРОВЕРКА текущего плана (errors/warnings живого движка) — компактный блок вверху.
  const planValidation = validateStrengthSportPlan(plan);
  const validationErrors: string[] = Array.isArray(planValidation?.errors) ? planValidation.errors : [];
  const validationWarnings: string[] = Array.isArray(planValidation?.warnings) ? planValidation.warnings : [];
  const validationItems = [
    ...validationErrors.map((text) => ({ kind: 'error' as const, text })),
    ...validationWarnings.map((text) => ({ kind: 'warn' as const, text })),
  ];
  const validationHasMore = validationItems.length > 6;
  const validationShown = validationExpanded ? validationItems : validationItems.slice(0, 6);
  const validationHiddenCount = validationItems.length - validationShown.length;
  // Волна 17 (аудит P2-3): снимок buildWarnings сборки/финализации отдельно от live-проверки:
  // дедуп по точному тексту с live-ошибками/предупреждениями, cap 6 + «ещё K».
  const buildWarningsAll: string[] = Array.isArray(plan.buildWarnings)
    ? plan.buildWarnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];
  const liveValidationTexts = new Set<string>([...validationErrors, ...validationWarnings]);
  const buildWarningsUnique = buildWarningsAll.filter((w) => !liveValidationTexts.has(w));
  const buildWarningsHasMore = buildWarningsUnique.length > 6;
  const buildWarningsShown = buildWarningsExpanded ? buildWarningsUnique : buildWarningsUnique.slice(0, 6);
  const buildWarningsHiddenCount = buildWarningsUnique.length - buildWarningsShown.length;
  const medleyEvents = medleyEventsForPlan(plan);
  const eventDaysCount = plan.weeksData.filter((w) => w.sessions.some((s) => s.sessionTag === 'event_day')).length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {seasonNow && (
        <div
          data-ss="season-now"
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            fontSize: 12.5,
            fontWeight: 700,
            color: '#fff',
            background: `${seasonNow.color}14`,
            border: `1px solid ${seasonNow.color}44`,
            borderRadius: 14,
            padding: '10px 12px',
            lineHeight: 1.45,
          }}
        >
          <span style={{ color: seasonNow.color, fontVariantNumeric: 'tabular-nums' }}>
            📅 Сезон: нед {seasonNow.week} из {seasonNow.totalWeeks}
          </span>
          <span>
            · блок {seasonNow.blockIndex + 1}/{annual.blocks.length}: {seasonNow.phaseLabel}
          </span>
          <span style={{ fontWeight: 600 }}>· {seasonNow.title}</span>
          {seasonNow.isDeloadWeek && <span>💤 делод</span>}
          {seasonNow.isTaperWeek && <span>📉 тейпер</span>}
          {seasonNow.isMockWeek && <span>🏁 mock</span>}
        </div>
      )}
      {hasPlaceholderWorkMax && (
        <div data-ss="demo-banner">
          <InfoBanner tone="warn" live={false}>
            ⚠ Демо-веса: не введены ПМ: {placeholderWorkMax.join(', ')} — веса от placeholder-базы 60/80/100/120; план
            не персональный.
          </InfoBanner>
        </div>
      )}
      {demoWorkMax.length > 0 && (
        <div data-ss="demo-workmax-banner">
          <InfoBanner tone="warn" live={false}>
            ⚠ ПМ совпадают с демо-набором ({demoWorkMax.join(', ')}): если вы ввели свои значения — обновите ПМ в
            конструкторе; иначе веса плана неперсональные.
          </InfoBanner>
        </div>
      )}
      {buildWarningsUnique.length > 0 && (
        <div data-ss="plan-build-warnings">
          <InfoBanner tone="warn" live={false}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>
              Предупреждения сборки/финализации: {buildWarningsUnique.length}
            </div>
            <div
              data-ss="plan-build-warnings-note"
              style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45, marginBottom: 4 }}
            >
              снимок на момент сборки/правок; live-проверка — ниже
            </div>
            {buildWarningsShown.map((text, i) => (
              <div
                key={`build-warning-${i}`}
                data-build-warning="1"
                style={{ fontSize: 12.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                ⚠ {text}
              </div>
            ))}
            {buildWarningsHiddenCount > 0 && (
              <div data-ss="plan-build-warnings-more" style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                ещё {buildWarningsHiddenCount}
              </div>
            )}
            {buildWarningsHasMore && (
              <button
                type="button"
                data-ss="plan-build-warnings-toggle"
                aria-expanded={buildWarningsExpanded}
                aria-label={buildWarningsExpanded ? 'Свернуть' : `Показать все (${buildWarningsUnique.length})`}
                onClick={() => setBuildWarningsExpanded((v) => !v)}
                style={{ ...BTN_SMALL, minHeight: 44, marginTop: 6 }}
              >
                {buildWarningsExpanded ? 'Свернуть' : `Показать все (${buildWarningsUnique.length})`}
              </button>
            )}
          </InfoBanner>
        </div>
      )}
      {validationItems.length > 0 && (
        <div data-ss="plan-validation">
          <InfoBanner tone="warn" live={false}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>
              Проверка плана: ошибок {validationErrors.length} · предупреждений {validationWarnings.length}
            </div>
            <div
              data-ss="plan-validation-note"
              style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45, marginBottom: 4 }}
            >
              Проверяется текущий план (после ручных правок, замены и пересборки остатка); предупреждения — ориентир, не
              медицинская норма.
            </div>
            {validationShown.map((item, i) => (
              <div
                key={`${item.kind}-${i}`}
                data-validation-kind={item.kind}
                style={{ fontSize: 12.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                {item.kind === 'error' ? '⛔' : '⚠'} {String(item.text)}
              </div>
            ))}
            {validationHiddenCount > 0 && (
              <div data-ss="plan-validation-more" style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                ещё {validationHiddenCount}
              </div>
            )}
            {validationHasMore && (
              <button
                type="button"
                data-ss="plan-validation-toggle"
                aria-expanded={validationExpanded}
                aria-label={validationExpanded ? 'Свернуть' : `Показать все (${validationItems.length})`}
                onClick={() => setValidationExpanded((v) => !v)}
                style={{ ...BTN_SMALL, minHeight: 44, marginTop: 6 }}
              >
                {validationExpanded ? 'Свернуть' : `Показать все (${validationItems.length})`}
              </button>
            )}
          </InfoBanner>
        </div>
      )}
      {/* Сводка — Apple glass + Highlights + StatTiles */}
      <SectionCard
        icon="📋"
        title="Сводка плана"
        subtitle={`${ruLabel(MODE_RU, plan.mode)} · ${ruLabel(PHASE_RU, plan.weeksData[0]?.phase || 'accumulation')} · ${plan.weeks} нед`}
        accent
      >
        <div data-ss="plan-history" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-ss="plan-undo"
            aria-label="Отменить правку"
            disabled={!canUndoHistory}
            onClick={handleUndo}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              opacity: canUndoHistory ? 1 : 0.45,
              cursor: canUndoHistory ? 'pointer' : 'not-allowed',
            }}
          >
            ↶ Отменить правку
          </button>
          <button
            type="button"
            data-ss="plan-redo"
            aria-label="Повторить правку"
            disabled={!canRedoHistory}
            onClick={handleRedo}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              opacity: canRedoHistory ? 1 : 0.45,
              cursor: canRedoHistory ? 'pointer' : 'not-allowed',
            }}
          >
            ↷ Повторить
          </button>
          {historyMsg && (
            <span data-ss="history-msg" role="status" style={{ fontSize: 11.5, color: TEXT_2 }}>
              {historyMsg}
            </span>
          )}
        </div>
        <div data-ss="replan-remainder" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="replan-run"
              aria-label="Пересобрать остаток по журналу"
              disabled={!canReplanRemainder || safetyGated}
              title={
                !canReplanRemainder
                  ? weeksCount < 2
                    ? 'Нужно минимум 2 недели'
                    : 'В журнале нет записей по этому плану'
                  : safetyGated
                    ? SAFETY_RAISE_HINT
                    : undefined
              }
              onClick={handleReplanRemainder}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                opacity: !canReplanRemainder || safetyGated ? 0.45 : 1,
                cursor: !canReplanRemainder || safetyGated ? 'not-allowed' : 'pointer',
              }}
            >
              ♻ Пересобрать остаток по журналу
            </button>
          </div>
          {safetyGated && (
            <div data-ss="safety-raise-hint" style={{ fontSize: 11.5, color: '#ff9f0a', lineHeight: 1.45 }}>
              {SAFETY_RAISE_HINT}
            </div>
          )}
          {replanInfo && (
            <div
              data-ss="replan-status"
              data-stale={replanFactStale ? 'true' : undefined}
              role="status"
              aria-live="polite"
              style={{
                fontSize: 11.5,
                lineHeight: 1.45,
                color: replanFactStale
                  ? '#ff9f0a'
                  : replanInfo.tone === 'warn'
                    ? '#ff9f0a'
                    : replanInfo.tone === 'ok'
                      ? '#30d158'
                      : TEXT_2,
              }}
            >
              {replanFactStale ? REPLAN_FACT_STALE_TEXT : replanInfo.text}
            </div>
          )}
          {replanInfo && !replanFactStale && replanInfo.warnings.length > 0 && (
            <div data-ss="replan-warnings" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.45 }}>
              {replanInfo.warnings.slice(0, 6).map((w, i) => (
                <div key={i}>· {w}</div>
              ))}
              {replanInfo.warnings.length > 6 && <div>ещё {replanInfo.warnings.length - 6}</div>}
            </div>
          )}
          <div data-ss="replan-hint" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            Прожитые недели не меняются; веса будущих недель масштабируются по факту e1RM (эвристика приложения).
          </div>
        </div>
        {(pmCalibration.suggestions.length > 0 || pmCalibration.warnings.length > 0 || pmAppliedNote) && (
          <div data-ss="pm-calibration" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: TEXT_2 }}>
              Калибровка ПМ по журналу{pmCalibration.suggestions.length > 0 ? ' (предложения)' : ''}
            </div>
            {pmCalibration.suggestions.length > 0 && (
              <>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    alignItems: 'flex-start',
                    maxWidth: '100%',
                  }}
                >
                  {pmCalibration.suggestions.map((s) => {
                    const active = !pmDeselected.has(s.key);
                    const best = s.basis[0];
                    const factorText = String(s.factor);
                    const details: string[] = [];
                    if (best) {
                      details.push(`факт e1RM ${best.e1rmKg} кг по ${best.weightKg}×${best.reps}, нед ${best.week}`);
                    }
                    details.push(`×${factorText}`);
                    if (s.clamped) details.push('кламп');
                    const itemText = `${s.key}: ${s.currentMaxKg} → ${s.suggestedMaxKg} кг (${details.join('; ')})`;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        data-ss="pm-calibration-item"
                        data-key={s.key}
                        aria-pressed={active}
                        aria-label={itemText}
                        onClick={() => togglePmKey(s.key)}
                        style={{ ...(active ? CHIP_ACTIVE : CHIP), textAlign: 'left', maxWidth: '100%' }}
                      >
                        {itemText}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <button
                    type="button"
                    data-ss="pm-calibration-apply"
                    aria-label="Применить выбранные ПМ"
                    disabled={selectedPmSuggestions.length === 0 || safetyGated}
                    title={safetyGated ? SAFETY_RAISE_HINT : undefined}
                    onClick={applyCalibration}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      opacity: selectedPmSuggestions.length === 0 || safetyGated ? 0.45 : 1,
                      cursor: selectedPmSuggestions.length === 0 || safetyGated ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Применить выбранные ПМ
                  </button>
                </div>
                {safetyGated && (
                  <div data-ss="safety-raise-hint" style={{ fontSize: 11.5, color: '#ff9f0a', lineHeight: 1.45 }}>
                    {SAFETY_RAISE_HINT}
                  </div>
                )}
              </>
            )}
            {pmCalibration.warnings.length > 0 && (
              <div data-ss="pm-calibration-warnings" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.45 }}>
                {pmCalibration.warnings.slice(0, 4).map((w, i) => (
                  <div key={i}>· {w}</div>
                ))}
                {pmCalibration.warnings.length > 4 && <div>ещё {pmCalibration.warnings.length - 4}</div>}
              </div>
            )}
            {pmAppliedNote && (
              <div
                data-ss="pm-calibration-applied"
                role="status"
                aria-live="polite"
                style={{ fontSize: 11.5, lineHeight: 1.45, color: '#30D158' }}
              >
                {pmAppliedNote}
              </div>
            )}
            <div data-ss="pm-calibration-note" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
              {pmCalibration.note} Веса недель не пересчитываются автоматически — запустите «Пересобрать остаток» или
              правьте вручную.
            </div>
          </div>
        )}
        <div data-ss="closed-loop" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: TEXT_2 }}>Замкнутый цикл: план ↔ журнал</div>
          {closedLoop.items.map((item) => (
            <div key={item.id} data-closed-loop-item={item.id} data-kind={item.kind}>
              <InfoBanner tone={item.kind === 'info' ? 'info' : 'warn'} live={false}>
                {item.text}
              </InfoBanner>
            </div>
          ))}
          {hasPlanLogs || !closedLoop.canScaleUp ? (
            <div
              data-ss="closed-loop-scale"
              style={{
                fontSize: 12,
                fontWeight: 700,
                lineHeight: 1.45,
                color: closedLoop.canScaleUp ? '#30D158' : '#FF9F0A',
              }}
            >
              {closedLoop.canScaleUp
                ? 'Можно повышать нагрузку по плану'
                : `Повышение нагрузки отложить: ${
                    closedLoop.blockerLabels && closedLoop.blockerLabels.length
                      ? closedLoop.blockerLabels.join('; ')
                      : closedLoop.blockers.join(', ')
                  }`}
            </div>
          ) : (
            <div data-ss="closed-loop-no-data" style={{ fontSize: 11.5, lineHeight: 1.45, color: TEXT_2 }}>
              Нет данных журнала для оценки — сигналы появятся после тренировок
            </div>
          )}
          {safetyBlockedLive && (
            <div
              data-ss="safety-override-block"
              style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}
            >
              {safetyOverrideActive ? (
                <div data-ss="safety-override-active" style={{ fontSize: 11.5, lineHeight: 1.45, color: '#ff9f0a' }}>
                  Повышение разблокировано вручную («Всё равно применить»): сигнал безопасности/боли остаётся в силе.
                </div>
              ) : safetyOverrideConfirm ? (
                <div
                  data-ss="safety-override-confirm"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    alignItems: 'flex-start',
                    background: 'rgba(255,159,10,0.08)',
                    border: '0.5px solid rgba(255,159,10,0.25)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontSize: 11.5,
                    color: '#fff',
                    lineHeight: 1.45,
                    maxWidth: '100%',
                  }}
                >
                  <span>
                    Сигнал безопасности/боли активен. Всё равно разблокировать повышение (калибровку ПМ и пересборку
                    остатка)?
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      data-ss="safety-override-ok"
                      aria-label="Да, применить повышение вопреки сигналу безопасности"
                      onClick={() => {
                        setSafetyOverride({ planId: plan.id, key: safetyBlockerKey });
                        setSafetyOverrideConfirm(false);
                      }}
                      style={{
                        ...BTN_SMALL,
                        minHeight: 44,
                        padding: '8px 12px',
                        fontSize: 12,
                        background: 'rgba(255,159,10,0.22)',
                        border: '0.5px solid rgba(255,159,10,0.4)',
                        color: '#fff',
                      }}
                    >
                      Да, применить
                    </button>
                    <button
                      type="button"
                      data-ss="safety-override-cancel"
                      aria-label="Отмена разблокировки повышения"
                      onClick={() => setSafetyOverrideConfirm(false)}
                      style={{
                        ...BTN_SMALL,
                        minHeight: 44,
                        padding: '8px 12px',
                        fontSize: 12,
                        background: 'rgba(255,255,255,0.06)',
                        color: '#fff',
                      }}
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  data-ss="safety-override"
                  aria-label="Всё равно применить повышение вопреки сигналу безопасности"
                  onClick={() => setSafetyOverrideConfirm(true)}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    padding: '8px 10px',
                    fontSize: 12,
                    background: 'transparent',
                    border: '0.5px solid rgba(255,159,10,0.4)',
                    color: '#ffb340',
                    textDecoration: 'underline',
                  }}
                >
                  Всё равно применить
                </button>
              )}
            </div>
          )}
          <div data-ss="closed-loop-note" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
            {closedLoop.note}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 10 }}>
          <StatTile label="Недель" value={String(plan.weeks)} color={modeColor} sub={plan.patternId} icon="📅" />
          <StatTile
            label="Дней/нед"
            value={`${days}×`}
            color={modeColor}
            sub={ruLabel(LEVEL_RU, plan.level)}
            icon="🗓️"
          />
          <StatTile
            label="Сетов"
            value={String(plan.weeksData.reduce((a, w) => a + (w.totalSets || 0), 0))}
            color={modeColor}
            sub="за цикл"
            icon="📊"
          />
          <StatTile
            label="Тоннаж"
            value={`${Math.round(plan.weeksData.reduce((a, w) => a + (w.totalTonnage || 0), 0) / 1000)}т`}
            color={modeColor}
            sub="за цикл"
            icon="⚖️"
          />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
            {ruLabel(MODE_RU, plan.mode)}
          </Badge>
          <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
            {ruLabel(PHASE_RU, plan.weeksData[0]?.phase || '')}
          </Badge>
          <Badge>{plan.patternId}</Badge>
          {plan.inputSnapshot?.startDate && (
            <Badge>
              Старт <Highlight>{plan.inputSnapshot.startDate}</Highlight>
            </Badge>
          )}
          {plan.inputSnapshot?.focus && (
            <Badge
              color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}
              bg={mode === 'strongman' ? STRONG_SOFT : ACCENT_SOFT}
              border={mode === 'strongman' ? STRONG_BORDER : ACCENT_BORDER}
            >
              Фокус {plan.inputSnapshot.focus}
            </Badge>
          )}
        </div>
        <div data-ss="date-shift" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span data-ss="date-shift-start" style={{ fontSize: 12, fontWeight: 700, color: TEXT_2 }}>
            Старт: {planStartDateIso(plan) ?? '—'}
          </span>
          {[
            { days: -1, key: 'shift-minus-day', label: '−1д', aria: 'Сдвинуть старт на −1 день' },
            { days: 1, key: 'shift-plus-day', label: '+1д', aria: 'Сдвинуть старт на +1 день' },
            { days: -7, key: 'shift-minus-week', label: '−1н', aria: 'Сдвинуть старт на −1 неделю' },
            { days: 7, key: 'shift-plus-week', label: '+1н', aria: 'Сдвинуть старт на +1 неделю' },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              data-ss={b.key}
              aria-label={b.aria}
              onClick={() => handleShiftDates(b.days)}
              style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, padding: '8px 10px' }}
            >
              {b.label}
            </button>
          ))}
          <span style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4, width: '100%' }}>
            Сдвиг календаря текущего плана; дата старта мастера — по понедельникам.
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto' as const,
            scrollbarWidth: 'none' as const,
            WebkitOverflowScrolling: 'touch' as const,
            paddingBottom: 2,
          }}
        >
          {plan.weeksData.map((w) => (
            <span
              key={w.week}
              style={{
                flexShrink: 0,
                padding: '6px 10px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.045)',
                border: '0.5px solid rgba(255,255,255,0.07)',
                fontSize: 12,
                fontWeight: 600,
                color: '#fff',
                fontFamily: '-apple-system, system-ui, sans-serif',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              Н{w.week} ·{' '}
              <Highlight color={w.deload ? '#f59e0b' : (w as any).taper ? '#60a5fa' : modeColor}>
                {w.totalSets}
              </Highlight>{' '}
              · <Highlight>{Math.round((w.totalTonnage || 0) / 1000)}т</Highlight>
            </span>
          ))}
        </div>
        {/* Sinclair / DOTS блок */}
        {(() => {
          const bw = (plan.inputSnapshot as any)?.bodyweight as number | undefined;
          if (!bw || !plan.workMax) return null;
          const wm: any = plan.workMax || {};
          let total = 0;
          if (plan.mode === 'weightlifting') total = (wm.snatch || 0) + (wm.cleanJerk || wm.clean || 0);
          else if (plan.mode === 'strongman')
            total = (wm.deadlift || 0) + (wm.logPress || wm.overheadPress || 0) + (wm.backSquat || 0);
          else total = (wm.snatch || 0) + (wm.cleanJerk || 0) + (wm.backSquat || 0);
          if (!total) return null;
          const reportLines = buildStrengthSportReport(plan).split('\n');
          const sinLine = reportLines.find((l) => l.includes('Sinclair') || l.includes('DOTS'));
          return sinLine ? (
            <div
              style={{
                fontSize: 13,
                color: '#fff',
                background: 'rgba(255,255,255,0.035)',
                padding: '12px 14px',
                borderRadius: 14,
                border: '0.5px solid rgba(255,255,255,0.07)',
                lineHeight: 1.5,
              }}
            >
              {sinLine.split('·').map((p, i) => (
                <span key={i} style={{ marginRight: 6 }}>
                  {p
                    .trim()
                    .split(' ')
                    .map((w, j) =>
                      /[0-9]/.test(w) ? (
                        <Highlight key={j} color={modeColor}>
                          {w}
                        </Highlight>
                      ) : (
                        w + ' '
                      ),
                    )
                    .reduce(
                      (a, c) =>
                        (
                          <>
                            {a} {c}
                          </>
                        ) as any,
                      null as any,
                    )}
                </span>
              ))}
            </div>
          ) : null;
        })()}
        {plan.outsideMetrics && (
          <InfoBanner tone={plan.outsideMetrics.interference === 'high' ? 'warn' : 'info'} live={false}>
            <Highlight color={plan.outsideMetrics.interference === 'high' ? '#ff9f0a' : '#30d158'}>
              {plan.outsideMetrics.weeklyLoad} load
            </Highlight>{' '}
            → объём <Highlight>×{plan.outsideMetrics.volumeMultiplier}</Highlight> · {plan.outsideMetrics.interference}
          </InfoBanner>
        )}
        {plan.rationale?.length ? (
          <div
            style={{
              fontSize: 13,
              color: '#fff',
              background: 'rgba(0,0,0,0.16)',
              padding: '12px 14px',
              borderRadius: 14,
              border: '0.5px solid rgba(255,255,255,0.07)',
              lineHeight: 1.55,
            }}
          >
            {plan.rationale.slice(0, 3).map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 8 }}>
                <span style={{ color: modeColor }}>•</span>
                <span>{r}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div data-ss="plan-explain" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="plan-why-plan"
              aria-haspopup="dialog"
              aria-label="Почему такой план: цель, сплит, бюджет, фазы, безопасность, источники"
              onClick={openWhyPlan}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 12.5,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <SsIcon name="info" size={15} /> Почему такой план?
            </button>
          </div>
          <div
            data-ss="plan-provenance"
            style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, opacity: 0.86, overflowWrap: 'anywhere' }}
          >
            {planProvenanceText}
          </div>
          <div data-ss="plan-ped-card">
            <StrengthPedContextCard
              substances={planPedSubstances}
              phase={planPedContext?.phase ?? 'unknown'}
              contested={planPedContext?.contested === true}
              workMode={workMode}
              compact
              defaultOpen={false}
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard
        icon="📚"
        title={
          plan.mode === 'strongman'
            ? 'Методика тренинга стронга'
            : plan.mode === 'hybrid'
              ? 'Методика тренинга ТА и стронга'
              : 'Методика тренинга тяжёлой атлетики'
        }
        subtitle="Что, зачем и почему в плане · источники"
        collapsible
        defaultOpen={false}
        summary={`${methodology.length} принципов · что/зачем/почему`}
      >
        <div data-ss="methodology" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {methodology.map((r) => (
            <div
              key={r.id}
              data-ss={`methodology-${r.id}`}
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: '0.5px solid rgba(255,255,255,0.08)',
                borderRadius: 8,
                padding: '8px 10px',
              }}
            >
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: plan.mode === 'strongman' ? ACCENT_STRONG : ACCENT,
                }}
              >
                {r.title}
              </div>
              <div style={{ fontSize: 11.5, color: '#fff', lineHeight: 1.5 }}>{r.body}</div>
              <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4, marginTop: 2 }}>Источник: {r.source}</div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon="🗓️"
        title="Gantt фаз"
        subtitle="Накопление · интенсификация · пик · taper 1-2нед перед стартом"
        collapsible
        defaultOpen={false}
        summary={`${plan.weeks} нед · ${ruCount(plan.weeksData.length, RU_BLOCKS)}`}
      >
        <StrengthGantt weeks={plan.weeksData} totalWeeks={plan.weeks} />
        <div
          style={{
            fontSize: 12,
            color: TEXT_3,
            background: 'rgba(255,255,255,0.035)',
            padding: '10px 12px',
            borderRadius: 12,
            border: '0.5px solid rgba(255,255,255,0.05)',
            lineHeight: 1.5,
          }}
        >
          Тапер (разгрузка объёма) 1–2 нед выносится отдельной фазой в Gantt.{' '}
          {plan.mode === 'weightlifting' ? (
            <>
              С датой старта — дат-тейпер ТА: cessation по таблице TAPER_CESSATION_DAYS — классика{' '}
              {cessationDaysFor('snatch', sex)}/{cessationDaysFor('clean_and_jerk', sex)} д, приседы{' '}
              {cessationDaysFor('front_squat', sex)}/{cessationDaysFor('back_squat', sex)} д
              {sex === 'male' ? ' (мужчинам +1 д к базе таблицы)' : ''}; W-1 объём <b>×0.60</b> вес <b>×0.90</b>, W-2{' '}
              <b>×0.70</b> / <b>×0.92</b> (WL_TAPER). Без даты — внешний тапер <b>×0.55 → ×0.45</b>.
            </>
          ) : (
            <>
              С датой старта работает <b>дат-тейпер</b>: per-event cessation (йок/камень/тяга 7-8 д, лог/фермер 5-6 д) +
              Winwood W-1 <b>×0.45 int ×0.50</b>, W-2 <b>×0.55 int ×0.75</b>; модель toro4 — мягче (<b>×0.65</b>). Без
              даты — внешний тапер <b>×0.55 → ×0.45</b>.
            </>
          )}
        </div>
      </SectionCard>

      <StrengthPlanVisualsCard plan={plan} />

      {plan.mode === 'weightlifting' &&
        (plan.workMax.snatch || 0) > 0 &&
        (plan.workMax.cleanJerk || (plan.workMax as any).clean || 0) > 0 &&
        (() => {
          // Стратегия из сборки (раньше всегда 'balanced' — выбор пользователя игнорировался).
          const wlStrategy = ((plan.inputSnapshot as any)?.contestStrategy || 'balanced') as
            'conservative' | 'balanced' | 'aggressive';
          const pctLabel = WL_STRATEGY_PCT_LABEL[wlStrategy] || WL_STRATEGY_PCT_LABEL.balanced;
          const entryTotalKg =
            Number((plan.inputSnapshot as any)?.entryTotalKg) > 0
              ? Number((plan.inputSnapshot as any).entryTotalKg)
              : undefined;
          // Один канон: сначала план, который уже посчитал движок; иначе — тот же движок с теми же входами.
          const meet =
            (plan as any).wlMeetPlan ||
            buildWLMeetPlan(
              plan.workMax.snatch as number,
              (plan.workMax.cleanJerk || (plan.workMax as any).clean) as number,
              wlStrategy,
              {
                bodyweight,
                sex,
                entryTotalKg,
                weighInHours:
                  (plan.inputSnapshot as any)?.weightCutProtocolSS?.weighInType === 'same_day_2h' ? 2 : undefined,
              },
            );
          return meet ? (
            <div data-ss="attempts">
              <SectionCard
                icon="🏋️"
                title="Попытки ТА · IWF 1кг"
                subtitle={`Тотал ${meet.total}кг`}
                accent
                collapsible
                defaultOpen={false}
                summary={`Тотал ${meet.total}кг · ${pctLabel}`}
              >
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                    Тотал <Highlight color="#0a84ff">{meet.total}кг</Highlight>
                  </Badge>
                  {meet.sinclair && (
                    <Badge color="#30d158" bg="rgba(48,209,88,0.10)" border="rgba(48,209,88,0.18)">
                      Sinclair заявок <Highlight color="#30d158">{meet.sinclair}</Highlight>
                    </Badge>
                  )}
                  {(() => {
                    const g = calcGAMX(meet.total, bodyweight, sex);
                    return g != null ? (
                      <Badge color="#7dd3fc" bg="rgba(125,211,252,0.10)" border="rgba(125,211,252,0.20)">
                        GAMX заявок <Highlight color="#7dd3fc">{g}</Highlight>
                      </Badge>
                    ) : null;
                  })()}
                  <Badge>вес {bodyweight}кг</Badge>
                </div>
                <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.5 }}>
                  ⏱ {attemptCardLine()} · 2:00 при двух подряд · уменьшение веса — только до старта таймера (TCRR
                  6.6.7-6.6.12)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div
                    style={{
                      background: 'rgba(255,255,255,0.035)',
                      padding: '14px 16px',
                      borderRadius: 16,
                      border: '0.5px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#fff',
                        marginBottom: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      ⚡️ Рывок{' '}
                      <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                        {meet.total ? Math.round((meet.snatch.opener / meet.total) * 100) + '%' : ''}
                      </Badge>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 15,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <Highlight color="#30d158">{meet.snatch.opener}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff9f0a">{meet.snatch.second}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff3b30">{meet.snatch.third}кг</Highlight>
                    </div>
                    <div style={{ fontSize: 12, color: TEXT_3, marginTop: 6, lineHeight: 1.5 }}>{pctLabel} от ПМ</div>
                  </div>
                  <div
                    style={{
                      background: 'rgba(255,255,255,0.035)',
                      padding: '14px 16px',
                      borderRadius: 16,
                      border: '0.5px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#fff',
                        marginBottom: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      🏋️ Толчок{' '}
                      <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                        {meet.total ? Math.round((meet.cleanJerk.opener / meet.total) * 100) + '%' : ''}
                      </Badge>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 15,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <Highlight color="#30d158">{meet.cleanJerk.opener}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff9f0a">{meet.cleanJerk.second}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff3b30">{meet.cleanJerk.third}кг</Highlight>
                    </div>
                    <div style={{ fontSize: 12, color: TEXT_3, marginTop: 6, lineHeight: 1.5 }}>{pctLabel} от ПМ</div>
                  </div>
                </div>
                {meet.entryRuleWarning && (
                  <div
                    style={{
                      fontSize: 12,
                      color: '#ff9f0a',
                      background: 'rgba(255,159,10,0.08)',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '0.5px solid rgba(255,159,10,0.22)',
                      marginBottom: 8,
                    }}
                  >
                    ⚠ {meet.entryRuleWarning}
                  </div>
                )}
                <div
                  style={{
                    fontSize: 13,
                    color: '#fff',
                    background: 'rgba(0,0,0,0.16)',
                    padding: '12px 14px',
                    borderRadius: 14,
                    border: '0.5px solid rgba(255,255,255,0.07)',
                    lineHeight: 1.5,
                  }}
                >
                  {wlAttemptRationale(meet)
                    .slice(0, 3)
                    .map((t, i) => (
                      <span key={i} style={{ marginRight: 8 }}>
                        {t.includes('кг')
                          ? t.split(' ').map((w, j) =>
                              /[0-9]/.test(w) ? (
                                <Highlight key={j} color="#0a84ff">
                                  {w}
                                </Highlight>
                              ) : (
                                w + ' '
                              ),
                            )
                          : t}
                      </span>
                    ))}
                </div>
              </SectionCard>
            </div>
          ) : null;
        })()}
      {(plan as any).mockMeet ? (
        <SectionCard
          icon="🏁"
          title="Mock-старт"
          subtitle="Симуляция 3+3, не реальный старт"
          collapsible
          defaultOpen={false}
          summary={`тотал ${(plan as any).mockMeet.total} кг`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
            <Badge>
              Рывок <Highlight color="#30d158">{(plan as any).mockMeet.snatch.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              Толчок <Highlight color="#30d158">{(plan as any).mockMeet.cleanJerk.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              Тотал <Highlight color="#f59e0b">{(plan as any).mockMeet.total}</Highlight>
            </Badge>
          </div>
          {(plan as any).mockMeet.snatchWarmup?.length || (plan as any).mockMeet.cleanJerkWarmup?.length ? (
            <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>
              Разминка: рывок{' '}
              {(plan as any).mockMeet.snatchWarmup
                ?.map((w: any) => `${Math.round(w.pct * 100)}%×${w.reps}`)
                .join(' → ') || '—'}
              {' · '}толчок{' '}
              {(plan as any).mockMeet.cleanJerkWarmup
                ?.map((w: any) => `${Math.round(w.pct * 100)}%×${w.reps}`)
                .join(' → ') || '—'}
            </div>
          ) : null}
          {((plan as any).mockMeet.warnings || []).slice(0, 3).map((w: string, i: number) => (
            <div key={i} style={{ fontSize: 11, color: '#ff9f0a', marginTop: 4 }}>
              ⚠ {w}
            </div>
          ))}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{(plan as any).mockMeet.note}</div>
        </SectionCard>
      ) : null}
      {(plan.inputSnapshot as any)?.contest?.events?.length ? (
        <SectionCard
          icon="🏆"
          title="Контест-пакет"
          subtitle={`${ruCount((plan.inputSnapshot as any).contest.events.length, RU_EVENTS)} · ${contestStrategyRu((plan.inputSnapshot as any).contestStrategy)} · тапер ≈${taperLengthDaysFor(plan.mode, sex)}д`}
          strong
          collapsible
          defaultOpen={false}
          summary={`${ruCount((plan.inputSnapshot as any).contest.events.length, RU_EVENTS)} · ${contestStrategyRu((plan.inputSnapshot as any).contestStrategy)}`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(plan.inputSnapshot as any).contest.events.map((e: any, i: number) => (
              <span
                key={i}
                style={{
                  padding: '7px 12px',
                  borderRadius: 12,
                  background: 'rgba(245,158,11,0.10)',
                  border: '0.5px solid rgba(245,158,11,0.20)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#fff',
                }}
              >
                <HighlightStrong>{(EVENT_META as any)[e.id]?.label || e.id}</HighlightStrong>{' '}
                {ruLabel(CONTEST_FORMAT_RU as Record<string, string>, e.format) || e.format}{' '}
                {e.weight ? `${e.weight}кг` : ''} {e.distanceM ? `${e.distanceM}м` : ''}{' '}
                {e.timeCapS ? `cap${e.timeCapS}с` : ''} {e.heightCm ? `${e.heightCm}см` : ''} {e.turn ? 'разв.' : ''}{' '}
                {TAPER_CESSATION_DAYS[e.id] ? `· cess ${cessationDaysFor(e.id, sex)}д` : ''}
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {(() => {
              const rows = (plan.inputSnapshot as any).contest.events.map((e: any) => {
                // P1-11: единый источник ПМ — тот же basePmFor, что у движка (без дублей цепочки).
                const label = (EVENT_META as any)[e.id]?.label || e.id;
                const weightKg = Number(e.weight);
                if (!(Number.isFinite(weightKg) && weightKg > 0)) {
                  return (
                    <span
                      key={e.id}
                      data-contest-event={e.id}
                      title="Вес ивента не задан — % ПМ не считается"
                      style={{
                        padding: '7px 12px',
                        borderRadius: 12,
                        background: 'rgba(255,159,10,0.10)',
                        border: '0.5px solid rgba(255,159,10,0.18)',
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#fff',
                      }}
                    >
                      {label} — нет данных
                    </span>
                  );
                }
                const pm = basePmFor(e.id, plan.workMax);
                const fallbackKey = basePmFallbackKey(e.id, plan.workMax);
                const ratio = Math.round((pm / weightKg) * 100);
                const place = ratio >= 100 ? 1 : ratio >= 95 ? 2 : ratio >= 90 ? 3 : 4;
                return (
                  <span
                    key={e.id}
                    data-contest-event={e.id}
                    data-ratio={ratio}
                    data-demo-pm={fallbackKey ? '1' : undefined}
                    title={fallbackKey ? `ПМ не задан (${fallbackKey}) — демо-ПМ basePmFor` : undefined}
                    style={{
                      padding: '7px 12px',
                      borderRadius: 12,
                      background: ratio >= 100 ? 'rgba(48,209,88,0.12)' : 'rgba(255,159,10,0.10)',
                      border: `0.5px solid ${ratio >= 100 ? 'rgba(48,209,88,0.22)' : 'rgba(255,159,10,0.18)'}`,
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#fff',
                    }}
                  >
                    {label} {ratio}% · P{place}
                  </span>
                );
              });
              return rows;
            })()}
          </div>
          <InfoBanner tone="strong" live={false}>
            Прогрессия: 85%→100% к контесту · дистанции/высота/cap/разворот из пакета · medley по implements контеста ·
            стратегия {contestStrategyRu((plan.inputSnapshot as any).contestStrategy)} →{' '}
            {(() => {
              const s = (plan.inputSnapshot as any).contestStrategy;
              const p = (SM_STRATEGY_PCT as any)[s] || SM_STRATEGY_PCT.balanced;
              return `${Math.round(p.opener * 100)}/${Math.round(p.second * 100)}/${Math.round(p.third * 100)}%`;
            })()}
          </InfoBanner>
        </SectionCard>
      ) : null}
      {(() => {
        const cond = buildConditioningRationale(1, plan.weeks, plan.mode);
        return cond.length && plan.mode === 'strongman' ? (
          <SectionCard
            icon="🏃"
            title="Кондиция"
            subtitle={cond.join(' · ')}
            collapsible
            defaultOpen={false}
            summary={buildConditioningRationale(1, plan.weeks, plan.mode).join(' · ')}
          >
            <InfoBanner tone="info" live={false}>
              Фаза: alactic 8×10с/50с → lactic 5×60с/90с → aerobic Zone2 30′ · внезала high — пауза (Winwood 54% plyo)
            </InfoBanner>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {cond.map((c, i) => (
                <Badge key={i} color="#0a84ff" bg="rgba(10,132,255,0.08)" border="rgba(10,132,255,0.16)">
                  {c}
                </Badge>
              ))}
            </div>
          </SectionCard>
        ) : null;
      })()}
      {plan.mode !== 'weightlifting' && <SmEventPlanCard plan={plan} />}

      {/* Heatmap 4 rows (carry/stone/overhead / squat+deadlift) — P2 как CardioUI */}
      <SectionCard
        icon="🔥"
        title="Heatmap · 4 ряда"
        subtitle="Carry м / Stone подъёмы / Overhead+Жим / Присед+Тяга — как CardioUI 4 rows"
        collapsible
        defaultOpen={false}
        summary="Carry · Stone · Overhead · Присед+Тяга"
      >
        <StrengthHeatmap weeksData={plan.weeksData as any} level={plan.level} />
      </SectionCard>

      {/* Medley EventCard — глобальные слайдеры distance/timeCap как в ТЗ K UI */}
      {plan.mode === 'strongman' && eventDaysCount > 0 && (
        <EventCard
          title="⛓️ Medley — цепь 2+1 в плане"
          subtitle={`${ruCount(eventDaysCount, RU_EVENT_DAYS)} · 90с переход · cap 30-180с (на ивент)`}
          events={medleyEvents}
          onChange={(id, patch) => onMedleyChange(id, patch)}
        />
      )}

      {/* Недели — collapsible Apple accordion */}
      {plan.weeksData.map((wk, wkIdx) => {
        const isOpen = expandedWeek === wkIdx;
        const tone = wk.deload ? '#f59e0b' : (wk as any).taper ? '#60a5fa' : '#30d158';
        const prog = progressByWeek.get(wk.week);
        // Волна 21 (F-5): тоннаж шапки недели — силовой, без event-сетов (distanceM/timeCapS):
        // актуальное wk.totalTonnage (recomputeWeekTotals), иначе пересчёт той же политикой
        // plannedTonnageForExerciseSS (исключает event-сеты и считает legacy без workSets).
        const storedTonnage = (wk as any).totalTonnage;
        const tonnageKg =
          typeof storedTonnage === 'number' && Number.isFinite(storedTonnage)
            ? storedTonnage
            : wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + plannedTonnageForExerciseSS(e), 0), 0);
        const tonnage = Math.round(tonnageKg / 1000);
        return (
          <div
            key={wk.week}
            data-ss="week"
            style={{
              background: isOpen ? `linear-gradient(180deg, ${tone}10, rgba(20,22,28,0.55))` : 'rgba(20,22,28,0.55)',
              backdropFilter: 'blur(18px) saturate(160%)',
              WebkitBackdropFilter: 'blur(18px) saturate(160%)',
              borderRadius: 14,
              border: `1px solid ${tone}30`,
              borderLeft: `4px solid ${tone}`,
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setDupWeekConfirm(null);
                closePhaseTitleEditor();
                onToggleWeek(isOpen ? null : wkIdx);
              }}
              aria-expanded={isOpen}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                minHeight: 64,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: tone,
                    color: '#000',
                    fontWeight: 900,
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {wk.week}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                    Неделя {wk.week} · {ruLabel(PHASE_RU, wk.phase)}
                    {wk.volumeTag && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background:
                            wk.volumeTag === 'high'
                              ? 'rgba(48,209,88,0.15)'
                              : wk.volumeTag === 'low'
                                ? 'rgba(255,159,10,0.15)'
                                : 'rgba(255,255,255,0.08)',
                          color: '#fff',
                          verticalAlign: 'middle',
                        }}
                      >
                        {wk.volumeTag === 'high' ? '▲ высокая' : wk.volumeTag === 'low' ? '▼ низкая' : '● база'}
                      </span>
                    )}
                  </div>
                  {typeof wk.phaseTitle === 'string' && wk.phaseTitle.trim() !== '' && (
                    <div
                      data-ss="week-phase-title"
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: tone,
                        marginTop: 2,
                        lineHeight: 1.25,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }}
                    >
                      {wk.phaseTitle.trim()}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: 11,
                      color: '#fff',
                      opacity: 0.85,
                      marginTop: 2,
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: `${tone}22`,
                        color: tone,
                        border: `1px solid ${tone}35`,
                        fontWeight: 700,
                      }}
                    >
                      {ruLabel(PHASE_RU, wk.phase)}
                    </span>
                    {wk.deload && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(245,158,11,0.15)',
                          color: '#f59e0b',
                          border: '1px solid rgba(245,158,11,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        разгрузка
                      </span>
                    )}
                    {(wk as any).taper && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(96,165,250,0.15)',
                          color: '#60a5fa',
                          border: '1px solid rgba(96,165,250,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        тапер
                      </span>
                    )}
                    <span>
                      {ruCount(wk.sessions.length, RU_SESSIONS)} ·{' '}
                      {wk.sessions.reduce((a, s) => a + s.exercises.length, 0)} упр ·{' '}
                      {ruCount(wk.totalSets ?? 0, RU_SETS)} · {tonnage}т
                    </span>
                  </div>
                </div>
              </div>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#fff',
                  fontSize: 14,
                  flexShrink: 0,
                  transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 0.2s',
                }}
              >
                ▼
              </span>
            </button>
            <div
              data-ss="week-why-row"
              style={{ padding: '8px 12px 0', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
            >
              <button
                type="button"
                data-ss="plan-week-why"
                aria-haspopup="dialog"
                aria-label={`Почему неделя ${wk.week}: фаза, волна, делод/тейпер, объём`}
                onClick={() => openWhyWeek(wk.week)}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  padding: '8px 12px',
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <SsIcon name="book" size={15} /> Почему эта неделя?
              </button>
            </div>
            {prog && (
              <div
                data-ss="week-progress"
                data-week={wk.week}
                style={{ padding: '8px 16px 0', display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <div
                  role="progressbar"
                  aria-label={`Выполнение недели ${wk.week}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={prog.donePct}
                  style={{
                    height: 8,
                    background: 'rgba(255,255,255,0.08)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: 8,
                      width: `${prog.donePct}%`,
                      background: tone,
                      borderRadius: 999,
                    }}
                  />
                </div>
                <div style={{ fontSize: 11, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}>
                  Выполнено {prog.doneSets}/{prog.plannedSets} сетов · {prog.donePct}%
                  {prog.doneSets > 0 ? ` · сделано ${prog.madeSets} (${prog.madePct}%)` : ''} · тоннаж{' '}
                  {prog.tonnageDoneKg}/{prog.tonnagePlannedKg} кг
                </div>
              </div>
            )}
            {!isOpen && (
              <div style={{ padding: '0 12px 12px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {wk.sessions.map((s) => (
                  <span
                    key={s.day}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.05)',
                      border: '0.5px solid rgba(255,255,255,0.07)',
                      color: '#fff',
                    }}
                  >
                    {sessionTagRu(s.sessionTag)} · {s.exercises.length}упр
                  </span>
                ))}
              </div>
            )}
            {isOpen && (
              <div
                style={{
                  padding: '8px 10px',
                  borderTop: `1px solid ${tone}15`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  data-ss="week-actions"
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: 6,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <button
                    type="button"
                    data-ss="move-week-up"
                    aria-label={`Переместить неделю ${wk.week} выше`}
                    disabled={wkIdx === 0}
                    aria-disabled={wkIdx === 0 ? true : undefined}
                    title={wkIdx === 0 ? 'Неделя уже первая' : undefined}
                    onClick={() => moveWeek(wk.week, -1)}
                    style={{
                      ...weekActionBtnStyle,
                      opacity: wkIdx === 0 ? 0.45 : 1,
                      cursor: wkIdx === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    ↑ Выше
                  </button>
                  <button
                    type="button"
                    data-ss="move-week-down"
                    aria-label={`Переместить неделю ${wk.week} ниже`}
                    disabled={wkIdx === weeksCount - 1}
                    aria-disabled={wkIdx === weeksCount - 1 ? true : undefined}
                    title={wkIdx === weeksCount - 1 ? 'Неделя уже последняя' : undefined}
                    onClick={() => moveWeek(wk.week, 1)}
                    style={{
                      ...weekActionBtnStyle,
                      opacity: wkIdx === weeksCount - 1 ? 0.45 : 1,
                      cursor: wkIdx === weeksCount - 1 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    ↓ Ниже
                  </button>
                  <button
                    type="button"
                    data-ss="duplicate-week"
                    aria-label={`Дублировать неделю ${wk.week}`}
                    disabled={weeksCount >= 16}
                    aria-disabled={weeksCount >= 16 ? true : undefined}
                    title={weeksCount >= 16 ? 'Лимит плана — 16 недель' : undefined}
                    onClick={() => duplicateWeek(wk.week, wkIdx)}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      padding: '6px 10px',
                      fontSize: 11,
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      border: '0.5px solid rgba(255,255,255,0.08)',
                      opacity: weeksCount >= 16 ? 0.45 : 1,
                      cursor: weeksCount >= 16 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    ⧉ Дублировать неделю
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = wk.sessions
                        .map(
                          (s) =>
                            `${sessionTagRu(s.sessionTag)} (${s.character}) д${s.day}:\n` +
                            s.exercises
                              .map((e) => {
                                const g = normalizeSupersetGroup(e.supersetGroup);
                                const mark = g ? `⛓ суперсет ${supersetGroupLabel(s, g)}: ` : '';
                                return `  ${mark}${e.name} ${e.sets}x${e.reps} ${e.weight}кг RIR${e.rir}`;
                              })
                              .join('\n'),
                        )
                        .join('\n\n');
                      const phaseLabel = ruLabel(PHASE_RU, wk.phase);
                      const phaseTitleText = typeof wk.phaseTitle === 'string' ? wk.phaseTitle.trim() : '';
                      const headLine = phaseTitleText
                        ? `Неделя ${wk.week} ${phaseTitleText} (${phaseLabel})`
                        : `Неделя ${wk.week} ${phaseLabel}`;
                      const ok = await copyText(`${headLine}\n` + txt);
                      doMsg(ok ? `Неделя ${wk.week} скопирована` : '⚠ Не удалось скопировать', 2000);
                    }}
                    style={{
                      ...BTN_SMALL,
                      padding: '6px 10px',
                      fontSize: 11,
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      border: '0.5px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    ⎙ Копировать неделю
                  </button>
                  <button
                    type="button"
                    data-ss="phase-title-open"
                    aria-label={`Изменить название блока недели ${wk.week}`}
                    aria-expanded={phaseTitleFor === wk.week}
                    onClick={() =>
                      openPhaseTitleEditor(wk.week, typeof wk.phaseTitle === 'string' ? wk.phaseTitle : '')
                    }
                    style={weekActionBtnStyle}
                  >
                    ✎ Название
                  </button>
                </div>
                {dupWeekConfirm && dupWeekConfirm.week === wk.week && (
                  <div
                    data-ss="dup-week-logs-confirm"
                    role="group"
                    aria-label={`Дублирование недели ${wk.week}: что сделать с журналом`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      background: 'rgba(255,159,10,0.08)',
                      border: '0.5px solid rgba(255,159,10,0.25)',
                      borderRadius: 8,
                      padding: '8px 10px',
                      fontSize: 11.5,
                      color: '#fff',
                      lineHeight: 1.45,
                    }}
                  >
                    <span style={{ overflowWrap: 'anywhere' }}>
                      В журнале есть записи для недель &gt; {wk.week}. При дублировании их номера нужно сдвинуть?
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        data-ss="dup-week-logs-remap"
                        aria-label={`Продублировать и сдвинуть логи недель > ${wk.week}`}
                        onClick={() => {
                          if (dupWeekConfirm) performDuplicateWeek(dupWeekConfirm.week, dupWeekConfirm.sourceIdx, true);
                        }}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          padding: '8px 12px',
                          fontSize: 12,
                          background: 'rgba(48,209,88,0.18)',
                          border: '0.5px solid rgba(48,209,88,0.4)',
                          color: '#fff',
                        }}
                      >
                        Продублировать и сдвинуть логи недель &gt; {wk.week}
                      </button>
                      <button
                        type="button"
                        data-ss="dup-week-logs-plain"
                        aria-label={`Продублировать неделю ${wk.week}, оставить логи как есть`}
                        onClick={() => {
                          if (dupWeekConfirm)
                            performDuplicateWeek(dupWeekConfirm.week, dupWeekConfirm.sourceIdx, false);
                        }}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          padding: '8px 12px',
                          fontSize: 12,
                          background: 'rgba(255,255,255,0.06)',
                          color: '#fff',
                        }}
                      >
                        Оставить логи как есть
                      </button>
                      <button
                        type="button"
                        data-ss="dup-week-logs-cancel"
                        aria-label="Отменить дублирование недели"
                        onClick={() => setDupWeekConfirm(null)}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          padding: '8px 12px',
                          fontSize: 12,
                          background: 'rgba(255,255,255,0.06)',
                          color: '#fff',
                        }}
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                )}
                {phaseTitleFor === wk.week && (
                  <div
                    data-ss="phase-title-editor"
                    style={{
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      background: 'rgba(255,255,255,0.04)',
                      border: '0.5px solid rgba(255,255,255,0.08)',
                      borderRadius: 8,
                      padding: '8px 10px',
                    }}
                  >
                    <input
                      data-ss="phase-title-input"
                      type="text"
                      value={phaseTitleDraft}
                      maxLength={60}
                      onChange={(e) => setPhaseTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          savePhaseTitle(wk.week);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          closePhaseTitleEditor();
                        }
                      }}
                      placeholder="Например: Объёмный блок / Пик"
                      aria-label={`Название блока недели ${wk.week}`}
                      autoComplete="off"
                      style={{
                        ...INPUT,
                        minHeight: 44,
                        padding: '8px 10px',
                        fontSize: 13,
                        flex: '1 1 170px',
                        minWidth: 0,
                      }}
                    />
                    <button
                      type="button"
                      data-ss="phase-title-save"
                      aria-label={`Сохранить название блока недели ${wk.week}`}
                      onClick={() => savePhaseTitle(wk.week)}
                      style={{
                        ...weekActionBtnStyle,
                        background: 'rgba(48,209,88,0.18)',
                        border: '0.5px solid rgba(48,209,88,0.4)',
                      }}
                    >
                      Сохранить
                    </button>
                    <button
                      type="button"
                      data-ss="phase-title-clear"
                      aria-label={`Очистить название блока недели ${wk.week}`}
                      onClick={() => savePhaseTitle(wk.week, '')}
                      style={weekActionBtnStyle}
                    >
                      Очистить
                    </button>
                    <button
                      type="button"
                      data-ss="phase-title-cancel"
                      aria-label={`Отменить изменение названия блока недели ${wk.week}`}
                      onClick={closePhaseTitleEditor}
                      style={weekActionBtnStyle}
                    >
                      Отмена
                    </button>
                  </div>
                )}
                {wk.sessions.map((sess, sessIdx) => {
                  const dayKey = `${wk.week}-${sess.day}`;
                  const dayOpen = !collapsedDays.has(dayKey);
                  return (
                    <div
                      key={sess.day}
                      style={{
                        background: 'rgba(20,22,28,0.55)',
                        backdropFilter: 'blur(18px) saturate(160%)',
                        WebkitBackdropFilter: 'blur(18px) saturate(160%)',
                        borderRadius: 14,
                        border: `1px solid ${tone}30`,
                        borderLeft: `4px solid ${tone}`,
                        overflow: 'hidden',
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) auto auto auto',
                        alignItems: 'stretch',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDupWeekConfirm(null);
                          closePhaseTitleEditor();
                          toggleDay(dayKey);
                        }}
                        aria-expanded={dayOpen}
                        style={{
                          gridColumn: 1,
                          gridRow: 1,
                          width: '100%',
                          minWidth: 0,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '14px 16px',
                          cursor: 'pointer',
                          background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                          border: 'none',
                          textAlign: 'left',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                          <span
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: tone,
                              color: '#000',
                              fontWeight: 900,
                              fontSize: 14,
                              flexShrink: 0,
                            }}
                          >
                            {sess.day}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                              День {sess.day} · {sessionTagRu(sess.sessionTag)}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: '#fff',
                                opacity: 0.85,
                                marginTop: 2,
                                display: 'flex',
                                gap: 6,
                                flexWrap: 'wrap',
                                alignItems: 'center',
                              }}
                            >
                              <span
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: `${tone}22`,
                                  color: tone,
                                  border: `1px solid ${tone}35`,
                                  fontWeight: 700,
                                }}
                              >
                                {sess.character}
                              </span>
                              <span>
                                {sess.durationMin}′ · {sess.exercises.length} упр
                              </span>
                              <span>
                                ⏱{' '}
                                {Math.round(
                                  sess.exercises.reduce((a, e) => a + e.workSets.length * (e.restSeconds || 90), 0) /
                                    60,
                                )}
                                ′ отдыха
                              </span>
                            </div>
                          </div>
                        </div>
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.1)',
                            color: '#fff',
                            fontSize: 14,
                            flexShrink: 0,
                            transform: dayOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                            transition: 'transform 0.2s',
                          }}
                        >
                          ▼
                        </span>
                      </button>
                      <button
                        type="button"
                        data-ss="move-day-up"
                        aria-label={`Переместить день ${sess.day} выше`}
                        disabled={sessIdx === 0}
                        aria-disabled={sessIdx === 0 ? true : undefined}
                        title={sessIdx === 0 ? 'День уже первый' : undefined}
                        onClick={() => moveDay(wk.week, sess.day, -1)}
                        style={{
                          ...BTN_SMALL,
                          gridColumn: 2,
                          gridRow: 1,
                          alignSelf: 'center',
                          minHeight: 44,
                          minWidth: 44,
                          padding: '8px 8px',
                          fontSize: 12,
                          background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                          color: '#fff',
                          border: '0.5px solid rgba(255,255,255,0.08)',
                          flexShrink: 0,
                          opacity: sessIdx === 0 ? 0.45 : 1,
                          cursor: sessIdx === 0 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        data-ss="move-day-down"
                        aria-label={`Переместить день ${sess.day} ниже`}
                        disabled={sessIdx === wk.sessions.length - 1}
                        aria-disabled={sessIdx === wk.sessions.length - 1 ? true : undefined}
                        title={sessIdx === wk.sessions.length - 1 ? 'День уже последний' : undefined}
                        onClick={() => moveDay(wk.week, sess.day, 1)}
                        style={{
                          ...BTN_SMALL,
                          gridColumn: 3,
                          gridRow: 1,
                          alignSelf: 'center',
                          minHeight: 44,
                          minWidth: 44,
                          padding: '8px 8px',
                          fontSize: 12,
                          background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                          color: '#fff',
                          border: '0.5px solid rgba(255,255,255,0.08)',
                          flexShrink: 0,
                          opacity: sessIdx === wk.sessions.length - 1 ? 0.45 : 1,
                          cursor: sessIdx === wk.sessions.length - 1 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        data-ss="duplicate-day"
                        aria-label={`Дублировать день ${sess.day} недели ${wk.week}`}
                        onClick={() => duplicateDay(wk.week, sess.day)}
                        style={{
                          ...BTN_SMALL,
                          gridColumn: 4,
                          gridRow: 1,
                          alignSelf: 'center',
                          marginRight: 10,
                          minHeight: 44,
                          padding: '8px 10px',
                          fontSize: 11,
                          background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                          color: '#fff',
                          border: '0.5px solid rgba(255,255,255,0.08)',
                          flexShrink: 0,
                        }}
                      >
                        ⧉ День
                      </button>
                      <div
                        data-ss="day-why-row"
                        style={{
                          gridColumn: '1 / -1',
                          gridRow: 2,
                          padding: '6px 12px 0',
                          display: 'flex',
                          gap: 6,
                          flexWrap: 'wrap',
                          alignItems: 'center',
                        }}
                      >
                        <button
                          type="button"
                          data-ss="plan-day-why"
                          aria-haspopup="dialog"
                          aria-label={`Почему день ${sess.day}: тег, характер, фокус, фаза недели`}
                          onClick={() => openWhyDay(wk.week, sess.day)}
                          style={{
                            ...BTN_SMALL,
                            minHeight: 44,
                            padding: '8px 12px',
                            fontSize: 12,
                            background: 'rgba(255,255,255,0.06)',
                            color: '#fff',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <SsIcon name="clock" size={15} /> Почему день?
                        </button>
                      </div>
                      {dayOpen && (
                        <div
                          style={{
                            gridColumn: '1 / -1',
                            gridRow: 3,
                            padding: '8px 10px',
                            borderTop: `1px solid ${tone}15`,
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          {(() => {
                            const sessKey = `${wk.week}:${sess.day}`;
                            const addOpen = addFor === sessKey;
                            return (
                              <>
                                <div
                                  data-ss="session-add"
                                  style={{
                                    display: 'flex',
                                    gap: 6,
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    marginBottom: 8,
                                  }}
                                >
                                  <button
                                    type="button"
                                    data-ss="add-exercise"
                                    aria-label={`Добавить упражнение из каталога в сессию дня ${sess.day}`}
                                    aria-expanded={addOpen}
                                    aria-controls={addPanelId}
                                    ref={(el) => {
                                      addBtnRefs.current.set(sessKey, el);
                                    }}
                                    onClick={() => {
                                      const willOpen = addFor !== sessKey;
                                      setDupWeekConfirm(null);
                                      closePhaseTitleEditor();
                                      setRemoveFor(null);
                                      setReplaceFor(null);
                                      setCopyFor(null);
                                      setCopyStatus(null);
                                      setAddStatus(null);
                                      setAddQuery('');
                                      if (willOpen) {
                                        addOpenerRef.current = {
                                          key: sessKey,
                                          el: addBtnRefs.current.get(sessKey) ?? null,
                                        };
                                        setAddFor(sessKey);
                                      } else {
                                        addReturnFocusRef.current = true;
                                        setAddFor(null);
                                      }
                                    }}
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '8px 12px',
                                      fontSize: 12,
                                      background: 'rgba(255,255,255,0.06)',
                                      color: '#fff',
                                    }}
                                  >
                                    ＋ Упражнение
                                  </button>
                                </div>
                                {addStatus && addStatus.sessionKey === sessKey && (
                                  <div
                                    data-ss="add-exercise-status"
                                    role="status"
                                    aria-live="polite"
                                    style={{
                                      fontSize: 11.5,
                                      lineHeight: 1.45,
                                      color:
                                        addStatus.tone === 'err'
                                          ? '#ff453a'
                                          : addStatus.tone === 'warn'
                                            ? '#ff9f0a'
                                            : '#30d158',
                                      marginBottom: 8,
                                      overflowWrap: 'anywhere',
                                    }}
                                  >
                                    {addStatus.text}
                                  </div>
                                )}
                                {addOpen && (
                                  <div
                                    id={addPanelId}
                                    data-ss="add-exercise-panel"
                                    style={{
                                      marginBottom: 8,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 6,
                                      background: 'rgba(255,255,255,0.04)',
                                      border: '0.5px solid rgba(255,255,255,0.08)',
                                      borderRadius: 8,
                                      padding: '8px 10px',
                                    }}
                                  >
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <input
                                        ref={addSearchRef}
                                        data-ss="add-exercise-search"
                                        type="text"
                                        value={addQuery}
                                        onChange={(e) => setAddQuery(e.target.value)}
                                        placeholder="Поиск упражнения (рус/англ)…"
                                        aria-label="Поиск упражнения в каталоге"
                                        autoComplete="off"
                                        style={{
                                          ...INPUT,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 13,
                                          flex: '1 1 170px',
                                          minWidth: 0,
                                        }}
                                      />
                                      <button
                                        type="button"
                                        data-ss="add-exercise-close"
                                        aria-label="Закрыть добавление упражнения"
                                        onClick={() => {
                                          addReturnFocusRef.current = true;
                                          setAddFor(null);
                                          setAddQuery('');
                                        }}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 12px',
                                          fontSize: 12,
                                          background: 'rgba(255,255,255,0.06)',
                                          color: '#fff',
                                        }}
                                      >
                                        ✕ Закрыть
                                      </button>
                                    </div>
                                    {addQuery.trim() === '' && addResults.length === ADD_LIMIT && (
                                      <div
                                        data-ss="add-exercise-hint"
                                        style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                                      >
                                        Показаны первые {addResults.length} — введите запрос, чтобы найти нужное
                                      </div>
                                    )}
                                    {addResults.length === 0 ? (
                                      <div
                                        data-ss="add-exercise-empty"
                                        style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                      >
                                        Ничего не найдено — попробуйте другое название
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                        {addResults.map((opt) => {
                                          const alreadyInSession = sess.exercises.some((e) => e.id === opt.id);
                                          const blocked = !opt.available || alreadyInSession;
                                          const reason = alreadyInSession
                                            ? 'уже есть в сессии'
                                            : opt.reason || 'Недоступно';
                                          return (
                                            <button
                                              key={opt.id}
                                              type="button"
                                              data-ss="add-exercise-option"
                                              data-exercise-id={opt.id}
                                              data-available={blocked ? 'false' : 'true'}
                                              disabled={blocked}
                                              title={blocked ? reason : undefined}
                                              aria-label={
                                                blocked ? `${opt.name} — недоступно: ${reason}` : `Добавить ${opt.name}`
                                              }
                                              onClick={() => {
                                                if (blocked) return;
                                                handleAddExerciseInSession(wk.week, sess.day, opt);
                                              }}
                                              style={{
                                                ...BTN_SMALL,
                                                minHeight: 44,
                                                padding: '6px 10px',
                                                fontSize: 12,
                                                background: 'rgba(255,255,255,0.06)',
                                                color: '#fff',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: 'flex-start',
                                                gap: 2,
                                                textAlign: 'left',
                                                maxWidth: '100%',
                                                opacity: blocked ? 0.5 : 1,
                                                cursor: blocked ? 'not-allowed' : 'pointer',
                                              }}
                                            >
                                              <span style={{ fontWeight: 700 }}>{opt.name}</span>
                                              <span
                                                style={{
                                                  fontSize: 10,
                                                  fontWeight: 500,
                                                  color: TEXT_2,
                                                  lineHeight: 1.3,
                                                }}
                                              >
                                                {opt.id}
                                              </span>
                                              {blocked && (
                                                <span
                                                  data-ss="add-exercise-option-reason"
                                                  style={{
                                                    fontSize: 10,
                                                    fontWeight: 600,
                                                    color: '#ff9f0a',
                                                    lineHeight: 1.3,
                                                  }}
                                                >
                                                  · {reason}
                                                </span>
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          {sess.exercises.map((ex, exIdx) => {
                            const exKey = `${dayKey}-${exIdx}`;
                            const exOpen = !collapsedEx.has(exKey);
                            // Волна 17: 0-based вхождение среди дублей id в сессии (число
                            // более ранних упражнений с тем же id) — правка/удаление дубля
                            // из импортированного плана выбирает именно эту карточку.
                            const occurrence = sess.exercises
                              .slice(0, exIdx)
                              .filter((prev) => prev.id === ex.id).length;
                            // Волна 21 (F-7): суперсет — бейдж и кнопка в ex-actions.
                            const exSupersetGroup = normalizeSupersetGroup(ex.supersetGroup);
                            const supersetLabel = exSupersetGroup ? supersetGroupLabel(sess, exSupersetGroup) : '';
                            const supersetDisabled = exIdx === sess.exercises.length - 1 && !exSupersetGroup;
                            // Волна 22 (F-7): добавить следующее упражнение в группу текущего.
                            const nextEx = sess.exercises[exIdx + 1];
                            const nextSupersetGroup = nextEx ? normalizeSupersetGroup(nextEx.supersetGroup) : null;
                            const supersetMembersCount = exSupersetGroup
                              ? sessionSupersetMembers(sess, exSupersetGroup).length
                              : 0;
                            let supersetAddDisabledReason: string | null = null;
                            if (exSupersetGroup) {
                              if (!nextEx) supersetAddDisabledReason = 'Нет следующего упражнения';
                              else if (supersetMembersCount >= SUPERSET_MAX_MEMBERS)
                                supersetAddDisabledReason = `В суперсете уже максимум ${SUPERSET_MAX_MEMBERS} упражнения`;
                              else if (nextSupersetGroup === exSupersetGroup)
                                supersetAddDisabledReason = 'Следующее уже в суперсете';
                              else if (nextSupersetGroup)
                                supersetAddDisabledReason = 'Следующее упражнение уже в другом суперсете';
                            }
                            const supersetAddDisabled = supersetAddDisabledReason !== null;
                            // Волна 18: ключ карточки включает #occ для дублей — панели
                            // замены/удаления/копирования открываются только на выбранной
                            // (для первого вхождения — прежний формат wk:day:id).
                            const baseExKey = `${wk.week}:${sess.day}:${ex.id}`;
                            const replaceKey = occurrence === 0 ? baseExKey : `${baseExKey}#${occurrence}`;
                            const replaceOpen = replaceFor === replaceKey;
                            const removeKey = replaceKey;
                            const removeOpen = removeFor === removeKey;
                            const copyKey = replaceKey;
                            const copyOpen = copyFor === copyKey;
                            const why = exerciseWhy(ex.id);
                            const dist = (ex.workSets[0] as any)?.distanceM;
                            const cap = (ex.workSets[0] as any)?.timeCapS;
                            return (
                              <div
                                key={`${ex.id}-${exIdx}`}
                                data-ss="exercise"
                                style={{
                                  padding: '10px 12px',
                                  marginBottom: 8,
                                  background: 'rgba(255,255,255,0.025)',
                                  borderRadius: 10,
                                  border: '0.5px solid rgba(255,255,255,0.04)',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleEx(exKey)}
                                  aria-expanded={exOpen}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 8,
                                    background: 'transparent',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span
                                    style={{
                                      minWidth: 22,
                                      height: 22,
                                      borderRadius: '50%',
                                      background: 'rgba(0,230,138,0.15)',
                                      color: '#00e68a',
                                      fontSize: 12,
                                      fontWeight: 800,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                      marginTop: 1,
                                    }}
                                  >
                                    {exIdx + 1}
                                  </span>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 800,
                                        color: '#fff',
                                        lineHeight: 1.25,
                                        letterSpacing: '-0.2px',
                                      }}
                                    >
                                      {ex.name}
                                      {ex.isCompetitionLift ? ' ★' : ''}
                                    </div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                      {exSupersetGroup && (
                                        <span
                                          data-ss="superset-badge"
                                          aria-label={`Упражнение в суперсете ${supersetLabel}`}
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            padding: '2px 6px',
                                            borderRadius: 5,
                                            background: 'rgba(168,85,247,0.14)',
                                            color: '#d8b4fe',
                                            border: '0.5px solid rgba(168,85,247,0.30)',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          ⛓ Суперсет {supersetLabel}
                                        </span>
                                      )}
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(0,230,138,0.10)',
                                          color: '#86efac',
                                          border: '0.5px solid rgba(0,230,138,0.22)',
                                        }}
                                      >
                                        {ex.sets}×{ex.reps}
                                      </span>
                                      {(ex.workSets?.[0] as any)?.dupLabel && (
                                        <span
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            padding: '2px 6px',
                                            borderRadius: 5,
                                            background: 'rgba(255,255,255,0.06)',
                                            color: '#fff',
                                            border: '0.5px solid rgba(255,255,255,0.12)',
                                          }}
                                        >
                                          DUP {(ex.workSets[0] as any).dupLabel}
                                        </span>
                                      )}
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(255,255,255,0.05)',
                                          color: '#fff',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                        }}
                                      >
                                        {ex.weight} кг
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background:
                                            ex.rir <= 1
                                              ? 'rgba(255,59,48,0.12)'
                                              : ex.rir <= 2
                                                ? 'rgba(255,159,10,0.12)'
                                                : 'rgba(48,209,88,0.12)',
                                          color: ex.rir <= 1 ? '#ff453a' : ex.rir <= 2 ? '#ff9f0a' : '#30d158',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                        }}
                                      >
                                        RIR {ex.rir}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 600,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(255,255,255,0.04)',
                                          color: '#fff',
                                          opacity: 0.8,
                                          border: '0.5px solid rgba(255,255,255,0.06)',
                                        }}
                                      >
                                        {ex.tempo} · {ex.restSeconds}с
                                      </span>
                                      {dist ? (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            background: 'rgba(245,158,11,0.10)',
                                            color: '#f59e0b',
                                            border: '0.5px solid rgba(245,158,11,0.22)',
                                          }}
                                        >
                                          {dist} м
                                        </span>
                                      ) : null}
                                      {cap ? (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            background: 'rgba(96,165,250,0.10)',
                                            color: '#60a5fa',
                                            border: '0.5px solid rgba(96,165,250,0.22)',
                                          }}
                                        >
                                          {cap} с
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                  <span
                                    style={{
                                      width: 24,
                                      height: 24,
                                      borderRadius: 6,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      background: 'rgba(255,255,255,0.06)',
                                      border: '0.5px solid rgba(255,255,255,0.08)',
                                      color: '#fff',
                                      fontSize: 11,
                                      flexShrink: 0,
                                      transform: exOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                                      transition: 'transform 0.2s',
                                    }}
                                  >
                                    ▼
                                  </span>
                                </button>
                                {why && (
                                  <div
                                    data-ss="ex-why-short"
                                    style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.45, marginTop: 6 }}
                                  >
                                    <span
                                      style={{ color: mode === 'strongman' ? ACCENT_STRONG : ACCENT, fontWeight: 700 }}
                                    >
                                      Что:{' '}
                                    </span>
                                    {why.what}
                                  </div>
                                )}
                                <div
                                  data-ss="ex-why-actions"
                                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}
                                >
                                  <button
                                    type="button"
                                    data-ss="ex-why-open"
                                    aria-haspopup="dialog"
                                    aria-label={`Почему упражнение: ${ex.name}`}
                                    onClick={() => openWhyExercise(wk.week, sess.day, exIdx, ex.name)}
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '8px 10px',
                                      fontSize: 12,
                                      background: 'rgba(255,255,255,0.06)',
                                      color: '#fff',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    <SsIcon name="info" size={15} /> Почему?
                                  </button>
                                  <button
                                    type="button"
                                    data-ss="ex-weight-why"
                                    aria-haspopup="dialog"
                                    aria-label={`Как получился вес: ${ex.name}`}
                                    onClick={() =>
                                      openWhyWeight(
                                        wk.week,
                                        sess.day,
                                        exIdx,
                                        ex.name,
                                        Array.isArray(ex.workSets) ? ex.workSets.length : 0,
                                      )
                                    }
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '8px 10px',
                                      fontSize: 12,
                                      background: 'rgba(255,255,255,0.06)',
                                      color: '#fff',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    <SsIcon name="scale" size={15} /> Как получился вес?
                                  </button>
                                </div>
                                {exOpen && (
                                  <>
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
                                        gap: 6,
                                        marginTop: 8,
                                      }}
                                    >
                                      <DraftNumberInput
                                        value={ex.weight}
                                        commit={(v) => onUpdateEx(wkIdx, sess.day, ex.id, { weight: v }, occurrence)}
                                        min={0}
                                        max={500}
                                        msg="⚠ Вес 0–500"
                                        inputMode="decimal"
                                        doMsg={doMsg}
                                        type="number"
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="кг"
                                        ariaLabel={`Вес: ${ex.name}`}
                                      />
                                      <DraftRepsInput
                                        value={ex.reps}
                                        commit={(v) => onUpdateEx(wkIdx, sess.day, ex.id, { reps: v }, occurrence)}
                                        inputMode="numeric"
                                        doMsg={doMsg}
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="повт"
                                        ariaLabel={`Повторы: ${ex.name}`}
                                      />
                                      <DraftNumberInput
                                        value={ex.rir}
                                        commit={(v) => onUpdateEx(wkIdx, sess.day, ex.id, { rir: v }, occurrence)}
                                        min={0}
                                        max={5}
                                        msg="⚠ RIR 0–5"
                                        inputMode="numeric"
                                        doMsg={doMsg}
                                        type="number"
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="RIR"
                                        ariaLabel={`RIR: ${ex.name}`}
                                      />
                                      <div style={{ display: 'flex', gap: 6 }}>
                                        <button
                                          type="button"
                                          onClick={() => onMoveEx(wkIdx, sess.day, ex.id, -1, occurrence)}
                                          aria-label={`Выше: ${ex.name}`}
                                          style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 8,
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '0.5px solid rgba(255,255,255,0.09)',
                                            color: '#fff',
                                            cursor: 'pointer',
                                            fontSize: 14,
                                          }}
                                        >
                                          ↑
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onMoveEx(wkIdx, sess.day, ex.id, 1, occurrence)}
                                          aria-label={`Ниже: ${ex.name}`}
                                          style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 8,
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '0.5px solid rgba(255,255,255,0.09)',
                                            color: '#fff',
                                            cursor: 'pointer',
                                            fontSize: 14,
                                          }}
                                        >
                                          ↓
                                        </button>
                                      </div>
                                    </div>
                                    <div
                                      data-ss="ex-actions"
                                      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
                                    >
                                      <button
                                        type="button"
                                        data-ss="apply-weeks"
                                        aria-label="Применить упражнение ко всем неделям"
                                        onClick={() => applyExerciseToAllWeeks(wk.week, sess.day, ex, occurrence)}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,255,255,0.06)',
                                          color: '#fff',
                                        }}
                                      >
                                        ⇅ В недели
                                      </button>
                                      <button
                                        type="button"
                                        data-ss="remove-exercise"
                                        aria-label="Удалить упражнение"
                                        aria-expanded={removeOpen}
                                        onClick={() => {
                                          setDupWeekConfirm(null);
                                          closePhaseTitleEditor();
                                          setReplaceFor(null);
                                          setAddFor(null);
                                          setAddQuery('');
                                          setCopyFor(null);
                                          setRemoveFor((prev) => (prev === removeKey ? null : removeKey));
                                        }}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,59,48,0.10)',
                                          border: '0.5px solid rgba(255,59,48,0.26)',
                                          color: '#fff',
                                        }}
                                      >
                                        🗑 Удалить
                                      </button>
                                      <button
                                        type="button"
                                        data-ss="copy-exercise"
                                        aria-label="Копировать упражнение в другую сессию"
                                        aria-expanded={copyOpen}
                                        onClick={() => {
                                          setDupWeekConfirm(null);
                                          closePhaseTitleEditor();
                                          setRemoveFor(null);
                                          setReplaceFor(null);
                                          setAddFor(null);
                                          setAddQuery('');
                                          setCopyStatus(null);
                                          setCopyFilter('');
                                          setCopySourceMode(false);
                                          setCopySourceSession(null);
                                          setCopySourcePick(null);
                                          setCopyFor((prev) => (prev === copyKey ? null : copyKey));
                                        }}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,255,255,0.06)',
                                          color: '#fff',
                                        }}
                                      >
                                        ⧉ В сессию…
                                      </button>
                                      <button
                                        type="button"
                                        data-ss="superset-toggle"
                                        aria-label={
                                          exSupersetGroup
                                            ? 'Убрать упражнение из суперсета'
                                            : 'Связать с следующим упражнением в суперсете'
                                        }
                                        disabled={supersetDisabled}
                                        aria-disabled={supersetDisabled ? 'true' : undefined}
                                        title={supersetDisabled ? 'Нет следующего упражнения для суперсета' : undefined}
                                        onClick={() => handleToggleSuperset(wk.week, sess.day, ex, occurrence)}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,255,255,0.06)',
                                          color: '#fff',
                                          opacity: supersetDisabled ? 0.45 : 1,
                                          cursor: supersetDisabled ? 'not-allowed' : 'pointer',
                                        }}
                                      >
                                        {exSupersetGroup ? '⛓ Разъединить' : '⛓ В суперсет'}
                                      </button>
                                      {exSupersetGroup && (
                                        <button
                                          type="button"
                                          data-ss="superset-add-next"
                                          aria-label={`Добавить следующее упражнение в суперсет ${supersetLabel || exSupersetGroup}`}
                                          disabled={supersetAddDisabled}
                                          aria-disabled={supersetAddDisabled ? 'true' : undefined}
                                          title={
                                            supersetAddDisabled ? (supersetAddDisabledReason ?? undefined) : undefined
                                          }
                                          onClick={() => handleAddNextToSuperset(wk.week, sess.day, ex, occurrence)}
                                          style={{
                                            ...BTN_SMALL,
                                            minHeight: 44,
                                            padding: '8px 10px',
                                            fontSize: 11,
                                            background: 'rgba(168,85,247,0.10)',
                                            border: '0.5px solid rgba(168,85,247,0.26)',
                                            color: '#fff',
                                            opacity: supersetAddDisabled ? 0.45 : 1,
                                            cursor: supersetAddDisabled ? 'not-allowed' : 'pointer',
                                          }}
                                        >
                                          ⛓+ В суперсет
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDupWeekConfirm(null);
                                          closePhaseTitleEditor();
                                          setRemoveFor(null);
                                          setAddFor(null);
                                          setAddQuery('');
                                          setCopyFor(null);
                                          setReplaceFor((prev) => (prev === replaceKey ? null : replaceKey));
                                        }}
                                        aria-label={`Заменить: ${ex.name}`}
                                        aria-expanded={replaceOpen}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,255,255,0.06)',
                                          color: '#fff',
                                        }}
                                      >
                                        ⇄ Заменить
                                      </button>
                                    </div>
                                    {copyOpen &&
                                      (() => {
                                        const srcSessionWeek = copySourcePick ? copySourcePick.week : wk.week;
                                        const srcSessionDay = copySourcePick ? copySourcePick.day : sess.day;
                                        const showSourceSessions =
                                          copySourceMode && !copySourceSession && !copySourcePick;
                                        const showSourceExercises =
                                          copySourceMode && !!copySourceSession && !copySourcePick;
                                        const showTargets = !copySourceMode || !!copySourcePick;
                                        const weekHeadingText = (g: {
                                          week: number;
                                          phase: string;
                                          deload: boolean;
                                          taper: boolean;
                                        }) =>
                                          `Нед ${g.week} · ${ruLabel(PHASE_RU, g.phase)}${
                                            g.deload ? ' · разгрузка' : ''
                                          }${g.taper ? ' · тапер' : ''}`;
                                        // Волна 20 (B-17): цели и сессии-источники группируются по неделям и фильтруются.
                                        const targetGroups = showTargets
                                          ? plan.weeksData
                                              .map((tw) => ({
                                                week: tw.week,
                                                phase: tw.phase,
                                                deload: tw.deload === true,
                                                taper: (tw as any).taper === true,
                                                sessions: (tw.sessions || []).filter(
                                                  (ts) =>
                                                    !(tw.week === srcSessionWeek && ts.day === srcSessionDay) &&
                                                    copySessionMatchesFilter(
                                                      tw.week,
                                                      ts.day,
                                                      ts.sessionTag,
                                                      copyFilter,
                                                    ),
                                                ),
                                              }))
                                              .filter((g) => g.sessions.length > 0)
                                          : [];
                                        const sourceGroups = showSourceSessions
                                          ? plan.weeksData
                                              .map((tw) => ({
                                                week: tw.week,
                                                phase: tw.phase,
                                                deload: tw.deload === true,
                                                taper: (tw as any).taper === true,
                                                sessions: (tw.sessions || []).filter(
                                                  (ts) =>
                                                    !(tw.week === wk.week && ts.day === sess.day) &&
                                                    copySessionMatchesFilter(
                                                      tw.week,
                                                      ts.day,
                                                      ts.sessionTag,
                                                      copyFilter,
                                                    ),
                                                ),
                                              }))
                                              .filter((g) => g.sessions.length > 0)
                                          : [];
                                        const totalTargets = showTargets
                                          ? plan.weeksData.reduce(
                                              (n, tw) =>
                                                n +
                                                (tw.sessions || []).filter(
                                                  (ts) => !(tw.week === srcSessionWeek && ts.day === srcSessionDay),
                                                ).length,
                                              0,
                                            )
                                          : 0;
                                        const shownTargets = targetGroups.reduce((n, g) => n + g.sessions.length, 0);
                                        const filterActive = copyFilter.trim() !== '';
                                        const sourceSessionObj =
                                          showSourceExercises && copySourceSession
                                            ? plan.weeksData
                                                .find((tw) => tw.week === copySourceSession.week)
                                                ?.sessions?.find((ts) => ts.day === copySourceSession.day)
                                            : null;
                                        const sourceExercises = sourceSessionObj
                                          ? (sourceSessionObj.exercises || []).map((sex, idx, arr) => ({
                                              ex: sex,
                                              occurrence: arr.slice(0, idx).filter((p) => p.id === sex.id).length,
                                            }))
                                          : [];
                                        const headingText = copySourcePick
                                          ? `Выбрано: ${copySourcePick.name} (нед ${copySourcePick.week} · дн ${copySourcePick.day}) → цель:`
                                          : showSourceExercises && copySourceSession
                                            ? `Источник: нед ${copySourceSession.week} · дн ${copySourceSession.day} — выберите упражнение:`
                                            : copySourceMode
                                              ? 'Из другой сессии: выберите сессию-источник:'
                                              : `Копировать «${ex.name}» в сессию:`;
                                        return (
                                          <div
                                            data-ss="copy-exercise-panel"
                                            style={{
                                              marginTop: 8,
                                              display: 'flex',
                                              flexDirection: 'column',
                                              gap: 6,
                                              background: 'rgba(255,255,255,0.04)',
                                              border: '0.5px solid rgba(255,255,255,0.08)',
                                              borderRadius: 8,
                                              padding: '8px 10px',
                                              minWidth: 0,
                                              maxWidth: '100%',
                                            }}
                                          >
                                            <div
                                              style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: 6,
                                                flexWrap: 'wrap',
                                              }}
                                            >
                                              <div
                                                data-ss="copy-exercise-heading"
                                                style={{
                                                  fontSize: 10,
                                                  color: TEXT_3,
                                                  flex: '1 1 140px',
                                                  minWidth: 0,
                                                  overflowWrap: 'anywhere',
                                                }}
                                              >
                                                {headingText}
                                              </div>
                                              <button
                                                type="button"
                                                data-ss="copy-exercise-close"
                                                aria-label="Закрыть копирование упражнения"
                                                onClick={closeCopyPanel}
                                                style={{
                                                  ...BTN_SMALL,
                                                  minHeight: 44,
                                                  padding: '8px 12px',
                                                  fontSize: 12,
                                                  background: 'rgba(255,255,255,0.06)',
                                                  color: '#fff',
                                                }}
                                              >
                                                ✕ Закрыть
                                              </button>
                                            </div>
                                            <div
                                              style={{
                                                display: 'flex',
                                                gap: 6,
                                                flexWrap: 'wrap',
                                                alignItems: 'center',
                                              }}
                                            >
                                              <button
                                                type="button"
                                                data-ss="copy-exercise-source-open"
                                                aria-label={
                                                  copySourceMode
                                                    ? 'Вернуться к копированию текущего упражнения'
                                                    : 'Копировать упражнение из другой сессии'
                                                }
                                                aria-expanded={copySourceMode}
                                                onClick={() => {
                                                  setCopyStatus(null);
                                                  if (copySourceMode) {
                                                    clearCopySource();
                                                  } else {
                                                    setCopySourceMode(true);
                                                    setCopySourceSession(null);
                                                    setCopySourcePick(null);
                                                  }
                                                }}
                                                style={{
                                                  ...BTN_SMALL,
                                                  minHeight: 44,
                                                  padding: '8px 10px',
                                                  fontSize: 11,
                                                  background: copySourceMode
                                                    ? 'rgba(0,230,138,0.14)'
                                                    : 'rgba(255,255,255,0.06)',
                                                  color: '#fff',
                                                  maxWidth: '100%',
                                                  overflowWrap: 'anywhere',
                                                }}
                                              >
                                                {copySourceMode ? '⧉ К текущему упражнению' : '⧉ Из другой сессии…'}
                                              </button>
                                              {copySourceMode && (copySourceSession || copySourcePick) && (
                                                <button
                                                  type="button"
                                                  data-ss="copy-exercise-source-back"
                                                  aria-label="Вернуться к списку сессий-источников"
                                                  onClick={() => {
                                                    setCopySourceSession(null);
                                                    setCopySourcePick(null);
                                                  }}
                                                  style={{
                                                    ...BTN_SMALL,
                                                    minHeight: 44,
                                                    padding: '8px 10px',
                                                    fontSize: 11,
                                                    background: 'rgba(255,255,255,0.06)',
                                                    color: '#fff',
                                                    maxWidth: '100%',
                                                    overflowWrap: 'anywhere',
                                                  }}
                                                >
                                                  ← К сессиям
                                                </button>
                                              )}
                                              {copySourceMode && (copySourceSession || copySourcePick) && (
                                                <button
                                                  type="button"
                                                  data-ss="copy-exercise-source-reset"
                                                  aria-label="Сбросить источник"
                                                  onClick={clearCopySource}
                                                  style={{
                                                    ...BTN_SMALL,
                                                    minHeight: 44,
                                                    padding: '8px 10px',
                                                    fontSize: 11,
                                                    background: 'rgba(255,255,255,0.06)',
                                                    color: '#fff',
                                                    maxWidth: '100%',
                                                    overflowWrap: 'anywhere',
                                                  }}
                                                >
                                                  Сбросить источник
                                                </button>
                                              )}
                                            </div>
                                            {(showTargets || showSourceSessions) && (
                                              <input
                                                data-ss="copy-exercise-filter"
                                                type="text"
                                                value={copyFilter}
                                                onChange={(e) => setCopyFilter(e.target.value)}
                                                placeholder="Фильтр: нед 2, день 3, тег…"
                                                aria-label="Фильтр сессий по неделе, дню или тегу"
                                                autoComplete="off"
                                                style={{
                                                  ...INPUT,
                                                  minHeight: 44,
                                                  padding: '8px 10px',
                                                  fontSize: 13,
                                                  minWidth: 0,
                                                  width: '100%',
                                                  boxSizing: 'border-box',
                                                }}
                                              />
                                            )}
                                            {showSourceSessions && (
                                              <div
                                                data-ss="copy-exercise-sources"
                                                style={{
                                                  maxHeight: 180,
                                                  overflowY: 'auto',
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                                  gap: 6,
                                                }}
                                              >
                                                {sourceGroups.length === 0 ? (
                                                  <div
                                                    data-ss="copy-exercise-empty"
                                                    style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                                  >
                                                    Нет подходящих сессий
                                                  </div>
                                                ) : (
                                                  sourceGroups.map((g) => (
                                                    <div
                                                      key={g.week}
                                                      style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: 4,
                                                        minWidth: 0,
                                                      }}
                                                    >
                                                      <div
                                                        data-ss="copy-exercise-week"
                                                        data-week={g.week}
                                                        style={{ fontSize: 10, fontWeight: 700, color: TEXT_2 }}
                                                      >
                                                        {weekHeadingText(g)}
                                                      </div>
                                                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                        {g.sessions.map((ts) => (
                                                          <button
                                                            key={ts.day}
                                                            type="button"
                                                            data-ss="copy-exercise-source-session"
                                                            data-week={g.week}
                                                            data-day={ts.day}
                                                            aria-label={`Выбрать источник: неделя ${g.week} день ${ts.day}`}
                                                            onClick={() => {
                                                              setCopySourceSession({ week: g.week, day: ts.day });
                                                              setCopySourcePick(null);
                                                              setCopyFilter('');
                                                            }}
                                                            style={{
                                                              ...BTN_SMALL,
                                                              minHeight: 44,
                                                              padding: '8px 10px',
                                                              fontSize: 11,
                                                              background: 'rgba(255,255,255,0.06)',
                                                              color: '#fff',
                                                              maxWidth: '100%',
                                                              overflowWrap: 'anywhere',
                                                            }}
                                                          >
                                                            Нед {g.week} · День {ts.day} · {sessionTagRu(ts.sessionTag)}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    </div>
                                                  ))
                                                )}
                                              </div>
                                            )}
                                            {showSourceExercises && sourceSessionObj && (
                                              <div
                                                data-ss="copy-exercise-source-exercises"
                                                style={{
                                                  display: 'flex',
                                                  gap: 6,
                                                  flexWrap: 'wrap',
                                                  maxHeight: 180,
                                                  overflowY: 'auto',
                                                }}
                                              >
                                                {sourceExercises.length === 0 ? (
                                                  <div
                                                    data-ss="copy-exercise-empty"
                                                    style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                                  >
                                                    Нет подходящих сессий
                                                  </div>
                                                ) : (
                                                  sourceExercises.map(({ ex: sex, occurrence: sOcc }) => {
                                                    const scheme = `${Number(sex.sets) || (sex.workSets?.length ?? 0)}×${sex.reps || '—'}${
                                                      Number(sex.weight) > 0 ? ` · ${sex.weight} кг` : ''
                                                    }`;
                                                    const dupNote = sOcc > 0 ? ` · дубль ${sOcc + 1}` : '';
                                                    return (
                                                      <button
                                                        key={`${sex.id}-${sOcc}`}
                                                        type="button"
                                                        data-ss="copy-exercise-source"
                                                        data-exercise-id={sex.id}
                                                        data-occurrence={sOcc}
                                                        aria-label={`Выбрать источник: ${sex.name}${dupNote} (${scheme})`}
                                                        onClick={() => {
                                                          if (!copySourceSession) return;
                                                          setCopySourcePick({
                                                            week: copySourceSession.week,
                                                            day: copySourceSession.day,
                                                            exerciseId: sex.id,
                                                            occurrence: sOcc,
                                                            name: sex.name,
                                                          });
                                                        }}
                                                        style={{
                                                          ...BTN_SMALL,
                                                          minHeight: 44,
                                                          padding: '8px 10px',
                                                          fontSize: 11,
                                                          background: 'rgba(255,255,255,0.06)',
                                                          color: '#fff',
                                                          display: 'flex',
                                                          flexDirection: 'column',
                                                          alignItems: 'flex-start',
                                                          gap: 2,
                                                          textAlign: 'left',
                                                          maxWidth: '100%',
                                                          overflowWrap: 'anywhere',
                                                        }}
                                                      >
                                                        <span style={{ fontWeight: 700 }}>
                                                          {sex.name}
                                                          {dupNote}
                                                        </span>
                                                        <span
                                                          style={{
                                                            fontSize: 10,
                                                            fontWeight: 500,
                                                            color: TEXT_2,
                                                            lineHeight: 1.3,
                                                          }}
                                                        >
                                                          {scheme}
                                                        </span>
                                                      </button>
                                                    );
                                                  })
                                                )}
                                              </div>
                                            )}
                                            {showTargets && (
                                              <>
                                                {filterActive && (
                                                  <div
                                                    data-ss="copy-exercise-count"
                                                    style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                                                  >
                                                    Показано {shownTargets} из {totalTargets}
                                                  </div>
                                                )}
                                                {!filterActive && totalTargets > 12 && (
                                                  <div
                                                    data-ss="copy-exercise-hint"
                                                    style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                                                  >
                                                    Всего сессий: {totalTargets} — фильтр сузит список
                                                  </div>
                                                )}
                                                <div
                                                  data-ss="copy-exercise-targets"
                                                  style={{
                                                    maxHeight: 180,
                                                    overflowY: 'auto',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 6,
                                                  }}
                                                >
                                                  {targetGroups.length === 0 ? (
                                                    <div
                                                      data-ss="copy-exercise-empty"
                                                      style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                                    >
                                                      Нет подходящих сессий
                                                    </div>
                                                  ) : (
                                                    targetGroups.map((g) => (
                                                      <div
                                                        key={g.week}
                                                        style={{
                                                          display: 'flex',
                                                          flexDirection: 'column',
                                                          gap: 4,
                                                          minWidth: 0,
                                                        }}
                                                      >
                                                        <div
                                                          data-ss="copy-exercise-week"
                                                          data-week={g.week}
                                                          style={{ fontSize: 10, fontWeight: 700, color: TEXT_2 }}
                                                        >
                                                          {weekHeadingText(g)}
                                                        </div>
                                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                          {g.sessions.map((ts) => (
                                                            <button
                                                              key={ts.day}
                                                              type="button"
                                                              data-ss="copy-exercise-target"
                                                              data-week={g.week}
                                                              data-day={ts.day}
                                                              aria-label={`Копировать в неделю ${g.week} день ${ts.day}`}
                                                              onClick={() =>
                                                                copySourcePick
                                                                  ? runCopyExercise(
                                                                      {
                                                                        week: copySourcePick.week,
                                                                        day: copySourcePick.day,
                                                                        exerciseId: copySourcePick.exerciseId,
                                                                        occurrence: copySourcePick.occurrence,
                                                                      },
                                                                      copyKey,
                                                                      g.week,
                                                                      ts.day,
                                                                    )
                                                                  : handleCopyExercise(
                                                                      wk.week,
                                                                      sess.day,
                                                                      ex,
                                                                      occurrence,
                                                                      copyKey,
                                                                      g.week,
                                                                      ts.day,
                                                                    )
                                                              }
                                                              style={{
                                                                ...BTN_SMALL,
                                                                minHeight: 44,
                                                                padding: '8px 10px',
                                                                fontSize: 11,
                                                                background: 'rgba(255,255,255,0.06)',
                                                                color: '#fff',
                                                                maxWidth: '100%',
                                                                overflowWrap: 'anywhere',
                                                              }}
                                                            >
                                                              Нед {g.week} · День {ts.day} ·{' '}
                                                              {sessionTagRu(ts.sessionTag)}
                                                            </button>
                                                          ))}
                                                        </div>
                                                      </div>
                                                    ))
                                                  )}
                                                </div>
                                              </>
                                            )}
                                          </div>
                                        );
                                      })()}
                                    {copyStatus && copyStatus.key === copyKey && (
                                      <div
                                        data-ss="copy-exercise-status"
                                        role="status"
                                        aria-live="polite"
                                        style={{
                                          marginTop: 6,
                                          fontSize: 11.5,
                                          lineHeight: 1.45,
                                          color:
                                            copyStatus.tone === 'err'
                                              ? '#ff453a'
                                              : copyStatus.tone === 'warn'
                                                ? '#ff9f0a'
                                                : '#30d158',
                                          overflowWrap: 'anywhere',
                                        }}
                                      >
                                        {copyStatus.text}
                                      </div>
                                    )}
                                    {removeOpen && (
                                      <div
                                        data-ss="remove-exercise-confirm"
                                        style={{
                                          marginTop: 8,
                                          display: 'flex',
                                          gap: 6,
                                          flexWrap: 'wrap',
                                          alignItems: 'center',
                                          background: 'rgba(255,59,48,0.08)',
                                          border: '0.5px solid rgba(255,59,48,0.25)',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                          fontSize: 11.5,
                                          color: '#fff',
                                          lineHeight: 1.45,
                                        }}
                                      >
                                        <span style={{ flex: '1 1 100%' }}>Удалить «{ex.name}» из сессии дня?</span>
                                        <button
                                          type="button"
                                          data-ss="remove-exercise-ok"
                                          onClick={() => confirmRemoveExercise(wk.week, sess.day, ex, occurrence)}
                                          style={{
                                            ...BTN_SMALL,
                                            minHeight: 44,
                                            padding: '8px 12px',
                                            fontSize: 12,
                                            background: 'rgba(255,59,48,0.22)',
                                            border: '0.5px solid rgba(255,59,48,0.4)',
                                            color: '#fff',
                                          }}
                                        >
                                          Удалить
                                        </button>
                                        <button
                                          type="button"
                                          data-ss="remove-exercise-cancel"
                                          onClick={() => setRemoveFor(null)}
                                          style={{
                                            ...BTN_SMALL,
                                            minHeight: 44,
                                            padding: '8px 12px',
                                            fontSize: 12,
                                            background: 'rgba(255,255,255,0.06)',
                                            color: '#fff',
                                          }}
                                        >
                                          Отмена
                                        </button>
                                      </div>
                                    )}
                                    {replaceOpen && (
                                      <div
                                        data-replace-for={replaceKey}
                                        style={{
                                          marginTop: 8,
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 6,
                                          background: 'rgba(255,255,255,0.04)',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                        }}
                                      >
                                        <div style={{ fontSize: 10, color: TEXT_3 }}>Заменить «{ex.name}» на:</div>
                                        {(() => {
                                          const alts = suggestExerciseAlternativesForPlan(plan, ex);
                                          if (alts.length === 0) {
                                            return (
                                              <div
                                                data-ss="replace-empty"
                                                style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                              >
                                                Нет подходящих альтернатив под оборудование/ограничения
                                              </div>
                                            );
                                          }
                                          return (
                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                              {alts.map((alt) => {
                                                const oldPattern = String(ex.pattern ?? '');
                                                const nextPattern = String(alt.pattern ?? '');
                                                const patternChanged =
                                                  !!oldPattern && !!nextPattern && oldPattern !== nextPattern;
                                                const reasonText = alt.reason || alt.note || '';
                                                const patternText = patternChanged
                                                  ? `сменит паттерн: ${oldPattern} → ${nextPattern}`
                                                  : '';
                                                const caption = [reasonText, patternText].filter(Boolean).join(' · ');
                                                return (
                                                  <button
                                                    key={alt.id}
                                                    type="button"
                                                    data-replace-alt={alt.id}
                                                    data-replace-priority={
                                                      alt.priority != null ? String(alt.priority) : undefined
                                                    }
                                                    aria-label={`Заменить на ${alt.name}`}
                                                    title={alt.reason || alt.note}
                                                    onClick={() =>
                                                      applyExerciseReplace(wk.week, sess.day, ex.id, alt, occurrence)
                                                    }
                                                    style={{
                                                      ...BTN_SMALL,
                                                      minHeight: 44,
                                                      padding: '8px 12px',
                                                      fontSize: 12,
                                                      background: 'rgba(255,255,255,0.06)',
                                                      color: '#fff',
                                                      display: 'flex',
                                                      flexDirection: 'column',
                                                      alignItems: 'flex-start',
                                                      gap: 2,
                                                      textAlign: 'left',
                                                    }}
                                                  >
                                                    <span style={{ fontWeight: 700 }}>{alt.name}</span>
                                                    {caption && (
                                                      <span
                                                        data-replace-caption="1"
                                                        style={{
                                                          fontSize: 10,
                                                          fontWeight: 500,
                                                          color: TEXT_2,
                                                          lineHeight: 1.35,
                                                        }}
                                                      >
                                                        {caption}
                                                      </span>
                                                    )}
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    )}
                                    {ex.comment && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: '#fff',
                                          background:
                                            mode === 'strongman' ? 'rgba(245,158,11,0.08)' : 'rgba(48,209,88,0.08)',
                                          borderLeft: `2px solid ${mode === 'strongman' ? 'rgba(245,158,11,0.28)' : 'rgba(48,209,88,0.28)'}`,
                                          padding: '6px 8px',
                                          borderRadius: 6,
                                          lineHeight: 1.4,
                                          marginTop: 8,
                                        }}
                                      >
                                        {ex.comment}
                                      </div>
                                    )}
                                    {why && (
                                      <div
                                        data-ss="ex-why"
                                        style={{
                                          fontSize: 12,
                                          color: '#fff',
                                          background: 'rgba(255,255,255,0.04)',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                          lineHeight: 1.45,
                                          marginTop: 8,
                                        }}
                                      >
                                        <div>
                                          <b>Что развивает:</b> {why.what}
                                        </div>
                                        <div>
                                          <b>Зачем в плане:</b> {why.why}
                                        </div>
                                        <div>
                                          <b>Техника:</b> {why.technique}
                                        </div>
                                        <div style={{ color: '#fca5a5' }}>
                                          <b>Ошибка:</b> {why.mistakes}
                                        </div>
                                        <div>
                                          <b>Порядок в сессии:</b> {why.order} · <b>Прогрессия:</b> {why.progression}
                                        </div>
                                        <div style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                                          Источник: {why.source}
                                        </div>
                                      </div>
                                    )}
                                    {ex.warmupSets && ex.warmupSets.length > 0 && (
                                      <div style={{ fontSize: 12, color: '#fff', opacity: 0.86, marginTop: 6 }}>
                                        Разминка: {ex.warmupSets.map((s) => `${s.reps}×${s.weight}кг`).join(' → ')} →
                                        рабочие
                                      </div>
                                    )}
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                                      {ex.workSets.map((s, si) => (
                                        <span
                                          key={si}
                                          data-ss="set-row"
                                          style={{
                                            display: 'flex',
                                            gap: 6,
                                            alignItems: 'center',
                                            background: 'rgba(255,255,255,0.04)',
                                            padding: '6px 8px',
                                            borderRadius: 8,
                                            fontSize: 11,
                                            fontWeight: 600,
                                            color: '#fff',
                                            border: '0.5px solid rgba(255,255,255,0.07)',
                                            fontVariantNumeric: 'tabular-nums',
                                            minHeight: 44,
                                          }}
                                        >
                                          <span style={{ color: '#86efac', fontWeight: 800 }}>#{si + 1}</span>
                                          <DraftNumberInput
                                            value={s.weight}
                                            commit={(v) =>
                                              onUpdateSet(wkIdx, sess.day, ex.id, si, { weight: v }, occurrence)
                                            }
                                            min={0}
                                            max={600}
                                            msg="⚠ Вес 0–600"
                                            inputMode="decimal"
                                            doMsg={doMsg}
                                            type="number"
                                            style={{
                                              width: 62,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'rgba(255,255,255,0.07)',
                                              color: '#fff',
                                              border: '0.5px solid rgba(255,255,255,0.12)',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            ariaLabel={`Подход ${si + 1} вес`}
                                          />
                                          кг
                                          <DraftNumberInput
                                            value={s.reps}
                                            commit={(v) =>
                                              onUpdateSet(wkIdx, sess.day, ex.id, si, { reps: v }, occurrence)
                                            }
                                            min={1}
                                            max={20}
                                            integer
                                            msg="⚠ Повторы 1–20"
                                            inputMode="numeric"
                                            doMsg={doMsg}
                                            type="number"
                                            style={{
                                              width: 48,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'rgba(255,255,255,0.07)',
                                              color: '#fff',
                                              border: '0.5px solid rgba(255,255,255,0.12)',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            ariaLabel={`Подход ${si + 1} повторы`}
                                          />
                                          ×
                                          <DraftNumberInput
                                            value={s.rir}
                                            commit={(v) =>
                                              onUpdateSet(wkIdx, sess.day, ex.id, si, { rir: v }, occurrence)
                                            }
                                            min={0}
                                            max={5}
                                            msg="⚠ RIR 0–5"
                                            inputMode="numeric"
                                            doMsg={doMsg}
                                            type="number"
                                            style={{
                                              width: 46,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'rgba(255,255,255,0.07)',
                                              color: '#fff',
                                              border: '0.5px solid rgba(255,255,255,0.12)',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            ariaLabel={`Подход ${si + 1} RIR`}
                                          />
                                          RIR
                                          {(ex.id.includes('yoke') ||
                                            ex.id.includes('farmers') ||
                                            ex.id.includes('carry') ||
                                            ex.id.includes('husafell') ||
                                            ex.id.includes('frame') ||
                                            ex.id.includes('sled') ||
                                            ex.id.includes('tire') ||
                                            ex.id.includes('stone') ||
                                            ex.id.includes('sandbag')) && (
                                            <>
                                              <DraftNumberInput
                                                value={(s as any).distanceM}
                                                commit={(v) =>
                                                  onUpdateSet(
                                                    wkIdx,
                                                    sess.day,
                                                    ex.id,
                                                    si,
                                                    {
                                                      distanceM: v,
                                                    } as any,
                                                    occurrence,
                                                  )
                                                }
                                                min={5}
                                                max={100}
                                                msg="⚠ Дистанция 5–100 м"
                                                inputMode="numeric"
                                                doMsg={doMsg}
                                                type="number"
                                                placeholder="м"
                                                title="дистанция м"
                                                ariaLabel={`Подход ${si + 1} дистанция, м`}
                                                style={{
                                                  width: 54,
                                                  minHeight: 44,
                                                  padding: '6px 4px',
                                                  fontSize: 11,
                                                  fontWeight: 700,
                                                  background: 'rgba(255,159,10,0.10)',
                                                  color: '#fff',
                                                  border: '0.5px solid rgba(255,159,10,0.20)',
                                                  borderRadius: 6,
                                                  textAlign: 'center',
                                                }}
                                              />
                                              <DraftNumberInput
                                                value={(s as any).timeCapS}
                                                commit={(v) =>
                                                  onUpdateSet(
                                                    wkIdx,
                                                    sess.day,
                                                    ex.id,
                                                    si,
                                                    {
                                                      timeCapS: v,
                                                    } as any,
                                                    occurrence,
                                                  )
                                                }
                                                min={10}
                                                max={300}
                                                msg="⚠ Лимит 10–300 с"
                                                inputMode="numeric"
                                                doMsg={doMsg}
                                                type="number"
                                                placeholder="с"
                                                title="cap с"
                                                ariaLabel={`Подход ${si + 1} лимит, с`}
                                                style={{
                                                  width: 54,
                                                  minHeight: 44,
                                                  padding: '6px 4px',
                                                  fontSize: 11,
                                                  fontWeight: 700,
                                                  background: 'rgba(59,130,246,0.10)',
                                                  color: '#fff',
                                                  border: '0.5px solid rgba(59,130,246,0.20)',
                                                  borderRadius: 6,
                                                  textAlign: 'center',
                                                }}
                                              />
                                            </>
                                          )}
                                        </span>
                                      ))}
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <div data-ss="weeks-compare">
        <SectionCard
          icon="⚖️"
          title="Сравнение недель"
          subtitle="Сеты · тоннаж · топ-вес по workSets + факт журнала"
          collapsible
          defaultOpen
          summary={
            plan.weeksData.length >= 2
              ? `Неделя ${compareA} vs ${compareB} · Δ сеты ${weekCompare.deltas ? signedDelta(weekCompare.deltas.sets) : '—'}`
              : 'Нужно минимум 2 недели'
          }
        >
          {plan.weeksData.length < 2 || !weekCompare.a || !weekCompare.b || !weekCompare.deltas ? (
            <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5 }}>Нужно минимум 2 недели</div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <StrengthPopupSelect
                  label="Неделя A"
                  value={compareA}
                  options={weekOptions}
                  onChange={(v) => setCmpWeekA(v)}
                />
                <StrengthPopupSelect
                  label="Неделя B"
                  value={compareB}
                  options={weekOptions}
                  onChange={(v) => setCmpWeekB(v)}
                />
              </div>
              <div
                data-ss="weeks-compare-result"
                style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.3fr 1fr 1fr 0.9fr',
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    color: TEXT_3,
                  }}
                >
                  <span>Метрика</span>
                  <span>Неделя A · {weekCompare.a.week}</span>
                  <span>Неделя B · {weekCompare.b.week}</span>
                  <span>Δ (B−A)</span>
                </div>
                <div data-ss="compare-row" data-metric="phase" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Фаза/тип</span>
                  <span>{weekComparePhaseLabel(weekCompare.a)}</span>
                  <span>{weekComparePhaseLabel(weekCompare.b)}</span>
                  <span>—</span>
                </div>
                <div data-ss="compare-row" data-metric="sets" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Сеты</span>
                  <span>{weekCompare.a.sets}</span>
                  <span>{weekCompare.b.sets}</span>
                  <span>{signedDelta(weekCompare.deltas.sets)}</span>
                </div>
                <div data-ss="compare-row" data-metric="tonnage" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Тоннаж, кг</span>
                  <span>{weekCompare.a.tonnageKg} кг</span>
                  <span>{weekCompare.b.tonnageKg} кг</span>
                  <span>{signedDelta(weekCompare.deltas.tonnageKg)} кг</span>
                </div>
                <div data-ss="compare-row" data-metric="topWeight" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Топ вес, кг</span>
                  <span>{weekCompare.a.topWeightKg} кг</span>
                  <span>{weekCompare.b.topWeightKg} кг</span>
                  <span>{signedDelta(weekCompare.deltas.topWeightKg)} кг</span>
                </div>
                <div
                  data-ss="compare-actual"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: TEXT_3 }}>Факт по журналу</div>
                  {weekCompareActual.a &&
                  weekCompareActual.b &&
                  weekCompareActual.deltas &&
                  (weekCompareActual.a.doneSets > 0 || weekCompareActual.b.doneSets > 0) ? (
                    <>
                      <div data-ss="compare-row" data-metric="actualSets" style={compareRowStyle}>
                        <span style={{ color: TEXT_3 }}>Сеты факт / план</span>
                        <span>
                          {weekCompareActual.a.doneSets}/{weekCompareActual.a.plannedSets}
                        </span>
                        <span>
                          {weekCompareActual.b.doneSets}/{weekCompareActual.b.plannedSets}
                        </span>
                        <span>{signedDelta(weekCompareActual.deltas.doneSets)}</span>
                      </div>
                      <div data-ss="compare-row" data-metric="actualMade" style={compareRowStyle}>
                        <span style={{ color: TEXT_3 }}>Сделано (make)</span>
                        <span>
                          {weekCompareActual.a.madeSets} · {weekCompareActual.a.madePct}%
                        </span>
                        <span>
                          {weekCompareActual.b.madeSets} · {weekCompareActual.b.madePct}%
                        </span>
                        <span>{signedDelta(weekCompareActual.deltas.madeSets)}</span>
                      </div>
                      <div data-ss="compare-row" data-metric="actualTonnage" style={compareRowStyle}>
                        <span style={{ color: TEXT_3 }}>Тоннаж факт, кг</span>
                        <span>{weekCompareActual.a.tonnageDoneKg} кг</span>
                        <span>{weekCompareActual.b.tonnageDoneKg} кг</span>
                        <span>{signedDelta(weekCompareActual.deltas.tonnageDoneKg)} кг</span>
                      </div>
                    </>
                  ) : (
                    <div data-ss="compare-actual-empty" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>
                      За эти недели записей в журнале нет — факт появится после отметки подходов в «Тренировке».
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </SectionCard>
      </div>

      <div data-ss="plan-intensity-host">
        <StrengthPlanIntensityCard plan={plan} logs={sessionLogs} defaultOpen={false} />
      </div>

      {annual && (
        <>
          <SectionCard
            icon="🗓️"
            title="Годовой план"
            subtitle={`${annual.totalWeeks} нед · ${ruCount(annual.blocks.length, RU_BLOCKS)} · текущий ${plan.weeks} нед`}
            collapsible
            defaultOpen={false}
            summary={`${annual.totalWeeks} нед · ${ruCount(annual.blocks.length, RU_BLOCKS)}`}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {annual.blocks.map((b: any) => {
                const col = b.mode === 'weightlifting' ? '#30d158' : b.mode === 'strongman' ? '#ff9f0a' : '#0a84ff';
                return (
                  <span
                    key={b.id}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 12,
                      background: `${col}14`,
                      border: `0.5px solid ${col}26`,
                      color: col,
                      fontSize: 12,
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <Highlight color={col}>
                      Нед {b.startWeek}-{b.startWeek + b.weeks - 1}
                    </Highlight>
                    : {ruLabel(MODE_RU, b.mode)} ×{b.weeks}
                    {((b as any).plan?.inputSnapshot as any)?.cycleId
                      ? ` · ${String(((b as any).plan.inputSnapshot as any).cycleId).replace(/^ss-/, '')}`
                      : ''}
                    {b.competitionDate ? ' 🏁' : ''}
                  </span>
                );
              })}
            </div>
            <div data-ss="annual-history" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                data-ss="annual-undo"
                aria-label="Отменить правку годового плана"
                disabled={!annualCanUndo}
                onClick={handleAnnualUndo}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  opacity: annualCanUndo ? 1 : 0.45,
                  cursor: annualCanUndo ? 'pointer' : 'not-allowed',
                }}
              >
                ↶ Отменить правку года
              </button>
              <button
                type="button"
                data-ss="annual-redo"
                aria-label="Повторить правку годового плана"
                disabled={!annualCanRedo}
                onClick={handleAnnualRedo}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  opacity: annualCanRedo ? 1 : 0.45,
                  cursor: annualCanRedo ? 'pointer' : 'not-allowed',
                }}
              >
                ↷ Повторить
              </button>
              {annualMsg && (
                <span data-ss="annual-history-msg" role="status" style={{ fontSize: 11.5, color: TEXT_2 }}>
                  {annualMsg}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {annual.blocks.map((b: any, idx: number) => {
                const planWeeksLen = b.plan && Array.isArray(b.plan.weeksData) ? b.plan.weeksData.length : null;
                const incDisabled = b.weeks >= 16 || (planWeeksLen != null && b.weeks >= planWeeksLen);
                const decDisabled = b.weeks <= 2;
                return (
                  <div
                    key={b.id}
                    style={{
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center',
                      background: 'rgba(255,255,255,0.045)',
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '0.5px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                      {idx + 1}. {b.weeks}нед
                    </span>
                    <button
                      type="button"
                      aria-label={`Переместить блок ${idx + 1} раньше`}
                      disabled={idx === 0}
                      onClick={() => {
                        const n = moveAnnualBlock(annual, idx, idx - 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`◀ блок ${idx + 1} → ${idx}`, 1500);
                        }
                      }}
                      style={{ ...BTN_SMALL, padding: '8px 12px', fontSize: 13, opacity: idx === 0 ? 0.4 : 1 }}
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      aria-label={`Переместить блок ${idx + 1} позже`}
                      disabled={idx === annual.blocks.length - 1}
                      onClick={() => {
                        const n = moveAnnualBlock(annual, idx, idx + 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`▶ блок ${idx + 1} → ${idx + 2}`, 1500);
                        }
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 12px',
                        fontSize: 13,
                        opacity: idx === annual.blocks.length - 1 ? 0.4 : 1,
                      }}
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      aria-label={`Уменьшить недели блока ${idx + 1}`}
                      data-annual-id={b.id}
                      data-annual-action="weeks-dec"
                      disabled={decDisabled}
                      onClick={() => {
                        const n = updateAnnualBlockWeeks(annual, b.id, b.weeks - 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`Блок ${idx + 1}: ${b.weeks} → ${b.weeks - 1} нед`, 1500);
                        } else doMsg('Блок не изменён (нельзя выйти за недели плана)', 2400);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: decDisabled ? 0.4 : 1,
                      }}
                    >
                      −1 нед
                    </button>
                    <button
                      type="button"
                      aria-label={`Увеличить недели блока ${idx + 1}`}
                      data-annual-id={b.id}
                      data-annual-action="weeks-inc"
                      disabled={incDisabled}
                      onClick={() => {
                        const n = updateAnnualBlockWeeks(annual, b.id, b.weeks + 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`Блок ${idx + 1}: ${b.weeks} → ${b.weeks + 1} нед`, 1500);
                        } else doMsg('Блок не изменён (нельзя выйти за недели плана)', 2400);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: incDisabled ? 0.4 : 1,
                      }}
                    >
                      +1 нед
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить блок ${idx + 1}`}
                      data-annual-id={b.id}
                      data-annual-action="remove"
                      disabled={annual.blocks.length <= 1}
                      onClick={() => {
                        const n = removeAnnualBlock(annual, b.id);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`Блок ${idx + 1} удалён`, 1500);
                        } else doMsg('Блок не удалён', 1800);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: annual.blocks.length <= 1 ? 0.4 : 1,
                      }}
                    >
                      ✕ Удалить
                    </button>
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                height: 28,
                borderRadius: 14,
                overflow: 'hidden',
                border: '0.5px solid rgba(255,255,255,0.10)',
                background: 'rgba(0,0,0,0.20)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
              }}
            >
              {annual.blocks.map((b: any) => {
                const w = ((b.weeks / annual.totalWeeks) * 100).toFixed(1);
                const col = b.mode === 'weightlifting' ? '#30d158' : b.mode === 'strongman' ? '#ff9f0a' : '#0a84ff';
                const grad = b.competitionDate
                  ? `linear-gradient(90deg, ${col}, #fff)`
                  : `linear-gradient(180deg, ${col}, ${col}CC)`;
                return (
                  <div
                    key={b.id}
                    title={`${ruLabel(MODE_RU, b.mode)} ${b.weeks}нед${b.competitionDate ? ` · 🏁 ${b.competitionDate}` : ''}`}
                    style={{
                      width: `${w}%`,
                      background: grad,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      color: b.mode === 'weightlifting' ? '#06281c' : '#fff',
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                      textShadow: '0 1px 4px rgba(0,0,0,0.4)',
                    }}
                  >
                    {b.weeks}
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: TEXT_3,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>Нед 1</span>
              <span>Нед {annual.totalWeeks}</span>
            </div>
            <div
              style={{
                fontSize: 12,
                color: '#fff',
                background: 'rgba(255,255,255,0.035)',
                padding: '10px 12px',
                borderRadius: 12,
                border: '0.5px solid rgba(255,255,255,0.07)',
                lineHeight: 1.5,
              }}
            >
              Синхронизация: <Highlight>he_strength_annual_sync_v1</Highlight> · годовой доступен в дневнике и общем
              плане
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {rankedCycles
                .filter((r) => !r.blocked)
                .map((r) => {
                  const id = r.cycle.meta.id;
                  const sel = annualCycleSel
                    ? annualCycleSel.includes(id)
                    : rankedCycles
                        .filter((x) => !x.blocked)
                        .slice(0, 3)
                        .some((x) => x.cycle.meta.id === id);
                  return (
                    <ChipToggle
                      key={id}
                      active={sel}
                      onClick={() =>
                        onAnnualCycleSel((prev) => {
                          const base =
                            prev ??
                            rankedCycles
                              .filter((x) => !x.blocked)
                              .slice(0, 3)
                              .map((x) => x.cycle.meta.id);
                          return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
                        })
                      }
                    >
                      {r.cycle.meta.title}
                    </ChipToggle>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={onBuildAnnualFromCycles}
              style={{
                ...BTN_SMALL,
                background: 'linear-gradient(135deg, #0A84FF, #30D158)',
                color: '#fff',
                border: 'none',
              }}
            >
              📚 Год из циклов ({annualCycleSel?.length || 3})
            </button>
          </SectionCard>
          {plan.mode === 'strongman' && (
            <SectionCard
              icon="🗓️"
              title="Сезон — Multi-peak (PRO)"
              subtitle={`GPP ${seasonGppWeeks}w + 2 пика + transition ${seasonTransWeeks}w`}
              collapsible
              defaultOpen={false}
              summary={`GPP ${seasonGppWeeks}w · 2 пика · transition ${seasonTransWeeks}w`}
            >
              <GroupHeading
                icon="🏁"
                text="Сезон 2 пика"
                desc="GPP + пик 1 + transition + пик 2 (6 нед) — длину межсезонья и перехода задаёте вы"
              />
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_2 }}>GPP</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  aria-label="GPP, недель"
                  value={seasonGppWeeks}
                  onChange={(e) => setSeasonGppWeeks(Math.max(2, Math.min(8, Number(e.target.value) || 4)))}
                  style={{
                    width: 72,
                    ...INPUT,
                    padding: '12px 8px',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                    minHeight: 52,
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_2 }}>Переход</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  aria-label="Переход, недель"
                  value={seasonTransWeeks}
                  onChange={(e) => setSeasonTransWeeks(Math.max(1, Math.min(4, Number(e.target.value) || 2)))}
                  style={{
                    width: 72,
                    ...INPUT,
                    padding: '12px 8px',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                    minHeight: 52,
                  }}
                />
                <button
                  type="button"
                  onClick={onBuildSeason}
                  style={{
                    ...BTN_SMALL,
                    background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
                    color: '#fff',
                    border: 'none',
                  }}
                >
                  ✦ Собрать сезон 2 пика
                </button>
              </div>
              <InfoBanner tone="strong" live={false}>
                Multi-peak: GPP {seasonGppWeeks}w + пик 1 ({plan.weeks}w) + переход {seasonTransWeeks}w + пик 2 (6w) —
                1-й старт: дата конкурса (или +60 дн), 2-й: «Дата 2-го старта» (или +150 дн от первого), оба стронг
              </InfoBanner>
            </SectionCard>
          )}
        </>
      )}

      {runnerOpen && plan && (
        <StrengthSessionRunner
          plan={plan}
          autoFocusClose={runnerFromLog}
          onClose={() => {
            setRunnerOpen(false);
            setRunnerFromLog(false);
          }}
          onLogChange={(action) => {
            setLogTick((t) => t + 1);
            onLogChange?.();
            doMsg(action === 'undone' ? '↩ Сет отменён' : 'Сет записан в дневник сессии');
          }}
        />
      )}
      {meetOpen && <StrengthMeetDay plan={plan} onClose={() => setMeetOpen(false)} />}

      <div data-ss="exports">
        <SectionCard
          icon="📤"
          title="Экспорт и шаринг"
          subtitle="Печать · CSV/XLSX · ICS · дайджест · в программу"
          collapsible
          defaultOpen={false}
          summary="CSV · XLSX · ICS · печать"
        >
          <GroupHeading icon="⎙" text="Копировать и печать" desc="Быстрый обмен и печать" />
          {hasPlaceholderWorkMax && (
            <div style={{ marginBottom: 10 }}>
              <ChipToggle
                active={demoAckForId === plan.id}
                onClick={toggleDemoAck}
                ariaLabel="Понимаю, что план на демо-весах"
              >
                Понимаю, что план на демо-весах
              </ChipToggle>
            </div>
          )}
          {/* Общие 7 действий (buildStrengthSportReport, buildStrengthPrintHtml/printHtmlApk,
              shareStrengthDigest, copyOrShareText, CSV/XLSX/ICS) — в StrengthExportActions. */}
          <StrengthExportActions
            plan={plan}
            msg={msg}
            setMsg={setMsg}
            demoBlocked={demoBlocked}
            onDemoBlocked={() => doMsg('⚠ Подтвердите демо-веса — план на placeholder-базе', 2400)}
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
              gap: 10,
              marginTop: 10,
            }}
          >
            <button
              type="button"
              disabled={!plan}
              onClick={() => {
                setRunnerFromLog(false);
                setRunnerOpen((v) => !v);
              }}
              style={BTN}
            >
              🏋 Тренировка
            </button>
            {(plan.mode === 'weightlifting' || !!plan.wlMeetPlan) && (
              <button type="button" onClick={() => setMeetOpen((v) => !v)} style={BTN}>
                🏁 Старт
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (demoBlocked) {
                  doMsg('⚠ Подтвердите демо-веса — план на placeholder-базе', 2400);
                  return;
                }
                onExportProgram();
              }}
              disabled={demoBlocked}
              title={demoBlocked ? 'Подтвердите демо-веса' : undefined}
              style={{
                ...BTN_PRIMARY,
                opacity: demoBlocked ? 0.45 : 1,
                cursor: demoBlocked ? 'not-allowed' : 'pointer',
              }}
            >
              ✦ В программу
            </button>
          </div>
          <div
            style={{
              fontSize: 12,
              color: TEXT_3,
              background: 'rgba(255,255,255,0.035)',
              padding: '10px 12px',
              borderRadius: 12,
              border: '0.5px solid rgba(255,255,255,0.07)',
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              lineHeight: 1.5,
            }}
          >
            <Highlight>Экспорт</Highlight> — библиотека программ · печать · Telegram-шаринг · ICS · CSV/XLSX
          </div>
        </SectionCard>
      </div>
      <StrengthTrendsCard plan={plan} />
      <StrengthLogProgressCard
        plan={plan}
        logs={sessionLogs}
        onRefresh={bumpLogs}
        onOpenRunner={() => {
          setRunnerFromLog(true);
          setRunnerOpen(true);
        }}
        defaultOpen={false}
      />
      <StrengthCueLibraryCard />
      <StrengthCalendarCard plan={plan} />
      <StrengthRemindersCard plan={plan} />
      <StrengthTechniqueCard plan={plan} />
      {msg && (
        <InfoBanner tone={isSSWarnMsg(msg) ? 'warn' : 'ok'}>
          <Highlight>{msg}</Highlight>
        </InfoBanner>
      )}
      <SsWhySheet
        open={whySheet !== null}
        title={whySheet?.title || ''}
        level={whySheet?.level}
        onClose={() => setWhySheet(null)}
      >
        {whySheet?.nodes?.map((node) => (
          <SsWhyNodeView key={node.id} node={node} workMode={workMode} />
        ))}
      </SsWhySheet>
    </div>
  );
};
