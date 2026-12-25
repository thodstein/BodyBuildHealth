---
name: Biomechanics Video Content (эталонные видео и медиа-демонстрации техники)
description: 'Правила работы с видео и 3D-анимациями техники для BodyBuildHealth: источники и атрибуция (namnq CC0-1.0 AI-синтетика, Brick 3D-анимации 720×720 без watermark, MoveKit 3D preview с watermark, LibreFit AI-изображения «without restriction / as is», free-exercise-db Unlicense), решение пользователя «личное приложение — лицензия не обязательна», водяные знаки MoveKit сохраняются, вес и бюджет APK/PWA/офлайн, хранение public/ только через скрипт и asset-sync, валидация и запрет выдавать видео/анимацию за эталон. Используй при добавлении/обновлении видео- и медиа-демонстраций упражнений, маппинге медиа к каталогу и проверке лицензий/веса.'
---

# Эталонные видео и медиа-демонстрации техники

Навык — про **контент-медиа для техники** (короткие демонстрации движения в каталоге/плане
тренировок), а не про интерактивный 3D-разбор (`biomechanics-motion-sim`/`body-map`) и не про
CV-анализ пользовательского видео (`biomechanics-cv-video`). Статус на 26.12.2026 (волна Brick):
медиа-слой каталога ТА/стронга закрыт — **у всех 121 упражнений есть MP4 + постер**:
28 `namnq` (CC0-1.0 AI-синтетические демо, отревьюено автором, без watermark) + 78 `brick`
(3D-анимации Brick, 50 уникальных клипов 720×720, без watermark) + 15 `movekit` (3D-анимации MoveKit,
8 уникальных клипов 480p с водяным знаком MoveKit.com — только олимпийские движения, которых нет в
Brick). 2-кадровые `motion`-заглушки LibreFit и `gymvisual` 180×180 полностью заменены
(см. `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`,
`docs/TA-MEDIA-BRICK-WAVE-2026-12-26.md`).

## Когда применять

- «Добавь видео/фото/2 кадра для упражнений», «эталонная демонстрация техники», «медиа в каталог».
- Правки/ревью `scripts/sync-exercise-media.mjs`, `scripts/build-exercise-media-data.mjs`,
  `assets-src/exercise-media/`, манифестов `exercise-media-*`, `ExerciseMedia.tsx` и карточек
  `ExerciseLabTechnique`/`ExerciseLabCatalog`/`bb-step-plan`/`bb-hub-exercise-tab`.
- Проверка лицензий/атрибуции (с учётом решения о личном использовании), веса APK/`dist`/precache и качества.

## Источники: что берём и на каких условиях

