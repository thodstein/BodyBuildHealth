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
| **light**         | `[data-theme='light']` и `html.app-native:root[data-apk-theme='light']` | фарфор: `#f3f1ec`, карточки `#fffdfa`, ink `#15171c`; web-акцент `#006b45`, APK-light `#3a7300` |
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
| `AppBar`              | Презентационный ContextBar: `title` — контекстная строка (не heading; h1 даёт `ScreenHeader`), `crumbs?`, `overline?`, `onBack?`, `actions?`, `onSearch?`, `searchHint?` (⌘K на Mac / Ctrl K иначе), `onAvatar?`, `avatarText?` | `.lx-bar*`                                         |

**Волна UI-W1 (следующая)** добавит оболочку: `Dock`, `Rail`, `CommandPalette`, `QuickSheet`, `nav-registry.ts` и
переключение `App.tsx` на новую навигацию (5 слотов + «＋»: Сегодня · Тренировка · ＋ · Здоровье · Питание;
Профиль — аватар в `AppBar`; desktop-web ≥1180 — левый Rail; ⌘K — Command Palette; вторичные экраны — из Quick Sheet).
`SegmentedRail` уже готов заменить самодельные под-табы на экранах.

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

## 4. Навигация (целевая модель, UI-W1)

- **5 слотов дока** (mobile/APK/web-mobile): Сегодня (`home`) · Тренировка (`training`) · **＋** (Quick Sheet) ·
  Здоровье (хаб: `labs`/`risks`/`pharma`/`support`, 7-я студия «Здоровье» по §6 MASTER-PLAN) · Питание (`nutrition`).
  Профиль — аватар в правом верхнем углу `AppBar`. Вторичные (Календарь, Заметки, Журнал, Тренер, Статьи, Магазин) —
  из Quick Sheet и Command Palette; deep links сохраняются.
- **Desktop web (≥1180px):** левый стеклянный Rail (те же 5 + вторичные + Профиль внизу), сверху `AppBar`.
  Windows-десктоп (`isDesktopApp()`) остаётся на `DesktopChrome` — не трогаем.
- **Command Palette (⌘K / Ctrl+K / `/`):** единый индекс (вкладки · зоны/студии/разделы · калькуляторы · упражнения ·
  действия · недавние) с переходом через `resolveNavTarget` / `resolveStudioTarget`.
- **Совместимость:** `Tab` union, старые id/алиасы, `NAV_TARGETS`, `data-tab`, `data-badge`, `aria-current`, свайпы,
  prefetch, бейджи, `he_sup_nav_v1`, `he_studio_nav_v1` — сохраняются. Реестр — `src/ui/nav-registry.ts` (UI-W1).

## 5. Доступность и запреты

- WCAG AA: 4.5:1 обычный текст, 3:1 крупный/UI; цвет — не единственный носитель смысла.
- 44×44px тач-цели; `:focus-visible` видим во всех темах; `aria-*`/roving focus; `prefers-reduced-motion`.
- APK: без нативных `<select>`, `<input type="checkbox">`, `window.confirm`, `a.download`, `window.open`,
  `navigator.clipboard.writeText`; экспорт — через `apk-share`; `<HeroImg`/`<NativeFab`/`<NativeOfflinePill` — сохраняются
  до осознанного обновления `apk_markers.rs` в UI-W1.
- Не трогать: `Biomechanics*`, `src/engines/biomechanics/**`, `src/engines/cv/**`, `public/mediapipe|models|biomechanics`;
  Windows-десктоп (`desktop/**`, `src/ui/desktop/**`, `src/styles-desktop.css`, `isDesktopApp()`-ветки, `core/desktop-*`);
  движки/расчёты/пороги; ключи `localStorage`; экспортные контракты; `data-*`-хуки без осознанного обновления тестов.
- Prettier-гигиена: dirty-before файлы (`LiftMasterCard`, `WLDiagnosticsHub`, `StrongmanDiagnosticsHub`, `Arm*Hub`,
  `NutritionScreen`, `athletic-ui.tsx`, `NativeIcons.tsx`, `styles-athletic.css`, …) — точечные правки скриптом, без
  переформатирования целиком.

