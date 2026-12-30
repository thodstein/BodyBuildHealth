/** StudioTonnageAnalyticsCard.tsx — L-V6 «Тоннаж-аналитика v2».
 *
 * Карточка студии нагрузки: аналитика живого дневника `he_workout_log_v2` за всё
 * время — суммарный тоннаж, КПШ (подъёмов), подходы, сессии, период, УОИ и INOL,
 * недельный тренд (BarChart + журнал недель с вердиктом Hristov), месяцы, зоны
 * Прилепина и распределение по упражнениям. Расчёт — в чистом движке
 * `tonnage-analytics.engine` (без UI-импортов); здесь только представление на
 * примитивах StudioKit. Слушает storage/focus/he-diary-updated/he-intel-updated,
 * чтобы перечитать дневник без перемонтирования. Направление — «Тренировочный
 * журнал мастера»: классы `.tstudio-ta-*`, токены темы, без нативных select.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import {
  TONNAGE_ANALYTICS_STORAGE_KEY,
  loadTonnageAnalyticsFromStorage,
  type TonnageExerciseSlice,
  type TonnageMonthPoint,
  type TonnagePrilepinZoneSlice,
  type TonnageWeekPoint,
} from '../../../engines/studios/tonnage-analytics.engine';
import type { InolVerdictKind } from '../../../engines/tonnage-prilepin.engine';
import {
  BarChart,
  EmptyState,
  LedgerTable,
  MetricRow,
  Note,
  StatusTag,
  Worksheet,
  type LedgerColumn,
  type MetricItem,
} from './StudioKit';
import './StudioTonnageAnalyticsCard.css';

const DASH = '—';
const WEEK_ROWS_VISIBLE = 8;

const RU_MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const INOL_LABEL: Record<InolVerdictKind, string> = {
  below: 'недобор',
  optimal: 'оптимум',
  high: 'высоко',
  over: 'перебор',
};

const INOL_TONE: Record<InolVerdictKind, 'neutral' | 'ok' | 'warn' | 'danger'> = {
  below: 'neutral',
  optimal: 'ok',
  high: 'warn',
  over: 'danger',
};

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  return v.toLocaleString('ru-RU', { maximumFractionDigits: digits });
}

function fmtInt(v: number | null | undefined): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  return Math.round(v).toLocaleString('ru-RU');
}

function fmtDateRu(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function fmtDateShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : iso;
}

function fmtMonth(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  const idx = Number(m[2]) - 1;
  return idx >= 0 && idx < 12 ? `${RU_MONTHS_SHORT[idx]} ${m[1]}` : month;
}

/* ── Таблицы ────────────────────────────────────────────────────────────── */

const WEEKLY_COLUMNS: LedgerColumn<TonnageWeekPoint>[] = [
  { key: 'week', label: 'Неделя (Пн)', render: (w) => fmtDateRu(w.weekStart) },
  { key: 'tonnage', label: 'Тоннаж, кг', align: 'right', render: (w) => fmtNum(w.tonnageKg, 1) },
  { key: 'reps', label: 'КПШ', align: 'right', render: (w) => fmtInt(w.reps) },
  {
    key: 'inol',
    label: 'INOL',
    align: 'right',
    render: (w) => (w.classifiedSets > 0 && w.inolVerdict !== null ? fmtNum(w.inol, 2) : DASH),
  },
  {
    key: 'verdict',
    label: 'Вердикт',
    render: (w) => {
      if (w.sets <= 0) return <span className="tstudio-ta-muted">{DASH}</span>;
      if (w.classifiedSets <= 0 || w.inolVerdict === null) {
        return <StatusTag tone="neutral">нет e1RM</StatusTag>;
      }
      return <StatusTag tone={INOL_TONE[w.inolVerdict]}>{INOL_LABEL[w.inolVerdict]}</StatusTag>;
    },
  },
];

const MONTHLY_COLUMNS: LedgerColumn<TonnageMonthPoint>[] = [
  { key: 'month', label: 'Месяц', render: (m) => fmtMonth(m.month) },
  { key: 'tonnage', label: 'Тоннаж, кг', align: 'right', render: (m) => fmtNum(m.tonnageKg, 1) },
  { key: 'reps', label: 'КПШ', align: 'right', render: (m) => fmtInt(m.reps) },
  { key: 'sets', label: 'Подходы', align: 'right', render: (m) => fmtInt(m.sets) },
];

