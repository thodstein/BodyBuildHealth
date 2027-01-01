# Волна 21 / HS-1 — 7-я студия «Здоровье» (01.01.2027)

Первый инкремент волны 21 по `docs/MASTER-PLAN-2026-12-30.md` §6/§9: **HS-волна 1** —
седьмая студия «Здоровье» в зоне «Интеллект тренировки» (5 разделов MVP). Реестр:
**7 студий / 17 калькуляторов**. UI-W5 (переверстка Labs/Risks/Pharma/Support и дедуп
«Риски и индексы») — следующий инкремент волны.

## 1. Реестр и оболочка

- `training-studios.ts`: `StudioId += 'health'`, `NewStudioTab += 'health_studio'`,
  `HealthSectionId = 'pulse' | 'labs' | 'body' | 'supps' | 'prevention'`,
  `HEALTH_SECTIONS` (5 разделов: keywords/sports/badgeKeys/desc/icon/legacyModes),
  7-я карточка `health` («Студия здоровья», tab `health_studio`, порядок после «Восстановления»).
  Алиасы (14, уникальные): `health_hub/health_pulse/health_summary` → pulse;
  `health_labs/health_bloodwork` → labs; `health_body/health_pain_map/pain_map` → body;
  `health_supps/health_supplements/support_tools` → supps;
  `health_prevention/health_risk_scores/health_calendar` → prevention.
  Счётчики `STUDIO_TOTAL_COUNT = 7`, `STUDIO_SECTION_COUNT = 17`,
  `studioZoneSummary() = '7 студий · 17 калькуляторов'`.
- `shared.ts`: `TrainingTab += 'health_studio'`, `TAB_LABELS.health_studio = '🩺 Студия здоровья'`.
- `nav.ts`: подзаголовок зоны — 7 студий (… → восстановление → здоровье).
- `src/engines/studios/modules.ts`: `TOGGLEABLE_STUDIO_IDS += 'health'`,
  `TOGGLEABLE_SECTION_IDS += health:{pulse,labs,body,supps,prevention}` (иначе `KNOWN_IDS`
  молча отбрасывал бы модули).
- `nav-palette.ts`: `STUDIO_ICONS.health = 'cross'`.
- `TrainingStudioHub.tsx`: lazy-импорты 5 секций, `case 'health'` в `readings`
  (Линза / Боль 7д / Симптомы / Дневник — через `readHealthPulseSync`),
  `renderSectionContent` — 5 кейсов, проп `onNavigate` (для перехода в Support).
- `TrainingIntelligenceDashboard.tsx`: 5 алиасов разделов в `SECTION_ALIAS`
  (`health_hub`, `health_labs`, `health_body`, `health_supps`, `health_prevention`),
  копирайт шапки «7 студий · 17 калькуляторов: … восстановление, здоровье».
- `TrainingScreen.tsx`: проп `onNavigate` → `TrainingStudioHub` → секция «БАД и препараты».
- `TrainingStudio.css`: сигнал `[data-studio='health']` (`--ok`), стили `health-*`
  (кольцо индекса, подшкалы, статусы, лента, действия, 2D-карта `.hbm-*`, профилактика,
  embedded-анализы, `.sup-calctools` в студии) — только токены темы, без градиентов.
- `App.tsx`: `NAV_TARGETS['support-calculator'] = { tab: 'support', subTab: 'calculator' }`;
  `<TrainingScreen onNavigate={handleNavigate} />`.

## 2. Движки (`src/engines/studios/`)

- `health-lens.ts` (P5): `resolveHealthAasLens(pharma)` → `{ id, label, detail }`
  (На курсе / ПКТ / Мост / Фертильность / После курса / Натурал; активные вещества важнее фазы).