## 6. QA и контраст-аудит (скрипты вне репозитория, `%TEMP%\opencode\`)

Скрипты волны 16 (общие для всех UI-волн; перезапуск после каждого `vite build`):

| Скрипт                              | Что делает                                                                                     | Запуск                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `app-qa.mjs` (+ `app-qa-lib.mjs`)   | Все 14 экранов × 2 вьюпорта (390×844, 1440×900) × темы: скриншоты, overflow, NaN/undefined, pageErrors/console | `QA_PLATFORM=web node app-qa.mjs` (порт 4215); для APK-тем — сборка `VITE_APP_PLATFORM=native` и `QA_PLATFORM=native` (порт 4216) |
| `app-contrast.mjs`                  | Контраст WCAG AA (композит alpha, слои фона предков, крупный текст 3:1) + микрошрифт < 9px на всех экранах | `QA_PLATFORM=web node app-contrast.mjs` (порт 4217); native — 4218      |

Экраны: `home`, `training`, `nutrition`, `labs`, `risks`, `pharma`, `support`, `profile`, `marketplace`, `articles`,
`calendar`, `notes`, `journal`, `coach`. Темы: web — `dark`/`light` (`data-theme`); native — `dark`/`amoled`/`light`
(`class="app-native"` + `data-apk-theme`, сборка с `VITE_APP_PLATFORM=native`, чтобы загрузился `styles-native.css`).
Скриншоты и `report.json` — только в `%TEMP%\opencode\` (не в репозитории).

## 7. Волны UI (карта работ)

| Волна    | Содержание                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------- |
| UI-W0    | ✅ Токены v2 (4 темы), kit (`Icon` + 8 примитивов), QA/контраст-скрипты на всё приложение, этот документ |
| UI-W1    | `nav-registry.ts`, App shell: Dock/Rail/AppBar/CommandPalette/QuickSheet, шелл «Здоровье», тесты навигации |
| UI-W2    | Сегодня · Профиль · вторичные (Календарь/Заметки/Журнал/Тренер/Статьи/Магазин)                          |
| UI-W3    | Тренировка: hero/зоны/студии, Library/Diary/Execution/ExerciseLab/Timers + V-06 (`VBTCalcTab`)          |
| UI-W4    | Питание: 25 вкладок → 4 секции + `SegmentedRail`, Diary/AddFood, рецепты/план/аналитика, S-03           |
| UI-W5    | Здоровье: Labs/Risks/Pharma/Support + HS-волна 1 (7-я студия «Здоровье»)                                |
| UI-W6    | Студия диагностики — полный редизайн (DG-01…DG-06, §5 MASTER-PLAN)                                      |
| UI-W7    | Полировка: эмодзи → `Icon`, raw-hex/inline-стили → токены, `!important`-долг, финальные QA/контраст 0   |

## 8. Как добавить экран/секцию в стиле v2

1. Используйте токены v2 (`--ink`, `--surface-*`, `--rule*`, `--accent*`, `--ok/warn/danger/info`, `--radius-*`,
   `--motion-*`); для цветов — только `var(--x, #fallback)`, без сырых hex в правилах.
2. Заголовок — `ScreenHeader`; контекст/крошки — `AppBar` (title — контекстная строка, не heading);
   показания — `StatRuler`; под-навигация — `SegmentedRail`; хаб — `HubGrid/HubCard`;
   оверлеи — `GlassSheet`; действия — `LxButton`; статусы — `LxBadge`; иконки — `Icon` (не эмодзи).
3. Стекло/aurora — только на chrome-слоях; контент — solid/tinted. Не более 2 размытых слоёв.
4. Проверьте: `npm run type-check`, профильные vitest, `npm run verify:apk-design`, `npx prettier --check` изменённых
   clean-файлов, `vite build`, затем `app-qa.mjs` и `app-contrast.mjs` (0 новых находок; цель волны — 0 на затронутых поверхностях).
5. Тесты-сторожа, читающие CSS (`shared-contrast`, `apk-top-pack`, `profile-token-contrast`, `athletic-design-guards`,
   `design-tokens-v2` и др.), обновляйте осознанно: проверки не удаляются, только перенастраиваются на новые значения/классы.
