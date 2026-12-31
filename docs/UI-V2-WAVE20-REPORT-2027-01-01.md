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
