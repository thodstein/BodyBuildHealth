# Дизайн-система v2 — «Lumen Ledger» (волна 16 / UI-W0)

> Единый визуальный язык BodyBuildHealth для **всех** вкладок приложения (кроме студии «Биомеханика» —
> она остаётся frozen, и Windows-десктопа — его оформление ведёт отдельный агент).
> План и волны: `docs/MASTER-PLAN-2026-12-30.md` §8 (UI-серия). Отчёт волны: `docs/UI-V2-REPORT-2026-12-31.md`.

## 1. Идея и сигнатура

**«Lumen Ledger» — световой журнал мастера.** Приборная панель в стекле и свете: глубокий графитовый холст
(не чёрный) с 1–2 мягкими световыми полями (aurora) на экран; серифные заголовки-обложки + чистый sans;
тонкие 1px-линейки; табличные цифры; **стекло только на слоях навигации и оверлеев** (верхний контекст-бар,
док/рейл, сегмент-рейл, палитра команд, шиты, тосты). Контент — спокойные solid/tinted поверхности.

Четыре сигнатуры:

1. **Световая линза** — активный пункт дока/рейла/сегмента подсвечен мягким aurora-свечением изнутри стекла
   (`--accent-soft` → `transparent` + 2px underline `--accent`).
2. **Линейка показаний** (`StatRuler`, `.lx-ruler`) — 3–5 ключевых чисел `tabular-nums` с оверлайн-подписями
   сразу под заголовком экрана.
3. **Стеклянная капсула навигации** (`.lx-rail`, в UI-W1 — `Dock`/`Rail`) с центральной «＋» и магнитом к активной вкладке.
4. **Серифная обложка экрана** (`ScreenHeader`, `.lx-header__title`, display 28–34px, Palatino/Georgia) + оверлайн 11px uppercase.

**Анти-слоп (запрещено):** фиолетовые градиенты «без причины», одинаковые скруглённые карточки на всё, glow/пульсации
на каждом элементе, стекло на контентных карточках, тени-«облака», неон-рейнбоу, анимация каждого чиха, эмодзи в
заголовках/кнопках/табах (заменяются на `Icon` по волнам). Свет и стекло — дозированно: chrome + 1–2 акцента на экран.

## 2. Темы (4) и где они живут

| Тема              | Селектор                                                             | Характер                                                           |
| ----------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **dark** (дефолт) | `:root:not([data-theme='light']):not([data-apk-theme='light'])`      | графит `#0b0d11`, поверхности `#12151c/#181c25/#202633`, лайм-акцент |
| **light**         | `[data-theme='light']` и `html.app-native:root[data-apk-theme='light']` | фарфор: `#f3f1ec`, карточки `#fffdfa`, ink `#15171c`; web-акцент `#006b45`, APK-light `#366b00` |
| **amoled**        | `html.app-native:root[data-apk-theme='amoled']`                      | истинный чёрный `#000`, поверхности `#08090c/#0d0f13/#14171d`, тонкие световые кромки `--rule` |

Где объявлены токены:

- `src/styles.css` → раздел **`127. DESIGN V2 (LUMEN LEDGER)`** (в конце файла): общие роли `:root` (радиусы,
  шрифты, движение), тёмная палитра, светлая палитра, холст `body` с aurora, стили `.lx-*`-компонентов, fallback-ы стекла.
- `src/styles-native.css` → раздел **`127. DESIGN V2 (LUMEN LEDGER) — APK`** (в конце файла): APK-dark/amoled/light
  с селекторами `html.app-native…`, пользовательские акценты `data-apk-accent` поверх палитры, фон `html.app-native body`.
  Все селекторы обязаны начинаться с `html.app-native` (проверяет `verify:apk-design`), raw-hex `#c9f73a/#00e68a`
  допускается только в строках, начинающихся с `--accent`.
- `src/styles-athletic.css` → хвост `DESIGN V2 ALIASES (Lumen Ledger)`: поверхности/чернила `.ath-*` в light/amoled
  подтягиваются к палитре v2 (`.ath-scope` сохраняет свои ink-токены).

Старые имена (`--text`, `--text-dim`, `--card-bg`, `--border`, `--radius*`, `--accent*`, `--success/--warning/--danger/--info`,
`--transition-*`, `--surface-1..3`) **замаплены на роли v2** — существующие экраны получают новую палитру без переписывания.
Второй словарь токенов и папка `design-system/` не создаются.

