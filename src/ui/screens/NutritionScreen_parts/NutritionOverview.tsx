import React, { useMemo, useState, useEffect } from 'react';
import { derivePAL } from '../../../core/data-link';
import { calcNutrition } from '../../../engines/nutrition.engine';
import { MICRONUTRIENT_TARGETS } from '../../../core/constants';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { nutritionMultipliers } from '../../../engines/risk-engine-v7-core';
import type { UserProfile } from '../../../core/types';
import { ModernHero, modernCardBg } from './nutrition-modern-kit';
import { computeEA } from './IndividualPlan/planner-ea.engine';
import { copyOrShareText } from '../../../core/apk-share';
import { isDesktopApp, isNativeApp } from '../../../core/app-platform';
import { loadQuietHoursPrefs } from '../../../core/quiet-hours';
import { loadReminderPrefs, saveReminderPrefsChecked, syncWaterReminderAlarms } from '../../../core/reminders';
import { toastStore } from '../../../core/toast';
import {
  WATER_REMINDER_MAX_HOURS,
  WATER_REMINDER_MIN_HOURS,
  computeWaterStreak,
  nextWaterReminder,
  readWaterLogDays,
  type WaterReminderSettings,
  type WaterReminderSlot,
} from '../../../engines/water-intake.engine';

const WATER_LOG_KEY = 'he_water_log';

function readTodayWaterMl(todayIso: string): number {
  try {
    const raw = JSON.parse(localStorage.getItem(WATER_LOG_KEY) || '[]');
    if (!Array.isArray(raw)) return 0;
    const row = raw.find((r: any) => r?.date === todayIso);
    return Math.max(0, Math.round(Number(row?.amountMl) || 0));
  } catch {
    return 0;
  }
}

function writeTodayWaterMl(todayIso: string, nextMl: number): void {
  try {
    const raw = JSON.parse(localStorage.getItem(WATER_LOG_KEY) || '[]');
    const log = Array.isArray(raw) ? raw : [];
    const clamped = Math.max(0, Math.min(10000, Math.round(nextMl)));
    const next = log.some((r: any) => r?.date === todayIso)
      ? log.map((r: any) => (r?.date === todayIso ? { ...r, amountMl: clamped } : r))
      : [...log, { date: todayIso, amountMl: clamped }];
    localStorage.setItem(WATER_LOG_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('he-water-updated'));
  } catch {}
}

const waterControlBtnStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  padding: '0 10px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-secondary)',
  color: 'var(--text)',
  fontSize: 14,
  fontWeight: 700,
  cursor: 'pointer',
};

const waterSwitchBtnStyle: React.CSSProperties = {
  minWidth: 56,
  minHeight: 44,
  padding: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
  flexShrink: 0,
};

function shiftWaterClock(time: string, deltaMin: number): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  const base = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  const next = Math.max(0, Math.min(1439, base + deltaMin));
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

function nextWaterText(slot: WaterReminderSlot | null, todayIso: string): string | null {
  if (!slot) return null;
  const day = slot.date === todayIso ? 'сегодня' : slot.date === shiftIsoDate(todayIso, 1) ? 'завтра' : slot.date;
  return `Следующее напоминание: ${day} ${slot.time}`;
}

const NUTRITION_FACTOR_LABELS: Record<string, { label: string; desc: string; good: boolean }> = {
  renal_protein: {
    label: '🫘 Белок → Почки',
    desc: 'Слишком высокий белок повышает нагрузку в модели почек (эвристика)',
    good: false,
  },
  cardio_fiber: {
    label: '❤️ Клетчатка → Сердце',
    desc: 'Низкая клетчатка ухудшает липидный профиль (множитель индекса модели)',
    good: false,
  },
  cardio_omega3: {
    label: '🐟 Омега-3 → Сердце',
    desc: 'Достаточный EPA/DHA снижает воспаление и триглицериды',
    good: true,
  },
  neuro_omega3: {
    label: '🧠 Омега-3 → Нервная система',
    desc: 'DHA поддерживает нейромембраны и восстановление',
    good: true,
  },
  cardio_sodium: {
    label: '🧂 Натрий → Давление',
    desc: 'Избыточный натрий повышает нагрузку на давление',
    good: false,
  },
  cardio_potassium: {
    label: '🥔 Калий → Давление',
    desc: 'Достаточный калий смягчает натрий-зависимую нагрузку (множитель индекса модели)',
    good: true,
  },
};

