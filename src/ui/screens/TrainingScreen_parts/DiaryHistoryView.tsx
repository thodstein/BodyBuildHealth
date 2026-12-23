/** DiaryHistoryView.tsx — режим «История» хаба дневника (вынесен из TrainingDiaryHub). */
import { localIsoDate } from '../../../core/local-date';
import React from 'react';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { epley1RM } from '../../../engines/e1rm';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import { clearStorageTrimWarning } from '../../../engines/workout-logger.engine';
import { loadCheckins, protocolAdherence, mindsetTrends } from '../../../engines/mindset-protocol.engine';
import { loadMobilityCheckins, mobilityAdherence, mobilityTrends } from '../../../engines/mobility-protocol.engine';
import { loadWarmupLog, warmupAdherence, warmupQualityTrend } from '../../../engines/warmup.engine';
import { loadCooldownLog, cooldownAdherence, cooldownQualityTrend } from '../../../engines/cooldown.engine';
import { loadStretchLog } from '../../../engines/stretch-session.engine';
import { Sparkline } from './Sparkline';
import { MiniBarChart } from './DiaryChart';
import { WorkoutWeekCard, DiaryEmptyState, DiarySkeletonCard } from './diary-cards';
import { GRP_RU, GROUP_COLORS } from './diary-tokens';
import { useDiaryHub, type DiaryHubCtx } from './diary-hub-context';
import { mrvBaseForLevel, bestE1rmSeriesForWeek } from './diary-shared';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';
import { ExerciseHistorySheet } from './ExerciseHistorySheet';
import { formatTonnage, formatWeight, getProfileUnits, kgToLb, weightUnitLabel } from '../../../core/profile-units';

const ACCENT = 'var(--accent, #00e68a)';
const CARD: React.CSSProperties = {
  padding: 12,
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(, )',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
  marginBottom: 8,
};
const LABEL: React.CSSProperties = {
  fontSize: 10,
  color: 'var(--text-muted, rgba(248, 250, 252, 0.58))',
  fontWeight: 700,
  letterSpacing: '0.3px',
  textTransform: 'uppercase',
  marginBottom: 8,
};
const INPUT: React.CSSProperties = {
  width: '100%',
  minHeight: 48,
  padding: '10px 12px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(, )',
  color: 'var(--text, #f8fafc)',
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
  transition: 'border-color .15s, box-shadow .15s',
};