### 2.1. Роли токенов

| Роль            | Токены                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Поверхности     | `--bg` · `--bg-secondary` · `--bg-tertiary` · `--surface-1..3` · `--surface-glass` · `--card-bg(-hover/-active)` |
| Чернила         | `--ink` · `--ink-dim` · `--ink-faint` (алиасы: `--text` → ink, `--text-dim/muted` → ink-dim, `--text-faint` → ink-faint) |
| Линейки         | `--rule` · `--rule-strong` (`--border`, `--border-subtle/strong/bright`)                            |
| Акцент          | `--accent` · `--accent-2` · `--accent-soft` · `--accent-glow` · `--accent-line` · `--accent-contrast` |
| Семантика       | `--ok/--warn/--danger/--info` + `-soft` (алиасы `--success/--warning/--danger/--info`)              |
| Стекло и свет   | `--glass-bg` · `--glass-bg-strong` · `--glass-border` · `--glass-blur` · `--glass-highlight` · `--glass-shadow` · `--aurora-1..3` |
| Тени / фокус    | `--elev-1` · `--elev-2` · `--focus-ring`                                                            |
| Форма           | `--radius-s/m/l` = 10/14/20px (`--radius-sm`, `--radius`, `--radius-lg` — алиасы)                   |
| Типографика     | `--font-display` (Palatino/Book Antiqua/Georgia) · `--font-ui` (Inter/Aptos/system-ui) · `--font-main` |
| Движение        | `--motion-fast` 140ms · `--motion-base` 220ms · `--motion-slow` 320ms · `--ease-out cubic-bezier(.2,.7,.2,1)` |

**Контраст (проверено тестом `src/ui/kit/__tests__/design-tokens-v2.test.ts`):** ink ≥ 7:1 на `--bg`/`--surface-1`;
ink-dim/ink-faint ≥ 4.5:1 на bg/поверхностях 1–3; accent и семантика ≥ 4.5:1 на bg/`--surface-1`; `--accent-contrast`
на `--accent` ≥ 4.5:1; ink-dim на `--glass-bg-strong` ≥ 4.5:1 — во всех 4 темах. Fallback-значения — только `var(--x, #hex)`.

### 2.2. Типографика

- **Display** 34/28/24 — сериф (`--font-display`), вес 600, `letter-spacing: -0.01em`.
- **Title** 20–22 · **Lead** 16 · **Body** 15/14 · **Label** 13 · **Overline** 11 (uppercase, tracking 0.1–0.14em).
- Основной текст ≥ 12px; цифры — `font-variant-numeric: tabular-nums` (`.lx-num`); микрошрифт < 9px запрещён (аудит = 0).
- Заголовки экранов — через `ScreenHeader` (h1); в разделах/карточках допускается `<h2>`/`.lx-display`.
  `AppBar` — контекстная строка (крошки/контекст), а не заголовок: role=heading он не выставляет.

### 2.3. Стекло и движение

- `backdrop-filter` — **только** у chrome-классов: `.lx-bar`, `.lx-rail`, `.lx-sheet` (в UI-W1 также `.lx-dock`, `.lx-palette`).
  На контентных карточках и таблицах — никогда.
- Не более 2 размытых слоёв одновременно на экране. Всегда есть solid-fallback:
  `@supports not (backdrop-filter…)` и `@media (prefers-reduced-transparency: reduce)` → `--bg-secondary`/`--bg-secondary`.
- Aurora-поля: 1–2 на экран, только через `--aurora-1/2` (в `body` уже 2 радиальных поля).
- Движение: press-scale 0.98, появление шита 220ms, подсветка активного пункта — всё отключается
  `@media (prefers-reduced-motion: reduce)`.
- Фокус: `:focus-visible { box-shadow: var(--focus-ring) }`; тач-цели ≥ 44×44px.

## 3. Компоненты kit (`src/ui/kit/`)

Импорт: `import { Icon, ScreenHeader, StatRuler, SegmentedRail, GlassSheet, HubGrid, HubCard, LxButton, LxBadge, AppBar } from '@/ui/kit'`.
Компоненты без сырых hex и эмодзи (guard в `kit.test.tsx`), `type="button"` по умолчанию, ARIA и клавиатура встроены.

