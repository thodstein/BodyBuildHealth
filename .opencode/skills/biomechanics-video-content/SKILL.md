---
name: Biomechanics Video Content (эталонные видео и медиа-демонстрации техники)
description: 'Правила работы с эталонными видео и 2-кадровыми фото-демонстрациями техники для BodyBuildHealth: лицензии и атрибуция (namnq/workout-free-videos CC0-1.0, LibreFit AI-изображения «without restriction / as is», free-exercise-db Unlicense, бренд/логотип/watermark нельзя), вес и бюджет APK/PWA/офлайн, хранение public/ только через скрипт и asset-sync, валидация контента и запрет выдавать 2 AI-кадра за видео или эталон. Используй при добавлении/обновлении видео- и фото-демонстраций упражнений, маппинге медиа к каталогу и проверке лицензий/веса.'
---

# Эталонные видео и медиа-демонстрации техники

Навык — про **контент-медиа для техники** (короткие демонстрации движения в каталоге/плане
тренировок), а не про интерактивный 3D-разбор (`biomechanics-motion-sim`/`body-map`) и не про
CV-анализ пользовательского видео (`biomechanics-cv-video`). Единственный итоговый план и все цифры
по источникам: `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md`. Статус на 26.12.2026:
медиа-слой каталога ТА/стронга закрыт — **у всех 121 упражнений есть MP4** (+ постер): 28 namnq (реальное
CC0-видео) и 93 `motion` (локальная видео-анимация по кадрам LibreFit, не съёмка выполнения; см.
`docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`). Wikimedia Commons отклонён (у файла открытый
deletion request / неясная лицензия).

## Когда применять

- «Добавь видео/фото/2 кадра для упражнений», «эталонная демонстрация техники», «медиа в каталог».
- Правки/ревью `scripts/sync-exercise-media.mjs`, `scripts/render-exercise-videos.mjs`,
  `scripts/build-exercise-media-data.mjs`, `assets-src/exercise-media/`, манифестов `exercise-media-*`,
  `ExerciseMedia.tsx` и карточек `ExerciseLabTechnique`/`ExerciseLabCatalog`/
  `bb-step-plan`/`bb-hub-exercise-tab`/`ExerciseLabPicker`.
- Проверка лицензий, атрибуции, веса APK/`dist`/precache, водяных знаков и качества демонстраций.

## Источники: что берём и на каких условиях

| Источник                                                                 | Что                                                                                                                                                                                                                                                                                                                             | Лицензия/статус                                                                                                                                                                                | Правила                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `namnq/workout-free-videos` v2.2.0                                       | 143 MP4 1280×720 H.264 faststart, 3–12.7 с, луп, без звука, 0.18–1.02 МБ, суммарно 59.4 МиБ; `exercises.json`, `SHA256SUMS`                                                                                                                                                                                                     | **CC0-1.0**, без watermark (проверено покадрово); AI-синтетика, вручную отревьюена автором                                                                                                     | Приоритет №1 для видео; ru-текстов нет; мелкие AI-артефакты (руки/гриф/рама) → подпись «демонстрация, не эталон техники»; спорные cues (напр. «колени не за носки», «через пятки», «взгляд вниз округляет спину») не копировать; `jointStress` — подсказка фильтра, не диагноз               |
| `LibreFitOrg/LibreFit` commit `d89aecaa953344da56f3dc5bc04a97770b307054` | 920 упражнений, 1 844 WebP (2 кадра «старт/финиш» у 898), 30.93 МБ как есть; `exercises.json`                                                                                                                                                                                                                                   | README.md:191-199: изображения AI-generated, «not subject to copyright… provided without restriction», «as is», возможны артефакты; отдельного LICENSE у `assets/` нет; код — GPL-3.0-or-later | Приоритет №2 (фото-пары); **код/архитектуру не брать**, **бренд/логотип не использовать**, атрибуцию (`README` + commit) фиксировать в манифесте/кредитах; оптимизировать WebP (max-side 520–640, q70–75), фактический вес мерить скриптом (оценка ≈7.7 МБ по выборке 81 файла, цель ≤10 МБ) |
| **`motion/` — собственная видео-анимация по кадрам LibreFit**            | `scripts/render-exercise-videos.mjs` (ffmpeg+ffprobe): 2 кадра → 3.3 с цикл (зум 1.00→1.04 + два слайд-перехода старт→финиш→старт), 1 кадр → 4.0 с зум туда-обратно; высота 476, ширина по аспекту кадра (81 клип 720×476; 12 клипов 318/314/852/710/714×476), 30 fps, CRF 26, faststart, без звука, метка версии рендера в MP4 | Производное от LibreFit (README-декларация, AI-изображения, as is); подпись «видео-анимация, не съёмка выполнения»                                                                             | Явное решение пользователя 26.12.2026 («смонтируй сам видео»): закрывает 93 упражнения без реальных видео. Не выдавать за съёмку/эталон, не генерировать AI-видео техники, подпись обязательна в UI (включая `aria-label`) и манифесте                                                       |
| `yuhonas/free-exercise-db`                                               | JSON/инструкции (первоисточник датасета LibreFit)                                                                                                                                                                                                                                                                               | **The Unlicense** (JSON/данные); фото — права неясны                                                                                                                                           | База метаданных/EN-инструкций для перевода новым упражнениям; **фото не брать**; наши инструкции/техника — только наши RU-тексты                                                                                                                                                             |

