# ARM top-tier — волна 27.12.2026 (вечер): P2-1, P2-4, подсказка техники + сильные стороны, EN-хвосты, гигиена

Прогон `/max` 27.12.2026 15:45 (Asia/Vladivostok). База на старте: `ac88c2a9c` (= `origin/main`),
наш предыдущий коммит `1647ae129` — предок HEAD. В дереве были чужие незакоммиченные изменения
других сессий (biomechanics/clip-edit, clinical-risk, windows/desktop, `public/mediapipe/wasm/*` и др.) —
не трогались.

## 1. Что сделано

### 1.1 P2-1 — entity-level слияние ARM-бэкапа в локальном контуре
- `src/engines/arm/arm-backup-merge.engine.ts` — практическое применение `arm-sync-merge.engine.ts`:
  - `mergeArmBackupEntities(raw, { store, healthConsent, localDeviceId, apply })`: файл `arm-backup`
    раскладывается на 6 видов сущностей (`plan`, `variant`, `annotation`, `checkin`, `pain_decision`,
    `force_profile`) и сливается с текущим Storage через `mergeArmSyncState` (LWW по ISO-времени,
    детерминированный tie-break, health-consent гейт, proto-scrub).
  - дата-онли (`YYYY-MM-DD`) нормализуется в `T00:00:00Z`; для удалённой стороны без времени —
    fallback `exportedAt` бэкапа; локальная запись без валидного времени проигрывает валидной;
  - по умолчанию **предпросмотр** (Storage не меняется), запись — только `apply: true`;
    капы хранения по видам (1/10/60/26/20/600), сортировка под формат Storage, варианты пишутся
    через `writeArmVariantStore` (v2 + зеркало legacy), откат затронутых ключей при ошибке записи;
  - `extractArmSyncStateFromEntries`, `normalizeArmEntityTimestamp`, `summarizeArmBackupEntityMerge` (RU/EN).
- UI `ArmBackupRestoreCard` (`arm-v3-tools.tsx`, proTab `backup`): карточка «Слияние с другим устройством
  по сущностям (LWW)» — переключатель согласия на health-данные (chip `aria-pressed`, не checkbox),
  «Предпросмотр слияния по сущностям», «Применить слияние по сущностям», разбивка по видам, конфликты,
  предупреждения/ошибки; после применения — события `he-arm-plan-saved` / `he-arm-storage-restored`.
- Тесты: `arm-backup-merge.test.ts` (26), `arm-backup-merge-ui.test.tsx` (7).
- Доработки по ревью: план пишется в **оба** ключа (`he_arm_plan_saved` + `he_arm_last_plan`,
  читается в т.ч. `last_plan` и обёртка `{plan: ArmPlan}`), `built_at` обновляется даже при том же
  payload; заметки отнесены к health-видам (`ARM_BACKUP_MERGE_HEALTH_KINDS`: заметки/чек-ины/боль/профиль
  силы) и не пишутся без согласия (UI: тумблер × согласие ARM на устройстве + подсказка); чек-ины и
  решения по боли схлопываются по неделе (как upsert приложения); legacy-варианты
  (`he_arm_plan_variants`) читаются и объединяются с v2; строгая проверка календаря ISO; неполный откат
  честно сообщается с перечнем ключей.

### 1.2 P2-4 — доказательный слой восстановления (сон / REDs / состав тела / белок / плечо)
- `src/engines/arm/arm-recovery-evidence.engine.ts`: 5 тем (`sleep`, `energy`, `body_comp`, `protein`,
  `humerus_risk`) и 11 проверенных источников с PMID и DOI (сверены 27.12.2026 через Europe PMC REST;
  PubMed eutils из этой среды был недоступен — `ENOTFOUND`, поэтому использован Europe PMC).
  - никаких дозировок: приложение не считает калории/граммы белка и не назначает добавки/препараты;
    числа источников приведены только как цитата с пометкой «не назначение/не норма»;
  - уровень доказательности и честные границы у каждой темы; `ARM_RECOVERY_DISCLAIMER(_EN)`;
  - `armRecoverySourcesFor`, `armRecoveryTopic`, `searchArmRecovery` (RU+EN, PMID/id), `countArmRecoverySourcesWithDoi`.