| Компонент             | Назначение и ключевые пропсы                                                                                              | CSS-классы                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `Icon`                | 84 иконки (24-сетка, stroke 1.6, currentColor). `name`, `size`, `label?` (label → `role="img"` + aria-label, иначе `aria-hidden`) | `.lx-icon`                                         |
| `ScreenHeader`        | Обложка экрана: `overline`, `title`, `subtitle`, `actions`, `as: 'h1'\|'h2'`                                            | `.lx-header*`                                      |
| `StatRuler`           | Линейка показаний: `items: {label, value, hint?, tone?: 'accent'\|'ok'\|'warn'\|'danger'\|'info'}` (`dl/dt/dd`)          | `.lx-ruler*`                                       |
| `SegmentedRail<T>`    | Под-навигация: `items: {id,label,icon?,badge?,disabled?}`, `value`, `onChange`, `ariaLabel`, `idPrefix?`, `panelId?`, `sticky?` | `.lx-rail*`, `role=tablist/tab`, `data-tab-id`     |
| `GlassSheet`          | Стеклянный шит/диалог: `open`, `onClose`, `title`, `actions?`; портал, Escape, backdrop-клик, focus-trap, возврат фокуса   | `.lx-sheet-backdrop`, `.lx-sheet*`                 |
| `HubGrid` / `HubCard` | Хаб-раздел: `HubCard {title, overline?, icon?, reading?, hint?, onClick?, disabled?}`; 2 колонки mobile → auto-fit desktop | `.lx-hub-grid`, `.lx-hub-card*`                    |
| `LxButton`            | Кнопка pill 44px: `variant: default\|primary\|ghost\|danger`, `size: md\|sm`, `icon`, `iconRight`, `iconOnly` требует `aria-label` (обязателен типом и в dev-runtime) | `.lx-btn*`                                         |
| `LxBadge`             | Статус-бейдж: `tone`, `plain?`, `icon?`; цветная точка + текст (смысл не только цветом)                                  | `.lx-badge*`                                       |
| `AppBar`              | Презентационный ContextBar: `title` — контекстная строка (не heading; h1 даёт `ScreenHeader`), `crumbs?`, `overline?`, `onBack?`, `actions?`, `onSearch?`, `searchHint?` (⌘K на Mac / Ctrl K иначе), `onAvatar?`, `avatarText?`, `avatarBadge?`, `avatarTab?`, `compact?` | `.lx-bar*`                                         |
| `CommandPalette`      | Командная палитра (UI-W1): портал, `role=dialog`, combobox/listbox с `aria-activedescendant`, ↑/↓ с закольцовыванием, Home/End, Enter, Esc, focus-trap, возврат фокуса. Презентационная: `groups`/`query`/`onQueryChange`/`onPick` (индекс — `nav-palette.ts`) | `.lx-palette*` (стекло `.lx-sheet`)                |
| `QuickSheet`          | Быстрый лист «＋» (UI-W1) на `GlassSheet`: сетка действий (`data-quick`) + список переходов (`data-quick-link`) | `.lx-qsheet*`                                      |

**Волна UI-W1 (сделана, волна 17)** добавила оболочку: `src/ui/nav-registry.ts` (реестр), `src/ui/nav-palette.ts` (индекс
палитры), `src/ui/shell/AppChrome.tsx` (`AppContextBar` · `AppDock` · `AppSideRail` · `AppOverlays`), `CommandPalette`,
`QuickSheet`, `src/ui/native/quick-water.ts`, `src/ui/HealthHub.tsx` (+ `health-hub-model.ts`) и переключение `App.tsx` на
новую навигацию (5 слотов + «＋»: Сегодня · Тренировка · ＋ · Здоровье · Питание; Профиль — аватар в `AppBar`;
desktop-web ≥1180 — левый Rail; ⌘K — Command Palette; вторичные экраны — из Quick Sheet). `SegmentedRail` готов
заменить самодельные под-табы на экранах (UI-W3…W5).

### 3.1. Паттерны экрана (UI-W2…W7)

