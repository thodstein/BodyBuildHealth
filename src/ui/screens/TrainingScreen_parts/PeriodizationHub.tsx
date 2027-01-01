/** PeriodizationHub.tsx — унифицированный калькулятор с подвкладками.
 * Объединяет: Дизайнер, Прогрессия, Трекер, Микроциклы, Делод, Пик, Taper + Сплиты.
 * Сохраняет состояние дизайнера (undo/redo) между переключениями режимов.
 */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PeriodizationDesignerTab } from './PeriodizationDesignerTab';
import { TaperPlannerTab } from './TaperPlannerTab';
import { CompetitionPlansView } from './CompetitionPlansView';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import {
  ComplianceCard,
  ProgramLibraryList,
  RotationScheduleCard,
  RuleBuilderStage,
} from './StudioPeriodizationExtras';
import { ActionRow, EmptyState, Note, Worksheet } from './StudioKit';
import { ProgramCompare } from './StudioQualityExtras';
import { StudioGymSummaryCard } from './StudioGymSummaryCard';
import { copyOrShareText, saveTextFileApk } from '../../../core/apk-share';
import { cloneFromLibrary, loadUserPrograms, trySaveUserProgram } from '../../../engines/user-program/program-store';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import {
  buildProgramImport,
  isProgramExportWithinLimit,
  parseProgramExport,
  programExportFilename,
  serializeProgramExport,
} from '../../../engines/studios/program-export.engine';
import {
  importSharedProgram,
  parseProgramShareInput,
  readProgramShareFromLocation,
  shareBaseUrlFromLocation,
  tryBuildProgramShare,
} from '../../../engines/studios/program-share.engine';
import { cleanupEvictedPrograms, evictedNote } from './eviction-cleanup';
import { divisionForProgram, pickCompareSide, programToCompareSide } from './program-compare-side';
import { programForDivision } from './quality-hub-helpers';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { onPlRuntimeSaved } from '../../../core/pl-runtime-events';
import {
  buildPlanCompliance,
  pickComplianceProgram,
  PLAN_COMPLIANCE_LOW_PCT,
  readPlanComplianceInputs,
} from '../../../engines/studios/plan-compliance.engine';
import {
  formatProgressionDsl,
  parseProgressionDsl,
  presetProgressionRules,
  simulateProgression,
  type ProgressionRule,
} from '../../../engines/studios/progression-dsl.engine';
import { getAllPrograms, type FullProgram } from '../../../engines/complete-program-library.engine';
import { getProgramsV2 } from '../../../engines/studios/program-library-v2.engine';
import {
  applySessionMove,
  applySessionSkip,
  DEFAULT_WEEKDAYS,
  getRotationHistory,
  loadRotationSchedule,
  resolveRotationState,
  resolveScheduleState,
  saveRotationSchedule,
  type RotationSchedule,
} from '../../../engines/studios/rotation-schedule.engine';
import { localIsoDate } from '../../../core/local-date';
import { applyToPlanner } from './planner-bridge';

const ACCENT = 'var(--ts-signal, var(--warning, #f59e0b))';
const DIM = 'var(--ts-dim, var(--text-dim, rgba(248, 250, 252, 0.68)))';
const MODE_KEY = 'he_period_hub_mode_v1';
const CARD: React.CSSProperties = {
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  borderRadius: 12,
  padding: 12,
  marginBottom: 10,
};
type PeriodizationHubMode =
  'designer' | 'progression' | 'tracker' | 'micro' | 'deload' | 'taper' | 'splits' | 'history';

const MODE_DEFS: Array<{ m: PeriodizationHubMode; label: string; icon: string; desc: string }> = [
  {
    m: 'designer',
    label: 'Дизайнер',
    icon: 'designer',
    desc: 'Единый дизайн: блоки + микро + делод + прогрессия + трекер',
  },
  { m: 'progression', label: 'Прогрессия', icon: 'progression', desc: 'Вид дизайна: кривая объёма/интенсивности' },
  { m: 'tracker', label: 'Трекер', icon: 'tracker', desc: 'Вид дизайна: факт vs план' },
  { m: 'micro', label: 'Микроциклы', icon: 'micro', desc: 'Вид дизайна: недельный план' },
  { m: 'deload', label: 'Делод', icon: 'deload', desc: 'Вид дизайна: делод-планировщик' },
  { m: 'taper', label: 'Тейпер/Пик', icon: 'taper', desc: 'PL 3 нед / BB 4 нед + шоу-пик' },
  { m: 'splits', label: 'Сплиты', icon: 'splits', desc: 'Вид дизайна: 9 сплитов' },
  { m: 'history', label: 'История', icon: 'history', desc: 'Сохранённые соревновательные циклы' },
];

type ProgramTransferStatus = { tone: 'danger' | 'neutral'; text: string } | null;

function showTransferToast(message: string, kind: 'success' | 'warning' | 'error' | 'info' = 'success'): void {
  try {
    (window as any).showToast?.(message, kind);
  } catch {
    /* toast необязателен */
  }
}

