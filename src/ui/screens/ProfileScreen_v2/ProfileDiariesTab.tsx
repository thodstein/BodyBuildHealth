/**
 * ProfileDiariesTab — вкладка "Дневники".
 * Встроенные дневники (в Профиле) с кнопками добавления записей + быстрый доступ
 * к дневникам в других блоках (открывает конкретный дневник/отчёт).
 */
import React, { useState, useEffect, useRef } from 'react';
import { getWeightLog, saveWeightLog, WEIGHT_LOG_KEY } from '../../../engines/profile-store';
import {
  getAllWeightPhotosSnapshot,
  restoreWeightPhotos,
  type WeightPhotoRecord,
} from '../../../engines/weight-photo-store';
import { readDiaryEntries, saveDiaryEntries } from '../../../engines/diary-storage';
import { useProfileRefresh } from '../../../core/profile-manager';
import { toastStore } from '../../../core/toast';
import { formatWeight, getProfileUnits, weightRateToDisplay, weightUnitLabel } from './diary-units';
import { AccordionSection, colors, withAlpha } from './ui';
import {
  dailyCompletion,
  computePace,
  currentStreak,
  todayIso,
  buildWeeklyHistogram,
  crossCorrelation,
  computeAllCorrelations,
  CORRELATION_PAIRS,
  type DiaryKey,
  type WeeklyHistogramGoal,
} from './diary-helpers';
import { calculateTrend } from './diaries/BPDiary/bp-trend-prediction';
import { buildDiariesExportHtml } from './diary-pdf-export';
import { saveTextFileApk, printHtmlApk } from '../../../core/apk-share';
import { formatProfileDate, localeTag, pick, shareOutcomeText, useLocale, type Locale } from './profile-i18n';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { PROFILE_ROUTINE_SESSION_KEY, collectProfileDiaryKeySets } from './profile-reset';
import {
  INJECTION_DIARY_CAP,
  getInjectionDiary,
  replaceInjectionDiaryChecked,
} from '../../../engines/injection-diary.engine';
import { DiaryCard } from './diary-ui';
import { ProfileHabitsCard } from './ProfileHabitsCard';
import { TodayCheckinCard } from './TodayCheckinCard';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import {
  SleepDiary,
  saveSleepEntries,
  SLEEP_DIARY_CAP,
  SLEEP_DIARY_ARCHIVE_KEY,
} from './diaries/SleepDiary/SleepDiary';
import { BPDiary } from './diaries/BPDiary/BPDiary';
import { WeightDiary } from './diaries/WeightDiary/WeightDiary';
import { InjectionDiary } from './diaries/InjectionDiary/InjectionDiary';
import { HealthDiary } from './diaries/HealthDiary/HealthDiary';
import { CardioDiary } from './diaries/CardioDiary/CardioDiary';
import {
  AddSleepModal,
  AddBPModal,
  AddBodyMeasurementsModal,
  AddInjectionModal,
  AddHealthModal,
  AddCardioModal,
  PAIN_ZONES,
  NEURO_SYMPTOMS,
  ACNE_AREAS,
  HEMATO_SYMPTOMS,
  DIARY_META,
  pushUndoAction,
  topUndo,
  dismissTopUndo,
  ROUTINE_STEPS,
  routineNextStep,
  routineStepIndex,
  ROUTINE_STEP_LABELS,
  ROUTINE_KIND_LABELS,
  migrateLegacyRoutine,
  type ActiveRoutine,
  type UndoAction,
  AddWeightModal,
} from './diary-modals';
import {
  getUnifiedHealthEntries,
  saveUnifiedHealthEntries,
  UNIFIED_HEALTH_ARCHIVE_KEY,
  type UnifiedHealthEntry,
} from '../../../engines/health-diary.engine';
import {
  commitBpEntriesChecked,
  getBpEntries,
  generateEntryId,
  type BPEntry as CoreBPEntry,
} from '../../../core/bp-hr-data';
import { loadCardioLog, replaceCardioLogChecked } from '../../../engines/lms/cardio-diary.engine';
import { type WeightEntry } from '../../../engines/profile-store';
import {
  assignWeightGoalMetaFields,
  mirrorWeightGoalToProfile,
  positiveWeight,
  readWeightGoalMetaFields,
  sameWeightTarget,
  type WeightGoalMetaFields,
} from './weight-goal-meta';

/** Карта deep-link `initialView` → открытый дневник. Неизвестное значение → список. */
const INITIAL_DIARY_VIEWS: Record<string, DiaryKey> = {
  sleep: 'sleep',
  bp: 'bp',
  weight: 'weight',
  measurements: 'measurements',
  injection: 'injection',
  health: 'health',
  cardio: 'cardio',
};

function resolveInitialDiaryView(view?: string): DiaryKey | null {
  if (!view || view === 'diary') return null;
  return INITIAL_DIARY_VIEWS[view] ?? null;
}

/** EN-словарь видимых строк вкладки «Дневники» (RU — дефолт, ключ = точная RU-строка). */
const DIARIES_EN: Record<string, string> = {
  // ── Названия дневников ──
  Сон: 'Sleep',
  Давление: 'Blood pressure',
  Вес: 'Weight',
  Инъекция: 'Injection',
  'Вес и замеры': 'Weight & measurements',
  Инъекции: 'Injections',
  Здоровье: 'Health',
  Кардио: 'Cardio',
  Симптомы: 'Symptoms',
  Боль: 'Pain',
  Нейро: 'Neuro',
  Акне: 'Acne',
  Гематология: 'Hematology',
  Замеры: 'Measurements',
  кг: 'kg',
  'уд/мин': 'bpm',

  // ── Рутинг ──
  'Утренний лог': 'Morning log',
  'Вечерний лог': 'Evening log',
  'Давление и ЧСС': 'BP & HR',
  'вес записан': 'weight logged',
  'давление записано': 'blood pressure logged',
  'запись обновлена': 'entry updated',
  'запись добавлена': 'entry added',
  'Запись веса обновлена': 'Weight entry updated',
  'Запись веса добавлена': 'Weight entry added',
  'Запись инъекции обновлена': 'Injection entry updated',
  'Запись инъекции добавлена': 'Injection entry added',
  'Кардио-сессия добавлена': 'Cardio session added',
  Заполнить: 'Fill',
  'Пропустить шаг': 'Skip step',
  Пропустить: 'Skip',
  'Отменить лог': 'Cancel log',
  'Утренний лог: сон → АД (с ЧСС) → вес → здоровье': 'Morning log: sleep → BP (with HR) → weight → health',
  'Вечерний лог: АД (с ЧСС)': 'Evening log: BP (with HR)',

  // ── Уведомления и ошибки ──
  '↩ Отменить': '↩ Undo',
  'Закрыть уведомление': 'Close notification',
  '⚠ Не удалось сохранить запись: недостаточно места на устройстве':
    '⚠ Could not save entry: not enough storage on device',
  '⚠ Не удалось сохранить вес: недостаточно места на устройстве':
    '⚠ Could not save weight: not enough storage on device',
  '⚠ Не удалось отменить изменение: недостаточно места на устройстве':
    '⚠ Could not undo the change: not enough storage on device',
  '⚠ Не удалось восстановить архив здоровья': '⚠ Could not restore the health archive',
  '⚠ Не удалось сбросить дневники: недостаточно места на устройстве — данные не тронуты':
    '⚠ Could not reset diaries: not enough storage on device — data untouched',
  '⚠ Не удалось очистить фото веса — дневники не тронуты': '⚠ Could not clear weight photos — diaries untouched',
  '⚠ Не удалось очистить фото отчётов — дневники не тронуты': '⚠ Could not clear report photos — diaries untouched',
  '⚠ Не удалось восстановить дневники: недостаточно места на устройстве':
    '⚠ Could not restore diaries: not enough storage on device',
  '⚠ Не удалось восстановить фото веса': '⚠ Could not restore weight photos',
  '⚠ Не удалось восстановить фото отчётов': '⚠ Could not restore report photos',

  // ── Виджет «Сегодня» и рутинг ──
  '🎉 Все дневники заполнены на сегодня!': '🎉 All diaries filled for today!',
  'Темп:': 'Pace:',

  // ── Кросс-аналитика ──
  '🔗 Кросс-аналитика + тренд (r≥0.4)': '🔗 Cross-analysis + trend (r≥0.4)',
  'АД тренд:': 'BP trend:',
  'Вес Δ': 'Weight Δ',
  'r≥0.4 — порог умеренной связи': 'r≥0.4 — moderate correlation threshold',
  сильная: 'strong',
  умеренная: 'moderate',

  // ── Секции и поиск ──
  'Встроенные дневники': 'Built-in diaries',
  '6 дневников: сон, давление, вес и замеры, инъекции, здоровье, кардио':
    '6 diaries: sleep, blood pressure, weight & measurements, injections, health, cardio',
  'Быстрая навигация по дневникам': 'Quick diary navigation',
  'Быстро добавить': 'Quick add',
  'Скрыть быстрое добавление': 'Hide quick add',
  'Быстрое добавление записи': 'Quick entry add',
  'Поиск дневника…': 'Search diaries…',
  'Поиск дневника': 'Search diaries',
  'Очистить поиск': 'Clear search',
  'Ничего не найдено': 'Nothing found',
  'Сбросить поиск': 'Reset search',
  Данные: 'Data',
  'Импорт, экспорт и сброс всех дневников': 'Import, export and reset of all diaries',
  '📤 Экспорт всех дневников (JSON)': '📤 Export all diaries (JSON)',
  'Печать / HTML (PDF через печать)': 'Print / HTML (PDF via print)',
  'Импорт файла': 'Import file',
  '📥 Импорт': '📥 Import',
  'Подтвердить сброс': 'Confirm reset',
  'Сбросить всё': 'Reset all',
  'Отмена сброса': 'Cancel reset',
  'Подтверждение сброса дневников': 'Confirm diary reset',
  'Удалить ВСЕ записи ВСЕХ встроенных дневников? Сразу после сброса доступна отмена (undo). Подтверждение автоматически отменится через 5 секунд.':
    'Delete ALL entries from ALL built-in diaries? Undo is available right after the reset. The confirmation is cancelled automatically after 5 seconds.',
  'Подтверждение импорта дневников': 'Confirm diary import',
  'Объединить цели и импортировать': 'Merge goals and import',
  'Заменить цели и импортировать': 'Replace goals and import',
  Импортировать: 'Import',
  'Отмена импорта': 'Cancel import',
  'Дневники в других блоках': 'Diaries in other sections',
  'Быстрый переход к дневнику нужного блока (с подтверждением)':
    'Quick jump to a diary in another section (with confirmation)',

  // ── Ошибки импорта ──
  'Корень не объект': 'Root is not an object',
  'Отсутствует поле diaries': 'Missing diaries field',
  'Неверная структура': 'Invalid structure',
  'неверный формат': 'invalid format',
  '❌ Ошибка импорта: не удалось прочитать файл': '❌ Import error: could not read the file',
  '📥 Дневники импортированы': '📥 Diaries imported',
  'архив сна': 'sleep archive',
  сон: 'sleep',
  'архив АД': 'BP archive',
  давление: 'blood pressure',
  'архив инъекций': 'injection archive',
  инъекции: 'injections',
  симптомы: 'symptoms',
  боль: 'pain',
  нейро: 'neuro',
  акне: 'acne',
  гематология: 'hematology',
  'архив здоровья': 'health archive',
  здоровье: 'health',
  'архив кардио': 'cardio archive',
  кардио: 'cardio',
  'расписание инъекций': 'injection schedule',
  'цели сна': 'sleep goals',
  'метрики дня': 'daily metrics',
  'архив веса': 'weight archive',
  'скрытые алерты АД': 'dismissed BP alerts',
  'заметки отчёта': 'report notes',
  цели: 'goals',
  вес: 'weight',
  'цели профиля': 'profile goals',

  // ── Ссылки на другие блоки ──
  'Дневник питания': 'Nutrition diary',
  'Питание: КБЖУ, приёмы, анализ рациона': 'Nutrition: macros, meals, diet analysis',
  'Журнал тренировок': 'Workout log',
  'Тренировочный дневник со снарядами': 'Training diary with equipment',
  'Мой курс': 'My cycle',
  'Текущий курс, фазы, дозировки': 'Current cycle, phases, dosages',
  'Дневник поддержки': 'Support diary',
  'Приём БАДов, протоколы, побочки': 'Supplement intake, protocols, side effects',
  Анализы: 'Labs',
  'Результаты лабораторных исследований': 'Lab test results',
  'Тренер-отчёт': 'Coach report',
  'Анализ тренировок, прогрессии': 'Training and progression analysis',
  'Фарма-отчёт': 'Pharma report',
  'Курс, фазы, перекрёстные риски': 'Cycle, phases, cross-risks',
  'Врач-отчёт': 'Doctor report',
  'Анализы: отклонения, динамика': 'Labs: deviations, trends',
  'Отчёт по питанию': 'Nutrition report',
  'КБЖУ за день/неделю/месяц': 'Macros for day/week/month',
  'Отчёт поддержки': 'Support report',
  'Совместимость, побочки': 'Compatibility, side effects',
  'Отчёт по рискам': 'Risk report',
  'Риск по системам органов': 'Organ-system risk',
  'Кастомный отчёт': 'Custom report',
  'Сводный отчёт по разделам': 'Summary report by sections',
};

const Ld = (locale: Locale, ru: string, en?: string): string => pick(locale, ru, en ?? DIARIES_EN[ru] ?? ru);
const daysWord = (locale: Locale, n: number): string => pick(locale, 'дн.', n === 1 ? 'day' : 'days');

/* ── Типы для встроенных дневников ── */

const SLEEP_DIARY_KEY = 'he_sleep_diary';
interface SleepEntry {
  date: string;
  hours: number;
  quality: number;
  awakenings: number;
  bedtime: string;
  wakeTime: string;
  notes?: string;
}
const BP_DIARY_KEY = 'he_bp_diary';
/** Архив переполнения дневника АД (записи старше 1000) — см. core/bp-hr-data. */
const BP_DIARY_ARCHIVE_KEY = 'he_bp_diary_archive';
interface BPEntry {
  id?: string;
  date: string;
  timestamp?: number;
  systolic: number;
  diastolic: number;
  hr?: number;
  pulse?: number;
  timeOfDay?: string;
  arm?: 'left' | 'right' | string;
  position?: 'sitting' | 'lying' | 'standing' | string;
  symptoms?: string[];
  medicationTaken?: boolean;
  notes?: string;
}
const INJECTION_DIARY_KEY = 'he_injection_diary';
/** Архив переполнения дневника инъекций (записи старше 365) — см. injection-diary.engine. */
const INJECTION_DIARY_ARCHIVE_KEY = 'he_injection_diary_archive';
interface InjectionEntry {
  date: string;
  substance: string;
  dose: string;
  zone: string;
  side: 'left' | 'right';
  volumeMl: number;
  needleGauge: string;
  technique: string;
  painLevel: number;
  pipLevel: number;
  swelling: number;
  redness: boolean;
  lump: boolean;
  bruise: boolean;
  fever?: boolean;
  notes?: string;
}
const SYMPTOMS_DIARY_KEY = 'he_symptoms_diary';
export interface SymptomEntry {
  date: string;
  name: string;
  severity: 1 | 2 | 3 | 4 | 5;
  duration?: string;
  notes?: string;
}
const PAIN_DIARY_KEY = 'he_pain_diary';
export interface PainEntry {
  date: string;
  zones: Record<string, number>;
  totalScore: number;
  notes?: string;
}
const NEURO_DIARY_KEY = 'he_neuro_diary';
export interface NeuroEntry {
  date: string;
  symptoms: Record<string, boolean>;
  totalScore: number;
  notes?: string;
}
const ACNE_DIARY_KEY = 'he_acne_diary';
export interface AcneEntry {
  date: string;
  areas: Record<string, number>;
  totalScore: number;
  notes?: string;
}
const HEMATO_DIARY_KEY = 'he_hemato_diary';
export interface HematoEntry {
  date: string;
  symptoms: Record<string, boolean>;
  totalScore: number;
  notes?: string;
}
const HEALTH_DIARY_KEY = 'he_health_diary';

interface BuiltInDiaryRow {
  key: DiaryKey;
  count: number;
  last: string;
}

/* ── Хелперы localStorage (единый слой — diary-storage.ts) ── */

function loadDiary<T>(key: string): T[] {
  return readDiaryEntries<T>(key);
}
function toastSaveFailed(locale: Locale = 'ru'): void {
  toastStore.error(
    pick(
      locale,
      '⚠ Не удалось сохранить запись: недостаточно места на устройстве',
      '⚠ Could not save entry: not enough storage on device',
    ),
  );
}

function saveDiary<T>(key: string, data: T[], silent = false): boolean {
  let ok: unknown = false;
  try {
    ok = saveDiaryEntries<T>(key, data);
  } catch {
    ok = false;
  }
  if (ok === false) {
    if (!silent) toastSaveFailed();
    return false;
  }
  return true;
}

function toastWeightSaveError(locale: Locale = 'ru'): void {
  toastStore.error(
    pick(
      locale,
      '⚠ Не удалось сохранить вес: недостаточно места на устройстве',
      '⚠ Could not save weight: not enough storage on device',
    ),
  );
}

