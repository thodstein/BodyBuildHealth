# VX-02/VX-03 — SportsReflector Open: справочник 108 упражнений + полный набор медиа (2027-01-02)

> Волна 34, §8.7 `docs/MASTER-PLAN-2026-12-30.md`: внешние доноры. Донор — SportsReflector Open,
> лицензия **CC BY 4.0**:
> - данные: `benjaminpires/sportsreflector-open-biomechanics` (`main`);
> - медиа: `benjaminpires/sportsreflector-open-gym-animations` (`main`);
> - ссылка: <https://sportsreflector.com/animations>.
>
> **Уточнение пользователя 2027-01-02:** «бюджет видео не обязательно 4 МБ, главное качество!!!» —
> ограничение 4 МБ для видео снято. Взят **полный набор 108 оригинальных MP4 + 108 постеров** без пережатия
> и без выбора «самых маленьких»; `--max-mb` остался опциональным флагом.
>
> Всё в справочнике — **ориентир** (golden ROM и правила ошибок — эвристики донора по углам MediaPipe,
> замены — сходство признаков донора), **не диагноз и не автоматическая оценка техники**.

## 1. Что взято (VX-03 — данные + движок + UI-справочник)

| Файл | Что | Размер (факт) |
|---|---|---|
| `src/data/sportsreflector/form-faults.json` | 108 упражнений: `golden_rom_deg` (9 суставов/углов), **304** правила ошибок (`faults`: high 95 / medium 174 / low 35), 17 паттернов движения, группы/оборудование/URL | 348 576 Б (исходник донора 349 255 Б; нормализовано в стиль Prettier без потери значений) |
| `src/data/sportsreflector/exercise-substitutions.json` | 108 упражнений × 6 = **648** замен (`similarity_score`, `biomechanical_rom_similarity`, `muscle_overlap_score`, `swap_tags` — 10 тегов) | 402 095 Б (исходник 424 072 Б) |
| `src/data/sportsreflector/media-index.json` | снимок `public/exercise-media/sportsreflector/index.json` для статического импорта движком (108 записей) | 92 788 Б |
| `docs/sportsreflector/CREDIT.md`, `LICENSE`, `README.md` | тексты донора (атрибуция CC BY 4.0, лицензия, описание) | 1 072 / 1 131 / 2 978 Б |

Проверка целостности: скачанные исходники совпали по sha256 с кэшем разведки (`.tmp/vx/form-faults.json`
`6800397b8584…`, `.tmp/vx/substitutions.json` `2d1f61d950af…`), счётчики — 108 / 304 / 648 / 17.

### Движок `src/engines/studios/sportsreflector-reference.engine.ts`

Чистый модуль без сети/диска/времени/рандома; статически импортирует JSON, при загрузке валидирует и
санитизирует записи (битые/отсутствующие поля пропускаются, неизвестный slug → `null`/`[]`), возвращает
копии (мутация результата не меняет канонические данные), сортировки детерминированные (ASCII-сравнение).

- `listSportsReflectorExercises()` — 108 упражнений (название → slug), поля как в JSON донора
  (`golden_rom_deg`, `faults`, `substitutes`, `movement_pattern`, `primary_highlight`, …).
- `getSportsReflectorExercise(slug)` — упражнение или `null`.
- `getSportsReflectorFaults(slug)` — ошибки; поля `fault_id`, `name`, `severity`, `primary_joint`,
  `golden_baseline_deg`, `detection_rule`, `visual_cue`, `coaching_fix`, `injury_risk_area`, `regression_slug`.
- `getSportsReflectorSubstitutions(slug, { limit?, swapTag? })` — сортировка `similarity_score` →
  `biomechanical_rom_similarity` → `muscle_overlap_score` → slug; default limit **5** (в данных 6 замен);
  `swapTag` — точное совпадение тега без учёта регистра; `limit: 0`/отрицательный → `[]`.
- `searchSportsReflector(query)` — нормализация (`нижний регистр`, `ё→е`, `-_/` → пробел, пунктуация,
  сжатие пробелов; экспортируется `normalizeSportsReflectorQuery`), все токены AND по slug/названию/
  оборудованию/группе/паттерну/акценту/названиям ошибок; пустой запрос → все 108.
