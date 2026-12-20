/**
 * BodyMuscleMap.tsx — «карта мышц» на модели тела (`js-rich-body-highlighter`).
 *
 * Визуал: детализированная иллюстрация тела с mix-blend-mode multiply;
 * highlights строятся из реальных подходов (`body-map.engine`). У SVG
 * библиотеки нет ARIA/клавиатуры, поэтому визуал — `role="img"` с описанием,
 * а вся информация продублирована доступной легендой-таблицей и кнопками
 * ≥44px (aria-pressed, текст статуса — не только цвет).
 *
 * SSR: `MuscleMap` монтирует SVG в useEffect, поэтому `renderToStaticMarkup`
 * отдаёт заголовок/переключатель/легенду (и пустое состояние) без SVG;
 * SVG появляется только на клиенте.
 */
import React from 'react';
import { MuscleMap } from 'js-rich-body-highlighter/react';
import {
  MUSCLE_COLORS,
  summaryWeeksCount,
  type MuscleKey,
  type SummaryExercise,
  type WorkoutSummary,
} from '../../../engines/workout-summary.engine';
import {
  BODY_MAP_GROUPS,
  buildBodyMapHighlights,
  buildBodyMapRows,
  buildBodyMapRowsFromHighlights,
  muscleForGroup,
  type BodyMapGender,
  type BodyMapGroup,
  type BodyMapHighlight,
  type BodyMapRow,
  type BodyMapTheme,
  type BodyMapView,
} from '../../../engines/body-map.engine';

export interface BodyMuscleMapProps {
  /** Сводка периода (workout-summary.engine): мышцы, упражнения, недели. */
  summary?: WorkoutSummary | null;
  /** Готовые highlights (если сводку не передают). */
  highlights?: BodyMapHighlight[];
  /** Пол модели; по умолчанию male. */
  gender?: BodyMapGender;
  /** Тема приложения; 'auto' читает data-theme / data-apk-theme на <html>, дефолт dark. */
  theme?: BodyMapTheme | 'auto';
  /** Уровень для ориентиров MEV/MAV/MRV. */
  level?: string;
  /** Недель в периоде (по умолчанию — из сводки). */
  weeks?: number;
  /** Упражнения для выбранной мышцы (по умолчанию summary.exercises). */
  exercises?: SummaryExercise[];
  className?: string;
  style?: React.CSSProperties;
  initialSelected?: MuscleKey | null;
}

const FOCUS_BTN: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  borderRadius: 12,
  cursor: 'pointer',
  font: 'inherit',
  boxSizing: 'border-box',
  WebkitTapHighlightColor: 'transparent',
};

function detectTheme(): BodyMapTheme {
  if (typeof document === 'undefined') return 'dark';
  try {
    const root = document.documentElement;
    const web = root.getAttribute('data-theme');
    if (web === 'light') return 'light';
    if (web === 'dark') return 'dark';
    const apk = root.getAttribute('data-apk-theme');
    if (apk === 'light') return 'light';
    return 'dark';
  } catch {
    return 'dark';
  }
}

function fmtNum(n: number): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  const rounded = Math.round(v * 10) / 10;
  return rounded.toLocaleString('ru-RU');
}

function fmtSet(weight: number, reps: number): string {
  const w = Number(weight);
  const r = Number(reps);
  if (Number.isFinite(w) && w > 0 && Number.isFinite(r) && r > 0) return `${fmtNum(w)}×${Math.round(r)}`;
  if (Number.isFinite(r) && r > 0) return `×${Math.round(r)}`;
  return '—';
}

function sanitizeHighlights(list: BodyMapHighlight[] | null | undefined): BodyMapHighlight[] {
  if (!Array.isArray(list)) return [];
  const allowed = new Set<string>(BODY_MAP_GROUPS);
  const out: BodyMapHighlight[] = [];
  for (const h of list) {
    if (!h || !allowed.has(String(h.group))) continue;
    const intensity = Number(h.intensity);
    if (!Number.isFinite(intensity) || intensity <= 0) continue;
    const color = typeof h.color === 'string' && h.color ? h.color : MUSCLE_COLORS.other;
    out.push({
      group: h.group,
      intensity: Math.max(1, Math.min(100, Math.round(intensity))),
      color,
    });
  }
  return out;
}

function rowKeyFor(row: BodyMapRow, hasSummary: boolean): string {
  if (hasSummary || row.hasSetData) return row.muscle;
  return `${row.muscle}:${row.groups[0] || ''}`;
}

