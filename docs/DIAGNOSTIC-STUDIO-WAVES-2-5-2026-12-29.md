# Студия диагностики — волны 2–5: этапы, кейс, доказательность (29.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** волны 2–5 выполнены; новый полный редизайн — MASTER-PLAN §5 (DG-серия).
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> **Дата:** 29.12.2026 (Asia/Vladivostok) · **Статус:** волны 2–5 мастер-плана выполнены полностью.
> **Мастер-план:** `docs/DIAGNOSTIC-STUDIO-MASTER-PLAN-2026-12-28.md` (волны 1–5)
> **Редизайн волны 1:** `docs/DIAGNOSTIC-STUDIO-REDESIGN-2026-12-28.md`
> **Навык:** `.opencode/skills/diagnostic-studio/SKILL.md`
> **Границы:** не диагноз, не лечение, не замена врача. Новых медицинских порогов и доз без источника не добавлено.

---

## 1. Итог

| Волна | Что было целью | Статус | Чем закрыто |
|---|---|---|---|
| 1 | Оболочка, маршрут, 6 подвкладок, `initialTab`, deep-link, редизайн «Blackline Lab» | ✅ (закоммичена в этой же работе) | `DiagnosticStudioHub`, `diagnostic-studio-model`, CSS-система `.ds-*`/`.dl-*`, тесты |
| 2 | «Причина» и «Динамика» как первые классы во всех 6 направлениях + единый словарь этапов | ✅ | рельс этапов + панель этапа + 6 адаптеров на движках хабов |
| 3 | Единая коррекция, связка с «Лабораторией упражнений»/«Биомеханикой», сценарий техники, единый отчёт | ✅ | `DiagnosticStagePanel` (коррекции/упражнения/техника), `diagnostic-studio-links`, `diagnostic-studio-report` |
| 4 | Сквозной кейс, «Мои кейсы», ретест-планировщик, EN, экспорт/импорт | ✅ | `diagnostic-studio-case`, `DiagnosticCasesPanel`, `diagnostic-studio-reminders`, `diagnostic-studio-i18n` |
| 5 | Реестр доказательности, 3D/CV по необходимости, AI-объяснение, научная проверка | ✅ (в границах существующих модулей) | `diagnostic-studio-evidence`, deep-link в 3D/CV, `diagnostic-studio-explain`, формулировки-гипотезы |

**Коротко для пользователя:** в каждом направлении теперь можно открыть любой из 6 этапов (Диагностика · Причина · Коррекция · Упражнения · Техника · Динамика) — панель этапа собирает факты, гипотезы с уверенностью, коррекции с дозой, упражнения, сценарий техники и динамику из **существующих движков**. Появилась вкладка **«Кейсы»**: сквозной локальный кейс, ретесты с датой/условиями/дельтой, напоминания (уведомление + `.ics`), отчёт HTML/CSV/JSON, импорт JSON. Новых зависимостей и сетевых вызовов нет.

---

## 2. Что сделано

### 2.1. Волна 2 — этапы как экраны

- **`DiagnosticStageRail.tsx`** — рельс 6 этапов внутри направления (`[data-diag-rail]`, `[data-diag-rail-stage]`, `aria-pressed`, 44px, горизонтальный скролл
  на 390px). Клик по этапу открывает панель и переключает хаб на его внутреннюю вкладку (`initialTab`, как в волне 1); повторный клик — скрывает панель.
