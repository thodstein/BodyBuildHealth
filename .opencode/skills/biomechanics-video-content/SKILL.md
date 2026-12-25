---
name: Biomechanics Video Content (эталонные видео и медиа-демонстрации техники)
description: 'Правила работы с видео и 3D-анимациями техники для BodyBuildHealth: источники и атрибуция (namnq CC0-1.0 AI-синтетика, MoveKit 3D preview с watermark, © Gym visual 180×180, LibreFit AI-изображения «without restriction / as is», free-exercise-db Unlicense), решение пользователя «личное приложение — лицензия не обязательна», водяные знаки MoveKit сохраняются, вес и бюджет APK/PWA/офлайн, хранение public/ только через скрипт и asset-sync, валидация и запрет выдавать motion-анимацию за съёмку/эталон. Используй при добавлении/обновлении видео- и медиа-демонстраций упражнений, маппинге медиа к каталогу и проверке лицензий/веса.'
---

# Эталонные видео и медиа-демонстрации техники

Навык — про **контент-медиа для техники** (короткие демонстрации движения в каталоге/плане
тренировок), а не про интерактивный 3D-разбор (`biomechanics-motion-sim`/`body-map`) и не про
CV-анализ пользовательского видео (`biomechanics-cv-video`). Статус на 26.12.2026 (вечер):
медиа-слой каталога ТА/стронга закрыт — **у всех 121 упражнений есть MP4 + постер**:
28 `namnq` (CC0-1.0 AI-синтетические демо, отревьюено автором, без watermark) + 61 `movekit`
(3D-анимации MoveKit, 42 уникальных клипа 480p с водяным знаком MoveKit.com) + 4 `gymvisual`
(3D-анимации © Gym visual 180×180) + 28 `motion` (локальная видео-анимация по 2 кадрам LibreFit,
не съёмка выполнения; см. `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`).

## Когда применять

- «Добавь видео/фото/2 кадра для упражнений», «эталонная демонстрация техники», «медиа в каталог».
- Правки/ревью `scripts/sync-exercise-media.mjs`, `scripts/render-exercise-videos.mjs`,
  `scripts/build-exercise-media-data.mjs`, `assets-src/exercise-media/`, манифестов `exercise-media-*`,
  `ExerciseMedia.tsx` и карточек `ExerciseLabTechnique`/`ExerciseLabCatalog`/`bb-step-plan`/`bb-hub-exercise-tab`.
- Проверка лицензий/атрибуции (с учётом решения о личном использовании), веса APK/`dist`/precache и качества.

## Источники: что берём и на каких условиях

| Источник                                                                                                                         | Что                                                                                                                                                                                   | Статус/лицензия                                                                                                                                                                          | Правила                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `namnq/workout-free-videos` v2.2.0                                                                                               | 143 MP4 1280×720 H.264 faststart, 3–12.7 с, без звука; `exercises.json`, `SHA256SUMS`                                                                                                 | **CC0-1.0**, без watermark; **AI-синтетика** («Synthetic (AI-generated) media»), вручную отревьюена автором                                                                              | Приоритет №1 (28 упражнений, 27 файлов); не называть «реальной съёмкой» — в подписи attribution содержит «AI-generated demo»; спорные cues не копировать                                                                                                                                                                                                                                                                                                                                                                                             |
| `MoveKit` previews (`previews.movekit.com`, dataset `movekit/exercise-database`, 711 упражнений)                                 | 480p 3D-анимации (866/854/864×480, 30 fps, 2–10 с), водяной знак `MoveKit.com` (плавающий) + логотип в углу                                                                           | Метаданные датасета CC-BY-4.0; preview — 3D-анимация MoveKit. **Решение пользователя 26.12.2026: личное приложение, лицензия не обязательна; watermark не удаляем, атрибуцию сохраняем** | Основной источник олимпийских движений/вариаций (61 упражнение ← 42 slug): `barbell-clean-and-jerk`, `barbell-snatch`, `hang-clean`, `hang-snatch`, `power-clean`, `push-jerk`, `split-jerk`, `snatch-pull`, `deficit-deadlift`, `front-squat`, `barbell-squat`, `barbell-romanian-deadlift`, `sumo-deadlift`, `seated-barbell-military-press`, `cable-seated-single-arm-row`, `plate-pinch` и др. Скачивание — chunked HTTP Range (per-connection throttle); после скачивания `remux -c copy -movflags +faststart`, постер — кадр 1.0 с (480w WebP) |
| `© Gym visual` (gymvisual.com; зеркала `hasaneyldrm/exercises-dataset` — метаданные, `HayeMonie/exercises-assets` — MP4 180×180) | 3D-анимации 180×180, 10 fps, 3 с (`videos/NNNN-xxxx.mp4`)                                                                                                                             | **© Gym visual**, перераспространение по их Terms; **решение пользователя 26.12.2026: личное приложение, лицензия не обязательна, атрибуция сохранена**                                  | Точечно там, где нет MoveKit: `overhead_squat_v2` (0069), `pin_press` (1751), `rope_climb` (0680), `tire_flip` (2459). Постер — кадр 0.6 с (360×360 WebP). В подписи указывать зеркало `HayeMonie/exercises-assets`                                                                                                                                                                                                                                                                                                                                  |
| `LibreFitOrg/LibreFit` @ `d89aecaa953344da56f3dc5bc04a97770b307054`                                                              | 2 кадра «старт/финиш» WebP на упражнение                                                                                                                                              | README: изображения AI-generated, «provided without restriction / as is»; код GPL-3.0-or-later, бренд не используем                                                                      | Только для `motion` (28 упражнений без MoveKit/Gym visual): стронгмен-снаряды, `block_*`/`low_block_clean`, `clean_pull`/`pause_pull`, `jerk_dip`, `snatch_balance`, `band_pull_apart_overhead`                                                                                                                                                                                                                                                                                                                                                      |
| **`motion/`** (собственная видео-анимация)                                                                                       | `scripts/render-exercise-videos.mjs` (ffmpeg+ffprobe): 2 кадра → 3.3 с цикл (зум 1.00→1.04 + два слайд-перехода), 720×476, 30 fps, CRF 26, faststart, без звука, метка версии рендера | Производное от LibreFit; подпись «видео-анимация, не съёмка выполнения»                                                                                                                  | Не выдавать за съёмку/эталон; подпись обязательна в UI (включая `aria-label`) и манифесте                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `yuhonas/free-exercise-db`                                                                                                       | JSON/инструкции (первоисточник LibreFit)                                                                                                                                              | The Unlicense (данные); фото не берём                                                                                                                                                    | Только метаданные/EN-инструкции                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

