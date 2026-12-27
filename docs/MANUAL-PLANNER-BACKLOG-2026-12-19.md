# Ручной планировщик — полный перечень остатка (после волн 19–20, 2026-12-19)

> **Статус на 2026-12-21 (волна 22):** остатки §14 после волны 21 закрыты — Prep: позирование/недельные чек-ины
> (`he_prep_posing_v1`/`he_prep_week_checkins_v1`), печать/ICS/JSON и варианты Prep-плана (`he_manual_prep_variants_v1`),
> async-сборка (`buildPrepCycleAsync`/`buildPrepSeasonAsync` + sync-fallback); калибровка весов — явная кнопка
> «Сохранить в профиль» (`settings.training.workMaxByExercise`, только по клику); travel — диапазон недель N–M (один
> undo); execution corrections — структурные ROM-флаги (`pauseSeconds`/`stretchPhase` → `RuntimeExercise`); BB
> deep-link в `volume_hub` с `division='bb'` (глобальный хаб популяционный); 11 legacy-файлов приведены к Prettier
> отдельным коммитом `3f06a83f1`. Добавлены фичи: визуализация недельного MEV-протокола (график/сводка/проекция),
> пресеты и «дельта» Prep-применения, экспорт/варианты Prep, диапазон travel, e2e-проверки новых карточек. Детали и
> финальные проверки — `docs/MANUAL-PLANNER-AUDIT-2026-12-16.md`, §14 и «Волна 22».
> **Хвосты (2026-12-21):** отображение ROM-флагов в `SessionPlayer` (`data-pl="ex-rom"`, тест
> `session-player-rom-hint.test.tsx`); `bb-hub-volume-tab.tsx` приведён к Prettier; push в `origin/main` и
> CI-прогон (M-R1): CI Pipeline на `44acc5c6b` — `success`, `android-apk` workflow без публикации — `success`.
>
> **Финал 22.12.2026:** §14/backlog закрыты полностью; закрыты оставшиеся предсуществующие красные тесты (9 файлов /
> 11 тестов), date-rot/флейки (`pl-runtime-anchor`, `pl-runtime-events`, `widget-sync-serial`) и глобальный
> CI-блокер (`complete-program-library.engine.ts`, `6875b3fe7`); проверки и итоги — «Финал 22.12.2026» в
> `docs/MANUAL-PLANNER-AUDIT-2026-12-16.md`.
>
> **Повторный прогон 22.12.2026 (14:03):** `main` `3d0e28133` → наши `1015a2354` (ARM ru-plural: хеджи → `ruCount`/
> словари) и `9eed2ad95` (стабилизация `profile-diaries-audit.test.tsx`); CI Pipeline и `android-apk`
> (`version=3.0.45`, `publish=false`) на `9eed2ad95` — `success`; подробности — «Повторный прогон 22.12.2026 (14:03)»
> в аудите.