- `health-system-status.engine.ts` (P1): 8 систем (`cardio/hepatic/renal/endocrine/metabolic/
  hematologic/inflammation/musculoskeletal`) → 6 статусов (`unknown…high`) + тон
  (`ok/warn/danger/muted`). Индексы разбора (`cardioRisk`, `liverStress`, `kidneyStress`,
  `hormoneScore`, `inflammation`) → пороги 15/35/55/75; HOMA-IR → 1.5/2.5/3.5/5.0; гематология —
  по `interpretations` (critical → high); боль — средняя `totalScore` за 7 дней дневника.
  Пустые данные → `unknown` («Нет данных»), не норма.
- `health-watch.engine.ts` (P3): `buildHealthWatch({ labs, labAnalysis, entries, weightLog,
  overdue, now })` → события: labs-overdue, marker-out, marker-jump (≥30% / ≥50% high),
  marker-trend (3 точки, ≥10%), new-symptom (14д vs 90д), pain-spike (+2 балла к прошлой
  неделе), pain-new-zone, weight-jump (≥3%). Сортировка по важности/свежести,
  память «просмотрено» `he_health_watch_v1` (`markHealthWatchSeen`, `filterUnseenWatch`).
- `health-actions.engine.ts` (P4): `buildHealthActions({ systems, watch, lens, hasLabs,
  overdueCount, overdueMarkers })` → до 5 карточек по приоритету (baseline-labs 100,
  overdue-labs 95, system danger 80–90, watch-системы 60, pain-map 55–75, high-watch 70,
  lens-on-cycle 45, keep-rhythm 10); скрытие — `he_health_actions_v1`.
- `prevention-due.engine.ts` (Pr1/Pr4): `buildPreventionPlan({ labs, phase, now })` →
  4 состояния (`overdue/now/soon/planned`): группы несданных маркеров по системам из
  `REQUIRED_LABS_PER_PHASE` + `LAB_MARKER_MAP`; пересдача панели — шаг 4 недели от последнего
  бланка; `summarizePrevention`.
- `health-pulse.engine.ts` (P2): `collectHealthScoreInput()` (та же сборка, что в HealthDiary:
  фарма-риск, свежесть анализов, сон, HRV/стресс/энергия, вес, тренировки) →
  `computeProfileHealthScore()`; `readHealthPulseSync()` для линейки показаний.

## 3. Разделы (`TrainingScreen_parts/StudioHealth*.tsx`)

- `StudioHealthPulseSection.tsx`: кольцо индекса 0–100 (SVG, `stroke-dasharray`, тона),
  6 подшкал, «Тянет вниз/Сильные стороны», таблица 8 систем с 3 метриками, лента
  «Что изменилось» (кнопка «Отметить просмотренными»), карточки «Что делать»
  (CTA в раздел + «Скрыть»/«Вернуть»), линза ААС.
- `StudioHealthLabsSection.tsx`: embedded `LabsScreen` (`initialSubTab="current"`,
  `.health-labs-embed` скрывает `.labs-hero` и кнопку «Назад в Лабораторию», клик по ней
  перехватывается) — без правки LabsScreen.
- `StudioHealthBodySection.tsx` + `StudioHealthBodyMap2D.tsx` (B1/B3/B7): SVG-карта
  спереди/сзади, 9 зон дневника (`PAIN_ZONE_LIST`), тепло 0–4 на `--heat-0…4`, окна 7/30 дней,
  выбор зоны (клик/клавиатура), таблица динамики (средняя/пик/дни/тренд), «боль переезжает»
  (смена топ-зоны), последние записи дневника здоровья.
- `StudioHealthSuppsSection.tsx` (S5): `SupportCalcToolsHub` (6 режимов) без копирования кода,
  handoff-кнопка → `onNavigate('support-calculator')`.
- `StudioHealthPreventionSection.tsx` (Pr1/Pr2/X2): метрики 4 состояний, таблица календаря,
  `ClinicalRiskScores` (Pr2), экспорт JSON health-среза (`he.health.slice.v1`) через
  `shareOrCopyText`.