const CARDIO_KEY = 'he_cardio_sessions';
/** Архив переполнения дневника кардио (записи старше 500) — см. lms/cardio-diary.engine. */
const CARDIO_ARCHIVE_KEY = 'he_cardio_sessions_archive';
const DAILY_METRICS_KEY = 'he_daily_metrics';
const WEIGHT_ARCHIVE_KEY = 'he_weight_log_archive';
const BP_ALERTS_KEY = 'he_bp_alerts_dismissed';
const REPORT_NOTES_KEY = 'he_comprehensive_report_notes';

/** Запись JSON-значения в localStorage с честным результатом (без silent catch). */
function writeJson(key: string, value: unknown): boolean {
  try {
    const json = JSON.stringify(value);
    localStorage.setItem(key, json);
    return localStorage.getItem(key) === json;
  } catch {
    return false;
  }
}

/** Core BPEntry → локальная UI-форма записи АД (pulse = hr для совместимости). */
function coreBpToUi(entry: CoreBPEntry): BPEntry {
  return {
    id: entry.id,
    date: entry.date,
    timestamp: entry.timestamp,
    systolic: entry.systolic,
    diastolic: entry.diastolic,
    hr: entry.hr,
    pulse: entry.hr,
    timeOfDay: entry.timeOfDay,
    arm: entry.arm,
    position: entry.position,
    symptoms: entry.symptoms,
    medicationTaken: entry.medicationTaken,
    notes: entry.notes,
  };
}

function snapshotKeys(keys: string[]): Record<string, string | null> {
  const snap: Record<string, string | null> = {};
  for (const k of keys) {
    try {
      snap[k] = localStorage.getItem(k);
    } catch {
      snap[k] = null;
    }
  }
  return snap;
}

function restoreKeys(snap: Record<string, string | null>): void {
  for (const [k, v] of Object.entries(snap)) {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  }
}

function snapshotSessionKeys(keys: string[]): Record<string, string | null> {
  const snap: Record<string, string | null> = {};
  for (const k of keys) {
    try {
      snap[k] = sessionStorage.getItem(k);
    } catch {
      snap[k] = null;
    }
  }
  return snap;
}

function restoreSessionKeys(snap: Record<string, string | null>): void {
  for (const [k, v] of Object.entries(snap)) {
    try {
      if (v === null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  }
}

function readRawKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function restoreRawKey(key: string, raw: string | null): void {
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch {
    /* ignore */
  }
}

/** Атомарно вернуть raw-снимок live+архива инъекций с read-back и откатом при сбое. */
function restoreInjectionSnapshot(diaryRaw: string | null, archiveRaw: string | null): boolean {
  const pairs: [string, string | null][] = [
    [INJECTION_DIARY_KEY, diaryRaw],
    [INJECTION_DIARY_ARCHIVE_KEY, archiveRaw],
  ];
  const baseline: [string, string | null][] = pairs.map(([key]) => [key, readRawKey(key)]);
  for (const [key, raw] of pairs) {
    try {
      if (raw === null) {
        if (localStorage.getItem(key) !== null) localStorage.removeItem(key);
      } else if (localStorage.getItem(key) !== raw) {
        localStorage.setItem(key, raw);
      }
      if (localStorage.getItem(key) !== raw) throw new Error('read-back');
    } catch {
      for (const [rollbackKey, rollbackRaw] of baseline) restoreRawKey(rollbackKey, rollbackRaw);
      return false;
    }
  }
  return true;
}

/** Восстановить raw-снимок ключей сна READ-BACK проверкой (для undo/отката). */
function restoreSleepSnapshot(diaryRaw: string | null, archiveRaw: string | null): boolean {
  // Восстанавливаем ключи независимо: при квоте setItem живого ключа может
  // бросить, но архив (который пишется первым) всё равно обязан откатиться.
  const pairs: [string, string | null][] = [
    [SLEEP_DIARY_KEY, diaryRaw],
    [SLEEP_DIARY_ARCHIVE_KEY, archiveRaw],
  ];
  let ok = true;
  for (const [key, raw] of pairs) {
    try {
      if (raw === null) {
        if (localStorage.getItem(key) !== null) localStorage.removeItem(key);
      } else if (localStorage.getItem(key) !== raw) {
        localStorage.setItem(key, raw);
      }
      if (localStorage.getItem(key) !== raw) ok = false;
    } catch {
      ok = false;
    }
  }
  return ok;
}

/**
 * Честное сохранение сна из quick-add: доменный лимит 2000 + архив переполнения
 * (saveSleepEntries), нормализация DESC как в SleepDiary, read-back проверка
 * и откат обоих ключей при любом сбое (включая сбой записи архива/основного ключа).
 */
function commitSleepEntriesFromQuickAdd(entries: SleepEntry[]): SleepEntry[] | null {
  const prevDiaryRaw = readRawKey(SLEEP_DIARY_KEY);
  const prevArchiveRaw = readRawKey(SLEEP_DIARY_ARCHIVE_KEY);
  const ordered = [...entries]
    .filter((e): e is SleepEntry => !!e && typeof e === 'object' && typeof e.date === 'string')
    .sort((a, b) => b.date.localeCompare(a.date));
  const expectedLive = ordered.slice(0, SLEEP_DIARY_CAP);
  const overflow = ordered.slice(SLEEP_DIARY_CAP);
  try {
    if (!saveSleepEntries(ordered as any, { silent: true })) throw new Error('sleep save failed');
    const stored = loadDiary<SleepEntry>(SLEEP_DIARY_KEY);
    if (stored.length !== expectedLive.length) throw new Error('sleep read-back length');
    for (let i = 0; i < expectedLive.length; i++) {
      if (stored[i]?.date !== expectedLive[i].date) throw new Error('sleep read-back order');
    }
    const archive = loadDiary<{ date?: unknown }>(SLEEP_DIARY_ARCHIVE_KEY);
    const archiveDates = new Set(archive.filter((e) => e && typeof e.date === 'string').map((e) => e.date as string));
    for (const e of overflow) {
      if (!archiveDates.has(e.date)) throw new Error('sleep archive lost overflow');
    }
    let prevArchive: unknown = null;
    try {
      prevArchive = prevArchiveRaw ? JSON.parse(prevArchiveRaw) : null;
    } catch {
      prevArchive = null;
    }
    if (Array.isArray(prevArchive)) {
      for (const e of prevArchive) {
        const date = e && typeof e === 'object' ? (e as { date?: unknown }).date : undefined;
        if (typeof date === 'string' && !archiveDates.has(date)) throw new Error('sleep archive lost entries');
      }
    }
    return stored;
  } catch {
    restoreSleepSnapshot(prevDiaryRaw, prevArchiveRaw);
    return null;
  }
}

/**
 * Честное сохранение инъекций из quick-add через checked-движок: порядок ASC
 * (как ждёт InjectionDiary: последняя запись — самая свежая), read-back проверка
 * и откат ключа при любом сбое.
 */
function commitInjectionEntriesFromQuickAdd(entries: InjectionEntry[]): InjectionEntry[] | null {
  const prevRaw = readRawKey(INJECTION_DIARY_KEY);
  const prevArchiveRaw = readRawKey(INJECTION_DIARY_ARCHIVE_KEY);
  const ordered = [...entries]
    .filter((e) => e && typeof e === 'object' && !!e.date && !!e.substance && !!e.zone)
    .sort((a, b) => a.date.localeCompare(b.date));
  const expected = ordered.slice(-INJECTION_DIARY_CAP);
  try {
    if (!replaceInjectionDiaryChecked(ordered as any)) throw new Error('injection save failed');
    const storedRaw = localStorage.getItem(INJECTION_DIARY_KEY);
    const stored: unknown = storedRaw ? JSON.parse(storedRaw) : [];
    if (!Array.isArray(stored) || stored.length !== expected.length) throw new Error('injection read-back length');
    const expectedLast = expected[expected.length - 1];
    if (expectedLast) {
      const storedLast = stored[stored.length - 1] as Partial<InjectionEntry> | undefined;
      if (
        !storedLast ||
        storedLast.date !== expectedLast.date ||
        storedLast.substance !== expectedLast.substance ||
        storedLast.dose !== expectedLast.dose
      ) {
        throw new Error('injection read-back tail');
      }
    }
    return stored as InjectionEntry[];
  } catch {
    // Движок мог успеть записать архив переполнения — откатываем оба ключа.
    restoreRawKey(INJECTION_DIARY_KEY, prevRaw);
    restoreRawKey(INJECTION_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    return null;
  }
}

/** Единый дневник здоровья: DESC, кап 365 + архив переполнения через движок (атомарно). */
function persistHealthEntries(entries: UnifiedHealthEntry[]): boolean {
  return saveUnifiedHealthEntries(entries);
}

/** Восстановить raw-снимок архива здоровья READ-BACK проверкой. */
function restoreHealthArchiveRaw(raw: string | null): boolean {
  restoreRawKey(UNIFIED_HEALTH_ARCHIVE_KEY, raw);
  return readRawKey(UNIFIED_HEALTH_ARCHIVE_KEY) === raw;
}

function diaryEntryTime(entry: { date: string; timestamp?: number }): number {
  return entry.timestamp ?? parseLocalIsoDate(entry.date)?.getTime() ?? 0;
}

function latestDiaryDate(arr: { date: string; timestamp?: number }[]): string {
  return [...arr].sort((a, b) => diaryEntryTime(b) - diaryEntryTime(a))[0]?.date || '';
}

/** Дней с последней записи по ЛОКАЛЬНОМУ календарю (parseLocalIsoDate/localIsoDate, без UTC-сдвига). */
export function daysSinceLast(arr: { date: string }[]): number | null {
  if (arr.length === 0) return null;
  const last = parseLocalIsoDate(latestDiaryDate(arr));
  const today = parseLocalIsoDate(localIsoDate());
  if (!last || !today) return null;
  return Math.round((today.getTime() - last.getTime()) / 86400000);
}

let undoTimer: ReturnType<typeof setTimeout> | null = null;

interface QuickLink {
  icon: string;
  label: string;
  target: string;
  color: string;
  desc?: string;
}

const Snackbar: React.FC<{ action: UndoAction | null; onUndo: () => void; onDismiss: () => void }> = ({
  action,
  onUndo,
  onDismiss,
}) => {
  const locale = useLocale();
  const L = (ru: string, en?: string): string => Ld(locale, ru, en);
  useEffect(() => {
    if (!action) return;
    if (undoTimer) clearTimeout(undoTimer);
    const remaining = Math.max(0, action.expiresAt - Date.now());
    undoTimer = setTimeout(onDismiss, remaining);
    return () => {
      if (undoTimer) {
        clearTimeout(undoTimer);
        undoTimer = null;
      }
    };
  }, [action, onDismiss]);
  if (!action) return null;
  const remaining = Math.max(0, action.expiresAt - Date.now());
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        left: 12,
        // Правый отступ под FAB (56px + 16px) и safe-area, чтобы плашка undo не перекрывалась.
        right: 'calc(12px + max(env(safe-area-inset-right, 0px), var(--tg-safe-right, 0px)) + 64px)',
        bottom:
          'calc(var(--nav-height, 68px) + max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px)) + 14px)',
        zIndex: 1100,
        maxWidth: 480,
        margin: '0 auto',
        background: 'rgba(22,22,28,0.92)',
        backdropFilter: 'blur(14px)',
        border: '1px solid rgba(255,255,255,0.14)',
        borderRadius: 16,
        padding: '10px 14px 8px',
        boxShadow: '0 14px 44px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06)',
        animation: 'snackbar-in 0.28s cubic-bezier(0.32, 0.72, 0.28, 1)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ flex: 1, color: '#fff', fontSize: 13, fontWeight: 600 }}>{action.label}</span>
        <button
          onClick={onUndo}
          style={{
            background: `linear-gradient(135deg, ${colors.primary}, ${withAlpha(colors.primary, 'cc')})`,
            border: 'none',
            color: 'var(--accent-contrast, #04120c)',
            padding: '10px 14px',
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
            minHeight: 44,
            boxShadow: `0 3px 12px ${withAlpha(colors.primary, '4d')}`,
            flexShrink: 0,
          }}
        >
          {L('↩ Отменить')}
        </button>
        <button
          onClick={onDismiss}
          aria-label={L('Закрыть уведомление')}
          style={{
            background: 'transparent',
            border: 'none',
            color: '#ffffff',
            fontSize: 18,
            cursor: 'pointer',
            minWidth: 44,
            minHeight: 44,
            flexShrink: 0,
          }}
        >
          ✕
        </button>
      </div>
      <div
        style={{
          height: 3,
          borderRadius: 999,
          background: 'rgba(255,255,255,0.07)',
          marginTop: 8,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            borderRadius: 999,
            background: `linear-gradient(90deg, ${colors.primary}, ${colors.blue})`,
            animation: `snackbar-shrink ${Math.max(200, remaining)}ms linear forwards`,
          }}
        />
      </div>
    </div>
  );
};

// Экспортированы для теста диплинков: каждая цель обязана быть в NAV_TARGETS (App).
export const QUICK_DIARY_LINKS: QuickLink[] = [
  {
    icon: '🍽',
    label: 'Дневник питания',
    target: 'nutrition-diary',
    color: colors.green,
    desc: 'Питание: КБЖУ, приёмы, анализ рациона',
  },
  {
    icon: '🏋️',
    label: 'Журнал тренировок',
    target: 'workout-log',
    color: colors.blue,
    desc: 'Тренировочный дневник со снарядами',
  },
  {
    icon: '💊',
    label: 'Мой курс',
    target: 'pharma-course',
    color: colors.warning,
    desc: 'Текущий курс, фазы, дозировки',
  },
  {
    icon: '🛡',
    label: 'Дневник поддержки',
    target: 'support-diary',
    color: colors.purple,
    desc: 'Приём БАДов, протоколы, побочки',
  },
  {
    icon: '🧪',
    label: 'Анализы',
    target: 'labs-diary',
    color: colors.teal,
    desc: 'Результаты лабораторных исследований',
  },
];

// Экспортированы для теста диплинков: каждая цель обязана быть в NAV_TARGETS (App).
export const QUICK_REPORT_LINKS: QuickLink[] = [
  {
    icon: '🏋️',
    label: 'Тренер-отчёт',
    target: 'training-analytics',
    color: colors.blue,
    desc: 'Анализ тренировок, прогрессии',
  },
  {
    icon: '💊',
    label: 'Фарма-отчёт',
    target: 'pharma-reports',
    color: colors.warning,
    desc: 'Курс, фазы, перекрёстные риски',
  },
  {
    icon: '🩺',
    label: 'Врач-отчёт',
    target: 'labs-reports',
    color: colors.danger,
    desc: 'Анализы: отклонения, динамика',
  },
  {
    icon: '🍽',
    label: 'Отчёт по питанию',
    target: 'nutrition-reports',
    color: colors.green,
    desc: 'КБЖУ за день/неделю/месяц',
  },
  {
    icon: '🛡',
    label: 'Отчёт поддержки',
    target: 'support-reports',
    color: colors.purple,
    desc: 'Совместимость, побочки',
  },
  { icon: '⚠️', label: 'Отчёт по рискам', target: 'risk-reports', color: '#f97316', desc: 'Риск по системам органов' },
  {
    icon: '📊',
    label: 'Кастомный отчёт',
    target: 'custom-report',
    color: colors.orange,
    desc: 'Сводный отчёт по разделам',
  },
];

/* ── QuickLinkRow (вынесен из тела компонента для предотвращения ре-маунта) ── */

const QuickLinkRow: React.FC<{ links: QuickLink[]; ariaLabel: string; onNavigate?: (s: string) => void }> = ({
  links,
  ariaLabel,
  onNavigate,
}) => {
  const locale = useLocale();
  const L = (ru: string, en?: string): string => Ld(locale, ru, en);
  return (
    <div
      role="navigation"
      aria-label={ariaLabel}
      className="pf-quicklinks"
      style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}
    >
      {links.map((link) => {
        const label = L(link.label);
        const desc = link.desc ? L(link.desc) : '';
        return (
          <button
            key={link.target}
            onClick={() => onNavigate?.(link.target)}
            aria-label={pick(locale, `Открыть ${label}: ${desc}`, `Open ${label}: ${desc}`)}
            className="pf-quicklink"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '13px 14px',
              borderRadius: 16,
              cursor: 'pointer',
              textAlign: 'left',
              minHeight: 64,
              background: `linear-gradient(135deg, ${link.color}1c, ${link.color}08)`,
              border: `1px solid ${link.color}45`,
              color: colors.text,
              boxShadow: '0 6px 18px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.06)',
              transition: 'transform 0.15s, box-shadow 0.15s, background 0.15s',
              position: 'relative',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = `${link.color}26`;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = `linear-gradient(135deg, ${link.color}1c, ${link.color}08)`;
            }}
          >
            <div
              aria-hidden="true"
              style={{
                width: 40,
                height: 40,
                borderRadius: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: `linear-gradient(135deg, ${link.color}35, ${link.color}12)`,
                border: `1px solid ${link.color}45`,
                boxShadow: `0 4px 12px ${link.color}26, inset 0 1px 0 rgba(255,255,255,0.12)`,
                fontSize: 19,
                flexShrink: 0,
                color: '#fff',
              }}
            >
              {link.icon}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff', letterSpacing: '-0.1px' }}>{label}</div>
              {desc && (
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 3, lineHeight: 1.4 }}>
                  {desc}
                </div>
              )}
            </div>
            <span
              aria-hidden="true"
              style={{
                width: 30,
                height: 30,
                borderRadius: 10,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: `${link.color}16`,
                border: `1px solid ${link.color}30`,
                color: '#fff',
                fontSize: 14,
                fontWeight: 800,
              }}
            >
              →
            </span>
          </button>
        );
      })}
    </div>
  );
};

