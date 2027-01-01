/**
 * types.ts — модель данных раздела «Триггерные точки» (JT, импорт MyofascialPain.com).
 *
 * Данные лежат в JSON рядом (`muscles.json`, `trigger-points.json`, `locator.json`,
 * `studies.json`, `exercises.json`, `guides-index.json`, `guides/*.json`, `diagnose.json`,
 * `treat.json`, `_meta.json`, `import-report.json`) и генерируются скриптом
 * `scripts/import-myofascialpain.mjs` (см. `npm run import:myofascial`).
 *
 * Модель — только данные, без React и без сети. Медицинские границы: тексты —
 * копия источника (атрибуция в `_meta.json`), приложение не добавляет дозировок
 * и выводов от себя.
 */

/** 16 областей боли референса (MyofascialPain.com Pain Locator). */
export type BodyPainRegionId =
  | 'head'
  | 'neck'
  | 'shoulder'
  | 'upper_arm'
  | 'forearm'
  | 'hand'
  | 'chest'
  | 'upper_back'
  | 'mid_back'
  | 'lower_back'
  | 'abdomen'
  | 'hip'
  | 'thigh'
  | 'knee'
  | 'lower_leg'
  | 'foot';

/** Одна триггерная точка мышцы (TrP). */
export interface TriggerPointDef {
  /** Стабильный id источника (например `upper-trapezius-1`). */
  id: string;
  muscleId: string;
  /** Полная подпись: «TrP1 (Upper Fibers)». */
  label: string;
  labelRu?: string;
  /** Короткая подпись: «TrP1». */
  shortLabel: string;
  /** Локализация (из референса). */
  location: string;
  /** Куда отдаёт боль (сводный текст «Pain referral»). */
  referralText: string;
  /** Области-паттерны (из 16; из карты атласа). */
  patternRegionIds: BodyPainRegionId[];
  /** Список «Pain Pattern» (пункты). */
  pattern: string[];
  /** «What This Pain Feels Like». */
  feelsLike: string;
  /** «What Patients Report». */
  patientsReport: string[];
  /** «What Makes It Worse». */
  worse: string[];
}

export type TpBlockItem = {
  title?: string;
  text?: string;
  sub?: string;
  tag?: string;
  caution?: string;
  meta?: Array<{ k: string; v: string }>;
  href?: string;
};

export type TpBlock =
  | { kind: 'h'; text: string; level: number }
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'steps'; items: string[] }
  | { kind: 'cards'; items: TpBlockItem[] }
  | { kind: 'links'; items: Array<{ label: string; href: string }> }
  | { kind: 'img'; src: string; alt?: string }
  | { kind: 'table'; head: string[]; rows: string[][] };

export interface TpSection {
  id: string;
  title: string;
  titleRu?: string;
  blocks: TpBlock[];
}

export interface SelfCareItem {
  title: string;
  text: string;
  tag?: string;
  duration?: string;
  frequency?: string;
  caution?: string;
  expect?: string;
}

export interface ExerciseRef {
  name: string;
  slug: string;
}

export interface TriggerMuscleDef {
  id: string;
  slug: string;
  name: string;
  nameRu?: string;
  latin?: string;
  /** Основные области (из `bodyRegions` атласа). */
  regionIds: BodyPainRegionId[];
  /** Области, куда мышца отдаёт боль (обратный маппинг локатора). */
  referralRegionIds: BodyPainRegionId[];
  /** Пучки из `full-body-muscles.json` (107), если сопоставимы. */
  bundleIds: string[];
  /** Группы HMR (44), если сопоставимы. */
  hmrGroupIds: string[];
  triggerPoints: TriggerPointDef[];
  trpCount: number;
  painMapImages?: { front?: string; side?: string; tile?: string; cover?: string };
  sections: TpSection[];
  complaints: string[];
  aggravators: string[];
  selfCare: SelfCareItem[];
  cautions: string[];
  redFlags: string[];
  relatedMuscleIds: string[];
  partnerMuscleIds: string[];
  studyIds: string[];
  exerciseRefs: ExerciseRef[];
  searchTerms: string[];
  sourceUrl: string;
}

export interface LocatorMuscleRef {
  muscleId: string;
  /** Короткая строка паттерна (1–2 строки). */
  pattern?: string;
  /** id триггерных точек, отдающих в эту область. */
  pinIds?: string[];
}

export interface LocatorArea {
  id: BodyPainRegionId;
  label: string;
  labelRu?: string;
  /** Порядок как в референсе (не вероятность). */
  muscles: LocatorMuscleRef[];
  /** Позиция на силуэте (проценты, из разметки референса; спереди). */
  body?: { left: number; top: number; width: number; height: number; side: 'front' | 'back' };
}

export interface LocatorData {
  areas: LocatorArea[];
}

export interface StudyDef {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  year?: number;
  journal?: string;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  studyType?: string;
  category?: string;
  topics: string[];
  muscleIds: string[];
  summary?: string;
  sourceUrl: string;
}

export interface TpExerciseDef {
  id: string;
  slug: string;
  name: string;
  nameRu?: string;
  description?: string;
  steps: string[];
  dose?: string;
  cautions: string[];
  progression?: string;
  regression?: string;
  evidence?: string;
  /** Целевые мышцы (slug из muscles.json). */
  muscleIds: string[];
  regions: BodyPainRegionId[];
  regionKeys?: string[];
  regionLabel?: string;
  equipment?: string[];
  conditions?: string[];
  video?: string;
  poster?: string;
  sourceUrl: string;
}

export interface GuideIndexEntry {
  id: string;
  slug: string;
  title: string;
  category?: string;
  summary?: string;
}

export interface GuidePage extends GuideIndexEntry {
  blocks: TpBlock[];
  sourceUrl: string;
}

export interface TpContentPage {
  id: string;
  slug: string;
  title: string;
  summary?: string;
  blocks: TpBlock[];
  sourceUrl: string;
}

export interface TpContentFile {
  pages: TpContentPage[];
}

export interface TpMeta {
  source: string;
  sourceUrl: string;
  attribution: string;
  license: string;
  parserVersion: number;
  importedAt: string;
  counts?: Record<string, number>;
}

export interface TpImportReport {
  parserVersion: number;
  importedAt: string;
  counts: Record<string, number>;
  missing: string[];
  errors: Array<{ url: string; error: string }>;
  notes?: string[];
  media: { files: number; bytes: number; byKind: Record<string, { files: number; bytes: number }>; skipped?: boolean };
  durationMs?: number;
}
