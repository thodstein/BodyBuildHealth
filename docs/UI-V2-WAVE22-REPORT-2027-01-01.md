# UI v2 · Волна 22 — «Студия диагностики» (DG-01…DG-05)

Дата: 2027-01-01. Ветка `main`. Закрыта вся волна 22 (§5, §9 MASTER-PLAN): полный редизайн оболочки и 6 хабов
«Студии диагностики» на дизайн-систему v2 (Training Ledger), удаление Blackline Lab (`DiagnosticLab.css`, `.dl-*`,
`--dl-*`), обновление гардов и тестов, визуальный QA.

## 1. DG-01 — оболочка студии на v2

- Файлы: `DiagnosticStudioHub.tsx`, `DiagnosticStageRail.tsx`, `DiagnosticStagePanel.tsx`,
  `DiagnosticCasesPanel.tsx`, `diagnostic-studio-model.ts`, `DiagnosticStudio.css`, `DiagnosticStudioStages.css`.
- `diagnostic-studio-model.ts`: emoji-поля `icon` заменены на `iconName: IconName` (type-only импорт из
  `../../kit/Icon`); `studioTabLabel` возвращает подпись без эмодзи (`'ТА'`, фолбэк `'Маршрут'`). Маппинг иконок:
  этапы — `search/flask/target/dumbbell/camera/refresh`; вкладки — `home/file/dumbbell/activity/kettlebell/zap/target/award`;
  направления — те же, что у вкладок.
- Оболочка: все классы `.dg-*` (hero/overline/title/subtitle/chips/ruler, crumb, tabs, overview chain/directions/cells,
  workspace, rail, panel, facts/gaps/hyp/ corr/ex/tech/dyn/retest, evidence/explain `<details>`, cases list/detail),
  иконки — `<Icon>`; эмодзи в шелле и модели — 0. Scope-класс `ds-workspace` сохранён ровно на двух секциях
  рабочей области (`className="ds-workspace dg-workspace"` / `... dg-workspace--cases`) — его используют CSS хабов.
- CSS: `DiagnosticStudio.css` (мастхед-сериф, линейка показаний, чипы/кнопки/раскрытия, 390/1440, reduced-motion) и
  `DiagnosticStudioStages.css` (вертикальный рельс-степпер на десктопе, горизонтальный на 390, Ledger-строки
  фактов/дельт, карточки гипотез/коррекций/упражнений, `<details>` с маркером, кейсы). Только токены v2
  (`--ink/--surface-*/--rule*/--accent*/--ok/--warn/--danger/--info`, `--radius-*`, `--font-*`, `--motion-*`,
  `--focus-ring`), без градиентов/`backdrop-filter`/`!important`/сырых hex/`--ds-*`; все селекторы scoped `.diag-studio`.
- Заголовки оболочки — `role="heading" aria-level` (не `<h2>`), чтобы не попадать под legacy-правила
  `.training-screen h2/h3/h4` из `styles.css` (градиентный текст-филл и принудительные размеры на мобильных).
- Контракты сохранены: все `data-diag-*`, `data-case-*`, `data-testid`, `diag-studio-tab-*`/`diag-studio-panel-*`,
  `aria-controls` только у активной вкладки, roving `tabIndex`, клавиатура Arrow/Home/End, фокус на панель,
  `he_diag_studio_last_v1`, `initialMode/initialStage/requestId/movementProps`, ленивые хабы, `apk-share` вызовы в кейсах.

## 2. DG-02 — 6 хабов (параллельные воркеры, непересекающиеся файлы)