- `movementPatterns()` — 17 уникальных отсортированных паттернов.
- `sportsReflectorStats()` — `{ exercises: 108, faults: 304, substitutions: 648, patterns: 17 }`.
- `SPORTSREFLECTOR_PROVENANCE` — замороженный объект: репозитории/URL, `CC BY 4.0`, license URL,
  attribution, `disclaimer` («Ориентир SportsReflector Open (CC BY 4.0); не диагноз и не автоматическая
  оценка техники.»), `disclaimerShort` («ориентир, не диагноз и не оценка»).
- VX-02 медиа: `listSportsReflectorMedia()` — 108 записей; `getSportsReflectorMedia(slug)` и алиас
  `sportsReflectorMediaFor(slug)` — оригинальный клип/постер упражнения или `null` для неизвестного slug.
  `SPORTSREFLECTOR_MEDIA_BASE = '/exercise-media/sportsreflector'`.

### UI `ExerciseLabCatalog.tsx`

Блок `data-sr-reference` (после фильтров, до основного списка; существующий каталог/классы/тесты не тронуты):

- поиск по 108 упражнениям (`data-sr-search`, класс `.lib-input`, aria-label), список кнопок
  (`data-sr-slug`, `type="button"`, `aria-pressed`, `minHeight: 44`), счётчик «Найдено: N из 108»,
  пустое состояние «Ничего не найдено»;
- по выбору: golden ROM (сустав → `min–max°, ROM°`, `data-sr-rom-joint`), ошибки (`data-sr-fault`:
  название, тяжесть RU, сустав, правило детекции, визуальный признак, коррекция, «Зона риска (ориентир)»,
  «Регрессия (ориентир)»), замены до 5 (`data-sr-sub`: название, slug, сходство/ROM/мышцы, теги swap_tags
  с RU-подписями);
- медиа: **оригинальный клип 720×1280** для выбранного упражнения —
  `<video preload="none" poster="..." controls muted loop playsInline>` без `autoPlay`/автозапуска
  (`data-sr-media-video`), постер — атрибут `poster` (грузится только для выбранного упражнения);
  при ошибке видео — fallback `<img loading="lazy" decoding="async" data-sr-media-poster>`;
  все 108 постеров заранее не монтируются и не предзагружаются;
- заголовок: «Локальное медиа: 108 клипов (оригиналы MP4 + постеры; ленивая загрузка preload=none, вне PWA
  precache)»; дисклеймер: «Ориентир SportsReflector Open (CC BY 4.0); не диагноз и не автоматическая оценка
  техники.»;
- только токены `--lz-*`/существующие классы `.lib-*`, без эмодзи в новых строках, без сырых hex.

## 2. Что взято (VX-02 — медиа-библиотека: полный набор, качество важнее)

Донор `sportsreflector-open-gym-animations@main`: **108 MP4 720×1280 + 108 JPG-постеров**; дерево донора
32 064 557 Б (30.58 MiB): mp4 27 497 932 Б (26.22 MiB), jpg 4 351 248 Б (4.15 MiB).

`node scripts/import-sportsreflector.mjs --media` (по умолчанию **без лимита**) скачал **весь набор**:

| Метрика | Факт |
|---|---|
| Видео (108 × MP4, оригиналы как есть, без пережатия) | 27 497 932 Б (26.22 MiB) |
| Постеры (108 × JPG, оригиналы) | 4 351 248 Б (4.15 MiB) |
| Медиа всего (`videoBytes + posterBytes`) | 31 849 180 Б (30.37 MiB) |
| `index.json` (108 записей) + `ATTRIBUTION.md` | 92 788 + 2 130 Б |
| **Папка `public/exercise-media/sportsreflector/`** | **31 944 098 Б (30.46 MiB)**, 218 файлов |
| Slug сматчилось (манифест ↔ видео ↔ постер ↔ данные 108) | **108 / 108** |
| Валидация | 108/108 MP4 с сигнатурой `ftyp` (размер > 0, совпал с деревом GitHub); 108/108 JPEG `FFD8`; размеры MP4/JPG сверены с деревом GitHub |

Структура: `public/exercise-media/sportsreflector/videos/<slug>.mp4` (108), `posters/<slug>.jpg` (108),
`index.json` (slug → `video`/`poster`/`videoUrl`/`posterUrl`/`videoBytes`/`posterBytes`/атрибуция),
`ATTRIBUTION.md`; снимок индекса — `src/data/sportsreflector/media-index.json` (`mode: "full"`,
`budgetMb: null`, `fileCount: 108`).