```tsx
<AppBar title="Студия нагрузки" crumbs={[{ label: 'Тренировка' }, { label: 'Студии' }, { label: 'Нагрузка' }]} onBack={back} onSearch={openPalette} onAvatar={openProfile} />
<ScreenHeader overline="Студия нагрузки" title="Сила" subtitle="Профиль силы, 1ПМ и рекорды" actions={<LxButton variant="primary" icon="plus">Записать</LxButton>} />
<StatRuler items={[{ label: 'Тоннаж', value: '12 480', hint: 'кг', tone: 'accent' }, { label: 'Сон', value: '7.2', hint: 'ч' }]} />
<SegmentedRail items={sections} value={section} onChange={setSection} ariaLabel="Разделы студии" idPrefix="load" panelId={(id) => `panel-${id}`} />
<HubGrid ariaLabel="Здоровье">{/* HubCard × N с живыми показаниями */}</HubGrid>
<GlassSheet open={open} onClose={close} title="Быстрое действие">{/* ... */}</GlassSheet>
```

Правила: один главный акцент на экран; взгляд — заголовок → значение → действие; состояния empty/loading/error
обязательны; пустые состояния без выдуманных нулей; 44px; клавиатура/ARIA; свет и стекло — на chrome.

## 4. Навигация (реализовано в волне 17 / UI-W1)

- **5 слотов дока** (mobile/APK/web < 1180): Сегодня (`home`) · Тренировка (`training`) · **＋** (Quick Sheet) ·
  Здоровье (хаб `tab='health'`: 4 карточки-сегмента → легаси-вкладки `labs`/`risks`/`pharma`/`support`) · Питание (`nutrition`).
  Профиль — аватар в правом верхнем углу `AppBar` (`data-tab="profile"`, бейдж `!` недозаполненного профиля).
  Вторичные (Календарь, Заметки, Журнал, Тренер, Статьи, Магазин) — из Quick Sheet («＋»: 6 быстрых действий + 7 переходов)
  и Command Palette; deep links (`NAV_TARGETS`, `resolveNavTarget`, `he_sup_nav_v1`, `he_studio_nav_v1`) сохранены.
- **Контракт DOM:** пункты дока/рейла — `button[data-tab]` с `data-badge` и `aria-current="page"`; слот «Здоровье»
  активен и на сегментах (`labs`/`risks`/`pharma`/`support`); бейдж здоровья агрегирует ключи `dockBadge` (сейчас `support`).
  Маркеры `tools/he-verify/src/apk_markers.rs` перенастроены: `data-tab={item.tab}` / `data-badge={dockBadge(navBadges, item)}` /
  `aria-current` проверяются в `src/ui/shell/AppChrome.tsx`, в `App.tsx` — `<AppContextBar>`, `<AppDock>`, `<AppOverlays>`,
  `<NativeOfflinePill>`. Глобальный `<NativeFab>` снят с App (вода вынесена в `src/ui/native/quick-water.ts`; сам компонент
  и его тесты оставлены до W7-чистки мёртвого CSS).
- **Desktop web (≥1180px):** левый стеклянный Rail (`nav[data-lx-nav="rail"]`: 4 направления + сегменты здоровья +
  «Личное»/«Материалы» + Профиль внизу), сверху `AppBar`; док скрыт media-запросом (`html:not(.app-native)`).
  Windows-десктоп (`isDesktopApp()`) остаётся на `DesktopChrome` — не тронут.
- **Command Palette (⌘K / Ctrl+K / `/`):** индекс `src/ui/nav-palette.ts` — недавние (`he_nav_recent_v1`), экраны/сегменты,
  студии (`searchStudioIndex` + EN-поля + frozen «Диагностика»/«Биомеханика»), 16 калькуляторов (алиасы `resolveStudioTarget`),
  упражнения (`searchExerciseCatalogV2`, RU→EN запросы, сопоставление с каталогом «Лаборатории»), быстрые действия;
  переходы через `go()` / `resolveStudioTarget` (алиас в `initialSubTab`) и `training-open-tab` (frozen/легаси-режимы;
  токен отмены при уходе с вкладки). Индекс и каталог v2 (~802 КБ) — в отдельном ленивом чанке
  `src/ui/shell/AppPalette.tsx` (entry его не тянет; префетч — по наведению/тапу/фокусу «Поиск», первый показ идёт
  через стеклянный шит «Загрузка поиска…», сбой чанка ловит `PaletteBoundary` с повтором при следующем открытии).
  Упражнение из палитры: `he_exercise_lab_v1.selectedId` (lab-id) либо `pendingV2Id` — `ExerciseLabMerged` выбирает
  пару или открывает «Своё упражнение» с заполненными полями, не затирая прежний выбор (при уходе с «Тренировки»
  `pendingV2Id` снимается). «＋»/действия дают haptics на APK; пилюли ContextBar — тач-цели 44px.