- **Отклонено/резерв (проверено 26.12.2026):** Wikimedia Commons `Barbell back squat exercise
demonstration.webm` (Your Move, заявлен CC BY-SA 4.0) — активный deletion request (ноябрь 2026: нет
  подтверждения лицензии на первоисточнике), не берём; серия FitnessScape на Commons — впечатанные
  плашки «SQUAT/LEG RAISES/…»; Kettlebell Farmer Walks (Taco Fleur) — не то упражнение. GIF `hasaneyldrm` 1 324 (180×180, © Gym visual —
  перераспространение только с разрешения, Terms Gym visual; не берём), `wger` (178 видео 1920×1080
  CC-BY-SA 4.0, только общие залы без ТА/стронга, отдача ~20 КБ/мин — не подключён), RepDB
  (атрибуция, без видео), MoveKit/Workout-Motions (платно/watermark), ExerciseGymGifsDB и
  `mohamedatef90` (нет лицензии), HuggingFace `webbrain-one/gym-exercises` (proprietary, all rights
  reserved), `Mayank022/bench-press-deadlift-exercises` (лицензия не указана), `exercisedb-pro`
  (платный), Internet Archive (телешоу/подкасты без привязки к упражнениям), Pexels/YouTube-датасеты
  (не по-упражненно), `labatt/speediance-mcp` (в APK/web не встраивать).
- **Аудит референсов** (`docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`): `DeekFit/DeekWeb` —
  Dart HTTP-клиент без видео/фитнеса (вероятно, неверная ссылка); `BODYBUILDING-POSES-DETECTION` —
  Python/OpenCV/MediaPipe-прототип (только double biceps, пороги 60–110°/≥140°, без UI/русского/тестов —
  ориентиры для `poses.ts`, не медиа-источник); `workout-free`-фитнес-ролики отклонены пользователем.
- **Watermark/бренд:** требование проекта — медиа **без водяных знаков и отметок**; чужие логотипы,
  бренд LibreFit, скрап-репы и «© авторов» без разрешения не добавлять.
- Наши инструкции (`technique`, `comments`, `bb-exercise-instructions.engine.ts`) — первичны;
  EN-инструкции внешних источников — только исходник для перевода; медицинские цифры/дозировки не
  переносить (их там нет — «нет данных»).

## Лицензии и атрибуция в манифесте

- Каждая запись манифеста v2 (`assets`): `bytes`, `sha256`, `kind` (`namnq|motion|librefit|poster`),
  `bundle`, `sourceRef`/`sourceFile`, `sourceUrl` (в JSON, не в TS-данных), `license`, `attribution`,
  `width`/`height`, `durationSec` (видео), при необходимости `frames`/`posterFor`. Для namnq — CC0-1.0;
  для motion — производное от LibreFit + имя скрипта сборки; для LibreFit-кадров — ссылка на
  README-декларацию + commit (изображения AI-generated, «provided without restriction / as is», не
  эталон); код LibreFit не копировался, бренд не используется. TS-данные и `SHA256SUMS` генерируются
  `scripts/build-exercise-media-data.mjs` из `manifest.json` (`--check` сверяет; `--refresh` пересчитывает
  bytes/sha256/width/height/durationSec по файлам); внешних URL в UI-данных нет.
