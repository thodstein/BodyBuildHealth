# ARM-каталог упражнений: фото, видео, описания и гид (27.12.2026)

> Репозиторий `D:\BodyBuildHealth`. Продолжение волны ARM-планировщика (см.
> `docs/ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` §8–§9, `docs/ARM-PLANNER-TOP-TIER-2026-12-25.md` §9).
> Задача: фото, видео и описания к КАЖДОМУ ARM-упражнению + каталог по образцу ТА/ББ; видео —
> качественные и технически правильные; описания к видео и упражнениям — полные, как в ББ-каталоге.

## 1. Главное решение: нет «вариантных» чужих роликов

Первичный маппинг 147 упражнений на «ближайшие» лицензированные демо был отклонён пользователем
(техническая неправильность): например, пронация показывалась бы молотками, а хват — тягой. Итог:

- **20 упражнений — `licensed`**: точное лицензированное демо из основного каталога
  (`public/exercise-catalog-media`, namnq CC0 9 / TalkToFit MIT 11), где движение и снаряд реально
  совпадают (сгибания/разгибания кисти, молотки, preacher/концентрация, обратные сгибания, внешняя
  ротация, Pallof, вис на полотенце, goblet/становые якоря и др.). Атрибуция/лицензия — из манифеста
  каталога (`assets-src/exercise-catalog-media/manifest.json`), 40 постеров WebP (378 КБ).
- **147 упражнений — `tech_animation`**: собственная локальная техническая анимация-схема для каждого
  упражнения (640×640, 24 fps, 72 кадра / 3.0 с, H.264 libx264 yuv420p CRF 23, faststart, без звука):
  `public/exercise-arm-media/tech/<id>.mp4` + 2 WebP-кадра `<id>-0.webp`/`<id>-1.webp` (WebP q78).
  Всего 147 mp4 (avg 77 КБ, min 46 / max 111 КБ) + 294 WebP = 441 файл, 17.26 МБ; с постерами
  licensed — 17.63 МБ. Видео переиспользуют каталог `exercise-catalog-media` без дублирования.
- Карта: `assets-src/exercise-arm-media/manifest.json` → `src/data/exercise-arm-media.ts`
  (`ARM_EXERCISE_MEDIA_MAP`, `ARM_EXERCISE_MEDIA_SOURCES`, `armExerciseMediaFor`, счётчики 20/147).
  В TS нет внешних URL; `variant:false, exact:true` у всех; `variant`-маппинг удалён.

## 2. Техническая правильность и качество анимаций

- Движок: `scripts/lib/arm-animation-draw.mjs` (процедурный motion-graphics на `@napi-rs/canvas`,
  детерминированный, без random/времени), рендер: `scripts/render-arm-exercise-videos.mjs`
  (`--only`, `--force`, `--frames`, `--list`, `--verify`, `--ffmpeg`, `--concurrency`).
- 17+ семейств кинематики с учётом `substitutionGroup`/`equipment`/`id` (см. `describeExercise`):
  `cup` (сгибание кисти, ремень/блок/резина/штанга/гантель/машина/стол/kingsmove), `wristExt`
  (разгибание, kingsmove-назад), `wristDev` (локтевое/лучевое отклонение), `roll` (ролик), `rising`
  (подъём пальцами/кистью, containment), `rotation` (пронация/супинация/pron-sup/hook drag/кувалда/
  блочная ручка/индийские булавы/рычаг), `curl` (молотки/обратные/бицепс/скамья Скотта/пауком/
  Зоттман), `sidePress` (стол+подушка: давление вбок, press-цепь/замок, лэндмайн, тренажёр, ремень),
  `backDrag` (стол: тяга к бедру/назад, ремень на запястье, нижний блок, лэндмайн, гиря,
  chest-supported row на скамье), `shoulder` (IR/ER: локоть 90° у корпуса / лёжа на боку с гантелью,
  блок/резина), `core` (Pallof/антиротация с сопротивлением без вращения корпуса; вис и подъём
  коленей), `gripSupport` (DOH-хваты: Rolling Thunder/толстые ручки/аполлон/толстый гриф/Fat Gripz/
  фермерская ходьба/Inch/гиря/вертикальная труба/вис на полотенце/подтягивания на полотенце),
  `gripPinch` (щипок: блины/блоки/хаб/конус/Saxon bar — большой палец против 4 пальцев), `gripCrush`
  (эспандер CoC — сжатие до закрытия, Silver Bullet — удержание), `thumb` (оппозиция с резиной/щипок
  большим пальцем блока), `legs` (сплит-присед с гантелями: передняя/задняя нога, опускание,
  угол колена), `bench_db` (тяга гантели лёжа на скамье супинацией).
- HUD каждой анимации: RU-название + EN-имя, kicker семейства, бейдж живого угла (значения — из
  кинематической кривой, это иллюстрация, не норматив), фазы «Исходное → Движение → Фиксация»,
  стрелка направления, дуга угла сустава, подписи мышц/снарядов/хвата, cue из `technique`, внизу —
  «Техническая анимация · схема движения, не видео-съёмка и не норматив».
- Валидация: `node scripts/build-exercise-arm-media.mjs --check` →
  `CHECK OK: ARM=167, licensed=20, tech=147, sources=20` (покрытие, файлы/размеры, атрибуция/лицензия,
  заметки, отсутствие внешних URL, синхрон TS с manifest).

## 3. Полные описания (упражнения + видео), как в ББ-каталоге

