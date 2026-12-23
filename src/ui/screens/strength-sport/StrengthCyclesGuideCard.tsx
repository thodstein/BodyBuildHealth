/**
 * StrengthCyclesGuideCard.tsx — справочник-гид по всем 32 циклам ТА/стронга (Волна 7):
 * сравнение параметров, происхождение (из шапки файла цикла / не указан),
 * поиск и выбор по режиму/уровню/неделям/оборудованию.
 *
 * Только kit-контролы (SectionCard, CHIP/INPUT/BTN_SMALL/Badge), без нативных
 * селектов и чекбоксов, тап-цели ≥44px. Сравнение — факты meta, не рекомендация.
 */
import React from 'react';
import {
  CYCLES_GUIDE,
  CYCLES_GUIDE_DISCLAIMER,
  compareCyclesGuide,
  cyclesGuideEquipmentLabelRu,
  cyclesGuideSummary,
  filterCyclesGuide,
  formatCyclesGuideText,
  type CyclesGuideComparison,
  type CyclesGuideEntry,
  type CyclesGuideMode,
} from '../../../engines/strength-sport/strength-sport-cycles-guide.engine';
import {
  ACCENT,
  ACCENT_HYBRID,
  ACCENT_SOFT,
  ACCENT_STRONG,
  Badge,
  BTN_SMALL,
  CHIP,
  CHIP_ACTIVE,
  INPUT,
  SectionCard,
  TEXT_3,
} from './StrengthUI';
import { copyText } from './clipboard';

const MODE_COLOR: Record<CyclesGuideMode, string> = {
  weightlifting: ACCENT,
  strongman: ACCENT_STRONG,
  hybrid: ACCENT_HYBRID,
};

const MODE_FILTERS: Array<{ id: 'all' | CyclesGuideMode; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'weightlifting', label: 'ТА' },
  { id: 'strongman', label: 'Стронг' },
  { id: 'hybrid', label: 'Гибрид' },
];

const LEVEL_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
  { id: 'enhanced', label: 'На курсе' },
];

const PERIOD_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Все' },
  ...Array.from(new Set(CYCLES_GUIDE.map((e) => e.period))).map((p) => ({
    id: p,
    label: CYCLES_GUIDE.find((e) => e.period === p)?.periodRu || p,
  })),
];

const WEEKS_FILTERS: Array<{ id: string; max: number | null; label: string }> = [
  { id: 'all', max: null, label: 'Все' },
  { id: '6', max: 6, label: '≤6 нед' },
  { id: '8', max: 8, label: '≤8 нед' },
  { id: '12', max: 12, label: '≤12 нед' },
];

const EQUIPMENT_FILTERS: Array<{ id: string; label: string }> = Array.from(
  new Set(CYCLES_GUIDE.flatMap((e) => e.equipment)),
).map((eq) => ({ id: eq, label: cyclesGuideEquipmentLabelRu(eq) }));

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'var(--surface-2, #181d26)',
};

const cmpGrid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(86px, 1.2fr) repeat(3, minmax(56px, 1fr))',
  gap: 6,
  lineHeight: 1.4,
};

function sessionsText(entry: Pick<CyclesGuideEntry, 'sessionsPerWeek' | 'sessionsPerWeekMax'>): string {
  const max = entry.sessionsPerWeekMax;
  return max != null && max !== entry.sessionsPerWeek
    ? `${entry.sessionsPerWeek}→${max} д/нед`
    : `${entry.sessionsPerWeek} д/нед`;
}

function equipmentText(entry: Pick<CyclesGuideEntry, 'equipment'>): string {
  return entry.equipment.length > 0 ? entry.equipment.map(cyclesGuideEquipmentLabelRu).join(', ') : '—';
}

function listText(values: number[]): string {
  return values.length > 0 ? values.join(', ') : '—';
}

function fmtDelta(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace('.', ',');
  return `${value > 0 ? '+' : '−'}${text}`;
}

function sourceStatusLabel(entry: Pick<CyclesGuideEntry, 'sourceStatus'>): string {
  return entry.sourceStatus === 'explicit' ? 'из шапки файла' : 'не указан';
}

interface CompareRow {
  metric: string;
  label: string;
  a: string;
  b: string;
  diff: string;
}