- **Свайпы APK:** порядок `SWIPE_ORDER` = `home → training → health → nutrition` (по кругу); на вторичных экранах свайп
  не применяется. Prefetch дедуплицирован общим кэшем `loadScreen(tab)` (один запрос чанка на экран).
- **Тема/слои:** `.lx-sheet-backdrop` поднят до `z-index: 1350` (выше дока 120 / ContextBar 110 / Rail 115);
  в светлой теме web добавлен `--accent-gradient` (`#006b45 → #005a3a`), иначе белый `--accent-contrast` наследовал
  тёмный градиент и давал < 2:1 на активном пункте дока.
- **Реестр:** `src/ui/nav-registry.ts` — единый источник (destinations, сегменты хаба, вторичные, quick actions,
  `dockBadge`, `nextSwipeTab`, недавние); `App.tsx` и `AppChrome.tsx` рендерят док/рейл/палитру/Quick Sheet из него.

## 5. Доступность и запреты

- WCAG AA: 4.5:1 обычный текст, 3:1 крупный/UI; цвет — не единственный носитель смысла.
- 44×44px тач-цели; `:focus-visible` видим во всех темах; `aria-*`/roving focus; `prefers-reduced-motion`.
- APK: без нативных `<select>`, `<input type="checkbox">`, `window.confirm`, `a.download`, `window.open`,
  `navigator.clipboard.writeText`; экспорт — через `apk-share`; `<HeroImg`/`<NativeOfflinePill` — сохраняются;
  маркеры оболочки (`App.tsx`: `<AppContextBar>`, `<AppDock>`, `<AppOverlays>`, `<NativeOfflinePill>`; `AppChrome.tsx`:
  `data-tab={item.tab}`, `data-badge={dockBadge(navBadges, item)}`, `aria-current`) осознанно обновлены в `apk_markers.rs`
  (волна 17); `<NativeFab>` снят с App — «＋» стал центральным слотом дока → Quick Sheet.
- Не трогать: `Biomechanics*`, `src/engines/biomechanics/**`, `src/engines/cv/**`, `public/mediapipe|models|biomechanics`;
  Windows-десктоп (`desktop/**`, `src/ui/desktop/**`, `src/styles-desktop.css`, `isDesktopApp()`-ветки, `core/desktop-*`);
  движки/расчёты/пороги; ключи `localStorage`; экспортные контракты; `data-*`-хуки без осознанного обновления тестов.
- Prettier-гигиена: dirty-before файлы (`LiftMasterCard`, `WLDiagnosticsHub`, `StrongmanDiagnosticsHub`, `Arm*Hub`,
  `NutritionScreen`, `athletic-ui.tsx`, `NativeIcons.tsx`, `styles-athletic.css`, …) — точечные правки скриптом, без
  переформатирования целиком.

## 6. QA и контраст-аудит (скрипты вне репозитория, `%TEMP%\opencode\`)

