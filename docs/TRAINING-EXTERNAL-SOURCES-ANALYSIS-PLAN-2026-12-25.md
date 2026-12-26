# Тренировки: внешние источники и медиа упражнений — единый итоговый план (25.12.2026)

> **Единственный итоговый документ** (заменяет ранние черновики анализа/плана; дублирующего файла в репо нет).
> Дата: 25.12.2026 (Asia/Vladivostok) · Репозиторий: `D:\BodyBuildHealth`, ветка `main`.
> В рабочем дереве есть WIP-правки других сессий — не трогаются. Коммит/push не выполнялись.

**Уточнение пользователя:** приложение личное; копирование кода/ассетов/данных/идей из внешних репозиториев разрешено; главное требование к медиа — **без водяных знаков и отметок**; инструкции к упражнениям — **наши** (русские).

---

## 0. Короткий ответ

1. **Медиа упражнений — главный пробел модуля тренировок** (сейчас только зонный SVG `BbExerciseIllustration`; видео/фото нет). Собираем из двух источников:
   - **Видео (премиум-демо): `namnq/workout-free-videos` v2.2.0** — 143 MP4 1280×720 H.264, 3–12.7 с, луп, без звука, **59.4 МБ**, **CC0-1.0**, без водяных знаков (проверено покадрово). AI-синтетика, вручную отревьюена автором; ru-текстов нет.
   - **Фото-пары (ширина покрытия): `LibreFitOrg/LibreFit`** — 920 упражнений, **1 844 WebP** (2 кадра «старт/финиш» у 898 упр., 1 863 ссылки в JSON), **30,93 МБ** как есть. README: изображения AI-generated, «not subject to copyright… provided without restriction»; «as is», возможны артефакты. После оптимизации (max-side 520–640 px, WebP q70–75) — оценка **≈7,7 МБ** по выборке 81 файла (фактический размер измерить скриптом).
   - **База метаданных/инструкций для новых упражнений:** `yuhonas/free-exercise-db` (**The Unlicense**) — тот же первоисточник, что в LibreFit (поля/id/инструкции совпадают; проверено на `3_4_Sit-Up`).
2. **Инструкции/техника — только наши** (`technique`, `comments`, `bb-exercise-instructions.engine.ts`); EN-instructions из free-exercise-db — лишь исходник для перевода новым/приоритетным упражнениям. Медицинские цифры/дозировки не переносим.
3. **Биомеханика (`biomechanics_lab`: 32 упражнения, 3D-PBR + CV) — не дубль**: разные роли (интерактивный разбор/анализ vs короткая демонстрация в каталоге). Отдельный «видео-хаб» не создаём (§3).
4. **Хранилище — наш репозиторий как источник правды:** `assets-src/exercise-media/` + манифест + SHA256; в APK — core-набор; автосинк из upstream скриптом + GitHub Actions cron (новые видео/фото → PR к нам).
5. **`labatt/speediance-mcp`:** в APK/web не встраиваем (Python, неофициальный приватный API, пароль открытым текстом, выбивание слота устройства, ToS). Полезное — внешний MCP (документация) и **офлайн-импорт JSON** истории в наш дневник (P1-3).
6. **Отклонено / резерв:** hasaneyldrm GIF 1 324 (180×180, © Gym visual, 128 МБ) — резерв P2 только под дыры покрытия; wger (1,6 ГБ, 93 упр., CC-BY-SA), RepDB (без видео, атрибуция), MoveKit/Workout-Motions (платно), ExerciseGymGifsDB/`mohamedatef90` (без лицензии), flow-exercise-dataset (не верифицирован, бледные SVG) — не берём.

---

## 1. Наш модуль тренировок сейчас (as is)