- UI: `src/ui/screens/TrainingScreen_parts/arm-recovery-card.tsx` — вкладка «Восстановление и питание»
  в `ArmKnowledgeHub` (RU/EN, поиск, раскрытие тем, источники, дисклеймер; `data-arm="recovery-*"`).
- Тесты: `arm-recovery-evidence.test.ts` (14), `arm-recovery-knowledge.test.tsx` (7).

### 1.3 Подсказка техники + сильные стороны (новое, по дополнению пользователя)
Ответ на вопрос «строит ли планировщик программу по технике/слабым/сильным местам и предлагает ли технику»:
- **техника** уже влияла на программу: приоритет упражнений (`techniqueBoost`), MRV техника-спец мышц ×1.3
  (hook: supinators/brachialis/wrist_flexors/back_pressure/biceps_long; toproll: pronators/risers/
  brachioradialis/wrist_flexors/back_pressure; press: side_pressure/shoulder_stab/core_anchor), рабочие углы
  (`workingAngleFor`), RIR, техника-курикулум; **слабые зоны** уже давали MRV ×1.2 / спец-блоки / grip_crush;
- **сильных сторон** как входа не было, **подсказки техники** (из профиля) не было — реализовано:
  - `ArmBuilderInput.strongPoints?: string[]` (`arm-types.ts`): поддерживающий объём ×0.9 для сильных мышц,
    если они не слабая зона / focusGroup / цель спец-блока (слабая зона приоритетнее); строка в rationale;
    сид генерации меняется только при непустом `strongPoints` — планы по умолчанию не изменились;
    поле добавлено в `arm-input-registry.ts` (реестр входов, `STANDARD_FIELDS`, `ARM_BUILDER_INPUT_FIELDS`);
  - `src/engines/arm/arm-technique-advisor.engine.ts`: `recommendArmTechnique(input)` — сравнение
    hook/toproll/press по требованиям `ARM_WRESTLING_TECHNIQUES` (мышцы, мёртвые точки) с вашими
    `weakMuscles` (−8 за слабую зону), `strongMuscles` (+8), `deadPoints` (−6), `forceProfile` (±4 к медиане
    ваших замеров), травмами (−15), текущей техникой (+5); балл 0–100, прозрачные `signals`, причины
    RU/EN, `confidence` low/medium/high; `recommended: null` при нехватке данных или отсутствии явного
    перевеса («оставьте текущую» при отрыве < 4); границы модели — «не РКИ, не опросник, не медрекомендация»;
  - `armTechniqueAdvisorForceFromSummary()` — перевод сводки профиля силы по хватам в относительные значения;
  - UI `arm-technique-advisor-card.tsx`: `ArmTechniqueAdvisorCard` (баллы, +/− причины, «Применить»,
    границы модели) и `ArmRuleZonesAndAdvisor` (чипы слабых зон до 2 и сильных до 2; слабая блокирует
    одноимённую сильную) — встроено в Обычный мастер (шаг «Атлет и условия») и Pro → Данные;
    профиль силы по хватам подтягивается из `he_arm_force_profile_v1` (при согласии и наличии замеров).
- Тесты: `arm-technique-advisor.test.ts` (20), `arm-strong-points.test.ts` (10, builder + связка),
  `arm-technique-advisor-card.test.tsx` (5), `arm-planner-technique-advisor.test.tsx` (4).
- Доработки по ревью: `strongPoints`/`weakPoints`/`focusGroup` нормализуются (`normalizeArmMuscle`:
  алиасы `cup_medial` → `wrist_flexors`, пробелы/регистр, дедуп) — приоритет weak/focus сохраняется;
  в сводке `keep_current` показывается балл текущей техники (а не лучшей); строгий разбор чисел
  (`boolean`/массивы в профиле силы и травмах игнорируются); в планировщик прокинуты диагностированные
  мёртвые точки из моста (`payload.weakPoints`); при смене weak/strong (чипы, пресеты, мост) пересечение
  снимается (`patch`/bridge); `persistPlan` пишет `he_arm_plan_built_at` локальной датой `YYYY-MM-DD`
  (было `Date.now()` — ломало якорь недели 1 и backup-merge, тест добавлен).