| Хаб | Файлы (TSX/CSS) | Эмодзи | Инлайн-стили | `!important` | Градиенты | `.dl-*` / `--dl-*` |
|---|---|---|---|---|---|---|
| ББ | `BBDiagnosticsHub`, `bb-hub-*` (10 tab/controls/cards), `bb-hub-lab.css` | 131→0 | 361→1 (CSS-var кольца) | 116→0 | 4→0 | 153/206→0 |
| ПЛ·Движение | `DiagnosticsHub`, `LiftMasterCard`, `movement-diag-lab.css` | 158→0 | 597→4 (CSS-var геометрия `--lm-x/y`) | 73→0 | 16→0 | 775/710→0 |
| ТА | `WLDiagnosticsHub`, `wl-diag-lab.css` | 143→0 | 410→0 | 77→0 | 1→0 | 39/104→0 |
| Стронг | `StrongmanDiagnosticsHub`, `strongman-diag-lab.css` | 151→0 | 258→0 | 85→0 | 4→0 | 139/133→0 |
| Арм | `ArmDiagnosticsHub`, `arm-hub-*` (6), `arm-diag-lab.css` | 158→0 | 59→3 (CSS-var `--ad-h/w`) | 109→0 | 4→0 | 241/230→0 |
| Армлифтинг | `ArmliftingDiagnosticsHub`, `armlifting-diag-lab.css` (новый) | 75→0 | 40→1 (CSS-var `--al-w`) | 0 | 3→0 | 0/0 |

- Во всех 6 хабах: эмодзи → `<Icon>` или текст, инлайн-стили → классы (динамическая геометрия — через CSS-переменные),
  палитра — токены v2 через локальные `--bb-*`/`--lm-*`/`--wl-*`/`--sm-*`/`--ad-*`/`--al-*`; CSS scoped под
  `.diag-studio .ds-workspace <корневой класс хаба>`; 44px-таргеты, `:focus-visible`, `prefers-reduced-motion`,
  390/1440; без градиентов, `backdrop-filter`, `!important` и сырых hex. Исключение — 4 подъёма z-index в
  `bb-hub-lab.css` (`main:has(.bb-lab-select__backdrop|.bb-lab-pose-stage)`, `.screen.training-screen:has(...)`) без `!important`.
- Сохранены все `data-bb*/data-wl*/data-sm*/data-arm*/data-lift*`, id/ARIA/клавиатура, ключи `localStorage`, экспорты,
  `HUB_SECTIONS`/`sec-13`, APK-маркеры (`printHtmlApk/saveTextFileApk/saveCsvApk/shareOutcomeLabel` в WL/Стронге,
  отсутствие запрещённых API), `he_*`-ключи.
- `LiftMasterCard`: конец строки статуса `capture-quality`/`angle-check` — иконки `checkCircle/info/alertTriangle`
  вместо `✓/ℹ/⚠`; убраны `⏳/⏸/⏺/〰` из служебных сообщений.

## 3. DG-03 — навигация

- Контракт `DiagnosticStudioHubProps` и deep-link алиасы (`diagnostic_studio`, `diagnostics_hub`, `bb_diagnostics`,
  `wl_diagnostics_hub`, `strongman_diagnostics_hub`, `arm_diagnostics_hub`, `arm_lifting_diagnostics`) не менялись;
  `he_diag_studio_last_v1`, `remember('overview')`, `requestId`, переход «этап → вкладка хаба» сохранены.
- Проверено тестами `arm-lifting-nav.test.tsx` (5), `training-studio-routing.test.tsx` и `diagnostic-studio-hub.test.tsx`.

## 4. DG-04 — остатки функционала

- **R-01 тихие часы** для ретест-напоминаний уже реализованы в `diagnostic-studio-reminders.ts`
  (`loadQuietHoursPrefs`, `quietShiftNoResurrect`) — изменений не потребовалось.
- **Печатная тема отчёта** (`diagnostic-studio-report.ts`) уже автономна: `color-scheme: light dark`,
  светлая печать `@media print` + тёмная тема `prefers-color-scheme: dark`; отчёт не зависит от токенов студии.
- **3D-слой** — вне волны: ссылки в «Биомеханику» оставлены как есть (Biomechanics frozen).
- **RU/EN (новые поверхности)**: `diagnostic-studio-i18n.ts` дополнен `DIAG_TAB_EN`, `DIAG_DIRECTION_SHORT_EN`,
  `DIAG_DIRECTION_SUBTITLE_EN`; `DiagnosticStudioHub` переведён на `useDiagT` (мастхед, чипы, линейка, крошка, вкладки,
  маршрут, направления, CTA, дисклеймеры). Хабы: заголовки/вкладки — EN через `useDiagT` (`BB_TAB_EN`, `WL_TAB_EN`,
  `SM_TAB_EN`, `LM_SECTION_EN`, заголовки `DiagnosticsHub`/`LiftMasterCard`), Арм/Армлифтинг — полный RU/EN/ES через
  `armL` и словари `arm-i18n` (добавлены 98+75 ключей в `ui-02/ui-06/ui-07/ui-11` EN/ES; `arm-i18n-parity.test.ts` — 4/4).
  Внутренние тексты ББ/ПЛ/ТА/Стронга остаются RU (фолбэк) — зафиксировано как остаток для финальной полировки.