export const DiaryHistoryView: React.FC<{ hub: DiaryHubCtx }> = ({ hub }) => {
  const units = getProfileUnits();
  const [exerciseSheet, setExerciseSheet] = React.useState<string | null>(null);
  const {
    diaryProgress,
    historyWorkouts,
    level,
    tprofile,
    linked,
    trainingOutput,
    search,
    setSearch,
    filterGroup,
    setFilterGroup,
    groupPickerOpen,
    setGroupPickerOpen,
    exPickerOpen,
    setExPickerOpen,
    exSearch,
    setExSearch,
    deferredExSearch,
    notesPickerOpen,
    setNotesPickerOpen,
    notesFilter,
    setNotesFilter,
    historyExerciseFilter,
    setHistoryExerciseFilter,
    mesoIds,
    mesoFilter,
    setMesoFilter,
    allExerciseNames,
    groupedHistory,
    filteredHistory,
    filteredHistoryWorkouts,
    historyExpanded,
    setHistoryExpanded,
    trimWarning,
    setTrimWarning,
    progressionAlerts,
    handleEditWorkout,
    handleDeleteWorkout,
    confirmDeleteId,
    setConfirmDeleteId,
    setMode,
    onGoRecord,
    onRefresh,
    isPending,
    historyVisibleCount,
    setHistoryVisibleCount,
  } = hub;
  // Пагинация: не рендерим 200 недель сразу — только видимый срез (декор сохранён, DOM легче)
  const visibleHistory = React.useMemo(
    () => filteredHistory.slice(0, historyVisibleCount),
    [filteredHistory, historyVisibleCount],
  );
  const hasMoreHistory = filteredHistory.length > visibleHistory.length;
  // Мемоизация тяжёлых локальных вычислений — перечитываем localStorage 1 раз, не на каждый ререндер
  const mindsetSummary = React.useMemo(() => {
    try {
      const checks = loadCheckins();
      if (checks.length === 0) return null;
      return { checks, adh: protocolAdherence(30), trends: mindsetTrends(14), last: checks[checks.length - 1] };
    } catch {
      return null;
    }
  }, [historyWorkouts.length]);
  const mobilitySummary = React.useMemo(() => {
    try {
      const checks = loadMobilityCheckins();
      if (checks.length === 0) return null;
      return { checks, adh: mobilityAdherence(30), trends: mobilityTrends(30), last: checks[checks.length - 1] };
    } catch {
      return null;
    }
  }, [historyWorkouts.length]);
  const warmupSummary = React.useMemo(() => {
    try {
      const log = loadWarmupLog();
      if (log.length === 0) return null;
      return { log, adh: warmupAdherence(30), q: warmupQualityTrend(30), last: log[log.length - 1] };
    } catch {
      return null;
    }
  }, [historyWorkouts.length]);
  const cooldownSummary = React.useMemo(() => {
    try {
      const log = loadCooldownLog();
      if (log.length === 0) return null;
      return { log, adh: cooldownAdherence(30), q: cooldownQualityTrend(30), last: log[log.length - 1] };
    } catch {
      return null;
    }
  }, [historyWorkouts.length]);
  return (
    <div className="train-diaryhistory ath-scope">
      {/* Кнопка возврата к записи (История — подвкладка дневника) */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
        <button
          onClick={() => setMode('record')}
          style={{
            minHeight: 44, padding: '8px 14px',
            borderRadius: 8,
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
            border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
            background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
            color: 'var(--text, #f8fafc)',
          }}
        >
          ← В запись
        </button>
        <button
          onClick={() => setMode('summary')}
          style={{
            minHeight: 44, padding: '8px 14px',
            borderRadius: 8,
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
            border: '1px solid var(--info, #1e90ff)',
            background: 'var(--info-soft, rgba(56, 189, 248, 0.14))',
            color: 'var(--info, #1e90ff)',
          }}
        >
          📊 Сводный отчёт
        </button>
        <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>История тренировок и сводка недели</span>
      </div>
      {/* Предупреждение о срезе истории из-за переполнения хранилища */}
      {trimWarning && (
        <div style={{ ...CARD, border: '1px solid var(--warning, #ffa502)', background: 'var(--warn-soft, rgba(255, 165, 2, 0.14))' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #ffa502)' }}>
              ⚠️ История частично обрезана из-за переполнения хранилища
            </div>
            <button
              onClick={() => {
                clearStorageTrimWarning();
                setTrimWarning(null);
              }}
              style={{ minHeight: 44, minWidth: 44, background: 'none', border: 'none', color: 'var(--text, #f8fafc)', cursor: 'pointer', fontSize: 12 }}
            >
              ✕
            </button>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
            Осталось {trimWarning.kept} последних сессий ({new Date(trimWarning.at).toLocaleString('ru-RU')}). Сделайте
            экспорт CSV/JSON в «Инструментах» и удалите старые записи.
          </div>
        </div>
      )}

      {/* Алгоритмические алерты: плато, перегрузка объёма, делод */}
      {progressionAlerts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 4 }}>
          {progressionAlerts.map((a, i) => (
            <div
              key={i}
              style={{
                ...CARD,
                border: `1px solid ${a.type === 'plateau' ? 'var(--warning, #ffa502)' : a.type === 'volume_peak' ? 'var(--danger, #ff4757)' : 'var(--info, #1e90ff)'}`,
                background: `${a.type === 'plateau' ? 'var(--warn-soft, rgba(255, 165, 2, 0.14))' : a.type === 'volume_peak' ? 'var(--danger-soft, rgba(255, 71, 87, 0.14))' : 'var(--info-soft, rgba(56, 189, 248, 0.14))'}`,
                padding: 10,
                marginBottom: 0,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: a.type === 'plateau' ? 'var(--warning, #ffa502)' : a.type === 'volume_peak' ? 'var(--danger, #ff4757)' : 'var(--info, #1e90ff)',
                }}
              >
                {a.type === 'plateau' ? '⏸' : a.type === 'volume_peak' ? '📈' : '📉'} {a.message}
              </div>
              {a.type === 'volume_peak' && (
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                  Рекомендуется разгрузочная неделя или снижение объёма.
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Фильтр по мезоциклу (если записи тегированы mesocycleId) */}
      {mesoIds.length > 0 && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
          <button
            onClick={() => setMesoFilter('all')}
            style={{
              minHeight: 44, padding: '5px 10px',
              borderRadius: 'var(--ath-radius, 14px)',
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer',
              border: mesoFilter === 'all' ? '1px solid var(--accent)' : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
              background: mesoFilter === 'all' ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
              color: mesoFilter === 'all' ? 'var(--accent)' : 'var(--text, #f8fafc)',
            }}
          >
            Все мезоциклы
          </button>
          {mesoIds.map((id) => (
            <button
              key={id}
              onClick={() => setMesoFilter(mesoFilter === id ? 'all' : id)}
              style={{
                minHeight: 44, padding: '5px 10px',
                borderRadius: 'var(--ath-radius, 14px)',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
                border: mesoFilter === id ? '1px solid var(--accent)' : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                background: mesoFilter === id ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                color: mesoFilter === id ? 'var(--accent)' : 'var(--text, #f8fafc)',
              }}
            >
              📈 {id}
            </button>
          ))}
        </div>
      )}
      {/* Search + group filter — неблокирующий ввод (deferred), декор без изменений */}
      <div className="th-filters" style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'stretch' }}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 Поиск по неделе..."
          style={{ minHeight: 48, ...INPUT, flex: 2, opacity: isPending ? 0.85 : 1, transition: 'opacity 0.15s' }}
        />
        <button
          onClick={() => setGroupPickerOpen(true)}
          style={{
            minHeight: 44, flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            cursor: 'pointer',
            minWidth: 0,
            background: filterGroup !== 'all' ? 'var(--surface-2, #181d26)' : 'var(, )',
            border:
              filterGroup !== 'all' ? '1px solid var(, )' : '1px solid var(, )',
            color: 'var(--text, #f8fafc)',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            💪 {filterGroup === 'all' ? 'Все группы' : GRP_RU[filterGroup]}
          </span>
          <span style={{ fontSize: 10, opacity: 0.85, flexShrink: 0 }}>▾</span>
        </button>
      </div>
      {groupPickerOpen && (
        <div
          className="th-popup-backdrop"
          onClick={() => setGroupPickerOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 260,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(6, 8, 12, 0.86)',
            padding: 16,
          }}
        >
          <div
            className="th-popup-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '90%',
              maxWidth: 420,
              maxHeight: '80vh',
              overflowY: 'auto',
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
              boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
              padding: '14px 16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: ACCENT }}>💪 Выбор по группам</div>
              <button
                onClick={() => setGroupPickerOpen(false)}
                style={{
                  minHeight: 44, minWidth: 44, background: 'none',
                  border: 'none',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 18,
                  cursor: 'pointer',
                  padding: 0,
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                onClick={() => {
                  setFilterGroup('all');
                  setGroupPickerOpen(false);
                }}
                style={{
                  minHeight: 44, padding: '10px 14px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: filterGroup === 'all' ? '2px solid var(--accent)' : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  background: filterGroup === 'all' ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  color: 'var(--text, #f8fafc)',
                }}
              >
                Все группы
              </button>
              {Object.entries(GRP_RU).map(([k, v]) => (
                <button
                  key={k}
                  onClick={() => {
                    setFilterGroup(k);
                    setGroupPickerOpen(false);
                  }}
                  style={{
                    minHeight: 44, padding: '10px 14px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: filterGroup === k ? `2px solid ${GROUP_COLORS[k]}` : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                    background: filterGroup === k ? 'var(--surface-2, #181d26)' : 'var(, )',
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  {v}
                  {filterGroup === k ? ' ✓' : ''}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Exercise filter (card-button + popup) */}
      {allExerciseNames.length > 0 && (
        <>
          <div style={{ marginBottom: 6 }}>
            <button
              onClick={() => {
                setExSearch('');
                setExPickerOpen(true);
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: historyExerciseFilter ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                border: historyExerciseFilter ? '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))' : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                color: 'var(--text, #f8fafc)',
                fontSize: 12,
                fontWeight: 600,
                minHeight: 44,
              }}
            >
              <span
                style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                🏋️ {historyExerciseFilter || 'Все упражнения'}
              </span>
              {historyExerciseFilter ? (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setHistoryExerciseFilter('');
                  }}
                  style={{ flexShrink: 0, fontSize: 13, opacity: 0.85 }}
                >
                  ✕
                </span>
              ) : (
                <span style={{ fontSize: 10, opacity: 0.85, flexShrink: 0 }}>▾</span>
              )}
            </button>
          </div>
          {exPickerOpen && (
            <div
              className="th-popup-backdrop"
              onClick={() => setExPickerOpen(false)}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 260,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(6, 8, 12, 0.86)',
                padding: 16,
              }}
            >
              <div
                className="th-popup-card"
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '90%',
                  maxWidth: 420,
                  maxHeight: '80vh',
                  overflowY: 'auto',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
                  padding: '14px 16px',
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}
                >
                  <div style={{ fontSize: 14, fontWeight: 700, color: ACCENT }}>🏋️ Фильтр по упражнению</div>
                  <button
                    onClick={() => setExPickerOpen(false)}
                    style={{
                      minHeight: 44, minWidth: 44, background: 'none',
                      border: 'none',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 18,
                      cursor: 'pointer',
                      padding: 0,
                      lineHeight: 1,
                    }}
                  >
                    ✕
                  </button>
                </div>
                <input
                  type="text"
                  value={exSearch}
                  onChange={(e) => setExSearch(e.target.value)}
                  placeholder="🔍 Найти упражнение..."
                  autoFocus
                  style={{ minHeight: 48, ...INPUT, width: '100%', marginBottom: 10, opacity: isPending ? 0.85 : 1 }}
                />
                <div style={{ maxHeight: '50vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {allExerciseNames
                    .filter((n) => !deferredExSearch || n.toLowerCase().includes(deferredExSearch.toLowerCase()))
                    .map((n) => (
                      <button
                        key={n}
                        onClick={() => {
                          setHistoryExerciseFilter(n);
                          setExPickerOpen(false);
                        }}
                        style={{
                          minHeight: 44, width: '100%',
                          padding: '9px 12px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          border:
                            historyExerciseFilter === n
                              ? '1px solid var(--accent)'
                              : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                          background: historyExerciseFilter === n ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                          color: 'var(--text, #f8fafc)',
                          fontSize: 12,
                        }}
                      >
                        {n}
                        {historyExerciseFilter === n ? ' ✓' : ''}
                      </button>
                    ))}
                  <button
                    onClick={() => {
                      setHistoryExerciseFilter('');
                      setExPickerOpen(false);
                    }}
                    style={{
                      minHeight: 44, width: '100%',
                      padding: '9px 12px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      border: !historyExerciseFilter ? '2px solid var(--accent)' : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      background: !historyExerciseFilter ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    Все упражнения
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {/* Notes filter (card-button + popup) */}
      {groupedHistory.some(([, ws]) => ws.some((w) => w.notes)) && (
        <>
          <div style={{ marginBottom: 6 }}>
            <button
              onClick={() => setNotesPickerOpen(true)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: notesFilter ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                border: notesFilter ? '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))' : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                color: 'var(--text, #f8fafc)',
                fontSize: 12,
                fontWeight: 600,
                minHeight: 44,
              }}
            >
              <span
                style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                📝 {notesFilter || 'Фильтр по заметкам'}
              </span>
              {notesFilter ? (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setNotesFilter('');
                  }}
                  style={{ flexShrink: 0, fontSize: 13, opacity: 0.85 }}
                >
                  ✕
                </span>
              ) : (
                <span style={{ fontSize: 10, opacity: 0.85, flexShrink: 0 }}>▾</span>
              )}
            </button>
          </div>
          {notesPickerOpen && (
            <div
              className="th-popup-backdrop"
              onClick={() => setNotesPickerOpen(false)}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 260,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(6, 8, 12, 0.86)',
                padding: 16,
              }}
            >
              <div
                className="th-popup-card"
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '90%',
                  maxWidth: 420,
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
                  padding: '14px 16px',
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}
                >
                  <div style={{ fontSize: 14, fontWeight: 700, color: ACCENT }}>📝 Фильтр по заметкам</div>
                  <button
                    onClick={() => setNotesPickerOpen(false)}
                    style={{
                      minHeight: 44, minWidth: 44, background: 'none',
                      border: 'none',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 18,
                      cursor: 'pointer',
                      padding: 0,
                      lineHeight: 1,
                    }}
                  >
                    ✕
                  </button>
                </div>
                <input
                  type="text"
                  value={notesFilter}
                  onChange={(e) => setNotesFilter(e.target.value)}
                  placeholder="Текст заметки / сплита..."
                  autoFocus
                  style={{ minHeight: 48, ...INPUT, width: '100%', marginBottom: 12 }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => {
                      setNotesFilter('');
                      setNotesPickerOpen(false);
                    }}
                    style={{
                      minHeight: 44, flex: 1,
                      padding: '10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      border: '1px solid var(--border-strong, rgba(255, 255, 255, 0.16))',
                      background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                      color: 'var(--text, #f8fafc)',
                      fontWeight: 600,
                      fontSize: 12,
                    }}
                  >
                    Сбросить
                  </button>
                  <button
                    onClick={() => setNotesPickerOpen(false)}
                    style={{
                      minHeight: 44, flex: 1,
                      padding: '10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      border: 'none',
                      background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                      color: 'var(--accent-contrast, #06281c)',
                      fontWeight: 700,
                      fontSize: 12,
                    }}
                  >
                    Готово
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {filteredHistory.length > 0 && (
        <div className="th-expand" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6, gap: 6 }}>
          <button
            onClick={() => setHistoryExpanded('__all__')}
            style={{
              minHeight: 44, fontSize: 10,
              color: 'var(--text, #f8fafc)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '2px 4px',
            }}
          >
            ▾ Развернуть все
          </button>
          <button
            onClick={() => setHistoryExpanded(null)}
            style={{
              minHeight: 44, fontSize: 10,
              color: 'var(--text, #f8fafc)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '2px 4px',
            }}
          >
            ▸ Свернуть все
          </button>
        </div>
      )}
      {/* Exercise-specific stats when filtered */}
      {historyExerciseFilter &&
        filteredHistoryWorkouts.length > 0 &&
        (() => {
          const q = historyExerciseFilter.toLowerCase();
          const exSessions = filteredHistoryWorkouts.flatMap((w) =>
            w.exercises.filter((e: any) => (e.exerciseName || '').toLowerCase().includes(q)),
          );
          const totalVol = exSessions.reduce((s, e) => s + (e.totalVolume || 0), 0);
          const bestE1RM = Math.max(0, ...exSessions.map((e: any) => e.estimated1RM || 0));
          const totalSets = exSessions.reduce((s, e) => s + (e.sets?.length || 0), 0);
          const latestE1RM = exSessions[exSessions.length - 1]?.estimated1RM || 0;
          const prevE1RM = exSessions.length >= 2 ? exSessions[exSessions.length - 2]?.estimated1RM || 0 : latestE1RM;
          const delta = prevE1RM > 0 ? Math.round(((latestE1RM - prevE1RM) / prevE1RM) * 100) : 0;
          return (
            <div style={CARD}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div style={LABEL}>🏋️ {historyExerciseFilter}</div>
                <button
                  onClick={() => setHistoryExerciseFilter('')}
                  style={{ minHeight: 44, fontSize: 10, color: 'var(--text, #f8fafc)', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  ✕ сброс
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, fontSize: 10 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text, #f8fafc)' }}>Объём</div>
                  <div style={{ fontWeight: 700, color: ACCENT }}>{formatTonnage(totalVol, units)}</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text, #f8fafc)' }}>Лучший e1RM</div>
                  <div style={{ fontWeight: 700, color: 'var(--warning, #ffa502)' }}>{formatWeight(bestE1RM, units)}</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text, #f8fafc)' }}>Сетов</div>
                  <div style={{ fontWeight: 700, color: 'var(--info, #1e90ff)' }}>{totalSets}</div>
                </div>
              </div>
              {delta !== 0 && (
                <div
                  style={{ fontSize: 10, textAlign: 'center', marginTop: 4, color: delta > 0 ? 'var(--success, #2ed573)' : 'var(--danger, #ff4757)' }}
                >
                  {delta > 0 ? '↑' : '↓'} {Math.abs(delta)}% к предыдущему e1RM
                </div>
              )}
            </div>
          );
        })()}
      {/* Психо-чек-ины: сводка (из вкладки «Психология») — мемоизировано, не дергает localStorage каждый рендер */}
      {mindsetSummary &&
        (() => {
          const { checks, adh, trends, last } = mindsetSummary;
          const avg = (v: number) => (v > 0 ? v.toFixed(1) : '—');
          return (
            <div
              style={{ ...CARD, border: '1px solid var(--accent-purple, #a78bfa)', background: 'var(--surface-2, #181d26)' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={LABEL}>🧠 Психо-чек-ины</div>
                <span style={{ fontSize: 9, color: 'var(--accent-purple, #a78bfa)' }}>
                  последний: {last.date.slice(5).replace('-', '.')} · уверенность {last.confidence}/5
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Чек-инов · 14д</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>{trends.count}</div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Приверженность</div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: adh.pct >= 80 ? 'var(--success, #2ed573)' : adh.pct >= 40 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)',
                    }}
                  >
                    {adh.total > 0 ? `${adh.pct}%` : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Фокус · 14д</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--info, #1e90ff)' }}>{avg(trends.averages.focus)}</div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Уверенность · 14д</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                    {avg(trends.averages.confidence)}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      {/* Мобильность: сводка (из вкладки «Мобильность») — мемоизировано */}
      {mobilitySummary &&
        (() => {
          const { adh: madh, trends: mtr, last: mlast } = mobilitySummary;
          return (
            <div
              style={{ ...CARD, border: '1px solid var(--info-soft, rgba(56, 189, 248, 0.14))', background: 'var(--info-soft, rgba(56, 189, 248, 0.14))' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={LABEL}>🧘 Мобильность</div>
                <span style={{ fontSize: 9, color: 'var(--info, #1e90ff)' }}>
                  последний: {mlast.date.slice(5).replace('-', '.')} · ROM{' '}
                  {mlast.romScore === null ? '—' : `${mlast.romScore}/5`}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Чек-инов · 30д</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--info, #1e90ff)' }}>{mtr.count}</div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Приверженность</div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: madh.pct >= 70 ? 'var(--success, #2ed573)' : madh.pct >= 40 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)',
                    }}
                  >
                    {madh.total > 0 ? `${madh.pct}%` : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Средний ROM</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                    {mtr.avgRom > 0 ? mtr.avgRom.toFixed(1) : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Выполнено дней</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>{madh.done}</div>
                </div>
              </div>
            </div>
          );
        })()}
      {/* Разминка: сводка (дневник разминки) — мемоизировано */}
      {warmupSummary &&
        (() => {
          const { adh: wadh, q: wq, last: wlast } = warmupSummary;
          return (
            <div
              style={{ ...CARD, border: '1px solid var(--warn-soft, rgba(255, 165, 2, 0.14))', background: 'var(--warn-soft, rgba(255, 165, 2, 0.14))' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={LABEL}>🔥 Разминка</div>
                <span style={{ fontSize: 9, color: 'var(--warning, #ffa502)' }}>
                  последний: {wlast.date.slice(5).replace('-', '.')} ·{' '}
                  {wlast.done
                    ? `выполнена${wlast.quality !== null ? `, качество ${wlast.quality}/5` : ''}`
                    : 'пропущена'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Записей · 30д</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--warning, #ffa502)' }}>{wadh.total}</div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Приверженность</div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: wadh.pct >= 80 ? 'var(--success, #2ed573)' : wadh.pct >= 50 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)',
                    }}
                  >
                    {wadh.total > 0 ? `${wadh.pct}%` : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Ср. качество</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                    {wq.count > 0 ? wq.avg.toFixed(1) : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Выполнено дней</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>{wadh.done}</div>
                </div>
              </div>
            </div>
          );
        })()}
      {/* Заминка: сводка (дневник заминки) — мемоизировано */}
      {cooldownSummary &&
        (() => {
          const { adh: cadh, q: cq, last: clast } = cooldownSummary;
          return (
            <div
              style={{ ...CARD, border: '1px solid var(--info-soft, rgba(56, 189, 248, 0.14))', background: 'var(--info-soft, rgba(56, 189, 248, 0.14))' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={LABEL}>❄️ Заминка</div>
                <span style={{ fontSize: 9, color: 'var(--info, #1e90ff)' }}>
                  последний: {clast.date.slice(5).replace('-', '.')} ·{' '}
                  {clast.done
                    ? `выполнена${clast.quality !== null ? `, качество ${clast.quality}/5` : ''}`
                    : 'пропущена'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Записей · 30д</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--info, #1e90ff)' }}>{cadh.total}</div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Приверженность</div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: cadh.pct >= 80 ? 'var(--success, #2ed573)' : cadh.pct >= 50 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)',
                    }}
                  >
                    {cadh.total > 0 ? `${cadh.pct}%` : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Ср. качество</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                    {cq.count > 0 ? cq.avg.toFixed(1) : '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Выполнено дней</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>{cadh.done}</div>
                </div>
              </div>
            </div>
          );
        })()}
      {isPending && <DiarySkeletonCard lines={4} />}
      {visibleHistory.map(([week, workouts], wi) => (
        <WorkoutWeekCard
          key={week}
          weekLabel={week}
          workouts={workouts}
          prevWorkouts={wi < visibleHistory.length - 1 ? visibleHistory[wi + 1][1] : undefined}
          e1rmSeries={bestE1rmSeriesForWeek(workouts)}
          level={hub.level}
          expanded={historyExpanded === '__all__' || historyExpanded === week}
          onToggle={() => setHistoryExpanded((prev: string | null) => (prev === week ? null : week))}
          onEdit={handleEditWorkout}
          onDelete={(w) => setConfirmDeleteId(w.id)}
          confirmDeleteId={confirmDeleteId}
          onConfirmDelete={handleDeleteWorkout}
          onCancelDelete={() => setConfirmDeleteId(null)}
          onOpenExercise={(name) => setExerciseSheet(name)}
        />
      ))}
      <ExerciseHistorySheet
        exerciseName={exerciseSheet}
        historyWorkouts={historyWorkouts}
        onClose={() => setExerciseSheet(null)}
      />
      {hasMoreHistory && (
        <button
          className="th-more"
          onClick={() => setHistoryVisibleCount(historyVisibleCount + 10)}
          style={{
            minHeight: 44, width: '100%',
            padding: '10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--accent-purple, #a78bfa)',
            background: 'var(--surface-2, #181d26)',
            color: 'var(--accent-purple, #a78bfa)',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          Показать еще 10 · осталось {filteredHistory.length - visibleHistory.length}
        </button>
      )}
      {filteredHistory.length === 0 && (
        <DiaryEmptyState
          icon="📜"
          title={search || historyExerciseFilter ? 'Ничего не найдено' : 'Нет тренировок'}
          description={
            search || historyExerciseFilter
              ? 'Попробуйте изменить поиск или сбросить фильтры.'
              : 'Запишите первую тренировку — она появится здесь.'
          }
          onRecord={
            !search && !historyExerciseFilter
              ? () => {
                  setMode('record');
                  onGoRecord?.();
                }
              : undefined
          }
        />
      )}

      {/* Аналитика и сводки — под списком: сначала тренировки, потом разбор */}
      <div data-pl="history-analytics" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0 6px' }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.4, color: ACCENT, textTransform: 'uppercase' }}>
          📊 Аналитика и сводки
        </span>
        <span style={{ flex: 1, height: 1, background: 'var(--surface-2, #181d26)' }} />
      </div>
      {/* План vs факт: синхронизация с планом недели */}
      {trainingOutput?.plan &&
        trainingOutput.plan.some((d: any) => (d.exercises || []).length > 0) &&
        (() => {
          const weekAgo = new Date();
          weekAgo.setDate(weekAgo.getDate() - 7);
          const factWeek = historyWorkouts.filter((w) => new Date(w.date) >= weekAgo);
          const plannedDays = trainingOutput.plan.filter((d: any) => (d.exercises || []).length > 0);
          const plannedSets = plannedDays.reduce(
            (s: number, d: any) =>
              s + (d.exercises || []).reduce((ss: number, e: any) => ss + (Number(e.sets) || 0), 0),
            0,
          );
          const factSets = factWeek.reduce(
            (s, w) => s + w.exercises.reduce((ss, e) => ss + (e.sets?.length || 0), 0),
            0,
          );
          const adherence = plannedSets > 0 ? Math.min(100, Math.round((factSets / plannedSets) * 100)) : 0;
          // Поупражненное выполнение: план-имена из текущего дня плана vs факт-имена
          const plannedNames = new Set(
            plannedDays.flatMap((d: any) =>
              (d.exercises || []).map((e: any) => (e.name || '').toLowerCase()).filter(Boolean),
            ),
          );
          const factNames = new Map<string, number>();
          factWeek.forEach((w) =>
            w.exercises.forEach((e) => {
              const n = (e.exerciseName || '').toLowerCase();
              if (n) factNames.set(n, (factNames.get(n) || 0) + (e.sets?.length || 0));
            }),
          );
          const matched = [...plannedNames].filter((n) =>
            [...factNames.keys()].some((f) => f.includes(n) || n.includes(f)),
          ).length;
          const matchPct = plannedNames.size > 0 ? Math.round((matched / plannedNames.size) * 100) : 0;
          const color = adherence >= 80 ? 'var(--success, #2ed573)' : adherence >= 50 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)';
          return (
            <div className="th-planfact" style={CARD}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={LABEL}>📋 План vs факт</div>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 9,
                    padding: '2px 8px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--info-soft, rgba(56, 189, 248, 0.14))',
                    color: 'var(--info, #1e90ff)',
                    border: '1px solid var(--info, #1e90ff)',
                  }}
                >
                  🔄 Синхронизировано с планом
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }}>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Сессий (план/факт)</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                    {plannedDays.length}
                    <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}> / {factWeek.length}</span>
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Подходов (план/факт)</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                    {plannedSets}
                    <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}> / {factSets}</span>
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Выполнение</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color }}>{adherence}%</div>
                </div>
              </div>
              <div style={{ height: 6, background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))', borderRadius: 3, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${adherence}%`,
                    background: color,
                    borderRadius: 3,
                    transition: 'width 0.3s',
                  }}
                />
              </div>
              <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Упражнений плана выполнено: {matched} из {plannedNames.size} ({matchPct}%)
              </div>
              {(() => {
                // Пропущенные плановые дни: день плана (0=Пн) vs дни недели с факт-тренировками
                const dayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
                const factDays = new Set(factWeek.map((w) => (new Date(w.date).getDay() + 6) % 7));
                const missed = plannedDays
                  .filter((d: any) => typeof d.day === 'number' && !factDays.has(d.day % 7))
                  .map((d: any) => `${dayNames[d.day % 7]} (${d.name})`);
                if (missed.length === 0) return null;
                return (
                  <div
                    style={{
                      marginTop: 6,
                      padding: '6px 10px',
                      borderRadius: 8,
                      fontSize: 10,
                      background: 'var(--warn-soft, rgba(255, 165, 2, 0.14))',
                      border: '1px solid var(--warn-soft, rgba(255, 165, 2, 0.14))',
                      color: 'var(--warning, #ffa502)',
                    }}
                  >
                    ⏭ Пропущено: {missed.join(', ')}
                  </div>
                );
              })()}
            </div>
          );
        })()}

      {/* Сводка недели для копирования */}
      {historyWorkouts.length > 0 &&
        (() => {
          const weekAgo = new Date();
          weekAgo.setDate(weekAgo.getDate() - 7);
          const lastWeek = historyWorkouts.filter((w) => new Date(w.date) >= weekAgo);
          if (lastWeek.length === 0) return null;
          const prevWeek = historyWorkouts.filter((w) => {
            const d = new Date(w.date);
            return d < weekAgo && d >= new Date(weekAgo.getTime() - 7 * 86400000);
          });
          const vol = lastWeek.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
          const sets = lastWeek.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + (e.sets?.length || 0), 0), 0);
          const prevVol = prevWeek.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
          const volDelta = prevVol > 0 ? Math.round(((vol - prevVol) / prevVol) * 100) : 0;
          const best = lastWeek
            .flatMap((w) => w.exercises.map((e) => ({ name: e.exerciseName, e1rm: e.estimated1RM || 0 })))
            .sort((a, b) => b.e1rm - a.e1rm)[0];
          // Психо-чек-ины и мобильность за неделю (для сводки)
          const weekAgoStr = localIsoDate(weekAgo);
          const mindWeek = loadCheckins().filter((c) => c.date >= weekAgoStr);
          const confAvg =
            mindWeek.length > 0 ? (mindWeek.reduce((s, c) => s + c.confidence, 0) / mindWeek.length).toFixed(1) : '';
          const mobWeek = loadMobilityCheckins().filter((c) => c.date >= weekAgoStr);
          const mobDoneWeek = mobWeek.filter((c) => c.done).length;
          // Разминка за неделю
          const warmWeek = loadWarmupLog().filter((e) => e.date >= weekAgoStr);
          const warmDoneWeek = warmWeek.filter((e) => e.done).length;
          // Заминка за неделю
          const coolWeek = loadCooldownLog().filter((e) => e.date >= weekAgoStr);
          const coolDoneWeek = coolWeek.filter((e) => e.done).length;
          // Сессии растяжки за неделю (минуты)
          const stretchWeek = loadStretchLog().filter((e) => e.date >= weekAgoStr && e.done);
          const stretchMinWeek = stretchWeek.reduce((s, e) => s + e.durationMin, 0);
          const summary = [
            `📅 Неделя: ${lastWeek[0].date.slice(8, 10)}.${lastWeek[0].date.slice(5, 7)} — ${lastWeek[lastWeek.length - 1].date.slice(8, 10)}.${lastWeek[lastWeek.length - 1].date.slice(5, 7)}`,
            `🏋️ Тренировок: ${lastWeek.length} (${prevWeek.length ? `прошлая: ${prevWeek.length}` : 'прошлая: —'})`,
            `⚖️ Объём: ${formatTonnage(vol, units)} (${volDelta >= 0 ? '+' : ''}${volDelta}%) · подходов: ${sets}`,
            best && best.e1rm > 0 ? `🏆 Лучший e1RM: ${best.name} — ${formatWeight(best.e1rm, units)}` : '',
            mindWeek.length > 0 ? `🧠 Психо: ${mindWeek.length} чек-ин(а) · уверенность ${confAvg}/5` : '',
            mobWeek.length > 0 ? `🧘 Мобильность: ${mobDoneWeek}/${mobWeek.length} дней выполнено` : '',
            warmWeek.length > 0 ? `🔥 Разминка: ${warmDoneWeek}/${warmWeek.length} дней` : '',
            coolWeek.length > 0 ? `❄️ Заминка: ${coolDoneWeek}/${coolWeek.length} дней` : '',
            stretchWeek.length > 0 ? `🧘 Растяжка: ${stretchMinWeek} мин` : '',
            lastWeek[0].notes ? `📝 ${lastWeek[0].notes}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          return (
            <div className="th-weeksum" style={CARD}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ ...LABEL, marginBottom: 0 }}>📄 Сводка недели</div>
                <button
                  onClick={() => navigator.clipboard?.writeText(summary)}
                  style={{
                    minHeight: 44, padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 10,
                    background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
                    color: 'var(--accent, #00e68a)',
                    border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))',
                    cursor: 'pointer',
                  }}
                >
                  📋 Копировать
                </button>
              </div>
              <pre
                style={{
                  margin: '6px 0 0',
                  fontSize: 10,
                  color: 'var(--text, #f8fafc)',
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit',
                }}
              >
                {summary}
              </pre>
            </div>
          );
        })()}
      <div className="th-main" style={CARD}>
        <div style={LABEL}>📜 История тренировок</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {[
            { label: 'Недель', value: diaryProgress.length, color: 'var(--success, #2ed573)' },
            { label: 'Тренировок', value: diaryProgress.reduce((s, w) => s + w.workoutCount, 0), color: 'var(--info, #1e90ff)' },
            {
              label: 'Объём',
              value:
                diaryProgress.length > 0
                  ? formatTonnage(diaryProgress[diaryProgress.length - 1]?.totalVolume || 0, units)
                  : '—',
              color: 'var(--warning, #ffa502)',
            },
            {
              label: 'ACWR',
              value: (() => {
                try {
                  const s = loadSRPESessions();
                  if (s.length < 2) return '—';
                  return acuteChronicRatio(toDailyLoads(s)).ratio.toFixed(2);
                } catch {
                  return '—';
                }
              })(),
              color: 'var(--success, #2ed573)',
            },
          ].map((s, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                borderRadius: 8,
                padding: '6px 4px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{s.label}</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: s.color }}>{s.value}</div>
            </div>
          ))}
        </div>
        {/* Heatmap — redesigned with month labels + tooltips; начало выровнено на понедельник */}
        {historyWorkouts.length > 0 &&
          (() => {
            const byDay: Record<string, number> = {};
            historyWorkouts.forEach((w: any) => {
              byDay[w.date] =
                (byDay[w.date] || 0) + (w.exercises || []).reduce((s: number, e: any) => s + (e.totalVolume || 0), 0);
            });
            // Локальные даты (toISOString даёт UTC-сдвиг для UTC+3…+12) + выравнивание на Пн:
            // иначе подписи Пн/Ср/Пт/Вс не совпадают с реальными днями недели.
            const toLocalIso = (d: Date) =>
              `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const DAYS = 84;
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const start = new Date(today);
            start.setDate(start.getDate() - (DAYS - 1));
            const leadPad = (start.getDay() + 6) % 7;
            const cells: { date: string; vol: number; pad: boolean }[] = [];
            for (let i = 0; i < leadPad; i++) cells.push({ date: '', vol: -1, pad: true });
            for (let i = DAYS - 1; i >= 0; i--) {
              const d = new Date(today);
              d.setDate(d.getDate() - i);
              const iso = toLocalIso(d);
              cells.push({ date: iso, vol: byDay[iso] || 0, pad: false });
            }
            while (cells.length % 7 !== 0) cells.push({ date: '', vol: -1, pad: true });
            const allWeeks: { date: string; vol: number; pad: boolean }[][] = [];
            for (let w = 0; w < cells.length; w += 7) allWeeks.push(cells.slice(w, w + 7));
            const weeks = allWeeks.slice(-12);
            const maxVol = Math.max(1, ...weeks.flat().map((c) => (c.pad ? 0 : c.vol)));
            const heatColor = (c: { vol: number; pad: boolean }) => {
              if (c.pad) return 'transparent';
              const v = c.vol;
              if (v === 0) return 'var(--surface-subtle, rgba(255, 255, 255, 0.045))';
              const t = v / maxVol;
              if (t < 0.25) return 'var(--accent-soft, rgba(0, 230, 138, 0.14))';
              if (t < 0.5) return 'var(--accent-line, rgba(0, 230, 138, 0.45))';
              if (t < 0.75) return 'var(--accent-line, rgba(0, 230, 138, 0.45))';
              return 'var(--accent, #00e68a)';
            };
            // Month labels: find first day of each week column
            const monthNames = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
            const monthLabels: { week: number; label: string }[] = [];
            let lastMonth = -1;
            weeks.forEach((wk, wi) => {
              const first = wk.find((c) => !c.pad);
              if (first) {
                const m = new Date(first.date + 'T12:00:00').getMonth();
                if (m !== lastMonth) {
                  monthLabels.push({ week: wi, label: monthNames[m] });
                  lastMonth = m;
                }
              }
            });
            return (
              <div
                className="th-heatmap"
                style={{
                  marginBottom: 8,
                  padding: 10,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                }}
              >
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', fontWeight: 700, marginBottom: 6 }}>
                  🔥 Тепловая карта (12 нед)
                </div>
                {/* Month labels row */}
                <div style={{ display: 'flex', gap: 3, marginBottom: 2 }}>
                  {weeks.map((_, wi) => {
                    const ml = monthLabels.find((m) => m.week === wi);
                    return (
                      <div
                        key={wi}
                        style={{
                          flex: 1,
                          fontSize: 9,
                          color: ml ? 'var(--text, #f8fafc)' : 'transparent',
                          fontWeight: ml ? 600 : 400,
                          textAlign: 'center',
                        }}
                      >
                        {ml?.label || ''}
                      </div>
                    );
                  })}
                </div>
                {/* День labels + grid */}
                <div style={{ display: 'flex', gap: 3 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginRight: 2 }}>
                    {['Пн', '', 'Ср', '', 'Пт', '', 'Вс'].map((d, i) => (
                      <div
                        key={i}
                        style={{ fontSize: 9, color: 'var(--text, #f8fafc)', height: 12, display: 'flex', alignItems: 'center' }}
                      >
                        {d}
                      </div>
                    ))}
                  </div>
                  {weeks.map((wk, wi) => (
                    <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
                      {wk.map((c, di) => (
                        <div
                          key={di}
                          title={c.pad ? undefined : `${c.date}${c.vol > 0 ? ': ' + formatWeight(c.vol, units) : ''}`}
                          style={{
                            height: 12,
                            borderRadius: 2,
                            background: heatColor(c),
                            transition: 'background 0.2s',
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>
                {/* Legend */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    justifyContent: 'flex-end',
                    marginTop: 6,
                    fontSize: 8,
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  <span>меньше</span>
                  {[0.1, 0.3, 0.5, 0.8].map((t, i) => (
                    <div
                      key={i}
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: heatColor({ vol: maxVol * t, pad: false }),
                      }}
                    />
                  ))}
                  <span>больше</span>
                </div>
              </div>
            );
          })()}
        {/* MRV alerts */}
        {historyWorkouts.length > 0 &&
          (() => {
            const mrvBase = mrvBaseForLevel(level, !!tprofile?.onCourse);
            const ws = (d0: Date) => {
              const x = new Date(d0);
              const day = (x.getDay() + 6) % 7;
              x.setDate(x.getDate() - day);
              x.setHours(0, 0, 0, 0);
              return x;
            };
            const now = new Date();
            const wkSets = (weeksAgo: number) => {
              const s = ws(now);
              s.setDate(s.getDate() - weeksAgo * 7);
              const e = new Date(s);
              e.setDate(e.getDate() + 6);
              const ss = localIsoDate(s),
                ee = localIsoDate(e);
              const m: Record<string, number> = {};
              historyWorkouts.forEach((w: any) => {
                if (w.date >= ss && w.date <= ee)
                  (w.exercises || []).forEach((ex: any) => {
                    const cat = EXERCISE_CATALOG.find((c: any) => c.id === ex.exerciseId);
                    if (cat) m[cat.group] = (m[cat.group] || 0) + (ex.sets?.length || 0);
                  });
              });
              return m;
            };
            const w1 = wkSets(1),
              w2 = wkSets(0);
            const groups2 = Array.from(new Set([...Object.keys(w1), ...Object.keys(w2)]));
            const over2 = groups2.filter((g) => (w1[g] || 0) > mrvBase && (w2[g] || 0) > mrvBase);
            const over1 = groups2.filter(
              (g) => ((w1[g] || 0) > mrvBase || (w2[g] || 0) > mrvBase) && !over2.includes(g),
            );
            if (over2.length === 0 && over1.length === 0) return null;
            const ru = (g: string) => GRP_RU[g] || g;
            const color = over2.length > 0 ? 'var(--danger, #ff4757)' : 'var(--warning, #ffa502)';
            return (
              <div
                className="th-mrv"
                style={{
                  marginBottom: 8,
                  padding: 10,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: over2.length > 0 ? 'var(--danger-soft, rgba(255, 71, 87, 0.14))' : 'var(--warn-soft, rgba(255, 165, 2, 0.14))',
                  border: '1px solid var(, )',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color, marginBottom: 4 }}>
                  {over2.length > 0 ? '🔴 Риск перетренированности' : '🟡 Превышение объёма'}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                  {over2.length > 0
                    ? `Группы выше MRV (${ruCount(Math.round(mrvBase), RU_SETS)}) 2 недели подряд: ${over2.map(ru).join(', ')}. Снизьте объём на 10–15% в следующем микроцикле.`
                    : `Группы выше MRV на прошлой/текущей неделе: ${over1.map(ru).join(', ')}. Следите за восстановлением.`}
                </div>
              </div>
            );
          })()}
        {/* Volume chart */}
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>📈 Тоннаж по неделям</div>
          <MiniBarChart
            data={diaryProgress.slice(-12).map((w) => ({
              value: units === 'imperial' ? kgToLb(w.totalVolume) : w.totalVolume,
              label: `${w.year % 100}.${String(w.week).padStart(2, '0')}`,
              color:
                w.totalVolume === Math.max(...diaryProgress.map((w2) => w2.totalVolume), 1)
                  ? 'var(--accent, #00e68a)'
                  : 'var(--accent-line, rgba(0, 230, 138, 0.45))',
            }))}
            width={300}
            height={55}
            valueSuffix={` ${weightUnitLabel(units)}`}
          />
        </div>
        {/* Exercise progress mini-charts */}
        {historyWorkouts.length >= 2 &&
          (() => {
            const byEx: Record<string, { date: string; e1rm: number }[]> = {};
            historyWorkouts.forEach((w: any) =>
              (w.exercises || []).forEach((e: any) => {
                const best = (e.sets || []).reduce(
                  (m: number, s: any) => Math.max(m, epley1RM(s.weight || 0, s.reps || 0)),
                  0,
                );
                if (best <= 0) return;
                const name = e.exerciseName || e.exerciseId || '—';
                (byEx[name] = byEx[name] || []).push({ date: w.date, e1rm: Math.round(best) });
              }),
            );
            const topEx = Object.entries(byEx)
              .filter(([, arr]) => arr.length >= 2)
              .sort((a, b) => b[1].length - a[1].length)
              .slice(0, 4);
            if (topEx.length === 0) return null;
            return (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>📈 Прогресс e1RM по упражнениям</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {topEx.map(([name, arr]) => {
                    const sorted = arr.sort((a, b) => a.date.localeCompare(b.date));
                    const latest = sorted[sorted.length - 1].e1rm;
                    const prev = sorted.length >= 2 ? sorted[sorted.length - 2].e1rm : latest;
                    const delta = prev > 0 ? Math.round(((latest - prev) / prev) * 100) : 0;
                    return (
                      <div
                        key={name}
                        style={{ background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))', borderRadius: 6, padding: '4px 6px' }}
                      >
                        <div
                          style={{
                            fontSize: 9,
                            color: 'var(--text, #f8fafc)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {name}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Sparkline
                            data={sorted.map((p) => (units === 'imperial' ? kgToLb(p.e1rm) : p.e1rm))}
                            width={40}
                            height={14}
                            color={delta >= 0 ? 'var(--success, #2ed573)' : 'var(--danger, #ff4757)'}
                            showDots={false}
                          />
                          <span style={{ fontSize: 10, fontWeight: 700, color: delta >= 0 ? 'var(--success, #2ed573)' : 'var(--danger, #ff4757)' }}>
                            {formatWeight(latest, units)}{' '}
                            {delta !== 0 && (
                              <span style={{ fontSize: 8 }}>
                                {delta > 0 ? '+' : ''}
                                {delta}%
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        {/* Muscle recovery estimate */}
        {historyWorkouts.length >= 2 &&
          (() => {
            const lastTrained: Record<string, string> = {};
            const sorted = [...historyWorkouts].sort((a, b) => b.date.localeCompare(a.date));
            sorted.forEach((w) =>
              (w.exercises || []).forEach((e: any) => {
                const cat = EXERCISE_CATALOG.find((c: any) => c.id === e.exerciseId);
                const group = cat?.group;
                if (group && !lastTrained[group]) lastTrained[group] = w.date;
              }),
            );
            const today = localIsoDate();
            const groups = Object.entries(lastTrained)
              .map(([g, date]) => {
                const days = Math.floor((new Date(today).getTime() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
                return { group: g, days, date };
              })
              .sort((a, b) => b.days - a.days)
              .slice(0, 6);
            if (groups.length === 0) return null;
            return (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>💚 Восстановление мышц</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  {groups.map(({ group, days }) => {
                    const ready = days >= 4;
                    const color = days >= 7 ? 'var(--success, #2ed573)' : days >= 4 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)';
                    return (
                      <div
                        key={group}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '3px 6px',
                          borderRadius: 4,
                          background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                        }}
                      >
                        <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{GRP_RU[group] || group}</span>
                        <span style={{ fontSize: 10, fontWeight: 600, color }}>
                          {days}д {ready ? '✓' : '⏳'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        {/* Muscle volume trend over 8 weeks */}
        {historyWorkouts.length >= 6 &&
          (() => {
            const weeks = 8;
            const today = new Date();
            const GROUP_COLORS: Record<string, string> = {
              chest: 'var(--danger, #ff4757)',
              back: 'var(--info, #1e90ff)',
              shoulders: 'var(--warning, #ffa502)',
              quads: 'var(--success, #2ed573)',
              hamstrings: 'var(--success, #2ed573)',
              biceps: 'var(--accent-purple, #a78bfa)',
              triceps: 'var(--info, #1e90ff)',
              core: 'var(--warning, #ffa502)',
            };
            const weekGroupVol: { week: string; groups: Record<string, number> }[] = [];
            for (let w = weeks - 1; w >= 0; w--) {
              const ws = new Date(today);
              ws.setDate(ws.getDate() - (w + 1) * 7);
              const we = new Date(today);
              we.setDate(we.getDate() - w * 7);
              const wos = historyWorkouts.filter((wo) => {
                const d = new Date(wo.date);
                return d > ws && d <= we;
              });
              const groups: Record<string, number> = {};
              wos.forEach((wo) =>
                (wo.exercises || []).forEach((e: any) => {
                  const cat = EXERCISE_CATALOG.find((c: any) => c.id === e.exerciseId);
                  const g = cat?.group || 'core';
                  groups[g] = (groups[g] || 0) + (e.sets?.length || 0);
                }),
              );
              weekGroupVol.push({ week: `Н${weeks - w}`, groups });
            }
            const topGroups = Object.entries(
              weekGroupVol.reduce(
                (acc, wg) => {
                  Object.entries(wg.groups).forEach(([g, v]) => {
                    acc[g] = (acc[g] || 0) + v;
                  });
                  return acc;
                },
                {} as Record<string, number>,
              ),
            )
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6)
              .map(([g]) => g);
            if (topGroups.length === 0) return null;
            const maxTotal = Math.max(
              1,
              ...weekGroupVol.map((wg) => topGroups.reduce((s, g) => s + (wg.groups[g] || 0), 0)),
            );
            return (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>📊 Объём по группам (нед)</div>
                <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end', height: 50 }}>
                  {weekGroupVol.map((wg, wi) => {
                    const total = topGroups.reduce((s, g) => s + (wg.groups[g] || 0), 0);
                    const h = Math.max(2, (total / maxTotal) * 46);
                    let accH = 0;
                    return (
                      <div
                        key={wi}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 1,
                          position: 'relative',
                        }}
                      >
                        <div
                          style={{
                            width: '100%',
                            height: h,
                            borderRadius: 2,
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column-reverse',
                          }}
                        >
                          {topGroups.map((g) => {
                            const v = wg.groups[g] || 0;
                            const segH = total > 0 ? (v / total) * h : 0;
                            return (
                              <div
                                key={g}
                                style={{ height: segH, background: GROUP_COLORS[g] || 'var(--text-muted, rgba(248, 250, 252, 0.58))', opacity: 0.8 }}
                              />
                            );
                          })}
                        </div>
                        <span style={{ fontSize: 7, color: 'var(--text, #f8fafc)' }}>{wg.week}</span>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {topGroups.map((g) => (
                    <span key={g} style={{ fontSize: 8, color: GROUP_COLORS[g] || 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>
                      ● {GRP_RU[g] || g}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}
        {/* Duration trend */}
        {historyWorkouts.length >= 4 &&
          (() => {
            const durations = historyWorkouts
              .slice(-12)
              .map((w) => w.duration || 0)
              .filter((d) => d > 0);
            if (durations.length < 3) return null;
            const avgDuration = Math.round(durations.reduce((s, d) => s + d, 0) / durations.length);
            const lastDur = durations[durations.length - 1];
            const firstDur = durations[0];
            const durDelta = firstDur > 0 ? Math.round(((lastDur - firstDur) / firstDur) * 100) : 0;
            return (
              <div style={{ marginTop: 8 }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
                >
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>⏱ Длительность сессий</span>
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>avg {avgDuration} мин</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkline data={durations} width={80} height={18} color="var(--info, #1e90ff)" />
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: durDelta > 10 ? 'var(--warning, #ffa502)' : durDelta < -10 ? 'var(--success, #2ed573)' : 'var(--text, #f8fafc)',
                    }}
                  >
                    {durDelta > 0 ? '+' : ''}
                    {durDelta}%
                  </span>
                </div>
              </div>
            );
          })()}
        {/* Session quality score trend */}
        {historyWorkouts.length >= 4 &&
          (() => {
            const recent = historyWorkouts.slice(-10);
            const scores = recent.map((w) => {
              const exCount = w.exercises.length;
              const totalSets = w.exercises.reduce((s: number, e: any) => s + (e.sets?.length || 0), 0);
              const completedSets = w.exercises.reduce(
                (s: number, e: any) =>
                  s + (e.sets || []).filter((st: any) => st.completed || (st.weight > 0 && st.reps > 0)).length,
                0,
              );
              const completionRate = totalSets > 0 ? completedSets / totalSets : 0;
              const rpe = w.overallRPE || 7;
              const rpeScore = rpe >= 7 && rpe <= 8.5 ? 1.0 : rpe < 7 ? 0.7 : rpe > 9 ? 0.6 : 0.85;
              const volumeScore = Math.min(totalSets / 20, 1);
              return Math.round(completionRate * 40 + rpeScore * 30 + volumeScore * 30);
            });
            const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
            const trend = scores[scores.length - 1] > scores[0];
            return (
              <div style={{ marginTop: 8 }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
                >
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>⭐ Качество сессий</span>
                  <span style={{ fontSize: 10, color: avg >= 70 ? 'var(--success, #2ed573)' : avg >= 50 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)' }}>
                    {Math.round(avg)}%
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkline data={scores} width={80} height={18} color={avg >= 70 ? 'var(--success, #2ed573)' : 'var(--warning, #ffa502)'} />
                  <span style={{ fontSize: 10, color: trend ? 'var(--success, #2ed573)' : 'var(--danger, #ff4757)', fontWeight: 600 }}>
                    {trend ? '↑ растёт' : '↓ падает'}
                  </span>
                </div>
                <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 2 }}>выполнение + RPE + объём</div>
              </div>
            );
          })()}
      </div>
      {/* Неделя-to-week comparison card */}
      {groupedHistory.length >= 2 &&
        (() => {
          const [curWeek, curWorkouts] = groupedHistory[0];
          const [prevWeek, prevWorkouts] = groupedHistory[1];
          const curVol = curWorkouts.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
          const prevVol = prevWorkouts.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
          const curSets = curWorkouts.reduce(
            (s, w) => s + w.exercises.reduce((sum, e) => sum + (e.sets?.length || 0), 0),
            0,
          );
          const prevSets = prevWorkouts.reduce(
            (s, w) => s + w.exercises.reduce((sum, e) => sum + (e.sets?.length || 0), 0),
            0,
          );
          const volPct = prevVol > 0 ? Math.round(((curVol - prevVol) / prevVol) * 100) : 0;
          const setsPct = prevSets > 0 ? Math.round(((curSets - prevSets) / prevSets) * 100) : 0;
          const exNames = new Set<string>();
          curWorkouts.forEach((w) => w.exercises.forEach((e: any) => exNames.add(e.exerciseName || e.exerciseId)));
          const prevExNames = new Set<string>();
          prevWorkouts.forEach((w) => w.exercises.forEach((e: any) => prevExNames.add(e.exerciseName || e.exerciseId)));
          const newExercises = [...exNames].filter((n) => !prevExNames.has(n));
          return (
            <div className="th-compare" style={{ ...CARD, marginBottom: 6 }}>
              <div style={LABEL}>
                📊 {curWeek} vs {prevWeek}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 10 }}>
                <div>
                  <div style={{ color: 'var(--text, #f8fafc)' }}>Объём</div>
                  <div style={{ fontWeight: 700, color: volPct >= 0 ? 'var(--success, #2ed573)' : 'var(--danger, #ff4757)' }}>
                    {volPct >= 0 ? '+' : ''}
                    {volPct}%{' '}
                    <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>
                      ({formatTonnage(curVol, units)} vs {formatTonnage(prevVol, units)})
                    </span>
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text, #f8fafc)' }}>Сеты</div>
                  <div style={{ fontWeight: 700, color: setsPct >= 0 ? 'var(--success, #2ed573)' : 'var(--danger, #ff4757)' }}>
                    {setsPct >= 0 ? '+' : ''}
                    {setsPct}%{' '}
                    <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>
                      ({curSets} vs {prevSets})
                    </span>
                  </div>
                </div>
              </div>
              {newExercises.length > 0 && (
                <div style={{ marginTop: 4, fontSize: 10, color: 'var(--warning, #ffa502)' }}>
                  🆕 Новые: {newExercises.slice(0, 3).join(', ')}
                  {newExercises.length > 3 ? ` +${newExercises.length - 3}` : ''}
                </div>
              )}
            </div>
          );
        })()}
    </div>
  );
};