- **`DiagnosticStagePanel.tsx`** — панель этапа (`[data-diag-stage-panel]`):
  - **01 Диагностика** — факты (`[data-diag-fact]`), пробелы с кнопкой «Заполнить в хабе» (`[data-diag-gap-action]`), красные флаги;
  - **02 Причина** — гипотезы с уверенностью (низкая/средняя/высокая), сигналами «за/против» (`[data-diag-hyp]`), пояснение «гипотеза — не диагноз»;
  - **03 Коррекция** — карточки (`[data-diag-corr]`): приоритет P1–P3, цель, доза, кью, регрессия/прогрессия, «почему», источник движка; кнопки
    «Открыть вкладку «X» → в план» и «Упражнение в лаборатории»;
  - **04 Упражнения** — карточки (`[data-diag-ex]`) с целью/дозой/кью + deep-link в «Лабораторию упражнений» и «Биомеханику · 3D»;
  - **05 Техника** — сценарий из шагов «ошибка → подсказка → дрилл/ограничение → повторная проверка» (`[data-diag-tech]`), кнопки вкладки техники,
    3D и видео-разбора (CV);
  - **06 Динамика** — серии (`[data-diag-series]`), честные дельты (`[data-diag-delta]`), кнопки повторного теста (`[data-diag-retest]`), оговорка
    «дельта только при сопоставимых условиях».
  - Общие элементы: «Обновить», «Скрыть», реестр доказательности (`[data-diag-evidence]`), «Объяснение словами» (`[data-diag-explain]`), блок кейса
    («Создать кейс из данных» / «Обновить кейс из данных», `[data-diag-stage-action="to-case"]`).
- **6 адаптеров** (`diagnostic-studio-adapter-{wl,sm,arm,armlift,bb,movement}.ts`, ленивый реестр `diagnostic-studio-adapters.ts` — каждый адаптер
  отдельным чанком): читают только `localStorage` (никогда не пишут) и вызывают **те же движки**, что хабы:
  - ТА: `diagnoseTAWeakCause`, `rankCorrectionsForTA`, `correctivesForWeakPoint`, `assessOHS`, `diagnoseVelocityLossSS`, `auditTAPlan`, `attemptBaseDivergence`,
    `diagnoseTAImtp`, `computeFvR2`, `loadBarTracking`/`pciFromTrackings`, история OHS/фаз/суммы/pull-power/split-jerk;
  - Стронг: `diagnoseSMWeakCause`, `correctivesForSMWeakPoint`, `diagnoseVelocityLossSS`, `diagnoseLogDip`, `diagnoseCarrySway`, `smPoseCheckFromCsv`,
    `ohsScoreTrend`, `smProgressTrend`, `smGripTrend`, `heazlewoodCheck`/`mixedGripCheck`/`axialMomentCheck`, `scoreSMBicepsRisk`;
  - Арм: `diagnoseArmWeakCause`, `rankCorrectionsForArm` (+ `doseForCause`), `ARM_CORRECTIONS`, `estimateArmAngles`/`validateArmAngles`, `buildDynamicReport`,
    `diagnoseVbt`, `assessArmMobility`, `buildWeeklyStats`/`fatigueTrend`/`forceTrend`, `bilateralTrend`, `auditArmPlan`;
  - Армлифтинг: `buildArmliftingReport`, `diagnosticCompleteness`, `diagnoseArmlift`, `diagnoseArmliftCause`, `rankArmliftCorrections`,
    `loadDiagHistory`/`historyDeltaFor`/`completenessTrend`/`retestVerdict`, `liftTrendFromLog`, `analyzeArmliftVideo`;
  - ББ: `buildBBDiagnosticsReport`, `diagnoseWeakCausesBatch`, `rankCorrectives`/`correctiveDose` (+ `rankCorrectionsForWeak`), `diagnoseExercise`,
    `prescribeCorrections`, `getProfExecutionProfile`, `buildExerciseInstructions`, `assessBbRedFlags`, скрининг-вердикты, `readDiagHistory`/`diagHistoryTrend`,
    `movementDelta`, `measureDeltas`, `summarizeLrDirection`;
  - ПЛ · Движение: `unifiedLiftDiagnosis`, `diagnoseLift`, `diagnoseVelocity`/`velocityLoss`, `analyzeLimiterForLift`, `detectWeakMusclesByE1rm`/`diffWeakE1rm`,
    `diagnoseAsymmetry`, `checkRedFlags`, история `he_lift_master_history_v1`/`he_lift_master_trend_v1`/`he_lift_tech_snaps_v1`.
  - Формулы и пороги не копируются: адаптер — только сборка входа и маппинг результата в контракт `diagnostic-studio-stages.ts`.
  - Пустой/битый `localStorage` → валидный пустой снимок с пробелами и заметкой (не исключение и не выдуманные числа).
  - Уверенность: где движок отдаёт число (ББ/Арм/Армлифтинг) — явный маппинг ≥0.75 high / ≥0.5–0.55 medium / иначе low; где движок уверенность не считает
    (ПЛ · Движение) — `confidence` ставится по наличию фактов и в `contradicting` пишется «уверенность не рассчитана движком — ориентир по фактам».