- Не удалять `LICENSE`/атрибуцию библиотек; внешние URL в UI-данных запрещены (офлайн-first, всё
  локально).
- Спорное происхождение/водяной знак/неясные права → не добавляем; upstream удалил — наша копия
  остаётся; новое без пары в каталоге → `unmapped` (в UI не показывается до ревью).

## Хранилище, вес и офлайн

- **Источник правды в репо (26.12.2026, manifest v2):** `assets-src/exercise-media/`:
  `namnq/<slug>.mp4` (27), `motion/<id>.mp4` (93), `posters/<id>.webp` (28 — кадры видео namnq),
  `librefit/<Ref>/<i>.webp` (127 = 64×`0.webp` постеров + 63×`1.webp` вне бандла),
  `manifest.json`, `SHA256SUMS`; TS-данные `src/data/exercise-media-manifest.ts` (275 ассетов, без URL),
  `exercise-media-map.ts` (121 упражнение: kind/ref/video/poster/frames/variant/note/noteEn),
  `exercise-media-bundle.ts` (212 bundle-файлов: 120 уникальных видео + 92 постера).
- **`public/exercise-media/...` руками не править** — генерируется скриптом
  `scripts/sync-exercise-media.mjs` (`--pull-upstream` | `--from-repo` | `--check`), по правилам
  `asset-sync`; `--from-repo` копирует только `bundle=true`, удаляет устаревшие файлы, не следует
  симлинкам; `--check` и тест `exercise-media` в CI: каждый catalogId из map имеет видео и постер,
  sha256/bytes совпадают, сигнатуры MP4 (`ftyp`) / WebP (`RIFF/WEBP`) на месте, аспект и длительность
  motion (3.3 с / 4.0 с ± 0.15) совпадают с кадрами LibreFit, дубликатов SHA256SUMS и сирот нет,
  0 внешних URL, TS-данные синхронны манифесту (`build-exercise-media-data.mjs --check`).
  `motion/*.mp4` и `posters/*.webp` пересобираются `node scripts/render-exercise-videos.mjs --posters
--ffmpeg <ffmpeg> --ffprobe <ffprobe>` (нужны ffmpeg с libx264/libwebp и ffprobe), затем
  `node scripts/build-exercise-media-data.mjs --refresh`.
- Факты бюджета (26.12.2026): `public/exercise-media` = 212 файлов, **20.54 MiB** (120 видео + 92 постера:
  namnq 12.8 + motion 6.45 + постеры/кадры-постеры ~1.2); `assets-src/exercise-media` = 275 файлов,
  21.57 MiB (включая 63 исходных `1.webp`). Рост бандла к волне W27 (14.75 MiB) — +5.8 MiB за счёт видео
  для всех 93 motion-упражнений (≈73 КБ/клип, 3.3/4 с). Проверять `npm run build` (ассеты в
  `dist/exercise-media`) и загрузку в APK WebView; «все видео в APK» — явное решение пользователя
  26.12.2026.
- Не класть 30.93 МБ WebP «как есть» и не раздувать precache; не тянуть Lottie; проверять `npm run
build` (ассеты в `dist/assets`) и загрузку в APK WebView.

## Валидация контента

- **Покадровый мануальный review** перед добавлением: watermark/отметки/бренд, явные AI-артефакты
  (руки/гриф/рама), соответствие упражнению и фазе, ракурс/луп, отсутствие спорных cues. Для namnq
  проверены все 27 уникальных роликов бандла (28 упражнений) — техника в целом верная, watermark нет;
  `variant: true` (58 упражнений, note/noteEn) — базовая/вариантная демонстрация, а не точная копия.