**Ленивая загрузка и precache:**
- `vite.config.ts` → `VitePWA.workbox.globIgnores` уже содержит `'exercise-media/**'`
  (`['mediapipe/wasm/**', 'exercise-media/**']`) — `public/exercise-media/**` **не попадает в PWA precache**;
  сервис-воркер не тянет 30 МБ при установке, видео/постеры грузятся по требованию (выбранное упражнение,
  `<video preload="none">`).
- При этом `public/` копируется в `dist/` и в APK-ассеты: **вес `dist`/APK вырос на ≈30.46 МБ**
  (полный набор media; осознанное решение пользователя — качество важнее бюджета 4 МБ). Это не precache,
  а размер веб-бандла/APK; при необходимости выборочной сборки остаётся `--media --max-mb M`.

**Опциональный лимит `--max-mb M`:** если явно передан — выборочный режим (приоритетные базовые движения +
самые маленькие клипы с постерами суммарно ≤ M МБ, резерв 32 КБ на метаданные; при M=4 ранее влезало 18
клипов). По умолчанию флаг не задан — лимита нет, берётся весь набор. Отрицательное/ноль → ошибка до сети.

## 3. Лицензия и атрибуция

- Лицензия донора: **CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>).
- Обязательная атрибуция: `3D Exercise Animations by SportsReflector (https://sportsreflector.com/animations) — CC BY 4.0`
  (в `ATTRIBUTION.md`, `index.json`, движке `SPORTSREFLECTOR_PROVENANCE.attribution`, UI рядом с видео).
- Тексты `CREDIT.md`, `LICENSE`, `README.md` донора сохранены в `docs/sportsreflector/`.
- Изменения: JSON нормализован по форматированию (значения сохранены); медиа взяты оригинальными файлами
  донора без перекодирования/обрезки; `index.json`/`ATTRIBUTION.md` — наши метаданные.

## 4. Команды и фактические результаты

```bash
node scripts/import-sportsreflector.mjs --data
#   form-faults-108.json → src/data/sportsreflector/form-faults.json (348 576 Б; exercises=108, faults=304)
#   exercise-substitutions-108.json → src/data/sportsreflector/exercise-substitutions.json (402 095 Б; exercises=108, substitutes=648)
#   CREDIT.md/LICENSE/README.md → docs/sportsreflector/

node scripts/import-sportsreflector.mjs --media
#   --media: benjaminpires/sportsreflector-open-gym-animations@main, полный набор 108 MP4 + 108 постеров без лимита (оригиналы как есть)
#   доступно: 108 клипов + 108 постеров = 30.37 МБ; беру ВЕСЬ набор (качество важнее, файлы как есть, без пережатия)
#   --media готово: 108 клипов + 108 постеров (slug сматчилось 108/108); видео 26.22 МБ (27497932 Б),
#   постеры 4.15 МБ (4351248 Б), папка с index/ATTRIBUTION 30.46 МБ (31944098 Б) — без лимита (полный набор, оригиналы)
#   проверено: у всех 108 файлов MP4 сигнатура ftyp, у постеров JPEG FFD8; размеры совпали с деревом GitHub

node scripts/import-sportsreflector.mjs --list
#   упражнений: 108; faults: 304; substitutions: 648; паттернов: 17
#   локальное медиа: 108 клипов + 108 постеров, медиа 30.37 МБ, папка 30.46 МБ (оригиналы как есть; вне PWA precache; --max-mb опционален)
```

Скрипт `scripts/import-sportsreflector.mjs` (Node ESM, без зависимостей): `--data`, `--media [--max-mb M]`
(по умолчанию — полный набор, `--max-mb` опционален), `--all --out <dir> [--max-mb M]`, `--list` (офлайн),
`--help`. `--all` требует `--out`, запрещает `public/`, `desktop/`, `src/`, `docs/`, `.git/` и др.,
отказывает при `--max-mb` меньше объёма после чтения метаданных (до загрузки файлов).

**Проверка режимов 02.01.2027 (доработка после волны 34):**

- `--media --max-mb 2` в изолированной копии (`.tmp/sr-test/scripts/import-sportsreflector.mjs`, репо-данные не
  затрагивались): выбрано **5 клипов** (все 5 — приоритетные `PRIORITY_SLUGS`, добивка малыми не понадобилась),
  медиа 1.92 МБ, папка с `index.json`/`ATTRIBUTION.md` **1.93 МБ ≤ 2 МБ**; у всех 5 MP4 проверена сигнатура
  `ftyp`, у постеров `FFD8`; `index.json` и снимок `media-index.json` получили `mode: "selective-limit"`,
  `budgetMb: 2`, `availableClips: 108`, `selection: "priority core lifts + smallest clips (greedy by
  video+poster bytes)"`. Полный набор в основном репо не менялся.
