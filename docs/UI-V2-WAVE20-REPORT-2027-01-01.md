# Волна 20 / UI-W4a (инкремент 1) — «Питание»: hero и рельс 4 разделов на v2 (01.01.2027)

Первый инкремент волны 20 по `docs/MASTER-PLAN-2026-12-30.md` §8.4/§9 и `docs/DESIGN-V2.md` §7.
В скоупе — `NutritionScreen.tsx` (hero-обложка и навигация разделов), `styles.css` (§127.21) и
`styles-native.css` (§127.21). W4b (дневник/добавление еды/поиск/очередь), W4c (рецепты/план/аналитика,
S-03) и светлая тема вложенных вкладок питания — следующие инкременты (§4).

## 1. Что сделано

### 1.1. Hero «Питание» — классы и токены v2 вместо inline-стилей

- Разметка hero переведена на классы: `.nutrition-hero`, `.nutrition-hero-img` (внутри `HeroImg`
  `webp="/nutrition-hero.webp"` / `src="/nutrition-hero.jpg"` — маркер `verify:apk-design` сохранён),
  `.nutrition-hero-scrim`, `.nutrition-hero-body`, `.nutrition-hero-kicker`, `.nutrition-hero-title`,
  `.nutrition-hero-sub`, `.nutrition-hero-actions`, `.nutrition-hero-quick-btn` (`NativeIcon plus` вместо `＋`),
  `.nutrition-hero-today`, `.nutrition-hero-cards`, `.nutrition-hero-card[data-section]` (4 карточки:
  `diary`/`ration`/`kitchen`/`analysis`, иконка + `NativeIcon chevronRight`), `NutritionHeroStats` — только
  при `isNativeApp()`. Эмодзи `💧` в строке «сегодня» заменено на «вода N мл».
- Убраны inline-hex, градиенты, тени и цвета разделов (`#22c55e/#f97316/#eab308/#38bdf8`). Тона разделов
  теперь в CSS: `--nh-tone` (`#3ddc84/#ffb020/#facc15/#5aa9ff`) на тёмных карточках обложки (AA ≥ 4.5:1
  в обеих темах, обложка тёмная как у «Тренировки»).

### 1.2. 25 вкладок → 4 раздела + SegmentedRail

- Ряд быстрых вкладок `.nutrition-quick-tabs` (6 кнопок) заменён на `SegmentedRail` из 4 разделов
  (`diary` «Дневник», `ration` «Рацион», `kitchen` «Кухня», `analysis` «Анализ») с `ariaLabel`
  «Разделы питания», `idPrefix="nutrition-section"`, `sticky={false}`. Смена раздела оставляет текущую
  вкладку, если она уже в этом разделе, иначе открывает первую вкладку раздела.
- Карта вкладок сохранена без изменений: `SECTION_TABS` (diary 3, ration 4, kitchen 4, analysis 8 = 19)
  + «сироты» `EXTRA_SECTION_TABS` (`overview`, `progress`, `nutria`, `visualize`, `achievements`, `quests` — 6)
  = все 25 вкладок; `TAB_LABELS`, алиасы (`planning`, `overview`, `analytics`, `all`), меню-бургер и
  `nutrition-section`/`nutrition-chip` в шторке не менялись, `data-tab`/deep-links работают.
- `railSectionForTab()` подсвечивает раздел текущей вкладки; для «сирот» рельс не выбирает чужой раздел.

### 1.3. CSS

- `styles.css` §127.21: hero — фиксированная тёмная обложка (`#090b0f`, scrim, serif-заголовок
  `--font-display`, сброс `background-clip`), solid-карточки `rgba(18,21,28,.92)`, тона по `data-section`,
  `focus-visible`, `prefers-reduced-motion`; кнопка «Записать приём» — `var(--accent)`/`var(--accent-contrast)`.
  Рельс в шапке — статичный, `min-height: 44px`.