- **Единый словарь этапов**: рельс/панель/маршрут/кейс используют «Диагностика · Причина · Коррекция · Упражнения · Техника · Динамика»;
  внутренние id хабов и вкладок не менялись. EN-подписи этапов/направлений — `DIAG_STAGE_EN`/`DIAG_DIRECTION_EN`.

### 2.2. Волна 3 — коррекция, упражнения, техника, отчёт

- **Карточка коррекции** — единый вид для всех направлений (см. `DiagnosticStagePanel`): приоритет, цель, доза, кью, регрессия/прогрессия, «почему»,
  источник, действие «Открыть вкладку хаба → в план» (`onOpenTab`) и «Упражнение в лаборатории» (`exerciseId`).
- **`diagnostic-studio-links.ts`**:
  - `openExerciseLab(exerciseId)` — пишет `selectedId` в существующий ключ `he_exercise_lab_v1` (сохраняя остальные поля) и отправляет штатное
    событие `training-open-tab` c `tab: 'exercise_lab'` (лаборатория читает `selectedId` при монтировании);
  - `openBiomechanicsLab()` → `training-open-tab` `biomechanics_lab`; `openVideoLabHub()` → `video_lab_hub` (существующий on-device CV).
- **Сценарий техники** — из движков: траектория штанги/`BAR_PATH_CORRECTION` (ТА), OHS-драйвер, CSV позы/`smPoseCheckFromCsv` и sway/лог-дип (Стронг),
  точка срыва/фолы/углы (Арм/Армлифтинг), `diagnoseExercise` + PROF-кью (ББ), bar-path/VBT (Движение).
- **`diagnostic-studio-report.ts`** — единый офлайн-отчёт по кейсу:
  - `buildDiagReportHtml` — самодостаточный HTML (inline CSS, `@media print`, печать/PDF), 6 секций (`data-report-section`) + красные флаги + реестр
    доказательности + дисклеймер; всё пользовательское экранируется (`escapeReportHtml`), без `<script>`, `<link>`, `src=` и сети;
  - `buildDiagReportCsv` — табличные строки по сущностям (RFC 4180-экранирование), `buildDiagReportBundle` — HTML + CSV (с BOM) + JSON + имя файла.
- **`DiagnosticStudioStages.css`** — стили рельса, панели, кейсов и объяснения на токенах темы (light/dark/amoled/APK-light), 44px, основной
  текст ≥12px (мета-подписи 10.5px), `prefers-reduced-motion`, без глобальных селекторов.
- **Доступность:** `aria-live="polite"` (`[data-diag-live]`) сообщает о смене раздела/этапа; `aria-pressed` у рельса; кнопки-иконки с `aria-label`.

### 2.3. Волна 4 — сквозной кейс, ретест, экспорт, EN

- **`diagnostic-studio-case.ts`** — модель `DiagnosticCase` (`id, direction, createdAt, updatedAt, status, redFlags, facts, hypotheses, corrections,
  exercises, technique, retests, evidenceIds`), ключ `he_diag_cases_v1`, схема `bodybuildhealth.diagcase.v1`:
  - валидация/очистка `sanitizeDiagCase` — чужие поля и мусор отбрасываются, лимиты длин/чисел; даты-дни (`YYYY-MM-DD`) не сдвигаются в UTC;
  - `loadDiagCases/saveDiagCases/upsertDiagCase/removeDiagCase`, лимит 50 (при переполнении вытесняется самый старый `draft`);
  - `effectiveCaseStatus` (retest-due по дате, closed/draft не трогаются), `nextCaseRetest`, `caseStageCoverage` (6 этапов);
  - `exportDiagCaseJson` + `importDiagCases` (added/updated/skipped/error `invalid-json`, старая версия не перезаписывает новую).
