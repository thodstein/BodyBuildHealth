# Итерация 17 — план и границы (28.12.2026)

Рабочий план итерации 17 (`/max`, полный остаток). Файл — «живой» план, чтобы не потерять договорённости;
итоговые результаты и прогоны фиксируются в `docs/biomechanics-execution-report.md` §1/§2 и
`docs/biomechanics_integration_plan.md`.

## 0. Приёмка (обновлено с учётом `docs/2/biomechanics-video-analysis-spec.md`)

> Статус на 28.12.2026: пункты 1–7 выполнены (факт — §1.1 и `docs/biomechanics-execution-report.md` §1/§2:
> `type-check` 0, 33/640, 67 prod, `verify:apk-design` OK, `cargo test` 37, clean worktree build + Chrome-QA
> `QA_ISSUES=0`, debug APK `BUILD SUCCESSFUL`, reviewer P0–P2 нет (P3 исправлены), verifier PARTIAL только по
> док-счётчику `labelEn` → исправлено).

1. **HMR-ретаргет (итерация 17) — выполнено:** пальцы кисти (4 пальца × 2 фаланги + большой палец × 2) и пояс верхней
   конечности (`girdle`/`acromion`/`scapula`) добавлены в `hmr-retarget.ts`: **48 aim-костей, 24 из 35 суставов,
   11 не поддержаны**; честные RU/EN-пометки; тесты (`hmr-retarget.test.ts` 14→18); счётчики 48/24/11
   синхронизированы в коде/тестах/доках/навыках (вместо 22/16/19).
2. **ROM-справочник — выполнено:** +9 DOF по полным текстам OA (Europe PMC `fullTextXML`): `THORACIC_SPINE.flexion_extension`
   (Theisen 2010, Jiang 2026), `THORACIC_SPINE.lateral_flexion` + `MTP.flexion_extension` + `TOE_IP.flexion_extension`
   (Bloemhof 2025 — гольфисты; Jankowicz-Szymańska 2022), `SCAPULOTHORACIC.upward_downward_rotation`/`tilt`/
   `elevation_depression` (Ruiz Ibán 2020, Eldridge 2024), `ACROMIOCLAVICULAR.upward_downward_rotation`/`tilt`
   (Zandiyeh 2024, контрлатеральные плечи — не норма) → **44/65 DOF, 26 суставов, 85 направлений, 27 источников,
   21 непокрытый DOF**; тесты/счётчики обновлены; `[ABS]`-кандидаты (Morita 2014, Shin 2013) и мм (ВНЧС) не включены.
3. **EN-остатки видео-студии — выполнено:** `biomechanics-cv-en.ts` — 11 шаблонов `cv-pipeline` warnings, `CV_FULL_BODY_NOTE_EN`,
   live/TTS-куи (`— stop!`, `live.ts` аддитивный `opts.lang`), RU passthrough/fallback.
4. **EN Motion Studio — выполнено:** `biomechanics-motion-en.ts` + аддитивные EN-поля `full-body.ts` (`labelEn`, `sourceTextEn`,
   `assumptionsEn`, `limitationsEn`, `phaseLabelEn`, `modelNoteEn`) и 5 JSON-спек; «Методика», `modelNote`,
   фазы, «Заявленные пучки», график, сцена; RU-ветка байт-в-байт.
5. **Coverage — выполнено:** `@vitest/coverage-v8@^1.6.1` (devDependency), скрипт `test:biomechanics:coverage`, `coverage/` в
   `.gitignore`; замер (до WS-D: 15/331 и 32/606): движок 89.04% statements/lines (branches 78.56%, functions 91.92%), полный набор
   биомеханики 87.78% statements/lines (branches 77.7%, functions 77.34%); итоговый прогон 33/640: Statements/Lines 88.09% (49569/56265),
   Branches 78.3% (9269/11837), Functions 78.18% (1247/1595).
6. **Адаптация `docs/2/biomechanics-video-analysis-spec.md` — ДОПОЛНЕНИЕ к существующему контенту — выполнено (см. §2 и §1.1):**
   профили видеоанализа JSON (`t_bar_row` 8 правил, row/squat/deadlift anchor), `cv-rep-analysis.ts`
   (IDENTIFY, 4 фазы `stretch/pull/squeeze/lower`, тайминги, чек-лист 0–100 на повтор, средний балл,
   главная ошибка, cue-шаблон, статусы), аддитивные `identification`/`repAnalysis` в `cv-pipeline.ts`,
   карточка «Повторы: чек-лист и тайминги» в `BiomechanicsVideoPanel`, HUD-индикатор фазы/балла/скорости и
   опция нумерованных узлов скелета в `BiomechanicsVideoOverlay`.