- `styles-native.css` §127.21: override легаси APK-правил (navy/blur/uppercase-заголовок, `top: 24px`,
  `padding-bottom: 96px`), hero остаётся full-screen, заголовок — serif v2; карточки — solid surface без blur;
  рельс и шапка вкладок на `--surface-1/2`, `--rule`, `--ink`, `--accent`, без raw-акцентов.

### 1.4. Тесты и QA

- Новый гард `src/ui/__tests__/nutrition-w4a.test.tsx` (3 теста): hero-разметка/контракты/отсутствие
  inline-цветов и эмодзи, рельс из 4 разделов и сохранность сирот, CSS §127.21 web/native.
- `nutrition-native.test.tsx`: ожидание «hero-карточки с SVG» обновлено 4 → 8 (иконка + шеврон на карточку;
  число карточек по-прежнему 4) — осознанно.
- QA `.tmp/qa/qa-nutrition.mjs` (Playwright, Vite dev): hero + 4 раздела × 390×844 / 1440×900 × dark/light.

## 2. Проверки

| Команда | Результат |
| --- | --- |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npm run verify:apk-design` | exit 0, `OK: all APK design markers in place` |
| `npx prettier --check` изменённых файлов | clean |
| `vitest run nutrition-w4a + nutrition-native` | 2 files / 16 passed |
| `vitest run nutrition-nb7/8, nb10, nb12, nb15, nb16, nb17, nb20, nb21, nb22-25, nav-drawer-scroll` | 10 files / 55 passed |
| `vitest run design-tokens-v2 + apk-top-pack + shared-contrast + rest-hooks-native` | 4 files / 109 passed |
| QA web `.tmp/qa/qa-nutrition.mjs` (hero) | 20 скриншотов; **hero 0 контраста**, 0 issues, 0 pageErrors; console — только сетевые `ERR_CONNECTION_TIMED_OUT` |
| QA web (вложенные вкладки, baseline) | diary dark 3 / light 114, ration dark 26 / light 404, kitchen light 1935, analysis light 190 — легаси-инлайны W4b/W4c (не трогались) |
| QA native W4a | не прогонялся (нехватка RAM/CPU на машине в момент прогона); APK-правила покрыты тестами и CSS-гардом |
| `athletic-design-guards` | локально падает на ожидании `WebkitLineClamp:2` (чужой WIP `LabsScreen.tsx`), к W4a не относится |

## 3. Известные ограничения инкремента

- Тёмная тема вложенных вкладок `diary`/`ration` также имеет легаси-находки (diary 3 — в т.ч. `rgba(0,0,0,.55)`
  на акценте и `🗑`; ration 26 — белый текст на акценте/тёмных плашках); это существующие инлайн-цвета
  компонентов `NutritionDiary`, `IndividualPlan`, `RecipesTabModern` и др. — переводить в W4b/W4c.
- Эмодзи в ярлыках вкладок (`TAB_LABELS`) и контенте питания остаются (свип W7).

## 4. Осталось по волне 20 / дальше

- W4b: `NutritionScreen_parts/NutritionDiary.tsx` + `AddFoodPanel`/поиск/очередь/`diary/*` — токены v2 и
  светлая тема (сейчас 114 находок в light, 3 в dark), `NutritionDiaryCharts`.
- W4c: рецепты (`RecipesTabModern`), план (`IndividualPlan`), аналитика/отчёты, каталог/референс
  (kitchen 1935 в light, analysis 190) — токены/светлая тема, S-03 (дубли «Метаболика/Белок и почки/Миксы» →
  ссылки в студию «Восстановление»).
- W4a-2 (опционально): native-QA hero питания на APK-сборке.

---

## 5. W4b–W4c (инкремент 2) — дневник/план/кухня/анализ: светлая тема, контраст и микрошрифт

Второй инкремент волны 20. Закрывает находки QA по 4 разделам «Питания» (по умолчанию: дневник, план,
каталог, справочник) **до нуля** в web (dark/light) и APK (dark/amoled/light), а также микрокегль < 9 px.

### 5.1. Микрокегль < 9 px → 9 px (легаси-инлайн-стили)

- Скрипт-проход по `NutritionScreen_parts/**` + `NutritionScreen.tsx`: `fontSize: N` (N < 9) → `9`
  в 13 файлах (236 замен): `IndividualPlanResults` (основная масса — 6–8.5 px), `IndividualPlanSettings`,
  `MealComposer`, `MealComposerMode`, `MealListRender`, `MealQuickControls`, `OrganLoadBadges`,
  `QuickStartOnboardingCard`, `NutritionCharts`, `diary/AddFoodPanel`, `diary/RecipeComponentsList`,
  `diary/RecipePickerPanel`, `diary/WeekDaySelector`. Числа/единицы остались на `tabular-nums`.

### 5.2. Слой v2 для легаси-инлайн-цветов `styles.css` §127.22 (843 строки, сгенерирован)

- **Текстовые литералы → токены v2 без привязки к теме** (`.nutrition-screen [style^='color: …']` /
  `[style*='; color: …']` — граница свойства не задевает `border-color`/`background-color`):
  `#fff` → `--ink`, `rgba(255,255,255,.56–.74)` → `--ink-dim`, `≤.55` → `--ink-faint`, `#00e68a` → `--accent`,
  `#f59e0b/#fbbf24` → `--warn`, `#ef4444/#f87171/#fca5a5` → `--danger`, `#22c55e/#4ade80/#86efac/#10b981` → `--ok`,
  `#60a5fa/#3b82f6/#93c5fd` → `--info`, `#06b6d4/#22d3ee` → `--chart-11`, фиолетовые `#a78bfa/#8b5cf6/#c4b5fd/#a855f7/#6366f1`
  → `--chart-4`, `#f472b6/#ec4899` → `--chart-8`, `#f97316/#fb923c/#fdba74` → `--chart-10`, плюс рантайм-значения
  с альфой (`rgba(245,158,11,.667)` из `${c}aa`, `rgba(139,92,246,.667)`, `rgba(96,165,250,.69)` и др.).
  Для APK-light добавлены дубли с `html.app-native[data-apk-theme='light']` — они перекрывают легаси-правило
  `styles-native.css` §114 (`html.app-native .nutrition-screen [style*='color: rgba(255'] { color:#fff !important }`).
- **Чёрное семейство** (`#000`, `#0A0A0A`, `#1a1a1a`, `rgba(0,0,0,a)`) — только light → `--ink/--ink-dim/--ink-faint`.
- **Контейнеры с акцентной заливкой** (`background: var(--accent-gradient…` и solid `rgb(0,230,138)`) в обеих темах:
  элемент и потомки получают `--accent-contrast` (dark — тёмный текст на лайме, light — белый на `--accent`).
- **Твёрдые заливки в light** (`#00e68a/#f59e0b/#ef4444/#22c55e/#3b82f6/#8b5cf6/#06b6d4/#f97316/#fff`
  и тёмные «карбоновые» `#141417/#181c25/#0b2a24/#0f172a/…`) → семантические токены/`--surface-1`, потомкам —
  `--accent-contrast`.
- **Статические правки слоя**:
  - `.nd-voice-cta` («Еда голосом»): легаси-градиент с белым текстом → в light `--surface-2`, `--ink/--ink-dim`,
    `--info-soft` у бейджа;
  - APK-light: `.plan-glass`/`.plan-tabbar` (легаси navy-стекло §22 `linear-gradient(180deg, rgba(21,38,66,.82)…)`)
    → `--surface-1` + `--rule` + `--elev-1`; снятие blur — `styles-native.css` §127.22 (`backdrop-filter: none`;
    blur-правила держим вне `styles.css` §127 — guard `design-tokens-v2` разрешает blur только `.lx-rail/.lx-bar/.lx-sheet`);
  - APK-light: активные `.modern-pill[data-active='true']` (заливка `--accent` из native §22) → `--accent-contrast`;
  - light: `.nutrition-screen { --info: #1e40af }` — синий текст в «Питании» лежит на многослойных тинтах
    (`.nd-water-card` + кнопки), `#1d4ed8` давал 4.42; `#1e40af` → 5.7+;
  - light: плотный акцентный тинт `background: rgba(0,230,138,0.2)` (CTA быстрого старта) → `--surface-2`
    (на многослойном тинте `--accent` давал 4.07–4.41 в APK-light).

### 5.3. Токены и точечные правки

- `styles.css`/`styles-native.css` (light): `--chart-10: #c2410c → #9a3412`, `--chart-11: #0e7490 → #155e75`
  (оранжевый/циан текст на тёплых/циановых тинтах: 4.14–4.43 → 6.0+).
- `IndividualPlanSettings.tsx`: активная кнопка режима КБЖУ (`Авторасчёт/Ручной ввод/Из профиля`) — текст
  `colors[mode]` вместо `#000` (в dark чёрный на тёмном тинте давал 1.38; в light теперь токен через слой).

### 5.4. QA и проверки

| Проверка | Результат |
| --- | --- |
| QA web `.tmp/qa/qa-nutrition.mjs` (hero + 4 раздела × 390×844/1440×900 × dark/light) | **20 скриншотов, контраст 0, microfont 0, issues 0, pageErrors 0** |
| QA native APK (hero + 4 раздела × 2 вьюпорта × dark/amoled/light) | **30 скриншотов, контраст 0, microfont 0, issues 0, pageErrors 0** |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npm run verify:apk-design` | OK |
| `npx prettier --check` изменённых файлов | clean |
| `vitest run` `design-tokens-v2` + `apk-top-pack` + `nutrition-w4a` + `nutrition-native` | 4 файла / 57 passed |
| `vitest run` все `NutritionScreen_parts/__tests__` + `nutrition-*` + `profile-token-contrast` | 41 файл / 387 passed |

### 5.5. Что осталось по волне 20 (следующий инкремент W4b-2/W4c-2)

- QA-обход **остальных вкладок** разделов (сейчас покрыты вкладки по умолчанию: `diary`, `mealplan`, `catalog`,
  `reference`): `charts`, `reports`, `favorites`, `cart`, `peak`, `recipes`, `restaurant`, `customfood`, `info`,
  `usefulness`, `metabolic`, `proteinkidney`, `planreport`, `organload`, `periodization`, «сироты» (`overview`,
  `progress`, `nutria`, `visualize`, `achievements`, `quests`) — прогнать тем же QA-слоем и добить находки.
- S-03: дубли «Метаболика / Белок и почки / Миксы» → ссылки в студию «Восстановление».
- Эмодзи в ярлыках вкладок и контенте питания — свип W7.

---

## 6. W4b-2 / W4c-2 (инкремент 3) — QA-обход всех 25 вкладок «Питания»

- Новый QA-скрипт `.tmp/qa/qa-nutrition-all.mjs` (page-reuse на пару вьюпорт×тема; вкладки
  переключаются через меню ☰ «Меню питания» → чип вкладки; те же проверки: контраст WCAG AA,
  microfont < 9px, overflow, `NaN/undefined`, pageErrors).
- **Web**: 100 скриншотов (25 вкладок × 390×844/1440×900 × dark/light) — контраст 0, microfont 0,
  overflow/bad-text 0, pageErrors 0.
- **APK native**: 150 скриншотов (25 × 2 × dark/amoled/light) + перепрогоны light — контраст 0
  (один прогон прервался внешним HMR-reload: `Execution context was destroyed`; перепроверено
  отдельными прогонами `light m,d` 50 shots 0, `d-light` 25 shots 0, dark/amoled — 0).

### 6.1. Найденные и исправленные находки

1. **Слой §127.22 расширен**: инвентарь цветов = все строковые литералы (включая тернарные
   `color: cond ? '#…' : 'rgba(…)'`), +35 оттенков (teal/зелёные/янтарные/красные/светлые нейтралы);
   чёрное семейство расширено до `#242428/rgba(24,24,27)/…` (light → ink); accent-контейнеры —
   добавлен `background: var(--accent)`; правила бейджей/градиентов получили APK-light дубли
   (специфичность против APK-light ink-правил).
2. **Рецепты**: hero «Рецепты BB-PP» — тёмная обложка в обеих темах (пере-bind тёмной палитры
   токенов внутри `.recipes-modern .modern-hero`; `--ink-faint` героя `#9aa2b1` — подписи 4.27→5.1);
   кнопка-звезда на превью (`rgba(0,0,0,0.3)`) → `--surface-1` в light; бейдж «BB» (белый на градиенте
   `#a78bfa→#8b5cf6`, 2.7:1 в обеих темах) → `#6d28d9`.
3. **Графики**: плитки-иконки с голубым градиентом (`#3b82f6→#60a5fa`) и `var(--accent-purple,#a78bfa)` —
   светлый текст 2.2:1 → тёмные заливки `#1d4ed8`/`#6d28d9` + белый текст.
4. **mh-кит** (`MetabolicHub`, `ProteinKidneyPanel`, `ProductUsefulnessPlanner`):
   `rgba(var(--mh-text-rgb), .35/.42/.45)` в dark даёт 3.6–4.0 → `var(--ink-dim)`; light
   `--mh-success #15803d→#0f6a2f`, `--mh-warning #b45309→#92400e` (и `-rgb`).
5. **ProductUsefulnessPlanner**: `color: dsColor + 'cc'` (`rgba(34,197,94,.8)`) — добавлено в
   runtime-маппинг → `var(--ok)`.
6. **APK light**: `.card/.glass-card` (legacy navy §5) внутри «Питания» → `--surface-1` + `--rule` +
   `--elev-1` (blur off в `styles-native.css` §127.22) — вкладки «Свои продукты», «Обзор» и др.;
   light-скоуп `.nutrition-screen`: `--accent-soft: rgba(54,107,0,0.08)` (пилюли 4.38→AA),
   `--ok: #0f6a2f`, `--info: #1e40af`.
7. **`index.html`**: boot-loader «Загрузка Health Engine...» — убран inline `color:#fff`
   (в light-загрузке было 1.13:1; теперь наследует цвет `html[data-boot-theme]`).

## 7. S-03 (часть «Питание»): канонический вход «Метаболика» / «Белок и почки» → студия «Восстановление»

- `NutritionScreen.tsx`: `NutritionStudioLink` — карточка `.nutrition-canon-link` над прежним контентом
  вкладок `metabolic` и `proteinkidney`: «Канонический вход — студия «Восстановление»», пояснение и
  `LxButton` «Открыть студию» (`aria-label` с названием раздела) → `requestTrainingStudio('metabolic_hub' |
  'protein_kidney')`. Прежние `MetabolicHub`/`ProteinKidneyPanel` остаются — функции не удалены,
  `data-tab`/алиасы не менялись.
- `training-open-tab.ts`: `TRAINING_STUDIO_REQUEST_EVENT = 'he-open-training-tab'` и
  `requestTrainingStudio()` — мост для экранов вне `TrainingScreen`.
- `App.tsx`: `useEffect`-слушатель `he-open-training-tab` → `openTrainingEvent(detail)` (открывает
  модуль тренировок и шлёт `training-open-tab` после монтирования `TrainingScreen`).
- `styles.css` §127.23: `.nutrition-canon-link*` на токенах v2.
- Тесты: `nutrition-s03-canon-link.test.tsx` (3 теста: `metabolic_hub`/`protein_kidney` резолвятся в
  `recovery_studio`; обе вкладки показывают ссылку, кнопка шлёт событие с нужным detail);
  `app-shell-nav.test.tsx` — мок `training-open-tab` дополнен `TRAINING_STUDIO_REQUEST_EVENT` и
  `requestTrainingStudio`; `nutrition-w4a.test.tsx` — проверка импорта kit обновлена (LxButton).
