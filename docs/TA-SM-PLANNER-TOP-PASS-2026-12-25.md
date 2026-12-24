# ТА/стронгмен планировщик — топ-проход 25.12.2026 (/max, 04:30 Asia/Vladivostok)

> Автозапуск `/max` 25.12.2026 04:30 (Asia/Vladivostok). Репозиторий `D:\BodyBuildHealth`.
> Зона: `src/engines/strength-sport/**`, `src/ui/screens/strength-sport/**`, `e2e/ta-planner-smoke.mjs`,
> `docs/TA-SM-PLANNER-*`. Чужие WIP-файлы (arm/biomechanics/bb/lms/nutrition/report-export и т.п.) не изменялись;
> коммит/пуш не выполнялись.

## 1. Исследование (интернет + доказательная база)

Проверено 25.12.2026 (веб-поиск, страницы продуктов; PubMed E-utilities в этот день недоступен по DNS —
`getaddrinfo ENOTFOUND eutils.ncbi.nlm.nih.gov`, использован Europe PMC для проверки запроса, новых медицинских чисел не вводилось):

- **Barforge Weightlifting — Help: Tools / calculators and plate loader** (https://barforgeweightlifting.com/help/more/tools/, accessed 25.12.2026):
  у топового ТА-приложения есть офлайн-инструменты: **Warm-Up** (пошаговая разминка, в т.ч. по своей рутине),
  **Barbell Loader** (целевой вес → гриф из «моего зала» → диски на сторону; пример 100 кг: 25+15 на сторону),
  **Training %** (веса по процентам + блины), **1RM Estimator** (вес × повторы, формулы на выбор, «sets of five or fewer
  give the best guide», оценка — ориентир, не результат), **Meet Day / Meet Planner**, Exercise Library, kg↔lb.
- **Barforge Weightlifting — App Store (v1.10, 25.12.2026)** (https://apps.apple.com/eg/app/barforge-weightlifting/id6804514003):
  «Tell it how you feel and how long you have, and it builds today's whole session»; «Every workout says what changed it»;
  one-tap Made/Missed + next load on screen; bar 20/15 кг и **технический гриф 7 кг**; «Plate math for your gym's real plates»;
  Meet Day разминка строится от opener и не требует больше последнего разогревочного веса.
- **Catalyst Athletics Standard Warm-up** (https://www.catalystathletics.com/video/74/Catalyst-Athletics-Standard-Warm-up/,
  описание: https://warmupdirectory.wordpress.com/2020/01/03/catalyst-athletics-standard-warm-up/, accessed 25.12.2026):
  базовая 5-минутная разминка для ТА-движений; в приложении используется собственный детерминированный `warmupRampFor`.
- **Oly Lifting AI / OlyPro / Olympic Weightlifting AI** (App Store/сайты, accessed 25.12.2026): видео-анализ, планы,
  meet-планировщик; наш планировщик уже закрывает эти табличные потребности офлайн (бар-пас/видео — в отдельных хабах).
- **IWF TCRR 2025** (в репозитории: `strength-sport-plates.engine.ts`, `TaReferencePanel.tsx`): гриф 20 кг (муж.) / 15 кг (жен.),
  замки 2×2.5 кг, диски 25/20/15/10/5/2.5/1.5/1/0.5 кг; взвешивание за 2 ч. Новых медицинских/правиловых чисел не добавлялось.
- **Уже зафиксированная доказательная база репозитория** (`docs/TA-PLANNER-RESEARCH-2026-12-21.md`, 146 источников;
  `docs/TA-PLANNER-PED-LAYER-2026-12-21.md`, 66 источников) остаётся опорой: периодизация, тейпер, deload, RIR/RPE,
  readiness/HRV, ПЭД-слой без дозирования. В этом проходе медицинские утверждения не менялись.

**Вывод GAP-анализа (25.12.2026):** ядро планировщика (47 циклов, 29 сплитов, 121 упражнение, объяснения L0–L5,
режимы quick/normal/pro, ПЭД-слой, gates, печать/XLSX/ICS/Telegram, RU/EN) уже закрывает паритет с BB-Auto и рынком,
но продуктовый слой «как в топ-приложении» имел три разрыва:
1. **Шаг «План» начинался со стены PRO-отчётов**: в `Constructor` перед `StrengthSportPlanView` рендерились
   `TaAuditCards` (8+ свёрнутых карточек: соотношения, объём, INOL, прогноз, уровни, дневник попыток, старт, GAMX) и
   `StrengthPlanCoachCard`; сам план и кнопки «Тренировка»/«Старт» оказывались глубоко внизу (кнопки — внутри
   свёрнутой карточки «Экспорт и шаринг»).
2. **Не было планировщиковых калькуляторов нагрузки**: `warmupRampFor` и `platesFor` использовались только в раннере
   и аудите; в плане/инструментах нельзя было быстро посчитать разминку, блины (с выбором грифа/замков) и 1ПМ с %
   таблицей — это table stakes топовых ТА-приложений (Barforge Tools).
3. **Bodyweight-упражнения в плане показывались как «0 кг»** (и в ICS как `0кг`), хотя 0 — намеренная семантика
   «без внешнего веса»; для пользователя это выглядит как сырая/нечестная цифра.

## 2. Что реализовано

| # | Изменение | Файлы |
|---|---|---|
| 1 | **Калькуляторы нагрузки (офлайн)**: новый чистый движок `strength-sport-load-calc.engine.ts` — оценка 1ПМ (Epley/Brzycki, reps 1–15, шаг 0.5 кг), таблица процентов 100…50%, ступени разминки (`warmupCalcSteps` над `warmupRampFor`) с блинами на ступень, раскладка блинов (`plateBreakdown` над `platesFor`, гриф 20/15/7 кг, замки 2×2.5 кг). | `src/engines/strength-sport/strength-sport-load-calc.engine.ts` |
| 2 | **UI-карточка «Калькуляторы нагрузки»**: вкладки «Разминка / Блины / 1ПМ и %», выбор лифта (рывок, толчок, присед, тяга, жим, лог-пресс, йок) с автоподстановкой ПМ из плана, гриф 20/15/7 кг, замки, честные дисклеймеры («ориентир, не результат»; «>5 повторов — менее точно»), все тапы ≥44px, `type="button"` + `aria-label`, без `<select>`/`checkbox`/clipboard. Смонтирована в шаге «План» (после сводки) и в «Инструментах» PRO. | `src/ui/screens/strength-sport/StrengthLoadCalculatorCard.tsx`, `StrengthSportPlanView.tsx`, `StrengthSportToolsStep.tsx` |
| 3 | **План-первый экран**: `TaAuditCards` + `StrengthPlanCoachCard` обёрнуты в одну свёрнутую карточку **«Аналитика плана (PRO)»** (`data-ss="plan-analytics"`, `defaultOpen={false}`, без `lazyBody` — e2e-селекторы остаются attached). Сверху шага «План» теперь сводка плана и предупреждения, а PRO-отчёты раскрываются по клику. | `src/ui/screens/strength-sport/StrengthSportConstructor.tsx` |
| 4 | **Быстрые действия в сводке плана**: кнопки «🏋 Тренировка» (`data-ss="plan-runner-open"`) и «🏁 Старт» (`data-ss="plan-meet-open"`, для ТА/плана со стартом) с `aria-label` и minHeight 44 — открывают раннер/соревновательный день сразу, а не через свёрнутый «Экспорт». | `src/ui/screens/strength-sport/StrengthSportPlanView.tsx` |
| 5 | **Честный bodyweight-лейбл**: в плане `0 кг` → «свой вес» / «bodyweight», в ICS-описании `0кг` → «свой вес» (положительные веса не изменились). | `StrengthSportPlanView.tsx`, `src/engines/strength-sport/strength-sport-export.ts` |
| 6 | **Тесты и CI**: новый engine-тест (4 теста: формулы, округление, разминка, блины 20/15/7 + остаток), UI-тест (4 теста: разминка, блины/переключения, 1ПМ Epley/Brzycki/предупреждение/таблица, APK-контракт кнопок), source-guard «план-первый» (3 теста); e2e-smoke дополнен проверкой быстрых действий и калькуляторов; три новых тест-файла добавлены в CI-шаг «Run TA/Strong planner regression tests». `ss-wiring.test.ts` — whitespace-толерантная проверка пропсов `StrengthPlanCoachCard` (семантика та же). | `__tests__/ss-load-calc-2026-12-25.test.ts`, `__tests__/ss-load-calc-ui-2026-12-25.test.tsx`, `__tests__/ss-plan-first-ui-2026-12-25.test.tsx`, `e2e/ta-planner-smoke.mjs`, `.github/workflows/ci.yml:70`, `__tests__/ss-wiring.test.ts` |

## 3. Проверки

- **Type-check:** `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit` → **EXIT 0**, лог пустой (0 ошибок; финальный прогон после последних правок).
- **Новые тесты:** `npx vitest run __tests__/ss-load-calc-2026-12-25.test.ts __tests__/ss-load-calc-ui-2026-12-25.test.tsx __tests__/ss-plan-first-ui-2026-12-25.test.tsx` → **3 файла / 11 тестов passed**.
- **Затронутые guard/UI-тесты:** `ss-apk-controls`, `ss-a11y-dialogs`, `ss-wiring`, `ta-work-modes-ui` + новые → **7 файлов / 66 тестов passed**.
- **Экспорт/ICS/Constructor/PlanView:** 19 файлов (ICS/CSV/XLSX/export-honesty, Constructor/PlanView UI, two-paths, wave13–16, ta-p0/p1b/pro/wave5/wave6) → **19 файлов / 232 теста passed**; отдельный прогон 11 файлов PlanView/runner/coach/history → **11 файлов / 128 тестов passed**.
- **Playwright e2e smoke** (`node e2e/ta-planner-smoke.mjs`, vite dev) → **OK, EXIT 0**: план строится, быстрые «Тренировка»/«Старт» attached, калькуляторы (разминка 3 ступени → блины 100 кг `25+10+2.5` → 1ПМ 100×5 Epley `116.5`) проверены, 0 page/React-ошибок.
- **APK-гейты:** `npm run verify:apk-design` → `OK: all APK design markers in place.`; `npm run verify:apk-ci` → `OK: гейты по env, пути keystore совпадают с gradle.`
- **Реальные планы (dump-прогон 25.12.2026, `npx tsx`):** 225 builder-планов (3 режима × 5 целей × 3 уровня × 5 частот) — **0 нарушений инвариантов** (сеты=workSets, reps>0, вес>0, RIR 0–5, классика ≤115% ПМ, стронг-ивенты только в стронге); ТА-план 8 нед/4 дн: 533 сета / 154 т; стронг-план 8 нед/4 дн: 414 сетов / 162 т, в W1 есть `event_day` (frame_carry, sandbag_load, tire_flip, husafell_carry); цикловой прогон 47 шаблонов × faithful/adapt — 92 валидных плана, отказ только у `ss-ta-bulgarian` по явному consent/уровню, нулевые веса только у намеренных bodyweight/conditioning-слотов.
- **Калькуляторы (dump):** разминка 100 кг рывок → 40×5 (`5+2.5`) → 60×3 (`15+2.5`) → 80×2 (`25+2.5`); блины 100 кг (гриф 20 + замки 5) → `25+10+2.5`, loaded 100, remainder 0; 1ПМ 100×5: Epley 116.5, Brzycki 112.5; таблица 116.5 → 110.5/105/99/93/87.5/81.5/75.5/70/58.5.
- **Визуальный QA 390×844 / 1440×900** (Playwright, 12+4 скриншотов в `%TEMP%\opencode\ta-visual-2026-12-25\`, `report.json`): `ok: true`, overflow **0** (`rootScrollWidth == rootClientWidth`), `pageErrors: 0`, `fatalConsole: 0`; «Аналитика плана (PRO)» свёрнута (первый экран плана: сезон/предупреждения/сводка), после 700 мс раскрытия калькулятора перекрытия следующей карточки нет (`secBottom 3079 < nextTop 3089`), быстрая «Тренировка» открывает раннер (`[data-ss="session-runner"]`). Скриншоты: `390-01-home`, `390-02-plan-top`, `390-03-runner-quick`, `390-04..06-calc-*`, `390-07..10-calc-*`, `1440-*`.
- **Стронг/ТА UI-набор:** 11 файлов (strongman pack, bridge-intake, corrective wave/wizard, event mock/plan, season/contest annual, event units, cue pack/event playbook) → **11 файлов / 85 тестов passed** (итого таргетно 59 файлов / 511 тестов passed).
- **Финальные гейты после последней правки:** `node e2e/ta-planner-smoke.mjs` → OK EXIT 0; Prettier по изменённым/новым файлам → clean; `git diff --check` → EXIT 0.

## 4. Что осталось / риски

- Калькуляторы — **ориентиры**: 1ПМ по Epley/Brzycki приблизителен (при >5 повторах — предупреждение), ступени разминки — существующая эвристика `warmupRampFor`, не индивидуальная рекомендация; значения не записываются в план/ПМ.
- «План-первый» экран: первая неделя на 390px всё ещё на ~3103px от верха (сводка + объяснения/визуал/попытки выше недель); дальнейшее сжатие — отдельная волна, текущая правка убрала стену PRO-отчётов и вынесла быстрые действия наверх.
- Полный `npm run test:ta` (333 файла) в этот проход не запускался целиком; прогнаны таргетно 59 файлов / 511 тестов + tsc + e2e + APK-гейты. Новые тесты добавлены в CI-шаг «Run TA/Strong planner regression tests».
- Скриншоты и `report.json` — только в `%TEMP%\opencode\ta-visual-2026-12-25\`, в репозиторий не добавлены. Коммит/пуш не выполнялись (по условию задачи). Чужие WIP-файлы (arm/biomechanics/bb/lms/nutrition/report-export и др.) не изменялись.