const ZONE_COLUMNS: LedgerColumn<TonnagePrilepinZoneSlice>[] = [
  { key: 'zone', label: 'Зона', render: (z) => z.label },
  { key: 'reps', label: 'Повторы', align: 'right', render: (z) => fmtInt(z.reps) },
  { key: 'sets', label: 'Подходы', align: 'right', render: (z) => fmtInt(z.sets) },
  { key: 'share', label: 'Доля', align: 'right', render: (z) => `${fmtNum(z.sharePct, 1)}%` },
];

interface ExerciseRow {
  key: string;
  name: string;
  tonnageKg: number;
  reps: number | null;
  sets: number | null;
  sharePct: number;
  e1rmKg: number | null;
}

const EXERCISE_COLUMNS: LedgerColumn<ExerciseRow>[] = [
  { key: 'name', label: 'Упражнение', render: (r) => r.name },
  { key: 'tonnage', label: 'Тоннаж, кг', align: 'right', render: (r) => fmtNum(r.tonnageKg, 1) },
  { key: 'reps', label: 'КПШ', align: 'right', render: (r) => fmtInt(r.reps) },
  { key: 'sets', label: 'Подходы', align: 'right', render: (r) => fmtInt(r.sets) },
  { key: 'share', label: 'Доля', align: 'right', render: (r) => `${fmtNum(r.sharePct, 1)}%` },
  { key: 'e1rm', label: '1ПМ оценка, кг', align: 'right', render: (r) => fmtNum(r.e1rmKg, 1) },
];

function toExerciseRows(
  byExercise: TonnageExerciseSlice[],
  otherTonnageKg: number,
  otherCount: number,
  totalTonnageKg: number,
): ExerciseRow[] {
  const rows: ExerciseRow[] = byExercise.map((e, i) => ({
    key: `ex-${i}-${e.name}`,
    name: e.name,
    tonnageKg: e.tonnageKg,
    reps: e.reps,
    sets: e.sets,
    sharePct: e.sharePct,
    e1rmKg: e.e1rmKg,
  }));
  if (otherCount > 0) {
    const share = totalTonnageKg > 0 ? Math.round((otherTonnageKg / totalTonnageKg) * 1000) / 10 : 0;
    rows.push({
      key: 'other',
      name: `Другое (${fmtInt(otherCount)} упр.)`,
      tonnageKg: otherTonnageKg,
      reps: null,
      sets: null,
      sharePct: share,
      e1rmKg: null,
    });
  }
  return rows;
}

/* ── Карточка ───────────────────────────────────────────────────────────── */

export interface StudioTonnageAnalyticsCardProps {
  /** Якорь «сегодня» (YYYY-MM-DD); по умолчанию — локальная сегодняшняя дата. */
  today?: string;
  weeks?: number;
  months?: number;
  topN?: number;
  className?: string;
}