export const NutritionOverview: React.FC<{
  profile: UserProfile | null;
  avgDailyKcal: number;
  avgDailyProtein: number;
  avgDailyFat: number;
  avgDailyCarbs: number;
  microsIntake?: Record<string, number>;
  todayKcal?: number;
  todayProtein?: number;
  todayFat?: number;
  todayCarbs?: number;
  targets?: { kcal: number; protein: number; fats: number; carbs: number };
}> = ({
  profile,
  avgDailyKcal,
  avgDailyProtein,
  avgDailyFat,
  avgDailyCarbs,
  microsIntake = {},
  todayKcal,
  todayProtein,
  todayFat,
  todayCarbs,
  targets: linkedTargets,
}) => {
  const s: any = profile?.settings;
  const p = s?.personal || {};
  const tr = s?.training || {};
  const nut = s?.nutrition || {};
  const pal = profile
    ? derivePAL(tr.daysPerWeek ?? s?.workoutsPerWeek, tr.minutesPerSession ?? s?.avgWorkoutMinutes)
    : 1.55;
  const effectiveGoal = tr.primaryGoal ?? s?.primaryGoal ?? s?.goal ?? 'health';

  const todayIso = localIsoDate();
  const [waterMl, setWaterMl] = useState<number>(() => readTodayWaterMl(todayIso));
  const [tplCopiedMsg, setTplCopiedMsg] = useState<string | null>(null);
  const [waterReminder, setWaterReminderState] = useState<WaterReminderSettings>(() => loadReminderPrefs().water);
  const [waterReminderMsg, setWaterReminderMsg] = useState<string | null>(null);
  const [waterReminderTick, setWaterReminderTick] = useState(0);

  useEffect(() => {
    const syncWater = () => setWaterMl(readTodayWaterMl(localIsoDate()));
    window.addEventListener('he-water-updated', syncWater);
    window.addEventListener('storage', syncWater);
    return () => {
      window.removeEventListener('he-water-updated', syncWater);
      window.removeEventListener('storage', syncWater);
    };
  }, []);

  const notificationsEnabled = profile?.settings?.system?.notificationsEnabled === true;

  useEffect(() => {
    const reloadWaterReminder = () => setWaterReminderState(loadReminderPrefs().water);
    window.addEventListener('storage', reloadWaterReminder);
    window.addEventListener('focus', reloadWaterReminder);
    return () => {
      window.removeEventListener('storage', reloadWaterReminder);
      window.removeEventListener('focus', reloadWaterReminder);
    };
  }, []);

  // Системные водяные будильники пересобираем при входе на экран (APK/desktop):
  // на web/TG syncWaterReminderAlarms — no-op.
  useEffect(() => {
    if (!notificationsEnabled) return;
    const prefs = loadReminderPrefs();
    if (!prefs.water.enabled) return;
    void syncWaterReminderAlarms(prefs, loadQuietHoursPrefs());
  }, [notificationsEnabled]);

  // Ближайшее срабатывание — одноразовый таймер (не setInterval): после
  // срабатывания перевзводится на следующий слот. В APK/desktop уведомления
  // ставит нативный канал, поэтому in-app таймер только для web/TG.
  useEffect(() => {
    if (!waterReminder.enabled) return;
    if (isNativeApp() || isDesktopApp()) return;
    const now = new Date();
    const next = nextWaterReminder(waterReminder, now);
    if (!next) return;
    const delay = next.at.getTime() - now.getTime();
    if (!Number.isFinite(delay) || delay <= 0 || delay > 24 * 60 * 60 * 1000) return;
    const timer = window.setTimeout(() => {
      toastStore.info('Пора выпить воды — отметьте в дневнике питания');
      setWaterReminderTick((v) => v + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [waterReminder, waterReminderTick]);

  const addWater = (deltaMl: number) => {
    const today = localIsoDate();
    const next = Math.max(0, waterMl + deltaMl);
    setWaterMl(next);
    writeTodayWaterMl(today, next);
  };

  const nutritionTargets = useMemo(() => {
    if (!profile) return null;
    return calcNutrition({
      weightKg: Number(p.weight ?? s?.weight) || 80,
      heightCm: Number(p.height ?? s?.height) || 180,
      age: Number(p.age ?? s?.age) || 30,
      sex: p.sex ?? s?.sex ?? 'male',
      pal,
      goal: effectiveGoal,
      bodyFatPercent: p.bodyFat ?? s?.bodyFat,
    });
  }, [profile, pal, effectiveGoal, p.weight, p.height, p.age, p.sex, p.bodyFat, s]);

  const effectiveTargets = linkedTargets || nutritionTargets;

  const v7Factors = useMemo(() => {
    if (!profile) return {};
    return nutritionMultipliers({
      proteinGPerKg: nut.proteinTargetPerKg ?? s?.proteinPerKg ?? 1.8,
      fiberG: nut.fiberTargetG ?? s?.fiberG ?? 25,
      omega3G: nut.omega3G ?? s?.omega3G ?? 1.5,
      sodiumG: nut.sodiumG ?? s?.sodiumG ?? 3.5,
      potassiumG: nut.potassiumG ?? s?.potassiumG ?? 3.0,
    });
  }, [profile, nut, s]);

  const goalInfo = effectiveGoal
    ? (
        {
          bulk: 'Масса',
          cut: 'Сушка',
          maintenance: 'Поддержание',
          strength: 'Сила',
          hypertrophy: 'Гипертрофия',
          recomposition: 'Рекомпозиция',
          health: 'Здоровье',
          rehab: 'Реабилитация',
          fitness: 'Фитнес',
          endurance: 'Выносливость',
        } as Record<string, string>
      )[effectiveGoal as string] || effectiveGoal
    : '';

  const waterTargetMl = Math.round((nutritionTargets?.water ?? 2.5) * 1000);
  const waterPct = waterTargetMl > 0 ? Math.min(150, Math.round((waterMl / waterTargetMl) * 100)) : 0;
  const waterStreak = useMemo(
    () => computeWaterStreak(readWaterLogDays(), waterTargetMl, { today: todayIso }),
    // waterMl в зависимостях: событие he-water-updated меняет state и пересчитывает серию.
    [waterMl, waterTargetMl, todayIso],
  );
  const waterNextText = waterReminder.enabled
    ? nextWaterText(nextWaterReminder(waterReminder, new Date()), todayIso)
    : null;

  const updateWaterReminder = (patch: Partial<WaterReminderSettings>) => {
    const current = loadReminderPrefs();
    const next = { ...current, water: { ...current.water, ...patch } };
    if (!saveReminderPrefsChecked(next)) {
      setWaterReminderMsg('Не удалось сохранить настройку напоминания — изменения не сохранены');
      return;
    }
    setWaterReminderState(next.water);
    setWaterReminderMsg(null);
    if (notificationsEnabled) void syncWaterReminderAlarms(next, loadQuietHoursPrefs());
  };

  const eaStatus = useMemo(() => {
    const kcalForEa = avgDailyKcal > 0 ? avgDailyKcal : todayKcal || 0;
    if (!profile || kcalForEa <= 0) return null;
    const weightKg = Number(p.weight ?? s?.weight) || 80;
    const rawBf = Number(p.bodyFat ?? s?.bodyFat);
    const hasBf = Number.isFinite(rawBf) && rawBf > 3 && rawBf < 60;
    const sex = (p.sex ?? s?.sex) === 'female' ? 'female' : 'male';
    const trainMinWeek =
      (Number(tr.daysPerWeek ?? s?.workoutsPerWeek) || 0) *
      (Number(tr.minutesPerSession ?? s?.avgWorkoutMinutes) || 60);
    return computeEA({
      intakeKcal: kcalForEa,
      weightKg,
      lbmKg: hasBf ? weightKg * (1 - rawBf / 100) : 0,
      bodyFatPct: hasBf ? rawBf : undefined,
      bodyFatEstimated: !hasBf,
      isTrainingDay: trainMinWeek > 0,
      trainDurationMin: Math.round(trainMinWeek / 7),
      trainIntensity: 'medium',
      sex,
    });
  }, [profile, avgDailyKcal, todayKcal, p.weight, p.bodyFat, p.sex, s, tr.daysPerWeek, tr.minutesPerSession]);

  return (
    <div className="nutrition-overview">
      <ModernHero icon="📊" title="Обзор" subtitle="Сводка питания — сегодня, средние КБЖУ, вода и цели." />

      {/* Live Today + Quick Water Card */}
      <div className="card" style={{ ...modernCardBg, marginBottom: 12, padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 14 }}>⚡ Сегодня</h3>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>{todayIso}</span>
        </div>
        {typeof todayKcal === 'number' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 10 }}>
            {[
              { l: 'Ккал', v: Math.round(todayKcal), t: effectiveTargets?.kcal ?? 0, c: '#22c55e' },
              { l: 'Белки', v: Math.round(todayProtein || 0), t: effectiveTargets?.protein ?? 0, c: '#3b82f6' },
              { l: 'Жиры', v: Math.round(todayFat || 0), t: effectiveTargets?.fats ?? 0, c: '#f97316' },
              { l: 'Угл.', v: Math.round(todayCarbs || 0), t: effectiveTargets?.carbs ?? 0, c: '#a855f7' },
            ].map((it) => (
              <div
                key={it.l}
                style={{
                  background: 'var(--surface-1, #12161d)',
                  borderRadius: 10,
                  padding: '8px 6px',
                  textAlign: 'center',
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>{it.l}</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: it.c }}>{it.v}</div>
                {it.t > 0 && <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>/ {Math.round(it.t)}</div>}
              </div>
            ))}
          </div>
        )}
        <div
          style={{
            background: 'rgba(59,130,246,0.08)',
            border: '1px solid rgba(59,130,246,0.18)',
            borderRadius: 12,
            padding: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd' }}>
              💧 Вода сегодня: {waterMl} / {waterTargetMl} мл ({waterPct}%)
            </span>
            <span
              data-water-streak
              title={`Лучшая серия: ${waterStreak.best} дн.`}
              aria-label={`Серия дней достижения цели воды: ${waterStreak.current}, лучшая: ${waterStreak.best}`}
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                border: '1px solid var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text)',
                fontSize: 11,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              Серия: {waterStreak.current} дн.
            </span>
          </div>
          <div
            style={{
              background: 'rgba(255,255,255,0.08)',
              borderRadius: 4,
              height: 6,
              marginBottom: 8,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.min(100, waterPct)}%`,
                height: '100%',
                background: '#3b82f6',
                borderRadius: 4,
                transition: 'width 0.25s',
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => addWater(250)}
              aria-label="Добавить 250 мл воды"
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(59,130,246,0.28)',
                background: 'rgba(59,130,246,0.14)',
                color: '#93c5fd',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              +250 мл
            </button>
            <button
              type="button"
              onClick={() => addWater(500)}
              aria-label="Добавить 500 мл воды"
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(0,230,138,0.28)',
                background: 'rgba(0,230,138,0.12)',
                color: '#00e68a',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              +500 мл
            </button>
            {waterMl > 0 && (
              <button
                type="button"
                onClick={() => addWater(-250)}
                aria-label="Убавить 250 мл воды"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.75)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                −250
              </button>
            )}
          </div>
          <div
            data-water-reminder
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Напоминание пить воду</div>
                <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                  Каждые {waterReminder.everyHours} ч · окно {waterReminder.windowStart}–{waterReminder.windowEnd}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={waterReminder.enabled}
                aria-label="Напоминание пить воду"
                onClick={() => updateWaterReminder({ enabled: !waterReminder.enabled })}
                style={waterSwitchBtnStyle}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 48,
                    height: 28,
                    borderRadius: 999,
                    background: waterReminder.enabled ? 'var(--accent)' : 'var(--border)',
                    position: 'relative',
                    display: 'inline-block',
                    transition: 'background 0.18s',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      left: waterReminder.enabled ? 23 : 3,
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: 'var(--text)',
                      transition: 'left 0.18s',
                    }}
                  />
                </span>
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Интервал</span>
              <button
                type="button"
                aria-label="Меньше часов между напоминаниями о воде"
                disabled={waterReminder.everyHours <= WATER_REMINDER_MIN_HOURS}
                onClick={() =>
                  updateWaterReminder({
                    everyHours: Math.max(WATER_REMINDER_MIN_HOURS, waterReminder.everyHours - 1),
                  })
                }
                style={waterControlBtnStyle}
              >
                −
              </button>
              <span
                aria-live="polite"
                style={{ minWidth: 56, textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text)' }}
              >
                {waterReminder.everyHours} ч
              </span>
              <button
                type="button"
                aria-label="Больше часов между напоминаниями о воде"
                disabled={waterReminder.everyHours >= WATER_REMINDER_MAX_HOURS}
                onClick={() =>
                  updateWaterReminder({
                    everyHours: Math.min(WATER_REMINDER_MAX_HOURS, waterReminder.everyHours + 1),
                  })
                }
                style={waterControlBtnStyle}
              >
                +
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Окно</span>
              <button
                type="button"
                aria-label="Начало окна напоминаний раньше"
                disabled={waterReminder.windowStart === '00:00'}
                onClick={() => updateWaterReminder({ windowStart: shiftWaterClock(waterReminder.windowStart, -60) })}
                style={waterControlBtnStyle}
              >
                −
              </button>
              <span style={{ minWidth: 44, textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                {waterReminder.windowStart}
              </span>
              <button
                type="button"
                aria-label="Начало окна напоминаний позже"
                disabled={waterReminder.windowStart === '23:59'}
                onClick={() => updateWaterReminder({ windowStart: shiftWaterClock(waterReminder.windowStart, 60) })}
                style={waterControlBtnStyle}
              >
                +
              </button>
              <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>—</span>
              <button
                type="button"
                aria-label="Конец окна напоминаний раньше"
                disabled={waterReminder.windowEnd === '00:00'}
                onClick={() => updateWaterReminder({ windowEnd: shiftWaterClock(waterReminder.windowEnd, -60) })}
                style={waterControlBtnStyle}
              >
                −
              </button>
              <span style={{ minWidth: 44, textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                {waterReminder.windowEnd}
              </span>
              <button
                type="button"
                aria-label="Конец окна напоминаний позже"
                disabled={waterReminder.windowEnd === '23:59'}
                onClick={() => updateWaterReminder({ windowEnd: shiftWaterClock(waterReminder.windowEnd, 60) })}
                style={waterControlBtnStyle}
              >
                +
              </button>
            </div>
            {waterNextText && (
              <div data-water-next style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                {waterNextText}
              </div>
            )}
            {waterReminderMsg && (
              <div role="status" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                {waterReminderMsg}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live IOC REDs 2023 Energy Availability Monitor */}
      {eaStatus && eaStatus.status !== 'unknown' && (
        <div
          className="card"
          data-ea-status={eaStatus.status}
          style={{
            ...modernCardBg,
            marginBottom: 12,
            padding: 12,
            borderColor:
              eaStatus.status === 'severe' || eaStatus.status === 'risk'
                ? 'rgba(239,68,68,0.35)'
                : eaStatus.status === 'reduced'
                  ? 'rgba(245,158,11,0.3)'
                  : 'rgba(0,230,138,0.22)',
          }}
        >
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
          >
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>🛡️ Энергодоступность (IOC REDs 2023)</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginTop: 2 }}>
                EA: <b>{eaStatus.ea} ккал/кг FFM</b> · FFM {eaStatus.ffm} кг · Ср. нагрузка ~{eaStatus.eee} ккал/д
              </div>
            </div>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 700,
                background:
                  eaStatus.status === 'severe' || eaStatus.status === 'risk'
                    ? 'rgba(239,68,68,0.16)'
                    : eaStatus.status === 'reduced'
                      ? 'rgba(245,158,11,0.16)'
                      : 'rgba(0,230,138,0.14)',
                color:
                  eaStatus.status === 'severe' || eaStatus.status === 'risk'
                    ? '#f87171'
                    : eaStatus.status === 'reduced'
                      ? '#fbbf24'
                      : '#00e68a',
              }}
            >
              {eaStatus.zoneLabel}
            </span>
          </div>
          {eaStatus.note && (
            <div
              style={{
                fontSize: 10,
                color: 'rgba(255,255,255,0.78)',
                lineHeight: 1.45,
                marginTop: 6,
                whiteSpace: 'pre-line',
              }}
            >
              {eaStatus.note}
            </div>
          )}
        </div>
      )}

      {/* Main Macros Card */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>📊 Среднее КБЖУ — {goalInfo}</h3>
          <span
            style={{
              fontSize: 11,
              padding: '3px 8px',
              borderRadius: 6,
              background: 'rgba(0,230,138,0.1)',
              color: '#00e68a',
              fontWeight: 600,
            }}
          >
            PAL: {pal.toFixed(2)}
          </span>
        </div>

        {nutritionTargets && (
          <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 10 }}>
            BMR: {nutritionTargets.bmr} ккал | TDEE: {nutritionTargets.tdee} ккал
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          {[
            {
              label: 'Калории',
              val: avgDailyKcal,
              target: effectiveTargets?.kcal ?? 0,
              unit: 'ккал',
              color: '#22c55e',
            },
            {
              label: 'Белки',
              val: avgDailyProtein,
              target: effectiveTargets?.protein ?? 0,
              unit: 'г',
              color: '#3b82f6',
            },
            { label: 'Жиры', val: avgDailyFat, target: effectiveTargets?.fats ?? 0, unit: 'г', color: '#f97316' },
            {
              label: 'Углеводы',
              val: avgDailyCarbs,
              target: effectiveTargets?.carbs ?? 0,
              unit: 'г',
              color: '#a855f7',
            },
          ].map((m) => {
            const pct = m.target > 0 ? Math.min(200, Math.round((m.val / m.target) * 100)) : 0;
            const status = pct < 80 ? '⬇️' : pct > 110 ? '⬆️' : '✅';
            return (
              <div
                key={m.label}
                style={{
                  background: 'var(--surface-1, #12161d)',
                  padding: 12,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{m.label}</span>
                  <span style={{ fontSize: 11 }}>{status}</span>
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, color: m.color }}>
                  {Math.round(m.val)}{' '}
                  <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-dim)' }}>
                    / {Math.round(m.target)} {m.unit}
                  </span>
                </div>
                <div
                  style={{
                    background: 'rgba(255,255,255,0.1)',
                    borderRadius: 3,
                    height: 4,
                    marginTop: 4,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: m.color, borderRadius: 3 }}
                  />
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>{pct}% от цели</div>
              </div>
            );
          })}
        </div>

        {nutritionTargets && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, fontSize: 11 }}>
            <div style={{ background: 'rgba(59,130,246,0.08)', padding: 6, borderRadius: 6, textAlign: 'center' }}>
              <div style={{ color: 'var(--text-dim)' }}>Вода</div>
              <div style={{ fontWeight: 700 }}>{nutritionTargets.water} л/д</div>
            </div>
            <div style={{ background: 'rgba(34,197,94,0.08)', padding: 6, borderRadius: 6, textAlign: 'center' }}>
              <div style={{ color: 'var(--text-dim)' }}>Клетчатка</div>
              <div style={{ fontWeight: 700 }}>{nutritionTargets.fiber} г/д</div>
            </div>
            <div style={{ background: 'rgba(249,115,22,0.08)', padding: 6, borderRadius: 6, textAlign: 'center' }}>
              <div style={{ color: 'var(--text-dim)' }}>Mg/Zn/D3/C</div>
              <div style={{ fontWeight: 600, fontSize: 10 }}>
                {nutritionTargets.micros?.Mg ?? 0}/{nutritionTargets.micros?.Zn ?? 0}/
                {nutritionTargets.micros?.VitD ?? 0}/{nutritionTargets.micros?.VitC ?? 0}
              </div>
            </div>
          </div>
        )}

        {/* Macro targets vs actual (enhanced display) */}
        {effectiveTargets && avgDailyKcal > 0 && (
          <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>🎯 Цели vs Факт</div>
            {[
              { l: 'Ккал', a: avgDailyKcal, t: effectiveTargets.kcal, u: 'ккал', c: '#22c55e' },
              { l: 'Белки', a: avgDailyProtein, t: effectiveTargets.protein, u: 'г', c: '#3b82f6' },
              { l: 'Жиры', a: avgDailyFat, t: effectiveTargets.fats, u: 'г', c: '#f97316' },
              { l: 'Углев.', a: avgDailyCarbs, t: effectiveTargets.carbs, u: 'г', c: '#a855f7' },
            ].map((m) => {
              const pct = m.t > 0 ? Math.min(150, Math.round((m.a / m.t) * 100)) : 0;
              const color = pct >= 85 && pct <= 115 ? '#22c55e' : pct < 85 ? '#ff9100' : '#ef4444';
              return (
                <div key={m.l} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, fontSize: 10 }}>
                  <span style={{ minWidth: 55, color: 'var(--text-dim)' }}>{m.l}</span>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(255,255,255,0.05)',
                      borderRadius: 3,
                      height: 6,
                      overflow: 'hidden',
                      position: 'relative',
                    }}
                  >
                    <div
                      style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: m.c, borderRadius: 3 }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: '85%',
                        top: 0,
                        bottom: 0,
                        width: 1,
                        background: 'rgba(255,255,255,0.3)',
                      }}
                    />
                  </div>
                  <span style={{ color, fontWeight: 600, minWidth: 40, textAlign: 'right' }}>
                    {Math.round(m.a)}/{Math.round(m.t)}
                    {m.u}
                  </span>
                  <span style={{ color, fontSize: 10, minWidth: 28, textAlign: 'right' }}>{pct}%</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Micronutrient intake vs targets */}
        {Object.keys(microsIntake).length > 0 && (
          <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>🧪 Микронутриенты (дневная норма)</div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: 4,
                maxHeight: '220px',
                overflowY: 'auto',
              }}
            >
              {Object.entries(MICRONUTRIENT_TARGETS).map(([key, target]) => {
                const microMap: Record<string, string> = {
                  Mg: 'Mg',
                  Zn: 'Zn',
                  VitD: 'VitD',
                  VitC: 'VitC',
                  VitB12: 'VitB12',
                  Omega3_EPA_DHA: 'Omega3',
                  Potassium: 'K',
                  Sodium: 'Na',
                  Iron: 'Fe',
                };
                const tag = microMap[key] || key;
                const intake = microsIntake[tag] || 0;
                const pct = target.amount > 0 ? Math.min(200, Math.round((intake / target.amount) * 100)) : 0;
                const color =
                  key === 'Sodium'
                    ? pct > 100
                      ? '#ef4444'
                      : pct > 80
                        ? '#ff9100'
                        : '#22c55e'
                    : pct < 50
                      ? '#ef4444'
                      : pct < 80
                        ? '#ff9100'
                        : '#22c55e';
                return (
                  <div
                    key={key}
                    style={{ background: 'var(--bg-secondary)', padding: '5px 6px', borderRadius: 4, fontSize: 10 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 600 }}>{key === 'Omega3_EPA_DHA' ? 'O3' : key}</span>
                      <span style={{ color }}>{pct}%</span>
                    </div>
                    <div
                      style={{
                        background: 'rgba(255,255,255,0.08)',
                        borderRadius: 2,
                        height: 3,
                        marginTop: 2,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: color, borderRadius: 2 }}
                      />
                    </div>
                    <div style={{ color: 'var(--text-dim)', marginTop: 1 }}>
                      {Math.round(intake * 10) / 10}/{target.amount}
                      {target.unit}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* V7 Nutrition Risk Factors */}
      <div className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: '0 0 8px 0' }}>🔬 Влияние питания на индекс V7 (эвристика)</h3>
        <p style={{ fontSize: 11, color: 'var(--text-dim)', margin: '0 0 10px 0' }}>
          Множитель питания в механистической модели V7 (усл. ед. индекса, не вероятность и не диагноз). Коэффициент
          выше 1.0 повышает индекс модели, ниже 1.0 — снижает.
        </p>
        <div style={{ display: 'grid', gap: 6 }}>
          {Object.entries(v7Factors).map(([key, factor]) => {
            const info = NUTRITION_FACTOR_LABELS[key];
            if (!info) return null;
            const pct = Math.round((factor as number) * 100);
            const barColor = (factor as number) < 1 ? '#22c55e' : (factor as number) > 1 ? '#ef4444' : '#6b7280';
            const isGood = info.good;
            const isFactorGood = (factor as number) <= 1.0;
            const statusIcon = isGood ? (isFactorGood ? '✅' : '⚠️') : isFactorGood ? '✅' : '';
            return (
              <div key={key} style={{ background: 'var(--bg-secondary)', padding: 8, borderRadius: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>{statusIcon}</span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{info.label}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>{info.desc}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div
                      style={{
                        width: 60,
                        background: 'rgba(255,255,255,0.1)',
                        borderRadius: 3,
                        height: 6,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(10, Math.abs(pct - 70) * 3 + 10))}%`,
                          height: '100%',
                          background: barColor,
                          borderRadius: 3,
                        }}
                      />
                    </div>
                    <span style={{ fontWeight: 700, fontSize: 13, color: barColor, minWidth: 36, textAlign: 'right' }}>
                      ×{(factor as number).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Current nutrition parameters from profile */}
        <div style={{ marginTop: 10, background: 'var(--bg-secondary)', padding: 8, borderRadius: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>
            Текущие параметры питания (Профиль → V7 Параметры):
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4, fontSize: 11 }}>
            {[
              { label: 'Белок', val: nut.proteinTargetPerKg ?? s?.proteinPerKg ?? 1.8, unit: 'г/кг' },
              { label: 'Клетчатка', val: nut.fiberTargetG ?? s?.fiberG ?? 25, unit: 'г' },
              { label: 'Омега-3', val: nut.omega3G ?? s?.omega3G ?? 1.5, unit: 'г' },
              { label: 'Натрий', val: nut.sodiumG ?? s?.sodiumG ?? 3.5, unit: 'г' },
              { label: 'Калий', val: nut.potassiumG ?? s?.potassiumG ?? 3.0, unit: 'г' },
              { label: 'Вода', val: nut.dailyWaterLiters ?? s?.dailyWaterLiters ?? 2.5, unit: 'л' },
            ].map((p) => (
              <div key={p.label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-dim)' }}>{p.label}:</span>
                <span style={{ fontWeight: 600 }}>
                  {p.val} {p.unit}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Meal Templates per Goal */}
      <div className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: '0 0 8px 0' }}>&#x1F37D;&#xFE0F; Шаблоны приёмов пищи</h3>
        <p style={{ fontSize: 11, color: 'var(--text-dim)', margin: '0 0 10px 0' }}>
          Рекомендуемые шаблоны приёмов пищи на основе вашей цели ({goalInfo || 'не указана'})
        </p>
        {(() => {
          const goal = effectiveGoal || 'health';
          const mealTemplates: Record<
            string,
            { name: string; meals: { time: string; name: string; kcal: number; protein: number; desc: string }[] }
          > = {
            bulk: {
              name: 'Набор массы',
              meals: [
                {
                  time: '07:00',
                  name: 'Завтрак',
                  kcal: 700,
                  protein: 40,
                  desc: 'Овсянка + яйца + банан + арахисовая паста',
                },
                { time: '10:00', name: 'Перекус', kcal: 350, protein: 25, desc: 'Протеиновый коктейль + орехи' },
                {
                  time: '13:00',
                  name: 'Обед',
                  kcal: 800,
                  protein: 50,
                  desc: 'Рис/гречка + курица/говядина + овощи + масло',
                },
                { time: '16:00', name: 'Перекус', kcal: 300, protein: 20, desc: 'Творог + фрукты' },
                { time: '19:00', name: 'Ужин', kcal: 700, protein: 45, desc: 'Паста/картофель + рыба/мясо + салат' },
                { time: '21:30', name: 'Перед сном', kcal: 250, protein: 30, desc: 'Казеин + орехи' },
              ],
            },
            cut: {
              name: 'Сушка',
              meals: [
                { time: '07:30', name: 'Завтрак', kcal: 400, protein: 35, desc: 'Яйца + овощи + авокадо' },
                { time: '11:00', name: 'Перекус', kcal: 200, protein: 25, desc: 'Протеин + ягоды' },
                { time: '13:30', name: 'Обед', kcal: 500, protein: 45, desc: 'Куриная грудка + салат + мин. углеводы' },
                { time: '17:00', name: 'Перекус', kcal: 150, protein: 20, desc: 'Творог 0%' },
                { time: '19:30', name: 'Ужин', kcal: 450, protein: 40, desc: 'Рыба + овощи + оливковое масло' },
              ],
            },
            maintenance: {
              name: 'Поддержание',
              meals: [
                { time: '08:00', name: 'Завтрак', kcal: 500, protein: 30, desc: 'Овсянка + яйца + фрукты' },
                { time: '12:00', name: 'Обед', kcal: 650, protein: 45, desc: 'Курица/рыба + крупы + овощи' },
                { time: '16:00', name: 'Перекус', kcal: 250, protein: 20, desc: 'Творог + орехи' },
                { time: '19:30', name: 'Ужин', kcal: 600, protein: 35, desc: 'Мясо/рыба + салат + гарнир' },
              ],
            },
            strength: {
              name: 'Сила',
              meals: [
                { time: '07:00', name: 'Завтрак', kcal: 600, protein: 35, desc: 'Овсянка + яйца + банан' },
                { time: '10:30', name: 'Предтренировочный', kcal: 300, protein: 15, desc: 'Рис + кофеин' },
                { time: '13:00', name: 'После тренировки', kcal: 500, protein: 40, desc: 'Протеин + быстрые углеводы' },
                { time: '15:30', name: 'Обед', kcal: 700, protein: 50, desc: 'Говядина + рис + овощи' },
                { time: '19:30', name: 'Ужин', kcal: 600, protein: 35, desc: 'Рыба + картофель + салат' },
                { time: '22:00', name: 'Перед сном', kcal: 200, protein: 25, desc: 'Казеин + арахисовая паста' },
              ],
            },
            health: {
              name: 'Здоровье',
              meals: [
                { time: '08:00', name: 'Завтрак', kcal: 400, protein: 25, desc: 'Овсянка + ягоды + орехи' },
                { time: '12:30', name: 'Обед', kcal: 550, protein: 35, desc: 'Рыба/курица + овощи + крупы' },
                { time: '16:00', name: 'Перекус', kcal: 200, protein: 15, desc: 'Фрукты + йогурт' },
                { time: '19:00', name: 'Ужин', kcal: 450, protein: 30, desc: 'Салат + белок + оливковое масло' },
              ],
            },
          };
          const template = mealTemplates[goal] || mealTemplates.health;
          const baseKcal = template.meals.reduce((s: number, m: any) => s + m.kcal, 0);
          const baseProt = template.meals.reduce((s: number, m: any) => s + m.protein, 0);
          const scaleKcal = effectiveTargets?.kcal && baseKcal > 0 ? effectiveTargets.kcal / baseKcal : 1;
          const scaleProt = effectiveTargets?.protein && baseProt > 0 ? effectiveTargets.protein / baseProt : 1;
          const scaledMeals = template.meals.map((m: any) => ({
            ...m,
            kcal: Math.round(m.kcal * scaleKcal),
            protein: Math.round(m.protein * scaleProt),
          }));
          if (scaledMeals.length > 0 && effectiveTargets?.kcal) {
            const diffKcal =
              Math.round(effectiveTargets.kcal) - scaledMeals.reduce((s: number, m: any) => s + m.kcal, 0);
            const diffProt = effectiveTargets.protein
              ? Math.round(effectiveTargets.protein) - scaledMeals.reduce((s: number, m: any) => s + m.protein, 0)
              : 0;
            let maxIdx = 0;
            for (let idx = 1; idx < scaledMeals.length; idx++) {
              if (scaledMeals[idx].kcal > scaledMeals[maxIdx].kcal) maxIdx = idx;
            }
            scaledMeals[maxIdx] = {
              ...scaledMeals[maxIdx],
              kcal: Math.max(0, scaledMeals[maxIdx].kcal + diffKcal),
              protein: Math.max(0, scaledMeals[maxIdx].protein + diffProt),
            };
          }
          const totalKcal = scaledMeals.reduce((s: number, m: any) => s + m.kcal, 0);
          const totalProt = scaledMeals.reduce((s: number, m: any) => s + m.protein, 0);
          const handleCopyTemplate = async () => {
            const lines = [
              `Шаблон дня (${template.name}): ${totalKcal} ккал | ${totalProt}г белка`,
              ...scaledMeals.map((m: any) => `${m.time} ${m.name} — ${m.kcal} ккал, Б ${m.protein}г (${m.desc})`),
            ];
            const out = await copyOrShareText(lines.join('\n'), `Шаблон питания: ${template.name}`);
            setTplCopiedMsg(
              out === 'copied'
                ? '📋 Шаблон скопирован'
                : out === 'shared'
                  ? '📤 Шаблон отправлен'
                  : '⚠️ Не удалось скопировать',
            );
            window.setTimeout(() => setTplCopiedMsg(null), 2500);
          };
          return (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                  padding: '6px 10px',
                  background: 'rgba(0,230,138,0.06)',
                  borderRadius: 8,
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>{template.name}</span>
                <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                  {totalKcal} ккал | {totalProt}г белка | {scaledMeals.length} приёмов
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {scaledMeals.map((m: any, i: number) => (
                  <div
                    key={i}
                    style={{
                      background: 'var(--bg-secondary)',
                      padding: '8px 10px',
                      borderRadius: 8,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: 10,
                            color: 'var(--text-dim)',
                            background: 'rgba(0,230,138,0.1)',
                            padding: '2px 6px',
                            borderRadius: 4,
                            fontWeight: 600,
                          }}
                        >
                          {m.time}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 600 }}>{m.name}</span>
                        {m.protein >= 28 && (
                          <span style={{ fontSize: 10, color: '#00e68a', fontWeight: 700 }}>🧬 mTOR ✓</span>
                        )}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>{m.desc}</div>
                    </div>
                    <div style={{ textAlign: 'right', minWidth: 80 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#22c55e' }}>{m.kcal} ккал</div>
                      <div style={{ fontSize: 10, color: '#3b82f6' }}>{m.protein}г белка</div>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopyTemplate}
                aria-label="Скопировать шаблон дня"
                style={{
                  marginTop: 8,
                  width: '100%',
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(0,230,138,0.28)',
                  background: 'rgba(0,230,138,0.1)',
                  color: '#00e68a',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                📋 Скопировать шаблон дня
              </button>
              {tplCopiedMsg && (
                <div style={{ marginTop: 6, fontSize: 11, color: '#00e68a', fontWeight: 600 }}>{tplCopiedMsg}</div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