Скрипты волны 17 (в `%TEMP%\opencode\`, перезапуск после каждого `vite build`; используют `playwright` из `node_modules`):

| Скрипт                              | Что делает                                                                                     | Запуск                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `qa.mjs` (+ `qa-lib.mjs`)            | 15 экранов × 2 вьюпорта (390×844, 1440×900) × темы: скриншоты, overflow, NaN/undefined, pageErrors/console, видимость дока/рейла/ContextBar + клавиатура палитры (Ctrl+K, «/», ↑↓, Enter, Esc) и Quick Sheet | `QA_PLATFORM=web QA_DIST=dist node qa.mjs` (порт 4215); APK-темы — сборка `VITE_APP_PLATFORM=native ... --outDir dist-native` и `QA_PLATFORM=native QA_DIST=dist-native node qa.mjs` (порт 4216) |
| `contrast.mjs`                       | Контраст WCAG AA (композит alpha, слои фона предков, градиент — худшая пара, крупный текст 3:1), микрошрифт < 9px; отдельно счёт `.lx-*` | `QA_PLATFORM=web node contrast.mjs` (порт 4217); native — 4218           |

Экраны: `home`, `training`, `health` (хаб), `nutrition`, `labs`, `risks`, `pharma`, `support`, `profile`, `marketplace`,
`articles`, `calendar`, `notes`, `journal`, `coach`. Навигация в QA — по новой оболочке: док/рейл (`data-lx-nav`),
хаб → карточки `[data-screen="health"] [data-tab]`, Профиль — `.lx-bar__avatar`, вторичные — Quick Sheet
`[data-quick-link]`. Темы: web — `dark`/`light` (`data-theme`); native — `dark`/`amoled`/`light` (`html.app-native` +
`data-apk-theme`). Скриншоты и `report.json` — только в `%TEMP%\opencode\` (не в репозитории).

Волна 18 (UI-W2a): `qa18.mjs` и `contrast18.mjs` (там же, `%TEMP%\opencode\`) проходят «Сегодня» и «Профиль» (hero +
вкладка «Пользователь») на 390×844 и 1440×900 × темы (web dark/light; APK dark/amoled/light): скриншоты, overflow
документа и скроллеров (`.lx-home`, `.pf-hero-body`, `.profile-body`), NaN/undefined, `pageerror`/console, наличие
4 секций/линейки/плиток, тач-цели ≥44px и клавиатурный Tab; контраст — композит alpha по цепочке предков, градиенты
по худшему стопу, AA 4.5/3, микрошрифт < 9px, группировка `home` / `profile-hero` / `profile-tab` / `lx-*`.

## 7. Волны UI (карта работ)

| Волна    | Содержание                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------- |
| UI-W0    | ✅ Токены v2 (4 темы), kit (`Icon` + 8 примитивов), QA/контраст-скрипты на всё приложение, этот документ |
| UI-W1    | ✅ `nav-registry.ts`, `nav-palette.ts`, App shell: ContextBar/док 5 слотов/Rail ≥1180/CommandPalette/QuickSheet, хаб «Здоровье», свайпы/бейджи/prefetch, тесты навигации (волна 17, `docs/UI-V2-WAVE17-REPORT-2026-12-31.md`) |
| UI-W2a   | ✅ «Сегодня» (web/TG): обложка + `StatRuler` + 4 секции (чек-ин/тренировка/питание/здоровье) + плитки Quick Sheet; APK PRO-лендинг переведён на токены v2/`Icon`/`useLocale`/канон питания `nutrition_diary_v2`; Профиль: hero + subnav на v2 (`Icon`, без эмодзи, темы) (волна 18, `docs/UI-V2-WAVE18-REPORT-2026-12-31.md`) |
| UI-W2    | Сегодня · Профиль · вторичные: ✅ W2a (волна 18); ✅ W2b — вкладки Профиля: инкремент 1 (токен-слой светлой темы и v2-поверхности аккордеонов, контраст 0 на 4 вкладках web+APK) и инкремент 2 (эмодзи → `NativeIcon` в 42 файлах контента: −1005 эмодзи (+90 U+FE0F), 24 тестовых файла, гард `profile-w2b-emoji-free`, контраст 0; `UI-V2-W2B-REPORT-2026-12-31.md`); ✅ W2c — Заметки/Календарь(Планер)/Режим тренера: эмодзи-фри (гард на весь `ProfileScreen_v2`), светлая тема `.tool-screen` (§127.17), key-warning заметок, 3 теста планера исправлены; QA web 24 / native 36 скриншотов, контраст 0 (`UI-V2-W2C-REPORT-2026-12-31.md`); ⏳ дальше — W2d (Календарь/Заметки/Журнал/Тренер/Статьи/Магазин как экраны v2) и глубокая переверстка диарей/отчётов |
| UI-W3    | Тренировка: ✅ W3a инкременты 1–2 (hero 5 зон + «Планирование», шапка вкладок/поднавигация, готовность, fallback и chrome конструктора на v2), ✅ W3b (Ledger-студии: токены v2, сброс градиентных заголовков), ✅ W3c-1 (Библиотека: `--lz-*` → v2, AA-фазовые цвета, `NativeIcon`-звёзды, APK-поверхности), ✅ W3c-2 (проведение/тепловая карта `--heat-0…4`, Pulse Console таймеров, дневник `--chart-1…12` + слой светлой темы §127.20, APK-поверхности, APK light accent `#366b00`) — `UI-V2-WAVE19-REPORT-2027-01-01.md`; QA web 16+28 / native 24+42 скриншота — контраст 0. Хвост W7: эмодзи в ярлыках/библиотеке; не покрыты отдельными кадрами режимы дневника/ExerciseLab/VBT |
| UI-W4    | Питание: ✅ W4a-1 — hero на v2 (тёмная обложка, 4 карточки) + `SegmentedRail` 4 разделов, карта 25 вкладок сохранена; ✅ W4b–W4c-1 — слой §127.22 (web+APK light-тема для легаси-инлайн-цветов, accent-контейнеры → `--accent-contrast`, `.plan-glass` APK-light → `--surface-1`, `--info: #1e40af`, `--chart-10/#9a3412`/`--chart-11/#155e75`), микрокегль 9px; QA web 20 / native 30 скриншотов 4 разделов — контраст 0; ✅ W4b-2/W4c-2 — QA всех 25 вкладок: web 100 / APK 150 скриншотов, контраст 0 (hero «Рецепты BB-PP» тёмная обложка, звезда-скрим, бейдж BB, плитки графиков, mh-кит, APK `.card`, boot-loader); ✅ S-03 (Питание) — `NutritionStudioLink` в `metabolic`/`proteinkidney` + мост `he-open-training-tab` (`UI-V2-WAVE20-REPORT-2027-01-01.md`, §6–7) |
| UI-W5    | Здоровье: Labs/Risks/Pharma/Support + HS-волна 1 (7-я студия «Здоровье»). HS-1 ✅ — реестр 7 студий / 17 разделов, 5 разделов `pulse/labs/body/supps/prevention`, `health-*`/`.hbm-*` в `TrainingStudio.css` (`[data-studio='health']` → `--ok`), отчёт `UI-V2-WAVE21-REPORT-2027-01-01.md`; ✅ HS-1b–HS-1d (L1/L7/L2/L3/L5/L6, P1 3D-организм, B1 полная 2D-карта 95 зон + быстрый лог) + S-03 (Labs → RiskScreen; `embedded`); ✅ HS-2/HS-3 (волна 23, `UI-V2-WAVE23-REPORT-2027-01-01.md`): 8 разделов «Здоровья» (20 всего) — `dynamics`/`visit`/`devices` (D1–D4, V1–V3, W1–W3), S1–S4/S6, L4/L8/L9, B2/B4/B6/B8, P6/X3, Pr3/Pr5/X1/Pr6; guard `health-studio-v2-guard.test.ts`; QA web 32 / native 8 — 0; ✅ доработка 02.01.2027 (`UI-V2-WAVE23-CLEANUP-REPORT-2027-01-02.md`): B2 93 детальных якоря 3D-боли, B5 ссылка в «Суставы», X4 ассистент, Pr3 скрининг по приказу №404н, V3 IndexedDB, R5/R6, EN-хром новых блоков; ⏳ UI-W5 (v2-экран Здоровья) |
| UI-W6    | ✅ волна 22: Студия диагностики на v2 (DG-01…DG-05; `.dg-*`, 6 хабов без эмодзи/инлайн-стилей, `DiagnosticLab.css` удалён; QA web 36 / native 9 — 0; `UI-V2-WAVE22-REPORT-2027-01-01.md`) |
| UI-W7    | Полировка: эмодзи → `Icon`, raw-hex/inline-стили → токены, `!important`-долг, финальные QA/контраст 0. ⏳ Долг замерен 02.01.2027 (25 342 эмодзи, 8 603 `!important`, 41 069 inline) — полный свип за Lane A (APK-V4/V5); guard-тесты дизайна зелёные (волна 35) |

## 8. Как добавить экран/секцию в стиле v2

1. Используйте токены v2 (`--ink`, `--surface-*`, `--rule*`, `--accent*`, `--ok/warn/danger/info`, `--radius-*`,
   `--motion-*`); для цветов — только `var(--x, #fallback)`, без сырых hex в правилах.
2. Заголовок — `ScreenHeader`; контекст/крошки — `AppBar` (title — контекстная строка, не heading);
   показания — `StatRuler`; под-навигация — `SegmentedRail`; хаб — `HubGrid/HubCard`;
   оверлеи — `GlassSheet`; действия — `LxButton`; статусы — `LxBadge`; иконки — `Icon` (не эмодзи).
3. Стекло/aurora — только на chrome-слоях; контент — solid/tinted. Не более 2 размытых слоёв.
4. Проверьте: `npm run type-check`, профильные vitest, `npm run verify:apk-design`, `npx prettier --check` изменённых
   clean-файлов, `vite build`, затем `qa.mjs` и `contrast.mjs` (0 новых находок; цель волны — 0 на затронутых поверхностях).
5. Тесты-сторожа, читающие CSS (`shared-contrast`, `apk-top-pack`, `profile-token-contrast`, `athletic-design-guards`,
   `design-tokens-v2` и др.), обновляйте осознанно: проверки не удаляются, только перенастраиваются на новые значения/классы.

## Дополнение 02.01.2027 — волны 24–34 (JT, доноры D, VBT, VX)

- **Новые scoped-префиксы CSS** (только токены темы, без сырых hex/rgb/градиентов/`!important`, 44px,
  `:focus-visible`, `prefers-reduced-motion`): `.jts-*` (дашборд студии суставов), `.tp-*` (триггерные точки,
  включая `.tp-onboarding`), `.mv-*` (раздел «Движение»), `.tstudio-daily-*` (Daily scores), `.tstudio-weekly-*`
  (BodyTrack/фото прогресса), `.tstudio-joints-*` (осанка/ЛФК), `.holiday-*` (праздничный эффект), `.label-nut-*`
  (этикетка/Nutri-Score), `.lab-arch-*` (архив бланков), `.sup-plasma-*` (таймлайн плазмы), `.lib-*` (ExerciseLab:
  Booca/ SportsReflector-справочники).
- **Медиа-паки (VX-01/VX-02, волна 34)**: по решению пользователя бюджет видео не ограничен 4 МБ — взяты
  полные наборы SportsReflector (108 MP4 + 108 постеров, ~30.5 МБ) и Booca fitness-постеры (375 шт., ~29.7 МБ)
  в `public/exercise-media/{sportsreflector,booca}/`; PWA precache их не включает (`workbox.globIgnores:
  exercise-media/**`), в UI — `preload="none"`/`loading="lazy"`; вес `dist`/APK вырос осознанно.
- **Проверки дизайна**: `npm run verify:apk-design` (Rust CLI), `verify:biomechanics` (0 Python-файлов),
  `e2e/a11y-axe-audit.mjs` + `e2e/perf-lighthouse.mjs` (D-23), профильные vitest-сторожа.

## Дополнение 02.01.2027 — волна 35 (хвосты/риски)

- **Сторожа дизайна зелёные**: `design-tokens-v2`, `shared-contrast`, `athletic-design-guards`, `apk-top-pack`,
  `profile-token-contrast`, `apk-arm-pack`, `profile-w2b-emoji-free`, `apk-w2d-screens`; 3 `✎` в
  `ProfileScreen_v2` заменены на `NativeIcon name="edit"`.
- **Визуальный QA новых блоков** — `npm run qa:waves` (`e2e/waves-28-34-visual.mjs`): 13 репрезентативных
  поверхностей волн 24–34 × 390×844/1440×900 × dark/light, 52/52 шагов PASS, 0 pageErrors/consoleErrors,
  без горизонтального overflow; axe — 0 serious/critical.
- **Booca**: у карточек движений индивидуальные фазы и длительность (`data-booca-motion-phases` /
  `data-booca-motion-duration`); **VX-03**: advisory-карточка `data-testid="biomech-sr-advisory"` (39 алиасов)
  в «Дефектах»/What-If, математика не меняется; **S-04 этап 1**: `he-verify srcbb` (маркер legacy PL-auto).
- **UI-W7**: полный свип легаси остаётся Lane A (APK-V4/V5); на нашей стороне — 0 новых эмодзи/сырых стилей,
  guard-тесты и `verify:apk-design` зелёные.