## 4. Тесты

- Новые: `src/engines/studios/__tests__/health-engine.test.ts` (17 тестов) —
  линза, статусы (включая «нет данных» ≠ норма, HOMA, кровь, боль), лента (скачок/тренд/симптом/
  боль/вес/просрочки + память), действия (приоритеты/скрытие), профилактика (4 состояния,
  ретейст 4 недели).
- Новые: `src/ui/screens/TrainingScreen_parts/__tests__/health-studio.test.tsx` (7 тестов) —
  14 алиасов → health-раздел; оболочка (h1, 5 разделов, Пульт: линза/индекс/статусы/действия);
  карта боли (тепло зон из дневника, клик-пояснение); embedded-Анализы (`initialSubTab=current`,
  `.health-labs-embed`); Профилактика (календарь/скоры/экспорт); БАД (6 инструментов + handoff
  `support-calculator`); `heatBucket`.
- Обновлены под счётчики 7/17: `training-studios.test.ts`, `training-studio-dashboard.test.tsx`,
  `training-studio-recovery.test.tsx`, `training-studio-routing.test.tsx`,
  `studio-modules.test.tsx`, `src/engines/studios/__tests__/modules.test.ts`,
  `training-native.test.tsx`.
- Замечено при прогоне (не связано с HS-1, было в HEAD): `bb-diag-audit-2026-11.test.ts`
  («deep-links … `'joints_ortho'` в TrainingScreen.tsx» — в HEAD этих строк нет) и
  `arm-i18n-third-lang.test.tsx` («Wk 1: Wакопление»).

## 5. Честные остатки HS-1 / волны 21

- **P1 3D-организм** (`TZRisk3DModel`): не подключён — статусы 8 систем показаны таблицей;
  подключение 3D (лениво, `risk-anatomy-*.glb`, нужен `tzResult`) — следующий инкремент.
- **B1 полная карта 70–106 зон**: карта построена на 9 зонах дневника (`PAIN_ZONE_LIST`);
  расширение модели зон (стороны, 70+ зон) — отдельная волна.
- **HS-2 / HS-3** (волна 23): P6, L1–L3/L4/L6/L7 (панели/дельты/тренды с разметкой/скоры-карточки),
  B2/B4/B6/B8, S1–S4/S6, Pr3/Pr5/Pr6, D1–D3, V1–V3, W1/W3, X1/X3/X4.
- **UI-W5**: v2-редизайн `LabsScreen` / `RiskScreen` / `PharmaScreen_parts` / `SupportScreen`
  и S-03 (дедуп «Риски и индексы» из Labs) — не начат; `LabsScreen`/`RiskScreen`/`SupportScreen`/
  `PharmaScreen_parts/index.tsx` в рабочем дереве содержат незакоммиченные правки другого
  агента (Windows-версия), поэтому HS-1 встраивает LabsScreen обёрткой без изменения файла.

## 6. QA и проверки

| Проверка | Результат |
| --- | --- |
| QA web `.tmp/qa/qa-health-studio.mjs` (5 разделов × 390×844/1440×900 × dark/light) | **20 скриншотов, контраст 0, issues 0, pageErrors 0** |
| QA APK native (5 разделов × 2 вьюпорта × dark/light) | **20 скриншотов, контраст 0, issues 0, pageErrors 0** |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npm run verify:apk-design` | OK |
| `npx prettier --check` изменённых файлов | clean |
| `vitest run` целевой набор 15 файлов (studios/hub/dashboard/recovery/routing/modules/health-studio/health-engine/arm-lifting-nav/nav-palette/training-native/guards) | 15 файлов / 249 passed |
| Широкий прогон `TrainingScreen_parts/__tests__` (547 файлов) | падения не по HS-1 и воспроизводятся в HEAD: `bb-diag-audit-2026-11` (в HEAD `TrainingScreen.tsx` нет строк `joints_ortho`/`BB_DIAG_DEEP_LINKS`), `arm-i18n-third-lang` (`Wk 1: Wакопление`) |

QA-фиксы по ходу: `.health-labs-embed` — красная кнопка `#ef4444` с белым текстом (3.3:1) → `#b91c1c` + белый;
встроенный `SupportCalcToolsHub` в light — легаси-литералы `#ff9800`/`#f44336` → `--warn`/`--danger`;
APK-light встроенный LabsScreen — `--text-muted` `rgba(15,23,42,.56)` (4.12:1) → `.72` в скоупе `.health-labs-embed`.

