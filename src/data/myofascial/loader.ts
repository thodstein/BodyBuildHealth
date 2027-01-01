/**
 * loader.ts — ленивая загрузка данных раздела «Триггерные точки».
 *
 * Тяжёлые JSON (мышцы, исследования, упражнения, гайды) грузятся динамическим
 * импортом при первом обращении и кэшируются в памяти. Сеть не используется —
 * только локальные файлы бандла.
 */
import type {
  GuideIndexEntry,
  GuidePage,
  LocatorData,
  StudyDef,
  TpContentFile,
  TpExerciseDef,
  TpImportReport,
  TpMeta,
  TriggerMuscleDef,
  TriggerPointDef,
} from './types';

export interface TpDatasetCounts {
  muscles: number;
  triggerPoints: number;
  locatorAreas: number;
  exercises: number;
  guides: number;
  studies: number;
}

function unwrap<T>(mod: unknown): T {
  const m = mod as { default?: T };
  return (m && m.default !== undefined ? m.default : mod) as T;
}

let musclesPromise: Promise<TriggerMuscleDef[]> | null = null;
let triggerPointsPromise: Promise<TriggerPointDef[]> | null = null;
let locatorPromise: Promise<LocatorData> | null = null;
let studiesPromise: Promise<StudyDef[]> | null = null;
let exercisesPromise: Promise<TpExerciseDef[]> | null = null;
let guidesIndexPromise: Promise<GuideIndexEntry[]> | null = null;
let diagnosePromise: Promise<TpContentFile> | null = null;
let treatPromise: Promise<TpContentFile> | null = null;
let metaPromise: Promise<TpMeta> | null = null;
let reportPromise: Promise<TpImportReport> | null = null;

export function loadTpMuscles(): Promise<TriggerMuscleDef[]> {
  if (!musclesPromise) musclesPromise = import('./muscles.json').then((m) => unwrap<TriggerMuscleDef[]>(m));
  return musclesPromise;
}

export function loadTpTriggerPoints(): Promise<TriggerPointDef[]> {
  if (!triggerPointsPromise)
    triggerPointsPromise = import('./trigger-points.json').then((m) => unwrap<TriggerPointDef[]>(m));
  return triggerPointsPromise;
}

export function loadTpLocator(): Promise<LocatorData> {
  if (!locatorPromise) locatorPromise = import('./locator.json').then((m) => unwrap<LocatorData>(m));
  return locatorPromise;
}

export function loadTpStudies(): Promise<StudyDef[]> {
  if (!studiesPromise) studiesPromise = import('./studies.json').then((m) => unwrap<StudyDef[]>(m));
  return studiesPromise;
}

export function loadTpExercises(): Promise<TpExerciseDef[]> {
  if (!exercisesPromise) exercisesPromise = import('./exercises.json').then((m) => unwrap<TpExerciseDef[]>(m));
  return exercisesPromise;
}

export function loadTpGuidesIndex(): Promise<GuideIndexEntry[]> {
  if (!guidesIndexPromise) guidesIndexPromise = import('./guides-index.json').then((m) => unwrap<GuideIndexEntry[]>(m));
  return guidesIndexPromise;
}

export function loadTpDiagnose(): Promise<TpContentFile> {
  if (!diagnosePromise) diagnosePromise = import('./diagnose.json').then((m) => unwrap<TpContentFile>(m));
  return diagnosePromise;
}

export function loadTpTreate(): Promise<TpContentFile> {
  if (!treatPromise) treatPromise = import('./treat.json').then((m) => unwrap<TpContentFile>(m));
  return treatPromise;
}

export function loadTpMeta(): Promise<TpMeta> {
  if (!metaPromise) metaPromise = import('./_meta.json').then((m) => unwrap<TpMeta>(m));
  return metaPromise;
}

export function loadTpReport(): Promise<TpImportReport> {
  if (!reportPromise) reportPromise = import('./import-report.json').then((m) => unwrap<TpImportReport>(m));
  return reportPromise;
}

// ── Гайды: по файлу на гайд (лениво через карту динамических импортов) ─────

type GuideModule = { default: GuidePage };
const guideLoaders = import.meta.glob<GuideModule>('./guides/*.json');

export async function loadTpGuide(slug: string): Promise<GuidePage | null> {
  const key = `./guides/${slug}.json`;
  const loader = guideLoaders[key];
  if (!loader) return null;
  const mod = await loader();
  return (mod && (mod as GuideModule).default) || (mod as unknown as GuidePage) || null;
}

/** Сброс кэша (только для тестов). */
export function _resetTpLoaderCache(): void {
  musclesPromise = null;
  triggerPointsPromise = null;
  locatorPromise = null;
  studiesPromise = null;
  exercisesPromise = null;
  guidesIndexPromise = null;
  diagnosePromise = null;
  treatPromise = null;
  metaPromise = null;
  reportPromise = null;
}
