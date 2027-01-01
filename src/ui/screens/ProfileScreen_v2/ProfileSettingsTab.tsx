/**
 * ProfileSettingsTab — вкладка "Настройки" + контакты + экспорт/импорт + сброс.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React, { useRef, useState } from 'react';
import {
  useProfileRefresh,
  updateProfile,
  clearSnapshots,
  hasStoredProfile,
  getFreshInstallSettings,
  notifyAll,
} from '../../../core/profile-manager';
import { getDefaultSettings, type UnifiedSettings, type UserProfile, type UserRole } from '../../../core/types';
import { clearProfileDiaryStorage } from './profile-reset';
import { normalizeProfileUnits } from '../../../core/profile-units';
import { AccordionSection, FieldRow, PopupValueEditor, colors, withAlpha } from './ui';
import { NativeIcon } from '../../native/NativeIcons';
import { isDesktopApp, isNativeApp } from '../../../core/app-platform';
import { DesktopWindowsCard } from '../../desktop/DesktopWindowsCard';
import { DesktopSecurityCard } from '../../desktop/DesktopSecurityCard';
import { DesktopUpdateCard } from '../../desktop/DesktopUpdateCard';
import { ruCount, RU_ENTRIES, RU_SETTINGS } from '../../../engines/ru-plural';
import { WidgetsSetupCard } from '../../../ui/native/WidgetsSetupCard';
import { localIsoDate } from '../../../core/local-date';
import { AppearanceSetupCard } from '../../../ui/native/AppearanceSetupCard';
import { BiometrySetupCard } from '../../../ui/native/BiometrySetupCard';
import { NativeFeaturesCard } from '../../../ui/native/NativeFeaturesCard';
import { UpdateCheckCard } from '../../../ui/native/UpdateCheckCard';
import { RemindersCard } from '../../../ui/native/RemindersCard';
import { WebPushCard } from './WebPushCard';
import { ProfilePrivacyCard } from './ProfilePrivacyCard';
import { SyncLinkSection } from './SyncLinkSection';
import { ModulesSettingsCard } from './ModulesSettingsCard';
import { copyOrShareText, saveTextFileApk } from '../../../core/apk-share';
import { shareOutcomeText } from './profile-i18n';
import { toastStore } from '../../../core/toast';
import { ConfirmDialogProvider, useConfirmDialog } from '../TrainingScreen_parts/ConfirmDialog';
import { useLocale, pick, setLocale, type Locale } from '../../../data/interactions-labels';
const EMPTY_SETTINGS = {} as any;

const MC_RUNS = [
  { id: '500', label: '500' },
  { id: '1000', label: '1000' },
  { id: '5000', label: '5000' },
  { id: '10000', label: '10000' },
];

type ProfileSettingsTabProps = { onNavigate?: (screen: string) => void; initialSection?: string };

/** Deep-link subTab (`settings-export`) и короткие алиасы (`export`/`import`) → id секции. */
const SETTINGS_SECTION_ALIASES: Record<string, string> = {
  notifications: 'notifications',
  system: 'system',
  export: 'export',
  import: 'export',
  reset: 'reset',
  apk: 'apk',
  windows: 'windows',
  desktop: 'windows',
  sync: 'sync',
  modules: 'modules',
};

function resolveOpenSection(initialSection?: string): string | undefined {
  const raw = String(initialSection ?? '')
    .trim()
    .toLowerCase()
    .replace(/^settings-/, '');
  const id = SETTINGS_SECTION_ALIASES[raw];
  // На Windows-версии секции «4.4 Телефон · APK» нет: её deep-link ведёт в
  // «4.4 Windows · система», чтобы вкладка «Настройки» не открывалась пустой.
  if (id === 'apk' && isDesktopApp()) return 'windows';
  return id;
}

type BusyAction = 'export' | 'import' | 'copy' | 'full-export' | 'full-import' | 'reset' | 'clear-diaries' | null;

interface ImportFailureSummary {
  failedKeys?: string[];
  failedRemovals?: string[];
  failedPhotos?: string[];
  failedStudioPhotos?: string[];
  noteMediaFailed?: number;
  approachVideosFailed?: number;
  errors?: string[];
}

function describeImportFailure(r: ImportFailureSummary): string {
  const parts: string[] = [];
  if (r.failedKeys?.length) parts.push(`не записано ключей: ${r.failedKeys.length}`);
  if (r.failedRemovals?.length) parts.push(`не удалено старых ключей: ${r.failedRemovals.length}`);
  if (r.failedPhotos?.length) parts.push(`не восстановлено фото веса: ${r.failedPhotos.length}`);
  if (r.failedStudioPhotos?.length) parts.push(`не восстановлено фото студии: ${r.failedStudioPhotos.length}`);
  if (r.noteMediaFailed) parts.push(`не восстановлено вложений заметок: ${r.noteMediaFailed}`);
  if (r.approachVideosFailed) parts.push(`не восстановлено видео подходов: ${r.approachVideosFailed}`);
  if (!parts.length && r.errors?.length) parts.push(r.errors[0]);
  return parts.join('; ') || 'часть данных не записана';
}

/** Флаги `*Omitted` из describeBackup: что не попало в файл копии. */
export interface BackupOmittedFlags {
  photosOmitted?: boolean;
  studioPhotosOmitted?: boolean;
  reportPhotosOmitted?: boolean;
  noteMediaOmitted?: boolean;
  approachVideosOmitted?: boolean;
}

const BACKUP_OMITTED_FIELDS: ReadonlyArray<{ key: keyof BackupOmittedFlags; ru: string; en: string }> = [
  { key: 'photosOmitted', ru: 'фото веса', en: 'weight photos' },
  { key: 'studioPhotosOmitted', ru: 'фото студии', en: 'studio photos' },
  { key: 'reportPhotosOmitted', ru: 'фото отчётов', en: 'report photos' },
  { key: 'noteMediaOmitted', ru: 'вложения заметок', en: 'note attachments' },
  { key: 'approachVideosOmitted', ru: 'видео подходов', en: 'approach videos' },
];

/**
 * Все флаги `*Omitted` из `describeBackup`: фото веса, студии, отчётов,
 * вложения заметок и любые будущие — чтобы «копия готова» не соврала.
 */
export function backupOmittedParts(info: unknown): { ru: string[]; en: string[] } {
  const out = { ru: [] as string[], en: [] as string[] };
  if (!info || typeof info !== 'object') return out;
  const rec = info as Record<string, unknown>;
  for (const field of BACKUP_OMITTED_FIELDS) {
    if (rec[field.key] === true) {
      out.ru.push(field.ru);
      out.en.push(field.en);
    }
  }
  const known = new Set<string>(BACKUP_OMITTED_FIELDS.map((f) => f.key));
  for (const [key, value] of Object.entries(rec)) {
    if (value !== true || known.has(key) || !/Omitted$/.test(key)) continue;
    out.ru.push('прочие данные');
    out.en.push('other data');
    break;
  }
  return out;
}

/** Хвост тоста экспорта полной копии: что именно не вошло (лимит размера). */
export function backupOmittedSuffix(info: unknown, locale: Locale): string {
  const parts = backupOmittedParts(info);
  if (!parts.ru.length) return '';
  return pick(
    locale,
    ` Не вошли: ${parts.ru.join('; ')} (лимит размера).`,
    ` Not included: ${parts.en.join('; ')} (size limit).`,
  );
}

/** Поля describeBackup, нужные для текста подтверждения восстановления. */
export interface BackupDescriptionLike {
  createdAt: string;
  spaces: number;
  records: number;
  keys: number;
  photos: number;
  photosOmitted: boolean;
  noteMedia: number;
  noteMediaOmitted: boolean;
  studioPhotos?: number;
  studioPhotosOmitted?: boolean;
  reportPhotos?: number;
  reportPhotosOmitted?: boolean;
  approachVideos?: number;
  approachVideosOmitted?: boolean;
}