- **Отклонено/недоступно (26.12.2026):** Wikimedia Commons `Barbell back squat…` (Your Move) — deletion
  request; FitnessScape — впечатанные плашки; Evd-pesas (2009, 320×240, исп. подписи) — низкое качество;
  `wger` (CDN ~0.5 КБ/с, нет ТА/стронга); YouTube (SSL handshake timeout); `exercisedb-pro`,
  Workout-Motions, полный MoveKit (платно); `webbrain-one/gym-exercises` (нет имён, proprietary);
  `Mayank022` (лицензия не указана); Internet Archive (телешоу); Pexels (не по-упражненно);
  `labatt/speediance-mcp` (в APK/web не встраивать).
- **Watermark:** `namnq` — без watermark (AI-синтетика); `movekit` — watermark MoveKit.com сохраняется
  (не вырезаем, подпись/атрибуция обязательны); `gymvisual` — без watermark, © Gym visual в подписи.
- Наши инструкции (`technique`, `comments`) — первичны; медицинские цифры/дозировки не переносить.

## Лицензии и атрибуция в манифесте

- `manifest.json` v2, `assets`: `bytes`, `sha256`, `kind` (`namnq|movekit|gymvisual|motion|librefit|poster`),
  `bundle`, `sourceRef`/`sourceFile`, `sourceUrl` (только JSON), `license`, `attribution`, `width`/`height`,
  `durationSec`, `frames`/`posterFor`. `exercises`: `kind`, `ref`, `video`, `poster`, `frames?`, `variant?`,
  `note?`, `noteEn?`.
- TS-данные и `SHA256SUMS` генерируются `scripts/build-exercise-media-data.mjs` из `manifest.json`
  (`--check` сверяет, `--refresh` пересчитывает bytes/sha256/width/height/durationSec по файлам через ffprobe);
  внешних URL в UI-данных нет.
- Решение пользователя 26.12.2026: приложение личное — лицензия не обязательна; поэтому MoveKit
  (watermark сохранён) и © Gym visual (180×180) включены с атрибуцией в манифесте и подписи. Спорные
  medical-факты/дозировки из внешних источников всё равно не переносим.

## Хранилище, вес и офлайн

- **Источник правды:** `assets-src/exercise-media/`: `namnq/*.mp4` (27), `movekit/<slug>.mp4|.webp`
  (42+42), `gymvisual/<gvId>.mp4|.webp` (4+4), `motion/<id>.mp4` (28), `posters/<id>.webp` (28 — namnq),
  `librefit/<Ref>/0.webp,1.webp` (16+16; `1.webp` вне бандла), `manifest.json`, `SHA256SUMS`.
  TS: `src/data/exercise-media-manifest.ts` (207 ассетов, без URL), `exercise-media-map.ts` (121 упражнение),
  `exercise-media-bundle.ts` (191 bundle-файл: 101 уникальное видео + 90 постеров).
- **`public/exercise-media/...` руками не править** — генерируется `scripts/sync-exercise-media.mjs`
  (`--from-repo` | `--check` | `--pull-upstream`; копирует только `bundle=true`, чистит устаревшее, не
  следует симлинкам; проверяет sha256/bytes, сигнатуры MP4 `ftyp` / WebP `RIFF/WEBP`, motion-аспект и
  длительность 3.3 с ± 0.15, отсутствие сирот/дублей SHA, 0 URL в TS и синхронность TS через
  `build-exercise-media-data.mjs --check`). `--pull-upstream` качает только `namnq`/`librefit`;
  `movekit`/`gymvisual` — перекачать вручную по `sourceUrl` и `build-exercise-media-data.mjs --refresh`;
  `motion` — `render-exercise-videos.mjs` + `--refresh`.
