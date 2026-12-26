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
  ARM_CHARACTER_RU,
  ARM_DISC_RU,
  ARM_GOAL_RU,
  ARM_LEVEL_RU,
  ARM_PHASE_RU,
  ARM_ROLE_RU,
  ARM_SCORE_BAND_RU,
  ARM_TECH_RU,
  armCharacterRu,
  armExerciseLoadText,
  armRu,
  armSessionLabelRu,
} from './arm-labels-ru';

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
import { useLocale } from '../../../data/interactions-labels';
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
  const exList = ex ? exerciseExplanations(plan, ex) : [];
  const exp = target.scope === 'exercise' ? exList[0] : scoped[0];
  const why = ex ? armExerciseWhy(ex.exerciseId || '') : null;
  const qual = ex ? armExerciseQuality(ex.exerciseId || '') : null;
  const inst = ex ? armExerciseInstruction(ex.exerciseId || '') : null;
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
          { id: 'why', label: 'Почему' },
          { id: 'how', label: 'Как делать' },
          { id: 'load', label: 'Нагрузка' },
          { id: 'subs', label: 'Замены и риски' },
          { id: 'src', label: 'Источник' },
        ]
      : [
          { id: 'why', label: 'Почему' },
          { id: 'src', label: 'Источник' },
        ];
  const title =
    target.title ||
    (ex
      ? `Почему: ${ex.name}`
      : target.scope === 'plan'
        ? 'Почему такой план'
        : target.scope === 'week'
          ? `Почему неделя ${target.week}`
          : 'Почему эта сессия');
  return (
    <ArmSheet
      open
      title={title}
      onClose={props.onClose}
      tabs={
        <div className="av2-tabs av2-scroll-row" role="tablist" aria-label="Разделы объяснения">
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
                  <strong>{exp.title}</strong>
                  {exp.summary ? ` — ${exp.summary}` : ''}
                </p>
              ) : null}
              {Array.isArray(exp?.whyHere) && exp.whyHere.length ? (
                <ul>
                  {exp.whyHere.map((l: string, i: number) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              ) : (
                <p>
                  {why
                    ? armExerciseWhyText(ex.exerciseId || '')
                    : ex.rationale || ex.comment || 'Упражнение выбрано правилами движка для этой мышцы/дня.'}
                </p>
              )}
              <p className="av2-sub">
                Роль: {armRu(ARM_ROLE_RU, ex.role)} · мышца: {ARM_MUSCLE_RU[String(ex.muscle)] || ex.muscle}
                {ex.workingAngle
                  ? ` · угол: локоть ${ex.workingAngle.elbowDeg}°, предплечье: ${armRu(ANGLE_RU, ex.workingAngle.forearm)}, кисть: ${armRu(ANGLE_RU, ex.workingAngle.wrist)}`
                  : ''}
              </p>
              {Array.isArray(exp?.bullets) && exp.bullets.length ? (
                <ul>
                  {exp.bullets.map((l: string, i: number) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : scoped.length ? (
            scoped.map((e: any, i: number) => (
              <div key={e.id || i} data-arm="v2-why-item">
                <p>
                  <strong>{e.title}</strong>
                  {e.summary ? ` — ${e.summary}` : ''}
                </p>
                {Array.isArray(e.whyHere) && e.whyHere.length ? (
                  <ul>
                    {e.whyHere.map((l: string, j: number) => (
                      <li key={j}>{l}</li>
                    ))}
                  </ul>
                ) : null}
                {Array.isArray(e.bullets) && e.bullets.length ? (
                  <ul>
                    {e.bullets.map((l: string, j: number) => (
                      <li key={j}>{l}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))
          ) : (
            <ul>
              {planWhyLines.slice(0, 12).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      {tab === 'how' ? (
        <div className="av2-stack">
          {ex ? (
            <>
              <p>{why?.what || ex.name}</p>
              {inst ? (
                <>
                  <p>
                    <strong>Исходное положение:</strong> {inst.setup}
                  </p>
                  <p>
                    <strong>Как выполнять:</strong> {inst.execution}
                  </p>
                  <p>
                    <strong>Дыхание:</strong> {inst.breathing}
                  </p>
                </>
              ) : null}
              {howCues.length ? (
                <div>
                  <strong>Подсказки</strong>
                  <ul>
                    {howCues.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {howMistakes.length || why?.mistakes ? (
                <div>
                  <strong>Типичные ошибки</strong>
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
                    <strong>Безопасность</strong>
                    <ul>
                      {inst.safety.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <strong>Альтернативы</strong>
                    <ul>
                      {inst.alternatives.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="av2-sub">Отдых: {inst.rest}</p>
                  <p className="av2-sub">Темп и акценты: {inst.tempo}</p>
                </>
              ) : why?.tempo ? (
                <p className="av2-sub">Темп: {why.tempo}</p>
              ) : null}
              {inst ? (
                <p className="av2-sub">
                  Опора: {INST_EVIDENCE_RU[inst.evidence] || inst.evidence} ({inst.evidence})
                  {inst.source ? ` · источник: ${inst.source}` : ''}
                </p>
              ) : null}
            </>
          ) : (
            <p>Выберите упражнение в плане, чтобы увидеть технику и подсказки.</p>
          )}
        </div>
      ) : null}
      {tab === 'load' ? (
        <div className="av2-stack">
          {ex ? (
            <>
              <dl className="av2-kv">
                <dt>Сеты × повторы</dt>
                <dd>
                  {ex.sets} × {ex.repsRange?.[0]}–{ex.repsRange?.[1]}
                </dd>
                <dt>RIR</dt>
                <dd>{ex.rir}</dd>
                <dt>Отдых</dt>
                <dd>{ex.restSeconds ? `${ex.restSeconds} с` : 'по умолчанию'}</dd>
                <dt>Вес</dt>
                <dd>{armExerciseLoadText(ex)}</dd>
              </dl>
              {exp?.how ? (
                <ul>{Object.entries(exp.how).map(([k, v]) => (v ? <li key={k}>{String(v)}</li> : null))}</ul>
              ) : null}
              <p className="av2-sub">
                Оценка/ориентир: вес не является гарантированным 1ПМ; прогрессия по правилам плана.
              </p>
              {exp?.progression ? (
                <p>
                  <strong>Прогрессия:</strong> {exp.progression}
                </p>
              ) : why?.progression ? (
                <p>
                  <strong>Прогрессия:</strong> {why.progression}
                </p>
              ) : null}
            </>
          ) : (
            <p>Откройте упражнение для деталей нагрузки.</p>
          )}
        </div>
      ) : null}
      {tab === 'subs' ? (
        <div className="av2-stack">
          {exp?.substitutions?.length ? (
            <ul>
              {exp.substitutions.map((s: any, i: number) => (
                <li key={i}>
                  {s.when}: {(s.to || []).join(', ')}
                </li>
              ))}
            </ul>
          ) : (
            <p className="av2-sub">
              Альтернативы подбираются по оборудованию/травмам в каталоге; при боли — остановиться и обсудить с
              врачом/тренером.
            </p>
          )}
          {Array.isArray(exp?.risks) && exp.risks.length ? (
            <div>
              <strong>Риски и безопасность</strong>
              <ul>
                {exp.risks.map((r: string, i: number) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          ) : (
            <ArmNotice tone="warn">
              Острая боль/онемение/травма — повод остановиться и обратиться к врачу. План не является медицинской
              рекомендацией.
            </ArmNotice>
          )}
          {qual ? <p className="av2-sub">{qual.rationale}</p> : null}
        </div>
      ) : null}
      {tab === 'src' ? (
        <div className="av2-stack">
          {sources.length ? (
            <ul>
              {sources.map((s: any, i: number) => (
                <li key={i}>
                  {s.label || s.title || 'Источник'}
                  {s.pmid ? ` · PMID ${s.pmid}` : ''}
                  {s.doi ? ` · DOI ${s.doi}` : ''}
                  {s.url ? ` · ${s.url}` : ''}
                  {s.checkedAt ? ` (проверено ${s.checkedAt})` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="av2-sub">Уровень доказательности: практика/эвристика проекта, если не указан PMID/DOI.</p>
          )}
          {evidenceLevels.length ? (
            <p className="av2-sub">Уровни доказательности: {evidenceLevels.join(', ')}</p>
          ) : exp?.evidence ? (
            <p className="av2-sub">Уровень: {String(exp.evidence)}</p>
          ) : null}
          {inputRefs.length ? <p className="av2-sub">Учитывались входы: {inputRefs.join(', ')}</p> : null}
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
  const locale = useLocale();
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
      return annotationLines.length
        ? `${md}\n## Заметки и видео\n\n${annotationLines.map((l) => `- ${l}`).join('\n')}\n`
        : md;
    } catch (e: any) {
      return `Ошибка экспорта: ${String(e?.message || e)}`;
    }
  }, [plan, annotationLines]);
  const exportText = useMemo(() => {
    try {
      if (exportKind === 'json') return JSON.stringify({ version: 2, plan, annotations: annotationLines }, null, 2);
      if (exportKind === 'csv') return buildArmPlanCsv(plan);
      return mdText;
    } catch (e: any) {
      return `Ошибка экспорта: ${String(e?.message || e)}`;
    }
  }, [plan, exportKind, mdText, annotationLines]);
  const exportBlockReasons = useMemo(() => {
    try {
      return armPlanExportBlockReasons(plan);
    } catch {
      return ['Не удалось проверить безопасность плана для экспорта.'];
    }
  }, [plan]);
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
            ? 'Экспорт: XLSX сохранён.'
            : res === 'xls'
              ? 'Экспорт: XLS (HTML-фолбэк) сохранён.'
              : 'Ошибка экспорта: XLSX не удалось сохранить.',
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
          html = html.replace(
            '</body>',
            `<div style="font-size:11px;margin-top:12px"><b>Заметки и видео:</b><br/>${annotationLines.map((l) => l.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)).join('<br/>')}</div></body>`,
          );
        }
        out = await printHtmlApk(html, `arm-plan-${weeks.length}w.html`, mdText);
      } else if (kind === 'copy') out = await copyOrShareText(exportText, 'ARM план');
      else
        out = await saveTextFileApk(
          armCoachReportFileName(plan, today) || `arm-plan-${weeks.length}w.md`,
          mdText,
          'text/markdown;charset=utf-8',
        );
      setExportMsg(`Экспорт: ${shareOutcomeLabel(out)}.`);
    } catch (e: any) {
      setExportMsg(`Ошибка экспорта: ${String(e?.message || e)}`);
    }
  };

  const closedLoopSig = closedLoop ? armClosedLoopSignature(closedLoop) : '';
  const closedLoopApplied = !!closedLoopSig && (plan.generationMeta as any)?.closedLoopSig === closedLoopSig;

  const applyClosed = () => {
    if (!closedLoop || !closedLoop.actions.some((a) => a.applyable)) {
      setClosedMsg('Нет применимых корректировок (нужен факт последней завершённой недели и следующая неделя плана).');
      return;
    }
    if (closedLoopApplied) {
      setClosedMsg('Эти корректировки уже применены к плану — повторно не применяются.');
      return;
    }
    const next = applyArmClosedLoopDecision(plan, closedLoop);
    const changed = (next.generationMeta as any)?.closedLoopSig !== (plan.generationMeta as any)?.closedLoopSig;
    if (changed) props.onUpdatePlan?.(next);
    setClosedMsg(
      changed
        ? 'Корректировки замкнутого цикла применены к следующей неделе.'
        : 'Корректировки не изменили план (нет подходящих упражнений/уже применены).',
    );
    if (changed) props.onToast?.('Замкнутый цикл: корректировки применены.');
  };

  const handleRuntime = () => {
    const res = writeArmRuntimeForWeek(plan, {
      week: Number(wk?.week) || 1,
      startDate: armPlanStartIso(plan) || localIsoDate(),
    });
    const msg = res.ok
      ? `Неделя ${wk?.week} передана в календарь/плеер (track: arm).`
      : res.error || 'Не удалось запустить неделю.';
    setRuntimeMsg(msg);
    props.onToast?.(msg);
  };

  const handleStartDay = (sIdx: number) => {
    const res = writeArmRuntimeForDay(plan, Number(wk?.week) || 1, sIdx, {
      startDate: armPlanStartIso(plan) || localIsoDate(),
    });
    const msg = res.ok
      ? `День ${sIdx + 1} (нед ${wk?.week}) передан в плеер тренировки.`
      : res.error || 'Не удалось запустить день.';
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
    const msg = res.ok ? 'План сохранён в «Мои программы».' : res.error || 'Не удалось сохранить.';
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
      name: variantName.trim() || `Вариант · нед ${wk?.week || 1}`,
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
        ? 'Вариант сохранён (с план-снимком).'
        : 'Не удалось сохранить вариант: Storage переполнен/недоступен — вариант не добавлен.',
    );
    props.onToast?.(saved ? 'Вариант сохранён (с план-снимком).' : 'Не удалось сохранить вариант (Storage).');
  };

  const loadVariant = (v: ArmPlanVariantV2) => {
    if (!v.plan) return;
    const normalized = normalizeArmImportedPlan(v.plan);
    if (!normalized.ok || !normalized.plan) {
      const msg = `Вариант «${v.name}» не загружен: ${normalized.error || 'повреждённый план'}.`;
      setVariantMsg(msg);
      props.onToast?.(msg);
      return;
    }
    const restored = clonePlan(v.plan);
    props.onUpdatePlan?.(restored);
    if (restored.weeks?.some((w) => Number(w.week) === Number(v.week))) setWeek(Number(v.week));
    props.onToast?.(`Вариант загружен: ${v.name}`);
  };

  const removeVariant = (id: string) => {
    const saved = persistVariants(variants.filter((v) => v.id !== id));
    setVariantMsg(saved ? 'Вариант удалён.' : 'Не удалось удалить вариант из Storage.');
    props.onToast?.(saved ? 'Вариант удалён.' : 'Не удалось удалить вариант из Storage.');
  };

  const runImport = () => {
    const res = parseArmPlanImportJson(importText);
    if (!res.ok) {
      const msg = `Ошибка импорта: ${res.error || 'некорректный JSON'}`;
      setImportMsg(msg);
      props.onToast?.(msg);
      return;
    }
    const warn = res.warnings.length ? ` (${res.warnings.join('; ')})` : '';
    if (res.kind === 'variant' && res.variant) {
      const v = res.variant;
      const merged = [...variants.filter((x) => x.id !== v.id), v];
      const saved = persistVariants(merged);
      const msg = saved
        ? `Вариант «${v.name}» импортирован${warn}.`
        : `Вариант «${v.name}» разобран, но не сохранён в Storage${warn}.`;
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
            extraWarnings.push(`заметок импортировано: ${res.annotations.length}`);
          } else {
            extraWarnings.push('заметки не сохранены: нужно согласие ARM на локальное хранение');
          }
        } catch (e: any) {
          extraWarnings.push(`заметки не импортированы: ${String(e?.message || e)}`);
        }
      }
      const msg = `План импортирован: ${res.plan.weeks.length} нед, снимок пересчитан${
        extraWarnings.length ? ` (${extraWarnings.join('; ')})` : ''
      }.`;
      setImportMsg(msg);
      props.onToast?.(msg);
      setImportText('');
      return;
    }
    const msg = 'Не удалось распознать JSON как план или вариант.';
    setImportMsg(msg);
    props.onToast?.(msg);
  };

  return (
    <div data-arm="v2-plan-viewer">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">
            План · {weeks.length} нед · {armRu(ARM_DISC_RU, plan.discipline, '')}
          </h2>
          <p className="av2-sub">
            Цель: {armRu(ARM_GOAL_RU, plan.goal)} · уровень: {armRu(ARM_LEVEL_RU, plan.level)} · стиль:{' '}
            {armRu(ARM_TECH_RU, plan.technique)}
          </p>
        </div>
        <div className="av2-actions">
          {props.onBack ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onBack}>
              ← Назад
            </button>
          ) : null}
          <button
            type="button"
            className="av2-btn"
            onClick={() => setWhyTarget({ scope: 'plan', title: 'Почему такой план' })}
          >
            Почему такой план?
          </button>
          <button type="button" className="av2-btn" onClick={handleSaveToPrograms}>
            В Мои программы
          </button>
          {props.runtimeEnabled !== false ? (
            <button type="button" className="av2-btn av2-btn-primary" onClick={handleRuntime}>
              Начать неделю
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
              Открыть плеер →
            </button>
          </div>
        </ArmNotice>
      ) : null}
      {plan.validation && plan.validation.errors?.length ? (
        <ArmNotice tone="danger">Проверка плана: {plan.validation.errors.join('; ')}</ArmNotice>
      ) : null}
      {(plan.validation as any)?.warnings?.length ? (
        <ArmNotice tone="warn">
          <div>{String(((plan.validation as any).warnings as string[])[0])}</div>
          {((plan.validation as any).warnings as string[]).length > 1 ? (
            <details>
              <summary>Ещё предупреждений: {((plan.validation as any).warnings as string[]).length - 1}</summary>
              <ul className="av2-list">
                {((plan.validation as any).warnings as string[]).slice(1).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </ArmNotice>
      ) : null}
      {Array.isArray((plan as any).safetyWarnings) && (plan as any).safetyWarnings.length ? (
        <ArmNotice tone="warn">
          <div>{String(((plan as any).safetyWarnings as string[])[0])}</div>
          {((plan as any).safetyWarnings as string[]).length > 1 ? (
            <details>
              <summary>Ещё по безопасности: {((plan as any).safetyWarnings as string[]).length - 1}</summary>
              <ul className="av2-list">
                {((plan as any).safetyWarnings as string[]).slice(1, 8).map((w, i) => (
                  <li key={i}>{String(w)}</li>
                ))}
              </ul>
            </details>
          ) : null}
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
                ? `Идёт неделя ${planProgress.currentWeek} из ${planStats.weeks}${
                    planProgress.weekPhase ? ` · ${armRu(ARM_PHASE_RU, planProgress.weekPhase)}` : ''
                  }`
                : planProgress.status === 'before' && planProgress.daysUntilStart != null
                  ? `Старт ${formatArmIsoDateRu(planProgress.startIso)} · через ${planProgress.daysUntilStart} дн.`
                  : planProgress.status === 'completed'
                    ? 'План завершён'
                    : 'Дата старта не задана'}
            </ArmBadge>
            {planProgress.startIso ? <ArmBadge>Старт: {formatArmIsoDateRu(planProgress.startIso)}</ArmBadge> : null}
            {planScore ? (
              <button
                type="button"
                className="av2-chip"
                aria-expanded={scoreOpen}
                onClick={() => setScoreOpen((o) => !o)}
              >
                Качество плана: <strong>{planScore.score}/100</strong> · {armRu(ARM_SCORE_BAND_RU, planScore.band)}
                {scoreOpen ? ' ▲' : ' ▼'}
              </button>
            ) : null}
            {livePain &&
            (Number((livePain as any).maxElbow ?? (livePain as any).lastElbow ?? 0) >= 4 ||
              Number((livePain as any).maxWrist ?? (livePain as any).lastWrist ?? 0) >= 4) ? (
              <ArmBadge tone="danger">
                Боль в сессиях: локоть {(livePain as any).maxElbow ?? (livePain as any).lastElbow ?? 0}/10 · запястье{' '}
                {(livePain as any).maxWrist ?? (livePain as any).lastWrist ?? 0}/10
              </ArmBadge>
            ) : null}
          </div>
          {closedLoop && closedLoop.actions.some((a) => a.applyable) && !closedLoopApplied ? (
            <button type="button" className="av2-btn" onClick={() => setTab('analysis')}>
              Корректировки следующей недели →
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
                <strong>{locale === 'en' ? painFeedback.titleEn : painFeedback.titleRu}</strong>
                <ArmBadge tone={painFeedback.severity === 'stop' ? 'danger' : 'warn'}>
                  {painFeedback.severity === 'stop'
                    ? locale === 'en'
                      ? 'stop, see a doctor'
                      : 'стоп, к врачу'
                    : locale === 'en'
                      ? 'action needed'
                      : 'нужно действие'}
                </ArmBadge>
              </div>
              <p className="av2-sub">{locale === 'en' ? painFeedback.bodyEn : painFeedback.bodyRu}</p>
              <ul className="av2-hint" style={{ margin: '4px 0 0 16px' }}>
                {(locale === 'en' ? painFeedback.whyLinesEn : painFeedback.whyLinesRu).slice(0, 3).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              <details className="av2-hint">
                <summary>{locale === 'en' ? 'Sources' : 'Источники'}</summary>
                <ul style={{ margin: '4px 0 0 16px' }}>
                  {painFeedback.sources.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </details>
              {painDecisionLatest ? (
                <div className="av2-hint" data-arm="v2-pain-decision-saved">
                  {locale === 'en' ? 'Saved decision: ' : 'Сохранённое решение: '}
                  {painFeedback.severity === 'stop' && painDecisionLatest.action === 'decline'
                    ? locale === 'en'
                      ? 'Understood, see a doctor'
                      : 'Понятно, к врачу'
                    : armPainDecisionLabel(painDecisionLatest.action, locale)}
                  {painPrompt
                    ? locale === 'en'
                      ? ' (change in the weekly check-in).'
                      : ' (изменить — в недельном чек-ине).'
                    : '.'}
                </div>
              ) : null}
              {painPrompt ? (
                <div className="av2-hint">
                  {locale === 'en'
                    ? 'Accept or decline in the weekly check-in card (Pro → Data) — the choice is saved.'
                    : 'Примите или отклоните в карточке недельного чек-ина (Про → Данные) — выбор сохраняется.'}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="av2-stat-grid av2-stat-grid-4" data-arm="v2-plan-stats">
          <div className="av2-stat">
            <div className="av2-stat-val">{planStats.totalSessions}</div>
            <div className="av2-cap">сессий · {planStats.weeks} нед</div>
          </div>
          <div className="av2-stat">
            <div className="av2-stat-val">{planStats.totalSets}</div>
            <div className="av2-cap">сетов всего</div>
          </div>
          <div className="av2-stat">
            <div className="av2-stat-val">
              {planStats.peakWeek != null ? `Н${planStats.peakWeek} · ${planStats.peakSets}` : '—'}
            </div>
            <div className="av2-cap">пик объёма</div>
          </div>
          <div className="av2-stat">
            <div className="av2-stat-val">
              {planStats.avgSessionMinutes != null ? `${planStats.avgSessionMinutes} мин` : '—'}
            </div>
            <div className="av2-cap">средняя сессия</div>
          </div>
        </div>
        {scoreOpen && planScore ? (
          <div className="av2-grid2" style={{ marginTop: 8 }}>
            {Object.entries(planScore.subscores || {}).map(([k, sub]) => (
              <div key={k} className="av2-row av2-row-between" style={{ fontSize: 12 }}>
                <span>{ARM_PLAN_SCORE_LABELS[k as keyof typeof ARM_PLAN_SCORE_LABELS] || k}</span>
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
      <div className="av2-tabs av2-scroll-row" role="tablist" aria-label="Разделы плана">
        {(
          [
            ['plan', 'План'],
            ['analysis', 'Объём и графики'],
            ['edit', 'Правка'],
            ['notes', 'Заметки и видео'],
            ['rules', 'Старт и разминка'],
            ['export', 'Экспорт'],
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
      <div className="av2-weeks av2-scroll-row" role="group" aria-label="Недели плана" style={{ marginBottom: 12 }}>
        {weeks.map((w) => (
          <button
            key={w.week}
            type="button"
            className="av2-week-btn"
            aria-pressed={Number(w.week) === Number(wk?.week)}
            onClick={() => setWeek(Number(w.week))}
          >
            <span>Н{w.week}</span>
            <span>{allWeekSets(plan, Number(w.week))} сет.</span>
            <span>
              {w.deload || w.phase === 'deload'
                ? 'делод'
                : w.phase === 'peaking'
                  ? 'пик'
                  : armRu(ARM_PHASE_RU, w.phase)}
            </span>
          </button>
        ))}
      </div>

      {tab === 'plan' && wk ? (
        <div>
          <div className="av2-card av2-card-tight">
            <div className="av2-row av2-row-between">
              <div>
                <strong>Неделя {wk.week}</strong> · {armRu(ARM_PHASE_RU, wk.phase)} ·{' '}
                {allWeekSets(plan, Number(wk.week))} сетов
                {wk.deload ? ' · разгрузочная' : ''}
              </div>
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() =>
                  setWhyTarget({ scope: 'week', week: Number(wk.week), title: `Почему неделя ${wk.week}` })
                }
              >
                Почему эта неделя?
              </button>
            </div>
            {wk.note ? <p className="av2-sub">{wk.note}</p> : null}
          </div>
          <div className="av2-card av2-card-tight av2-calendar" data-arm="v2-week-calendar">
            <div className="av2-row av2-row-between" style={{ marginBottom: 8 }}>
              <strong>Календарь недели · перетащите сессию на день</strong>
              <span className="av2-hint">или кнопками ◀ ▶ (клавиатура/телефон)</span>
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
                    <div className="av2-cal-day-title">Д{day}</div>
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
                          <span>{armSessionLabelRu(sess.sessionTag)}</span>
                          <span className="av2-row" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="av2-btn av2-btn-ghost av2-cal-btn"
                              disabled={day <= 1}
                              aria-label={`Сессия ${sIdx + 1}: на день раньше`}
                              onClick={() => commitPlanEdit(moveSessionToDay(plan, Number(wk.week), sIdx, day - 1))}
                            >
                              ◀
                            </button>
                            <button
                              type="button"
                              className="av2-btn av2-btn-ghost av2-cal-btn"
                              disabled={day >= 7}
                              aria-label={`Сессия ${sIdx + 1}: на день позже`}
                              onClick={() => commitPlanEdit(moveSessionToDay(plan, Number(wk.week), sIdx, day + 1))}
                            >
                              ▶
                            </button>
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="av2-hint">свободно</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          {(wk.sessions || []).map((sess, sIdx) => {
            const sessLabel = armSessionLabelRu(sess.sessionTag);
            const sessChar = armCharacterRu(sess.character);
            const showChar = !!sessChar && !sessLabel.toLowerCase().includes(sessChar.toLowerCase());
            return (
              <div key={sIdx} className="av2-session">
                <div className="av2-row av2-row-between">
                  <div>
                    <strong>{sessLabel}</strong>{' '}
                    <span className="av2-sub">
                      {showChar ? `· ${sessChar} ` : ''}
                      {sess.durationMin ? `· ~${Math.round(sess.durationMin)} мин` : ''}
                    </span>
                  </div>
                  <div className="av2-row">
                    {props.runtimeEnabled !== false ? (
                      <button
                        type="button"
                        className="av2-btn"
                        onClick={() => handleStartDay(sIdx)}
                        aria-label={`Начать день ${sIdx + 1}`}
                      >
                        ▶ Начать день {sIdx + 1}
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
                          title: 'Почему эта сессия',
                        })
                      }
                    >
                      Почему?
                    </button>
                  </div>
                </div>
                {sess.note ? <p className="av2-sub">{sess.note}</p> : null}
                {(sess.exercises || []).map((ex, eIdx) => (
                  <div key={`${ex.exerciseId || ex.name}-${eIdx}`} className="av2-ex">
                    <div className="av2-ex-head">
                      <span className="av2-ex-name">{ex.name}</span>
                      <div className="av2-row">
                        <button
                          type="button"
                          className="av2-btn av2-btn-ghost"
                          aria-label={`Заменить: ${ex.name}`}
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
                          aria-label={`Почему это упражнение: ${ex.name}`}
                          onClick={() =>
                            setWhyTarget({
                              scope: 'exercise',
                              week: Number(wk.week),
                              sessionIdx: sIdx,
                              ex,
                              title: `Почему: ${ex.name}`,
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
                      <span>{armExerciseLoadText(ex)}</span>
                      {ex.restSeconds ? <span>отдых {ex.restSeconds} с</span> : null}
                      <span>{ARM_MUSCLE_RU[String(ex.muscle)] || ex.muscle}</span>
                      {ex.role === 'primary' ? <ArmBadge tone="info">основное</ArmBadge> : null}
                      {ex.role && ex.role !== 'primary' ? <ArmBadge>{armRu(ARM_ROLE_RU, ex.role)}</ArmBadge> : null}
                      {ex.isTable ? <ArmBadge>стол</ArmBadge> : null}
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
            <h3 className="av2-card-title">Объём по неделям</h3>
            <div role="img" aria-label="Столбчатая диаграмма общего числа сетов по неделям">
              <div className="av2-stack">
                {weeks.map((w) => (
                  <div key={w.week} className="av2-row">
                    <span style={{ width: 44, flex: 'none' }}>Н{w.week}</span>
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
              <caption>Сеты по неделям</caption>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.week}>
                    <th>Неделя {w.week}</th>
                    <td>{allWeekSets(plan, Number(w.week))} сетов</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="av2-card">
            <h3 className="av2-card-title">Мышцы · неделя {wk?.week}</h3>
            <div className="av2-stack">
              {ARM_MUSCLES.map((m) => {
                const vt: any = (plan.volumeTargets as any)?.[m] || {};
                const sets = mSets[m] || 0;
                const mrv = Number(vt.mrv) || 0;
                const pct = mrv > 0 ? Math.min(100, Math.round((sets / mrv) * 100)) : 0;
                return (
                  <div key={m} className="av2-row">
                    <span style={{ flex: '0 0 150px', minWidth: 0, overflowWrap: 'anywhere' }}>
                      {ARM_MUSCLE_RU[m] || m}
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
            <h3 className="av2-card-title">Heatmap v2 (таблица · доступно с клавиатуры)</h3>
            <div style={{ marginBottom: 12, overflowX: 'auto' }}>
              <ArmHeatmap plan={plan} onToast={props.onToast} />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="av2-cap" style={{ borderCollapse: 'collapse', minWidth: 420 }}>
                <caption className="av2-cap">Сеты по мышцам и неделям</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ textAlign: 'left', padding: 6 }}>
                      Мышца
                    </th>
                    {weeks.map((w) => (
                      <th key={w.week} scope="col" style={{ padding: 6 }}>
                        Н{w.week}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ARM_MUSCLES.map((m) => (
                    <tr key={m}>
                      <th scope="row" style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600 }}>
                        {ARM_MUSCLE_RU[m] || m}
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
            <h3 className="av2-card-title">Замкнутый цикл: план → факт → следующая неделя</h3>
            <p className="av2-sub">
              Оценка факта дневника/чек-инов против плана. Корректировки ограничены (не более 3) и применяются только по
              кнопке; при боли/низкой энергии — рекомендация без авто-изменения (эвристика/практика).
            </p>
            {closedLoop ? (
              <>
                <ul className="av2-sub">
                  {closedLoop.summary.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
                {closedMsg ? <ArmNotice>{closedMsg}</ArmNotice> : null}
                <button
                  type="button"
                  className="av2-btn av2-btn-primary"
                  onClick={applyClosed}
                  disabled={!closedLoop.actions.some((a) => a.applyable) || closedLoopApplied}
                >
                  {closedLoopApplied ? 'Корректировки уже применены' : 'Применить корректировки следующей недели'}
                </button>
              </>
            ) : (
              <p className="av2-sub">Нет данных для оценки.</p>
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
                  ↩ Отменить ({undoStack.length})
                </button>
                <button type="button" className="av2-btn" disabled={!redoStack.length} onClick={doRedo}>
                  ↪ Повторить ({redoStack.length})
                </button>
              </div>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={propagateAll}
                onClick={() => setPropagateAll((v) => !v)}
              >
                На все недели: {propagateAll ? 'да' : 'нет'}
              </button>
            </div>
            <div className="av2-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              {ARM_MUSCLES.filter((m) => (mSets[m] || 0) > 0).map((m) => {
                const sets = mSets[m] || 0;
                const mrv = Number((plan.volumeTargets as any)?.[m]?.mrv) || 0;
                const tone = mrv > 0 && sets > mrv ? 'danger' : 'info';
                return (
                  <ArmBadge key={m} tone={tone}>
                    {ARM_MUSCLE_RU[m] || m}: {sets}
                    {mrv > 0 ? `/${mrv}` : ''}
                  </ArmBadge>
                );
              })}
            </div>
          </div>
          {(wk?.sessions || []).map((sess, sIdx) => (
            <div key={sIdx} className="av2-session">
              <div className="av2-row av2-row-between" style={{ marginBottom: 6 }}>
                <strong>{armSessionLabelRu(sess.sessionTag)}</strong>
                <button type="button" className="av2-btn" onClick={() => setSwapTarget({ mode: 'add', sIdx })}>
                  + Добавить упражнение
                </button>
              </div>
              {(sess.exercises || []).map((ex, eIdx) => {
                const delKey = `${wk!.week}-${sIdx}-${eIdx}`;
                const dragKey = `${sIdx}:${eIdx}`;
                const ws0 = ex.workSets?.[0];
                return (
                  <div
                    key={`${ex.exerciseId || ex.name}-${eIdx}`}
                    className={`av2-stack av2-edit-ex${dragExKey === dragKey ? ' av2-drag-active' : ''}`}
                    data-arm="v2-edit-exercise"
                    draggable
                    title="Перетащите упражнение для перестановки; доступны кнопки ↑/↓"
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
                      <span className="av2-ex-name">{ex.name}</span>
                      <div className="av2-row">
                        <button
                          type="button"
                          className="av2-btn av2-btn-ghost"
                          disabled={eIdx === 0}
                          aria-label={`Выше: ${ex.name}`}
                          onClick={() => commitPlanEdit(reorderExercise(plan, Number(wk!.week), sIdx, eIdx, -1))}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="av2-btn av2-btn-ghost"
                          disabled={eIdx >= (sess.exercises?.length || 1) - 1}
                          aria-label={`Ниже: ${ex.name}`}
                          onClick={() => commitPlanEdit(reorderExercise(plan, Number(wk!.week), sIdx, eIdx, 1))}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="av2-btn"
                          aria-label={`Заменить: ${ex.name}`}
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
                            Подтвердить удаление
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="av2-btn av2-btn-ghost"
                            disabled={(sess.exercises?.length || 0) <= 1}
                            aria-label={`Удалить: ${ex.name}`}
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
                        aria-label={`Уменьшить сеты: ${ex.name}`}
                      >
                        −
                      </button>
                      <span>{ex.sets} сет.</span>
                      <button
                        type="button"
                        className="av2-btn"
                        onClick={() =>
                          commitPlanEdit(adjustExerciseSets(plan, Number(wk!.week), sIdx, eIdx, +1, propagateAll))
                        }
                        aria-label={`Увеличить сеты: ${ex.name}`}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={`Вес -2.5: ${ex.name}`}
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
                        −2.5 кг
                      </button>
                      <span>{ws0?.weight ? `${ws0.weight} кг` : '0 кг'}</span>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={`Вес +2.5: ${ex.name}`}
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
                        +2.5 кг
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={`Повторы: ${ex.name}`}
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
                        {ex.repsRange?.[0] || 8}–{ex.repsRange?.[1] || 12} повт
                      </button>
                      <button
                        type="button"
                        className="av2-btn"
                        aria-label={`RIR: ${ex.name}`}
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
                        aria-label={`Отдых: ${ex.name}`}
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
                        {ex.restSeconds || 90} с
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          <div className="av2-card av2-card-tight">
            <div className="av2-row av2-row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <strong>Варианты</strong>
              <div className="av2-row">
                <input
                  className="av2-input"
                  value={variantName}
                  onChange={(e) => setVariantName(e.target.value)}
                  placeholder="Название варианта"
                  aria-label="Название варианта"
                  style={{ minWidth: 160 }}
                />
                <button type="button" className="av2-btn" onClick={saveVariant}>
                  Сохранить вариант
                </button>
              </div>
            </div>
            {variantMsg ? (
              <ArmNotice tone={/Не удалось/i.test(variantMsg) ? 'warn' : 'ok'}>{variantMsg}</ArmNotice>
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
                          {v.name}: {v.sets} сетов (нед {v.week}) · разница с текущей:{' '}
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
                              aria-label={`Загрузить вариант: ${v.name}`}
                            >
                              Загрузить
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="av2-btn av2-btn-ghost"
                            onClick={() => removeVariant(v.id)}
                            aria-label={`Удалить вариант: ${v.name}`}
                          >
                            Удалить
                          </button>
                        </span>
                      </div>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="av2-sub">Вариантов пока нет.</p>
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
            <h3 className="av2-card-title">Видео‑трек (локально, без загрузки в облако)</h3>
            <p className="av2-sub">
              Покадровый разбор видео по движению (canvas, офлайн): циклы и траектория — ориентир, не диагноз. Файл не
              покидает устройство.
            </p>
            <VideoHubLinkCard
              sport="arm"
              title="📹 Видео-трек → Видео-хаб PRO"
              returnTab="arm_diagnostics_hub"
              returnLabel="Арм-план"
            />
          </div>
        </div>
      ) : null}

      {tab === 'rules' ? (
        <div className="av2-stack" data-arm="v2-rules-tab">
          <Suspense fallback={<ArmNotice tone="info">Загрузка правил, разминки и протокола старта…</ArmNotice>}>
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
            <ArmNotice tone="danger">Экспорт заблокирован: {exportBlockReasons.join('; ')}</ArmNotice>
          ) : null}
          <div className="av2-row">
            {(
              [
                ['file', 'Сохранить MD'],
                ['csv', 'Сохранить CSV'],
                ['xlsx', 'Сохранить XLSX'],
                ['json', 'Сохранить JSON'],
                ['print', 'Печать / PDF'],
                ['ics', 'Календарь ICS'],
                ['copy', 'Поделиться/копировать'],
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
          {exportMsg ? <ArmNotice tone={/ошибк/i.test(exportMsg) ? 'warn' : 'ok'}>{exportMsg}</ArmNotice> : null}
          <div className="av2-row">
            {(
              [
                ['md', 'Markdown-отчёт'],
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
            Предпросмотр экспорта: объяснения, источники и заметки включены в Markdown/JSON/печать; XLSX (3 листа:
            план/упражнения/методика) — через существующий ARM-экспорт. Сохранение и печать идут через APK-safe средства
            устройства (файл / Share / печать WebView).
          </ArmNotice>
          <textarea
            className="av2-textarea"
            readOnly
            value={exportText}
            aria-label="Предпросмотр экспорта"
            style={{ minHeight: 260 }}
          />
          <div className="av2-card av2-card-tight av2-import-card" data-arm="v2-plan-import">
            <h3 className="av2-card-title">Импорт JSON плана или варианта</h3>
            <p className="av2-sub">
              Вставьте JSON из экспорта ARM, резервной копии плана или сохранённого варианта. План проверится,
              нормализуется и получит свежий снимок/объяснения; вариант попадёт в список вариантов (вкладка «Правка»).
            </p>
            <label className="av2-field">
              <span className="av2-label">JSON плана или варианта</span>
              <textarea
                className="av2-textarea"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='{"weeks":[…]} или {"name":"Вариант","plan":{"weeks":[…]}}'
                aria-label="Импорт JSON плана или варианта"
              />
            </label>
            <div className="av2-row" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="av2-btn av2-btn-primary"
                onClick={runImport}
                disabled={!importText.trim()}
              >
                Импортировать
              </button>
              {importText.trim() ? (
                <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setImportText('')}>
                  Очистить поле
                </button>
              ) : null}
            </div>
            {importMsg ? (
              <ArmNotice tone={/Ошибка|не удалось/i.test(importMsg) ? 'warn' : 'ok'}>{importMsg}</ArmNotice>
            ) : null}
          </div>
        </div>
      ) : null}

      <ArmWhySheet plan={plan} target={whyTarget} onClose={() => setWhyTarget(null)} />
      <ArmExSwapSheet
        open={!!swapTarget}
        title={swapTarget?.mode === 'add' ? 'Добавить упражнение' : 'Замена упражнения'}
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
            props.onToast?.(`Добавлено: ${ex.name}`);
          } else if (swapTarget.eIdx != null) {
            commitPlanEdit(
              swapExerciseInPlan(plan, Number(wk.week), swapTarget.sIdx, swapTarget.eIdx, ex, propagateAll),
            );
            props.onToast?.(`Заменено на: ${ex.name}`);
          }
        }}
        onClose={() => setSwapTarget(null)}
      />
    </div>
  );
}
