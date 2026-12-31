# Волна 18 / UI-W2c — Заметки · Календарь/Планер · Режим тренера: эмодзи → NativeIcon, светлая тема, фиксы (31.12.2026)

Продолжение UI-W2 (`docs/UI-V2-W2B-REPORT-2026-12-31.md`): закрыты остатки профиля — вкладки/инструменты
**Заметки**, **Календарь (Планер)** и **Режим тренера**, а также 3 ранее падавших теста планера.

## 1. Что сделано

### 1.1. Эмодзи → NativeIcon в W2c (5 файлов, 51 строка)

- `ProfileNotesTab.tsx` (33 строки): словарь `LOCAL_EN` без эмодзи (дубль `Заблокировано` схлопнут); чекбоксы
  Markdown/выбора — `✓`/`□`; замок PIN — `NativeIcon shield/eye`; бейдж вложений — `file`; кнопки срока/отложить —
  `calendar`/`clock`; `Закреплённые` — `pin`; статусы и подписи без эмодзи.
- `ProfilePlannerTab.tsx` (9 строк): чип напоминания без `⏰`; `pinned-badge`/кнопки pin и snooze — `NativeIcon`;
  голосовой ввод — `mic`/`pause`; источники повестки — локальная карта `AGENDA_SOURCE_ICONS[id] → NativeIcon`
  (данные `AGENDA_SOURCES` движка не менялись).
- `ProfileCoachTab.tsx` (4), `CoachReportSheet.tsx` (4), `CoachWeekView.tsx` (1): словари статусов без эмодзи;
  RU-подписи `shareOutcomeLabel` очищаются локально; кнопка snooze — `clock`.
- `profile-i18n.ts`: `shareOutcomeText` берёт подписи из общего `apk-share`, но снимает эмодзи-префиксы
  (RU и EN) — тосты заметок/планера/тренера/дневников/настроек стали эмодзи-фри.
- `src/ui/native/widget-sync.ts` и `src/core/notifications.ts`: заголовок заблокированной заметки без `🔒`.
- Гард `profile-w2b-emoji-free.test.ts` распространён на весь `ProfileScreen_v2` (исключения W2c убраны),
  разрешённая типографика: стрелки, `♂♀`, `✓ ★ ✗`, чекбоксы `✓/□`. Вкладка «Покупки» (`ShoppingListPanel.tsx`,
  вне `ProfileScreen_v2`): звезда важности и иконка списка — `NativeIcon star/cart` (экспортные строки движка
  shopping-list пока сохраняют `🛒/⭐` — отдельная волна W2d).
- `CoachReportSheet`/`CoachAssignmentsCard`: primary-ink — `var(--accent-contrast, #04222a)` (в light — белый
  на AA-градиенте), файлы добавлены в `ACCENT_INK_FILES`; гард `profile-w2c-light-theme.test.ts` проверяет
  полноту цветовых маппингов §127.17 (25 rgb-групп, web+APK), токен градиента и отсутствие `backdrop-filter`.

### 1.2. Светлая тема для `.tool-screen` (web + APK light)

- `src/styles.css` §127.17: зеркальный токен-слой для экранов Заметок/Календаря/Тренера — инлайн-белый текст
  → `--pf-text`; пастельные акценты W2c (amber/yellow → `#8a5a00`, red/light-red/rose → `#b42318`,
  blue/sky → `#1d4ed8`, indigo → `#3730a3`, violet → `#5b21b6/#6d28d9`, pink → `#9d174d`,
  green/mint/emerald → `#0f6a2f`, teal → `#115e59`, orange → `#9a3412`, slate → `#475569`) —
  покрыты бейджи папок заметок, чипы/подсказки планера, уведомления тренера; первичные кнопки — белый текст
  на AA-градиенте токена `--accent-gradient` (web light `#006b45→#005a3a`, APK light `#3a7300→#006b45`).
  Селекторы — только `[data-theme='light'] .tool-screen` и `html.app-native[data-apk-theme='light'] .tool-screen`.
- До слоя QA показывал 12/16/20 находок контраста в светлой теме (notes/calendar/coach на 390 и 1440);
  после — 0 на всех 12 комбинациях web и 18 комбинациях native (включая бейджи папок в seed QA).