/**
 * Текст подтверждения восстановления полной копии: честно про ВСЕ три вида
 * фото (вес, студия восстановления, отчёты) и про то, что снимки на устройстве,
 * которых нет в файле, при замене будут удалены.
 */
export function buildFullRestoreConfirmMessage(info: BackupDescriptionLike): string {
  const date = String(info.createdAt || '').slice(0, 10) || 'без даты';
  const spaces = info.spaces === 1 ? '1 пространство данных' : `${info.spaces} пространств(а)`;
  const photos = info.photosOmitted
    ? 'Фотографии веса в файл не вошли (слишком большой объём).'
    : info.photos > 0
      ? `Фотографий веса в файле: ${info.photos}.`
      : 'Фотографий веса в файле нет.';
  const studioPhotos = info.studioPhotosOmitted
    ? 'Фото студии восстановления в файл не вошли (лимит размера).'
    : (info.studioPhotos ?? 0) > 0
      ? `Фото студии восстановления в файле: ${info.studioPhotos}.`
      : 'Фото студии восстановления в файле нет.';
  const reportPhotos = info.reportPhotosOmitted
    ? 'Фото отчётов в файл не вошли (лимит размера).'
    : (info.reportPhotos ?? 0) > 0
      ? `Фото отчётов в файле: ${info.reportPhotos}.`
      : 'Фото отчётов в файле нет.';
  const noteFiles = info.noteMediaOmitted
    ? 'Фото и голос заметок в файл не вошли (слишком большой объём).'
    : info.noteMedia > 0
      ? `Вложений заметок в файле: ${info.noteMedia}.`
      : 'Вложений заметок (фото/голос) в файле нет.';
  const approachVideos = info.approachVideosOmitted
    ? 'Видео подходов в файл вошли не все (лимит размера).'
    : (info.approachVideos ?? 0) > 0
      ? `Видео подходов в файле: ${info.approachVideos}.`
      : 'Видео подходов в файле нет.';
  return (
    `Копия от ${date}: ${spaces}, ${ruCount(info.records, RU_ENTRIES)} в базе, ${ruCount(info.keys, RU_SETTINGS)}.\n\n` +
    'Восстановление ЗАМЕНИТ все данные на этом устройстве — профиль, дневники, анализы и ' +
    'данные всех атлетов; старые ключи и фото веса, фото студии восстановления и фото отчётов, ' +
    'которых нет в файле, будут удалены. Фото веса, студии и отчётов заменяются целиком: снимки ' +
    'на этом устройстве, не попавшие в файл (включая копии, сделанные до появления этих фото, ' +
    'и копии, где фото не вошли из-за лимита размера), будут удалены. ' +
    photos +
    ' ' +
    studioPhotos +
    ' ' +
    reportPhotos +
    ' ' +
    noteFiles +
    ' ' +
    approachVideos +
    ' ' +
    'Черновики в файл не входят и будут очищены. ' +
    'Отменить это нельзя.\n\nПродолжить?'
  );
}

/** Поля профиля, которые принимает импорт из файла профиля (без произвольных ключей). */
const PROFILE_IMPORT_TOP_KEYS = new Set(['id', 'name', 'role', 'settings']);
const PROFILE_IMPORT_SETTINGS_SECTIONS = new Set([
  'personal',
  'training',
  'pharma',
  'health',
  'nutrition',
  'goals',
  'labs',
  'symptoms',
  'lifestyle',
  'system',
]);
const PROFILE_IMPORT_ROLES = new Set<UserRole>(['user', 'coach', 'doctor', 'admin', 'editor']);
/** Легаси-поля, где объект — такой же допустимый формат, как и массив (см. profile-manager). */
const PROFILE_IMPORT_ARRAY_OR_OBJECT_FIELDS = new Set(['nutrition.foodIntolerances', 'nutrition.tasteProfile']);

/**
 * Легаси-плоские поля настроек → вложенные секции (1:1 с FLAT_TO_NESTED в
 * core/profile-manager.ts): старые профили хранили `settings.age`, `settings.weight`,
 * `settings.chronicConditions` и т.п. на верхнем уровне settings, а не в секциях.
 */
const PROFILE_IMPORT_LEGACY_FLAT_FIELDS: Record<string, readonly [string, string]> = {
  age: ['personal', 'age'],
  weight: ['personal', 'weight'],
  height: ['personal', 'height'],
  sex: ['personal', 'sex'],
  bodyFat: ['personal', 'bodyFat'],
  bloodType: ['personal', 'bloodType'],
  emergencyName: ['personal', 'emergencyName'],
  emergencyPhone: ['personal', 'emergencyPhone'],
  sportType: ['training', 'sportType'],
  trainingExperience: ['training', 'experience'],
  trainingLevel: ['training', 'level'],
  workoutsPerWeek: ['training', 'daysPerWeek'],
  avgWorkoutMinutes: ['training', 'minutesPerSession'],
  primaryGoal: ['training', 'primaryGoal'],
  goal: ['training', 'primaryGoal'],
  weakPoints: ['training', 'weakPoints'],
  pmSquat: ['training', 'pmSquat'],
  pmBench: ['training', 'pmBench'],
  pmDead: ['training', 'pmDeadlift'],
  workMax: ['training', 'workMax'],
  equipment: ['training', 'equipment'],
  recovery: ['training', 'recovery'],
  motivation: ['training', 'motivation'],
  doms: ['training', 'doms'],
  phase: ['pharma', 'phase'],
  courseStartDate: ['pharma', 'courseStartDate'],
  pharmaExperience: ['pharma', 'experience'],
  totalCycles: ['pharma', 'totalCycles'],
  trainingCycleGoal: ['pharma', 'trainingCycleType'],
  cycleWeeks: ['pharma', 'trainingCycleWeeks'],
  previousCycles: ['pharma', 'previousCycles'],
  timeSinceLastCycle: ['pharma', 'timeSinceLastCycle'],
  yearsOnGear: ['pharma', 'yearsOnGear'],
  monthsSinceLastCourse: ['pharma', 'monthsSinceLastCourse'],
  hcgEnabled: ['pharma', 'hcgEnabled'],
  aiEnabled: ['pharma', 'aiEnabled'],
  chronicConditions: ['health', 'chronicConditions'],
  genetics: ['health', 'genetics'],
  injuries: ['health', 'injuries'],
  excludedSupplements: ['health', 'excludedSupplements'],
  excludedMeds: ['health', 'excludedMeds'],
  allergyNotes: ['health', 'drugAllergies'],
  drugAllergies: ['health', 'drugAllergies'],
  dietType: ['nutrition', 'dietType'],
  mealsPerDay: ['nutrition', 'mealsPerDay'],
  cookingSkill: ['nutrition', 'cookingSkill'],
  foodAllergies: ['nutrition', 'foodAllergies'],
  foodIntolerances: ['nutrition', 'foodIntolerances'],
  excludedFoods: ['nutrition', 'excludedFoods'],
  preferredFoods: ['nutrition', 'preferredFoods'],
  proteinPerKg: ['nutrition', 'proteinPerKg'],
  fiberG: ['nutrition', 'fiberG'],
  omega3G: ['nutrition', 'omega3G'],
  sodiumG: ['nutrition', 'sodiumG'],
  potassiumG: ['nutrition', 'potassiumG'],
  alcoholPerWeek: ['nutrition', 'alcoholPerWeek'],
  currentSupplements: ['nutrition', 'currentSupplements'],
  currentMedications: ['nutrition', 'currentMedications'],
  baselineSleepHours: ['lifestyle', 'sleepHours'],
  sleepHours: ['lifestyle', 'sleepHours'],
  baselineSleepQuality: ['lifestyle', 'sleepQuality'],
  sleepQuality: ['lifestyle', 'sleepQuality'],
  chronotype: ['lifestyle', 'chronotype'],
  bedtime: ['lifestyle', 'bedtime'],
  wakeTime: ['lifestyle', 'wakeTime'],
  baselineHrvRatio: ['lifestyle', 'baselineHrvRatio'],
  hrvRatio: ['lifestyle', 'baselineHrvRatio'],
  fatigueLevel: ['lifestyle', 'fatigueLevel'],
  baselineStressLevel: ['lifestyle', 'stressLevel'],
  stressLevel: ['lifestyle', 'stressLevel'],
  dailySteps: ['lifestyle', 'dailySteps'],
  dailyWaterLiters: ['lifestyle', 'dailyWaterLiters'],
  smoke: ['lifestyle', 'smoke'],
  activityLevel: ['lifestyle', 'activityLevel'],
  nightAwakenings: ['lifestyle', 'nightAwakenings'],
  mcRuns: ['system', 'mcRuns'],
  forceNoLabsPenalty: ['system', 'forceNoLabsPenalty'],
  preferredUnits: ['system', 'preferredUnits'],
  notificationsEnabled: ['system', 'notificationsEnabled'],
  privacyLevel: ['system', 'privacyLevel'],
  nutritionFactor: ['system', 'nutritionFactor'],
  trainingFactor: ['system', 'trainingFactor'],
  hasHIIT: ['system', 'hasHIIT'],
  volumeTonnes: ['system', 'volumeTonnes'],
  lissMinutesPerWeek: ['system', 'lissMinutesPerWeek'],
  targetWeight: ['system', 'targetWeight'],
  targetBodyFat: ['system', 'targetBodyFat'],
  email: ['system', 'email'],
  goalTimelineWeeks: ['system', 'goalTimelineWeeks'],
  secondaryGoals: ['system', 'secondaryGoals'],
};

