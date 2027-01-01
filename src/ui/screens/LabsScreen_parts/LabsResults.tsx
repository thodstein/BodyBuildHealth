import React, { useState, useMemo } from 'react';
import type { LabPoint } from '../../../core/types';
import { ucumInfo } from '../../../core/constants';
import { normalizeLabMeasurement, readLabInUnit, convertToUnit, sameLabUnit } from '../../../core/labs-mapping';
import { getLabNorm, FEMALE_HORMONE_ULN, FEMALE_LABS_TAB_NOTE } from '../../../engines/lab-norms.engine';
import { labValueLabel } from '../../../core/lab-value-label';
// Проход 164: граница бланка («>1000») — не измерение; сторону отклонения
// доказывает общее правило core/lab-bound.
import { boundProvesSide, type LabBound } from '../../../core/lab-bound';
import { localIsoDate } from '../../../core/local-date';
import {
  phaseHormoneBand,
  phaseHormoneUnit,
  phaseUnionBand,
  type CycleState,
  type PhaseHormone,
} from '../../../engines/female-cycle-phase.engine';
import { detectStrongFluctuations, type StrongFluctuation } from '../../../engines/lab-trend.engine';
import {
  applyLabFilter,
  deleteLabFilter,
  listLabFilters,
  rangePosition,
  saveLabFilter,
  type LabFilter,
  type LabFilterCriteria,
  type LabRangePosition,
} from '../../../engines/lab-filters.engine';
import {
  LABS_ACCENT,
  LABS_CARD,
  LABS_CARD_FLAT,
  LABS_SYS_COLOR,
  LABS_SYS_LABEL,
  LABS_SYS_ICON,
  LabsBadge,
  LabsEmpty,
  LabsFluctuationsCard,
  sysPillStyle,
  labsWithAlpha,
  getLabsSystem,
} from './LabsUI';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

const sysLabels: Record<string, string> = LABS_SYS_LABEL;
const sysColors: Record<string, string> = LABS_SYS_COLOR;
const sysIcons: Record<string, NativeIconName> = LABS_SYS_ICON;

/** Женские гормоны, у которых норма зависит от фазы цикла (и только они). */
const PHASE_MARKER: Record<string, PhaseHormone> = {
  E2: 'E2',
  ESTRADIOL: 'E2',
  ЭСТРАДИОЛ: 'E2',
  LH: 'LH',
  ЛГ: 'LH',
  FSH: 'FSH',
  ФСГ: 'FSH',
  PROG: 'PROG',
  PROGESTERONE: 'PROG',
  ПРОГЕСТЕРОН: 'PROG',
};

/**
 * Фазовый коридор гормона для строки результата. Возвращает `null` для мужчины
 * и для маркеров без фазовой нормы: у них остаётся прежняя строка резолвера.
 * Фаза неизвестна (или овуляторная) — объединение фаз и подпись «по фазе».
 */
function phaseRef(
  code: string,
  sex?: 'male' | 'female',
  cycle?: CycleState | null,
): { marker: PhaseHormone; low: number; high: number; unit: string; phaseLabel: string | null } | null {
  if (sex !== 'female') return null;
  const marker =
    PHASE_MARKER[
      String(code || '')
        .trim()
        .toUpperCase()
    ];
  if (!marker) return null;
  const band = phaseHormoneBand(marker, cycle?.phase);
  const b = band ?? phaseUnionBand(marker);
  return {
    marker,
    low: b.low,
    high: b.high,
    unit: phaseHormoneUnit(marker),
    phaseLabel: band ? (cycle?.label ?? null) : null,
  };
}

/** Чип референса под названием маркера (одна форма для обоих путей). */
const REF_CHIP_STYLE: React.CSSProperties = {
  padding: '2px 7px',
  borderRadius: 999,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

const LABS_INPUT_STYLE: React.CSSProperties = {
  padding: '10px 12px',
  minHeight: 48,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 12,
  color: 'var(--text, #f8fafc)',
  fontSize: 14,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
  flex: '1 1 160px',
  minWidth: 0,
};

const LABS_FILTER_BTN_STYLE: React.CSSProperties = {
  padding: '10px 14px',
  minHeight: 44,
  borderRadius: 999,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
  fontFamily: 'inherit',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  whiteSpace: 'nowrap',
};

const LABS_FILTER_BTN_ACTIVE_STYLE: React.CSSProperties = {
  ...LABS_FILTER_BTN_STYLE,
  border: `1px solid ${LABS_ACCENT}`,
  background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)',
  color: LABS_ACCENT,
};

const LABS_FILTER_DELETE_STYLE: React.CSSProperties = {
  padding: '8px 10px',
  minHeight: 44,
  minWidth: 44,
  borderRadius: 12,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text-dim, rgba(248,250,252,0.68))',
  cursor: 'pointer',
  fontFamily: 'inherit',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