## 5. DG-05 — гарды, тесты, QA

- **Удалён Blackline Lab**: `DiagnosticLab.css` удалён; импорт убран из `DiagnosticStudioHub.tsx`; переходный
  `--dl-*`-шим удалён из `DiagnosticStudio.css`; `.dl-*`/`--dl-*` в шелле, хабах и их CSS — 0.
- Новый `diagnostic-studio-design-v2.test.ts` (19 тестов): отсутствие эмодзи/инлайн-стилей (кроме CSS-переменных),
  отсутствие `.dl-*`/`--dl-*`, scoped-селекторы всех 6 CSS (исключение — 4 `:has()`-подъёма BB), запрет
  gradient/backdrop/`!important`/hex, наличие `data-*`/ключей/экспортов, APK-маркеры WL/Стронга.
- Переписаны гарды: `strongman-diagnostics-corrective.test.tsx` (v2-контракт см-хаба), тесты Armlifting/LiftMaster/
  Arm/BB под новые подписи (иконки вместо эмодзи, класс-CSS вместо инлайн `min-height`), `studio-legacy-style-guard`
  включает `DiagnosticStudio.css` и `DiagnosticStudioStages.css`.
- Заголовки хабов переведены с `<h2>…<h4>` на `role="heading" aria-level` (16 мест) — обход legacy
  `.training-screen h2..h4 !important` (градиентный текст и принудительные размеры на мобильных); ARIA-роль сохранена.

### Проверки

- `npx tsgo --noEmit -p tsconfig.json` → exit 0.
- `npm run verify:apk-design` → `[check-apk-markers] OK: all APK design markers in place.`
- Vitest (целевые наборы волны): оболочка + design-v2 — 7 файлов / 77 passed; хабы и гарды — 12 файлов / 325 passed;
  Armlifting — 13 файлов / 86 passed; Arm hub — 12 файлов / 162 passed; BB — 8 файлов / 99 passed; Movement — 5 файлов /
  122 passed; Стронг — 5 файлов / 55 passed; ТА — 5 файлов / 92 passed; навигация (`arm-lifting-nav`,
  `training-studio-routing`, `hubs-apk-print`, `arm-top-ui`, `arm-remaining-ui`) — 5 файлов / 56 passed;
  `rest-hooks-native` — 68 passed; `arm-i18n-parity` — 4 passed.
- Визуальный QA `.tmp/qa/qa-diagnostic-studio.mjs` (8 вкладок + этап «Причина» ББ):
  - web: 36 скриншотов (390/1440 × dark/light) — contrast 0, issues 0, pageErrors 0;
  - APK native light 390: 9 скриншотов — contrast 0, issues 0, pageErrors 0.
  - Найдено и исправлено в ходе QA: заголовки хабов под legacy `.training-screen h2` (→ ARIA-heading), `ad-chip`
    green на `ok-soft` в light (текст → `--ink`), активная вкладка ТА в APK-light (текст → `--wl-ink`).

## 6. Остатки/риски

- Внутренние тексты хабов ББ/ПЛ·Движение/ТА/Стронг — RU (EN: заголовки и вкладки; Арм и Армлифтинг — полный EN/ES).
- `BbPoseCard`: полноэкранная сцена теперь inline `position: fixed` внутри хаба (без портала в `body`) —
  z-index поднят `:has(.bb-lab-pose-stage)`.
- Внешние дочерние компоненты (`PopupSelect`, `VideoHubLinkCard`, `OrthoScreenCard`) могут рендерить собственные
  inline-стили — вне файлов хаба.
