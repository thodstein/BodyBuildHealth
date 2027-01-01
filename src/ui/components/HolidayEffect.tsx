/**
 * HolidayEffect.tsx — лёгкий праздничный декор (точки, CSS-анимация, без canvas и ассетов).
 *
 * Показывается только в праздничные даты из `HOLIDAYS` (RU-названия): новогодний период
 * 31.12–07.01, 23.02, 08.03, 12.04, 01.05, 09.05. Набор частиц детерминированный
 * (`buildHolidayParticles`, без Math.random). Закрытие запоминается на сезон в
 * `he_holiday_effect_dismissed_v1` (ключ `праздник:сезонный_год`; для новогоднего периода
 * 31.12.2026 и 01–07.01.2027 — один сезон 2027). Декор не перехватывает клики
 * (pointer-events: none), кнопка закрытия — auto и ≥44px; при prefers-reduced-motion
 * частицы статичны и без анимации (data-reduced-motion + CSS-медиа).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { isIsoDate, localIsoDate } from '../../core/local-date';
import './HolidayEffect.css';

export const HOLIDAY_DISMISS_KEY = 'he_holiday_effect_dismissed_v1';

export interface HolidayDef {
  key: string;
  label: string;
  /** Начало периода MM-DD (включительно). */
  from: string;
  /** Конец периода MM-DD (включительно); from > to — период через Новый год. */
  to: string;
}

export const HOLIDAYS: readonly HolidayDef[] = [
  { key: 'new_year', label: 'Новогодние праздники', from: '12-31', to: '01-07' },
  { key: 'defender_day', label: 'День защитника Отечества', from: '02-23', to: '02-23' },
  { key: 'womens_day', label: 'Международный женский день', from: '03-08', to: '03-08' },
  { key: 'cosmonautics_day', label: 'День космонавтики', from: '04-12', to: '04-12' },
  { key: 'spring_labor_day', label: 'Праздник Весны и Труда', from: '05-01', to: '05-01' },
  { key: 'victory_day', label: 'День Победы', from: '05-09', to: '05-09' },
];

/** Праздник на дату ISO (YYYY-MM-DD) или null для обычного дня. */
export function holidayForDate(iso: string): HolidayDef | null {
  if (!isIsoDate(iso)) return null;
  const mmdd = iso.slice(5, 10);
  for (const holiday of HOLIDAYS) {
    if (holiday.from <= holiday.to) {
      if (mmdd >= holiday.from && mmdd <= holiday.to) return holiday;
    } else if (mmdd >= holiday.from || mmdd <= holiday.to) {
      return holiday;
    }
  }
  return null;
}

/** Сезонный ключ закрытия: `праздник:год`; для новогоднего периода декабрь относится к следующему году. */
export function holidaySeasonKey(holiday: HolidayDef, iso: string): string {
  const year = Number(iso.slice(0, 4));
  const isDecemberPart = holiday.from > holiday.to && iso.slice(5, 10) >= holiday.from;
  return `${holiday.key}:${isDecemberPart ? year + 1 : year}`;
}

export function loadDismissedHolidayKeys(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HOLIDAY_DISMISS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((k): k is string => typeof k === 'string' && k.length > 0).slice(-32);
  } catch {
    return [];
  }
}

export function dismissHolidayKey(key: string): void {
  if (!key) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const next = loadDismissedHolidayKeys().filter((k) => k !== key);
    next.push(key);
    localStorage.setItem(HOLIDAY_DISMISS_KEY, JSON.stringify(next.slice(-32)));
  } catch {
    /* приватный режим/квота: закрытие просто не запомнится */
  }
}

export interface HolidayParticle {
  leftPct: number;
  topPct: number;
  delayS: number;
  durationS: number;
  driftPx: number;
  sizePx: number;
  opacity: number;
}

export const HOLIDAY_PARTICLE_COUNT = 14;

/** Детерминированный набор частиц (без Math.random): одинаковый для одного праздника. */
export function buildHolidayParticles(holiday: HolidayDef, count = HOLIDAY_PARTICLE_COUNT): HolidayParticle[] {
  const seed = holiday.key.length;
  const total = Math.max(0, Math.min(24, Math.trunc(count)));
  const out: HolidayParticle[] = [];
  for (let i = 0; i < total; i += 1) {
    out.push({
      leftPct: (i * 37 + seed * 13 + 11) % 100,
      topPct: (i * 53 + seed * 7 + 9) % 92,
      delayS: ((i * 17 + seed) % 60) / 10,
      durationS: 6 + ((i + seed) % 5),
      driftPx: (i % 2 === 0 ? 1 : -1) * (14 + ((i * 11 + seed) % 30)),
      sizePx: 6 + ((i * 5 + seed) % 8),
      opacity: Math.round((0.25 + ((i * 7 + seed) % 35) / 100) * 100) / 100,
    });
  }
  return out;
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches === true
    );
  } catch {
    return false;
  }
}

export interface HolidayEffectProps {
  /** ISO-дата (для тестов/детерминизма); по умолчанию — локальное «сегодня». */
  today?: string;
  className?: string;
}

export const HolidayEffect: React.FC<HolidayEffectProps> = ({ today, className }) => {
  const iso = typeof today === 'string' && isIsoDate(today) ? today : localIsoDate();
  const holiday = useMemo(() => holidayForDate(iso), [iso]);
  const seasonKey = holiday ? holidaySeasonKey(holiday, iso) : '';

  const [dismissed, setDismissed] = useState<boolean>(() =>
    holiday ? loadDismissedHolidayKeys().includes(seasonKey) : false,
  );
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (!holiday) {
      setDismissed(false);
      return;
    }
    setDismissed(loadDismissedHolidayKeys().includes(seasonKey));
  }, [holiday, seasonKey]);

  useEffect(() => {
    setReduced(prefersReducedMotion());
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => setReduced(Boolean(mq.matches));
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }, []);

  if (!holiday || dismissed) return null;

  const particles = buildHolidayParticles(holiday);
  const handleDismiss = () => {
    dismissHolidayKey(seasonKey);
    setDismissed(true);
  };

  return (
    <div
      className={`holiday-root ${className || ''}`.trim()}
      data-holiday={holiday.key}
      data-holiday-season={seasonKey}
      data-reduced-motion={reduced ? 'true' : 'false'}
    >
      <div className="holiday-layer" aria-hidden="true">
        {particles.map((p, i) => (
          <span
            key={`${holiday.key}-${i}`}
            className="holiday-particle"
            style={
              {
                '--holiday-left': `${p.leftPct}%`,
                '--holiday-top': `${p.topPct}vh`,
                '--holiday-delay': `${p.delayS}s`,
                '--holiday-dur': `${p.durationS}s`,
                '--holiday-drift': `${p.driftPx}px`,
                '--holiday-size': `${p.sizePx}px`,
                '--holiday-opacity': String(p.opacity),
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="holiday-badge">
        <span className="holiday-badge-text">{holiday.label}</span>
        <button
          type="button"
          className="holiday-close"
          aria-label="Скрыть праздничное оформление"
          onClick={handleDismiss}
        >
          Скрыть
        </button>
      </div>
    </div>
  );
};

export default HolidayEffect;