| Источник                                                                                         | Что                                                                                                                                                           | Статус/лицензия                                                                                                                                                                                   | Правила                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `namnq/workout-free-videos` v2.2.0                                                               | 143 MP4 1280×720 H.264 faststart, 3–12.7 с, без звука; `exercises.json`, `SHA256SUMS`                                                                         | **CC0-1.0**, без watermark; **AI-синтетика** («Synthetic (AI-generated) media»), вручную отревьюена автором                                                                                       | Приоритет №1 (28 упражнений, 27 файлов); не называть «реальной съёмкой» — в подписи attribution содержит «AI-generated demo»; спорные cues не копировать                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `Brick` — brickgym.app (`/en/exercises/<slug>/` → `/media/ex/<name>.mp4`)                        | 3D-анимации 720×720, 30 fps, H.264 yuv420p, без звука, 0.9–7.5 с, 29–173 КБ; тёмный фон, подсветка мышц, без watermark; каталог 807 страниц, ~50 клипов с MP4 | Лицензия на сайте не указана; **решение пользователя 26.12.2026: личное приложение, лицензия не обязательна; атрибуция «Brick — brickgym.app (3D exercise animation; no watermark)» сохраняется** | **Основной источник (78 упражнений ← 50 файлов)**: олимпийские базы, стронгмен-снаряды и функциональные движения — `atlas_stones`, `log_lift`, `yoke_walk`, `sandbag_load`, `tire_flip`, `rope_climb`, `sled_drag_harness`, `sled_push`, `trap_bar_deadlift`, `farmers_walk`, `dumbbell_suitcase_carry`, `barbell_squat`, `barbell_front_squat`, `barbell_deadlift`, `barbell_snatch`, `snatch_pull`, `clean_pull`, `clean_deadlift`, `hang_snatch`, `snatch_balance`, `power_snatch`, `push_press`, `barbell_pin_press`, `barbell_pause_squat`, `plank`, `hanging_leg_raise`, `scapular_pull_up`, `bear_crawl` и др. Постер — кадр 35% длительности (≤1.2 с), 480×480 WebP q75; remux `-an -c copy -movflags +faststart -map_metadata -1` |
| `MoveKit` previews (`previews.movekit.com`, dataset `movekit/exercise-database`, 711 упражнений) | 480p 3D-анимации (866/854/864×480, 30 fps, 2–10 с), водяной знак `MoveKit.com` (плавающий) + логотип в углу                                                   | Метаданные датасета CC-BY-4.0; preview — 3D-анимация MoveKit. **Решение пользователя 26.12.2026: личное приложение, лицензия не обязательна; watermark не удаляем, атрибуцию сохраняем**          | Остался только для олимпийских движений, которых нет в Brick (15 упражнений ← 8 slug): `barbell-clean-and-jerk`, `hang-clean`, `power-clean`, `barbell-muscle-snatch`, `push-jerk`, `split-jerk`, `overhead-hold-with-load`, `machine-front-military-press` (`clean_and_jerk`, `hang_clean`, `power_clean`, `muscle_clean`, `pause_clean`, `muscle_snatch`, `push_jerk`, `split_jerk`, `jerk_recovery`, `pause_jerk`, `jerk_dip`, `block_clean`, `low_block_clean`, `overhead_carry`, `viking_press`). Скачивание — chunked HTTP Range (per-connection throttle)                                                                                                                                                                           |
| `© Gym visual` (gymvisual.com; зеркала `hasaneyldrm`, `HayeMonie`)                               | 3D-анимации 180×180, 10 fps, 3 с                                                                                                                              | **© Gym visual**, перераспространение по их Terms; решение пользователя 26.12.2026: личное приложение, лицензия не обязательна                                                                    | **Выведен из бандла** (волна Brick заменила 4 клипа: `overhead_squat_v2`, `pin_press`, `rope_climb`, `tire_flip` → Brick 720×720). Если возвращать — только с атрибуцией                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `LibreFitOrg/LibreFit` @ `d89aecaa953344da56f3dc5bc04a97770b307054`                              | 2 кадра «старт/финиш» WebP на упражнение                                                                                                                      | README: изображения AI-generated, «provided without restriction / as is»; код GPL-3.0-or-later, бренд не используем                                                                               | **Выведен из бандла**: 28 motion-заглушек и кадры `librefit/` удалены (все 28 закрыты Brick 720×720 с честными `variant`-пояснениями). `scripts/render-exercise-videos.mjs` оставлен как legacy-инструмент, kind `motion` в манифесте/схеме больше не поддерживается                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `yuhonas/free-exercise-db`                                                                       | JSON/инструкции (первоисточник LibreFit)                                                                                                                      | The Unlicense (данные); фото не берём                                                                                                                                                             | Только метаданные/EN-инструкции                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

- **Отклонено/недоступно (26.12.2026):** Wikimedia Commons (Your Move — deletion request; Evd-pesas 320×240
  2009 — низкое качество); wger (CDN ~0.5 КБ/с); YouTube (SSL handshake timeout); Pexels/Pixabay (не
  по-упражненно); GymVisual 7 110 страниц (только PNG-превью, анимации платно); WorkoutMotions (CDN без
  нужных slug/качества); реальные клипы стронгмена с Rutube/Dailymotion (шумный поиск, телевизионные
  логотипы/титры, 403 на HLS Dailymotion) — для `keg_*`, `conan_wheel`, `circus_db_*`, `car_deadlift_*`,
  `truck_pull` взяты ближайшие Brick-базы (`sandbag_load`, `dumbbell_suitcase_carry`, `dumbbell_clean`,
  `dumbbell_one_arm_shoulder_press`, `trap_bar_deadlift`, `sled_drag_harness`) с `variant: true`.