/* ── Главный компонент ── */

export const ProfileDiariesTab: React.FC<{
  onNavigate?: (screen: string) => void;
  initialView?: string;
}> = ({ onNavigate, initialView }) => {
  useProfileRefresh();
  const locale = useLocale();
  const units = getProfileUnits();
  const L = (ru: string, en?: string): string => Ld(locale, ru, en);
  const diaryTitle = (key: string): string => L(DIARY_META[key]?.title ?? key);
  const formatWeightL = (kg: number): string => {
    const raw = formatWeight(kg, units);
    return locale === 'en' ? raw.replace(/кг$/, 'kg') : raw;
  };
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeDiary, setActiveDiary] = useState<DiaryKey | null>(() => resolveInitialDiaryView(initialView));

  useEffect(() => {
    setActiveDiary(resolveInitialDiaryView(initialView));
  }, [initialView]);

  const [sleepEntries, setSleepEntries] = useState<SleepEntry[]>([]);
  const [bpEntries, setBpEntries] = useState<BPEntry[]>([]);
  const [injectionEntries, setInjectionEntries] = useState<InjectionEntry[]>([]);
  const [symptomEntries, setSymptomEntries] = useState<SymptomEntry[]>([]);
  const [painEntries, setPainEntries] = useState<PainEntry[]>([]);
  const [neuroEntries, setNeuroEntries] = useState<NeuroEntry[]>([]);
  const [acneEntries, setAcneEntries] = useState<AcneEntry[]>([]);
  const [hematoEntries, setHematoEntries] = useState<HematoEntry[]>([]);
  const [healthEntries, setHealthEntries] = useState<UnifiedHealthEntry[]>([]);
  const [weights, setWeights] = useState<ReturnType<typeof getWeightLog>>([]);
  const [cardioLog, setCardioLog] = useState<ReturnType<typeof loadCardioLog>>([]);

  const [addSleepOpen, setAddSleepOpen] = useState(false);
  const [addBPOpen, setAddBPOpen] = useState(false);
  const [addInjectionOpen, setAddInjectionOpen] = useState(false);
  const [addHealthOpen, setAddHealthOpen] = useState(false);
  const [addBodyMeasurementsOpen, setAddBodyMeasurementsOpen] = useState(false);
  const [addWeightOpen, setAddWeightOpen] = useState(false);
  const [addCardioOpen, setAddCardioOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [undoQueue, setUndoQueue] = useState<UndoAction[]>([]);
  /** Двухшаговое подтверждение сброса дневников (без нативного confirm). */
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const resetConfirmDialogRef = useRef<HTMLDivElement | null>(null);
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null);
  /** Авто-снятие подтверждения сброса через 5 с: случайный первый клик не «заряжает» сброс навсегда. */
  const RESET_CONFIRM_DISARM_MS = 5000;
  const resetDisarmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearResetDisarmTimer = () => {
    if (resetDisarmTimerRef.current !== null) {
      clearTimeout(resetDisarmTimerRef.current);
      resetDisarmTimerRef.current = null;
    }
  };
  const armResetConfirm = () => {
    clearResetDisarmTimer();
    setResetConfirmOpen(true);
    resetDisarmTimerRef.current = setTimeout(() => {
      resetDisarmTimerRef.current = null;
      setResetConfirmOpen(false);
    }, RESET_CONFIRM_DISARM_MS);
  };
  const disarmResetConfirm = () => {
    clearResetDisarmTimer();
    setResetConfirmOpen(false);
  };
  useEffect(
    () => () => {
      if (resetDisarmTimerRef.current !== null) {
        clearTimeout(resetDisarmTimerRef.current);
        resetDisarmTimerRef.current = null;
      }
    },
    [],
  );
  // Подтверждение сброса — alertdialog: переводим фокус в него при открытии и
  // возвращаем на кнопку «Сбросить всё» при отмене/подтверждении/авто-снятии.
  useEffect(() => {
    if (!resetConfirmOpen) return;
    resetConfirmDialogRef.current?.focus();
    return () => {
      const trigger = resetTriggerRef.current;
      if (trigger && trigger.isConnected) trigger.focus();
    };
  }, [resetConfirmOpen]);
  /** Подтверждение импорта: файл провалидирован, ждём явного выбора merge/replace. */
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    diaries: Record<string, unknown[]>;
    reportNotes?: string;
    goals?: Record<string, unknown>;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  /** Поколение операций с фото/дневниками: undo-восстановление фото
   *  прерывается, если после него начался новый сброс или новое undo. */
  const resetPhotoGeneration = React.useRef(0);
  /** Очередь операций с фото (сброс/undo), чтобы они не перемешивались. */
  const photoOpChain = React.useRef<Promise<void>>(Promise.resolve());
  const enqueuePhotoOp = (op: () => Promise<void>): Promise<void> => {
    const next = photoOpChain.current.then(op, op);
    photoOpChain.current = next.catch(() => {});
    return next;
  };

  useEffect(() => {
    if (!activeDiary && !quickAddOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Окно активного дневника само обрабатывает Escape (и вложенные слои: меню/модалки).
      if (quickAddOpen) setQuickAddOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDiary, quickAddOpen]);

  const anyQuickAddModalOpen =
    addSleepOpen ||
    addBPOpen ||
    addInjectionOpen ||
    addHealthOpen ||
    addBodyMeasurementsOpen ||
    addWeightOpen ||
    addCardioOpen;

  useAndroidBackHandler(!!activeDiary || anyQuickAddModalOpen || quickAddOpen, () => {
    if (quickAddOpen) {
      setQuickAddOpen(false);
      return;
    }
    if (anyQuickAddModalOpen) {
      setAddSleepOpen(false);
      setAddBPOpen(false);
      setAddInjectionOpen(false);
      setAddHealthOpen(false);
      setAddBodyMeasurementsOpen(false);
      setAddWeightOpen(false);
      setAddCardioOpen(false);
      return;
    }
    if (activeDiary) closeActiveDiary();
  });

  const ROUTINE_KEY = PROFILE_ROUTINE_SESSION_KEY;
  const [routine, setRoutine] = useState<ActiveRoutine | null>(() => {
    try {
      return migrateLegacyRoutine(sessionStorage.getItem(ROUTINE_KEY));
    } catch {
      return null;
    }
  });
  /** Рутинг персистентен: переживает переключение вкладок и перезагрузку. */
  const setRoutinePersist = (r: ActiveRoutine | null) => {
    setRoutine(r);
    try {
      if (r) sessionStorage.setItem(ROUTINE_KEY, JSON.stringify(r));
      else sessionStorage.removeItem(ROUTINE_KEY);
    } catch {}
  };
  const routineTotal = routine ? ROUTINE_STEPS[routine.kind].length : 0;
  const routineIdx = routine ? Math.max(0, routineStepIndex(routine.kind, routine.step)) : 0;

  /** Завершить текущий шаг рутинга: сохранить, перейти к следующему (открыв его) или закрыть. */
  const advanceRoutine = () => {
    if (!routine) return;
    const next = routineNextStep(routine.kind, routine.step);
    const r = next ? { kind: routine.kind, step: next } : null;
    setRoutinePersist(r);
    if (r) openRoutineStepModal(r);
  };
  /** Открыть модалку текущего шага рутинга. */
  const openRoutineStepModal = (r: ActiveRoutine) => {
    if (r.step === 'sleep') setAddSleepOpen(true);
    else if (r.step === 'bp') setAddBPOpen(true);
    else if (r.step === 'weight') setAddBodyMeasurementsOpen(true);
    else if (r.step === 'health') setAddHealthOpen(true);
  };
  const routineUndoLabel = (action: string) =>
    routine ? `${L(ROUTINE_KIND_LABELS[routine.kind])} · ${L(ROUTINE_STEP_LABELS[routine.step])}: ${action}` : action;

  const pushUndo = (label: string, undo: () => void) => {
    setUndoQueue((q) => pushUndoAction(q, label, undo));
  };
  const dismissTopUndoAction = () => {
    setUndoQueue((q) => dismissTopUndo(q));
  };
  const applyTopUndo = () => {
    const top = topUndo(undoQueue);
    if (!top) return;
    top.undo();
    dismissTopUndoAction();
  };

  /**
   * Честное сохранение веса: состояние, undo и шаг рутинга меняются только
   * после успешной записи. При ошибке — тост и прежнее состояние без undo.
   */
  const commitWeightSave = async (entry: any): Promise<boolean> => {
    const prev = getWeightLog() || [];
    const replaced = prev.some((x) => x.date === entry.date);
    const updated = [...prev.filter((x) => x.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date));
    const routineAtWeight = routine?.step === 'weight';
    const label = routineAtWeight
      ? routineUndoLabel(L('вес записан'))
      : replaced
        ? L('Запись веса обновлена')
        : L('Запись веса добавлена');
    try {
      await saveWeightLog(updated);
    } catch {
      toastWeightSaveError(locale);
      return false;
    }
    setWeights(updated);
    pushUndo(label, () => {
      setWeights(prev);
      void saveWeightLog(prev).catch(() => toastWeightSaveError(locale));
    });
    if (routineAtWeight) advanceRoutine();
    return true;
  };

  /** Честная запись АД: checked-вариант не врёт при quota и оставляет старые данные целыми. */
  const writeBpEntries = (entries: CoreBPEntry[]): CoreBPEntry[] | null => {
    const ordered = commitBpEntriesChecked(entries);
    if (!ordered) {
      toastSaveFailed(locale);
      return null;
    }
    return ordered;
  };

  const persistCardio = (entries: unknown[]): boolean => {
    // Через движок: live ≤500, overflow — в архив, атомарно с откатом при квоте.
    if (!replaceCardioLogChecked(entries as any)) {
      toastSaveFailed(locale);
      return false;
    }
    return true;
  };

  /** Атомарная запись здоровья + связанных дневников с откатом при сбое. */
  const writeHealthSet = (next: {
    unified: UnifiedHealthEntry[];
    pain?: PainEntry[];
    neuro?: NeuroEntry[];
    acne?: AcneEntry[];
    hemato?: HematoEntry[];
    symptoms?: SymptomEntry[];
  }): boolean => {
    const rawSnap = snapshotKeys([
      HEALTH_DIARY_KEY,
      UNIFIED_HEALTH_ARCHIVE_KEY,
      PAIN_DIARY_KEY,
      NEURO_DIARY_KEY,
      ACNE_DIARY_KEY,
      HEMATO_DIARY_KEY,
      SYMPTOMS_DIARY_KEY,
    ]);
    let ok = persistHealthEntries(next.unified);
    if (ok && next.pain) ok = saveDiary(PAIN_DIARY_KEY, next.pain, true);
    if (ok && next.neuro) ok = saveDiary(NEURO_DIARY_KEY, next.neuro, true);
    if (ok && next.acne) ok = saveDiary(ACNE_DIARY_KEY, next.acne, true);
    if (ok && next.hemato) ok = saveDiary(HEMATO_DIARY_KEY, next.hemato, true);
    if (ok && next.symptoms) ok = saveDiary(SYMPTOMS_DIARY_KEY, next.symptoms, true);
    if (!ok) {
      restoreKeys(rawSnap);
      toastSaveFailed(locale);
      return false;
    }
    return true;
  };

  const setAddXxxOpenForKey = (key: DiaryKey) => {
    if (key === 'sleep') setAddSleepOpen(true);
    else if (key === 'bp') setAddBPOpen(true);
    else if (key === 'weight' || key === 'measurements') setAddBodyMeasurementsOpen(true);
    else if (key === 'injection') setAddInjectionOpen(true);
    else if (key === 'cardio') setActiveDiary('cardio');
    else if (
      key === 'health' ||
      key === 'symptoms' ||
      key === 'pain' ||
      key === 'neuro' ||
      key === 'acne' ||
      key === 'hemato'
    )
      setAddHealthOpen(true);
  };

  interface DiaryGoals {
    sleepHours: number;
    weightKg: number;
    systolicTarget: number;
  }
  const GOALS_KEY = 'he_diary_goals';
  const [goals, setGoals] = useState<DiaryGoals>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(GOALS_KEY) || '{}');
      return {
        sleepHours: Number(raw.sleepHours) || 0,
        weightKg: Number(raw.weightKg) || 0,
        systolicTarget: Number(raw.systolicTarget) || 0,
      };
    } catch {
      return { sleepHours: 0, weightKg: 0, systolicTarget: 0 };
    }
  });
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const readStoredGoalsObject = (): Record<string, unknown> => {
    try {
      const raw = JSON.parse(localStorage.getItem(GOALS_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

  /** Двусторонняя синхронизация sleepHours ↔ he_sleep_goals.targetHours.
   *  sleepHours <= 0 снимает цель сна (targetHours удаляется), иначе SleepDiary
   *  продолжал бы показывать старую цель; запись проверяется read-back. */
  const syncSleepGoalHours = (sleepHours: number): boolean => {
    try {
      const raw = localStorage.getItem('he_sleep_goals');
      let parsed: unknown = {};
      if (raw) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = {};
        }
      }
      const sleepRaw =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
      if (Number.isFinite(sleepHours) && sleepHours > 0) {
        if (sleepRaw.targetHours === sleepHours) return true;
        return writeJson('he_sleep_goals', { ...sleepRaw, targetHours: sleepHours });
      }
      if (!('targetHours' in sleepRaw)) return true;
      const next = { ...sleepRaw };
      delete next.targetHours;
      if (Object.keys(next).length === 0) {
        localStorage.removeItem('he_sleep_goals');
        return localStorage.getItem('he_sleep_goals') === null;
      }
      return writeJson('he_sleep_goals', next);
    } catch {
      return false;
    }
  };

  function refresh() {
    try {
      const raw = JSON.parse(localStorage.getItem(GOALS_KEY) || '{}');
      setGoals({
        sleepHours: Number(raw.sleepHours) || 0,
        weightKg: Number(raw.weightKg) || 0,
        systolicTarget: Number(raw.systolicTarget) || 0,
      });
    } catch {}
    try {
      setSleepEntries(loadDiary<SleepEntry>(SLEEP_DIARY_KEY));
    } catch {}
    try {
      setBpEntries(getBpEntries().map(coreBpToUi));
    } catch {}
    try {
      setInjectionEntries(loadDiary<InjectionEntry>(INJECTION_DIARY_KEY));
    } catch {}
    try {
      setSymptomEntries(loadDiary<SymptomEntry>(SYMPTOMS_DIARY_KEY));
    } catch {}
    try {
      setPainEntries(loadDiary<PainEntry>(PAIN_DIARY_KEY));
    } catch {}
    try {
      setNeuroEntries(loadDiary<NeuroEntry>(NEURO_DIARY_KEY));
    } catch {}
    try {
      setAcneEntries(loadDiary<AcneEntry>(ACNE_DIARY_KEY));
    } catch {}
    try {
      setHematoEntries(loadDiary<HematoEntry>(HEMATO_DIARY_KEY));
    } catch {}
    try {
      setWeights(getWeightLog());
    } catch {}
    setHealthEntries(getUnifiedHealthEntries());
    setCardioLog(loadCardioLog());
  }

  /** Закрыть открытый дневник и перечитать цели/дневники из storage (без stale props). */
  function closeActiveDiary() {
    refresh();
    setActiveDiary(null);
  }

  useEffect(() => {
    refresh();
    const onRefresh = () => refresh();
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('storage', onRefresh);
    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('storage', onRefresh);
      window.removeEventListener('focus', onRefresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const lastDate = (arr: { date: string }[]): string => {
    if (arr.length === 0) return '';
    return latestDiaryDate(arr);
  };

  const getEntryArray = (key: DiaryKey): { date: string }[] => {
    if (key === 'sleep') return sleepEntries;
    if (key === 'bp') return bpEntries;
    if (key === 'weight' || key === 'measurements') return weights;
    if (key === 'cardio') return cardioLog;
    if (key === 'injection') return injectionEntries;
    if (
      key === 'health' ||
      key === 'symptoms' ||
      key === 'pain' ||
      key === 'neuro' ||
      key === 'acne' ||
      key === 'hemato'
    )
      return healthEntries;
    return [];
  };

  const todayEntry = (arr: { date: string }[]): boolean => {
    if (arr.length === 0) return false;
    return latestDiaryDate(arr) === todayIso();
  };

  const builtInDiaries: BuiltInDiaryRow[] = [
    { key: 'sleep', count: sleepEntries.length, last: lastDate(sleepEntries) },
    {
      key: 'bp',
      count: bpEntries.length,
      last: (() => {
        if (!bpEntries.length) return '';
        const latest = [...bpEntries].sort(
          (a, b) => (b.timestamp ?? new Date(b.date).getTime()) - (a.timestamp ?? new Date(a.date).getTime()),
        )[0];
        return `${latest.systolic}/${latest.diastolic}`;
      })(),
    },
    { key: 'weight', count: weights.length, last: lastDate(weights) },
    { key: 'injection', count: injectionEntries.length, last: lastDate(injectionEntries) },
    { key: 'health', count: healthEntries.length, last: healthEntries.length ? healthEntries[0].date : '' },
    { key: 'cardio', count: cardioLog.length, last: lastDate(cardioLog) },
  ];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredDiaries = builtInDiaries.filter(
    (d) =>
      !normalizedSearch ||
      diaryTitle(d.key).toLowerCase().includes(normalizedSearch) ||
      DIARY_META[d.key].title.toLowerCase().includes(normalizedSearch) ||
      d.last.toLowerCase().includes(normalizedSearch),
  );

  const exportAllDiaries = async () => {
    let sleepGoals: Record<string, unknown> = {};
    try {
      const raw = localStorage.getItem('he_sleep_goals');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) sleepGoals = parsed;
      }
    } catch {}
    if (Object.keys(sleepGoals).length === 0 && goals.sleepHours > 0) {
      sleepGoals = { targetHours: goals.sleepHours };
    }
    // Кардио экспортируем целиком из хранилища (без молчаливого капа 500).
    const cardioForExport = (() => {
      try {
        const raw = JSON.parse(localStorage.getItem(CARDIO_KEY) || 'null');
        return Array.isArray(raw) ? raw : cardioLog;
      } catch {
        return cardioLog;
      }
    })();
    const reportNotes = (() => {
      try {
        return localStorage.getItem(REPORT_NOTES_KEY) || '';
      } catch {
        return '';
      }
    })();
    const payload: Record<string, any> = {
      version: 1,
      exportedAt: new Date().toISOString(),
      goals,
      diaries: {
        [SLEEP_DIARY_KEY]: sleepEntries,
        [BP_DIARY_KEY]: bpEntries,
        [INJECTION_DIARY_KEY]: injectionEntries,
        [HEALTH_DIARY_KEY]: healthEntries,
        [SYMPTOMS_DIARY_KEY]: symptomEntries,
        [PAIN_DIARY_KEY]: painEntries,
        [NEURO_DIARY_KEY]: neuroEntries,
        [ACNE_DIARY_KEY]: acneEntries,
        [HEMATO_DIARY_KEY]: hematoEntries,
        [WEIGHT_LOG_KEY]: weights,
        [CARDIO_KEY]: cardioForExport,
        he_injection_schedule: loadDiary<any>('he_injection_schedule'),
        he_sleep_goals: sleepGoals,
        [DAILY_METRICS_KEY]: loadDiary<any>(DAILY_METRICS_KEY),
        [WEIGHT_ARCHIVE_KEY]: loadDiary<any>(WEIGHT_ARCHIVE_KEY),
        [SLEEP_DIARY_ARCHIVE_KEY]: loadDiary<any>(SLEEP_DIARY_ARCHIVE_KEY),
        [INJECTION_DIARY_ARCHIVE_KEY]: loadDiary<any>(INJECTION_DIARY_ARCHIVE_KEY),
        [UNIFIED_HEALTH_ARCHIVE_KEY]: loadDiary<any>(UNIFIED_HEALTH_ARCHIVE_KEY),
        [BP_DIARY_ARCHIVE_KEY]: loadDiary<any>(BP_DIARY_ARCHIVE_KEY),
        [CARDIO_ARCHIVE_KEY]: loadDiary<any>(CARDIO_ARCHIVE_KEY),
        [BP_ALERTS_KEY]: loadDiary<string>(BP_ALERTS_KEY),
        [REPORT_NOTES_KEY]: reportNotes,
      },
    };
    const json = JSON.stringify(payload, null, 2);
    // АПК: <a download> в WebView не сохраняет — Documents + Share.
    const outcome = await saveTextFileApk(`diaries-${localIsoDate()}.json`, json, 'application/json;charset=utf-8');
    if (outcome === 'failed')
      toastStore.error(
        pick(locale, '⚠ Не удалось экспортировать дневники в JSON', '⚠ Could not export diaries to JSON'),
      );
    else
      toastStore.success(
        pick(
          locale,
          `${shareOutcomeText(outcome, locale)} · 📦 Все дневники экспортированы в JSON`,
          `${shareOutcomeText(outcome, locale)} · 📦 All diaries exported to JSON`,
        ),
      );
  };

  const exportAllDiariesPdf = () => {
    const html = buildDiariesExportHtml(
      {
        sleepEntries,
        bpEntries,
        weights,
        injectionEntries,
        healthEntries,
        cardioLog,
        sleepArchive: loadDiary<any>(SLEEP_DIARY_ARCHIVE_KEY),
        weightArchive: loadDiary<any>(WEIGHT_ARCHIVE_KEY),
        injectionArchive: loadDiary<any>(INJECTION_DIARY_ARCHIVE_KEY),
        healthArchive: loadDiary<any>(UNIFIED_HEALTH_ARCHIVE_KEY),
        bpArchive: loadDiary<any>(BP_DIARY_ARCHIVE_KEY),
        cardioArchive: loadDiary<any>(CARDIO_ARCHIVE_KEY),
        units,
      },
      { locale },
    );
    // АПК: window.open().print() заблокирован в WebView — html в файл + Share.
    void printHtmlApk(html, `diaries-${localIsoDate()}.html`)
      .then((outcome) => {
        if (outcome === 'failed')
          toastStore.error(
            pick(locale, '⚠ Не удалось открыть печать всех дневников', '⚠ Could not open print for all diaries'),
          );
        else
          toastStore.success(
            pick(
              locale,
              `${shareOutcomeText(outcome, locale)} · 🖨 Дневники: HTML готов`,
              `${shareOutcomeText(outcome, locale)} · 🖨 Diaries: HTML ready`,
            ),
          );
      })
      .catch(() =>
        toastStore.error(
          pick(locale, '⚠ Не удалось открыть печать всех дневников', '⚠ Could not open print for all diaries'),
        ),
      );
  };

  /** Валидация структуры импортируемых дневников — защита от битых данных. */
  const validateDiaryImport = (
    data: unknown,
  ): {
    valid: boolean;
    diaries: Record<string, unknown[]>;
    reportNotes?: string;
    goals?: Record<string, unknown>;
    error?: string;
  } => {
    if (!data || typeof data !== 'object') return { valid: false, diaries: {}, error: L('Корень не объект') };
    const d = data as Record<string, unknown>;
    if (!d.diaries || typeof d.diaries !== 'object')
      return { valid: false, diaries: {}, error: L('Отсутствует поле diaries') };
    const diaries = d.diaries as Record<string, unknown>;
    const validated: Record<string, unknown[]> = {};
    const arrayKeys = [
      SLEEP_DIARY_KEY,
      BP_DIARY_KEY,
      INJECTION_DIARY_KEY,
      HEALTH_DIARY_KEY,
      SYMPTOMS_DIARY_KEY,
      PAIN_DIARY_KEY,
      NEURO_DIARY_KEY,
      ACNE_DIARY_KEY,
      HEMATO_DIARY_KEY,
      WEIGHT_LOG_KEY,
      CARDIO_KEY,
      'he_injection_schedule',
      DAILY_METRICS_KEY,
      WEIGHT_ARCHIVE_KEY,
      SLEEP_DIARY_ARCHIVE_KEY,
      INJECTION_DIARY_ARCHIVE_KEY,
      UNIFIED_HEALTH_ARCHIVE_KEY,
      BP_DIARY_ARCHIVE_KEY,
      CARDIO_ARCHIVE_KEY,
      BP_ALERTS_KEY,
    ];
    for (const key of arrayKeys) {
      const val = diaries[key];
      if (val !== undefined && val !== null) {
        if (!Array.isArray(val))
          return {
            valid: false,
            diaries: {},
            error: pick(locale, `Поле ${key} должно быть массивом`, `Field ${key} must be an array`),
          };
        validated[key] = val;
      }
    }
    let reportNotes: string | undefined;
    if (diaries[REPORT_NOTES_KEY] !== undefined && diaries[REPORT_NOTES_KEY] !== null) {
      if (typeof diaries[REPORT_NOTES_KEY] !== 'string')
        return {
          valid: false,
          diaries: {},
          error: pick(locale, `${REPORT_NOTES_KEY} должен быть строкой`, `${REPORT_NOTES_KEY} must be a string`),
        };
      reportNotes = diaries[REPORT_NOTES_KEY] as string;
    }
    if (diaries['he_sleep_goals'] !== undefined && diaries['he_sleep_goals'] !== null) {
      if (typeof diaries['he_sleep_goals'] !== 'object')
        return {
          valid: false,
          diaries: {},
          error: L('he_sleep_goals должен быть объектом', 'he_sleep_goals must be an object'),
        };
      validated['he_sleep_goals'] = [diaries['he_sleep_goals'] as unknown] as unknown as unknown[];
    }
    let goals: Record<string, unknown> | undefined;
    if (d.goals !== undefined && d.goals !== null) {
      if (typeof d.goals !== 'object')
        return { valid: false, diaries: {}, error: L('goals должен быть объектом', 'goals must be an object') };
      goals = d.goals as Record<string, unknown>;
    }
    return { valid: true, diaries: validated, reportNotes, goals };
  };

  /** Шаг 1 импорта: прочитать файл, провалидировать и показать подтверждение (без записи). */
  const prepareImport = (file: File) => {
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result || ''));
        const validation = validateDiaryImport(raw);
        if (!validation.valid) throw new Error(validation.error || L('Неверная структура'));
        setPendingImport({
          fileName: file.name || 'diaries.json',
          diaries: validation.diaries,
          reportNotes: validation.reportNotes,
          goals: validation.goals,
        });
      } catch (e) {
        const message =
          L('❌ Ошибка импорта: ', '❌ Import error: ') + (e instanceof Error ? e.message : L('неверный формат'));
        setPendingImport(null);
        setImportError(message);
        toastStore.error(message);
      }
    };
    reader.onerror = () => {
      const message = L('❌ Ошибка импорта: не удалось прочитать файл');
      setPendingImport(null);
      setImportError(message);
      toastStore.error(message);
    };
    reader.readAsText(file);
  };

  /** Шаг 2 импорта: подтверждённая запись с проверкой результата и откатом при сбое. */
  const applyImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport || importBusy) return;
    setImportBusy(true);
    const p = pendingImport;
    const d = p.diaries;
    const failures: string[] = [];
    const rawSnap = snapshotKeys([
      SLEEP_DIARY_KEY,
      BP_DIARY_KEY,
      INJECTION_DIARY_KEY,
      HEALTH_DIARY_KEY,
      SYMPTOMS_DIARY_KEY,
      PAIN_DIARY_KEY,
      NEURO_DIARY_KEY,
      ACNE_DIARY_KEY,
      HEMATO_DIARY_KEY,
      WEIGHT_LOG_KEY,
      CARDIO_KEY,
      'he_injection_schedule',
      'he_sleep_goals',
      DAILY_METRICS_KEY,
      WEIGHT_ARCHIVE_KEY,
      SLEEP_DIARY_ARCHIVE_KEY,
      INJECTION_DIARY_ARCHIVE_KEY,
      UNIFIED_HEALTH_ARCHIVE_KEY,
      BP_DIARY_ARCHIVE_KEY,
      CARDIO_ARCHIVE_KEY,
      BP_ALERTS_KEY,
      REPORT_NOTES_KEY,
      GOALS_KEY,
      'he_profile_v2',
    ]);
    const has = (key: string) => Array.isArray(d[key]);
    const arr = (key: string) => d[key] as unknown[];
    // Сон и АД — через доменные лимиты (2000 + архив / 1000), без усечения экспорта до 365.
    if (has(SLEEP_DIARY_ARCHIVE_KEY) && !writeJson(SLEEP_DIARY_ARCHIVE_KEY, arr(SLEEP_DIARY_ARCHIVE_KEY))) {
      failures.push('архив сна');
    }
    if (has(SLEEP_DIARY_KEY)) {
      const incoming = arr(SLEEP_DIARY_KEY);
      const validCount = incoming.filter((e: any) => e && typeof e === 'object' && typeof e.date === 'string').length;
      if (!saveSleepEntries(incoming as any, { silent: true })) {
        failures.push('сон');
      } else {
        const stored = loadDiary<SleepEntry>(SLEEP_DIARY_KEY);
        if (stored.length !== Math.min(validCount, SLEEP_DIARY_CAP)) failures.push('сон');
      }
    }
    // Архив АД пишем до живого ключа: движок добавит в него overflow из импорта.
    if (has(BP_DIARY_ARCHIVE_KEY) && !writeJson(BP_DIARY_ARCHIVE_KEY, arr(BP_DIARY_ARCHIVE_KEY))) {
      failures.push('архив АД');
    }
    if (has(BP_DIARY_KEY)) {
      const savedBp = commitBpEntriesChecked(arr(BP_DIARY_KEY) as CoreBPEntry[]);
      if (!savedBp) failures.push('давление');
      else if (getBpEntries().length !== savedBp.length) failures.push('давление');
    }
    // Архив инъекций пишем до живого ключа: если живой не влезет, откат вернёт оба.
    if (has(INJECTION_DIARY_ARCHIVE_KEY) && !writeJson(INJECTION_DIARY_ARCHIVE_KEY, arr(INJECTION_DIARY_ARCHIVE_KEY))) {
      failures.push('архив инъекций');
    }
    // Инъекции — через движок: ASC-порядок и overflow в архив вместо обрезки.
    if (has(INJECTION_DIARY_KEY) && !replaceInjectionDiaryChecked(arr(INJECTION_DIARY_KEY) as any)) {
      failures.push('инъекции');
    }
    const diaryTargets: [string, string][] = [
      [SYMPTOMS_DIARY_KEY, 'симптомы'],
      [PAIN_DIARY_KEY, 'боль'],
      [NEURO_DIARY_KEY, 'нейро'],
      [ACNE_DIARY_KEY, 'акне'],
      [HEMATO_DIARY_KEY, 'гематология'],
    ];
    for (const [key, label] of diaryTargets) {
      if (has(key) && !saveDiary(key, arr(key), true)) failures.push(label);
    }
    if (has(UNIFIED_HEALTH_ARCHIVE_KEY) && !writeJson(UNIFIED_HEALTH_ARCHIVE_KEY, arr(UNIFIED_HEALTH_ARCHIVE_KEY))) {
      failures.push('архив здоровья');
    }
    if (has(HEALTH_DIARY_KEY) && !persistHealthEntries(arr(HEALTH_DIARY_KEY) as UnifiedHealthEntry[]))
      failures.push('здоровье');
    // Архив кардио — до живого: движок сольёт overflow и откатит оба ключа при сбое.
    if (has(CARDIO_ARCHIVE_KEY) && !writeJson(CARDIO_ARCHIVE_KEY, arr(CARDIO_ARCHIVE_KEY))) {
      failures.push('архив кардио');
    }
    if (has(CARDIO_KEY) && !replaceCardioLogChecked(arr(CARDIO_KEY) as any)) failures.push('кардио');
    if (has('he_injection_schedule') && !writeJson('he_injection_schedule', arr('he_injection_schedule')))
      failures.push('расписание инъекций');
    if (
      has('he_sleep_goals') &&
      arr('he_sleep_goals').length > 0 &&
      !writeJson('he_sleep_goals', arr('he_sleep_goals')[0])
    )
      failures.push('цели сна');
    if (has(DAILY_METRICS_KEY) && !writeJson(DAILY_METRICS_KEY, arr(DAILY_METRICS_KEY))) failures.push('метрики дня');
    if (has(WEIGHT_ARCHIVE_KEY) && !writeJson(WEIGHT_ARCHIVE_KEY, arr(WEIGHT_ARCHIVE_KEY))) failures.push('архив веса');
    if (has(BP_ALERTS_KEY) && !writeJson(BP_ALERTS_KEY, arr(BP_ALERTS_KEY))) failures.push('скрытые алерты АД');
    if (p.reportNotes !== undefined) {
      let notesOk = true;
      try {
        localStorage.setItem(REPORT_NOTES_KEY, p.reportNotes);
      } catch {
        notesOk = false;
      }
      if (!notesOk) failures.push('заметки отчёта');
    }
    let newGoals: DiaryGoals | undefined;
    let goalMirror: { target: number | undefined; meta: WeightGoalMetaFields } | null = null;
    if (p.goals && typeof p.goals === 'object') {
      const pickGoal = (v: unknown): number | undefined =>
        typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
      // Свежие цели из storage, а не stale state компонента (например, после
      // внешней очистки/импорта): merge обязан опираться на реальное хранилище.
      const existingGoals = readStoredGoalsObject();
      newGoals =
        mode === 'merge'
          ? {
              sleepHours: pickGoal(existingGoals.sleepHours) ?? pickGoal(p.goals.sleepHours) ?? 0,
              weightKg: pickGoal(existingGoals.weightKg) ?? pickGoal(p.goals.weightKg) ?? 0,
              systolicTarget: pickGoal(existingGoals.systolicTarget) ?? pickGoal(p.goals.systolicTarget) ?? 0,
            }
          : {
              sleepHours: pickGoal(p.goals.sleepHours) ?? 0,
              weightKg: pickGoal(p.goals.weightKg) ?? 0,
              systolicTarget: pickGoal(p.goals.systolicTarget) ?? 0,
            };
      // Импорт целей не должен терять неизвестные ключи (waterMl и др.):
      // merge — сохраняем свои приоритетно, replace — заменяем известные, неизвестные из файла применяем.
      const importedGoals = p.goals as Record<string, unknown>;
      const unknownGoals =
        mode === 'merge' ? { ...importedGoals, ...existingGoals } : { ...existingGoals, ...importedGoals };
      const nextGoalsRaw: Record<string, unknown> = { ...unknownGoals, ...newGoals };
      // Метаданные цели по весу (startWeight/createdAt): не оставляем протухшие
      // ключи от прежней цели и не тащим метаданные импорта для другого target.
      //  • цель не изменилась — сохраняем свои метаданные (merge) или метаданные
      //    файла при replace, если они относятся к той же цели;
      //  • цель изменилась/появилась — берём только валидные метаданные импорта
      //    для этой же цели (свежую базу на импорте не выдумываем: экспорт мог быть без метаданных);
      //  • цель очищена — метаданные удаляем.
      const prevTarget = positiveWeight(existingGoals.weightKg);
      const finalTarget = positiveWeight(newGoals.weightKg);
      const importedTarget = positiveWeight(importedGoals.weightKg);
      const existingMeta = readWeightGoalMetaFields(existingGoals);
      const importedMeta = readWeightGoalMetaFields(importedGoals);
      const hasExistingMeta = existingMeta.startWeight !== undefined || existingMeta.createdAt !== undefined;
      const hasImportedMeta = importedMeta.startWeight !== undefined || importedMeta.createdAt !== undefined;
      const importedForTarget = sameWeightTarget(importedTarget, finalTarget) && hasImportedMeta;
      let chosenMeta: WeightGoalMetaFields = {};
      if (finalTarget !== undefined) {
        if (mode === 'replace') {
          if (importedForTarget) chosenMeta = importedMeta;
          else if (sameWeightTarget(prevTarget, finalTarget) && hasExistingMeta) chosenMeta = existingMeta;
        } else {
          if (sameWeightTarget(prevTarget, finalTarget) && hasExistingMeta) chosenMeta = existingMeta;
          else if (importedForTarget) chosenMeta = importedMeta;
        }
      }
      assignWeightGoalMetaFields(nextGoalsRaw, chosenMeta);
      goalMirror = { target: finalTarget, meta: chosenMeta };
      if (!writeJson(GOALS_KEY, nextGoalsRaw)) failures.push('цели');
      else if (!syncSleepGoalHours(newGoals.sleepHours)) failures.push('цели сна');
    }
    // Снимок фото веса до любых записей: saveWeightLog убирает фото дат, которых
    // нет в новом логе, поэтому при откате импорта фото нужно вернуть.
    let photosSnap: WeightPhotoRecord[] | null = null;
    if (has(WEIGHT_LOG_KEY)) {
      try {
        photosSnap = await getAllWeightPhotosSnapshot();
      } catch {
        photosSnap = null;
      }
      if (photosSnap === null) failures.push('вес');
    }
    // Вес последним и только если предыдущие шаги уже не упали: при quota-ошибке
    // saveWeightLog не трогает фото, а при сбое любого шага фото восстанавливаются из снимка.
    if (has(WEIGHT_LOG_KEY) && failures.length === 0) {
      try {
        await saveWeightLog(arr(WEIGHT_LOG_KEY) as WeightEntry[]);
      } catch {
        failures.push('вес');
      }
    }
    // Зеркало целей в профиль — последним шагом после успешной записи дневников:
    // merge/replace пишут finalTarget + выбранные метаданные, а при снятой цели
    // (finalTarget undefined) чистят targetWeight/startWeight/createdAt/startedAt
    // в settings.goals и legacy-плоских ключах профиля.
    if (goalMirror && failures.length === 0) {
      if (!mirrorWeightGoalToProfile(goalMirror.target, goalMirror.meta)) failures.push('цели профиля');
    }
    if (failures.length > 0) {
      restoreKeys(rawSnap);
      if (photosSnap) {
        try {
          await restoreWeightPhotos(photosSnap);
        } catch {
          /* ignore */
        }
      }
      if (failures.includes('вес')) toastWeightSaveError(locale);
      const message = pick(
        locale,
        `❌ Импорт не выполнен: не удалось сохранить — ${failures.join(', ')}. Данные не изменены.`,
        `❌ Import failed: could not save — ${failures.map((f) => L(f)).join(', ')}. Data unchanged.`,
      );
      setImportError(message);
      toastStore.error(message);
      setImportBusy(false);
      return;
    }
    // Успех: состояние обновляется только после подтверждённой записи (из реально сохранённого).
    if (has(SLEEP_DIARY_KEY)) setSleepEntries(loadDiary<SleepEntry>(SLEEP_DIARY_KEY));
    if (has(BP_DIARY_KEY)) setBpEntries(getBpEntries().map(coreBpToUi));
    // Только из реально сохранённого live (id/лимит 365/overflow уже применил движок).
    if (has(INJECTION_DIARY_KEY)) setInjectionEntries(getInjectionDiary());
    if (has(HEALTH_DIARY_KEY)) setHealthEntries(getUnifiedHealthEntries());
    if (has(SYMPTOMS_DIARY_KEY)) setSymptomEntries(arr(SYMPTOMS_DIARY_KEY) as SymptomEntry[]);
    if (has(PAIN_DIARY_KEY)) setPainEntries(arr(PAIN_DIARY_KEY) as PainEntry[]);
    if (has(NEURO_DIARY_KEY)) setNeuroEntries(arr(NEURO_DIARY_KEY) as NeuroEntry[]);
    if (has(ACNE_DIARY_KEY)) setAcneEntries(arr(ACNE_DIARY_KEY) as AcneEntry[]);
    if (has(HEMATO_DIARY_KEY)) setHematoEntries(arr(HEMATO_DIARY_KEY) as HematoEntry[]);
    if (has(WEIGHT_LOG_KEY)) setWeights(getWeightLog());
    if (has(CARDIO_KEY)) setCardioLog(loadCardioLog());
    if (newGoals) setGoals(newGoals);
    setPendingImport(null);
    setImportError(null);
    toastStore.success(L('📥 Дневники импортированы'));
    setImportBusy(false);
  };

  const quickAddChoices: { label: string; icon: NativeIconName; color: string; onPick: () => void }[] = [
    { label: 'Сон', icon: 'moon', color: '#a78bfa', onPick: () => setAddSleepOpen(true) },
    { label: 'Давление', icon: 'heart', color: '#ef4444', onPick: () => setAddBPOpen(true) },
    { label: 'Вес', icon: 'kettlebell', color: colors.primary, onPick: () => setAddWeightOpen(true) },
    { label: 'Инъекция', icon: 'syringe', color: '#f59e0b', onPick: () => setAddInjectionOpen(true) },
    { label: 'Здоровье', icon: 'cross', color: '#ec4899', onPick: () => setAddHealthOpen(true) },
    { label: 'Кардио', icon: 'activity', color: colors.primary, onPick: () => setAddCardioOpen(true) },
  ];

  return (
    <div ref={rootRef} className="profile-diaries" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {activeDiary === 'sleep' ? (
        <SleepDiary open onClose={closeActiveDiary} diaryKey="sleep" goals={goals} onDataChange={refresh} />
      ) : activeDiary === 'bp' ? (
        <BPDiary open onClose={closeActiveDiary} diaryKey="bp" goals={goals} onDataChange={refresh} />
      ) : activeDiary === 'weight' || activeDiary === 'measurements' ? (
        <WeightDiary open onClose={closeActiveDiary} goals={goals} onDataChange={refresh} diaryKey="weight" />
      ) : activeDiary === 'injection' ? (
        <InjectionDiary open onClose={closeActiveDiary} diaryKey="injection" goals={goals} onDataChange={refresh} />
      ) : activeDiary === 'health' ? (
        <HealthDiary
          open
          onClose={closeActiveDiary}
          goals={goals}
          diaryKey="health"
          onDataChange={refresh}
          onNavigate={onNavigate}
        />
      ) : activeDiary === 'cardio' ? (
        <CardioDiary
          open
          onClose={closeActiveDiary}
          goals={goals}
          diaryKey="cardio"
          onDataChange={refresh}
          onNavigate={onNavigate}
        />
      ) : (
        <>
          <ProfileHabitsCard />
          {/* Виджет «Сегодня заполнено» */}
          {(() => {
            const completionKeys = builtInDiaries.map((d) => {
              const arr = getEntryArray(d.key);
              return {
                key: d.key,
                hasEntry: arr.length > 0,
                lastDate: arr.length > 0 ? latestDiaryDate(arr) : undefined,
              };
            });
            const completion = dailyCompletion(completionKeys);
            const todayStr = new Date().toLocaleDateString(localeTag(locale), {
              day: 'numeric',
              month: 'long',
              weekday: 'short',
            });
            const ringColor =
              completion.pct >= 80
                ? colors.primary
                : completion.pct >= 50
                  ? '#f59e0b'
                  : completion.pct > 0
                    ? '#f97316'
                    : '#ef4444';
            return (
              <div
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: `linear-gradient(135deg, ${withAlpha(colors.primary, '0f')}, rgba(96,165,250,0.06))`,
                  border: `1px solid ${withAlpha(ringColor, '33')}`,
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                    <svg
                      viewBox="0 0 64 64"
                      width="64"
                      height="64"
                      style={{ filter: `drop-shadow(0 0 6px ${withAlpha(ringColor, '55')})` }}
                    >
                      <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="6" />
                      <circle
                        cx="32"
                        cy="32"
                        r="28"
                        fill="none"
                        stroke={ringColor}
                        strokeWidth="6"
                        strokeDasharray={`${(completion.pct / 100) * 175.93} 175.93`}
                        strokeLinecap="round"
                        transform="rotate(-90 32 32)"
                      />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 16,
                        fontWeight: 900,
                        color: ringColor,
                      }}
                    >
                      {completion.pct}%
                    </div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 11,
                        color: colors.textMuted,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                      }}
                    >
                      {pick(locale, '📅 Сегодня ·', '📅 Today ·')} {todayStr}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginTop: 2 }}>
                      {pick(
                        locale,
                        `Заполнено ${completion.filled} из ${completion.total} дневников`,
                        `${completion.filled} of ${completion.total} diaries filled`,
                      )}
                    </div>
                    {/* Enhanced Today metrics */}
                    <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap', fontSize: 12 }}>
                      {(() => {
                        const bp = bpEntries.find((e) => e.date === todayIso());
                        if (bp)
                          return (
                            <span
                              style={{
                                color: bp.systolic >= 140 || bp.diastolic >= 90 ? '#ef4444' : colors.primary,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <NativeIcon name="heart" size={12} /> {bp.systolic}/{bp.diastolic} · {bp.hr} {L('уд/мин')}
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="heart" size={12} /> {L('АД: —', 'BP: —')}
                          </span>
                        );
                      })()}
                      {(() => {
                        const w = weights.find((e) => e.date === todayIso());
                        if (w)
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NativeIcon name="kettlebell" size={13} /> {formatWeightL(w.weight)}
                              {w.bodyFat ? ` · ${w.bodyFat}%` : ''}
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="kettlebell" size={13} /> {L('Вес: —', 'Weight: —')}
                          </span>
                        );
                      })()}
                      {(() => {
                        const s = sleepEntries.find((e) => e.date === todayIso());
                        if (s)
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NativeIcon name="moon" size={12} /> {s.hours}
                              {L('ч', 'h')} · {s.quality}/5
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="moon" size={12} /> {L('Сон: —', 'Sleep: —')}
                          </span>
                        );
                      })()}
                      {(() => {
                        const c = cardioLog.filter((e) => e.date === todayIso() && e.completed);
                        if (c.length)
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NativeIcon name="activity" size={12} /> {L('Кардио:', 'Cardio:')} {c.length} (
                              {c.reduce((a, b) => a + b.durationMin, 0)} {L('мин', 'min')})
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="activity" size={12} /> {L('Кардио: —', 'Cardio: —')}
                          </span>
                        );
                      })()}
                    </div>
                    {completion.missing.length > 0 && (
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 5, lineHeight: 1.45 }}>
                        {pick(locale, 'Не заполнено:', 'Missing:')}{' '}
                        {completion.missing.map((k) => diaryTitle(k as DiaryKey)).join(', ')}
                      </div>
                    )}
                    {completion.pct === 100 && (
                      <div style={{ fontSize: 12, color: colors.primary, fontWeight: 800, marginTop: 5 }}>
                        {L('🎉 Все дневники заполнены на сегодня!')}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 7, marginTop: 12, flexWrap: 'wrap' }}>
                  {completionKeys.map((k) => {
                    const filled = k.hasEntry && k.lastDate === todayIso();
                    return (
                      <div
                        key={k.key}
                        onClick={() => setAddXxxOpenForKey(k.key)}
                        title={pick(
                          locale,
                          `${DIARY_META[k.key].title}${filled ? ' ✓' : ' — нажмите, чтобы заполнить'}`,
                          `${diaryTitle(k.key)}${filled ? ' ✓' : ' — tap to fill'}`,
                        )}
                        role="button"
                        tabIndex={0}
                        aria-label={diaryTitle(k.key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setAddXxxOpenForKey(k.key);
                          }
                        }}
                        style={{
                          width: 44,
                          height: 44,
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: 13,
                          cursor: 'pointer',
                          background: filled
                            ? `linear-gradient(135deg, ${DIARY_META[k.key].color}40, ${DIARY_META[k.key].color}14)`
                            : 'rgba(255,255,255,0.04)',
                          border: `1px solid ${filled ? DIARY_META[k.key].color : 'rgba(255,255,255,0.1)'}`,
                          boxShadow: filled
                            ? `0 4px 14px ${DIARY_META[k.key].color}30, inset 0 1px 0 rgba(255,255,255,0.1)`
                            : 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 14,
                          lineHeight: 1,
                          color: filled ? '#fff' : 'rgba(255,255,255,0.7)',
                        }}
                      >
                        <span>
                          <NativeIcon name={DIARY_META[k.key].icon} size={16} />
                        </span>
                      </div>
                    );
                  })}
                </div>
                {routine ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      marginTop: 12,
                      padding: '11px 13px',
                      borderRadius: 15,
                      background: 'linear-gradient(135deg, rgba(245,158,11,0.18), rgba(245,158,11,0.06))',
                      border: '1px solid rgba(245,158,11,0.42)',
                      boxShadow: '0 6px 18px rgba(245,158,11,0.14), inset 0 1px 0 rgba(255,255,255,0.07)',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap' }}>
                      {routine.kind === 'morning' ? '🌅' : '🌆'} {L(ROUTINE_KIND_LABELS[routine.kind])} ·{' '}
                      {L(ROUTINE_STEP_LABELS[routine.step])} ({routineIdx + 1}/{routineTotal})
                    </span>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 99,
                        background: 'rgba(255,255,255,0.1)',
                        overflow: 'hidden',
                        boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)',
                      }}
                    >
                      <div
                        style={{
                          width: `${((routineIdx + 1) / routineTotal) * 100}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #fbbf24, #f59e0b)',
                          borderRadius: 99,
                          transition: 'width 0.35s ease',
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openRoutineStepModal(routine)}
                      aria-label={pick(
                        locale,
                        `Заполнить: ${ROUTINE_STEP_LABELS[routine.step]}`,
                        `Fill: ${L(ROUTINE_STEP_LABELS[routine.step])}`,
                      )}
                      style={{
                        background: 'linear-gradient(135deg, rgba(245,158,11,0.3), rgba(245,158,11,0.12))',
                        border: '1px solid rgba(245,158,11,0.5)',
                        color: '#fff',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 800,
                        padding: '10px 14px',
                        borderRadius: 12,
                        flexShrink: 0,
                        minHeight: 44,
                        boxShadow: '0 4px 14px rgba(245,158,11,0.22)',
                      }}
                    >
                      {L('✍ Заполнить', '✍ Fill')}
                    </button>
                    <button
                      type="button"
                      onClick={advanceRoutine}
                      aria-label={L('Пропустить шаг')}
                      style={{
                        background: 'rgba(255,255,255,0.07)',
                        border: '1px solid rgba(255,255,255,0.18)',
                        color: '#ffffff',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 800,
                        padding: '6px 12px',
                        borderRadius: 9,
                        flexShrink: 0,
                        minHeight: 44,
                      }}
                      className="pf-routine-skip"
                    >
                      {L('⏭ Пропустить', '⏭ Skip')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoutinePersist(null)}
                      aria-label={L('Отменить лог')}
                      className="pf-routine-x"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#fbbf24',
                        cursor: 'pointer',
                        fontSize: 14,
                        width: 44,
                        height: 44,
                        minWidth: 44,
                        minHeight: 44,
                        borderRadius: 10,
                        flexShrink: 0,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setRoutinePersist({ kind: 'morning', step: 'sleep' });
                        openRoutineStepModal({ kind: 'morning', step: 'sleep' });
                      }}
                      className="pf-routine-go"
                      style={{
                        flex: 1,
                        minWidth: 180,
                        minHeight: 48,
                        padding: '12px 14px',
                        borderRadius: 16,
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 800,
                        textAlign: 'center',
                        background: 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(245,158,11,0.07))',
                        border: '1px solid rgba(245,158,11,0.45)',
                        color: '#fff',
                        boxShadow: '0 6px 20px rgba(245,158,11,0.18), inset 0 1px 0 rgba(255,255,255,0.1)',
                        transition: 'all 0.2s',
                      }}
                    >
                      {'🌅 '}
                      {L('Утренний лог: сон → АД (с ЧСС) → вес → здоровье')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRoutinePersist({ kind: 'evening', step: 'bp' });
                        openRoutineStepModal({ kind: 'evening', step: 'bp' });
                      }}
                      className="pf-routine-go"
                      style={{
                        flex: 1,
                        minWidth: 150,
                        minHeight: 48,
                        padding: '12px 14px',
                        borderRadius: 16,
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 800,
                        textAlign: 'center',
                        background: 'linear-gradient(135deg, rgba(99,102,241,0.22), rgba(99,102,241,0.07))',
                        border: '1px solid rgba(99,102,241,0.45)',
                        color: '#fff',
                        boxShadow: '0 6px 20px rgba(99,102,241,0.18), inset 0 1px 0 rgba(255,255,255,0.1)',
                        transition: 'all 0.2s',
                      }}
                    >
                      {'🌆 '}
                      {L('Вечерний лог: АД (с ЧСС)')}
                    </button>
                  </div>
                )}
                {/* Темп-цели и streak-карта */}
                <div
                  className="pf-streaks"
                  style={{
                    marginTop: 12,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                    gap: 8,
                  }}
                >
                  {(() => {
                    const items: {
                      key: DiaryKey;
                      label: string;
                      icon: string;
                      color: string;
                      streak: number;
                      pace: { achieved: number; needed: number; pct: number; ok: boolean } | null;
                    }[] = [];
                    for (const k of completionKeys) {
                      if (k.key === 'injection' || k.key === 'symptoms') continue;
                      const arr = getEntryArray(k.key);
                      const streak = currentStreak(arr);
                      const pace = computePace(k.key, arr);
                      if (pace || streak > 0) {
                        items.push({
                          key: k.key,
                          label: diaryTitle(k.key),
                          icon: DIARY_META[k.key].icon,
                          color: DIARY_META[k.key].color,
                          streak,
                          pace: pace
                            ? { achieved: pace.achieved, needed: pace.needed, pct: pace.pct, ok: pace.ok }
                            : null,
                        });
                      }
                    }
                    return items.map((it) => (
                      <div
                        key={it.key}
                        style={{
                          padding: '10px 11px',
                          borderRadius: 14,
                          background: `linear-gradient(180deg, ${it.color}12, rgba(255,255,255,0.02))`,
                          border: `1px solid ${it.color}30`,
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ display: 'inline-flex', lineHeight: 1, color: it.color }}>
                            <NativeIcon name={it.icon} size={13} />
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              color: 'rgba(255,255,255,0.65)',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              letterSpacing: 0.6,
                            }}
                          >
                            {it.label}
                          </span>
                        </div>
                        {it.streak > 0 && (
                          <div
                            style={{
                              fontSize: 12.5,
                              color: '#fff',
                              fontWeight: 800,
                              marginTop: 5,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            🔥 {it.streak} {daysWord(locale, it.streak)}
                          </div>
                        )}
                        {it.pace && (
                          <div style={{ marginTop: 6 }}>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: 'rgba(255,255,255,0.6)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {pick(
                                locale,
                                `Темп: ${it.pace.achieved}/${it.pace.needed} дн.`,
                                `Pace: ${it.pace.achieved}/${it.pace.needed} ${daysWord(locale, it.pace.needed)}`,
                              )}
                            </div>
                            <div
                              style={{
                                height: 6,
                                borderRadius: 99,
                                background: 'rgba(255,255,255,0.08)',
                                overflow: 'hidden',
                                marginTop: 4,
                                boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)',
                              }}
                            >
                              <div
                                style={{
                                  height: '100%',
                                  width: `${Math.min(100, it.pace.pct)}%`,
                                  borderRadius: 99,
                                  background: it.pace.ok
                                    ? `linear-gradient(90deg, ${withAlpha(colors.primary, '99')}, ${colors.primary})`
                                    : `linear-gradient(90deg, ${withAlpha(it.color, '88')}, ${it.color})`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              </div>
            );
          })()}
          {/* 📋 Чек-ин дня: сон/вес/вода/шаги/энергия/стресс, серия, статистика, достижения */}
          <div style={{ marginBottom: 10 }}>
            <TodayCheckinCard
              weights={weights}
              sleepEntries={sleepEntries}
              bpEntries={bpEntries}
              goals={goals}
              onDataChanged={refresh}
            />
          </div>
          {/* 🔗 Кросс-дневниковая сводка — недельный объём + корреляции r≥0.4 + тренд-прогноз */}
          {(() => {
            const sleepPoints = sleepEntries
              .map((e) => ({ date: e.date, value: Number(e.hours) }))
              .filter((p) => Number.isFinite(p.value));
            const bpPoints = bpEntries
              .map((e) => ({ date: e.date, value: Number(e.systolic) }))
              .filter((p) => Number.isFinite(p.value));
            const weightPoints = weights
              .map((e) => ({ date: e.date, value: Number(e.weight) }))
              .filter((p) => Number.isFinite(p.value));
            const cardioPoints = (() => {
              try {
                const v = JSON.parse(localStorage.getItem('he_cardio_sessions') || '[]');
                return Array.isArray(v)
                  ? v
                      .map((e: any) => ({ date: String(e.date), value: Number(e.durationMin) }))
                      .filter((p: any) => Number.isFinite(p.value))
                  : [];
              } catch {
                return [];
              }
            })();
            // Полная карта для CORRELATION_PAIRS (sleep/bp/weight/pain/cardio)
            const diariesMap: Record<string, { date: string; value: number }[]> = {
              sleep: sleepPoints,
              bp: bpPoints,
              weight: weightPoints,
              pain: healthEntries
                .filter((e) => e.pain)
                .map((e) => ({ date: e.date, value: Number(e.pain?.totalScore ?? 0) }))
                .filter((p) => p.value > 0),
              cardio: cardioPoints,
              neuro: healthEntries
                .filter((e) => e.neuro)
                .map((e) => ({ date: e.date, value: Number(e.neuro?.totalScore ?? 0) }))
                .filter((p) => Number.isFinite(p.value)),
              hemato: healthEntries
                .filter((e) => e.hemato)
                .map((e) => ({ date: e.date, value: Number(e.hemato?.totalScore ?? 0) }))
                .filter((p) => Number.isFinite(p.value)),
            } as any;
            const allCorrs = computeAllCorrelations(diariesMap as any, undefined, locale);
            const strongCorrs = allCorrs.filter((c) => Math.abs(c.r) >= 0.4).slice(0, 6);
            const weakCorrs = allCorrs.filter((c) => Math.abs(c.r) < 0.4).slice(0, 2);
            const sleepTarget = goals.sleepHours > 0 ? goals.sleepHours : 8;
            const sleepGoal: WeeklyHistogramGoal = {
              key: 'sleep',
              target: sleepTarget,
              label: L(`Сон ≥ ${sleepTarget}ч`, `Sleep ≥ ${sleepTarget}h`),
              color: '#a78bfa',
            };
            const hist = buildWeeklyHistogram(sleepPoints, [sleepGoal]);
            // Тренд-прогноз АД (систола) и веса (7д)
            const bpTrend = (() => {
              try {
                return bpEntries.length >= 4 ? calculateTrend(bpEntries as any, 'systolic') : null;
              } catch {
                return null;
              }
            })();
            const weightTrend = (() => {
              try {
                if (weightPoints.length < 2) return null;
                const sorted = [...weightPoints].sort((a, b) => a.date.localeCompare(b.date));
                const cutoff = localIsoDate(new Date(Date.now() - 7 * 86400000));
                const recent = sorted.filter((p) => p.date >= cutoff);
                if (recent.length < 2) return null;
                const last = recent[recent.length - 1].value,
                  first = recent[0].value;
                const days = (Date.parse(recent[recent.length - 1].date) - Date.parse(recent[0].date)) / 86400000;
                if (!(days > 0)) return null;
                const slope = (last - first) / days;
                return { slopePerDay: slope, last, first };
              } catch {
                return null;
              }
            })();
            const hasData = sleepPoints.length + bpPoints.length + weightPoints.length > 0;
            if (!hasData) return null;
            return (
              <div
                style={{
                  marginTop: 12,
                  padding: 15,
                  borderRadius: 18,
                  background: 'linear-gradient(180deg, rgba(30,30,36,0.9), rgba(18,18,22,0.9))',
                  border: '1px solid rgba(255,255,255,0.09)',
                  boxShadow: '0 10px 28px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    textTransform: 'uppercase',
                    letterSpacing: 0.8,
                    marginBottom: 10,
                  }}
                >
                  {L('🔗 Кросс-аналитика + тренд (r≥0.4)')}
                </div>
                {hist.length > 0 &&
                  (() => {
                    const maxMean = Math.max(...hist.map((x) => x.mean), 1);
                    return (
                      <div
                        style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 10, alignItems: 'flex-end' }}
                      >
                        {hist.slice(-6).map((h) => (
                          <div
                            key={h.weekStart}
                            title={pick(
                              locale,
                              `${h.weekStart}: ${h.mean.toFixed(1)} ч, ${h.count}д${h.goal ? ` (цель ${h.goal.target}ч)` : ''}`,
                              `${formatProfileDate(h.weekStart, 'en', { day: '2-digit', month: '2-digit' }) || h.weekStart}: ${h.mean.toFixed(1)} h, ${h.count}d${h.goal ? ` (goal ${h.goal.target}h)` : ''}`,
                            )}
                            style={{
                              flex: '1 1 64px',
                              textAlign: 'center',
                              padding: 7,
                              borderRadius: 12,
                              background: 'linear-gradient(180deg, rgba(167,139,250,0.12), rgba(167,139,250,0.03))',
                              border: '1px solid rgba(167,139,250,0.2)',
                              fontSize: 11,
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'flex-end',
                              minHeight: 62,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            <div
                              style={{
                                height: `${Math.max(8, (h.mean / maxMean) * 30)}px`,
                                background:
                                  h.goalStatus === 'met'
                                    ? `linear-gradient(180deg, ${colors.primary}, ${withAlpha(colors.primary, 'cc')})`
                                    : h.goalStatus === 'exceeded'
                                      ? `linear-gradient(180deg, ${withAlpha(colors.primary, 'cc')}, ${colors.primary})`
                                      : h.goalStatus === 'below'
                                        ? 'linear-gradient(180deg, #f59e0b, #d97706)'
                                        : 'linear-gradient(180deg, #a78bfa, #7c3aed)',
                                borderRadius: 5,
                                marginBottom: 5,
                                opacity: 0.92,
                                transition: 'height 0.3s',
                              }}
                            />
                            {h.goal && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color:
                                    h.goalStatus === 'met' || h.goalStatus === 'exceeded' ? colors.primary : '#fbbf24',
                                  marginBottom: 3,
                                  fontWeight: 800,
                                }}
                              >
                                🎯 {h.goal.target}
                                {L('ч', 'h')}
                              </div>
                            )}
                            <div style={{ color: 'rgba(255,255,255,0.55)' }}>
                              {locale === 'en'
                                ? formatProfileDate(h.weekStart, 'en', { day: '2-digit', month: '2-digit' }) ||
                                  h.weekStart
                                : h.weekStart.slice(5)}
                            </div>
                            <div style={{ fontWeight: 800, color: '#fff', fontSize: 12 }}>{h.mean.toFixed(1)}</div>
                            <div style={{ color: 'rgba(255,255,255,0.55)' }}>
                              {h.count}
                              {L('д', 'd')}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                {strongCorrs.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                    {strongCorrs.map((c) => (
                      <span
                        key={c.label}
                        title={c.interpretation}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 800,
                          background:
                            c.strength === 'strong'
                              ? 'linear-gradient(135deg, rgba(245,158,11,0.24), rgba(245,158,11,0.08))'
                              : 'linear-gradient(135deg, rgba(96,165,250,0.2), rgba(96,165,250,0.06))',
                          border: `1px solid ${c.strength === 'strong' ? 'rgba(245,158,11,0.4)' : 'rgba(96,165,250,0.3)'}`,
                          color: '#fff',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {c.label}: r={c.r.toFixed(2)} · n={c.n} {c.positive ? '↗' : '↘'}{' '}
                        {c.strength === 'strong' ? L('сильная') : L('умеренная')}
                      </span>
                    ))}
                  </div>
                ) : weakCorrs.length > 0 ? (
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 8, lineHeight: 1.5 }}>
                    {pick(
                      locale,
                      `Слабые связи: ${weakCorrs.map((c) => `${c.label} r=${c.r.toFixed(2)}`).join(' · ')} — нужно больше парных дней.`,
                      `Weak links: ${weakCorrs.map((c) => `${c.label} r=${c.r.toFixed(2)}`).join(' · ')} — more paired days needed.`,
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 8, lineHeight: 1.5 }}>
                    {L(
                      'Недостаточно парных дат для корреляций (нужно ≥3 общих дня).',
                      'Not enough paired dates for correlations (need ≥3 shared days).',
                    )}
                  </div>
                )}
                {(bpTrend || weightTrend) && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      flexWrap: 'wrap',
                      fontSize: 11.5,
                      color: 'rgba(255,255,255,0.65)',
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                      paddingTop: 8,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {bpTrend && typeof bpTrend === 'object' && 'slope' in (bpTrend as any) && (
                      <span>
                        {L('АД тренд:')}{' '}
                        <b style={{ color: '#fff' }}>
                          {(bpTrend as any).slope > 0 ? '↗' : (bpTrend as any).slope < 0 ? '↘' : '→'}{' '}
                          {(bpTrend as any).slope?.toFixed?.(2) ?? ''}
                        </b>
                      </span>
                    )}
                    {weightTrend && (
                      <span>
                        {L('Вес Δ')} {weightRateToDisplay(weightTrend.slopePerDay * 7, units).toFixed(2)}{' '}
                        {L(weightUnitLabel(units))}/{L('нед', 'wk')}{' '}
                        {weightTrend.slopePerDay > 0.05 ? '↗' : weightTrend.slopePerDay < -0.05 ? '↘' : '→'}
                      </span>
                    )}
                    <span style={{ marginLeft: 'auto', fontSize: 10.5, opacity: 0.7 }}>
                      {L('r≥0.4 — порог умеренной связи')}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          <AccordionSection
            title={L('Встроенные дневники')}
            subtitle={L('6 дневников: сон, давление, вес и замеры, инъекции, здоровье, кардио')}
            icon={<NativeIcon name="notebook" size={20} />}
            color={colors.purple}
            defaultOpen
          >
            {/* Sticky quick-jump navigation */}
            <div
              className="pf-djump"
              style={{
                position: 'sticky',
                top: -8,
                zIndex: 10,
                display: 'flex',
                gap: 7,
                flexWrap: 'nowrap',
                overflowX: 'auto',
                scrollbarWidth: 'none',
                padding: '10px 2px 8px',
                margin: '-12px -16px 10px',
                background: 'linear-gradient(180deg, rgba(16,16,20,0.96), rgba(16,16,20,0.75) 80%, transparent)',
                borderBottom: '1px solid rgba(255,255,255,0.07)',
                borderRadius: '0 0 14px 14px',
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
              }}
              role="navigation"
              aria-label={L('Быстрая навигация по дневникам')}
            >
              {builtInDiaries.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => {
                    try {
                      const scope: ParentNode = rootRef.current ?? document;
                      const target = scope.querySelector(`[data-diary="${d.key}"]`) as HTMLElement | null;
                      if (!target) return;
                      const findScroller = (el: HTMLElement): HTMLElement | null => {
                        let node: HTMLElement | null = el.parentElement;
                        while (node) {
                          if (node.classList.contains('profile-body')) return node;
                          const style =
                            typeof window.getComputedStyle === 'function' ? window.getComputedStyle(node) : null;
                          if (style && (style.overflowY === 'auto' || style.overflowY === 'scroll')) return node;
                          node = node.parentElement;
                        }
                        return null;
                      };
                      const scroller = findScroller(target);
                      const smooth =
                        typeof document !== 'undefined' &&
                        'scrollBehavior' in (document.documentElement?.style || ({} as CSSStyleDeclaration));
                      if (scroller) {
                        const targetRect = target.getBoundingClientRect();
                        const scrollerRect = scroller.getBoundingClientRect();
                        const desired = Math.max(0, scroller.scrollTop + (targetRect.top - scrollerRect.top) - 12);
                        if (smooth && typeof scroller.scrollTo === 'function') {
                          scroller.scrollTo({ top: desired, behavior: 'smooth' });
                        } else {
                          scroller.scrollTop = desired;
                        }
                      } else if (typeof window.scrollTo === 'function') {
                        const top = Math.max(
                          0,
                          target.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - 12,
                        );
                        if (smooth) window.scrollTo({ top, behavior: 'smooth' });
                        else window.scrollTo(0, top);
                      }
                    } catch {}
                  }}
                  aria-label={pick(
                    locale,
                    `Перейти к дневнику ${DIARY_META[d.key].title}`,
                    `Go to ${diaryTitle(d.key)} diary`,
                  )}
                  className="pf-dfilter"
                  style={{
                    flex: '0 0 auto',
                    minHeight: 44,
                    padding: '8px 15px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    background: `linear-gradient(135deg, ${DIARY_META[d.key].color}20, ${DIARY_META[d.key].color}08)`,
                    border: `1px solid ${DIARY_META[d.key].color}40`,
                    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.07)`,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span style={{ display: 'inline-flex', lineHeight: 1, color: DIARY_META[d.key].color }}>
                    <NativeIcon name={DIARY_META[d.key].icon} size={14} />
                  </span>
                  <span>{diaryTitle(d.key)}</span>
                </button>
              ))}
            </div>
            <div style={{ marginBottom: 10 }}>
              <button
                type="button"
                onClick={() => setQuickAddOpen((v) => !v)}
                aria-label={L('Быстро добавить')}
                aria-expanded={quickAddOpen}
                aria-controls="pf-quick-add-grid"
                className="pf-quick-add-toggle"
                style={{
                  width: '100%',
                  minHeight: 48,
                  padding: '11px 14px',
                  borderRadius: 14,
                  border: `1px solid ${withAlpha(colors.primary, '73')}`,
                  background: `linear-gradient(135deg, ${withAlpha(colors.primary, '33')}, ${withAlpha(colors.primary, '0f')})`,
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: `0 4px 16px ${withAlpha(colors.primary, '24')}`,
                }}
              >
                <span aria-hidden="true">{quickAddOpen ? '✕' : '＋'}</span>
                <span>{quickAddOpen ? L('Скрыть быстрое добавление') : L('Быстро добавить')}</span>
              </button>
              {quickAddOpen && (
                <div
                  id="pf-quick-add-grid"
                  role="group"
                  aria-label={L('Быстрое добавление записи')}
                  style={{
                    marginTop: 8,
                    padding: 10,
                    borderRadius: 16,
                    background: 'rgba(20,20,25,0.97)',
                    border: '1px solid rgba(255,255,255,0.13)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
                    gap: 8,
                  }}
                >
                  {quickAddChoices.map(({ icon, label, color, onPick }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setQuickAddOpen(false);
                        onPick();
                      }}
                      title={L(label)}
                      aria-label={L(label)}
                      style={{
                        textAlign: 'left',
                        padding: '10px 13px',
                        borderRadius: 13,
                        background: `linear-gradient(180deg, ${withAlpha(color, '22')}, ${withAlpha(color, '08')})`,
                        border: `1px solid ${withAlpha(color, '40')}`,
                        color: '#fff',
                        cursor: 'pointer',
                        fontSize: 12.5,
                        fontWeight: 700,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                      }}
                    >
                      <NativeIcon name={icon} size={16} />
                      {L(label)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={L('Поиск дневника…')}
                className="pf-dsearch"
                style={{
                  width: '100%',
                  background: 'rgba(0,0,0,0.32)',
                  border: `1px solid ${colors.border}`,
                  borderRadius: 14,
                  padding: '12px 52px 12px 14px',
                  color: colors.text,
                  fontSize: 16,
                  outline: 'none',
                  boxSizing: 'border-box',
                  minHeight: 48,
                }}
                aria-label={L('Поиск дневника')}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label={L('Очистить поиск')}
                  className="pf-dclear"
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 6,
                    color: colors.textMuted,
                    cursor: 'pointer',
                    width: 44,
                    height: 44,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              )}
            </div>
            <div
              role="list"
              aria-label={L('Встроенные дневники')}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}
            >
              {filteredDiaries.map((d) => (
                <DiaryCard
                  key={d.key}
                  diaryKey={d.key}
                  count={d.count}
                  last={d.last}
                  daysSinceLast={daysSinceLast(getEntryArray(d.key))}
                  loggedToday={todayEntry(getEntryArray(d.key))}
                  history={getEntryArray(d.key)}
                  largeIcon={d.key === 'weight' || d.key === 'measurements'}
                  extra={
                    d.key === 'health' && healthEntries[0]
                      ? (() => {
                          const e = healthEntries[0];
                          const parts: string[] = [];
                          if (e.pain && e.pain.totalScore > 0)
                            parts.push(`${e.pain.totalScore}/70 · ${L('боль', 'pain')}`);
                          if (Array.isArray(e.symptoms) && e.symptoms.length)
                            parts.push(`${e.symptoms.length} · ${L('симпт.', 'sympt.')}`);
                          if (e.neuro && e.neuro.totalScore > 0)
                            parts.push(`${e.neuro.totalScore}/10 · ${L('нейро', 'neuro')}`);
                          if (e.acne && e.acne.totalScore > 0)
                            parts.push(`${e.acne.totalScore}/12 · ${L('акне', 'acne')}`);
                          if (e.hemato && e.hemato.totalScore > 0)
                            parts.push(`${e.hemato.totalScore}/8 · ${L('кровь', 'blood')}`);
                          return parts.length ? parts.join(' · ') : undefined;
                        })()
                      : undefined
                  }
                  onAdd={() => {
                    if (d.key === 'sleep') setAddSleepOpen(true);
                    else if (d.key === 'bp') setAddBPOpen(true);
                    else if (d.key === 'weight' || d.key === 'measurements') setAddBodyMeasurementsOpen(true);
                    else if (d.key === 'injection') setAddInjectionOpen(true);
                    else if (d.key === 'cardio') setActiveDiary('cardio');
                    else if (
                      d.key === 'symptoms' ||
                      d.key === 'pain' ||
                      d.key === 'neuro' ||
                      d.key === 'acne' ||
                      d.key === 'hemato' ||
                      d.key === 'health'
                    )
                      setAddHealthOpen(true);
                  }}
                  onOpen={() => setActiveDiary(d.key)}
                />
              ))}
            </div>
            {normalizedSearch && filteredDiaries.length === 0 && (
              <div
                style={{
                  marginTop: 12,
                  padding: 24,
                  borderRadius: 18,
                  background: 'linear-gradient(180deg, rgba(30,30,36,0.9), rgba(18,18,22,0.9))',
                  border: '1px dashed rgba(255,255,255,0.14)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    marginBottom: 8,
                    color: 'rgba(255,255,255,0.5)',
                    display: 'flex',
                    justifyContent: 'center',
                  }}
                >
                  <NativeIcon name="search" size={30} />
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>{L('Ничего не найдено')}</div>
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.6)', marginTop: 5 }}>
                  {pick(locale, `По запросу «${searchQuery}» дневников нет`, `No diaries match “${searchQuery}”`)}
                </div>
                <button
                  onClick={() => setSearchQuery('')}
                  style={{
                    marginTop: 12,
                    padding: '9px 18px',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.07)',
                    border: '1px solid rgba(255,255,255,0.13)',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 800,
                    minHeight: 44,
                  }}
                >
                  {L('Сбросить поиск')}
                </button>
              </div>
            )}
          </AccordionSection>

          <AccordionSection
            title={L('Данные')}
            subtitle={L('Импорт, экспорт и сброс всех дневников')}
            icon={<NativeIcon name="inbox" size={20} />}
            color={colors.blue}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                onClick={exportAllDiaries}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: 'linear-gradient(135deg, rgba(96,165,250,0.22), rgba(96,165,250,0.07))',
                  border: '1px solid rgba(96,165,250,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(96,165,250,0.16)',
                }}
              >
                {L('📤 Экспорт всех дневников (JSON)')}
              </button>
              <button
                onClick={exportAllDiariesPdf}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: 'linear-gradient(135deg, rgba(239,68,68,0.2), rgba(239,68,68,0.06))',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(239,68,68,0.14)',
                }}
              >
                <NativeIcon name="file" size={14} /> {L('Печать / HTML (PDF через печать)')}
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) prepareImport(f);
                  e.target.value = '';
                }}
                style={{ display: 'none' }}
                aria-label={L('Импорт файла')}
              />
              <button
                onClick={() => importInputRef.current?.click()}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: `linear-gradient(135deg, ${withAlpha(colors.primary, '38')}, ${withAlpha(colors.primary, '12')})`,
                  border: `1px solid ${withAlpha(colors.primary, '66')}`,
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: `0 4px 16px ${withAlpha(colors.primary, '24')}`,
                }}
              >
                {L('📥 Импорт')}
              </button>
              <button
                ref={resetTriggerRef}
                type="button"
                onClick={async () => {
                  if (!resetConfirmOpen) {
                    armResetConfirm();
                    return;
                  }
                  disarmResetConfirm();
                  const generation = ++resetPhotoGeneration.current;
                  const archiveEntries = loadDiary<any>(WEIGHT_ARCHIVE_KEY);
                  const sleepArchiveEntries = loadDiary<any>(SLEEP_DIARY_ARCHIVE_KEY);
                  const injectionArchiveEntries = loadDiary<any>(INJECTION_DIARY_ARCHIVE_KEY);
                  const healthArchiveEntries = loadDiary<any>(UNIFIED_HEALTH_ARCHIVE_KEY);
                  const bpArchiveEntries = loadDiary<any>(BP_DIARY_ARCHIVE_KEY);
                  const cardioArchiveEntries = loadDiary<any>(CARDIO_ARCHIVE_KEY);
                  const snap = {
                    [SLEEP_DIARY_KEY]: [...sleepEntries] as any[],
                    [BP_DIARY_KEY]: [...bpEntries] as any[],
                    [INJECTION_DIARY_KEY]: [...injectionEntries] as any[],
                    [SYMPTOMS_DIARY_KEY]: [...symptomEntries] as any[],
                    [PAIN_DIARY_KEY]: [...painEntries] as any[],
                    [NEURO_DIARY_KEY]: [...neuroEntries] as any[],
                    [ACNE_DIARY_KEY]: [...acneEntries] as any[],
                    [HEMATO_DIARY_KEY]: [...hematoEntries] as any[],
                    [HEALTH_DIARY_KEY]: [...healthEntries] as any[],
                    [WEIGHT_LOG_KEY]: [...weights] as any[],
                    he_cardio_sessions: [...cardioLog] as any[],
                    he_injection_schedule: [...loadDiary<any>('he_injection_schedule')],
                  };
                  const goalsSnap = { ...goals };
                  const total =
                    Object.values(snap).reduce((s, a) => s + a.length, 0) +
                    archiveEntries.length +
                    sleepArchiveEntries.length +
                    injectionArchiveEntries.length +
                    healthArchiveEntries.length +
                    bpArchiveEntries.length +
                    cardioArchiveEntries.length;
                  // Канон ключей дневников (общий с Settings): чистим записи/цели/метрики/фото/алерты/
                  // заметки/архивы/настройки веса, черновики, активный рутинг и snooze напоминаний.
                  const { liveLocalKeys, removeLocalKeys, removeSessionKeys } = collectProfileDiaryKeySets();
                  const resetKeys = liveLocalKeys;
                  const removeKeys = removeLocalKeys;
                  const rawSnap = snapshotKeys([...resetKeys, ...removeKeys]);
                  const sessionSnap = snapshotSessionKeys(removeSessionKeys);
                  const restoreRaw = () => {
                    restoreKeys(rawSnap);
                    restoreSessionKeys(sessionSnap);
                  };
                  const toastResetFailed = () => {
                    toastStore.error(
                      L('⚠ Не удалось сбросить дневники: недостаточно места на устройстве — данные не тронуты'),
                    );
                  };
                  // Незавершённое восстановление undo должно завершиться/отмениться
                  // до снимка и очистки (поколение выше уже отменило его).
                  await photoOpChain.current.catch(() => {});
                  if (resetPhotoGeneration.current !== generation) return;
                  // Фото веса — в IndexedDB; снимок читаем до записей, чистим после них.
                  let loadedPhotoStore: typeof import('../../../engines/weight-photo-store') | null = null;
                  let photosSnap: WeightPhotoRecord[] = [];
                  try {
                    const mod = await import('../../../engines/weight-photo-store');
                    loadedPhotoStore = mod;
                    const snapshot = await mod.getAllWeightPhotosSnapshot();
                    if (snapshot === null) throw new Error('weight photos unavailable');
                    photosSnap = snapshot;
                  } catch {
                    toastStore.error(L('⚠ Не удалось очистить фото веса — дневники не тронуты'));
                    return;
                  }
                  if (!loadedPhotoStore) return;
                  const storeModule = loadedPhotoStore;
                  // Фото прогресса отчётов тоже в IndexedDB: снимок до очистки,
                  // удаление после записей, восстановление при undo.
                  let reportPhotoModule: typeof import('../../../engines/report-photo-store') | null = null;
                  let reportPhotosSnap: import('../../../engines/comprehensive-report.engine').ProgressPhoto[] = [];
                  try {
                    const mod = await import('../../../engines/report-photo-store');
                    const snapshot = await mod.getReportPhotosSnapshot();
                    if (snapshot === null) throw new Error('report photos unavailable');
                    reportPhotoModule = mod;
                    reportPhotosSnap = snapshot;
                  } catch {
                    toastStore.error(L('⚠ Не удалось очистить фото отчётов — дневники не тронуты'));
                    return;
                  }
                  if (!reportPhotoModule) return;
                  const reportPhotoStore = reportPhotoModule;
                  if (resetPhotoGeneration.current !== generation) return;
                  let failed = false;
                  for (const k of resetKeys) {
                    if (!saveDiary(k, [], true)) {
                      failed = true;
                      break;
                    }
                  }
                  if (!failed) {
                    for (const k of removeKeys) {
                      try {
                        localStorage.removeItem(k);
                        if (localStorage.getItem(k) !== null) {
                          failed = true;
                          break;
                        }
                      } catch {
                        failed = true;
                        break;
                      }
                    }
                  }
                  if (!failed) {
                    for (const k of removeSessionKeys) {
                      try {
                        sessionStorage.removeItem(k);
                        if (sessionStorage.getItem(k) !== null) {
                          failed = true;
                          break;
                        }
                      } catch {
                        failed = true;
                        break;
                      }
                    }
                  }
                  if (failed) {
                    restoreRaw();
                    toastResetFailed();
                    return;
                  }
                  // Фото удаляем только после успешных записей дневников.
                  let photoClearFailed = false;
                  try {
                    await enqueuePhotoOp(async () => {
                      if (resetPhotoGeneration.current !== generation) return;
                      await storeModule.clearAllWeightPhotos();
                    });
                  } catch {
                    photoClearFailed = true;
                  }
                  if (photoClearFailed) {
                    restoreRaw();
                    if (resetPhotoGeneration.current === generation) {
                      try {
                        await enqueuePhotoOp(() => storeModule.restoreWeightPhotos(photosSnap));
                      } catch {
                        /* ignore */
                      }
                    }
                    toastStore.error(L('⚠ Не удалось очистить фото веса — дневники не тронуты'));
                    return;
                  }
                  let reportPhotoClearFailed = false;
                  try {
                    await reportPhotoStore.clearReportPhotos();
                  } catch {
                    reportPhotoClearFailed = true;
                  }
                  if (reportPhotoClearFailed) {
                    restoreRaw();
                    if (resetPhotoGeneration.current === generation) {
                      try {
                        await enqueuePhotoOp(() => storeModule.restoreWeightPhotos(photosSnap));
                      } catch {
                        /* ignore */
                      }
                    }
                    toastStore.error(L('⚠ Не удалось очистить фото отчётов — дневники не тронуты'));
                    return;
                  }
                  if (resetPhotoGeneration.current !== generation) return;
                  setSleepEntries([]);
                  setBpEntries([]);
                  setInjectionEntries([]);
                  setSymptomEntries([]);
                  setPainEntries([]);
                  setNeuroEntries([]);
                  setAcneEntries([]);
                  setHematoEntries([]);
                  setHealthEntries([]);
                  setWeights([]);
                  setCardioLog([]);
                  setGoals({ sleepHours: 0, weightKg: 0, systolicTarget: 0 });
                  setRoutine(null);
                  pushUndo(
                    pick(
                      locale,
                      `🧹 Очищены все встроенные дневники (${total})`,
                      `🧹 All built-in diaries cleared (${total})`,
                    ),
                    () => {
                      void (async () => {
                        const undoGeneration = ++resetPhotoGeneration.current;
                        const undoKeys = Object.keys(rawSnap);
                        // Baseline = очищенное состояние: при частичном сбое undo откатываемся к нему,
                        // чтобы UI (который ещё не меняли) и storage остались согласованными.
                        const baseline = snapshotKeys(undoKeys);
                        let undoFailed = false;
                        for (const k of undoKeys) {
                          const expected = rawSnap[k];
                          try {
                            if (expected === null) localStorage.removeItem(k);
                            else localStorage.setItem(k, expected);
                            if (localStorage.getItem(k) !== expected) {
                              undoFailed = true;
                              break;
                            }
                          } catch {
                            undoFailed = true;
                            break;
                          }
                        }
                        if (undoFailed) {
                          restoreKeys(baseline);
                          toastStore.error(L('⚠ Не удалось восстановить дневники: недостаточно места на устройстве'));
                          return;
                        }
                        restoreSessionKeys(sessionSnap);
                        setSleepEntries(snap[SLEEP_DIARY_KEY] as SleepEntry[]);
                        setBpEntries(snap[BP_DIARY_KEY] as BPEntry[]);
                        setInjectionEntries(snap[INJECTION_DIARY_KEY] as InjectionEntry[]);
                        setSymptomEntries(snap[SYMPTOMS_DIARY_KEY] as SymptomEntry[]);
                        setPainEntries(snap[PAIN_DIARY_KEY] as PainEntry[]);
                        setNeuroEntries(snap[NEURO_DIARY_KEY] as NeuroEntry[]);
                        setAcneEntries(snap[ACNE_DIARY_KEY] as AcneEntry[]);
                        setHematoEntries(snap[HEMATO_DIARY_KEY] as HematoEntry[]);
                        setHealthEntries(snap[HEALTH_DIARY_KEY] as UnifiedHealthEntry[]);
                        setWeights(snap[WEIGHT_LOG_KEY] as ReturnType<typeof getWeightLog>);
                        setCardioLog(snap['he_cardio_sessions'] as ReturnType<typeof loadCardioLog>);
                        setGoals(goalsSnap);
                        setRoutine(migrateLegacyRoutine(sessionSnap[ROUTINE_KEY] ?? null));
                        try {
                          await enqueuePhotoOp(async () => {
                            if (resetPhotoGeneration.current !== undoGeneration) return;
                            await storeModule.restoreWeightPhotos(photosSnap);
                          });
                        } catch {
                          if (resetPhotoGeneration.current === undoGeneration) {
                            toastStore.error(L('⚠ Не удалось восстановить фото веса'));
                          }
                        }
                        try {
                          await reportPhotoStore.restoreReportPhotos(reportPhotosSnap);
                        } catch {
                          if (resetPhotoGeneration.current === undoGeneration) {
                            toastStore.error(L('⚠ Не удалось восстановить фото отчётов'));
                          }
                        }
                      })();
                    },
                  );
                }}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  minWidth: 44,
                  background: 'linear-gradient(135deg, rgba(239,68,68,0.2), rgba(239,68,68,0.06))',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(239,68,68,0.14)',
                }}
              >
                <NativeIcon name="trash" size={14} /> {resetConfirmOpen ? L('Подтвердить сброс') : L('Сбросить всё')}
              </button>
              {resetConfirmOpen && (
                <button
                  type="button"
                  onClick={() => disarmResetConfirm()}
                  className="pf-data-btn"
                  style={{
                    padding: '10px 16px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 800,
                    minHeight: 48,
                    minWidth: 44,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.16)',
                    color: '#fff',
                  }}
                >
                  {L('Отмена сброса')}
                </button>
              )}
            </div>
            {resetConfirmOpen && (
              <div
                ref={resetConfirmDialogRef}
                role="alertdialog"
                aria-label={L('Подтверждение сброса дневников')}
                aria-describedby="pf-reset-confirm-desc"
                tabIndex={-1}
                style={{
                  marginTop: 10,
                  padding: 12,
                  borderRadius: 14,
                  background: 'rgba(239,68,68,0.12)',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fecaca',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                }}
              >
                <span id="pf-reset-confirm-desc" role="alert" aria-live="assertive">
                  {L(
                    'Удалить ВСЕ записи ВСЕХ встроенных дневников? Сразу после сброса доступна отмена (undo). Подтверждение автоматически отменится через 5 секунд.',
                  )}
                </span>
              </div>
            )}
            {importError && (
              <div
                role="alert"
                style={{
                  marginTop: 10,
                  padding: 12,
                  borderRadius: 14,
                  background: 'rgba(239,68,68,0.12)',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fecaca',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                }}
              >
                {importError}
              </div>
            )}
            {pendingImport && (
              <div
                role="alertdialog"
                aria-label={L('Подтверждение импорта дневников')}
                style={{
                  marginTop: 10,
                  padding: 12,
                  borderRadius: 14,
                  background: withAlpha(colors.primary, '1f'),
                  border: `1px solid ${withAlpha(colors.primary, '66')}`,
                  color: '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                  {locale === 'en' ? (
                    <>
                      File <b>{pendingImport.fileName}</b> verified. Import will replace the current diary entries
                      present in the file.
                      {pendingImport.goals
                        ? ' Choose how to handle goals: merge with yours or replace with imported ones.'
                        : ''}
                    </>
                  ) : (
                    <>
                      Файл <b>{pendingImport.fileName}</b> проверен. Импорт заменит текущие записи дневников, которые
                      есть в файле.
                      {pendingImport.goals
                        ? ' Выберите режим для целей: объединить со своими или заменить импортированными.'
                        : ''}
                    </>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {pendingImport.goals ? (
                    <>
                      <button
                        type="button"
                        disabled={importBusy}
                        onClick={() => void applyImport('merge')}
                        className="pf-data-btn"
                        style={{
                          padding: '10px 14px',
                          borderRadius: 12,
                          cursor: 'pointer',
                          fontSize: 12.5,
                          fontWeight: 800,
                          minHeight: 48,
                          background: `linear-gradient(135deg, ${withAlpha(colors.primary, '42')}, ${withAlpha(colors.primary, '1a')})`,
                          border: `1px solid ${withAlpha(colors.primary, '80')}`,
                          color: '#fff',
                        }}
                      >
                        {L('Объединить цели и импортировать')}
                      </button>
                      <button
                        type="button"
                        disabled={importBusy}
                        onClick={() => void applyImport('replace')}
                        className="pf-data-btn"
                        style={{
                          padding: '10px 14px',
                          borderRadius: 12,
                          cursor: 'pointer',
                          fontSize: 12.5,
                          fontWeight: 800,
                          minHeight: 48,
                          background: 'linear-gradient(135deg, rgba(245,158,11,0.26), rgba(245,158,11,0.1))',
                          border: '1px solid rgba(245,158,11,0.5)',
                          color: '#fff',
                        }}
                      >
                        {L('Заменить цели и импортировать')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={importBusy}
                      onClick={() => void applyImport('merge')}
                      className="pf-data-btn"
                      style={{
                        padding: '10px 14px',
                        borderRadius: 12,
                        cursor: 'pointer',
                        fontSize: 12.5,
                        fontWeight: 800,
                        minHeight: 48,
                        background: `linear-gradient(135deg, ${withAlpha(colors.primary, '42')}, ${withAlpha(colors.primary, '1a')})`,
                        border: `1px solid ${withAlpha(colors.primary, '80')}`,
                        color: '#fff',
                      }}
                    >
                      {L('Импортировать')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPendingImport(null);
                      setImportError(null);
                    }}
                    className="pf-data-btn"
                    style={{
                      padding: '10px 14px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 800,
                      minHeight: 48,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.16)',
                      color: '#fff',
                    }}
                  >
                    {L('Отмена импорта')}
                  </button>
                </div>
              </div>
            )}
          </AccordionSection>

          <AccordionSection
            title={L('Дневники в других блоках')}
            subtitle={L('Быстрый переход к дневнику нужного блока (с подтверждением)')}
            icon={<NativeIcon name="share" size={20} />}
            color={colors.blue}
          >
            <QuickLinkRow links={QUICK_DIARY_LINKS} ariaLabel={L('Дневники в других блоках')} onNavigate={onNavigate} />
          </AccordionSection>

          {/* ── Модальные окна для быстрого добавления из карточек дневников ── */}
          {/* Закрытые модалки не монтируются вовсе: раньше все семь всегда
              рендерились (даже скрытые) и пересобирали разметку на каждый рендер
              вкладки. Открывается — монтируется, закрылась — снимается. */}
          {addSleepOpen && (
            <AddSleepModal
              open={addSleepOpen}
              onClose={() => setAddSleepOpen(false)}
              onSave={(e) => {
                const prevDiaryRaw = readRawKey(SLEEP_DIARY_KEY);
                const prevArchiveRaw = readRawKey(SLEEP_DIARY_ARCHIVE_KEY);
                const prev = sleepEntries;
                const replaced = prev.some((x) => x.date === e.date);
                const updated = [...prev.filter((x) => x.date !== e.date), e].sort((a, b) =>
                  b.date.localeCompare(a.date),
                );
                const saved = commitSleepEntriesFromQuickAdd(updated);
                if (!saved) {
                  toastSaveFailed(locale);
                  return false;
                }
                setSleepEntries(saved);
                pushUndo(routineUndoLabel(L(replaced ? 'запись обновлена' : 'запись добавлена')), () => {
                  if (restoreSleepSnapshot(prevDiaryRaw, prevArchiveRaw)) {
                    setSleepEntries(loadDiary<SleepEntry>(SLEEP_DIARY_KEY));
                  } else {
                    toastSaveFailed(locale);
                  }
                });
                if (routine?.step === 'sleep') advanceRoutine();
                return true;
              }}
            />
          )}
          {addBPOpen && (
            <AddBPModal
              open={addBPOpen}
              presetTimeOfDay={
                routine?.step === 'bp' ? (routine.kind === 'evening' ? 'evening' : 'morning') : undefined
              }
              onClose={() => setAddBPOpen(false)}
              onSave={(e) => {
                const entry: CoreBPEntry = {
                  id: e.id || generateEntryId(),
                  date: e.date,
                  timestamp: e.timestamp || Date.now(),
                  systolic: Number(e.systolic),
                  diastolic: Number(e.diastolic),
                  hr: Number(e.hr ?? e.pulse),
                  timeOfDay: e.timeOfDay,
                  arm: e.arm,
                  position: e.position,
                  symptoms: Array.isArray(e.symptoms) ? e.symptoms : undefined,
                  medicationTaken: !!e.medicationTaken,
                  notes: e.notes,
                };
                const prev = getBpEntries();
                const existing = prev.filter((x) => x.id !== entry.id);
                const updated = writeBpEntries([...existing, entry]);
                if (!updated) return false;
                setBpEntries(updated.map((x) => ({ ...x, pulse: x.hr })));
                pushUndo(routineUndoLabel(L('давление записано')), () => {
                  const restored = writeBpEntries(prev);
                  if (restored) setBpEntries(restored.map((x) => ({ ...x, pulse: x.hr })));
                });
                if (routine?.step === 'bp') advanceRoutine();
                return true;
              }}
            />
          )}
          {addBodyMeasurementsOpen && (
            <AddBodyMeasurementsModal
              open={addBodyMeasurementsOpen}
              onClose={() => setAddBodyMeasurementsOpen(false)}
              onSave={(e) =>
                commitWeightSave(e).catch(() => {
                  toastWeightSaveError(locale);
                  return false;
                })
              }
            />
          )}
          {addWeightOpen && (
            <AddWeightModal
              open={addWeightOpen}
              onClose={() => setAddWeightOpen(false)}
              onSave={(e) =>
                commitWeightSave(e).catch(() => {
                  toastWeightSaveError(locale);
                  return false;
                })
              }
            />
          )}
          {addInjectionOpen && (
            <AddInjectionModal
              open={addInjectionOpen}
              onClose={() => setAddInjectionOpen(false)}
              onSave={(e) => {
                const prev = injectionEntries;
                const prevLiveRaw = readRawKey(INJECTION_DIARY_KEY);
                const prevArchiveRaw = readRawKey(INJECTION_DIARY_ARCHIVE_KEY);
                const sub = (x: { substance?: unknown }) =>
                  String(x.substance ?? '')
                    .trim()
                    .toLowerCase();
                const replaced = prev.some((x) => x.date === e.date && sub(x) === sub(e));
                const updated = [...prev.filter((x) => !(x.date === e.date && sub(x) === sub(e))), e].sort((a, b) =>
                  a.date.localeCompare(b.date),
                );
                const saved = commitInjectionEntriesFromQuickAdd(updated);
                if (!saved) {
                  toastSaveFailed(locale);
                  return false;
                }
                setInjectionEntries(saved);
                pushUndo(L(replaced ? 'Запись инъекции обновлена' : 'Запись инъекции добавлена'), () => {
                  if (restoreInjectionSnapshot(prevLiveRaw, prevArchiveRaw)) {
                    setInjectionEntries(loadDiary<InjectionEntry>(INJECTION_DIARY_KEY));
                  } else {
                    toastStore.error(L('⚠ Не удалось отменить изменение: недостаточно места на устройстве'));
                  }
                });
                return true;
              }}
            />
          )}
          {addHealthOpen && (
            <AddHealthModal
              open={addHealthOpen}
              onClose={() => setAddHealthOpen(false)}
              onSave={(e) => {
                const prevUnified = healthEntries;
                const prevHealthArchiveRaw = readRawKey(UNIFIED_HEALTH_ARCHIVE_KEY);
                const prevPain = painEntries;
                const prevNeuro = neuroEntries;
                const prevAcne = acneEntries;
                const prevHemato = hematoEntries;
                const prevSymptoms = symptomEntries;
                const existingForDate = healthEntries.find((x) => x.date === e.date);
                // AddHealthModal уже сливает запись с существующей за дату
                // (mergeHealthEntry внутри модалки) — второй merge здесь дублировал
                // заметки и разделы («A · A · B»). Берём запись как есть.
                const mergedEntry = e;
                const replacedHealth = !!existingForDate;
                const updated = [...healthEntries.filter((x) => x.date !== e.date), mergedEntry].sort((a, b) =>
                  b.date.localeCompare(a.date),
                );
                const painNext = e.pain
                  ? [...painEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.pain }].sort((a, b) =>
                      a.date.localeCompare(b.date),
                    )
                  : undefined;
                const neuroNext = e.neuro
                  ? [...neuroEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.neuro }].sort((a, b) =>
                      a.date.localeCompare(b.date),
                    )
                  : undefined;
                const acneNext = e.acne
                  ? [...acneEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.acne }].sort((a, b) =>
                      a.date.localeCompare(b.date),
                    )
                  : undefined;
                const hematoNext = e.hemato
                  ? [...hematoEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.hemato }].sort((a, b) =>
                      a.date.localeCompare(b.date),
                    )
                  : undefined;
                const symptomsNext =
                  e.symptoms && e.symptoms.length > 0
                    ? [
                        ...symptomEntries.filter((x) => x.date !== e.date),
                        ...e.symptoms.map((s: any) => ({ date: e.date, ...s })),
                      ].sort((a, b) => a.date.localeCompare(b.date))
                    : undefined;
                if (
                  !writeHealthSet({
                    unified: updated,
                    pain: painNext,
                    neuro: neuroNext,
                    acne: acneNext,
                    hemato: hematoNext,
                    symptoms: symptomsNext,
                  })
                )
                  return false;
                setHealthEntries(getUnifiedHealthEntries());
                if (painNext) setPainEntries(painNext);
                if (neuroNext) setNeuroEntries(neuroNext);
                if (acneNext) setAcneEntries(acneNext);
                if (hematoNext) setHematoEntries(hematoNext);
                if (symptomsNext) setSymptomEntries(symptomsNext);
                pushUndo(routineUndoLabel(L(replacedHealth ? 'запись обновлена' : 'запись добавлена')), () => {
                  if (
                    !writeHealthSet({
                      unified: prevUnified,
                      pain: e.pain ? prevPain : undefined,
                      neuro: e.neuro ? prevNeuro : undefined,
                      acne: e.acne ? prevAcne : undefined,
                      hemato: e.hemato ? prevHemato : undefined,
                      symptoms: e.symptoms && e.symptoms.length > 0 ? prevSymptoms : undefined,
                    })
                  )
                    return;
                  if (!restoreHealthArchiveRaw(prevHealthArchiveRaw)) {
                    toastStore.error(L('⚠ Не удалось восстановить архив здоровья'));
                  }
                  setHealthEntries(getUnifiedHealthEntries());
                  if (e.pain) setPainEntries(prevPain);
                  if (e.neuro) setNeuroEntries(prevNeuro);
                  if (e.acne) setAcneEntries(prevAcne);
                  if (e.hemato) setHematoEntries(prevHemato);
                  if (e.symptoms && e.symptoms.length > 0) setSymptomEntries(prevSymptoms);
                });
                if (routine?.step === 'health') advanceRoutine();
                return true;
              }}
            />
          )}
          {addCardioOpen && (
            <AddCardioModal
              open={addCardioOpen}
              onClose={() => setAddCardioOpen(false)}
              onSave={(e: any) => {
                const prev = loadCardioLog() || [];
                const updated = [...prev.filter((x: any) => x.date !== e.date), e].sort((a: any, b: any) =>
                  a.date.localeCompare(b.date),
                );
                // Заменяем запись за ту же дату в хранилище (не только в UI):
                // saveCardioLogEntry дедуплицирует по id и оставлял старую
                // сессию за эту дату, которая всплывала после перезагрузки.
                if (!persistCardio(updated)) return false;
                setCardioLog(updated);
                pushUndo(L('Кардио-сессия добавлена'), () => {
                  if (persistCardio(prev)) setCardioLog(prev);
                });
                return true;
              }}
            />
          )}
        </>
      )}

      <style>{`
        @keyframes snackbar-in {
          from { transform: translateY(20px) scale(0.97); opacity: 0; }
          to { transform: translateY(0) scale(1); opacity: 1; }
        }
        @keyframes snackbar-shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
        @keyframes diary-row-in {
          from { transform: translateX(-8px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        @keyframes diary-pulse {
          0% { box-shadow: 0 0 0 0 rgba(239,68,68,0.4); }
          70% { box-shadow: 0 0 0 6px rgba(239,68,68,0); }
          100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); }
        }
      `}</style>
      <Snackbar action={topUndo(undoQueue)} onUndo={applyTopUndo} onDismiss={dismissTopUndoAction} />
    </div>
  );
};