/**
 * Статус по известному коридору. Проход 164: сторону доказывает
 * `boundProvesSide`; запись с границей, которая сторону не доказала
 * («АЛТ >20» при верхней границе 40), — «без вывода», а не «норма».
 */
function statusFromRef(
  lab: LabPoint,
  low: number | undefined,
  high: number | undefined,
  value: number = lab.value,
): 'normal' | 'high' | 'low' | 'unknown' {
  if (!Number.isFinite(value)) return 'unknown';
  const side = boundProvesSide(lab.bound as LabBound | undefined, value, low, high);
  if (side) return side;
  if (lab.bound) return 'unknown';
  return 'normal';
}

/**
 * Число бланка в единице коридора. LabPoint хранит то, что ввели/распознали,
 * а норма (getLabNorm) и фазовые бэнды — в своей единице. Без пересчёта
 * прогестерон 10 нмоль/л сравнивался с лютеиновыми 5–20 нг/мл и читался
 * нормой, а HGB 15 г/дл — с границами 130–170 г/л и читался низким.
 * null — величины разные или единица не читается: сравнения нет, вердикт
 * «без вывода», а не ложные «выше/ниже».
 */
function valueInCorridorUnit(lab: LabPoint, targetUnit?: string): number | null {
  if (!Number.isFinite(lab.value)) return null;
  const from = String(lab.unit || '').trim();
  const to = String(targetUnit || '').trim();
  if (!from || !to || sameLabUnit(from, to)) return lab.value;
  const read = readLabInUnit(lab.code, lab.value, from, to);
  if (read === null) return null;
  // readLabInUnit намеренно отдаёт число как есть, если единица не разобрана
  // («балл», «—»). Для вердикта это не доказанный пересчёт.
  const measured = normalizeLabMeasurement(lab.code, lab.value, from);
  if (!sameLabUnit(measured.unit, from)) {
    if (sameLabUnit(measured.unit, to)) return read;
    return convertToUnit(lab.code, measured.value, measured.unit, to) === null ? null : read;
  }
  return convertToUnit(lab.code, lab.value, from, to) === null ? null : read;
}

function getLabStatus(
  lab: LabPoint,
  sex?: 'male' | 'female',
  cycle?: CycleState | null,
): 'normal' | 'high' | 'low' | 'unknown' {
  // Сохранённые диапазоны из бланка лаборатории (включая односторонние <H / >L) приоритетнее справочных.
  if (lab.refLow !== undefined || lab.refHigh !== undefined) {
    return statusFromRef(lab, lab.refLow, lab.refHigh);
  }
  // ♀ E2/ЛГ/ФСГ/прогестерон: одной нормы на весь цикл не бывает — сравниваем с
  // коридором ЕЁ фазы, а не с мужской строкой (E2 10–40 пг/мл, ЛГ 1–12,
  // прогестерон 0.1–1.2), которую резолвер отдаёт женщине, потому что половой
  // нормы у этих гормонов нет вовсе.
  const ph = phaseRef(lab.code, sex, cycle);
  if (ph) {
    // Низ E2 — красная граница 30, а не низ коридора: в менструальную фазу он
    // физиологически низкий, а «<30» — уже дефицит.
    const lowCut = ph.marker === 'E2' ? FEMALE_HORMONE_ULN.E2.low : ph.low;
    const value = valueInCorridorUnit(lab, ph.unit);
    if (value === null) return 'unknown';
    return statusFromRef(lab, lowCut, ph.high, value);
  }
  const norm = getLabNorm(lab.code, sex);
  if (norm) {
    const value = valueInCorridorUnit(lab, norm.unit);
    if (value === null) return 'unknown';
    return statusFromRef(lab, norm.lln, norm.uln, value);
  }
  const info = ucumInfo(lab.code);
  if (!info) return 'unknown';
  const value = valueInCorridorUnit(lab, info.prefUnit);
  if (value === null) return 'unknown';
  return statusFromRef(lab, info.lln, info.uln, value);
}

/** Число для мини-шкалы/aria: до 2 знаков, русская десятичная запятая. */
function formatRangeNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

/** Граница диапазона: при дробной соседней границе целая печатается с «,0» (3,5–5,0). */
function formatRangeBound(value: number, withDecimal: boolean): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  if (withDecimal && Number.isInteger(rounded)) return `${rounded},0`;
  return String(rounded).replace('.', ',');
}

/**
 * Текстовое описание шкалы референса для `role="img"`: значение, границы и
 * сторона отклонения. Например: «Значение 5,2 в диапазоне 3,5–5,0, выше верхней границы».
 */
