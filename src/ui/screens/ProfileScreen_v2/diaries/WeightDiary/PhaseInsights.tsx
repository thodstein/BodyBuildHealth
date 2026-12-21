import React, { useMemo } from 'react';
import { colors, withAlpha } from '../../ui';
import { ruCount, RU_ENTRIES } from '../../../../../engines/ru-plural';
import { localIsoDate } from '../../../../../core/local-date';
import { weightRateToDisplay, weightToDisplay, type ProfileUnits } from '../../diary-units';
import { pick, type Locale } from '../../profile-i18n';
import { weightDisplayUnit, weightDiaryDate, weightDiaryShortDate } from './weight-i18n';

interface PhaseInsightsProps {
  rows: { date: string; weight: number; bodyFat?: number; muscleMass?: number }[];
  units?: ProfileUnits;
  locale?: Locale;
}

interface PhaseBlock {
  label: string;
  start: string;
  end: string;
  color: string;
  entries: { date: string; weight: number; bodyFat?: number; muscleMass?: number }[];
  substances?: string[];
  weeks: WeekStats[];
}

interface WeekStats {
  weekStart: string;
  meanWeight: number;
  deltaWeight: number;
  deltaBF?: number;
  deltaMuscle?: number;
  activeSubstances?: string[];
}

const TRAINING_KEY = 'he_training_profile';
const PHARMA_KEY = 'he_pharma_active';
const UNIFIED_KEY = 'he_profile_v2';

const PED_KEYWORDS = /тесто|трен|нан|болден|дека|Masteron|провирон|станоз|оксанд|диана|anavar|винстрол|примо|eq|dht/i;
const PED_COLORS: Record<string, string> = {
  тесто: '#ef4444',
  трен: '#f97316',
  нан: '#f59e0b',
  болден: '#eab308',
  дека: '#84cc16',
  Masteron: colors.primary,
  провирон: '#14b8a6',
  станоз: '#06b6d4',
  оксанд: '#3b82f6',
  диана: '#6366f1',
  anavar: '#a855f7',
  винстрол: '#d946ef',
  примо: '#ec4899',
  eq: '#f43f5e',
  dht: '#fb923c',
};

const phaseColors: Record<string, string> = {
  bulking: colors.primary,
  cutting: '#ef4444',
  recomp: '#f59e0b',
  maintenance: '#60a5fa',
  strength: '#a855f7',
  endurance: '#06b6d4',
  mass: colors.primary,
  strength_mass: '#a855f7',
  on_course: '#ef4444',
  pct: '#f97316',
  cruise: '#3b82f6',
  training: '#3b82f6',
};

const phaseLabels: Record<string, string> = {
  bulking: 'Набор',
  cutting: 'Сушка',
  recomp: 'Рекомпозиция',
  maintenance: 'Поддержание',
  strength: 'Сила',
  endurance: 'Выносливость',
  mass: 'Масса',
  strength_mass: 'Сила+Масса',
  on_course: 'На курсе',
  pct: 'ПКТ',
  cruise: 'Круиз',
  training: 'Тренинг',
};

const phaseLabelsEn: Record<string, string> = {
  bulking: 'Bulk',
  cutting: 'Cut',
  recomp: 'Recomposition',
  maintenance: 'Maintenance',
  strength: 'Strength',
  endurance: 'Endurance',
  mass: 'Mass',
  strength_mass: 'Strength+Mass',
  on_course: 'On cycle',
  pct: 'PCT',
  cruise: 'Cruise',
  training: 'Training',
};