/** Поля-массивы, нормализуемые при чтении в profile-manager (ARRAY_FIELDS). */
const PROFILE_IMPORT_LEGACY_ARRAY_FIELDS: Record<string, readonly string[]> = {
  health: ['chronicConditions', 'excludedSupplements', 'excludedMeds'],
  nutrition: [
    'foodAllergies',
    'foodIntolerances',
    'excludedFoods',
    'preferredFoods',
    'excludedCategories',
    'lockedFoods',
    'tasteProfile',
  ],
  training: ['weakPoints', 'equipment', 'daysOfWeek'],
};

/** string[]-поля, где легаси-строки хранились через запятую/точку с запятой (CSV_ARRAY_FIELDS). */
const PROFILE_IMPORT_CSV_ARRAY_FIELDS = new Set([
  'health.chronicConditions',
  'health.excludedSupplements',
  'health.excludedMeds',
  'nutrition.foodAllergies',
  'nutrition.foodIntolerances',
  'nutrition.excludedFoods',
  'nutrition.preferredFoods',
  'nutrition.excludedCategories',
  'nutrition.lockedFoods',
  'nutrition.tasteProfile',
  'training.weakPoints',
  'training.equipment',
]);

/** Числовые легаси-массивы (training.daysOfWeek) — строки/JSON → number[]. */
const PROFILE_IMPORT_NUMBER_ARRAY_FIELDS = new Set(['training.daysOfWeek']);

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function splitLegacyCsv(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,;\n]+/)) {
    const token = part.trim();
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
}

function normalizeLegacyStringTokens(list: unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const token = item.trim();
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
}

function normalizeLegacyNumberTokens(list: unknown[]): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const item of list) {
    if (typeof item !== 'number' && typeof item !== 'string') continue;
    if (typeof item === 'string' && item.trim() === '') continue;
    const n = Number(item);
    if (!Number.isFinite(n) || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

function tryParseLegacyJsonString(raw: string): unknown[] | Record<string, unknown> | undefined {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    /* битый JSON — ниже fallback на CSV для строковых списков */
  }
  return undefined;
}

function cloneProfileJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneProfileJsonValue);
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = cloneProfileJsonValue(v);
    return out;
  }
  return value;
}

/** CSV/JSON-строки легаси-массивов → массивы (как normalizeArrayFields в profile-manager). */
function normalizeProfileImportLegacyArrays(sections: Record<string, Record<string, unknown>>): void {
  for (const [section, fields] of Object.entries(PROFILE_IMPORT_LEGACY_ARRAY_FIELDS)) {
    const sec = sections[section];
    if (!sec) continue;
    for (const field of fields) {
      const key = `${section}.${field}`;
      const v = sec[field];
      if (v === undefined) continue;
      const isNumberArray = PROFILE_IMPORT_NUMBER_ARRAY_FIELDS.has(key);
      if (Array.isArray(v)) {
        if (isNumberArray && !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
          sec[field] = normalizeLegacyNumberTokens(v);
        }
        continue;
      }
      if (typeof v === 'object' && v !== null) {
        // Объект допустим только в union-полях (foodIntolerances/tasteProfile);
        // в строгих string[] оставляем как есть — строгая валидация отклонит.
        continue;
      }
      if (typeof v === 'string') {
        const parsed = tryParseLegacyJsonString(v);
        if (parsed !== undefined) {
          if (Array.isArray(parsed)) {
            sec[field] = isNumberArray ? normalizeLegacyNumberTokens(parsed) : normalizeLegacyStringTokens(parsed);
          } else if (PROFILE_IMPORT_ARRAY_OR_OBJECT_FIELDS.has(key)) {
            sec[field] = parsed;
          }
        } else if (isNumberArray) {
          sec[field] = normalizeLegacyNumberTokens(splitLegacyCsv(v));
        } else if (PROFILE_IMPORT_CSV_ARRAY_FIELDS.has(key)) {
          sec[field] = splitLegacyCsv(v);
        }
      }
      // Прочие примитивы (числа, булевы) не трогаем — строгая валидация отклонит.
    }
  }
}

function profileSafeJsonError(value: unknown, path: string, depth = 0): string | null {
  if (depth > 12) return `${path}: слишком глубокая вложенность`;
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return null;
  if (type === 'number') return Number.isFinite(value) ? null : `${path}: некорректное число`;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const err = profileSafeJsonError(value[i], `${path}[${i}]`, depth + 1);
      if (err) return err;
    }
    return null;
  }
  if (type === 'object') {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return `${path}.${key}: недопустимый ключ`;
      }
      const err = profileSafeJsonError(nested, `${path}.${key}`, depth + 1);
      if (err) return err;
    }
    return null;
  }
  return `${path}: недопустимое значение`;
}

/** Сверяет типы известных полей секции с дефолтной формой; лишние ключи проверяет на безопасный JSON. */
function validateProfileSectionShape(
  defaults: Record<string, unknown>,
  value: Record<string, unknown>,
  path: string,
  section: string,
): string | null {
  const safeErr = profileSafeJsonError(value, path);
  if (safeErr) return safeErr;
  for (const [key, def] of Object.entries(defaults)) {
    if (!(key in value) || value[key] === undefined) continue;
    const cur = value[key];
    const fieldPath = `${path}.${key}`;
    if (typeof def === 'number') {
      if (typeof cur !== 'number' || !Number.isFinite(cur)) return `${fieldPath}: ожидается число`;
    } else if (typeof def === 'boolean') {
      if (typeof cur !== 'boolean') return `${fieldPath}: ожидается true/false`;
    } else if (typeof def === 'string') {
      if (typeof cur !== 'string') return `${fieldPath}: ожидается строка`;
    } else if (Array.isArray(def)) {
      const tolerant = PROFILE_IMPORT_ARRAY_OR_OBJECT_FIELDS.has(`${section}.${key}`);
      if (tolerant && isPlainRecord(cur)) continue;
      if (!Array.isArray(cur)) return `${fieldPath}: ожидается массив`;
    } else if (isPlainRecord(def)) {
      if (!isPlainRecord(cur)) return `${fieldPath}: ожидается объект`;
      const nestedErr = validateProfileSectionShape(def, cur, fieldPath, `${section}.${key}`);
      if (nestedErr) return nestedErr;
    }
  }
  return null;
}

type ProfileImportValidation = { ok: true; profile: UserProfile } | { ok: false; error: string };

