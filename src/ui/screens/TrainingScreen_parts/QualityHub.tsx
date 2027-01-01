/** QualityHub.tsx — отдельный инструмент «Качество программы» (без диагностики).
 * Ранее был внутри QualityDiagnosticsHub (хаб 2-в-1). Теперь — самостоятельная вкладка.
 * Диагностика — в DiagnosticsHub (отдельный инструмент).
 * L-Q2/L-Q3: очередь авто-исправлений (AutoFixQueue) и живое сравнение программ (ProgramCompare)
 * работают на реальных UserProgram из he_user_programs: программа → FixPlan → QualityFix →
 * applyFixToUserProgram → trySaveUserProgram (с откатом через undo-стек).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalcQualityTab } from './CalcQualityTab';
import BBFeedbackCard from './BBFeedbackCard';
import {
  AutoFixQueue,
  ProgramCompare,
  QualityMasthead,
  type AutoFixDiff,
  type AutoFixItem,
} from './StudioQualityExtras';
import { ActionRow, Note, Worksheet } from './StudioKit';
import { ExplainSheet } from './StudioExplainSheet';
import { QualityAuditV2Card } from './StudioQualityAuditV2';
import {
  buildQualityAuditV2,
  type QualityAuditV2Issue,
  type QualityAuditV2Result,
} from '../../../engines/studios/quality-audit-v2.engine';
import { loadTrainingProfile } from './training-profile';
import { GymProfileSheet } from '../SRCBBScreen_parts/session-player/GymProfileSheet';
import {
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  activeGymProfile,
  defaultGymProfiles,
  type GymProfile,
} from '../../../engines/gym-profile.engine';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { loadUserPrograms, trySaveUserProgram } from '../../../engines/user-program/program-store';
import {
  buildQualityFixDiff,
  buildQualityFixQueue,
  type QualityFix,
  type QualityIssueLike,
} from '../../../engines/studios/quality-diff.engine';
import { applyFixToUserProgram, fixPlanFromUserProgram } from '../../../engines/studios/quality-fix-program';
import {
  buildProgramImport,
  isProgramExportWithinLimit,
  parseProgramExport,
  programExportFilename,
  qualityAuditExportFilename,
  serializeProgramExport,
  serializeQualityAuditExport,
} from '../../../engines/studios/program-export.engine';
import { copyOrShareText, saveTextFileApk } from '../../../core/apk-share';
import { shareBaseUrlFromLocation, tryBuildProgramShare } from '../../../engines/studios/program-share.engine';
import { onAnyProfileChangeCrossTab } from '../../../core/profile-events';
import { divisionForProgram, pickCompareSide, programToCompareSide } from './program-compare-side';
import { cleanupEvictedPrograms } from './eviction-cleanup';

export interface QualityHubProps {
  onBuildPlan: () => void;
  calVersion?: number;
}

interface QualitySummaryIssue {
  id?: string;
  severity?: string;
  message: string;
  muscle?: string;
  category?: string;
  fix?: string;
}

interface QualitySummary {
  score: number | null;
  grade: string;
  issues: QualitySummaryIssue[];
  division?: 'bb' | 'pl';
}

type Division = 'bb' | 'pl';

interface UndoSnapshot {
  programId: string;
  program: UserProgram;
}

function safeLoadPrograms(): UserProgram[] {
  try {
    return loadUserPrograms();
  } catch {
    return [];
  }
}

/** X-09: активный профиль зала; при недоступном/битом хранилище — дефолтный «Зал». */
function readActiveGym(): GymProfile {
  try {
    return activeGymProfile();
  } catch {
    return defaultGymProfiles()[0];
  }
}

/** Дефолтный профиль (не сохранён кастомный зал) — показываем честную подсказку. */
function isDefaultGymProfile(profile: GymProfile): boolean {
  const d = defaultGymProfiles()[0];
  if (!d) return true;
  return (
    profile.id === d.id &&
    profile.name === d.name &&
    profile.barWeightKg === d.barWeightKg &&
    profile.platesKg.join(',') === d.platesKg.join(',') &&
    profile.dumbbellStepKg === d.dumbbellStepKg &&
    profile.machineStepKg === d.machineStepKg &&
    (profile.equipment || []).join(',') === (d.equipment || []).join(',')
  );
}

