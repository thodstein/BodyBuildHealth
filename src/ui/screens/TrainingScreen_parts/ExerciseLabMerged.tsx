/** ExerciseLabMerged.tsx — ЕДИНЫЙ инструмент лаборатории упражнений (без дублей).
 *  4 шага мастера: 1) Подбор (нагрузка + блины + тоннаж + 1RM + VBT + ББ-темп/техники — внутри),
 *  2) Техника (BodyMap + разбор), 3) ПРО+Замена, 4) Сравнение.
 *  Каталог — drawer выбора, а не вкладка. Все вычисления через единый контекст.
 */
import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { ACCENT, DIM, LabMode, broadGroupOf, equipmentListOf } from './ExerciseLabShared';
import PrescriptionTab from './ExerciseLabPrescription';
import TechniqueTab from './ExerciseLabTechnique';
import CompareTab from './ExerciseLabCompare';
import ProSubstituteTab from './ExerciseLabProSubstitute';
import ExerciseLabCatalog from './ExerciseLabCatalog';
import { readLabAthleteCtx, readLabPlanAudit, useLabRefresh } from './lab-athlete-ctx';
import {
  buildLabExportHtml,
  buildLabExportCsv,
  collectLabExportDiagnoses,
} from '../../../engines/lab-exercise-export.engine';
import { loadLabPlanFromStorage } from '../../../engines/lab-plan-exercise-audit.engine';
import { EXERCISE_LAB_CATALOG, getLabExerciseById } from '../../../core/exercise-catalog-lab';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import type { Exercise } from '../../../core/types';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';
import ExerciseDetailPage from './ExerciseDetailPage';
import CustomExerciseSheet from './CustomExerciseSheet';
import type { CustomExerciseDraft } from './CustomExerciseSheet';
import { SkeletonLines } from './StudioKit';
import { loadStrengthHistoryFromStorage } from '../../../engines/studios/strength-history.engine';
import {
  loadCustomExercises,
  saveCustomExercise,
  type CustomExercise,
} from '../../../engines/studios/custom-exercise-store';
import {
  equipmentLabelRu,
  exerciseV2Alternatives,
  getExerciseV2,
  muscleLabelRu,
  type ExerciseV2,
} from '../../../engines/studios/exercise-catalog-v2.engine';

const LAB_STORE_KEY = 'he_exercise_lab_v1';
const StudioExerciseV2 = React.lazy(() => import('./StudioExerciseV2'));