- **Watermark:** `namnq` — без watermark (AI-синтетика); `brick` — без watermark, атрибуция Brick в
  подписи; `movekit` — watermark MoveKit.com сохраняется (не вырезаем, подпись/атрибуция обязательны).
- Наши инструкции (`technique`, `comments`) — первичны; медицинские цифры/дозировки не переносить.

## Лицензии и атрибуция в манифесте

- `manifest.json` v2, `assets`: `bytes`, `sha256`, `kind` (`namnq|brick|movekit|poster`), `bundle=true`,
  `sourceRef`/`sourceFile`, `sourceUrl` (только JSON), `license`, `attribution`, `width`/`height`,
  `durationSec`. `exercises`: `kind`, `ref`, `video`, `poster`, `variant?`, `note?`, `noteEn?`.
- TS-данные и `SHA256SUMS` генерируются `scripts/build-exercise-media-data.mjs` из `manifest.json`
  (`--check` сверяет, `--refresh` пересчитывает bytes/sha256/width/height/durationSec по файлам через ffprobe);
  внешних URL в UI-данных нет.
- Решение пользователя 26.12.2026: приложение личное — лицензия не обязательна; поэтому Brick (без
  watermark; сайт не публикует лицензию — честный статус «personal use») и MoveKit (watermark сохранён)
  включены с атрибуцией в манифесте и подписи. Спорные medical-факты/дозировки из внешних источников всё
  равно не переносим.

## Хранилище, вес и офлайн

- **Источник правды:** `assets-src/exercise-media/`: `namnq/*.mp4` (27), `brick/<name>.mp4|.webp`
  (50+50), `movekit/<slug>.mp4|.webp` (8+8), `posters/<id>.webp` (28 — namnq), `manifest.json`,
  `SHA256SUMS`. TS: `src/data/exercise-media-manifest.ts` (171 ассет, без URL), `exercise-media-map.ts`
  (121 упражнение; 59 variant-пояснений RU+EN), `exercise-media-bundle.ts` (171 bundle-файл: 85 уникальных
  видео + 86 постеров).
- **`public/exercise-media/...` руками не править** — генерируется `scripts/sync-exercise-media.mjs`
  (`--from-repo` | `--check` | `--pull-upstream`; копирует только `bundle=true`, чистит устаревшее, не
  следует симлинкам; проверяет sha256/bytes, сигнатуры MP4 `ftyp` / WebP `RIFF/WEBP`, отсутствие
  сирот/дублей SHA, 0 URL в TS и синхронность TS через `build-exercise-media-data.mjs --check`).
  `--pull-upstream` качает только `namnq`; `brick`/`movekit` и постеры — перекачать/пересобрать вручную по
  `sourceUrl` (brick: `ffmpeg -ss <0.35*dur> -i … -frames:v 1 -vf scale=480:480 -c:v libwebp -quality 75`) и
  `build-exercise-media-data.mjs --refresh`.
- **Бюджет (26.12.2026, волна Brick):** `public/exercise-media` = 171 файл, **18.97 MiB** (было 191 файл /
  22.20 MiB; −3.23 MiB); `assets-src/exercise-media` = 171 файл, 18.97 MiB. Brick ≈ 4.56 MiB (50 клипов +
  50 постеров), MoveKit ≈ 1.24 MiB (8+8), namnq 12.80 MiB + постеры 0.37 MiB. Проверять `npm run build`
  (ассеты в `dist/exercise-media`) и вес APK; «всё в APK» — решение пользователя.

## Валидация контента

- **Мануальный review:** соответствие упражнению/фазе (контакт-листы 5 кадров на клип), отсутствие явных
  артефактов, watermark/логотипы учтены в подписи. `variant: true` (59 упражнений: brick 45, movekit 9,
  namnq 5; note/noteEn) — базовая/вариантная демонстрация, а не точная копия (например, `keg_load` →
  `sandbag_load`, `car_deadlift_*` → `trap_bar_deadlift`, `truck_pull` → `sled_drag_harness`,
  `conan_wheel` → `dumbbell_suitcase_carry`).