- **`diagnostic-studio-case-sync.ts`** — `applySnapshotToCase`: факты/гипотезы (сигналы → `supportingNotes`), коррекции (сохранение `appliedAt/appliedVia`
  по совпадающему id), упражнения, техника, красные флаги без дублей, `evidenceIds` объединяются, ретесты не перезаписываются; `defaultRetestDue`, `retestDueMs`.
- **`DiagnosticCasesPanel.tsx`** — новая вкладка студии **«Кейсы»** (`diag-studio-tab-cases`; теперь 8 подвкладок: Маршрут · Кейсы · ББ · ПЛ·Движение · ТА ·
  Стронг · Арм · Армлифтинг):
  - список «Мои кейсы»: направление, статус, покрытие 6 этапов (`[data-case-cov]`), ближайший ретест, «Открыть», удаление в два шага;
  - «Новый кейс» (выбор направления), импорт JSON (textarea → `importDiagCases`), честные сообщения;
  - карточка кейса: 6 секций (факты/гипотезы/коррекции/упражнения/техника/ретесты), «Собрать из текущих данных» (снимок адаптера → кейс),
    «Открыть направление», «Отчёт (печать/PDF)», CSV, JSON, «В календарь (.ics)», «Напомнить»;
  - планировщик ретеста: метрика/факт, дата (`input type=date`), условия; «Готово», ввод Δ и «Δ» (сохранение дельты + `doneAt`), удаление ретеста.
- **`diagnostic-studio-reminders.ts`** — каналы напоминаний без новых серверов:
  - локальные уведомления: `scheduleLocalNotificationAt`/`cancelLocalNotification` (native/desktop), детерминированные id в диапазоне **760000–764999**,
    прошлые даты пропускаются; вне native — честный `supported:false` и подсказка «используйте .ics»;
  - `.ics` (RFC 5545): `VCALENDAR/VEVENT/VALARM`, UID, UTC-время, экранирование (`icsEscape`) и складывание ≤75 октетов (`icsProperty`), только незакрытые ретесты.
- **RU/EN (`diagnostic-studio-i18n.ts`)**: `useDiagT`, `diagText`, `diagCount` (`ru-plural` для RU; one/many для EN), `diagDate/diagDateTime`, `diagDueLabel`
  («сегодня», «через N дней», «просрочен на N дней»). Новые поверхности студии (панель этапа, рельс, кейсы, отчёт, объяснение) двуязычны; RU-строки не менялись.

### 2.4. Волна 5 — доказательность и максимум

- **`diagnostic-studio-evidence.ts`** — реестр доказательности студии (8 записей, сверены 28.12.2026 по исследованию): ACSM 2015 (PMID 26473759, DOI
  10.1249/MSS.0000000000000664), ACSM 2013 (PMID 23851406), Silbernagel 2007 (PMID 17307888, DOI 10.1177/0363546506298279), Ardern/Bern 2016 (PMID 27226389,
  DOI 10.1136/bjsports-2016-096278), NASM CES (URL), FMS scoring (URL), WHO ICF (URL), JOSPT LBP CPG 2021 (PMID 34719942, DOI 10.2519/jospt.2021.0304).
  Каждая запись: уровень, этапы, дата сверки, оговорка. Нет источника → «нет данных» (`DIAG_NO_DATA`, `claimWithEvidence`). Показывается в панели этапа и в отчёте.
- **3D/анатомия и CV «по необходимости»**: новых тяжёлых 3D-ассетов не добавляли (бюджет APK/памяти) — панели ведут в существующие «Биомеханику» (3D) и
  «Видео-разбор (CV)» штатными deep-link; CV-оценка не выдаётся за диагноз (подписи и дисклеймеры).
- **`diagnostic-studio-explain.ts`** — «Объяснение словами»: детерминированный офлайн-пересказ уже рассчитанных фактов/гипотез/коррекций/ретеста
  (никаких новых чисел, без сети, не LLM, с явной маркировкой «не диагноз», свёрнуто по умолчанию; коллапс в панели `[data-diag-explain]`).
