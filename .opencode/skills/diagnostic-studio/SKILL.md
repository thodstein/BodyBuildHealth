---
name: Diagnostic Studio (Студия диагностики)
description: Единая «Студия диагностики» BodyBuildHealth — оболочка над шестью диагностическими хабами (ББ, ПЛ·Движение, ТА, Стронг, Арм, Армлифтинг), маршрут «диагностика → причина → коррекция → упражнения → техника → динамика», верхние подвкладки, рельс и панель этапов, 6 адаптеров на движках, кейсы с ретестами/отчётом, реестр доказательности, RU/EN, initialTab, deep-link и обратная совместимость. Используй при правках DiagnosticStudioHub.tsx, diagnostic-studio-model.ts, DiagnosticStudio.css, DiagnosticStudioStages.css, DiagnosticStageRail/Panel.tsx, DiagnosticCasesPanel.tsx, diagnostic-studio-{stages,case,case-sync,evidence,report,reminders,explain,i18n,links,adapters}.ts, diagnostic-studio-adapter-*.ts, диагностических хабов (*DiagnosticsHub.tsx, DiagnosticsHub.tsx, LiftMasterCard.tsx), TrainingScreen/nav/dashboard в части диагностики.
---

# Diagnostic Studio — студия диагностики BodyBuildHealth

Навык описывает единый вход в шесть диагностических хабов и правила безопасного развития студии.
Полное исследование — `docs/DIAGNOSTIC-STUDIO-RESEARCH-2026-12-28.md`, план и отчёт волны 1 — `docs/DIAGNOSTIC-STUDIO-MASTER-PLAN-2026-12-28.md`,
редизайн — `docs/DIAGNOSTIC-STUDIO-REDESIGN-2026-12-28.md`, волны 2–5 (этапы, кейс, доказательность) — `docs/DIAGNOSTIC-STUDIO-WAVES-2-5-2026-12-29.md`.

## Когда применять

- Правки `DiagnosticStudioHub.tsx`, `diagnostic-studio-model.ts`, `DiagnosticStudio.css`.
- Изменения навигации/дашборда вокруг `diagnostic_studio` (`TrainingScreen.tsx`, `nav.ts`, `shared.ts`, `TrainingIntelligenceDashboard.tsx`).
- Добавление этапа/направления/заметки маршрута, исправление deep-link или `initialTab`.
- Планирование и реализация волн 2–5: «Причина», «Динамика», единая карточка коррекции, сквозной кейс, ретест.
- Вопросы «почему открылась не та вкладка», «куда пропала старая кнопка», «как добавить седьмое направление».

## Инварианты

- **Студия — оболочка, не второй движок.** Расчёты остаются в существующих движках хабов; не копировать формулы и пороги.
- **Один вход.** В дашборде и поднавигации — один пункт `diagnostic_studio`; 6 направлений только внутри студии.
- **Обратная совместимость.** Старые id (`bb_diagnostics_hub`, `diagnostics_hub`, `wl_diagnostics_hub`, `strongman_diagnostics_hub`, `arm_diagnostics_hub`, `arm_lifting_diagnostics`) остаются алиасами зоны и открывают студию на своём направлении через `studioModeFromLegacyTab`.
- **Ключи localStorage не менять** (`he_bb_diagnostics_hub_v1`, `he_lift_master_v1`, `he_wl_diagnostics_hub_v1`, `he_strongman_diagnostics_hub_v1`, `he_arm_diagnostics_hub_v4`, `he_armlifting_diag_v1` и др.).
- **Нет источника — нет числа.** Новые нормы/пороги/дозы — только с URL/DOI/`file:line`; иначе «нет данных».
- **Не диагноз.** Причины — гипотезы с уверенностью; красные флаги → остановка и врач; скрининг ≠ диагноз.
- **Только текущий контент.** В `notes`/маршруте писать то, что реально есть в коде; будущее — в план, не в UI как обещание.
- **Offline-first.** Без новых сетевых зависимостей и без новых npm-пакетов для оболочки.

## Архитектура