7. **Проверки DoD — выполнено:** `type-check` 0; `test:biomechanics` зелёный (33 файла / 640 тестов; счётчики в доках/навыках = факт);
   `verify:biomechanics` OK (prod-файлов 67: +`cv-rep-analysis.ts`); `verify:apk-design` OK; `cargo test` 37 (`lead` перепроверил — Rust не менялся);
   Prettier/`git diff --check`/`plugin-syntax-check`; clean worktree `%TEMP%\bbh-it17-build` build exit 0 (`✓ built in 4m 14s`) + Chrome QA
   390×844/1440×900 + EN `QA_ISSUES=0` (What-If сохранён: пресет → «Правок: 0» → «Правок: 1», таблица 32 строки);
   debug APK `BUILD SUCCESSFUL in 6m 4s` (457.7 MiB; без adb-смоука); reviewer — P0–P2 нет, P3 исправлены
   (own-key lookup словарей, `elbowOfFrame` (0, 180]°, `roundTo` без `Infinity`, валидатор EN-полей, тест `speakCueQueue(lang)`,
   экспорт типа `FullBodyMotionPhase`, доки 31 `labelEn`/`+6`/«до WS-D»); verifier — PARTIAL только по док-счётчику `labelEn` (исправлено);
   коммит только наших файлов и push `origin <commit>:main` (выполняет lead).

## 1. Волны и статус

| Волна | Содержание | Файлы (основные) | Статус |
| --- | --- | --- | --- |
| WS-A | HMR-ретаргет: пальцы + пояс верхней конечности (48/24/11) | `hmr-retarget.ts`, `__tests__/hmr-retarget.test.ts` | готово (18 тестов) |
| WS-B | ROM +9 DOF (OA full text) | `full-body-rom-reference.json`, `rom-reference.test.ts`, `biomechanics-motion-sim.test.tsx` | готово (44/65) |
| WS-C1 | EN видео-студии (warnings/note/куи) | `biomechanics-cv-en.ts`, `BiomechanicsVideoPanel.tsx`, `live.ts` (аддитивно), тесты видео | готово (video-studio 34→40) |
| WS-C2 | EN Motion Studio | `biomechanics-motion-en.ts`, `BiomechanicsMotionSim.tsx`, `full-body.ts` (аддитивно), 5 JSON-спек, тесты | готово (full-body 51→54, motion-sim 37→40, i18n 13→18) |
| Lead | Coverage-инструмент, `.gitignore`, `package.json` (скрипт/devDep), план | `package.json`, `package-lock.json`, `.gitignore`, этот файл | готово (89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines) |
| WS-D | `docs/2` адаптация видеоанализа (дополнение, §2) | `video-analysis-profiles.json`, `cv-rep-analysis.ts` + тест, `cv-pipeline.ts`, `BiomechanicsVideoPanel.tsx`, `BiomechanicsVideoStage.tsx`, `BiomechanicsVideoOverlay.ts`, CSS, тесты видео | готово (`cv-rep-analysis` 12; video-studio 34→40; guard 67 prod) |
| Docs | Доки/навыки итерации 17 (счётчики, границы, §2) | `docs/biomechanics-*.md`, `docs/BIOMECHANICS-*`, `.opencode/skills/biomechanics-*`, `body-map` | готово (27 файлов: 6 docs + 21 навык; lead добавил build/QA/APK/ревью) |
| Fan-in | Полный прогон, clean worktree build+QA, reviewer/verifier, коммит+push | — | готово (`type-check` 0, 33/640, 67 prod, build exit 0, QA `QA_ISSUES=0`, APK OK, reviewer P0–P2 нет, verifier PARTIAL → док-счётчик исправлен; коммит+push — lead) |

### 1.1 Фактические итоги (после всех изменений итерации 17; lead прогнал в main)