| Что | Факт | Доказательство |
|---|---|---|
| Движки | `src/engines/bb` 165 `.ts` / ~70 461 строка / 343 тест-файла; `src/engines/lms` 64 `.ts` / 23 332 строки; `src/engines/periodization` 5 `.ts` | `src/engines/*` |
| Конвейер ББ-авто | `buildBBPlan` → `finalizeBBPlan` → `validateBBPlan`, async `bb-build.worker.ts` | `bb-builder.engine.ts`, `bb-finalize.engine.ts`, `bb-validator.engine.ts` |
| Каталог | `EXERCISE_CATALOG`: 591 запись → **576** уникальных id (keep-first дедуп); `EXERCISE_CATALOG_FULL` — **681** (576 + TA 58 + SS 47); отдельно ARM — 167 | `src/core/exercise-catalog.ts:5,10364-10412`; `exercise-catalog-ta-supplement.ts` |
| Поля `Exercise` | `id, name (RU), group, type, equipment, difficulty, jointStress, fatigueCost, targetMuscle, order, substitutionGroup, movementPattern, canReplace, cannotReplace, technique, comments, pauseSeconds, peakContraction, stretchPhase, loadModel` — **поля медиа нет** | `src/core/types.ts:1314-1347` |
| Тексты | `technique` у всех 576; `comments` авторские у 113 из 681, остальные — детерминированный fallback `exerciseCatalogComment`; `SUBSTITUTION_MAP` | `exercise-catalog.ts:10420-10506` |
| Медиа в ассетах | `public/`: 0 видео (`mp4/webm/mov`), фото упражнений нет; есть `public/models` 1,2 МБ, `public/biomechanics` 0,4 МБ (WIP биомеханики), `public/organs` 19,7 МБ (WIP риска), mediapipe 39,3 МБ, tesseract 48,1 МБ, gamx 21,5 МБ | замер `public/` |
| Иллюстрация | `BbExerciseIllustration.tsx:1-99` — SVG 64×64, подсвечивает **зону** (chest/back/legs/…), не упражнение; используется в `bb-step-plan.tsx:2432` | `src/ui/screens/TrainingScreen_parts/BbExerciseIllustration.tsx` |
| UI тренировок | `TrainingScreen_parts/` 292 `.tsx`, 421 тест-файл; `ExerciseLabTechnique.tsx` (техника/ошибки/темп), `ExerciseLabCatalog.tsx`, `bb-hub-exercise-tab.tsx`, `ExerciseLabPicker.tsx` | `src/ui/screens/TrainingScreen_parts/` |
| Дневник/импорт | IndexedDB `HealthEngineDB_v3`; `StrengthLogEntry`/`WorkoutLog` имеют `source/provenanceSource/plannedSessionId/rirMissing`; импорт: CSV/Hevy/Strong/Mesomorph JSON, кардио FIT/TCX/GPX/CSV/JSON; **силового импорта с тренажёров нет** | `src/core/types.ts:1421-1473`; `CsvImportTab.tsx`; `cardio-import.engine.ts` |
| Вес сборки | release APK v3.0.49 **129,65 МБ**, debug 139,93 МБ, web-bundle zip 98,3 МБ; `dist` 203,2 МБ / 420 файлов | GitHub Releases API 25.12.2026; замер `dist` |
| PWA | изображения — CacheFirst только после запроса; precache max 12 МБ; mp4/gif правил нет | `vite.config.ts:53-61` |
| Биомеханика (WIP-сосед) | 32 упражнения в `public/biomechanics/exercises.json` + `src/data/biomechanics/`; `anatomy_athlete.glb` 1,15 МБ (17 костей, 34 пучка, 36 sub-mesh); `BiomechanicsLabHub.tsx` ~104 КБ (3D-симулятор, «Моё видео» CV, дневник/Closed-Loop, What-If/Safe Zone, матчмейкер); Three.js 0.160.1; 89 тестов | `docs/biomechanics-execution-report.md`; `BiomechanicsLabHub.tsx` |

**Пробелы, которые закрывает план:** нет медиа-демонстраций (фото/2 кадра/видео); каталог без английских имён/поля media; 920 внешних упражнений не сопоставлены; нет импорта силовых тренировок с тренажёров (Speediance).

---

## 2. Внешние источники

### 2.1 `namnq/workout-free-videos` — видео (БЕРЁМ)

- https://github.com/namnq/workout-free-videos · **CC0-1.0** · теги `v2.0.0/v2.1.0/v2.2.0` · push 2026-12-22 · 50★ · ~64 МБ.
- 143 упражнения = 143 MP4: 1280×720 H.264 faststart, без звука, 3–12.7 с луп, файлы 0.18–1.02 МБ, суммарно **59.4 МиБ** (62 273 990 Б).
- Данные: `exercises.json` 694 КБ (slug, мышцы, equipment, level, type, jointStress, gear, cues, overview, instructions, tips, translations, video{bytes,sha256,durationSec}), CSV 43 КБ, `SHA256SUMS`, `validate-library.mjs`, CI.
- Языки: de/es/fr/it/ja/ko/zh — **ru нет**; наши инструкции остаются нашими.
- README: клипы **синтетические (AI-generated), вручную проверены**; «Cues — короткие напоминания, не мед. совет; jointStress — подсказка фильтра, не диагноз».
- Проверка нами: 19 роликов покадрово — техника в целом верная, **водяных знаков/отметок нет**; мелкие AI-артефакты (руки/гриф/рама) → показывать как демо с дисклеймером. Спорные cues не копируем (напр. присед: «колени не за носки», «через пятки», «256 мышц», «взгляд вниз округляет спину»); `jointStress` местами пустой у компаундов.
- Покрытие: ~85–105 из 143 имеют аналог в нашем каталоге (по токенам; точный маппинг — работой P0-1).

### 2.2 `LibreFitOrg/LibreFit` + `yuhonas/free-exercise-db` — фото и метаданные (БЕРЁМ)