function labRangeAriaLabel(value: number, pos: LabRangePosition, unit?: string): string {
  const unitSuffix = unit ? ` ${unit}` : '';
  const shownValue = `${formatRangeNumber(value)}${unitSuffix}`;
  if (pos.bounds === 'two-sided') {
    const low = pos.refLow ?? 0;
    const high = pos.refHigh ?? 0;
    const withDecimal =
      !Number.isInteger(Math.round(low * 100) / 100) || !Number.isInteger(Math.round(high * 100) / 100);
    const range = `${formatRangeBound(low, withDecimal)}–${formatRangeBound(high, withDecimal)}${unitSuffix}`;
    if (pos.side === 'below') return `Значение ${shownValue} в диапазоне ${range}, ниже нижней границы`;
    if (pos.side === 'above') return `Значение ${shownValue} в диапазоне ${range}, выше верхней границы`;
    return `Значение ${shownValue} в диапазоне ${range}, в пределах референса`;
  }
  if (pos.bounds === 'lower-only') {
    const low = `${formatRangeNumber(pos.refLow ?? 0)}${unitSuffix}`;
    return pos.side === 'below'
      ? `Значение ${shownValue}, нижняя граница ${low}, ниже нижней границы`
      : `Значение ${shownValue}, нижняя граница ${low}, выше нижней границы`;
  }
  const high = `${formatRangeNumber(pos.refHigh ?? 0)}${unitSuffix}`;
  return pos.side === 'above'
    ? `Значение ${shownValue}, верхняя граница ${high}, выше верхней границы`
    : `Значение ${shownValue}, верхняя граница ${high}, ниже верхней границы`;
}

/**
 * Мини-шкала референса в строке результата (`data-lab-range`): маркер внутри
 * 0–100 % при обеих границах, у края и с флагом — при выходе за диапазон;
 * при односторонней границе — маркер «выше нижней» / «ниже верхней».
 * Только токены темы; элемент неинтерактивный, 44px не требуется.
 */
const LabRangeScale: React.FC<{ lab: LabPoint }> = ({ lab }) => {
  const pos = rangePosition(lab.value, lab.refLow, lab.refHigh);
  if (!pos) return null;
  const flagged = pos.side !== 'within';
  const markerColor = flagged ? 'var(--danger)' : 'var(--ok)';
  const sideMark = pos.side === 'below' ? '↓' : pos.side === 'above' ? '↑' : '•';
  return (
    <div
      className="labs-range"
      data-lab-range={lab.code}
      data-range-side={pos.side}
      data-range-bounds={pos.bounds}
      data-range-pct={pos.pct.toFixed(1)}
      role="img"
      aria-label={labRangeAriaLabel(lab.value, pos, lab.unit)}
      style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, maxWidth: 180 }}
    >
      <div
        style={{
          position: 'relative',
          flex: 1,
          height: 6,
          borderRadius: 999,
          background: 'var(--surface-2)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {pos.bounds === 'two-sided' && (
          <div style={{ position: 'absolute', inset: 0, borderRadius: 999, background: 'var(--ok-soft)' }} />
        )}
        {pos.bounds === 'lower-only' && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              width: '50%',
              borderRadius: 999,
              background: 'var(--ok-soft)',
            }}
          />
        )}
        {pos.bounds === 'upper-only' && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: '50%',
              borderRadius: 999,
              background: 'var(--ok-soft)',
            }}
          />
        )}
        <span
          style={{
            position: 'absolute',
            top: '50%',
            left: `${pos.pct}%`,
            width: 10,
            height: 10,
            borderRadius: '50%',
            transform: 'translate(-50%, -50%)',
            background: markerColor,
            border: '2px solid var(--surface-1)',
            boxSizing: 'border-box',
          }}
        />
      </div>
      <span
        aria-hidden="true"
        style={{ fontSize: 9, fontWeight: 800, color: markerColor, minWidth: 10, textAlign: 'center' }}
      >
        {sideMark}
      </span>
    </div>
  );
};

function formatBlankRefLabel(lab: LabPoint): string {
  const unit = lab.unit ? ` ${lab.unit}` : '';
  const srcTag = lab.refSource === 'lab_preset' ? 'пресет' : lab.source ? lab.source.slice(0, 14) : 'бланк';
  if (lab.refLow !== undefined && lab.refHigh !== undefined) return `${lab.refLow}–${lab.refHigh}${unit} (${srcTag})`;
  if (lab.refHigh !== undefined) return `<${lab.refHigh}${unit} (${srcTag})`;
  if (lab.refLow !== undefined) return `>${lab.refLow}${unit} (${srcTag})`;
  return '';
}

export interface LabsBlankOptions {
  generatedAt?: string;
  sex?: 'male' | 'female';
  cycle?: CycleState | null;
}

function escapeBlankHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function blankReferenceLabel(lab: LabPoint, sex?: 'male' | 'female', cycle?: CycleState | null): string {
  if (lab.refLow !== undefined || lab.refHigh !== undefined) {
    return formatBlankRefLabel(lab) || '—';
  }
  const ph = phaseRef(lab.code, sex, cycle);
  if (ph) {
    return `${ph.low}–${ph.high} ${ph.unit}${ph.phaseLabel ? ` (${ph.phaseLabel.toLowerCase()})` : ' (по фазе)'}`;
  }
  const norm = getLabNorm(lab.code, sex);
  if (norm) return `${norm.lln}–${norm.uln} ${norm.unit}${norm.female ? ' ♀' : ''}`;
  const info = ucumInfo(lab.code);
  if (info) return `${info.lln}–${info.uln} ${info.prefUnit}`.trim();
  return '—';
}

function blankStatusLabel(lab: LabPoint, sex?: 'male' | 'female', cycle?: CycleState | null): string {
  const status = getLabStatus(lab, sex, cycle);
  if (status === 'high') return 'выше референса';
  if (status === 'low') return 'ниже референса';
  if (status === 'unknown') return lab.bound ? 'без вывода (граница)' : 'нет референса';
  return 'в пределах референса';
}

/** Печатный HTML-бланк результатов: дата, источник, показатели, дисклеймер. */
export function buildLabsBlankHtml(labs: readonly LabPoint[], options: LabsBlankOptions = {}): string {
  const generatedAt = options.generatedAt || localIsoDate();
  const rows = [...(Array.isArray(labs) ? labs : [])].sort(
    (a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(a.code || '').localeCompare(String(b.code || '')),
  );
  const rowsHtml = rows
    .map((lab) => {
      const name = lab.name || lab.code || '';
      const code = lab.code || '';
      const value = `${labValueLabel(lab.value, lab.bound)}${lab.unit ? ` ${lab.unit}` : ''}`;
      const ref = blankReferenceLabel(lab, options.sex, options.cycle);
      const flag = blankStatusLabel(lab, options.sex, options.cycle);
      const source = lab.source || 'не указан';
      const title = code && code !== name ? `${name} (${code})` : name;
      return `<tr><td>${escapeBlankHtml(lab.date)}</td><td>${escapeBlankHtml(title)}</td><td>${escapeBlankHtml(value)}</td><td>${escapeBlankHtml(ref)}</td><td>${escapeBlankHtml(flag)}</td><td>${escapeBlankHtml(source)}</td></tr>`;
    })
    .join('');
  const body = rowsHtml || '<tr><td colspan="6">Нет данных</td></tr>';
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Бланк лабораторных результатов — ${escapeBlankHtml(generatedAt)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;padding:24px;color:#111;background:#fff}
h1{font-size:20px;margin:0 0 6px}
.meta{font-size:12px;color:#444;margin:0 0 14px}
table{border-collapse:collapse;width:100%;font-size:12px}
th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f0f0f0}
.note{margin-top:16px;font-size:11px;color:#444;line-height:1.5}
</style>
</head>
<body>
<h1>Бланк лабораторных результатов</h1>
<p class="meta">Дата формирования: ${escapeBlankHtml(generatedAt)} · Показателей: ${rows.length}</p>
<table>
<thead><tr><th>Дата</th><th>Показатель</th><th>Значение</th><th>Референс</th><th>Флаг</th><th>Источник</th></tr></thead>
<tbody>${body}</tbody>
</table>
<p class="note">Это не диагноз и не медицинское заключение. Бланк подготовлен для личной записи и обсуждения результатов с врачом.</p>
</body>
</html>`;
}

/** Текстовая версия бланка для фолбэка, если окно печати заблокировано. */
export function buildLabsBlankText(labs: readonly LabPoint[], options: LabsBlankOptions = {}): string {
  const generatedAt = options.generatedAt || localIsoDate();
  const lines = [`Бланк лабораторных результатов от ${generatedAt}`];
  for (const lab of Array.isArray(labs) ? labs : []) {
    const value = `${labValueLabel(lab.value, lab.bound)}${lab.unit ? ` ${lab.unit}` : ''}`;
    lines.push(`${lab.date} ${lab.name || lab.code}: ${value} (${blankStatusLabel(lab, options.sex, options.cycle)})`);
  }
  lines.push('Это не диагноз — обсудите результаты с врачом.');
  return lines.join('\n');
}

export const LabsResults: React.FC<{
  labs: LabPoint[];
  sex?: 'male' | 'female';
  /** Фаза цикла на сегодня (женщина с датой последней менструации). */
  cycle?: CycleState | null;
}> = ({ labs, sex, cycle }) => {
  const [categories, setCategories] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [onlyAbnormal, setOnlyAbnormal] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterName, setFilterName] = useState('');
  const [savedFilters, setSavedFilters] = useState<LabFilter[]>(() => listLabFilters());
  const [activeFilterId, setActiveFilterId] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set([labs[0]?.date].filter(Boolean) as string[]));

  const sortedLabs = useMemo(
    () => [...labs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [labs],
  );
  const uniqueDates = useMemo(() => [...new Set(sortedLabs.map((l) => l.date))].sort().reverse(), [sortedLabs]);
  const systems = useMemo(
    () => [...new Set(labs.map((l) => getLabsSystem(l.code) || ''))].filter((s) => s !== 'other').sort(),
    [labs],
  );

  const criteria = useMemo<LabFilterCriteria>(
    () => ({
      ...(query.trim() ? { query: query.trim() } : {}),
      ...(categories.length > 0 ? { categories } : {}),
      ...(onlyAbnormal ? { onlyAbnormal: true } : {}),
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    }),
    [query, categories, onlyAbnormal, dateFrom, dateTo],
  );

  const filteredLabs = useMemo(
    () => applyLabFilter(sortedLabs, criteria, { flagOf: (lab) => getLabStatus(lab, sex, cycle) }),
    [sortedLabs, criteria, sex, cycle],
  );
  const groupedByDate = useMemo(
    () =>
      uniqueDates.reduce<Record<string, LabPoint[]>>((acc, date) => {
        const dl = filteredLabs.filter((l) => l.date === date);
        if (dl.length) acc[date] = dl;
        return acc;
      }, {}),
    [uniqueDates, filteredLabs],
  );

  const fluctuationPoints = useMemo(
    () =>
      labs.map((lab) => ({
        code: lab.code,
        date: lab.date,
        value: lab.value,
        bound: lab.bound,
        flag: getLabStatus(lab, sex, cycle),
      })),
    [labs, sex, cycle],
  );
  const fluctuations = useMemo<StrongFluctuation[]>(
    () => detectStrongFluctuations(fluctuationPoints),
    [fluctuationPoints],
  );
  const hasFluctuationPairs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lab of labs) {
      const code = String(lab.code || '')
        .trim()
        .toUpperCase();
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return [...counts.values()].some((count) => count >= 2);
  }, [labs]);
  const fluctuationNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const lab of labs) {
      const code = String(lab.code || '')
        .trim()
        .toUpperCase();
      if (code && !(code in names)) names[code] = lab.name || lab.code;
    }
    return names;
  }, [labs]);

  const toggleDate = (date: string) =>
    setExpandedDates((prev) => {
      const n = new Set(prev);
      if (n.has(date)) n.delete(date);
      else n.add(date);
      return n;
    });

  // summary for filter bar
  const abnormalCount = useMemo(
    () =>
      filteredLabs.filter((l) => {
        const s = getLabStatus(l, sex, cycle);
        return s === 'high' || s === 'low';
      }).length,
    [filteredLabs, sex, cycle],
  );

  const clearActiveFilter = () => {
    setActiveFilterId(null);
    setFilterError(null);
  };

  const resetFilters = () => {
    setQuery('');
    setCategories([]);
    setOnlyAbnormal(false);
    setDateFrom('');
    setDateTo('');
    clearActiveFilter();
  };

  const applySavedFilter = (filter: LabFilter) => {
    setQuery(filter.query ?? '');
    setCategories(filter.categories ? [...filter.categories] : []);
    setOnlyAbnormal(filter.onlyAbnormal === true);
    setDateFrom(filter.dateFrom ?? '');
    setDateTo(filter.dateTo ?? '');
    setActiveFilterId(filter.id);
    setFilterError(null);
  };

  const handleSaveFilter = () => {
    try {
      const saved = saveLabFilter({
        name: filterName,
        query: query.trim() || undefined,
        categories: categories.length > 0 ? categories : undefined,
        onlyAbnormal: onlyAbnormal || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setSavedFilters(listLabFilters());
      setActiveFilterId(saved.id);
      setFilterName('');
      setFilterError(null);
    } catch (err) {
      setFilterError(err instanceof Error ? err.message : 'Не удалось сохранить фильтр');
    }
  };

  const handleDeleteFilter = (id: string) => {
    const removed = deleteLabFilter(id);
    setSavedFilters(listLabFilters());
    if (activeFilterId === id) setActiveFilterId(null);
    setFilterError(removed ? null : 'Не удалось удалить фильтр');
  };

  const handlePrintBlank = async () => {
    if (filteredLabs.length === 0) return;
    const generatedAt = localIsoDate();
    const html = buildLabsBlankHtml(filteredLabs, { generatedAt, sex, cycle });
    const text = buildLabsBlankText(filteredLabs, { generatedAt, sex, cycle });
    try {
      const { printHtmlApk } = await import('../../../core/apk-share');
      const outcome = await printHtmlApk(html, `lab-blank-${generatedAt}.html`, text);
      const status =
        outcome === 'saved'
          ? 'Бланк сформирован'
          : outcome === 'shared'
            ? 'Бланк отправлен'
            : outcome === 'copied'
              ? 'Бланк скопирован'
              : 'Не удалось сформировать бланк';
      setPrintStatus(status);
    } catch {
      setPrintStatus('Не удалось сформировать бланк');
    }
  };

  return (
    <div className="labs-results">
      {/* Л10: пометка женских порогов (только sex=female) */}
      {sex === 'female' && (
        <div
          data-female-labs-note
          style={{
            marginBottom: 10,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'rgba(244,114,182,0.06)',
            border: '1px solid rgba(244,114,182,0.18)',
            fontSize: 11,
            color: 'var(--text, #f8fafc)',
            lineHeight: 1.45,
          }}
        >
          {FEMALE_LABS_TAB_NOTE}
          {cycle &&
            ` Сейчас: ${cycle.label.toLowerCase()} фаза, ${cycle.cycleDay}-й день из ${cycle.cycleLength} — E2/ЛГ/ФСГ/прогестерон сравниваются с коридором этой фазы.`}
        </div>
      )}
      {/* Filters — TOP APK pills 44px, скролл-лента */}
      <div
        className="labs-filter-row"
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 12,
          alignItems: 'center',
          overflowX: 'auto',
          padding: '2px 2px 6px',
          scrollbarWidth: 'none',
        }}
      >
        <button
          onClick={() => {
            setCategories([]);
            clearActiveFilter();
          }}
          style={
            categories.length === 0
              ? sysPillStyle(true, LABS_ACCENT)
              : {
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                  minHeight: 48,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }
          }
        >
          Все системы
        </button>
        {systems.map((sys) => (
          <button
            key={sys}
            onClick={() => {
              setCategories([sys]);
              clearActiveFilter();
            }}
            style={
              categories.length === 1 && categories[0] === sys
                ? sysPillStyle(true, sysColors[sys] || '#6b7280')
                : {
                    padding: '10px 14px',
                    borderRadius: 999,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                    minHeight: 48,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }
            }
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <NativeIcon name={sysIcons[sys] || 'file'} size={12} /> {sysLabels[sys] || sys}
            </span>
          </button>
        ))}
        <span
          style={{
            marginLeft: 'auto',
            fontSize: 11,
            color: 'var(--text, #f8fafc)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            paddingLeft: 8,
          }}
        >
          {filteredLabs.length} маркеров{' '}
          {abnormalCount > 0 && (
            <LabsBadge color="#ef4444" small>
              {abnormalCount} вне
            </LabsBadge>
          )}
        </span>
      </div>

      {labs.length > 0 && (
        <div
          data-lab-filters
          style={{ ...LABS_CARD_FLAT, marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                clearActiveFilter();
              }}
              placeholder="Поиск по названию или коду"
              aria-label="Поиск по названию или коду"
              style={LABS_INPUT_STYLE}
            />
            <button
              type="button"
              aria-pressed={onlyAbnormal}
              onClick={() => {
                setOnlyAbnormal((prev) => !prev);
                clearActiveFilter();
              }}
              style={onlyAbnormal ? LABS_FILTER_BTN_ACTIVE_STYLE : LABS_FILTER_BTN_STYLE}
            >
              Только отклонения
            </button>
            <button
              type="button"
              data-lab-print-blank
              onClick={() => {
                void handlePrintBlank();
              }}
              disabled={filteredLabs.length === 0}
              style={{
                ...LABS_FILTER_BTN_STYLE,
                border: `1px solid ${LABS_ACCENT}`,
                color: LABS_ACCENT,
                opacity: filteredLabs.length === 0 ? 0.5 : 1,
              }}
            >
              <NativeIcon name="file" size={12} /> Бланк PDF/печать
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
              С даты
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                clearActiveFilter();
              }}
              aria-label="Фильтр: с даты"
              style={{ ...LABS_INPUT_STYLE, flex: '0 1 160px' }}
            />
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
              По дату
            </span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                clearActiveFilter();
              }}
              aria-label="Фильтр: по дату"
              style={{ ...LABS_INPUT_STYLE, flex: '0 1 160px' }}
            />
            {(query || categories.length > 0 || onlyAbnormal || dateFrom || dateTo) && (
              <button type="button" data-lab-reset-filters onClick={resetFilters} style={LABS_FILTER_BTN_STYLE}>
                Сбросить отбор
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              value={filterName}
              onChange={(e) => {
                setFilterName(e.target.value);
                setFilterError(null);
              }}
              placeholder="Название фильтра"
              aria-label="Название фильтра"
              style={LABS_INPUT_STYLE}
            />
            <button type="button" data-lab-save-filter onClick={handleSaveFilter} style={LABS_FILTER_BTN_STYLE}>
              <NativeIcon name="bookmark" size={12} /> Сохранить фильтр
            </button>
          </div>
          {filterError && (
            <div
              role="alert"
              data-lab-filter-error
              style={{ fontSize: 11, fontWeight: 700, color: 'var(--danger, #ef4444)' }}
            >
              {filterError}
            </div>
          )}
          <div data-lab-saved-filters style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {savedFilters.length === 0 ? (
              <span style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                Сохранённых фильтров пока нет.
              </span>
            ) : (
              savedFilters.map((filter) => (
                <span key={filter.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    data-lab-filter={filter.id}
                    aria-pressed={activeFilterId === filter.id}
                    onClick={() => applySavedFilter(filter)}
                    style={{
                      ...LABS_FILTER_BTN_STYLE,
                      padding: '8px 12px',
                      ...(activeFilterId === filter.id
                        ? {
                            border: `1px solid ${LABS_ACCENT}`,
                            background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)',
                            color: LABS_ACCENT,
                          }
                        : {}),
                    }}
                  >
                    <NativeIcon name="bookmark" size={11} /> {filter.name}
                  </button>
                  <button
                    type="button"
                    data-lab-filter-delete={filter.id}
                    aria-label={`Удалить фильтр ${filter.name}`}
                    onClick={() => handleDeleteFilter(filter.id)}
                    style={LABS_FILTER_DELETE_STYLE}
                  >
                    <NativeIcon name="x" size={12} />
                  </button>
                </span>
              ))
            )}
          </div>
          {printStatus && (
            <div
              aria-live="polite"
              data-lab-print-status
              style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}
            >
              {printStatus}
            </div>
          )}
        </div>
      )}

      {labs.length > 0 && (
        <LabsFluctuationsCard
          fluctuations={fluctuations}
          hasPairs={hasFluctuationPairs}
          names={fluctuationNames}
          style={{ marginBottom: 12 }}
        />
      )}

      {labs.length === 0 ? (
        <LabsEmpty
          icon={<NativeIcon name="flask" size={26} />}
          title="Нет данных анализов"
          desc="Введите маркеры во вкладке «Текущие» — выберите фазу, заполните пакет или используйте импорт PDF/фото. Данные группируются по датам и системам."
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {Object.entries(groupedByDate).map(([date, dateLabs]) => {
            const isOpen = expandedDates.has(date);
            const dateAbn = dateLabs.filter((l) => {
              const s = getLabStatus(l, sex, cycle);
              return s === 'high' || s === 'low';
            }).length;
            const dateStr = new Date(date).toLocaleDateString('ru-RU', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });
            return (
              <div
                key={date}
                data-lab-date={date}
                style={{ ...LABS_CARD, padding: 0, overflow: 'hidden', background: 'var(--surface-1, #12161d)' }}
              >
                <button
                  onClick={() => toggleDate(date)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    width: '100%',
                    padding: '12px 12px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    minHeight: 52,
                    background: isOpen ? 'var(--surface-subtle, rgba(255,255,255,0.045))' : 'transparent',
                    border: 'none',
                    color: 'var(--text, #f8fafc)',
                    borderBottom: isOpen ? '1px solid rgba(255,255,255,0.06)' : 'none',
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isOpen ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)' : 'var(--surface-2, #181d26)',
                      border: `1px solid ${isOpen ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.18)' : 'var(--surface-2, #181d26)'}`,
                      color: isOpen ? LABS_ACCENT : 'var(--text, #f8fafc)',
                      transition: 'transform 0.2s',
                      transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                      flexShrink: 0,
                    }}
                  >
                    <NativeIcon name="chevronRight" size={12} />
                  </span>
                  <span style={{ display: 'inline-flex', color: 'var(--text, #f8fafc)' }}>
                    <NativeIcon name="clock" size={13} />
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 800, color: isOpen ? LABS_ACCENT : 'var(--text, #f8fafc)' }}>
                    {dateStr}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginLeft: 6, display: 'none' }}>
                    {date}
                  </span>
                  <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {dateLabs.length}
                    </span>
                    {dateAbn > 0 ? (
                      <LabsBadge color="#ef4444" small>
                        ⚠ {dateAbn}
                      </LabsBadge>
                    ) : (
                      <LabsBadge color={LABS_ACCENT} small>
                        ✓
                      </LabsBadge>
                    )}
                  </span>
                </button>
                {isOpen && (
                  <div style={{ padding: '10px 10px 10px', display: 'grid', gap: 6, background: 'rgba(0,0,0,0.08)' }}>
                    {dateLabs.map((lab) => {
                      const status = getLabStatus(lab, sex, cycle);
                      const norm = getLabNorm(lab.code, sex);
                      // Свой диапазон из бланка приоритетнее и для статуса, и для
                      // подписи — фазовый коридор печатаем только там, где бланк
                      // границ не дал (ручной ввод, импорт без референсов).
                      const hasBlankRef = lab.refLow !== undefined || lab.refHigh !== undefined;
                      const ph = hasBlankRef ? null : phaseRef(lab.code, sex, cycle);
                      const info = norm ?? ucumInfo(lab.code);
                      const infoUnit = info ? ('prefUnit' in info ? info.prefUnit : info.unit) : '';
                      const sys = getLabsSystem(lab.code) || 'other';
                      const sysColor = sysColors[sys] || '#6b7280';
                      const isAbn = status === 'high' || status === 'low';
                      const statusColor =
                        status === 'high'
                          ? '#ef4444'
                          : status === 'low'
                            ? '#f97316'
                            : status === 'unknown'
                              ? '#6b7280'
                              : LABS_ACCENT;
                      const statusText =
                        status === 'high'
                          ? 'выше'
                          : status === 'low'
                            ? 'ниже'
                            : status === 'unknown'
                              ? lab.bound
                                ? 'без вывода'
                                : 'нет нормы'
                              : 'норма';
                      const statusIcon =
                        status === 'high' ? '↗' : status === 'low' ? '↘' : status === 'unknown' ? '?' : '✓';
                      return (
                        <div
                          key={lab.code + lab.date}
                          data-lab-row={lab.code}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '12px 12px',
                            borderRadius: 14,
                            cursor: 'default',
                            background: isAbn
                              ? labsWithAlpha(statusColor, '12')
                              : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                            border: `1px solid ${isAbn ? labsWithAlpha(statusColor, '22') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                            borderLeft: `3px solid ${statusColor}`,
                            minHeight: 64,
                            transition: 'transform 0.14s ease, box-shadow 0.14s ease',
                          }}
                          onMouseEnter={(e) => {
                            (e.currentTarget as HTMLDivElement).style.transform = 'scale(1.01)';
                            (e.currentTarget as HTMLDivElement).style.boxShadow =
                              'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))';
                          }}
                          onMouseLeave={(e) => {
                            (e.currentTarget as HTMLDivElement).style.transform = 'scale(1)';
                            (e.currentTarget as HTMLDivElement).style.boxShadow = 'none';
                          }}
                        >
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 12,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              background: sysColor + '1A',
                              color: sysColor,
                              fontWeight: 800,
                              fontSize: 11,
                              border: `1px solid ${sysColor}30`,
                            }}
                          >
                            {lab.code.slice(0, 2).toUpperCase()}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 800,
                                fontSize: 13,
                                color: 'var(--text, #f8fafc)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {lab.name || lab.code}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text, #f8fafc)',
                                marginTop: 2,
                                display: 'flex',
                                gap: 6,
                                alignItems: 'center',
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <NativeIcon name={sysIcons[sys] || 'file'} size={11} /> {sysLabels[sys] || sys}
                              </span>
                              {hasBlankRef ? (
                                <span style={REF_CHIP_STYLE} data-blank-ref={lab.code}>
                                  {formatBlankRefLabel(lab)}
                                </span>
                              ) : ph ? (
                                <span style={REF_CHIP_STYLE} data-phase-ref={ph.marker}>
                                  {ph.low}–{ph.high} {ph.unit}
                                  {ph.phaseLabel ? ` (${ph.phaseLabel.toLowerCase()})` : ' (по фазе)'}
                                </span>
                              ) : (
                                info && (
                                  <span style={REF_CHIP_STYLE}>
                                    {info.lln}–{info.uln} {infoUnit}
                                    {norm?.female ? ' ♀' : ''}
                                  </span>
                                )
                              )}
                            </div>
                            {hasBlankRef && <LabRangeScale lab={lab} />}
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0, minWidth: 92 }}>
                            <div
                              style={{
                                fontWeight: 900,
                                fontSize: 16,
                                color: statusColor,
                                lineHeight: 1,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {labValueLabel(lab.value, lab.bound)}
                              <span
                                style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginLeft: 3, fontWeight: 700 }}
                              >
                                {lab.unit || ''}
                              </span>
                            </div>
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 10,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: labsWithAlpha(statusColor, '1E'),
                                border: `1px solid ${labsWithAlpha(statusColor, '30')}`,
                                color: statusColor,
                                display: 'inline-flex',
                                gap: 3,
                              }}
                            >
                              {statusIcon} {statusText}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {Object.keys(groupedByDate).length === 0 && (
            <LabsEmpty
              icon={<NativeIcon name="search" size={26} />}
              title="Нет маркеров для фильтра"
              desc="Смените систему фильтра или сбросьте на «Все системы»."
            />
          )}
        </div>
      )}
    </div>
  );
};