- **Формулировки**: «причина» — гипотеза с уверенностью; дисклеймер «не диагноз» в шапке направления, панели, отчёте, объяснении и кейсе; красные флаги
  выводятся отдельным alert-блоком.

### 2.5. Правки по ревью (reviewer → исправлено, verifier PASS)

- **`numOf` больше не превращает пустое поле в 0** (`diagnostic-studio-stages.ts`): `''`/`null`/`undefined`/мусор → `null`; «честный 0» остаётся 0.
  Тесты `diagnostic-studio-stages.test.ts`; следствия: ББ-адаптер берёт fallback хаба (`sets ?? workSets ?? 3`, `rir ?? 2`), ТА-адаптер передаёт
  `ankleDorsiflexDeg: null` и `hAcc || 0.8` (как хаб), а не «Ankle 0°»/`FvR=null`.
- **Даты-дни `YYYY-MM-DD` — локальная полночь, не UTC** (`diagDayMs` в `diagnostic-studio-i18n.ts`; используется в `diagDate/diagDateTime/diagDueLabel`,
  `effectiveCaseStatus`, `nextCaseRetest`): день не сдвигается в отрицательных поясах, статус `retest-due` наступает в локальную полночь дня.
- **Отчёт/CSV не теряют `supportingNotes`/`contradictingNotes`** гипотез (объединение с factIds; проверено тестом).
- **Напоминания**: сообщение «Напомнить» различает «недоступно на платформе» и «все ретесты просрочены»; `cancelDiagRetestReminders` вызывается при
  удалении кейса/ретеста и отметке «Готово»; `.ics`/уведомления локализуются (`locale`), PRODID без привязки к языку.
- **Запись кейса**: `canPersistDiagCases()` (проба записи) и проверка после `upsert` — при недоступном хранилище UI говорит «не сохранится», а не
  «кейс создан»; `printHtmlApk` получает `fallbackText` (CSV) при блокировке окна печати.
- **i18n**: уверенность в карточке кейса и «да/нет» фактов локализованы; EN-короткие описания этапов (`DIAG_STAGE_SHORT_EN`) в рельсе/панели; CSV
  и отчёт — EN-подписи для boolean/регрессии/статуса ретеста.
- **Реестр доказательности**: панель этапа объединяет источники снимка и `evidenceForStage(stage)` (у «Динамики» появляются Silbernagel/Bern);
  неиспользуемый `claimWithEvidence` удалён; `diagText`-импорт и реэкспорт `icsEscape` убраны.
- **Покрытие тестами**: +`diagnostic-studio-stages.test.ts` (numOf/confidence/emptySnapshot/readJson/isoDay), date-only кейсы в i18n/case,
  `supportingNotes` в отчёте, «Напомнить» (честное сообщение), «Собрать из текущих данных», «Обновить» панели, `canPersistDiagCases`, импорт сверх
  лимита, EN-подписи этапов; в `diagnostic-studio-hub.test.tsx` адаптеры замоканы.
- **Известное (не дефект):** старые большие файлы (`LiftMasterCard`, `BBDiagnosticsHub`, `WLDiagnosticsHub`, `StrongmanDiagnosticsHub`,
  `TrainingIntelligenceDashboard`, `bb-hub-*`, `nav.ts`, `shared.ts`) не Prettier-clean — проверено, что так было и на `HEAD` (`git show HEAD:`),
  их `prettier --write` не запускался; все новые и точечно изменённые мелкие файлы — clean.

---

## 3. Проверки