- https://github.com/LibreFitOrg/LibreFit · commit `d89aecaa953344da56f3dc5bc04a97770b307054` · GPL-3.0-or-later + `ADDITIONAL_TERMS.md` · Kotlin/Compose · 267★ · push 2026-12-15 · APK 39,69 МБ.
- **Код/архитектуру не берём** (другой стек, наш движок/UI богаче); бренд/логотип не используем; атрибуцию в доках/кредитах сохраняем.
- **Данные:** `app/src/main/res/raw/exercises.json` — 920 записей (id уникальны): name, force, level (552 beginner / 307 intermediate / 61 expert), mechanic, equipment (15 значений + null у 76), primary/secondaryMuscles (17 мышц), instructions, category (strength 620 / stretching 127 / plyometrics 63 / powerlifting 38 / olympic weightlifting 35 / strongman 22 / cardio 15), images[]. Инструкции: 915 из 920 непустые (3 916 шагов, 589 583 символа, **только EN**; пусто у 5: Iron_Cross, One-Arm_Kettlebell_Swings, Push_Press, Side_Bridge, Side_Jackknife).
- **Изображения:** `app/src/main/assets` — 917 папок, **1 844 WebP**, 30,93 МБ; 898 упражнений × 2 кадра, у 8 — 1, у 6 — 3, у 6 — 4, у 1 — 7, у 1 — 10; средний 17,2 КБ, медиана 11,4 КБ, p95 32,4 КБ, максимум 304,4 КБ; типовые 848×560 (1 400 файлов); 58 файлов ≥100 КБ; 7 сирот; 7 упражнений ссылаются на чужую папку из whitelist.
- **Права:** `README.md:193-199` — «Images in `app/src/main/assets` are AI generated therefore they are **not subject to copyright** and are **provided without restriction**»; «as is», возможны неточности/артефакты (`README.md:191-195`); у `assets/` нет отдельного LICENSE → ссылку на декларацию README фиксируем в манифесте. Данные/структура совпадают с `yuhonas/free-exercise-db` (**The Unlicense**, JSON/инструкции public domain; **картинки** там — права неясны, их не берём). Новые относительно free-exercise-db записи LibreFit — проверить происхождение поштучно.
- **Маппинг на наш каталог (факт):** точное совпадение нормализованных id — **≈65–66 из 681** (`face_pull, hack_squat, leg_press, good_morning, push_press, preacher_curl, plank, cable_crunch` и др.); по именам через существующие алиасы — ~41 из 920. Остальное — полуавтоматический маппинг + ручной review.
- **UI-идеи (не код):** фото-карточки, 2-кадровая карусель, фильтр-чипы (level/force/muscle/equipment/category), вкладки Details/Instructions/History, Previous-колонка, колесо ввода, rest-таймер с ±10 с (сверить с нашим UI и брать только недостающее).

### 2.3 `labatt/speediance-mcp` — внешний инструмент, НЕ встраиваем

- https://github.com/labatt/speediance-mcp · commit `8956b013105edf0eac3e9565261c1b6aad6636e5` · MIT · Python ≥3.10 · 8★ · 69 файлов · 32 MCP-инструмента · 449 офлайн-тестов.
- Неофициальный приватный API (`api2.speediance.com`/`euapi.speediance.com`), Token + App_user_id; **пароль по умолчанию в открытом виде** `credentials.json`; одна живая сессия на тип клиента (выбивает устройство слота); лимит 1 запрос/с, нет 429-бэкоффа; ToS/санкции не описаны (нет данных); нет RPE/RIR по силовым сетам; нет per-rep power/resistance; нет записи «на тренажёр»; `get_exercise_history` — только недельные бакеты; `get_strength_profile` ≤10 сессий; `get_muscle_balance` ≤40 сессий.
- **Решение:** в APK/web не тащить (Python-рантайм, облако, секреты, нестабильный API). Использовать снаружи: внешний stdio MCP/CLI для чтения истории и аналитики (документация + инструкция), **офлайн-импорт JSON** в наш дневник (P1-3). Идеи (coaching memory, muscle balance, read-back/ownership) — P2.

### 2.4 Отклонено / резерв (проверено)

| Источник | Что | Почему не берём |
|---|---|---|
| `hasaneyldrm/exercises-dataset` | 1 324 GIF 180×180 (+ миниатюры), данные/инструкции MIT (вкл. RU), 128 МБ | медиа **© Gym visual** «with permission» (нужна атрибуция/их T&C), 180×180, 128 МБ; дублирует фото LibreFit → **резерв P2** под дыры покрытия (web-only) |
| `JahelCuadrado/ExerciseGymGifsDB`, `mohamedatef90/exercise-library` | 1 100–1 323 GIF | лицензии нет / «gif © авторов, собрано из интернета» — не трогаем |
| `wger` | 988 упр., 402 фото, **178 видео / 93 упр.**, 1920×1080, 8–46 с, 1,6 ГБ, CC-BY-SA 4.0 | тяжело, не лупы, share-alike; точечно не нужно |
| `RepDB/exercise-dataset` | 708 упр., 512px WebP (старт/пик), free tier с атрибуцией | видео нет (анимации $499); наш выбор — LibreFit (без атрибуции и бесплатно) |
| `movekit-dev/exercise-database` | 711 упр., metadata CC-BY-4.0, 3D MP4 превью в watermark | чистые видео платно $199–399; превью нельзя |
| `Workout-Motions/3d-exercise-db` | 1 500+ 3D MP4 | коммерческая от $49 |
| `exercisedb-pro`, ExerciseDB | API RapidAPI | подписка, не open |
| `ozansozuozgit/flow-exercise-dataset` | 1 324 записи / 1 257 SVG-анимаций (44 МБ), данные MIT, арт CC0 «limited evidence» | «not professionally verified coaching», бледные силуэты — не берём |
| `AssiamahS/opengym3d` | 42 упражнения, GLB-анимации, MIT | мало упражнений; не сейчас |
| `yuhonas/free-exercise-db` фото | 800+ JSON, фото | JSON/инструкции Unlicense берём как базу; **фото** — права неясны, не берём |
| Pexels/Pixabay/YouTube-датасеты (Fitness-AQA, RepCount) | b-roll / research | не по-упражненно / нелицензируемо |

---

## 3. Не дубль ли биомеханика? — нет, если соблюдать правила

| | Биомеханика (`biomechanics_lab`, WIP) | Медиа-пак (этот план) |
|---|---|---|
| Роль | Интерактивный 3D-разбор: пучки, силы, ROM, кинематика, скор техники; CV-анализ «Моё видео» | Короткая демонстрация «как выглядит движение» в каталоге/плане |
| Объём | 32 упражнения (`public/biomechanics/exercises.json`), 3D `.glb` 1,15 МБ | видео 143 + фото-пары 920 (после маппинга) |
| Вес/технологии | Three.js 0.160.1 + MediaPipe, тяжёлый интерактив | `<video>`/`<img>` WebP, SVG-fallback, копейки |