- Тёмные оверлеи заметок (просмотр вложения, крестик удаления вложения) используют явный светлый ink
  `#f8fafc`, а не `var(--text)`, — в light-теме кнопки читаемы. Карточки/инпуты/ghost-кнопки Coach-компонентов
  (`CoachReportSheet`, `CoachAssignmentsCard`, `CoachWeekView`, `CoachDeviceInviteCard`, `CoachLockSettingsCard`)
  переведены с полупрозрачных `rgba(255,255,255,…)` на токены `--surface-1/2`, `--border-subtle`, `--ink`.

### 1.3. Исправленные дефекты

- **React key warning в `ProfileNotesTab`**: одиночная или идущая подряд незакреплённая заметка без заголовка
  секции возвращала `card` без `key`; теперь `React.Fragment key={n.id}` + регрессионный тест в
  `profile-notes-tab.test.tsx` (spy `console.error` без `unique "key"`).
- **3 падавших теста планера** (были предсуществующими, не связаны с редизайном):
  - `profile-planner-detail-dialog.test.tsx` — селектор в `styles-native.css` принимается в одинарных или
    двойных кавычках (Prettier нормализует к одинарным);
  - `profile-planner-user-lists.test.tsx` — поле `list-new-name` после Athletic Precision имеет `minHeight: 48px`
    (общий `inputBase`), тест обновлён на 48px + проверку `≥44`;
  - `profile-planner-wave31.test.tsx` — при выборе «завтра» 31 декабря курсор уходит в январь N+1, и обзор года
    честно показывает 0 задач года N; тест возвращает выбор на сегодня перед проверкой года (date-independent).
- **Флейк `profile-coach-tab`** под параллельной нагрузкой: `waitFor` для удаления атлетов (динамические импорты
  notifications/native-bridge) получил таймаут 5 с; в одиночном прогоне проходил и раньше.

### 1.4. Тесты

- Обновлены 12 тестовых файлов W2c под эмодзи-фри ожидания (notes/planner/coach, EN/RU, share outcome);
- `src/core/__tests__/apk-share-locale-w30.test.ts` — контракт `shareOutcomeLabel` (с эмодзи) сохранён,
  `shareOutcomeText` проверяется как очищенный (RU/EN);
- добавлены проверки: нормализованный `tr()` и словарь без эмодзи, снимок/UI отчёта без эмодзи, типы тостов
  `CardioDiary`, key-warning заметок, гард эмодзи-фри на весь профиль.

## 2. Проверки

| Команда | Результат |
| --- | --- |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run src/ui/screens/ProfileScreen_v2` | **164 files / 2114 passed** (вкл. key-warning, `profile-w2c-light-theme`, обновлённые secondary-tokens/coach-report/shopping-list; 0 падений) |
| `npx vitest run src/core/__tests__/apk-share-locale-w30.test.ts src/core/__tests__/widget-bridge.test.ts src/core/__tests__/widget-sync-tasks.test.ts src/core/__tests__/widget-sync-serial.test.ts src/core/__tests__/widget-workout-integrity.test.ts src/core/__tests__/widget-live-workout.test.ts src/core/__tests__/notifications.test.ts` | 7 files / 331 passed |
| `design-tokens-v2` + `apk-top-pack` + `profile-token-contrast` | 3 files / 60 passed |
| `npm run verify:apk-design` | OK |
| `prettier --check` изменённых файлов и доков | clean |
| QA W2c web (`.tmp/qa/qa-w2c.mjs`, Vite dev, 3 экрана × 390×844/1440×900 × dark/light, seed с заметками/папками/задачами, base + scroll) | **24 скриншота, 0 issues, 0 pageErrors, контраст 0**; 3 console — сетевые `ERR_CONNECTION_TIMED_OUT` (внешний синк), React-warning нет |
| QA W2c native (3 экрана × 2 вьюпорта × dark/amoled/light) | **36 скриншотов, 0 issues, 0 pageErrors, контраст 0**; 2 console — те же сетевые таймауты |
| `vite build` | локально Windows — esbuild `fatal error: out of memory` (окружение, 8 ГБ); прод-сборка проверена CI Pipeline на push (Linux) |

## 3. Осталось / следующие шаги

- W2d: самостоятельные экраны Календарь/Заметки/Журнал/Тренер/Статьи/Магазин (оболочка v2/ридеры/магазин) —
  по `docs/MASTER-PLAN-2026-12-30.md` §8.4/§9.
- Волна 19 / UI-W3a «Тренировка» — следующий шаг плана.
- Глубокая переверстка карточек диарей/таблиц отчётов под Ledger — отдельный инкремент W2b.