function toast(message: string, kind: 'success' | 'warning' | 'error' = 'success'): void {
  try {
    (window as any).showToast?.(message, kind);
  } catch {
    /* toast необязателен */
  }
}

/** Лимит 30: убрать сирот вытесненных программ и честно предупредить пользователя. */
function cleanupEvicted(evictedIds?: string[]): void {
  if (!evictedIds?.length) return;
  try {
    cleanupEvictedPrograms(evictedIds);
  } catch {
    /* уборка сирот не должна отменять сохранение */
  }
  toast(`⚠ Лимит 30 программ: удалены старые программы (${evictedIds.length}) — история и точки очищены`, 'warning');
}

/**
 * useQualityProgram в CalcQualityTab слушает storage/focus и перечитывает he_user_programs.
 * После сохранения из этого же окна шлём storage-событие, чтобы расчёт обновился сразу.
 */
function refreshQualityPrograms(): void {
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

type ProgramTransferStatus = { tone: 'danger' | 'neutral'; text: string } | null;

interface QualityAuditContext {
  injuries: Array<Record<string, unknown>>;
  avoidAxialLoad: boolean;
  sessionLimitMin: number;
}

/**
 * Контекст профиля для аудита v2: травмы/avoidAxialLoad из training-profile
 * (тот же ключ, что пишет InjurySelectCard), лимит времени сессии — из he_profile_v2
 * (settings.training.minutesPerSession, дефолт 60). Любая ошибка чтения → безопасный дефолт.
 */
function readQualityAuditContext(): QualityAuditContext {
  let injuries: Array<Record<string, unknown>> = [];
  let avoidAxialLoad = false;
  try {
    const prof = loadTrainingProfile();
    if (Array.isArray(prof.injuries)) injuries = prof.injuries as unknown as Array<Record<string, unknown>>;
    avoidAxialLoad = prof.avoidAxialLoad === true;
  } catch {
    /* профиль недоступен — без ограничений */
  }
  let sessionLimitMin = 60;
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem('he_profile_v2');
    if (raw) {
      const parsed = JSON.parse(raw) as { settings?: { training?: { minutesPerSession?: unknown } } };
      const v = Number(parsed?.settings?.training?.minutesPerSession);
      if (Number.isFinite(v) && v > 0) sessionLimitMin = v;
    }
  } catch {
    /* битый профиль → дефолт 60 */
  }
  return { injuries, avoidAxialLoad, sessionLimitMin };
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

export const QualityHub: React.FC<QualityHubProps> = ({ onBuildPlan, calVersion }) => {
  const [program, setProgram] = useState<UserProgram | null>(() => safeLoadPrograms()[0] ?? null);
  const [division, setDivision] = useState<Division>(() => divisionForProgram(safeLoadPrograms()[0] ?? null));
  const [summary, setSummary] = useState<QualitySummary>({ score: null, grade: '', issues: [] });
  const [explainOpen, setExplainOpen] = useState(false);
  const [selectedFixId, setSelectedFixId] = useState<string>('');
  const [diff, setDiff] = useState<AutoFixDiff | null>(null);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [appliedCount, setAppliedCount] = useState(0);
  const [storeRev, setStoreRev] = useState(0);
  const [cmpAId, setCmpAId] = useState('');
  const [cmpBId, setCmpBId] = useState('');
  const [transferStatus, setTransferStatus] = useState<ProgramTransferStatus>(null);
  const [shareStatus, setShareStatus] = useState<ProgramTransferStatus>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [gymProfile, setGymProfile] = useState<GymProfile>(() => readActiveGym());
  const [gymSheetOpen, setGymSheetOpen] = useState(false);
  const [profileRev, setProfileRev] = useState(0);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const currentProgramId = program?.meta.id || '';

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === GYM_PROFILES_KEY || e.key === GYM_ACTIVE_PROFILE_KEY) {
        setGymProfile(readActiveGym());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Травмы/avoidAxialLoad (training-profile) и лимит времени сессии (he_profile_v2)
  // читаются внутри auditV2 useMemo: подписка на шину профиля, storage/focus и
  // события обновления профиля пересчитывает аудит без ремаунта.
  useEffect(() => {
    const bump = () => setProfileRev((n) => n + 1);
    const offProfile = onAnyProfileChangeCrossTab(bump);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'he_training_profile') bump();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', bump);
    window.addEventListener('profile-updated', bump);
    window.addEventListener('he-intel-updated', bump);
    return () => {
      offProfile();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', bump);
      window.removeEventListener('profile-updated', bump);
      window.removeEventListener('he-intel-updated', bump);
    };
  }, []);

  const handleProgramChange = useCallback(
    (next: UserProgram | null) => {
      const nextId = next?.meta.id || '';
      // Смена выбранной программы: undo-стек, счётчик и diff относятся к прошлой
      // программе — сбрасываем, иначе «Отменить последнее» откатит чужую программу.
      if (nextId !== currentProgramId) {
        setUndoStack([]);
        setAppliedCount(0);
        setSelectedFixId('');
        setDiff(null);
        setSummary({ score: null, grade: '', issues: [] });
      }
      setProgram(next);
    },
    [currentProgramId],
  );

  const handleSummary = useCallback(
    (s: {
      score: number | null;
      grade: string;
      issues: QualitySummaryIssue[];
      perMuscle: { muscle: string; status: string }[];
      division?: 'bb' | 'pl';
    }) => {
      setSummary({ score: s.score, grade: s.grade, issues: s.issues, division: s.division });
      if (s.division === 'bb' || s.division === 'pl') setDivision(s.division);
    },
    [],
  );

  const fixPlan = useMemo(() => (program ? fixPlanFromUserProgram(program, division) : null), [program, division]);

  // L-Q1: аудит программы v2 — чистый движок; пересчитывается при смене программы/раздела/зала.
  const auditV2 = useMemo<QualityAuditV2Result | null>(() => {
    if (!program) return null;
    const ctx = readQualityAuditContext();
    return buildQualityAuditV2({
      program,
      division,
      gymEquipment: gymProfile.equipment,
      sessionLimitMin: ctx.sessionLimitMin,
      injuries: ctx.injuries,
      avoidAxialLoad: ctx.avoidAxialLoad,
    });
  }, [program, division, gymProfile, storeRev, calVersion, profileRev]);

  const qualityIssues = useMemo<QualityIssueLike[]>(
    () => (Array.isArray(summary.issues) ? summary.issues.map((i) => ({ ...i })) : []),
    [summary.issues],
  );

  // Объединённые приоритеты: замечания аудита v2 (severity → critical/warning/info для
  // QualityMasthead/экспорта) + замечания CalcQualityTab (объём/частота/баланс).
  // Сортировка high→medium→low, внутри уровня — исходный порядок (audit v2 уже по id).
  const mergedIssues = useMemo<QualitySummaryIssue[]>(() => {
    const fromAudit: QualitySummaryIssue[] = (auditV2?.issues ?? []).map((issue: QualityAuditV2Issue) => ({
      id: issue.id,
      severity: issue.severity === 'high' ? 'critical' : issue.severity === 'medium' ? 'warning' : 'info',
      message: issue.message,
      category: issue.group,
    }));
    const fromSummary = Array.isArray(summary.issues) ? summary.issues : [];
    const rank = (severity?: string): number => {
      if (severity === 'high' || severity === 'critical') return 0;
      if (severity === 'medium' || severity === 'warning') return 1;
      if (severity === 'low' || severity === 'info') return 2;
      return 3;
    };
    return [...fromAudit, ...fromSummary]
      .map((issue, index) => ({ issue, index, rank: rank(issue.severity) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map((entry) => entry.issue);
  }, [auditV2, summary.issues]);

  const fixes = useMemo<QualityFix[]>(
    () => (fixPlan ? buildQualityFixQueue(fixPlan, qualityIssues) : []),
    [fixPlan, qualityIssues],
  );

  const autoFixItems = useMemo<AutoFixItem[]>(
    () =>
      fixes.map((f) => ({
        id: f.id,
        kind: f.kind,
        title: f.title,
        reason: f.reason,
        ...(typeof f.setsDelta === 'number' ? { setsDelta: f.setsDelta } : {}),
        // QualityFix.dayIndex 0-based → UI «День N» 1-based (иначе показывал «День 0»).
        ...(typeof f.dayIndex === 'number' ? { dayIndex: f.dayIndex + 1 } : {}),
        ...(f.exerciseName ? { exerciseName: f.exerciseName } : {}),
      })),
    [fixes],
  );

  // Просмотренный diff устаревает, когда правка исчезла из очереди (например, после применения).
  useEffect(() => {
    if (!selectedFixId) return;
    if (!fixes.some((f) => f.id === selectedFixId)) {
      setSelectedFixId('');
      setDiff(null);
    }
  }, [selectedFixId, fixes]);

  const handlePreview = useCallback(
    (fixId: string) => {
      const fix = fixes.find((f) => f.id === fixId);
      if (!fix || !fixPlan) return;
      const result = buildQualityFixDiff(fixPlan, fix);
      setSelectedFixId(fixId);
      setDiff({
        fixId: result.fixId,
        title: result.title,
        summary: result.summary,
        changed: result.changed,
        lines: result.lines.map((l) => ({ field: l.field, before: l.before, after: l.after })),
      });
    },
    [fixes, fixPlan],
  );

  const handleApply = useCallback(
    (fixId: string) => {
      const fix = fixes.find((f) => f.id === fixId);
      if (!fix || !program || !fixPlan) return;
      const next = applyFixToUserProgram(program, fix, division);
      const saved = trySaveUserProgram(next, `Авто-исправление: ${fix.title}`);
      if (!saved.ok) {
        toast(
          saved.reason === 'invalid'
            ? '❌ Авто-исправление не сохранено: программа не прошла проверку формата'
            : '❌ Авто-исправление не сохранено: нет места в хранилище или оно недоступно',
          'error',
        );
        return;
      }
      const persisted = saved.programs.find((p) => p.meta.id === next.meta.id) ?? next;
      setUndoStack((prev) => [...prev, { programId: program.meta.id, program }]);
      setProgram(persisted);
      setAppliedCount((n) => n + 1);
      setSelectedFixId(fixId);
      setDiff(null);
      setStoreRev((n) => n + 1);
      refreshQualityPrograms();
      cleanupEvicted(saved.evictedIds);
      toast(`✅ ${fix.title}: сохранено`);
    },
    [fixes, program, fixPlan, division],
  );

  const handleUndo = useCallback(() => {
    const snapshot = undoStack[undoStack.length - 1];
    if (!snapshot) return;
    if (snapshot.programId !== currentProgramId) {
      toast('⚠ Отмена недоступна: выбрана другая программа', 'warning');
      return;
    }
    const prev = snapshot.program;
    const saved = trySaveUserProgram(prev, 'Отмена авто-исправления');
    if (!saved.ok) {
      toast(
        saved.reason === 'invalid'
          ? '❌ Отмена не сохранена: программа не прошла проверку формата'
          : '❌ Отмена не сохранена: нет места в хранилище или оно недоступно',
        'error',
      );
      return;
    }
    const persisted = saved.programs.find((p) => p.meta.id === prev.meta.id) ?? prev;
    setUndoStack((stack) => stack.slice(0, -1));
    setProgram(persisted);
    setAppliedCount((n) => Math.max(0, n - 1));
    setDiff(null);
    setStoreRev((n) => n + 1);
    refreshQualityPrograms();
    cleanupEvicted(saved.evictedIds);
    toast('↩ Авто-исправление отменено');
  }, [undoStack, currentProgramId]);

  // ── L-Q3: живое сравнение двух сохранённых программ ──────────────────────
  const programs = useMemo<UserProgram[]>(
    () => safeLoadPrograms(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeRev, calVersion, program?.meta.id, program?.meta.updatedAt],
  );

  const aProgram = useMemo<UserProgram | null>(() => {
    if (programs.length === 0) return null;
    return (
      programs.find((p) => p.meta.id === cmpAId) ||
      programs.find((p) => p.meta.id === currentProgramId) ||
      programs[0] ||
      null
    );
  }, [programs, cmpAId, currentProgramId]);

  const bProgram = useMemo<UserProgram | null>(() => {
    if (programs.length < 2) return null;
    const picked = cmpBId ? programs.find((p) => p.meta.id === cmpBId) : null;
    if (picked && picked.meta.id !== aProgram?.meta.id) return picked;
    return programs.find((p) => p.meta.id !== aProgram?.meta.id) || programs[1] || null;
  }, [programs, cmpBId, aProgram]);

  const compareOptions = useMemo(
    () =>
      programs.map((p) => ({
        id: p.meta.id,
        label: p.meta.title || 'Программа',
        desc: `${String(p.meta.direction || '').toUpperCase()} · ${p.meta.level || ''} · ${p.meta.weeks || 0} нед`,
      })),
    [programs],
  );

  const sideA = useMemo(
    () =>
      aProgram ? programToCompareSide(aProgram, divisionForProgram(aProgram), aProgram.meta.level) : { title: '—' },
    [aProgram],
  );
  const sideB = useMemo(
    () =>
      bProgram ? programToCompareSide(bProgram, divisionForProgram(bProgram), bProgram.meta.level) : { title: '—' },
    [bProgram],
  );

  // Одна и та же программа не может стоять с двух сторон: выбор A, равный текущей B,
  // меняет стороны местами (и наоборот).
  const pickCompareA = useCallback(
    (v: string) => {
      if (!aProgram || !bProgram) return;
      const next = pickCompareSide(compareOptions, aProgram.meta.id, bProgram.meta.id, 'a', v);
      setCmpAId(next.aId);
      setCmpBId(next.bId);
    },
    [aProgram, bProgram, compareOptions],
  );
  const pickCompareB = useCallback(
    (v: string) => {
      if (!aProgram || !bProgram) return;
      const next = pickCompareSide(compareOptions, aProgram.meta.id, bProgram.meta.id, 'b', v);
      setCmpAId(next.aId);
      setCmpBId(next.bId);
    },
    [aProgram, bProgram, compareOptions],
  );

  const handleSwap = useCallback(() => {
    if (!aProgram || !bProgram) return;
    const aId = aProgram.meta.id;
    const bId = bProgram.meta.id;
    if (aId === bId) return;
    setCmpAId(bId);
    setCmpBId(aId);
  }, [aProgram, bProgram]);

  // ── L-Q4 / L-Pd5: офлайн-экспорт и импорт программы и аудита (JSON) ──────
  const auditAvailable =
    !!program &&
    (summary.score !== null ||
      summary.grade.trim().length > 0 ||
      summary.issues.length > 0 ||
      (auditV2?.issues.length ?? 0) > 0);

  const runProgramImport = useCallback((text: string) => {
    const parsed = parseProgramExport(text);
    if (!parsed.ok) {
      setTransferStatus({ tone: 'danger', text: parsed.error });
      toast(parsed.error, 'error');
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
      toast(message, 'error');
      return;
    }
    const persisted = saved.programs.find((p) => p.meta.id === imported.meta.id) ?? imported;
    setStoreRev((n) => n + 1);
    refreshQualityPrograms();
    cleanupEvicted(saved.evictedIds);
    const message = `✅ Программа импортирована: ${persisted.meta.title}`;
    setTransferStatus({ tone: 'neutral', text: message });
    toast(message, 'success');
    setPasteText('');
    setPasteOpen(false);
  }, []);

  const handleImportFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        toast(message, 'error');
        return;
      }
      runProgramImport(text);
    },
    [runProgramImport],
  );

  const handleExportProgram = useCallback(async () => {
    if (!program) return;
    try {
      const json = serializeProgramExport(program);
      // P3-8: не отдаём файл, который импорт отклонит по лимиту 512 КБ.
      if (!isProgramExportWithinLimit(json)) {
        const message = 'Программа слишком большая для файла экспорта (лимит 512 КБ) — импорт такой файл отклонит';
        setTransferStatus({ tone: 'danger', text: message });
        toast(message, 'error');
        return;
      }
      const filename = programExportFilename(program);
      const outcome = await saveTextFileApk(filename, json, 'application/json;charset=utf-8');
      if (outcome === 'failed') {
        const message = '⚠ Не удалось сохранить файл программы';
        setTransferStatus({ tone: 'danger', text: message });
        toast(message, 'error');
        return;
      }
      const message = `📤 Программа экспортирована: ${filename}`;
      setTransferStatus({ tone: 'neutral', text: message });
      toast(message, 'success');
    } catch {
      const message = '⚠ Не удалось подготовить экспорт программы';
      setTransferStatus({ tone: 'danger', text: message });
      toast(message, 'error');
    }
  }, [program]);

  const handleExportAudit = useCallback(async () => {
    if (!program || !auditAvailable) return;
    try {
      // Аддитивно к формату quality-audit.v1: summary.issues — объединённые приоритеты,
      // auditV2 — полный результат аудита v2 (checks/issues/summary). Старые поля не меняются.
      const payload = {
        score: summary.score,
        grade: summary.grade,
        issues: mergedIssues,
        division: summary.division ?? division,
        ...(auditV2 ? { auditV2 } : {}),
      };
      const json = serializeQualityAuditExport(program.meta.id, payload);
      const filename = qualityAuditExportFilename(program);
      const outcome = await saveTextFileApk(filename, json, 'application/json;charset=utf-8');
      if (outcome === 'failed') {
        const message = '⚠ Не удалось сохранить аудит программы';
        setTransferStatus({ tone: 'danger', text: message });
        toast(message, 'error');
        return;
      }
      const message = `📤 Аудит экспортирован: ${filename}`;
      setTransferStatus({ tone: 'neutral', text: message });
      toast(message, 'success');
    } catch {
      const message = '⚠ Не удалось подготовить экспорт аудита';
      setTransferStatus({ tone: 'danger', text: message });
      toast(message, 'error');
    }
  }, [program, summary, mergedIssues, division, auditV2, auditAvailable]);

  // D-28: публичный шаринг программы — ссылка-код + описание (без сервера).
  const handleShareProgram = useCallback(async () => {
    if (!program) return;
    const built = tryBuildProgramShare(program, { baseUrl: shareBaseUrlFromLocation() });
    if (!built.ok) {
      setShareStatus({ tone: 'danger', text: built.message });
      toast(built.message, 'error');
      return;
    }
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
            : 'Не удалось скопировать автоматически — повторите попытку';
    setShareStatus({ tone: sharedOk ? 'neutral' : 'danger', text: message });
    toast(message, sharedOk ? 'success' : 'error');
  }, [program]);

  const canUndo = undoStack.length > 0;
  const showAutoFix = autoFixItems.length > 0 || !!diff || canUndo;
  const showCompare = programs.length >= 2 && !!aProgram && !!bProgram;
  const gymIsDefault = isDefaultGymProfile(gymProfile);

  return (
    <div
      className="train-qualitytool tstudio"
      data-studio="load"
      style={{ padding: '4px 0 18px', color: 'var(--ts-text, var(--text, #f8fafc))', maxWidth: 860, margin: '0 auto' }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Качество программы
        </h2>
        <p className="tstudio-stage-sub">
          ББ/ПЛ/Гибрид · MEV/MAV/MRV (Israetel) · PED dose-aware · лаборатория · PRO
          (паттерны/углы/растяжка/техника/цель — Schoenfeld/Contreras) · графики tonnage/KPSH/UOI. Диагностика вынесена
          в отдельную студию.
        </p>
      </header>
      <QualityMasthead
        score={summary.score}
        grade={summary.grade}
        topIssues={mergedIssues.slice(0, 3).map((i) => ({
          id: i.id,
          severity: i.severity,
          message: i.message,
        }))}
        onExplain={() => setExplainOpen(true)}
      />
      <ExplainSheet open={explainOpen} topic="quality" onClose={() => setExplainOpen(false)} />
      <div style={{ marginBottom: 10 }}>
        <BBFeedbackCard />
      </div>
      <Worksheet
        label="Зал и инвентарь"
        desc="Активный профиль зала: гриф, блины и шаг веса для калькулятора блинов и выбора веса"
      >
        <div className="tstudio-small" data-q="gym-summary">
          <b>{gymProfile.name}</b> · гриф {gymProfile.barWeightKg} кг · блинов: {gymProfile.platesKg.length} (
          {gymProfile.platesKg.join(' / ')} кг) · гантели: шаг {gymProfile.dumbbellStepKg} кг · тренажёры: шаг{' '}
          {gymProfile.machineStepKg} кг
        </div>
        {gymProfile.equipment && gymProfile.equipment.length > 0 ? (
          <div className="tstudio-small tstudio-muted" data-q="gym-equipment">
            Оборудование: {gymProfile.equipment.join(', ')}
          </div>
        ) : null}
        {gymIsDefault ? (
          <div className="tstudio-small tstudio-muted" data-q="gym-default-hint">
            Профиль зала по умолчанию
          </div>
        ) : null}
        <ActionRow>
          <button
            type="button"
            className="tstudio-btn"
            data-q="open-gym-profile"
            aria-label="Зал и инвентарь"
            onClick={() => setGymSheetOpen(true)}
          >
            Зал и инвентарь
          </button>
        </ActionRow>
        <Note tone="neutral">
          Оборудование зала учитывается в аудите v2 ниже; пустой профиль оборудования не даёт ложных ошибок
        </Note>
      </Worksheet>
      {auditV2 ? <QualityAuditV2Card audit={auditV2} /> : null}
      <Worksheet
        label="Экспорт и импорт"
        desc="JSON программы (training-studios.program.v1) и аудита (quality-audit.v1) — офлайн, без сервера"
      >
        {program ? (
          <div className="tstudio-small tstudio-muted" data-q="export-program-current">
            Текущая программа: <b>{program.meta.title || 'Без названия'}</b> ·{' '}
            {String(program.meta.direction || '').toUpperCase()} · {program.meta.weeks} нед
          </div>
        ) : (
          <Note tone="warn">
            Нет сохранённой программы — экспорт недоступен. Импортируйте JSON или создайте программу в планировщике.
          </Note>
        )}
        <ActionRow>
          <button
            type="button"
            className="tstudio-btn"
            data-kind="primary"
            data-q="export-program"
            disabled={!program}
            aria-label="Экспорт программы (JSON)"
            onClick={() => void handleExportProgram()}
          >
            📤 Экспорт программы (JSON)
          </button>
          <button
            type="button"
            className="tstudio-btn"
            data-q="program-share"
            data-program-share
            disabled={!program}
            aria-label="Поделиться программой"
            onClick={() => void handleShareProgram()}
          >
            Поделиться программой
          </button>
          <button
            type="button"
            className="tstudio-btn"
            data-q="export-audit"
            disabled={!auditAvailable}
            aria-label="Экспорт аудита (JSON)"
            onClick={() => void handleExportAudit()}
          >
            📤 Экспорт аудита (JSON)
          </button>
          <button
            type="button"
            className="tstudio-btn"
            data-q="import-program"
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
            data-q="import-program-input"
            aria-label="Файл программы JSON"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportFileChange(e)}
          />
        </ActionRow>
        {program && !auditAvailable && (
          <div className="tstudio-small tstudio-muted" data-q="audit-hint" style={{ marginTop: 6 }}>
            Аудит ещё не рассчитан — экспорт аудита станет доступен после расчёта качества программы.
          </div>
        )}
        {pasteOpen && (
          <div className="tstudio-field" style={{ marginTop: 10 }}>
            <label className="tstudio-field-label" htmlFor="q-program-import-text">
              JSON экспорта программы
            </label>
            <textarea
              id="q-program-import-text"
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
                data-q="import-program-text"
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
          <div style={{ marginTop: 8 }} data-q="program-transfer-status">
            <Note tone={transferStatus.tone === 'danger' ? 'danger' : 'neutral'}>{transferStatus.text}</Note>
          </div>
        )}
        {shareStatus && (
          <div style={{ marginTop: 8 }} data-q="program-share-status">
            <Note tone={shareStatus.tone === 'danger' ? 'danger' : 'neutral'}>{shareStatus.text}</Note>
          </div>
        )}
      </Worksheet>
      {showAutoFix && (
        <div style={{ marginBottom: 10 }} data-q="quality-autofix" data-selected-fix={selectedFixId || undefined}>
          <AutoFixQueue
            fixes={autoFixItems}
            diff={diff}
            onPreview={handlePreview}
            onApply={handleApply}
            onUndo={handleUndo}
            canUndo={canUndo}
            appliedCount={appliedCount}
          />
        </div>
      )}
      <CalcQualityTab
        onBuildPlan={onBuildPlan}
        calVersion={calVersion}
        onQualitySummary={handleSummary}
        onProgramChange={handleProgramChange}
      />
      {showCompare && (
        <section data-q="quality-program-compare" style={{ marginTop: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <PopupSelect
              label="Программа A"
              value={aProgram.meta.id}
              options={compareOptions}
              onChange={pickCompareA}
            />
            <PopupSelect
              label="Программа B"
              value={bProgram.meta.id}
              options={compareOptions}
              onChange={pickCompareB}
            />
          </div>
          <ProgramCompare a={sideA} b={sideB} onSwap={aProgram.meta.id !== bProgram.meta.id ? handleSwap : undefined} />
        </section>
      )}
      <GymProfileSheet
        open={gymSheetOpen}
        onClose={() => setGymSheetOpen(false)}
        onProfileChanged={(profile) => setGymProfile(profile)}
      />
    </div>
  );
};
export default QualityHub;