function buildCompareRows(cmp: CyclesGuideComparison): CompareRow[] {
  const sourceSame = cmp.a.sourceStatus === cmp.b.sourceStatus && cmp.a.sourceLine === cmp.b.sourceLine;
  return [
    {
      metric: 'weeks',
      label: 'Недели',
      a: String(cmp.weeks.a),
      b: String(cmp.weeks.b),
      diff: fmtDelta(cmp.weeks.delta),
    },
    {
      metric: 'sessionsPerWeek',
      label: 'Дни/нед',
      a: sessionsText(cmp.a),
      b: sessionsText(cmp.b),
      diff: fmtDelta(cmp.sessionsPerWeek.delta),
    },
    {
      metric: 'levels',
      label: 'Уровни',
      a: cmp.a.levelsRu.join(' · ') || '—',
      b: cmp.b.levelsRu.join(' · ') || '—',
      diff: cmp.levels.same ? 'совпадает' : 'отличается',
    },
    {
      metric: 'period',
      label: 'Период',
      a: cmp.a.periodRu,
      b: cmp.b.periodRu,
      diff: cmp.period.same ? 'совпадает' : 'отличается',
    },
    {
      metric: 'equipment',
      label: 'Оборудование',
      a: equipmentText(cmp.a),
      b: equipmentText(cmp.b),
      diff: cmp.equipment.same ? 'совпадает' : 'отличается',
    },
    {
      metric: 'deloadWeeks',
      label: 'Делоды',
      a: listText(cmp.deloadWeeks.a),
      b: listText(cmp.deloadWeeks.b),
      diff: cmp.deloadWeeks.same ? 'совпадает' : 'отличается',
    },
    {
      metric: 'taperWeeks',
      label: 'Тейпер',
      a: listText(cmp.taperWeeks.a),
      b: listText(cmp.taperWeeks.b),
      diff: cmp.taperWeeks.same ? 'совпадает' : 'отличается',
    },
    {
      metric: 'phasesCount',
      label: 'Фазы',
      a: String(cmp.phasesCount.a),
      b: String(cmp.phasesCount.b),
      diff: fmtDelta(cmp.phasesCount.delta),
    },
    {
      metric: 'source',
      label: 'Источник',
      a: sourceStatusLabel(cmp.a),
      b: sourceStatusLabel(cmp.b),
      diff: sourceSame ? 'совпадает' : 'отличается',
    },
  ];
}

export interface StrengthCyclesGuideCardProps {
  /** Открыта ли карточка по умолчанию (карточка всегда сворачивается/разворачивается). */
  defaultOpen?: boolean;
}

