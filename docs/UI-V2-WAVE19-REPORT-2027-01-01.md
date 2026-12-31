# Волна 19 / UI-W3a (инкремент 1) — «Тренировка»: hero (5 зон) и окно «Планирование» на v2 (01.01.2027)

Первый инкремент волны 19 по `docs/MASTER-PLAN-2026-12-30.md` §8.4/§9 и `docs/DESIGN-V2.md` §7.
В скоупе — только `TrainingScreen.tsx` (hero + planning), `styles.css` (§127.18) и `styles-native.css` (§127.17);
студии/вкладки/библиотека/дневник/исполнение/калькуляторы — следующие инкременты W3a-2/W3b/W3c (файлы не тронуты).

## 1. Что сделано

### 1.1. `TrainingScreen.tsx` — hero и «Планирование» переписаны на классы/токены

- **Hero** (`page === 'hero'`): разметка переведена на классы (`training-hero`, `training-hero-img`, `training-hero-scrim`,
  `training-hero-body`, `training-hero-kicker`, `training-hero-zones/zone`, `tp-hicon/tp-hbody/tp-htitle/tp-hsub/tp-hchev`).
  Сохранены контракты: `<HeroImg webp="/training-hero.webp" src="/training-hero.jpg">` (verify:apk-design),
  `.training-hero`, 5 кнопок `.training-hero-zone[data-zone=planner|training|diary|calculators|library]`,
  `TrainingHeroStats` только при `isNativeApp()` (`.training-hero-stats`, «на неделе»), тексты «Тренировки» и зон,
  `animationDelay`, `onClick` логика перехода. Убраны inline-градиенты/hex/`→` (теперь `NativeIcon chevronRight`).
- **Планирование** (`page === 'planning'`): `.tp-head` остаётся `position: 'relative'` (source-контракт `manual-sticky-modal`),
  `← На главную`, «Шаг 2/3» (`.tp-step[data-step="2/3"]`), «7 конструкторов · один клик», 7 карточек
  `.tp-card[data-track][data-active]` с `NativeIcon`-иконками, «выбран» (`.tp-badge`), `Открыть →` (chevron),
  подсказка/футер (`tp-hint/tp-foot/tp-dot`) — на классах, без inline-стилей, градиентов и blur.
- `nav.ts`, `training-studios.ts`, зоны/sticky-импорты, состояния и эффекты не менялись.

### 1.2. CSS

- `src/styles.css` §127.18: hero — тёмная обложка в любой теме (`#090d14`, scrim, serif-заголовок v2; сброшен
  legacy-градиент текста `-webkit-text-fill-color`), зоны — solid-карточки с тонами по `data-zone`, 44px+,
  focus-visible, reduced-motion. «Планирование»: шапка в потоке, solid-карточки `--surface-1/2`, `--rule`, `--elev-1`,
  `--radius-m`, тона карточек по `data-track` (семантические токены; в light — тёмные AA-оттенки), никаких
  `backdrop-filter`.
- `src/styles-native.css` §127.17: override legacy APK-правил (navy/blur/`!important`) на `html.app-native`-селекторах;
  hero и planning на тех же токенах; окно «Планирование» стартует ниже ContextBar:
  `top: calc(var(--app-safe-top, 32px) + 56px)` (исправлено перекрытие шапки ContextBar, найденное в native QA).

### 1.3. Тесты и QA

- Новый гард `src/ui/__tests__/training-v2.test.tsx` (3 теста): hero/planning-разметка, сохранность контрактных
  классов/хуков, отсутствие inline-градиентов/hex/blur в этих блоках, наличие правил §127.18/§127.17.
- QA-скрипт `.tmp/qa/qa-training.mjs` (gitignored, Playwright): hero/planning/library/intellect × 390×844, 1440×900 ×
  темы; overflow, NaN/undefined, pageErrors/console, контраст WCAG AA + microfont.

## 2. Проверки

| Команда | Результат |
| --- | --- |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run training-v2 + training-native + training-readiness-collapse + training-compact-blocks + training-fab-hidden + training-profile-fresh-hook` | 5 files / 16 passed |
| `npx vitest run training-studio-routing + training-studios + training-studio-dashboard + studio-legacy-style-guard` | 4 files / 77 passed |
| `npx vitest run shared-contrast + apk-top-pack + design-tokens-v2 + kit` | 4 files / 72 passed |
| QA web (`.tmp/qa/qa-training.mjs`, Vite dev) | 16 скриншотов; **hero 0 / planning 0** находок контраста, 0 issues, 0 pageErrors, 0 console |
| QA native (Vite dev, `VITE_APP_PLATFORM=native`) | 24 скриншота; **hero 0 / planning 0**, 0 issues, 0 pageErrors, 0 console; скриншот подтверждает planning ниже ContextBar |
| Вне скоупа инкремента (baseline, не трогали) | `library` (200 dark / 392 web light / 3045 native light) и `intellect` (1 dark) — зоны W3b/W3c |
| `vite build` | локально Windows — esbuild OOM (окружение); прод-сборка проверяется CI Pipeline на push |

## 3. Инкремент 2 (W3a-2): шапка вкладок/поднавигация, готовность, fallback, chrome конструктора

- `TrainingScreen.tsx`: `.training-tabs-head`/`.tp-tabs-back`/`.tp-tabs-zone`, `.tp-tabs-body`/`.tp-tabs-title`,
  категории/`.tp-tabs-cat`/`.tp-tabs-pill` (активная — `--accent`/`--accent-contrast`), readiness-карточка
  (`.tp-readiness*`, `data-tone=ok|warn|danger|info`, сохранены source-контракты `data-act="readiness-toggle"`,
  `aria-expanded={readinessOpen}`, `setReadinessOpen((v) => !v)`, `data-pl="readiness-body"`,
  `"display: readinessOpen ? 'block' : 'none'"`, `tp-readiness-val`), fallback планировщика (`.tp-fallback*`),
  chrome конструктора (`.training-constructor`/`.tp-cbar`/`.tp-cback`/`.tp-ctrack`/`.tp-cicon`/`.tp-ctitle`/
  `.tp-csub`/`.tp-cstep`/`.tp-cclose`/`.tp-cbody`) — на классах и токенах, без inline-градиентов/hex/blur.
- `styles.css` §127.19 + `styles-native.css` §127.18: v2-поверхности/токены, тона зон и треков (light-версии
  AA-оттенков), focus-visible, reduced-motion; legacy APK blur/navy перекрыты.
- Проверки: `manual-exit-guard` (`.tp-cback`/`.tp-cclose` guard-сценарии), `training-native`,
  `training-readiness-collapse`, `training-v2`, `design-tokens-v2`, `apk-top-pack` — 6 files / 58 passed; tsgo 0;
  prettier clean. QA hero/planning из инкремента 1 не затронут (разметка/стили hero/planning не менялись).

## 4. Осталось по волне 19 / дальше

- W3b: `TrainingStudioHub`, `TrainingIntelligenceDashboard`, `StudioKit`, `TrainingStudio.css`, `Studio*.css` —
  перевод Ledger-токенов на `--ink/--surface-*/--rule/--font-display`, light/amoled, контраст 0.
- W3c: `LibraryZone`/`library-zone.css`, `TrainingDiaryHub`/`DiaryAnalyticsZone`, `ExecutionZone`, `ExerciseLab*`,
  `TimersTab`, `TrainingPopups`/`EditorPopup`, `VBTCalcTab` (V-06).
- W2d и глубокая переверстка диарей/отчётов — остаются в плане §9.
