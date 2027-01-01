# Медиа-паки упражнений (D-22, волна 31) — 2027-01-02

> Опциональные внешние медиа-паки упражнений: каталог доноров, движок бюджета APK/PWA (§8.7),
> CLI-скрипт загрузки по явному флагу, тесты и политика «по умолчанию НЕ подключено».
> Доноры: `ExerciseDB/exercisedb-api`, `hasaneyldrm/exercises-dataset`, `RepDB/exercise-dataset`,
> `Workout-Motions/3d-exercise-db`, `bryllim/workout-guide` (разбор — `docs/MASTER-PLAN-2026-12-30.md`
> §3.4 D-22, `docs/OPEN-SOURCE-DONORS-2026-12-30.md`, `docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md`,
> `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md`, `docs/VISUAL-DONORS-2027-01-01.md`).

## 1. Решение

- **По умолчанию паки НЕ подключены**: у всех записей `status: 'metadata-only'`, медиа не скачаны,
  UI/данные каталога упражнений не изменены. В этой волне `--fetch` не запускался (сеть — только
  по явному флагу и только в будущей волне после проверки лицензий/бюджета).
- **Существующие локальные медиа не меняются**: `public/exercise-media/{brick,clip,namnq,posters,talktofit}`,
  `public/exercise-catalog-media/*`, `src/data/exercise-media-*` и `ExerciseMedia.tsx` не затронуты.
- Новые паки при загрузке кладутся в отдельные папки `public/exercise-media/<packId>` (id не пересекаются
  с существующими `brick/clip/namnq/posters/talktofit`).
- `public/exercise-media/**` исключён из PWA precache (см. §5), бюджет APK/PWA — по §8.7 MASTER-PLAN-2026-12-30.

## 2. Доноры (каталог `src/data/exercise-media-packs.ts`)

Числа — «по данным репозитория/доков» (ссылки в `licenseNote`/`approxSizeNote`/`itemsCountNote`);
где точного замера не было — явная пометка **«оценка»**. Это не юридическое заключение: перед реальной
загрузкой лицензию, состав и объём проверять заново.

