/**
 * health-pulse.engine.ts — P2 «Индекс здоровья» + синхронная сводка для линейки
 * показаний студии «Здоровье» (HS-волна 1).
 *
 * Входы индекса собираются из тех же локальных источников, что и в «Дневнике
 * здоровья» (HealthDiary): фарма-риск, свежесть анализов, сон, HRV/стресс/энергия,
 * тренд веса, регулярность тренировок. Никаких выдуманных нулей: если данных нет —
 * используется та же нейтральная база, что и в HealthDiary (70/50/0), а UI помечает
 * источник.
 */
import { computeHealthScore, type HealthScoreInput, type HealthScoreOutput } from '../health-score-v2.engine';
import { getProfile } from '../../core/profile-manager';
import { calculateRiskScore } from '../risk-calculator.engine';
import { getLabDiary } from '../lab-diary.engine';
import { loadSessions } from '../workout-logger.engine';
import { readDiaryEntries } from '../diary-storage';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import { getUnifiedHealthEntries } from '../health-diary.engine';
import { resolveHealthAasLens, type HealthAasLens } from './health-lens';

/** Собирает входы индекса здоровья из локальных источников (как HealthDiary). */
export function collectHealthScoreInput(now: Date = new Date()): HealthScoreInput {
  let settings: ReturnType<typeof getProfile>['settings'] | null = null;
  try {
    settings = getProfile().settings;
  } catch {
    settings = null;
  }

  let pharmaRisk = 0;
  try {
    const ids = ((settings?.pharma?.currentSubstances || []) as Array<{ id?: string }>)
      .map((s) => s.id)
      .filter(Boolean) as string[];
    if (ids.length > 0) {
      const r = calculateRiskScore(ids);
      pharmaRisk = Math.min(100, Math.max(0, 100 - r.score));
    }
  } catch {
    pharmaRisk = 0;
  }

  let weeksSinceLab = 52;
  try {
    const dates = getLabDiary()
      .map((d) => Date.parse(d.date))
      .filter(Number.isFinite);
    if (dates.length > 0) weeksSinceLab = Math.max(0, (now.getTime() - Math.max(...dates)) / (7 * 86400000));
  } catch {
    weeksSinceLab = 52;
  }

  let sleepScore = 70;
  try {
    const hours = readDiaryEntries<{ hours?: number }>('he_sleep_diary')
      .map((r) => Number(r.hours))
      .filter((v) => Number.isFinite(v) && v > 0);
    if (hours.length > 0)
      sleepScore = Math.round(Math.min(100, (hours.reduce((s, v) => s + v, 0) / hours.length / 8) * 100));
  } catch {
    /* нет дневника сна */
  }

  let hrvScore = 50;
  let subjectiveStress = 5;
  let subjectiveEnergy = 3;
  try {
    const lifestyle = (settings as { lifestyle?: Record<string, unknown> } | null)?.lifestyle || {};
    const hrv = Number(lifestyle.morningHRV) || 0;
    if (hrv > 0) hrvScore = Math.round(Math.min(100, (hrv / 65) * 100));
    const stressRaw = Number(lifestyle.stressLevel);
    if (Number.isFinite(stressRaw) && stressRaw > 0)
      subjectiveStress = Math.max(1, Math.min(5, Math.round(stressRaw / 2)));
    const fatigueRaw = Number(lifestyle.fatigueLevel);
    if (Number.isFinite(fatigueRaw) && fatigueRaw > 0)
      subjectiveEnergy = Math.max(1, Math.min(5, 6 - Math.round(fatigueRaw / 2)));
  } catch {
    /* нет лайфстайл-полей */
  }

  let weightTrend = 0;
  try {
    const ws = readDiaryEntries<{ date?: string; weight?: number }>('he_weight_log')
      .map((r) => ({ date: r.date || '', weight: Number(r.weight) }))
      .filter((x) => x.date && Number.isFinite(x.weight) && x.weight > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (ws.length >= 2) {
      const days = (Date.parse(ws[ws.length - 1].date) - Date.parse(ws[0].date)) / 86400000;
      if (days > 0) weightTrend = ((ws[ws.length - 1].weight - ws[0].weight) / days) * 7;
    }
  } catch {
    /* нет весов */
  }

  let trainingConsistency = 0;
  try {
    const cutoff = shiftIsoDate(localIsoDate(now), -27);
    const recent = loadSessions().filter((s) => {
      const raw = String(s.date || '');
      const day = raw.slice(0, 10);
      return !!day && day >= cutoff;
    }).length;
    trainingConsistency = Math.min(100, Math.round((recent / (4 * 3.5)) * 100));
  } catch {
    /* нет журнала тренировок */
  }

  return {
    pharmaRisk,
    weeksSinceLab,
    nutritionAdherence: 70,
    trainingConsistency,
    sleepScore,
    hrvScore,
    weightTrend,
    subjectiveEnergy,
    subjectiveStress,
  };
}

/** Индекс здоровья 2.0 по живым данным профиля. */
export function computeProfileHealthScore(now: Date = new Date()): HealthScoreOutput {
  return computeHealthScore(collectHealthScoreInput(now));
}

export interface HealthPulseSync {
  lens: HealthAasLens;
  /** Средняя боль за 7 дней (по дневнику здоровья), null — записей нет. */
  painAvg7: number | null;
  /** Симптомов за 30 дней (записей). */
  symptoms30: number;
  /** Дней с записями в дневнике здоровья (всего). */
  diaryDays: number;
}

/** Синхронная сводка для линейки показаний (только localStorage-данные). */
export function readHealthPulseSync(now: Date = new Date()): HealthPulseSync {
  let lens: HealthAasLens = resolveHealthAasLens(null);
  try {
    const settings = getProfile().settings as { pharma?: Record<string, unknown> } | undefined;
    lens = resolveHealthAasLens((settings?.pharma || null) as Parameters<typeof resolveHealthAasLens>[0]);
  } catch {
    /* профиль недоступен */
  }
  let entries = [] as ReturnType<typeof getUnifiedHealthEntries>;
  try {
    entries = getUnifiedHealthEntries();
  } catch {
    entries = [];
  }
  const today = localIsoDate(now);
  const from7 = shiftIsoDate(today, -6);
  const from30 = shiftIsoDate(today, -29);
  let painSum = 0;
  let painN = 0;
  let symptoms30 = 0;
  for (const e of entries) {
    const d = String(e?.date || '');
    if (!d) continue;
    if (d >= from7 && d <= today && e.pain && Number.isFinite(Number(e.pain.totalScore))) {
      painSum += Number(e.pain.totalScore);
      painN += 1;
    }
    if (d >= from30 && d <= today) symptoms30 += Array.isArray(e.symptoms) ? e.symptoms.length : 0;
  }
  return {
    lens,
    painAvg7: painN > 0 ? Math.round((painSum / painN) * 10) / 10 : null,
    symptoms30,
    diaryDays: entries.length,
  };
}
