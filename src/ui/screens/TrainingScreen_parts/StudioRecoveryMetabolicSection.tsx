/** StudioRecoveryMetabolicSection.tsx — раздел «Метаболика» студии восстановления.
 *
 * Над существующим MetabolicHub (16 режимов, без изменения расчётов) добавлены
 * сценарные блоки студии: недельный чек-ин с адаптивной целью, паттерны 8 недель,
 * микронутриенты, замеры/фото. Все числа — из существующих движков/логов.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MetabolicHub } from '../Shared/MetabolicHub';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { readPlanTargets, publishPlanTargets } from '../NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { deleteEntry, loadEntries, saveEntry, type BodyCompEntry } from '../../../engines/body-composition.engine';
import { getActiveBodyProfile, tagMeasurementWithProfile } from '../../../engines/studios/body-profiles';
import { buildWeeklyCheckIn } from '../../../engines/studios/weekly-checkin.engine';
import { buildMicronutrientReport } from '../../../engines/studios/micronutrient-report.engine';
import { analyzeNutritionPatterns } from '../../../engines/studios/patterns.engine';
import { loadStrengthHistoryFromStorage } from '../../../engines/studios/strength-history.engine';
import {
  addStudioPhoto,
  deleteStudioPhoto,
  loadStudioPhotos,
  STUDIO_PHOTO_MAX_BYTES,
  type StudioPhoto,
  type StudioPhotoSlot,
} from '../../../engines/studios/photo-store';
import {
  computeEnergy,
  computeMetricBaseline,
  computeSleepBalance,
  LEARNING_PHASE_LABEL_RU,
  learningPhase,
  metricScoreFromZ,
  metricZ,
  sleepDurationScore,
  WELLNESS_DISCLAIMER_RU,
  type LearningPhase,
} from '../../../engines/studios/recovery-baseline.engine';
import { computeReadinessV2, READINESS_V2_SIGNAL_LABEL_RU } from '../../../engines/readiness.engine';
import { loadHrvReadings } from '../../../engines/pro/hrv-baseline.engine';
import { loadWearableHistory } from '../../../core/health-telemetry-bridge';
import { readDiaryEntries } from '../../../engines/diary-storage';
import type { SleepDiaryEntry } from '../../../engines/sleep-facts.engine';
import {
  MeasurementsDiary,
  MicronutrientReport,
  PhotoTimeline,
  RecoveryBaselineCard,
  WeeklyCheckInSheet,
  type RecoveryBaselineCardProps,
  type RecoveryBaselineRowView,
} from './StudioWeeklyExtras';
import { ExplainSheet } from './StudioExplainSheet';
import { Note, Worksheet } from './StudioKit';
import { positiveWeight, readDiaryGoalsObject } from '../ProfileScreen_v2/weight-goal-meta';

/** Лимит файла: base64 раздувает размер ~на треть, а хранилище устройства
 *  ограничено — 700 КБ бинарных данных ≈ 0,95 МБ строки. */
const PHOTO_MAX_FILE_BYTES = STUDIO_PHOTO_MAX_BYTES;
const SLEEP_DIARY_KEY = 'he_sleep_diary';

type RecoveryTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