**Правила против дубля:**
1. Не создаём отдельный «видео-хаб»/вкладку — медиа встраивается в существующие карточки (`ExerciseLabTechnique`, `ExerciseLabCatalog`, `bb-step-plan`, `bb-hub-exercise-tab`, `ExerciseLabPicker`). `VideoLabHub` и `UnifiedIntelligenceHub` не трогаем.
2. Для 32 биомеханика-упражнений 3D остаётся главным: в карточке медиа + чип **«3D-разбор»** (deep-link `biomechanics_lab`), не замена симулятора.
3. **Один источник на упражнение** (приоритет): **namnq видео** → **LibreFit 2 кадра WebP** → наша **`BbExerciseIllustration`**; ссылка на 3D — отдельным чипом.
4. Тексты — только наши; чужие cues/instructions не тянем; чужие фильтры/UI — только как идеи.

---

## 4. Медиа-архитектура: хранение, синк, вес

### 4.1 Раскладка

```
assets-src/exercise-media/            # ИСТОЧНИК ПРАВДЫ В НАШЕМ РЕПО (коммитится)
  namnq/<slug>.mp4                    # 143 файла, 59.4 МБ (v2.2.0), без watermark
  librefit/<lfId>/0.webp,1.webp       # оптимизированные (max-side 520–640, q70–75), ~7,7 МБ (цель ≤10 МБ)
  manifest.json                       # источник, commit/tag, bytes, sha256, width/height, durationSec, attribution
  SHA256SUMS
src/data/exercise-media-manifest.ts   # сгенерированный TS-манифест для приложения
src/data/exercise-media-map.ts        # catalogId → { namnq?: slug, librefit?: lfId } (ревью-словарь)
src/data/exercise-media-bundle.ts     # что идёт в APK (core), остальное — web lazy
public/exercise-media/...             # ГЕНЕРИРУЕТСЯ скриптом на сборке (руками не править, asset-sync)
scripts/sync-exercise-media.mjs       # --pull-upstream | --from-repo | --check
.github/workflows/sync-exercise-media.yml   # cron 1×/нед + workflow_dispatch → PR
```

- `--from-repo`: копирует выбранное из `assets-src/` в `public/exercise-media/` (как `sync-mediapipe-assets.mjs`/`sync-ocr-assets.mjs`).
- `--pull-upstream`: `api.github.com` (на машине работает; `github.com:443` бывает закрыт — использовать API + `raw.githubusercontent.com` / jsDelivr на pinned-тег/commit) → сравнить с `manifest.json` по sha256/путям → скачать новые/изменённые → verify sha256 → обновить `assets-src/` + манифест → `--check` + тесты. Источники: namnq tags/commit, LibreFit commit `exercises.json`+assets, free-exercise-db commit JSON.
- Политика: upstream удалил — **наша копия остаётся**; новое без пары в каталоге → `unmapped` (в UI не показывается до ревью); файлы без чёткого происхождения/с watermark-риском не добавляем (мануальный review + поле `attribution` в манифесте).
- Жёсткий гард: `--check` в CI и `exercise-media` тест — каждый catalogId из `map` имеет существующий файл и совпадающий sha256; ни одного внешнего URL в UI-данных.

### 4.2 Вес

