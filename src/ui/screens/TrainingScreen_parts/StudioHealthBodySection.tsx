/**
 * StudioHealthBodySection.tsx — раздел «Тело и боль» студии «Здоровье» (HS-волна 1).
 *
 * B1 Карта боли 2D (спереди/сзади) по зонам дневника здоровья, слои 7/30 дней.
 * B3 Динамика зон: средняя/пик/дни, тренд к прошлому окну, «боль переезжает» (смена топ-зоны).
 * B7 Дневник здоровья: последние записи (дата, сила боли, симптомы) + пояснение,
 *    что данные общие с «Дневником здоровья» профиля (`he_health_diary`).
 */
import React, { useMemo, useState } from 'react';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../../../engines/health-diary.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { PAIN_ZONE_LIST } from '../ProfileScreen_v2/diary-helpers';
import { StudioHealthBodyMap2D } from './StudioHealthBodyMap2D';
import {
  EmptyState,
  LedgerTable,
  MetricFigure,
  Note,
  SegTextTabs,
  StageTitle,
  StatusTag,
  Worksheet,
} from './StudioKit';

type Win = '7' | '30';

interface ZoneStat {
  id: string;
  label: string;
  avg: number;
  max: number;
  days: number;
  prevAvg: number;
  trend: 'up' | 'down' | 'same';
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function inRange(iso: string, from: string, to: string): boolean {
  return iso >= from && iso <= to;
}

/** Агрегация зон за окно и прошлое окно той же длины. */
export function computeZoneWindowStats(entries: UnifiedHealthEntry[], win: Win, now: Date = new Date()): ZoneStat[] {
  const days = win === '7' ? 7 : 30;
  const today = localIsoDate(now);
  const curFrom = shiftIsoDate(today, -(days - 1));
  const prevTo = shiftIsoDate(curFrom, -1);
  const prevFrom = shiftIsoDate(prevTo, -(days - 1));
  return PAIN_ZONE_LIST.map((z) => {
    let sum = 0;
    let n = 0;
    let max = 0;
    let prevSum = 0;
    let prevN = 0;
    for (const e of entries) {
      const date = String(e?.date || '');
      if (!date || !e.pain) continue;
      const v = Number(e.pain.zones?.[z.id]);
      if (!Number.isFinite(v)) continue;
      if (inRange(date, curFrom, today)) {
        sum += v;
        n += 1;
        if (v > max) max = v;
      } else if (inRange(date, prevFrom, prevTo)) {
        prevSum += v;
        prevN += 1;
      }
    }
    const avg = n > 0 ? sum / n : 0;
    const prevAvg = prevN > 0 ? prevSum / prevN : 0;
    const trend: ZoneStat['trend'] = avg > prevAvg + 0.3 ? 'up' : avg < prevAvg - 0.3 ? 'down' : 'same';
    return { id: z.id, label: z.label, avg, max, days: n, prevAvg, trend };
  });
}

function topZone(stats: ZoneStat[]): ZoneStat | null {
  const withPain = stats.filter((s) => s.avg > 0).sort((a, b) => b.avg - a.avg);
  return withPain[0] || null;
}

export const StudioHealthBodySection: React.FC = () => {
  const [win, setWin] = useState<Win>('7');
  const [selected, setSelected] = useState<string | null>(null);

  const entries = useMemo<UnifiedHealthEntry[]>(() => {
    try {
      return getUnifiedHealthEntries();
    } catch {
      return [];
    }
  }, []);

  const stats = useMemo(() => computeZoneWindowStats(entries, win), [entries, win]);

  const heat = useMemo<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const s of stats) out[s.id] = round1(s.avg);
    return out;
  }, [stats]);

  const top = topZone(stats);
  const prevTop = useMemo(() => {
    const cand = [...stats].filter((s) => s.prevAvg > 0).sort((a, b) => b.prevAvg - a.prevAvg)[0];
    return cand ? { id: cand.id, label: cand.label } : null;
  }, [stats]);
  const moved = top && prevTop && top.id !== prevTop.id ? { from: prevTop.label, to: top.label } : null;

  // Записи с болью за окно (средняя за день) — для метрик.
  const windowStats = useMemo(() => {
    const days = win === '7' ? 7 : 30;
    const today = localIsoDate();
    const from = shiftIsoDate(today, -(days - 1));
    let sum = 0;
    let n = 0;
    let maxTotal = 0;
    let entriesWithPain = 0;
    let symptoms = 0;
    for (const e of entries) {
      const date = String(e?.date || '');
      if (!date || !inRange(date, from, today)) continue;
      const total = Number(e.pain?.totalScore);
      if (e.pain && Number.isFinite(total)) {
        sum += total;
        n += 1;
        if (total > maxTotal) maxTotal = total;
        if (total > 0) entriesWithPain += 1;
      }
      symptoms += Array.isArray(e.symptoms) ? e.symptoms.length : 0;
    }
    return { avg: n > 0 ? sum / n : null, max: maxTotal, daysWithPain: entriesWithPain, entries: n, symptoms };
  }, [entries, win]);

  const recent = useMemo(
    () => [...entries].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5),
    [entries],
  );

  const columns = [
    {
      key: 'zone',
      label: 'Зона',
      render: (row: ZoneStat) => <span className="health-zone-name">{row.label}</span>,
    },
    {
      key: 'avg',
      label: 'Средняя',
      align: 'right' as const,
      render: (row: ZoneStat) => (row.avg > 0 ? `${round1(row.avg)}/10` : '—'),
    },
    {
      key: 'max',
      label: 'Пик',
      align: 'right' as const,
      render: (row: ZoneStat) => (row.max > 0 ? `${round1(row.max)}/10` : '—'),
    },
    {
      key: 'days',
      label: 'Дней',
      align: 'right' as const,
      render: (row: ZoneStat) => String(row.days),
    },
    {
      key: 'trend',
      label: 'Тренд',
      render: (row: ZoneStat) =>
        row.avg === 0 && row.prevAvg === 0 ? (
          <span className="health-zone-trend" data-trend="same">
            —
          </span>
        ) : (
          <StatusTag tone={row.trend === 'up' ? 'warn' : row.trend === 'down' ? 'ok' : 'neutral'}>
            {row.trend === 'up' ? '↑ растёт' : row.trend === 'down' ? '↓ снижается' : '→ стабильно'}
          </StatusTag>
        ),
    },
  ];

  return (
    <div className="health-body">
      <StageTitle
        title="Тело и боль"
        hint="Карта боли 2D по зонам дневника здоровья, динамика за 7/30 дней и последние записи."
      />

      <Worksheet label="Окно наблюдения" desc="Слои карты и статистика пересчитываются по выбранному окну">
        <SegTextTabs<Win>
          items={[
            { id: '7', label: '7 дней' },
            { id: '30', label: '30 дней' },
          ]}
          value={win}
          onChange={setWin}
          ariaLabel="Окно наблюдения за болью"
          idPrefix="health-body-win"
        />
        <div className="health-body-metrics">
          <MetricFigure
            value={windowStats.avg != null ? round1(windowStats.avg) : '—'}
            unit={windowStats.avg != null ? '/10' : undefined}
            label="средняя боль"
            tone={windowStats.avg != null && windowStats.avg >= 4 ? 'warn' : 'neutral'}
          />
          <MetricFigure
            value={windowStats.daysWithPain}
            label="дней с болью"
            tone={windowStats.daysWithPain > 0 ? 'warn' : 'ok'}
          />
          <MetricFigure value={windowStats.max} label="пик за день" unit={windowStats.max > 0 ? '/10' : undefined} />
          <MetricFigure value={windowStats.symptoms} label="симптомов" />
        </div>
      </Worksheet>

      <Worksheet
        label="Карта боли 2D"
        desc="Спереди и сзади: число в маркере — средняя оценка зоны; цвет — ступень силы боли"
      >
        {entries.length === 0 ? (
          <EmptyState
            title="Дневник здоровья пуст"
            hint="Запишите боль в «Дневнике здоровья» профиля — зоны появятся на карте, а динамика станет считаться по дням."
          />
        ) : (
          <StudioHealthBodyMap2D
            heat={heat}
            windowLabel={win === '7' ? '7 дней' : '30 дней'}
            selectedZone={selected}
            onZoneClick={(z) => setSelected((cur) => (cur === z ? null : z))}
          />
        )}
        {selected ? (
          <Note tone="neutral" source="дневник здоровья">
            Выбрана зона: <b>{PAIN_ZONE_LIST.find((z) => z.id === selected)?.label || selected}</b> —{' '}
            {heat[selected] > 0
              ? `средняя ${round1(heat[selected])}/10 за ${win === '7' ? '7' : '30'} дней`
              : 'боли в этой зоне за окно не отмечено'}
            .
          </Note>
        ) : null}
        {moved ? (
          <Note tone="warn">
            Боль переезжает: в прошлом окне главная зона — <b>{moved.from}</b>, сейчас — <b>{moved.to}</b>.
          </Note>
        ) : top ? (
          <p className="health-body-top">
            Главная зона окна: <b>{top.label}</b> ({round1(top.avg)}/10).
          </p>
        ) : null}
      </Worksheet>

      <Worksheet label="Динамика зон" desc="Средняя, пик, дни с болью и тренд к прошлому окну той же длины">
        <LedgerTable<ZoneStat>
          columns={columns}
          rows={stats}
          rowKey={(row) => row.id}
          activeKey={selected || undefined}
          onRowClick={(row) => setSelected((cur) => (cur === row.id ? null : row.id))}
          ariaLabel="Динамика зон боли"
          empty="Зон пока нет"
        />
      </Worksheet>

      <Worksheet label="Дневник здоровья" desc="Последние записи (общий журнал he_health_diary с профилем)">
        {recent.length === 0 ? (
          <EmptyState title="Записей нет" hint="Дневник здоровья ведётся в Профиль → Дневники → Здоровье." />
        ) : (
          <ul className="health-diary-list">
            {recent.map((e) => (
              <li key={`${e.date}-${e.id}`} className="health-diary-row">
                <span className="health-diary-date">{e.date}</span>
                <span className="health-diary-main">
                  Боль: {e.pain ? `${round1(Number(e.pain.totalScore) || 0)}/10` : '—'} · Симптомов:{' '}
                  {Array.isArray(e.symptoms) ? e.symptoms.length : 0}
                  {e.notes ? ` · ${e.notes.slice(0, 60)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Worksheet>
    </div>
  );
};

export default StudioHealthBodySection;