- `npm run type-check` → exit 0.
- `npm run test:biomechanics` → **33 файла / 640 тестов** passed: движок **16 файлов / 351** (`clip-edit` 15, `core` 21, `cv-rep-analysis` 12, `cv` 23, `engine` 34, `extras` 9, `full-body` 54, `full-body-rig` 4, `hmr-retarget` 18, `human-muscle-rig` 11, `motion-specs` 6, `muscle-source-registry` 13, `poses` 49, `review-fixes` 20, `rom-reference` 23, `video-whatif` 39) + UI **17 файлов / 289** (`biomechanics-3dview-en` 4, `biomechanics-clip-editor` 14, `biomechanics-i18n` 18, `biomechanics-lab-hub` 21, `biomechanics-labhub-en` 20, `biomechanics-live-anatomy` 15, `biomechanics-media-library` 8, `biomechanics-motion-sim` 40, `biomechanics-muscle-source` 8, `biomechanics-open-anatomy` 16, `biomechanics-poses-panel` 50, `biomechanics-talktofit` 9, `biomechanics-talktofit-player` 7, `biomechanics-video-studio` 40, `biomechanics-video-whatif` 9, `biomechanics-video-whatif-en` 6, `video-lab-hub` 4). История: 32/606 → 33/640.
- `npm run verify:biomechanics` → OK: 0 Python · **67 prod-файлов** (движок 39 TS: было 38 + `cv-rep-analysis.ts`; data 4 `.ts`; UI 20; scripts 3; core 1; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`, `biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) · каталог 32 упражнения · манифест 35/107 · GLB OK · human-muscle-rig 118/118 OK.
- `npm run verify:apk-design` → OK.
- `cargo test` — Rust не менялся; lead перепроверил: `37 passed` (28 biomechanics + 9 `desktop_ci`).
- Coverage (`npm run test:biomechanics:coverage`; замер до WS-D): движок (15 файлов/331 тест) 89.04% statements/lines (branches 78.56%, functions 91.92%); полный набор (32 файла/606 тестов) 87.78% (branches 77.7%, functions 77.34%); branches/functions <85% (честно). Повторный прогон на итоговом наборе 33/640 (exit 0): Statements/Lines 88.09% (49569/56265), Branches 78.3% (9269/11837), Functions 78.18% (1247/1595) — цель ≥85% по statements/lines выполнена, branches/functions ниже 85%.
- Prettier по нашим файлам/навыкам — clean; `git diff --check` — 0; `validate-motion-spec.mjs` — 5/5 OK.
- Clean worktree `%TEMP%\bbh-it17-build` (HEAD `82bd675b3` + наши файлы): `npm run build` exit 0 (`✓ built in 4m 14s`, PWA v1.0.3 precache 393 entries / 98279.56 KiB); Chrome-QA `biomech-wave17-qa` (390×844 / 1440×900 + EN, `QA_ISSUES=0`): live-риг ready (316×386 / 810×520), пометки 24/48/11, поза `motion/step_up_right/50` → reset `rest`; Motion Studio: `piriformis` `SOURCED`, ROM «44 из 65 DOF», MTP покрыт, «Методика» RU 4324 / EN 4408 без кириллицы; видео-студия: карточка `biomech-rep-analysis` (`data-reps=1`, тайминги, no-profile), HUD фазы/скорости, активации 8 строк; **What-If сохранён** (`whatif-panel`/`whatif-edit-count`/`whatif-top-muscles`/`whatif-muscle-table` 32 строки, пресет → «Правок: 0» → «Правок: 1»); overflow 0, ошибок 0.
- Android debug APK в чистом worktree: `cap sync android` OK → `gradlew assembleDebug` → `BUILD SUCCESSFUL in 6m 4s`, `app-debug.apk` 479 918 933 Б (457.7 MiB); adb/эмулятор не перезапускались.
- Ревью/верификация: read-only reviewer — **P0–P2 нет**, P3 исправлены (own-key lookup в `getVideoAnalysisProfile`/`translateCvWarning`/`motionEn`; `elbowOfFrame` — только (0, 180]° → `null`/`na`; `roundTo` → `null` при переполнении; валидатор EN-полей `full-body.ts` + экспорт типа `FullBodyMotionPhase`; тест `speakCueQueue(..., { lang })`; доки: 31 `labelEn`, `+6`, «замер до WS-D», статус DoD). Независимый verifier — **PARTIAL** только по док-счётчику `labelEn` (32→31; исправлено), все исполняемые проверки — PASS (33/640, 67 prod, guard-фильтр, ROM/HMR/профили/спеки, QA `report.json`, build/APK-логи; `cargo test` статически 28+9=37, Rust без diff).
- После P3-фиксов ревью: повторное ревью — P0–P2 нет (P3-1…P3-5 закрыты, P3-6 остаток `body-map/SKILL.md:115` исправлен); повторный verifier — **PASS** (33/640, guard 67, `type-check` 0, `verify:apk-design` OK, Prettier/`git diff --check` чисто, worktree = main 30/30 по sha256); пересборка worktree — `✓ built in 22m 22s` (PWA v1.0.3 precache 393 entries / 98280.67 KiB); повторный Chrome-QA на этой сборке — `QA_ISSUES=0` (`%TEMP%\it17-qa.log`, `report.json` перезаписан).
- Коммит только наших файлов и push `origin <commit>:main` — выполняет lead (после обновления этих доков).