### 1.4 EN-локализация (RU-дефолт дословно сохранён)
- `arm-planner-v2.tsx` + `arm-planner-entry.tsx` + `arm-labels-ru.ts`: весь видимый UI планировщика
  (hero, мастер 5 шагов, Fast/Pro/Year, опции, подсказки объёма/стратегии, aria/placeholder/title/статусы);
  `ARM_VOLUME_HINT_EN`, `ARM_LOAD_STRATEGY_HINT_EN`, `armReadyLoadText` EN.
- `arm-plan-viewer-v2.tsx` + `arm-ex-swap-sheet.tsx`: весь UI viewer/why-sheet, `locale` передан в
  `armExerciseWhy/Quality/Instruction/WhyText`; вместо сырых ключей — человекочитаемые подписи
  (`practice`/`heuristic`/`project_method`, подскоры, мышцы); swap sheet RU/EN без raw id оборудования.
- `arm-knowledge-hub.tsx`: оболочка RU/EN (контент принципов/глоссария — данные движка, остаётся RU).
- `arm-checkin-card.tsx` + `arm-pain-feedback.engine.ts`: `noteEn`/`citationEn` источников; исправлены
  реальные несовпадения EN-шаблонов тренда (двойной минус и ASCII-минус больше не текут русским текстом).
- `arm-annual-model.ts` (`warningsEn?`) + `arm-annual-timeline-v2.tsx` (`W`-недели, ISO-дата, warningsEn).
- `arm-v3-tools.tsx`: локализованы все три карточки (коуч-воркспейс, импорт протокола, бэкап + новое слияние);
  в EN технические ошибки движков (парсинг бэкапа/протокола, импорт коуч-воркспейса, restore) заменены
  локализованными сообщениями со счётчиком, превью протокола в EN — структурная сводка цифр (без RU-строк
  движка); EN-тесты на ошибки добавлены.
- Прочее: `arm-program-library-v2.tsx` — убраны сырые `armReadyPrograms`/`adapt`; `arm-exercise-media.tsx` —
  alt/aria с человекочитаемым именем (RU/EN) вместо raw id; `ArmAutoConstructor.tsx` — оборудование/сложность
  в пикере замен через `ARM_EQUIP_RU`/`ARM_EXERCISE_DIFFICULTY_RU`.

### 1.5 Гигиена и качество
- 11 пустых `catch {}` в 9 ARM-движках заменены объясняющими комментариями (без изменения поведения):
  `arm-acwr`, `arm-correction-rank`, `arm-diagnostics-hub`, `arm-diagnostics-injection`, `arm-force-history.store`,
  `arm-mobility`, `arm-split-patterns`, `armlift-cause`, `armlift-movement-lines`.
- `ArmHeatmap.tsx`: тепловая карта переведена на канон `ARM_MUSCLES` (18 мышц вместо 12 — раньше терялись
  сеты 6 мышц); высота/сетка/легенда считаются от длины списка; цвет нулевой подписи — `var(--ad-faint)`
  (заливка пустой ячейки осталась `rgba(255,255,255,0.04)` — её проверяет тест `colorFor`).
- `arm-hub-pick.tsx`: захардкоженные rgba заменены токенами `--ad-c-blue-strong-rgb` / `--ad-c-purple-rgb`,
  фон — `var(--ad-bg3)`.
- Тесты под новое поведение: `arm-heatmap.test.tsx` (36 ячеек, последняя строка 17), `arm-diagnostics-hub.test.tsx`
  (синий токен), `arm-v3-viewer-residuals.test.tsx` (человекочитаемая «Опора» без сырого ключа).

### 1.6 Документы
- `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md` — P2-2: честный блокер (нет доступа к Supabase) +
  черновик схемы/RLS/RPC и пошаговая инструкция ручного развёртывания (не применено).
- Этот файл; секции-дополнения в `ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` и `ARM-PLANNER-TOP-TIER-2026-12-25.md`.

## 2. Источники P2-4 (сверены 27.12.2026, Europe PMC REST)