> **Статус на 2026-12-20 (волна 21):** весь перечень ниже закрыт волной 21 (детали и проверки —
> `docs/MANUAL-PLANNER-AUDIT-2026-12-16.md`, «Волна 21»). Итог по пунктам:
> - **M-B1** — закрыто: `pl-effective-plan.test.ts` исправлен (ключи `edits` по кумулятивному индексу подхода),
>   14/14 passed.
> - **M-B2 / M-P1** — закрыто: `key={program.meta.id}` combat-`ArmEditor`; шаг редактора сохраняется при замене
>   программы; регрессионные тесты в `manual-mev-calibration-ui.test.tsx` и `manual-wave21-pro-tools-ui.test.tsx`.
> - **M-B3** — закрыто: Quality Hub (`deriveV2InputFromProgram` + `calVersion`) и `VolumeOptimizerTab`/`VolumeHub`/
>   `PlannerToolsPanel` + опциональный `landmarksFor` в volume-движках (BB — персональные, PL — популяционные);
>   `plan-quality-score`/`getPerMuscleMrvFromLevel` — флаги `useCalibration`/`cal`; `SplitGenCard` — комментарий-исключение.
> - **M-B4 / M-P2 / M-P3** — закрыто: confirm сброса личного MEV, синхронизация карточки (`storage`/`focus`/
>   `visibilitychange`/событие/`refreshKey`), бейджи MEV/MAV/MRV + дневник/окно + полный `notes` в `<details>` (390px).
> - **M-F1 / M-F2 / M-F3 / M-F4 / M-F6** — закрыто: CI-шаг `E2E_USE_DIST=1 npm run e2e:manual` (preview-прогон OK);
>   `npm run test:manual` (236 файлов / 3313 тестов до фикс-раунда → 247 файлов / 3465 тестов passed после
>   фикс-раунда); полный `npm test` — 2755 файлов / 33873 теста:
>   `2727 passed` / `24 failed` (30 failed tests), из них 2 наших zone-файла `cycle-catalog-*` (ARM-локализация
>   `kta_singles` → «Синглы KTA…») исправлены и passed, остальные 22 файла / 24 теста — чужие/предсуществующие зоны
>   (support/labs/arm-prep source-guards/cardio/profile/калькулятор/нативные); e2e-проверка MEV-карточки stateless;
>   3 legacy-файла приведены к Prettier.
> - **M-F5** — закрыто ядро всех 5 PRO-инструментов в ручном BB/hybrid-контуре (travel, execution corrections,
>   калибровка весов, prep-cycle/prep-season, недельный протокол MEV) с карточками, интеграцией (уникальные
>   key-префиксы `mev-weekly-`/`prep-`/`pro-tools-` + `program.meta.id`) и тестами; вне критериев паритета остались
>   расширения (позирование/чек-ины prep, PDF/ICS/JSON prep, async prep-worker, сохранение весов в профиль, диапазон
>   недель в travel) — см. §14 аудита.
> - **M-F7** — закрыто: §14/backlog синхронизированы.
> - **M-R1** — push не выполнялся (по условию; `main` впереди `origin/main` из-за чужих незапушенных коммитов).
> - **M-R2** — закрыто: debug APK пересобран (`cap sync` OK, `gradlew assembleDebug` BUILD SUCCESSFUL, 138.9 МБ),
>   эмулятор `bbh_api36` (headless): CDP-смоук `[apk-smoke:wave21] OK` — хаб/бэкап (open/drop idle/input/hint, min 44px),
>   экспорт-панель (7 кнопок min 44px, Escape+фокус), «Недели» (MEV-карточка population 44/44, новые карточки,
>   overflow 0, ключ пуст), недельный MEV start→finish→бейджи `Грудь: MEV 6 · MAV 11 · MRV 15`→confirm-сброс→population,
>   таблица плана (8 табов, 1 selected), 0 page/console errors; скриншоты `apk-wave21-*.png` в `%TEMP%\opencode`.
> - **M-R3** — `reviewer` (первый проход — `fix-first`: P1 embedded-hybrid Prep, P2 pct-веса / strict sync /
>   `VolumeOptimizerTab` default, P3-доборы — все исправлены и покрыты тестами); повторный `reviewer` — `ok`
>   (уникальные key-префиксы, travel legacy `%1RM`, доки); финальный `verifier` — `PASS` (полный `type-check` exit 0,
>   0 ошибок; 2 файла / 26 тестов; артефакты свежие).