## 2. `docs/2/biomechanics-video-analysis-spec.md` — что адаптируем и что сохраняем

**Главное правило (уточнение пользователя):** существующий контент про нагрузку и мышцы при изменении
положения локтей/суставов в видео **остаётся как есть** — новый слой видеоанализа является **дополнением**,
а не заменой.

### 2.1 Сохраняем без изменений (регрессия запрещена)
- **What-If редактор техники** (`BiomechanicsVideoPanel` → `BiomechanicsVideoWhatIfPanel.tsx`, движок
  `video-whatif.ts`): ghost-сравнение, 6 drag-хэндлов (локти/плечи/запястья, колени/бёдра, таз/позвоночник,
  стопы/каблук, сплайн грифа), замкнутая цепь `closedChainIk` (Two-Bone IK), `MuscleDeltaList` (топ-4 + полная
  таблица «было % → стало %, ±Δ%, ±Н·м»), `ErrorDiff`, пересчёт моментов/нагрузки/Heatmap/активаций по
  изменённому кадру. Пользователь меняет положение локтя в видео → нагрузка и распределение по мышцам
  пересчитываются существующим механизмом (как до итерации 17).
- **Ручная правка кадра** (`applyManualCorrectionWithFrames`), VBT/скоринг/дефекты/вердикт/Safe Zone
  (`scoring.ts`, `safe-zone.ts`, `vbt.ts`), Heatmap и выбор пучков в Motion Studio (`BiomechanicsMotionSim.tsx`),
  10 секций `BiomechanicsLabHub`, оверлей `drawPoseOverlay` по умолчанию (байт-в-байт), burn-in 960×540.
- Никаких изменений в формулах нагрузки/активации/моментов и в RU-строках существующих блоков.

### 2.2 Добавляем (аддитивно, рядом с существующим)
1. `src/data/biomechanics/video-analysis-profiles.json` — локальные профили без перекомпиляции:
   `t_bar_row` (8 правил: `elbowBottomDeg ≥145°`, `elbowTopDeg ≤85°`, `loweringMs 1500–2000` — из референс-спеки;
   `handleTravelCm ≥20 см`, `torsoDeviationDeg ≤8°`, `hipsDisplacementCm ≤5 см`, `pullTimeMs 500–2500 мс`,
   `squeezeMs ≥250 мс` — **иллюстративные значения профиля**, `illustrativeThresholds: true`, noteRu/En
   «пороги иллюстративные, не норматив», не норматив),
   `barbell_row_bent_over` (row-профиль как приближение), `barbell_back_squat_high_bar` и
   `barbell_deadlift_conventional` (alias `conventional_deadlift`; anchor `hip` + `mid_foot`, без чек-листа, `rules: []`).
2. `src/engines/biomechanics/cv-rep-analysis.ts` — детерминированный движок:
   `identifyVideoContext` (`exerciseId`, `cameraAngle`: `SAGITTAL→side_view`, `FRONTAL→front_view`,
   `DIAGONAL`/`SIDE_FRONT`/неизвестно → `unknown`; `anchorPoint`),
   фазы хронологически `lower → stretch → pull → squeeze` (stretch — под-окно паузы внизу внутри `lower`,
   squeeze — `[endMs, next.startMs]`, у последнего 0 мс) + тайминги (pull/squeeze/lowering,
   avg/peak speed up, peak vs rep 1, handle travel, углы локтя внизу/вверху, отклонение корпуса, смещение таза
   при наличии координат — `hipsDisplacementCm` только при видимых ТБС, иначе `na`), чек-лист 0–100 на повтор
   (взвешенные правила профиля, `na` не штрафует), средний балл подхода,
   главная повторяющаяся ошибка (`mainError` — самый частый fail; tie: вес → порядок), статус green/yellow/red
   (100/green, ≥50/yellow, <50/red — относительная, не норматив; текстом, не только цветом), cue по шаблону
   EN «<Action>: <fact>, aim for <target>» / RU «…, цель — …»; без профиля/`generic` — только тайминги
   (честно, `checks: []`, `score: null`, `status: 'na'`), `locateRepAtTime`; вход не мутируется,
   без `Math.random`/`Date.now`/TODO; последний повтор правило `squeezeMs` — `na`.
