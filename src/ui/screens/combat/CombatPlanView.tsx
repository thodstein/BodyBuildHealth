/**
 * CombatPlanView.tsx — премиальный рендер плана единоборств.
 * Стекло, градиенты, современные карточки недель/сессий/упражнений.
 */
import React from 'react';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { getCombat } from '../../../engines/combat/combat-volume';
import { buildCombatReport, isCombatPlanBlocked } from '../../../engines/combat/combat-finalize.engine';
import {
  ruLabel,
  PHASE_RU,
  SESSION_TAG_RU,
  Badge,
  InfoBanner,
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  INPUT,
  TEXT_3,
  Highlight,
  SectionCard,
  StatTile,
  GroupHeading,
  Divider,
  CombatPopupSelect,
} from './CombatUI';
import { AnnualCard } from './combat-annual-card';
import { CampStrip } from './cb-camp-strip';
import { CbCampCharts } from './cb-camp-charts';
import { CbVariants } from './cb-variants';
import type { CombatVariant } from '../../../engines/combat/combat-variants';
import { CbCampMeasurementsCard } from './cb-camp-measurements';
import { CbFightWeekCard } from './cb-fight-week';
import { CbFightJournalCard } from './cb-fight-journal-card';
import { CbPlanFactCard } from './cb-plan-fact';
import { CbWhyPanel, CbExerciseWhy } from './cb-why-panel';
import {
  cbExerciseName,
  cbSwapCandidates,
  combatCue,
  combatStatus,
} from '../../../engines/combat/combat-builder.engine';
import { combatToNutritionPayload } from '../../../engines/combat/combat-integration.engine';
import { formatCombatWarmup } from '../../../engines/combat/combat-warmup.engine';
import { formatCombatFightSimLine } from '../../../engines/combat/combat-fight-sim.engine';
import { ffmFromProfile } from '../../../engines/combat/combat-measurements.engine';

/** RU-подпись интерференции внезаловой нагрузки (в плане/сводке не сырой EN). */
function interferenceRu(v: string | undefined | null): string {
  if (v === 'high') return 'высокая';
  if (v === 'medium') return 'умеренная';
  if (v === 'low') return 'низкая';
  return String(v || '');
}

/** G2: подпись %1RM по сетап (топ-сет 100 и бэкофф 90 → «90–100% 1ПМ»). */
function pctBadgeLabel(ex: { pct?: number; workSets?: Array<{ pct?: number }> }): string | null {
  const pcts = (ex.workSets || [])
    .map((s) => s.pct)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p));
  if (!pcts.length) return typeof ex.pct === 'number' ? `${ex.pct}% 1ПМ` : null;
  const lo = Math.min(...pcts);
  const hi = Math.max(...pcts);
  return lo === hi ? `${lo}% 1ПМ` : `${lo}–${hi}% 1ПМ`;
}
/** G15: целевая скорость — только у сетов, где есть реальный %1RM и профиль движения.
 *  Подпись агрегирует min–max по сетам (топ-сет и бэкоффы), как `% 1ПМ`. */
function velocityBadgeLabel(ex: { workSets?: Array<{ targetVelocity?: number }> }): string | null {
  const velocities = (ex.workSets || [])
    .map((s) => s.targetVelocity)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!velocities.length) return null;
  const lo = Math.min(...velocities);
  const hi = Math.max(...velocities);
  const fmt = (v: number) => v.toFixed(2);
  return lo === hi ? `v ${fmt(lo)} м/с` : `v ${fmt(lo)}–${fmt(hi)} м/с`;
}
import { useProfileSection } from '../../../core/profile-manager';
import { combatMesocycleSummary } from '../../../engines/combat/combat-mesocycle';
import type { DiaryTrendCB } from '../../../engines/combat/combat-diary.engine';
import { admitCombatExercise } from '../../../engines/combat/combat-selection';
import {
  buildCombatPrintHtml,
  buildCombatPlanIcs,
  downloadCombatCsv,
  downloadCombatIcs,
  printCombatPlan,
  printCombatSessionPlan,
} from '../../../engines/combat/combat-print.engine';
import { downloadCombatXlsx } from '../../../engines/combat/combat-xlsx.engine';
import {
  buildCombatDayCardFilename,
  buildCombatDayCardQrDataUrl,
  buildCombatDayCardQrPayload,
  renderCombatDayCardToDataUrl,
} from '../../../engines/combat/combat-day-card.engine';
import {
  copyOrShareText,
  dataUrlToFile,
  saveBlobApk,
  saveTextFileApk,
  shareOutcomeLabel,
} from '../../../core/apk-share';
import { buildCombatPlanJson } from '../../../engines/combat/combat-storage';
import { combatExplanationSummary } from '../../../engines/combat/combat-explanations';
import { weightCutNutritionForWeek } from '../../../engines/combat/combat-weight-cut.engine';
import { buildMealSchedule } from '../../../engines/combat/combat-meal-schedule';
import { weekGroupSets, inCombatGroup } from '../../../engines/combat/combat-groups';
import { ruCount, RU_SESSIONS } from '../../../engines/ru-plural';
import { READY_DISC_LABEL, READY_GOAL_LABEL, READY_LEVEL_LABEL } from '../../../engines/combat/combat-ready-programs';
import { COMBAT_PATTERNS } from '../../../engines/combat/combat-split-patterns';
import { combatPlanProgress } from '../../../engines/combat/combat-plan-progress';
import { combatFightSimFromPlan } from '../../../engines/combat/combat-round-timer';
// P0-5: таймер и меню весогонки грузятся по требованию (не раздувают основной чанк плана).
const CbRoundTimer = React.lazy(() => import('./cb-round-timer').then((m) => ({ default: m.CbRoundTimer })));
const CbWeightCutMenu = React.lazy(() => import('./cb-weight-cut-menu').then((m) => ({ default: m.CbWeightCutMenu })));
import { localIsoDate } from '../../../core/local-date';
import { useCombatI18n } from './combat-i18n';

type Props = {
  plan: CombatPlan;
  /** P0-2: неделя, которую раскрыть при загрузке (из origin/«Сегодня»). */
  initialWeek?: number | null;
  historyLen: number;
  onUndo: () => void;
  onUpdateEx: (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
  ) => void;
  onMoveEx: (wkIdx: number, day: number, exId: string, dir: -1 | 1) => void;
  /** P1-5: drag&drop-перестановка (кнопки ↑/↓ остаются как клавиатурная альтернатива). */
  onReorderEx?: (wkIdx: number, day: number, fromId: string, toId: string) => void;
  /** P1-4: открыть упражнение в библиотеке планировщика. */
  onOpenExerciseLibrary?: (exerciseId: string) => void;
  onSwapEx: (wkIdx: number, day: number, exId: string, newId: string) => void;
  // годовой + экспорт (опционально прокидываются из конструктора)
  annual?: any;
  annualWeeks?: number;
  setAnnualWeeks?: (n: number) => void;
  annualCycles?: number;
  setAnnualCycles?: (n: number) => void;
  competitionName?: string;
  setCompetitionName?: (s: string) => void;
  competitionDate?: string;
  setCompetitionDate?: (s: string) => void;
  competitionWeight?: string;
  setCompetitionWeight?: (s: string) => void;
  competitionPriority?: 'main' | 'secondary';
  setCompetitionPriority?: (p: 'main' | 'secondary') => void;
  startDate?: string;
  outside?: any;
  outsideMetrics?: any;
  diaryLoad?: number | null;
  acwr?: { ratio: number; zone: string } | null;
  msg?: string;
  setMsg?: (s: string) => void;
  onBuildATR?: () => void;
  onAddCompetition?: () => void;
  onRemoveCompetition?: (id: string) => void;
  onRemoveAnnual?: () => void;
  annualCyclesHint?: number;
  onPrintAnnual?: () => void;
  onDownloadIcs?: () => void;
  onExportProgram?: (p?: CombatPlan, variant?: CombatVariant) => void;
  /** G1: запуск сессии из плана — публикация недели и открытие плеера на дне.
   *  Для показанного A/B-варианта передаётся его id/имя: программа сохраняется
   *  под id варианта, а id самого плана не переписывается. */
  onStartSession?: (req: { week: number; day: number; plan?: CombatPlan; programId?: string; title?: string }) => void;
  /** Э5.2: сборка/печать/загрузка планов блоков года. */
  onBuildPlans?: () => void;
  onPrintBlock?: (block: any) => void;
  onLoadBlock?: (block: any) => void;
  /** C-P1-6: пересборка остатка цикла — прошедшие недели сохраняются. */
  onReplanRemainder?: () => void;
  /** C-P2-6: после синхронизации журнала боёв с годовым планом — обновить год в UI. */
  onAnnualRefresh?: () => void;
};

