# Студии «Интеллекта тренировки» — отчёт о реализации (30.12.2026)

## Волны и коммиты

| Волна | Коммит | Что вошло |
|---|---|---|
| 0 | `82d193f51` | Реестр `training-studios.ts` (6 студий, 12 разделов, алиасы, поиск), 4 новых `TrainingTab`, тесты 58; мастер-план ревизии 4, исследование, provenance, макет |
| 1 | `ed88d9804` | `TrainingStudio.css` (Training Ledger), `StudioKit.tsx`, `TrainingStudioHub.tsx`; роутинг `goTab` / `training-open-tab` через резолвер, удаление двойной навигации; тесты hub/routing, обновлены training-native/bb-volume |
| 2 | `e9b65f272` | Студия нагрузки: редизайн «Пульт» и «Сила»; движки `return-to-training`, `weekly-review`, `load-heatmap`, `strength-profile`, `strength-history`; UI `CheckInSheet`, `StudioExplainSheet`, `StudioLoadExtras`, `StudioStrengthExtras`; фичи L-P1/P2/P3/P5/P6, L-S1–S6 |
| 3 | `647dd9c2c` | Редизайн «Объём»/«Качество»/«Периодизация»; движки `progression-dsl` (без eval), `quality-diff` (diff+undo), `workout-import`; UI `StudioVolumeExtras`, `StudioQualityExtras`, `StudioPeriodizationExtras`; фичи L-V1–V8, L-Q1–Q4, L-Pd1–Pd6 |
| 4 | `ecbf6b909` | Студии «Упражнение» и «Суставы»: каталог v2 из free-exercise-db (897 записей, Unlicense) в `src/data/exercise-catalog-v2.json`; движки `exercise-catalog-v2`, `custom-exercise-store`, `exercise-prescription-v2`, `joint-symptom-log`, `protocol-scheduler`, `test-battery`, `joint-report`; UI `ExerciseDetailPage`, `CustomExerciseSheet`, `TempoPacerV2`, `StudioJointsExtras`; дневник симптомов, протоколы, тесты, отчёт |
| 5 | `4c8ba7b33` | Студия «Восстановление»: движки `weekly-checkin`, `micronutrient-report`, `patterns`, `kidney-view-model` (KDIGO 2024 presentation-only), `peri-suggestions` (ISSN 2021), `supplement-timeline`; UI `StudioWeeklyExtras`, `StudioKidneyPeriExtras`, `StudioProteinKidneySection` (+ PlanCtx-мост), `StudioPeriMealSection` (симметричная пара до/после на `computePeriWorkoutNutrition`/`resolvePeriBudget`), `StudioRecoveryMetabolicSection`; редизайн `MixHub`/шапки `MetabolicHub`/`ProteinKidneyPanel`; фичи R-01–R-11 |
| 6 | `8860301b4` | Дашборд-реестр 6 студий (поиск по 12 разделам/keywords, избранное/недавние v2 + миграция v1, спорт-фильтр, умные действия, копия «6 студий · 12 калькуляторов»); фикс `labSelectedCount`; `ImportWizard` (CSV Strong/Hevy/FitNotes, дедуп, undo) и `NaturalLanguageSetInput` (shorthand `100x8@9`) + движок `training-nl` |
| 7 | `dad89a8b7` | Фикс `Note tone` в ImportWizard, обновлён `arm-lifting-nav` под реестр студий, добавлены недостающие UI-тесты волн 2/5, обновлены provenance и память агентов |

## Проверки

- `npx vitest run` по новым движкам/UI/студиям: **41 файл, 612 тестов — passed** (волны 0–6).
- `npx vitest run` по ключевым регрессиям: `intelligence-hub` (43), `intelligence-hub-apk` (6), `strength-hub-modes` (5), `volume-shared-input` (11), `plate-calc-contexts` (6), `plate-calc-units` (5), `taper-hub-pro` (21), `taper-planner-tab` (6), `quality-actions` (7), `calc-quality-tab` (2), `mix-hub-shell` (4), `mix-diary-section` (6), `protein-kidney-panel` (19), `protein-kidney-tolerance` (50), `planner-wave5-peri-workout` (29), `metabolic-hub-structure` (17), `metabolic-hub-modes` (4), `metabolic-hub-honesty` (10), `training-native` (8), `rest-hooks-native` (68 ранее), `biomechanics-lab-hub` (29), `diagnostic-studio-model` (6), `arm-lifting-nav` (5), `lab-exercise-ui` (15), `tempo-tab` (7), `joint-master-card` (1) — passed.
- `npm run verify:apk-design` — OK (`[check-apk-markers] OK: all APK design markers in place.`).
- `npx tsgo --noEmit` — в изменённых/новых файлах **0 ошибок**; в репозитории остаются предсуществующие ошибки в чужих WIP-файлах (`DesktopChrome.tsx`, `BiomechanicsLabHub.tsx`, `BiomechanicsVideoPanel.tsx`), не связанных с задачей и не входивших в коммиты.
- `npx prettier --check` по новым файлам — clean.
- Frozen-файлы (`Diagnostic*`, `Biomechanics*`, `engines/biomechanics/**`, `engines/cv/**`, `NutritionScreen.tsx`, `TrainingTimelineCard.tsx`) в коммитах отсутствуют: `git diff --name-only 27f2f89ad..HEAD` по ним пуст.

## Известные ограничения / честные пометки

- `metabolic-dark-palette.test.ts` (не изменялся) падает на предсуществующих «сырых» цветах в `src/ui/screens/SRCBBScreen_parts/TrainingPopups.tsx` (не относится к студиям; в наших файлах палитра чистая).
- Полный визуальный QA со скриншотами 390×844/1440×900 × 3 темы и замером контраста в браузере не выполнен в этой сессии (проверены структурные/static-тесты, `verify:apk-design`, отсутствие градиентов/стекла в новых поверхностях); рекомендуется отдельный визуальный прогон перед релизом.
- P2-пункты (AI-коуч BYOK, локальный MCP, модули вкл/выкл) не включались в обязательный объём волн: приложение остаётся полностью офлайн-работоспособным; для них подготовлены точки расширения (`ExplainSheet`, импорт/экспорт, движки студий).
- `TrainingPopups.tsx` остаётся общим для старых попапов (вне frozen-списка, но вне задачи — не менялся).
