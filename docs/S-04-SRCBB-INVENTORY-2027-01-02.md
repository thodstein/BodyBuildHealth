# S-04 — Инвентаризация `SRCBBScreen` и план поэтапного выноса/архивации

**Дата:** 2027-01-02 (волна 33, финал UI v2)
**Основание:** `docs/MASTER-PLAN-2026-12-30.md` §2, строка S-04: «`SRCBBScreen.tsx` — инвентаризация использований
(SessionPlayer и др.) и план поэтапного выноса/архивации (не удалять в первой волне)».
**Статус волны 33:** только инвентаризация и план. **Ничего не удалено, не перемещено и не перемаршрутизировано.**
`SRCBBScreen` по-прежнему импортируется и рендерится как раньше; весь код `SRCBBScreen_parts/**` на месте.

**Статус этапа 1 (2027-01-02, доработка после волны 33/34):** реализован Rust-гард `he-verify srcbb`
(`tools/he-verify/src/srcbb.rs`, npm `verify:srcbb`, шаг CI), legacy-маркеры добавлены в `SRCBBScreen.tsx` и
13 legacy-only файлов, смешанный импорт `TrainingScreen.tsx:1987` исправлен на `import type { PlayerDay }`.
Подробности — §7 ниже. Этапы 2–3 (перенос/архивация) не выполнялись.

Методика: статический скан `src/**/*.ts(x)` (граф импортов prod-файлов, размеры в строках/байтах исходника),
плюс точечный grep `SRCBBScreen`/`SRCBBScreen_parts` по тестам и `readFileSync`-гардам. Цифры — на 2027-01-02.

---

## 1. Коротко (TL;DR)

- **`SRCBBScreen.tsx` — живой экран, а не мёртвый код.** 5 033 строки / 238 636 байт. Единственный prod-импортёр —
  `TrainingScreen_parts/PlannerPlAuto.tsx` (16 строк), который lazy-грузится из `TrainingScreen.tsx:82,84` и
  рендерится в конструкторе при `planningTrack === 'pl'` (`TrainingScreen.tsx:1467`). Маршрут в UI:
  **Тренировки → зона «Планировщик» → Планирование → карточка «ПЛ-авто» → Конструктор** (`nav.ts:96–97`,
  `PLANNER_MODES`). Значит, архивация без паритета с v2 сломает ПЛ-планирование.
- **`SRCBBScreen_parts/**` — это уже не «папка легаси-экрана», а полу-общая библиотека.** 56 prod-файлов,
  **40 243 строки / 1 995 949 байт (~1,90 МБ)** исходников:
  - **42 файла (27 697 строк / 1 339 824 байт)** используются v2-экранами вне `SRCBBScreen` (64 внешних prod-файла
    импортируют что-то из `SRCBBScreen_parts/`);
  - **13 файлов (11 266 строк / 600 226 байт)** — только ПЛ-авто-цепочка (`SRCBBScreen` и его подэкраны);
  - **1 файл** — `PeakingPanel.tsx` (1 280 строк / 55 899 байт), не смонтирован нигде, помечен `@deprecated`
    («Не смонтирован… удаление — отдельным решением»), покрыт тестами.
- **Legacy-стек ПЛ-авто** = `SRCBBScreen.tsx` + 13 legacy-only файлов = **16 299 строк / 838 862 байт (~0,80 МБ)**
  исходников. Он уже за lazy-границей: `TrainingScreen.tsx` грузит `PlannerPlAuto` через `import()` (`:82`).
- **Самая тяжёлая общая часть** — семейство `SessionPlayer` (28 файлов, **17 216 строк / 793 271 байт**):
  `SessionPlayer.tsx` (10 621 строка), `session-player/FocusSessionView.tsx` (2 676), `PLSetVideoButton` (402),
  `RestTimerViews` (462) и 24 вспомогательных модуля. Это **канон выполнения** для v2-зоны «Тренировка»
  (`ExecutionZone.tsx:15`) и «Зал-фокуса», а не легаси.
- **Вторая тяжёлая общая часть** — `MacrocyclePanel.tsx` (6 659 строк / 338 737 байт): импортируется
  `BbAutoConstructor`, `ProgramEditorView`, `ProgramManagerPanel` (v2-планировщики), а также `SRCBBScreen`.
- **Третий крупный общий узел** — `TrainingPopups.tsx` (1 371 строка / 48 768 байт): **55 prod-импортёров**, из них
  **49 вне SRCBB** (`TrainingScreen_parts/**`, `ProfileScreen_v2/sections/TrainingProfileSection`, `Shared/MetabolicHub`).