export const StudioTonnageAnalyticsCard: React.FC<StudioTonnageAnalyticsCardProps> = ({
  today,
  weeks,
  months,
  topN,
  className,
}) => {
  const [rev, setRev] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setRev((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === TONNAGE_ANALYTICS_STORAGE_KEY) bump();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', bump);
    window.addEventListener('he-diary-updated', bump);
    window.addEventListener('he-intel-updated', bump);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', bump);
      window.removeEventListener('he-diary-updated', bump);
      window.removeEventListener('he-intel-updated', bump);
    };
  }, []);

  const todayIso = today ?? localIsoDate();
  const analytics = useMemo(
    () => loadTonnageAnalyticsFromStorage({ today: todayIso, weeks, months, topN }),
    // rev — триггер перечитывания дневника при внешних изменениях (storage/focus/события).
    [rev, todayIso, weeks, months, topN],
  );

  const periodText =
    analytics.firstDate && analytics.lastDate
      ? analytics.firstDate === analytics.lastDate
        ? fmtDateRu(analytics.firstDate)
        : `${fmtDateRu(analytics.firstDate)} — ${fmtDateRu(analytics.lastDate)}`
      : DASH;

  const metrics: MetricItem[] = analytics.hasData
    ? [
        {
          label: 'Тоннаж всего',
          value: fmtNum(analytics.totalTonnageKg, 1),
          unit: 'кг',
          tone: 'signal',
        },
        { label: 'КПШ (подъёмов)', value: fmtInt(analytics.totalReps) },
        { label: 'Подходов', value: fmtInt(analytics.totalSets) },
        { label: 'Сессий', value: fmtInt(analytics.sessions) },
        {
          label: 'Период',
          value: periodText,
          hint: analytics.avgWeightKg != null ? `средний вес ${fmtNum(analytics.avgWeightKg, 1)} кг` : undefined,
        },
        {
          label: 'УОИ (ср. %1ПМ)',
          value: analytics.overall.avgIntensityPct != null ? `${fmtNum(analytics.overall.avgIntensityPct, 1)}%` : DASH,
          hint: 'средневзвеш. по КПШ',
        },
        {
          label: 'INOL всего',
          value: analytics.overall.inolAllSets != null ? fmtNum(analytics.overall.inolAllSets, 2) : DASH,
          hint: 'Hristov',
        },
      ]
    : [];

  const weeksShown = analytics.weekly.slice(-WEEK_ROWS_VISIBLE).reverse();
  const weeklySum = analytics.weekly.reduce((s, w) => s + w.tonnageKg, 0);
  const weeklyChartData = analytics.weekly.map((w) => ({ label: fmtDateShort(w.weekStart), value: w.tonnageKg }));
  const monthlyShown = [...analytics.monthly].reverse();
  const exerciseRows = toExerciseRows(
    analytics.byExercise,
    analytics.otherTonnageKg,
    analytics.otherCount,
    analytics.totalTonnageKg,
  );

  return (
    <Worksheet
      label="Тоннаж-аналитика v2"
      desc="За всё время: тоннаж, КПШ, УОИ, INOL, зоны Прилепина, тренды недель/месяцев, распределение по упражнениям (по дневнику)"
      className={className}
    >
      {!analytics.hasData ? (
        <EmptyState
          title="Нет данных дневника — добавьте тренировки"
          hint="Запишите тренировку в дневник: тоннаж, КПШ, УОИ, INOL, зоны Прилепина и распределение по упражнениям посчитаются автоматически."
        />
      ) : (
        <div className="tstudio-ta" data-ta="card">
          <MetricRow ariaLabel="Тоннаж-аналитика за всё время" items={metrics} />

          <section className="tstudio-ta-section" aria-label="Тоннаж по неделям">
            <h3 className="tstudio-ta-h">Тоннаж по неделям</h3>
            <p className="tstudio-ta-caption" data-ta="weekly-caption">
              {`Последние ${analytics.weekly.length} нед. (с понедельника) · сумма ${fmtNum(weeklySum, 1)} кг · недельный оптимум INOL 7.2 (Hristov)`}
            </p>
            <BarChart
              ariaLabel={`Недельный тоннаж, последние ${analytics.weekly.length} нед.`}
              unit="кг"
              data={weeklyChartData}
              formatValue={(v) => `${fmtNum(v, 0)} кг`}
            />
            <LedgerTable
              ariaLabel="Недели: тоннаж, КПШ, INOL, вердикт"
              columns={WEEKLY_COLUMNS}
              rows={weeksShown}
              rowKey={(w) => w.weekStart}
              empty="Нет недель для отображения."
            />
          </section>

          <section className="tstudio-ta-section" aria-label="Тоннаж по месяцам">
            <h3 className="tstudio-ta-h">Тоннаж по месяцам</h3>
            <LedgerTable
              ariaLabel="Месяцы: тоннаж, КПШ, подходы"
              columns={MONTHLY_COLUMNS}
              rows={monthlyShown}
              rowKey={(m) => m.month}
              empty="Нет месяцев для отображения."
            />
          </section>

          <section className="tstudio-ta-section" aria-label="Зоны Прилепина">
            <h3 className="tstudio-ta-h">Зоны Прилепина</h3>
            <LedgerTable
              ariaLabel="Зоны Прилепина: повторы, подходы, доля"
              columns={ZONE_COLUMNS}
              rows={analytics.prilepin.zones}
              rowKey={(z) => z.id}
              empty="Нет подходов с e1RM — зоны Прилепина не рассчитаны."
            />
            {analytics.prilepin.unknownSets > 0 ? (
              <Note tone="warn">
                {`Без e1RM: ${fmtInt(analytics.prilepin.unknownSets)} подх. — вне зон Прилепина (вес 0 или не оценён 1ПМ; в КПШ учтены).`}
              </Note>
            ) : null}
          </section>

          <section className="tstudio-ta-section" aria-label="Распределение по упражнениям">
            <h3 className="tstudio-ta-h">Распределение по упражнениям</h3>
            <LedgerTable
              ariaLabel="Упражнения: тоннаж, КПШ, подходы, доля, 1ПМ"
              columns={EXERCISE_COLUMNS}
              rows={exerciseRows}
              rowKey={(r) => r.key}
              empty="Нет упражнений для отображения."
            />
          </section>

          <Note>
            {
              'e1RM/интенсивность/INOL/зоны — расчёт по дневнику; КПШ = число подъёмов; ориентир, не норматив. Подробные калькуляторы — на вкладке «Тоннаж».'
            }
          </Note>
        </div>
      )}
    </Worksheet>
  );
};

export default StudioTonnageAnalyticsCard;