```
TrainingScreen.tsx
  goTab(t):
    studioModeFromLegacyTab(t) → mode, setTab('diagnostic_studio')
  zone==='calculators' → <DiagnosticStudioHub initialMode={diagStudioMode} requestId={diagStudioRequest} movementProps={…} />

DiagnosticStudioHub.tsx
  header + 8 sub-tabs (Маршрут · Кейсы · ББ · ПЛ·Движение · ТА · Стронг · Арм · Армлифтинг)
  mode==='overview' → маршрут 6 этапов + 6 карточек направлений
  mode==='cases'    → <DiagnosticCasesPanel cases onChange onOpenDirection />
  mode!==overview   → safety-note + <DiagnosticStageRail/> + (если выбран этап) <DiagnosticStagePanel/>
                      + React.lazy нужного хаба (key = `${mode}:${activeEntryTab}`, initialTab):
     BBDiagnosticsHub · DiagnosticsHub (LiftMasterCard) · WLDiagnosticsHub ·
     StrongmanDiagnosticsHub · ArmDiagnosticsHub · ArmliftingDiagnosticsHub

DiagnosticStageRail.tsx  → 6 кнопок этапов [data-diag-rail-stage]; клик = панель этапа + вкладка хаба
DiagnosticStagePanel.tsx → снимок этапа (факты/гипотезы/коррекции/упражнения/техника/динамика),
                           реестр доказательности, «Объяснение словами», блок кейса
diagnostic-studio-adapters.ts → ленивый реестр: bb/movement/wl/strongman/arm/armlift → adapter-*.ts
diagnostic-studio-adapter-*.ts → read-only снимок из localStorage + вызовы движков хаба
```

### Файлы