- **Тестовая обвязка:** 65 тест-файлов в `SRCBBScreen_parts/__tests__` (13 131 строка); всего 53 тест-файла проекта
  упоминают SRCBB, **17 из них адресуют `SRCBBScreen.tsx`** (source-guard'ы: `readFileSync`/regex/списки сканера).
  Любой перенос/переименование обязан синхронно править эти пути.
- **Найденный попутно дефект бандла (не исправлялся в S-04):** `TrainingScreen.tsx:1987` делает смешанный импорт
  `import { SessionPlayer, type PlayerDay } from './SRCBBScreen_parts/SessionPlayer'`, при этом значение
  `SessionPlayer` в `TrainingScreen.tsx` не используется (только тип `PlayerDay`, строки 708/727). Mixed-импорт может
  удерживать тяжёлый модуль плеера в чанке `TrainingScreen`; в этапе 2 заменить на `import type { PlayerDay }`.

---

## 2. Маршруты и точки входа (кто рендерит SRCBB)

| Точка входа | Файл:строка | Что происходит |
|---|---|---|
| Зона «Планировщик» (hero → Планирование → ПЛ-авто) | `TrainingScreen.tsx:1467`, `nav.ts:96–97` | `planningTrack === 'pl'` → `<PlannerPlAuto />` внутри `page === 'constructor'` |
| Lazy-загрузка конструктора | `TrainingScreen.tsx:82,84` (и прогрев `:321`) | `/* lazy */ const loadPlannerPl = () => import('./TrainingScreen_parts/PlannerPlAuto')`; `React.lazy(...)` |
| Обёртка ПЛ-авто | `TrainingScreen_parts/PlannerPlAuto.tsx:5,13` | `import { SRCBBScreen } from '../SRCBBScreen'` → `<SRCBBScreen track="pl" />` |
| Прочие импортёры `SRCBBScreen` | — | **нет** (весь скан prod-файлов: только `PlannerPlAuto.tsx`) |
| `UnifiedIntelligenceHub`, `TrainingStudioHub` | — | `SRCBBScreen` не импортируют; живут в зоне «Интеллект тренировки» (`calculators`) |

Косвенные связи, которые нельзя сломать при выносе:

- `SRCBBScreen.tsx` сам импортирует v2-инструменты: `PlannerToolsPanel`, `LiftMasterCard`, `PedCoursePanel`,
  `CardioLinkCard`, `PlDeadpointsBarPathCard`, `planner-bridge`, `training-profile`, `TrainingModal`, `training-ui`
  — это «ПЛ-авто содержит ссылки на v2-инструменты», обратной зависимости (v2 → SRCBBScreen) нет.
- `SRCBBScreen` рендерит общие компоненты из `SRCBBScreen_parts/`: `SessionPlayer`, `MacrocyclePanel`,
  `TrainingPopups`, `TrainingMetricsChart`, `PLPlanView`, `PLCompetitionTab`, `PLSeasonBuilder`, `PLSynthesisCard`,
  `PLToolsCard`, `BlockView`, `PlPreBuildPreviewBar`, `taper-state`, `pl-autoreg-cfg`, `pl-export` (14 импортов).
- v2-потребители `SRCBBScreen_parts` (64 внешних prod-файла), ключевые:
  - `TrainingScreen_parts/ExecutionZone.tsx:15,53` → `SessionPlayer`, `PLMeetDayModal` (зона «Тренировка»);
  - `TrainingScreen.tsx:1987` → `PlayerDay` (тип) + неиспользуемое значение `SessionPlayer`;
  - `BbAutoConstructor.tsx:265`, `ProgramEditorView.tsx:18`, `ProgramManagerPanel.tsx:65` → `MacrocyclePanel`;
  - `PlateCalcTab.tsx:12`, `QualityHub.tsx:27,28`, `StudioGymSummaryCard.tsx:14` → `GymProfileSheet` / `TrainingPopups`;
  - `CalcQualityTab.tsx:12,17`, `quality-hub-parts.tsx:14` → `TrainingPopups`, `TrainingMetricsChart`;
  - `JointMasterCard.tsx:19,20` → `ExerciseSafetyPanel`, `TrainingPopups`; `TrainingSafetyHub.tsx` → `AutoregPanel`,
    `RecoveryPanel`; `bb-step-adjust.tsx:37` → `FFChart` из `ProMetricsPanel`;
  - `PerformanceScreen.tsx:7`, `BBContestPrepActiveCard.tsx:11` → `BBContestPrepCard`;
  - дневник/ручной конструктор (`DiaryRecordingForm`, `QuickEntry`, `SessionEditorModal`, `WarmupDiaryView`,
    `CooldownDiaryView`) → `MindsetSessionPanels`, `MobilitySessionPanel`, `WarmupSessionPanel`, `CooldownSessionPanel`;
  - `combat/combat-start-session.ts:30` → `session-player/widget-push`;
  - остальные ~45 файлов `TrainingScreen_parts/**`, `ProfileScreen_v2/sections/TrainingProfileSection.tsx`,
    `Shared/MetabolicHub.tsx` → `TrainingPopups` (попапы/карточки).

---

## 3. Таблица инвентаризации

Сокращения: `TS/` = `src/ui/screens/TrainingScreen_parts/`; в колонке «Импортируют» —
prod-файлы (без `__tests__`), путь внутри `SRCBBScreen_parts/` указан без префикса. Этап: **1** — фиксация/гард,
**2** — вынос/перевод на v2, **3** — архив/удаление только после нуля импортов.

### A. Только ПЛ-авто (13 файлов + `SRCBBScreen.tsx`)

| Файл | Строк | Импортируют (prod) | Живой маршрут | v2-аналог / замена | Этап | Риски |
|---|---:|---|---|---|---|---|
| `SRCBBScreen.tsx` (вне папки) | 5033 | `PlannerPlAuto.tsx` (единственный) | Да: Тренировки → Планирование → ПЛ-авто (`TrainingScreen.tsx:1467`) | частично: `PeriodizationHub` + `CycleCatalog` / `HybridPlanPanel` + `TaperPlannerTab` / `PeakingProtocolTab(s)` + `PlNormsCalcTab` + `ExecutionZone` | 3 | высокий: живой маршрут; 17 тестов читают исходник; 5.0k стр. |
| `AutoRegModeSwitch.tsx` | 66 | `PLCompetitionTab.tsx`, `PLPlanView.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `TaperPlannerTab` / `PeriodizationHub` (режимы авторег.) | 3 | низкий: только PL-цепочка |
| `BlockView.tsx` | 52 | `SRCBBScreen.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `ProgramEditorView` / `editor-panels` (блочный вид) | 3 | низкий: 52 стр., только PL-план |
| `CalendarViewSwitch.tsx` | 59 | `PLPlanView.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `TrainingCalendarTab` / `ExecutionZone` (календарь) | 3 | низкий |
| `pl-autoreg-cfg.ts` | 72 | `SRCBBScreen.tsx`, `PLCompetitionTab.tsx`, `PLPlanView.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `PeriodizationHub` / `PlExecutionProBar` (конфиг авторег.) | 3 | низкий: сериализация cfg в `he_pl_session` |
| `pl-export.ts` | 740 | `SRCBBScreen.tsx`, `PLPlanView.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `ProgramEditorView` / `ProgramManagerPanel` (экспорт/печать) | 3 | средний: CSV/печать PL-плана, форматы выгрузки |
| `PLCompetitionTab.tsx` | 2932 | `SRCBBScreen.tsx`, `taper-state.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `TaperPlannerTab` + `PeakingProtocolTab(s)` + `CompetitionPlansView` (read-only) | 3 | высокий: 2.9k стр., прикиды/meet/taper, 15+ тестов и static-guards |
| `PLPlanView.tsx` | 4275 | `SRCBBScreen.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `PeriodizationHub` (Дизайнер/Трекер) + `ProgramEditorView` | 3 | высокий: 4.3k стр., правки плана U4/U5, печать, прогрессия |
| `PLReadinessCard.tsx` | 215 | `PLPlanView.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `PeriodizationHub` (Трекер) / `UnifiedIntelligenceHub` (готовность) | 3 | низкий |
| `PLSeasonBuilder.tsx` | 1248 | `SRCBBScreen.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `PeriodizationHub` (Дизайнер/Микроциклы) + `CycleCatalog` (LMS-сезоны) | 3 | средний: сезон по микроциклам, согласие/даты (`pl-consent-gates`, `pl-season-*`) |
| `PLSynthesisCard.tsx` | 715 | `SRCBBScreen.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `PeriodizationDesignerTab` / `ProgramEditorView` (второй путь синтеза) | 3 | средний: `pl-synth`/`pl-goal-plan`, тесты `pl-synthesis-card` |
| `PLToolsCard.tsx` | 522 | `SRCBBScreen.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `StrengthAnalysisHub` (DOTS/OPL) + `PlNormsCalcTab` + `TaperPlannerTab` | 3 | средний: OPL-импорт, DOTS, velocity attempts, тесты `pl-tools-card` |
| `taper-state.tsx` | 201 | `SRCBBScreen.tsx`, `PLCompetitionTab.tsx`, `PLPlanView.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `TaperPlannerTab` (состояние тапера) | 3 | средний: `PLTaperProvider`/`usePLTaper`, `taper-state.test`, `pl-meet-registry-wiring` |
| `TaperCoachCard.tsx` | 169 | `PLCompetitionTab.tsx` | Да — через ПЛ-авто (SRCBBScreen) | `TaperPlannerTab` (полный тапер-калькулятор) | 3 | низкий: `taper-coach-card.test` |

Итого A: **16 299 строк / 838 862 байт** (`SRCBBScreen.tsx` + 13 файлов).

### B. Orphan (не смонтирован)

| Файл | Строк | Импортируют (prod) | Живой маршрут | v2-аналог / замена | Этап | Риски |
|---|---:|---|---|---|---|---|
| `PeakingPanel.tsx` | 1280 | — (только тесты) | Нет (не смонтирован, `@deprecated`) | `TaperPlannerTab` + `PeakingProtocolTab(s)` | 3 | средний: `@deprecated`; 4 теста (`rest-hooks-native`, `profile-e2e`, `pl-alert-toasts`, `peaking-panel-bb-coach`) |

### C. Shared с v2 (42 файла, 27 697 строк; семейство SessionPlayer — 28 файлов / 17 216 строк)

| Файл | Строк | Импортируют (prod) | Живой маршрут | v2-аналог / замена | Этап | Риски |
|---|---:|---|---|---|---|---|
| `AutoregPanel.tsx` | 166 | `TS/TrainingSafetyHub.tsx` | Да — TrainingSafetyHub | TrainingSafetyHub (студия нагрузки/безопасность) | 2 | низкий: `rest-hooks-native` |
| `BBContestPrepCard.tsx` | 219 | `PerformanceScreen.tsx`, `TS/BBContestPrepActiveCard.tsx` | Да — BBContestPrepActiveCard / PerformanceScreen | BBContestPrepActiveCard (делегирует) + PerformanceScreen | 2 | низкий: `bb-contest-prep-card.test` |
| `CooldownSessionPanel.tsx` | 92 | `TS/CooldownDiaryView.tsx`, `TS/DiaryRecordingForm.tsx`, `TS/QuickEntry.tsx`, `TS/SessionEditorModal.tsx` | Да — дневник/рук. конструктор + SessionPlayer | DiaryRecordingForm, QuickEntry, SessionEditorModal, CooldownDiaryView | 2 | низкий: `session-cooldown-cta` |
| `ExerciseSafetyPanel.tsx` | 166 | `TS/JointMasterCard.tsx` | Да — JointMasterCard (студия «Суставы») | JointMasterCard (студия «Суставы») | 2 | низкий: 166 стр. |
| `MacrocyclePanel.tsx` | 6659 | `SRCBBScreen.tsx`, `TS/BbAutoConstructor.tsx`, `TS/ProgramEditorView.tsx`, `TS/ProgramManagerPanel.tsx` | Да — BbAutoConstructor / ProgramEditorView / ProgramManagerPanel | уже в v2: BbAutoConstructor / ProgramEditorView / ProgramManagerPanel (годовой макроцикл); вынести в `TS/MacrocyclePanel.tsx` | 2 | высокий: 6.7k стр., 37 импортов, mock/static тесты (`macrocycle-panel-*`, `editor-audit-macro`, `manual-audit-hybrid`) |
| `MindsetSessionPanels.tsx` | 303 | `SessionPlayer.tsx`, `TS/DiaryRecordingForm.tsx`, `TS/QuickEntry.tsx`, `TS/SessionEditorModal.tsx` | Да — дневник/рук. конструктор + SessionPlayer | DiaryRecordingForm, QuickEntry, SessionEditorModal, SessionPlayer | 2 | низкий: `mindset-tab.test` |
| `MobilitySessionPanel.tsx` | 243 | `SessionPlayer.tsx`, `TS/DiaryRecordingForm.tsx`, `TS/QuickEntry.tsx`, `TS/SessionEditorModal.tsx` | Да — дневник/рук. конструктор + SessionPlayer | DiaryRecordingForm, QuickEntry, SessionEditorModal, SessionPlayer | 2 | низкий: `mindset-tab.test` |
| `PLMeetDayModal.tsx` | 216 | `PLCompetitionTab.tsx`, `TS/ExecutionZone.tsx` | Да — ExecutionZone (meet-day) | ExecutionZone (meet-day) + PLCompetitionTab | 2 | низкий: modal, `pl-competition-tab` |
| `PlPreBuildPreviewBar.tsx` | 146 | `SRCBBScreen.tsx`, `PLMeetDayModal.tsx` | Да — ExecutionZone → PLMeetDayModal | PLMeetDayModal + SRCBBScreen | 2 | низкий: engine-тест `pl-pro-autoreg` импортирует точный путь |
| `PLSetVideoButton.tsx` | 402 | `SessionPlayer.tsx` | Да — SessionPlayer (ExecutionZone) | SessionPlayer (видео-кнопка сета) | 2 | низкий: `pl-set-video-ui` |
| `ProMetricsPanel.tsx` | 354 | `TS/bb-step-adjust.tsx` | Частично — FFChart в bb-step-adjust; панель не смонтирована | `bb-step-adjust` импортирует только `FFChart`; сам `@deprecated`, не смонтирован | 2 / 3 | средний: разделить `FFChart` (этап 2) и архив панели (этап 3); `rest-hooks-native` |
| `RecoveryPanel.tsx` | 207 | `TS/TrainingSafetyHub.tsx` | Да — TrainingSafetyHub | TrainingSafetyHub | 2 | низкий: `rest-hooks-native` |
| `session-player/CalisthenicsProgressionsBlock.tsx` | 229 | `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper, переносится одним PR с SessionPlayer |
| `session-player/clock.ts` | 84 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx`, `session-player/ItemCountdownTimer.tsx`, `session-player/RestTimerViews.tsx`, `session-player/SessionClockViews.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/ExerciseSwapSheet.tsx` | 215 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/FocusAddExerciseSheet.tsx` | 443 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/FocusOverlay.tsx` | 41 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/FocusSessionView.tsx` | 2676 | `SessionPlayer.tsx` | Да — SessionPlayer → «Зал-фокус» (ExecutionZone) | «Зал-фокус» — актуальный v2-режим внутри SessionPlayer | 2 | средний: `focus-player`/`focus-live-hr`/`focus-session-small-ideas`, 2.7k стр. |
| `session-player/GymProfileSheet.tsx` | 437 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx`, `TS/PlateCalcTab.tsx`, `TS/QualityHub.tsx`, `TS/StudioGymSummaryCard.tsx` | Да — QualityHub / StudioGymSummaryCard / PlateCalcTab | уже в v2: QualityHub, StudioGymSummaryCard, PlateCalcTab (R-06 `useGymSummary`) | 2 | средний: portal/фокус-трап, `gym-profile-sheet-units` |
| `session-player/ItemCountdownTimer.tsx` | 73 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/live-edits.ts` | 257 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/plan-guards.ts` | 64 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/player-constants.ts` | 44 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/player-format.ts` | 70 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/player-units.ts` | 90 | `SessionPlayer.tsx`, `session-player/FocusAddExerciseSheet.tsx`, `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/RestAlarmBanner.tsx` | 89 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/RestTimerViews.tsx` | 462 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/resume-draft.ts` | 53 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/session-totals.ts` | 35 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/SessionClockViews.tsx` | 82 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/SetNoteField.tsx` | 79 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/SetNumberField.tsx` | 102 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx`, `session-player/SetOptionalNumberField.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/SetOptionalNumberField.tsx` | 109 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/UndoSnackbar.tsx` | 83 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/useLiveHeartRate.ts` | 72 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `session-player/widget-push.ts` | 23 | `SessionPlayer.tsx`, `combat/combat-start-session.ts` | Да — SessionPlayer / combat-start-session | combat-start-session + SessionPlayer | 2 | низкий: static-тест `summary-widgets-manifest` читает точный путь |
| `sessionMetrics.ts` | 76 | `SessionPlayer.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `SessionPlayer.tsx` | 10621 | `SRCBBScreen.tsx`, `PLPlanView.tsx`, `session-player/FocusSessionView.tsx`, `session-player/live-edits.ts`, `sessionMetrics.ts`, `TrainingScreen.tsx`, `TS/ExecutionZone.tsx` | Да — ExecutionZone (Тренировка) | уже канон выполнения — ExecutionZone (зона «Тренировка»), FocusSessionView | 2 | высокий: 10.6k стр., циклические импорты с FocusSessionView/live-edits, perf/honesty/units тесты, mixed import в `TrainingScreen.tsx:1987` |
| `SessionSfrFeedbackRow.tsx` | 205 | `SessionPlayer.tsx`, `session-player/FocusSessionView.tsx` | Да — SessionPlayer → ExecutionZone / «Зал-фокус» | SessionPlayer family → v2 ExecutionZone / «Зал-фокус» | 2 | низкий: внутренний helper |
| `TrainingMetricsChart.tsx` | 248 | `SRCBBScreen.tsx`, `TS/CalcQualityTab.tsx`, `TS/quality-hub-parts.tsx` | Да — QualityHub (CalcQualityTab) | CalcQualityTab / quality-hub-parts (QualityHub) | 2 | низкий: canvas в jsdom, 248 стр. |
| `TrainingPopups.tsx` | 1371 | 55 prod-файлов (49 вне SRCBB + 5 внутри SRCBB + SRCBBScreen) | Да — 49 внешних потребителей (студии, ProfileScreen_v2, Shared) | вынести в `TS/TrainingPopups.tsx` (или `ui/kit`), re-export | 2 | высокий: 49 внешних импортёров, `metabolic-dark-palette.test`, `popup-number-honesty` |
| `WarmupSessionPanel.tsx` | 91 | `TS/DiaryRecordingForm.tsx`, `TS/QuickEntry.tsx`, `TS/SessionEditorModal.tsx`, `TS/WarmupDiaryView.tsx` | Да — дневник/рук. конструктор + SessionPlayer | DiaryRecordingForm, QuickEntry, SessionEditorModal, WarmupDiaryView | 2 | низкий |

---

## 4. Поэтапный план выноса и архивации

> **В этой волне (S-04, 2027-01-02) ничего не удаляем, не перемещаем и не меняем маршрутизацию.**
> Ниже — план следующих PR; каждый этап заканчивается зелёными `type-check`, целевыми vitest и
> `verify:apk-design`, а также фиксацией размера бандла (`vite build`: main + lazy-чанки).

### Этап 1 — фиксация и гард (без переноса кода)

Цель: заморозить рост legacy-стека и не дать появиться новым связям.

1. **Гард границ** (новый `src/ui/screens/TrainingScreen_parts/__tests__/srcbb-boundary.test.ts` или Rust-правило):
   - `SRCBBScreen` импортируется только из `PlannerPlAuto.tsx` (allowlist из 1 файла);
   - список внешних потребителей `SRCBBScreen_parts/**` и список export-имён — снимок (baseline): 64 внешних
     prod-файла / 42 shared-файла; новые импорты в `SRCBBScreen_parts` из v2 запрещены без явного обновления снимка;
   - `PlannerPlAuto` остаётся lazy (`TrainingScreen.tsx` использует `import()`/`React.lazy`, не статический импорт);
   - размер `SRCBBScreen.tsx` и legacy-only файлов не растёт (baseline: 5 033 строки; 13 файлов = 11 266 строк).
2. **Маркеры legacy**: шапка-баннер `LEGACY PL-AUTO — не расширять, новые фичи только в v2` в `SRCBBScreen.tsx`
   и 13 legacy-only файлах; `PeakingPanel.tsx` уже `@deprecated` — зафиксировать в тесте-гарде список 4 тестов,
   которые на него ссылаются.
3. **Правило фич**: новые ПЛ-функции — только в v2-инструментах (`PeriodizationHub`/`CycleCatalog`/
   `HybridPlanPanel`, `TaperPlannerTab`, `PeakingProtocolTab(s)`, `PlNormsCalcTab`, `PlExecutionProBar`,
   `ExecutionZone`); исправления багов в ПЛ-авто — точечные, с тестом.
4. **Baseline проверок**: прогнать `focus-player` + session-player тесты, `pl-plan-view`, `pl-competition-tab`,
   `pl-p2-data-hygiene`, зафиксировать время/число тестов; замерить `vite build` (размер main и lazy-чанка ПЛ-авто).
5. **Критерий выхода:** гард зелёный; `grep SRCBBScreen` не вырос; ни один v2-файл не добавил импорт из SRCBB;
   бандл не вырос.

### Этап 2 — вынос shared-библиотек и перевод достижимых экранов на v2

**2A. Вынос shared из `SRCBBScreen_parts` (с re-export barrel на один релиз):**

| Пакет переноса | Что | Куда | Почему сначала он |
|---|---|---|---|
| 2A-1 | `TrainingPopups.tsx` (1 371 стр., 55 импортёров) | `TrainingScreen_parts/TrainingPopups.tsx` (или `ui/kit/`), старый путь — `export * from ...` | максимальный fan-out (49 внешних), от него зависят почти все студии |
| 2A-2 | `SessionPlayer` family (28 файлов, 17 216 стр.) + `PLSetVideoButton`, `SessionSfrFeedbackRow`, `sessionMetrics` | `TrainingScreen_parts/session-player/` (корень `SessionPlayer.tsx`), старые пути — re-export | канон выполнения v2; убрать mixed import `TrainingScreen.tsx:1987` → `import type { PlayerDay }` |
| 2A-3 | `MacrocyclePanel.tsx` (6 659 стр.) | `TrainingScreen_parts/MacrocyclePanel.tsx`, re-export | уже в v2 (BbAutoConstructor / ProgramEditorView / ProgramManagerPanel); 6.7k строк |
| 2A-4 | `GymProfileSheet.tsx`, `PLMeetDayModal.tsx` (+ `PlPreBuildPreviewBar`), `TrainingMetricsChart.tsx`, `BBContestPrepCard.tsx`, `ExerciseSafetyPanel.tsx`, `AutoregPanel.tsx`, `RecoveryPanel.tsx`, `MindsetSessionPanels`/`MobilitySessionPanel`/`WarmupSessionPanel`/`CooldownSessionPanel`, `widget-push.ts` | к соответствующим v2-владельцам / `TrainingScreen_parts/`, старые пути — re-export | малые по объёму, но завязаны на точные пути в static-тестах — обновлять пути в тестах в том же PR |
| 2A-5 | `ProMetricsPanel.tsx`: выделить `FFChart` | `TrainingScreen_parts/FFChart.tsx`; панель — в архив (этап 3) | `FFChart` — единственная живая часть (`bb-step-adjust.tsx:37`), панель `@deprecated` |

Правила 2A: каждый PR — один пакет; в нём же обновляются **все** `readFileSync`-пути (17 тестов читают
`SRCBBScreen.tsx`, `summary-widgets-manifest-static.test.ts` читает `widget-push.ts`, `metabolic-dark-palette.test`
читает `TrainingPopups.tsx`); barrel-re-export удаляется только в этапе 3 после нуля импортов по старому пути.

**2B. Паритет ПЛ-авто с v2-инструментами (чек-лист перед переключением маршрута):**

| Функция SRCBBScreen | Где в v2 | Статус паритета (проверить до переключения) |
|---|---|---|
| LMS-циклы, каталог, сезон по микроциклам | `CycleCatalog`, `HybridPlanPanel`, `PeriodizationHub` (Дизайнер/Микроциклы), `PeriodizationDesignerTab` | проверить `PLSeasonBuilder` (слоты сезона, согласие, даты, `pl-consent-gates`, `pl-season-*`) |
| План цикла: таблица недель/дней/сетов, правки U4/U5, прогрессия, печать | `PeriodizationHub` (Дизайнер/Трекер), `ProgramEditorView`, `ProgramManagerPanel` | проверить `PLPlanView` (4.3k стр.) и `pl-export` (CSV/печать) |
| Второй путь синтеза | `PeriodizationDesignerTab` / `ProgramEditorView` | проверить `PLSynthesisCard` (`pl-synth.engine`, `pl-goal-plan`) |
| Инструменты (DOTS/OPL, частоты, velocity attempts, разряд) | `StrengthAnalysisHub`, `PlNormsCalcTab`, `TaperPlannerTab`, `PLToolsCard`-функции | проверить OPL-импорт и DOTS-историю |
| Соревнования/тапер/пик | `TaperPlannerTab`, `PeakingProtocolTab(s)`, `CompetitionPlansView`, `PeriodizationHub` «Пик» | проверить `PLCompetitionTab`, `taper-state`, `TaperCoachCard`, meet-day (`PLMeetDayModal` уже в `ExecutionZone`) |
| Макроцикл года | `MacrocyclePanel` (уже в v2: `BbAutoConstructor`, `ProgramEditorView`, `ProgramManagerPanel`) | переиспользовать после 2A-3 |
| Авторегуляция / готовность | `PeriodizationHub`, `UnifiedIntelligenceHub`, `PlExecutionProBar`, `AutoregPanel`/`RecoveryPanel` (`TrainingSafetyHub`) | проверить `AutoRegModeSwitch`, `PLReadinessCard`, `pl-autoreg-cfg` |
| Выполнение / meet-day | `ExecutionZone` (`SessionPlayer`, `FocusSessionView`, `PLMeetDayModal`, `PlExecutionProBar`) | уже v2; `SessionPlayer` — канон |

**2C. Переключение маршрута ПЛ-авто на v2:** `planningTrack === 'pl'` в `TrainingScreen.tsx:1467` перевести с
`PlannerPlAuto` на v2-ПЛ-конструктор (кандидат — `PeriodizationHub` с нужным `initialMode` + существующие
`CycleCatalog`/`TaperPlannerTab`/`PlExecutionProBar`; точный состав — по паритет-таблице 2B). `PlannerPlAuto` и
`SRCBBScreen` оставить в lazy-архиве (например, флаг/параметр `legacy=pl`) на один релиз для отката; deep-link
`he_training_planning_track` и тесты `training-studio-routing`, `bb-auto-nav`, `training-studio-hub` — зелёные.
**Критерий выхода этапа 2:** 0 внешних импортов `SRCBBScreen` (кроме архивного маршрута, если оставлен), 0 импортов
из `SRCBBScreen_parts` (кроме re-export barrel), паритет 2B закрыт таблицей/тестами, main-бандл не вырос (ПЛ-авто
не попал в main), все целевые тесты зелёные.

### Этап 3 — архив/удаление только после нуля импортов

1. Удалить 13 legacy-only файлов + `SRCBBScreen.tsx` + `PlannerPlAuto.tsx` (16 299 строк / 838 862 байт) и
   `PeakingPanel.tsx` (1 280 строк) — **только** когда `grep` по `src` даёт 0 импортов и архивный маршрут удалён.
2. Удалить re-export barrel'ы и папку `SRCBBScreen_parts/` после того, как все внешние импорты переведены на новые
   пути (2A).
3. Синхронно удалить/адаптировать тесты: 65 файлов в `SRCBBScreen_parts/__tests__`, 53 тест-файла с упоминанием
   SRCBB (17 source-guard'ов читают `SRCBBScreen.tsx`); удалить/почистить `pl-p2-data-hygiene`-секцию про мёртвый
   код SRCBB и `taper-state`/`pl-*`-guard'ы, которые потеряют объект.
4. Обновить документацию: `docs/MASTER-PLAN-2026-12-30.md` (S-04 → закрыто), `docs/AGENTS-MEMORY.md` при
   необходимости, `nav.ts` комментарий про SRCBBScreen и `AGENTS.md`-производные.
5. **Критерий приёмки этапа 3:** `grep -r "SRCBBScreen" src` → 0 (вне архивных docs); `tsgo --noEmit` exit 0;
   затронутые vitest-сьюты зелёные; `node_modules/.bin/he-verify.exe apk-design` OK; `vite build` — main-бандл не
   вырос относительно baseline этапа 1 (удаление lazy-чанка ПЛ-авто уменьшает или не увеличивает сборку).

---

## 5. Что проверено в этой волне (S-04)

- Изменений кода SRCBB нет: `PlannerPlAuto.tsx → SRCBBScreen`, `TrainingScreen.tsx` lazy-import и
  `planningTrack === 'pl'` не менялись; ни один импорт не сломан (подтверждено статическим сканом + тестами).
- Прогон vitest (зелёный, 7 файлов / 143 теста):
  - `src/ui/screens/SRCBBScreen_parts/__tests__/focus-player.test.tsx` — 6 тестов;
  - `session-player-hardening.test.tsx`, `session-player-save-honesty.test.tsx` (33), `session-player-units.test.tsx`;
  - `pl-plan-view.test.tsx`, `pl-competition-tab.test.tsx` (15);
  - `src/engines/lms/__tests__/pl-p2-data-hygiene.test.ts`.
- Чек-лист для будущих PR (из `bb-audit`): `npm run type-check`; точечный `npm test <files>` (для UI — также
  `npm run test:ui`); `npm run verify:apk-design`; `verify:biomechanics` при затрагивании биомеханики (в S-04 не
  затрагивается).

## 6. Риски и спорные места

- **Живость маршрута:** `SRCBBScreen` — не мёртвый код; удаление до паритета 2B сломает «ПЛ-авто» (LMS-циклы,
  сезон, соревнования/тапер, печать, синтез). Единственный вход — `PlannerPlAuto.tsx`; других импортёров нет, но
  маршрут доступен из hero-зоны «Планировщик».
- **Source-guard'ы:** 17 тестов адресуют `SRCBBScreen.tsx` (`readFileSync`/regex/списки сканера), ещё 65 тест-файлов
  лежат в `SRCBBScreen_parts/__tests__`; перенос/переименование без синхронного обновления путей даст красный прогон.
- **Циклические зависимости:** `SessionPlayer.tsx` ↔ `session-player/FocusSessionView.tsx` ↔
  `session-player/live-edits.ts` ↔ `sessionMetrics.ts`; вынос семейства одним PR с re-export безопаснее, чем
  пофайловый.
- **Бандл:** `TrainingScreen.tsx:1987` смешанно импортирует `SessionPlayer` (значение не используется, только
  `PlayerDay`); перед переносом заменить на `import type { PlayerDay }`, чтобы не тянуть плеер в main-чанк
  `TrainingScreen`. `MacrocyclePanel` (6.7k стр.) и `SessionPlayer` (10.6k стр.) уже статически подключены к
  v2-планировщику/выполнению — их перенос не должен увеличить main-бандл (проверять `vite build`).
- **`TrainingPopups`:** 49 внешних импортёров в разных зонах (студии, `ProfileScreen_v2`, `Shared/MetabolicHub`) —
  выносить только с re-export и обновлением `metabolic-dark-palette.test.ts` (читает путь файла).
- **`PeakingPanel`:** 4 теста (`rest-hooks-native`, `profile-e2e`, `pl-alert-toasts`, `peaking-panel-bb-coach`)
  зависят от него, хотя в UI он не смонтирован; удалять только вместе с адаптацией этих тестов.
- **Статические пути в engine-тестах:** `pl-pro-autoreg.test.ts` импортирует `PlPreBuildPreviewBar` по точному
  пути, `summary-widgets-manifest-static.test.ts` читает `widget-push.ts` — учитывать в 2A-4.
- **Прочее:** `ProMetricsPanel` помечен `@deprecated` (кроме `FFChart`), но `rest-hooks-native.test.tsx` рендерит
  `ProMetricsPanel` — при архивации панели (этап 3) перенести/убрать этот тест. `PlannerToolsPanel` внутри
  `SRCBBScreen` уже содержит v2-хабы — при выносе ПЛ-авто проверить, что ссылки/якоря на них не потеряны.

---

## 7. Этап 1 выполнен (2027-01-02): гард, маркеры, lazy-импорт

- **Гард `verify:srcbb`** → `he-verify srcbb` (`tools/he-verify/src/srcbb.rs`; зарегистрирован в `main.rs`,
  `package.json`, `.github/workflows/ci.yml`; 8 Rust-юнит-тестов, включая прогон по реальному репозиторию).
  Проверяет:
  - `SRCBBScreen` импортируется только из `PlannerPlAuto.tsx` (allowlist из 1 файла);
  - `PlannerPlAuto` остаётся lazy в `TrainingScreen.tsx` (динамический `import()`, без статического импорта);
  - внешние потребители `SRCBBScreen_parts/**` — снимок baseline: 64 prod-файла (allowlist) и 16 напрямую
    импортируемых shared-файлов (allowlist); новые внешние импорты и новые цели запрещены без осознанного
    обновления снимка;
  - `SRCBBScreen.tsx` (базлайн 5 033 строки + маркер = 5 034) и 13 legacy-only файлов (базлайн 11 266 + 13
    маркеров = 11 279 строк, с пер-файловыми потолками) не растут и несут маркер
    `LEGACY PL-AUTO — не расширять, новые фичи только в v2`;
  - в `SRCBBScreen_parts` не больше 56 prod-файлов; `PeakingPanel.tsx` остаётся `@deprecated`;
  - `TrainingScreen.tsx` не импортирует значение `SessionPlayer` (только `import type { PlayerDay }`).
- **Маркеры** добавлены в 14 файлов (SRCBBScreen.tsx + 13 legacy-only, вставка одной строки в шапку, логика не
  менялась; BOM у `PLSeasonBuilder.tsx` сохранён).
- **Исправлен дефект бандла:** `TrainingScreen.tsx:1987` — `import { SessionPlayer, type PlayerDay }` →
  `import type { PlayerDay }` (значение не использовалось; тяжёлый модуль плеера больше не тянется в чанк
  `TrainingScreen` смешанным импортом).
- **Проверки этапа 1:** `he-verify srcbb` → OK (`56 parts prod-файлов, 64 внешних импортёров (baseline 64),
  16 shared-целей (baseline 16)`); `cargo test --manifest-path tools/he-verify/Cargo.toml srcbb` → 8 passed;
  `tsgo --noEmit` exit 0; целевые тесты S-04 (7 файлов / 143 теста) и session-player/pl — зелёные.
- **Остаётся этап 2/3** (перенос shared-библиотек и перевод маршрута ПЛ-авто на v2) — отдельные PR по плану §4.