3. `cv-pipeline.ts` — аддитивные `identification` и `repAnalysis` в `CvAnalysisResult` (считаются из итогового
   `result`, в т.ч. после ручной правки кадра; существующие поля/числа не меняются).
4. `BiomechanicsVideoPanel.tsx` (+CSS `.bv-rep-*`) — карточка «Повторы: чек-лист и тайминги» (testid
   `biomech-rep-analysis` и др.): выбор повтора, балл/статус, фазы и тайминги (Pull time, Lowering time,
   Peak speed, Avg speed up, Squeeze at the top, Peak speed vs rep 1), чек-лист факт/цель, главная ошибка и
   подсказка, honest-дисклеймер; RU/EN; no-profile состояние. Размещается **рядом** с существующими
   карточками (вердикт/дефекты/What-If/метрики), ничего не заменяет и не скрывает.
5. `BiomechanicsVideoStage.tsx` / `BiomechanicsVideoOverlay.ts` — HUD-индикатор фазы повтора, балл повтора и
   скорость (опциональные props `repPhase/repScore/repIndex/repCount/speedMps` → `biomech-video-hud-rep-phase`,
   `biomech-video-hud-rep-score`, `biomech-video-hud-rep-speed`; без props HUD прежний), опция `showNumbers` —
   нумерованные узлы скелета `0, 11–16, 23–32` (по умолчанию false; прежний вывод байт-в-байт),
   `PoseOverlayResult.numbersDrawn?`; в burn-in передан `showNumbers: true`.
6. Тесты: `cv-rep-analysis.test.ts` (12) + дополнения `biomechanics-video-studio.test.tsx` (34→40, включая
   проверку, что существующие What-If/MuscleDelta/heatmap-элементы и их данные не изменились, а карточка
   повторов `biomech-rep-analysis` добавляется и пересчитывается из обновлённого `result`; testid'ы карточки:
   `biomech-rep-identify`, `biomech-rep-empty`, `biomech-rep-select`/`-<i>` (чипы `aria-pressed`, без `<select>`),
   `biomech-rep-average`, `biomech-rep-score`, `biomech-rep-status`, `biomech-rep-phases`, `biomech-rep-timings`,
   `biomech-rep-timing-{pull,lowering,peak,avg-up,squeeze,vs-rep1}`, `biomech-rep-cue`, `biomech-rep-no-profile`,
   `biomech-rep-checklist`, `biomech-rep-check-<ruleId>`, `biomech-rep-main-error`, `biomech-rep-note`;
   `data-profile`/`data-reps`; CSS `.bv-rep-*`, тапы ≥44px, flex-wrap, `@media ≤719px`).
7. Честные границы: стек остаётся TS/React/Capacitor/WASM (без Python; Kotlin/Flutter/Rust/ONNX/SQLite не
   вводятся — offline-хранилище и JSON-экспорт как раньше); пороги чек-листа иллюстративны (референс-профиль,
   не норматив и не медицинская рекомендация); T-Bar Row — профиль видеоанализа (33-е упражнение в каталог не
   добавляется); профили меняются в JSON без перекомпиляции.

### 2.3 Взаимодействие с правкой локтей (What-If / ручная правка)
- Правка положения локтя/сустава в видео выполняется существующим What-If/closed-chain IK или ручной правкой
  кадра → пересчитываются существующие `result.frames`/моменты/активации/`MuscleDeltaList`/heatmap (как было).
- Новый слой (`identification`, `repAnalysis`) — **производный от текущего `result`**: после правки
  (`applyManualCorrectionWithFrames`) пересчитывается из обновлённых `frames`/`vbt` (углы локтя внизу/вверху,
  корпус, тайминги), не заменяя и не дублируя расчёт нагрузки мышц. Если правка меняет углы так, что меняется
  чек-лист повторов — карточка показывает обновлённые факт/цель; существующая таблица дельт мышц/нагрузки
  остаётся источником истины для «где грузятся мышцы». What-If-превью **не мутирует `result`**.

## 3. Открытые вопросы / честные ограничения
- Реальное видео/физическое устройство (камера/60 FPS/голос) не проверялись — как и раньше.
- Пороги `t_bar_row` (кроме 145°/85°/1.5–2.0 с из референс-спеки) — иллюстративные значения профиля; в UI и
  доках помечены как не норматив.
- `hipsDisplacementCm` — только при наличии координат таза в телеметрии; иначе правило `na` (не штрафует).
- `docs/2/biomechanics-video-analysis-spec.md` — входящий документ пользователя (остаётся в `docs/2/`).