function validateProfileImportPayload(raw: unknown): ProfileImportValidation {
  if (!isPlainRecord(raw)) return { ok: false, error: 'ожидается JSON-объект профиля' };
  for (const key of Object.keys(raw)) {
    if (!PROFILE_IMPORT_TOP_KEYS.has(key)) return { ok: false, error: `неожиданное поле «${key}»` };
  }
  if (!Object.prototype.hasOwnProperty.call(raw, 'settings')) {
    return { ok: false, error: 'нет поля settings' };
  }
  if (raw.id !== undefined && typeof raw.id !== 'string') {
    return { ok: false, error: 'поле id должно быть строкой' };
  }
  if (raw.name !== undefined && typeof raw.name !== 'string') {
    return { ok: false, error: 'поле name должно быть строкой' };
  }
  if (raw.role !== undefined) {
    if (typeof raw.role !== 'string' || !PROFILE_IMPORT_ROLES.has(raw.role as UserRole)) {
      return { ok: false, error: 'поле role имеет недопустимое значение' };
    }
  }
  if (!isPlainRecord(raw.settings)) return { ok: false, error: 'поле settings должно быть объектом' };
  const legacyFlat: Array<[string, unknown]> = [];
  for (const [section, sectionValue] of Object.entries(raw.settings)) {
    if (section === '__proto__' || section === 'constructor' || section === 'prototype') {
      return { ok: false, error: `недопустимый раздел настроек «${section}»` };
    }
    if (PROFILE_IMPORT_SETTINGS_SECTIONS.has(section)) {
      if (!isPlainRecord(sectionValue)) {
        return { ok: false, error: `раздел settings.${section} должен быть объектом` };
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(PROFILE_IMPORT_LEGACY_FLAT_FIELDS, section)) {
      legacyFlat.push([section, sectionValue]);
      continue;
    }
    return { ok: false, error: `неизвестный раздел настроек «${section}»` };
  }
  const settingsSafeErr = profileSafeJsonError(raw.settings, 'settings');
  if (settingsSafeErr) return { ok: false, error: settingsSafeErr };

  // Нормализуем легаси-форму (плоские поля + CSV/JSON-строки массивов) до строгой
  // проверки типов: старые экспорты обязаны импортироваться, а реально битые
  // значения (число вместо массива и т.п.) — по-прежнему отклоняться.
  const normalized: Record<string, Record<string, unknown>> = {};
  for (const [section, sectionValue] of Object.entries(raw.settings)) {
    if (PROFILE_IMPORT_SETTINGS_SECTIONS.has(section)) {
      normalized[section] = cloneProfileJsonValue(sectionValue) as Record<string, unknown>;
    }
  }
  for (const [flatKey, flatValue] of legacyFlat) {
    const [section, field] = PROFILE_IMPORT_LEGACY_FLAT_FIELDS[flatKey];
    if (!normalized[section]) normalized[section] = {};
    if (normalized[section][field] === undefined) {
      normalized[section][field] = cloneProfileJsonValue(flatValue);
    }
  }
  normalizeProfileImportLegacyArrays(normalized);
  if (normalized.training && 'daysOfWeek' in normalized.training && !Array.isArray(normalized.training.daysOfWeek)) {
    return { ok: false, error: 'settings.training.daysOfWeek: ожидается массив' };
  }

  const defaults = getDefaultSettings() as unknown as Record<string, Record<string, unknown>>;
  const settings: Record<string, unknown> = {};
  for (const [section, sectionValue] of Object.entries(normalized)) {
    const sectionErr = validateProfileSectionShape(
      defaults[section] || {},
      sectionValue,
      `settings.${section}`,
      section,
    );
    if (sectionErr) return { ok: false, error: sectionErr };
    settings[section] = sectionValue;
  }
  return {
    ok: true,
    profile: {
      id: typeof raw.id === 'string' ? raw.id : '',
      name: typeof raw.name === 'string' ? raw.name : '',
      role: typeof raw.role === 'string' ? (raw.role as UserRole) : 'user',
      settings: settings as unknown as UnifiedSettings,
    },
  };
}

function verifyImportedProfileReadBack(expected: UserProfile): string | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem('he_profile_v2');
  } catch {
    return 'не удалось прочитать профиль после записи';
  }
  if (raw === null) return 'профиль не найден в хранилище после записи';
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return 'запись профиля повреждена';
  }
  if (!isPlainRecord(saved) || !isPlainRecord(saved.settings)) return 'профиль записан в неверном формате';
  if (saved.id !== expected.id || saved.name !== expected.name || saved.role !== expected.role) {
    return 'поля профиля не совпали после записи';
  }
  if (JSON.stringify(saved.settings) !== JSON.stringify(expected.settings)) {
    return 'настройки профиля не совпали после записи';
  }
  return null;
}

/** Ключи состояния напоминаний, которые восстанавливаются из файла копии (не device-only). */
const BACKUP_RESTORED_REMINDER_KEYS = ['he_coach_reminders', 'he_ss_reminder_ids_v1'] as const;

/**
 * importBackup сохраняет device-only напоминания (he_reminders_v1, he_pharma_remind_v1,
 * he_notify_prefs_v1, he_notify_due_ids_v1) и не перетирает их значениями из файла,
 * но затем внутри вызывает полный cancelAllUserNotifications, который гасит
 * he_coach_reminders, чистит he_ss_reminder_ids_v1 и обнуляет he_notify_due_ids_v1.
 * Возвращаем ключам состояние, которое было бы без этой мутации: device-only
 * due ids — локальные (снятые до restore), остальные — из файла копии.
 */
function captureReminderDueIdsBeforeBackup(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('he_notify_due_ids_v1') : null;
  } catch {
    return null;
  }
}