> **Область:** только ручной планировщик BodyBuildHealth (хаб, визард, редактор BB/hybrid/PL/ARM/COMBAT,
> движки `manual-constructor`/`user-program`/`volume-landmarks`/LMS-оверлей, MEV-калибровка для ручного
> ББ/hybrid-контура, бэкап, экспорт/печать, `e2e/manual-planner-smoke.mjs`). Другие направления (TA/Strong,
> ARM-планировщик, профиль, питание) ведутся параллельными сессиями и в этот перечень не входят.
>
> **Статус на 2026-12-19 (после волн 13–20).** Волны 19–20 закоммичены: `0a211ece3` (25 файлов,
> `+3493/−142`, включая волну 19 — защиту чекпоинтов/бюджет бэкапа/строгий PL DnD payload — и волну 20 —
> MEV-калибровку в ручном контуре, `e2e:manual`, drag&drop бэкапа). История волн 13–20 — в
> `docs/MANUAL-PLANNER-AUDIT-2026-12-16.md` (§13–§15 и сводка «Волна 19»/«Волна 20»).
>
> **Проверки на момент отчёта:** целевой vitest — 86 файлов / 1073 теста passed (`VITEST_EXIT=0`; после
> 2 финальных тестов движка `manual-mev-calibration.test.ts` — 33 passed); полный `npm run type-check` — exit 0
> (0 ошибок); `npm run verify:apk-design` — OK; `npm run e2e:manual` — OK (`vite dev`, 0 page/React errors);
> `prettier --check` по 22 файлам и доку — clean (кроме 3 legacy-файлов, см. M-F6); `git diff --check` — exit 0.
> Финальный `reviewer` — `ok (ship)`, финальный `verifier` — `PASS`.
>
> Приоритеты: **P1** — красный тест/баг, ломающий основной поток или проверяемость; **P2** — заметная недоделка,
> честностная дыра или внедрение; **P3** — edge/косметика/UX-долг/техгигиена. Формат: ID · факт (файл) ·
> что сделать · критерий приёмки.

---

## 1. Открытые баги и красные тесты (исправить)

- **M-B1 (P1) · Красный тест `pl-effective-plan.test.ts` — `plVolumeLandmarks` после оверлея.**
  `src/engines/lms/__tests__/pl-effective-plan.test.ts:136-155` («plVolumeLandmarks пересчитывается после
  оверлея (не остаётся от исходного плана)»): `expect(out.plVolumeLandmarks!.some((l) => l.status === 'under'))`
  падает на строке 154. Подтверждено 2026-12-19: `Test Files 1 failed (1)`, `Tests 1 failed | 13 passed (14)`.
  Причина-кандидат (по коду): тест строит ключи `edits` по номеру work-set **блока** (`flat += 1`), а
  `applyPLEffectiveOverlay`/`applyDay` (`src/engines/lms/lms-effective-plan.ts:34-36,105-111`) адресуют блок по
  кумулятивному индексу **подхода** (`flatSetIndex += ws.sets`), как в соседнем тесте «flattened set index»
  (`:52-65`). Поэтому в тесте режется только первый блок каждого упражнения, объём остаётся высоким и статус
  `under` не возникает. → Сначала исправить построение ключей в тесте (учитывать `ws.sets`), прогнать; если и при
  корректных ключах `under` не появляется — чинить пересчёт `plVolumeLandmarks`/`getPLVolumeLandmarks`
  (`src/engines/lms/lms-builder.engine.ts:3171-3197`) или сверять ожидание с каноном статусов. **Критерий:**
  `pl-effective-plan.test.ts` 14/14 passed, полный `npm test` в зоне LMS/ручного PL — без красных.
- **M-B2 (P2) · `combat`-ветка `ArmEditor` без `key`.** `ProgramEditorView.tsx:6611-6617`: у `BBEditor`
  (`:6595-6596`) и `arm`-`ArmEditor` (`:6604-6605`) есть `key={program.meta.id}`, у `combat`-`ArmEditor` ключа нет →
  при замене combat→combat (или arm↔combat) локальный UI (`expandedWeekIdx`, `showAllWeeks`, `weekUiCacheRef`,
  раскрытые дни/поиск) не сбрасывается. → Добавить `key={program.meta.id}` на combat-ветку. **Критерий:** тест
  замены combat-программы (по аналогии с BB→BB в `manual-mev-calibration-ui.test.tsx`) и сохранение 2-й недели
  после калибровки.