## 7. HS-1b (L1 «Панели анализов»)

- `src/engines/studios/labs-panels.engine.ts`: `LAB_PANEL_DEFS` (12 панелей: ОАК, липиды, печень,
  почки, щитовидка, гормоны HPG, железо, воспаление, углеводы, витамины, моча по префиксу `URINE_`,
  коагуляция/сердце), `panelForCode`, `buildLabPanels(interpretations)` → по каждой измеренной панели
  `total/inRange/outOfRange/critical/status` (`normal|watch|alert`), маркеры; сводка
  `measuredPanels / totalPanels (12) / totalMarkers / inRange / outOfRange / critical`; сортировка
  alert → watch → normal. Своих порогов нет — статусы из `interpretLabs`.
- `StudioHealthLabsSection.tsx`: над встроенным `LabsScreen` — `Worksheet «Панели анализов»` с
  метриками («N из M панелей в норме», «маркеров в норме», «критических»), списком панелей
  (StatusTag + чипы маркеров с тонами по статусу) и строкой «Панелей не сдано: X из 12 — план добора
  в «Профилактике»»; при отсутствии анализов — честный `EmptyState` «Анализов пока нет».
- CSS: `.health-panel*` / `.health-panels-*` в `TrainingStudio.css` (токены `--ok/--warn/--danger`,
  `tabular-nums`, без градиентов).
- Тесты: `health-engine.test.ts` +3 (panelForCode, группировка/счёт/сортировка, пустой вход);
  `health-studio.test.tsx` labs-кейс дополнен проверкой «Панели анализов» и пустого состояния.
- QA `.tmp/qa/qa-health-studio.mjs`: web 20 скриншотов (5 разделов × 390/1440 × dark/light) —
  контраст 0, issues 0, pageErrors 0; APK native 20 скриншотов — контраст 0, issues 0.

## 8. HS-1c (L7 «Скоры и индексы»)

- `src/engines/studios/health-score-cards.engine.ts`: `buildHealthScoreCards({ labs, labAnalysis, age,
  sex, weightKg, heightCm })` и `latestLabValue` — 5 карточек: HOMA-IR (из `labAnalysis.homaIR`,
  пороги 2.5/4.0), FIB-4 (возраст × АСТ / (тромбоциты × √АЛТ), 1.3/2.67), eGFR CKD-EPI 2021
  (`egfrFromCreatinine`, ≥90 / 60–89 / <60), ступени HCT (`HCT_STEPS` ♂/♀), ИМТ (ВОЗ);
  нет данных — карточка «—» со статусом `unknown` (не выдуманная норма).
- `StudioHealthLabsSection.tsx`: `Worksheet «Скоры и индексы»` — сетка карточек
  (`.health-score-cards` / `.health-score-card[data-status]`) под панелями анализов.
- `TrainingStudio.css`: стили карточек (токены `--ok/--warn/--danger`, `tabular-nums`, без градиентов).
- Тесты: `health-engine.test.ts` +2 (пустой вход → 5 unknown; расчёт HOMA/FIB-4/eGFR/HCT/ИМТ,
  ступени HCT 51/54, ИМТ 32 → alert, `latestLabValue` по последней дате) — 21 passed;
  `health-studio.test.tsx` labs-кейс дополнен «Скоры и индексы / HOMA-IR / FIB-4 / eGFR»;
  целевой прогон 4 файла / 47 passed.