| Проверка | Команда | Результат |
|---|---|---|
| Типы | `npm run type-check` (`tsgo --noEmit`) | exit 0, ошибок нет (после правок по ревью — повторно) |
| Новые тесты студии | `vitest run` 19 файлов (`diagnostic-studio-*`, `diagnostic-lab-redesign`) | **19 passed, 117 tests passed** |
| Профильные хабы + навигация | `vitest run` 18 файлов (`*-diagnostics-hub*`, `armlifting-hub`, `lift-master-card`, `movement-*`, `training-native`, `ta-tools-deeplinks`, `arm-lifting-nav`, …) | **18 passed, 401 tests passed** |
| APK-маркеры | `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| Prettier | `npx prettier --check` по всем новым файлам и точечно изменённым мелким файлам | clean (старые большие хабы не clean и на `HEAD` — см. 2.5) |
| Production-сборка | `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` | `✓ built in 1m 13s`; `DiagnosticStudioHub-*.js` 99.16 kB (gzip 31.00), адаптеры — отдельные чанки 13.20–27.56 kB (gzip 5.62–10.81), `DiagnosticStudioHub-*.css` 44.24 kB (gzip 6.39) |
| Визуальный QA | Playwright chromium: 390×844 и 1440×900 × темы dark / light / amoled / apk-light; экраны: Маршрут, Кейсы, карточка кейса, 6 направлений, панель «Причина» (ББ/ТА) | **90 проверок, BAD 0**: `overflow=0`, `tooSmall=0`, `smallText=0` на всех; консоль — только заблокированные внешние запросы (telegram/supabase — симуляция офлайна); скриншоты `C:\Users\thods\AppData\Local\Temp\opencode\diag-studio-qa\` |
| Ревью / verifier | `reviewer` (read-only) → fix-first (P1/P2 закрыты правками 2.5); `verifier` → PASS по 7 гейтам (на момент проверки: type-check, 18/106 + 18/401, APK-маркеры, prettier, сканы) | после правок по ревью все гейты перепрогнаны: type-check OK, 19/117 + 18/401, APK-маркеры OK, сборка OK, QA 90/BAD 0 |

---

## 4. Файлы

**Новые (студия, волны 2–5):**
- `src/ui/screens/TrainingScreen_parts/DiagnosticStageRail.tsx` — рельс 6 этапов;
- `src/ui/screens/TrainingScreen_parts/DiagnosticStagePanel.tsx` — панель этапа (6 экранов этапа);
- `src/ui/screens/TrainingScreen_parts/DiagnosticCasesPanel.tsx` — вкладка «Кейсы» (список/карточка/ретест/экспорт/импорт);
- `src/ui/screens/TrainingScreen_parts/DiagnosticStudioStages.css` — стили рельса/панели/кейсов/объяснения;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-stages.ts` — контракт снимка этапов и помощники;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-case.ts` — модель/хранилище/импорт-экспорт кейса;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-case-sync.ts` — снимок → кейс, даты ретеста;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-evidence.ts` — реестр доказательности;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-report.ts` — офлайн-отчёт HTML/CSV/JSON;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-reminders.ts` — уведомления и `.ics` ретестов;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-explain.ts` — «объяснение словами» (пересказ фактов);
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-i18n.ts` — RU/EN-слой студии;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-links.ts` — deep-link в лабораторию упражнений/биомеханику/видео;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-adapters.ts` — ленивый реестр адаптеров;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-adapter-{wl,sm,arm,armlift,bb,movement}.ts` — 6 адаптеров направлений.
- Тесты (`src/ui/screens/TrainingScreen_parts/__tests__/`): `diagnostic-studio-case.test.ts` (10), `diagnostic-studio-case-sync.test.ts` (4),
  `diagnostic-studio-report.test.ts` (5), `diagnostic-studio-evidence.test.ts` (3), `diagnostic-studio-i18n.test.ts` (6),
  `diagnostic-studio-reminders.test.ts` (4), `diagnostic-studio-explain.test.ts` (3), `diagnostic-studio-stages.test.ts` (6),
  `diagnostic-studio-stages-ui.test.tsx` (9), `diagnostic-studio-adapter-wl.test.ts` (5), `-sm` (6), `-arm` (6), `-armlift` (5), `-bb` (6),
  `-movement` (8).