/** Сигнал другим студиям (Качество/Объём), что he_user_programs изменился. */
function notifyUserProgramsChanged(): void {
  try {
    if (typeof StorageEvent === 'function') {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_user_programs' }));
    } else {
      window.dispatchEvent(new Event('storage'));
    }
  } catch {
    try {
      window.dispatchEvent(new Event('storage'));
    } catch {
      /* SSR/тест без window */
    }
  }
}

/** Шаблон библиотеки (база или v2) по id; null — не найден. */
function findLibraryProgram(id: string): FullProgram | null {
  return getAllPrograms().find((p) => p.id === id) ?? getProgramsV2().find((p) => p.id === id) ?? null;
}

/** Названия тренировочных дней выбранной программы (не больше 7). */
function programDayLabels(program: UserProgram | null | undefined): string[] {
  if (!program) return [];
  const sessionNames = (sessions: Array<{ name?: string }> | undefined): string[] =>
    (sessions ?? []).map((s, i) => (typeof s?.name === 'string' && s.name.trim() ? s.name : `День ${i + 1}`));
  let names: string[] = [];
  if (program.bb) names = sessionNames(program.bb.weeks?.[0]?.sessions);
  else if (program.arm) names = sessionNames(program.arm.weeks?.[0]?.sessions);
  else if (program.combat) names = sessionNames(program.combat.weeks?.[0]?.sessions);
  else if (program.hybrid) names = sessionNames(program.hybrid.bbWeeks?.[0]?.sessions);
  else if (program.pl?.customWeeks?.[0]?.days) {
    names = program.pl.customWeeks[0].days.map((d, i) => (d?.name?.trim() ? d.name : `День ${i + 1}`));
  }
  const daysRaw = Number(program.meta?.daysPerWeek);
  const limit = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(7, Math.trunc(daysRaw)) : 7;
  if (names.length === 0 && limit > 0) {
    names = Array.from({ length: limit }, (_, i) => `День ${i + 1}`);
  }
  return names.slice(0, Math.max(0, limit));
}

function readFileAsText(file: Blob): Promise<string> {
  const maybeText = (file as { text?: () => Promise<string> }).text;
  if (typeof maybeText === 'function') return maybeText.call(file);
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('read failed'));
      reader.readAsText(file);
    } catch (err) {
      reject(err);
    }
  });
}

