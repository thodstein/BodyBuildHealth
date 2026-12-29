# Итерация 18 — план и результаты (29.12.2026)

Рабочий план продолжения остатков биомеханики (режим `/max`): закрыть кодово-закрываемые RU/EN-остатки
и поднять покрытие тестами, не выдумывая факты и не меняя RU-вывод байт-в-байт. Итоговые прогоны фиксируются
в `docs/biomechanics-execution-report.md` §1/§2 и `docs/biomechanics_integration_plan.md`.

## 0. Приёмка итерации 18

| № | Критерий | Доказательство | Статус |
| --- | --- | --- | --- |
| 1 | EN VideoPanel: `exercise.name_en` в заголовках/экспорте, известные ошибки движка/store переведены, неизвестные — честный RU-fallback; RU-ветка байт-в-байт | `biomechanics-video-studio.test.tsx`, `engine.test.ts`; `npm run type-check`; Chrome-QA EN | готово |
| 2 | EN-экспорт CV-отчёта: JSON/SVG/PDF/PNG без кириллицы в EN, RU-экспорт прежний; CSV телеметрии латиница | тесты экспорта `engine.test.ts` + `biomechanics-video-studio.test.tsx`; QA: EN JSON `cyr:false` / SVG `cyr:false` | готово |
| 3 | EN Motion Studio: `selectedMuscle.note` (115 уникальных примечаний 5 спек + proposed-суффикс) переведён, `simulation.error` в EN без RU, fallback-пути проверены; RU-ветка байт-в-байт; HQ-сцена в EN без RU | `biomechanics-motion-sim.test.tsx`; сканирование 5 JSON-спек; QA EN DOM (HQ badge `3D anatomy · 147 structures / 41 muscle groups`, кириллицы нет) | готово |
| 4 | EN «Позы»: динамические строки движка переведены, экспорт JSON/CSV в EN без кириллицы, RU-экспорт байт-в-байт | `biomechanics-poses-panel.test.tsx` | готово |
| 5 | EN HQ-анатомия: `open-anatomy-map` даёт EN-подписи 41 мышцы/7 систем/12 категорий, атрибуцию/дисклеймер; панели используют единый источник; RU не меняется | `biomechanics-open-anatomy.test.tsx`, `arm-anatomy-3d.test.tsx`; QA EN `anatomy-en` без кириллицы | готово |
| 6 | Coverage: новые тесты на непокрытые функции/ветки (talktofit-player core, LabHub-взаимодействия и др.), метрики не ниже 88.1% / 78.3% / 78.2%; честный отчёт, если branches/functions < 85% | `npm run test:biomechanics:coverage` (json-отчёт до/после) | готово: 90.29% / 80.28% / 85.76% (функции ≥85%) |
| 7 | DoD: `type-check` 0, `test:biomechanics` зелёный, `verify:biomechanics` OK (67 prod), `verify:apk-design` OK, Prettier/`git diff --check`, clean worktree build + Chrome-QA (RU/EN, 390×844/1440×900) + debug APK | выводы команд lead в §1.1 и `docs/biomechanics-execution-report.md` | готово (build/QA/APK — см. §1.1) |
| 8 | Ревью/верификация: reviewer P0–P2 нет (P3 исправлены), verifier PASS; ноль остатков; чужие WIP не тронуты | отчёты reviewer/verifier, `git diff`/`git status --short` | готово: reviewer ship (повторно ship), verifier PASS после правки доков |

## 1. Волны и файлы (непересекающиеся)