export const StrengthCyclesGuideCard: React.FC<StrengthCyclesGuideCardProps> = ({ defaultOpen = true }) => {
  const [query, setQuery] = React.useState('');
  const [modeFilter, setModeFilter] = React.useState<'all' | CyclesGuideMode>('all');
  const [levelFilter, setLevelFilter] = React.useState<string>('all');
  const [periodFilter, setPeriodFilter] = React.useState<string>('all');
  const [weeksFilter, setWeeksFilter] = React.useState<string>('all');
  const [equipmentFilter, setEquipmentFilter] = React.useState<string[]>([]);
  const [expandedIds, setExpandedIds] = React.useState<string[]>([]);
  const [pickedIds, setPickedIds] = React.useState<string[]>([]);
  const [copyStatus, setCopyStatus] = React.useState<{ id: string; label: string; ok: boolean } | null>(null);
  const copySeqRef = React.useRef(0);

  const summary = cyclesGuideSummary();

  const handleCopy = async (id: string, label: string, text: string) => {
    const seq = ++copySeqRef.current;
    const ok = text ? await copyText(text) : false;
    // Устаревший ответ (быстрый клик A→B) не перетирает свежий статус.
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ id, label, ok });
  };

  const filtered = React.useMemo(() => {
    const maxWeeks = WEEKS_FILTERS.find((w) => w.id === weeksFilter)?.max ?? undefined;
    return filterCyclesGuide({
      mode: modeFilter === 'all' ? undefined : modeFilter,
      level: levelFilter === 'all' ? undefined : levelFilter,
      period: periodFilter === 'all' ? undefined : periodFilter,
      maxWeeks,
      equipment: equipmentFilter.length ? equipmentFilter : undefined,
      query,
    });
  }, [modeFilter, levelFilter, periodFilter, weeksFilter, equipmentFilter, query]);

  const toggleEquipment = (eq: string) =>
    setEquipmentFilter((prev) => (prev.includes(eq) ? prev.filter((x) => x !== eq) : [...prev, eq]));

  const comparison = pickedIds.length === 2 ? compareCyclesGuide(pickedIds[0], pickedIds[1]) : null;
  const compareRows = comparison ? buildCompareRows(comparison) : [];

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const togglePick = (id: string) => {
    setPickedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const clearPicked = () => setPickedIds([]);

  return (
    <div data-ss="cycles-guide">
      <SectionCard
        icon="🗂️"
        title={`Гид по ${CYCLES_GUIDE.length} циклам`}
        subtitle="сравнение · происхождение · выбор по режиму/уровню/неделям/оборудованию"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={`${summary.total} циклов · ТА ${summary.byMode.weightlifting} · стронг ${summary.byMode.strongman} · гибрид ${summary.byMode.hybrid}`}
      >
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            Поиск по циклам
            <input
              type="search"
              data-ss="cycles-guide-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="напр. «болгар», «cube», «стронг»…"
              aria-label="Поиск по циклам"
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div role="group" aria-label="Фильтр по режиму" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {MODE_FILTERS.map((m) => {
              const active = modeFilter === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-ss="cycles-guide-mode"
                  data-mode={m.id}
                  aria-pressed={active}
                  onClick={() => setModeFilter(m.id)}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div role="group" aria-label="Фильтр по уровню" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {LEVEL_FILTERS.map((l) => {
              const active = levelFilter === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  data-ss="cycles-guide-level"
                  data-level={l.id}
                  aria-pressed={active}
                  onClick={() => setLevelFilter(l.id)}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {l.label}
                </button>
              );
            })}
          </div>

          <div role="group" aria-label="Фильтр по периоду" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {PERIOD_FILTERS.map((p) => {
              const active = periodFilter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-ss="cycles-guide-period"
                  data-period={p.id}
                  aria-pressed={active}
                  onClick={() => setPeriodFilter(p.id)}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div role="group" aria-label="Фильтр по длине цикла" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {WEEKS_FILTERS.map((w) => {
              const active = weeksFilter === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  data-ss="cycles-guide-weeks"
                  data-max-weeks={w.id}
                  aria-pressed={active}
                  onClick={() => setWeeksFilter(w.id)}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {w.label}
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
            Доступное оборудование (мультивыбор — останутся циклы, которым нужно только выбранное):
          </div>
          <div
            role="group"
            aria-label="Фильтр по доступному оборудованию"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {EQUIPMENT_FILTERS.map((eq) => {
              const active = equipmentFilter.includes(eq.id);
              return (
                <button
                  key={eq.id}
                  type="button"
                  data-ss="cycles-guide-equip"
                  data-equipment={eq.id}
                  aria-pressed={active}
                  onClick={() => toggleEquipment(eq.id)}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {eq.label}
                </button>
              );
            })}
          </div>

          <div
            data-ss="cycles-guide-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            Показано {filtered.length} из {CYCLES_GUIDE.length} циклов
          </div>

          {copyStatus && (
            <span
              data-ss="cycles-guide-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok ? `Скопировано: ${copyStatus.label}` : 'Не удалось скопировать — буфер недоступен'}
            </span>
          )}

          {pickedIds.length === 1 && (
            <div
              data-ss="cycles-guide-picked"
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
            >
              Выбран 1 из 2 циклов для сравнения — выберите второй.
            </div>
          )}

          {filtered.length === 0 && (
            <div data-ss="cycles-guide-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              Ничего не найдено — измените фильтр или запрос.
            </div>
          )}

          {filtered.map((entry) => {
            const expanded = expandedIds.includes(entry.id);
            const picked = pickedIds.includes(entry.id);
            const color = MODE_COLOR[entry.mode];
            return (
              <div key={entry.id} data-cycle-id={entry.id} data-cycle-mode={entry.mode} style={entryStyle}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.35, flex: '1 1 160px' }}>
                    {entry.title}
                  </span>
                  <Badge color={color} bg={`${color}1A`} border={`${color}40`}>
                    {entry.modeLabel}
                  </Badge>
                </div>

                <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  {entry.weeks} нед · {sessionsText(entry)} · {entry.periodRu} · уровень: {entry.levelsRu.join(' / ')}
                </div>
                <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
                  Оборудование: {equipmentText(entry)}
                </div>

                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {entry.needsSpecialty && <Badge>нужны спец-снаряды</Badge>}
                  {entry.bulgarian && (
                    <Badge color={ACCENT_STRONG} bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.24)">
                      болгарский daily-max
                    </Badge>
                  )}
                  {entry.tmFactor != null && <Badge>TM {Math.round(entry.tmFactor * 100)}%</Badge>}
                  {entry.phasesCount > 0 && <Badge>{entry.phasesCount} фаз</Badge>}
                </div>

                {entry.description && (
                  <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>{entry.description}</div>
                )}

                <div
                  data-ss="cycle-source"
                  data-source-status={entry.sourceStatus}
                  style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                >
                  {entry.sourceStatus === 'not_stated' ? (
                    <span data-ss="cycle-source-not-stated">{entry.sourceLine}</span>
                  ) : (
                    <span>{entry.sourceLine}</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-ss="cycle-toggle"
                    aria-expanded={expanded}
                    onClick={() => toggleExpanded(entry.id)}
                    style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)' }}
                  >
                    {expanded ? 'Свернуть' : 'Подробнее'}
                  </button>
                  <button
                    type="button"
                    data-ss="cycle-pick"
                    aria-pressed={picked}
                    onClick={() => togglePick(entry.id)}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      ...(picked
                        ? { border: `1px solid ${ACCENT}`, color: ACCENT, background: ACCENT_SOFT }
                        : { background: 'var(--surface-2, #181d26)' }),
                    }}
                  >
                    {picked ? 'Убрать из сравнения' : 'В сравнение'}
                  </button>
                  <button
                    type="button"
                    data-ss="cycles-guide-copy"
                    data-copy-id={entry.id}
                    aria-label={`Скопировать: ${entry.title}`}
                    onClick={() => void handleCopy(entry.id, entry.title, formatCyclesGuideText(entry))}
                    style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)' }}
                  >
                    📋 Копировать
                  </button>
                </div>

                {expanded && (
                  <div
                    data-ss="cycle-details"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      paddingTop: 6,
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                      <b>Как работает:</b> {entry.howItWorks}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                      <b>Условия:</b> {entry.conditions.length > 0 ? entry.conditions.join('; ') : '—'}
                    </div>
                    <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
                      Делоды: {listText(entry.deloadWeeks)} · Тейпер: {listText(entry.taperWeeks)} · Mock:{' '}
                      {listText(entry.mockWeeks)} · Теги: {entry.tags.length > 0 ? entry.tags.join(', ') : '—'}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {comparison && (
            <div
              data-ss="cycles-compare"
              style={{
                marginTop: 8,
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                background: 'var(--surface-2, #181d26)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
                  Сравнение циклов: A — {comparison.a.title} · B — {comparison.b.title}
                </div>
                <button
                  type="button"
                  data-ss="cycles-compare-clear"
                  onClick={clearPicked}
                  style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)' }}
                >
                  Очистить
                </button>
              </div>

              <div data-ss="cycles-compare-note" style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
                Сравнение параметров шаблонов, не рекомендация: выбор цикла — по уровню/доступности/цели; план строится
                в конструкторе.
              </div>

              <div style={{ ...cmpGrid, fontSize: 11, color: TEXT_3 }}>
                <span>Показатель</span>
                <span>A</span>
                <span>B</span>
                <span>Δ (B−A)</span>
              </div>

              {compareRows.map((row) => (
                <div
                  key={row.metric}
                  data-ss="compare-row"
                  data-metric={row.metric}
                  style={{
                    ...cmpGrid,
                    fontSize: 11.5,
                    color: 'var(--text, #f8fafc)',
                    padding: '4px 0',
                    borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <span>{row.label}</span>
                  <span data-ss="compare-a">{row.a}</span>
                  <span data-ss="compare-b">{row.b}</span>
                  <span data-ss="compare-delta">{row.diff}</span>
                </div>
              ))}

              <div data-ss="cycles-compare-source" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
                A: {comparison.a.sourceLine}
                <br />
                B: {comparison.b.sourceLine}
              </div>
            </div>
          )}

          <div
            data-ss="cycles-guide-disclaimer"
            style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}
          >
            {CYCLES_GUIDE_DISCLAIMER}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