export const PeriodizationHub: React.FC<{ initialMode?: PeriodizationHubMode }> = ({ initialMode }) => {
  const [mode, setMode] = useState<PeriodizationHubMode>(() => {
    if (initialMode) return initialMode;
    try {
      const saved = localStorage.getItem(MODE_KEY) as PeriodizationHubMode | null;
      if (saved && MODE_DEFS.some((d) => d.m === saved)) return saved;
    } catch {
      /* ignore */
    }
    return 'designer';
  });
  const [taperView, setTaperView] = useState<'blocks' | 'calc'>('blocks');
  const [heroOpen, setHeroOpen] = useState(false);
  // L-Pd1: визуальный конструктор правил прогрессии + безопасный DSL (без eval).
  const [rules, setRules] = useState<ProgressionRule[]>(() => presetProgressionRules('linear'));
  const [showDsl, setShowDsl] = useState(false);
  const [dslText, setDslText] = useState(() => formatProgressionDsl(presetProgressionRules('linear')));
  const [dslErrors, setDslErrors] = useState<string[]>([]);
  const [rulePreset, setRulePreset] = useState<'linear' | 'greyskull' | 'double' | 'triple' | 'add_time'>('linear');
  const previewWeeks = useMemo(
    () =>
      simulateProgression(
        {
          weightKg: 100,
          repsTop: 8,
          sets: 3,
          weeklyReps: [
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 7],
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 8],
          ],
        },
        rules,
        8,
      ),
    [rules],
  );
  const updateRules = (next: ProgressionRule[]) => {
    setRules(next);
    setDslText(formatProgressionDsl(next));
    setDslErrors([]);
  };
  const pickRulePreset = (kind: typeof rulePreset) => {
    setRulePreset(kind);
    const preset = presetProgressionRules(kind);
    setRules(preset);
    setDslText(formatProgressionDsl(preset));
    setDslErrors([]);
  };
  const applyDslText = (text: string) => {
    setDslText(text);
    const parsed = parseProgressionDsl(text);
    setDslErrors(parsed.errors);
    if (parsed.errors.length === 0 && parsed.rules.length > 0) setRules(parsed.rules);
  };
  const programs = useMemo(
    () => [
      ...getAllPrograms().map((p) => ({
        id: p.id,
        name: p.name,
        goal: p.goal,
        level: p.level,
        daysPerWeek: p.daysPerWeek,
        weeks: p.durationWeeks,
        description: p.description,
        library: 'base' as const,
      })),
      ...getProgramsV2().map((p) => ({
        id: p.id,
        name: p.name,
        goal: p.goal,
        level: p.level,
        daysPerWeek: p.daysPerWeek,
        weeks: p.durationWeeks,
        description: p.description,
        library: 'v2' as const,
        sourceNote: p.sourceNote,
      })),
    ],
    [],
  );

  // L-Pd4: живая приверженность плану (план из программы/runtime против дневника).
  // Перечитываем сырые входы по storage/focus/сигналу runtime/he-intel-updated.
  const [dataTick, setDataTick] = useState(0);
  useEffect(() => {
    const bump = () => setDataTick((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === null ||
        e.key === 'he_pl_runtime' ||
        e.key === 'he_pl_runtime_src' ||
        e.key === 'he_workout_log_v2' ||
        e.key === 'he_user_programs'
      ) {
        bump();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      window.addEventListener('focus', bump);
      window.addEventListener('he-intel-updated', bump);
    }
    const offRuntime = onPlRuntimeSaved(bump);
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('focus', bump);
        window.removeEventListener('he-intel-updated', bump);
      }
      offRuntime();
    };
  }, []);

  const complianceInputs = useMemo(() => readPlanComplianceInputs(), [dataTick]);
  const complianceWeeks = useMemo(() => {
    const picked = pickComplianceProgram(complianceInputs.programs, complianceInputs.runtimeSrcRaw);
    // PL из шаблона цикла (sourceCycleId без customWeeks): недели синтезирует тот же
    // programForDivision + getCycleById, что и «Качество программы» (движок чистый).
    const program = picked ? programForDivision(picked, divisionForProgram(picked), (id) => getCycleById(id)) : null;
    return buildPlanCompliance({
      program,
      runtimeRaw: complianceInputs.runtimeRaw,
      runtimeSrcRaw: complianceInputs.runtimeSrcRaw,
      sessions: complianceInputs.sessions,
      today: complianceInputs.today,
    });
  }, [complianceInputs]);

  // Делод предлагаем ТОЛЬКО по завершённым неделям ниже 70%: текущая (in-progress)
  // неделя ещё идёт, её процент не повод резать объём.
  const lowFinishedWeeks = useMemo(
    () => complianceWeeks.filter((w) => w.finished && w.adherencePct < PLAN_COMPLIANCE_LOW_PCT),
    [complianceWeeks],
  );

  const suggestDeload = () => {
    const lowWeeks = complianceWeeks
      .filter((w) => w.finished && w.adherencePct < PLAN_COMPLIANCE_LOW_PCT)
      .map((w) => w.week);
    if (lowWeeks.length === 0) return;
    try {
      applyToPlanner({
        kind: 'deload',
        label: 'Делод по приверженности',
        data: { volumeMult: 0.5, rirShift: 2, weeks: lowWeeks },
      });
      (window as any).showToast?.(
        `📉 Делод предложен для недель ${lowWeeks.map((n) => `№${n}`).join(', ')} → планировщик`,
        'info',
      );
    } catch {
      /* мост планировщика недоступен — карточка остаётся видимой */
    }
  };

  // L-Pd3: ротации и гибкое расписание (дни недели / ротация A/B/C, переносы).
  const [rotationSchedule, setRotationSchedule] = useState<RotationSchedule>(() => loadRotationSchedule());
  const [rotationSaveFailed, setRotationSaveFailed] = useState(false);
  const todayIso = localIsoDate();
  const rotationProgram = useMemo(() => {
    const picked = pickComplianceProgram(complianceInputs.programs, complianceInputs.runtimeSrcRaw);
    return picked ? programForDivision(picked, divisionForProgram(picked), (id) => getCycleById(id)) : null;
  }, [complianceInputs]);
  const rotationDays = useMemo(() => programDayLabels(rotationProgram), [rotationProgram]);
  const rotationTotalDays = Math.max(1, rotationDays.length);
  const rotationState = useMemo(
    () => resolveScheduleState(rotationSchedule, rotationTotalDays, todayIso),
    [rotationSchedule, rotationTotalDays, todayIso],
  );
  const rotationHistory = useMemo(() => getRotationHistory(rotationSchedule, 3), [rotationSchedule]);

  const persistRotation = (next: RotationSchedule): void => {
    const saved = saveRotationSchedule(next);
    setRotationSchedule(saved.schedule);
    setRotationSaveFailed(!saved.ok);
    if (!saved.ok) showTransferToast('⚠ Не удалось сохранить расписание локально', 'warning');
  };

  const handleRotationModeChange = (nextMode: RotationSchedule['mode']): void => {
    if (rotationSchedule.mode === nextMode) return;
    if (nextMode === 'rotation') {
      const state = resolveRotationState(rotationSchedule.log, rotationTotalDays, todayIso);
      persistRotation({ ...rotationSchedule, mode: nextMode, activeDayIndex: state.nextDayIndex });
      return;
    }
    persistRotation({ ...rotationSchedule, mode: nextMode });
  };

  const handleRotationWeekdayChange = (dayIndex: number, weekday: number): void => {
    const list = Array.isArray(rotationSchedule.weekdays) ? [...rotationSchedule.weekdays] : [];
    // Заполняем пропуски до нужного индекса дефолтной сеткой (без «дыр» в массиве).
    for (let i = 0; i <= dayIndex; i += 1) {
      const current = list[i];
      if (typeof current !== 'number' || !Number.isInteger(current) || current < 0 || current > 6) {
        list[i] = DEFAULT_WEEKDAYS[i % DEFAULT_WEEKDAYS.length];
      }
    }
    list[dayIndex] = weekday;
    persistRotation({ ...rotationSchedule, weekdays: list });
  };

  const handleRotationMove = (newDateIso: string): boolean => {
    if (!newDateIso || newDateIso < todayIso) {
      showTransferToast('⚠ Дата переноса — не раньше сегодняшней', 'warning');
      return false;
    }
    const nextSession = { date: rotationState.nextDate || todayIso, dayIndex: rotationState.nextDayIndex };
    const applied = applySessionMove(rotationSchedule, nextSession, newDateIso);
    if (!applied) {
      showTransferToast('⚠ Не удалось перенести сессию: проверьте дату', 'warning');
      return false;
    }
    persistRotation(applied);
    showTransferToast(`Сессия перенесена на ${newDateIso}`, 'success');
    return true;
  };

  const handleRotationSkip = (): void => {
    const nextSession = { date: rotationState.nextDate || todayIso, dayIndex: rotationState.nextDayIndex };
    const applied = applySessionSkip(rotationSchedule, nextSession);
    persistRotation(applied);
    showTransferToast('Сессия пропущена — ротация продолжается со следующей', 'info');
  };

  // L-Pd2: клонирование v2-шаблона в редактируемую программу (clone → edit → apply).
  const handleCloneLibraryProgram = (id: string): void => {
    const source = findLibraryProgram(id);
    if (!source) return;
    const cloned = cloneFromLibrary(source);
    const saved = trySaveUserProgram(cloned, 'Клонировано из библиотеки v2');
    if (!saved.ok) {
      const message =
        saved.reason === 'invalid'
          ? '❌ Копия не сохранена: программа не прошла проверку формата'
          : '❌ Копия не сохранена: нет места в хранилище или оно недоступно';
      setTransferStatus({ tone: 'danger', text: message });
      showTransferToast(message, 'error');
      return;
    }
    const persisted = saved.programs.find((p) => p.meta.id === cloned.meta.id) ?? cloned;
    const evicted = saved.evictedIds ?? [];
    if (evicted.length) {
      try {
        cleanupEvictedPrograms(evicted);
      } catch {
        /* уборка сирот не должна отменять клонирование */
      }
      showTransferToast(
        `⚠ Лимит 30 программ: удалены старые программы (${evicted.length}) — история и точки очищены`,
        'warning',
      );
    }
    setExportId(persisted.meta.id);
    setCompareA(persisted.meta.id);
    setTransferStatus({
      tone: 'neutral',
      text: `Клонировано: ${persisted.meta.title} — сохранено в планировщике` + evictedNote(evicted),
    });
    showTransferToast(`✅ Копия сохранена: ${persisted.meta.title}`, 'success');
    refreshPrograms();
  };

  // L-Q3: сравнение двух сохранённых программ (A/B) на реальных данных.
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const savedPrograms = complianceInputs.programs;
  const compareIds = useMemo(() => savedPrograms.map((p) => p.meta.id), [savedPrograms]);
  const programOptions = useMemo(
    () =>
      savedPrograms.map((p) => ({
        id: p.meta.id,
        label: p.meta.title || 'Программа',
        desc: `${p.meta.daysPerWeek} дн/нед · ${p.meta.weeks} нед`,
      })),
    [savedPrograms],
  );
  const effectiveA = compareIds.includes(compareA) ? compareA : compareIds[0] || '';
  const fallbackB = compareIds.find((id) => id !== effectiveA) || '';
  const effectiveB = compareIds.includes(compareB) && compareB !== effectiveA ? compareB : fallbackB;
  const programA = savedPrograms.find((p) => p.meta.id === effectiveA) || null;
  const programB = savedPrograms.find((p) => p.meta.id === effectiveB) || null;
  const sideA = useMemo(
    () => programToCompareSide(programA, divisionForProgram(programA), programA?.meta?.level),
    [programA],
  );
  const sideB = useMemo(
    () => programToCompareSide(programB, divisionForProgram(programB), programB?.meta?.level),
    [programB],
  );
  // Одна и та же программа не может стоять с двух сторон: выбор A, равный текущей B,
  // меняет стороны местами (и наоборот).
  const pickCompare = (side: 'a' | 'b', v: string) => {
    const next = pickCompareSide(programOptions, effectiveA, effectiveB, side, v);
    setCompareA(next.aId);
    setCompareB(next.bId);
  };
  const pickCompareA = (v: string) => pickCompare('a', v);
  const pickCompareB = (v: string) => pickCompare('b', v);

  // L-Pd5 / L-Q4: офлайн-экспорт и импорт программы версионированным JSON.
  const [exportId, setExportId] = useState('');
  const [transferStatus, setTransferStatus] = useState<ProgramTransferStatus>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [shareStatus, setShareStatus] = useState<ProgramTransferStatus>(null);
  const [shareText, setShareText] = useState('');
  const [shareInput, setShareInput] = useState('');
  const [shareParsed, setShareParsed] = useState<UserProgram | null>(null);
  const [shareError, setShareError] = useState('');
  const [shareImportStatus, setShareImportStatus] = useState<ProgramTransferStatus>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  // P3-8: выбранная для экспорта программа могла быть удалена/вытеснена —
  // не подменяем её молча первой: сводим exportId к реально экспортируемой.
  const effectiveExportId = savedPrograms.some((p) => p.meta.id === exportId)
    ? exportId
    : savedPrograms[0]?.meta.id || '';
  const exportProgram = savedPrograms.find((p) => p.meta.id === effectiveExportId) || null;
  useEffect(() => {
    if (effectiveExportId !== exportId) setExportId(effectiveExportId);
  }, [effectiveExportId, exportId]);

  const refreshPrograms = () => {
    setDataTick((n) => n + 1);
    notifyUserProgramsChanged();
  };

  const runProgramImport = (text: string): void => {
    const parsed = parseProgramExport(text);
    if (!parsed.ok) {
      setTransferStatus({ tone: 'danger', text: parsed.error });
      showTransferToast(parsed.error, 'error');
      return;
    }
    const imported = buildProgramImport(parsed.program);
    const saved = trySaveUserProgram(imported, 'Импорт JSON (экспорт программы)');
    if (!saved.ok) {
      const message =
        saved.reason === 'invalid'
          ? '❌ Программа не импортирована: не прошла проверку формата'
          : '❌ Программа не импортирована: нет места в хранилище или оно недоступно';
      setTransferStatus({ tone: 'danger', text: message });
      showTransferToast(message, 'error');
      return;
    }
    const persisted = saved.programs.find((p) => p.meta.id === imported.meta.id) ?? imported;
    const evicted = saved.evictedIds ?? [];
    if (evicted.length) {
      try {
        cleanupEvictedPrograms(evicted);
      } catch {
        /* уборка сирот не должна отменять импорт */
      }
      showTransferToast(
        `⚠ Лимит 30 программ: удалены старые программы (${evicted.length}) — история и точки очищены`,
        'warning',
      );
    }
    const message = `✅ Программа импортирована: ${persisted.meta.title}`;
    setTransferStatus({ tone: 'neutral', text: message + evictedNote(evicted) });
    showTransferToast(message, 'success');
    setExportId(persisted.meta.id);
    setPasteText('');
    setPasteOpen(false);
    refreshPrograms();
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    try {
      input.value = '';
    } catch {
      /* ignore */
    }
    if (!file) return;
    let text = '';
    try {
      text = await readFileAsText(file);
    } catch {
      const message = 'Файл повреждён: не удалось прочитать файл';
      setTransferStatus({ tone: 'danger', text: message });
      showTransferToast(message, 'error');
      return;
    }
    runProgramImport(text);
  };

  const handleExportProgram = async () => {
    if (!exportProgram) return;
    try {
      const json = serializeProgramExport(exportProgram);
      // P3-8: экспорт не должен создавать файл, который импорт потом отклонит по лимиту 512 КБ.
      if (!isProgramExportWithinLimit(json)) {
        const message = 'Программа слишком большая для файла экспорта (лимит 512 КБ) — импорт такой файл отклонит';
        setTransferStatus({ tone: 'danger', text: message });
        showTransferToast(message, 'error');
        return;
      }
      const filename = programExportFilename(exportProgram);
      const outcome = await saveTextFileApk(filename, json, 'application/json;charset=utf-8');
      if (outcome === 'failed') {
        const message = '⚠ Не удалось сохранить файл программы';
        setTransferStatus({ tone: 'danger', text: message });
        showTransferToast(message, 'error');
        return;
      }
      const message = `📤 Программа экспортирована: ${filename}`;
      setTransferStatus({ tone: 'neutral', text: message });
      showTransferToast(message, 'success');
    } catch {
      const message = '⚠ Не удалось подготовить экспорт программы';
      setTransferStatus({ tone: 'danger', text: message });
      showTransferToast(message, 'error');
    }
  };

  // Deep-link: #bb-program=v1... (или ?bb-program=v1...) — сразу открываем превью импорта.
  useEffect(() => {
    try {
      const fromLink = readProgramShareFromLocation();
      if (!fromLink) return;
      setShareInput(fromLink);
      const parsed = parseProgramShareInput(fromLink);
      if (parsed.ok) {
        setShareParsed(parsed.program);
        setShareError('');
      } else {
        setShareParsed(null);
        setShareError(parsed.message);
      }
    } catch {
      /* deep-link — необязательный слой */
    }
  }, []);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
      notifyIntelUpdated();
    } catch {
      /* ignore */
    }
  }, [mode]);

  // D-28: публичный шаринг программы — ссылка-код + описание (без сервера).
  const handleShareProgram = async () => {
    if (!exportProgram) return;
    const built = tryBuildProgramShare(exportProgram, { baseUrl: shareBaseUrlFromLocation() });
    if (!built.ok) {
      setShareStatus({ tone: 'danger', text: built.message });
      setShareText('');
      showTransferToast(built.message, 'error');
      return;
    }
    setShareText(built.text);
    let outcome: Awaited<ReturnType<typeof copyOrShareText>> = 'failed';
    try {
      outcome = await copyOrShareText(built.text, 'Программа тренировок');
    } catch {
      outcome = 'failed';
    }
    const sharedOk = outcome === 'copied' || outcome === 'shared' || outcome === 'saved';
    const message =
      outcome === 'copied'
        ? 'Ссылка-код и описание скопированы в буфер обмена'
        : outcome === 'shared'
          ? 'Текст программы отправлен через меню «Поделиться»'
          : outcome === 'saved'
            ? 'Текст программы сохранён'
            : 'Не удалось скопировать автоматически — текст готов ниже, скопируйте его вручную';
    setShareStatus({ tone: sharedOk ? 'neutral' : 'danger', text: message });
    showTransferToast(message, sharedOk ? 'success' : 'error');
  };

  const handleShareParse = () => {
    const parsed = parseProgramShareInput(shareInput);
    if (!parsed.ok) {
      setShareParsed(null);
      setShareImportStatus(null);
      setShareError(parsed.message);
      showTransferToast(parsed.message, 'error');
      return;
    }
    setShareError('');
    setShareImportStatus(null);
    setShareParsed(parsed.program);
  };

  const handleShareImportAdd = () => {
    if (!shareParsed) return;
    let existing: UserProgram[] = [];
    try {
      existing = loadUserPrograms();
    } catch {
      existing = savedPrograms;
    }
    const result = importSharedProgram(shareParsed, existing);
    if (!result.ok) {
      setShareError(result.message);
      showTransferToast(result.message, 'error');
      return;
    }
    const saved = trySaveUserProgram(result.program, 'Импорт по ссылке (шаринг программы)');
    if (!saved.ok) {
      const message =
        saved.reason === 'invalid'
          ? 'Программа не импортирована: не прошла проверку формата'
          : 'Программа не импортирована: нет места в хранилище или оно недоступно';
      setShareError(message);
      setShareImportStatus({ tone: 'danger', text: message });
      showTransferToast(message, 'error');
      return;
    }
    const persisted = saved.programs.find((p) => p.meta.id === result.program.meta.id) ?? result.program;
    const evicted = saved.evictedIds ?? [];
    if (evicted.length) {
      try {
        cleanupEvictedPrograms(evicted);
      } catch {
        /* уборка сирот не должна отменять импорт */
      }
      showTransferToast(
        `Лимит 30 программ: удалены старые программы (${evicted.length}) — история и точки очищены`,
        'warning',
      );
    }
    const verb = result.action === 'replaced' ? 'Программа заменена' : 'Программа добавлена';
    const message = `${verb}: ${persisted.meta.title}`;
    setShareError('');
    setShareImportStatus({ tone: 'neutral', text: message + evictedNote(evicted) });
    showTransferToast(message, 'success');
    setShareParsed(null);
    setShareInput('');
    setExportId(persisted.meta.id);
    refreshPrograms();
    try {
      if (typeof window !== 'undefined' && window.location.hash.includes('bb-program=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      /* история недоступна — не критично */
    }
  };

  return (
    <div
      className="train-periodhub tstudio"
      data-studio="load"
      style={{
        padding: '4px 0 18px',
        color: 'var(--ts-text, var(--text, #f8fafc))',
        maxWidth: 820,
        margin: '0 auto',
        scrollMarginTop: 8,
      }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Периодизация · Макро · Микро · Тейпер
        </h2>
        <p className="tstudio-stage-sub">
          Блочная модель (Issurin/Bompa): собери дизайн на таймлайне → переключай Микро / Делод / Прогрессию / Трекер /
          Тейпер — всё на одних данных (undo/redo сохраняется).
        </p>
        <div className="tstudio-actionrow">
          <button
            type="button"
            className="tstudio-btn"
            data-kind="ghost"
            onClick={() => setHeroOpen((v) => !v)}
            aria-expanded={heroOpen}
            aria-label="О хабе периодизации"
          >
            {heroOpen ? 'Скрыть пояснение' : 'Как устроен хаб'}
          </button>
        </div>
      </header>

      <div className="tstudio-seg" aria-label="Режимы периодизации">
        {MODE_DEFS.map(({ m, label, desc }) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            title={desc}
            aria-pressed={mode === m}
            className="tstudio-seg-tab"
          >
            {label}
          </button>
        ))}
      </div>

      {heroOpen && (
        <div className="tstudio-note" style={{ marginTop: 0 }}>
          <b>Периодизация — Макро · Микро · Тейпер/Пик.</b> Дизайнер — единый экран: блоки, микроциклы, делод,
          прогрессия и трекер читают одни данные. История хранит сохранённые соревновательные циклы.
        </div>
      )}

      <div className="ph-hub-body">
        <div style={{ display: mode === 'designer' ? 'block' : 'none' }}>
          <PeriodizationDesignerTab />
          <Worksheet
            label="Библиотека программ"
            desc="Готовые программы базы и v2-шаблоны: фильтр по цели, уровню и источнику; применить или клонировать"
          >
            <ProgramLibraryList
              programs={programs}
              onApply={(id) => {
                const p = findLibraryProgram(id);
                if (!p) return;
                const firstWeek = p.weeks?.[0];
                const cycle = (firstWeek?.days || []).map((d) => d.exercises.map((e) => e.name));
                try {
                  applyToPlanner({
                    kind: 'split',
                    label: `Программа: ${p.name}`,
                    data: { cycle, name: p.name },
                  });
                } catch {
                  /* мост планировщика недоступен — список остаётся видимым */
                }
              }}
              onCloneAndEdit={handleCloneLibraryProgram}
            />
          </Worksheet>
          <Worksheet
            label="Ротации и гибкое расписание"
            desc="Дни недели или ротация A/B/C; перенос сессии с сохранением истории"
          >
            <RotationScheduleCard
              programDays={rotationDays}
              schedule={rotationSchedule}
              today={todayIso}
              nextDate={rotationState.nextDate}
              nextDayIndex={rotationState.nextDayIndex}
              completedInCycle={rotationState.completedInCycle}
              history={rotationHistory}
              onModeChange={handleRotationModeChange}
              onWeekdayChange={handleRotationWeekdayChange}
              onMove={handleRotationMove}
              onSkip={handleRotationSkip}
              saveFailed={rotationSaveFailed}
            />
          </Worksheet>
          <Worksheet label="Приверженность плану" desc="План против факта по неделям: выполнение и подсказка о делоде">
            {/* ComplianceCard считает низкие недели <70% только по завершённым
                (идущая неделя — не провал), поэтому кнопку делода отдаём, только
                когда есть ЗАВЕРШЁННЫЕ низкие недели. */}
            <ComplianceCard
              weeks={complianceWeeks}
              onSuggestDeload={lowFinishedWeeks.length > 0 ? suggestDeload : undefined}
            />
          </Worksheet>
          <Worksheet
            label="Сравнение программ"
            desc="Две сохранённые программы A/B: оценка, дни, сеты, мышцы, оборудование"
          >
            {savedPrograms.length >= 2 && programA && programB ? (
              <>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <PopupSelect
                      label="Программа A"
                      value={effectiveA}
                      options={programOptions}
                      onChange={pickCompareA}
                    />
                  </div>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <PopupSelect
                      label="Программа B"
                      value={effectiveB}
                      options={programOptions}
                      onChange={pickCompareB}
                    />
                  </div>
                </div>
                <ProgramCompare
                  a={sideA}
                  b={sideB}
                  onSwap={() => {
                    setCompareA(effectiveB);
                    setCompareB(effectiveA);
                  }}
                />
              </>
            ) : (
              <EmptyState
                title="Нужно минимум две программы"
                hint="Сохраните две программы в планировщике — здесь появится сравнение A/B."
              />
            )}
          </Worksheet>
          <Worksheet
            label="Экспорт и импорт программы"
            desc="Офлайн-перенос программы файлом JSON (формат training-studios.program.v1) — без сервера и аккаунта"
          >
            {savedPrograms.length > 1 && exportProgram && (
              <div style={{ marginBottom: 8, maxWidth: 420 }}>
                <PopupSelect
                  label="Программа для экспорта"
                  value={effectiveExportId}
                  options={programOptions}
                  onChange={setExportId}
                />
              </div>
            )}
            {exportProgram ? (
              <div className="tstudio-small tstudio-muted" data-export="program-current">
                Текущая программа: <b>{exportProgram.meta.title || 'Без названия'}</b> ·{' '}
                {String(exportProgram.meta.direction || '').toUpperCase()} · {exportProgram.meta.weeks} нед
              </div>
            ) : (
              <Note tone="warn">Нет сохранённой программы — создайте её в планировщике, чтобы экспортировать.</Note>
            )}
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                data-kind="primary"
                data-export="program-export"
                disabled={!exportProgram}
                aria-label="Экспорт программы (JSON)"
                onClick={() => void handleExportProgram()}
              >
                📤 Экспорт программы (JSON)
              </button>
              <button
                type="button"
                className="tstudio-btn"
                data-program-share
                data-export="program-share"
                disabled={!exportProgram}
                aria-label="Поделиться программой"
                onClick={() => void handleShareProgram()}
              >
                Поделиться программой
              </button>
              <button
                type="button"
                className="tstudio-btn"
                data-export="program-import"
                aria-label="Импорт программы (JSON)"
                onClick={() => importInputRef.current?.click()}
              >
                📥 Импорт программы (JSON)
              </button>
              <button
                type="button"
                className="tstudio-btn"
                data-kind="ghost"
                aria-expanded={pasteOpen}
                aria-label="Вставить JSON текстом"
                onClick={() => setPasteOpen((v) => !v)}
              >
                {pasteOpen ? 'Скрыть вставку JSON' : 'Вставить JSON текстом'}
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                data-export="program-import-input"
                aria-label="Файл программы JSON"
                style={{ display: 'none' }}
                onChange={(e) => void handleImportFileChange(e)}
              />
            </ActionRow>
            {shareStatus && (
              <div style={{ marginTop: 8 }} data-program-share-status>
                <Note tone={shareStatus.tone === 'danger' ? 'danger' : 'neutral'}>{shareStatus.text}</Note>
              </div>
            )}
            {shareText && (
              <div className="tstudio-field" style={{ marginTop: 8 }}>
                <label className="tstudio-field-label" htmlFor="ph-program-share-text">
                  Текст программы для отправки
                </label>
                <textarea
                  id="ph-program-share-text"
                  className="tstudio-input"
                  rows={4}
                  readOnly
                  value={shareText}
                  aria-label="Текст программы для отправки"
                  data-program-share-text
                />
              </div>
            )}
            {pasteOpen && (
              <div className="tstudio-field" style={{ marginTop: 10 }}>
                <label className="tstudio-field-label" htmlFor="ph-program-import-text">
                  JSON экспорта программы
                </label>
                <textarea
                  id="ph-program-import-text"
                  className="tstudio-input"
                  rows={4}
                  placeholder="Вставьте JSON экспорта программы (training-studios.program.v1)…"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
                <ActionRow>
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-export="program-import-text"
                    disabled={!pasteText.trim()}
                    aria-label="Импортировать программу из текста"
                    onClick={() => runProgramImport(pasteText)}
                  >
                    Импортировать из текста
                  </button>
                </ActionRow>
              </div>
            )}
            {transferStatus && (
              <div style={{ marginTop: 8 }} data-export="program-transfer-status">
                <Note tone={transferStatus.tone === 'danger' ? 'danger' : 'neutral'}>{transferStatus.text}</Note>
              </div>
            )}
            <div className="tstudio-field" style={{ marginTop: 12 }} data-program-import>
              <label className="tstudio-field-label" htmlFor="ph-program-share-input">
                Импорт по ссылке/коду
              </label>
              <textarea
                id="ph-program-share-input"
                className="tstudio-input"
                rows={3}
                placeholder="Вставьте ссылку #bb-program=…, код v1.… или JSON программы…"
                value={shareInput}
                aria-label="Ссылка или код программы"
                onChange={(e) => {
                  setShareInput(e.target.value);
                  if (shareError) setShareError('');
                }}
              />
              <ActionRow>
                <button
                  type="button"
                  className="tstudio-btn"
                  data-program-parse
                  disabled={!shareInput.trim()}
                  aria-label="Разобрать ссылку или код"
                  onClick={handleShareParse}
                >
                  Разобрать
                </button>
              </ActionRow>
              {shareError && (
                <div role="alert" data-program-import-error style={{ marginTop: 6 }}>
                  <Note tone="danger">{shareError}</Note>
                </div>
              )}
              {shareParsed && (
                <div style={{ marginTop: 8 }} data-program-import-preview>
                  <div className="tstudio-small">
                    <b>{shareParsed.meta.title || 'Без названия'}</b> ·{' '}
                    {String(shareParsed.meta.direction || '').toUpperCase()} · {shareParsed.meta.weeks} нед ·{' '}
                    {programDayLabels(shareParsed).length || shareParsed.meta.daysPerWeek} дн/нед
                  </div>
                  <div className="tstudio-small tstudio-muted">
                    Дни: {programDayLabels(shareParsed).join(', ') || 'нет данных'}
                  </div>
                  <ActionRow>
                    <button
                      type="button"
                      className="tstudio-btn"
                      data-kind="primary"
                      data-program-import-add
                      aria-label="Добавить программу"
                      onClick={handleShareImportAdd}
                    >
                      Добавить программу
                    </button>
                  </ActionRow>
                </div>
              )}
              {shareImportStatus && (
                <div style={{ marginTop: 8 }} data-program-import-status>
                  <Note tone={shareImportStatus.tone === 'danger' ? 'danger' : 'neutral'}>
                    {shareImportStatus.text}
                  </Note>
                </div>
              )}
            </div>
          </Worksheet>
          <StudioGymSummaryCard />
        </div>
        {mode === 'progression' && (
          <>
            <Worksheet
              label="Конструктор правил"
              desc="Простые правила прогрессии + DSL без eval, песочница на 8 недель"
            >
              <div className="tstudio-seg" aria-label="Пресеты правил">
                {(
                  [
                    ['linear', 'Линейная'],
                    ['greyskull', 'Greyskull'],
                    ['double', 'Двойная'],
                    ['triple', 'Тройная'],
                    ['add_time', '+время'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => pickRulePreset(id)}
                    aria-pressed={rulePreset === id}
                    className="tstudio-seg-tab"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <RuleBuilderStage
                rules={rules}
                onChange={updateRules}
                dslText={dslText}
                onDslChange={applyDslText}
                onToggleDsl={() => setShowDsl((v) => !v)}
                showDsl={showDsl}
                errors={dslErrors}
                previewWeeks={previewWeeks}
              />
            </Worksheet>
            <PeriodizationDesignerTab initialUnifiedMode="progression" />
          </>
        )}
        {mode === 'tracker' && <PeriodizationDesignerTab initialUnifiedMode="tracker" />}
        {mode === 'micro' && <PeriodizationDesignerTab initialUnifiedMode="micro" />}
        {mode === 'deload' && <PeriodizationDesignerTab initialUnifiedMode="deload" />}
        {mode === 'taper' && (
          <div>
            <div className="tstudio-seg" aria-label="Вид тейпера">
              {[
                { id: 'blocks' as const, label: 'Блоки дизайна' },
                { id: 'calc' as const, label: 'Калькулятор тейпера' },
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setTaperView(v.id)}
                  aria-pressed={taperView === v.id}
                  className="tstudio-seg-tab"
                >
                  {v.label}
                </button>
              ))}
            </div>
            {taperView === 'blocks' ? <PeriodizationDesignerTab initialUnifiedMode="taper" /> : <TaperPlannerTab />}
          </div>
        )}
        {mode === 'splits' && <PeriodizationDesignerTab initialActivePanel="splits" />}
        {mode === 'history' && <CompetitionPlansView />}
      </div>
    </div>
  );
};

export const PeriodizationTaperHub = PeriodizationHub;

export default PeriodizationHub;