- **Технически:** `sha256`/bytes совпадают с манифестом; `map` не ссылается на отсутствующие/сиротские
  файлы; битые/`unmapped` не светятся в UI; каждый `video` — `.mp4` (сигнатура `ftyp`, `durationSec`),
  каждый `poster` — `.webp` (`RIFF/WEBP`), размеры/`durationSec` соответствуют файлам, motion-аспект
  совпадает с кадром LibreFit (портретные/широкие не растягиваются), `motion` не выдаётся за съёмку.
- **UI-правила:** одно видео на упражнение (`kind`: namnq | motion) + постер; `<video muted
loop playsInline controls preload="metadata" poster=... key={exerciseId}>` монтируется лениво
  (IntersectionObserver, `rootMargin` 120px), `autoPlay` отключается при `prefers-reduced-motion`;
  постер — `posters/<id>.webp` (namnq) или `librefit/<Ref>/0.webp` (motion); аспект из `width/height`
  ассета (poster без CLS); ошибка загрузки → fallback, привязанный к id упражнения (переключение
  сбрасывает); `aria-label` — «Видео-анимация (не съёмка выполнения)» для motion и «Видео-демонстрация»
  для namnq; тап-цели ≥44px; токены темы; 0 overflow/console; для 32 биомеханика-упражнений 3D остаётся
  главным, медиа + чип «3D-разбор» (deep-link `biomechanics_lab`), не замена симулятора. Не создавать
  отдельный «видео-хаб», не трогать `VideoLabHub`/`UnifiedIntelligenceHub`.
- Подпись/дисклеймер рядом с медиа: `Видео-демонстрация` (namnq) или `Видео-анимация по 2 кадрам
(старт → финиш), не съёмка выполнения` / `по 1 кадру (зум)` (motion) + `attribution` из манифеста +
  `не эталон техники`; variant → `базовая демонстрация: <note|noteEn>`. Для motion подпись «не съёмка
  выполнения» обязательна и в RU, и в EN.

## Чего не делаем сейчас (осознанно)

- Собственные `motion`-анимации разрешены явным решением пользователя (26.12.2026) только как честная
  анимация по 1–2 кадрам LibreFit с подписью «не съёмка выполнения»; не выдаём её за съёмку/эталон,
  не генерируем AI-видео техники и не покупаем платные/watermark-датасеты.
- Не выдаём 2 AI-кадра за реальное видео или эталон техники; не копируем спорные cues/инструкции; не
  переносим медицинские/дозировочные факты из внешних репозиториев.
- Не переносим Kotlin/Compose/Room-код и UI LibreFit 1:1, не используем бренд/логотип, не копируем
  каталог/медиа Speediance, не встраиваем `speediance-mcp` (Python/OAuth/пароли) в APK/web.
- Не дублируем биомеханику: у неё своя роль (интерактивный 3D/силы/ROM/CV), у медиа — короткая
  демонстрация «как выглядит движение».

## Проверки

```bash
node scripts/build-exercise-media-data.mjs --check     # SHA256SUMS + TS-данные синхронны manifest.json
node scripts/sync-exercise-media.mjs --from-repo   # public/exercise-media из bundle=true
node scripts/sync-exercise-media.mjs --check       # манифест/ассеты/сигнатуры/motion-аспект/TS
npm run type-check
npx vitest run src/data/__tests__/exercise-media-manifest.test.ts \
  src/ui/screens/strength-sport/__tests__/ss-exercise-media-ui-2026-12-26.test.tsx
npm run verify:apk-design
node e2e/ta-planner-smoke.mjs                      # проверяет видео/постеры/подписи в библиотеке
npm run build
npx prettier --check <изменённые файлы>
git diff --check
```

- Ручной/визуальный QA: fallback при отсутствии медиа (SVG), отсутствие watermark, размер APK/`dist`
  до/после зафиксирован в отчёте, вес `public/exercise-media` в бюджете core/WebP.
- Ревью-чеклист: [ ] у каждого файла источник/лицензия/атрибуция/sha256; [ ] нет watermark/бренда и
  внешних URL; [ ] motion не назван съёмкой/эталоном (подпись + `aria-label`, RU/EN), дисклеймер виден;
  [ ] `public/` сгенерирован скриптом; [ ] вес в лимите; [ ] fallback/lazy/reduced-motion проверены.