| id | Репозиторий-донор | Лицензия (по данным доков) | Формат | Объём / кол-во | Политика | Статус |
|---|---|---|---|---|---|---|
| `exercisedb` | [ExerciseDB/exercisedb-api](https://github.com/ExerciseDB/exercisedb-api) | AGPL-3.0 (код API; данные 11k — проверять условия; часть доступа через RapidAPI/подписку) | JSON метаданные + видео/GIF/изображения | ≈5500 МБ (оценка) / 11 000+ упражнений (по данным репо) | `desktop-only` | `metadata-only` |
| `hasaneyldrm` | [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) | NOASSERTION: данные/инструкции MIT, GIF — © Gym visual «with permission» | GIF 180×180 (+ миниатюры) + JSON метаданные | ≈128 МБ (по анализу 25.12.2026, не перепроверялось) / 1 324 GIF (по данным репо) | `selective` | `metadata-only` |
| `repdb` | [RepDB/exercise-dataset](https://github.com/RepDB/exercise-dataset) | NOASSERTION: free tier с атрибуцией (видео нет, анимации — платно $499) | JSON (708 упражнений) + 512px изображения старт/пик | ≈55 МБ (оценка) / 708 упражнений (по данным репо) | `selective` | `metadata-only` |
| `workout-motions` | [Workout-Motions/3d-exercise-db](https://github.com/Workout-Motions/3d-exercise-db) | NOASSERTION: коммерческие данные — от $49 | 3D-анимации MP4 | ≈1500 МБ (оценка) / 1 500+ 3D-анимаций (по данным репо) | `desktop-only` | `metadata-only` |
| `workout-guide` | [bryllim/workout-guide](https://github.com/bryllim/workout-guide) | MIT (проверить лицензию каждого изображения) | иллюстрации упражнений + npm-пакет (Astro) | ≈18 МБ (оценка) / 302 иллюстрации (по данным репо) | `selective` | `metadata-only` |

## 3. Политика бюджета (§8.7 MASTER-PLAN-2026-12-30)

Правило §8.7: **APK / PWA / TG — только выборочно 2–4 МБ** данных движений/единичные постеры/1–2 коротких
клипа; полные тяжёлые паки — **Windows-версия (`desktop`) или внешний опциональный пак**, мобильные ветки
не раздуваются. Реализация в чистом движке `src/engines/studios/exercise-media-packs.engine.ts`:

- `PACK_BUDGET_LIMITS = { apkMaxMb: 4 }` (верхняя граница §8.7);
- `packBudgetReport(pack, { limitMb? })` → `{ allowed, reason, estimatedMb }`:
  - `policy === 'desktop-only'` → всегда `denied` (только Windows/desktop + внешняя загрузка);
  - `approxSizeMb > лимита` → `denied`, причина содержит «не влезает в APK-бюджет»;
  - иначе `allowed` (но пак всё равно не подключается без явного opt-in);
  - кастомный `limitMb` учитывается, невалидный (≤0/NaN/∞) откатывается к 4 МБ;
- `packFolderPath(packId)` → `public/exercise-media/<id>` (id валидируется, небезопасный — ошибка);
- `shouldLoadPackMedia(pack, { userOptIn?, platform? })` → по умолчанию **false**; при `userOptIn: true`
  грузить можно только если пак разрешён бюджетом, а `desktop-only` — только на `platform: 'desktop'`
  (web/apk для desktop-only всегда false);
- `parseExerciseMediaPackIndex(json)` → строгий разбор `index.json` (массив или `{ items }`):
  уникальные непустые `id`, непустой `name`, безопасный относительный `file` без `..`, `\`, абсолютных и
  дисковых путей, без `//`, `./`, query/hash; расширения только `gif/png/jpg/webp/glb/json` и `kind`
  обязан совпадать с расширением; `attribution` — строка (опционально); лимит **20 000** записей;
  ошибочные записи пропускаются и попадают в `errors`, при ошибке корня/лимита `items` пуст;
- `buildPackAttributionText(pack)` → строка «имя (донор) — лицензия; источник: URL. attributionText».

Текущий каталог целиком `denied` для APK по умолчанию: два пака `desktop-only` (лицензия/объём),
три `selective` превышают 4 МБ оценкой. Уменьшенный выборочный пак (≤4 МБ) или кастомный лимит
проверяются движком/тестами; перед подключением такого пака нужен явный opt-in и проверка лицензии.

## 4. Скрипт `scripts/sync-exercise-media-pack.mjs`

Node ESM, без новых зависимостей. Метаданные паков зеркалят `src/data/exercise-media-packs.ts`
(паритет проверяется тестом). Сетевые запросы — только в `--fetch` и только после проверки бюджета.

| Команда | Сеть | Что делает |
|---|---|---|
| `node scripts/sync-exercise-media-pack.mjs --list` | нет | таблица id / имя / лицензия / ≈размер / политика / бюджет APK (`allowed`/`denied`) + причины + статус precache |
| `node scripts/sync-exercise-media-pack.mjs --dry-run <packId>` | нет | план: папка `public/exercise-media/<id>`, лимит (по умолчанию 4 МБ), URL манифеста GitHub (API репозитория + рекурсивное дерево + raw), фильтр расширений, оценка, бюджет, атрибуция; exit 0 |
| `node scripts/sync-exercise-media-pack.mjs --fetch <packId> [--limit N] [--max-mb M]` | да | отказ до сети для `desktop-only`/не влезающих в лимит/существующей папки без `index.json`; GET `api.github.com/repos/<owner>/<repo>` → `default_branch` → `git/trees/<branch>?recursive=1` → сортировка путей → скачивание `raw.githubusercontent.com/...` во временную папку `.tmp-*` с контролем лимита МБ (остановка при превышении, временная папка удаляется) → `index.json` + `ATTRIBUTION.md` → перенос в `public/exercise-media/<id>` |
| `node scripts/sync-exercise-media-pack.mjs --help` | нет | справка |

Детали `--fetch`:

- `--limit N` — максимум файлов (1..20000, совпадает с лимитом индекса движка); `--max-mb M` — лимит объёма
  (по умолчанию 4; `desktop-only` отклоняются всегда, независимо от `--max-mb`);
- фильтр: `gif/png/jpg/webp/glb/json`; пропускаются `node_modules/.git/.github/dist/build/.next/coverage`
  и служебные `package.json`/`package-lock.json`/`tsconfig.json`/`jsconfig.json`; небезопасные пути пропускаются;
- при сетевых ошибках — до 3 попыток с паузой и понятное сообщение (HTTP 403 — возможен лимит GitHub API,
  404 — приватный/несуществующий репозиторий); усечённое дерево (`truncated`) — предупреждение;
- если `public/exercise-media/**` не исключён из precache — `--fetch` печатает предупреждение;
- `--fetch` в этой волне **не запускался** (только `--list` и `--dry-run`); директории `public/exercise-media/repdb`
  и `public/exercise-media/exercisedb` отсутствуют (отказы проверены тестом/CLI без сети).

Атрибуция: `ATTRIBUTION.md` в папке пака содержит донора, лицензию, `licenseNote`, ссылку, `attributionText`,
ветку, дату загрузки (UTC), число файлов/объём; `index.json` — `version`, `packId`, `donorRepo`, `license`,
`attribution`, `sourceUrl`, `fetchedAt`, `items[]` (`id`, `name`, `file`, `kind`, `bytes`, `sha256`).

## 5. Precache / бюджет PWA

`vite.config.ts` → `VitePWA.workbox.globIgnores` расширен: `['mediapipe/wasm/**', 'exercise-media/**']`.
Это исключает будущие `public/exercise-media/**` (включая загруженные паки) из precache service worker:
дефолтные `globPatterns` и так не берут webp/mp4/gif, но png/svg из паков могли бы попасть в precache и
раздуть установку PWA. Текущие локальные медиа — webp/mp4, поведение не меняется. Скрипт `--list`/`--dry-run`
показывает статус precache, а `--fetch` предупреждает, если исключение пропало.

## 6. Риски и ограничения

- **Лицензии**:
  - `exercisedb` — AGPL-3.0 у кода API (в приложение код не копировать; брать только данные после проверки
    условий данных; часть доступа — RapidAPI/подписка);
  - `hasaneyldrm` — данные/инструкции MIT, но GIF — © Gym visual «with permission» (нужна атрибуция
    `© Gym visual — https://gymvisual.com/` и проверка их T&C); в `VISUAL-DONORS-2027-01-01.md` также указаны
    3D MP4/WebP (849+) — состав сверить перед загрузкой;
  - `repdb` — NOASSERTION, free tier с атрибуцией, видео нет; условия атрибуции уточнить;
  - `workout-motions` — коммерческие данные от $49: публичный репозиторий не даёт права распространения —
    `desktop-only` и запрет `--fetch` без покупки/проверки условий;
  - `workout-guide` — MIT, но проверить лицензию каждого изображения.
- **Вес**: `approxSizeMb` для `exercisedb`, `repdb`, `workout-motions`, `workout-guide` — оценка (не измерено);
  `hasaneyldrm` 128 МБ — по анализу 25.12.2026. Реальный объём подтвердит только `--fetch --limit`/скачивание
  в desktop-пакет. Ни один пак не влезает в APK-бюджет 4 МБ целиком.
- **Precache/PWA**: без исключения `exercise-media/**` png/svg из паков могли бы попасть в precache;
  исключение уже добавлено, но при изменении конфига PWA перепроверять (`--list` показывает статус).
- **Сеть/GitHub API**: анонимный лимит GitHub API (60 запросов/час на IP), дерево больших репозиториев может
  прийти `truncated`; скрипт предупреждает и ограничивает выборку `--limit`/`--max-mb`; загрузка идёт только
  по явному `--fetch`, по умолчанию ничего не скачивается.
- **Каталог `src/data/exercise-media-packs.ts` содержит внешние URL доноров** (это метаданные, не UI-массив
  существующих `exercise-media-*`, где внешние URL запрещены тестом `exercise-media-manifest.test.ts`).

## 7. Файлы и проверка

Новые/изменённые файлы:

- `src/data/exercise-media-packs.ts` — каталог 5 доноров (метаданные, `metadata-only`);
- `src/engines/studios/exercise-media-packs.engine.ts` — бюджет, папка, opt-in-правила, строгий парсер индекса, атрибуция;
- `scripts/sync-exercise-media-pack.mjs` — CLI `--list` / `--dry-run` / `--fetch` / `--help`;
- `vite.config.ts` — `globIgnores: ['mediapipe/wasm/**', 'exercise-media/**']`;
- `src/engines/studios/__tests__/exercise-media-packs.test.ts` — 26 тестов (каталог, бюджет, opt-in, парсер, атрибуция, CLI);
- `docs/EXERCISE-MEDIA-PACKS-2027-01-02.md` — этот документ.

Проверки волны:

- `node scripts/sync-exercise-media-pack.mjs --list` → exit 0, 5 паков, все `denied`, precache исключён;
- `node scripts/sync-exercise-media-pack.mjs --dry-run repdb` → exit 0, план с `public/exercise-media/repdb`,
  URL GitHub API и оценкой ≈55 МБ;
- `vitest run` (новый тест + существующие `exercise-media*` по grep, 15 файлов) → 146 тестов зелёные;
- `node node_modules/@typescript/native-preview/bin/tsgo --noEmit` → exit 0;
- `prettier --check` по новым файлам и `vite.config.ts` → OK;
- `he-verify apk-design` → `OK: all APK design markers in place.`

## 8. Что дальше (вне этой волны)

1. Если понадобится выборочный пак ≤4 МБ: выбрать конкретные файлы у `RepDB`/`bryllim`/`hasaneyldrm`
   (с проверкой лицензии каждого), задать `--limit`/ручной отбор, затем явно подключить через `status`
   и `shouldLoadPackMedia` (только по opt-in).
2. Полные паки и 3D (`Workout-Motions`, `ExerciseDB`) — в Windows-версию (`desktop`) отдельным контуром
   после покупки/проверки лицензий.
3. При изменении `status`/`policy`/объёмов обновлять и `src/data/exercise-media-packs.ts`, и зеркало
   `PACKS` в `scripts/sync-exercise-media-pack.mjs` (паритет ловит тест).