| Волна | Содержание | Файлы (основные) | Статус |
| --- | --- | --- | --- |
| WS-A | EN VideoPanel + экспорт: `name_en`, catch-ошибки, JSON/SVG/PDF/PNG EN | `export.ts`, `BiomechanicsVideoPanel.tsx`, `biomechanics-cv-en.ts` (+`biomechanics-export-en.ts`), `engine.test.ts`, `biomechanics-video-studio.test.tsx` | готово |
| WS-B | EN Motion Studio: `selectedMuscle.note` (115), `simulation.error`, fallback, `locale` в HQ | `BiomechanicsMotionSim.tsx`, `biomechanics-motion-en.ts`, `biomechanics-motion-sim.test.tsx` | готово |
| WS-C | EN «Позы»: динамические строки + экспорт JSON/CSV | `BiomechanicsPosesPanel.tsx`, `biomechanics-poses-en.ts`, `biomechanics-poses-panel.test.tsx` | готово |
| WS-D | EN HQ-анатомия: `open-anatomy-map` EN-словари + панели | `open-anatomy-map.ts`, `arm-anatomy-map.ts`, `BiomechanicsAnatomyPanel.tsx`, `BiomechanicsOpenAnatomy3D.tsx`, `biomechanics-open-anatomy.test.tsx`, `arm-anatomy-3d.test.tsx` | готово |
| WS-E | Coverage: talktofit-player core, LabHub-взаимодействия, helper-тесты | новый `talktofit-player-core.test.ts`, `biomechanics-lab-hub.test.tsx`, целевые тесты | готово |
| WS-F | EN LabHub-экспорт/дневник + P3 ревью | `BiomechanicsLabHub.tsx`, `biomechanics-labhub-en.ts`, `biomechanics-lab-hub.test.tsx` | готово |
| Lead | План, синхронизация docs/навыков, fan-in, build/QA/APK, ревью/верификация | `docs/**`, `.opencode/skills/**` | готово |

## 1.1 Фактические итоги итерации 18

- `npm run type-check` → exit 0 (`tsgo --noEmit`).
- `npm run --ignore-scripts test:biomechanics` → **34 файла / 698 тестов passed** (движок 17 файлов / 383:
  `clip-edit` 15, `core` 21, `cv-rep-analysis` 12, `cv` 23, `engine` 35, `extras` 9, `full-body` 54,
  `full-body-rig` 4, `hmr-retarget` 18, `human-muscle-rig` 11, `motion-specs` 6, `muscle-source-registry` 13,
  `poses` 49, `review-fixes` 20, `rom-reference` 23, `talktofit-player-core` 31, `video-whatif` 39;
  UI 17 файлов / 315: `3dview-en` 4, `clip-editor` 14, `biomechanics-i18n` 18, `lab-hub` 28, `labhub-en` 20,
  `live-anatomy` 15, `media-library` 8, `motion-sim` 46, `muscle-source` 8, `open-anatomy` 18, `poses-panel` 58,
  `talktofit` 9, `talktofit-player` 7, `video-studio` 43, `video-whatif` 9, `video-whatif-en` 6, `video-lab-hub` 4).
- `npm run --ignore-scripts test:biomechanics:coverage` → Statements/Lines **90.29%** (51533/57073),
  Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0.
  Цель functions ≥85% достигнута; branches <85% — честный остаток (без `v8 ignore`/исключений).
- `npm run verify:biomechanics` → OK: 0 Python files · **67 prod-файлов** · каталог 32 · манифест 35/107 ·
  `anatomy_athlete.glb` 107 `muscle_*` / 35 костей / 109 PBR · open-anatomy 128/133 мешей · 147 структур / 41 группа ·
  `human-muscle-rig.glb` 4/4 примитивов / 118/118 суставов скина.
- `npm run verify:apk-design` → `[check-apk-markers] OK: all APK design markers in place.`
- Prettier по 23 изменённым/новым code-файлам → `All matched files use Prettier code style!`;
  `git diff --check` по нашим файлам — чисто (единственные whitespace-хиты — чужие `public/mediapipe/wasm/*.js`).
- Clean worktree `%TEMP%\bbh-it18-build` (detached HEAD `105ff5844` = `origin/main` на старте итерации + наши 21 code-файл; за время итерации main ушёл вперёд внешними коммитами `af0eb7f3e`/`47552960b`/`1acfff5e3` — наших файлов не касаются; worktree удалён после проверок):
  `npm run build` exit 0 — промежуточная сборка после WS-волн `✓ built in 1m 46s`; финальная сборка после последних P3-правок
  (`biomechanics-labhub-en.ts` own-key) при загруженной машине — `✓ built in 11m 42s`, PWA v1.0.3 precache 393 entries / 98316.35 KiB.