- **Технически:** sha256/bytes совпадают; map не ссылается на отсутствующие/сиротские файлы; каждый
  `video` — `.mp4` (`ftyp`, durationSec 0.5–15 с), `poster` — `.webp` (`RIFF/WEBP`); brick 720×720, постер
  480×480; movekit 800–900×480; «3D-анимация упражнения» не выдаётся за съёмку; namnq помечен как
  AI-синтетика в attribution.
- **UI-правила:** одно видео на упражнение (`kind`: `namnq | brick | movekit`) + постер; `<video muted loop
playsInline controls preload="metadata" poster key={exerciseId}>` монтируется лениво (IntersectionObserver,
  `rootMargin` 120px), `autoPlay` отключается при `prefers-reduced-motion`; постеры — `posters/<id>.webp`
  (namnq), `brick/<name>.webp`, `movekit/<slug>.webp`; аспект из `width/height` (без CLS); ошибка → fallback,
  привязанный к id упражнения; `aria-label`: «Видео-демонстрация» (namnq) / «3D-анимация упражнения»
  (brick/movekit); тап-цели ≥44px; 0 overflow/console; 32 биомеханика-упражнения ведут в 3D-разбор
  (`biomechanics_lab`). Не создавать отдельный «видео-хаб», не трогать `VideoLabHub`/`UnifiedIntelligenceHub`.
- Подпись: `Видео-демонстрация` (namnq) / `3D-анимация упражнения` (brick/movekit) + `attribution` из
  манифеста + `не эталон техники`; variant → `базовая демонстрация: <note|noteEn>`.

## Чего не делаем

- Не удаляем watermark MoveKit; не заявляем CC-лицензию там, где её нет (в манифесте — честный статус
  «personal use»); namnq не называем «реальной съёмкой» (AI-синтетика); для Brick не заявляем лицензию,
  которой нет на сайте.
- Не выдаём 2-кадровые анимации/AI-видео за съёмку/эталон и не возвращаем motion-заглушки без причины; не
  генерируем AI-видео техники; не покупаем платные пакеты без запроса пользователя.
- Не копируем спорные cues/инструкции, медицинские цифры/дозировки; не переносим Kotlin/Compose/Room-код
  и UI LibreFit 1:1, не используем бренд/логотип, не встраиваем `speediance-mcp`.
- Не дублируем биомеханику: у неё интерактивный 3D/силы/ROM/CV, у медиа — короткая демонстрация движения.

## Проверки

```bash
node scripts/build-exercise-media-data.mjs --check     # SHA256SUMS + TS синхронны manifest.json
node scripts/sync-exercise-media.mjs --from-repo       # public/exercise-media из bundle=true
node scripts/sync-exercise-media.mjs --check           # манифест/ассеты/сигнатуры/TS
npm run type-check
npx vitest run src/data/__tests__/exercise-media-manifest.test.ts \
  src/ui/screens/strength-sport/__tests__/ss-exercise-media-ui-2026-12-26.test.tsx
npm run verify:apk-design
node e2e/ta-planner-smoke.mjs                          # brick/namnq/movekit/variant в библиотеке
npm run build
npx prettier --check <изменённые файлы>
git diff --check
```

- Ручной/визуальный QA: fallback, lazy IO, reduced-motion, watermark MoveKit, вес `public/exercise-media`.
- Ревью-чеклист: [ ] у каждого файла источник/статус/атрибуция/sha256; [ ] нет внешних URL в UI-данных;
  [ ] brick-клипы без watermark 720×720; [ ] movekit только там, где нет Brick, watermark сохранён;
  [ ] namnq указан как AI-синтетика; [ ] variant-пояснения RU+EN честно называют базу; [ ] `public/`
  сгенерирован скриптом; [ ] вес в лимите; [ ] тесты/e2e зелёные.
