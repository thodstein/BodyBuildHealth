/**
 * exercise-media-packs.ts — каталог внешних ОПЦИОНАЛЬНЫХ медиа-паков упражнений (D-22, волна 31).
 *
 * Только метаданные: ни один пак не скачан и не подключён (status: 'metadata-only').
 * Существующие локальные медиа (public/exercise-media/{brick,clip,namnq,posters,talktofit}
 * и public/exercise-catalog-media/*) этим каталогом не управляются и не меняются.
 *
 * Источники чисел: «по данным репозитория/доков» — docs/OPEN-SOURCE-DONORS-2026-12-30.md,
 * docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md, docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md,
 * docs/VISUAL-DONORS-2027-01-01.md, docs/MASTER-PLAN-2026-12-30.md §8.7. Объёмы без точного
 * замера помечены как «оценка» в approxSizeNote. Перед реальной загрузкой лицензию, состав и
 * объём проверять заново (scripts/sync-exercise-media-pack.mjs).
 */

export type ExerciseMediaPackPolicy = 'selective' | 'desktop-only';
export type ExerciseMediaPackStatus = 'metadata-only';

export interface ExerciseMediaPack {
  id: string;
  name: string;
  /** Репозиторий-донор в формате owner/repo. */
  donorRepo: string;
  donorRepoUrl: string;
  /** Лицензия по данным репозитория/анализа (не юридическое заключение). */
  license: string;
  licenseNote: string;
  format: string;
  /** Оценка полного объёма пака в МБ (основание — в approxSizeNote). */
  approxSizeMb: number;
  approxSizeNote: string;
  /** Количество единиц контента по описанию донора (основание — в itemsCountNote). */
  itemsCount: number;
  itemsCountNote: string;
  attributionText: string;
  policy: ExerciseMediaPackPolicy;
  status: ExerciseMediaPackStatus;
}

export const EXERCISE_MEDIA_PACKS: readonly ExerciseMediaPack[] = [
  {
    id: 'exercisedb',
    name: 'ExerciseDB (exercisedb-api)',
    donorRepo: 'ExerciseDB/exercisedb-api',
    donorRepoUrl: 'https://github.com/ExerciseDB/exercisedb-api',
    license: 'AGPL-3.0',
    licenseNote:
      'Код API — AGPL-3.0 (docs/OPEN-SOURCE-DONORS-2026-12-30.md:48); 11 000+ упражнений (видео/GIF) — проверять условия данных перед загрузкой, часть доступа идёт через RapidAPI/подписку (docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:84). AGPL-код в приложение не копировать.',
    format: 'JSON метаданные + видео/GIF/изображения',
    approxSizeMb: 5500,
    approxSizeNote: 'оценка (не измерено): ~11 000 позиций × ~0,5 МБ средний видео/GIF-файл',
    itemsCount: 11000,
    itemsCountNote: 'по данным репозитория/доков: 11 000+ упражнений (видео/GIF)',
    attributionText: 'ExerciseDB — ExerciseDB/exercisedb-api (AGPL-3.0), https://github.com/ExerciseDB/exercisedb-api',
    policy: 'desktop-only',
    status: 'metadata-only',
  },
  {
    id: 'hasaneyldrm',
    name: 'hasaneyldrm/exercises-dataset (GIF)',
    donorRepo: 'hasaneyldrm/exercises-dataset',
    donorRepoUrl: 'https://github.com/hasaneyldrm/exercises-dataset',
    license: 'NOASSERTION (данные/инструкции — MIT; медиа — © Gym visual)',
    licenseNote:
      'По анализу docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:78: данные/инструкции — MIT (вкл. RU), GIF — © Gym visual «with permission», нужна атрибуция и соблюдение их T&C. В docs/VISUAL-DONORS-2027-01-01.md:69 также указаны 3D MP4/WebP (849+) — состав сверить перед загрузкой.',
    format: 'GIF 180×180 (+ миниатюры) + JSON метаданные',
    approxSizeMb: 128,
    approxSizeNote: 'по данным анализа 25.12.2026: 1 324 GIF 180×180 + миниатюры ≈128 МБ (не перепроверялось)',
    itemsCount: 1324,
    itemsCountNote: 'по данным репозитория/доков: 1 324 упражнения (GIF)',
    attributionText:
      'hasaneyldrm/exercises-dataset — данные/инструкции MIT, GIF © Gym visual (https://gymvisual.com/), https://github.com/hasaneyldrm/exercises-dataset',
    policy: 'selective',
    status: 'metadata-only',
  },
  {
    id: 'repdb',
    name: 'RepDB/exercise-dataset',
    donorRepo: 'RepDB/exercise-dataset',
    donorRepoUrl: 'https://github.com/RepDB/exercise-dataset',
    license: 'NOASSERTION (free tier с атрибуцией)',
    licenseNote:
      'По анализу docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:81: free tier с атрибуцией, видео нет (анимации — платно, $499). Точные условия лицензии и атрибуции сверить перед загрузкой.',
    format: 'JSON (708 упражнений) + 512px изображения (старт/пик, WebP)',
    approxSizeMb: 55,
    approxSizeNote: 'оценка (не измерено): 708 JSON + ~2 изображения 512px на упражнение',
    itemsCount: 708,
    itemsCountNote: 'по данным репозитория/доков: 708 упражнений (JSON + 512px изображения)',
    attributionText:
      'RepDB/exercise-dataset — free tier с атрибуцией (условия уточнить), https://github.com/RepDB/exercise-dataset',
    policy: 'selective',
    status: 'metadata-only',
  },
  {
    id: 'workout-motions',
    name: 'Workout-Motions/3d-exercise-db (3D)',
    donorRepo: 'Workout-Motions/3d-exercise-db',
    donorRepoUrl: 'https://github.com/Workout-Motions/3d-exercise-db',
    license: 'NOASSERTION (коммерческие данные — от $49)',
    licenseNote:
      'По анализу docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:83: 1 500+ 3D MP4 — коммерческая лицензия от $49; публичный репозиторий не даёт права на распространение — не скачивать без покупки и проверки условий.',
    format: '3D-анимации MP4',
    approxSizeMb: 1500,
    approxSizeNote: 'оценка (не измерено): 1 500+ 3D-анимаций × ~1 МБ',
    itemsCount: 1500,
    itemsCountNote: 'по данным репозитория/доков: 1 500+ 3D-анимаций упражнений',
    attributionText:
      'Workout-Motions/3d-exercise-db — коммерческая лицензия (от $49), https://github.com/Workout-Motions/3d-exercise-db',
    policy: 'desktop-only',
    status: 'metadata-only',
  },
  {
    id: 'workout-guide',
    name: 'bryllim/workout-guide (иллюстрации)',
    donorRepo: 'bryllim/workout-guide',
    donorRepoUrl: 'https://github.com/bryllim/workout-guide',
    license: 'MIT',
    licenseNote:
      'По docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md:183 — MIT; проверить лицензию каждого изображения (иллюстрации могут иметь отдельные условия) и бюджет APK перед подключением.',
    format: 'иллюстрации упражнений (изображения) + npm-пакет (Astro)',
    approxSizeMb: 18,
    approxSizeNote: 'оценка (не измерено): 302 иллюстрации × ~60 КБ',
    itemsCount: 302,
    itemsCountNote: 'по данным репозитория/доков: 302 открытые иллюстрации упражнений',
    attributionText: 'bryllim/workout-guide — MIT, https://github.com/bryllim/workout-guide',
    policy: 'selective',
    status: 'metadata-only',
  },
];