- QA `.tmp/qa/qa-health-studio.mjs`: web 20 скриншотов — контраст 0, issues 0, pageErrors 0;
  APK native light 5 скриншотов — контраст 0, issues 0, pageErrors 0; tsgo 0.

## 9. UI-W5 (инкремент 1): `embedded`-проп LabsScreen + коммит экранов «Здоровья»

- Закоммичены ранее выполненные доработки экранов «Здоровья» (`327989a26`): `LabsScreen.tsx`
  (hero-классы, `labs-filter-row/labs-sys-grid/labs-phase-row/labs-actions`, `data-lab-chip*`,
  индексы/маркеры, `labs-bottomtabs`), `RiskScreen.tsx` (risk-hero/topnav/body/badge, женские
  пороги), `PharmaScreen_parts/index.tsx` (hero/head/info-summary/subtabs/body), `SupportScreen.tsx`
  (форматирование). tsgo 0; labs/risk/hubs-тесты 6 файлов / 37 passed.
- `LabsScreen`: проп `embedded?: boolean` — старт сразу с рабочих вкладок (`mainTab='lab'`),
  кнопка «Назад в Лабораторию» не рендерится; `StudioHealthLabsSection` передаёт `embedded`.
  Тесты labs/health-studio 6 файлов / 42 passed; QA web light 5 скриншотов — контраст 0.
- S-03 (удаление дубля вкладки «Риски и индексы» из Labs → ссылка на хаб «Здоровье») отложен:
  7 тестов в `labs-canonical-units-verdicts`, `labs-indices-null-ui`, `labs-marker-risks-ui`
  проверяют TZ-карту/верификацию/индексы именно внутри этой вкладки LabsScreen — нужен перенос
  покрытия на RiskScreen.

## 10. S-03 (Labs → RiskScreen) и embedded-режим анализов

- `LabsScreen`: проп `onNavigate`; карточка «Риски и индексы» и `initialSubTab="risks"` в приложении
  уводят на канонический `RiskScreen` (`onNavigate('risks')`); вне App (без `onNavigate`) легаси-просмотр
  рисков остаётся — функции не удалены (TZ-карта, верификация, индексы, маркеры покрыты 7 тестами).
- `App.tsx`: `<LabsScreen … onNavigate={handleNavigate} />` + слушатель window-события
  `he-open-screen` (`handleNavigateRef.current(detail)`).
- `StudioHealthLabsSection` передаёт `embedded` — встроенный LabsScreen стартует с рабочих вкладок,
  без hero-обложки и кнопки «Назад в Лабораторию».
- Новый тест `labs-risks-canonical-link.test.tsx` (4 теста): onNavigate-переход карточки и диплинка,
  легаси-fallback без onNavigate, embedded без hero/«Назад».
- Проверки: vitest 8 файлов / 64 passed (labs-*, hubs-deep-native, health-studio, app-shell-nav,
  labs-risks-canonical-link); tsgo 0.

## 11. HS-1d — остаток HS-волны 1 (L2/L3/L5/L6, P1, B1)

Закрыты все остатки MVP студии «Здоровье» (P1–P5, L1–L3, L5–L7, B1/B3/B7, S5, Pr1/Pr2/Pr4, X2):
- **L2 «Диапазоны без вранья»** — `src/engines/studios/lab-reference-conflict.ts`: `parseRangeText`,
  `formatRange`, `boundsConflict`, `bloodStackCodeFor`, `buildReferenceTriple(s)` — три диапазона рядом
  (лаборатория/бланк, приложение `getLabNorm`, на курсе `blood-stack-macro.onCycleRange`), конфликт границ
  (>5% или 0.5) показывается явно; Worksheet «Диапазоны без вранья» в `StudioHealthLabsSection`.