| Файл                                                                           | Что внутри                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/ui/screens/TrainingScreen_parts/diagnostic-studio-model.ts`               | `DIAG_STAGES` (6), `DIAG_STUDIO_TABS` (8: `overview, cases, bb, movement, wl, strongman, arm, armlift`), `DIAG_DIRECTIONS` (6): `tabs`, `stageTab`, `notes`; `studioModeFromLegacyTab`, `stageTabFor`, `stageTabLabelFor`, `readLastStudioMode`/`saveLastStudioMode` (`he_diag_studio_last_v1`).                                                                                                                     |
| `DiagnosticStudioHub.tsx`                                                      | `DiagnosticStudioHubProps` (`initialMode`, `initialStage`, `requestId`, `movementProps`); ленивые импорты хабов; `openDirection`, `selectTab`, `remember` (не затирает память при возврате в «Маршрут»); `entry`/`hubTab` (этап → вкладка хаба + ручной выбор вкладки из панели); загрузка снимка этапа (`loadDirectionSnapshot`); кейс направления (`to-case`); `requestId` в deps; клавиатура; `data-diag-*` хуки. |
| `DiagnosticStudio.css`                                                         | `.diag-studio`, `.ds-*`; токены темы; 390/1440; 44px; reduced-motion.                                                                                                                                                                                                                                                                                                                                                |
| `DiagnosticStudioStages.css`                                                   | Рельс `.ds-rail*`, панель `.ds-stage-*`, факты/гипотезы/коррекции/техника/динамика, `.ds-evidence`, `.ds-explain`, кейсы `.ds-case*`; scoped под `.diag-studio .ds-workspace`, токены `--dl-*`.                                                                                                                                                                                                                      |
| `DiagnosticStageRail.tsx` / `DiagnosticStagePanel.tsx`                         | Рельс 6 этапов (`[data-diag-rail-stage]`) и панель этапа (`[data-diag-stage-panel]`, `[data-diag-hyp]`, `[data-diag-corr]`, `[data-diag-ex]`, `[data-diag-tech]`, `[data-diag-delta]`, `[data-diag-retest]`, `[data-diag-explain]`, `[data-diag-stage-action]`).                                                                                                                                                     |
| `DiagnosticCasesPanel.tsx`                                                     | Вкладка «Кейсы»: список (`[data-case-item]`), создание, карточка (`[data-diag-cases="detail"]`), ретест-форма (`[data-case-input]`), «Готово»/Δ, экспорт HTML/CSV/JSON/.ics, напоминания, импорт JSON, удаление в 2 шага (`[data-case-action]`).                                                                                                                                                                     |
| `diagnostic-studio-stages.ts`                                                  | Контракт снимка: `DiagDirectionSnapshot` (facts/gaps/redFlags/hypotheses/corrections/exercises/technique/dynamics/evidenceIds/note), `normalizeConfidence`, `emptySnapshot`, `readJsonRecord/readJsonArray/numOf/strOf`.                                                                                                                                                                                             |
| `diagnostic-studio-case.ts` / `case-sync.ts`                                   | `DiagnosticCase` + `he_diag_cases_v1` + `DIAG_CASE_SCHEMA`; `sanitizeDiagCase` (чужие поля отбрасываются; `YYYY-MM-DD` остаётся днём), `upsert/remove`, лимит 50, `effectiveCaseStatus`/`nextCaseRetest` (через `diagDayMs`)/`caseStageCoverage`, `canPersistDiagCases()`, `exportDiagCaseJson`/`importDiagCases`; `applySnapshotToCase` (сохраняет `appliedAt` и ретесты), `defaultRetestDue`/`retestDueMs`.        |
| `diagnostic-studio-evidence.ts`                                                | `DIAG_EVIDENCE` (8 источников с PMID/DOI/URL, уровнем, этапами, `verifiedAt`), `evidenceOrNull`, `evidenceForStage` (используется панелью этапа), `evidenceIdLine`, `DIAG_NO_DATA='нет данных'`, `DIAG_CORE_EVIDENCE_IDS`.                                                                                                                                                                                           |
| `diagnostic-studio-report.ts`                                                  | `buildDiagReportHtml` (офлайн, inline CSS, `@media print`, XSS-escape), `buildDiagReportCsv`/`buildDiagReportCsvRows`, `buildDiagReportBundle` (html+csv+BOM+json+fileNameBase).                                                                                                                                                                                                                                     |
| `diagnostic-studio-reminders.ts`                                               | `pendingRetestEvents`, `buildDiagRetestIcs` (RFC 5545, ≤75 октетов, VALARM), `scheduleDiagRetestReminders`/`cancelDiagRetestReminders` (`scheduleLocalNotificationAt`, id 760000–764999), `diagReminderId`.                                                                                                                                                                                                          |
| `diagnostic-studio-explain.ts`                                                 | `buildDiagExplain(snapshotOrCase, locale)` — офлайн-пересказ фактов/гипотез/коррекций без новых чисел и без сети.                                                                                                                                                                                                                                                                                                    |
| `diagnostic-studio-i18n.ts`                                                    | `useDiagT`, `diagText`, `diagCount` (ru-plural / en one-many), `diagDayMs` (date-only — локальная полночь), `diagDate/diagDateTime/diagDueLabel`, `DIAG_STAGE_EN`, `DIAG_STAGE_SHORT_EN`, `DIAG_DIRECTION_EN` (RU-строки модели не меняются).                                                                                                                                                                        |
| `diagnostic-studio-links.ts`                                                   | `openExerciseLab(exerciseId)` (`he_exercise_lab_v1.selectedId` + `training-open-tab`), `openBiomechanicsLab()`, `openVideoLabHub()`.                                                                                                                                                                                                                                                                                 |
| `diagnostic-studio-adapters.ts` + `adapter-{wl,sm,arm,armlift,bb,movement}.ts` | Ленивый реестр `loadDirectionSnapshot(id, now)`; адаптеры только читают localStorage и вызывают движки (без новых порогов); при пустом/битом сторе — валидный пустой снимок.                                                                                                                                                                                                                                         |
| `TrainingScreen.tsx`                                                           | `goTab` нормализует легаси; `training-open-tab` принимает все 6 направлений; один рендер студии.                                                                                                                                                                                                                                                                                                                     |
| `nav.ts` / `shared.ts` / `TrainingIntelligenceDashboard.tsx`                   | `diagnostic_studio` в `TrainingTab`, `TAB_LABELS`, `ZONES.calculators.tabs/categories`, одна карточка дашборда.                                                                                                                                                                                                                                                                                                      |

### Карта этап → внутренняя вкладка (wave 1)

| Направление | diagnose          | cause      | correct    | exercise   | technique | retest    |
| ----------- | ----------------- | ---------- | ---------- | ---------- | --------- | --------- |
| bb          | screening         | weak       | weak       | exercise   | exercise  | screening |
| movement    | — (единый мастер) | —          | —          | —          | —         | —         |
| wl          | snatch            | correction | correction | correction | video     | vbt       |
| strongman   | press             | correction | correction | correction | video     | mobility  |
| arm         | grip              | correction | correction | correction | wrist     | strength  |
| armlift     | pomost            | diag       | corr       | corr       | diag      | diag      |

Если у направления нет `stageTab`, CTA открывает направление по умолчанию (как «Мастер движения»).

## Blackline Lab — редизайн UI (28.12.2026)

Единая лабораторная система для оболочки и всех шести направлений: графитовые панели, тонкие линии, один
lime-акцент темы, `tabular-nums`, без синих/фиолетовых градиентов и «калькуляторных» синих карточек.
Отчёт и метрики до/после — `docs/DIAGNOSTIC-STUDIO-REDESIGN-2026-12-28.md`.

- **Общие классы** — `DiagnosticLab.css` (импортируется в `DiagnosticStudioHub.tsx` после `DiagnosticStudio.css`):
  `.dl-hero`, `.dl-hero-top/icon/copy/side`, `.dl-eyebrow`, `.dl-title`, `.dl-desc`, `.dl-chips`, `.dl-chip--*`,
  `.dl-callout--*`, `.dl-tabs`/`.dl-tab` (`is-active`/`aria-pressed`), `.dl-panel`, `.dl-panel__head`, `.dl-kicker`,
  `.dl-panel-title`, `.dl-panel-hint`, `.dl-card`, `.dl-section-title`, `.dl-actionbar`, `.dl-btn--primary/soft/ghost/block`,
  `.dl-grid-2/3`, `.dl-hub`. Внутри `.ds-workspace` заданы `--dl-*` и локальные `--surface-1/2`, `--border-subtle`.
- **Оболочка**: в режиме направления вместо большого hero — компактный `.ds-crumb` (назад, eyebrow, название,
  чипы); на 390px `.ds-crumb-meta` уходит на свою строку (не перекрывается плавающими кнопками шапки).
- **Пер-хаб слои** (scoped под `.diag-studio .ds-workspace`, импортируются самими хабами):
  `bb-hub-lab.css`, `movement-diag-lab.css`, `wl-diag-lab.css`, `strongman-diag-lab.css`, `arm-diag-lab.css`.
  `arm-diag-lab.css` переопределяет `ad-*` только внутри студии — `arm-design-system.tsx`, `arm-design.css` и
  ARM-планировщик не трогаем.
- **Контракт**: `src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-lab-redesign.test.ts` проверяет наличие
  `.dl-hero`/`.dl-tabs`/lab CSS, scoped-селекторы, отсутствие сырого accent-hex, отсутствие `ds-hero--compact` в
  режиме направления. Тесты хабов по `data-bb`/`data-wl`/`data-sm`/`data-arm`/`data-lift` и текстам должны
  оставаться зелёными; визуальные source-guard тесты старой синей палитры обновлены осознанно.
- **Ловушки**:
  - `.dl-callout` — flex (иконка + текст): если внутри инлайн-`<b>` посреди фразы, для такого блока нужен
    `display: block` (пример: `.bb-lab .dl-callout` в `bb-hub-lab.css`), иначе на 390px слова сжимаются в колонку.
  - Старые хабы сохраняют inline-палитру; CSS-слои перекрывают её через `[style*='rgb(10, 22, 41)']` и т.п.
    Помни: React сериализует hex в `rgb()/rgba()`, а замена inline-стилей на классы требует синхронной правки CSS.
  - `LiftMasterCard`/`BBDiagnosticsHub`/`WLDiagnosticsHub`/`StrongmanDiagnosticsHub`/`Arm*` большие и не
    prettier-clean: не запускай `prettier --write` по ним; правь точечно Node-скриптами, следи `git diff --numstat`.
  - `formatter-on-save` может переформатировать файл при `Edit`: для больших хабов используй точечные Node-замены.
  - После редизайна проверяй `tooSmall`/`smallText`/overflow в браузере на 390×844 и 1440×900 (dark/light/amoled):
    `diagnostic-lab` слой задаёт 44px и 10px-пол, но инлайн-стили могут вернуть старые размеры.
  - Семантика в light: `--dl-ok/info/warn/danger` идут от `--ss-*`; APK-light (`html.app-native[data-apk-theme='light']`
    в `styles-native.css`) должен объявлять те же `--ss-*`, иначе на белом фоне останутся тёмные значения. Внутри
    `.ds-workspace` legacy `--success/--ok/--info/--warning/--danger` заалиасены на `--dl-*`.
  - Шит `BbSheetSelect` рендерится inline внутри `.screen` (stacking context `z-index:1` под `main`); чтобы он был
    выше нижней навигации (`z-index:100`), `bb-hub-lab.css` поднимает `main:has(.bb-lab-select__backdrop)` и `.screen`
    до `z-index:1300`. Если меняешь структуру/портал — перепроверь hit-test кнопки «Готово» на 390px.

## Как добавить направление или этап

1. Обнови `diagnostic-studio-model.ts`: `DiagDirectionId`/`DiagStudioTab` (если новое направление), `DIAG_STUDIO_TABS`, `DIAG_DIRECTIONS` (`tabs`, `stageTab` только на реальные вкладки, `notes` по факту кода).
2. Добавь legacy-маппинг в `studioModeFromLegacyTab` (если есть старый id) и алиас в `TAB_TO_ZONE` (`nav.ts`).
3. Добавь ленивый импорт и ветку рендера в `DiagnosticStudioHub.tsx`; если хаб получает `initialTab` — добавь проп и валидируй его в `useState` инициализаторе (как в существующих пяти).
4. Подключи старый id в `training-open-tab` (`TrainingScreen.tsx`) и, при необходимости, в `CALC_TABS`/`effectiveTab` (студия уже покрывает легаси через `studioModeFromLegacyTab`).
5. Обнови дашборд (одна карточка) и `nav.ts` (одна вкладка `diagnostic_studio` в нужной категории).
6. Тесты: `diagnostic-studio-model.test.ts`, `diagnostic-studio-hub.test.tsx`, `diagnostic-studio-initial-tab.test.tsx`; обнови `arm-lifting-nav.test.tsx`/`training-native.test.tsx` при изменении навигации.

## Ловушки

- **Не возвращай 6 пилюль в навигацию.** Они были причиной «непонятно чем»; старые id должны работать только как алиасы/deep-link.
- **`goTab('diagnostic_studio')` сбрасывает `diagStudioMode` в `overview` и инкрементит `diagStudioRequest`.** Если открываешь студию из события на конкретное направление, передавай легаси-id через `goTab` (он сам нормализует); не обходи `goTab` прямым `setTab` — иначе `diagStudioMode`/`requestId` разъедутся (это же касается `he_training_tab` и `__navigateToTrainingTab`).
- **Повторный deep-link на тот же раздел** должен менять `requestId`, иначе React не перезапустит эффект синхронизации; `TrainingScreen` уже передаёт растущий `diagStudioRequest`.
- **`remember('overview')` не должен перезаписывать последнее направление**, иначе «Продолжить» исчезает. Сейчас `remember` игнорирует `overview`; не сломай это.
- **`Тесты-строки` в `ta-tools-deeplinks-2026-12.test.ts`** проверяют наличие строк `goTab('wl_diagnostics_hub' as TrainingTab)` и `goTab('strongman_diagnostics_hub' as TrainingTab)` в `TrainingScreen.tsx`. Не заменяй их на прямой `goTab('diagnostic_studio')`, пока тест не обновлён осознанно.
- **`training-native.test.tsx`** проверяет, что категории зоны покрывают `calc.tabs` без дублей: при изменении `nav.ts` сохраняй соответствие.
- **Ленивые хабы в jsdom:** в тестах оболочки мокируй модули хабов; для реальных хабов используй `waitFor`/`findBy*` и чисти `localStorage` в `afterEach`.
- **Дубли подписи в ячейке:** если `tabLabel === stage.label` (например, «Коррекция → Коррекция»), не показывай вкладку повторно.
- **Стили:** только `.diag-studio`/`.ds-*`; не добавляй raw accent-hex; новые глобальные селекторы ломают `verify:apk-design`.
- **Не трогай** `public/mediapipe/*`, `src/ui/screens/TrainingScreen_parts/VideoLabHub.tsx` и прочие чужие WIP-файлы без явной необходимости.

## Проверки

```bash
npm run type-check
node --max-old-space-size=6144 ./node_modules/vitest/vitest.mjs run \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-model.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-hub.test.tsx \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-initial-tab.test.tsx \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-lab-redesign.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-{case,case-sync,report,evidence,i18n,reminders,explain,stages}.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-stages-ui.test.tsx \
  src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-studio-adapter-{wl,sm,arm,armlift,bb,movement}.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/arm-lifting-nav.test.tsx \
  src/ui/__tests__/training-native.test.tsx
npm run verify:apk-design
npx prettier --check src/ui/screens/TrainingScreen_parts/DiagnosticStudio*.{tsx,css} \
  src/ui/screens/TrainingScreen_parts/diagnostic-studio-*.ts \
  src/ui/screens/TrainingScreen_parts/DiagnosticStage*.tsx \
  src/ui/screens/TrainingScreen_parts/DiagnosticCasesPanel.tsx
# production build (обычный vite build; при 8 ГБ RAM — с --max-old-space-size=8192)
node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build
```

Визуальный QA: 390×844 и 1440×900, темы dark/light/amoled/apk-light (`data-theme='light'`; для APK — `html.app-native` + `data-apk-theme='amoled'|'light'`),
`scrollWidth <= innerWidth`, кнопки ≥44px в студии, текст ≥10px, консоль без ошибок (кроме заблокированных внешних telegram/supabase). Скриншоты — в `%TEMP%`, не в репозитории.

## Волны 2–5 — реализовано (29.12.2026)

Отчёт — `docs/DIAGNOSTIC-STUDIO-WAVES-2-5-2026-12-29.md`.

- **Волна 2 (этапы):** рельс 6 этапов (`DiagnosticStageRail`) + панель этапа (`DiagnosticStagePanel`) в каждом направлении;
  6 read-only адаптеров (`diagnostic-studio-adapter-*.ts`) через ленивый реестр `diagnostic-studio-adapters.ts`; единый словарь этапов.
- **Волна 3 (коррекция/техника/отчёт):** единые карточки коррекций (P1–P3, доза, кью, регрессия/прогрессия, «открыть вкладку → в план»),
  deep-link `openExerciseLab`/`openBiomechanicsLab`/`openVideoLabHub`, сценарий техники (ошибка → кью → дрилл → проверка),
  `diagnostic-studio-report.ts` (HTML/CSV/JSON офлайн).
- **Волна 4 (кейс):** `diagnostic-studio-case.ts` (`he_diag_cases_v1`), `applySnapshotToCase`, вкладка «Кейсы» (`DiagnosticCasesPanel`),
  ретест-планировщик (метрика/дата/условия/Δ), напоминания (`scheduleLocalNotificationAt`, `.ics`), импорт/экспорт, RU/EN (`diagnostic-studio-i18n.ts`).
- **Волна 5 (доказательность):** `diagnostic-studio-evidence.ts` (8 источников, «нет данных» при отсутствии), «Объяснение словами»
  (`diagnostic-studio-explain.ts`, офлайн-пересказ фактов без новых чисел), 3D/CV — только deep-link в существующие модули.

### Ловушки волн 2–5

- **Адаптер не тянет React/хаб-файлы.** `diagnostic-studio-adapter-*.ts` импортируют движки и `localStorage`-хелперы, но НЕ
  `*DiagnosticsHub.tsx`/`LiftMasterCard.tsx` (там React и CSS-импорты). Исключение — `bb-hub-state.ts` (чистый, без CSS).
- **Адаптер только читает.** Никаких `localStorage.setItem`/save-функций; битый JSON → валидный пустой снимок, без исключений.
- **Новых порогов не добавлять.** Причина/коррекции/техника/динамика — только из движков (`diagnose*`, `rank*`, `correctives*`, `*Trend`).
  Где движок не отдаёт уверенность (ПЛ·Движение) — `confidence` по фактам + обязательная оговорка в `contradicting`.
- **`numOf('')` → `null` (никогда не 0).** Пустое поле — это «нет данных»; `0` — только явный ноль. Не заменяй `numOf` на `Number(x)` —
  иначе пустые `ankleDeg`/`rir`/`pauseSeconds` дают ложные «Ankle 0°», «RIR 0» и флаги техники.
- **Даты-дни:** `YYYY-MM-DD` сравнивать/показывать через `diagDayMs` (локальная полночь), не `Date.parse` (UTC-полночь сдвигает день).
- **Отчёт:** `supportingNotes/contradictingNotes` гипотез обязательны в HTML и CSV (иначе сигналы движка теряются).
- **Запись кейса:** проверяй `canPersistDiagCases()` и результат `upsertDiagCase`; при недоступном localStorage UI пишет «не сохранится», а не «сохранено».
  При удалении кейса/ретеста и отметке «Готово» вызывай `cancelDiagRetestReminders`.
- **Моки в тестах оболочки:** мокай `../diagnostic-studio-adapters` (иначе динамический импорт тянет реальные движки).
- **Вкладок теперь 8** (`overview, cases, bb, movement, wl, strongman, arm, armlift`): тесты, которые считают `[role="tab"][data-diag-tab]`
  или `DIAG_STUDIO_TABS`, ждут число 8 (не 7).
- **`DiagStudioTab` ≠ только направления:** `'overview' | 'cases' | DiagDirectionId`. Не индексируй `DIAG_DIRECTIONS_BY_ID[mode]`
  без проверки `isDirectionMode` (иначе `undefined` для `cases`/`overview`).
- **Этап → хаб:** `entry {id, stage}` + `hubTab` (`hubTab` перекрывает маппинг этапа для кнопок «Открыть вкладку» панели).
  `openDirection` фокусирует панель (`focusPanelAfterOpen`), `toggleStage` снимает этап и возвращает хаб на дефолтную вкладку.
- **Кейс:** `sanitizeDiagCase` отбрасывает чужие поля; `YYYY-MM-DD` в `at/dueAt/doneAt` не переводить в UTC-ISO (иначе день сдвигается в
  отрицательных поясах); `upsertDiagCase` вытесняет только `draft` при 50 кейсах; `applySnapshotToCase` не трогает `retests` и сохраняет
  `appliedAt/appliedVia` коррекций по id.
- **Уведомления:** id студии — 760000–764999 (`DIAG_RETEST_ID_BASE`); не пересекай с 41000/42000/43000/650000/690000/730000/8801.
  В web/TG `scheduleLocalNotificationAt` возвращает `false` — UI обязан честно предложить `.ics`.
- **Deep-link в лабораторию упражнений** — через `he_exercise_lab_v1.selectedId` (сохранять остальные поля ключа) + `training-open-tab`
  `exercise_lab`; в «Биомеханику» — только `tab: 'biomechanics_lab'` (секция/упражнение снаружи не передаются, файл не трогаем).
- **APK-контролы:** в студии нет `window.confirm`, `<select>`, `type=checkbox`, `navigator.clipboard`, `a.download`, `window.open`,
  `window.print` — только `src/core/apk-share.ts` (`saveTextFileApk`/`saveCsvApk`/`printHtmlApk`/`shareOutcomeLabel`).
- **Большие адаптеры** (34–53 КБ) не форматировать вслепую — только `prettier --check`/точечно; новые файлы держим prettier-clean.
- **Память машины:** при 8 ГБ RAM параллельные `tsgo`/`vitest`/`vite build` валят среду OOM — гоняй проверки по одной, `vite build` с
  `--max-old-space-size=8192`, не запускай `vitest` и `tsgo` одновременно.

Медицинские границы — навык `biomechanics-safety-medical`/`research`; доказательность — `research`; тесты — `testing-workflow`; UI/APK — `ui-design` + `app-design-quality`.