- `src/engines/arm/arm-exercise-guide.ts` (166.6 КБ, ~2253 строки): `armExerciseGuide(id, locale)`,
  `armExerciseGuideIds()`; для ВСЕХ 167 упражнений в RU и EN:
  - `summary` (3 предложения: что/зачем/ключевой вектор), `targetMuscles[]`, `equipmentLabel`,
    `difficultyLabel`, `movementLabel`;
  - `setup`, `executionSteps[]` (5 шагов), `breathing`, `tempo`, `rest`;
  - `cues[]` (5), `mistakes[]` (3–4), `safety[]` (3–4: без боли/онемения; острая/стойкая боль — стоп и
    к врачу; без выдуманных норм/доз/диагнозов; для <18 — под наблюдением), `alternatives[]` (5),
    `progression`, `regression`, `evidence`, `sources[]` (PMID/DOI из why-слоя сохранены);
  - **видео-описание**: `video.kind` (`licensed`/`tech_animation`), `title`, `description`, `chapters`
    (4 фазы), `whatToWatch` (3), `disclaimer` — отдельно для каждого упражнения, честно про анимацию-
    схему vs лицензированное демо.
  - 25 групповых технических схем + точечные overrides; санитайз raw-токенов; 20 licensed / 147 tech
    совпадает с `exercise-arm-media.ts`.
- UI `arm-exercise-library-v2.tsx`: в шите детали рядом с `ArmExerciseMedia` — блок
  `guide-video-description` (kind-бейдж, описание видео, главы, на что смотреть, дисклеймер) и блок
  `ex-guide` (summary, бейджи, целевые мышцы, шаги, дыхание/темп/отдых, подсказки, ошибки,
  безопасность, альтернативы, прогрессия/регрессия, источники/доказательность); реактивно RU/EN,
  существующие блоки/aria/`data-arm` сохранены.
- EN-данные каталога: `src/engines/arm/arm-exercises-en.ts` (167×4 EN-поля), EN-вывод
  `armExerciseWhy/Instruction/Quality(id, locale)`; `src/data/arm-programs-en.ts` (64 готовые
  программы + 47 записей библиотеки + 59 упражнений программ + `ARM_MUSCLE_EN`/`ARM_TAG_EN`),
  `arm-program-library.ts` (`titleEn/descriptionEn/tagsEn`), EN-локализация `arm-program-library-v2.tsx`,
  `ArmProgramLibraryPicker.tsx`, `ArmProgramLibraryScreen.tsx`, баннера `libraryMeta` в
  `arm-planner-v2.tsx`.
- EN-локализация остального хвоста: `arm-weight-cut-guard.engine.ts` + `arm-competition-calendar-panel.tsx`
  (EN-поля результата/дисклеймер/источники/красные флаги), `arm-checkin-card.tsx` (форма/тренд/
  сообщения), `arm-force-profile-card.tsx` (план vs факт с протоколом), `arm-video-tracker.tsx`
  (role=slider/aria-valuenow), `arm-annual-model.ts`/`arm-annual-timeline-v2.tsx` (EN-блоки/rationale),
  `arm-competition-calendar.engine.ts` (приоритет WAF-окна над explicit), типизация `ArmBuilderInput`
  weightCut-полей + превью `ArmAutoConstructor`.

## 4. Проверки (27.12.2026)

- `node scripts/build-exercise-arm-media.mjs --check` — `CHECK OK: ARM=167, licensed=20, tech=147, sources=20`.
- ARM-движок (threads, 3 чанка 64/64/63): **191 файл / 2764 теста passed** (1113 + 904 + 747).
- ARM UI (threads, 3 чанка 40/40/34): **114 файлов / 963 теста passed** (430 + 254 + 279).
- `npm run type-check` (tsgo) — **EXIT 0**; `npx prettier --write/--check` по нашим файлам — clean;
  `node --check` скриптов — OK; `verify:apk-design` / `verify:apk-ci` — OK.
- Production Vite build (без sync-скриптов, чтобы не трогать чужой WIP mediapipe) — **EXIT 0**;
  `node e2e/arm-auto-smoke.mjs` — **PASS**; `node e2e/arm-auto-visual.mjs` — **PASS**
  (скриншоты `C:\Users\thods\AppData\Local\Temp\arm-auto-visual-JMnQl1`).
- Новые/обновлённые тесты: `src/data/__tests__/exercise-arm-media.test.ts` (4),
  `arm-exercise-media.test.tsx` (6), `arm-exercise-guide.test.ts` (13),
  `arm-exercise-library-guide.test.tsx` (5), `arm-exercise-library-en.test.tsx` (11),
  `arm-program-library-en.test.tsx` (12), `arm-program-library-picker-en.test.tsx` (8),
  `arm-weight-cut-preview-2026-12.test.tsx` (2), `arm-sync-merge.test.ts` (30) и др.

## 5. Честные границы

- 147 видео — это технические анимации-схемы (motion graphics), а не реальная съёмка и не 3D-рендер
  с фотореалистичной анатомией; они помечены в UI и в каждом описании видео. Для 20 упражнений —
  реальные лицензированные демо.
- РКИ/нормативов по технике армрестлинга нет: углы/амплитуды на HUD — иллюстрация кинематической
  кривой (не норматив), safety-тексты — общие честные правила «боль/онемение → стоп и к врачу».
- P2-2/P2-3/P2-4/P2-5 дорожной карты остаются внешними/отдельными (см. §9 роадмапа).