- **L3 «Тренд с разметкой событий»** — `src/engines/studios/health-annotations.ts` (`buildHealthAnnotations`:
  старт курса, инъекции по дням, ПКТ, старт БАД из `he_support_diary`, симптомы дневника; `markerSeries`,
  `markersWithSeries`) + `HealthTrendAnnotated.tsx` (SVG: полоса нормы из бланка/приложения, точки,
  вертикальные метки видов событий, список событий; переключение маркеров).
- **L5 «План добора»** — `src/engines/studios/labs-gap-plan.ts` (`normalizeLabsPhaseKey`, `buildLabsGapPlan`):
  недостающие маркеры `REQUIRED_LABS_PER_PHASE` + `getActiveDrugTriggers` (частота недель, причины);
  Worksheet с метриками «N из M», списком и причинами.
- **L6 «Очередь импорта»** — `src/engines/studios/lab-import-queue.ts` (`he_lab_import_queue_v1`, cap 100):
  add/confirm/reject/remove/clear, `queueEntryToLabPoint`; UI: «Верно» пишет в `labs_log` (IndexedDB) +
  профиль (`applyLabsSummaryToProfile`) + `notifyDataChange()`, «Отклонить», ручное добавление строки,
  очистка обработанных.
- **P1 «3D-организм»** — `src/engines/studios/health-3d-map.ts` (маппинг органов GLB на 8 систем здоровья,
  статус → цвет `getRiskColor`, нейтральный для органов без системы) + `HealthOrgan3D.tsx` (ленивый dynamic
  import three/GLTFLoader/Meshopt/OrbitControls, GLB `public/organs/risk-anatomy-{male,female}.glb`, цвет органа =
  статус системы, raycast-клик по органу, OrbitControls, рендер по требованию, dispose, APK-гейт по кнопке,
  jsdom-фолбэк); в `StudioHealthPulseSection` — Worksheet «3D-организм · статусы систем»: 8 плиток систем
  (данные/тон/выбор) + 3D + карточка выбранной системы (статус, основание, число органов).
- **B1 «Полная 2D-карта тела»** — `src/engines/studios/health-body-map.engine.ts`: 95 зон (52 спереди + 43
  сзади) со сторонами, `BODY_LEGACY_ALIASES` (9→детальные), `expandZoneKey/expandZoneRecord/normalizeZonesToDetail`,
  `computeBodyZoneStats` (окно дней + прошлое окно, тренд); `StudioHealthBodyMap2D` переписана на 95 зон
  (`data-zone/data-view/data-side/data-heat`); `StudioHealthBodySection`: окна «Сейчас/7/30 дней», таблица
  только зон с данными, быстрый лог выбранной зоны (сила 0–10, тип «ноющая/острая/жгучая/прострел», триггеры
  «тренировка/движение/покой/ночь/погода/еда», заметка → сегодняшняя запись `he_health_diary` через
  `mergeHealthEntry`/`addUnifiedHealthEntryChecked`/`updateUnifiedHealthEntryChecked`).
- CSS: `.health-range*`, `.hta-*`, `.health-trend-*`, `.health-gap-*`, `.health-queue-*`, `.health-3d*`,
  `.health-ql*`, `.health-body-zones-note` в `TrainingStudio.css` (без градиентов/backdrop).
- Тесты: `health-engine.test.ts` (33→38: L2/L3/L5/L6, B1, P1-маппинг), `health-labs-blocks.test.tsx` (4),
  `health-organ-3d.test.tsx` (1), `health-studio.test.tsx` (body: 95 зон + миграция 9→полные + быстрый лог;
  labs: новые блоки) — целевой прогон 4 файла / 50 passed.
- QA `.tmp/qa/qa-health-studio.mjs`: web 20 скриншотов (dark/light × 390/1440) — issues 0, pageErrors 0,
  contrast 0; APK native light 5 — 0/0/0; `npm run verify:apk-design` OK; tsgo 0.