function restoreReminderStateAfterBackup(parsed: unknown, dueIdsBeforeBackup: string | null): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (dueIdsBeforeBackup === null) localStorage.removeItem('he_notify_due_ids_v1');
      else localStorage.setItem('he_notify_due_ids_v1', dueIdsBeforeBackup);
    }
  } catch {
    /* ignore */
  }
  if (!isPlainRecord(parsed)) return;
  const backupLocal = parsed.localStorage;
  if (!isPlainRecord(backupLocal)) return;
  for (const key of BACKUP_RESTORED_REMINDER_KEYS) {
    try {
      const value = backupLocal[key];
      if (typeof value === 'string') localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Снять старые будильники перед перезагрузкой после импорта профиля/копии
 * БЕЗ мутации сохранённых настроек напоминаний (cancel-only), затем вернуть
 * включённые напоминания в расписание. После reload initDueNotificationsSync
 * повторит пересборку идемпотентно.
 */
async function cancelForProfileReplaceAndReschedule(): Promise<boolean> {
  let cancelOk = false;
  let mod: typeof import('../../../core/notifications') | null = null;
  try {
    mod = await import('../../../core/notifications');
    const res = await mod.cancelAllUserNotifications(undefined, undefined, { preserveState: true });
    cancelOk = res !== false;
  } catch {
    cancelOk = false;
  }
  try {
    if (mod && typeof mod.rescheduleStoredReminderAlarms === 'function') {
      await mod.rescheduleStoredReminderAlarms();
    }
  } catch {
    /* необязательный слой — reload всё равно пересоберёт расписание */
  }
  return cancelOk;
}

const ProfileSettingsTabInner: React.FC<ProfileSettingsTabProps> = ({ initialSection }) => {
  const locale = useLocale();
  const { confirm: confirmDialog } = useConfirmDialog();
  const profile = useProfileRefresh();
  const openSection = resolveOpenSection(initialSection);
  // Свежая установка: getProfile() отдаёт seeded-дефолты для движков, но настройки
  // не должны показывать/сохранять их как введённые пользователем.
  const settings = (hasStoredProfile() ? profile.settings || EMPTY_SETTINGS : EMPTY_SETTINGS) as any;
  const [system, setSystem] = useState<UnifiedSettings['system']>(
    settings.system || {
      mcRuns: 0,
      forceNoLabsPenalty: false,
      preferredUnits: 'metric',
      notificationsEnabled: false,
      privacyLevel: 'private',
      nutritionFactor: 1,
      trainingFactor: 1,
      hasHIIT: false,
      volumeTonnes: 0,
      lissMinutesPerWeek: 0,
    },
  );

  React.useEffect(() => {
    setSystem((prev) => ({ ...prev, ...(settings.system || {}) }));
  }, [settings.system]);

  const update = (patch: Partial<UnifiedSettings['system']>) => {
    // Берём свежие настройки из useProfileRefresh, чтобы избежать stale closure
    const cur = (hasStoredProfile() ? profile.settings || EMPTY_SETTINGS : EMPTY_SETTINGS) as any;
    const next = { ...(cur.system || {}), ...patch };
    setSystem(next);
    updateProfile({ settings: { ...cur, system: next } });
  };

  // Экспорт/копия на чистой установке не должны уносить seeded-дефолты
  // (30 лет / 70 кг / 15% жира): иначе импорт на другом устройстве сделает
  // демо-числа «настоящими» данными пользователя.
  const exportProfile = hasStoredProfile() ? profile : { ...profile, settings: getFreshInstallSettings() };

  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const busyRef = useRef<BusyAction>(null);
  const beginBusy = (action: Exclude<BusyAction, null>): boolean => {
    if (busyRef.current) return false;
    busyRef.current = action;
    setBusyAction(action);
    return true;
  };
  const endBusy = () => {
    busyRef.current = null;
    setBusyAction(null);
  };
  const busy = busyAction !== null;
  const backupBusy = busyAction === 'full-export';
  const fullImportBusy = busyAction === 'full-import';

  /**
   * Общий выбор JSON-файла: пока системный диалог открыт или файл читается,
   * повторный запуск заблокирован (busyRef), а отмена снимает блокировку.
   */
  const openJsonFile = (
    accept: string,
    action: Exclude<BusyAction, null>,
    onFile: (file: File, release: () => void) => void,
  ) => {
    if (busyRef.current) return;
    if (!beginBusy(action)) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    let settled = false;
    let picked = false;
    function release() {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.removeEventListener('cancel', onCancel);
      endBusy();
    }
    function onFocus() {
      // Страховка для старых WebView без события cancel: фокус вернулся, файл не выбран.
      window.setTimeout(() => {
        if (!picked && (!input.files || input.files.length === 0)) release();
      }, 250);
    }
    function onCancel() {
      release();
    }
    input.addEventListener('cancel', onCancel);
    window.addEventListener('focus', onFocus, { once: true });
    input.onchange = (e: Event) => {
      picked = true;
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) {
        release();
        return;
      }
      window.removeEventListener('focus', onFocus);
      try {
        onFile(file, release);
      } catch (err) {
        toastStore.error('Ошибка: ' + (err as Error).message);
        release();
      }
    };
    input.click();
  };

  const handleExport = async () => {
    if (!beginBusy('export')) return;
    try {
      const data = JSON.stringify(exportProfile, null, 2);
      // АПК: <a download> в WebView не сохраняет — Documents + Share.
      const o = await saveTextFileApk(`profile_backup_${localIsoDate()}.json`, data, 'application/json;charset=utf-8');
      const label = shareOutcomeText(o, locale);
      if (o === 'failed')
        toastStore.error(pick(locale, 'Не удалось экспортировать профиль: ', 'Could not export profile: ') + label);
      else toastStore.success(label);
    } catch (e) {
      toastStore.error('Ошибка экспорта: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  const handleImport = () => {
    openJsonFile('application/json', 'import', (file, release) => {
      const reader = new FileReader();
      reader.onerror = () => {
        toastStore.error('Не удалось прочитать файл профиля');
        release();
      };
      reader.onload = (ev) => {
        void (async () => {
          try {
            let data: unknown;
            try {
              data = JSON.parse(String(ev.target?.result || '{}'));
            } catch (err) {
              toastStore.error('Ошибка импорта: ' + (err as Error).message);
              return;
            }
            const validation = validateProfileImportPayload(data);
            if (!validation.ok) {
              toastStore.warning('Файл не содержит профиль: ' + validation.error);
              return;
            }
            const ok = await confirmDialog({
              title: 'Импортировать профиль?',
              message:
                'Текущий профиль будет заменён данными из файла, снимки истории очистятся. ' +
                'Дневники, заметки, анализы и данные атлетов останутся как есть. ' +
                'Старые напоминания будут сняты, приложение перезапустится.',
              confirmLabel: 'Импортировать',
              danger: true,
            });
            if (!ok) return;
            let beforeRaw: string | null = null;
            let beforeSnapshots: string | null = null;
            try {
              beforeRaw = localStorage.getItem('he_profile_v2');
            } catch {
              beforeRaw = null;
            }
            try {
              beforeSnapshots = localStorage.getItem('he_profile_snapshots_v1');
            } catch {
              beforeSnapshots = null;
            }
            try {
              // validation.profile содержит все поля UserProfile (id/name/role/settings),
              // поэтому updateProfile заменяет и settings целиком, а не сливает со старыми.
              updateProfile(validation.profile);
              const readBackError = verifyImportedProfileReadBack(validation.profile);
              if (readBackError) throw new Error(readBackError);
              clearSnapshots();
              // Как и у полной копии: снимаем старые будильники до перезапуска
              // (cancel-only — настройки напоминаний не затираем), после reload
              // приложение пересоберёт нужные по новому профилю.
              let notifyFailed = false;
              try {
                if (!(await cancelForProfileReplaceAndReschedule())) notifyFailed = true;
              } catch {
                notifyFailed = true;
              }
              if (notifyFailed) {
                toastStore.warning(
                  'Профиль импортирован, но старые напоминания отключить не удалось — приложение перезапустится.',
                );
              } else {
                toastStore.success('Профиль импортирован — приложение перезапустится.');
              }
              try {
                window.location.reload();
              } catch {
                /* среда без перезагрузки */
              }
            } catch (err) {
              // Запись не подтвердилась read-back — возвращаем прежний профиль и снимки.
              try {
                if (beforeRaw === null) localStorage.removeItem('he_profile_v2');
                else localStorage.setItem('he_profile_v2', beforeRaw);
              } catch {
                /* ignore */
              }
              try {
                if (beforeSnapshots === null) localStorage.removeItem('he_profile_snapshots_v1');
                else localStorage.setItem('he_profile_snapshots_v1', beforeSnapshots);
              } catch {
                /* ignore */
              }
              try {
                notifyAll();
              } catch {
                /* ignore */
              }
              toastStore.error('Ошибка импорта: ' + (err as Error).message);
            }
          } catch (err) {
            toastStore.error('Ошибка импорта: ' + (err as Error).message);
          } finally {
            release();
          }
        })();
      };
      reader.readAsText(file);
    });
  };

  const handleCopy = async () => {
    if (!beginBusy('copy')) return;
    try {
      const data = JSON.stringify(exportProfile, null, 2);
      // АПК: clipboard в WebView ненадёжен — Share-диалог как основной путь.
      const o = await copyOrShareText(data, 'Профиль');
      const label = shareOutcomeText(o, locale);
      if (o === 'failed')
        toastStore.error(pick(locale, 'Не удалось скопировать профиль: ', 'Could not copy profile: ') + label);
      else toastStore.success(label);
    } catch (e) {
      toastStore.error('Ошибка: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  const handleReset = async () => {
    if (!beginBusy('reset')) return;
    try {
      const ok = await confirmDialog({
        title: 'Сбросить профиль?',
        message:
          'Профиль и снимки истории вернутся к значениям по умолчанию. ' +
          'Дневники, заметки, анализы и данные атлетов останутся. Отменить это нельзя.',
        confirmLabel: 'Сбросить профиль',
        danger: true,
      });
      if (!ok) return;
      localStorage.removeItem('he_profile_v2');
      localStorage.removeItem('he_profile_snapshots_v1');
      // Профиль станет «свежим» (мастер уведомлений выключен), но старые
      // будильники в системе остались бы — снимаем все диапазоны до reload.
      // cancelAllUserNotifications заодно гасит he_coach_reminders.
      let notifyFailed = false;
      try {
        const mod = await import('../../../core/notifications');
        if ((await mod.cancelAllUserNotifications()) === false) notifyFailed = true;
      } catch {
        notifyFailed = true;
      }
      if (notifyFailed) {
        toastStore.warning('Профиль и снимки сброшены, но старые напоминания отключить не удалось — перезагружаю…');
      } else {
        toastStore.success('Профиль и снимки сброшены — перезагружаю…');
      }
      try {
        window.location.reload();
      } catch {
        /* среда без перезагрузки */
      }
    } catch (e) {
      toastStore.error('Ошибка: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  /**
   * Полная копия всех данных приложения (профиль, дневники, планы, анализы и
   * данные всех атлетов) в один файл. Это не «экспорт профиля» выше: тот несёт
   * только профиль, и после смены телефона дневники и анализы в нём не спасти.
   *
   * `core/data-backup` импортируется ЛЕНИВО: он тянет движок IndexedDB, а
   * статический импорт вернул бы тяжёлый движок в граф экрана профиля (это уже
   * проходили с `core/db` в карточке тренера — холодный старт страдал).
   */
  const handleFullExport = async () => {
    if (!beginBusy('full-export')) return;
    try {
      const { backupFile } = await import('../../../core/data-backup');
      const { name, text, info } = await backupFile();
      const outcome = await saveTextFileApk(name, text, 'application/json;charset=utf-8');
      // Про всё, что не вошло (фото веса, студии, отчётов, вложения заметок),
      // говорим сразу: «копия готова» соврала бы, если файл их не взял.
      const omitted = backupOmittedSuffix(info, locale);
      const media =
        info && info.noteMedia > 0 && !info.noteMediaOmitted
          ? pick(
              locale,
              ` Вложений заметок в копии: ${info.noteMedia}.`,
              ` Note attachments in backup: ${info.noteMedia}.`,
            )
          : '';
      const label = shareOutcomeText(outcome, locale) + media + omitted;
      if (outcome === 'failed') toastStore.error(label);
      else if (omitted) toastStore.warning(label);
      else toastStore.success(label);
    } catch (e) {
      toastStore.error('Ошибка экспорта: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  /** Файл больше этого не читаем: JSON.parse такого размера подвесит вкладку. */
  const BACKUP_MAX_BYTES = 60 * 1024 * 1024;
  const handleFullImport = () => {
    openJsonFile('application/json,.json', 'full-import', (file, release) => {
      if (file.size > BACKUP_MAX_BYTES) {
        toastStore.error('Файл слишком большой для восстановления на этом устройстве.');
        release();
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => {
        toastStore.error('Не удалось прочитать файл копии');
        release();
      };
      reader.onload = (ev) => {
        void (async () => {
          try {
            const { describeBackup, importBackup, parseBackup } = await import('../../../core/data-backup');
            let parsed;
            try {
              parsed = parseBackup(String(ev.target?.result || ''));
            } catch (err) {
              toastStore.warning('Это не файл резервной копии Health Engine.\n' + (err as Error).message);
              return;
            }
            const info = describeBackup(parsed);
            const ok = await confirmDialog({
              title: 'Восстановить всё из копии?',
              message: buildFullRestoreConfirmMessage(info),
              confirmLabel: 'Восстановить',
              danger: true,
            });
            if (!ok) return;
            const dueIdsBeforeBackup = captureReminderDueIdsBeforeBackup();
            try {
              const result = await importBackup(parsed);
              if (result && result.ok === false) {
                const rolledBack = result.rolledBack === true;
                toastStore.error(
                  (rolledBack ? 'Восстановление отменено: ' : 'Восстановлено не полностью: ') +
                    describeImportFailure(result) +
                    (rolledBack
                      ? '. Данные на устройстве остались прежними.'
                      : '. Данные на устройстве могли измениться частично.'),
                );
                return;
              }
              // Видео подходов восстанавливаются внутри importBackup (те же id,
              // что и ссылки idb:set-video/*), поэтому чистить их здесь нельзя:
              // удалили бы только что восстановленные ролики.
              // После замены всех данных старые напоминания прежнего профиля
              // не должны сработать: снимаем все диапазоны до перезапуска
              // cancel-only (настройки напоминаний не затираем), а включённые
              // напоминания возвращаем в расписание.
              restoreReminderStateAfterBackup(parsed, dueIdsBeforeBackup);
              let notifyFailed = false;
              try {
                if (!(await cancelForProfileReplaceAndReschedule())) notifyFailed = true;
              } catch {
                notifyFailed = true;
              }
              if (notifyFailed) {
                toastStore.warning(
                  'Данные восстановлены, но старые напоминания снять не удалось — приложение перезапустится.',
                );
              } else {
                toastStore.success('Данные восстановлены — приложение перезапустится.');
              }
              try {
                window.location.reload();
              } catch {
                /* среда без перезагрузки */
              }
            } catch (err) {
              toastStore.error(
                'Ошибка восстановления: ' + (err instanceof Error ? err.message : String(err ?? 'неизвестная ошибка')),
              );
            }
          } catch (err) {
            // Ошибка до/вне импорта (ленивый импорт модуля, describeBackup, диалог):
            // иначе был бы unhandled rejection, а пользователь не увидел бы тоста.
            toastStore.error(
              'Ошибка восстановления: ' + (err instanceof Error ? err.message : String(err ?? 'неизвестная ошибка')),
            );
          } finally {
            release();
          }
        })();
      };
      reader.readAsText(file);
    });
  };

  const handleClearDiaries = async () => {
    if (!beginBusy('clear-diaries')) return;
    try {
      const ok = await confirmDialog({
        title: 'Очистить дневники?',
        message:
          'Будут удалены записи всех дневников (вес, сон, АД, инъекции, здоровье, кардио), цели, ' +
          'фото прогресса, заметки отчётов, черновики, активный рутин и фото веса, а напоминания отключены. ' +
          'Профиль, заметки и данные атлетов останутся. Отменить это нельзя.',
        confirmLabel: 'Очистить дневники',
        danger: true,
      });
      if (!ok) return;
      // Забираем id разовых напоминаний (заметки/задачи) ДО удаления ключа:
      // cancelAllUserNotifications вызывается асинхронно уже после чистки
      // localStorage, поэтому без этого отмена не узнала бы, что снимать.
      let trackedDue: number[] = [];
      let trackedSS: number[] = [];
      try {
        const raw = localStorage.getItem('he_notify_due_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedDue = arr.filter((x): x is number => Number.isInteger(x) && (x as number) >= 690000);
        }
      } catch {
        trackedDue = [];
      }
      // Напоминания силового плана (640000+): ключ удаляется в цикле ниже,
      // поэтому id забираем заранее — иначе отменить их будет уже нечем.
      try {
        const raw = localStorage.getItem('he_ss_reminder_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedSS = arr.filter(
            (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 640000 && x < 640200,
          );
        }
      } catch {
        trackedSS = [];
      }
      // Напоминания студий (770000+), протоколов (780000+) и единоборств (660000+):
      // их ключи тоже удаляются синхронно ниже — id забираем заранее.
      let trackedStudio: number[] = [];
      let trackedProtocol: number[] = [];
      let trackedCombat: number[] = [];
      try {
        const raw = localStorage.getItem('he_studio_reminder_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedStudio = arr.filter(
            (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 770000 && x < 780000,
          );
        }
      } catch {
        trackedStudio = [];
      }
      try {
        const raw = localStorage.getItem('he_protocol_reminder_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedProtocol = arr.filter(
            (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 780000 && x < 790000,
          );
        }
      } catch {
        trackedProtocol = [];
      }
      try {
        const raw = localStorage.getItem('he_combat_reminder_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedCombat = arr.filter(
            (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 660000 && x < 660200,
          );
        }
      } catch {
        trackedCombat = [];
      }
      // Снимаем ВСЕ пользовательские напоминания ДО чистки ключей: cancel читает
      // tracked id из storage (плюс захваченные overrides) и сам чистит tracked-ключи
      // только после успешной отмены. false = сбой отмены → честный warning в тосте.
      // Вне APK — no-op. (взвешивание/еда/тренировка, инъекции, тренер, заметки/задачи,
      // таймер отдыха, студии/протоколы/единоборства).
      let notifyFailed = false;
      try {
        const mod = await import('../../../core/notifications');
        const cancelled = await mod.cancelAllUserNotifications(trackedDue, trackedSS, {
          studio: trackedStudio,
          protocol: trackedProtocol,
          combat: trackedCombat,
        });
        if (cancelled === false) notifyFailed = true;
      } catch {
        notifyFailed = true;
      }
      // Общий с «Сбросить всё» контур: live/архивы/цели/метрики/алерты/he_wd_*/he_draft_*,
      // активный рутинг в sessionStorage и snooze; настройки напоминаний дневников — как раньше.
      const clearResult = clearProfileDiaryStorage({ includeNotificationSettings: true });
      const clearFailed = clearResult.failedLocal.length > 0 || clearResult.failedSession.length > 0;
      // Фото веса, фото прогресса отчётов и фото студии лежат в IndexedDB — без их очистки данные остаются не пустыми.
      let photoFailed = false;
      let reportPhotoFailed = false;
      let studioPhotoFailed = false;
      try {
        const mod = await import('../../../engines/weight-photo-store');
        if (typeof mod.clearAllWeightPhotos === 'function') await mod.clearAllWeightPhotos();
      } catch {
        photoFailed = true;
      }
      try {
        const mod = await import('../../../engines/report-photo-store');
        await mod.clearReportPhotos();
      } catch {
        reportPhotoFailed = true;
      }
      try {
        const mod = await import('../../../engines/studios/photo-store');
        await mod.clearAllStudioPhotos();
      } catch {
        studioPhotoFailed = true;
      }
      // Честный тост: показываем ВСЕ частичные сбои, а не только первый.
      const failures: string[] = [];
      if (clearFailed) failures.push('часть ключей удалить не удалось');
      if (photoFailed) failures.push('фото веса удалить не удалось');
      if (reportPhotoFailed) failures.push('фото отчётов удалить не удалось');
      if (studioPhotoFailed) failures.push('фото студии удалить не удалось');
      if (notifyFailed) failures.push('напоминания отключить не удалось');
      if (failures.length > 0) {
        toastStore.warning(`Дневники очищены не полностью: ${failures.join('; ')}`);
      } else {
        toastStore.success('Дневники, черновики и фото веса очищены, напоминания отключены');
      }
    } catch (e) {
      toastStore.error('Ошибка: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  return (
    <div className="profile-settings" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <AccordionSection
        title={pick(locale, 'Уведомления', 'Notifications')}
        subtitle={pick(
          locale,
          'Напоминания о взвешивании, еде, тренировках, заметках и задачах',
          'Reminders for weigh-ins, meals, workouts, notes and tasks',
        )}
        icon={<NativeIcon name="bell" size={20} />}
        color={colors.blue}
        id="profile-settings-notifications"
        defaultOpen={openSection === 'notifications'}
      >
        <RemindersCard />
        {/* Web Push есть только в web/TG (SW + VAPID). В Windows-версии SW
            снимается, а напоминания идут через системные уведомления Windows и
            фоновые задачи Планировщика — вместо контрола честное пояснение. */}
        {isDesktopApp() ? (
          <div
            data-settings="web-push-desktop-note"
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              fontSize: 11.5,
              color: 'var(--text-muted, rgba(248,250,252,0.62))',
              lineHeight: 1.45,
            }}
          >
            {pick(
              locale,
              'Веб-пуш недоступен в Windows-версии: напоминания идут через системные уведомления Windows и фоновые задачи Планировщика.',
              'Web push is not available in the Windows version: reminders use Windows system notifications and Task Scheduler background tasks.',
            )}
          </div>
        ) : (
          <WebPushCard />
        )}
      </AccordionSection>

      <AccordionSection
        title={pick(locale, '4.1 Системные', '4.1 System')}
        subtitle={pick(locale, 'Имя пользователя и параметры расчётов', 'Username and calculation parameters')}
        icon={<NativeIcon name="sliders" size={20} />}
        color={colors.blue}
        id="profile-settings-system"
        defaultOpen={openSection === 'system'}
      >
        <FieldRow cols={2}>
          <PopupValueEditor
            label={pick(locale, 'Monte Carlo прогонов', 'Monte Carlo runs')}
            value={system.mcRuns ? String(system.mcRuns) : undefined}
            type="select"
            options={MC_RUNS}
            onChange={(v) => update({ mcRuns: Number(v) })}
            placeholder="—"
          />
          <PopupValueEditor
            label={pick(locale, 'Имя пользователя', 'Username')}
            value={profile.name}
            type="text"
            onChange={(v) => updateProfile({ name: v })}
            placeholder={pick(locale, 'Имя', 'Name')}
          />
        </FieldRow>
        <FieldRow cols={2}>
          <PopupValueEditor
            label={pick(locale, 'Единицы измерения', 'Units')}
            value={normalizeProfileUnits(system.preferredUnits)}
            type="select"
            options={[
              { id: 'metric', label: pick(locale, 'Метрические (кг, см)', 'Metric (kg, cm)') },
              { id: 'imperial', label: pick(locale, 'Имперские (lb, ft/in)', 'Imperial (lb, ft/in)') },
            ]}
            onChange={(v) => update({ preferredUnits: normalizeProfileUnits(v) })}
            placeholder={pick(locale, 'Метрические', 'Metric')}
          />
          <div data-settings="locale">
            <PopupValueEditor
              label={pick(locale, 'Язык интерфейса профиля', 'Profile language')}
              value={locale}
              type="select"
              options={[
                { id: 'ru', label: 'Русский' },
                { id: 'en', label: 'English' },
              ]}
              onChange={(v) => setLocale(v === 'en' ? 'en' : 'ru')}
              placeholder="—"
            />
          </div>
        </FieldRow>
        <div
          data-settings="units-hint"
          style={{ marginTop: 8, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
        >
          {pick(
            locale,
            'Влияет на показ и ввод веса/роста в профиле (герой, «Основное», «Цели»). В дневниках, отчётах и бэкапах значения по-прежнему хранятся в кг и см — пересчёт только при отображении.',
            'Affects weight/height display and input in the profile (hero, "Basics", "Goals"). Diaries, reports and backups still store values in kg and cm — converted for display only.',
          )}
        </div>
        <div
          data-settings="locale-hint"
          style={{ marginTop: 6, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
        >
          {pick(
            locale,
            'Язык интерфейса профиля. Остальные разделы приложения пока на русском.',
            'Profile interface language. Other app sections are still in Russian for now.',
          )}
        </div>
        <ProfilePrivacyCard />
      </AccordionSection>

      <AccordionSection
        title={pick(locale, '4.2 Экспорт / Импорт', '4.2 Export / Import')}
        subtitle={pick(
          locale,
          'Профиль или ВСЕ данные приложения — в файл и обратно',
          'Profile or ALL app data — to file and back',
        )}
        icon={<NativeIcon name="inbox" size={20} />}
        color={colors.primary}
        id="profile-settings-export"
        defaultOpen={openSection === 'export'}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <button
            onClick={() => {
              void handleExport();
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: withAlpha(colors.primary, '2e'),
                border: `1px solid ${withAlpha(colors.primary, '59')}`,
                flexShrink: 0,
              }}
            >
              <NativeIcon name="share" size={14} />
            </span>
            {pick(locale, 'Экспорт в файл', 'Export to file')}
          </button>
          <button
            onClick={handleImport}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(59,130,246,0.18)',
                border: '1px solid rgba(59,130,246,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="inbox" size={14} />
            </span>
            {pick(locale, 'Импорт из файла', 'Import from file')}
          </button>
          <button
            onClick={() => {
              void handleCopy();
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(139,92,246,0.18)',
                border: '1px solid rgba(139,92,246,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="file" size={14} />
            </span>
            {pick(locale, 'Копировать в буфер', 'Copy to clipboard')}
          </button>
        </div>

        {/* Полная копия — отдельный ряд: профиль без дневников и анализов не
            спасает после смены телефона, а человек читает «экспорт» как «всё». */}
        <div style={{ marginTop: 10, fontSize: 11.5, color: colors.textMuted, lineHeight: 1.5 }}>
          {pick(
            locale,
            'Копия профиля выше несёт только профиль. Ниже — копия ',
            'The profile backup above contains only the profile. Below is a backup of ',
          )}
          <strong>{pick(locale, 'всех', 'all')}</strong>
          {pick(
            locale,
            ' данных: дневники, планы, анализы и пространства атлетов.',
            ' data: diaries, plans, labs and athlete spaces.',
          )}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
            marginTop: 8,
          }}
          data-backup="row"
        >
          <button
            onClick={() => {
              void handleFullExport();
            }}
            disabled={busy}
            data-backup="export"
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(34,211,238,0.18)',
                border: '1px solid rgba(34,211,238,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="share" size={14} />
            </span>
            {backupBusy
              ? pick(locale, 'Собираем копию…', 'Building backup…')
              : pick(locale, 'Полная копия данных', 'Full data backup')}
          </button>
          <button
            onClick={handleFullImport}
            disabled={busy}
            data-backup="import"
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(59,130,246,0.18)',
                border: '1px solid rgba(59,130,246,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="inbox" size={14} />
            </span>
            {fullImportBusy
              ? pick(locale, 'Восстанавливаем…', 'Restoring…')
              : pick(locale, 'Восстановить всё из файла', 'Restore everything from file')}
          </button>
        </div>
        <div style={{ marginTop: 8, fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.5 }} data-backup="note">
          {pick(
            locale,
            'В копию входят все пространства: ваши данные и данные всех атлетов, включая фотографии веса, фото студии восстановления и фото отчётов, а также фото и голос из заметок — пока они влезают в лимит копии (иначе файл прямо скажет, что вложения или фото не вошли). Чего в файле нет: недописанных черновиков и ключей входа, биометрии, PIN, синхронизации и самого устройства — они остаются на этом телефоне, а при восстановлении локальные значения не перетираются (старый файл мог их содержать, такие ключи игнорируются). Но личные данные в копии всё равно есть: храните файл как документ.',
            'The backup includes all spaces: your data and all athletes’ data, including weight photos, recovery studio photos and report photos, plus photos and voice from notes — as long as they fit the backup limit (otherwise the file will state that attachments or photos were omitted). Not included: unfinished drafts and login keys, biometrics, PIN, sync and the device itself — they stay on this phone, and local values are not overwritten on restore (an old file might contain them; such keys are ignored). Personal data is still in the backup: keep the file like a document.',
          )}
        </div>
      </AccordionSection>

      <AccordionSection
        title={pick(locale, '4.3 Сброс', '4.3 Reset')}
        subtitle={pick(
          locale,
          'Очистить кэши, дневники или весь профиль',
          'Clear caches, diaries or the whole profile',
        )}
        icon={<NativeIcon name="trash" size={20} />}
        color={colors.danger}
        id="profile-settings-reset"
        defaultOpen={openSection === 'reset'}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <button
            onClick={() => {
              void handleClearDiaries();
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(245,158,11,0.16)',
                border: '1px solid rgba(245,158,11,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="trash" size={14} />
            </span>
            {pick(locale, 'Очистить дневники', 'Clear diaries')}
          </button>
          <button
            onClick={() => {
              try {
                clearSnapshots();
                toastStore.success('Снимки истории очищены');
              } catch (e) {
                toastStore.error('Ошибка: ' + (e as Error).message);
              }
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-strong, rgba(255,255,255,0.16))',
              color: 'var(--text-secondary, rgba(248,250,252,0.82))',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="clock" size={14} />
            </span>
            {pick(locale, 'Очистить историю', 'Clear history')}
          </button>
          <button
            onClick={() => {
              void handleReset();
            }}
            disabled={busy}
            className="pf-set-btn pf-set-danger"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'var(--border-strong, rgba(255,255,255,0.16))',
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(239,68,68,0.16)',
                border: '1px solid rgba(239,68,68,0.4)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="alertTriangle" size={14} />
            </span>
            {pick(locale, 'Сбросить профиль', 'Reset profile')}
          </button>
        </div>
      </AccordionSection>

      {/* 4.4 — только APK: виджеты, биометрия, возможности телефона.
          В Telegram Mini App этот раздел не рендерится вообще. */}
      {isNativeApp() && (
        <AccordionSection
          title={pick(locale, '4.4 Телефон · APK', '4.4 Phone · APK')}
          subtitle={pick(
            locale,
            'Виджеты рабочего стола, биометрия и камера',
            'Home screen widgets, biometrics and camera',
          )}
          icon={<NativeIcon name="phone" size={20} />}
          color={colors.primary}
          id="profile-settings-apk"
          defaultOpen={openSection === 'apk'}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            <AppearanceSetupCard />
            <WidgetsSetupCard />
            <BiometrySetupCard />
            <NativeFeaturesCard />
            <UpdateCheckCard />
          </div>
        </AccordionSection>
      )}

      {/* 4.4 — только Windows desktop: трей, автозапуск, блокировка входа.
          В APK/iOS/web и Telegram Mini App этот раздел не рендерится. */}
      {isDesktopApp() && (
        <AccordionSection
          title={pick(locale, '4.4 Windows · система', '4.4 Windows · system')}
          subtitle={pick(
            locale,
            'Трей и автозапуск, автообновления, блокировка входа (PIN / Windows Hello)',
            'Tray and autostart, auto-updates, app lock (PIN / Windows Hello)',
          )}
          icon={<NativeIcon name="shield" size={20} />}
          color={colors.primary}
          id="profile-settings-windows"
          defaultOpen={openSection === 'windows'}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <DesktopWindowsCard />
            <DesktopUpdateCard />
            <DesktopSecurityCard />
          </div>
        </AccordionSection>
      )}

      {/* 4.5 — синхронизация ТГ ↔ АПК: общая секция, внутри — ветвление по платформе. */}
      <AccordionSection
        title={pick(locale, '4.5 Синхронизация', '4.5 Sync')}
        subtitle={pick(
          locale,
          'Общие данные в Telegram и АПК по коду — без логина',
          'Shared data in Telegram and APK via code — no login',
        )}
        icon={<NativeIcon name="share" size={20} />}
        color={colors.primary}
        id="profile-settings-sync"
        defaultOpen={openSection === 'sync'}
      >
        <SyncLinkSection />
      </AccordionSection>

      <AccordionSection
        title={pick(locale, 'Модули', 'Modules')}
        subtitle={pick(
          locale,
          'Скрыть ненужные студии и разделы зоны «Интеллект тренировки»',
          'Hide unused studios and sections of the Training Intelligence zone',
        )}
        icon={<NativeIcon name="sliders" size={20} />}
        color={colors.blue}
        id="profile-settings-modules"
        defaultOpen={openSection === 'modules'}
      >
        <ModulesSettingsCard />
      </AccordionSection>
    </div>
  );
};

export const ProfileSettingsTab: React.FC<ProfileSettingsTabProps> = (props) => (
  <ConfirmDialogProvider>
    <ProfileSettingsTabInner {...props} />
  </ConfirmDialogProvider>
);

const btnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '12px 15px',
  borderRadius: 'var(--ath-radius, 14px)',
  fontSize: 13.5,
  fontWeight: 800,
  cursor: 'pointer',
  border: '1px solid',
  minHeight: 56,
  transition: 'all 0.2s',
  textAlign: 'left',
  boxShadow: 'var(--ath-shadow-card)',
};