- **Бюджет (26.12.2026):** `public/exercise-media` = 191 файл, **22.20 MiB** (было 212 файлов / 20.54 MiB;
  +1.66 MiB); `assets-src/exercise-media` = 207 файлов, 22.37 MiB. MoveKit ≈ 6.9 MiB (42 клипа),
  gymvisual ≈ 0.1 MiB, motion 28 ≈ 1.9 MiB, namnq 12.8 MiB, постеры/кадры ≈ 1.5 MiB.
  Проверять `npm run build` (ассеты в `dist/exercise-media`) и вес APK; «всё в APK» — решение пользователя.

## Валидация контента

- **Мануальный review:** соответствие упражнению/фазе, отсутствие явных артефактов, watermark/логотипы
  учтены в подписи. `variant: true` (57 упражнений; note/noteEn) — базовая/вариантная демонстрация, а не
  точная копия.
- **Технически:** sha256/bytes совпадают; map не ссылается на отсутствующие/сиротские файлы; каждый
  `video` — `.mp4` (`ftyp`, durationSec), `poster` — `.webp` (`RIFF/WEBP`); motion-аспект совпадает с
  кадром LibreFit (720×476, 3.3 с), motion не выдаётся за съёмку; movekit/gymvisual не выдаются за
  съёмку (подпись «3D-анимация упражнения»); namnq помечен как AI-синтетика в attribution.
- **UI-правила:** одно видео на упражнение (`kind`: namnq | movekit | gymvisual | motion) + постер;
  `<video muted loop playsInline controls preload="metadata" poster key={exerciseId}>` монтируется лениво
  (IntersectionObserver, `rootMargin` 120px), `autoPlay` отключается при `prefers-reduced-motion`;
  постеры — `posters/<id>.webp` (namnq), `movekit/<slug>.webp`, `gymvisual/<gvId>.webp`,
  `librefit/<Ref>/0.webp` (motion); аспект из `width/height` (без CLS); ошибка → fallback, привязанный к
  id упражнения; `aria-label`: «Видео-демонстрация» (namnq), «3D-анимация упражнения» (movekit/gymvisual),
  «Видео-анимация (не съёмка выполнения)» (motion); тап-цели ≥44px; 0 overflow/console; 32
  биомеханика-упражнения ведут в 3D-разбор (`biomechanics_lab`). Не создавать отдельный «видео-хаб», не
  трогать `VideoLabHub`/`UnifiedIntelligenceHub`.
- Подпись: `Видео-демонстрация` (namnq) / `3D-анимация упражнения` (movekit/gymvisual) / `Видео-анимация
по 2 кадрам (старт → финиш), не съёмка выполнения` (motion) + `attribution` из манифеста +
  `не эталон техники`; variant → `базовая демонстрация: <note|noteEn>`.

## Чего не делаем

- Не удаляем watermark MoveKit и не скрываем источник Gym visual; не заявляем CC-лицензию там, где её
  нет (в манифесте — честный статус «personal use»); namnq не называем «реальной съёмкой» (AI-синтетика).
- Не выдаём `motion` (2 кадра LibreFit) за съёмку/эталон; не генерируем AI-видео техники; не покупаем
  платные пакеты без запроса пользователя.
- Не копируем спорные cues/инструкции, медицинские цифры/дозировки; не переносим Kotlin/Compose/Room-код
  и UI LibreFit 1:1, не используем бренд/логотип, не встраиваем `speediance-mcp`.
- Не дублируем биомеханику: у неё интерактивный 3D/силы/ROM/CV, у медиа — короткая демонстрация движения.

## Проверки

```bash
node scripts/build-exercise-media-data.mjs --check     # SHA256SUMS + TS синхронны manifest.json
node scripts/sync-exercise-media.mjs --from-repo       # public/exercise-media из bundle=true
node scripts/sync-exercise-media.mjs --check           # манифест/ассеты/сигнатуры/motion-аспект/TS
npm run type-check
npx vitest run src/data/__tests__/exercise-media-manifest.test.ts \
  src/ui/screens/strength-sport/__tests__/ss-exercise-media-ui-2026-12-26.test.tsx
npm run verify:apk-design
node e2e/ta-planner-smoke.mjs                          # видео/постеры/подписи всех 4 kind в библиотеке
npm run build
npx prettier --check <изменённые файлы>
git diff --check
```

- Ручной/визуальный QA: fallback, lazy IO, reduced-motion, watermark MoveKit, вес `public/exercise-media`.
- Ревью-чеклист: [ ] у каждого файла источник/статус/атрибуция/sha256; [ ] нет внешних URL в UI-данных;
  [ ] motion не назван съёмкой (подпись + `aria-label`, RU/EN); [ ] namnq указан как AI-синтетика;
  [ ] movekit/gymvisual подписаны как 3D-анимация с атрибуцией; [ ] `public/` сгенерирован скриптом;
  [ ] вес в лимите; [ ] тесты/e2e зелёные.