- Chrome-QA `biomech-wave18-qa` (390×844 и 1440×900, RU+EN; скрипт `%TEMP%\it18-qa.mjs`, `report.json` + 10 PNG в `%TEMP%\biomech-wave18-qa`):
  `QA_ISSUES=0`, `QA_EXIT=0`, errors 0: 10 секций; Motion Studio RU (6 фаз, 5 спек, ROM-ориентир) и EN
  (title `Straight right punch (cross) — full-body kinetic chain`, HQ badge `3D anatomy · 147 structures / 41 muscle groups`,
  0 кириллицы в EN-сцене); «Анатомия» 41 мышца (RU `Квадрицепс (левый)` / EN `Quadriceps (Front Thigh) (L)`), EN-сцена 0 кириллицы;
  «Моё видео» EN `Barbell Back Squat (High-Bar)`, What-If EN `Edits: 0`/32 строки; EN JSON `cyr:false`
  (`Height 175 cm / 400 px`, `Full target range at the bottom (99/100)`), EN SVG `cyr:false`; RU JSON/SVG — кириллица;
  overflow 0; EN-скан `clip/poses/optimize/match/diary/armlift` — 0, `wrestling` — 40 (честный остаток;
  **закрыто 29.12.2026:** ARM-коммит `1acfff5e3` перевёл `BiomechanicsArmwrestlingPanel` на ARM-слой i18n,
  QA-находка относилась к сборке worktree на `105ff5844` до этого коммита; закреплено тестом
  `biomechanics-armwrestling-en.test.tsx` — EN/ES 0 кириллицы, RU прежний).
- Debug APK (смоук в чистом worktree): `npx cap sync android` OK → `gradlew assembleDebug --console=plain --no-daemon
  "-Dorg.gradle.vfs.watch=false"` (JDK 21, Android SDK) → `BUILD SUCCESSFUL in 5m 7s`, `550 actionable tasks: 550 executed`,
  `app-debug.apk` 457.7 MiB (479 928 905 Б).
- Ревью/верификация: reviewer — ship, P0–P2 нет, 6 P3 исправлены (unused import, own-key lookup RU/EN/LabHub,
  partial-result guards, PDF-транслитерация, fake-renderer matrix, custom/unknown diary fallback);
  повторный reviewer — ship (оставшиеся P3 own-key в `biomechanics-labhub-en.ts` и тест на prototype-ключи `reason` исправлены/добавлены);
  независимый verifier — PASS (пп. 1–8, 10 PASS; замечания п. 9 к докам/навыкам — исправлены: заполнены APK-строки в TOOLKIT/ADDENDUM, обновлены `MAP` tests row и история, `testing-qa` coverage, время сборки в доках/навыках, `MAP` цепочка → 34/698).

## 2. Честные границы (вне кода)

- Физический Android/камера/60 FPS/голос, release APK/iOS (только CI), 11 неподдержанных суставов HMR и
  5 HMR unmapped пучков, объединение с 147-структурным HQ, 28 суставов без инерционных строк/полный 3D-тензор,
  moment arms из `.osim`, подключение PCSA, пороговые CV/скоринг 28 суставов, 21 непокрытый ROM DOF.
- Coverage branches <85%: branches 80.28% (функции 85.76% ≥85%) — честный факт, без `v8 ignore`/исключений.
- Секция `wrestling` («Армрестлинг») в EN оставалась RU-контентом на момент итерации 18 (данные
  `arm-biomechanics-wrestling.ts`); `armlift` в EN без кириллицы. **Закрыто 29.12.2026:** ARM-волна
  (`1acfff5e3`) перевела `BiomechanicsArmwrestlingPanel` на ARM-слой i18n; `ArmPanelHeader`
  (`BiomechanicsArmPanelShared.tsx`) переведён на ARM-язык в дневной волне; тест
  `biomechanics-armwrestling-en.test.tsx` (EN/ES — 0 кириллицы, RU прежний); см.
  `docs/ARM-I18N-WAVE-2026-12-29.md`.
- `docs/2/biomechanics-video-analysis-spec.md` — входящий документ пользователя (untracked, не коммитить).