- **M-B3 (P2) · Остаточные потребители популяционных `getVolumeLandmarks` в ручном UI.**
  Персональные MEV из `he_bb_mev_calibration` сейчас не видны в:
  `quality-hub-helpers.ts:255` (данные Quality Hub по выбранной программе), `plan-quality-score.ts:35`
  (оценка `weeklySets`), `program-types.ts:57` (`getPerMuscleMrvFromLevel`), `VolumeOptimizerTab.tsx:282,300`,
  `SplitGenCard.tsx:210` (`getVolumeLandmarks('intermediate', g)`). `BulkApplyCard.tsx:89` использует таблицу только
  для валидности опций специализации — там популяционные ориентиры уместны. → Аудит потребителей: для BB/hybrid
  перевести на `manualLandmarksFor(level, muscle, cal)` (и прокинуть `calVersion`/перерисовку после калибровки),
  для PL/ARM/COMBAT оставить `getVolumeLandmarks`; либо явно задокументировать исключения. **Критерий:** Quality Hub
  и объёмные панели BB отражают персональные MEV после калибровки/сброса; новые тесты + существующие зелёные.
- **M-B4 (P3) · Сброс личного MEV без подтверждения.** `MevCalibrationCard` сбрасывает калибровку по клику
  «🗑 Сбросить» без confirm-диалога (в бэкапе/импорте разрушающие действия подтверждаются). → Продуктовое
  решение: добавить подтверждение (как в `ManualBackupCard`) или оставить как есть, зафиксировав в аудите.
  **Критерий:** тест на выбранную политику.

---

## 2. Внедрить и доработать (P2)

- **M-F1 (P1/P2) · CI-шаг `e2e:manual` + проверка preview-пути.** В `.github/workflows/ci.yml:47-52` шаг
  «Run Playwright E2E smokes (BB-Auto, Nutrition, TA-Strong)» запускает `e2e:bb-auto`, `e2e:nutrition`,
  `E2E_USE_DIST=1 npm run e2e:ta-planner`, но `e2e:manual` — нет (на 2026-12-19 `ci.yml` без чужих правок, можно
  добавлять). Сначала прогнать `E2E_USE_DIST=1 npm run e2e:manual` локально (сейчас смоук проверен только в
  `vite dev`; путь `vite preview`/`dist` для `styles-native.css` в смоуке не проверялся). → Добавить строку
  `E2E_USE_DIST=1 npm run e2e:manual` в шаг, обновить название шага. **Критерий:** preview-прогон OK, CI-шаг
  добавлен, порт 4182 освобождается.
- **M-F2 (P2) · npm-скрипт `test:manual` (по образцу `test:ta`).** В `package.json` есть `test:bb`, `test:ui`,
  `test:core`, `test:ta`, но нет скрипта для зоны ручного планировщика; широкий регресс сейчас гоняется вручную
  чанками (`manual-constructor`/`user-program`/`lms`/`volume-landmarks` + `TrainingScreen_parts` manual/planner
  тесты). → Добавить `"test:manual"` (single-fork, `--max-old-space-size=8192`, как `test:ta`) и при желании
  CI-шаг. **Критерий:** скрипт зелёный (после M-B1), состав зоны зафиксирован в аудите.
- **M-F3 (P2) · Полный `npm test` и фиксация базовой линии.** После M-B1 прогнать полный `npm test` (не только
  целевые 86 файлов) и зафиксировать результат в аудите; сейчас полный прогон не гонялся, известен один красный
  тест (M-B1). **Критерий:** полный прогон exit 0 или явный список посторонних красных с владельцами.
- **M-F4 (P2) · Расширить `e2e/manual-planner-smoke.mjs` на карточку MEV.** Сценарий покрывает хаб/экспорт/
  quick-add/поиск по неделям/таблицу/возврат/импорт CSV/APK-симуляцию панели экспорта, но не проверяет карточку
  «🎯 Личный MEV» на шаге «Недели» (наличие `[data-manual-mev-calibration]`, кнопки ≥44px, состояние
  «популяционные» без калибровки). → Добавить лёгкую проверку карточки в сценарий (без записи калибровки, чтобы
  смоук оставался stateless) или отдельный безопасный блок с очисткой ключа. **Критерий:** `npm run e2e:manual`
  OK, 0 page/React errors.
