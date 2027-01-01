# UI v2 · Волна 26 — JT W8 + W10: 3D-атлас myPhysione и раздел «Движение»

Дата: 2027-01-02. Ветка `main`. Закрыты JT W8 (3D-атлас) и W10 (раздел `movement`,
OpenCap-подход). В студии «Суставы» теперь **3 раздела** (`joints`, `trigger_points`, `movement`),
в зоне — **22 раздела** (`STUDIO_SECTION_COUNT` 21 → 22).

## W8 — 3D-атлас myPhysione

- `scripts/import-msk3d.mjs` (`npm run import:msk3d`): каталог `window.AV.cat` v2 со страницы
  `https://myphysione.com/anatomy` + 56 GLB (`/assets/models3d/`) → `src/data/msk3d/catalog.json`
  (8 регионов × 7 слоёв, 2 123 ключа структур / 2 883 инстанса, 5 744 623 треугольника),
  `public/models/msk3d/*.glb` (76.5 МБ, оригинальное качество), `public/models/msk3d/ATTRIBUTION.md`
  (Z-Anatomy CC BY-SA 4.0 / BodyParts3D CC BY 4.0; пометка источника: preview / licence audit pending /
  no anatomical review; конечности показаны справа).
- `StudioTriggerPoints3D.tsx` (ленивый, монтируется во вкладке «Мышцы»):
  - выбор региона (8) и слоя (7: мышцы, связки и фасции, кости, артерии, вены, нервы, прикрепления);
  - клик по структуре (raycast; имена узлов GLB = ключи каталога) → название, Latin, тип;
  - подсветка по нашей мышце (`highlightSlug`, сопоставление по имени структуры — без выдуманных
    координат ТТ; кнопки «3D-атлас» в списке и «Открыть в 3D-атласе» в досье);
  - «взрыв-вид» и «поворот» (слайдеры), вращение модели мышью/пальцем;
  - «Проверь себя»: вопрос «где структура X?» → 4 варианта → разбор (детерминированно, без random);
  - без WebGL — честный fallback: файлы региона и структуры слоя списком;
  - рендер по требованию (без постоянного rAF-цикла; троттлинг ≤ ~30 fps), DPR ≤ 1.75,
    IntersectionObserver (пауза вне экрана), dispose геометрий/материалов/текстур/рендерера;
  - атрибуция и ссылка на источник в подвале блока.
- Тесты: `studio-movement.test.tsx` (сопоставление структур/регионов; каталог 8×7; fallback),
  `trigger-points-v2-guard.test.ts` (каталог: 8 регионов, 56 GLB на диске, 2123 структуры,
  атрибуция Z-Anatomy, ATTRIBUTION.md).

## W10 — «Движение · 3D-анализ по видео» (OpenCap-подход, on-device)

- `src/data/studios/movement-profiles.ts`: 5 режимов (приседание, приседание на одной ноге,
  ходьба, прыжок, свободный) — фазы, метрики, эвристики приложения (`heuristic`), подсказки съёмки,
  целевой сустав дневника; `MOVEMENT_DISCLAIMER_RU` (не диагноз; одна камера ≠ OpenCap; кинетика не
  считается), `MOVEMENT_VIDEO_LIMITS`.
- `src/engines/studios/movement-analysis.engine.ts` (чистый, детерминированный):
  - углы по 33 точкам Pose: колено, ТБС, голеностоп, наклон туловища, наклон таза, фронтальная
    проекция колена (вальгус-тренд — эвристика); видимость ключевых точек;
  - сглаживание (zero-phase окно 2), сегментация повторов по кривой угла колена (эксцентрика →
    нижняя точка → концентрика; пик/впадина по несглаженным значениям, конец повтора — начало
    следующего), для ходьбы — шаги и кадэнс;
  - ROM, пиковый угол колена, наклон туловища макс., асимметрия L/R (meanL/meanR/Δ), темп;
  - quality-gate: `no_pose` / `too_few_frames` / `low_visibility` / `too_short` → «не удалось оценить»
    с подсказками съёмки; флаги — только из эвристик профиля (`heuristic: true`);
  - `buildMovementResultJson` (v1, дисклеймер, кривые углов), `movementSummaryText`.
