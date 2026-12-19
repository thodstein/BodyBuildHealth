# Планировщик ТА/стронга — волна 22: закрытие оставшихся follow-up (F-5-остаток, F-7 UI, B-7 meta, B-27 визуальный прогон) (2026-12-20)

> Цель: после коммита волн 19–21 (`59ba4f4c9`) закрыть все оставшиеся follow-up из `docs/TA-PLANNER-BACKLOG-2026-12.md` §6.4:
> единая event-политика тоннажа в оставшихся собственных формулах (`plan-io`/`plan-library`/`ta-plan-audit`),
> расширение суперсета до 3+ через UI (`superset-add-next`), сохранение пользовательских полей проекционных
> mock-карточек после погасания/пересборки (`*ProjectedMeta`), визуальный прогон 390×844/1440×900 (B-27) со скриншотами.
> Источники: существующие движки/справочники репозитория; новых медчисел/внешних фактов не добавлялось.
> Волна 22 закоммичена — `173ecff29` (17 файлов, +1605/−131; пуш не выполнялся). Волны 19–21 закоммичены — `59ba4f4c9`.

## 1. Что сделано

### 1.1. F-5 residual · единая политика event-тоннажа (W22)

- `strength-sport-plan-io.engine.ts`: `sumWeekTonnage` и `importPlanCsv.totalTonnage` переведены на
  `plannedTonnageForExerciseSS` (event-сеты → 0 силового тоннажа, сеты не меняются); при синтезе legacy `workSets`
  переносятся exercise-level `distanceM`/`timeCapS > 0`, чтобы legacy event-упражнение не попало в тоннаж;
  `convertPlanWeights` конвертирует `mockMeetProjectedMeta.entryTotalKg` (kg↔lb), `strongmanMockProjectedMeta` сохраняется.
- `strength-sport-plan-library.engine.ts`: `compareSSPlans.totalTonnageKg` — приоритет конечного `wk.totalTonnage`,
  иначе сумма через `plannedTonnageForExerciseSS`; `totalSets`/`topWeightKg` не изменены.
- `strength-sport-ta-plan-audit.engine.ts`: тоннаж упражнения через `plannedTonnageForExerciseSS` (event-сеты = 0);
  `totalSets`/сеты/покрытие фаз не изменены. (Файл при правке отформатирован Prettier — в diff есть форматный шум
  существующего кода.)
- Тесты: `ss-wave22-followups.test.ts` (JSON legacy/fallback + CSV-импорт, `compareSSPlans`, `auditTAPlan`, сеты не
  изменились; обычные планы — прежние значения).

### 1.2. F-7 UI · расширение суперсета до 3+ через UI (W22)

- `StrengthSportPlanView.tsx`: `handleAddNextToSuperset` + кнопка `data-ss="superset-add-next"` («⛓+ В суперсет», `type="button"`,
  `minHeight: 44`, `aria-label="Добавить следующее упражнение в суперсет {A|…}"`) — только у упражнения в группе;
  disabled с причиной в `title`: «Нет следующего упражнения» / «В суперсете уже максимум 4 упражнения» /
  «Следующее уже в суперсете» / «Следующее упражнение уже в другом суперсете»; клик — `linkSupersetWithNext` с
  occurrence, undo/`commitWholePlan`/pending-квота/`doMsg` как у `handleToggleSuperset`; после успеха бейджи
  `superset-badge` обновляются у всех участников группы.
- `ss-apk-controls.test.ts`: маркер `superset-add-next` добавлен в матрицу `WAVE_CONTROLS` (58→59 маркеров: 49 кнопок +
  10 полей; guard зелёный).
- Тесты: `ss-wave22-superset-add-ui.test.tsx` (5) — расширение группы до 3 (sg1, бейджи у 3, undo), disabled-причины
  (последний/лимит 4/чужой суперсет/не в группе), occurrence-дубль, `superset-toggle` unlink, отказ квоты (`onUpdatePlan → false`)
  с честным сообщением «не сохранён» и штатным повтором.

### 1.3. B-7 · сохранение пользовательских полей mock-проекции (W22)

- `strength-sport.types.ts`: новые типы `StrengthSportMockMeetProjectedMeta` (`note?`, `strategy?`, `entryTotalKg?`) и
  `StrengthSportStrongmanMockProjectedMeta` (`note?`, `strategy?`, `eventIds?: string[]`), поля плана
  `mockMeetProjectedMeta?` / `strongmanMockProjectedMeta?` (JSON-примитивы/массив строк; явная mock-неделя meta не
  создаёт/не меняет).
- `strength-sport-derived.engine.ts`: helpers `mergeMockMeetMeta`/`mergeStrongmanMockMeta`; при каждом обновлении
  проекции (non-null и погасание в `null`) пользовательские поля сохраняются в `*ProjectedMeta`; пересборка из `null`
  (и обычный пересчёт) берёт `strategy`/`entryTotalKg` (TA) и `strategy`/`eventIds`/`note` (SM) из meta с приоритетом над
  `inputSnapshot`; явная mock-неделя meta не трогает; разминка в non-null ветке по-прежнему переносится при совпадении
  opener (после `null` пересобирается `buildMockMeet`; в meta не хранится — задокументировано в коде).
- Тесты: TA/SM meta через `null → restore`, приоритет meta над `inputSnapshot`, изменение `workMax` (параметры из meta),
  явная mock-неделя, JSON kg/lb и storage save/load roundtrip.