function notifyPhoto(msg: string, kind: 'success' | 'warning' | 'info' = 'info'): void {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

/** profileId — опциональное поле записи he_body_comp (D-17); старые записи его не имеют. */
function readEntryProfileId(entry: BodyCompEntry): string | undefined {
  const raw = (entry as BodyCompEntry & { profileId?: unknown }).profileId;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed : undefined;
}

function parseNutritionDiary(): {
  intake: { date: string; kcal: number; proteinG: number }[];
  microDays: { date: string; items: { name: string; micros?: Record<string, number> }[] }[];
} {
  const intake: { date: string; kcal: number; proteinG: number }[] = [];
  const microDays: { date: string; items: { name: string; micros?: Record<string, number> }[] }[] = [];
  try {
    const nd = JSON.parse(localStorage.getItem('nutrition_diary_v2') || 'null');
    if (!nd || typeof nd !== 'object' || Array.isArray(nd)) return { intake, microDays };
    for (const date of Object.keys(nd)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()) {
      const meals = (nd as any)[date]?.meals;
      if (!meals || typeof meals !== 'object') continue;
      const items = Object.values(meals).flat() as any[];
      if (!items.length) continue;
      let kcal = 0;
      let prot = 0;
      const microItems: { name: string; micros?: Record<string, number> }[] = [];
      for (const it of items) {
        kcal += Number(it?.kcal) || 0;
        prot += Number(it?.p) || 0;
        const micros = it?.micros && typeof it.micros === 'object' ? it.micros : undefined;
        microItems.push({ name: String(it?.name || ''), micros });
      }
      if (kcal > 0) intake.push({ date, kcal, proteinG: prot });
      microDays.push({ date, items: microItems });
    }
  } catch {
    /* ignore */
  }
  return { intake, microDays };
}

/**
 * Единый резолвер цели по весу (кг) для карточки замеров и недельного чек-ина.
 * Канон — settings.goals.targetWeight (types.ts; зеркало he_diary_goals.weightKg
 * из weight-goal-meta.ts), затем сам дневник целей, затем legacy-поля.
 * Нет валидной цели → null (карточка/чек-ин честно молчат).
 */
export function resolveGoalWeightKg(profileOrSettings?: unknown): number | null {
  const raw =
    profileOrSettings && typeof profileOrSettings === 'object'
      ? (profileOrSettings as Record<string, any>)
      : ({} as Record<string, any>);
  const settings = raw.settings && typeof raw.settings === 'object' ? (raw.settings as Record<string, any>) : raw;
  const canonical = positiveWeight(settings.goals?.targetWeight);
  if (canonical !== undefined) return canonical;
  try {
    const diary = positiveWeight(readDiaryGoalsObject().weightKg);
    if (diary !== undefined) return diary;
  } catch {
    /* ignore */
  }
  const legacy = positiveWeight(settings.nutrition?.targetWeightKg) ?? positiveWeight(settings.goals?.targetWeightKg);
  return legacy ?? null;
}

/* ── D-06: восстановление против личного обычного ─────────────────────────── */

const RECOVERY_WHY_LINES: string[] = [
  'База: медиана и 1.4826 × MAD прошлых ночей (окно до 60 ночей, минимум 7 значений), z = (значение − медиана) / разброс; полы MAD: HRV (ln) 0.05, пульс покоя 2, дыхание 0.5, температура кожи 0.15, SpO2 0.5.',
  'Dead zone ±0.5σ: z_eff = sign(z) × max(0, |z| − 0.5); score = 100 / (1 + e^(−(1.19 × z_eff + ln 4))). Обычная ночь (z = 0) даёт 80, а не 100.',
  'Фазы обучения: 0–6 ночей — данных мало, 7–13 — стабилизация, 14–27 — калибровка, 28+ — полная.',
  'Readiness v2: веса HRV 30 / пульс покоя 22 / сон 16 / sleep balance 12 / температура 6 / дыхание 4 / нагрузка 4 / SpO2 3, нормируются по доступным сигналам; сигнал ниже 40 ограничивает итог 30 баллами; Alert при ≤ 54.',
  'Sleep balance: средневзвешенное отклонение сна от цели за 14 дней, затухание 0.906 за ночь, кэп ±2 ч; score 0–100.',
  'SRI (Sleep Regularity Index): минутные слоты 12:00–12:00 за 8 дней, SRI = −100 + 200 × (совпавшие слоты / валидные пары), порог 120 ч валидных пар; считается только при наличии минутных стадий сна, полосы UK Biobank (Windred 2024).',
  'Источники: Phillips 2017 (Sleep Regularity Index); Windred 2024 (UK Biobank, полосы SRI); модель unstrap (calculations.md v1.2.0). Wellness-эвристика, не диагноз.',
];

function fmtPlain(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function fmtSigned(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : '−'}${fmtPlain(Math.abs(rounded), digits)}`;
}

function readSleepTargetHours(profile: unknown): number {
  if (!profile || typeof profile !== 'object') return 8;
  const lifestyle = (profile as { lifestyle?: unknown }).lifestyle;
  if (!lifestyle || typeof lifestyle !== 'object') return 8;
  const raw = Number((lifestyle as { sleepHours?: unknown }).sleepHours);
  return Number.isFinite(raw) && raw >= 6 && raw <= 10 ? raw : 8;
}

function phaseHintText(phase: LearningPhase, nights: number): string {
  if (phase === 'insufficient') return `Нужно минимум 7 ночей с данными для личной базы; сейчас ${nights}.`;
  if (phase === 'stabilizing') return `База стабилизируется: ${nights} ночей; полная калибровка — с 28 ночей.`;
  if (phase === 'calibrating') return `Калибровка: ${nights} ночей; полная фаза — с 28 ночей.`;
  return `Полная база: ${nights} ночей.`;
}

function metricToneFromScore(score: number | null | undefined): RecoveryTone {
  if (score == null || !Number.isFinite(score)) return 'neutral';
  if (score >= 80) return 'ok';
  if (score >= 60) return 'warn';
  return 'danger';
}

function zBadgeLabel(z: number): string {
  if (z > 0.5) return 'выше обычного';
  if (z < -0.5) return 'ниже обычного';
  return 'как обычно';
}

function buildRecoveryView(profile: unknown, referenceDate: string): RecoveryBaselineCardProps {
  const sleepTarget = readSleepTargetHours(profile);

  // HRV (lnRMSSD): последний замер — «сегодня», предыдущие — личная база.
  let hrvSeries: Array<{ date: string; rmssd: number }> = [];
  try {
    hrvSeries = loadHrvReadings()
      .filter((r) => isIsoDate(r.date) && Number.isFinite(r.rmssd) && r.rmssd > 0)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    hrvSeries = [];
  }
  const hrvToday = hrvSeries.length > 0 ? hrvSeries[hrvSeries.length - 1] : null;
  const hrvHistory = hrvToday ? hrvSeries.slice(0, -1).map((r) => r.rmssd) : [];
  const hrvBaseline = hrvToday ? computeMetricBaseline('hrv', hrvHistory) : null;
  const hrvZ = hrvToday ? metricZ('hrv', hrvToday.rmssd, hrvBaseline) : null;
  const hrvScore = metricScoreFromZ('hrv', hrvZ);

  // Пульс покоя — из истории носимого (последний день с замером — «сегодня»).
  let rhrSeries: Array<{ date: string; rhr: number }> = [];
  try {
    const byDate = new Map<string, number>();
    for (const item of loadWearableHistory()) {
      const date = typeof item?.date === 'string' ? item.date : '';
      const rhr = Number(item?.restingHR);
      if (isIsoDate(date) && Number.isFinite(rhr) && rhr > 20 && rhr < 250) byDate.set(date, rhr);
    }
    rhrSeries = [...byDate.entries()]
      .map(([date, rhr]) => ({ date, rhr }))
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    rhrSeries = [];
  }
  const rhrToday = rhrSeries.length > 0 ? rhrSeries[rhrSeries.length - 1] : null;
  const rhrHistory = rhrToday ? rhrSeries.slice(0, -1).map((p) => p.rhr) : [];
  const rhrBaseline = rhrToday ? computeMetricBaseline('rhr', rhrHistory) : null;
  const rhrZ = rhrToday ? metricZ('rhr', rhrToday.rhr, rhrBaseline) : null;
  const rhrScore = metricScoreFromZ('rhr', rhrZ);

  // Сон — дневник he_sleep_diary.
  let sleepEntries: SleepDiaryEntry[] = [];
  try {
    sleepEntries = readDiaryEntries<SleepDiaryEntry>(SLEEP_DIARY_KEY);
  } catch {
    sleepEntries = [];
  }
  const sleepNights = sleepEntries
    .map((entry) => ({
      date: typeof entry?.date === 'string' ? entry.date : '',
      hours: Number(entry?.hours),
    }))
    .filter((night) => isIsoDate(night.date) && Number.isFinite(night.hours) && night.hours > 0 && night.hours <= 24);
  const balance = computeSleepBalance(sleepNights, { targetHours: sleepTarget, referenceDate });
  const yesterday = shiftIsoDate(referenceDate, -1);
  const lastNight =
    sleepEntries
      .filter(
        (entry) =>
          (entry?.date === referenceDate || entry?.date === yesterday) &&
          Number.isFinite(Number(entry?.hours)) &&
          Number(entry?.hours) > 0,
      )
      .sort((a, b) => String(b?.date).localeCompare(String(a?.date)))[0] ?? null;
  const lastNightHours = lastNight ? Number(lastNight.hours) : null;
  const lastNightQuality = lastNight && Number.isFinite(Number(lastNight.quality)) ? Number(lastNight.quality) : null;

  const nights = Math.max(hrvBaseline?.n ?? 0, rhrBaseline?.n ?? 0);
  const phase = learningPhase(nights);
  const phaseLabel = LEARNING_PHASE_LABEL_RU[phase];
  const phaseHint = phaseHintText(phase, nights);

  const rows: RecoveryBaselineRowView[] = [];
  if (hrvToday) {
    const zVal = hrvZ;
    const scoreVal = hrvScore;
    const ready = Boolean(hrvBaseline?.ready) && zVal !== null && scoreVal !== null;
    const usualMs = hrvBaseline ? Math.exp(hrvBaseline.center) : null;
    rows.push({
      id: 'hrv',
      label: 'HRV (lnRMSSD)',
      todayText: `${fmtPlain(hrvToday.rmssd, 0)} мс`,
      usualText: ready
        ? `обычно ${fmtPlain(usualMs, 0)} мс`
        : `обычно — (нужно ≥7 ночей, сейчас ${hrvBaseline?.n ?? 0})`,
      deltaText: ready && zVal !== null ? `z ${fmtSigned(zVal, 1)}` : '—',
      badge: ready && zVal !== null ? zBadgeLabel(zVal) : 'мало данных',
      tone: ready ? metricToneFromScore(scoreVal) : 'neutral',
    });
  }
  if (rhrToday) {
    const zVal = rhrZ;
    const scoreVal = rhrScore;
    const ready = Boolean(rhrBaseline?.ready) && zVal !== null && scoreVal !== null;
    rows.push({
      id: 'rhr',
      label: 'Пульс покоя',
      todayText: `${fmtPlain(rhrToday.rhr, 0)} уд/мин`,
      usualText: ready
        ? `обычно ${fmtPlain(rhrBaseline?.center, 1)} уд/мин`
        : `обычно — (нужно ≥7 ночей, сейчас ${rhrBaseline?.n ?? 0})`,
      deltaText: ready && zVal !== null ? `z ${fmtSigned(zVal, 1)}` : '—',
      badge: ready && zVal !== null ? zBadgeLabel(zVal) : 'мало данных',
      tone: ready ? metricToneFromScore(scoreVal) : 'neutral',
    });
  }
  if (balance.hasData && balance.score !== null) {
    const deviation = balance.weightedDeviationH;
    rows.push({
      id: 'sleepBalance',
      label: 'Sleep balance (14 дней)',
      todayText: `баланс ${fmtSigned(deviation, 1)} ч`,
      usualText: `цель ${fmtPlain(sleepTarget, 1)} ч · ${balance.nights} ночей`,
      deltaText: `score ${balance.score}`,
      badge: deviation < -0.25 ? 'недосып' : deviation > 0.25 ? 'пересып' : 'в балансе',
      tone: balance.score >= 80 ? 'ok' : balance.score >= 50 ? 'warn' : 'danger',
    });
  }

  const sleepScore = sleepDurationScore(lastNightHours, sleepTarget);
  const readiness = computeReadinessV2({
    hrv: hrvScore,
    rhr: rhrScore,
    sleep: sleepScore,
    sleepBalance: balance.hasData ? balance.score : null,
  });
  const readinessStatusLabel = readiness.score === null ? 'мало данных' : readiness.alert ? 'Alert' : 'в норме';
  const readinessTone: RecoveryTone = readiness.score === null ? 'neutral' : readiness.alert ? 'danger' : 'ok';
  let readinessNote: string;
  if (readiness.score === null) {
    readinessNote =
      'Нужно минимум 7 ночей личной базы HRV или пульса покоя (либо данные сна за ночь) — без этого оценка не строится.';
  } else if (readiness.capped) {
    const names = readiness.redFlagSignals.map((key) => READINESS_V2_SIGNAL_LABEL_RU[key]).join(', ');
    readinessNote = `Red-flag: ${names} ниже 40 — итог ограничен 30 баллами.`;
  } else if (readiness.usedSignals.length < 8) {
    readinessNote = `Доступно сигналов: ${readiness.usedSignals.length} из 8; веса нормированы по доступным.`;
  } else {
    readinessNote = 'Доступны все 8 сигналов.';
  }

  const energy = computeEnergy({
    sleepHours: lastNightHours,
    sleepQuality: lastNightQuality,
    hrvZ,
    rhrZ,
    load: null,
  });

  return {
    phaseLabel,
    nights,
    phaseHint,
    rows,
    readinessScore: readiness.score,
    readinessStatusLabel,
    readinessTone,
    readinessNote,
    energyScore: energy.energy,
    energyNote: energy.status === 'ok' ? energy.note : `мало данных · ${energy.note}`,
    sriText: 'SRI: — (нет минутных стадий сна)',
    sriNote:
      'SRI считается только при наличии минутных стадий сна: слоты 12:00–12:00, 8 дней, порог 120 ч валидных пар (Phillips 2017; Windred 2024).',
    disclaimer: WELLNESS_DISCLAIMER_RU,
    whyLines: RECOVERY_WHY_LINES,
  };
}

export const StudioRecoveryMetabolicSection: React.FC = () => {
  const [tick, setTick] = useState(0);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [explainTopic, setExplainTopic] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const loadSeq = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = ['storage', 'profile-updated', 'he-intel-updated', 'nutrition-plan-targets-updated'];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);

  const profile = useMemo(() => {
    try {
      return ((getProfile()?.settings as any) || {}) as any;
    } catch {
      return {};
    }
  }, [tick]);

  // R-03: цель по весу для ETA на карточке замеров и недельного чек-ина —
  // один резолвер: settings.goals.targetWeight → he_diary_goals.weightKg → legacy.
  const goalWeightKg = useMemo(() => resolveGoalWeightKg(profile) ?? undefined, [profile]);

  const bodyEntries = useMemo(() => {
    try {
      return loadEntries();
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const weightSeries = useMemo(() => {
    const fromComp = bodyEntries
      .filter((e) => e.date && Number(e.weightKg) > 0)
      .map((e) => ({ date: e.date, weightKg: Number(e.weightKg) }));
    if (fromComp.length > 0) return fromComp;
    try {
      const raw = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      return (Array.isArray(raw) ? raw : [])
        .map((r: any) => ({ date: String(r?.date || ''), weightKg: Number(r?.weight ?? r?.weightKg) }))
        .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.weightKg > 0);
    } catch {
      return [];
    }
  }, [bodyEntries, tick]);

  const diary = useMemo(() => parseNutritionDiary(), [tick]);
  const plan = readPlanTargets();

  const strengthDeltas = useMemo(() => {
    try {
      const hist = loadStrengthHistoryFromStorage();
      return hist.exercises.flatMap((ex) => {
        const pts = ex.points;
        if (pts.length < 2) return [];
        const last = pts[pts.length - 1];
        const prev = [...pts].reverse().find((p) => p.date < last.date);
        if (!prev || prev.e1rm <= 0) return [];
        return [
          {
            exercise: ex.exerciseName,
            deltaPct: Math.round(((last.e1rm - prev.e1rm) / prev.e1rm) * 1000) / 10,
          },
        ];
      });
    } catch {
      return [];
    }
  }, [tick]);

  const weekly = useMemo(() => {
    try {
      const goalRaw = String(
        profile?.nutrition?.goal ||
          (profile?.training?.primaryGoal === 'cut'
            ? 'lose'
            : profile?.training?.primaryGoal === 'mass'
              ? 'gain'
              : 'maintain'),
      );
      const goal = /cut|loss|суш|жир/i.test(goalRaw)
        ? 'lose'
        : /bulk|gain|масс|набор/i.test(goalRaw)
          ? 'gain'
          : 'maintain';
      const targetWeightKg = goalWeightKg ?? null;
      const trainingDays = Number(profile?.training?.daysPerWeek) || 4;
      return buildWeeklyCheckIn({
        weightSeries,
        intakeSeries: diary.intake.map((d) => ({ date: d.date, kcal: d.kcal, proteinG: d.proteinG })),
        targetWeightKg,
        goal,
        currentTargetKcal: plan?.kcal ?? null,
        trainingDaysPerWeek: trainingDays,
        today: localIsoDate(),
        strengthDeltas,
        proteinTargetGPerKg: Number(profile?.nutrition?.proteinPerKg) || undefined,
      });
    } catch {
      return buildWeeklyCheckIn({ weightSeries: [], intakeSeries: [], today: localIsoDate() });
    }
  }, [weightSeries, diary, plan, profile, goalWeightKg, strengthDeltas]);

  const microReport = useMemo(() => {
    try {
      const sex = profile?.personal?.sex === 'female' ? 'female' : 'male';
      const ageRaw = Number(profile?.personal?.age || 30);
      const age = ageRaw > 10 && ageRaw < 110 ? ageRaw : 30;
      return buildMicronutrientReport({ days: diary.microDays, sex, age });
    } catch {
      return null;
    }
  }, [diary, profile]);

  const patterns = useMemo(() => {
    try {
      const targetKcal = plan?.kcal ?? null;
      const proteinTargetG = plan?.protein ?? null;
      return analyzeNutritionPatterns({
        weightSeries,
        intakeSeries: diary.intake.map((d) => ({ date: d.date, kcal: d.kcal, proteinG: d.proteinG })),
        targetKcal,
        proteinTargetG,
        today: localIsoDate(),
      });
    } catch {
      return [];
    }
  }, [weightSeries, diary, plan]);

  const [photos, setPhotos] = useState<StudioPhoto[]>([]);
  const [photoSlot, setPhotoSlot] = useState<StudioPhotoSlot>('front');
  const recoveryView = useMemo(() => buildRecoveryView(profile, localIsoDate()), [profile, tick]);

  useEffect(() => {
    const seq = ++loadSeq.current;
    let alive = true;
    loadStudioPhotos()
      .then((list) => {
        if (alive && seq === loadSeq.current) setPhotos(list);
      })
      .catch(() => {
        if (alive && seq === loadSeq.current) notifyPhoto('Не удалось загрузить фото', 'warning');
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  /** Применить список после мутации: старый незавершённый load его не перетрёт. */
  const applyPhotosLatest = useCallback((next: StudioPhoto[]) => {
    loadSeq.current += 1;
    if (aliveRef.current) setPhotos(next);
  }, []);

  const applyWeeklyTarget = useCallback((kcal: number) => {
    try {
      const cur = getProfile();
      const settings = { ...(cur?.settings || {}) } as any;
      const nut = { ...(settings.nutrition || {}) } as any;
      const prevMT = nut.manualTargets || {};
      const base = readPlanTargets();
      const protein = Math.round(Number(prevMT.protein ?? base?.protein ?? 160));
      const fats = Math.round(Number(prevMT.fat ?? base?.fats ?? 70));
      const nextKcal = Math.round(kcal);
      const carbs = Math.max(20, Math.round((nextKcal - protein * 4 - fats * 9) / 4));
      nut.manualTargets = { kcal: nextKcal, protein, fat: fats, carbs };
      nut.kbjuMode = 'manual';
      settings.nutrition = nut;
      updateProfile({ settings } as any);
      publishPlanTargets({ kcal: nextKcal, protein, fats, carbs });
      setTick((t) => t + 1);
      try {
        (window as any).showToast?.(`Цель обновлена: ${nextKcal} ккал`, 'success');
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }, []);

  const measurements = useMemo(
    () =>
      bodyEntries.map((e) => ({
        date: e.date,
        weightKg: e.weightKg,
        waistCm: e.measurements?.waistCm,
        hipsCm: e.measurements?.hipCm,
        chestCm: e.measurements?.chestCm,
        neckCm: e.measurements?.neckCm,
        armCm: e.measurements?.armCm,
        thighCm: e.measurements?.thighCm,
        bfPercent: e.bodyFatPercent,
        profileId: readEntryProfileId(e),
      })),
    [bodyEntries],
  );

  return (
    <div className="tstudio-metabolic-section">
      <Worksheet
        label="Восстановление против твоего обычного"
        desc="Личная база: медиана + 1.4826·MAD; wellness-эвристика, не диагноз"
      >
        <RecoveryBaselineCard {...recoveryView} />
      </Worksheet>
      <Worksheet
        label="Недельный чек-ин"
        desc="Тренд веса + средние ккал → адаптивная цель; только после подтверждения"
      >
        <div className="tstudio-row" style={{ marginBottom: 8 }}>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => setCheckInOpen(true)}>
            {weekly.hasData ? 'Открыть недельный чек-ин' : 'Недельный чек-ин'}
          </button>
          <span className="tstudio-small tstudio-muted">
            {weekly.hasData
              ? `Тренд ${weekly.weightTrendKgPerWeek != null ? `${weekly.weightTrendKgPerWeek > 0 ? '+' : ''}${weekly.weightTrendKgPerWeek} кг/нед` : '—'} · средние ${weekly.avgKcal != null ? `${weekly.avgKcal} ккал` : '—'} · ${weekly.reason}`
              : weekly.reason}
          </span>
        </div>
        {patterns.length > 0 && (
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {patterns.slice(0, 4).map((p) => (
              <li key={p.id} className={`tstudio-small tstudio-pattern-${p.tone}`}>
                {p.text}
              </li>
            ))}
          </ul>
        )}
      </Worksheet>
      <WeeklyCheckInSheet
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        result={weekly}
        onApplyTarget={applyWeeklyTarget}
        onDismiss={() => setCheckInOpen(false)}
      />

      <Worksheet label="Микронутриенты" desc="Средние по дням с данными; пропуски не считаются нулём">
        <MicronutrientReport report={microReport} onExplain={() => setExplainTopic('micronutrients')} />
      </Worksheet>

      <Worksheet label="Замеры и фото" desc="Вес, обхваты, Navy %жира, waist-to-height; фото — локально">
        <MeasurementsDiary
          entries={measurements}
          heightCm={Number(profile?.personal?.height) || undefined}
          goalWeight={goalWeightKg}
          onAdd={(entry) => {
            try {
              const prev = loadEntries().find((e) => e.date === entry.date);
              const baseEntry: BodyCompEntry = {
                date: entry.date,
                weightKg: Number(entry.weightKg ?? prev?.weightKg ?? 0),
                bodyFatPercent: prev?.bodyFatPercent,
                measurements: {
                  ...(prev?.measurements || {}),
                  ...(entry.waistCm != null ? { waistCm: entry.waistCm } : {}),
                  ...(entry.hipsCm != null ? { hipCm: entry.hipsCm } : {}),
                  ...(entry.chestCm != null ? { chestCm: entry.chestCm } : {}),
                  ...(entry.neckCm != null ? { neckCm: entry.neckCm } : {}),
                  ...(entry.armCm != null ? { armCm: entry.armCm } : {}),
                  ...(entry.thighCm != null ? { thighCm: entry.thighCm } : {}),
                },
              };
              // Новый замер привязывается к активному профилю BodyTrack; legacy-записи
              // без profileId остаются у первого (дефолтного) профиля.
              saveEntry(tagMeasurementWithProfile(baseEntry, getActiveBodyProfile().id));
              setTick((t) => t + 1);
            } catch {
              /* ignore */
            }
          }}
          onDelete={(date) => {
            try {
              deleteEntry(date);
              setTick((t) => t + 1);
            } catch {
              /* ignore */
            }
          }}
          onExplain={() => setExplainTopic('bodymeasure')}
        />
        <div style={{ marginTop: 10 }}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const input = e.target;
              const f = input.files?.[0];
              // Сброс значения сразу: иначе повторный выбор того же файла не вызовет change.
              input.value = '';
              if (!f) return;
              if (f.size > PHOTO_MAX_FILE_BYTES) {
                notifyPhoto('Фото больше 700 КБ — хранилище устройства ограничено, выберите файл меньше', 'warning');
                return;
              }
              try {
                const reader = new FileReader();
                reader.onload = () => {
                  // Компонент могли размонтировать, пока файл читался: не пишем фото и не трогаем state.
                  if (!aliveRef.current) return;
                  const src = typeof reader.result === 'string' ? reader.result : undefined;
                  addStudioPhoto({
                    date: localIsoDate(),
                    label: f.name,
                    src,
                    slot: photoSlot,
                  })
                    .then((res) => {
                      if (!aliveRef.current) return;
                      if (!res.ok) {
                        // Квота/приватный режим: не делаем вид, что фото сохранилось.
                        notifyPhoto(
                          'Не удалось сохранить фото: хранилище переполнено — удалите старые фото',
                          'warning',
                        );
                        return;
                      }
                      applyPhotosLatest(res.photos);
                    })
                    .catch(() => {
                      if (aliveRef.current) {
                        notifyPhoto(
                          'Не удалось сохранить фото: хранилище переполнено — удалите старые фото',
                          'warning',
                        );
                      }
                    });
                };
                reader.onerror = () => {
                  input.value = '';
                  notifyPhoto('Не удалось прочитать файл фото', 'warning');
                };
                reader.readAsDataURL(f);
              } catch {
                input.value = '';
                notifyPhoto('Не удалось прочитать файл фото', 'warning');
              }
            }}
          />
          <PhotoTimeline
            photos={photos}
            slot={photoSlot}
            onSlotChange={setPhotoSlot}
            onAdd={() => fileRef.current?.click()}
            onDelete={(photo, index) => {
              // Удаляем конкретную запись (по id/индексу), а не все фото за дату.
              deleteStudioPhoto(photo.id || '', index, photos)
                .then((res) => {
                  if (!aliveRef.current) return;
                  if (!res.ok) notifyPhoto('Не удалось обновить список фото', 'warning');
                  else applyPhotosLatest(res.photos);
                })
                .catch(() => {
                  if (aliveRef.current) notifyPhoto('Не удалось обновить список фото', 'warning');
                });
            }}
          />
        </div>
      </Worksheet>

      <ExplainSheet open={explainTopic !== null} topic={explainTopic || ''} onClose={() => setExplainTopic(null)} />
      <Note>
        Метаболика Pro — 16 калькуляторов ниже читают те же данные профиля/дневника; пороги и формулы не изменены.
      </Note>
      <MetabolicHub />
    </div>
  );
};

export default StudioRecoveryMetabolicSection;