**Изменены:**
- `src/ui/screens/TrainingScreen_parts/DiagnosticStudioHub.tsx` — рельс+панель этапа, вкладка «Кейсы», загрузка снимков лениво, кейс из данных, deep-link;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-model.ts` — 8-я подвкладка `cases` (тип `DiagStudioTab`);
- `src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-model.test.ts`, `diagnostic-studio-hub.test.tsx` — обновлены под 8 подвкладок;
- `docs/DIAGNOSTIC-STUDIO-MASTER-PLAN-2026-12-28.md` — отмечены волны 2–5 и DoD 8.3;
- `.opencode/skills/diagnostic-studio/SKILL.md` — карта новых модулей, инварианты, ловушки;
- `docs/DIAGNOSTIC-STUDIO-WAVES-2-5-2026-12-29.md` — этот отчёт.

**Волна 1 (в том же коммите, из предыдущей итерации):** `DiagnosticStudioHub.tsx`, `DiagnosticStudio.css`, `DiagnosticLab.css`,
`diagnostic-studio-model.ts`, `{bb,wl,strongman,arm}-diag-lab.css`/`movement-diag-lab.css`, `bb-hub-*.tsx`, `arm-hub-tabs1.tsx`, `arm-hub-panels.tsx`,
`BBDiagnosticsHub.tsx`, `WLDiagnosticsHub.tsx`, `StrongmanDiagnosticsHub.tsx`, `ArmDiagnosticsHub.tsx`, `ArmliftingDiagnosticsHub.tsx`,
`DiagnosticsHub.tsx`, `LiftMasterCard.tsx`, `TrainingIntelligenceDashboard.tsx`, `TrainingScreen.tsx`, `nav.ts`, `shared.ts`, `styles-native.css`,
`__tests__/diagnostic-lab-redesign.test.ts`, `diagnostic-studio-*.test.*`, `strongman-diagnostics-corrective.test.tsx`, `arm-lifting-nav.test.tsx`,
`docs/DIAGNOSTIC-STUDIO-REDESIGN-2026-12-28.md`, `docs/DIAGNOSTIC-STUDIO-RESEARCH-2026-12-28.md`, `docs/DIAGNOSTIC-STUDIO-MASTER-PLAN-2026-12-28.md`.

Чужие незакоммиченные WIP-правки (biomechanics, ARM-* вне студии, `VideoLabHub.tsx`, `public/mediapipe/*`, `public/main-hero.webp`, probe-файлы и т.п.) не трогались и не коммитятся.

---

## 5. Остаточные риски и границы

- **Устройство/APK:** визуальный QA выполнен в chromium (390×844, 1440×900, 4 темы, включая эмуляцию `app-native` + `data-apk-theme`), но не на реальном
  устройстве; сборка APK — только через CI (`apk-release`).
- **Уверенность в «ПЛ · Движение»:** движок не отдаёт уверенность — гипотезы помечены оговоркой «уверенность не рассчитана движком — ориентир по фактам».
- **Deep-link в «Биомеханику»:** открывает раздел по умолчанию (у `BiomechanicsLabHub` нет внешнего контекста для конкретного упражнения/секции; файл не
  менялся — в дереве чужие WIP-правки biomechanics). Лаборатория упражнений открывает конкретное упражнение через `he_exercise_lab_v1.selectedId`.
- **Адаптеры читают сохранённые данные напрямую** (в т.ч. ARM-истории, которые гейтятся согласием в UI-загрузчиках): это чтение уже сохранённых
  пользователем данных для сводки; запись в хабы идёт только через сами хабы (кнопка «Открыть вкладку → в план»), согласие/стирание в хабах не менялись.
- **Клинический ревьюер-человек** не заменялся агентом: формулировки и источники сверены по `docs/DIAGNOSTIC-STUDIO-RESEARCH-2026-12-28.md`; спорные
  пороги не добавлялись («нет данных»).
- **Отчёт/ICS:** `printHtmlApk` на web открывает окно печати (при блокировке попапа — шаринг текста), в APK сохраняет `.html` + Share; `.ics`/JSON/CSV —
  через `saveTextFileApk`/`saveCsvApk` (BOM снимается для `.ics/.json`).
- **3D-слой студии** не добавлялся отдельным вьюером (только deep-link): новых GLB/WebGL-контекстов в студии нет — бюджет RAM/FPS не затронут.