function notifyLab(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

function readLabStore(): Record<string, unknown> {
  try {
    const parsed = JSON.parse(localStorage.getItem(LAB_STORE_KEY) || 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function loadLabSelected(): string | null {
  try {
    const j = readLabStore();
    if (typeof j.selectedId !== 'string') return null;
    return getLabExerciseById(j.selectedId) ? j.selectedId : null;
  } catch {
    return null;
  }
}

function labNorm(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
}

/** Найти упражнение лаборатории для записи каталога v2: id → имя → имя без регистра. */
function findLabExerciseForV2(ex: Pick<ExerciseV2, 'id' | 'name'>): Exercise | undefined {
  const direct = getLabExerciseById(ex.id) ?? getLabExerciseById(ex.name);
  if (direct) return direct;
  const idKey = labNorm(ex.id);
  const nameKey = labNorm(ex.name);
  if (!nameKey && !idKey) return undefined;
  return EXERCISE_LAB_CATALOG.find((e) => labNorm(e.name) === nameKey || labNorm(e.id) === idKey);
}

/** Черновик «Своё упражнение» из записи каталога v2 (free-exercise-db, EN). */
function customDraftFromV2(ex: ExerciseV2): Partial<CustomExerciseDraft> {
  return {
    name: ex.name,
    primaryMuscles: ex.primary.join(', '),
    secondaryMuscles: ex.secondary.join(', '),
    equipment: ex.equipment ?? '',
    pattern: ex.category ?? '',
    mechanic: ex.mechanic === 'isolation' ? 'isolation' : 'compound',
    notes: (ex.instructions ?? []).slice(0, 3).join(' '),
  };
}

function customToDetailExercise(ex: CustomExercise) {
  const instructions =
    typeof ex.notes === 'string'
      ? ex.notes
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
      : [];
  return {
    id: ex.id,
    name: ex.name,
    equipment: ex.equipment || null,
    primary: Array.isArray(ex.primaryMuscles) ? ex.primaryMuscles : [],
    secondary: Array.isArray(ex.secondaryMuscles) ? ex.secondaryMuscles : [],
    mechanic: ex.mechanic ?? null,
    instructions,
  };
}

export type LabProMode = LabMode | 'bb_tools' | 'pro_substitute';

const MODE_DEFS: Array<{ m: LabProMode; label: string; icon: string; desc: string; color?: string }> = [
  {
    m: 'prescription',
    label: '1 Подбор',
    icon: '📐',
    desc: 'Подбор + нагрузка + блины + тоннаж + 1RM + VBT + ББ-темп/техники (внутри). Выбор упражнения → расчёт.',
  },
  {
    m: 'technique',
    label: '2 Техника',
    icon: '🔬',
    desc: 'Разбор техники выбранного упражнения: биомеханика, подсказки, ошибки, темп, безопасность.',
  },
  {
    m: 'pro_substitute',
    label: '3 ПРО+Замена',
    icon: '🔮',
    desc: 'Force-векторы, stretch-лидеры, покрытие подрегионов, синергия + замены (разрешено/запрещено).',
  },
  { m: 'compare', label: '4 Сравнение', icon: '⚖️', desc: 'Сравнение двух упражнений бок о бок (если выбраны).' },
];

const ExerciseLabMerged: React.FC<{
  onSelectExercise?: (ex: Exercise) => void;
  onClose?: () => void;
}> = ({ onSelectExercise, onClose }) => {
  const [mode, setMode] = useState<LabProMode>('prescription');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => loadLabSelected());
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customInitial, setCustomInitial] = useState<Partial<CustomExerciseDraft> | undefined>(undefined);
  const [customTick, setCustomTick] = useState(0);
  const [customDetailId, setCustomDetailId] = useState<string | null>(null);
  const [v2Open, setV2Open] = useState(false);
  const [smartSwapMode, setSmartSwapMode] = useState<
    'none' | 'shoulder' | 'knee' | 'spine' | 'dumbbells' | 'no_machine'
  >('none');

  const selectedEx = useMemo(() => (selectedId ? getLabExerciseById(selectedId) : undefined), [selectedId]);

  const smartSwapResults = useMemo(() => {
    if (smartSwapMode === 'none' || !selectedEx) return [];
    const selGroup = broadGroupOf(selectedEx.group);
    const pool = EXERCISE_LAB_CATALOG.filter((e) => e.id !== selectedEx.id && broadGroupOf(e.group) === selGroup);
    const matches = pool.filter((e) => {
      const equip = equipmentListOf(e).join(' ').toLowerCase();
      const name = String(e.name || '').toLowerCase();
      if (smartSwapMode === 'dumbbells')
        return equip.includes('dumbbell') || equip.includes('гантел') || name.includes('гантел');
      if (smartSwapMode === 'no_machine')
        return !equip.includes('machine') && !equip.includes('cable') && !equip.includes('тренаж');
      if (smartSwapMode === 'shoulder')
        return (
          !/за голову|брусь|dip|behind/i.test(name) &&
          (equip.includes('cable') ||
            equip.includes('dumbbell') ||
            equip.includes('machine') ||
            name.includes('нейтрал') ||
            name.includes('хаммер') ||
            name.includes('в блок'))
        );
      if (smartSwapMode === 'knee') return !/сисси|sissy|прыж|jump|выпад.*ходьб/i.test(name);
      if (smartSwapMode === 'spine')
        return (
          !/становая|гуд.*морн|good morning|наклон со штангой/i.test(name) &&
          (equip.includes('machine') ||
            equip.includes('cable') ||
            equip.includes('dumbbell') ||
            /жи[м] ногами|упор|груд|тяга сидя|подтяг/i.test(name))
        );
      return true;
    });
    return (matches.length ? matches : pool).slice(0, 3);
  }, [smartSwapMode, selectedEx]);

  useEffect(() => {
    try {
      localStorage.setItem(LAB_STORE_KEY, JSON.stringify({ ...readLabStore(), selectedId }));
    } catch {
      /* ignore */
    }
    notifyIntelUpdated();
  }, [selectedId]);

  useEffect(() => {
    if (!catalogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCatalogOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [catalogOpen]);

  const labTick = useLabRefresh();
  const labCtx = useMemo(() => {
    try {
      return readLabAthleteCtx();
    } catch {
      return null;
    }
  }, [mode, labTick]);
  const labAudit = useMemo(() => {
    try {
      return labCtx ? readLabPlanAudit(labCtx) : null;
    } catch {
      return null;
    }
  }, [labCtx, mode, labTick]);
  const customExercises = useMemo(() => {
    try {
      return loadCustomExercises();
    } catch {
      return [];
    }
  }, [customTick, customOpen, labTick]);
  const customDetailEx = useMemo(
    () => (customDetailId ? (customExercises.find((e) => e.id === customDetailId) ?? null) : null),
    [customDetailId, customExercises],
  );

  useEffect(() => {
    if (onSelectExercise) setCatalogOpen(true);
  }, [onSelectExercise]);

  const handleSelectForCompare = useCallback((id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }, []);
  const handleSelectExercise = useCallback(
    (ex: Exercise) => {
      setSelectedId(ex.id);
      setCustomDetailId(null);
      setCatalogOpen(false);
      if (onSelectExercise) onSelectExercise(ex);
    },
    [onSelectExercise],
  );
  const openCustomSheet = useCallback((initial?: Partial<CustomExerciseDraft>) => {
    setCustomInitial(initial);
    setCustomOpen(true);
  }, []);
  // Deep-link из командной палитры (волна 17): упражнение каталога v2, для
  // которого палитра не нашла lab-id, приходит как pendingV2Id — выбираем его
  // пару в лаборатории, иначе открываем «Своё упражнение» с заполненными полями.
  useEffect(() => {
    try {
      const store = readLabStore();
      const pending = store.pendingV2Id;
      if (typeof pending !== 'string' || !pending) return;
      const rest: Record<string, unknown> = { ...store };
      delete rest.pendingV2Id;
      try {
        localStorage.setItem(LAB_STORE_KEY, JSON.stringify(rest));
      } catch {
        /* приватный режим — ключ просто останется до следующего сохранения */
      }
      const v2 = getExerciseV2(pending);
      if (!v2) return;
      const found = findLabExerciseForV2(v2);
      if (found) {
        setSelectedId(found.id);
        setCustomDetailId(null);
        setCatalogOpen(false);
        if (onSelectExercise) onSelectExercise(found);
      } else {
        openCustomSheet(customDraftFromV2(v2));
      }
    } catch {
      /* битый ключ/окружение — лаборатория открывается как обычно */
    }
    // Одноразовый разбор при монтировании лаборатории.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const handleUseV2Exercise = useCallback(
    (ex: ExerciseV2) => {
      const found = findLabExerciseForV2(ex);
      if (!found) {
        setV2Open(false);
        openCustomSheet(customDraftFromV2(ex));
        notifyLab('Упражнения нет в каталоге лаборатории — добавьте своё (поля заполнены)', 'info');
        return;
      }
      handleSelectExercise(found);
      setV2Open(false);
    },
    [handleSelectExercise, openCustomSheet],
  );
  const handleSubstitute = useCallback(
    (id: string) => {
      let found = getLabExerciseById(id);
      const v2 = found ? undefined : getExerciseV2(id);
      if (v2) found = findLabExerciseForV2(v2);
      if (!found) {
        const key = labNorm(id);
        if (key) found = EXERCISE_LAB_CATALOG.find((e) => labNorm(e.name) === key || labNorm(e.id) === key);
      }
      if (found) {
        handleSelectExercise(found);
        setDetailOpen(false);
        setCustomDetailId(null);
      } else if (v2) {
        // Альтернатива из каталога v2 без пары в лаборатории — как «Выбрать в лаборатории»
        // для неизвестного упражнения v2: закрываем досье и открываем «Своё упражнение» с полями.
        setDetailOpen(false);
        setCustomDetailId(null);
        openCustomSheet(customDraftFromV2(v2));
        notifyLab('Замены нет в каталоге лаборатории — добавьте своё упражнение (поля заполнены)', 'info');
      } else {
        notifyLab('Замена недоступна в каталоге лаборатории', 'info');
      }
    },
    [handleSelectExercise, openCustomSheet],
  );

  const stepIndex = useMemo(() => MODE_DEFS.findIndex((d) => d.m === mode), [mode]);

  const strengthHistory = useMemo(() => {
    try {
      return loadStrengthHistoryFromStorage();
    } catch {
      return null;
    }
  }, []);
  const detailHistory = useMemo(() => {
    if (!selectedEx || !strengthHistory) return null;
    const name = String(selectedEx.name || '')
      .toLowerCase()
      .trim();
    if (!name) return null;
    const ex =
      strengthHistory.exercises.find((e) => e.exerciseName.toLowerCase() === name) ||
      strengthHistory.exercises.find(
        (e) => name.includes(e.exerciseName.toLowerCase()) || e.exerciseName.toLowerCase().includes(name),
      );
    if (!ex) return null;
    return {
      bestE1rm: ex.bestE1rm,
      bestDate: ex.bestDate,
      latestE1rm: ex.latestE1rm,
      lastDoneDate: ex.lastDoneDate,
      daysSince: ex.daysSince,
      points: ex.points.map((p) => ({ date: p.date, e1rm: p.e1rm })),
      totalTonnage: ex.totalTonnage,
      totalSets: ex.totalSets,
      prCount: strengthHistory.prs.filter((pr) => pr.exerciseName === ex.exerciseName).length,
    };
  }, [selectedEx, strengthHistory]);
  const detailV2 = useMemo(
    () => (selectedEx ? (getExerciseV2(selectedEx.id) ?? getExerciseV2(selectedEx.name)) : undefined),
    [selectedEx],
  );
  const detailAlternatives = useMemo(() => {
    if (!selectedEx) return [];
    if (detailV2) {
      return exerciseV2Alternatives(detailV2.id).map((alt) => {
        const legacy = findLabExerciseForV2(alt);
        return {
          id: legacy ? legacy.id : alt.id,
          name: legacy ? legacy.name : alt.name,
          equipment: alt.equipment ?? null,
          primary: Array.isArray(alt.primary) ? alt.primary : [],
        };
      });
    }
    const g = broadGroupOf(selectedEx.group);
    return EXERCISE_LAB_CATALOG.filter((e) => e.id !== selectedEx.id && broadGroupOf(e.group) === g)
      .slice(0, 6)
      .map((e) => ({
        id: e.id,
        name: e.name,
        equipment: equipmentListOf(e).join(', '),
        primary: [String((e as any).group || '')].filter(Boolean),
      }));
  }, [selectedEx, detailV2]);

  const CARD: React.CSSProperties = {
    background: 'var(--ts-surface, var(--surface-1, #12161d))',
    border: '1px solid var(--ts-rule, var(--border-subtle, rgba(248, 250, 252, 0.12)))',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  };
  const saveCustomDraft = (draft: {
    name: string;
    primaryMuscles: string;
    secondaryMuscles: string;
    equipment: string;
    pattern?: string;
    mechanic?: 'compound' | 'isolation';
    notes?: string;
    media?: { dataUrl: string; kind: 'image' | 'gif' | 'video'; addedAt: string } | null;
  }) => {
    const parseList = (s: string) =>
      String(s || '')
        .split(/[,\n;]/)
        .map((x) => x.trim())
        .filter(Boolean);
    try {
      const next = saveCustomExercise({
        name: draft.name,
        primaryMuscles: parseList(draft.primaryMuscles),
        secondaryMuscles: parseList(draft.secondaryMuscles),
        equipment: draft.equipment.trim(),
        pattern: draft.pattern?.trim(),
        mechanic: draft.mechanic,
        notes: draft.notes?.trim(),
        media: draft.media || null,
      });
      setCustomTick((t) => t + 1);
      setCustomOpen(false);
      // Медиа могло не пройти повторную нормализацию хранилища — не врём про успех.
      const mediaLost =
        !!draft.media && !next.some((e) => e.media && e.media.dataUrl === draft.media!.dataUrl.replace(/\s+/g, ''));
      if (mediaLost) notifyLab('Упражнение сохранено, но медиа не принято хранилищем (формат/размер)', 'warning');
      else notifyLab('Своё упражнение сохранено', 'success');
    } catch {
      notifyLab('Не удалось сохранить упражнение', 'warning');
    }
  };
  if (v2Open) {
    return (
      <div
        className="train-exlabmerged tstudio"
        data-studio="exercise"
        style={{
          padding: '4px 0 18px',
          color: 'var(--ts-text, var(--text, #f8fafc))',
          maxWidth: 840,
          margin: '0 auto',
        }}
      >
        <React.Suspense fallback={<SkeletonLines label="Загрузка каталога v2" />}>
          <StudioExerciseV2 onClose={() => setV2Open(false)} onUse={handleUseV2Exercise} />
        </React.Suspense>
      </div>
    );
  }
  if ((detailOpen && selectedEx) || customDetailEx) {
    const detailExercise = customDetailEx
      ? customToDetailExercise(customDetailEx)
      : selectedEx
        ? {
            id: selectedEx.id,
            name: selectedEx.name,
            equipment: equipmentListOf(selectedEx).join(', ') || null,
            primary: [String((selectedEx as any).group || '')].filter(Boolean),
            secondary: [],
            instructions: [],
          }
        : null;
    if (!detailExercise) return null;
    return (
      <div
        className="train-exlabmerged tstudio"
        data-studio="exercise"
        style={{
          padding: '4px 0 18px',
          color: 'var(--ts-text, var(--text, #f8fafc))',
          maxWidth: 840,
          margin: '0 auto',
        }}
      >
        <ExerciseDetailPage
          exercise={detailExercise}
          history={customDetailEx ? null : detailHistory}
          alternatives={customDetailEx ? [] : detailAlternatives}
          onBack={() => {
            setDetailOpen(false);
            setCustomDetailId(null);
          }}
          onSubstitute={handleSubstitute}
          onAddCustom={() => openCustomSheet()}
          onOpenBiomechanics={() => {
            try {
              window.dispatchEvent(new CustomEvent('training-open-tab', { detail: 'biomechanics_lab' }));
            } catch {
              /* ignore */
            }
          }}
        />
        <CustomExerciseSheet
          open={customOpen}
          onClose={() => setCustomOpen(false)}
          onSave={saveCustomDraft}
          initial={customInitial}
        />
      </div>
    );
  }
  return (
    <div
      className="train-exlabmerged tstudio"
      data-studio="exercise"
      style={{
        padding: '4px 0 18px',
        color: 'var(--ts-text, var(--text, #f8fafc))',
        maxWidth: 840,
        margin: '0 auto',
      }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Лаборатория упражнений — единый центр
        </h2>
        <p className="tstudio-stage-sub">
          Подбор → техника → PRO+замена → сравнение. Каталог — быстрый drawer с поиском, избранным и недавними.
        </p>
        <div className="tstudio-row">
          <span className="tstudio-status-tag" data-tone="signal">
            PRO · ЕДИНЫЙ
          </span>
          {labAudit && <span className="tstudio-status-tag">Lab {labAudit.labScore}</span>}
          {onSelectExercise && (
            <span className="tstudio-status-tag" data-tone="warn">
              Режим выбора
            </span>
          )}
          {selectedEx && (
            <button type="button" className="tstudio-btn" onClick={() => setDetailOpen(true)}>
              Досье упражнения
            </button>
          )}
          <button type="button" className="tstudio-btn" onClick={() => openCustomSheet()}>
            Своё упражнение
          </button>
          <button type="button" className="tstudio-btn" onClick={() => setV2Open(true)}>
            Каталог v2
          </button>
          {onClose && (
            <button type="button" className="tstudio-btn" onClick={onClose}>
              ✕ Закрыть
            </button>
          )}
        </div>
      </header>

      {/* Единая шапка */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', ...CARD }}>
        <button
          type="button"
          onClick={() => setCatalogOpen(true)}
          style={{
            flex: '0 0 auto',
            minHeight: 44,
            padding: '8px 14px',
            borderRadius: 10,
            border: '1px solid rgba(0,230,138,0.30)',
            background: 'var(--ts-signal-soft, var(--accent-soft, rgba(0, 230, 138, 0.14)))',
            color: ACCENT,
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 800,
            boxShadow: '0 2px 8px rgba(0,230,138,0.15)',
          }}
        >
          📚 Каталог {selectedEx ? '· выбрано ✓' : '· выбрать'}
        </button>
        {selectedEx ? (
          <span
            style={{
              fontSize: 11,
              color: '#fff',
              background: 'rgba(0,230,138,0.12)',
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid rgba(0,230,138,0.20)',
              fontWeight: 700,
            }}
          >
            ✓ {selectedEx.name}
          </span>
        ) : (
          <span
            style={{
              fontSize: 10,
              color: '#fff',
              background: 'rgba(255,255,255,0.04)',
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            Выбери упражнение — все расчёты подтянутся
          </span>
        )}
        <div style={{ flex: 1 }} />
        {selectedId && (
          <button
            type="button"
            onClick={() => handleSelectForCompare(selectedId)}
            aria-pressed={compareIds.includes(selectedId)}
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 20,
              border: compareIds.includes(selectedId) ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.08)',
              background: compareIds.includes(selectedId) ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
              color: compareIds.includes(selectedId) ? ACCENT : '#fff',
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            {compareIds.includes(selectedId) ? '✓ В сравнении' : '＋ В сравнение'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setMode('compare')}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 20,
            border: mode === 'compare' ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.08)',
            background: mode === 'compare' ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
            color: mode === 'compare' ? ACCENT : '#fff',
            cursor: 'pointer',
            fontSize: 10,
            fontWeight: 700,
          }}
        >
          ⇆ Сравнение {compareIds.length > 0 ? `· ${compareIds.length}` : ''}
        </button>
        {compareIds.length > 0 && (
          <button
            type="button"
            onClick={() => setCompareIds([])}
            aria-label="Очистить список сравнения"
            style={{
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 20,
              border: '1px solid rgba(239,68,68,0.28)',
              background: 'rgba(239,68,68,0.08)',
              color: '#fca5a5',
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        )}
        {labAudit && (
          <>
            <button
              type="button"
              onClick={() => {
                try {
                  const plan = loadLabPlanFromStorage();
                  const dx = collectLabExportDiagnoses(plan, labCtx || {});
                  const html = buildLabExportHtml(labAudit, dx);
                  if (isCapacitorNative()) {
                    saveTextFile('lab-audit.html', html)
                      .then((ok) =>
                        notifyLab(
                          ok ? '📄 Отчёт сохранён / Share' : '⚠️ Не удалось сохранить',
                          ok ? 'success' : 'warning',
                        ),
                      )
                      .catch(() => notifyLab('⚠️ Не удалось сохранить', 'warning'));
                    return;
                  }
                  const w = window.open('', '_blank');
                  if (!w) {
                    notifyLab('⚠️ Всплывающие окна заблокированы', 'warning');
                    return;
                  }
                  w.document.write(html);
                  w.document.close();
                  w.focus();
                  w.print();
                } catch {
                  notifyLab('⚠️ Не удалось подготовить печать', 'warning');
                }
              }}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 20,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              🖨 Печать
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  const plan = loadLabPlanFromStorage();
                  const dx = collectLabExportDiagnoses(plan, labCtx || {});
                  const csv = buildLabExportCsv(dx);
                  if (isCapacitorNative()) {
                    saveTextFile('lab-audit.csv', csv)
                      .then((ok) =>
                        notifyLab(
                          ok ? '📥 CSV сохранён / Share' : '⚠️ Не удалось сохранить CSV',
                          ok ? 'success' : 'warning',
                        ),
                      )
                      .catch(() => notifyLab('⚠️ Не удалось сохранить CSV', 'warning'));
                    return;
                  }
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(blob);
                  a.download = 'lab-audit.csv';
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  notifyLab('📥 CSV скачан', 'success');
                } catch {
                  notifyLab('⚠️ Не удалось экспортировать CSV', 'warning');
                }
              }}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 20,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              📥 CSV
            </button>
          </>
        )}
      </div>

      {/* диагностическая лента по плану */}
      {labAudit ? (
        <div style={{ ...CARD, marginBottom: 10, border: '1px solid rgba(168,85,247,0.20)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#c084fc', marginBottom: 4 }}>
            🔍 Портфель плана: Lab {labAudit.labScore}/100 · {labAudit.totalExercises} упр ·{' '}
            {ruCount(labAudit.totalSets, RU_SETS)}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, fontSize: 10, color: '#fff' }}>
            <span style={{ padding: '2px 8px', borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
              SFR {labAudit.audit.avgSfr != null ? labAudit.audit.avgSfr.toFixed(1) : '—'}
            </span>
            <span style={{ padding: '2px 8px', borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
              lengthened {Math.round(labAudit.audit.lengthenedRatio * 100)}%
            </span>
            <span style={{ padding: '2px 8px', borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
              unilateral {Math.round(labAudit.audit.unilateralRatio * 100)}%
            </span>
            {labAudit.safetyFlags.some((f) => f.blocked) && (
              <span
                style={{ padding: '2px 8px', borderRadius: 12, background: 'rgba(239,68,68,0.12)', color: '#fca5a5' }}
              >
                🚫 {labAudit.safetyFlags.filter((f) => f.blocked).length} с травмой — только замена
              </span>
            )}
            {labCtx && labCtx.weakZones.length > 0 && (
              <span style={{ padding: '2px 8px', borderRadius: 12, background: 'rgba(0,230,138,0.10)', color: ACCENT }}>
                🎯 {labCtx.weakZones.slice(0, 2).join(', ')}
              </span>
            )}
          </div>
          <div style={{ fontSize: 10, color: '#fff', marginTop: 4 }}>
            Выбери упражнение — Шаг 1 покажет диагноз и коррекцию с Δ-превью.
          </div>
        </div>
      ) : (
        <div style={{ ...CARD, marginBottom: 10, fontSize: 10, color: '#fff' }}>
          📭 Нет плана ББ — собери в ББ-авто: лента покажет SFR/lengthened/углы/подрегионы портфеля и диагноз.
        </div>
      )}

      {/* Свои упражнения (E-03) */}
      <div data-testid="lab-custom-exercises" style={{ ...CARD, marginBottom: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT, marginBottom: 6 }}>Свои упражнения</div>
        {customExercises.length === 0 ? (
          <div className="tstudio-small tstudio-muted">Создайте своё упражнение кнопкой «Своё упражнение» в шапке.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {customExercises.map((ex) => {
              const eq = ex.equipment ? equipmentLabelRu(ex.equipment) : '';
              const muscles = [...ex.primaryMuscles, ...ex.secondaryMuscles]
                .map((m) => muscleLabelRu(m))
                .filter(Boolean);
              const meta = [
                eq || 'оборудование не указано',
                muscles.length ? muscles.join(', ') : 'мышцы не указаны',
              ].join(' · ');
              return (
                <button
                  key={ex.id}
                  type="button"
                  className="tstudio-btn"
                  data-custom-ex-id={ex.id}
                  onClick={() => {
                    setDetailOpen(false);
                    setCustomDetailId(ex.id);
                  }}
                  style={{ justifyContent: 'flex-start', flexWrap: 'wrap', gap: '2px 8px', textAlign: 'left' }}
                >
                  <span style={{ fontWeight: 700 }}>{ex.name}</span>
                  <span className="tstudio-small tstudio-muted">{meta}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Умная замена под травму / зал (1 клик) */}
      {selectedEx && (
        <div
          data-testid="lab-smart-swap"
          style={{
            ...CARD,
            marginBottom: 10,
            border: '1px solid rgba(245,158,11,0.28)',
            background: 'rgba(245,158,11,0.05)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', marginBottom: 6 }}>
            🩹 Умная замена для «{selectedEx.name}» под травму / зал
          </div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {[
              { id: 'shoulder', label: 'Плечо' },
              { id: 'knee', label: 'Колено' },
              { id: 'spine', label: 'Поясница' },
              { id: 'dumbbells', label: 'Только гантели' },
              { id: 'no_machine', label: 'Без тренажёров' },
            ].map((chip) => {
              const active = smartSwapMode === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSmartSwapMode((prev) => (prev === chip.id ? 'none' : (chip.id as any)))}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 16,
                    border: active ? '1px solid #fbbf24' : '1px solid rgba(255,255,255,0.12)',
                    background: active ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.04)',
                    color: active ? '#fde68a' : '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          {smartSwapResults.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {smartSwapResults.map((alt) => (
                <div
                  key={alt.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'rgba(24,24,27,0.55)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{alt.name}</div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
                      {String((alt as any).equipment || 'оборудование не указано')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectForCompare(alt.id)}
                    style={{
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid rgba(59,130,246,0.35)',
                      background: 'rgba(59,130,246,0.12)',
                      color: '#93c5fd',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {compareIds.includes(alt.id) ? '✓ В сравнении' : '＋ Сравнить'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectExercise(alt as Exercise);
                      setSmartSwapMode('none');
                    }}
                    style={{
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: `1px solid ${ACCENT}66`,
                      background: 'rgba(0,230,138,0.14)',
                      color: ACCENT,
                      fontSize: 10,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Выбрать
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4 шага — реальная последовательность (допустима нумерация) */}
      <div className="tstudio-seg" aria-label="Шаги лаборатории упражнений" style={{ marginTop: 12 }}>
        {MODE_DEFS.map(({ m, label, desc }) => {
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              title={desc}
              aria-pressed={active}
              className="tstudio-seg-tab"
            >
              {label}
              {m === 'compare' && compareIds.length > 0 ? ` · ${compareIds.length}` : ''}
            </button>
          );
        })}
      </div>

      {mode === 'prescription' && <PrescriptionTab selectedId={selectedId} onSelectExercise={handleSelectExercise} />}
      {mode === 'technique' && <TechniqueTab selectedId={selectedId} onSelectForCompare={handleSelectForCompare} />}
      {mode === 'pro_substitute' && <ProSubstituteTab selectedId={selectedId} />}
      {mode === 'compare' &&
        (compareIds.length >= 1 || selectedId ? (
          <CompareTab initialId1={compareIds[0] || selectedId || ''} initialId2={compareIds[1] || ''} />
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: 20,
              color: DIM,
              fontSize: 11,
              border: '1px dashed rgba(255,255,255,0.08)',
              borderRadius: 8,
            }}
          >
            Выберите упражнения для сравнения: в Шаге 2 нажмите ⇆ или выберите в каталоге. Пока выбрано:{' '}
            {compareIds.length}
          </div>
        ))}

      <CustomExerciseSheet
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onSave={saveCustomDraft}
        initial={customInitial}
      />

      {/* Drawer каталога */}
      {catalogOpen && (
        <div
          onClick={() => setCatalogOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-start',
            padding: '12px 8px',
            overflowY: 'auto',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 760,
              background: '#18181b',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.08)',
              maxHeight: '90vh',
              overflowY: 'auto',
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={() => setCatalogOpen(false)}
              style={{
                float: 'right',
                margin: 8,
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              ✕ Закрыть каталог
            </button>
            <div style={{ paddingTop: 8 }}>
              <ExerciseLabCatalog onSelectExercise={handleSelectExercise} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExerciseLabMerged;
