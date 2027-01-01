/**
 * StudioHealthBodySection.tsx — раздел «Тело и боль» студии «Здоровье» (HS-волна 1).
 *
 * B1 Полная карта боли 2D (спереди/сзади, 95 зон со сторонами, heat 0–10), слои
 *    «сейчас / 7 / 30 дней»; миграция старых 9 зон дневника без потерь (`health-body-map.engine`).
 * B2 3D-боль: ленивый блок по кнопке «Показать 3D» (`StudioHealthPain3D`, 7 базовых зон).
 * B3 Динамика зон: средняя/пик/дни, тренд к прошлому окну, «боль переезжает».
 * B4 Связь с тренировками (`pain-correlation.engine`: тренировки vs отдых vs следующий день).
 * B6 Карта врачу (печать): автономный HTML по дневнику (`BodyMapPrintSheet`).
 * B7 Дневник здоровья: последние записи (общий журнал `he_health_diary`).
 * B8 Нейро и психика: сводка нейро-раздела дневника (`health-neuro.engine`).
 * B5 Триггерные точки — не дублируются: ссылка на студию «Суставы» (`onOpenStudio('joints_studio')`),
 *    где живёт отдельный раздел триггерных точек (JT, §7 MASTER-PLAN).
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  addUnifiedHealthEntryChecked,
  getTodayUnifiedEntry,
  getUnifiedHealthEntries,
  mergeHealthEntry,
  updateUnifiedHealthEntryChecked,
  type UnifiedHealthEntry,
} from '../../../engines/health-diary.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  BODY_ZONE_BY_ID,
  BODY_ZONE_LIST,
  computeBodyZoneStats,
  type BodyZoneStat,
} from '../../../engines/studios/health-body-map.engine';
import { StudioHealthBodyMap2D } from './StudioHealthBodyMap2D';
import { HealthNeuroWorksheet, HealthPain3DWorksheet, HealthPainCorrelationWorksheet } from './StudioHealthBodyExtras';
import { BodyMapPrintSheet } from './BodyMapPrintSheet';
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

type Win = 'now' | '7' | '30';

const WIN_DAYS: Record<Win, number> = { now: 1, '7': 7, '30': 30 };
const WIN_LABEL: Record<Win, string> = { now: 'сегодня', '7': '7 дней', '30': '30 дней' };

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function inRange(iso: string, from: string, to: string): boolean {
  return iso >= from && iso <= to;
}

/** Тип боли для быстрого лога (B1: ноющая/острая/жгучая/прострел). */
export const QUICK_PAIN_TYPES = ['ноющая', 'острая', 'жгучая', 'прострел'] as const;
/** Триггеры для быстрого лога (B1: тренировка/движение/покой/ночь/погода/еда). */
export const QUICK_PAIN_TRIGGERS = ['тренировка', 'движение', 'покой', 'ночь', 'погода', 'еда'] as const;

function topZone(stats: BodyZoneStat[]): BodyZoneStat | null {
  const withPain = stats.filter((s) => s.avg > 0).sort((a, b) => b.avg - a.avg);
  return withPain[0] || null;
}

export interface StudioHealthBodySectionProps {
  /** Переход во внешнюю студию зоны (например, `joints_studio` — раздел триггерных точек). */
  onOpenStudio?: (tab: string) => void;
}