- `--all --out .tmp/sr-desktop-test`: exit 0 — `108 MP4 + 108 постеров + index.json/ATTRIBUTION.md/исходные
  манифест и CREDIT/LICENSE; всего 30.56 МБ (32 039 450 Б)`; `mode: "full-desktop"`, `fileCount: 108`.
- Временные каталоги (`.tmp/...`) после проверки удалены; `public/exercise-media/sportsreflector/` и
  `src/data/sportsreflector/` не затронуты.

Проверки: `vitest run` — `sportsreflector-reference.engine.test.ts` (19) + `exercise-lab-sportsreflector.test.tsx`
(6) = 25 passed; существующие тесты ExerciseLab (11 файлов, 104 теста) — passed; всего 13 файлов / 129 passed.
Prettier по изменённым/новым файлам (включая сгенерированные JSON/index) — clean; `he-verify.exe apk-design` — OK;
`tsgo --noEmit` — 0 ошибок.

## 5. Что не вошло / риски

- **Вес `dist`/APK вырос на ≈30.46 МБ** (полный набор 108 MP4 + 108 постеров в `public/exercise-media/sportsreflector/`):
  это осознанное решение пользователя («качество важнее»); PWA precache не растёт (`exercise-media/**` в
  `globIgnores`), но APK/веб-бандл становятся тяжелее. Если нужен лёгкий вариант — `--media --max-mb M`
  (выборочный режим) или исключение папки из конкретной сборки.
- **Полная копия для Windows (`--all --out <dir>`)** — тот же набор + исходные манифест/CREDIT/LICENSE в
  отдельную папку; по умолчанию не запускается; `desktop/**` не трогается. Режим проверен 02.01.2027 в
  `.tmp/sr-desktop-test` (см. выше).
- **VX-03 интеграция в скоринг/What-If**: математика оценки техники и расчёта What-If **не менялась** — данные
  донора к расчёту не подключены (ориентир донора не подменяет оценку приложения). Добавлена только
  **справочная карточка (advisory-only)** `BiomechanicsSportsReflectorAdvisory` в видео-студии биомеханики:
  вкладка «Дефекты» (показывается независимо от найденных дефектов) и конец панели «Правка (What-If)»
  (опциональный проп `exerciseSlug`; из `BiomechanicsVideoPanel` передаётся `exercise.slug` при `active` —
  скрытая студия, которую LabHub держит смонтированной, карточку не рендерит и не протекает в другие
  секции). Связь slug —
  явная карта `SPORTSREFLECTOR_BME_SLUG_ALIASES` в `src/engines/studios/sportsreflector-reference.engine.ts`
  (**39** уверенных соответствий из 69 slug биомеханики; точное пересечение slug = 0) и функция
  `getSportsReflectorForBiomechanicsSlug` (копии упражнения/ошибок/топ-3 замен; несопоставленный slug → `null`).
  Карточка показывает упражнение донора, до 3 ошибок (тяжесть/сустав), до 3 замен и дисклеймер
  «Справочник-ориентир (CC BY 4.0); не влияет на оценку техники и расчёт What-If; не диагноз.» (EN-локаль
  переведена). Golden ROM и правила ошибок донора остаются **эвристиками** (не физиологическая норма и не диагноз).
- **Golden ROM и правила — эвристики донора** (углы MediaPipe, пороги `detection_rule`), не физиологическая
  норма и не диагноз; `injury_risk_area` — код донора (показан как «Зона риска (ориентир)»).
- Тексты ошибок/подсказок донора — на английском (показаны как есть, без машинного перевода медицинских
  формулировок); переведены только интерфейсные подписи/тяжесть/теги.
- Сеть/лимит GitHub API: `--data`/`--media` используют `api.github.com` (default_branch/tree) и
  `raw.githubusercontent.com`; при исчерпании анонимного лимита повторить позже (retry 3 попытки).
- Атрибуция CC BY 4.0 обязательна при распространении: тексты в `docs/sportsreflector/`,
  `public/exercise-media/sportsreflector/ATTRIBUTION.md`, `index.json` и в UI-блоке.