- Сейчас: release APK 129,65 МБ, `dist` 203,2 МБ; precache-лимит 12 МБ, для mp4/gif правил кэша нет.
- **Все оптимизированные WebP LibreFit (~8 МБ) — в APK** (иначе офлайн-картинок нет): +~6 %.
- **Видео в APK — core** (25–30 базовых упражнений ≈ **12–13 МБ**): итого APK ~148–151 МБ (+~15 %). Остальные видео (≈46 МБ) — в репо и в вебе по требованию; в PWA добавить `runtimeCaching` для `/exercise-media/` (CacheFirst, mp4/webp; в precache не включать — 12 МБ лимит).
- Альтернатива «все видео в APK» (+59 МБ → ~189 МБ) — только по явному решению; по умолчанию — core.
- Git: ~59,4 МБ mp4 + ~8 МБ webp + манифесты — файлы <1,5 МБ, LFS не нужен; следить за ростом (при перезаписи файлов история пухнет — политика: новые slug'и добавлять, существующие не перезаписывать без необходимости).

### 4.3 Маппинг (объём работ)

- v1 (P0-1): 65–66 точных id (LibreFit↔наш нормализованный id) + ~150 ключевых BB-упражнений вручную/полуавтоматически (жимы, приседы, тяги, изоляция, кардио) через `exercise-aliases.ts`/`EXERCISE_NAME_RU`/`exercise-id-mapping.ts`; для каждого — 2 кадра.
- v2 (P1-1): все 920 → `mapped / new / skipped`; новые упражнения добавляются в каталог (RU-имя, `group, equipment, difficulty, jointStress, fatigueCost, targetMuscle, substitutionGroup, movementPattern, technique/comments` — только из переведённых инструкций/наших правил; без выдуманных мед-фактов); базовые метаданные/инструкции — из free-exercise-db (Unlicense).
- Инструкции EN: перевод приоритетно для новых/топ-упражнений; полный перевод 589 583 символов — P2.

---

## 5. План P0 / P1 / P2

> Оценки — инженерные дни одного разработчика с проверками. Задачи не выполнялись (это план).

### P0 — первая волна (2–4 дня): медиа-слой, UI, репо-хранилище, синк

**P0-1. Импорт медиа-пака (namnq + LibreFit), манифест, mapping v1**
- Файлы: `scripts/sync-exercise-media.mjs`; `assets-src/exercise-media/...`; `src/data/exercise-media-manifest.ts`; `src/data/exercise-media-map.ts`; `src/data/exercise-media-bundle.ts`; `src/core/types.ts` (опц. `media?: ExerciseMedia` в `Exercise`, `:1314`); тест `src/data/__tests__/exercise-media-manifest.test.ts` (или `src/engines/bb/__tests__/bb-exercise-media.test.ts`).
- Шаги: скачать namnq v2.2.0 (143 mp4, sha256) + LibreFit `exercises.json` и images на commit `d89aecaa...` → mapping v1 → оптимизация LibreFit WebP (max-side 520–640, q70–75; **замерить фактический вес**, цель ≤10 МБ) → сгенерировать манифест/SHA256SUMS → `--from-repo` в `public/exercise-media/` → `unmapped.json`/отчёт.
- Приёмка: все записи манифеста → существующие файлы + sha256; `public/exercise-media` ≤10 МБ (webp) + core видео; 0 watermark; в манифесте `sourceUrl`, commit/tag, `attribution`/`licenseNote`; каталог не сломан.
- Проверки: `npm run type-check`, новый vitest, `npx prettier --check` новых файлов, `git diff --check`.

**P0-2. UI-медиа с приоритетом и fallback**
- Файлы: новый `src/ui/screens/TrainingScreen_parts/ExerciseMedia.tsx` (обёртка/расширение `BbExerciseIllustration.tsx` с сохранением `data-bb="exercise-illustration"`); интеграция: `bb-step-plan.tsx:2432`, `ExerciseLabTechnique.tsx`, `ExerciseLabCatalog.tsx`, `bb-hub-exercise-tab.tsx`, `ExerciseLabPicker.tsx`; обновить guard-тесты `__tests__/bb-wave-2026-12-21.test.tsx:232-238`, `__tests__/bb-interactive-2026-12-21.test.tsx:71-76` + новый тест.
- Поведение: namnq → `<video muted loop playsInline preload="none">` (lazy: не монтировать до видимости/раскрытия); LibreFit → 2 кадра WebP (тап/авто-чередование с `prefers-reduced-motion`, `loading="lazy"`, `decoding="async"`, фикс. `width/height` без CLS, `alt` с именем); иначе — текущий SVG; для 32 биомеханика-упражнений — чип «3D-разбор» (deep-link `biomechanics_lab`); подпись/дисклеймер «демонстрация, не эталон техники»; tap-target ≥44px; токены темы (light/dark/amoled); без внешних URL.
- Приёмка: в плане и Exercise Lab видны видео/фото/карусель; fallback работает; 0 console/overflow; source-guard'ы обновлены осознанно.
- Проверки: `npm run type-check`, точечные vitest (включая `bb-catalog-consistency`, `bb-wave-2026-12-21`, `bb-interactive-2026-12-21`, новый), `npm run verify:apk-design`, `npm run build`, `E2E_USE_DIST=1 npm run e2e:bb-auto`, `npm run e2e:bb-auto:visual` (390×844 / 1440×900, dark/light/amoled — baseline после визуального review).

**P0-3. Репо-хранилище и автосинк**
- Файлы: `scripts/sync-exercise-media.mjs` (`--pull-upstream/--from-repo/--check`), `.github/workflows/sync-exercise-media.yml` (cron weekly + dispatch → PR), CI-шаг `--check`, `docs/`-обновление.
- Приёмка: dry-run и `--check` зелёные; workflow валиден; `package.json` script `sync:exercise-media`; при удалении upstream-файла наш остаётся; новый slug → PR с `unmapped`.
- Проверки: `npm run type-check`, тест sync-скрипта на моках, `npm run verify:apk-ci` при изменении workflow.

**P0-4. Дисклеймеры, атрибуция, источники**
- Файлы: этот документ + раздел «О приложении»/кредиты (если есть в `ProfileScreen_v2`/настройках — строка кредитов; иначе в доке и манифесте).
- Текст: namnq `CC0-1.0` (без атрибуции), LibreFit (`https://github.com/LibreFitOrg/LibreFit`, commit `d89aecaa...`, изображения AI-generated, provided without restriction, «as is», возможны неточности, не эталон техники), free-exercise-db (`The Unlicense`, JSON/инструкции), код LibreFit не копировался, бренд/логотип не используются.
- Приёмка: дисклеймер рядом с медиа/в справке; ссылки и коммиты зафиксированы в манифесте и доке.

**P0-5. Speediance: границы и внешний сценарий (без кода в приложении)**
- Файлы: раздел в этом документе/`docs/SPEEDIANCE-MCP-USAGE.md`: unofficial private API, MIT, риски пароля/слота/ToS, как поднять внешний MCP (`pipx install git+https://github.com/labatt/speediance-mcp`, `speediance-mcp login --no-remember`, client type `bike`/`nano`, stdio в OpenCode/Claude), запрет класть Python/credentials/OAuth в APK/web и делать live-синк.
- Приёмка: инструкция воспроизводима, решение «не встраивать» зафиксировано.

### P1 — вторая волна (5–9 дней): полный контент, UX, Speediance-импорт

**P1-1. Полный маппинг LibreFit (920 → 681 FULL + 94 ARM) и дополнение каталога**
- Файлы: `src/core/exercise-catalog.ts` (новые записи с обязательными полями), `src/engines/exercise-aliases.ts`, `src/data/lms-cycles/exercise-alias-map.ts`, `src/data/exercise-id-mapping.ts`, `exercise-catalog-ta-supplement.ts` (при необходимости), тесты `bb-catalog-consistency.test.ts` (пороги — только при легитимном росте), тест маппинга.
- Решение по каждой записи: mapped / new / skipped; базовые данные/инструкции — из free-exercise-db (Unlicense), новые LibreFit — проверить происхождение; RU-имя — перевод имени; `technique/comments` — перевод инструкций/наши правила; без медицинских цифр без источников.
- Приёмка: отчёт mapped/new/skipped с числами; дублей id нет; `bb-catalog-consistency` и BB-тесты зелёные.

**P1-2. UX-паттерны LibreFit в нашем дизайне**
- Файлы: `ExerciseLabCatalog.tsx`/`bb-hub-exercise-tab.tsx`/`ExerciseLabPicker.tsx` (фильтр-чипы по уровню/оборудованию/категории/мышце, live-apply, сброс; фото-карточки), `ExerciseMedia.tsx` (вкладки/листалка — только если реально не хватает), CSS-токены (`var(--...)`, 44px, контраст); анимации — CSS + `prefers-reduced-motion`; без Compose/Lottie/бренда.
- Приёмка: фильтры работают и сбрасываются; 390×844 и 1440×900 читаемо; light/dark/amoled; 0 overflow/console; `verify:apk-design`.

**P1-3. Офлайн-импорт истории Speediance (JSON) в дневник**
- Файлы: новый `src/engines/speediance-import.engine.ts` (парсер/нормализация/резолвер имён/дедуп), при необходимости `src/core/types.ts` (`source/provenanceSource`, `:1421-1473`), UI-вход рядом с импортом кардио, тесты `src/engines/__tests__/speediance-import.test.ts` на синтетических фикстурах (формат из MIT-тестов с сохранением копирайта), опц. `scripts/speediance-export.*`/инструкция.
- Маппинг: силовые → `WorkoutLog` + `StrengthLogEntry[]` (`source:'import'`, `provenanceSource:'speediance'`, внешний id = `trainingId`, дедуп; **RIR/RPE не выдумывать** → `rirMissing:true`; `timed/level/side` — пометки; неизвестные — в `unmatched`); гребля/кардио → `CardioLogEntry` (`sport:'row'`, `durationMin`, `distanceKm`, `avgHr`, `calories`, `avgPowerWatts`, интервалы из `blocks`); юниты из логина — не конвертировать/явно указывать; недельные бакеты и отсутствие per-rep — честно.
- Приёмка: синтетический JSON импортируется без сети; дубли по `trainingId` не дублируются; тесты/type-check/build зелёные; UI-импорт не требует аккаунта Speediance.

### P2 — позже / по желанию

- **P2-1. GIF-резерв hasaneyldrm** (1 324 GIF 180×180, © Gym visual — атрибуция `© Gym visual — https://gymvisual.com/`) — только для упражнений без видео/фото, web-only lazy, не в APK; решить после карты покрытия P1-1.
- **P2-2. MCP-инструменты для агентов BB** над нашим дневником/планировщиком (паттерны speediance: ownership, read-back, честные пометки) — отдельный проект.
- **P2-3. Curated memory** (`remember_fact` идеи: kind/severity/scope/supersedes) в `training-constraints.engine.ts`/`athlete-context`.
- **P2-4. Полный перевод** 589 583 символов EN-инструкций; Lottie/косметика LibreFit; `opengym3d` 3D-анимации.
- **P2-5. Speediance: запись шаблонов/расписания, live-синк** — не делать (неофициальный API, необратимое удаление, облако/ToS/приватность).

### Осознанно не делаем

- Не переносим Kotlin/Compose/Room-код и UI LibreFit 1:1; не используем бренд/логотип LibreFit.
- Не кладём 30,93 МБ WebP «как есть» и не раздуваем precache; не тянем Lottie (2,8 МБ и др.).
- Не выдаём 2 AI-кадра за видео/эталон техники; не копируем спорные cues из namnq.
- Не встраиваем speediance-mcp (Python/OAuth/пароли) в APK/web; не делаем live-синк; не копируем каталог/медиа Speediance.
- Не добавляем медицинские/дозировочные факты из внешних репозиториев (их там нет — нет данных).
- Не создаём второй «видео-хаб» и не дублируем биомеханику (правила §3).

---

## 6. Проверки (общие)

- `npm run type-check` — 0 ошибок.
- Точечные vitest: новые `exercise-media-manifest`/`ExerciseMedia`/`speediance-import`, `bb-catalog-consistency.test.ts`, обновлённые `bb-wave-2026-12-21.test.tsx`, `bb-interactive-2026-12-21.test.tsx`.
- `npm run verify:apk-design`; `npm run verify:apk-ci` (при изменении workflow); `npx prettier --check <файлы>`; `git diff --check`.
- `npm run build`; `E2E_USE_DIST=1 npm run e2e:bb-auto` (390×844 / 1440×900); `npm run e2e:bb-auto:visual` (baseline — после review).
- Ручной/визуальный QA: fallback при отсутствии медиа; отсутствие watermark; размер APK до/после зафиксировать в отчёте.
- Для Speediance: офлайн-тесты на фикстурах, дедуп `trainingId`, отсутствие выдуманных RIR/RPE, сохранность `provenanceSource`.

## 7. Риски и снятие

| Риск | Снятие |
|---|---|
| Вес APK | core видео + все оптимизированные WebP (≈+21 МБ → ~150 МБ); остальные видео web lazy; bundle-список в одном файле |
| AI-артефакты/неточность | подпись «демонстрация, не эталон техники»; наши тексты — основа; не копировать спорные cues |
| Права/watermark | namnq CC0 (без отметок), LibreFit README-декларация (без отметок); запрет watermark-ассетов (MoveKit-превью, скрап-репы); атрибуция в кредитах |
| Маппинг неполный | v1: 65–66 точных + ~150 вручную; v2: полный отчёт mapped/new/skipped; `unmapped` в UI не светится |
| Дубль с биомеханикой | §3: одна карточка, приоритет видео→фото→SVG, 3D — ссылкой, без нового хаба |
| Синк ломается | pinned теги/commit + sha256 + `--check` в CI; upstream удалил — наша копия остаётся |
| Speediance (пароль/слот/ToS) | не встраивать; внешний MCP/CLI (`--no-remember`); импорт только офлайн JSON |

## 8. Источники и доказательства

**Наш репозиторий (`D:\BodyBuildHealth`):** `src/core/exercise-catalog.ts:5,10364-10412,10420-10506`; `src/core/types.ts:1314-1347,1421-1473`; `src/core/db.ts:9-32`; `BbExerciseIllustration.tsx:1-99`; `bb-step-plan.tsx:2432`; `TrainingScreen_parts/__tests__/bb-wave-2026-12-21.test.tsx:232-238`; `bb-interactive-2026-12-21.test.tsx:71-76`; `vite.config.ts:53-61`; `docs/biomechanics-execution-report.md` (Биомеханика: 32 упр., `anatomy_athlete.glb` 1,15 МБ, 34 пучка, 89 тестов); `docs/BB-AUTO-FULL-ANALYSIS-PLAN-2026-12-21.md:180,330`. Замеры: `dist` 203,2 МБ/420 файлов; `public/` — 0 видео; `EXERCISE_CATALOG` 576 / FULL 681; `exercise-catalog-ta-supplement.ts` 105.

**Внешние (проверено 25.12.2026 через GitHub API/raw/README):**
- https://github.com/namnq/workout-free-videos — CC0-1.0, v2.2.0, 143 MP4 720p, 59.4 МиБ, `data/exercises.json`, `media/SHA256SUMS`, `scripts/validate-library.mjs`, README «Provenance & Rights Notice» (AI-generated, ручное ревью), теги v2.0.0–v2.2.0.
- https://github.com/LibreFitOrg/LibreFit — commit `d89aecaa953344da56f3dc5bc04a97770b307054`, GPL-3.0, Kotlin, 920 записей `app/src/main/res/raw/exercises.json`, `app/src/main/assets` 1 844 WebP 30,93 МБ, README.md:191-199 (изображения AI-generated, not subject to copyright, without restriction; «as is»), ADDITIONAL_TERMS.md, release v0.5.0 APK 39,69 МБ.
- https://github.com/yuhonas/free-exercise-db — The Unlicense (JSON/данные), фото — права неясны; первоисточник датасета LibreFit.
- https://github.com/labatt/speediance-mcp — MIT, commit `8956b013105edf0eac3e9565261c1b6aad6636e5`, 32 инструмента, 449 тестов, неофициальный API, пароль в `credentials.json`, ограничения (см. §2.3).
- Отклонённые/резерв: https://github.com/hasaneyldrm/exercises-dataset (1 324 GIF, MIT данные + © Gym visual медиа, NOTICE.md); `wger.de/api/v2/video/` (178 видео, 93 упр., 1,6 ГБ, CC-BY-SA 4.0); https://github.com/RepDB/exercise-dataset; https://github.com/movekit-dev/exercise-database; https://github.com/Workout-Motions/3d-exercise-db; https://github.com/JahelCuadrado/ExerciseGymGifsDB (без лицензии); https://github.com/ozansozuozgit/flow-exercise-dataset; https://github.com/AssiamahS/opengym3d.

**Временные клоны внешних репо** (`%TEMP%\librefit-review`, `%TEMP%\speediance-mcp-review`) после анализа удалены; всё нужное воспроизводится из upstream по коммитам выше.

## 9. Оценка

P0 — **2–4 дня** (импорт/манифест/маппинг v1 0,5–1; UI 1–2; синк 0,5–1; доки/кредиты 0,5). P1 — **5–9 дней** (маппинг 920 + новые упражнения 2–3; UX 1–2; Speediance-импорт 2–4). P2 — по запросу.

## 10. Статус выполнения (26.12.2026)

**Сделано:**

- **ТА/стронг (121 упр.)** — медиа-слой закрыт отдельной волной (`assets-src/exercise-media/`): 28 namnq (CC0 AI) + 61 movekit (3D MoveKit, watermark сохранён) + 4 gymvisual (© Gym visual 180×180) + 28 motion (LibreFit 2 кадра); UI `src/ui/screens/strength-sport/ExerciseMedia.tsx`; `scripts/sync-exercise-media.mjs` / `build-exercise-media-data.mjs`; см. `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`.
- **Основной каталог (Exercise Lab / BB-план) — P0-1/P0-2/P0-3/P0-4:** `assets-src/exercise-catalog-media/` — 159 упражнений: **106 namnq MP4** (CC0, маппинг v1) + **53 пары фото LibreFit** (WebP 560px, q72, 105 файлов); `scripts/sync-exercise-catalog-media.mjs` (`--from-repo`/`--check`/`--pull-upstream`), `scripts/build-exercise-catalog-media-data.mjs` → `src/data/exercise-catalog-media.ts`; `src/data/exercise-biomech-3d-map.ts` (чип «3D-разбор»); UI `src/ui/screens/TrainingScreen_parts/ExerciseMedia.tsx` (видео → 2 кадра → `BbExerciseIllustration`, lazy, fallback, дисклеймер) встроен в `ExerciseLabTechnique.tsx`, `ExerciseLabCatalog.tsx`, `bb-step-plan.tsx`; `.github/workflows/sync-exercise-media.yml` (cron + PR); `npm run sync:exercise-catalog-media` / `check:exercise-catalog-media` в build; тесты `exercise-catalog-media.test.ts`, `bb-exercise-media.test.tsx`.
- **P0-5:** `docs/SPEEDIANCE-MCP-USAGE.md`.
- Вес: `assets-src/exercise-catalog-media` = 44,5 МБ (106 видео 43,8 + 105 фото 0,6); бандл в `public/exercise-catalog-media` = 44,39 MiB (все видео в APK — как и TA-пак, по решению «всё офлайн»).

**Осталось (P1/P2, не делалось в этой волне):** P1-1 полный маппинг 920 LibreFit → 681 FULL + 94 ARM и новые упражнения; P1-2 UX-паттерны (фильтр-чипы/вкладки); P1-3 офлайн-импорт Speediance JSON (`speediance-import.engine.ts`); P2 — GIF-резерв hasaneyldrm, MCP для агентов, curated memory, полный перевод инструкций.

**Проверки:** `npm run type-check` — OK; `node scripts/sync-exercise-catalog-media.mjs --check` — OK (159 упражнений, 211 ассетов, 44.39 MiB, внешних URL 0); точечный vitest (exercise-catalog-media, bb-exercise-media, bb-wave-2026-12-21, bb-interactive-2026-12-21, bb-catalog-consistency); `npm run verify:apk-design` — OK; `npm run build` — OK (прогон до добавления catalog-media; повторный — в отчёте `docs/TRAINING-CATALOG-MEDIA-REPORT-2026-12-26.md`); визуальный/функциональный QA — в отчёте.

## 11. Итерация 13:00 — расширение медиа основного каталога (26.12.2026)

См. подробный отчёт: **`docs/TRAINING-CATALOG-MEDIA-EXPANSION-2026-12-26.md`**.

- **P1-1 (частично, строго проверенное покрытие):** основной каталог покрыт **501 / 681 упражнение** (было 159):
  253 записи → **TalkToFit 3D** (MIT, 218 клипов 720×720, локальный рендер, 27.42 МБ), 140 → **LibreFit**
  (278 WebP-файлов 560px, 1.62 МБ), 108 → **namnq** (107 MP4, 44.01 МБ). Всего 603 ассета / **73.05 MiB**;
  `manifest.json` v1, `SHA256SUMS`, `src/data/exercise-catalog-media.ts` синхронизированы; UI `ExerciseMedia`
  поддерживает `talktofit` (подпись MIT + «не эталон техники»). Остальные 180 упражнений — без медиа
  (нет точного соответствия в проверенных источниках; SVG-фолбэк, «похожие» видео не добавлялись).
- **P1-2:** `ExerciseLabCatalog` — быстрые чипы групп мышц (live-apply, `aria-pressed`, 44px, синхронизация с
  PopoverSelect/сбросом), reduced-motion для чипов/карточек/фильтров (`library-zone.css`).
- **P1-3:** `src/engines/speediance-import.engine.ts` + 25 тестов (офлайн-импорт JSON в `WorkoutLog`/`CardioLogEntry`,
  `rirMissing:true`, `unmatched`, дедуп, без сети) + **UI-карточка «📥 Импорт из Speediance»** в `DiaryToolsView.tsx`
  (превью, подтверждение, `saveWorkoutLog` + `importCardioEntriesChecked`, 6 тестов).
- **Инструкции:** 25 самых коротких `technique` каталога (`<45` симв.) переписаны на 120–220 симв. + `comments`
  40–110 симв. (591 записей; 0 без technique; сравнение с внешним LibreFit/free-exercise-db 641 симв. — см. отчёт).
- **QA каталога:** `catalog-media-qa` (Chrome, 390×844/1440×900) — exit 0, `QA_ISSUES=[]`: чипы (7, фильтр
  «Грудь» 79 упр.), TalkToFit-видео HTTP 206 + подпись MIT, фото LibreFit HTTP 200, overflow 0, errors 0.
- **Проверки:** `sync-exercise-catalog-media --check` — OK (501 упражнение, 603 файла, 73.05 MiB); vitest media/UI/
  Speediance/каталог — 83 + 45 passed; `type-check` — exit 0; `verify:apk-design` — OK; Prettier — OK;
  `npm run build` — exit 0 (`1m 43s`, PWA 364 entries, 94981.43 KiB).
- **Осталось:** 180 упражнений без точного медиа; UI Speediance-импорта; P2 (GIF-резерв, MCP, curated memory, перевод).