export const StudioHealthBodySection: React.FC<StudioHealthBodySectionProps> = ({ onOpenStudio }) => {
  const [win, setWin] = useState<Win>('7');
  const [selected, setSelected] = useState<string | null>(null);
  const [entriesTick, setEntriesTick] = useState(0);
  // Быстрый лог выбранной зоны: сила 0–10, тип, триггеры, заметка.
  const [qlStrength, setQlStrength] = useState(5);
  const [qlType, setQlType] = useState<string>('');
  const [qlTriggers, setQlTriggers] = useState<string[]>([]);
  const [qlNote, setQlNote] = useState('');
  const [qlSaved, setQlSaved] = useState<string>('');

  // Внешние изменения дневника здоровья/журнала тренировок (событие storage в другой
  // вкладке или сброс ключей) пересчитывают блоки раздела; свой лог бампает tick.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (!event || event.key == null || event.key === 'he_health_diary' || event.key === 'he_workout_log_v2') {
        setEntriesTick((t) => t + 1);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const entries = useMemo<UnifiedHealthEntry[]>(() => {
    try {
      return getUnifiedHealthEntries();
    } catch {
      return [];
    }
  }, [entriesTick]);

  const logZone = (zoneId: string) => {
    if (!zoneId) return;
    const today = localIsoDate();
    const existing = getTodayUnifiedEntry();
    const incoming = {
      date: today,
      pain: {
        zones: { [zoneId]: qlStrength },
        totalScore: qlStrength,
        painType: qlType || undefined,
        triggers: qlTriggers.length > 0 ? qlTriggers : undefined,
      },
      symptoms: [],
      neuro: null,
      acne: null,
      hemato: null,
      notes: qlNote.trim() || undefined,
    };
    if (existing) {
      const merged = mergeHealthEntry(existing, incoming);
      const saved = updateUnifiedHealthEntryChecked(today, (e) => {
        e.pain = merged.pain;
        e.symptoms = merged.symptoms;
        e.notes = merged.notes || e.notes;
        e.updatedAt = new Date().toISOString();
      });
      if (saved == null) return;
    } else {
      const saved = addUnifiedHealthEntryChecked(incoming);
      if (saved == null) return;
    }
    setQlSaved(`${zoneId}: ${qlStrength}/10 записано в дневник (${today})`);
    setQlNote('');
    setEntriesTick((t) => t + 1);
  };

  const stats = useMemo(() => computeBodyZoneStats(entries, WIN_DAYS[win]), [entries, win]);

  const heat = useMemo<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const s of stats) out[s.id] = s.avg;
    return out;
  }, [stats]);

  const withData = useMemo(
    () =>
      stats
        .filter((s) => s.avg > 0 || s.prevAvg > 0 || s.days > 0)
        .sort((a, b) => b.avg - a.avg || b.prevAvg - a.prevAvg || a.label.localeCompare(b.label, 'ru')),
    [stats],
  );

  const top = topZone(stats);
  const prevTop = useMemo(() => {
    const cand = [...stats].filter((s) => s.prevAvg > 0).sort((a, b) => b.prevAvg - a.prevAvg)[0];
    return cand ? { id: cand.id, label: cand.label } : null;
  }, [stats]);
  const moved = top && prevTop && top.id !== prevTop.id ? { from: prevTop.label, to: top.label } : null;

  // Записи с болью за окно (средняя за день) — для метрик.
  const windowStats = useMemo(() => {
    const days = WIN_DAYS[win];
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
      render: (row: BodyZoneStat) => <span className="health-zone-name">{row.label}</span>,
    },
    {
      key: 'avg',
      label: 'Средняя',
      align: 'right' as const,
      render: (row: BodyZoneStat) => (row.avg > 0 ? `${round1(row.avg)}/10` : '—'),
    },
    {
      key: 'max',
      label: 'Пик',
      align: 'right' as const,
      render: (row: BodyZoneStat) => (row.max > 0 ? `${round1(row.max)}/10` : '—'),
    },
    {
      key: 'days',
      label: 'Дней',
      align: 'right' as const,
      render: (row: BodyZoneStat) => String(row.days),
    },
    {
      key: 'trend',
      label: 'Тренд',
      render: (row: BodyZoneStat) =>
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

  const selectedDef = selected ? BODY_ZONE_BY_ID[selected] : undefined;

  const show2DMap = () => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('health-body-map-2d');
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
  };

  return (
    <div className="health-body">
      <StageTitle
        title="Тело и боль"
        hint="Карта боли 2D по 95 зонам дневника здоровья, динамика за «сейчас»/7/30 дней и последние записи."
      />

      <Worksheet label="Окно наблюдения" desc="Слои карты и статистика пересчитываются по выбранному окну">
        <SegTextTabs<Win>
          items={[
            { id: 'now', label: 'Сейчас' },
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
        id="health-body-map-2d"
      >
        {entries.length === 0 ? (
          <EmptyState
            title="Дневник здоровья пуст"
            hint="Запишите боль в «Дневнике здоровья» профиля — зоны появятся на карте, а динамика станет считаться по дням."
          />
        ) : (
          <StudioHealthBodyMap2D
            heat={heat}
            windowLabel={WIN_LABEL[win]}
            selectedZone={selected}
            onZoneClick={(z) => setSelected((cur) => (cur === z ? null : z))}
          />
        )}
        <p className="health-body-zones-note">
          Зон на карте: {BODY_ZONE_LIST.length} (спереди/сзади); старые 9 зон дневника раскладываются по сторонам
          автоматически, без потери значений.
        </p>
        {selected ? (
          <Note tone="neutral" source="дневник здоровья">
            Выбрана зона: <b>{selectedDef?.label || selected}</b> —{' '}
            {heat[selected] > 0
              ? `средняя ${round1(heat[selected])}/10 за «${WIN_LABEL[win]}»`
              : 'боли в этой зоне за окно не отмечено'}
            .
          </Note>
        ) : null}
        {selected ? (
          <div
            className="health-ql"
            data-quicklog={selected}
            role="group"
            aria-label="Быстрый лог боли в выбранной зоне"
          >
            <div className="health-ql-title">
              Быстрый лог · <b>{selectedDef?.label || selected}</b>
            </div>
            <div className="health-ql-row">
              <label className="health-ql-field" htmlFor="health-ql-strength">
                <span>Сила: {qlStrength}/10</span>
                <input
                  id="health-ql-strength"
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={qlStrength}
                  aria-label="Сила боли 0–10"
                  onChange={(e) => setQlStrength(Number(e.target.value))}
                />
              </label>
            </div>
            <div className="health-ql-row" role="group" aria-label="Тип боли">
              <span className="health-ql-rowlabel">Тип</span>
              {QUICK_PAIN_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="health-ql-chip"
                  aria-pressed={qlType === t}
                  onClick={() => setQlType((cur) => (cur === t ? '' : t))}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="health-ql-row" role="group" aria-label="Триггеры боли">
              <span className="health-ql-rowlabel">Триггеры</span>
              {QUICK_PAIN_TRIGGERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="health-ql-chip"
                  aria-pressed={qlTriggers.includes(t)}
                  onClick={() => setQlTriggers((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="health-ql-row">
              <input
                className="tstudio-input health-ql-note"
                placeholder="Заметка (что делал, что помогает)"
                aria-label="Заметка к зоне"
                value={qlNote}
                onChange={(e) => setQlNote(e.target.value)}
              />
              <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => logZone(selected)}>
                Записать в дневник
              </button>
            </div>
            {qlSaved ? (
              <p className="health-ql-saved" role="status">
                {qlSaved}
              </p>
            ) : null}
          </div>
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

      <HealthPain3DWorksheet heat={heat} onShow2D={show2DMap} />

      <Worksheet
        label="Динамика зон"
        desc="Средняя, пик, дни с болью и тренд к прошлому окну той же длины (только зоны с данными)"
      >
        <LedgerTable<BodyZoneStat>
          columns={columns}
          rows={withData}
          rowKey={(row) => row.id}
          activeKey={selected || undefined}
          onRowClick={(row) => setSelected((cur) => (cur === row.id ? null : row.id))}
          ariaLabel="Динамика зон боли"
          empty="Зон пока нет"
        />
      </Worksheet>

      <HealthPainCorrelationWorksheet entries={entries} />

      <HealthNeuroWorksheet entries={entries} />

      <Worksheet
        label="Карта врачу"
        desc="Печатный HTML-одностраничник для приёма: топ зон боли, эпизоды и нейро-сводка за 30 дней, дисклеймер «не диагноз»."
      >
        <BodyMapPrintSheet entries={entries} />
      </Worksheet>

      <Worksheet
        label="Триггерные точки"
        desc="Триггерные точки не дублируются в «Здоровье»: это отдельный раздел студии «Суставы» (JT, §7 MASTER-PLAN)."
      >
        <div className="health-body-trigger-link" data-body-trigger-link="1">
          <p className="tstudio-small tstudio-muted">
            Карта триггерных точек, проверка и дневник — в студии «Суставы». Здесь показываем только боль по зонам тела,
            чтобы данные не расходились.
          </p>
          {onOpenStudio ? (
            <button
              type="button"
              className="tstudio-btn"
              data-kind="default"
              onClick={() => onOpenStudio('joints_studio')}
            >
              Открыть студию «Суставы»
            </button>
          ) : (
            <Note tone="neutral">Переход в студию «Суставы» доступен из оболочки студии.</Note>
          )}
        </div>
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