const readPharmaSubstances = (): string[] => {
  try {
    const raw = localStorage.getItem(UNIFIED_KEY) || localStorage.getItem(PHARMA_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    const subs = data?.pharma?.currentSubstances || data?.currentSubstances || [];
    if (!Array.isArray(subs)) return [];
    return subs.map((s: any) => s.name || s.id || s.substanceId).filter(Boolean);
  } catch {
    return [];
  }
};

interface SubstanceWeekMap {
  name: string;
  startWeek: number;
  endWeek: number;
  color: string;
}

const readSubstanceWeekMap = (): SubstanceWeekMap[] => {
  try {
    const raw = localStorage.getItem(UNIFIED_KEY) || localStorage.getItem(PHARMA_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    const subs = data?.pharma?.currentSubstances || data?.currentSubstances || [];
    if (!Array.isArray(subs)) return [];
    const courseStart = data?.pharma?.courseStartDate || data?.courseStartDate;
    if (!courseStart) return [];
    const startDate = new Date(courseStart);
    return subs
      .map((s: any) => {
        const name = s.name || s.id || s.substanceId || '';
        const startWeek = s.startWeek || 0;
        const endWeek = s.endWeek || 12;
        const color =
          PED_COLORS[name.replace(/^(test|eq|dht)[-_]?/i, '')] || PED_COLORS[name.split(/[-_]/)[0]] || '#ef4444';
        return { name, startWeek, endWeek, color };
      })
      .filter((s) => s.name && PED_KEYWORDS.test(s.name));
  } catch {
    return [];
  }
};

const getCourseWeek = (date: string, courseStart: string): number => {
  const d = new Date(date);
  const start = new Date(courseStart);
  const days = Math.max(0, Math.floor((d.getTime() - start.getTime()) / 86400000));
  return Math.floor(days / 7) + 1;
};

export const PhaseInsights: React.FC<PhaseInsightsProps> = ({ rows, units = 'metric', locale = 'ru' }) => {
  const wUnit = weightDisplayUnit(units, locale);
  const rateUnit = pick(locale, 'нед', 'wk');
  const phases = useMemo<PhaseBlock[]>(() => {
    if (rows.length < 2) return [];
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const substances = readPharmaSubstances();
    const substanceMap = readSubstanceWeekMap();
    let courseStart: string | undefined;
    try {
      const raw = localStorage.getItem(UNIFIED_KEY) || localStorage.getItem(PHARMA_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        courseStart = data?.pharma?.courseStartDate || data?.courseStartDate;
      }
    } catch {
      // ignore
    }
    let phase: PhaseBlock | null = null;
    const out: PhaseBlock[] = [];

    const add = () => {
      if (phase && phase.entries.length >= 2) out.push(phase);
    };

    const getWeekKey = (date: string): string => {
      // Проход 173: date-only строка разбирается как местная полночь (прежний
      // `new Date(date)` давал полночь UTC — на отрицательном смещении день
      // недели съезжал), и ключ недели печатается местной датой.
      const d = new Date(date.length === 10 ? date + 'T00:00:00' : date);
      const start = new Date(d);
      start.setHours(0, 0, 0, 0);
      const dow = d.getDay() === 0 ? 6 : d.getDay() - 1;
      start.setDate(d.getDate() - dow);
      return localIsoDate(start);
    };

    const computeWeekStats = (
      entries: { date: string; weight: number; bodyFat?: number; muscleMass?: number }[],
      courseStart?: string,
      substanceMap: SubstanceWeekMap[] = [],
    ): WeekStats[] => {
      const groups: Record<string, { dates: string[]; weights: number[]; bfs: number[]; muscles: number[] }> = {};
      for (const e of entries) {
        const wk = getWeekKey(e.date);
        if (!groups[wk]) groups[wk] = { dates: [], weights: [], bfs: [], muscles: [] };
        groups[wk].dates.push(e.date);
        groups[wk].weights.push(e.weight);
        if (e.bodyFat !== undefined) groups[wk].bfs.push(e.bodyFat);
        if (e.muscleMass !== undefined) groups[wk].muscles.push(e.muscleMass);
      }
      return Object.entries(groups)
        .map(([weekStart, data]) => {
          const meanWeight = data.weights.reduce((s, v) => s + v, 0) / data.weights.length;
          const firstEntry = entries.find((e) => getWeekKey(e.date) === weekStart);
          const lastEntry = [...entries].reverse().find((e) => getWeekKey(e.date) === weekStart);
          const deltaWeight = lastEntry && firstEntry ? lastEntry.weight - firstEntry.weight : 0;
          const deltaBF =
            firstEntry?.bodyFat !== undefined && lastEntry?.bodyFat !== undefined
              ? lastEntry.bodyFat - firstEntry.bodyFat
              : undefined;
          const deltaMuscle =
            firstEntry?.muscleMass !== undefined && lastEntry?.muscleMass !== undefined
              ? lastEntry.muscleMass - firstEntry.muscleMass
              : undefined;
          const activeSubs: string[] = [];
          if (courseStart && substanceMap.length) {
            const courseWeek = getCourseWeek(weekStart, courseStart);
            substanceMap.forEach((s) => {
              if (courseWeek >= s.startWeek && courseWeek <= s.endWeek) {
                activeSubs.push(s.name);
              }
            });
          }
          return {
            weekStart,
            meanWeight,
            deltaWeight,
            deltaBF,
            deltaMuscle,
            activeSubstances: activeSubs.length ? activeSubs : undefined,
          };
        })
        .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
    };

    for (const r of sorted) {
      let currentPhase = 'training';
      try {
        const raw = localStorage.getItem(TRAINING_KEY);
        if (raw) {
          const profile = JSON.parse(raw);
          currentPhase = profile.phase || profile.goal || 'training';
        }
      } catch {
        currentPhase = 'training';
      }

      const hasCourse = substances.some((s) =>
        /тесто|трен|нан|болден|дека|Masteron|провирон|станоз|оксанд|диана|anavar|винстрол|примо|eq|dht/i.test(s),
      );

      if (!phase || phase.label !== currentPhase || hasCourse !== (phase.substances && phase.substances.length > 0)) {
        add();
        const color: string = phaseColors[currentPhase] || '#ffffff';
        phase = {
          label: currentPhase,
          start: r.date,
          end: r.date,
          color,
          entries: [r],
          substances: hasCourse ? substances : [],
          weeks: [],
        };
      } else {
        phase.end = r.date;
        phase.entries.push(r);
      }
    }
    add();

    const result = out.map((p) => ({
      ...p,
      weeks: computeWeekStats(p.entries, courseStart, substanceMap),
    }));
    return result;
  }, [rows]);

  if (!rows.length) return null;
  if (rows.length < 2) {
    return (
      <section style={{ padding: 12, background: '#18181b', borderRadius: 10, marginBottom: 12 }}>
        <b>{pick(locale, 'Фазы курса', 'Cycle phases')}</b>
        <small style={{ display: 'block', marginTop: 6, color: '#ffffff' }}>
          {pick(
            locale,
            'Добавьте минимум 2 записи веса — анализ фаз курса появится автоматически.',
            'Add at least 2 weight entries — cycle phase analysis appears automatically.',
          )}
        </small>
      </section>
    );
  }

  return (
    <section style={{ padding: 12, background: '#18181b', borderRadius: 10, marginBottom: 12 }}>
      <b>📋 {pick(locale, 'По фазам', 'By phase')}</b>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
        {phases.map((p, i) => {
          const first = p.entries[0];
          const last = p.entries[p.entries.length - 1];
          const deltaW = last.weight - first.weight;
          const deltaBF =
            first.bodyFat !== undefined && last.bodyFat !== undefined ? last.bodyFat - first.bodyFat : null;
          const deltaMuscle =
            first.muscleMass !== undefined && last.muscleMass !== undefined ? last.muscleMass - first.muscleMass : null;
          const days = Math.max(1, Math.round((Date.parse(p.end) - Date.parse(p.start)) / 86400000));
          const weeklyW = (deltaW / days) * 7;
          const label = pick(locale, phaseLabels[p.label] || p.label, phaseLabelsEn[p.label] || p.label);
          return (
            <div
              key={`${p.label}-${i}`}
              style={{
                padding: 13,
                background: `linear-gradient(180deg, ${withAlpha(p.color, '18')}, ${withAlpha(p.color, '06')})`,
                border: `1px solid ${withAlpha(p.color, '45')}`,
                borderRadius: 15,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                  gap: 8,
                }}
              >
                <b style={{ color: '#fff', fontSize: 13.5 }}>{label}</b>
                <small style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                  {weightDiaryDate(p.start, locale)} → {weightDiaryDate(p.end, locale)} ({days}
                  {pick(locale, 'д', 'd')},{' '}
                  {pick(
                    locale,
                    ruCount(p.entries.length, RU_ENTRIES),
                    `${p.entries.length} ${p.entries.length === 1 ? 'entry' : 'entries'}`,
                  )}
                  )
                </small>
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  flexWrap: 'wrap',
                  fontSize: 12.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>
                  {pick(locale, 'Вес', 'Weight')}: {deltaW > 0 ? '+' : ''}
                  {weightToDisplay(deltaW, units).toFixed(1)} {wUnit}
                </span>
                {deltaBF !== null && (
                  <span>
                    {pick(locale, 'Жир', 'Fat')}: {deltaBF > 0 ? '+' : ''}
                    {deltaBF.toFixed(1)}%
                  </span>
                )}
                {deltaMuscle !== null && (
                  <span>
                    {pick(locale, 'Мышцы', 'Muscle')}: {deltaMuscle > 0 ? '+' : ''}
                    {weightToDisplay(deltaMuscle, units).toFixed(1)} {wUnit}
                  </span>
                )}
                <span style={{ color: colors.textMuted }}>
                  {weeklyW > 0 ? '+' : ''}
                  {weightRateToDisplay(weeklyW, units).toFixed(2)} {wUnit}/{rateUnit}
                </span>
              </div>
              {p.weeks.length > 1 && (
                <div
                  style={{
                    marginTop: 8,
                    display: 'flex',
                    gap: 7,
                    flexWrap: 'wrap',
                    fontSize: 11,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {p.weeks.map((w, wi) => {
                    const pedBadges = w.activeSubstances?.map((s) => {
                      const color =
                        PED_COLORS[s.replace(/^(test|eq|dht)[-_]?/i, '')] ||
                        PED_COLORS[s.split(/[-_]/)[0]] ||
                        '#ef4444';
                      return (
                        <span
                          key={s}
                          style={{
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: withAlpha(color, '2e'),
                            color: '#fff',
                            fontSize: 10,
                            fontWeight: 700,
                            border: `1px solid ${withAlpha(color, '55')}`,
                          }}
                        >
                          {s.split(/[-_]/)[0]}
                        </span>
                      );
                    });
                    return (
                      <span
                        key={wi}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 10,
                          background:
                            w.deltaWeight < 0
                              ? withAlpha(colors.primary, '1f')
                              : w.deltaWeight > 0
                                ? '#f59e0b1f'
                                : '#27272a',
                          color: '#fff',
                          border: `1px solid ${w.deltaWeight < 0 ? withAlpha(colors.primary, '45') : w.deltaWeight > 0 ? '#f59e0b45' : '#3f3f46'}`,
                          display: 'inline-flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                        title={`${weightDiaryDate(w.weekStart, locale)}: ${weightToDisplay(w.meanWeight, units).toFixed(1)} ${wUnit}${w.activeSubstances?.length ? ' · ' + w.activeSubstances.join(', ') : ''}`}
                      >
                        <span>
                          {weightDiaryShortDate(w.weekStart, locale)}: {w.deltaWeight > 0 ? '+' : ''}
                          {weightToDisplay(w.deltaWeight, units).toFixed(1)}
                          {wUnit}
                        </span>
                        {pedBadges && <span style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>{pedBadges}</span>}
                      </span>
                    );
                  })}
                </div>
              )}
              {p.substances && p.substances.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {p.substances.slice(0, 5).map((s, j) => (
                    <span
                      key={j}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        background: 'rgba(239,68,68,0.16)',
                        color: '#fca5a5',
                        fontSize: 11,
                        fontWeight: 700,
                        border: '1px solid rgba(239,68,68,0.3)',
                      }}
                    >
                      💉 {s}
                    </span>
                  ))}
                  {p.substances.length > 5 && (
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        background: '#27272a',
                        color: '#ffffff',
                        fontSize: 11,
                        border: '1px solid rgba(255,255,255,0.1)',
                      }}
                    >
                      +{p.substances.length - 5}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