- **M-F5 (P2) · Перенос PRO-инструментов ББ-авто в ручной контур (оценки из §14 аудита).**
  1. **prep-season/prep-cycle** (`bb-prep-cycle.engine.ts`, ~1.5k строк + многошаговый UI под соревнования/
     питание — **L**);
  2. **travel-адаптация** (`bb-gym-profiles.engine.ts` работает над `BBPlan`/снапшотами, ручной редактор хранит
     `UserWeek` — нужен безопасный адаптер — **M+**);
  3. **execution corrections** (`bb-execution-corrections.engine.ts` — источник `BBDiagnosticsHub`/
     `he_bb_execution_corrections`, в ручном редакторе без хаба ценности нет — **M**);
  4. **калибровка весов** (`bb-weight-calibration.engine.ts` — другой shape `BBPlan`/`workMaxByExercise`, риск
     двойного масштабирования — **M+**);
  5. **недельный визард-протокол MEV** (UI-эталон `bb-step-params.tsx:491-541`) — вне ручного контура; в ручном уже
     есть дневниковая MEV-калибровка (волна 20), добавлять только по продуктовому запросу (**M**).
  **Критерий:** каждый перенесённый инструмент — паритет с ББ-авто по данным/формулам, тесты, честные подписи,
  без дублирования хранилищ.
- **M-F6 (P3) · Prettier-хвост ручного UI.** `ProGuardPanels.tsx`, `editor-panels/tools.tsx`,
  `program-editor-context-panels.tsx` не Prettier-совместимы с HEAD (проверено по `git show HEAD:`); правки волн
  20 точечные, без `--write`. → Отдельный формат-коммит по зоне (или явный `.prettierignore` с пометкой) — после
  согласования, чтобы не раздувать функциональные диффы. **Критерий:** `npx prettier --check` по зоне ручного
  планировщика зелёный (или файлы в ignore с причиной).
- **M-F7 (P3) · `docs/MANUAL-PLANNER-AUDIT-2026-12-16.md` — поддерживать актуальным.** После каждой волны
  дописывать раздел и цифры проверок; §14 «Что осталось» синхронизировать с этим backlog-доком (закрытые пункты
  переносить в «Закрыто волной N»). **Критерий:** нет противоречий между §14 и backlog-доком.

---

## 3. Продуктовые решения / UX-мелочи (P3)

- **M-P1 · Смена шага при замене программы.** `ProgramEditorView` при смене `program.meta.id` сбрасывает шаг на
  «Профиль» (pre-existing эффект; в тесте BB→BB пришлось удерживать шаг через `stepOverride`, иначе `BBEditor`
  размонтируется). → Решить: оставаться на текущем шаге при замене программы (если он валиден для направления) или
  явно задокументировать поведение; тест на выбранную политику. (Связано с M-B2.)
- **M-P2 · `MevCalibrationCard` — синхронизация при внешнем изменении калибровки.** Карточка читает
  `localStorage` в `useState` при маунте; если калибровка изменится в другом месте приложения (например, ББ-авто
  в другой вкладке/экране), до ремоунта карточка покажет прежнее состояние. → По желанию: слушать `storage`/
  обновлять при фокусе или зафиксировать «один редактор — один владелец калибровки». **Критерий:** тест, если
  меняем поведение.
- **M-P3 · MEV-карточка: расширить читаемость.** Сейчас бейджи показывают только `MEV` по 10 мышцам и первую
  строку `notes[0]`. → Опционально: показывать MAV/MRV, число свежих тренировок/окно и полный список notes в
  сворачиваемом блоке (без перегруза 390px). **Критерий:** UI-тест + 390px без overflow.

---

## 4. Релиз, среда, независимая проверка

- **M-R1 · Пуш и CI.** `main` впереди `origin/main` (локальные коммиты нескольких сессий, включая наш
  `0a211ece3`); пуша не было. Пушить только по отдельной команде пользователя и только согласованные коммиты;
  чужие незакоммиченные файлы в дереве не включать.
- **M-R2 · APK/эмулятор-смоук ручного планировщика.** В волнах 19–20 реальный WebView-прогон не выполнялся
  (e2e — headless Chromium 390×844). JDK 21/SDK/эмулятор на машине есть (навык `android-emulator`, образ
  `bbh_api36_google`): после сборки debug APK проверить карточку MEV (бейджи/кнопки 44px), drag&drop бэкапа
  (на APK основной путь — кнопка выбора файла), панель экспорта, таблицу плана. Release-APK/IPA — только CI.