/* Карта качества шея/хват/core по неделям — переиспользуется в шаге «Качество» */
export const CbQualityMap: React.FC<{ plan: CombatPlan }> = ({ plan }) => (
  <SectionCard icon="✦" title="Карта качества" subtitle="Сеты/нед vs MEV/MRV — шея/хват/core" accent>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {(['neck', 'grip', 'core'] as const).map((kind) => (
        <div
          key={kind}
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 0.5,
              textTransform: 'uppercase',
              color: kind === 'neck' ? '#a78bfa' : kind === 'grip' ? '#ffa502' : '#2ed573',
              minWidth: 48,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 11 }}>{kind === 'neck' ? '🦴' : kind === 'grip' ? '✊' : '🌀'}</span>
            {kind === 'neck' ? 'Шея' : kind === 'grip' ? 'Хват' : 'Core'}
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
            {plan.weeksData.map((wk) => {
              let sets = 0;
              if (kind === 'neck') sets = weekGroupSets(wk.sessions, 'neck');
              if (kind === 'grip') sets = weekGroupSets(wk.sessions, 'grip');
              if (kind === 'core')
                sets =
                  weekGroupSets(wk.sessions, 'core_anti') +
                  wk.sessions.reduce(
                    (s, sess) =>
                      s +
                      sess.exercises
                        .filter((e) => e.id === 'suitcase_carry' && !inCombatGroup(e.id, 'core_anti'))
                        .reduce((a, e) => a + e.sets, 0),
                    0,
                  );
              let col = '#a78bfa';
              if (kind === 'core') col = sets < 4 ? '#ffa502' : sets <= 10 ? '#a78bfa' : '#ffa502';
              else {
                const lm = getCombat(plan.level, kind as any);
                const st = lm
                  ? sets < lm.mev
                    ? 'below'
                    : sets <= lm.mav
                      ? 'optimal'
                      : sets <= lm.mrv
                        ? 'high'
                        : 'over'
                  : 'optimal';
                col = st === 'below' ? '#ffa502' : st === 'optimal' ? '#a78bfa' : st === 'high' ? '#ffa502' : '#ff4757';
              }
              return (
                <span
                  key={wk.week}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: col + '14',
                    border: `0.5px solid ${col}2e`,
                    color: col,
                    fontSize: 11,
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  Н{wk.week} · <Highlight color={col}>{sets}</Highlight>
                  {wk.deload ? ' · разгрузка' : (wk as any).taper ? ' · тапер' : ''}
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
    <div
      style={{
        fontSize: 11,
        color: TEXT_3,
        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
        padding: '6px 10px',
        borderRadius: 8,
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
      }}
    >
      <Highlight color="var(--accent-purple, #a78bfa)">Фиолетовый</Highlight> оптимум ·{' '}
      <Highlight color="var(--warning, #ffa502)">янтарь</Highlight> недобор ·{' '}
      <Highlight color="var(--warning, #ffa502)">жёлтый</Highlight> высоко ·{' '}
      <Highlight color="var(--danger, #ff4757)">красный</Highlight> перебор
    </div>
  </SectionCard>
);

/* Кросс-мезо карта: что привнесла прогрессия из прошлого плана (движок был немым) */
export const CbMesoCard: React.FC<{ prev: CombatPlan | null; nextInput: any }> = ({ prev, nextInput }) => {
  const lines = combatMesocycleSummary(prev, nextInput);
  return (
    <SectionCard
      icon="🔗"
      title="Кросс-мезоцикл"
      subtitle={prev ? `от плана ${prev.weeks}нед · ${prev.patternId}` : 'первый цикл'}
      accent
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {lines.map((l, i) => (
          <div
            key={i}
            style={{
              fontSize: 11,
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              lineHeight: 1.45,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {l}
          </div>
        ))}
      </div>
    </SectionCard>
  );
};

const CB_TREND_RU: Record<string, string> = {
  neck: 'Шея',
  grip: 'Хват',
  legs: 'Ноги',
  push: 'Жим',
  pull: 'Тяга',
  rotational: 'Ротация',
  core: 'Кор',
};

/** PRO-7: подписи модальностей кондиции — только фактически собранные. */
const CONDITIONING_RU: Record<string, string> = {
  alactic: 'Alactic',
  lactic: 'Lactic',
  aerobic: 'Aerobic',
};
const CONDITIONING_REF: Record<string, { color: string; text: string }> = {
  alactic: { color: '#a78bfa', text: 'Alactic 8×10с' },
  lactic: { color: '#ff4757', text: 'Lactic 5×3′' },
  aerobic: { color: 'var(--accent-cyan, #38bdf8)', text: 'Aerobic 40′ Zone2' },
};

/** C-P1-1: подпись режима готовой программы в блоке источника. */
const CB_SOURCE_MODE_RU: Record<string, string> = {
  faithful: 'точно по шаблону',
  adapted: 'адаптировано под атлета',
};

/* Дневник: e1RM-тренды групп из реального лога (были видны только движку) */
export const CbDiaryCard: React.FC<{ trends: DiaryTrendCB[] | null }> = ({ trends }) => {
  if (!trends || !trends.length) return null;
  return (
    <SectionCard icon="📊" title="Дневник — тренды групп" subtitle="e1RM 28д vs пред. 28д · из вашего лога" accent>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {trends.map((t) => {
          const col = t.changePct <= -5 ? '#ff4757' : t.changePct < 0 ? '#ffa502' : '#2ed573';
          const badge = t.changePct <= -5 ? 'слабо' : t.changePct < 0 ? 'плато' : 'рост';
          return (
            <span
              key={t.group}
              style={{
                padding: '6px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: `${col}14`,
                border: `0.5px solid ${col}44`,
                color: 'var(--text, #f8fafc)',
                fontSize: 11,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {CB_TREND_RU[t.group] || t.group}{' '}
              <Highlight color={col}>{t.changePct > 0 ? `+${t.changePct}` : t.changePct}%</Highlight> · {badge} ·{' '}
              {t.recentMax}/{t.prevMax}
            </span>
          );
        })}
      </div>
    </SectionCard>
  );
};

export const CombatPlanView: React.FC<Props> = ({
  plan,
  initialWeek,
  historyLen,
  onUndo,
  onUpdateEx,
  onMoveEx,
  onReorderEx,
  onOpenExerciseLibrary,
  onSwapEx,
  annual,
  annualWeeks,
  setAnnualWeeks,
  annualCycles,
  setAnnualCycles,
  competitionName,
  setCompetitionName,
  competitionDate,
  setCompetitionDate,
  competitionWeight,
  setCompetitionWeight,
  competitionPriority,
  setCompetitionPriority,
  startDate,
  outside,
  outsideMetrics,
  diaryLoad,
  acwr,
  msg,
  setMsg,
  onBuildATR,
  onAddCompetition,
  onRemoveCompetition,
  onRemoveAnnual,
  annualCyclesHint,
  onPrintAnnual,
  onDownloadIcs,
  onExportProgram,
  onStartSession,
  onBuildPlans,
  onPrintBlock,
  onLoadBlock,
  onReplanRemainder,
  onAnnualRefresh,
}) => {
  const { L } = useCombatI18n();
  const [timerOpen, setTimerOpen] = React.useState(false);
  /** P2-5: открытая QR-панель карточки дня (ключ `нед-день`, чтобы не смешивать сессии). */
  const [qrCard, setQrCard] = React.useState<{ key: string; payload: string; img: string } | null>(null);
  const [dragEx, setDragEx] = React.useState<{ wk: number; day: number; id: string } | null>(null);
  const [expandedWeek, setExpandedWeek] = React.useState<number | null>(
    initialWeek && initialWeek >= 1 ? initialWeek - 1 : 0,
  );
  React.useEffect(() => {
    if (initialWeek != null && initialWeek >= 1) setExpandedWeek(initialWeek - 1);
  }, [initialWeek]);
  const [openSess, setOpenSess] = React.useState<Record<string, boolean>>({});
  const [restored, setRestored] = React.useState<CombatVariant | null>(null);
  /** PRO-7: раскладка КБЖУ — 4 или 5 приёмов (печать/xlsx остаются на 4). */
  const [mealCount, setMealCount] = React.useState<4 | 5>(4);
  const shown = restored?.plan || plan;
  // 25.12: человекочитаемые подписи и HUD прогресса для верха плана.
  const discLabel = READY_DISC_LABEL[shown.discipline as keyof typeof READY_DISC_LABEL] || shown.discipline;
  const goalLabel = READY_GOAL_LABEL[shown.goal as keyof typeof READY_GOAL_LABEL] || shown.goal;
  const levelLabel = READY_LEVEL_LABEL[shown.level as keyof typeof READY_LEVEL_LABEL] || shown.level;
  const patternLabel = COMBAT_PATTERNS.find((p) => p.id === shown.patternId)?.name || shown.patternId;
  const planHud = combatPlanProgress(shown, localIsoDate());
  // PRO-6 (BLOCKER): лист замены обязан проходить тот же admit-гейт, что и сборка,
  // иначе lowImpactMode обходится одним тапом. Контекст — из снимка показанного плана.
  const admitCtx = React.useMemo(() => {
    const snap: any = shown.inputSnapshot || {};
    return {
      excludedExercises: snap.excludedExercises,
      age: snap.age,
      injuries: snap.injuries,
      mobilityRestrictions: snap.mobilityRestrictions,
      avoidAxialLoad: snap.avoidAxialLoad,
      equipment: snap.equipment,
      lowImpactMode: snap.lowImpactMode,
    };
  }, [shown]);
  const doMsg = (m: string) => {
    setMsg?.(m);
    setTimeout(() => setMsg?.(''), 2200);
  };
  // P1-9: правка в режиме просмотра варианта выходит из просмотра — иначе рендер
  // показывал restored, а мутировался live-план («показано ≠ правится»)
  const exitRestoredForEdit = () => {
    if (restored) {
      setRestored(null);
      doMsg('↩ Просмотр варианта закрыт — правка идёт в текущий план');
    }
  };
  const updEx = (w: number, d: number, id: string, p: Partial<{ weight: number; reps: string; rir: number }>) => {
    exitRestoredForEdit();
    onUpdateEx(w, d, id, p);
  };
  const movEx = (w: number, d: number, id: string, dir: -1 | 1) => {
    exitRestoredForEdit();
    onMoveEx(w, d, id, dir);
  };
  const swpEx = (w: number, d: number, id: string, nid: string) => {
    exitRestoredForEdit();
    onSwapEx(w, d, id, nid);
  };
  const sessOpen = (wk: number, day: number, idx: number) => openSess[`${wk}-${day}`] ?? idx === 0;
  // №1: заблокированный план (errors) нельзя выгружать ни в каком виде — канон isCombatPlanBlocked из finalize
  const blocked = isCombatPlanBlocked(shown);
  // PRO-4: пустая неделя кондиции имеет РАЗНУЮ причину — «внезал покрывает»
  // верно только для авто; явный режим и off обязаны называть себя.
  const condMode = String((shown.inputSnapshot as any)?.conditioningMode ?? 'auto');
  // PRO-7: заголовок/подпись кондиции называют фактический union модальностей
  // собранного плана. Раньше всегда писали про три, даже при одном режиме.
  const condModalities = React.useMemo(() => {
    const set = new Set<string>();
    const weeks = ((shown as any).conditioning?.sessions || []) as any[][];
    for (const week of weeks) {
      for (const s of week || []) {
        const m = String(s?.modality || '').toLowerCase();
        if (m) set.add(m);
      }
    }
    return [...set];
  }, [shown]);
  const condTitle = condModalities.length
    ? `Кондиция — ${ruCount(condModalities.length, ['система', 'системы', 'систем'] as const)}`
    : 'Кондиция';
  const condModalityLabel = condModalities.map((m) => CONDITIONING_RU[m] ?? m).join(' / ');
  const blockedTitle = blocked ? 'Сначала исправьте ошибки' : undefined;
  const blockedDim = blocked ? ({ opacity: 0.4 } as const) : {};
  // C-P1-6: пересборка остатка — только когда есть колбэк, план не заблокирован и недель ≥ 2.
  const replanDisabled = !onReplanRemainder || blocked || shown.weeks < 2;
  const replanTitle = !onReplanRemainder
    ? 'Пересборка остатка недоступна на этом экране'
    : blocked
      ? blockedTitle
      : shown.weeks < 2
        ? 'Нужно минимум 2 недели'
        : 'Прожитые и текущая недели сохраняются; пересборка — со следующей недели';

  // Авто-входы для скринингов (8.4/8.8). Раньше карточка считала их по null и
  // всегда показывала «нет данных» — блоки LEA и теплового протокола были мертвы.
  //   kcal  — канон проекта: combatToNutritionPayload (потребление из плана);
  //   ffmKg — из профиля: вес × (1 − %жира), и только если %жира правдоподобен;
  //   trainingKcal/cat2Flags/heatSessions — НЕ выводятся ни из чего, вводятся руками.
  const [personal] = useProfileSection('personal');
  const autoKcal = React.useMemo(() => {
    try {
      return combatToNutritionPayload(shown).kcal ?? null;
    } catch {
      return null;
    }
  }, [shown]);
  const autoFfm = React.useMemo(
    () => ffmFromProfile(personal?.weight ?? null, personal?.bodyFat ?? null),
    [personal?.weight, personal?.bodyFat],
  );

  return (
    <div className="combat-planview ath-scope" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Верхняя панель действий */}
      <div
        className="cb-plan-actions"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            className="cb-plan-undo"
            onClick={onUndo}
            disabled={historyLen === 0}
            style={{
              padding: '8px 12px',
              minHeight: 44,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              fontSize: 11,
              fontWeight: 800,
              cursor: historyLen ? 'pointer' : 'default',
              background: historyLen ? 'rgba(167,139,250,0.14)' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
              color: historyLen ? 'var(--accent-purple, #a78bfa)' : 'var(--text, #f8fafc)',
              border: `1px solid ${historyLen ? 'rgba(167,139,250,0.28)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
            }}
          >
            ↩ Отменить {historyLen ? `(${historyLen})` : ''}
          </button>
          <span className="cb-plan-hist" style={{ fontSize: 11, color: TEXT_3, fontWeight: 700 }}>
            История {historyLen}/10
          </span>
          <button
            type="button"
            data-cb="plan-round-timer"
            aria-expanded={timerOpen}
            onClick={() => setTimerOpen((v) => !v)}
            style={{ ...BTN_SMALL, minHeight: 44, padding: '8px 12px', fontSize: 12 }}
          >
            ⏱ {L('Таймер раунда', 'Round timer')}
          </button>
        </div>
        {msg && (
          <span
            className="cb-plan-msg"
            style={{
              fontSize: 11,
              color: 'var(--text, #f8fafc)',
              background: 'rgba(167,139,250,0.14)',
              padding: '5px 10px',
              borderRadius: 20,
              border: '1px solid rgba(167,139,250,0.22)',
            }}
          >
            {msg}
          </span>
        )}
      </div>

      {/* P1-6: round-timer / режим перчаток — из боевой кондиции/структурного боя плана. */}
      {timerOpen && (
        <React.Suspense
          fallback={
            <div data-cb="round-timer-loading" style={{ fontSize: 12, color: TEXT_3, padding: '10px 4px' }}>
              {L('Загрузка таймера…', 'Loading timer…')}
            </div>
          }
        >
          <CbRoundTimer
            fightSim={combatFightSimFromPlan(shown)}
            title={L('Таймер раунда', 'Round timer')}
            onClose={() => setTimerOpen(false)}
          />
        </React.Suspense>
      )}

      {/* Отчёт — Apple glass + Highlights + StatTiles */}
      <div className="cb-plan-summary">
        <SectionCard
          icon="📋"
          title={L('Сводка плана', 'Plan summary')}
          subtitle={`${discLabel} · ${goalLabel} · ${levelLabel} · ${shown.weeks} ${L('нед', 'wk')}`}
          accent
        >
          <div
            className="cb-plan-stats"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px,1fr))', gap: 8 }}
          >
            <StatTile
              label={L('Недель', 'Weeks')}
              value={String(shown.weeks)}
              color="var(--accent-purple, #a78bfa)"
              sub={patternLabel}
              icon="📅"
            />
            <StatTile
              label={L('Сессий', 'Sessions')}
              value={String(shown.weeksData.reduce((a, w) => a + w.sessions.length, 0))}
              color="var(--accent-purple, #a78bfa)"
              sub={L('за цикл', 'per cycle')}
              icon="🗓️"
            />
            <StatTile
              label={L('Сетов', 'Sets')}
              value={String(shown.weeksData.reduce((a, w) => a + (w.totalSets || 0), 0))}
              color="var(--accent-purple, #a78bfa)"
              sub={L('за цикл', 'per cycle')}
              icon="📊"
            />
            <StatTile
              label={L('Тоннаж', 'Tonnage')}
              value={`${Math.round(shown.weeksData.reduce((a, w) => a + ((w as any).totalTonnage || 0), 0) / 1000)}${L('т', 't')}`}
              color="var(--accent-purple, #a78bfa)"
              sub={L('за цикл', 'per cycle')}
              icon="⚖️"
            />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.12)" border="rgba(167,139,250,0.22)">
              {discLabel}
            </Badge>
            <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.12)" border="rgba(167,139,250,0.22)">
              {goalLabel}
            </Badge>
            <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.12)" border="rgba(167,139,250,0.22)">
              {levelLabel}
            </Badge>
            <Badge>{patternLabel}</Badge>
            {(shown.inputSnapshot as any)?.fightDate && (
              <Badge color="var(--danger, #ff4757)" bg="rgba(239,68,68,0.10)" border="rgba(239,68,68,0.18)">
                🏁 бой {(shown.inputSnapshot as any).fightDate}
              </Badge>
            )}
          </div>
          <div
            data-cb="plan-hud"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 11 }}>
              <b style={{ color: 'var(--text, #f8fafc)' }}>
                {planHud.status === 'active'
                  ? L(
                      `Неделя ${planHud.currentWeek} из ${planHud.totalWeeks} · день ${planHud.dayIndex} из ${planHud.totalDays}`,
                      `Week ${planHud.currentWeek} of ${planHud.totalWeeks} · day ${planHud.dayIndex} of ${planHud.totalDays}`,
                    )
                  : planHud.status === 'finished'
                    ? L('План завершён', 'Plan completed')
                    : planHud.status === 'not_started'
                      ? `${L('Старт', 'Starts')} ${planHud.startDate}`
                      : L('Дата старта не задана', 'Start date not set')}
              </b>
              <span style={{ color: TEXT_3, fontWeight: 700 }}>
                {planHud.daysToFight != null
                  ? `${L('до боя', 'to fight')} ${Math.max(0, planHud.daysToFight)} ${L('дн.', 'd')} · `
                  : ''}
                {planHud.percent}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Прогресс плана"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={planHud.percent}
              style={{ height: 6, borderRadius: 999, background: 'var(--surface-3, #202733)', overflow: 'hidden' }}
            >
              <div
                style={{
                  width: `${Math.max(0, Math.min(100, planHud.percent))}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: 'var(--accent-purple, #a78bfa)',
                }}
              />
            </div>
            {planHud.currentPhase && (
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                <Badge>{ruLabel(PHASE_RU, planHud.currentPhase)}</Badge>
                {planHud.currentDeload && <Badge color="var(--warning, #ffa502)">Разгрузка</Badge>}
                {planHud.currentTaper && <Badge color="var(--info, #1e90ff)">Тапер</Badge>}
                {planHud.currentTestWeek && <Badge color="var(--accent-pink, #f472b6)">🧪 Тест</Badge>}
              </div>
            )}
          </div>
          <CampStrip plan={shown} expandedWeek={expandedWeek} onPickWeek={setExpandedWeek} />
          <React.Suspense fallback={null}>
            <CbWeightCutMenu plan={shown} />
          </React.Suspense>
          {shown.outsideMetrics && (
            <InfoBanner tone={shown.outsideMetrics.interference === 'high' ? 'warn' : 'info'}>
              <Highlight
                color={
                  shown.outsideMetrics.interference === 'high'
                    ? 'var(--warning, #ffa502)'
                    : 'var(--accent-purple, #a78bfa)'
                }
              >
                {shown.outsideMetrics.weeklyLoad} load
              </Highlight>{' '}
              → объём <Highlight>×{shown.outsideMetrics.volumeMultiplier}</Highlight> ·{' '}
              {interferenceRu(shown.outsideMetrics.interference)}
            </InfoBanner>
          )}
          {(shown.inputSnapshot as any)?.weightCutProtocol && (
            <SectionCard
              icon="⚖️"
              title="Весогонка — питание по неделям"
              subtitle="ISSN 2025 · клик — скопировать КБЖУ"
              accent
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {shown.weeksData.map((wk) => {
                  const proto = (shown.inputSnapshot as any).weightCutProtocol;
                  // Масса — только реальные данные: выдуманные 80 кг давали
                  // правдоподобные макросы для спортсмена, которого нет.
                  const rawBw = Number(
                    (shown.inputSnapshot as any).bodyweightKg ?? (shown.inputSnapshot as any).bodyweight,
                  );
                  const bw = Number.isFinite(rawBw) && rawBw > 30 ? rawBw : null;
                  const sex = (shown.inputSnapshot as any).sex || 'male';
                  const nut = weightCutNutritionForWeek(wk.week, shown.weeks, proto, bw ?? undefined, sex);
                  return (
                    <div
                      key={wk.week}
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        padding: '8px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Highlight
                        color={
                          wk.deload
                            ? 'var(--warning, #ffa502)'
                            : (wk as any).taper
                              ? 'var(--info, #1e90ff)'
                              : 'var(--accent-purple, #a78bfa)'
                        }
                      >
                        Нед {wk.week}
                      </Highlight>
                      {nut.kcal != null ? (
                        <>
                          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                            {nut.kcal} ккал · P{nut.proteinG} C{nut.carbsG} · {nut.waterMl}мл · Na{nut.sodiumMg}мг
                          </span>
                          <span style={{ fontSize: 10, color: TEXT_3 }}>{nut.notes.slice(0, 1).join(' ')}</span>
                          <button
                            onClick={async () => {
                              const text = `${nut.kcal} ккал P${nut.proteinG} C${nut.carbsG} W${nut.waterMl} Na${nut.sodiumMg}`;
                              const outcome = await copyOrShareText(text, 'План единоборств');
                              doMsg(`Нед ${wk.week} — КБЖУ: ${shareOutcomeLabel(outcome)}`);
                            }}
                            style={{ ...BTN_SMALL, padding: '5px 10px', fontSize: 11 }}
                          >
                            ⎙ Копировать
                          </button>
                        </>
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                          Укажите вес тела в антропометрии — макросы весогонки не рассчитаны
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              {(() => {
                const proto = (shown.inputSnapshot as any)?.weightCutProtocol;
                const rawBw = Number(
                  (shown.inputSnapshot as any)?.bodyweightKg ?? (shown.inputSnapshot as any)?.bodyweight,
                );
                const bw = Number.isFinite(rawBw) && rawBw > 30 ? rawBw : null;
                const sex = (shown.inputSnapshot as any)?.sex || 'male';
                const nut = weightCutNutritionForWeek(1, shown.weeks, proto, bw ?? undefined, sex);
                if (nut.kcal == null || nut.proteinG == null || nut.carbsG == null) return null;
                // weightCutNutritionForWeek собирает ккал как P*4 + C*4 + F*9,
                // поэтому остаток калорий — это жир; процент «из головы» не нужен.
                const fatG = Math.round((nut.kcal - nut.proteinG * 4 - nut.carbsG * 4) / 9);
                const meal = buildMealSchedule({
                  kcal: nut.kcal,
                  proteinG: nut.proteinG,
                  carbsG: nut.carbsG,
                  fatG,
                  meals: mealCount,
                });
                if (!meal) return null;
                return (
                  <div
                    data-cb="meal-schedule"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      marginTop: 4,
                      padding: '10px 12px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      background: 'rgba(167,139,250,0.08)',
                      border: '0.5px solid rgba(167,139,250,0.22)',
                    }}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <Highlight color="var(--accent-purple, #a78bfa)">Раскладка КБЖУ по приёмам — неделя 1</Highlight>
                      <div data-cb="meal-count" style={{ marginLeft: 'auto', minWidth: 132 }}>
                        <CombatPopupSelect
                          label="Приёмов"
                          value={String(mealCount)}
                          onChange={(v) => setMealCount(v === '5' ? 5 : 4)}
                          options={[
                            { id: '4', label: '4 приёма', desc: 'базовая раскладка' },
                            { id: '5', label: '5 приёмов', desc: 'с послетренировочным' },
                          ]}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {meal.slots.map((slot) => (
                        <div
                          key={slot.id}
                          data-cb="meal-slot"
                          data-id={slot.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 11,
                            color: 'var(--text, #f8fafc)',
                            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                            padding: '6px 8px',
                            borderRadius: 8,
                          }}
                        >
                          <span>
                            {slot.time} · {slot.title}
                          </span>
                          <span>
                            {slot.kcal} ккал · P{slot.proteinG} C{slot.carbsG} F{slot.fatG}
                          </span>
                        </div>
                      ))}
                    </div>
                    <span style={{ fontSize: 10, color: TEXT_3 }}>{meal.note}</span>
                  </div>
                );
              })()}
              <InfoBanner tone="info">
                Кнопка копирует строку макросов в буфер обмена — вставьте её в планировщик питания вручную
                (автоприменения нет)
              </InfoBanner>
            </SectionCard>
          )}
          {shown.source && (
            <div
              data-cb="plan-source"
              className="cb-plan-source"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                background: 'rgba(167,139,250,0.07)',
                padding: '8px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '0.5px solid rgba(167,139,250,0.22)',
                lineHeight: 1.45,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                Источник программы
              </div>
              <div style={{ fontWeight: 700 }}>
                {shown.source.kind === 'ready_template' || shown.source.templateName || shown.source.templateId
                  ? shown.source.templateName || shown.source.templateId || 'Готовая программа'
                  : 'Генерация по данным'}
              </div>
              {shown.source.author && (
                <div style={{ color: TEXT_3 }}>
                  Автор: <span style={{ color: 'var(--text, #f8fafc)' }}>{shown.source.author}</span>
                </div>
              )}
              {shown.source.mode && CB_SOURCE_MODE_RU[shown.source.mode] && (
                <div style={{ color: TEXT_3 }}>
                  Режим: <span style={{ color: 'var(--text, #f8fafc)' }}>{CB_SOURCE_MODE_RU[shown.source.mode]}</span>
                </div>
              )}
              {shown.source.notes?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {shown.source.notes.map((n, i) => (
                    <div key={i} style={{ color: TEXT_3 }}>
                      • {n}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}
          {shown.rationale?.length ? (
            <div
              style={{
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                padding: '8px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                lineHeight: 1.45,
              }}
            >
              {shown.rationale.slice(0, 3).map((r, i) => (
                <div key={i} style={{ display: 'flex', gap: 6 }}>
                  <span style={{ color: 'var(--accent-purple, #a78bfa)' }}>•</span>
                  <span>{r}</span>
                </div>
              ))}
            </div>
          ) : null}
          {(() => {
            const fact = (shown.rationale || []).find((r) => r.startsWith('Тапер-факт:'));
            return fact ? (
              <InfoBanner tone="info">
                <Highlight color="var(--info, #1e90ff)">🏁 Тапер</Highlight> {fact.replace(/^Тапер-факт:\s*/, '')}
              </InfoBanner>
            ) : null;
          })()}
          <CbWhyPanel plan={shown} />
          <details
            style={{
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <summary
              style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)', cursor: 'pointer' }}
            >
              📄 Подробный отчёт (текст)
            </summary>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                whiteSpace: 'pre-wrap',
                marginTop: 8,
                lineHeight: 1.5,
              }}
            >
              {buildCombatReport(shown)}
            </div>
          </details>
        </SectionCard>
      </div>

      {shown.validation?.errors?.length ? (
        <div
          className="cb-plan-errors"
          style={{
            background: 'rgba(239,68,68,0.08)',
            border: '0.5px solid rgba(239,68,68,0.24)',
            borderRadius: 'var(--ath-radius, 14px)',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            ⛔ Сборка заблокирована ({shown.validation.errors.length}) — до врача/исправления
          </div>
          {shown.validation.errors.map((e, i) => (
            <div key={i} style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
              • {e}
            </div>
          ))}
        </div>
      ) : null}
      {shown.validation?.warnings.map((w, i) => (
        <InfoBanner key={i} tone="warn">
          {w}
        </InfoBanner>
      ))}

      {restored && (
        <div data-cb="variant-shown" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <InfoBanner tone="warn">Показан сохранённый вариант — текущая сборка скрыта.</InfoBanner>
          <button
            onClick={() => setRestored(null)}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              background: 'var(--surface-3, #202733)',
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            ↩ К текущей сборке
          </button>
        </div>
      )}

      {/* Недели */}
      {shown.weeksData.map((wk) => {
        const isOpen = expandedWeek === wk.week - 1;
        const tone = (PHASE_RU as any)[wk.phase]
          ? wk.deload
            ? '#ffa502'
            : (wk as any).taper
              ? '#38bdf8'
              : '#a78bfa'
          : '#a78bfa';
        return (
          <div
            key={wk.week}
            className="cb-plan-week"
            data-open={isOpen ? 'true' : 'false'}
            style={{
              background: isOpen ? 'var(--surface-2, #181d26)' : 'var(--surface-1, #12161d)',
              borderRadius: 'var(--ath-radius, 14px)',
              border: `1px solid ${tone}30`,
              borderLeft: `4px solid ${tone}`,
              overflow: 'hidden',
            }}
          >
            <button
              onClick={() => setExpandedWeek(isOpen ? null : wk.week - 1)}
              className="cb-plan-weekhead"
              aria-expanded={isOpen}
              aria-controls={`cb-wk-${wk.week}`}
              aria-label={`Неделя ${wk.week}${wk.deload ? ' · разгрузка' : (wk as any).taper ? ' · тапер' : ''}`}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                background: 'var(--surface-2, #181d26)',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left' as const,
                minHeight: 64,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                <span
                  className="cb-plan-weeknum"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: tone,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--accent-contrast, #06281c)',
                    fontWeight: 900,
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {wk.week}
                </span>
                <div className="cb-plan-weektitle" style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}>
                    Неделя {wk.week} · {ruLabel(PHASE_RU, wk.phase)}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--text, #f8fafc)',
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
                    {wk.inSeason ? (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(167,139,250,0.15)',
                          color: 'var(--accent-purple, #a78bfa)',
                          border: '1px solid rgba(167,139,250,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        в сезоне
                      </span>
                    ) : null}
                    {wk.postFight ? (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(34,197,94,0.15)',
                          color: 'var(--success, #2ed573)',
                          border: '1px solid rgba(34,197,94,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        после боя
                      </span>
                    ) : null}
                    {wk.deload && !wk.postFight ? (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(245,158,11,0.15)',
                          color: 'var(--warning, #ffa502)',
                          border: '1px solid rgba(245,158,11,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        разгрузка
                      </span>
                    ) : (wk as any).taper ? (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(96,165,250,0.15)',
                          color: 'var(--info, #1e90ff)',
                          border: '1px solid rgba(96,165,250,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        тапер
                      </span>
                    ) : null}
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {wk.totalSets} сетов
                      {(wk as any).totalTonnage ? ` · ${((wk as any).totalTonnage / 1000).toFixed(1)}т` : ''} ·{' '}
                      {ruCount(wk.sessions.length, RU_SESSIONS)}
                    </span>
                  </div>
                </div>
              </div>
              <span
                className="cb-plan-weekchev"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'var(--surface-3, #202733)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 14,
                  flexShrink: 0,
                  transition: 'transform 0.2s',
                  transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                }}
              >
                ▼
              </span>
            </button>

            {!isOpen && (
              <div
                className="cb-plan-weekchips"
                style={{ padding: '0 12px 12px', display: 'flex', gap: 6, flexWrap: 'wrap' }}
              >
                {wk.sessions.map((s) => (
                  <span
                    key={s.day}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {SESSION_TAG_RU[s.sessionTag] || s.sessionTag} · {s.exercises.length}упр
                  </span>
                ))}
              </div>
            )}

            {isOpen && (
              <div
                id={`cb-wk-${wk.week}`}
                className="cb-plan-weekbody"
                style={{
                  padding: '8px 10px',
                  borderTop: `1px solid ${tone}15`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    className="cb-plan-copyweek"
                    onClick={async () => {
                      const txt = wk.sessions
                        .map((s) => {
                          const warm = formatCombatWarmup(s.warmup);
                          return (
                            `${s.sessionTag} (${s.character}) д${s.day}:\n` +
                            (warm ? `  ${warm.text}\n` : '') +
                            s.exercises
                              .map((e) => {
                                const cue = combatCue(e);
                                const status = combatStatus(e);
                                return `  ${e.name} ${e.sets}x${e.reps} ${e.weight ? e.weight + 'кг' : ''} RIR${e.rir} ${e.tempo} отдых${e.restSeconds}с${cue ? ' // ' + cue : ''}${status ? ' // ' + status : ''}`;
                              })
                              .join('\n')
                          );
                        })
                        .join('\n\n');
                      const outcome = await copyOrShareText(
                        `Неделя ${wk.week} ${wk.phase}\n` + txt,
                        'План единоборств',
                      );
                      doMsg(`Неделя ${wk.week} — ${shareOutcomeLabel(outcome)}`);
                    }}
                    style={{
                      ...BTN_SMALL,
                      padding: '6px 10px',
                      fontSize: 11,
                      background: 'var(--surface-3, #202733)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    ⎙ Копировать неделю
                  </button>
                </div>

                {wk.sessions.map((sess, si) => {
                  const sOpen = sessOpen(wk.week, sess.day, si);
                  const warm = formatCombatWarmup(sess.warmup);
                  return (
                    <div
                      key={sess.day}
                      className="cb-plan-sess"
                      data-open={sOpen ? 'true' : 'false'}
                      style={{
                        background: 'var(--surface-1, #12161d)',
                        border: `1px solid ${tone}30`,
                        borderLeft: `4px solid ${tone}`,
                        borderRadius: 'var(--ath-radius, 14px)',
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        onClick={() => setOpenSess((s) => ({ ...s, [`${wk.week}-${sess.day}`]: !sOpen }))}
                        aria-expanded={sOpen}
                        className="cb-plan-sesshead-btn"
                        style={{
                          width: '100%',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '14px 16px',
                          background: 'var(--surface-2, #181d26)',
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left' as const,
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                          <span
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              background: tone,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--accent-contrast, #06281c)',
                              fontWeight: 900,
                              fontSize: 14,
                              flexShrink: 0,
                            }}
                          >
                            {sess.day}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}
                            >
                              День {sess.day} · {SESSION_TAG_RU[sess.sessionTag] || sess.sessionTag}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text, #f8fafc)',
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
                                  sess.exercises.reduce((a, e) => a + e.workSets.length * (e.restSeconds || 75), 0) /
                                    60,
                                )}
                                ′ отдыха
                              </span>
                            </div>
                          </div>
                        </div>
                        <span
                          aria-hidden
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            background: 'var(--surface-3, #202733)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--text, #f8fafc)',
                            fontSize: 14,
                            flexShrink: 0,
                            transition: 'transform 0.2s',
                            transform: sOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                          }}
                        >
                          ▼
                        </span>
                      </button>

                      {sOpen && (
                        <div
                          style={{
                            padding: '8px 10px',
                            borderTop: `1px solid ${tone}15`,
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          {/* G1: «Выполнить» публикует ровно эту неделю и открывает плеер
                              на этом дне. Без колбэка (просмотр вне конструктора) — disabled. */}
                          <button
                            className="cb-plan-start-sess"
                            data-cb="cb-plan-start"
                            onClick={() =>
                              onStartSession?.({
                                week: wk.week,
                                day: sess.day,
                                plan: shown,
                                // Показанный A/B-вариант: программа сохраняется под
                                // его id, plan.id и id сессий остаются прежними.
                                ...(restored ? { programId: restored.id, title: restored.name } : {}),
                              })
                            }
                            disabled={!onStartSession || blocked}
                            title={
                              blocked
                                ? blockedTitle
                                : onStartSession
                                  ? 'Открыть эту сессию в плеере'
                                  : 'Запуск недоступен на этом экране'
                            }
                            style={{
                              ...BTN_PRIMARY,
                              width: '100%',
                              minHeight: 44,
                              padding: '10px 14px',
                              marginBottom: 8,
                              fontSize: 13,
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              opacity: !onStartSession || blocked ? 0.4 : 1,
                              cursor: !onStartSession || blocked ? 'default' : 'pointer',
                            }}
                          >
                            ▶ Выполнить
                          </button>
                          {/* G12: карточка ровно этой сессии — разминка, сеты построчно,
                              техника и отдых. Экспорт-грид не трогаем. */}
                          <button
                            className="cb-plan-print-sess"
                            data-cb="cb-plan-print-sess"
                            onClick={async () => {
                              const payload = buildCombatDayCardQrPayload(shown, wk.week, sess.day) || '';
                              const qr = payload
                                ? { dataUrl: await buildCombatDayCardQrDataUrl(payload), payload }
                                : undefined;
                              const ok = await printCombatSessionPlan(shown, wk.week, sess.day, qr);
                              doMsg(ok ? 'Печать сессии открыта' : 'Печать сессии недоступна');
                            }}
                            disabled={blocked}
                            title={blocked ? blockedTitle : 'Распечатать только эту сессию'}
                            style={{
                              ...BTN,
                              width: '100%',
                              minHeight: 44,
                              padding: '10px 14px',
                              marginBottom: 8,
                              fontSize: 13,
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              ...blockedDim,
                            }}
                          >
                            🖨 Печать сессии
                          </button>
                          {/* P2-5: PNG-карточка дня (локальный canvas → АПК-слой) и QR/текст дня. */}
                          <div data-cb="cb-plan-card-actions" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                            <button
                              className="cb-plan-png-card"
                              data-cb="cb-plan-png-card"
                              onClick={() => {
                                const url = renderCombatDayCardToDataUrl(shown, wk.week, sess.day);
                                const file = url
                                  ? dataUrlToFile(url, buildCombatDayCardFilename(shown, wk.week, sess.day))
                                  : null;
                                if (!file) {
                                  doMsg(
                                    L(
                                      'PNG-карточка недоступна на этом устройстве',
                                      'PNG card is unavailable on this device',
                                    ),
                                  );
                                  return;
                                }
                                void saveBlobApk(file.name, file).then((outcome) => {
                                  doMsg(
                                    outcome === 'failed'
                                      ? L('PNG-карточка не сохранена', 'PNG card was not saved')
                                      : L('🖼 PNG-карточка дня готова', '🖼 Day PNG card ready'),
                                  );
                                });
                              }}
                              disabled={blocked}
                              title={blocked ? blockedTitle : 'Сохранить карточку дня как PNG'}
                              style={{
                                ...BTN,
                                flex: 1,
                                minHeight: 44,
                                padding: '10px 12px',
                                fontSize: 13,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                ...blockedDim,
                              }}
                            >
                              🖼 PNG-карточка
                            </button>
                            <button
                              className="cb-plan-qr-card"
                              data-cb="cb-plan-qr-card"
                              onClick={async () => {
                                const key = `${wk.week}-${sess.day}`;
                                const payload = buildCombatDayCardQrPayload(shown, wk.week, sess.day) || '';
                                if (!payload) {
                                  doMsg('QR-карточка недоступна для этой сессии');
                                  return;
                                }
                                const img = await buildCombatDayCardQrDataUrl(payload);
                                setQrCard({ key, payload, img });
                              }}
                              disabled={blocked}
                              title={blocked ? blockedTitle : 'Показать QR/текст карточки дня'}
                              style={{
                                ...BTN,
                                flex: 1,
                                minHeight: 44,
                                padding: '10px 12px',
                                fontSize: 13,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                ...blockedDim,
                              }}
                            >
                              🔗 QR дня
                            </button>
                          </div>
                          {qrCard && qrCard.key === `${wk.week}-${sess.day}` && (
                            <div
                              className="cb-plan-qr-panel"
                              data-cb="cb-plan-qr-panel"
                              style={{
                                display: 'flex',
                                gap: 10,
                                alignItems: 'center',
                                marginBottom: 8,
                                padding: '8px 10px',
                                borderRadius: 10,
                                border: '1px solid var(--border, rgba(255,255,255,0.12))',
                                background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
                              }}
                            >
                              {qrCard.img ? (
                                <img
                                  src={qrCard.img}
                                  width={140}
                                  height={140}
                                  alt="QR карточки дня"
                                  style={{ background: '#fff', padding: 6, borderRadius: 8, flexShrink: 0 }}
                                />
                              ) : (
                                <span style={{ fontSize: 11, color: TEXT_3 }}>
                                  {L('QR недоступен — используйте текст', 'QR unavailable — use the text')}
                                </span>
                              )}
                              <div style={{ minWidth: 0 }}>
                                <p
                                  data-cb="cb-plan-qr-payload"
                                  style={{ margin: '0 0 6px', fontSize: 11, lineHeight: 1.45, wordBreak: 'break-word' }}
                                >
                                  {qrCard.payload}
                                </p>
                                <button
                                  type="button"
                                  data-cb="cb-plan-qr-copy"
                                  onClick={() => {
                                    void copyOrShareText(qrCard.payload, 'BodyBuildHealth · карточка дня').then(
                                      (outcome) => doMsg(`QR-текст: ${shareOutcomeLabel(outcome)}`),
                                    );
                                  }}
                                  style={{
                                    ...BTN_SMALL,
                                    minHeight: 44,
                                    padding: '6px 10px',
                                    fontSize: 12,
                                  }}
                                >
                                  📋 {L('Копировать текст', 'Copy text')}
                                </button>
                              </div>
                            </div>
                          )}
                          {/* G5: разминка сессии — текст без контролов; маркеры `cb-plan-*` не меняются. */}
                          {warm && (
                            <div
                              className="cb-plan-warmup"
                              data-cb="cb-plan-warmup"
                              style={{
                                fontSize: 11,
                                lineHeight: 1.45,
                                color: 'var(--text, #f8fafc)',
                                opacity: 0.85,
                                background: 'rgba(96,165,250,0.07)',
                                borderLeft: '2px solid rgba(96,165,250,0.30)',
                                padding: '6px 8px',
                                borderRadius: 6,
                                marginBottom: 8,
                              }}
                            >
                              {warm.text}
                            </div>
                          )}
                          {sess.exercises.map((ex, exIdx) => (
                            <div
                              key={ex.id}
                              className="cb-plan-ex"
                              data-cb="ex-drag"
                              draggable={!blocked}
                              aria-grabbed={dragEx?.id === ex.id}
                              title={L(
                                'Перетащите, чтобы изменить порядок (или кнопки ↑/↓)',
                                'Drag to reorder (or use ↑/↓ buttons)',
                              )}
                              onDragStart={(e) => {
                                if (blocked) return;
                                const payload = { wk: wk.week - 1, day: sess.day, id: ex.id };
                                setDragEx(payload);
                                try {
                                  e.dataTransfer?.setData('text/plain', JSON.stringify(payload));
                                  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                                } catch {
                                  /* некоторые WebView не дают dataTransfer — drag живёт на state */
                                }
                              }}
                              onDragOver={(e) => {
                                if (!blocked && dragEx && dragEx.wk === wk.week - 1 && dragEx.day === sess.day) {
                                  e.preventDefault();
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (blocked || !dragEx || dragEx.id === ex.id) {
                                  setDragEx(null);
                                  return;
                                }
                                if (dragEx.wk === wk.week - 1 && dragEx.day === sess.day && onReorderEx) {
                                  onReorderEx(dragEx.wk, dragEx.day, dragEx.id, ex.id);
                                }
                                setDragEx(null);
                              }}
                              onDragEnd={() => setDragEx(null)}
                              style={{
                                padding: '10px 12px',
                                marginBottom: 8,
                                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border:
                                  dragEx?.id === ex.id
                                    ? '1px dashed var(--accent-purple, #a78bfa)'
                                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                opacity: dragEx?.id === ex.id ? 0.72 : 1,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                <span
                                  style={{
                                    minWidth: 22,
                                    height: 22,
                                    borderRadius: '50%',
                                    background: 'rgba(167,139,250,0.16)',
                                    color: 'var(--accent-purple, #a78bfa)',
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
                                      color: 'var(--text, #f8fafc)',
                                      lineHeight: 1.25,
                                      letterSpacing: '-0.2px',
                                    }}
                                  >
                                    {ex.name}
                                  </div>
                                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: 'rgba(167,139,250,0.12)',
                                        color: 'var(--accent-purple, #a78bfa)',
                                        border: '0.5px solid rgba(167,139,250,0.25)',
                                      }}
                                    >
                                      {ex.sets}×{ex.reps}
                                    </span>
                                    {ex.holdSeconds != null ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(34,197,94,0.10)',
                                          color: 'var(--success, #2ed573)',
                                          border: '0.5px solid rgba(34,197,94,0.22)',
                                        }}
                                      >
                                        холд {ex.holdSeconds}с
                                      </span>
                                    ) : null}
                                    {ex.weight ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        }}
                                      >
                                        {ex.weight} кг
                                      </span>
                                    ) : ex.provenanceSource === 'combat-test-week' ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(251,191,36,0.12)',
                                          color: 'var(--warning, #ffa502)',
                                          border: '0.5px solid rgba(251,191,36,0.28)',
                                        }}
                                      >
                                        вписать вес
                                      </span>
                                    ) : null}
                                    {pctBadgeLabel(ex) ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(59,130,246,0.12)',
                                          color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                                          border: '0.5px solid rgba(59,130,246,0.25)',
                                        }}
                                      >
                                        {pctBadgeLabel(ex)}
                                      </span>
                                    ) : null}
                                    {velocityBadgeLabel(ex) ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(14,165,233,0.12)',
                                          color: 'var(--accent-cyan, #38bdf8)',
                                          border: '0.5px solid rgba(14,165,233,0.25)',
                                        }}
                                        title="Целевая скорость по профилю движения при этом %1RM"
                                      >
                                        {velocityBadgeLabel(ex)}
                                      </span>
                                    ) : null}
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                        color: 'var(--text, #f8fafc)',
                                        opacity: 0.85,
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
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
                                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                        color: 'var(--text, #f8fafc)',
                                        opacity: 0.7,
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      }}
                                    >
                                      {ex.tempo} · {ex.restSeconds}с
                                    </span>
                                    {ex.comment?.includes('Тапер') ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(96,165,250,0.10)',
                                          color: 'var(--info, #1e90ff)',
                                          border: '0.5px solid rgba(96,165,250,0.22)',
                                        }}
                                      >
                                        тапер
                                      </span>
                                    ) : null}
                                    {ex.comment?.includes('Весогонка') ? (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(245,158,11,0.10)',
                                          color: 'var(--warning, #ffa502)',
                                          border: '0.5px solid rgba(245,158,11,0.22)',
                                        }}
                                      >
                                        весогонка
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>

                              <div
                                className="cb-plan-exgrid"
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '1fr 1fr 1fr auto',
                                  gap: 6,
                                  alignItems: 'center',
                                  marginTop: 8,
                                }}
                              >
                                <input
                                  aria-label="вес"
                                  type="number"
                                  value={ex.weight}
                                  onChange={(e) =>
                                    updEx(wk.week - 1, sess.day, ex.id, { weight: Number(e.target.value) || 0 })
                                  }
                                  placeholder="вес"
                                  style={{
                                    ...INPUT,
                                    padding: '8px 6px',
                                    fontSize: 12,
                                    textAlign: 'center',
                                    minHeight: 44,
                                    borderRadius: 8,
                                  }}
                                />
                                <input
                                  aria-label="повторы"
                                  type="text"
                                  value={ex.reps}
                                  onChange={(e) => updEx(wk.week - 1, sess.day, ex.id, { reps: e.target.value })}
                                  placeholder="повт"
                                  style={{
                                    ...INPUT,
                                    padding: '8px 6px',
                                    fontSize: 12,
                                    textAlign: 'center',
                                    minHeight: 44,
                                    borderRadius: 8,
                                  }}
                                />
                                <input
                                  aria-label="RIR"
                                  type="number"
                                  min={0}
                                  max={5}
                                  value={ex.rir}
                                  onChange={(e) =>
                                    updEx(wk.week - 1, sess.day, ex.id, { rir: Number(e.target.value) || 0 })
                                  }
                                  style={{
                                    ...INPUT,
                                    padding: '8px 6px',
                                    fontSize: 12,
                                    textAlign: 'center',
                                    minHeight: 44,
                                    borderRadius: 8,
                                  }}
                                />
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button
                                    aria-label="вверх"
                                    onClick={() => movEx(wk.week - 1, sess.day, ex.id, -1)}
                                    className="cb-plan-move"
                                    style={{
                                      width: 44,
                                      height: 44,
                                      borderRadius: 8,
                                      background: 'var(--surface-3, #202733)',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      color: 'var(--text, #f8fafc)',
                                      cursor: 'pointer',
                                      fontSize: 14,
                                    }}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    aria-label="вниз"
                                    onClick={() => movEx(wk.week - 1, sess.day, ex.id, 1)}
                                    className="cb-plan-move"
                                    style={{
                                      width: 44,
                                      height: 44,
                                      borderRadius: 8,
                                      background: 'var(--surface-3, #202733)',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      color: 'var(--text, #f8fafc)',
                                      cursor: 'pointer',
                                      fontSize: 14,
                                    }}
                                  >
                                    ↓
                                  </button>
                                </div>
                              </div>
                              <div style={{ marginTop: 6 }}>
                                <CombatPopupSelect
                                  label="Замена"
                                  value={ex.id}
                                  onChange={(v) => {
                                    if (v !== ex.id) swpEx(wk.week - 1, sess.day, ex.id, v);
                                  }}
                                  options={[
                                    { id: ex.id, label: `${cbExerciseName(ex.id)} · текущий` },
                                    // G8: замена по паттерну движения, а не только по узкой
                                    // STRICT-группе (шея/хват/ротация/плио). Порядок и admit —
                                    // внутри cbSwapCandidates; фильтр ниже — второй рубеж PRO-6.
                                    ...cbSwapCandidates(ex.id, admitCtx)
                                      .filter((id) => id !== ex.id && admitCombatExercise(id, admitCtx))
                                      .map((id) => ({ id, label: cbExerciseName(id) })),
                                  ]}
                                />
                              </div>

                              {/* G6: техника (подсказка) и статус (делод/тапер/весогонка/конфликт/щадящий)
                                  — раздельные строки: comment больше не смешивает их. */}
                              {combatCue(ex) && (
                                <div
                                  className="cb-plan-cue"
                                  style={{
                                    fontSize: 11,
                                    color: 'var(--accent-purple, #a78bfa)',
                                    background: 'rgba(139,92,246,0.07)',
                                    borderLeft: '2px solid rgba(167,139,250,0.35)',
                                    padding: '6px 8px',
                                    borderRadius: 6,
                                    marginTop: 6,
                                  }}
                                >
                                  🧭 {combatCue(ex)}
                                </div>
                              )}
                              {combatStatus(ex) && (
                                <div
                                  className="cb-plan-status"
                                  style={{
                                    fontSize: 11,
                                    color: 'var(--warning, #ffa502)',
                                    background: 'rgba(245,158,11,0.07)',
                                    borderLeft: '2px solid rgba(245,158,11,0.32)',
                                    padding: '6px 8px',
                                    borderRadius: 6,
                                    marginTop: 6,
                                  }}
                                >
                                  ⚑ {combatStatus(ex)}
                                </div>
                              )}
                              <CbExerciseWhy ex={ex} plan={shown} week={wk.week} />
                              {onOpenExerciseLibrary && (
                                <button
                                  type="button"
                                  data-cb="cb-ex-library"
                                  onClick={() => onOpenExerciseLibrary(ex.id)}
                                  style={{
                                    ...BTN_SMALL,
                                    minHeight: 44,
                                    marginTop: 6,
                                    alignSelf: 'flex-start',
                                    padding: '8px 12px',
                                    fontSize: 12,
                                  }}
                                >
                                  📚 {L('В библиотеку упражнений', 'Open in exercise library')}
                                </button>
                              )}
                              {ex.warmupSets && ex.warmupSets.length > 0 && (
                                <div
                                  style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', opacity: 0.7, marginTop: 6 }}
                                >
                                  Разминка: {ex.warmupSets.map((s) => `${s.reps}×${s.weight}кг`).join(' → ')} → рабочие
                                </div>
                              )}
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                                {ex.workSets.map((s, setIdx) => (
                                  <span
                                    key={setIdx}
                                    data-ss="set-row"
                                    style={{
                                      fontSize: 11,
                                      fontFamily: 'ui-monospace, monospace',
                                      padding: '3px 8px',
                                      borderRadius: 5,
                                      background: 'rgba(167,139,250,0.10)',
                                      color: 'var(--accent-purple, #a78bfa)',
                                      border: '0.5px solid rgba(167,139,250,0.25)',
                                    }}
                                  >
                                    {setIdx + 1}. {s.reps}×{s.weight ? `${s.weight}кг` : '—'} RIR{s.rir}
                                    {s.holdSeconds != null ? ` холд ${s.holdSeconds}с` : ''}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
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

      <details
        className="cb-plan-analytics"
        data-cb="plan-analytics"
        style={{
          borderRadius: 'var(--ath-radius, 14px)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          background: 'var(--surface-1, #12161d)',
          padding: '0 10px',
        }}
      >
        <summary
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: 'var(--accent-purple, #a78bfa)',
            cursor: 'pointer',
            padding: '12px 0',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {L(
            '📊 Аналитика и лагерь: кондиция, качество, графики, замеры, журнал (нажмите, чтобы раскрыть)',
            '📊 Analytics & camp: conditioning, quality, charts, measurements, journal (tap to expand)',
          )}
        </summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 10 }}>
          {/* Карта качества — Apple с Highlights */}
          <CbQualityMap plan={shown} />

          <CbPlanFactCard plan={shown} />

          <CbCampCharts plan={shown} />
          <CbVariants
            plan={shown}
            onRestore={(variant) => {
              setRestored(variant);
              setExpandedWeek(0);
              doMsg('↩ Вариант показан');
            }}
            onMsg={doMsg}
          />
          <CbCampMeasurementsCard
            plan={shown}
            sleepHours={((shown.inputSnapshot as any)?.sleepHours ?? null) as number | null}
            kcal={autoKcal}
            ffmKg={autoFfm}
          />
          <CbFightWeekCard plan={shown} />
          <CbFightJournalCard plan={shown} onSynced={onAnnualRefresh} />

          {diaryLoad != null && (
            <InfoBanner tone={diaryLoad > 30 ? 'warn' : 'info'}>
              Дневник: нагрузка 7д ≈ {diaryLoad} {diaryLoad > 30 ? '— высоко, рассмотрите лёгкую неделю' : '— норма'}{' '}
              {acwr ? `· ACWR ${acwr.ratio} · ${acwr.zone}` : ''}
            </InfoBanner>
          )}

          {/* Кондиция — Apple: только фактически собранные модальности */}
          {(shown as any).conditioning && (
            <SectionCard
              icon="🏃"
              title={condTitle}
              subtitle={`Вне зала ${outside?.sessionsPerWeek ?? 0}× · объём ×${outsideMetrics?.volumeMultiplier ?? 1}`}
              accent
            >
              <GroupHeading
                icon="⚡️"
                text={condModalityLabel || 'модальности'}
                desc="Issurin ATR — кондиция по неделям"
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(shown as any).conditioning.sessions.map((week: any[], wi: number) => (
                  <div
                    key={wi}
                    style={{
                      fontSize: 11,
                      color: 'var(--text, #f8fafc)',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <Highlight color="var(--info, #1e90ff)">Нед {wi + 1}</Highlight>
                    <span style={{ fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                      {ruLabel(PHASE_RU, shown.weeksData[wi]?.phase)}
                    </span>
                    <span style={{ color: TEXT_3 }}>·</span>
                    {week.length ? (
                      week.map((s: any, si: number) => {
                        // G14: формат боя — отдельной строкой ПОД интервалами сессии
                        // (интервалы не заменяем); без блока рендер прежний.
                        const fightSimLine = formatCombatFightSimLine(s.fightSim);
                        return (
                          <div key={si} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <Highlight
                              color={
                                s.modality === 'alactic'
                                  ? 'var(--accent-purple, #a78bfa)'
                                  : s.modality === 'lactic'
                                    ? 'var(--danger, #ff4757)'
                                    : 'var(--accent-cyan, #38bdf8)'
                              }
                            >
                              {`${s.modality} ${s.durationMin}′ ${s.intervals || ''}`.trim()}
                            </Highlight>
                            {fightSimLine ? (
                              <span
                                data-cb="cond-fightsim"
                                style={{ fontSize: 10, color: TEXT_3, fontWeight: 700 }}
                                title={s.fightSim?.note || undefined}
                              >
                                {fightSimLine}
                              </span>
                            ) : null}
                            {fightSimLine && s.fightSim?.note ? (
                              <span style={{ fontSize: 9, lineHeight: 1.3, color: TEXT_3, opacity: 0.8 }}>
                                {s.fightSim.note}
                              </span>
                            ) : null}
                          </div>
                        );
                      })
                    ) : (
                      <span style={{ color: TEXT_3 }}>
                        {condMode === 'off'
                          ? 'кондиция выключена'
                          : condMode === 'aerobic' || condMode === 'alactic' || condMode === 'lactic'
                            ? `режим ${condMode}: в этой фазе нет`
                            : 'внезал покрывает'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {condModalities.length > 0 && (
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    background: 'rgba(59,130,246,0.08)',
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '0.5px solid rgba(59,130,246,0.14)',
                  }}
                >
                  {condModalities
                    .filter((m) => !!CONDITIONING_REF[m])
                    .map((m, i) => {
                      const ref = CONDITIONING_REF[m]!;
                      return (
                        <React.Fragment key={m}>
                          {i > 0 ? ' · ' : null}
                          <Highlight color={ref.color}>{ref.text}</Highlight>
                        </React.Fragment>
                      );
                    })}
                </div>
              )}
            </SectionCard>
          )}
        </div>
      </details>

      {/* Годовой — единый блок (общий с шагом «Экспорт» конструктора) */}
      {annual && onBuildATR && (
        <AnnualCard
          annual={annual}
          onBuildATR={onBuildATR}
          annualWeeks={annualWeeks}
          setAnnualWeeks={setAnnualWeeks}
          annualCycles={annualCycles}
          setAnnualCycles={setAnnualCycles}
          startDate={startDate}
          competitionName={competitionName}
          setCompetitionName={setCompetitionName}
          competitionDate={competitionDate}
          setCompetitionDate={setCompetitionDate}
          competitionWeight={competitionWeight}
          setCompetitionWeight={setCompetitionWeight}
          competitionPriority={competitionPriority}
          setCompetitionPriority={setCompetitionPriority}
          onAddCompetition={onAddCompetition}
          onRemoveCompetition={onRemoveCompetition}
          onRemoveAnnual={onRemoveAnnual}
          annualCyclesHint={annualCyclesHint}
          onPrintAnnual={onPrintAnnual}
          onDownloadIcs={onDownloadIcs}
          onBuildPlans={onBuildPlans}
          onPrintBlock={onPrintBlock}
          onLoadBlock={onLoadBlock}
        />
      )}

      {/* Экспорт — Apple glass */}
      <div className="cb-plan-export">
        <SectionCard icon="📤" title="Экспорт и шаринг" subtitle="Печать · CSV · ICS · в программу">
          {blocked && (
            <div
              className="cb-export-blocked"
              style={{
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                background: 'rgba(239,68,68,0.08)',
                padding: '8px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '0.5px solid rgba(239,68,68,0.24)',
              }}
            >
              ⛔ Экспорт заблокирован — сначала исправьте ошибки выше (план с мед-флагами нельзя выгружать даже на
              бумагу)
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <button
              type="button"
              data-cb="replan-remainder"
              onClick={() => onReplanRemainder?.()}
              disabled={replanDisabled}
              title={replanTitle}
              style={{
                ...BTN,
                minHeight: 44,
                opacity: replanDisabled ? 0.4 : 1,
                cursor: replanDisabled ? 'default' : 'pointer',
              }}
            >
              ♻ Пересобрать остаток
            </button>
            <span style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
              Прожитые и текущая недели сохраняются; пересборка — со следующей недели
            </span>
          </div>
          <GroupHeading icon="⎙" text="Копировать и печать" desc="Быстрый обмен" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 8 }}>
            <button
              onClick={async () => {
                const outcome = await copyOrShareText(buildCombatReport(shown), 'План единоборств');
                doMsg(shareOutcomeLabel(outcome));
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              ⎙ Копировать
            </button>
            <button
              type="button"
              data-cb="copy-why"
              onClick={async () => {
                const outcome = await copyOrShareText(combatExplanationSummary(shown), 'Объяснения плана');
                doMsg(shareOutcomeLabel(outcome));
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              🧠 Объяснения
            </button>
            <button
              onClick={async () => {
                const ok = await printCombatPlan(shown);
                if (ok) {
                  doMsg('Печать открыта');
                  return;
                }
                // ПРО-5: печать/попап недоступны — отдаём HTML плана через АПК-слой (было: копия в буфер)
                const outcome = await copyOrShareText(buildCombatPrintHtml(shown), 'План единоборств');
                doMsg(`Печать недоступна — HTML: ${shareOutcomeLabel(outcome)}`);
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              🖨 Печать
            </button>
            <button
              onClick={() => onExportProgram?.(shown, restored ?? undefined)}
              style={{ ...BTN_PRIMARY, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              ✦ В программу
            </button>
          </div>
          <Divider />
          <GroupHeading icon="📊" text="Файлы" desc="CSV для Excel · ICS для календаря" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 8 }}>
            <button
              onClick={async () => {
                const ok = await downloadCombatCsv(shown);
                doMsg(ok ? 'CSV сохранён' : 'Не удалось сохранить CSV');
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              📊 CSV
            </button>
            <button
              onClick={async () => {
                const ok = await downloadCombatXlsx(shown);
                doMsg(ok ? 'XLSX сохранён' : 'Не удалось сохранить XLSX');
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              📗 XLSX
            </button>
            <button
              onClick={async () => {
                const ok = await downloadCombatIcs(shown, startDate || null);
                if (ok) {
                  doMsg('ICS сохранён');
                  return;
                }
                // Файл не сохранён — отдаём календарь текстом через АПК-слой, а не теряем данные
                const outcome = await copyOrShareText(buildCombatPlanIcs(shown, startDate || null), 'План единоборств');
                doMsg(`ICS не сохранён — календарь: ${shareOutcomeLabel(outcome)}`);
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              📅 План .ics
            </button>
            <button
              type="button"
              data-cb="plan-json"
              onClick={async () => {
                const json = buildCombatPlanJson(shown);
                const outcome = await saveTextFileApk('combat-plan.json', json, 'application/json;charset=utf-8');
                if (outcome === 'failed') {
                  // Файл не сохранён — отдаём JSON текстом через АПК-слой, а не теряем бэкап
                  const fallback = await copyOrShareText(json, 'JSON плана');
                  doMsg(`JSON не сохранён — ${shareOutcomeLabel(fallback)}`);
                  return;
                }
                doMsg(`JSON: ${shareOutcomeLabel(outcome)}`);
              }}
              style={{ ...BTN, ...blockedDim }}
              disabled={blocked}
              title={blockedTitle}
            >
              🧾 JSON
            </button>
          </div>
          <div
            style={{
              fontSize: 11,
              color: TEXT_3,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              display: 'flex',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <Highlight>Экспорт</Highlight> — библиотека программ · печать · ICS · CSV
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