| id | PMID | DOI | что берём |
|---|---|---|---|
| walsh-2021 | 33144349 | 10.1136/bjsports-2020-102025 | консенсус по сну атлетов: <7 ч/ночь, индивидуализация, нет универсальных 7–9 ч |
| milewski-2014 | 25028798 | 10.1097/bpo.0000000000000151 | подростки: сон <8 ч/ночь и травмы (1.7×; связь, Level III) |
| charest-2020 | 32005349 | 10.1016/j.jsmc.2019.11.005 | обзор: сон и результативность/риск травм/восстановление |
| mountjoy-2023-reds | 37752011 | 10.1136/bjsports-2023-106994 | IOC 2023 REDs: низкая энергодиступность, безопасная оценка состава тела, REDs CAT2 |
| torstveit-2023-reds-prevention | 37752004 | 10.1136/bjsports-2023-106932 | профилактика REDs (IOC-подгруппа) |
| stellingwerff-2023-reds-cat2 | 37752002 | 10.1136/bjsports-2023-106914 | REDs CAT2: нет единого валидированного теста; скрининг → стратификация → врач |
| delany-2025 | 40841871 | 10.1007/s40279-025-02285-4 | обзор 73 экспертных документов: постепенные здоровье-ориентированные цели |
| jager-2017 | 28642676 | 10.1186/s12970-017-0177-8 | ISSN protein and exercise (1.4–2.0 г/кг/сут; 2.3–3.1 в гипокалории — цитата, не назначение) |
| thomas-2016 | 26891166 | 10.1249/MSS.0000000000000852 | ACSM/AND/DC: питание, жидкость, восстановление |
| aragon-2026 | 42867412 | 10.1080/15502783.2026.2740266 | ISSN 2026 diets for body weight reduction (не про сгонку/препараты) |
| ogumsogutlu-2026 | 42204597 | 10.1186/s13102-026-01763-0 | 74 перелома плеча vs 74 контроля: поворот туловища к атаке, ось «кисть–локоть–плечо» (наблюдение, Level 4) |

## 3. Проверки волны (27.12.2026, вечер)
- **ARM-движок** (threads, 4 чанка по 49 файлов): **196 файлов / 2837 тестов passed** (764 + 748 + 750 + 575).
- **ARM UI** (threads, 4 чанка 30/30/30/29): **119 файлов / 996 тестов passed** (334 + 224 + 216 + 222);
  медиа-каталог `exercise-arm-media.test.ts` — 4 passed.
- `npx prettier --check` по всем файлам волны — clean.
- `npm run verify:apk-design` — OK; `npm run verify:apk-ci` — OK; `git diff --check` по нашим путям — exit 0.
- Production Vite build напрямую (без sync-скриптов) — **EXIT 0**: первый прогон в волне на
  `--max-old-space-size=4096` (3m38s, PWA precache 386 entries, 97.4 MiB); после доработок по ревью
  4096 стал падать heap-OOM на rendering chunks (проект вырос чужими изменениями), сборка прошла на
  `--max-old-space-size=6144` (PWA precache 386 entries, 97.49 MiB).
- `node e2e/arm-auto-smoke.mjs` — **PASS** (`home/library/detail/fast/plan/why/analysis/export/pro/ped/
  backup-merge-preview`; добавлены проверки advisor в Pro → Данные и предпросмотра entity-слияния в Бэкапе).
- `node e2e/arm-auto-visual.mjs` — **PASS** (`overflow/console/tap checks OK`), 78 PNG в
  `%TEMP%\arm-auto-visual-Iwo0ld` (перепрогнан после доработок ревью); добавлены 12 новых скриншотов `knowledge-recovery` и
  `standard-zones-advisor` (390×844 и 1440×900 × dark/light/amoled).
- **`npm run type-check` (tsgo) — EXIT 0, ошибок 0** по всему проекту (перепроверено после того, как
  другая сессия дописала свой WIP `src/engines/biomechanics/clip-edit.ts`: в середине волны он временно
  давал 3 чужие ошибки TS2459/TS2322/TS2739, в ARM-файлах ошибок не было ни в один момент).

## 4. Остаток, риски и честные блокеры
- **P2-2 (серверные роли/RLS/клубы):** внешний блокер — нет доступа к Supabase-проекту; в
  `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md` черновик SQL/RLS/RPC (не применён, не проверен на живом
  проекте) и инструкция. Клиентских заглушек ролей нет.
