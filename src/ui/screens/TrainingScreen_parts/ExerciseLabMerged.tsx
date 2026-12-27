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

const LAB_STORE_KEY = 'he_exercise_lab_v1';

function notifyLab(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

function loadLabSelected(): string | null {
  try {
    const j = JSON.parse(localStorage.getItem(LAB_STORE_KEY) || 'null');
    if (typeof j?.selectedId !== 'string') return null;
    return getLabExerciseById(j.selectedId) ? j.selectedId : null;
  } catch {
    return null;
  }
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
      localStorage.setItem(LAB_STORE_KEY, JSON.stringify({ selectedId }));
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
      setCatalogOpen(false);
      if (onSelectExercise) onSelectExercise(ex);
    },
    [onSelectExercise],
  );

  const stepIndex = useMemo(() => MODE_DEFS.findIndex((d) => d.m === mode), [mode]);

  const GLASS: React.CSSProperties = {
    background: 'rgba(24,24,27,0.42)',
    border: '1px solid rgba(255,255,255,0.07)',
    backdropFilter: 'blur(12px)',
    transition: 'all 0.18s ease',
  } as any;
  const CARD: React.CSSProperties = {
    ...GLASS,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    transition: 'all 0.18s ease',
  } as any;
  return (
    <div
      className="train-exlabmerged"
      style={{ padding: '10px 8px 18px', color: '#fff', maxWidth: 760, margin: '0 auto' }}
    >
      <div
        style={{
          ...CARD,
          padding: '14px 14px 12px',
          background: 'linear-gradient(135deg,rgba(0,230,138,0.10),rgba(96,165,250,0.07))',
          border: '1px solid rgba(0,230,138,0.18)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: -18,
            right: -18,
            width: 110,
            height: 110,
            borderRadius: 110,
            background: 'radial-gradient(circle,rgba(0,230,138,0.16),transparent 70%)',
            pointerEvents: 'none',
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg,#00e68a,#00c853)',
              color: '#000',
              fontWeight: 900,
              fontSize: 16,
            }}
          >
            🧬
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#fff', lineHeight: 1 }}>
              Лаборатория упражнений — единый центр
            </div>
            <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.3 }}>
              Подбор → техника → PRO+замена → сравнение. Каталог — быстрый drawer с поиском, избранным и недавними.
            </div>
          </div>
          <span
            style={{
              fontSize: 10,
              padding: '4px 8px',
              borderRadius: 20,
              background: 'rgba(0,230,138,0.12)',
              border: '1px solid rgba(0,230,138,0.22)',
              color: ACCENT,
              fontWeight: 800,
              whiteSpace: 'nowrap',
            }}
          >
            PRO · ЕДИНЫЙ
          </span>
          {labAudit && (
            <span
              style={{
                fontSize: 10,
                padding: '4px 8px',
                borderRadius: 20,
                background: labAudit.labScore >= 70 ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#fff',
                fontWeight: 800,
                whiteSpace: 'nowrap',
              }}
            >
              Lab {labAudit.labScore}
            </span>
          )}
          {onSelectExercise && (
            <span
              style={{
                fontSize: 10,
                color: '#f59e0b',
                background: 'rgba(245,158,11,0.12)',
                padding: '4px 8px',
                borderRadius: 20,
                fontWeight: 800,
                border: '1px solid rgba(245,158,11,0.22)',
              }}
            >
              Режим выбора
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 11,
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.04)',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              ✕ Закрыть
            </button>
          )}
        </div>
        <div
          style={{
            fontSize: 10,
            color: '#fff',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 10,
            padding: '8px 10px',
            lineHeight: 1.45,
          }}
        >
          <b style={{ color: '#fff' }}>Как работает:</b> <span style={{ color: ACCENT }}>Шаг 1</span> — подбор + блины +
          тоннаж + 1RM + VBT + ББ-темп/техники внутри, <span style={{ color: '#60a5fa' }}>Шаг 2</span> — разбор техники
          (биомеханика/подсказки/ошибки), <span style={{ color: '#a78bfa' }}>Шаг 3</span> — force-векторы + замены,{' '}
          <span style={{ color: '#f59e0b' }}>Шаг 4</span> — сравнение.
        </div>
      </div>

      {/* Прогресс-линия 4 шагов */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 10 }}>
        {MODE_DEFS.map((d, i) => (
          <div
            key={d.m}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              background: i <= stepIndex ? `linear-gradient(90deg, ${ACCENT}, #00c853)` : 'rgba(255,255,255,0.08)',
              boxShadow: i <= stepIndex ? `0 0 6px ${ACCENT}55` : 'none',
              transition: 'all 0.2s',
            }}
          />
        ))}
      </div>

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
            background: 'linear-gradient(135deg,rgba(0,230,138,0.14),rgba(0,200,83,0.08))',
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

      {/* 4 шага */}
      <div
        style={{
          position: 'static',
          margin: '-2px -8px 12px',
          padding: '8px',
          background: 'rgba(10,10,12,0.72)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          scrollbarWidth: 'none',
        }}
      >
        {MODE_DEFS.map(({ m, label, icon, desc }) => {
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              title={desc}
              style={{
                flex: '0 0 auto',
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 20,
                border: active ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.08)',
                background: active ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
                color: active ? ACCENT : '#fff',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
                transition: 'all 0.16s',
              }}
            >
              {icon} {label}
              {m === 'compare' && compareIds.length > 0 && (
                <span
                  style={{
                    background: ACCENT,
                    color: '#000',
                    borderRadius: 10,
                    fontSize: 10,
                    padding: '1px 6px',
                    fontWeight: 800,
                  }}
                >
                  {compareIds.length}
                </span>
              )}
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