function rowUnitText(row: BodyMapRow): string {
  if (!row.hasSetData) return 'интенсивность';
  if (!row.hasData) return '—';
  if (!row.onMap) return `${fmtNum(row.sets)} подх`;
  return `${fmtNum(row.weeklySets)} подх/нед`;
}

interface SelectedState {
  key: string;
  muscle: MuscleKey;
  group?: BodyMapGroup;
}

export const BodyMuscleMap: React.FC<BodyMuscleMapProps> = ({
  summary,
  highlights: highlightsProp,
  gender = 'male',
  theme = 'auto',
  level = 'intermediate',
  weeks,
  exercises,
  className,
  style,
  initialSelected = null,
}) => {
  const [view, setView] = React.useState<BodyMapView>('front');
  const [selected, setSelected] = React.useState<SelectedState | null>(
    initialSelected ? { key: initialSelected, muscle: initialSelected } : null,
  );
  const [autoTheme, setAutoTheme] = React.useState<BodyMapTheme>(() => (theme === 'auto' ? detectTheme() : theme));

  React.useEffect(() => {
    if (theme !== 'auto') {
      setAutoTheme(theme);
      return;
    }
    setAutoTheme(detectTheme());
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    try {
      const obs = new MutationObserver(() => setAutoTheme(detectTheme()));
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-apk-theme'] });
      return () => obs.disconnect();
    } catch {
      return;
    }
  }, [theme]);

  const resolvedTheme: BodyMapTheme = theme === 'auto' ? autoTheme : theme;

  const summaryMuscles = summary && Array.isArray(summary.muscles) ? summary.muscles : null;
  const hasSummary = !!summaryMuscles;
  const weeksCount = React.useMemo(() => {
    const w = Number(weeks);
    if (Number.isFinite(w) && w > 0) return w;
    if (summary) return summaryWeeksCount(summary);
    return 1;
  }, [weeks, summary]);

  const highlights = React.useMemo<BodyMapHighlight[]>(() => {
    if (Array.isArray(highlightsProp)) return sanitizeHighlights(highlightsProp);
    if (!summaryMuscles) return [];
    return buildBodyMapHighlights(summaryMuscles, { level, weeks: weeksCount });
  }, [highlightsProp, summaryMuscles, level, weeksCount]);

  const rows = React.useMemo<BodyMapRow[]>(() => {
    if (summaryMuscles) return buildBodyMapRows(summaryMuscles, { level, weeks: weeksCount });
    return buildBodyMapRowsFromHighlights(highlights);
  }, [summaryMuscles, level, weeksCount, highlights]);

  const hasData = highlights.length > 0 || rows.some((row) => row.hasData);
  const exerciseList = exercises ?? (summary && Array.isArray(summary.exercises) ? summary.exercises : []);

  const selectedRow = React.useMemo(() => {
    if (!selected) return null;
    return rows.find((row) => rowKeyFor(row, hasSummary) === selected.key) || null;
  }, [rows, selected, hasSummary]);

  const relatedExercises = React.useMemo(() => {
    if (!selected) return [];
    return (Array.isArray(exerciseList) ? exerciseList : [])
      .filter((ex) => ex && ex.muscle === selected.muscle)
      .slice(0, 4);
  }, [exerciseList, selected]);

  const selectRow = (row: BodyMapRow) => {
    const key = rowKeyFor(row, hasSummary);
    setSelected((prev) => {
      if (prev && prev.key === key) return null;
      return { key, muscle: row.muscle, group: hasSummary ? undefined : row.groups[0] };
    });
  };

  const handleMuscleClick = React.useCallback(
    (muscle: { id: string; group: string; name: string }) => {
      const group = String(muscle?.group || '') as BodyMapGroup;
      if (!group) return;
      if (summaryMuscles) {
        const canonical = muscleForGroup(group, summaryMuscles);
        setSelected((prev) => (prev && prev.key === canonical ? null : { key: canonical, muscle: canonical }));
        return;
      }
      const match = rows.find((row) => row.groups.includes(group));
      if (match) {
        const key = rowKeyFor(match, false);
        setSelected((prev) => (prev && prev.key === key ? null : { key, muscle: match.muscle, group }));
      }
    },
    [summaryMuscles, rows],
  );

  const visualAriaLabel = React.useMemo(() => {
    const viewLabel = view === 'front' ? 'спереди' : 'сзади';
    const genderLabel = gender === 'female' ? 'женская' : 'мужская';
    if (!hasData) return `Модель тела (${genderLabel}, вид ${viewLabel}): пока нет данных о мышцах`;
    const parts = rows
      .filter((row) => row.hasData && row.onMap)
      .slice(0, 6)
      .map((row) => {
        const value = row.hasSetData
          ? row.onMap
            ? `${fmtNum(row.weeklySets)} подх/нед`
            : `${fmtNum(row.sets)} подх`
          : `интенсивность ${row.intensity ?? 0}%`;
        return `${row.label} — ${value}, ${row.statusLabel}`;
      });
    return `Модель тела (${genderLabel}, вид ${viewLabel}): ${parts.length ? parts.join('; ') : 'нет данных'}`;
  }, [rows, hasData, view, gender]);

  const arenaBackground =
    resolvedTheme === 'light'
      ? 'radial-gradient(90% 60% at 50% 26%, var(--accent-dim, transparent) 0%, transparent 62%), linear-gradient(180deg, var(--bg-secondary, rgba(255,255,255,0.98)), var(--bg-tertiary, rgba(242,242,245,0.98)))'
      : 'radial-gradient(90% 60% at 50% 26%, var(--accent-dim, transparent) 0%, transparent 62%), linear-gradient(180deg, var(--bg-secondary, rgba(10,20,36,0.98)), var(--bg-tertiary, rgba(15,28,49,0.98)))';

  const cardStyle: React.CSSProperties = {
    padding: 14,
    borderRadius: 18,
    background: 'var(--card-bg, rgba(16, 31, 54, 0.72))',
    border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
    color: 'var(--text, white)',
    boxSizing: 'border-box',
    maxWidth: '100%',
    minWidth: 0,
    ...style,
  };

  const models = (
    <div
      role="img"
      aria-label={visualAriaLabel}
      data-body-view={view}
      data-body-gender={gender}
      style={{ position: 'relative', width: '100%', maxWidth: 230, margin: '0 auto', minWidth: 0 }}
    >
      <MuscleMap
        gender={gender}
        view={view}
        theme={resolvedTheme}
        highlights={highlights}
        width="100%"
        color={MUSCLE_COLORS.other}
        hoverColor={MUSCLE_COLORS.other}
        hoverIntensity={26}
        hoverHighlight={hasData}
        blendMode="multiply"
        onMuscleClick={hasData ? handleMuscleClick : undefined}
        style={{ width: '100%' }}
      />
    </div>
  );

  return (
    <section
      className={className}
      style={cardStyle}
      aria-label="Карта мышц"
      data-muscle-map="1"
      data-body-gender={gender}
      data-body-theme={resolvedTheme}
    >
      <header style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, lineHeight: 1.2 }}>Карта мышц</h3>
        <span style={{ fontSize: 11, color: 'var(--text-dim, white)', opacity: 0.85 }}>
          подходы в неделю · статус по MEV/MRV
        </span>
      </header>

      <div
        style={{
          position: 'relative',
          borderRadius: 16,
          border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
          background: arenaBackground,
          padding: '10px 10px 12px',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {/* Мягкий подиум под моделью: только декор, не перехватывает тапы. */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '18%',
            right: '18%',
            bottom: 34,
            height: 48,
            borderRadius: '50%',
            background: 'radial-gradient(ellipse at center, var(--accent-dim, transparent) 0%, transparent 70%)',
            filter: 'blur(10px)',
            pointerEvents: 'none',
          }}
        />

        <div
          role="group"
          aria-label="Вид модели"
          style={{ position: 'relative', display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 4 }}
        >
          {[
            { id: 'front' as const, label: 'Спереди' },
            { id: 'back' as const, label: 'Сзади' },
          ].map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setView(item.id)}
                style={{
                  ...FOCUS_BTN,
                  flex: '1 1 0',
                  maxWidth: 132,
                  padding: '8px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  border: active
                    ? '1px solid var(--accent, currentColor)'
                    : '1px solid var(--border, rgba(120, 180, 255, 0.16))',
                  background: active ? 'var(--accent-dim, rgba(255,255,255,0.08))' : 'transparent',
                  color: 'var(--text, white)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div style={{ position: 'relative' }}>{models}</div>

        {!hasData ? (
          <div
            role="status"
            style={{
              position: 'relative',
              marginTop: 6,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'var(--accent-dim, rgba(255,255,255,0.05))',
              border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
              fontSize: 12,
              fontWeight: 600,
              textAlign: 'center',
              lineHeight: 1.4,
            }}
          >
            Пока нет данных для карты мышц — запишите тренировку
          </div>
        ) : selected && selectedRow ? (
          <div
            style={{
              position: 'relative',
              marginTop: 6,
              padding: '6px 10px',
              borderRadius: 999,
              background: 'var(--accent-dim, rgba(255,255,255,0.06))',
              border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
              fontSize: 11,
              fontWeight: 700,
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {selectedRow.label} · {rowUnitText(selectedRow)} · {selectedRow.statusLabel}
          </div>
        ) : null}
      </div>

      {hasData && (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              margin: '10px 2px 4px',
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.3px',
              textTransform: 'uppercase',
              color: 'var(--text-dim, white)',
              opacity: 0.85,
            }}
          >
            <span>Мышца · подходы/нед</span>
            <span>Статус</span>
          </div>

          <div
            role="group"
            aria-label="Мышцы: подходы в неделю и статус объёма"
            style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
          >
            {rows.map((row) => {
              const key = rowKeyFor(row, hasSummary);
              const pressed = selected?.key === key;
              const unitText = rowUnitText(row);
              return (
                <button
                  key={key}
                  type="button"
                  data-muscle={row.muscle}
                  data-muscle-status={row.status || 'none'}
                  aria-pressed={pressed}
                  aria-label={`${row.label}: ${unitText}, ${row.statusLabel}`}
                  onClick={() => selectRow(row)}
                  style={{
                    ...FOCUS_BTN,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    width: '100%',
                    padding: '6px 10px',
                    textAlign: 'left',
                    border: pressed
                      ? '1px solid var(--accent, currentColor)'
                      : '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                    background: pressed ? 'var(--accent-dim, rgba(255,255,255,0.08))' : 'transparent',
                    color: 'var(--text, white)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 3,
                      background: row.color,
                      opacity: row.hasData ? 1 : 0.35,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      fontWeight: 700,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {row.label}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      color: 'var(--text-dim, white)',
                      opacity: row.hasData ? 0.9 : 0.6,
                    }}
                  >
                    {unitText}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      minWidth: 78,
                      textAlign: 'right',
                      color: row.statusColor || 'var(--text-dim, white)',
                      opacity: row.hasData ? 1 : 0.7,
                    }}
                  >
                    {row.statusLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {selected && selectedRow && (
            <div
              aria-live="polite"
              style={{
                marginTop: 10,
                padding: 12,
                borderRadius: 14,
                background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 800 }}>{selectedRow.label}</span>
                <span style={{ fontSize: 11, color: 'var(--text-dim, white)', fontVariantNumeric: 'tabular-nums' }}>
                  {selectedRow.hasSetData
                    ? selectedRow.onMap
                      ? `${fmtNum(selectedRow.weeklySets)} подх/нед · всего ${fmtNum(selectedRow.sets)} подх`
                      : `${fmtNum(selectedRow.sets)} подх · вне карты`
                    : `интенсивность ${selectedRow.intensity ?? 0}%`}
                </span>
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontSize: 11,
                  fontWeight: 700,
                  color: selectedRow.statusColor || 'var(--text, white)',
                }}
              >
                {selectedRow.statusLabel}
                {selectedRow.mev != null && selectedRow.mav != null && selectedRow.mrv != null
                  ? ` · MEV ${fmtNum(selectedRow.mev)} · MAV ${fmtNum(selectedRow.mav)} · MRV ${fmtNum(selectedRow.mrv)}`
                  : ''}
              </div>

              {(hasSummary || Array.isArray(exercises)) && (
                <div style={{ marginTop: 8 }}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.3px',
                      color: 'var(--text-dim, white)',
                      opacity: 0.85,
                      marginBottom: 4,
                    }}
                  >
                    Упражнения
                  </div>
                  {relatedExercises.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {relatedExercises.map((ex, i) => (
                        <div
                          key={`${ex.name}_${i}`}
                          style={{
                            display: 'flex',
                            alignItems: 'baseline',
                            gap: 8,
                            flexWrap: 'wrap',
                            fontSize: 11,
                            minWidth: 0,
                          }}
                        >
                          <span
                            style={{
                              flex: '1 1 120px',
                              minWidth: 0,
                              fontWeight: 700,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {ex.name}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              color: 'var(--text-dim, white)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {fmtNum(ex.sets)} подх · лучший {fmtSet(ex.topSetWeight, ex.topSetReps || ex.bestReps)}
                            {ex.bestE1RM > 0 ? ` · e1RM ${fmtNum(ex.bestE1RM)}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--text-dim, white)', opacity: 0.8 }}>
                      Связанных упражнений за период нет.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Короткая поясняющая строка для пустого состояния и скринридера. */}
      {!hasData && (
        <p
          style={{ margin: '8px 2px 0', fontSize: 11, lineHeight: 1.4, color: 'var(--text-dim, white)', opacity: 0.8 }}
        >
          Модель показана нейтральной: подсветка появится после первой записанной тренировки с подходами.
        </p>
      )}
    </section>
  );
};

export default BodyMuscleMap;