- `StudioMovement.tsx` + `StudioMovement.css`: выбор режима, подсказки, файл видео
  (`input[type=file]`, on-device, без сети), анализ через MediaPipe Pose (`getPoseLandmarker`,
  `sampleVideoFrames`, `nextPoseTimestampMs` — read-only импорт `src/engines/cv/*`), прогресс;
  результат: метрики, флаги-эвристики, графики угла колена и L/R (`BarChart`), таблица повторов,
  3D-скелет (`StudioMovement3D`, ленивый; без WebGL — fallback), «Сохранить результат (JSON)»
  (`saveTextFileApk`), запись в дневник симптомов сустава (`saveJointSymptomEntry`: сустав, боль 0–10,
  заметка с дисклеймером), ссылки: Биомеханика → видео/CV, Студия диагностики, прехаб/«Упражнение»,
  «Связать с триггерными точками».
- `StudioMovement3D.tsx`: Three.js-скелет (точки + линии `POSE_CONNECTIONS`), перемотка кадров,
  play/pause, слайдер кадра, шаг 90 мс; рендер по требованию, DPR ≤ 1.75, IntersectionObserver,
  `prefers-reduced-motion` (без автозапуска), dispose; без WebGL — текстовый fallback.
- Реестр: `JointsSectionId += 'movement'`, `JOINTS_SECTIONS` + «Движение» (keywords gait/squat/jump/
  opencap/mediapipe…, `legacyModes: { movement: {} }`), `TrainingStudioHub` — ленивый `StudioMovement`
  с `onOpenStudio` и `onOpenTriggerPoints`, `SECTION_ALIAS.movement = 'movement'`; счётчики 21 → 22
  во всех тестах-замках.

## Проверки

| Команда | Результат |
|---|---|
| `npx vitest run` (movement engine + UI + guard, 3 файла) | 46 passed (46) |
| `npx vitest run` (реестр/хабы/модули/guard HS, 6 файлов) | 185 passed (185) (recovery-файл отдельно: 20 passed) |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| QA `qa-movement.mjs` (390×844 / 1440×900 × dark/light) | `SHOTS 16 ISSUES 0 PAGEERRORS 0 CONTRAST 0` (реальный 3D: «23 структур загружено», скриншот модели) |
| QA `qa-trigger-points.mjs` (после изменений) | `SHOTS 44 ISSUES 0 PAGEERRORS 0 CONTRAST 0` |
| prettier | clean (22 файла) |

## Остатки и риски (честно)

- **3D-атлас**: модели — preview-релиз источника (Z-Anatomy/BodyParts3D; пометка в подвале);
  клик/подсветка опираются на имена узлов GLB и сопоставление по имени мышцы (не по координатам ТТ);
  при `prefers-reduced-motion` автоповорота нет; без WebGL — список файлов/структур.
  Первая загрузка крупного GLB (spine-trunk-muscle 11.9 МБ) на медленном устройстве заметна —
  на SwiftShader-рендере в QA занимала несколько секунд.
- **Движение**: углы — 2D-эвристика по MediaPipe Pose; вальгус-тренд и наклон таза имеют смысл
  только при фронтальном ракурсе (помечено); кинетика/силы не считаются; пороги флагов — эвристики
  приложения (10°/45°/95°/5°), не медицинские нормы; анализ видео в браузере требует MediaPipe-ассеты
  (офлайн `public/mediapipe`); при отсутствии ассетов — честная ошибка.
- **Не входит в эту волну:** W11–W13 (дашборд студии, ⌘K-поиск, шаринг, связь с Диагностикой,
  напоминания, бэкап, избранное; OpenCap-импорт/экспорт/сравнение/live; орто-тесты, «Мои ТТ», квиз,
  глоссарий, голос, онбординг) — волна 27.
- Локальный `vite build` не гонялся (RAM машины; прод-сборка — CI); QA-прогон — на dev-сервере.