- **P2-3 (3D-анатомия руки):** в этой волне не менялась. Вкладки «Армрестлинг»/«Армлифтинг» в
  «Биомеханика-лаборатории» (из волны другой сессии `b17d6c847`) — DOM/CSS-карточки, не 3D; 3D-модель руки
  требует отдельного ассета и тяжёлого модуля (блокер).
- **P2-5 (языки сверх RU/EN, комьюнити/рейтинги):** не в этой волне; полная EN-локализация данных
  движков ещё не завершена.
- **Остаточный RU в EN (осознанно, данные/экраны движков):** `plan.explanations`/`rationale`/`validation`,
  `ARM_GLOSSARY`, `ARM_METHODOLOGY_PRINCIPLES`, имена `ARM_CYCLE_LIBRARY`/`ARM_SPLIT_PATTERNS`,
  `libraryMeta.warnings`, экраны `ArmAutoConstructor`, `ArmDiagnosticsHub`, `ArmliftingDiagnosticsHub`,
  `arm-hub-*`, `arm-rulebook-panel`, `arm-ped-ui` (сводки движка), `ArmHeatmap`.
- **`as any`:** исторический долг в старых ARM-движках/UI (не в этой волне); в новых файлах — 0.
- **Чужие WIP в дереве** (не трогали, не стейджили): `src/engines/biomechanics/clip-edit.ts` (+тест, `index.ts`,
  `full-body.ts`), `src/engines/__tests__/clinical-risk-scores.test.ts`, `src/engines/clinical-risk-scores.ts`,
  `src/ui/screens/Calculator/*`, `src/ui/screens/RiskScreen_parts/*`, `src/main.tsx`, `src/styles-desktop.css`,
  `public/mediapipe/wasm/*`, `docs/IOS-APP.md`, `docs/WINDOWS-APP.md`, `docs/RISK-V7-*.md`,
  `e2e/windows-desktop-smoke.mjs`, `tools/he-verify/src/desktop_ci.rs`, `.opencode/skills/.../validate-motion-spec.mjs`,
  `.gitignore`, `scripts/signing-setup.*`, `.tmp.driveupload.old/`, `src/data/biomechanics/motion-sim/step-up.spec.json`.

## 5. Файлы волны
Новые: `src/engines/arm/arm-backup-merge.engine.ts`, `arm-recovery-evidence.engine.ts`,
`arm-technique-advisor.engine.ts`; тесты `arm-backup-merge.test.ts`, `arm-recovery-evidence.test.ts`,
`arm-technique-advisor.test.ts`, `arm-strong-points.test.ts`, `arm-backup-merge-ui.test.tsx`,
`arm-recovery-knowledge.test.tsx`, `arm-technique-advisor-card.test.tsx`, `arm-planner-technique-advisor.test.tsx`;
UI `arm-recovery-card.tsx`, `arm-technique-advisor-card.tsx`; доки `ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md`,
этот файл.
Изменённые: `arm-builder.engine.ts`, `arm-types.ts`, `arm-input-registry.ts`, `arm-pain-feedback.engine.ts`,
`arm-annual-model.ts`, `arm/index.ts`, 9 движков (catch-комментарии: `arm-acwr`, `arm-correction-rank`,
`arm-diagnostics-hub`, `arm-diagnostics-injection`, `arm-force-history.store`, `arm-mobility`,
`arm-split-patterns`, `armlift-cause`, `armlift-movement-lines`); UI `arm-planner-v2.tsx`,
`arm-planner-entry.tsx`, `arm-labels-ru.ts`, `arm-plan-viewer-v2.tsx`, `arm-ex-swap-sheet.tsx`,
`arm-checkin-card.tsx`, `arm-knowledge-hub.tsx`, `arm-annual-timeline-v2.tsx`, `arm-v3-tools.tsx`,
`ArmHeatmap.tsx`, `arm-exercise-media.tsx`, `arm-hub-pick.tsx`, `arm-program-library-v2.tsx`,
`ArmAutoConstructor.tsx`; тесты `arm-heatmap.test.tsx`, `arm-diagnostics-hub.test.tsx`,
`arm-v3-viewer-residuals.test.tsx`; `e2e/arm-auto-smoke.mjs`, `e2e/arm-auto-visual.mjs`;
`ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md`, `ARM-PLANNER-TOP-TIER-2026-12-25.md`.