- **M-R3 · Независимое ревью широкой зоны.** Финальные `reviewer`/`verifier` прошли по целевым файлам волны
  19–20 (86 файлов целевого прогона); после M-B1/M-B3 — повторить `reviewer` + `verifier` по затронутым файлам.

---

## 5. Как проверять после каждого пункта

```
npm run type-check
node --max-old-space-size=3072 ./node_modules/vitest/vitest.mjs run <файлы> \
  --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1
npm run verify:apk-design
npm run e2e:manual            # и E2E_USE_DIST=1 npm run e2e:manual перед CI-шагом
npx prettier --check <изменённые файлы>
git diff --check
```

- Факты (MEV/MAV/MRV, дозы, пороги, цитаты) — только из источника; нет источника — «нет данных».
- После TypeScript-правок — `npm run type-check`; после поведения — целевые тесты; после UI/APK-разметки —
  `verify:apk-design`; e2e-смоук — `npm run e2e:manual`.
- APK-пункты — по навыку `android-emulator`; Release — только `.github/workflows/android-apk.yml`/`ios-build.yml`.

---

## 6. Аудит 27.12.2026 (06:30, /max) — 15 находок закрыто

Read-only аудит HEAD `390827bbb` (сессия `ses_d7c042899ffe1KQUggGZ0yy5Yn`) + ревью/верификация 27.12.2026.
Закрыты все 15 находок (P1 №1, P2 №2–10, P3 №11–15) и P2/P3 ревьюера — подробно в
`docs/MANUAL-PLANNER-AUDIT-2026-12-16.md` §17:

1. Клон 8-дневных программ библиотеки (`split_8day_advanced`, `women_glutes_8day`) снова сохраняем: `daysPerWeek` clamp 1..7,
   rest-сессии пустые (не блоки с 0 подходов), `phase` из канона.
2. Hybrid-сплит в редакторе валидируется по ББ-дням (`hybridBbDays`), а не по сумме ПЛ+ББ.
3. Авто-заполнение hybrid после `powerbuilding4` держит 4 ПЛ + 2 ББ = 6 дней (не 7).
4. HTML/PDF-экспорт экранирует все интерполяции; `week.week`/`meta.cycleLength` валидируются (легаси без `week` не ломается).
5. Hybrid форма 2 публикуется: пустые `bbWeeks` — из цикла (blank-стартер без `sessionIndices` не публикуется);
   непустые `bbWeeks` — объединённые ББ+ПЛ дни недели.
6. Замена упражнения в плеере обновляет `token` sidecar `he_pl_runtime_src` — авто-переход недель жив.
7. «VBT→кг» получает имя упражнения блока (bench/deadlift-профиль).
8. `%1RM = 0` / скорость `0` = «не задано» в экспорте (CSV/XLSX/HTML) и импорте — round-trip больше не ломается.
9. Deload BB-билдера не применяется дважды (`deloadApplied`), RIR +2 только при первом применении.
10. JSON тренеру и volume summary непустые для custom-PL и LMS PL.
11. PL «Итог»: «Упражнений» считает упражнения (а не дни) для custom-PL/LMS/hybrid.
12. `ProgramStrengthScore` не показывает `NaN/100` при неделе без сессий.
13. «Копировать RIR/темп/отдых/холд с 1-го» копирует и `rir`.
14. Hybrid CTA «пустая ББ-часть» ставит дни по `trainingDayForIndex` и верное число ББ-дней.
15. Тач-цели «?»/dismiss/CTA/PL-хелперов подняты до 44px.

Проверки: `npm run type-check` (tsgo) — exit 0; `npm run test:manual` — 260 файлов / 3670 тестов, exit 0; новые
регрессионные тесты (5 файлов, 68 тестов) — passed; prettier — чисто; `verify:apk-design`/`verify:apk-ci` — OK;
`npm run build` — exit 0; `E2E_USE_DIST=1 npm run e2e:manual` — OK; `reviewer` + `verifier` (PASS).
