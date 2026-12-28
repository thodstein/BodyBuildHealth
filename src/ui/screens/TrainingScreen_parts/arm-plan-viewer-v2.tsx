import React, { Suspense, useEffect, useMemo, useState } from 'react';
import type { ArmPlan, ArmWeek, ArmExercise } from '../../../engines/arm/arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { armExerciseWhy, armExerciseWhyText } from '../../../engines/arm/arm-exercise-why';
import { armExerciseQuality } from '../../../engines/arm/arm-exercise-quality';
import { armExerciseInstruction } from '../../../engines/arm/arm-exercise-instructions';
import {
  armCoachReportFileName,
  armPlanExportBlockReasons,
  assertArmPlanExportable,
  buildArmCoachReportMd,
  buildArmIcs,
  buildArmPlanCsv,
  buildArmPrintHtml,
} from '../../../engines/arm/arm-export.engine';
import {
  saveArmPlanToUserPrograms,
  writeArmRuntimeForDay,
  writeArmRuntimeForWeek,
} from '../../../engines/arm/arm-plan-runtime-bridge';
import { ARM_PLAN_SCORE_LABELS, scoreArmPlan } from '../../../engines/arm/arm-plan-score.engine';
import {
  armPlanProgress,
  armPlanStats,
  armPlanStartIso,
  formatArmIsoDateRu,
} from '../../../engines/arm/arm-plan-progress';
import { armLivePainSummary, loadArmLivePain } from '../../../engines/arm/arm-live-log.engine';
import { ArmExSwapSheet, type ArmCatalogExercise } from './arm-ex-swap-sheet';
import { ArmHeatmap } from './ArmHeatmap';
import {
  ARM_DISC_RU,
  ARM_EQUIP_RU,
  ARM_GOAL_RU,
  ARM_LEVEL_RU,
  ARM_PHASE_RU,
  ARM_ROLE_RU,
  ARM_SCORE_BAND_RU,
  ARM_TECH_RU,
  armCharacterRu,
  armRu,
  armSessionLabelRu,
} from './arm-labels-ru';
import { armL, armLDeep, armLocalize, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';

const LazyArmRulebookPanel = React.lazy(() =>
  import('./arm-rulebook-panel').then((m) => ({ default: m.ArmRulebookPanel })),
);
import { localIsoDate } from '../../../core/local-date';
import { copyOrShareText, printHtmlApk, saveCsvApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import {
  evaluateArmClosedLoop,
  applyArmClosedLoopDecision,
  armClosedLoopSignature,
} from '../../../engines/arm/arm-closed-loop.engine';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import { loadArmCheckins } from '../../../engines/arm/arm-weekly-checkin.engine';
import {
  armPainDecisionLabel,
  evaluateArmPainClosedLoop,
  latestArmPainDecision,
  loadArmPainDecisions,
  shouldPromptArmPainDecision,
} from '../../../engines/arm/arm-pain-feedback.engine';
import { ARM_MUSCLE_EN } from '../../../data/arm-programs-en';
import {
  armAnnotationLines,
  loadArmAnnotations,
  saveArmAnnotations,
  type ArmAnnotation,
} from '../../../engines/arm/arm-annotations.engine';
import { ArmAnnotationsPanel } from './arm-annotations-panel';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import { ArmBadge, ArmNotice, ArmSheet } from './arm-ui-states';
import { readArmVariantStore, writeArmVariantStore, type ArmStoredVariant } from '../../../engines/arm/arm-variants';
import { parseArmPlanImportJson, normalizeArmImportedPlan } from '../../../engines/arm/arm-plan-import';

const INST_EVIDENCE_RU: Record<string, string> = {
  practice: 'практика (с PMID/DOI)',
  heuristic: 'эвристика',
  project_method: 'методика проекта',
};

const INST_EVIDENCE_EN: Record<string, string> = {
  practice: 'practice (with PMID/DOI)',
  heuristic: 'heuristic',
  project_method: 'project method',
};

const ARM_PLAN_SCORE_LABELS_EN: Record<string, string> = {
  safety: 'Safety (validator)',
  volume: 'Volume (MRV/MEV)',
  tendon: 'Tendons (conditioning)',
  side: 'Side pressure (humerus)',
  table: 'Table (table-time)',
  balance: 'Balance & point coverage',
  structure: 'Structure (deload/taper/test)',
  acwr: 'ACWR',
};

type ArmViewerLocale = ArmLang;

/** ES: ES-словарь по RU-строке, иначе EN-вариант движка (без RU-утечек); EN/RU — как есть. */
function localizePair<T>(ru: T, en: T, lang: ArmLang): T {
  if (lang === 'ru') return ru;
  if (lang === 'en') return en;
  if (typeof ru === 'string' && typeof en === 'string') return armPick('es', ru, en) as unknown as T;
  if (Array.isArray(ru) && Array.isArray(en)) {
    return ru.map((item, i) => localizePair(item, (en as unknown[])[i], 'es')) as unknown as T;
  }
  if (ru && en && typeof ru === 'object' && typeof en === 'object') {
    const enObj = en as Record<string, unknown>;
    const out: Record<string, unknown> = { ...(ru as Record<string, unknown>) };
    for (const k of Object.keys(ru as Record<string, unknown>)) {
      if (k in enObj) out[k] = localizePair((ru as any)[k], enObj[k], 'es');
    }
    return out as T;
  }
  return en;
}

function evidenceLabel(evidence: unknown, locale: ArmViewerLocale): string {
  const key = String(evidence ?? '').trim();
  const ru = INST_EVIDENCE_RU[key] || 'методика (без PMID/DOI)';
  const en = INST_EVIDENCE_EN[key] || 'method (no PMID/DOI)';
  if (locale === 'en') return en;
  if (locale === 'ru') return ru;
  return armPick(locale, ru, en);
}

function planScoreLabel(key: unknown, locale: ArmViewerLocale): string {
  const k = String(key ?? '').trim();
  const en = ARM_PLAN_SCORE_LABELS_EN[k] || k.replace(/_/g, ' ');
  if (locale === 'en') return en;
  const ru = (ARM_PLAN_SCORE_LABELS as Record<string, string>)[k] || k.replace(/_/g, ' ');
  return armPick(locale, ru, en);
}

function muscleLabel(muscle: unknown, locale: ArmViewerLocale): string {
  const key = String(muscle ?? '').trim();
  if (!key) return armPick(locale, 'мышца', 'muscle');
  const ru = ARM_MUSCLE_RU[key] || ARM_MUSCLE_EN[key];
  const en = ARM_MUSCLE_EN[key] || ARM_MUSCLE_RU[key];
  if (!ru) return key.replace(/_/g, ' ');
  return armPick(locale, ru, en || key.replace(/_/g, ' '));
}

const ARM_EQUIP_EN_LOCAL: Record<string, string> = {
  bodyweight: 'Bodyweight',
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebell',
  cable: 'Cable',
  band: 'Resistance band',
  machine: 'Machine',
  grip_tool: 'Grip tool',
  table: 'Arm table',
  other: 'Other',
  none: 'No equipment',
};

/** Локализованный текст нагрузки (RU 1-в-1 как armExerciseLoadText, EN/ES без RU-утечек и generic-паттернов). */
function armLoadText(ex: any, locale: ArmViewerLocale): string {
  const w = Number(ex?.workSets?.[0]?.weight);
  if (Number.isFinite(w) && w > 0) return armPick(locale, `${w} кг`, `${w} kg`);
  const hold = Number(ex?.holdSeconds);
  if (ex?.loadMode === 'isometric' || (Number.isFinite(hold) && hold > 0)) {
    return Number.isFinite(hold) && hold > 0
      ? armPick(locale, `статика ${hold} с`, `isometric hold ${hold}s`)
      : armPick(locale, 'изометрия', 'isometric');
  }
  const eq = String(ex?.equipment || '').toLowerCase();
  if (ex?.loadMode === 'bodyweight' || eq === 'bodyweight') return armPick(locale, 'свой вес', 'bodyweight');
  if (ex?.loadMode === 'band' || eq === 'band') return armPick(locale, 'резиновая лента', 'resistance band');
  if (eq === 'grip_tool' || ex?.loadMode === 'tool') {
    const raw = String(ex?.equipment || 'grip_tool').trim();
    const low = raw.toLowerCase();
    const ru = ARM_EQUIP_RU[raw] || ARM_EQUIP_RU[low] || raw;
    const en = ARM_EQUIP_EN_LOCAL[raw] || ARM_EQUIP_EN_LOCAL[low] || ru;
    const eqLabel = armPick(locale, ru, en);
    return `${armPick(locale, 'снаряд', 'tool')}: ${eqLabel}`;
  }
  if (ex?.loadMode === 'external') return armPick(locale, 'вес по ощущениям (не задан)', 'load by feel (not set)');
  return armPick(locale, 'без внешнего веса', 'no external load');
}

function angleLabel(value: unknown, locale: ArmViewerLocale): string {
  const key = String(value ?? '').trim();
  const fallback = key.replace(/_/g, ' ');
  const ru = ANGLE_RU[key] || ANGLE_RU[key.toLowerCase()] || fallback;
  const en = ANGLE_EN[key] || ANGLE_EN[key.toLowerCase()] || fallback;
  if (locale === 'en') return en;
  return armPick(locale, ru, en);
}

const ANGLE_RU: Record<string, string> = {
  neutral: 'нейтрально',
  pronated: 'пронация',
  pronation: 'пронация',
  supinated: 'супинация',
  supination: 'супинация',
  flexed: 'сгибание',
  extended: 'разгибание',
  radial: 'лучевое отклонение',
  ulnar: 'локтевое отклонение',
};

const ANGLE_EN: Record<string, string> = {
  neutral: 'neutral',
  pronated: 'pronation',
  pronation: 'pronation',
  supinated: 'supination',
  supination: 'supination',
  flexed: 'flexion',
  extended: 'extension',
  radial: 'radial deviation',
  ulnar: 'ulnar deviation',
};

type ArmPlanVariantV2 = ArmStoredVariant;

function sourceRefKey(s: any): string {
  return [s?.label || s?.title || '', s?.url || '', s?.pmid || '', s?.doi || ''].join('|');
}

function allWeekSets(plan: ArmPlan, week: number): number {
  const wk = plan.weeks?.find((w) => Number(w.week) === week);
  if (!wk) return 0;
  let n = 0;
  for (const s of wk.sessions || []) for (const ex of s.exercises || []) n += Number(ex.sets) || 0;
  return n;
}

function muscleSets(plan: ArmPlan, week: number): Record<string, number> {
  const out: Record<string, number> = {};
  const wk = plan.weeks?.find((w) => Number(w.week) === week);
  for (const s of wk?.sessions || []) {
    for (const ex of s.exercises || []) {
      const m = String(ex.muscle || '');
      out[m] = (out[m] || 0) + (Number(ex.sets) || 0);
    }
  }
  return out;
}

function clonePlan(plan: ArmPlan): ArmPlan {
  return JSON.parse(JSON.stringify(plan));
}

function applyExercisePatch(
  plan: ArmPlan,
  week: number,
  sIdx: number,
  eIdx: number,
  propagateAll: boolean,
  updater: (ex: ArmExercise) => void,
): ArmPlan {
  const next = clonePlan(plan);
  const srcWk = next.weeks.find((w) => Number(w.week) === week);
  const srcEx = srcWk?.sessions?.[sIdx]?.exercises?.[eIdx];
  if (!srcEx) return plan;
  const matchId = srcEx.exerciseId;
  const matchName = srcEx.name;
  if (propagateAll) {
    for (const wk of next.weeks || []) {
      for (const sess of wk.sessions || []) {
        for (const ex of sess.exercises || []) {
          if ((matchId && ex.exerciseId === matchId) || ex.name === matchName) {
            updater(ex);
          }
        }
      }
    }
  } else {
    updater(srcEx);
  }
  return next;
}

function adjustExerciseSets(
  plan: ArmPlan,
  week: number,
  sIdx: number,
  eIdx: number,
  delta: number,
  propagateAll = false,
): ArmPlan {
  return applyExercisePatch(plan, week, sIdx, eIdx, propagateAll, (ex) => {
    const cur = Number(ex.sets) || 1;
    const target = Math.max(1, Math.min(12, cur + delta));
    if (target === cur) return;
    const sets = Array.isArray(ex.workSets) ? [...ex.workSets] : [];
    while (sets.length < target) {
      const last = sets[sets.length - 1] || { reps: ex.repsRange?.[0] || 8, rir: ex.rir ?? 2, weight: 0 };
      sets.push({ ...last });
    }
    ex.workSets = sets.slice(0, target);
    ex.sets = ex.workSets.length;
  });
}

function reorderExercise(plan: ArmPlan, week: number, sIdx: number, eIdx: number, dir: -1 | 1): ArmPlan {
  const next = clonePlan(plan);
  const wk = next.weeks.find((w) => Number(w.week) === week);
  const list = wk?.sessions?.[sIdx]?.exercises;
  if (!list) return plan;
  const target = eIdx + dir;
  if (target < 0 || target >= list.length) return plan;
  const [item] = list.splice(eIdx, 1);
  list.splice(target, 0, item);
  return next;
}

/** Переместить упражнение (drag&drop) внутри или между сессиями недели; кнопки ↑/↓ остаются альтернативой. */
function moveExerciseTo(plan: ArmPlan, week: number, fromS: number, fromE: number, toS: number, toE?: number): ArmPlan {
  const next = clonePlan(plan);
  const wk = next.weeks.find((w) => Number(w.week) === week);
  const sessions = wk?.sessions || [];
  const src = sessions[fromS]?.exercises;
  const dst = sessions[toS]?.exercises;
  if (!src || !dst || fromE < 0 || fromE >= src.length) return plan;
  if (fromS === toS) {
    const target = Math.max(0, Math.min(src.length - 1, toE == null ? src.length - 1 : toE));
    if (target === fromE) return plan;
    const [item] = src.splice(fromE, 1);
    src.splice(target, 0, item);
    return next;
  }
  if (src.length <= 1) return plan;
  const [item] = src.splice(fromE, 1);
  const ins = Math.max(0, Math.min(dst.length, toE == null ? dst.length : toE));
  dst.splice(ins, 0, item);
  return next;
}

/** Перенести сессию на другой день недели (1–7) для календарного drag&drop/кнопок. */
function moveSessionToDay(plan: ArmPlan, week: number, sIdx: number, day: number): ArmPlan {
  const next = clonePlan(plan);
  const wk = next.weeks.find((w) => Number(w.week) === week);
  const sess = wk?.sessions?.[sIdx];
  if (!sess) return plan;
  const safeDay = Math.max(1, Math.min(7, Math.round(Number(day) || 1)));
  if (Number(sess.day) === safeDay) return plan;
  sess.day = safeDay;
  return next;
}

function removeExercise(plan: ArmPlan, week: number, sIdx: number, eIdx: number): ArmPlan {
  const next = clonePlan(plan);
  const wk = next.weeks.find((w) => Number(w.week) === week);
  const list = wk?.sessions?.[sIdx]?.exercises;
  if (!list || list.length <= 1) return plan;
  list.splice(eIdx, 1);
  return next;
}

function swapExerciseInPlan(
  plan: ArmPlan,
  week: number,
  sIdx: number,
  eIdx: number,
  catEx: ArmCatalogExercise,
  propagateAll: boolean,
): ArmPlan {
  return applyExercisePatch(plan, week, sIdx, eIdx, propagateAll, (ex) => {
    ex.exerciseId = catEx.id;
    ex.name = catEx.name;
    ex.equipment = catEx.equipment;
    ex.movementPattern = catEx.movementPattern as any;
    ex.substitutionGroup = catEx.substitutionGroup;
    ex.provenance = 'manual';
    ex.provenanceSource = `swap:${catEx.id}`;
  });
}

function addExerciseToSession(plan: ArmPlan, week: number, sIdx: number, catEx: ArmCatalogExercise): ArmPlan {
  const next = clonePlan(plan);
  const wk = next.weeks.find((w) => Number(w.week) === week);
  const sess = wk?.sessions?.[sIdx];
  if (!sess) return plan;
  const sg = String(catEx.substitutionGroup || '').toLowerCase();
  const muscle = sg.includes('pronat')
    ? 'pronators'
    : sg.includes('supinat')
      ? 'supinators'
      : sg.includes('side')
        ? 'side_pressure'
        : sg.includes('ris')
          ? 'risers'
          : sg.includes('pinch')
            ? 'grip_pinch'
            : sg.includes('crush')
              ? 'grip_crush'
              : sg.includes('grip')
                ? 'grip_support'
                : sg.includes('hammer')
                  ? 'brachialis'
                  : 'wrist_flexors';
  sess.exercises = [
    ...(sess.exercises || []),
    {
      muscle: muscle as any,
      name: catEx.name,
      exerciseId: catEx.id,
      equipment: catEx.equipment,
      role: 'accessory',
      character: (sess.character || 'техника') as any,
      sets: 3,
      repsRange: [8, 12],
      rir: 2,
      workSets: [
        { reps: 10, rir: 2, weight: 0, restSeconds: 90 },
        { reps: 10, rir: 2, weight: 0, restSeconds: 90 },
        { reps: 10, rir: 2, weight: 0, restSeconds: 90 },
      ],
      restSeconds: 90,
      movementPattern: catEx.movementPattern as any,
      substitutionGroup: catEx.substitutionGroup,
      provenance: 'manual',
      provenanceSource: `manual-add:${catEx.id}`,
    },
  ];
  return next;
}

function exerciseExplanations(plan: ArmPlan, ex: ArmExercise): any[] {
  const list = Array.isArray(plan.explanations) ? plan.explanations : [];
  const refs = Array.isArray(ex.rationaleRefs) ? ex.rationaleRefs : [];
  return list.filter(
    (e: any) =>
      e && (refs.includes(e.id) || (e.scope === 'exercise' && (e.refId === ex.exerciseId || e.refId === ex.name))),
  );
}

export function ArmWhySheet(props: {
  plan: ArmPlan;
  target: {
    scope: 'plan' | 'week' | 'session' | 'exercise';
    week?: number;
    sessionIdx?: number;
    sessionRefs?: string[];
    ex?: ArmExercise;
    title?: string;
  } | null;
  onClose: () => void;
}) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const localizedEngine = <T,>(fn: (l: 'ru' | 'en') => T): T =>
    locale === 'ru' ? fn('ru') : locale === 'en' ? fn('en') : localizePair(fn('ru'), fn('en'), 'es');
  const L = (s: string) => armLDeep(s, locale);
  const [tab, setTab] = useState<'why' | 'how' | 'load' | 'subs' | 'src'>('why');
  const { plan, target } = props;
  useEffect(() => {
    setTab('why');
  }, [props.target]);
  if (!target) return null;
  const sessionRefs = Array.isArray(target.sessionRefs) ? target.sessionRefs : [];
  const sessionRefPattern = new RegExp(`^w${target.week}-d\\d+-.*-s${target.sessionIdx}$`);
  const scoped = (Array.isArray(plan.explanations) ? plan.explanations : []).filter((e: any) => {
    if (!e) return false;
    if (target.scope === 'plan') return e.scope === 'plan';
    if (target.scope === 'week') return e.scope === 'week' && Number(e.week ?? e.refId) === Number(target.week);
    if (target.scope === 'session') {
      if (e.scope !== 'session') return false;
      if (sessionRefs.includes(e.id)) return true;
      const ref = typeof e.refId === 'string' ? e.refId : '';
      return (
        sessionRefPattern.test(ref) ||
        ref === `w${target.week}-s${target.sessionIdx}` ||
        (e.sessionIndex === target.sessionIdx && Number(e.week) === Number(target.week))
      );
    }
    return e.scope === 'exercise';
  });
  const ex = target.ex;
  const exName = ex ? armLocalize(locale, ex.name) : '';
  const exList = ex ? exerciseExplanations(plan, ex) : [];
  const exp = target.scope === 'exercise' ? exList[0] : scoped[0];
  const why = ex ? localizedEngine((l) => armExerciseWhy(ex.exerciseId || '', l)) : null;
  const qual = ex ? localizedEngine((l) => armExerciseQuality(ex.exerciseId || '', l)) : null;
  const inst = ex ? localizedEngine((l) => armExerciseInstruction(ex.exerciseId || '', l)) : null;
  const planWhyLines = Array.isArray(plan.rationale) ? plan.rationale : [];
  const howCues: string[] = inst
    ? Array.from(
        new Set(
          [...inst.cues, ...(Array.isArray(exp?.cues) ? exp.cues : []), ...(Array.isArray(why?.cues) ? why.cues : [])]
            .map((c) => String(c ?? '').trim())
            .filter(Boolean),
        ),
      )
    : Array.isArray(exp?.cues) && exp.cues.length
      ? exp.cues
      : why?.cues?.length
        ? why.cues
        : [];
  const howMistakes: string[] = inst
    ? Array.from(
        new Set(
          [...(Array.isArray(exp?.mistakes) ? exp.mistakes : []), ...inst.mistakes]
            .map((c) => String(c ?? '').trim())
            .filter(Boolean),
        ),
      )
    : Array.isArray(exp?.mistakes) && exp.mistakes.length
      ? exp.mistakes
      : [];
  const srcExps: any[] = target.scope === 'exercise' ? (exList.length ? exList : exp ? [exp] : []) : scoped;
  const sources: any[] = [];
  const seenSourceKeys = new Set<string>();
  const inputRefs: string[] = [];
  const evidenceLevels: string[] = [];
  for (const e of srcExps) {
    for (const s of Array.isArray(e?.sources) ? e.sources : []) {
      if (!s) continue;
      const key = sourceRefKey(s);
      if (seenSourceKeys.has(key)) continue;
      seenSourceKeys.add(key);
      sources.push(s);
    }
    for (const r of Array.isArray(e?.inputRefs) ? e.inputRefs : []) {
      const v = String(r || '');
      if (v && !inputRefs.includes(v)) inputRefs.push(v);
    }
    if (e?.evidence) {
      const ev = String(e.evidence);
      if (!evidenceLevels.includes(ev)) evidenceLevels.push(ev);
    }
  }
  const tabs: Array<{ id: typeof tab; label: string }> =
    target.scope === 'exercise'
      ? [
          { id: 'why', label: t('Почему', 'Why') },
          { id: 'how', label: t('Как делать', 'How to perform') },
          { id: 'load', label: t('Нагрузка', 'Load') },
          { id: 'subs', label: t('Замены и риски', 'Swaps & risks') },
          { id: 'src', label: t('Источник', 'Source') },
        ]
      : [
          { id: 'why', label: t('Почему', 'Why') },
          { id: 'src', label: t('Источник', 'Source') },
        ];
  const title =
    target.title ||
    (ex
      ? t(`Почему: ${exName}`, `Why: ${exName}`)
      : target.scope === 'plan'
        ? t('Почему такой план', 'Why this plan')
        : target.scope === 'week'
          ? t(`Почему неделя ${target.week}`, `Why week ${target.week}`)
          : t('Почему эта сессия', 'Why this session'));
  return (
    <ArmSheet
      open
      title={title}
      onClose={props.onClose}
      tabs={
        <div
          className="av2-tabs av2-scroll-row"
          role="tablist"
          aria-label={t('Разделы объяснения', 'Explanation sections')}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="av2-tab"
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      }
    >
      {tab === 'why' ? (
        <div className="av2-stack">
          {target.scope === 'exercise' && ex ? (
            <>
              {exp?.summary || exp?.title ? (
                <p>
                  <strong>{L(exp.title)}</strong>
                  {exp.summary ? ` — ${L(exp.summary)}` : ''}
                </p>
              ) : null}
              {Array.isArray(exp?.whyHere) && exp.whyHere.length ? (
                <ul>
                  {exp.whyHere.map((l: string, i: number) => (
                    <li key={i}>{L(l)}</li>
                  ))}
                </ul>
              ) : (
                <p>
                  {why
                    ? localizedEngine((l) => armExerciseWhyText(ex.exerciseId || '', l))
                    : L(ex.rationale || ex.comment || '') ||
                      t(
                        'Упражнение выбрано правилами движка для этой мышцы/дня.',
                        'The exercise was selected by engine rules for this muscle/day.',
                      )}
                </p>
              )}
              <p className="av2-sub">
                {t('Роль:', 'Role:')} {armL(armRu(ARM_ROLE_RU, ex.role))} · {t('мышца:', 'muscle:')}{' '}
                {muscleLabel(ex.muscle, locale)}
                {ex.workingAngle
                  ? ` · ${t('угол:', 'angle:')} ${t('локоть', 'elbow')} ${ex.workingAngle.elbowDeg}°, ${t('предплечье', 'forearm')}: ${angleLabel(ex.workingAngle.forearm, locale)}, ${t('кисть', 'wrist')}: ${angleLabel(ex.workingAngle.wrist, locale)}`
                  : ''}
              </p>
              {Array.isArray(exp?.bullets) && exp.bullets.length ? (
                <ul>
                  {exp.bullets.map((l: string, i: number) => (
                    <li key={i}>{L(l)}</li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : scoped.length ? (
            scoped.map((e: any, i: number) => (
              <div key={e.id || i} data-arm="v2-why-item">
                <p>
                  <strong>{L(String(e.title ?? ''))}</strong>
                  {e.summary ? ` — ${L(String(e.summary))}` : ''}
                </p>
                {Array.isArray(e.whyHere) && e.whyHere.length ? (
                  <ul>
                    {e.whyHere.map((l: string, j: number) => (
                      <li key={j}>{L(l)}</li>
                    ))}
                  </ul>
                ) : null}
                {Array.isArray(e.bullets) && e.bullets.length ? (
                  <ul>
                    {e.bullets.map((l: string, j: number) => (
                      <li key={j}>{L(l)}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))
          ) : (
            <ul>
              {planWhyLines.slice(0, 12).map((l, i) => (
                <li key={i}>{L(l)}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      {tab === 'how' ? (
        <div className="av2-stack">
          {ex ? (
            <>
              <p>{why?.what || exName}</p>
              {inst ? (
                <>
                  <p>
                    <strong>{t('Исходное положение:', 'Starting position:')}</strong> {inst.setup}
                  </p>
                  <p>
                    <strong>{t('Как выполнять:', 'Execution:')}</strong> {inst.execution}
                  </p>
                  <p>
                    <strong>{t('Дыхание:', 'Breathing:')}</strong> {inst.breathing}
                  </p>
                </>
              ) : null}
              {howCues.length ? (
                <div>
                  <strong>{t('Подсказки', 'Cues')}</strong>
                  <ul>
                    {howCues.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {howMistakes.length || why?.mistakes ? (
                <div>
                  <strong>{t('Типичные ошибки', 'Typical mistakes')}</strong>
                  {howMistakes.length ? (
                    <ul>
                      {howMistakes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>{why?.mistakes}</p>
                  )}
                </div>
              ) : null}
              {inst ? (
                <>
                  <div>
                    <strong>{t('Безопасность', 'Safety')}</strong>
                    <ul>
                      {inst.safety.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <strong>{t('Альтернативы', 'Alternatives')}</strong>
                    <ul>
                      {inst.alternatives.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="av2-sub">
                    {t('Отдых:', 'Rest:')} {inst.rest}
                  </p>
                  <p className="av2-sub">
                    {t('Темп и акценты:', 'Tempo / emphasis:')} {inst.tempo}
                  </p>
                </>
              ) : why?.tempo ? (
                <p className="av2-sub">
                  {t('Темп:', 'Tempo:')} {why.tempo}
                </p>
              ) : null}
              {inst ? (
                <p className="av2-sub">
                  {t('Опора:', 'Basis:')} {evidenceLabel(inst.evidence, locale)}
                  {inst.source ? ` · ${t('источник:', 'source:')} ${inst.source}` : ''}
                </p>
              ) : null}
            </>
          ) : (
            <p>
              {t(
                'Выберите упражнение в плане, чтобы увидеть технику и подсказки.',
                'Select an exercise in the plan to see technique and cues.',
              )}
            </p>
          )}
        </div>
      ) : null}
      {tab === 'load' ? (
        <div className="av2-stack">
          {ex ? (
            <>
              <dl className="av2-kv">
                <dt>{t('Сеты × повторы', 'Sets × reps')}</dt>
                <dd>
                  {ex.sets} × {ex.repsRange?.[0]}–{ex.repsRange?.[1]}
                </dd>
                <dt>RIR</dt>
                <dd>{ex.rir}</dd>
                <dt>{t('Отдых', 'Rest')}</dt>
                <dd>
                  {ex.restSeconds ? t(`${ex.restSeconds} с`, `${ex.restSeconds} s`) : t('по умолчанию', 'default')}
                </dd>
                <dt>{t('Вес', 'Weight')}</dt>
                <dd>{armLoadText(ex, locale)}</dd>
              </dl>
              {exp?.how ? (
                <ul>{Object.entries(exp.how).map(([k, v]) => (v ? <li key={k}>{L(String(v))}</li> : null))}</ul>
              ) : null}
              <p className="av2-sub">
                {t(
                  'Оценка/ориентир: вес не является гарантированным 1ПМ; прогрессия по правилам плана.',
                  'Estimate/guide: the weight is not a guaranteed 1RM; progression follows the plan rules.',
                )}
              </p>
              {exp?.progression ? (
                <p>
                  <strong>{t('Прогрессия:', 'Progression:')}</strong> {L(exp.progression)}
                </p>
              ) : why?.progression ? (
                <p>
                  <strong>{t('Прогрессия:', 'Progression:')}</strong> {why.progression}
                </p>
              ) : null}
            </>
          ) : (
            <p>{t('Откройте упражнение для деталей нагрузки.', 'Open an exercise to see load details.')}</p>
          )}
        </div>
      ) : null}
      {tab === 'subs' ? (
        <div className="av2-stack">
          {exp?.substitutions?.length ? (
            <ul>
              {exp.substitutions.map((s: any, i: number) => (
                <li key={i}>
                  {L(String(s.when ?? ''))}: {(s.to || []).map((x: unknown) => L(String(x))).join(', ')}
                </li>
              ))}
            </ul>
          ) : (
            <p className="av2-sub">
              {t(
                'Альтернативы подбираются по оборудованию/травмам в каталоге; при боли — остановиться и обсудить с врачом/тренером.',
                'Alternatives are selected from the catalog by equipment/injuries; if there is pain, stop and discuss with a doctor/coach.',
              )}
            </p>
          )}
          {Array.isArray(exp?.risks) && exp.risks.length ? (
            <div>
              <strong>{t('Риски и безопасность', 'Risks & safety')}</strong>
              <ul>
                {exp.risks.map((r: string, i: number) => (
                  <li key={i}>{L(r)}</li>
                ))}
              </ul>
            </div>
          ) : (
            <ArmNotice tone="warn">
              {t(
                'Острая боль/онемение/травма — повод остановиться и обратиться к врачу. План не является медицинской рекомендацией.',
                'Sharp pain/numbness/injury is a reason to stop and see a doctor. The plan is not medical advice.',
              )}
            </ArmNotice>
          )}
          {qual ? <p className="av2-sub">{L(qual.rationale)}</p> : null}
        </div>
      ) : null}
      {tab === 'src' ? (
        <div className="av2-stack">
          {sources.length ? (
            <ul>
              {sources.map((s: any, i: number) => (
                <li key={i}>
                  {L(String(s.label || s.title || '')) || t('Источник', 'Source')}
                  {s.pmid ? ` · PMID ${s.pmid}` : ''}
                  {s.doi ? ` · DOI ${s.doi}` : ''}
                  {s.url ? ` · ${s.url}` : ''}
                  {s.checkedAt ? ` (${t('проверено', 'checked')} ${s.checkedAt})` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="av2-sub">
              {t(
                'Уровень доказательности: практика/эвристика проекта, если не указан PMID/DOI.',
                'Evidence level: practice/project heuristic unless a PMID/DOI is provided.',
              )}
            </p>
          )}
          {evidenceLevels.length ? (
            <p className="av2-sub">
              {t('Уровни доказательности:', 'Evidence levels:')}{' '}
              {locale === 'ru'
                ? evidenceLevels.join(', ')
                : evidenceLevels.map((ev) => evidenceLabel(ev, locale)).join(', ')}
            </p>
          ) : exp?.evidence ? (
            <p className="av2-sub">
              {t('Уровень:', 'Level:')} {locale === 'ru' ? String(exp.evidence) : evidenceLabel(exp.evidence, locale)}
            </p>
          ) : null}
          {inputRefs.length ? (
            <p className="av2-sub">
              {t('Учитывались входы:', 'Inputs considered:')} {inputRefs.join(', ')}
            </p>
          ) : null}
        </div>
      ) : null}
    </ArmSheet>
  );
}

export function ArmPlanViewerV2(props: {
  plan: ArmPlan;
  onBack?: () => void;
  onUpdatePlan?: (next: ArmPlan) => void;
  onToast?: (msg: string) => void;
  initialTab?: 'plan' | 'analysis' | 'edit' | 'notes' | 'export' | 'rules';
  /** Стартовая неделя (например, текущая неделя плана с главной). */
  initialWeek?: number;
  /** ARM-R22 флаг armRuntimeBridge: скрыть запуск недели в календарь/плеер. */
  runtimeEnabled?: boolean;
}) {
  const { plan } = props;
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const L = (s: string) => armLDeep(s, locale);
  const weeks = plan.weeks || [];
  const planProgress = useMemo(() => armPlanProgress(plan, localIsoDate()), [plan]);
  const planStats = useMemo(() => armPlanStats(plan), [plan]);
  const [week, setWeek] = useState<number>(() => {
    const initial = Number(props.initialWeek ?? planProgress.currentWeek ?? weeks[0]?.week);
    return Number.isFinite(initial) && initial > 0 ? initial : Number(weeks[0]?.week) || 1;
  });
  const [tab, setTab] = useState<'plan' | 'analysis' | 'edit' | 'export' | 'notes' | 'rules'>(
    props.initialTab || 'plan',
  );
  const [whyTarget, setWhyTarget] = useState<any>(null);
  const [exportKind, setExportKind] = useState<'md' | 'csv' | 'json'>('md');
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [variantMsg, setVariantMsg] = useState<string | null>(null);
  const [variantName, setVariantName] = useState('');
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [runtimeMsg, setRuntimeMsg] = useState<string | null>(null);
  const [closedMsg, setClosedMsg] = useState<string | null>(null);
  const [saveProgMsg, setSaveProgMsg] = useState<string | null>(null);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [propagateAll, setPropagateAll] = useState(false);
  const [undoStack, setUndoStack] = useState<ArmPlan[]>([]);
  const [redoStack, setRedoStack] = useState<ArmPlan[]>([]);
  const [confirmDelEx, setConfirmDelEx] = useState<string | null>(null);
  const [dragExKey, setDragExKey] = useState<string | null>(null);
  const [dragSessionIdx, setDragSessionIdx] = useState<number | null>(null);
  const [swapTarget, setSwapTarget] = useState<{
    mode: 'swap' | 'add';
    sIdx: number;
    eIdx?: number;
    muscle?: string;
    exerciseId?: string;
  } | null>(null);
  const [factRev, setFactRev] = useState(0);
  const [annotations, setAnnotations] = useState<ArmAnnotation[]>(() => {
    try {
      return loadArmAnnotations();
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const onFinished = () => setFactRev((r) => r + 1);
    window.addEventListener('he-workout-finished', onFinished);
    const onRestored = () => {
      try {
        setVariants(readArmVariantStore(typeof localStorage !== 'undefined' ? localStorage : null));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('he-arm-storage-restored', onRestored);
    window.addEventListener('he-arm-plan-saved', onRestored);
    return () => {
      window.removeEventListener('he-workout-finished', onFinished);
      window.removeEventListener('he-arm-storage-restored', onRestored);
      window.removeEventListener('he-arm-plan-saved', onRestored);
    };
  }, []);

  const commitPlanEdit = (next: ArmPlan) => {
    if (next === plan) return;
    setUndoStack((prev) => [...prev.slice(-24), clonePlan(plan)]);
    setRedoStack([]);
    props.onUpdatePlan?.(next);
  };
  const doUndo = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-24), clonePlan(plan)]);
    props.onUpdatePlan?.(prev);
  };
  const doRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s.slice(-24), clonePlan(plan)]);
    props.onUpdatePlan?.(next);
  };

  const [variants, setVariants] = useState<ArmPlanVariantV2[]>(() => {
    try {
      return readArmVariantStore(typeof localStorage !== 'undefined' ? localStorage : null);
    } catch {
      return [];
    }
  });

  const wk: ArmWeek | undefined = weeks.find((w) => Number(w.week) === Number(week)) || weeks[0];
  const weekMuscleMatrix = useMemo(() => {
    const out: Record<number, Record<string, number>> = {};
    for (const w of weeks) {
      const wn = Number(w.week) || 1;
      out[wn] = muscleSets(plan, wn);
    }
    return out;
  }, [plan, weeks]);
  const mSets = weekMuscleMatrix[Number(wk?.week) || 1] || {};
  const maxSets = useMemo(() => Math.max(1, ...weeks.map((w) => allWeekSets(plan, Number(w.week)))), [plan, weeks]);
  const planScore = useMemo(() => {
    try {
      return scoreArmPlan(plan);
    } catch {
      return null;
    }
  }, [plan]);
  const livePain = useMemo(() => {
    try {
      return armLivePainSummary(loadArmLivePain());
    } catch {
      return null;
    }
  }, [factRev]);
  const annotationLines = useMemo(() => {
    try {
      return armAnnotationLines(annotations);
    } catch {
      return [];
    }
  }, [annotations]);
  const mdText = useMemo(() => {
    try {
      const md = buildArmCoachReportMd(plan);
      const notesHeading = armPick(locale, 'Заметки и видео', 'Notes & video');
      return annotationLines.length
        ? `${md}\n## ${notesHeading}\n\n${annotationLines.map((l) => `- ${l}`).join('\n')}\n`
        : md;
    } catch (e: any) {
      return t(`Ошибка экспорта: ${String(e?.message || e)}`, `Export error: ${String(e?.message || e)}`);
    }
  }, [plan, annotationLines, locale]);
  const exportText = useMemo(() => {
    try {
      if (exportKind === 'json') return JSON.stringify({ version: 2, plan, annotations: annotationLines }, null, 2);
      if (exportKind === 'csv') return buildArmPlanCsv(plan);
      return mdText;
    } catch (e: any) {
      return t(`Ошибка экспорта: ${String(e?.message || e)}`, `Export error: ${String(e?.message || e)}`);
    }
  }, [plan, exportKind, mdText, annotationLines, locale]);
  const exportBlockReasons = useMemo(() => {
    try {
      return armPlanExportBlockReasons(plan);
    } catch {
      return [t('Не удалось проверить безопасность плана для экспорта.', 'Could not verify plan safety for export.')];
    }
  }, [plan, locale]);
  const exportBlocked = exportBlockReasons.length > 0;
  const closedLoop = useMemo(() => {
    try {
      const facts = loadHubDiarySessions() as any[];
      const checkins = loadArmCheckins();
      const lp = livePain as any;
      return evaluateArmClosedLoop({
        plan,
        facts,
        checkins,
        week1Iso: armPlanStartIso(plan) || '',
        todayIso: localIsoDate(),
        livePain: lp
          ? { maxElbow: Number(lp.maxElbow ?? lp.lastElbow), maxWrist: Number(lp.maxWrist ?? lp.lastWrist) }
          : null,
      });
    } catch {
      return null;
    }
  }, [plan, factRev, livePain]);

  const painFeedback = useMemo(() => {
    try {
      const lp = livePain as any;
      return evaluateArmPainClosedLoop(loadArmCheckins(), {
        livePain: lp
          ? { maxElbow: Number(lp.maxElbow ?? lp.lastElbow), maxWrist: Number(lp.maxWrist ?? lp.lastWrist) }
          : null,
      });
    } catch {
      return null;
    }
  }, [plan, factRev, livePain]);
  const painDecisionLatest = useMemo(() => {
    try {
      return latestArmPainDecision(loadArmPainDecisions(), planProgress.currentWeek || 1);
    } catch {
      return null;
    }
  }, [plan, factRev, planProgress.currentWeek]);
  const painPrompt = shouldPromptArmPainDecision(painFeedback, painDecisionLatest, planProgress.currentWeek || 1);

  const exportOutcome = async (kind: 'file' | 'csv' | 'json' | 'print' | 'ics' | 'xlsx' | 'copy') => {
    try {
      assertArmPlanExportable(plan);
      const today = localIsoDate();
      let out;
      if (kind === 'xlsx') {
        const { downloadArmXlsx } = await import('../../../engines/arm/arm-xlsx-export');
        const res = await downloadArmXlsx(plan);
        setExportMsg(
          res === 'xlsx'
            ? t('Экспорт: XLSX сохранён.', 'Export: XLSX saved.')
            : res === 'xls'
              ? t('Экспорт: XLS (HTML-фолбэк) сохранён.', 'Export: XLS (HTML fallback) saved.')
              : t('Ошибка экспорта: XLSX не удалось сохранить.', 'Export error: could not save XLSX.'),
        );
        return;
      }
      if (kind === 'csv') out = await saveCsvApk(`arm-plan-${weeks.length}w.csv`, buildArmPlanCsv(plan));
      else if (kind === 'json')
        out = await saveTextFileApk(
          `arm-plan-${weeks.length}w.json`,
          JSON.stringify({ version: 2, exportedAt: today, plan, annotations: annotationLines }, null, 2),
          'application/json;charset=utf-8',
        );
      else if (kind === 'ics')
        out = await saveTextFileApk(
          `arm-plan-${weeks.length}w.ics`,
          buildArmIcs(plan, armPlanStartIso(plan) || undefined, annotationLines),
          'text/calendar;charset=utf-8',
        );
      else if (kind === 'print') {
        let html = buildArmPrintHtml(plan);
        if (annotationLines.length) {
          const notesHtml = t('Заметки и видео:', 'Notes & video:');
          html = html.replace(
            '</body>',
            `<div style="font-size:11px;margin-top:12px"><b>${notesHtml}</b><br/>${annotationLines.map((l) => l.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)).join('<br/>')}</div></body>`,
          );
        }
        out = await printHtmlApk(html, `arm-plan-${weeks.length}w.html`, mdText);
      } else if (kind === 'copy') out = await copyOrShareText(exportText, t('ARM план', 'ARM plan'));
      else
        out = await saveTextFileApk(
          armCoachReportFileName(plan, today) || `arm-plan-${weeks.length}w.md`,
          mdText,
          'text/markdown;charset=utf-8',
        );
      const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
      setExportMsg(`${t('Экспорт:', 'Export:')} ${outcome}.`);
    } catch (e: any) {
      setExportMsg(t(`Ошибка экспорта: ${String(e?.message || e)}`, `Export error: ${String(e?.message || e)}`));
    }
  };

  const closedLoopSig = closedLoop ? armClosedLoopSignature(closedLoop) : '';
  const closedLoopApplied = !!closedLoopSig && (plan.generationMeta as any)?.closedLoopSig === closedLoopSig;

  const applyClosed = () => {
    if (!closedLoop || !closedLoop.actions.some((a) => a.applyable)) {
      setClosedMsg(
        t(
          'Нет применимых корректировок (нужен факт последней завершённой недели и следующая неделя плана).',
          'No applicable adjustments (the actuals of the last completed week and a next plan week are required).',
        ),
      );
      return;
    }
    if (closedLoopApplied) {
      setClosedMsg(
        t(
          'Эти корректировки уже применены к плану — повторно не применяются.',
          'These adjustments are already applied to the plan — they will not be applied again.',
        ),
      );
      return;
    }
    const next = applyArmClosedLoopDecision(plan, closedLoop);
    const changed = (next.generationMeta as any)?.closedLoopSig !== (plan.generationMeta as any)?.closedLoopSig;
    if (changed) props.onUpdatePlan?.(next);
    setClosedMsg(
      changed
        ? t(
            'Корректировки замкнутого цикла применены к следующей неделе.',
            'Closed-loop adjustments applied to the next week.',
          )
        : t(
            'Корректировки не изменили план (нет подходящих упражнений/уже применены).',
            'Adjustments did not change the plan (no suitable exercises / already applied).',
          ),
    );
    if (changed) props.onToast?.(t('Замкнутый цикл: корректировки применены.', 'Closed loop: adjustments applied.'));
  };

  const handleRuntime = () => {
    const res = writeArmRuntimeForWeek(plan, {
      week: Number(wk?.week) || 1,
      startDate: armPlanStartIso(plan) || localIsoDate(),
    });
    const msg = res.ok
      ? t(
          `Неделя ${wk?.week} передана в календарь/плеер (track: arm).`,
          `Week ${wk?.week} sent to the calendar/player (track: arm).`,
        )
      : res.error || t('Не удалось запустить неделю.', 'Could not start the week.');
    setRuntimeMsg(msg);
    props.onToast?.(msg);
  };

  const handleStartDay = (sIdx: number) => {
    const res = writeArmRuntimeForDay(plan, Number(wk?.week) || 1, sIdx, {
      startDate: armPlanStartIso(plan) || localIsoDate(),
    });
    const msg = res.ok
      ? t(
          `День ${sIdx + 1} (нед ${wk?.week}) передан в плеер тренировки.`,
          `Day ${sIdx + 1} (week ${wk?.week}) sent to the workout player.`,
        )
      : res.error || t('Не удалось запустить день.', 'Could not start the day.');
    setRuntimeMsg(msg);
    props.onToast?.(msg);
    if (res.ok) {
      try {
        window.dispatchEvent(new CustomEvent('he-workout-open', { detail: { track: 'arm', dayIdx: sIdx } }));
      } catch {
        /* ignore */
      }
    }
  };

  const handleSaveToPrograms = () => {
    const res = saveArmPlanToUserPrograms(plan);
    const msg = res.ok
      ? t('План сохранён в «Мои программы».', 'Plan saved to "My programs".')
      : res.error || t('Не удалось сохранить.', 'Could not save.');
    setSaveProgMsg(msg);
    props.onToast?.(msg);
  };

  const persistVariants = (next: ArmPlanVariantV2[]): boolean => {
    const saved = writeArmVariantStore(next, typeof localStorage !== 'undefined' ? localStorage : null);
    if (saved) setVariants(readArmVariantStore(typeof localStorage !== 'undefined' ? localStorage : null));
    return saved;
  };

  const saveVariant = () => {
    const item: ArmPlanVariantV2 = {
      id: `v-${Date.now()}-${variants.length}`,
      name: variantName.trim() || t(`Вариант · нед ${wk?.week || 1}`, `Variant · wk ${wk?.week || 1}`),
      sets: allWeekSets(plan, Number(wk?.week) || 1),
      week: Number(wk?.week) || 1,
      savedAtIso: localIsoDate(),
      plan: clonePlan(plan),
    };
    const next = [...variants, item].slice(-10);
    const saved = persistVariants(next);
    setVariantName('');
    setVariantMsg(
      saved
        ? t('Вариант сохранён (с план-снимком).', 'Variant saved (with plan snapshot).')
        : t(
            'Не удалось сохранить вариант: Storage переполнен/недоступен — вариант не добавлен.',
            'Could not save variant: storage is full/unavailable — the variant was not added.',
          ),
    );
    props.onToast?.(
      saved
        ? t('Вариант сохранён (с план-снимком).', 'Variant saved (with plan snapshot).')
        : t('Не удалось сохранить вариант (Storage).', 'Could not save variant (storage).'),
    );
  };

  const loadVariant = (v: ArmPlanVariantV2) => {
    if (!v.plan) return;
    const normalized = normalizeArmImportedPlan(v.plan);
    if (!normalized.ok || !normalized.plan) {
      const msg = t(
        `Вариант «${v.name}» не загружен: ${normalized.error || 'повреждённый план'}.`,
        `Variant "${v.name}" was not loaded: ${normalized.error || 'corrupted plan'}.`,
      );
      setVariantMsg(msg);
      props.onToast?.(msg);
      return;
    }
    const restored = clonePlan(v.plan);
    props.onUpdatePlan?.(restored);
    if (restored.weeks?.some((w) => Number(w.week) === Number(v.week))) setWeek(Number(v.week));
    props.onToast?.(t(`Вариант загружен: ${v.name}`, `Variant loaded: ${v.name}`));
  };

  const removeVariant = (id: string) => {
    const saved = persistVariants(variants.filter((v) => v.id !== id));
    setVariantMsg(
      saved
        ? t('Вариант удалён.', 'Variant deleted.')
        : t('Не удалось удалить вариант из Storage.', 'Could not delete variant from storage.'),
    );
    props.onToast?.(
      saved
        ? t('Вариант удалён.', 'Variant deleted.')
        : t('Не удалось удалить вариант из Storage.', 'Could not delete variant from storage.'),
    );
  };

  const runImport = () => {
    const res = parseArmPlanImportJson(importText);
    if (!res.ok) {
      const msg = t(
        `Ошибка импорта: ${res.error || 'некорректный JSON'}`,
        `Import error: ${res.error || 'invalid JSON'}`,
      );
      setImportMsg(msg);
      props.onToast?.(msg);
      return;
    }
    const warn = res.warnings.length
      ? locale === 'ru'
        ? ` (${res.warnings.join('; ')})`
        : armPick(
            locale,
            ` (предупреждений: ${res.warnings.length}; детали показаны в русской локали)`,
            ` (warnings: ${res.warnings.length}; details are shown in the Russian locale)`,
          )
      : '';
    if (res.kind === 'variant' && res.variant) {
      const v = res.variant;
      const merged = [...variants.filter((x) => x.id !== v.id), v];
      const saved = persistVariants(merged);
      const msg = saved
        ? t(`Вариант «${v.name}» импортирован${warn}.`, `Variant "${v.name}" imported${warn}.`)
        : t(
            `Вариант «${v.name}» разобран, но не сохранён в Storage${warn}.`,
            `Variant "${v.name}" parsed but not saved to storage${warn}.`,
          );
      setImportMsg(msg);
      props.onToast?.(msg);
      if (saved) setImportText('');
      return;
    }
    if (res.kind === 'plan' && res.plan) {
      props.onUpdatePlan?.(res.plan);
      const extraWarnings = [...res.warnings];
      if (res.annotations?.length) {
        try {
          const existing = loadArmAnnotations();
          const byId = new Map<string, ArmAnnotation>();
          for (const a of [...existing, ...res.annotations]) byId.set(a.id, a);
          const savedAnns = saveArmAnnotations(Array.from(byId.values()));
          if (savedAnns) {
            setAnnotations(savedAnns);
            setFactRev((r) => r + 1);
            extraWarnings.push(
              t(`заметок импортировано: ${res.annotations.length}`, `notes imported: ${res.annotations.length}`),
            );
          } else {
            extraWarnings.push(
              t(
                'заметки не сохранены: нужно согласие ARM на локальное хранение',
                'notes were not saved: ARM local-storage consent is required',
              ),
            );
          }
        } catch (e: any) {
          extraWarnings.push(
            t(
              `заметки не импортированы: ${String(e?.message || e)}`,
              `notes were not imported: ${String(e?.message || e)}`,
            ),
          );
        }
      }
      // RU: предупреждения движка (res.warnings) — как есть; EN/ES — только их количество
      // с пометкой про русскую локаль; локальные заметки (notes imported/…) — уже переведены.
      const engineWarnCount = res.warnings.length;
      const localNotes = extraWarnings.slice(engineWarnCount);
      const engineWarnText =
        engineWarnCount === 0
          ? ''
          : armPick(
              locale,
              `предупреждений: ${engineWarnCount} (детали показаны в русской локали)`,
              `warnings: ${engineWarnCount} (details are shown in the Russian locale)`,
            );
      const warnTextEn = [engineWarnText, ...localNotes].filter(Boolean).join('; ');
      const warnBlock =
        locale === 'ru'
          ? extraWarnings.length
            ? ` (${extraWarnings.join('; ')})`
            : ''
          : warnTextEn
            ? ` (${warnTextEn})`
            : '';
      const msg = t(
        `План импортирован: ${res.plan.weeks.length} нед, снимок пересчитан${warnBlock}.`,
        `Plan imported: ${res.plan.weeks.length} wk, snapshot recalculated${warnBlock}.`,
      );
      setImportMsg(msg);
      props.onToast?.(msg);
      setImportText('');
      return;
    }
    const msg = t(
      'Не удалось распознать JSON как план или вариант.',
      'Could not recognize the JSON as a plan or variant.',
    );
    setImportMsg(msg);
    props.onToast?.(msg);
  };

  return (
    <div data-arm="v2-plan-viewer">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">
            {t('План', 'Plan')} · {weeks.length} {t('нед', 'wk')} · {armL(armRu(ARM_DISC_RU, plan.discipline, ''))}
          </h2>
          <p className="av2-sub">
            {t('Цель:', 'Goal:')} {armL(armRu(ARM_GOAL_RU, plan.goal))} · {t('уровень:', 'level:')}{' '}
            {armL(armRu(ARM_LEVEL_RU, plan.level))} · {t('стиль:', 'style:')} {armL(armRu(ARM_TECH_RU, plan.technique))}
          </p>
        </div>
        <div className="av2-actions">
          {props.onBack ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onBack}>
              {t('← Назад', '← Back')}
            </button>
          ) : null}
          <button
            type="button"
            className="av2-btn"
            onClick={() => setWhyTarget({ scope: 'plan', title: t('Почему такой план', 'Why this plan') })}
          >
            {t('Почему такой план?', 'Why this plan?')}
          </button>
          <button type="button" className="av2-btn" onClick={handleSaveToPrograms}>
            {t('В Мои программы', 'Save to My Programs')}
          </button>
          {props.runtimeEnabled !== false ? (
            <button type="button" className="av2-btn av2-btn-primary" onClick={handleRuntime}>
              {t('Начать неделю', 'Start week')}
            </button>
          ) : null}
        </div>
      </div>
      {saveProgMsg ? <ArmNotice tone="ok">{saveProgMsg}</ArmNotice> : null}
      {runtimeMsg ? (
        <ArmNotice tone="ok">
          <div className="av2-row av2-row-between">
            <span>{runtimeMsg}</span>
            <button
              type="button"
              className="av2-btn"
              onClick={() =>
                window.dispatchEvent(new CustomEvent('he-workout-open', { detail: { track: 'arm', dayIdx: 0 } }))
              }
            >
              {t('Открыть плеер →', 'Open player →')}
            </button>
          </div>
        </ArmNotice>
      ) : null}
      {plan.validation && plan.validation.errors?.length ? (
        <ArmNotice tone="danger">
          {t('Проверка плана:', 'Plan check:')}{' '}
          {locale === 'ru'
            ? plan.validation.errors.join('; ')
            : armPick(
                locale,
                `ошибки: ${plan.validation.errors.length} (детали показаны в русской локали)`,
                `errors: ${plan.validation.errors.length} (details are shown in the Russian locale)`,
              )}
        </ArmNotice>
      ) : null}
      {(plan.validation as any)?.warnings?.length ? (
        <ArmNotice tone="warn">
          {locale !== 'ru' ? (
            <div>
              {armPick(
                locale,
                `Предупреждения: ${((plan.validation as any).warnings as string[]).length} (детали показаны в русской локали)`,
                `Warnings: ${((plan.validation as any).warnings as string[]).length} (details are shown in the Russian locale)`,
              )}
            </div>
          ) : (
            <>
              <div>{String(((plan.validation as any).warnings as string[])[0])}</div>
              {((plan.validation as any).warnings as string[]).length > 1 ? (
                <details>
                  <summary>
                    {t('Ещё предупреждений:', 'More warnings:')}{' '}
                    {((plan.validation as any).warnings as string[]).length - 1}
                  </summary>
                  <ul className="av2-list">
                    {((plan.validation as any).warnings as string[]).slice(1).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          )}
        </ArmNotice>
      ) : null}
      {Array.isArray((plan as any).safetyWarnings) && (plan as any).safetyWarnings.length ? (
        <ArmNotice tone="warn">
          {locale !== 'ru' ? (
            <div>
              {armPick(
                locale,
                `Замечания по безопасности: ${((plan as any).safetyWarnings as string[]).length} (детали показаны в русской локали)`,
                `Safety notes: ${((plan as any).safetyWarnings as string[]).length} (details are shown in the Russian locale)`,
              )}
            </div>
          ) : (
            <>
              <div>{String(((plan as any).safetyWarnings as string[])[0])}</div>
              {((plan as any).safetyWarnings as string[]).length > 1 ? (
                <details>
                  <summary>
                    {t('Ещё по безопасности:', 'More safety notes:')}{' '}
                    {((plan as any).safetyWarnings as string[]).length - 1}
                  </summary>
                  <ul className="av2-list">
                    {((plan as any).safetyWarnings as string[]).slice(1, 8).map((w, i) => (
                      <li key={i}>{String(w)}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          )}
        </ArmNotice>
      ) : null}
      {/* Верхний баннер: прогресс, сводка, качество, боль и замкнутый цикл */}
      <div className="av2-card av2-card-tight av2-plan-hud" data-arm="v2-plan-hud">
        <div className="av2-row av2-row-between">
          <div className="av2-row">
            <ArmBadge
              tone={planProgress.status === 'active' ? 'ok' : planProgress.status === 'completed' ? 'info' : 'muted'}
            >
              {planProgress.status === 'active'
                ? t(
                    `Идёт неделя ${planProgress.currentWeek} из ${planStats.weeks}${
                      planProgress.weekPhase ? ` · ${armL(armRu(ARM_PHASE_RU, planProgress.weekPhase))}` : ''
                    }`,
                    `Week ${planProgress.currentWeek} of ${planStats.weeks} in progress${
                      planProgress.weekPhase ? ` · ${armL(armRu(ARM_PHASE_RU, planProgress.weekPhase))}` : ''
                    }`,
                  )
                : planProgress.status === 'before' && planProgress.daysUntilStart != null
                  ? t(
                      `Старт ${formatArmIsoDateRu(planProgress.startIso)} · через ${planProgress.daysUntilStart} дн.`,
                      `Starts ${formatArmIsoDateRu(planProgress.startIso)} · in ${planProgress.daysUntilStart} d.`,
                    )
                  : planProgress.status === 'completed'
                    ? t('План завершён', 'Plan completed')
                    : t('Дата старта не задана', 'Start date not set')}
            </ArmBadge>
            {planProgress.startIso ? (
              <ArmBadge>
                {t('Старт:', 'Start:')} {formatArmIsoDateRu(planProgress.startIso)}
              </ArmBadge>
            ) : null}
            {planScore ? (
              <button
                type="button"
                className="av2-chip"
                aria-expanded={scoreOpen}
                onClick={() => setScoreOpen((o) => !o)}
              >
                {t('Качество плана:', 'Plan quality:')} <strong>{planScore.score}/100</strong> ·{' '}
                {armL(armRu(ARM_SCORE_BAND_RU, planScore.band))}
                {scoreOpen ? ' ▲' : ' ▼'}
              </button>
            ) : null}
            {livePain &&
            (Number((livePain as any).maxElbow ?? (livePain as any).lastElbow ?? 0) >= 4 ||
              Number((livePain as any).maxWrist ?? (livePain as any).lastWrist ?? 0) >= 4) ? (
              <ArmBadge tone="danger">
                {t('Боль в сессиях:', 'Session pain:')} {t('локоть', 'elbow')}{' '}
                {(livePain as any).maxElbow ?? (livePain as any).lastElbow ?? 0}/10 · {t('запястье', 'wrist')}{' '}
                {(livePain as any).maxWrist ?? (livePain as any).lastWrist ?? 0}/10
              </ArmBadge>
            ) : null}
          </div>
          {closedLoop && closedLoop.actions.some((a) => a.applyable) && !closedLoopApplied ? (
            <button type="button" className="av2-btn" onClick={() => setTab('analysis')}>
              {t('Корректировки следующей недели →', 'Next-week adjustments →')}
            </button>
          ) : null}
          {painFeedback?.required ? (
            <div
              className="av2-summary-card"
              data-arm="v2-pain-feedback"
              data-action={painFeedback.action}
              style={{ marginTop: 8 }}
            >
              <div className="av2-row av2-row-between">
                <strong>{armPick(locale, painFeedback.titleRu, painFeedback.titleEn)}</strong>
                <ArmBadge tone={painFeedback.severity === 'stop' ? 'danger' : 'warn'}>
                  {armPick(
                    locale,
                    painFeedback.severity === 'stop' ? 'стоп, к врачу' : 'нужно действие',
                    painFeedback.severity === 'stop' ? 'stop, see a doctor' : 'action needed',
                  )}
                </ArmBadge>
              </div>
              <p className="av2-sub">{armPick(locale, painFeedback.bodyRu, painFeedback.bodyEn)}</p>
              <ul className="av2-hint" style={{ margin: '4px 0 0 16px' }}>
                {armPick(locale, painFeedback.whyLinesRu, painFeedback.whyLinesEn)
                  .slice(0, 3)
                  .map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
              </ul>
              <details className="av2-hint">
                <summary>{armPick(locale, 'Источники', 'Sources')}</summary>
                <ul style={{ margin: '4px 0 0 16px' }}>
                  {painFeedback.sources.map((s, i) => (
                    <li key={i}>{armLDeep(s, locale)}</li>
                  ))}
                </ul>
              </details>
              {painDecisionLatest ? (
                <div className="av2-hint" data-arm="v2-pain-decision-saved">
                  {armPick(locale, 'Сохранённое решение: ', 'Saved decision: ')}
                  {painFeedback.severity === 'stop' && painDecisionLatest.action === 'decline'
                    ? armPick(locale, 'Понятно, к врачу', 'Understood, see a doctor')
                    : armPick(
                        locale,
                        armPainDecisionLabel(painDecisionLatest.action, 'ru'),
                        armPainDecisionLabel(painDecisionLatest.action, 'en'),
                      )}
                  {painPrompt
                    ? armPick(locale, ' (изменить — в недельном чек-ине).', ' (change in the weekly check-in).')
                    : '.'}
                </div>
              ) : null}
              {painPrompt ? (
                <div className="av2-hint">
                  {armPick(
                    locale,
                    'Примите или отклоните в карточке недельного чек-ина (Про → Данные) — выбор сохраняется.',
                    'Accept or decline in the weekly check-in card (Pro → Data) — the choice is saved.',
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="av2-stat-grid av2-stat-grid-4" data-arm="v2-plan-stats">
          <div className="av2-stat">
            <div className="av2-stat-val">{planStats.totalSessions}</div>
            <div className="av2-cap">
              {t('сессий', 'sessions')} · {planStats.weeks} {t('нед', 'wk')}
            </div>
          </div>
          <div className="av2-stat">
            <div className="av2-stat-val">{planStats.totalSets}</div>
            <div className="av2-cap">{t('сетов всего', 'sets total')}</div>
          </div>
          <div className="av2-stat">
            <div className="av2-stat-val">
              {planStats.peakWeek != null
                ? t(`Н${planStats.peakWeek} · ${planStats.peakSets}`, `W${planStats.peakWeek} · ${planStats.peakSets}`)
                : '—'}
            </div>
            <div className="av2-cap">{t('пик объёма', 'volume peak')}</div>
          </div>
          <div className="av2-stat">
            <div className="av2-stat-val">
              {planStats.avgSessionMinutes != null
                ? t(`${planStats.avgSessionMinutes} мин`, `${planStats.avgSessionMinutes} min`)
                : '—'}
            </div>
            <div className="av2-cap">{t('средняя сессия', 'average session')}</div>
          </div>
        </div>
        {scoreOpen && planScore ? (
          <div className="av2-grid2" style={{ marginTop: 8 }}>
            {Object.entries(planScore.subscores || {}).map(([k, sub]) => (
              <div key={k} className="av2-row av2-row-between" style={{ fontSize: 12 }}>
                <span>{planScoreLabel(k, locale)}</span>
                <span>
                  <strong>
                    {sub.score}/{sub.max}
                  </strong>
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <div className="av2-tabs av2-scroll-row" role="tablist" aria-label={t('Разделы плана', 'Plan sections')}>
        {(
          [
            ['plan', t('План', 'Plan')],
            ['analysis', t('Объём и графики', 'Volume & charts')],
            ['edit', t('Правка', 'Edit')],
            ['notes', t('Заметки и видео', 'Notes & video')],
            ['rules', t('Старт и разминка', 'Start & warm-up')],
            ['export', t('Экспорт', 'Export')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className="av2-tab"
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="av2-weeks av2-scroll-row"
        role="group"
        aria-label={t('Недели плана', 'Plan weeks')}
        style={{ marginBottom: 12 }}
      >
        {weeks.map((w) => (
          <button
            key={w.week}
            type="button"
            className="av2-week-btn"
            aria-pressed={Number(w.week) === Number(wk?.week)}
            onClick={() => setWeek(Number(w.week))}
          >
            <span>{t(`Н${w.week}`, `W${w.week}`)}</span>
            <span>
              {allWeekSets(plan, Number(w.week))} {t('сет.', 'sets')}
            </span>
            <span>
              {w.deload || w.phase === 'deload'
                ? t('делод', 'deload')
                : w.phase === 'peaking'
                  ? t('пик', 'peak')
                  : armL(armRu(ARM_PHASE_RU, w.phase))}
            </span>
          </button>
        ))}
      </div>

      {tab === 'plan' && wk ? (
        <div>
          <div className="av2-card av2-card-tight">
            <div className="av2-row av2-row-between">
              <div>
                <strong>
                  {t('Неделя', 'Week')} {wk.week}
                </strong>{' '}
                · {armL(armRu(ARM_PHASE_RU, wk.phase))} · {allWeekSets(plan, Number(wk.week))} {t('сетов', 'sets')}
                {wk.deload ? ` · ${t('разгрузочная', 'deload week')}` : ''}
              </div>
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() =>
                  setWhyTarget({
                    scope: 'week',
                    week: Number(wk.week),
                    title: t(`Почему неделя ${wk.week}`, `Why week ${wk.week}`),
                  })
                }
              >
                {t('Почему эта неделя?', 'Why this week?')}
              </button>
            </div>
            {wk.note ? <p className="av2-sub">{L(wk.note)}</p> : null}
          </div>
          <div className="av2-card av2-card-tight av2-calendar" data-arm="v2-week-calendar">
            <div className="av2-row av2-row-between" style={{ marginBottom: 8 }}>
              <strong>
                {t('Календарь недели · перетащите сессию на день', 'Week calendar · drag a session to a day')}
              </strong>
              <span className="av2-hint">
                {t('или кнопками ◀ ▶ (клавиатура/телефон)', 'or use ◀ ▶ buttons (keyboard/phone)')}
              </span>
            </div>
            <div className="av2-cal-grid">
              {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                const daySessions = (wk.sessions || [])
                  .map((sess, sIdx) => ({ sess, sIdx, d: Math.min(7, Math.max(1, Number(sess.day) || sIdx + 1)) }))
                  .filter((x) => x.d === day);
                return (
                  <div
                    key={day}
                    className="av2-cal-day"
                    data-arm="v2-cal-day"
                    data-day={day}
                    onDragOver={(e) => {
                      e.preventDefault();
                      try {
                        e.dataTransfer.dropEffect = 'move';
                      } catch {
                        /* ignore */
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      let raw: any = dragSessionIdx;
                      if (raw == null) {
                        try {
                          raw = Number(e.dataTransfer?.getData('text/plain'));
                        } catch {
                          raw = null;
                        }
                      }
                      const idx = Number(raw);
                      setDragSessionIdx(null);
                      if (Number.isFinite(idx) && idx >= 0 && idx < (wk.sessions || []).length) {
                        commitPlanEdit(moveSessionToDay(plan, Number(wk.week), idx, day));
                      }
                    }}
                  >
                    <div className="av2-cal-day-title">{t(`Д${day}`, `D${day}`)}</div>
                    {daySessions.length ? (
                      daySessions.map(({ sess, sIdx }) => (
                        <div
                          key={sIdx}
                          className="av2-cal-session"
                          draggable
                          data-arm="v2-cal-session"
                          onDragStart={(e) => {
                            setDragSessionIdx(sIdx);
                            try {
                              e.dataTransfer?.setData('text/plain', String(sIdx));
                              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                            } catch {
                              /* ignore */
                            }
                          }}
                          onDragEnd={() => setDragSessionIdx(null)}
                        >
                          <span>{armL(armSessionLabelRu(sess.sessionTag))}</span>
                          <span className="av2-row" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="av2-btn av2-btn-ghost av2-cal-btn"
                              disabled={day <= 1}
                              aria-label={t(
                                `Сессия ${sIdx + 1}: на день раньше`,
                                `Session ${sIdx + 1}: one day earlier`,
                              )}
                              onClick={() => commitPlanEdit(moveSessionToDay(plan, Number(wk.week), sIdx, day - 1))}
                            >
                              ◀
                            </button>
                            <button
                              type="button"
                              className="av2-btn av2-btn-ghost av2-cal-btn"
                              disabled={day >= 7}
                              aria-label={t(`Сессия ${sIdx + 1}: на день позже`, `Session ${sIdx + 1}: one day later`)}
                              onClick={() => commitPlanEdit(moveSessionToDay(plan, Number(wk.week), sIdx, day + 1))}
                            >
                              ▶
                            </button>
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="av2-hint">{t('свободно', 'free')}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          {(wk.sessions || []).map((sess, sIdx) => {
            const sessLabel = armL(armSessionLabelRu(sess.sessionTag));
            const sessChar = armL(armCharacterRu(sess.character));
            const showChar = !!sessChar && !sessLabel.toLowerCase().includes(sessChar.toLowerCase());
            return (
              <div key={sIdx} className="av2-session">
                <div className="av2-row av2-row-between">
                  <div>
                    <strong>{sessLabel}</strong>{' '}
                    <span className="av2-sub">
                      {showChar ? `· ${sessChar} ` : ''}
                      {sess.durationMin ? `· ~${Math.round(sess.durationMin)} ${t('мин', 'min')}` : ''}
                    </span>
                  </div>
                  <div className="av2-row">
                    {props.runtimeEnabled !== false ? (
                      <button
                        type="button"
                        className="av2-btn"
                        onClick={() => handleStartDay(sIdx)}
                        aria-label={t(`Начать день ${sIdx + 1}`, `Start day ${sIdx + 1}`)}
                      >
                        ▶ {t('Начать день', 'Start day')} {sIdx + 1}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="av2-btn av2-btn-ghost"
                      onClick={() =>
                        setWhyTarget({
                          scope: 'session',
                          week: Number(wk.week),
                          sessionIdx: sIdx,
                          sessionRefs: (sess as any).explanationRefs,
                          title: t('Почему эта сессия', 'Why this session'),
                        })
                      }
                    >
                      {t('Почему?', 'Why?')}
                    </button>
                  </div>
                </div>
                {sess.note ? <p className="av2-sub">{L(sess.note)}</p> : null}
                {(sess.exercises || []).map((ex, eIdx) => (
                  <div key={`${ex.exerciseId || ex.name}-${eIdx}`} className="av2-ex">
                    <div className="av2-ex-head">
                      <span className="av2-ex-name">{armLocalize(locale, ex.name)}</span>
                      <div className="av2-row">
                        <button
                          type="button"
                          className="av2-btn av2-btn-ghost"
                          aria-label={t(
                            `Заменить: ${armLocalize(locale, ex.name)}`,
                            `Swap: ${armLocalize(locale, ex.name)}`,
                          )}
                          onClick={() =>
                            setSwapTarget({
                              mode: 'swap',
                              sIdx,
                              eIdx,
                              muscle: String(ex.muscle || ''),
                              exerciseId: ex.exerciseId,
                            })
                          }
                        >
                          ⇄
                        </button>
                        <button
                          type="button"
                          className="av2-why-btn"
                          aria-label={t(
                            `Почему это упражнение: ${armLocalize(locale, ex.name)}`,
                            `Why this exercise: ${armLocalize(locale, ex.name)}`,
                          )}
                          onClick={() =>
                            setWhyTarget({
                              scope: 'exercise',
                              week: Number(wk.week),
                              sessionIdx: sIdx,
                              ex,
                              title: t(
                                `Почему: ${armLocalize(locale, ex.name)}`,
                                `Why: ${armLocalize(locale, ex.name)}`,
                              ),
                            })
                          }
                        >
                          ?
                        </button>
                      </div>
                    </div>
                    <div className="av2-ex-meta">
                      <span>
                        {ex.sets}×{ex.repsRange?.[0]}–{ex.repsRange?.[1]}
                      </span>
                      <span>RIR {ex.rir}</span>
                      <span>{armLoadText(ex, locale)}</span>
                      {ex.restSeconds ? (
                        <span>
                          {t('отдых', 'rest')} {ex.restSeconds} {t('с', 's')}
                        </span>
                      ) : null}
                      <span>{muscleLabel(ex.muscle, locale)}</span>
                      {ex.role === 'primary' ? <ArmBadge tone="info">{t('основное', 'primary')}</ArmBadge> : null}
                      {ex.role && ex.role !== 'primary' ? (
                        <ArmBadge>{armL(armRu(ARM_ROLE_RU, ex.role))}</ArmBadge>
                      ) : null}
                      {ex.isTable ? <ArmBadge>{t('стол', 'table')}</ArmBadge> : null}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}

      {tab === 'analysis' ? (
        <div className="av2-stack">
          <div className="av2-card">
            <h3 className="av2-card-title">{t('Объём по неделям', 'Volume by week')}</h3>
            <div
              role="img"
              aria-label={t('Столбчатая диаграмма общего числа сетов по неделям', 'Bar chart of total sets per week')}
            >
              <div className="av2-stack">
                {weeks.map((w) => (
                  <div key={w.week} className="av2-row">
                    <span style={{ width: 44, flex: 'none' }}>{t(`Н${w.week}`, `W${w.week}`)}</span>
                    <div className="av2-bar-track" style={{ flex: 1 }}>
                      <div
                        className="av2-bar-fill"
                        style={{ width: `${Math.round((allWeekSets(plan, Number(w.week)) / maxSets) * 100)}%` }}
                      />
                    </div>
                    <span style={{ width: 48, textAlign: 'right' }}>{allWeekSets(plan, Number(w.week))}</span>
                  </div>
                ))}
              </div>
            </div>
            <table className="av2-sr-only">
              <caption>{t('Сеты по неделям', 'Sets by week')}</caption>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.week}>
                    <th>
                      {t('Неделя', 'Week')} {w.week}
                    </th>
                    <td>
                      {allWeekSets(plan, Number(w.week))} {t('сетов', 'sets')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="av2-card">
            <h3 className="av2-card-title">
              {t('Мышцы', 'Muscles')} · {t('неделя', 'week')} {wk?.week}
            </h3>
            <div className="av2-stack">
              {ARM_MUSCLES.map((m) => {
                const vt: any = (plan.volumeTargets as any)?.[m] || {};
                const sets = mSets[m] || 0;
                const mrv = Number(vt.mrv) || 0;
                const pct = mrv > 0 ? Math.min(100, Math.round((sets / mrv) * 100)) : 0;
                return (
                  <div key={m} className="av2-row">
                    <span style={{ flex: '0 0 150px', minWidth: 0, overflowWrap: 'anywhere' }}>
                      {muscleLabel(m, locale)}
                    </span>
                    <div className="av2-bar-track" style={{ flex: 1 }}>
                      <div className="av2-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span style={{ width: 76, textAlign: 'right', flex: 'none' }}>
                      {sets}/{mrv || '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="av2-card">
            <h3 className="av2-card-title">
              {t('Heatmap v2 (таблица · доступно с клавиатуры)', 'Heatmap v2 (table · keyboard accessible)')}
            </h3>
            <div style={{ marginBottom: 12, overflowX: 'auto' }}>
              <ArmHeatmap plan={plan} onToast={props.onToast} />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="av2-cap" style={{ borderCollapse: 'collapse', minWidth: 420 }}>
                <caption className="av2-cap">{t('Сеты по мышцам и неделям', 'Sets by muscle and week')}</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ textAlign: 'left', padding: 6 }}>
                      {t('Мышца', 'Muscle')}
                    </th>
                    {weeks.map((w) => (
                      <th key={w.week} scope="col" style={{ padding: 6 }}>
                        {t(`Н${w.week}`, `W${w.week}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ARM_MUSCLES.map((m) => (
                    <tr key={m}>
                      <th scope="row" style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600 }}>
                        {muscleLabel(m, locale)}
                      </th>
                      {weeks.map((w) => {
                        const sets = weekMuscleMatrix[Number(w.week) || 1]?.[m] || 0;
                        const vt: any = (plan.volumeTargets as any)?.[m] || {};
                        const mev = Number(vt.mev) || 0;
                        const mrv = Number(vt.mrv) || 0;
                        const bg =
                          sets === 0
                            ? 'transparent'
                            : sets < mev
                              ? 'rgba(245,158,11,0.18)'
                              : sets > mrv
                                ? 'rgba(239,68,68,0.2)'
                                : 'rgba(34,197,94,0.18)';
                        return (
                          <td
                            key={w.week}
                            style={{ padding: '8px 6px', textAlign: 'center', background: bg, minWidth: 40 }}
                          >
                            {sets || '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="av2-card" data-arm="v3-closed-loop">
            <h3 className="av2-card-title">
              {t('Замкнутый цикл: план → факт → следующая неделя', 'Closed loop: plan → actuals → next week')}
            </h3>
            <p className="av2-sub">
              {t(
                'Оценка факта дневника/чек-инов против плана. Корректировки ограничены (не более 3) и применяются только по кнопке; при боли/низкой энергии — рекомендация без авто-изменения (эвристика/практика).',
                'Evaluation of diary/check-in actuals against the plan. Adjustments are limited (at most 3) and applied only via the button; with pain/low energy — a recommendation without auto-changes (heuristic/practice).',
              )}
            </p>
            {closedLoop ? (
              <>
                <ul className="av2-sub">
                  {closedLoop.summary.map((l, i) => (
                    <li key={i}>{L(l)}</li>
                  ))}
                </ul>
                {closedMsg ? <ArmNotice>{closedMsg}</ArmNotice> : null}
                <button
                  type="button"
                  className="av2-btn av2-btn-primary"
                  onClick={applyClosed}
                  disabled={!closedLoop.actions.some((a) => a.applyable) || closedLoopApplied}
                >
                  {closedLoopApplied
                    ? t('Корректировки уже применены', 'Adjustments already applied')
                    : t('Применить корректировки следующей недели', 'Apply next-week adjustments')}
                </button>
              </>
            ) : (
              <p className="av2-sub">{t('Нет данных для оценки.', 'No data to evaluate.')}</p>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'edit' ? (
        <div className="av2-stack">
          <div className="av2-card av2-card-tight">
            <div className="av2-row av2-row-between">
              <div className="av2-row">
                <button type="button" className="av2-btn" disabled={!undoStack.length} onClick={doUndo}>
                  ↩ {t('Отменить', 'Undo')} ({undoStack.length})
                </button>
                <button type="button" className="av2-btn" disabled={!redoStack.length} onClick={doRedo}>
                  ↪ {t('Повторить', 'Redo')} ({redoStack.length})
                </button>
              </div>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={propagateAll}
                onClick={() => setPropagateAll((v) => !v)}
              >
                {t('На все недели:', 'All weeks:')} {propagateAll ? t('да', 'yes') : t('нет', 'no')}
              </button>
            </div>
            <div className="av2-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              {ARM_MUSCLES.filter((m) => (mSets[m] || 0) > 0).map((m) => {
                const sets = mSets[m] || 0;
                const mrv = Number((plan.volumeTargets as any)?.[m]?.mrv) || 0;
                const tone = mrv > 0 && sets > mrv ? 'danger' : 'info';
                return (
                  <ArmBadge key={m} tone={tone}>
                    {muscleLabel(m, locale)}: {sets}
                    {mrv > 0 ? `/${mrv}` : ''}
                  </ArmBadge>
                );
              })}
            </div>
          </div>
          {(wk?.sessions || []).map((sess, sIdx) => (
            <div key={sIdx} className="av2-session">
              <div className="av2-row av2-row-between" style={{ marginBottom: 6 }}>
                <strong>{armL(armSessionLabelRu(sess.sessionTag))}</strong>
                <button type="button" className="av2-btn" onClick={() => setSwapTarget({ mode: 'add', sIdx })}>
                  + {t('Добавить упражнение', 'Add exercise')}
                </button>
              </div>
              {(sess.exercises || []).map((ex, eIdx) => {
                const delKey = `${wk!.week}-${sIdx}-${eIdx}`;
                const dragKey = `${sIdx}:${eIdx}`;
                const ws0 = ex.workSets?.[0];
                const exNm = armLocalize(locale, ex.name);
                return (
                  <div
                    key={`${ex.exerciseId || ex.name}-${eIdx}`}
                    className={`av2-stack av2-edit-ex${dragExKey === dragKey ? ' av2-drag-active' : ''}`}
                    data-arm="v2-edit-exercise"
                    draggable
                    title={t(
                      'Перетащите упражнение для перестановки; доступны кнопки ↑/↓',
                      'Drag the exercise to reorder; ↑/↓ buttons are also available',
                    )}
                    onDragStart={(e) => {
                      setDragExKey(dragKey);
                      try {
                        e.dataTransfer?.setData('application/x-arm-ex', dragKey);
                        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                      } catch {
                        /* ignore */
                      }
                    }}
                    onDragEnd={() => setDragExKey(null)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      try {
                        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                      } catch {
                        /* ignore */
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      let raw: string | null = dragExKey;
                      if (!raw) {
                        try {
                          raw = e.dataTransfer?.getData('application/x-arm-ex') || null;
                        } catch {
                          raw = null;
                        }
                      }
                      setDragExKey(null);
                      const m = /^(\d+):(\d+)$/.exec(String(raw || ''));
                      if (!m) return;
                      const fromS = Number(m[1]);
                      const fromE = Number(m[2]);
                      if (fromS === sIdx && fromE === eIdx) return;
                      commitPlanEdit(moveExerciseTo(plan, Number(wk!.week), fromS, fromE, sIdx, eIdx));
                    }}
                    style={{ padding: '10px 0', borderTop: '1px solid var(--av2-line)', gap: 8 }}
                  >
                    <div className="av2-row av2-row-between">
                      <span className="av2-ex-name">{exNm}</span>
                      <div className="av2-row">
                        <button
                          type="button"
                          className="av2-btn av2-btn-ghost"
                          disabled={eIdx === 0}
                          aria-label={t(`Выше: ${exNm}`, `Move up: ${exNm}`)}
                          onClick={() => commitPlanEdit(reorderExercise(plan, Number(wk!.week), sIdx, eIdx, -1))}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="av2-btn av2-btn-ghost"
                          disabled={eIdx >= (sess.exercises?.length || 1) - 1}
                          aria-label={t(`Ниже: ${exNm}`, `Move down: ${exNm}`)}
                          onClick={() => commitPlanEdit(reorderExercise(plan, Number(wk!.week), sIdx, eIdx, 1))}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="av2-btn"
                          aria-label={t(`Заменить: ${exNm}`, `Swap: ${exNm}`)}
                          onClick={() =>
                            setSwapTarget({
                              mode: 'swap',
                              sIdx,
                              eIdx,
                              muscle: String(ex.muscle || ''),
                              exerciseId: ex.exerciseId,
                            })
                          }
                        >
                          ⇄
                        </button>
                        {confirmDelEx === delKey ? (
                          <button
                            type="button"
                            className="av2-btn av2-btn-primary"
                            onClick={() => {
                              commitPlanEdit(removeExercise(plan, Number(wk!.week), sIdx, eIdx));
                              setConfirmDelEx(null);
                            }}
                          >
                            {t('Подтвердить удаление', 'Confirm delete')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="av2-btn av2-btn-ghost"
                            disabled={(sess.exercises?.length || 0) <= 1}
                            aria-label={t(`Удалить: ${exNm}`, `Delete: ${exNm}`)}
                            onClick={() => setConfirmDelEx(delKey)}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="av2-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <button
                        type="button"
                        className="av2-btn"
                        onClick={() =>
                          commitPlanEdit(adjustExerciseSets(plan, Number(wk!.week), sIdx, eIdx, -1, propagateAll))
                        }
                        aria-label={t(`Уменьшить сеты: ${exNm}`, `Decrease sets: ${exNm}`)}
                      >
                        −
                      </button>
                      <span>
                        {ex.sets} {t('сет.', 'sets')}
                      </span>
                      <button
                        type="button"
                        className="av2-btn"
                        onClick={() =>
                          commitPlanEdit(adjustExerciseSets(plan, Number(wk!.week), sIdx, eIdx, +1, propagateAll))
                        }
                        aria-label={t(`Увеличить сеты: ${exNm}`, `Increase sets: ${exNm}`)}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={t(`Вес -2.5: ${exNm}`, `Weight -2.5: ${exNm}`)}
                        onClick={() =>
                          commitPlanEdit(
                            applyExercisePatch(plan, Number(wk!.week), sIdx, eIdx, propagateAll, (item) => {
                              item.workSets = (item.workSets || []).map((s) => ({
                                ...s,
                                weight: Math.max(0, Math.round(((Number(s.weight) || 0) - 2.5) * 2) / 2),
                              }));
                            }),
                          )
                        }
                      >
                        −2.5 {t('кг', 'kg')}
                      </button>
                      <span>{ws0?.weight ? `${ws0.weight} ${t('кг', 'kg')}` : `0 ${t('кг', 'kg')}`}</span>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={t(`Вес +2.5: ${exNm}`, `Weight +2.5: ${exNm}`)}
                        onClick={() =>
                          commitPlanEdit(
                            applyExercisePatch(plan, Number(wk!.week), sIdx, eIdx, propagateAll, (item) => {
                              item.workSets = (item.workSets || []).map((s) => ({
                                ...s,
                                weight: Math.round(((Number(s.weight) || 0) + 2.5) * 2) / 2,
                              }));
                            }),
                          )
                        }
                      >
                        +2.5 {t('кг', 'kg')}
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={t(`Повторы: ${exNm}`, `Reps: ${exNm}`)}
                        onClick={() =>
                          commitPlanEdit(
                            applyExercisePatch(plan, Number(wk!.week), sIdx, eIdx, propagateAll, (item) => {
                              const curLo = item.repsRange?.[0] || 8;
                              const nextLo = curLo >= 15 ? 5 : curLo + 1;
                              item.repsRange = [nextLo, nextLo + 3];
                              item.workSets = (item.workSets || []).map((s) => ({ ...s, reps: nextLo }));
                            }),
                          )
                        }
                      >
                        {ex.repsRange?.[0] || 8}–{ex.repsRange?.[1] || 12} {t('повт', 'reps')}
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={t(`RIR: ${exNm}`, `RIR: ${exNm}`)}
                        onClick={() =>
                          commitPlanEdit(
                            applyExercisePatch(plan, Number(wk!.week), sIdx, eIdx, propagateAll, (item) => {
                              const nextRir = ((Number(item.rir) || 0) + 1) % 5;
                              item.rir = nextRir;
                              item.workSets = (item.workSets || []).map((s) => ({ ...s, rir: nextRir }));
                            }),
                          )
                        }
                      >
                        RIR {ex.rir ?? 2}
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={t(`Отдых: ${exNm}`, `Rest: ${exNm}`)}
                        onClick={() =>
                          commitPlanEdit(
                            applyExercisePatch(plan, Number(wk!.week), sIdx, eIdx, propagateAll, (item) => {
                              const curRest = Number(item.restSeconds) || 90;
                              const nextRest = curRest >= 180 ? 60 : curRest + 30;
                              item.restSeconds = nextRest;
                              item.workSets = (item.workSets || []).map((s) => ({ ...s, restSeconds: nextRest }));
                            }),
                          )
                        }
                      >
                        {ex.restSeconds || 90} {t('с', 's')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          <div className="av2-card av2-card-tight">
            <div className="av2-row av2-row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <strong>{t('Варианты', 'Variants')}</strong>
              <div className="av2-row">
                <input
                  className="av2-input"
                  value={variantName}
                  onChange={(e) => setVariantName(e.target.value)}
                  placeholder={t('Название варианта', 'Variant name')}
                  aria-label={t('Название варианта', 'Variant name')}
                  style={{ minWidth: 160 }}
                />
                <button type="button" className="av2-btn" onClick={saveVariant}>
                  {t('Сохранить вариант', 'Save variant')}
                </button>
              </div>
            </div>
            {variantMsg ? (
              <ArmNotice tone={/Не удалось|Could not/i.test(variantMsg) ? 'warn' : 'ok'}>{variantMsg}</ArmNotice>
            ) : null}
            {variants.length ? (
              <ul>
                {variants
                  .slice()
                  .reverse()
                  .map((v) => (
                    <li key={v.id} data-arm="v2-variant">
                      <div className="av2-row av2-row-between">
                        <span>
                          {v.name}: {v.sets} {t('сетов', 'sets')} ({t('нед', 'wk')} {v.week}) ·{' '}
                          {t('разница с текущей:', 'diff vs current:')}{' '}
                          {v.sets - allWeekSets(plan, Number(wk?.week) || 1) >= 0 ? '+' : ''}
                          {v.sets - allWeekSets(plan, Number(wk?.week) || 1)}
                          {v.savedAtIso ? ` · ${v.savedAtIso}` : ''}
                        </span>
                        <span className="av2-row">
                          {v.plan ? (
                            <button
                              type="button"
                              className="av2-btn"
                              onClick={() => loadVariant(v)}
                              aria-label={t(`Загрузить вариант: ${v.name}`, `Load variant: ${v.name}`)}
                            >
                              {t('Загрузить', 'Load')}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="av2-btn av2-btn-ghost"
                            onClick={() => removeVariant(v.id)}
                            aria-label={t(`Удалить вариант: ${v.name}`, `Delete variant: ${v.name}`)}
                          >
                            {t('Удалить', 'Delete')}
                          </button>
                        </span>
                      </div>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="av2-sub">{t('Вариантов пока нет.', 'No variants yet.')}</p>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'notes' ? (
        <div className="av2-stack" data-arm="v3-plan-notes">
          <ArmAnnotationsPanel
            plan={plan}
            lines={annotationLines}
            defaultOpen={true}
            onChanged={() => {
              try {
                setAnnotations(loadArmAnnotations());
              } catch {
                setAnnotations([]);
              }
            }}
          />
          <div className="av2-card">
            <h3 className="av2-card-title">
              {t('Видео‑трек (локально, без загрузки в облако)', 'Video track (local, no cloud upload)')}
            </h3>
            <p className="av2-sub">
              {t(
                'Покадровый разбор видео по движению (canvas, офлайн): циклы и траектория — ориентир, не диагноз. Файл не покидает устройство.',
                'Frame-by-frame movement analysis of video (canvas, offline): cycles and trajectory are guidance, not a diagnosis. The file never leaves the device.',
              )}
            </p>
            <VideoHubLinkCard
              sport="arm"
              title={t('📹 Видео-трек → Видео-хаб PRO', '📹 Video track → Video hub PRO')}
              returnTab="arm_diagnostics_hub"
              returnLabel={t('Арм-план', 'Arm plan')}
            />
          </div>
        </div>
      ) : null}

      {tab === 'rules' ? (
        <div className="av2-stack" data-arm="v2-rules-tab">
          <Suspense
            fallback={
              <ArmNotice tone="info">
                {t('Загрузка правил, разминки и протокола старта…', 'Loading rules, warm-up and start protocol…')}
              </ArmNotice>
            }
          >
            <LazyArmRulebookPanel
              discipline={String(plan.discipline || 'armwrestling')}
              weightKg={Number((plan.inputSnapshot as any)?.bodyWeightKg) || undefined}
              ageYears={Number((plan.inputSnapshot as any)?.ageYears) || undefined}
              sex={(plan.inputSnapshot as any)?.sex}
            />
          </Suspense>
        </div>
      ) : null}

      {tab === 'export' ? (
        <div className="av2-stack">
          {exportBlocked ? (
            <ArmNotice tone="danger">
              {t('Экспорт заблокирован:', 'Export blocked:')}{' '}
              {locale === 'ru' ? exportBlockReasons.join('; ') : armLDeep(exportBlockReasons, locale).join('; ')}
            </ArmNotice>
          ) : null}
          <div className="av2-row">
            {(
              [
                ['file', t('Сохранить MD', 'Save MD')],
                ['csv', t('Сохранить CSV', 'Save CSV')],
                ['xlsx', t('Сохранить XLSX', 'Save XLSX')],
                ['json', t('Сохранить JSON', 'Save JSON')],
                ['print', t('Печать / PDF', 'Print / PDF')],
                ['ics', t('Календарь ICS', 'Calendar ICS')],
                ['copy', t('Поделиться/копировать', 'Share/copy')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="av2-btn"
                onClick={() => void exportOutcome(id)}
                disabled={exportBlocked}
              >
                {label}
              </button>
            ))}
          </div>
          {exportMsg ? (
            <ArmNotice tone={/ошибк|error|no se pudo|falló/i.test(exportMsg) ? 'warn' : 'ok'}>{exportMsg}</ArmNotice>
          ) : null}
          <div className="av2-row">
            {(
              [
                ['md', t('Markdown-отчёт', 'Markdown report')],
                ['csv', 'CSV'],
                ['json', 'JSON'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="av2-chip"
                aria-pressed={exportKind === id}
                onClick={() => setExportKind(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <ArmNotice>
            {t(
              'Предпросмотр экспорта: объяснения, источники и заметки включены в Markdown/JSON/печать; XLSX (3 листа: план/упражнения/методика) — через существующий ARM-экспорт. Сохранение и печать идут через APK-safe средства устройства (файл / Share / печать WebView).',
              'Export preview: explanations, sources and notes are included in Markdown/JSON/print; XLSX (3 sheets: plan/exercises/methodology) goes through the existing ARM export. Saving and printing use APK-safe device facilities (file / Share / WebView print).',
            )}
          </ArmNotice>
          <textarea
            className="av2-textarea"
            readOnly
            value={exportText}
            aria-label={t('Предпросмотр экспорта', 'Export preview')}
            style={{ minHeight: 260 }}
          />
          <div className="av2-card av2-card-tight av2-import-card" data-arm="v2-plan-import">
            <h3 className="av2-card-title">{t('Импорт JSON плана или варианта', 'Import plan or variant JSON')}</h3>
            <p className="av2-sub">
              {t(
                'Вставьте JSON из экспорта ARM, резервной копии плана или сохранённого варианта. План проверится, нормализуется и получит свежий снимок/объяснения; вариант попадёт в список вариантов (вкладка «Правка»).',
                'Paste JSON from an ARM export, plan backup or saved variant. The plan will be validated, normalized and get a fresh snapshot/explanations; a variant will be added to the variants list (Edit tab).',
              )}
            </p>
            <label className="av2-field">
              <span className="av2-label">{t('JSON плана или варианта', 'Plan or variant JSON')}</span>
              <textarea
                className="av2-textarea"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={t(
                  '{"weeks":[…]} или {"name":"Вариант","plan":{"weeks":[…]}}',
                  '{"weeks":[…]} or {"name":"Variant","plan":{"weeks":[…]}}',
                )}
                aria-label={t('Импорт JSON плана или варианта', 'Import plan or variant JSON')}
              />
            </label>
            <div className="av2-row" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="av2-btn av2-btn-primary"
                onClick={runImport}
                disabled={!importText.trim()}
              >
                {t('Импортировать', 'Import')}
              </button>
              {importText.trim() ? (
                <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setImportText('')}>
                  {t('Очистить поле', 'Clear field')}
                </button>
              ) : null}
            </div>
            {importMsg ? (
              <ArmNotice
                tone={/Ошибка|не удалось|error|failed|could not|no se pudo|inválid/i.test(importMsg) ? 'warn' : 'ok'}
              >
                {importMsg}
              </ArmNotice>
            ) : null}
          </div>
        </div>
      ) : null}

      <ArmWhySheet plan={plan} target={whyTarget} onClose={() => setWhyTarget(null)} />
      <ArmExSwapSheet
        open={!!swapTarget}
        title={
          swapTarget?.mode === 'add'
            ? t('Добавить упражнение', 'Add exercise')
            : t('Замена упражнения', 'Swap exercise')
        }
        targetMuscle={swapTarget?.muscle}
        currentExerciseId={swapTarget?.exerciseId}
        equipment={
          Array.isArray((plan.inputSnapshot as any)?.equipment) ? (plan.inputSnapshot as any).equipment : undefined
        }
        technique={String(plan.technique || '')}
        level={String(plan.level || 'intermediate')}
        avoidAxialLoad={!!(plan.inputSnapshot as any)?.avoidAxialLoad}
        onSelect={(ex) => {
          if (!swapTarget || !wk) return;
          if (swapTarget.mode === 'add') {
            commitPlanEdit(addExerciseToSession(plan, Number(wk.week), swapTarget.sIdx, ex));
            props.onToast?.(t(`Добавлено: ${armLocalize(locale, ex.name)}`, `Added: ${armLocalize(locale, ex.name)}`));
          } else if (swapTarget.eIdx != null) {
            commitPlanEdit(
              swapExerciseInPlan(plan, Number(wk.week), swapTarget.sIdx, swapTarget.eIdx, ex, propagateAll),
            );
            props.onToast?.(
              t(`Заменено на: ${armLocalize(locale, ex.name)}`, `Swapped to: ${armLocalize(locale, ex.name)}`),
            );
          }
        }}
        onClose={() => setSwapTarget(null)}
      />
    </div>
  );
}