### 1.4. B-27 · визуальный прогон 390×844 / 1440×900 (Playwright, лид)

- Временный скрипт (вне репозитория, удалён после прогона) поднял `vite` dev, прошёл путь
  Тренинг → Планировщик → Стронг+ТА → «4 Сплит» → «Собрать план» и снял **12 скриншотов** (2 вьюпорта × 6 состояний:
  план, панель «＋ Упражнение», панель копирования упражнения, режим «Из другой сессии», редактор `phaseTitle`, панель
  импорта журнала в «Прогрессе по журналу») в `C:\Users\thods\AppData\Local\Temp\opencode\wave22-visual\` (+ `report.json`).
- Результаты: на 390×844 во всех проверенных состояниях (`plan`, `add-exercise`, `copy-source`, `phase-title`,
  `log-import`) горизонтального overflow нет (offenders `[]`, `rootScrollWidth === rootClientWidth === 366`);
  page errors — 0, фатальных console-ошибок React — 0; на 1440×900 панели/кнопки выровнены (flex-wrap шапок недели/дня,
  чипы каталога с disabled-причинами и подсказкой «Показаны первые 12 — введите запрос…», панель копирования с
  группировкой/фильтром/источником). Визуальных дефектов не выявлено.
- (Локальный запуск без бэкенда может показать `#he-boot-watchdog` после auth-таймаута — в скрипте убран через
  `evaluate`, как описано в AGENTS-MEMORY; на приложение не влияет.)

### 1.5. Тесты, CI, документация

- Новых тест-файлов волны 22 — 2 (`ss-wave22-followups.test.ts`, `ss-wave22-superset-add-ui.test.tsx`); CI-шаг «Run
  TA/Strong planner regression tests» расширен со 117 до **119** файлов.
- Итог зоны: движковых модулей **183**, engine-тестов **204**, UI-файлов **34** (29 `.tsx` + 5 `.ts`), UI-тестов **104**;
  полный прогон зоны — 308 файлов (число тестов — §2).
- `docs/TA-PLANNER-BACKLOG-2026-12.md` §6.4 обновлён (F-5-остаток/B-7/F-7-UI/B-27 закрыты; остались только осознанные
  решения F-9/F-15/T-3/E-1 и задокументированные ограничения).

## 2. Проверки (финальный снапшот волны 22)

- `npm run test:ta` — **308 файлов / 3792 теста passed**, exit 0 (лог `wave22-ta-final2.log`).
- `npm run type-check` — **exit 0**, 0 ошибок (лог `wave22-tsc2.log`).
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — `OK (vite dev): TA plan flow ... passed, 0 page/React errors.`, exit 0
  (лог `wave22-e2e2.log`).
- Prettier по **17** изменённым/новым файлам зоны и доков (11 кода/конфига + 6 доков) — `All matched files use Prettier code style!`;
  `git diff --check` — 0.
- Независимый `reviewer` (волна 22): **Ship** — P0/P1/P2 нет; 3 P3 (legacy `storage.migratePlan` — event-поля/тоннаж;
  устаревшие пункты доков; тест отказа квоты `superset-add-next`) закрыты. Независимый `verifier`: **PASS по существу** —
  зона 17 файлов (11 кода/конфига + 6 доков), `test:ta` 308/3792/EXIT 0, `type-check` exit 0, APK/workflow/e2e OK,
  независимый прогон `ss-wave22-*` + `ss-apk-controls` + `strength-sport-storage` — 37/37 passed, счётчики 183/204/34/104/308
  и CI 119 сходятся, `wave22-visual/report.json` (12 shots, overflow 0, pageErrors 0); 9 второстепенных неточностей доков
  (числа/логи/даты/ссылки) исправлены после отчёта.

## 3. Осталось / осознанные ограничения

- Осознанные решения (не дефекты, отдельные волны/решения): F-9 repeating weeks (крупный дизайн поверх periodized-модели),
  F-15 i18n RU/EN (продуктовое решение, как BB-Auto RU-only), T-3 рефакторинг крупных файлов (`StrengthSportConstructor`
  ~7000+ строк и др. — рискованная отдельная волна с полным `test:ta` до/после), E-1 Robi/BVDG/официальные рекорды
  («нет данных» до проверяемого источника), E-2 CV/облако/LLM, E-3 глубокие wearable, E-4 подписки/«AI»-ярлыки,
  E-5 симулятор стронга (эвристика).
- Задокументированные технические ограничения: B-7 — кастомная разминка проекции TA после погасания в `null` не
  хранится в meta (контракт meta — `note/strategy/entryTotalKg`; в non-null пересчёте перенос при том же opener сохранён);
  B-25 — sig-маркер движка по-прежнему только от содержимого плана (UI честно показывает устаревание по `factSig`);
  F-5 — ACWR из внешнего дневника event-единицы не использует; event-записи не входят в силовой тоннаж/e1RM/весовые PR
  (единая политика в aggregates/plan-history/session-runner/log-progress/plan-io/plan-library/ta-plan-audit).
- Справочники техники 31/99 и 22/99 (остальные честно `null`); калибровка ПМ advisory; `safety.caution` консервативно
  блокирует; MeetDay reload не вычитает простой; предсуществующие 5 чужих BB source-guard падений на неизменённых файлах
  HEAD; untracked `tsc-out.txt` в корне — чужой.
- Волна 22 закоммичена — `173ecff29` (17 файлов, +1605/−131; пуш не выполнялся); волны 19–21 закоммичены — `59ba4f4c9`.
