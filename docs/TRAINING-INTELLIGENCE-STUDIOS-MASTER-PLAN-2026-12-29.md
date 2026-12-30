# «Интеллект тренировки» → Студии: мастер-план разнесения калькуляторов по студиям

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** плановая часть выполнена волнами 0–15 (весь §6 закрыт); новые задачи — только в MASTER-PLAN (§1–§2, §6–§7).
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> **Дата:** 29–30.12.2026 (Asia/Vladivostok) · **Ревизия 4 (дизайн принят, функционал расширен до топового уровня):**
> — принято: «Восстановление» — одной студией из 4 разделов; «До и после тренировки» — одной секцией с симметричной парой; «Студия нагрузки» — одной студией из 5 разделов; `initialAnchor` у `UnifiedIntelligenceHub` — добавляем; направление «Тренировочный журнал мастера» — оставляем и развиваем; объём — **компоновка + полный редизайн 12 внутренних экранов + максимальный функционал** по итогам исследования open-source/интернета;
> — исследование: `docs/TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md` (openGym, openNutrition, workout-cool, wger, MyFit, Liftosaur, GymCoach, IronM, strong-statistics, OpenNutriTracker, free-exercise-db, ExerciseDB, SymmetricStrength, Hevy, MacroFactor; звёзды/лицензии/фичи);
> — макет направления: `docs/prototypes/training-studios-direction-2026-12-29.html` (скриншоты 1440×900 dark/light и 390×844 проверены: overflow 0, консоль без ошибок).
> **Статус:** план и макет на согласование; код приложения ещё не менялся.
> **Область:** зона `calculators` («Интеллект тренировки») + нутритивные калькуляторы «Питания» (Белок и почки, пред-/посттренировочный приём) + внутренние экраны 12 разделов новых студий + новые фичи/движки по §6.
> **Жёсткие ограничения:**
> 1. Существующую **«Студию диагностики»** (`DiagnosticStudioHub` + `diagnostic-studio-*` + 6 диагностических хабов + `DiagnosticStudio*.css`/`DiagnosticLab.css`) и **«Биомеханику · Видео-студия · пучки»** (`BiomechanicsLabHub` + `Biomechanics*` + `src/engines/biomechanics/**` + `src/engines/cv/**`) **не трогаем** — они остаются как есть, `frozen` (включая их внутренние экраны и стили; CV-форчек из IronM не берём — это frozen-зона).
> 2. **Дизайн новых студий и их внутренних экранов — с нуля.** Внешний вид «Студии диагностики» (Blackline Lab: плотные тёмные матрицы, стеклянные карточки, микро-шрифты, рамки-«приборы») **не берём**. Общими остаются только дизайн-токены темы и поведенческие контракты доступности (ARIA-вкладки, клавиатура, 44px, глубокая ссылка).
> 3. Калькуляторы «Питания» переиспользуют расчёты **без дублирования формул**: движки, экспорты и `localStorage`-ключи сохраняются; presentation-слой перерабатывается (по §5.10), фичи расширяются аддитивно (новые модули/UI, существующие контракты не ломаются). «Питание» продолжает работать.
> 4. Лицензия open-source не ограничивает (решение пользователя): можно брать код/идеи/данные, включая AGPL/GPL; ведём `docs/PROVENANCE-TRAINING-STUDIOS.md` (источник → что взято). Бренды/логотипы чужих приложений не используем.
> 5. Медицинские/числовые пороги — только с проверяемым источником и тестами; существующие доказательные движки и дисклеймеры («не диагноз») не ослабляем.
> **Терминология:** контейнеры — **«Студия»** (не «лаборатория»). Студия = оболочка-навигатор (шапка, линейка показаний, оглавление, deep-link) + переработанный внутренний экран раздела.

---

## 1. Анализ текущего состояния

### 1.1. Зона `calculators` («Интеллект тренировки»)

`nav.ts:65-95`: заголовок «Интеллект тренировки», иконка `zap`, 12 вкладок в `ZONES.calculators.tabs`, 5 категорий (`:84-94`). Дашборд `TrainingIntelligenceDashboard.tsx:167-301` дублирует свои 12 карточек и свои 5 категорий. Рендер — `TrainingScreen.tsx:2573-2791`.

| # | Вкладка (id) | Компонент | Внутренние разделы/режимы | Домен | Статус |
|---|---|---|---|---|---|
| 1 | `diagnostic_studio` | `DiagnosticStudioHub.tsx` | 8 верхних вкладок (Маршрут, Кейсы + 6 направлений), маршрут 6 этапов | Диагностическая биомеханика | **frozen** |
| 2 | `biomechanics_lab` | `BiomechanicsLabHub.tsx` | 10 секций (`:254-265`) | Кинематика движения, техника, анатомия | **frozen** |
| 3 | `intelligence_hub` | `UnifiedIntelligenceHub.tsx` | 5 секций: нагрузка, восстановление, авторегуляция, прогноз, рекомендации (`:90-97`) | Нагрузка/восстановление/авторегуляция | активный |
| 4 | `strength_analysis` | `StrengthAnalysisHub.tsx` | 5 режимов: 1RM, VBT, отн. сила, нормативы, аналитика (`:60-69`) | Сила и силовой выход | активный |
| 5 | `volume_hub` | `VolumeHub.tsx` | 3 режима: объём, тоннаж, блины (`:29-54`) | Объём/тоннаж/инвентарь | активный |
| 6 | `quality_hub` | `QualityHub.tsx` → `CalcQualityTab` + `BBFeedbackCard` | Качество программы 0–100, MEV/MAV/MRV, PED/лаборатория, паттерны/углы/техника/цель | Качество плана | активный |
| 7 | `periodization_taper_hub` | `PeriodizationHub.tsx` | 8 режимов (`:18-27`): дизайнер, прогрессия, трекер, микро, делод, тейпер/пик, сплиты, история | Периодизация/тейпер | активный |
| 8 | `exercise_lab` | `ExerciseLabMerged.tsx` | 4 шага: подбор, техника, PRO+замена, сравнение (`:49-69`) | Биомеханика упражнения, техника, замены | активный |
| 9 | `tempo_hub` | `TempoTab.tsx` | Темп/TUT, паттерны, метроном, пресеты | Темп и время под нагрузкой | активный |
| 10 | `joints_ortho` | `JointMasterCard.tsx` | 9 блоков: JSI, анатомия риска, нагрузка, геометрия, недельный план, прехаб, FMS, рекомендации, техника | Биомеханика сустава и тканей | активный |
| 11 | `metabolic_hub` | `Shared/MetabolicHub.tsx` | 16 режимов (`:108-124`) | Метаболизм/энергообеспечение | активный |
| 12 | `mix_hub` | `MixHub.tsx` | 2 режима: тренировочные миксы, пресеты здоровья (`:18-21`) | Поддержка/эргогеника | активный |

### 1.1a. Калькуляторы из «Питания», которые тоже входят в студии

| Инструмент | Где сейчас | Компонент/движок | Ключи и контекст | Что делаем в студии |
|---|---|---|---|---|
| **«Белок и почки»** (переносимость белка) | «Питание» → вкладка `proteinkidney` (`NutritionScreen.tsx:250`, рендер `:8134-8139`, алиасы маршрута `:7280-7282`) | `ProteinKidneyPanel.tsx` (2612 строк, `:774`), чистый движок `calcProteinKidney` (`protein-kidney-tolerance.engine.ts:1159`) | `he_protein_kidney_input_v1`, `he_protein_kidney_history_v1` (`engine:2385-2386`); вызывает `usePlanCtx()` (`:775`) — внутри `NutritionPlanScope` (`NutritionScreen.tsx:8844`) получает профиль/возраст/цель; «применить потолок» пишет `manualTargets`/`kbjuMode`/`proteinTargetPerKg` в профиль и публикует цели (`:1301-1358`) | Новый раздел **«Белок и почки»** в «Студии восстановления»: рендерим тот же `ProteinKidneyPanel` без изменений внутри; оборачиваем в лёгкий провайдер контекста (см. §3.3), чтобы вне `NutritionPlanScope` значения профиля и сеттеры не терялись |
| **«Пери-воркаут»: пред-** и **посттренировочный приём** | «Питание» → «План питания» → вкладка `peri` (`IndividualPlan/index.tsx:149`, рендер `:208`) | `PeriWorkoutCard.tsx` (1254 строки); движок `computePeriWorkoutNutrition` (`nutrition-periworkout.engine.ts:35-49`, `pre/intra/post` `:124-135`), бюджет `resolvePeriBudget` (`planner-peri-budget.ts`), синк `he_peri_sync`, факт `he_day_plan.peri` | `useDataLink()`, `loadSessions()`, `readPlannedSession()`, `writePeriSync`, `writePlannerPrefsPatch`, `requestPeriApply` | Новый раздел **«До и после тренировки»** в «Студии восстановления»: **симметричная пара «Предтренировочный приём» / «Посттренивочный приём»** на том же движке и том же бюджете + «Во время» одной строкой. Пост-часть не выдумываем: она уже есть в `computePeriWorkoutNutrition().post` и в `PeriWorkoutCard`, но в студии показываем её как равноправную пару, а не хвост длинной карточки (см. §5.7) |

Смежное, что не является калькулятором и остаётся в дневнике: `TrainingTimelineCard` (`NutritionDiary.tsx:1310`, `diary/TrainingTimelineCard.tsx`) — карточка «Тренировка ↔ приёмы» (белок до/после, кнопки «＋ До/После тренировки»), читает те же сессии. В студию её не переносим; ссылки/смысл не ломаем.

### 1.2. Находки

#### P0 — блокирующие

**P0-1. Три независимых источника правды о составе зоны, они уже разошлись.**
- `nav.ts:65-95` — 12 вкладок + 5 категорий; `joints_ortho` в «Качество и диагностика» (`:89`).
- `TrainingIntelligenceDashboard.tsx:167-301` — свои 12 карточек + свои 5 категорий; `joints_ortho` уже в «Показатели» (`:191-197`), порядок и подписи другие («Подготовка к тренировке» `:286` против «Подготовка» `nav.ts:93`).
- `TrainingScreen.tsx:2575-2588` (`CALC_TABS`), `:2597-2641` (`effectiveTab`), `nav.ts:166-209` (`TAB_TO_ZONE`) — ещё два ручных списка алиасов.
- Проверка: сравнить `ZONES.calculators.categories.flatMap(c => c.tabs)` с карточками дашборда — категории/порядок расходятся; тест `training-native.test.tsx:98-106` ловит только `nav.ts`.

**P0-2. На входе в зону двойная навигация.**
- `TrainingScreen.tsx:2047-2186` рендерит `tp-tabs-cats` из категорий `nav.ts` (12 пилюль), а ниже `TrainingIntelligenceDashboard` (`:2778-2790`) рисует свои карточки категорий (`TrainingIntelligenceDashboard.tsx:631-843`). На входе (`setTab('runtime')`, `:1296`) видны обе сетки.
- Закреплено тестом `training-native.test.tsx:108-129`. Проверка: открыть «Тренировки → Интеллект тренировки».

**P0-3. «16 хабов» при 12 карточках; сигналы и подзаголовок отстали.**
- `TrainingIntelligenceDashboard.tsx:2,387,508` и `intel-signals.engine.ts:129,323` говорят о 16 хабах; карточек 12. `readHubBadgeMap` (`:324-428`) содержит 16 ключей, 6 из них — старые id поглощённых хабов; дашборд использует только `video_lab_hub` для биомеханики (`:219`).
- Подзаголовок зоны `nav.ts:69` описывает только `UnifiedIntelligenceHub`, а не все инструменты.
- Нутритивные калькуляторы («Белок и почки», «Пери-воркаут») вообще не видны в «Интеллекте»: они спрятаны в разных местах «Питания» (`proteinkidney` — верхняя вкладка, `peri` — вкладка «Плана питания»), хотя по смыслу это те же «калькуляторы тренировки».

#### P1 — важные

**P1-1. Дыры в алиасах ломают deep-link’и (реальный баг).**
- `DiagnosticsHub.tsx:113` шлёт `dispatchTrainingOpenTab('calc_vbt')`; `calc_vbt` есть в `BB_DIAG_DEEP_LINKS` (`bb-diag-next-actions.engine.ts:32-39`).
- `goTab` кладёт зону по `zoneForTab(t)` (`TrainingScreen.tsx:376`), но `calc_vbt` отсутствует в `TAB_TO_ZONE` (`nav.ts:166-209`) → `zoneForTab` возвращает `planner` (`nav.ts:211-213`) → открывается планировщик вместо VBT.
- Также без зоны: `calc_1rm`, `rel_strength`, `pl_norms`, `strength`, `calc_fatigue`, `calc_mrv`. Наоборот, `pri_reppat`, `tools_hub`, `load_safety`, `rir_forecast_hub` есть в `TAB_TO_ZONE`, но отсутствуют в `effectiveTab` (`TrainingScreen.tsx:2597-2641`) → дашборд вместо раздела (комментарий `:2590-2596` это признаёт).

**P1-2. `training-open-tab` покрывает только часть калькуляторов.**
- `TrainingScreen.tsx:390-425` обрабатывает `volume_hub` (с division), диагностику, видео/биомеханику, `exercise_lab`, `runtime/timers`, `programs/library`; **не обрабатывает** `intelligence_hub`, `strength_analysis`, `quality_hub`, `joints_ortho`, `periodization_taper_hub`, `tempo_hub`, `metabolic_hub`, `mix_hub`. Событие для них молча игнорируется.

**P1-3. Плоская свалка разнородных сущностей.**
- 12 равноправных вкладок смешивают диагностику, кинематику, нагрузку/силу/объём, суставы, метаболизм/миксы. Только у диагностики и биомеханики есть своя оболочка; остальные 10 — хабы с собственными подвкладками (до 8 режимов) без общего входа, маршрута и связи.

**P1-4. Поиск/избранное/недавние — только верхний уровень 12 хабов.**
- Поиск (`TrainingIntelligenceDashboard.tsx:313-325`) матчит только `label/desc/category` карточки; 30+ внутренних калькуляторов и нутритивных инструментов не индексируются (`DOTS`, `Wilks`, `IPF GL`, `INOL`, `Прилепин`, `HRV`, `PRI`, `RIR`, `TUT`, `JSI`, `FMS`, `FFMI`, `EA`, `СКФ`, `мочевина`, `протеинурия`, `до/после тренировки` и т.д.).
- Избранное/недавние (`:22-24, 83-100, 133-144, 304-311`) хранят id хабов; при переходе на студии нужна миграция.

**P1-5. Состав зоны зашит в `TrainingScreen` и дашборд.**
- `TrainingScreen.tsx:2657-2775` — цепочка `effectiveTab === ...` с пробросом пропсов; `:2831-2835` — отдельные lazy для `TempoTab`/`MixHub` в конце файла. Добавление студии требует правок в 4–5 местах.

**P1-6. `ProteinKidneyPanel` зависит от `PlanContext` и вне «Питания» деградирует.**
- `ProteinKidneyPanel.tsx:775` берёт `usePlanCtx()`; при рендере вне `NutritionPlanScope` (`NutritionScreen.tsx:8844`) контекст — `_DEFAULT_CTX` (`IndividualPlanContext.tsx:776-811`: вес 80, рост 180, возраст 30, мужской, цель/режим по умолчанию, `effectiveP=160`). Поля веса/роста/возраста/цели/жира тогда стартуют не из профиля, а «применить потолок» вызывает `ctx.setKbjuMode?.`/`setManual*` (`ProteinKidneyPanel.tsx:1333-1337`) в пустоту (профиль и `publishPlanTargets` при этом пишутся, но живой план в той же сессии не обновится).
- Вывод: в студии нужен лёгкий провайдер/мост с реальными значениями профиля и теми же сеттерами, либо ленивый полноценный `NutritionPlanScope` (тяжелее). План выбирает мост (§3.3).

**P1-7. Пред-/посттренировочный приём асимметричен по подаче.**
- `computePeriWorkoutNutrition` уже считает `pre`, `intra` и `post` (`nutrition-periworkout.engine.ts:35-49, 124-135`), но UI — одна длинная карточка `PeriWorkoutCard` с синхронизацией, настройками и тремя разделами; отдельной «пост»-точки входа нет. В дневнике `TrainingTimelineCard` показывает только сводку «белок до/после».
- План: в студии — симметричная пара «До тренировки» / «После тренировки» + строка «Во время», на том же движке и бюджете (никаких новых формул). Числа обязаны совпадать с `PeriWorkoutCard`/рационом.

#### P2 — улучшения

- **P2-1. `labSelectedCount` читает устаревшую форму.** `ExerciseLabMerged.tsx:121-127` пишет `he_exercise_lab_v1 = { selectedId }`; `intel-signals.engine.ts:267-270` читает массив/`.selected` → `labSelectedCount` всегда `null`, бейдж «выбр.» не появляется. Ключ не меняем — чиним чтение.
- **P2-2. `PlannerToolsPanel` — второй каталог тех же хабов** (`PlannerToolsPanel.tsx:10-32, 64-166`), старые заголовки. В ядро не входит (волна 6).
- **P2-3. Шумные легаси-подписи** `TAB_LABELS` (`shared.ts:155-255`); категории дашборда устарели.
- **P2-4. Документация:** `docs/EXERCISE-LAB-PRO-PLAN.md:1` называет зону «хаб калькуляторов интеллектуальных тренировок»; после реализации обновить `docs/AGENTS-MEMORY.md` и навык.

---

## 2. Целевая модель: 6 студий

### 2.1. Принцип

- **Студия = тип биомеханики/домен + оболочка + маршрут + ленивые разделы.** Расчёты, движки, внутренние вкладки и `localStorage`-ключи хабов не переписываются.
- 2 существующие студии (диагностика, биомеханика) — **frozen**, без изменений файлов/вкладок/id/стилей.
- **12 калькуляторов** раскладываются по **4 новым студиям**: 10 прежних «интеллектуальных» + 2 из «Питания» (Белок и почки; До/после тренировки). Все прежние 12 хабов остаются доступны.
- Все новые контейнеры называются **«Студия»**; слово «лаборатория» в новых пользовательских названиях не используем (существующие внутренние имена файлов/компонентов не трогаем).

### 2.2. Карта студий

| # | Студия | Тип | Разделы внутри | Статус | Входная вкладка |
|---|---|---|---|---|---|
| 1 | 🧭 **Студия диагностики** | Диагностическая биомеханика: скрининг → причина → коррекция → упражнения → техника → динамика (6 направлений) | без изменений | **frozen** | `diagnostic_studio` |
| 2 | 🧬 **Студия биомеханики** (отображаемое имя как сейчас: «Биомеханика · Видео-студия · пучки») | Кинематика движения: 3D, видео/CV, позы, анатомия, What-If/Safe Zone, матчмейкер, армрестлинг, армлифтинг | без изменений (10 секций) | **frozen** | `biomechanics_lab` |
| 3 | 📊 **Студия нагрузки** | Кинетика нагрузки и адаптации: доза → ответ → план | **Пульт** (`intelligence_hub`) · **Сила** (`strength_analysis`) · **Объём** (`volume_hub`) · **Качество** (`quality_hub`) · **Периодизация** (`periodization_taper_hub`) | новая | `load_studio` |
| 4 | 🏋️ **Студия упражнения** | Биомеханика упражнения и исполнения: выбор → техника → замена → темп | **Упражнение** (`exercise_lab`) · **Темп** (`tempo_hub`) | новая | `exercise_studio` |
| 5 | 🦴 **Студия суставов** | Биомеханика сустава и тканей: JSI, риск, нагрузка, геометрия, прехаб, FMS, замены, техника | **Суставы и ортопедия** (`joints_ortho`, один раздел — без таб-полосы) | новая | `joints_studio` |
| 6 | 🔋 **Студия восстановления** | Энергообеспечение, метаболизм и поддержка (честно: не биомеханика движения, сервисная студия) | **Метаболика** (`metabolic_hub`) · **Белок и почки** (`protein_kidney`) · **До и после тренировки** (`peri`) · **Миксы** (`mix_hub`) | новая | `recovery_studio` |

Порядок студий: **Диагностика → Биомеханика → Нагрузка → Упражнение → Суставы → Восстановление**.
Итого в 4 новых студиях **12 разделов** (5 + 2 + 1 + 4); копия в дашборде: «6 студий · 12 калькуляторов».

Почему так:
- `QualityHub`, `VolumeHub`, `StrengthAnalysisHub`, `PeriodizationHub`, `UnifiedIntelligenceHub` — один контур «сколько и когда грузить и как отвечает организм» → «Студия нагрузки».
- `ExerciseLabMerged` + `TempoTab` — «какое упражнение и как его выполнять» → «Студия упражнения».
- `JointMasterCard` — отдельный тип (сустав/ткани/риск) → «Студия суставов».
- `MetabolicHub`, `ProteinKidneyPanel` (комментарий самого компонента `:4`: «отдельная вкладка рядом с Метаболикой»), `PeriWorkoutCard` (еда вокруг тренировки) и `MixHub` — энергообеспечение и поддержка → «Студия восстановления». Это естественное место для «Белка и почек» и «До/после тренировки».

---

## 3. Архитектура и единый источник правды

### 3.1. Реестр `training-studios.ts`

Новый файл `src/ui/screens/TrainingScreen_parts/training-studios.ts` (без React) — единственное место, где описаны студии, разделы, алиасы, ключевые слова, виды спорта и бейджи.

```ts
export type StudioId = 'diagnostic' | 'biomechanics' | 'load' | 'exercise' | 'joints' | 'recovery';
export type NewStudioTab = 'load_studio' | 'exercise_studio' | 'joints_studio' | 'recovery_studio';

export interface StudioSectionDef {
  id: string;                 // intelligence | strength | volume | quality | periodization
                              // | exercise | tempo | joints | metabolic | protein_kidney | peri | mix
  label: string; icon: string;
  desc: string;               // одна строка «что здесь решается»
  keywords: string[];         // поиск: 1RM, DOTS, VBT, MEV, тоннаж, блины, TUT, JSI, КБЖУ,
                              // белок, почки, СКФ, мочевина, до тренировки, после тренировки…
  sports: SportFilter[];
  badgeKeys: string[];        // ключи readHubBadgeMap / новые сигналы
  legacyModes?: Record<string, string>; // старый tab-id → initialMode/якорь/режим
}

export interface StudioDef {
  id: StudioId;
  tab: TrainingTab;           // diagnostic_studio | biomechanics_lab | NewStudioTab
  title: string; icon: string;
  typeLine: string;           // «тип» для плашки/описания
  tagline: string;
  frozen?: true;              // diagnostic | biomechanics — новые оболочки их не рендерят
  sections: StudioSectionDef[];
  legacyTabs: string[];
}

export function resolveStudioTarget(tab: string): ResolvedStudioTarget | null;
export function resolveStudioHub(tab: string): { studio: StudioId; section: string; initialMode?: string } | null;
export function allStudioLegacyTabs(): string[];
export function studioCardsModel(): StudioDef[];
```

Правила:
- `frozen`-студии в реестре дают только `tab/title/icon/typeLine/legacyTabs` (для карты дашборда и `zoneForTab`); их навигация остаётся на существующих ветках `TrainingScreen` (`studioModeFromLegacyTab`, `video_lab*`, `biomechanics*`).
- Все старые `TrainingTab` id сохраняются в union/`TAB_LABELS`; добавляются только 4 новых `*_studio` id (+ строковые алиасы из «Питания» в карте резолвера).
- `nav.ts`, `shared.ts` (`TAB_LABELS`), `TrainingScreen` (`CALC_TABS`/`effectiveTab`/`training-open-tab`), дашборд берут данные из реестра; ручные дубли списков удаляются.

### 3.2. Новые/изменяемые файлы

**Новые:**
| Файл | Роль |
|---|---|
| `TrainingScreen_parts/training-studios.ts` | Реестр 6 студий, 12 разделов, алиасы, резолвер, keywords, sports, badgeKeys |
| `TrainingScreen_parts/TrainingStudioHub.tsx` | Оболочка 4 новых студий по **новому дизайн-каркасу** (§5): шапка/линейка показаний/оглавление/сцена, ленивый монтаж, проброс props |
| `TrainingScreen_parts/TrainingStudio.css` | Полностью новая scoped-система `.tstudio-*` (не `.ds-*`, не `DiagnosticStudio.css`): токены, типографика, раскладки, состояния §5 |
| `TrainingScreen_parts/StudioKit.tsx` | Общие примитивы внутренних экранов (§5.10): `Workbench`, `Worksheet`, `MetricRow`, `LedgerTable`, `SegTextTabs`, `Field`, `StatusTag`, `Note`, `InlineSheet`, `BarChart`, `ZoneBar`, `EmptyState`, `Skeleton` |
| `TrainingScreen_parts/StudioPeriMealSection.tsx` | Раздел «До и после тренировки»: симметричная пара «Предтренировочный приём» / «Посттренивочный приём» + «Во время» на `computePeriWorkoutNutrition` + `resolvePeriBudget` |
| `TrainingScreen_parts/StudioProteinKidneySection.tsx` | Раздел «Белок и почки»: `ProteinKidneyPanel` в переработанном presentation-слое + `PlanCtx`-мост |
| `TrainingScreen_parts/__tests__/training-studios.test.ts` | Модельные тесты реестра/алиасов/покрытия (12 разделов) |
| `TrainingScreen_parts/__tests__/training-studio-hub.test.tsx` | UI оболочки/разделов/навигации/a11y + дизайн-маркеры |
| `TrainingScreen_parts/__tests__/training-studio-recovery.test.tsx` | Белок/почки, до/после, паритет с движком, миграция ключей, `PlanCtx`-мост |
| `TrainingScreen_parts/__tests__/training-studio-dashboard.test.tsx` | Дашборд: 6 студий, поиск, избранное/недавние, миграция, спорт-фильтр |

**Изменяемые:**
| Файл | Что меняется |
|---|---|
| `nav.ts` | `ZONES.calculators`: `title/subtitle`, `tabs` = 6 студий, `categories` убрать; `TAB_TO_ZONE` собрать из реестра (включая исправленные `calc_*`, `pri_reppat/tools_hub/load_safety/rir_forecast_hub`) |
| `shared.ts` | `TrainingTab` + 4 студийных id; `TAB_LABELS` + короткие подписи; старые подписи оставить |
| `TrainingScreen.tsx` | Убрать локальные `CALC_TABS`/`effectiveTab` → резолвер; `studioRoute` state; `goTab` и `training-open-tab` по резолверу (frozen-ветки дословно); рендер `TrainingStudioHub` для 4 новых вкладок; frozen-рендеры `diagnostic_studio`/`biomechanics_lab` не менять; `tp-tabs-cats` не рендерить для `calculators`; дашборду передать колбэки открытия студии/раздела; `division` для `VolumeHub` сохраняется |
| `TrainingIntelligenceDashboard.tsx` | 6 строк-студий из реестра (дизайн §5.3), поиск по разделам/keywords, избранное/недавние v2 + миграция, спорт-фильтр, копия «6 студий · 12 калькуляторов», «Умные действия» → студия/раздел |
| `intel-signals.engine.ts` | Комментарии; `readHubBadgeMap` ключи **не переименовывать**; починить чтение `he_exercise_lab_v1` (`{selectedId}`); опционально `readStudioSummaries(signals)` (+ чтение `he_peri_sync`, `he_protein_kidney_input_v1` для сводки/бейджей); `buildIntelDailyBrief.targetTab` оставить прежними id |
| `IndividualPlanContext.tsx` | **Минимальная аддитивная правка:** экспортировать `PlanContext` и фабрику `createStandalonePlanCtx(partial)` (или `PlanCtxStandaloneProvider`) для `StudioProteinKidneySection`; поведение `NutritionPlanScope` не меняется |
| `training-open-tab.ts` | Контракт detail не меняется; комментарий про новые цели |
| **Внутренние экраны (редизайн presentation-слоя, §5.10):** `UnifiedIntelligenceHub.tsx`, `StrengthAnalysisHub.tsx` (+ `OneRmCalcTab`, `VBTCalcTab`, `RelStrengthTab`, `PlNormsCalcTab`, `StrengthAnalyticsCard`), `VolumeHub.tsx` (+ `VolumeOptimizerTab`, `TonnageCalcTab`, `PlateCalcTab`), `QualityHub.tsx` (+ `CalcQualityTab`, `BBFeedbackCard`, `quality-hub-parts.tsx`, `quality-hub-sections.tsx`), `PeriodizationHub.tsx` (+ `PeriodizationDesignerTab`, `TaperPlannerTab`, `CompetitionPlansView`), `ExerciseLabMerged.tsx` (+ `ExerciseLab*` presentation), `TempoTab.tsx`, `JointMasterCard.tsx` (+ `JointJsiCalculatorCard`, `JointPainTrendCard`), `MetabolicHub.tsx` (+ `Shared/metabolic-hub.parts.tsx`/`metabolic-palette`), `MixHub.tsx` (+ `TrainingMixTab`, `MixPresetsCard`, `MixTraining*`), `ProteinKidneyPanel.tsx` | Полный редизайн вёрстки/стилей/навигации по §5.10 на примитивах `StudioKit` + фичи §6. **При редизайне логика/импорты движков/экспортные функции/`localStorage`-ключи/контракты props сохраняются; фичи добавляются аддитивно (новые обработчики/модули), не ломая существующие.** Точечно обновляются тесты, завязанные на старую разметку; существующие расчётные тесты не меняются |
| **Новые модули движков/данных (§6):** `src/engines/studios/*` или профильные новые файлы (`strength-profile`, `return-to-training`, `weekly-checkin`, `progression-dsl`, `quality-diff`, `exercise-catalog-v2`, `exercise-prescription-v2`, `joint-symptom-log`, `protocol-scheduler`, `test-battery`, `micronutrient-report`, `peri-suggestions`, `supplement-timeline`, `patterns`, `import-wizard`), `src/data/exercise-catalog-v2*.json`, `docs/PROVENANCE-TRAINING-STUDIOS.md`; в существующие движки — только аддитивные экспорты/обёртки | Новые фичи и интеграторы; существующие формулы/пороги/ключи/форматы экспорта не ломаем; медицинские числа — только с источником и тестом |

**Не трогаем (guard):**
- `DiagnosticStudioHub.tsx`, `DiagnosticStudio.css`, `DiagnosticStudioStages.css`, `DiagnosticStageRail.tsx`, `DiagnosticStagePanel.tsx`, `DiagnosticCasesPanel.tsx`, `DiagnosticLab.css`, `diagnostic-studio-*.ts`, `BBDiagnosticsHub.tsx`, `WLDiagnosticsHub.tsx`, `StrongmanDiagnosticsHub.tsx`, `ArmDiagnosticsHub.tsx`, `ArmliftingDiagnosticsHub.tsx`, `DiagnosticsHub.tsx`.
- `BiomechanicsLabHub.tsx`, `biomechanics-labhub-en.ts`, `Biomechanics*.tsx/.ts/.css`, `src/engines/biomechanics/**`, `src/engines/cv/**`, `public/biomechanics/**`, `public/mediapipe/**`, `public/models/**`.
- Существующие доказательные формулы/пороги/контракты: `src/engines/protein-kidney-tolerance.engine.ts`, `nutrition-periworkout.engine.ts`, `relative-strength.engine.ts`, `training-load.engine.ts`, `volume-*`, `quality-*`, `metabolic-*` — расчётные функции не переписываем; существующие `localStorage`-ключи, экспортные функции хабов и контракты props сохраняем; `src/core/**`/`src/data/**` расширяем только аддитивно. В `ProteinKidneyPanel`/`PeriWorkoutCard` переписывается presentation-слой (JSX/CSS + новые view-обёртки); `PeriWorkoutCard` в «Питании» можно оставить как есть на время волн (новая студийная пара — `StudioPeriMealSection`), либо перевести на те же примитивы отдельным шагом.
- `NutritionScreen.tsx` (структура вкладок/маршрутизация), `TrainingTimelineCard.tsx`, `TrainingScreen.tsx` frozen-ветки (`diagnostic_studio`/`biomechanics_lab` и их рендеры), `Diagnostic*`/`Biomechanics*` — не меняем.
- `PlannerToolsPanel.tsx` — вне ядра (волна 7).

### 3.3. Контекст нутритивных разделов

**Белок и почки.** `ProteinKidneyPanel` рендерится в `StudioProteinKidneySection` внутри нового `PlanCtxStandaloneProvider` (тонкая обёртка над экспортированным `PlanContext`):
- значения: `weight`, `height`, `age`, `sex`, `trainType` (из `training.primaryGoal`/`sportMode`), `goal`, `mealsCount`, `bodyFatPct`, `effectiveP/F/Kcal` — из `getProfile()` + `readPlanTargets()` (как в `NutritionPlanScope`, но без монтирования тяжёлого провайдера планировщика);
- подписка на `onProfileChange`/`storage`/`notifyDataChange`;
- сеттеры `setKbjuMode`, `setManualKcal/P/F/C` — обновляют `ctx` и вызывают `updateProfile`/`publishPlanTargets` (то же, что делает `applyCapToPlan`, `ProteinKidneyPanel.tsx:1301-1358`), чтобы «применить потолок» в студии так же обновлял план/дневник;
- если понадобится 1:1 поведение планировщика — допустим ленивый `IndividualPlanProvider` только для этого раздела, но по умолчанию выбираем мост (легче, без побочных эффектов миграции планировщика);
- ключи `he_protein_kidney_input_v1` / `he_protein_kidney_history_v1` общие с «Питанием»: ввод в студии виден в «Питании» и наоборот;
- **редизайн `ProteinKidneyPanel` (§5.10):** переписывается только JSX/CSS-слой (шапка-вердикт, группы полей, история, методика) на примитивах `StudioKit`; вся логика (`usePlanCtx`, state, `calcProteinKidney`, `applyCap`, lab-pull, история, экспорт) остаётся. Так как компонент общий, новый вид получает и вкладка «Питание → Белок/почки».

**До и после тренировки.** `StudioPeriMealSection` — новый презентационный компонент, читает те же данные (`useDataLink`, `loadSessions`, `readPlannedSession`, `readPeriSync`), считает через `resolvePeriBudget` и `computePeriWorkoutNutrition` (те же импорты, что у `PeriWorkoutCard.tsx:1-17`). Никаких собственных формул; «Взять из плана тренировок»/«Сбросить» используют `writePeriSync`/`writePlannerPrefsPatch`/`requestPeriApply` (как `:225-258`), поэтому цифры и синхронизация совпадают с «Питанием»/рационом. Ключи `he_peri_sync`, `he_day_plan.peri`, `he_planner_prefs` не меняются.

---

## 4. Навигация, deep-link и обратная совместимость

### 4.1. Новые канонические вкладки

| id | Подпись в `TAB_LABELS` | Назначение |
|---|---|---|
| `load_studio` | `📊 Студия нагрузки` | 5 разделов + обзор |
| `exercise_studio` | `🏋️ Студия упражнения` | Упражнение · Темп |
| `joints_studio` | `🦴 Студия суставов` | Суставы и ортопедия |
| `recovery_studio` | `🔋 Студия восстановления` | Метаболика · Белок и почки · До и после тренировки · Миксы |

Frozen без изменений: `diagnostic_studio` (`🧭 Студия диагностики`), `biomechanics_lab` (`🧬 Биомеханика · пучки · CV`).

### 4.2. Полная таблица алиасов (старый id → студия/раздел/режим)

> Все строки обязаны покрываться тестом `training-studios.test.ts` (каждый `TrainingTab` из `shared.ts`, все алиасы `nav.ts` и нутритивные алиасы). `zoneForTab` для всех калькуляторных id возвращает `'calculators'`.

**Студия нагрузки (`load_studio`)**

| Старый id | Раздел | Режим/якорь | Примечание |
|---|---|---|---|
| `intelligence_hub` | `intelligence` | — | канон «Пульт» |
| `load_management` | `intelligence` | anchor `load` | legacy-путь |
| `load_safety` | `intelligence` | anchor `load` | ранее падал в дашборд |
| `rir_calibration` | `intelligence` | anchor `autoreg` | RIR-калибратор |
| `pri_reppat` | `intelligence` | anchor `autoreg` | ранее падал в дашборд |
| `tools_hub` | `intelligence` | anchor `autoreg` | PRI/схема повторов |
| `readiness_forecast` | `intelligence` | anchor `forecast` | прогноз |
| `rir_forecast_hub` | `intelligence` | anchor `forecast` | ранее падал в дашборд |
| `calc_fatigue` | `intelligence` | anchor `recovery` | индекс усталости → восстановление (раньше ошибочно открывал 1RM; осознанное исправление) |
| `strength_analysis` | `strength` | `1rm` | канон «Сила» |
| `calc_1rm` | `strength` | `1rm` | — |
| `calc_vbt` | `strength` | `vbt` | **исправляет P1-1** (deep-link из диагностики) |
| `rel_strength` | `strength` | `relstrength` | — |
| `pl_norms` | `strength` | `norms` | — |
| `strength` | `strength` | `analytics` | — |
| `volume_hub` | `volume` | `volume` | + `division` из события `{tab, division}` |
| `volume` | `volume` | `volume` | — |
| `calc_mrv` | `volume` | `volume` | — |
| `tonnage` | `volume` | `tonnage` | — |
| `calc_plates` | `volume` | `plates` | — |
| `quality_hub` | `quality` | — | `onBuildPlan` из `TrainingScreen` |
| `calc_quality` | `quality` | — | — |
| `quality_diagnostics` | `quality` | — | — |
| `quality_joint_hub` | `quality` | — | legacy 2-в-1 → качество |
| `periodization_taper_hub` | `periodization` | `designer` | канон «Периодизация» |
| `periodization_hub` | `periodization` | `designer` | — |
| `taper_planner` | `periodization` | `taper` | цель «Умных действий» при высоком ACWR |
| `calc_taper` | `periodization` | `taper` | — |
| `peaking` | `periodization` | `taper` | — |
| `split_gen` | `periodization` | `splits` | — |

**Студия упражнения (`exercise_studio`)**

| Старый id | Раздел | Режим |
|---|---|---|
| `exercise_lab` | `exercise` | — |
| `tempo_hub` | `tempo` | — |
| `tempo` | `tempo` | — |

**Студия суставов (`joints_studio`)**

| Старый id | Раздел |
|---|---|
| `joints_ortho` | `joints` |
| `joint_health` | `joints` |

**Студия восстановления (`recovery_studio`)**

| Старый id | Раздел | Режим/примечание |
|---|---|---|
| `metabolic_hub` | `metabolic` | — |
| `protein_kidney`, `proteinkidney`, `kidney` | `protein_kidney` | алиасы «Питания» (`NutritionScreen.tsx:7280-7282`); в студии открывают тот же `ProteinKidneyPanel` |
| `peri`, `peri_workout`, `preworkout`, `postworkout` | `peri` | «Пери-воркаут»/«До и после тренировки»; `postworkout` открывает тот же раздел с фокусом на пост-карточке (визуально подсвечена) |
| `mix_hub`, `training_mix_hub` | `mix` | `training` |
| `mix_presets` | `mix` | `health` |

**Frozen (поведение без изменений, существующий код `TrainingScreen`)**

| Старый id | Куда | Как сейчас |
|---|---|---|
| `diagnostic_studio` | `diagnostic_studio` | `goTab` → `overview` |
| `diagnostics`, `diagnostics_hub` | `diagnostic_studio` | `studioModeFromLegacyTab` → `movement` |
| `bb_diagnostics`, `bb_diagnostics_hub` | `diagnostic_studio` | → `bb` |
| `wl_diagnostics`, `wl_diagnostics_hub` | `diagnostic_studio` | → `wl` |
| `strongman_diagnostics`, `strongman_diagnostics_hub` | `diagnostic_studio` | → `strongman` |
| `arm_diagnostics`, `arm_diagnostics_hub` | `diagnostic_studio` | → `arm` |
| `arm_lifting_diagnostics` | `diagnostic_studio` | → `armlift` |
| `biomechanics_lab`, `biomechanics` | `biomechanics_lab` | `sim` |
| `video_lab`, `video_lab_hub` | `biomechanics_lab` | `video` |

### 4.3. `goTab` и `training-open-tab` (целевой алгоритм)

1. `studioModeFromLegacyTab(t)` → **существующая ветка без изменений** (`TrainingScreen.tsx:348-357`).
2. `t` — `video_lab*`/`biomechanics*` → **существующая ветка без изменений** (`:358-370`).
3. `resolveStudioTarget(t)`:
   - новый `*_studio` → открыть студию (последний/первый раздел, у нагрузки — `overview`);
   - старый/нутритивный алиас → `studioRoute = { studio, section, initialMode, division?, requestId: ++ }`, `setTab(studioTab)`, `setZone('calculators')`, `setPage('tabs')`.
4. Иначе — прежняя логика `setZone(zoneForTab(t))` и т.д.
5. `training-open-tab` (`TrainingScreen.tsx:390-425`): frozen-ветки дословно; для остального — резолвер §4.2; `volume_hub` с `division` передаёт division; `runtime/timers/programs/library/pl_auto` и `BB_DIAG_DEEP_LINKS` как прежде. Закрывает P1-1 и P1-2.
6. `division` сбрасывается при уходе с раздела `volume` (правило `TrainingScreen.tsx:428-430`).

### 4.4. Хранилища

- Все существующие ключи хабов/Питания/планов/лаборатории не меняются (включая `he_protein_kidney_input_v1`, `he_protein_kidney_history_v1`, `he_peri_sync`, `he_day_plan.peri`).
- Новые: `he_studio_nav_v1` (последний раздел студии), `he_intel_dash_favorites_v2`, `he_intel_dash_recent_v2`. Старые v1 читаются один раз и маппятся резолвером (`volume_hub` → `load_studio:volume`, `calc_vbt` → `load_studio:strength:vbt`, `proteinkidney` → `recovery_studio:protein_kidney` и т.д.).
- `he_training_tab` и `storage`-события (`TrainingScreen.tsx:1011-1024`) работают с новыми и старыми id через `goTab`.

### 4.5. Сигналы и KPI

- `readHubBadgeMap` — ключи не переименовывать (API/тесты); исправить `labSelectedCount`.
- Добавить безопасные чтения для новых разделов (опционально, если данных нет — `undefined`, без выдуманных чисел):
  - `proteinKidneyCapG` / статус — из `he_protein_kidney_input_v1` через `calcProteinKidney` (или последний снапшот истории);
  - `periSync` — из `he_peri_sync` (тоннаж/длительность/интенсивность), `periPreCarbG`/`periPostCarbG`/`periPostProteinG` — из `he_day_plan.peri` (как в `PeriWorkoutCard.tsx:79-108`);
  - существующие `metabolicKcal`, `metabolicWaterMl`, `mixSavedCount`.

---

## 5. Дизайн новых студий — полностью новое направление

> Визуальный язык «Студии диагностики» (Blackline Lab) **отклонён** для новых студий. Ниже — самостоятельный визуальный концепт, который разрабатывается с нуля и не переиспользует `.ds-*`/`DiagnosticStudio.css`/`Biomechanics*.css`. Общие с инструментами приложения остаются только дизайн-токены темы (`--surface-*`, `--text*`, `--accent*`, `--info`, `--warning`, `--danger`, `--border-*`) и правила доступности.

### 5.1. Концепция: «Тренировочный журнал мастера» (Training Ledger)

- **Кто и когда:** атлет/тренер открывает студию между подходами на телефоне (390×844, APK) или вечером на компьютере (1440×900), чтобы за 5–15 секунд понять «что сегодня делать, сколько грузить, что болит, что поесть до/после».
- **Идея:** не «приборная панель из карточек», а **аккуратно свёрстанный рабочий журнал тренера**: ясная типографика, тонкие линейки-разделители, крупные числа показаний на одной «линейке измерений», оглавление разделов как в книге, один сигнальный цвет-«чернила» на студию. Никакого стекла, неона, свечений, градиентов и одинаковых карточек.
- **Подпись (signature):** **«линейка показаний»** — верхняя строка из 3–5 живых измерений с крупными табличными цифрами (`font-variant-numeric: tabular-nums`), подписями в обычном регистре и тонкими вертикальными линейками между ними; на мобильном переносится/скроллится. Второй узнаваемый элемент — **оглавление студии** (список разделов с одной строкой «что здесь решается» и активной чертой-маркером), а не пилюли.
- **Отличие от «Студии диагностики»:** диагностика — тёмный «чертёж» с плотными матрицами и микро-текстом; новые студии — спокойный редакционный журнал: крупный заголовок (28–36px), основной текст 14–15px, много воздуха, 1px линейки вместо рамок, без эмодзи-украшений в оболочке, без вложенных карточек вокруг хабов.
- **Чего избегаем осознанно:** градиентных заливок и glow; «стеклянных» панелей; одинаковых rounded-карточек на всё; пилюльных кнопок; ALL-CAPS-надзаголовков; декоративных номеров 01/02 (нумерация — только если это реальная последовательность, например порядок работы в обзоре); анимаций на каждом hover; цветовых точек без текста.

### 5.2. Цвет, типографика, сетка (токены в области `.tstudio`)

- **Поверхности и текст:** только существующие токены (`--surface-canvas`, `--surface-1`, `--surface-2`, `--text`, `--text-dim`, `--border-subtle`/`--border-strong`) с fallback; никаких новых глобальных палитр. Тёмная/светлая/amoled темы наследуются от приложения.
- **Сигнальный цвет студии (`--tstudio-signal`)** — из существующих семантических токенов (не сырой hex в разметке): Нагрузка — `--warning`, Упражнение — `--accent`, Суставы — `--danger`, Восстановление — `--info`. Используется точечно: маркер активного раздела, подчёркивание/акцентная цифра, фокус-кольцо, тонкая линейка. Никогда не заливает большие площади и не является единственным носителем смысла (рядом всегда текст/число).
- **Типографика (пара из макета):** дисплейный серифный шрифт для названий студий и заголовков разделов (`"Palatino Linotype", "Book Antiqua", "Noto Serif", Georgia, serif`, без внешних шрифтов — офлайн/APK) + один системный sans для интерфейса/данных (`"Inter", "Aptos", "Helvetica Neue", system-ui, sans-serif`); все числа — `tabular-nums`. Заголовок студии `clamp(38px, 6vw, 54px)` (в прототипе — так; в приложении адаптировать под 390px без обрезки), заголовок раздела 26–32px серифом, текст 14–15px/1.5, подписи 12–13px обычным регистром. Максимальная длина абзаца ~62ch. Никаких `10px` как основного текста.
- **Сетка:** шкала отступов 4/8/12/16/24/32. Контент студии: `max-width: 1080px`, боковые поля `clamp(16px, 4vw, 32px)`. На десктопе — двухколоночный каркас: липкое оглавление 220px + контент (до ~800px); на мобильном — одна колонка, оглавление превращается в липкую строку вкладок с подчёркиванием.
- **Формы и тени:** радиус 8–12px максимум и только у интерактивных строк/полей; разделители — 1px; тени — максимум мягкая `0 2px 8px rgba(0,0,0,.08)` у выпадающих/липких элементов; без «плавающих» оболочек.
- **Иконки:** одна монохромная линейная иконка 18–22px без цветной подложки-квадрата. Во внутренних экранах (§5.10) декоративные эмодзи в заголовках/кнопках убираем; смысловые пиктограммы — монохромные SVG.
- **Макет-эталон:** `docs/prototypes/training-studios-direction-2026-12-29.html` — самодостаточный HTML-прототип (дашборд, «Студия нагрузки», «Пульт», «Объём», «Студия восстановления», «До и после», «Белок и почки»; переключатель dark/light; `?screen=...&theme=...&bare=1`). Скриншоты 1440×900 и 390×844 проверены; overflow = 0, консоль без ошибок.

### 5.3. Дашборд «Интеллект тренировки» = «Реестр студий»

```
Интеллект тренировки                                   Отчёт   Отчёт PRO
Что сделать сегодня
  Боль в колене 6/10: проверьте нагрузку и прехаб     → Суставы
  ACWR 1.42: риск перегруза — откройте тейпер         → Периодизация
[ Поиск по студиям и калькуляторам… ]   Все  ББ  ПЛ  ТА  Арм  Стронг   (текстовые фильтры)
Студии
Нагрузка                                                Готовность 64%  ACWR 1.42  Тотал 480 кг
сколько грузить и когда отвечает организм
Пульт  Сила  Объём  Качество  Периодизация                                  Открыть
──────────────────────────────────────────────────────────────────────────────────
Упражнение                                              Выбрано: жим лёжа   Темп 3-1-1-0
какое упражнение и как его выполнять
Упражнение  Темп                                                             Открыть
... (6 строк: Диагностика, Биомеханика, Нагрузка, Упражнение, Суставы, Восстановление)
```

- **Не сетка одинаковых карточек, а «реестр»** (как оглавление/таблица): на десктопе — строки с тонкими линейками; на мобильном — компактные блоки без тяжёлых рамок. У каждой строки: название студии (крупно), строка типа простым текстом, перечень разделов текстом (не пилюли), 1–2 живых показания справа (на мобильном — строкой под названием). Вся строка — кнопка ≥56px; hover — легкая смена поверхности, focus-visible — контур сигнального цвета.
- Frozen-студии («Студия диагностики», «Биомеханика») выглядят строками того же реестра, но ведут в существующие экраны без изменений внутри; их живые показания — как сейчас (биомеханика — видео-скор; диагностика — без бейджа либо слабые зоны, если сигнал уже есть).
- **Поиск:** одно поле с подписью-плейсхолдером; результаты — строки «Студия › Раздел» с одной строкой «что считается»; клик открывает студию/раздел (с `initialMode`, например «Блины» → Объём/Блины). Индекс — по `keywords` всех 12 разделов (DOTS, Wilks, IPF GL, INOL, Прилепин, HRV, PRI, RIR, TUT, JSI, FMS, FFMI, EA, СКФ, мочевина, протеинурия, до тренировки, после тренировки, белок, почки и т.д.).
- **Спорт-фильтр:** текстовые переключатели без «пилюль» (подчёркивание активного), фильтруют разделы; студия исчезает, если в ней нет подходящих разделов. Frozen-студии видны всегда.
- **Избранное/недавние:** строки/чипы в виде простых текстовых ссылок; v2-хранилище + миграция v1.
- **«Умные действия»:** до 3 строк с иконкой-символом, текстом и текстовой ссылкой-действием; тап ведёт в студию/раздел (`taper_planner` → Нагрузка › Периодизация › Тейпер; `joints_ortho` → Суставы; и т.д.). Никаких цветных плашек-«светофоров» без текста.
- **Копия:** «6 студий · 12 калькуляторов» — число из реестра; убрать «16 хабов».

### 5.4. Страница студии (каркас)

```
← Все студии
Нагрузка
Кинетика нагрузки: сколько грузить, как отвечает организм и когда снижать.
Готовность 64%  │  ACWR 1.42  │  Тотал 480 кг  │  Качество 78/100  │  Режим: Дизайнер

(desktop: липкое оглавление 220px)        (mobile: липкая строка-вкладка с подчёркиванием)
Обзор                                     <контент раздела>
Пульт         Нагрузка, восстановление…
Сила          1RM, VBT, нормативы…
Объём         MEV/MAV/MRV, тоннаж, блины…
Качество      Оценка плана 0–100…
Периодизация  Дизайнер, тейпер, сплиты…
```

- **Шапка:** ссылка «← Все студии» (текстовая, 44px, подчёркивание при hover/focus), название студии крупно, одна строка типа/описания, затем «линейка показаний» (3–5 live-чисел с подписями; на узком экране — 2×2 или горизонтальный скролл с затуханием, без обрезки текста). Никаких eyebrow-надзаголовков, эмодзи в шапке и градиентов.
- **Навигация разделов:** десктоп — `<nav>`-список слева, sticky, пункт = название (13–14px/700) + одна строка описания (12px, dim); активный пункт отмечен вертикальной чертой 2px сигнального цвета и более контрастным текстом; `aria-current="page"`/`role="tab"` + `aria-selected`, roving focus ←/→/Home/End. Мобильный — горизонтальная строка вкладок с нижним подчёркиванием активного (не пилюли), `overflow-x: auto`, 44px, без видимого скроллбара, с `scroll-snap` по желанию.
- **Обзор** — только у «Студии нагрузки» (5 разделов): «оглавление» из строк: название раздела, вопрос, на который он отвечает, живое число (если есть), ссылка «Открыть»; плюс короткая последовательность работы (это реальная последовательность — допустима нумерация 1–5): Пульт → Сила → Объём → Качество → Периодизация, с пояснением в одну строку. Без карточек-плиток.
- **Контент раздела:** заголовок раздела и одна строка назначения, затем «сцена» — **переработанный внутренний экран хаба по §5.10** (не старый хаб «как есть»). Оболочка не добавляет вторую карточку/hero: только верхняя линейка, отступы и общая ширина; внутри сцена уже на примитивах `StudioKit`, поэтому двойных рамок и «карточки в карточке» нет.
- **Одно-раздельная студия (Суставы):** без оглавления и без таб-полосы: шапка → линейка показаний → сцена с `JointMasterCard`. Ссылки «Открыть в Студии диагностики» / «Открыть в Биомеханике» — текстовые, в одну строку под сценой/в шапке (через `training-open-tab`, frozen не трогаем).
- **Память:** `he_studio_nav_v1`; при возврате в студию — последний раздел, но явный deep-link всегда сильнее. Повторный deep-link на тот же раздел сбрасывает/прокручивает наверх (`requestId`).
- **Состояния разделов:** загрузка — скелет из 2–3 горизонтальных линий-«записей» (не карточек); ошибка — `InfoErrorBoundary` + текст «Что-то пошло не так. Открыть раздел заново»; пустые данные — честные подписи хаба, оболочка не подставляет нули.

### 5.5. Студия нагрузки (обзор и разделы)

- Обзор — редакционное оглавление (см. §5.4), без сетки KPI-карточек. Живые показания в шапке: готовность, ACWR, тотал/DOTS, качество, режим периодизации (только реальные значения, иначе «—»).
- Разделы: Пульт (`UnifiedIntelligenceHub`), Сила (`StrengthAnalysisHub`), Объём (`VolumeHub`), Качество (`QualityHub`), Периодизация (`PeriodizationHub`). Проброс `initialMode`/`division`/`onBuildPlan` — как в §4.2.
- **Подтверждено: добавляем** `initialAnchor?: 'load'|'recovery'|'autoreg'|'forecast'|'recommendations'` у `UnifiedIntelligenceHub` — при монтировании плавно прокрутить к секции `sec-<anchor>` (с `prefers-reduced-motion` — без анимации), чтобы легаси-алиасы (`load_safety`, `rir_calibration`, `pri_reppat`, `tools_hub`, `readiness_forecast`, `rir_forecast_hub`, `calc_fatigue`) открывали нужный блок.

### 5.6. Студия упражнения и Студия суставов

- Упражнение: две вкладки-раздела — «Упражнение» (`ExerciseLabMerged`) и «Темп» (`TempoTab`); без обзора (2 раздела — лишний клик). Шапка показывает выбранное упражнение/текущий темп, если есть в сигналах.
- Суставы: одна сцена (`JointMasterCard`) + текстовые ссылки в Диагностику/Биомеханику; живая линейка показаний — сустав/боль/фаза из существующих сигналов; при острой фазе — предупреждающая строка текстом (не только цветом).

### 5.7. Студия восстановления: Белок/почки и До/после тренировки

**Секция «Белок и почки»** (`recovery_studio` → `protein_kidney`):
- В шапке студии/раздела — краткая выжимка из `calcProteinKidney` по сохранённому вводу/истории (потолок г/сут, статус переносимости, «нужны анализы» при отсутствии данных) — по тем же правилам честности, что у панели.
- Тело раздела — **`ProteinKidneyPanel` с переработанным presentation-слоем (§5.10, п. 11)** в `PlanCtxStandaloneProvider` (§3.3): вердикт-шапка с крупным потолком, поля по группам («Свои данные», «Кровь», «Моча», «План прибавки»), история таблицей, методика — в раскрытии; все поля/кнопки/история/ICS/«применить потолок» работают как в «Питании». Ввод и история общие с «Питанием» (те же ключи). Никакого дублирования расчёта.

**Секция «До и после тренировки»** (`recovery_studio` → `peri` / `preworkout`/`postworkout`):
```
До и после тренировки
Один расчёт на тренировку: вес 82 кг · цель Сила · тоннаж 12 400 кг · 70 мин · средняя
[Взять из плана тренировок]  [Сбросить]

До тренировки                              После тренировки
60 г углеводов                             48 г углеводов + 32 г белка
за 1–3 часа                                в течение 2 часов после
…подсказка движка…                         …подсказка движка…

Во время: 30 г/ч углеводов · 600 мл/ч — если сессия длинная
```
- **Симметрия:** две колонки на десктопе, две карточки-строки подряд на мобильном (одинаковая структура: крупное число, единица, время, 1–2 строки пояснения). `postworkout`-алиас открывает раздел с визуальным акцентом на пост-колонку (рамка/маркер + `aria-current`).
- **Данные и правда чисел:** только `computePeriWorkoutNutrition` + `resolvePeriBudget` + `readPeriSync`/`readPlannedSession`/`loadSessions`; источник (план/последняя сессия/ручной ввод) подписан словами; при отсутствии данных — честные прочерки и подсказка, не выдуманные граммы. Кнопки синхронизации — те же действия (`writePeriSync`, `writePlannerPrefsPatch`, `requestPeriApply`).
- **Управление сессией:** компактная строка «Настройки сессии» (интенсивность, тоннаж, длительность) через существующие попапы/степперы приложения (APK-safe: никаких нативных `<select>`/`checkbox`); блок «Во время» — одной строкой (без отдельной карточки).
- **Связь с «Питанием»:** старый `PeriWorkoutCard` остаётся на месте без изменений; паритет чисел проверяется тестом «студийная пара = `computePeriWorkoutNutrition`/бюджет»; в подвале — текстовая ссылка-подсказка «Полный расчёт и рацион — в Питании → План питания → Пери-воркаут» (без перехода в чужой экран, если навигация не нужна).

**Миксы и Метаболика:** разделы «Метаболика» (`MetabolicHub`) и «Миксы» (`MixHub`, `initialMode` training/health) монтируются в тех же сценах; собственных оболочек не добавляем.

### 5.8. Доступность и состояния (обязательный минимум)

- Контраст: основной текст на поверхностях — ≥4.5:1 во всех трёх темах; крупный текст/иконки/интерактивные границы — ≥3:1; `--text-dim` не ниже 4.5:1 (не делать текст через `opacity < 0.7`); сигнальный цвет дублируется словом/числом/формой. Проверять фактические пары на скриншотах/в DOM, а не только по токенам.
- Фокус: видимое кольцо 2px с offset 2px на всех интерактивных элементах, контраст к соседним поверхностям ≥3:1; никогда не `outline: none` без замены.
- Клавиатура: вкладки/оглавление — roving focus (←/→/Home/End), Enter/Space активируют; после перехода фокус на панель раздела (`tabIndex=-1`, `role=tabpanel`, `aria-labelledby`).
- Цели ≥44×44px (включая текстовые ссылки-действия); safe-area внизу (`env(safe-area-inset-bottom)`), контент не перекрывается нижней навигацией; 390×844 — `scrollWidth <= innerWidth`.
- Движение: только смысловые переходы 120–180ms (появление панели/подсветка активного); `@media (prefers-reduced-motion: reduce)` отключает transform/scroll-behavior; никаких пульсаций/бесконечных анимаций.
- Заголовки: один `h1` на страницу (название студии), разделы — `h2`, внутри хабов не переопределяем их заголовки.
- APK-маркеры: акценты и состояния через существующие `var(--...)`-токены (без сырых hex-акцентов в JSX), 44px, отсутствие запрещённых нативных контролов; `npm run verify:apk-design` обязателен.

### 5.9. Проверка направления (design critique)

- **Swap test:** если заменить логотип/названия, останется ли узнаваемый «журнал мастера» с линейкой показаний и оглавлением — да, за счёт типографики и композиции, а не украшений.
- **Squint test:** на размытии читаются: название студии → линейка показаний → оглавление/активный раздел → контент; один фокус на экран.
- **Signature test:** «линейка показаний» и «оглавление-список» — то, чего нет у «Студии диагностики» и в остальных хабах.
- **Отказ от шаблона:** нет стекла, неона, градиентов, одинаковых rounded-карточек, пилюль, ALL-CAPS-надзаголовков, декоративных номеров и анимации на каждый hover.
- **Макет-эталон:** `docs/prototypes/training-studios-direction-2026-12-29.html` (дашборд, студия «Нагрузка», «Пульт», «Объём», «Восстановление», «До и после», «Белок и почки»; темы dark/light; 1440×900 и 390×844).

### 5.10. Полный редизайн внутренних экранов 12 калькуляторов

> **Подтверждено пользователем:** редизайним не только оболочку/компоновку, но и внутренние экраны разделов. Диагностика и биомеханика — `frozen`, их внутренние экраны не трогаем.

**Границы редизайна (жёстко):**
- Меняем **слой представления**: JSX-разметку, классы, CSS, порядок блоков, навигацию внутри экрана, заголовки/подписи (с сохранением смысла и, где разумно, тест-видимых строк), иконки (эмодзи → монохромные SVG/текст).
- **Не меняем:** расчётные функции/движки (`src/engines/**`), импорты движков, структуру state/hooks (кроме добавления UI-состояния вроде активной вкладки/раскрытий), `localStorage`-ключи и их форматы, экспортные функции/форматы, внешние props-контракты (можно добавлять опциональные пропсы вроде `embedded?: boolean`, `initialAnchor?`), `data-testid`/`data-*`-хуки, на которые опираются существующие тесты (сохранять или обновлять тест вместе с осознанным изменением).
- Каждый хаб получает опциональный `embedded?: boolean` (или `chrome?: 'full' | 'studio'`): внутри студии он не рисует свой старый крупный hero/дублирующий заголовок (шапку и `h1` даёт студия), а сразу начинает с рабочего заголовка секции (`h2`). Вне студии (PlannerToolsPanel, старые тесты, другие экраны) поведение по умолчанию прежнее — компонент рендерит свой заголовок/шапку, но уже в новой вёрстке.
- Никаких «стеклянных» `backdropFilter`, радиальных свечений, градиентных заливок, цветных подложек-квадратов и `fontSize: 9–10px` как основного текста. Все поверхности — на токенах темы; `border-radius` 8–12px; тени только мягкие у липких/всплывающих слоёв; светлая/тёмная/amoled темы.
- Разметка внутренних экранов — на примитивах `StudioKit` (§3.2, §5.2) и классах `.tstudio-*` (scoped; старые инлайновые стили вычищаются по мере переписывания экрана).

**`StudioKit.tsx` — общий набор примитивов (новый файл):**
`StudioWorkbench` (сетка «оглавление/контент» или «worksheet» внутри сцены), `StageTitle` (`h2` + одна строка назначения), `Worksheet` (левый ярлык 176px + контент; на мобильном в столбик), `MetricRow`/`MetricFigure` (крупные числа `tabular-nums` без карточек, разделители 1px), `LedgerTable` (таблица-журнал: редактируемые числа на месте, sticky header на десктопе, карточки-строки с `data-label` на мобильном), `SegTextTabs` (текстовые вкладки с подчёркиванием, roving focus, `role=tablist`), `Field`/`InlineNumber`/`Stepper` (44px, APK-safe; без нативных `select`/`checkbox`), `InlineSheet` (нижний лист на мобильном/поповер на десктопе для выбора/ввода), `StatusTag` (текст+цвет, не только цвет), `Note`, `EmptyState`, `SkeletonLines` (скелет-линии, не карточки), `BarChart` (простые столбцы с `role="img"` и текстовой суммой), `ZoneBar` (MEV–MAV диапазон + маркер факта), `ActionRow` (текстовые действия/основная кнопка).

**Что делаем с каждым внутренним экраном (12 разделов):**

| # | Раздел (файлы) | Сейчас | Целевой редизайн (структура/паттерны) |
|---|---|---|---|
| 1 | **Пульт** — `UnifiedIntelligenceHub.tsx` | Тёмные glass-карточки, sticky-секции, много инлайн-стилей; шапка-дашборд | Верхний блок «Сегодня»: вердикт крупным серифом (`Тренироваться можно`), строка готовность·ACWR·сон, одна primary-кнопка «Применить к плану». Под ним — внутренняя навигация по 5 секциям (`initialAnchor`, underline-tabs на мобильном / якорный список на десктопе). Каждая секция — `Worksheet`: **Нагрузка** = `MetricRow` (ACWR/монотонность/Strain/острый-хронический) + форма sRPE строкой (`Field` + кнопка) + `BarChart` 14 дней; **Восстановление** = готовность/HRV/сон/DOMS `kv`-строки + meter, ввод HRV/wellness; **Авторегуляция** = PRI/RIR/RPE↔вес строками и применение; **Прогноз** = тренд/что-если; **Рекомендации** = ББ-аудит + применение. Экспорт (CSV/HTML/ICS/отчёт тренеру) — компактный `ActionRow` в конце/в шапке, не россыпь кнопок. Все прежние функции/кнопки/поля сохранить |
| 2 | **Сила** — `StrengthAnalysisHub.tsx`, `OneRmCalcTab`, `VBTCalcTab`, `RelStrengthTab`, `PlNormsCalcTab`, `StrengthAnalyticsCard` | 5 крупных карточек-режимов + свои инлайн-стили в каждом табе | Снапшот (пол/вес/присед/жим/тяга/жим стоя) — редактируемая строка-журнал под шапкой (`InlineNumber`/`Select` 44px, авто-заполнение из дневника/профиля — text-действие). Режимы — `SegTextTabs`: 1RM · VBT · Отн. сила · Нормативы · Аналитика. Внутри каждого: слева/сверху ввод, справа/ниже результат крупным числом (`MetricFigure`), формулы/таблица разбивки — `LedgerTable`, зоны VBT — `ZoneBar`. Экспорт (текст/печать/CSV/JSON/ICS) — `ActionRow`. `he_strength_hub_snapshot_v1` не меняется |
| 3 | **Объём** — `VolumeHub.tsx`, `VolumeOptimizerTab`, `TonnageCalcTab`, `PlateCalcTab` | 3 режима-карточки + вкладки-пилюли, инлайн-таблицы, SVG-плиты | `SegTextTabs` Объём · Тоннаж · Блины; общая линейка показаний (подходы/тоннаж/пик). Строки упражнений — единый `LedgerTable` (упражнение, подходы, повторы, вес, тоннаж, зона; числа редактируются на месте, на мобильном строки-карточки с подписями); переключение режимов переиспользует те же строки и вес (как в прототипе). Под таблицей — `ZoneBar` по мышцам (MEV–MAV + маркер). Тоннаж — метрики (тоннаж/КПШ/УОИ/INOL) и зоны Прилепина строками; Блины — визуал грифа на нейтральной поверхности + подобранные блины/разминка и «вернуть вес в строки». `he_volume_hub_rows_v1`, `?volmode=&weight=` сохранить |
| 4 | **Качество** — `QualityHub.tsx`, `CalcQualityTab.tsx`, `BBFeedbackCard.tsx`, `quality-hub-parts.tsx`, `quality-hub-sections.tsx` | Огромная страница с множеством блоков, градиентные карточки, разные системы отступов | Masthead оценки: крупно `score/100` + грейд + PRO-дельта; ниже — до 3 приоритетных замечаний (что исправить первым). Структура — главы-раскрытия/секции с якорной навигацией: «Оценка и мышцы» (score-карточка + `ZoneBar`/per-muscle), «PED и лаборатория», «PRO» (паттерны/углы/растяжка/техника/цель), «Тоннаж/КПШ/UOI» (графики в спокойных рамках), «Обратная связь» (`BBFeedbackCard` как worksheet). Кнопки авто-исправления/экспорта — единый `ActionRow`; перегруз/недогруз — `StatusTag`+текст. Движок/пороги качества не менять |
| 5 | **Периодизация** — `PeriodizationHub.tsx`, `PeriodizationDesignerTab`, `TaperPlannerTab`, `CompetitionPlansView` | 8 режимов в горизонтальной ленте-кнопках, стеклянные карточки | 8 режимов — `SegTextTabs` с горизонтальным скроллом (Дизайнер, Прогрессия, Трекер, Микроциклы, Делод, Тейпер/Пик, Сплиты, История); «Дизайнер» — главный экран: таймлайн/блоки на поверхности `surface-1`, легенда/прогресс строками, undo/redo — текстовая `ActionRow`; Тейпер — под-вкладки «Блоки/Калькулятор» в стиле `SegTextTabs`; История — `LedgerTable` сохранённых циклов. `he_period_hub_mode_v1`, undo/redo и все расчёты сохранить |
| 6 | **Упражнение** — `ExerciseLabMerged.tsx`, `ExerciseLabShared/Prescription/Technique/ProSubstitute/Compare/Catalog/Picker` | 4 шага-пилюли, каталог-drawer, разнородные карточки и эмодзи | Шаги — реальная последовательность, поэтому допустим нумерованный степпер «1 Подбор · 2 Техника · 3 PRO+Замена · 4 Сравнение» (desktop — строка, mobile — компактная лента). Шапка выбранного упражнения: название серифом, инвентарь/мышцы/бейджи (SFR, lengthened, unilateral) строками `StatusTag`. Каталог — `InlineSheet` (нижний лист на mobile, панель на desktop) с поиском/фильтрами и списком-таблицей; шаги — `Worksheet`+`MetricRow`+`LedgerTable`; сравнение — двухколоночный diff-журнал. Вся логика `readLabAthleteCtx`/plan audit/prescription/substitute/compare и `he_exercise_lab_v1` сохраняется |
| 7 | **Темп** — `TempoTab.tsx` | Большая форма с карточками и пресетами, инлайн-стили | Композер темпа: 4 фазы (`эксцентрика · пауза внизу · концентрика · пауза вверху`) — крупная строка чисел-степперов (`Field`/`Stepper`, 44px) + итог TUT крупно; пресеты — список-таблица (код темпа, название, цель) с активной строкой; паттерны повторов — строки с honest-превью; транспорт метронома (play/stop, BPM) — `ActionRow`; «Применить к плану» — primary. `he_tempo_hub_v1` и режимы применения сохранить |
| 8 | **Суставы** — `JointMasterCard.tsx`, `JointJsiCalculatorCard`, `JointPainTrendCard` | 9 блоков в одном скролле, эмодзи-заголовки, красные карточки | Выбор сустава — текстовая строка-табы по 8 суставам с фазой/болью; JSI — нейтральная теплокарта-таблица (цвет+число+подпись), не неон. 9 блоков — якорный список/раскрытия (`SegTextTabs` + `Worksheet`): анатомия риска, текущая нагрузка, геометрия, прехаб, недельный план, FMS/мобильность, рекомендации/замены, техника и безопасность, видео-гид. Тренд боли — `BarChart`/линия в спокойной рамке; предупреждения — `StatusTag`+текст. `he_joint_master_snap_v1`, `he_joint_pain_log_v1`, `applyToPlanner` сохранить |
| 9 | **Метаболика** — `Shared/MetabolicHub.tsx`, `metabolic-hub.parts.tsx`, `metabolic-palette` | 16 режимов в 4 группах; огромный инлайн-монолит с `ModernHero` и карточками | Сохранить существующие `MODE_GROUPS` (Энергия, Тело и вода, Питание, Здоровье) как двухуровневую навигацию: группа — `SegTextTabs`, режимы группы — список-строки; экран режима = `StageTitle` + `MetricRow` вердикта + `Worksheet` ввода + графики/таблицы. Заменить `ModernHero`/градиенты на `StudioKit`; общие части (MhSection/MhGrid/MhNum/MhToggle) перекрасить на токены студии или адаптировать обёртками в `StudioKit`. **Работу вести подволнами** (оболочка+группы → Энергия → Тело/вода → Питание → Здоровье), чтобы не ломать 16 режимов сразу; все ключи/расчёты/экспорты не меняются |
| 10 | **Миксы** — `MixHub.tsx`, `TrainingMixTab.tsx`, `MixPresetsCard.tsx` | 2 режима-карточки, glass, длинные inline-блоки | `SegTextTabs` Тренировочные · Пресеты здоровья. Тренировочные: выбор цели (Памп/Выносливость/Сила/Фокус) текстовыми табами, результат — журнал «До / Во время / После» (`Worksheet`/`LedgerTable`) со стеком, дозами и предупреждением по суммарному кофеину (текст+тег). Пресеты здоровья — компактный список 7 стеков с раскрытием состава; экспорт HTML/CSV — `ActionRow`. `he_mix_presets_v1`, diary mixes сохранить |
| 11 | **Белок и почки** — `ProteinKidneyPanel.tsx` | 2612 строк, `ModernHero`, градиенты, тёмная метаболическая палитра, много карточек | Верх: вердикт-шапка (`потолок г/кг · г/сут`, статус, запас, primary «Применить потолок к плану»). Ниже — `Worksheet`-группы: «Свои данные» (вес/рост/возраст/белок/вода/тренировки/добавки), «Кровь» (мочевина/креатинин/СКФ/цистатин), «Моча» (ОАМ, белок, UACR, удельный вес/pH), «Вода и осмолярная нагрузка», «План прибавки и что-если», «История замеров» (`LedgerTable`), «Методика и доказательность» (раскрытие). Все state/hooks/движок/`applyCap`/lab-pull/ICS/история сохраняются; меняется только presentation. Новый вид получает и вкладка «Питание → Белок/почки» |
| 12 | **До и после тренировки** — `StudioPeriMealSection.tsx` (новый; `PeriWorkoutCard.tsx` в «Питании» остаётся) | В «Питании» — длинная карточка с pre/intra/post | По макету §5.7: строка сессии/синка; две симметричные карточки «До тренировки» / «После тренировки» (крупное число серифом, единица, время, 1–2 строки пояснения, доп. ориентир); строка «Во время»; строка настроек сессии (интенсивность/тоннаж/длительность) и `ActionRow`; при `postworkout` — акцент на пост-карточке. Движок `computePeriWorkoutNutrition` + `resolvePeriBudget`, ключи `he_peri_sync`/`he_day_plan.peri` — без изменений |

**Порядок редизайна и тесты:**
- Для каждого экрана: (1) вынести/оставить логику, заменить оболочку на `StageTitle`/`Worksheet`/`StudioKit`; (2) убрать старые стили/glass/градиенты/эмодзи-заголовки; (3) обновить точечные UI-тесты (селекторы/тексты, если изменились) — движковые тесты и тесты расчётов не трогать; (4) визуальный QA 390×844 и 1440×900 в 3 темах + консоль.
- Тест-видимые подписи и `aria-label` сохраняем там, где это не противоречит новому дизайну; для намеренно изменённых подписей тесты обновляются в том же коммите.
- Внутри новых экранов запрещены: `backdropFilter`, радиальные/линейные градиентные фоны, `boxShadow` с blur >16px, `fontSize < 12px` у основного текста, эмодзи в заголовках/кнопках (смысловые иконки — SVG), нативные `<select>`/`checkbox`, `window.confirm`.
- Диагностика и биомеханика не затрагиваются (frozen), их тесты (`diagnostic-studio-*`, `biomechanics-*`, `video-lab-hub.test.tsx`) должны остаться зелёными без изменений.

---

## 6. Функциональный мастер-план: топовый функционал студий (ревизия 4)

> **Источник идей:** `docs/TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md` (openGym 28k★, openNutrition, workout-cool, wger, MyFit, Liftosaur, GymCoach, IronM, strong-statistics, OpenNutriTracker, free-exercise-db, ExerciseDB, SymmetricStrength, Hevy, MacroFactor). Лицензия не ограничивает (решение пользователя); реализуем в стиле проекта, источники фиксируем в `docs/PROVENANCE-TRAINING-STUDIOS.md`.
> **Принцип:** сначала вывести в студии то, что уже есть в движках (сейчас много «спящего» функционала), затем добавить новые фичи. Не дублировать формулы. Приоритеты: **P0** — без этого студия не «топовая»; **P1** — сильное усиление; **P2** — опциональные/платформенные. Медицинские пороги — только с источником; движки `src/engines/**` развиваем аддитивно (новые модули/функции, существующие контракты и ключи сохраняем).

### 6.1. Инвентаризация «спящих» движков (вывести в первую очередь)

| Движок/компонент | Что уже умеет | Куда выводим |
|---|---|---|
| `gym-profile.engine.ts` + `GymProfileSheet.tsx` | мульти-зал (грифы/плиты/гантели/шаг тренажёра), расчёт блинов, округление | `PlateCalcTab`, `VolumeHub`, `ExerciseLab*`, `PeriodizationHub`, `StrengthAnalysisHub` |
| `body-composition.engine.ts` | вес, замеры, Navy %жира, тренды 7/30д, FFMI, проекция веса | «Восстановление»: недельный чек-ин, замеры/фото, графики |
| `openpowerlifting-import.engine.ts`, `StrengthAnalyticsCard`, `StrengthLevelCard`, `StandardForecastCard` | импорт OPL, процентили/уровни, соотношения, прогноз нормативов | «Сила»: OpenPowerlifting-перцентиль, уровни, прогноз вех |
| `diary-autoreg.engine.ts`, `readiness`/`autoregulation(-pro)`, `calculatePRI`, `predictive.engine.ts` | авто-регуляция по дневнику/RPE/RIR, готовность, PRI, прогноз | «Пульт»: чек-ин до тренировки, возврат после перерыва, один сигнал |
| `complete-program-library.engine.ts`, `periodization-designer.engine.ts`, `progression-rules.engine.ts`, `program-progression.engine.ts`, `pro/taper.engine.ts` | 10 полных программ, шаблоны, прогрессия, тейпер | «Периодизация»: библиотека, правила, ротации, трекер |
| `volume-canonical.engine.ts`, `volume-sra.engine.ts`, `volume-landmarks.engine.ts`, `body-map.engine.ts`, `BodyMuscleMap.tsx` | дробный объём (indirect), SRA-восстановление, карта мышц | «Объём»: дробный объём, карта 3 режима, цели недели |
| `exercise-selector`, `exercise-substitution`, `exercise-pattern`, `lab-exercise-*` | подбор, замены, паттерны, биомеханика/техника | «Упражнение»: страница упражнения, замены 2.0, прескрипция |
| `pain-insights.engine.ts`, `mobility-assessment.engine.ts`, `mobility-protocol.engine.ts`, `ortho-screen.engine.ts` | корреляции боли, FMS/мобильность, протоколы | «Суставы»: дневник, протоколы, ретесты, отчёт |
| `metabolic-hub.engine.ts` (Adaptive v3 28д EMA, adherence, AT, EA, MetS, TyG…), `hydration.engine.ts`, `protein-timing.engine.ts`, `nutrient-gap-filler.engine.ts`, `nutrition-quality.engine.ts` | адаптивный TDEE, белок по приёмам, нутриентные гэпы, гидратация | «Восстановление»: недельный чек-ин, микронутриенты, белок/почки |
| `protein-kidney-tolerance.engine.ts` (CKD-EPI 2021, цистатин C, KDIGO 2024, RSL, переносимость) | полный расчёт + история + doctor summary | «Белок и почки»: KDIGO-сетка, тренды, what-if |
| `nutrition-periworkout.engine.ts`, `planner-peri-budget`, `mix-safety-gates`, `mix-evidence-doses`, `training-mix-scoring`, `planner-supplement-timing.engine.ts` | peri pre/intra/post, миксы, скоринг, safety/дозы, тайминг добавок | «До/после», «Миксы»: пара, подсказки еды, таймлайн добавок |
| `cardio-import.engine.ts`, `diary-csv-presets.ts`, `diary-backup-v2.ts` | импорт FIT/TCX/GPX, CSV-пресеты, бэкап | Сквозной импорт/экспорт (§6.6) |

### 6.2. Студия «Нагрузка» (одна студия, 5 разделов)

#### Пульт (L-P)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| L-P1 | **Чек-ин перед тренировкой → авто-регуляция** | P0 | Карточка «Сегодня»: один главный сигнал + 3 действия; `CheckInSheet` (сон, самочувствие, DOMS, стресс, боль) → рекомендация объёма/RIR/веса через `autoregulation`/`readiness`/PRI + строка «почему»; «Применить/Отклонить»; deep-link в runtime/план | GymCoach readiness check-in, IronM daily check, openGym RIR/RPE + explain | Детерминированные тесты на фикстурах; нет данных → честный запрос; изменения только после подтверждения |
| L-P2 | **Возврат после перерыва** | P1 | Детект простоя по истории → меньше подходов, выше целевой RIR, консервативный стартовый вес; объяснение; не срабатывает на новое упражнение; хранится в снапшоте | GymCoach return-to-training | Юнит-тесты: layoff ≥ N дней, новое упражнение, нет истории |
| L-P3 | **Недельный разбор «нагрузка ↔ вес ↔ сила»** | P0 | Недельная карточка: ACWR/готовность, тренд веса, средние ккал/белок из дневника, Δ e1RM топ-3 упражнений; флаги («сила падает на дефиците» → ссылка на чек-ин «Восстановления»); локальный детерминированный расчёт | openNutrition+openGym «strength on this diet» | Тест на симуляции 4 недель; при отсутствии данных — прочерки; ссылка в соседнюю студию |
| L-P4 | **Импорт носимых/Health** | P1 | Health Connect/Apple Health (сон, пульс, HRV, вес), FIT/TCX/GPX; аудит существующих `cardio-import`/`wearable sync`; маппинг в готовность/HRV; честные пропуски | openGym/Health Connect, GymCoach FIT/TCX/GPX, IronM | Импорт идемпотентен, дубли не плодятся; permission-отказ не ломает экран |
| L-P5 | **Календарь нагрузки и heatmap** | P1 | Годовая теплокарта активности/нагрузки, тренды 7/28/84 дня, полосы ACWR, календарь сессий | openGym activity heatmap + наши load-движки | Визуальный QA 390/1440; доступность (роль img, текстовая сумма) |
| L-P6 | **Прозрачность формул (`ExplainSheet`)** | P0 | У каждой цифры (ACWR, готовность, e1RM, DOTS, MEV…) — лист «как посчитано»: формула с подставленными значениями, источник/уровень доказательности, ограничения | openNutrition formula screen | Компонент общий для всех студий; тесты на ключевые формулы; без выдуманных источников |
| L-P7 | **AI-коуч (опционально) + MCP** | P2 | BYOK/локальная модель, недельный разбор и предложения изменений плана с явным подтверждением; MCP-сервер (чтение/лог) — опционально, off by default; без ключа — детерминированный отчёт | openGym AI Coach/MCP, GymCoach, GL-APP, hevy-mcp | Приложение работает без сети/ключа; AI-ответы не меняют данные без approve; журнал действий |

#### Сила (L-S)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| L-S1 | **Strength Score + Symmetry Score + Weak Points** | P0 | Общий балл по до 14 лифтам (не только SBD/OHP), классификация, симметрия 0–100, weak-point двигатель с корректирующими упражнениями и недельной поправкой; прозрачная методика и дисклеймер «orientation, не диагноз»; радар/полоса по паттернам | SymmetricStrength (Strength Score/Symmetry/Weak Points, классификация) | Юнит-тесты формулы/нормировки (по документированной методике); пустой ввод → «нет данных»; визуал 390/1440 |
| L-S2 | **История e1RM по упражнению, PR-лента, вехи** | P0 | График e1RM/объёма по каждому упражнению из дневника; PR-детект; прогноз достижения цели (из `StandardForecastCard`); % от массы тела; суммарный поднятый вес за всё время | openGym e1RM curve/PRs, GymCoach, strong-statistics, SymmetricStrength milestones | PR не срабатывает на пустых/битых сетах; график доступен текстом |
| L-S3 | **OpenPowerlifting-перцентиль и DOTS-история** | P1 | Вывести в «Силу» существующий импорт OPL и процентили (с датой/источником данных), сравнение с нормативами/уровнями; кэш, без обязательной сети | openPowerlifting-import + `getStrengthPercentile` | Нет сети → последние сохранённые данные/«нет данных»; тест парсинга CSV |
| L-S4 | **1RM из любого подхода + RPE/RIR, VBT-зоны** | P0/P1 | e1RM из любого сета с RIR/RPE (консенсус формул + таблица RPE), зоны VBT и падение скорости; связь с попытками/нормативами; вывод в основной снапшот | существующие `estimate1rm`/`rpe-table`/`vbt` + SymmetricStrength/openGym | Сверка с таблицами; тесты границ; UI-объяснение |
| L-S5 | **Шарируемый scorecard** | P1 | PNG/PDF/текст/JSON-карточка силы и симметрии для тренера/чата; ссылка/файл; без сервера | SymmetricStrength scorecard, openGym share | Экспорт через APK-share/web download; offline |
| L-S6 | **Structural balance ratios в UI** | P1 | Вывести существующий `analyzeRatios` (соотношения жим/тяга, квадрицепс/бицепс бедра и т.д.) с пояснениями и приоритетом слабого звена | openGym (Poliquin/Thibaudeau/ATG), SymmetricStrength | Источник методики указан; нет ложных «норм» без источника |

#### Объём (L-V)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| L-V1 | **Журнал объёма (Ledger) v2** | P0 | Редизайн по §5.10 п.3: `LedgerTable`, inline-редактирование, Undo, live-итоги, мобильные строки-карточки | GymCoach inline sets, openGym «quiet screen» | Правка веса обновляет тоннаж/итоги; сохраняется `he_volume_hub_rows_v1`; 390/1440 |
| L-V2 | **Дробный объём (primary/secondary) и direct/indirect** | P0 | Переключатели учёта: полный/эффективный объём; primary 1.0, secondary 0.5 (норма канона); разбивка direct/indirect по мышце; итог против MEV/MAV/MRV | RP/openGym fractional volume; `volume-canonical` | Тесты расчёта; переключатель не ломает старые строки |
| L-V3 | **Карта тела: объём / восстановление / без нагрузки** | P0 | Три режима `BodyMuscleMap`: куда ушёл объём, что ещё восстанавливается (SRA), что не тренируется; тап по мышце → детали/упражнения; мобильный компакт | openGym muscle map 3 modes + наш `body-map.engine`/`volume-sra` | Состояния при отсутствии данных; SVG доступен (aria-label/таблица) |
| L-V4 | **Умная прогрессия и цели на неделю** | P0 | Правила: linear, Greyskull LP, double (диапазон повторов), triple (повторы→сеты→вес), add time; цель на след. неделю по упражнению с объяснением; stall → deload-триггер; применить к строкам/плану | openGym progression rules, MyFit RP-style, Liftosaur | Юнит-тесты правил; пропущенные повторы не добавляют вес; понятное «почему» |
| L-V5 | **Мульти-зал: плиты/грифы/гантели/стек, weight picker, warm-up ramp** | P0 | Подключить `gym-profile` везде: активный зал, InventorySheet, расчёт блинов с округлением, превью грифа по сторонам, выбор достижимого веса, ramp разминки (проценты/абсолют), «тренажёр занят» → backup-упражнение | openGym/gymcoach/Liftosaur | Тесты округления (кг/фунты, разные наборы); переключение зала; APK-safe контролы |
| L-V6 | **Тоннаж-аналитика v2** | P1 | KPSH/УОИ/INOL/Prilepin-зоны, суммарный тоннаж за всё время, тренды недель/месяцев, распределение по упражнениям; сохранить текущие калькуляторы | openGym lifetime total, strong-statistics volume trends | Сверка с `TonnageCalcTab`; графики доступны текстом |
| L-V7 | **SFR-замены и resistance profile** | P1 | Оформить существующие SFR-замены как «рекомендации с Δ» и объяснением; stretch/lengthened/peak; связь с Exercise Lab | RP/SFR, наш `volume-optimizer-pro` | Тесты существующих функций; визуальный QA |
| L-V8 | **Импорт тренировок (Strong/Hevy/FitNotes/Liftosaur/CSV)** | P1 | Мастер импорта с дедупликацией и предпросмотром, undo; нормализация упражнений по алиасам; в дневник/объём | openGym/openNutrition/strong-statistics | Повторный импорт не дублирует; тесты на фикстурах CSV |

#### Качество (L-Q)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| L-Q1 | **Аудит программы v2** | P0 | Проверка: покрытие паттернов (squat/hinge/push/pull/carry/core/unilateral), баланс push/pull, объём против MEV/MAV/MRV, частота, SFR, оборудование зала, время сессии, ограничения травм; список приоритетов с «почему» | openGym/openNutrition формульная прозрачность, GymCoach | Тест на эталонных программах (PPL/Upper-Lower); пустой профиль оборудования не даёт ложных ошибок |
| L-Q2 | **Авто-исправление с diff-превью и Undo** | P0 | Очередь исправлений (замена/добавить/снять подходы/поменять день/упражнение) → предпросмотр «было → станет» (скор, мышцы, объём) → применить в планировщик → Undo | наши quality/auto-fix + openGym | Обратимость; тест применения/отмены; никаких скрытых изменений |
| L-Q3 | **Сравнение двух программ** | P1 | Side-by-side: скор, объём по мышцам, паттерны, оборудование, частота; выбрать A/B | workout-cool/openGym | Тест сравнения; пустые состояния |
| L-Q4 | **Шаринг/экспорт плана и аудита** | P1 | PDF/JSON/текстовая ссылка; печать; импорт чужого JSON | Liftosaur shareable programs, openGym PDF/share | Экспорт/импорт round-trip |

#### Периодизация (L-Pd)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| L-Pd1 | **Визуальный конструктор правил + playground** | P0/P1 | Простой режим (условия по повторам/RIR/RPE → действие с весом/сетами/повторами/делодом) и продвинутый (декларативный DSL без `eval`, безопасный парсер); живой предпросмотр на 4–12 неделях, песочница, объяснение правил | Liftosaur Liftoscript (идея), openGym progression, MyFit | Парсер/интерпретатор детерминирован, покрыт тестами; нет исполнения произвольного кода; импорт/экспорт JSON |
| L-Pd2 | **Библиотека программ v2** | P0 | Вывести существующие 10 программ `complete-program-library` + добавить GZCLP, nSuns, PPL, Upper/Lower, Full Body, 5×5, 5/3/1 BBB (часть уже есть), RP-шаблоны; редактировать и применять; фильтр по цели/уровню/дням | Liftosaur/openGym starter plans | Каждая программа валидируется и применяется; тест «clone → edit → apply» |
| L-Pd3 | **Ротации и гибкое расписание** | P1 | Режим «дни недели» или «ротация A/B/C» (следующая невыполненная), перенос сессии на другой день, запланированные делоды, время старта | openGym routines/rotation/move day | Тест ротации при пропусках; перенос не теряет историю |
| L-Pd4 | **Трекер факт vs план + compliance** | P1 | Выполнение по неделям, пропуски/перевыполнение, adherence; авто-предложение делода при срывах с объяснением | GymCoach/openGym/MyFit | Тесты на фикстурах; не наказывает за отсутствие данных |
| L-Pd5 | **Шаринг/экспорт программ** | P1 | JSON/файл/текст/PDF; импорт; ссылка-описание (без сервера); версионирование | Liftosaur share, openGym share/PDF | Round-trip тест; offline |
| L-Pd6 | **Соревнование/тейпер/попытки** | P1 | Интеграция существующих taper/peaking + countdown до старта, план попыток, шаг 2.5 кг, чек-лист дня | openGym meet/targets, SymmetricStrength compete | Тесты попыток/тайпера; связь с календарём |

### 6.3. Студия «Упражнение» (Упражнение + Темп)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| E-01 | **Каталог упражнений v2** | P0 | Импорт метаданных `free-exercise-db` (JSON, Unlicense) + опционально ExerciseDB (11k): `force`, `level`, `mechanic`, `equipment`, `primary/secondaryMuscles`, `instructions`; объединить с нашими ~600 без дублей; фильтры (мышца, оборудование, паттерн, уровень, безопасность, SFR/lengthened, унилатеральные); компактный JSON в оффлайн-пакете, тяжёлые медиа — опциональный пакет | free-exercise-db, ExerciseDB, workout-cool, openGym 5600 (идея объёма), wger wiki | Скрипт импорта/сборки, тесты схемы/уникальности id, размер бандла в бюджете |
| E-02 | **Страница упражнения** | P0 | Экран-досье: медиа/техника, ключевые подсказки, частые ошибки, безопасность, мышцы (primary/secondary), оборудование, паттерн, SFR/lengthened, альтернативы, «последний раз / лучший e1RM / PR / история / график», «используется в планах», сравнить; ссылка на 3D/видео-биомеханику (frozen, без правок) | openGym exercise detail, GymCoach, workout-cool, wger | Рендер с данными и без; клавиатура/ARIA; lazy media |
| E-03 | **Свои упражнения и медиа** | P1 | Создать/редактировать: название, мышцы, оборудование, паттерн, механика, фото/GIF/короткое видео; на устройстве; снимать GPS/EXIF у фото; бэкап/экспорт | openGym custom exercises | CRUD + персист; экспорт/импорт; приватность медиа |
| E-04 | **Прескрипция и weight picker под зал** | P0 | Цель/уровень/репы/RIR/отдых/темп → набор подходов; вес из истории по double progression с «почему»; выбор веса только из инвентаря активного зала (`gym-profile`), превью грифа, warm-up ramp, применить в план; поддержка bodyweight (добавленный вес) и per-side | GymCoach weight picker/double progression/warm-up, openGym progression, MyFit | Детерминированные тесты веса/округления; пустая история → без выдуманных кг |
| E-05 | **Умные замены 2.0** | P0 | По мышце/паттерну/оборудованию/ограничениям/травмам; «похожая активация» (Liftosaur); Δ SFR/lengthened/риск суставов; «тренажёр занят» → backup с сохранением слотов/повторов; применить в план | Liftosaur substitution, openGym backup exercise, наши `exercise-substitution` | Тесты: не предлагать запрещённые; сохранять sets/reps; пустой пул → честное сообщение |
| E-06 | **Сравнение упражнений v2** | P1 | Двухколоночный diff + профиль (SFR, растяжение, риск, оборудование, унилатеральность, утомление); «что выбрать под мою цель» | openGym/наш `ExerciseLabCompare` | Таблица доступна текстом; 390/1440 |
| E-07 | **Темп 2.0** | P0/P1 | Композер 4 фаз; пресеты по целям; TUT; паттерны; **фазовые аудио-подсказки** (разные тона), вибро, визуальный бит; BPM/метроном; дефолтный темп упражнения; история; «применить к плану»; расширить существующий pacer (AudioContext/vibrate уже есть) | наш `TempoTab` pacer + Liftosaur/wger tempo patterns, openGym quiet UI | Тесты фаз/тайминга (fake timers); звук off by default; reduced-motion |
| E-08 | **История и рекорды по упражнению** | P0 | График e1RM/объёма/rep-range PR, последние сессии, «последний раз N дней назад», лучший подход; связь с «Силой» | strong-statistics, GymCoach last done | Данные из дневника; пусто → «нет данных» |
| E-09 | **Офлайн-пакеты и asset-sync** | P0 | Скрипт сборки каталога/медиа; компактный JSON; опциональные пакеты изображений/видео; проверка размера/целостности; `verify` | free-exercise-db (schema), ExerciseDB (media) | Сборка детерминирована; бюджет APK/PWA не превышен; нет битых путей |

### 6.4. Студия «Суставы» (1 раздел)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| J-01 | **Дневник симптомов и чек-ин** | P0 | Боль 0–10, отёк, скованность, ROM L/R, утренняя боль, заметка; быстрый чек-ин; график тренда; миграция `he_joint_pain_log_v1`; красные флаги → текст «остановиться/к врачу» | наш `JointPainTrendCard` + openGym/IronM check-in | Тесты миграции/валидации; нет данных → нет вердикта; доступность |
| J-02 | **Протоколы прехаба/реабилитации** | P0 | Библиотека протоколов (mobility/prehab/rehab) из существующих движков + упражнения из каталога с медиа; sets/reps/tempo/частота; прогрессия/регрессия; добавить в недельный план; отметка выполнения и напоминания | `mobility-protocol`, openGym/wger exercise media | Применение в план; журнал выполнения; тесты |
| J-03 | **Батарея тестов и ретесты** | P1 | FMS/OHS/YBT/ROM-тесты с L/R, история, Δ «до/после», связь с прехабом; подсказка, что перепроверить | наш JointMasterCard/FMS + openGym mobility | Тесты ввода/истории; сравнение одинаковых метрик |
| J-04 | **Pain-contingent авторегуляция и замены** | P0 | При росте боли/острой фазе — предложить регрессию/замену/делод/смену фазы (с «почему»), очередь применения в план; joint-friendly замены с учётом оборудования зала | pain-insights + applyToPlanner + openGym equipment | Тесты порогов из существующих движков; применение/Undo; красные флаги не подавляются |
| J-05 | **JSI/нагрузка и корреляции** | P1 | Теплокарта суставов, недельное распределение нагрузки, корреляции с болью/сном/нагрузкой (pain-insights), предупреждение о перегрузе текстом | существующие JSI/ortho/pain-insights | Тесты на фикстурах; без диагнозов |
| J-06 | **Отчёт врачу/тренеру** | P1 | PDF/JSON/печать: тренд симптомов, ROM/тесты, текущие ограничения/замены, динамика; шаринг; дисклеймер | openNutrition/GymCoach reporting | Экспорт offline; нет данных → явно указано |
| J-07 | **Видео-гид** | P1 | Ссылка/встраивание существующего видео-гида биомеханики (frozen, без правок) и прехаб-медиа | наш VideoHubLinkCard | Ссылка работает; frozen-файлы не изменены |
| J-08 | **Безопасность и доказательность** | P0 | Дисклеймер «не диагноз», красные флаги, чипы источников у советов/порогов; без выдуманных норм | наш safety-слой, `biomechanics-safety-medical` | Тесты текстов/дисклеймеров; новые пороги — только с источником |

### 6.5. Студия «Восстановление» (Метаболика, Белок и почки, До/после, Миксы)

| ID | Фича | Приоритет | Что делаем | Источник/идея | Приёмка |
|---|---|---|---|---|---|
| R-01 | **Недельный чек-ин и адаптивные цели** | P0 | Вывести Adaptive TDEE v3 (`calcAdaptiveTDEEv3`, adherence/confidence) в сценарий: тренд веса + средние ккал → энергобаланс; предложение новой цели (движение к цели наполовину за неделю, пауза/удержание на цели, soft landing), темп в % массы/нед, ETA; «применить/оставить» + «почему изменилось»; цели по дням тренировок и фиксированные дни недели; день с 00:00–06:00 | openNutrition weekly check-in (energy balance 7700 kcal/kg, halfway, soft landing, training-day targets, day start), MacroFactor benchmark | Симуляционные тесты (как у openNutrition); изменения только после подтверждения; пропуски/недостача данных → без ложных выводов |
| R-02 | **Паттерны и инсайты 8 недель** | P1 | Простыми фразами: перебор по выходным, завтрак без белка, плато веса, падение приверженности, основные источники калорий; ссылки на исправление | openNutrition patterns | Тесты на синтетике; без морализаторства |
| R-03 | **Замеры и фото прогресса** | P0/P1 | Вывести `body-composition.engine`: вес/тренд, талия/бёдра/грудь/шея/рука/бедро, waist-to-height, Navy %жира, FFMI, ETA цели; таймлайн фото (до/после), приватно на устройстве | openGym body/progress photos, wger gallery, openNutrition measurements | Тесты формул (уже есть) + UI; фото не уходят в сеть по умолчанию |
| R-04 | **Микронутриенты и «где добрать»** | P0/P1 | Отчёт по витаминам/минералам (еда+добавки) против норм по полу/возрасту; «нет данных» вместо ложного дефицита; источники по нутриенту; обычные продукты, чем закрыть (из `nutrient-gap-filler`); цели по указанию врача | openNutrition micronutrients, OpenNutriTracker | Тесты «нет данных»; сверка с существующим `nutrient-gap-filler` |
| R-05 | **Белок и почки v2** | P0 | KDIGO-сетка GFR×альбуминурия; тренды eGFR/UACR/мочевины/воды/RSL по истории; What-If (белок, вода, вес, тренировки); сравнение снапшотов; план белка по приёмам (связь `protein-timing` + дневник, точки «0.4 г/кг на приём»); напоминания/ICS/врачебная сводка (уже есть) + PDF; движок не переписываем | существующий движок (CKD-EPI 2021/KDIGO 2024) + openNutrition protein meals | Не менять расчёты; тесты визуализаций/what-if; дисклеймер сохранён |
| R-06 | **До/после v2: подсказки еды, электролиты, добавки** | P0/P1 | Пара «До/После» + «Во время»; синк с планом; подсказки блюд из FOOD_DB под цели (скор на порцию, «записать в дневник»); sweat-rate/жидкость/натрий; кофеин (тайминг/кап), тайминг добавок из `planner-supplement-timing`; GI-заметки; расчёт из одного движка | openNutrition/IronM meal suggestions, GymCoach/наш peri engine | Паритет с `computePeriWorkoutNutrition`; тесты; запись в дневник только по кнопке |
| R-07 | **Миксы 2.0** | P0/P1 | Таймлайн добавок (утро/до/во время/после/вечер/сон), суммарный кофеин и полураспад/предупреждение, дозы от веса, interactions/safety gates, источник дозы/эмпирика, «мой стек», экспорт/напоминания | openNutrition supplements first-class + наши mix-движки | Тесты safety-gates; предупреждения текстом; экспорт |
| R-08 | **Метаболика: what-if и прозрачность** | P1 | Для 16 режимов — `ExplainSheet` с формулами и значениями, сохранение/сравнение сценариев, экспорт; связать с дневником/профилем | openNutrition formula transparency | Тесты экспорта; UI 390/1440 |
| R-09 | **«Сила на диете»** | P1 | В недельном чек-ине — Δ e1RM топ-3 упражнений рядом с энергобалансом; если сила падает — предложить замедлить темп/паузу (ссылка на R-01), не есть обратно калории тренировок | openNutrition+openGym link | Тесты на симуляции; связь со студией «Нагрузка» |
| R-10 | **Быстрый ввод питания** | P1 | Аудит существующего дневника/OCR: добавить «Eat again», «Repeat yesterday», мультивыбор, текстовый разбор «2 яйца, банан…», «обычно с…», штрихкод+OFF+Nutri-Score/NOVA, если чего-то нет; из студии — ссылки/шиты | openNutrition/openNutriTracker/IronM | Тесты парсера/дублей; офлайн-поведение |
| R-11 | **Цели по дням тренировок** | P1 | На основе плана тренировок: больше углеводов в тренировочные дни, меньше в отдых, недельная сумма та же; калории сессии показываются, но не «съедаются» обратно | openNutrition training-day targets | Тесты распределения; отсутствие плана → базовая цель |

### 6.6. Сквозные платформенные фичи (X)

| ID | Фича | Приоритет | Что делаем | Источник |
|---|---|---|---|---|
| X-01 | `ExplainSheet` — прозрачность формул во всех студиях | P0 | единый компонент/движок объяснений (формула + значения + источник + ограничения) | openNutrition |
| X-02 | Импорт/экспорт v2 | P0/P1 | Strong/Hevy/FitNotes/Liftosaur/wger/CSV/JSON ↔ дневник/объём; Apple Health/Health Connect, FIT/TCX/GPX; дедупликация, undo, бэкап; CSV-экспорт | openGym/openNutrition/GymCoach/strong-statistics |
| X-03 | AI-коуч (опционально, BYOK/локально) | P2 | недельный разбор, предложения изменений только с approve; без ключа — детерминированные отчёты | openGym/GymCoach/GL-APP/IronM |
| X-04 | MCP-сервер (опционально, local) | P2 | чтение метрик/логирование тренировок внешними ассистентами; off by default; журнал | openGym MCP, GymCoach, hevy-mcp |
| X-05 | Natural-language ввод | P1/P2 | подходы `100x8@9`, еда текстом; парсер локальный, без обязательной сети | GymCoach, openNutrition, IronM |
| X-06 | Модули вкл/выкл | P2 | скрывать целые блоки (AI, фото, нутриенты…) без удаления данных | openGym modules |
| X-07 | Шаринг/отчёты | P1 | scorecard, PDF-отчёт врачу/тренеру, план, инсайты; share-карточки; offline export | openGym/SymmetricStrength/openNutrition |
| X-08 | Напоминания и тихие часы | P1/P2 | чек-ин недели, пересдача анализов, тренировка/отдых, тихие часы; аудит существующих | openNutrition/wger |
| X-09 | Мульти-зал и инвентарь во всех студиях | P0 | один профиль зала для плит, weight picker, прескрипции, замен, качества, суставов | openGym/GymCoach |
| X-10 | Provenance/доказательность | P0 | `docs/PROVENANCE-TRAINING-STUDIOS.md`: источник→что взято; чипы источников в UI; медицинские числа — только с источником | процесс + research |

### 6.7. Сводка приоритетов

- **P0 (ядро топ-уровня):** L-P1, L-P3, L-P6, L-S1, L-S2, L-S4, L-V1–L-V5, L-Q1, L-Q2, L-Pd1, L-Pd2; E-01, E-02, E-04, E-05, E-07, E-08; J-01, J-02, J-04, J-08; R-01, R-03, R-04, R-05, R-06, R-07; X-01, X-02, X-09, X-10.
- **P1:** остальные L-*, E-*, J-*, R-* (кроме P2-помеченных).
- **P2:** AI-коуч/MCP, модули, natural-language с LLM, опциональные внешние пакеты.
- **Не берём в эту инициативу:** CV-форчек с камеры (IronM) и любые правки «Биомеханики»/«Диагностики» (`frozen`); социальную ленту/лидерборды; облачную обязательность; копирование брендов/логотипов.

### 6.8. Новые UI-компоненты (расширение §5 без смены направления)

`CheckInSheet` (готовность/сон/боль), `ExplainSheet` (формула+источник), `Scorecard`/`SymmetryRadar` (сила), `BodyMapStage` (3 режима карты), `WeightPickerSheet` + `PlatePreview` (зал), `RuleBuilderStage` + `ProgramLibraryList` (периодизация), `ExerciseDetailPage` + `ExerciseMedia` + `CustomExerciseSheet`, `TempoPacerV2` (фазовые подсказки), `JointDiarySheet` + `ProtocolCard` + `TestBatteryTable`, `WeeklyCheckInSheet` + `TargetChangeCard`, `MicronutrientReport`, `MeasurementsDiary` + `PhotoTimeline`, `KidneyHeatmap` + `WhatIfSliders`, `PeriMealSuggestions` + `SupplementTimeline`, `ImportWizard`, `AiCoachSheet`. Все — на `StudioKit`/`.tstudio-*`, токены/темы/44px/a11y/reduced-motion, без стекла/градиентов/пилюль; новые экраны получают такие же «сцена+лист» макеты в §5-стиле (скриншоты 390/1440 × dark/light перед кодом).

---

## 7. Волны реализации

> Каждая волна — отдельные коммиты с зелёными проверками; frozen-файлы (диагностика/биомеханика) не входят ни в одну волну. Порядок: модель → дизайн-система/оболочка/роутинг → редизайн + фичи «Нагрузки» → «Упражнение»/«Суставы» → «Восстановление» → дашборд/платформа → QA. Внутри каждого раздела: сначала дизайн-макет/скриншоты 390/1440 × dark/light, затем код. Волна может дробиться на подволны (как 5a–5c) — критерий один: каждая подволна оставляет приложение зелёным.
>
> **Карта «волна → редизайн (§5.10) + фичи (§6)»:**
>
> | Волна | Экраны/студии | Редизайн (§5.10) | Фичи (§6) |
> |---|---|---|---|
> | 0 | Реестр студий (модель) | — | — |
> | 1 | `StudioKit`, оболочка, роутинг | каркас §5 | — |
> | 2 | Нагрузка: Пульт, Сила | п.1–2 | L-P1, L-P2, L-P3, L-P5, L-P6, L-S1–L-S6 |
> | 3 | Нагрузка: Объём, Качество, Периодизация | п.3–5 | L-V1–L-V8, L-Q1–L-Q4, L-Pd1–L-Pd6 |
> | 4 | Упражнение, Суставы | п.6–8 | E-01–E-09, J-01–J-08 |
> | 5 | Восстановление (5a–5c) | п.9–12 | R-01–R-11 |
> | 6 | Дашборд + платформа | дашборд §5.3 | X-01–X-10, L-P4, L-P7, L-S5 (шаринг) |
> | 7 | QA, документация, финальный отчёт | — | — |

### Волна 0 — Реестр студий (модель, без UI)

- `training-studios.ts`: 6 студий, 12 разделов в 4 новых студиях, полная карта алиасов (§4.2), `resolveStudioTarget`, `allStudioLegacyTabs`, `studioCardsModel`, `keywords`, `sports`, `badgeKeys`.
- Тесты `training-studios.test.ts`: 6 студий (2 frozen + 4 новых); суммарно 12 разделов; каждый калькуляторный `TrainingTab`/алиас из `nav.ts` и нутритивные алиасы (`protein_kidney`, `proteinkidney`, `kidney`, `peri`, `preworkout`, `postworkout`) резолвятся ровно в одну студию/раздел; frozen id не попадают в новые разделы; `initialMode` совпадает с §4.2 (`calc_plates`→`plates`, `tonnage`→`tonnage`, `calc_vbt`→`vbt`, `split_gen`→`splits`, `mix_presets`→`health` и т.д.); у каждого раздела непустые `keywords`/`sports`/`badgeKeys`; нет дублей владения.
- DoD: `npm run type-check`, тест зелёный; поведение приложения не меняется.

### Волна 1 — Дизайн-система (`StudioKit` + CSS), оболочка студии и роутинг deep-link

- `TrainingStudio.css` (новый `.tstudio-*`: токены, типографика-пара, шапка, линейка показаний, оглавление/вкладки, состояния; без импорта `DiagnosticStudio.css`/`.ds-*`) + `StudioKit.tsx` (примитивы §5.10) + `TrainingStudioHub.tsx` (семантика вкладок, roving focus, lazy-монтаж, keep-alive в сессии, `he_studio_nav_v1`, `requestId`).
- `shared.ts` (+4 студийных id/подписи), `nav.ts` (`ZONES.calculators.tabs` = 6 студий, `categories` убрать, `TAB_TO_ZONE` из реестра), `TrainingScreen.tsx` (`studioRoute`, `goTab`, `training-open-tab` по резолверу, рендер `TrainingStudioHub` для 4 студий, `tp-tabs-cats` не рендерить для `calculators`; frozen-ветки/рендеры дословно).
- Первый контрольный показ скриншотов 390×844 / 1440×900 × dark/light по макету до перекраски внутренних экранов.
- Тесты `training-studio-hub.test.tsx`: оболочка, переключение разделов, память, `requestId`, клавиатура/ARIA, 44px-классы, ленивый монтаж, отсутствие `.ds-*`-классов в новых студиях; `TrainingScreen`-тесты: `training-open-tab` со всеми алиасами (включая `calc_vbt`, `quality_hub`, `intelligence_hub`, `metabolic_hub`, `mix_hub`, `tempo_hub`, `proteinkidney`, `peri`, `preworkout`, `postworkout`), `volume_hub` с `division` (`bb-volume-deeplink-division.test.tsx` зелёный), старые диагностические/биомеханика deep-link’и без изменений (`diagnostic-studio-*`, `video-lab-hub.test.tsx`, `biomechanics-lab-hub.test.tsx`, `arm-lifting-nav.test.tsx`).
- DoD: type-check; новые/затронутые тесты; frozen-тесты без изменений проходят; скриншоты оболочки согласованы.

### Волна 2 — Студия нагрузки: обзор + редизайн «Пульт» и «Сила»

- Оболочка студии: `overview` (оглавление-маршрут из 5 разделов, живые показания, «Продолжить»), секции `intelligence` и `strength`.
- **Редизайн `UnifiedIntelligenceHub`** (§5.10 п. 1): вердикт «Сегодня», внутренняя навигация 5 секций, `Worksheet`-секции, sRPE-строка, `BarChart`, `kv`-строки; `initialAnchor` (подтверждён) для легаси-алиасов; экспортные действия — `ActionRow`. Все прежние кнопки/расчёты/тесты по смыслу сохранить.
- **Редизайн `StrengthAnalysisHub`** + подтабов (§5.10 п. 2): снапшот-строка, `SegTextTabs`, крупные результаты/формулы/зоны; `initialMode` (`calc_vbt` и др.) сохранён.
- **Фичи волны:** L-P1 (чек-ин → авто-регуляция + `CheckInSheet`), L-P2 (возврат после перерыва), L-P3 (недельный разбор «нагрузка ↔ вес ↔ сила»), L-P5 (heatmap/календарь нагрузки), L-P6 (`ExplainSheet` в этих двух разделах), L-S1 (Strength Score + Symmetry + Weak Points), L-S2 (e1RM-история/PR/вехи/тотал), L-S3 (OpenPowerlifting-перцентиль), L-S4 (1RM из любого сета/VBT-зоны), L-S5 (шарируемый scorecard), L-S6 (structural balance ratios в UI). Новые движки: `strength-profile.engine.ts` (методика документирована, тесты), `return-to-training.engine.ts`, `weekly-review` (чистый), UI-компоненты §6.8.
- Тесты: каждый алиас открывает нужный раздел/режим; обзор показывает 5 разделов и KPI; `onBuildPlan`/division/initialMode сохраняются; `intelligence-hub.test.tsx` (обновить селекторы при необходимости, не менять смысл проверок), `strength-*`/`one-rm`/`vbt`-тесты зелёные.
- DoD: type-check; `intelligence-hub.test.tsx`, профильные тесты силы, скриншоты 390/1440 dark/light.

### Волна 3 — Студия нагрузки: редизайн «Объём», «Качество», «Периодизация»

- **`VolumeHub` + `VolumeOptimizerTab`, `TonnageCalcTab`, `PlateCalcTab`** (§5.10 п. 3): `SegTextTabs`, единый `LedgerTable` со строками-карточками на мобильном, `ZoneBar`, блины; `initialMode`/`division`/`?volmode=&weight=` сохранены.
- **`QualityHub` + `CalcQualityTab`, `BBFeedbackCard`, `quality-hub-parts/sections`** (§5.10 п. 4): masthead оценки 0–100, главы-раскрытия, `StatusTag`, единый `ActionRow`; движок/пороги качества не менять.
- **`PeriodizationHub` + `PeriodizationDesignerTab`, `TaperPlannerTab`, `CompetitionPlansView`** (§5.10 п. 5): 8 режимов `SegTextTabs`, дизайнер на чистой поверхности, тейпер под-вкладки, история таблицей; `he_period_hub_mode_v1`, undo/redo сохранены.
- **Фичи волны:** L-V1–L-V8 (ledger v2, дробный объём primary/secondary, карта тела 3 режима на `BodyMuscleMap`/SRA, умная прогрессия и цели недели, мульти-зал `gym-profile` + weight picker + warm-up ramp, тоннаж-аналитика, SFR-замены, импорт Strong/Hevy/FitNotes/CSV), L-Q1–L-Q4 (аудит v2, авто-фикс с diff/Undo, сравнение программ, шаринг/PDF/JSON), L-Pd1–L-Pd6 (визуальный конструктор правил + playground, библиотека программ v2, ротации/перенос дней, compliance-трекер, шаринг программ, тейпер/попытки). Новые модули: `progression-rules`-движок/DSL-парсер без `eval`, `quality-diff` (очередь исправлений), интеграторы `gym-profile`, импорт CSV-мастер.
- Тесты: `volume-shared-input.test.tsx`, `plate-calc-contexts.test.tsx`, `bb-volume-deeplink-division.test.tsx`, `quality-*`, `periodization-*`/`taper-*` (обновить точечно под новую разметку) + новые юнит-тесты прогрессии/DSL/дробного объёма/импорта/авто-фикса; алиасы `tonnage`/`calc_plates`/`split_gen`/`taper_planner`/`quality_hub` работают.
- DoD: type-check; профильные тесты; скриншоты 390/1440 dark/light для 3 разделов и новых шитов; бюджет бандла (`npm run build`).

### Волна 4 — Студия упражнения и Студия суставов: редизайн внутренних экранов

- **`ExerciseLabMerged` + `ExerciseLab*`** (§5.10 п. 6): нумерованный степпер 4 шагов, шапка упражнения, каталог `InlineSheet`, сравнение-журнал; `onSelectExercise`/`onClose`/`he_exercise_lab_v1` сохранены.
- **`TempoTab`** (§5.10 п. 7): композер 4 фаз, список пресетов, TUT, метроном-транспорт; `he_tempo_hub_v1` сохранён.
- **`JointMasterCard` + `JointJsiCalculatorCard`, `JointPainTrendCard`** (§5.10 п. 8): выбор сустава, JSI-таблица, якорные раскрытия 9 блоков, тренд боли; ссылки в Диагностику/Биомеханику через `training-open-tab`, frozen не трогаем.
- **Фичи волны:** E-01–E-09 (каталог v2 из `free-exercise-db`/ExerciseDB с RU-алиасами и фильтрами; страница упражнения с историей/PR/last done/медиа; кастомные упражнения; прескрипция + weight picker/warm-up ramp; замены 2.0 с backup; сравнение v2; Темп 2.0 с фазовыми аудио/вибро-подсказками; история/рекорды; офлайн-пакеты/asset-sync), J-01–J-08 (дневник симптомов/ROM L/R, протоколы прехаба/реабилитации с расписанием и выполнением, батарея тестов/ретесты, pain-contingent авторегуляция и замены, JSI/корреляции, отчёт врачу/тренеру, видео-гид-ссылка, доказательность/красные флаги). Новые движки: `strength`-независимые `exercise-catalog-v2` (нормализация/поиск/фильтры), `diagnostic`-независимые `joint-symptom-log`, `protocol-scheduler`, `test-battery`, `quality`-импорты каталога.
- Тесты: `lab-exercise-ui.test.tsx`, `exercise-lab-*`, `tempo-tab.test.tsx`, `joint-*`/`bb-exercise-media` (точечно обновить селекторы) + новые тесты импорта каталога/поиска/замен/вес-picker/протоколов/дневника; smoke-рендер разделов, алиасы `exercise_lab`/`tempo`/`tempo_hub`/`joints_ortho`/`joint_health`, отсутствие лишних табов у одно-раздельной студии, `role="tabpanel"`/`aria`, 44px.
- DoD: type-check; профильные тесты; скриншоты 390/1440 dark/light для «Упражнения», «Темпа», «Суставов»; проверка размера офлайн-пакета каталога.

### Волна 5 — Студия восстановления: редизайн Метаболики, Белка/почек, До/после, Миксов

Разбить на подволны (5a–5c), каждая — с зелёными проверками:
- **5a. Каркас + `IndividualPlanContext.tsx`**: экспорт `PlanContext`/фабрики `createStandalonePlanCtx` (аддитивно, поведение `NutritionPlanScope` не меняется); секции `metabolic`, `protein_kidney`, `peri`, `mix` в `TrainingStudioHub`.
- **5b. `MetabolicHub` + `metabolic-hub.parts`** (§5.10 п. 9) подволнами: оболочка + навигация по 4 существующим `MODE_GROUPS` → «Энергия» (maintenance/steps/neat/at/break) → «Тело и вода» (water/fat/sweat/hematology) → «Питание» (kbju/protein/alcohol) → «Здоровье» (ea/cortisol/thyroid/mets). `ModernHero`/glass убрать; 16 режимов, ключи, расчёты, экспорты — без изменений. Тесты `metabolic-*` (в т.ч. `metabolic-hub-structure.test.tsx`, `metabolic-dark-palette.test.ts` — проверить/обновить под новые классы).
- **5c. `ProteinKidneyPanel`** (§5.10 п. 11): presentation-редизайн в `StudioProteinKidneySection` + `PlanCtxStandaloneProvider`; шапка-вердикт, `Worksheet`-группы, история таблицей, методика в раскрытии; вся логика/движок/ключи/`applyCap`/lab-pull/ICS сохранены. `protein-kidney-panel.test.tsx` обновить точечно под новые селекторы; `protein-kidney-tolerance.test.ts` не трогать.
- **`StudioPeriMealSection`** (§5.10 п. 12, §5.7): симметричная пара «До/После» + «Во время» на `computePeriWorkoutNutrition`/`resolvePeriBudget`; тесты паритета с движком и синка (`preworkout`/`postworkout` акценты). `PeriWorkoutCard` в «Питании» не обязателен к изменению (опционально позже на тех же примитивах).
- **`MixHub` + `TrainingMixTab`, `MixPresetsCard`** (§5.10 п. 10): `SegTextTabs`, журнал «До/Во время/После», список пресетов; `he_mix_presets_v1`, diary mixes, экспорт сохранены.
- **Фичи волны:** R-01 (недельный чек-ин + адаптивные цели поверх Adaptive TDEE v3), R-02 (паттерны 8 недель), R-03 (замеры/фото/waist-to-height/Navy через `body-composition`), R-04 (микронутриенты через `nutrient-gap-filler`), R-05 (KDIGO-сетка/тренды/what-if/план белка поверх существующего движка), R-06 (пара «До/После» + подсказки еды/электролиты/кофеин/тайминг добавок), R-07 (Миксы 2.0: таймлайн, кофеин/полураспад, дозы, safety), R-08 (ExplainSheet по 16 режимам), R-09 («сила на диете»), R-10 (быстрый ввод питания — аудит/добор), R-11 (цели по дням тренировок). Новые модули: `weekly-checkin.engine.ts` (детерминированный энергобаланс, тесты на симуляции), `micronutrient-report`, `kidney-view-model` (только представление, расчёты движка не трогаем), `peri-suggestions` (подбор блюд из FOOD_DB), `supplement-timeline`, `patterns.engine.ts`.
- Тесты `training-studio-recovery.test.tsx`: алиасы `protein_kidney`/`proteinkidney`/`kidney`/`peri`/`preworkout`/`postworkout`/`metabolic_hub`/`mix_*`; панель с профилем (не 80/180/default), «применить потолок» пишет `manualTargets`/`kbjuMode`/`proteinTargetPerKg` и публикует цели; история/ввод из общих ключей; пара pre/post = движок/бюджет; при пустых данных — прочерки; lazy-чанки; память раздела; + юнит-тесты недельного чек-ина/микронутриентов/pattern-движка/подбора еды (симуляционные фикстуры).
- DoD: type-check; `protein-kidney-panel.test.tsx`, `protein-kidney-tolerance.test.ts`, `planner-peri-*`, `nutrition-periworkout`-тесты, `mix-*`, metabolic-тесты, новые тесты зелёные; `NutritionScreen.tsx`, `TrainingTimelineCard.tsx` не изменены; расчётные тесты `protein-kidney-tolerance.test.ts` не изменены; скриншоты 390/1440 dark/light для 4 разделов.

### Волна 6 — Дашборд «реестр студий», копия, навигация

- `TrainingIntelligenceDashboard.tsx`: 6 строк-студий из реестра (дизайн §5.3), живые показания, поиск по 12 разделам и keywords (включая нутритивные), избранное/недавние v2 + миграция v1, спорт-фильтр, копия «6 студий · 12 калькуляторов», «Умные действия» → студия/раздел.
- **Фичи волны:** X-01 (`ExplainSheet` вынести в общий kit и подключить везде), X-02 (импорт/экспорт v2 + Health/wearable, единый `ImportWizard`), X-05 (natural-language ввод подходов), X-06 (модули вкл/выкл — опционально), X-07 (отчёты/шаринг/scorecard), X-08 (напоминания/тихие часы), X-09 (мульти-зал во всех студиях), X-10 (provenance + чипы источников), L-P4 (Health Connect/Apple Health/FIT/TCX/GPX), L-P7/X-03/X-04 (AI-коуч BYOK + approval, MCP local, off by default; без сети/ключа всё работает). Аудит существующих механик (`cardio-import`, diary CSV, backup, OCR) — не дублировать.
- `intel-signals.engine.ts`: комментарии; фикс `labSelectedCount`; опциональные чтения `periSync`/`proteinKidney`/`weeklyCheckin` для показаний; API `readHubBadgeMap`/`buildIntelDailyBrief` сохранить.
- `nav.ts`: финальный `subtitle` зоны; без `categories`. `TrainingScreen`: убрать `tp-tabs-cats` для `calculators`; передать колбэки; «← К дашборду»/«← Все студии» работают из любой студии.
- Тесты `training-studio-dashboard.test.tsx`: 6 студий; frozen-строки с прежними названиями; поиск «1RM», «DOTS», «тоннаж», «блины», «TUT», «JSI», «КБЖУ», «белок», «почки», «СКФ», «до тренировки», «после тренировки» → корректные студия/раздел; миграция избранного/недавних; спорт-фильтр; «Умные действия» → `joints_studio/joints`, `load_studio/periodization/taper`, `load_studio/volume` и т.д.; обновить `training-native.test.tsx` (тесты 6–8: нет дубля `.training-subnav-card`, 6 студий, вход в «Нагрузка»/«Восстановление», возврат на дашборд, `ZONES.calculators.categories` отсутствует, `tabs` = 6).
- DoD: type-check; все перечисленные тесты; `rest-hooks-native.test.tsx` зелёный; скриншоты дашборда 390/1440 × 3 темы.

### Волна 7 — Хвосты, документация и финальный QA

- `PlannerToolsPanel.tsx`: синхронизировать названия/ссылки новых студий (frozen-карточки `biomechanics`/`diagnostics` не трогать) или оставить как есть с пометкой — отдельное решение.
- RU/EN строки новых студий (`training-studios-i18n.ts`, без правок `biomechanics-labhub-en.ts`/`diagnostic-studio-i18n.ts`).
- Полный визуальный QA §8.2 по всем 6 студиям и 12 внутренним экранам; замер контраста/overflow/целей; `npm run test:ui`, `npm run verify:apk-design`, `npm run build`.
- Обновить `docs/AGENTS-MEMORY.md`, навык (карта студий, ключи, алиасы, дизайн-направление); финальный отчёт.

---

## 8. Тесты и приёмка

### 8.1. Обязательные проверки

- `npm run type-check` — 0 ошибок.
- Новые тесты UI/модели:
  - `npx vitest run src/ui/screens/TrainingScreen_parts/__tests__/training-studios.test.ts src/ui/screens/TrainingScreen_parts/__tests__/training-studio-hub.test.tsx src/ui/screens/TrainingScreen_parts/__tests__/training-studio-recovery.test.tsx src/ui/screens/TrainingScreen_parts/__tests__/training-studio-dashboard.test.tsx`
- Новые тесты движков/фич (по волнам §6/§7):
  - `strength-profile.engine.test.ts` (Strength/Symmetry/Weak Points, документированная методика, границы/пустые данные), `return-to-training.engine.test.ts`, `weekly-checkin.engine.test.ts` (симуляции intake/weight, halfway/soft landing/пауза, отсутствие данных), `progression-dsl.test.ts` (парсер/интерпретатор без eval, playground, stall/deload), `quality-diff.test.ts` (авто-фикс + Undo), `exercise-catalog-v2.test.ts` (импорт/дедуп/фильтры/алиасы), `exercise-prescription-v2.test.ts` (weight picker/rounding), `joint-diary.test.ts` / `protocol-scheduler.test.ts` / `test-battery.test.ts`, `micronutrient-report.test.ts`, `kidney-view-model.test.ts` (только представление; расчёты движка не меняются), `peri-suggestions.test.ts`, `supplement-timeline.test.ts`, `import-wizard.test.ts` (Strong/Hevy/FitNotes/CSV, дедуп, undo), `explain-sheet.test.ts` (формулы/источники/подстановка значений).
  - Приложить симуляционные фикстуры для недельного чек-ина и правила прогрессии; тесты на отсутствие данных/битые значения; тесты на запрет «молчаливых» изменений (только после подтверждения).
- Регресс-набор:
  - `src/ui/__tests__/training-native.test.tsx`, `src/ui/__tests__/rest-hooks-native.test.tsx`, `src/engines/pro/__tests__/intel-signals.engine.test.ts`;
  - `src/ui/screens/TrainingScreen_parts/__tests__/intelligence-hub.test.tsx`, `biomechanics-lab-hub.test.tsx`, `biomechanics-labhub-en.test.tsx`, `video-lab-hub.test.tsx`, `diagnostic-studio-*.test.*`, `arm-lifting-nav.test.tsx`, `bb-volume-deeplink-division.test.tsx`, `volume-shared-input.test.tsx`, `plate-calc-contexts.test.tsx`, `plate-calc-units.test.tsx`, `tempo-tab.test.tsx`, `lab-exercise-ui.test.tsx`, `exercise-lab-*`, `ta-tools-deeplinks-2026-12.test.ts`, `bb-diag-audit-2026-11.test.ts`;
  - нутритивные: `src/ui/screens/NutritionScreen_parts/__tests__/protein-kidney-panel.test.tsx`, `src/engines/__tests__/protein-kidney-tolerance.test.ts`, `src/ui/screens/NutritionScreen_parts/IndividualPlan/__tests__/planner-wave5-peri-workout.test.ts` и смежные `planner-peri-*`/`nutrition-periworkout*`;
  - движковые тесты существующих формул (relative-strength, volume-*, quality-*, periodization-*, protein-kidney-tolerance, nutrition-periworkout, metabolic-*) — **не изменять**, они эталон сохранности существующих расчётов; новые движки — отдельными тестами.
  - `npm run test:ui` (или минимум затронутые каталоги) — сравнить с baseline до изменений; предсуществующие падения зафиксировать и не приписывать плану.
- `npm run verify:apk-design` — зелёный (новые UI-токены/44px/маркеры; без сырых hex-акцентов).
- `npm run build` — успешно; проверить, что новые студии не подняли основной чанк (все разделы остаются lazy), офлайн-каталог/медиа в бюджете, опциональные пакеты не в основном бандле.
- `git diff --name-only` — **не содержит** frozen-файлов из §3.2 (особенно `Diagnostic*`, `Biomechanics*`, `engines/biomechanics/**`, `engines/cv/**`); `NutritionScreen.tsx` и `TrainingTimelineCard.tsx` не изменены; существующие ключи/экспортные контракты сохранены. `src/engines/**` может расширяться новыми модулями/аддитивными функциями по §6 — ревью diff: без изменения доказательных порогов и формул без источника; `ProteinKidneyPanel.tsx` — JSX/CSS + новые view-обёртки без изменения расчётной логики.
- `docs/PROVENANCE-TRAINING-STUDIOS.md` обновлён: каждый заимствованный источник/датасет/идея и что именно взято; новые медицинские пороги имеют источник в коде/доке.

### 8.2. Визуальный QA (после волн 2–6, финально — волна 7)

- 390×844 и 1440×900, темы dark/light/amoled: дашборд (6 строк-студий); студии «Нагрузка» (обзор + 5), «Упражнение» (2), «Суставы» (1, без оглавления/табов), «Восстановление» (4); **все 12 внутренних экранов** (`Пульт`, `Сила`, `Объём`, `Качество`, `Периодизация`, `Упражнение`, `Темп`, `Суставы`, `Метаболика`, `Белок и почки`, `До и после`, `Миксы`) + новые шиты/экраны §6.8 (`CheckInSheet`, `ExplainSheet`, `Scorecard`, `BodyMapStage`, `WeightPickerSheet`, `RuleBuilderStage`, `ExerciseDetailPage`, `TempoPacerV2`, `JointDiarySheet`, `WeeklyCheckInSheet`, `MicronutrientReport`, `MeasuredDiary/PhotoTimeline`, `KidneyHeatmap`, `PeriMealSuggestions/SupplementTimeline`, `ImportWizard`) — по каждому скриншоты до/после. Overflow = 0; цели ≥44px; фокус-кольца видны; консоль без ошибок.
- Проверить: нет стекла/градиентов/glow/пилюль/одинаковых карточек/эмодзи-заголовков; нет `.ds-*`/«диагностического» вида; заголовок студии — один `h1`; внутри раздела нет второго крупного hero; активный раздел различим и цветом, и подчёркиванием/текстом; светлая тема читаема (не тёмные «провалы»).
- Клик-проход: дашборд → каждая студия → каждый раздел → «← Все студии»; поиск по 5–6 ключевым словам (включая «почки», «после тренировки», «1RM», «симметрия»); избранное/недавние после перезагрузки; deep-link из диагностики (`calc_vbt`) и на нутритивные разделы; «Белок и почки»: ввод, «применить потолок», история, what-if/KDIGO-сетка; «До/после»: синк из плана, сверка чисел с `PeriWorkoutCard`, подсказки еды; чек-ин недели/цели; в каждом переработанном хабе — основные действия (применить/экспорт/ввод) работают как раньше.
- Контраст ключевых пар измерить в DOM/на скриншотах (не только по токенам): `--text` на поверхностях, `--text-dim`, сигнальные подписи, фокус-кольцо, активная вкладка в каждой теме; результаты приложить к отчёту.

### 8.3. Критерии приёмки

1. В зоне 6 студий (2 frozen + 4 новых), 12 калькуляторов в новых студиях (10 прежних + Белок/почки + До/после), все прежние 12 хабов доступны; frozen работают и выглядят как раньше.
2. На входе в зону нет двойной навигации: дашборд — единственный реестр студий.
3. Нет висящих алиасов: все `TrainingTab`/алиасы `nav.ts` + нутритивные алиасы резолвятся (тест покрытия); `calc_vbt` из диагностики открывает VBT; `volume_hub` с division сохраняет дивизион; `taper_planner` из «Умных действий» открывает тейпер; `proteinkidney`/`peri` открывают соответствующие разделы студии.
4. Калькуляторы «Питания» работают в студии без дублей формул: паритет чисел с `computePeriWorkoutNutrition`/бюджетом, «применить потолок» и история белка/почек согласованы с «Питанием»; `NutritionScreen`/`TrainingTimelineCard` не изменены; `ProteinKidneyPanel` сменил presentation-слой (+ view-обёртки), расчётный движок не тронут.
5. Дашборд/поиск: находит внутренние калькуляторы, новые фичи и нутритивные разделы; избранное/недавние мигрируют; спорт-фильтр работает.
6. Дизайн новых студий и **всех 12 внутренних экранов** соответствует §5/§5.10 и прошёл visual QA §8.2: ни одного элемента «как в Студии диагностики» (кроме поведенческого контракта a11y), нет старого стекла/градиентов/эмодзи-заголовков, скриншоты/метрики приложены.
7. **P0-фичи §6 реализованы и покрыты тестами** (каждая — по критериям приёмки своей строки): чек-ин→авто-регуляция, недельный разбор, Strength Score/Symmetry/Weak Points, e1RM-история/PR, VBT/1RM из любого сета, журнал объёма/дробный объём/карта 3 режима/прогрессия/мульти-зал, аудит+авто-фикс с Undo, конструктор правил+библиотека программ, каталог v2/страница упражнения/прескрипция/замены 2.0/Темп 2.0/история, дневник симптомов/протоколы/pain-contingent, недельный чек-ин+замеры/фото+микронутриенты+Белок/почки v2+До/после v2+Миксы 2.0, ExplainSheet/импорт-экспорт/мульти-зал/provenance.
8. Проверки §8.1 зелёные; frozen-файлы отсутствуют в diff; существующие расчётные тесты не изменялись; новые движки/фичи покрыты своими тестами; provenance обновлён.

---

## 9. Риски и решения

| Риск | Митигация |
|---|---|
| Вложенная навигация (оглавление студии + табы хаба + секции) перегружает экран | Обзор только у «Нагрузки»; у 2-раздельных студий — только 2 вкладки; у «Суставов» табов нет; внутренние вкладки хабов не дублируем; шрифт/иерархия контрастнее, чем у старых хабов |
| Ломаются deep-link’и и внешние кнопки | Единый резолвер + тест покрытия всех id; frozen-ветки `goTab`/`training-open-tab` дословно; регресс-тесты `training-open-tab`/storage; новые нутритивные алиасы покрыты тестом |
| Потеря состояния при переключении разделов | Ленивый монтаж + `keep-alive` в сессии; ключи хабов не меняются; у «Белка/почек» и «Пери» общие ключи с «Питанием» |
| `ProteinKidneyPanel` вне `NutritionPlanScope` теряет контекст | `PlanCtxStandaloneProvider` с реальными значениями профиля и сеттерами; тест «вес/цель из профиля + применить потолок»; альтернатива — ленивый `IndividualPlanProvider` |
| Дублирование формул «до/после» с `PeriWorkoutCard` | Новый компонент только вызывает `computePeriWorkoutNutrition` + `resolvePeriBudget`; тест паритета; `PeriWorkoutCard` не изменяется |
| Дизайн «не взлетит» / окажется спорным | Макет `docs/prototypes/training-studios-direction-2026-12-29.html` показан до кода; после волны 1 — контрольные скриншоты оболочки; перекраска внутренних экранов стартует после согласования направления |
| Полный редизайн крупных экранов (`CalcQualityTab` 1765 строк, `MetabolicHub` ~9200, `ProteinKidneyPanel` ~2612) ломает логику или тесты | Меняем только JSX/CSS-слой; фиксируем «не трогать движки/ключи/экспорт»; движковые тесты не меняем; `MetabolicHub` — подволнами по 4 группам режимов; перед каждым экраном — скриншоты и точечный прогон его тестов |
| UI-тесты завязаны на старую разметку/тексты (десятки проверок) | Сохраняем тест-видимые подписи/`aria-label`/`data-*`, где это не противоречит дизайну; намеренные изменения — обновляем вместе с дизайном в одном коммите; движковые тесты — эталон неизменности |
| Светлая тема: старые хабы были жёстко тёмными | Теперь внутренние экраны перекрашиваются на токены темы (§5.10), визуальный QA во всех 3 темах; гибридных «тёмных островов» не остаётся |
| Раздувание бандла | Разделы только через `React.lazy`; `MetabolicHub`/`ProteinKidneyPanel`/`PeriMeal` — отдельные чанки; проверить `npm run build` |
| Случайное изменение frozen-файлов | Список §3.2, проверка `git diff --name-only`, ревью; новые студии не импортируют их CSS/внутренности |
| Конфликт с чужим WIP (в рабочем дереве много изменённых файлов вне задачи) | Менять только перечисленные файлы; не трогать `public/**`, `desktop/**`, `src/App.tsx`, `src/core/**`, `src/engines/biomechanics/**` |
| Чужие падения тестов в полном прогоне | Зафиксировать baseline; в отчёте разделить «наши» и «предсуществующие» падения |
| **Feature creep:** фич из open-source много, можно утонуть | Строгие P0/P1/P2 (§6.7), волны/подволны, критерии приёмки на каждую фичу; P0 — обязательны, P1 — после P0, P2 — опционально; лишнее не входит в релиз без согласования |
| **Дублирование движков:** новая фича повторяет уже написанное | Инвентаризация §6.1: сначала вывести существующий движок; новый код — только если функции реально нет; код-ревью + тесты на единый источник |
| **Размер APK/офлайн-пакетов:** 800–11 000 упражнений + медиа | В основном JSON только компактные метаданные; медиа — по избранному/опциональным пакетам через asset-sync; замер `npm run build` и размера public, лимиты в CI; `webp`/сжатие |
| **Медицинские/числовые риски:** новые score/weak-point/чек-ины могут читаться как диагноз/норма | Дисклеймеры, «orientation, не диагноз», методика/источник в `ExplainSheet`, тесты; новые пороги только с проверяемым источником; существующие доказательные движки не ослабляем |
| **AI/MCP приватность и зависимость от сети** | Всё опционально, off by default, локально/BYOK; никаких изменений данных без явного approve; приложение полностью работает без ключа/сети; журнал действий |
| **Лицензии/происхождение** | Решение пользователя: лицензия не важна; всё равно ведём `docs/PROVENANCE-TRAINING-STUDIOS.md`, не используем чужие бренды/логотипы, image-лицензии free-exercise-db помечаем отдельно |
| **Рост UI-сложности** | Модули/раскрытия/`InlineSheet`, P2-фичи скрываемы; профиль/настройки не перегружаем; визуальный QA + смоук-тесты основных сценариев |

---

## 10. Решения и статус

**Подтверждено пользователем (29.12.2026):**
1. «Восстановление» — одной студией из 4 разделов (Метаболика · Белок и почки · До и после тренировки · Миксы).
2. «До и после тренировки» — одной секцией с симметричной парой «Предтренировочный приём» / «Посттренивочный приём» + «Во время».
3. «Студия нагрузки» — одной студией из 5 разделов (Пульт · Сила · Объём · Качество · Периодизация), обзор + разделы.
4. `initialAnchor` у `UnifiedIntelligenceHub` — добавляем.
5. Названия студий: «Студия нагрузки», «Студия упражнения», «Студия суставов», «Студия восстановления» (как в макете).
6. Объём работ: **полный редизайн внутренних экранов** 12 калькуляторов новых студий (§5.10), не только компоновка; «Студия диагностики» и «Биомеханика» — `frozen`, не трогаем.
7. Термин «Студия» (не «лаборатория»); дизайн «Студии диагностики» (Blackline Lab) для новых студий не используется.

**Подтверждено/уточнено 30.12.2026 (ревизия 4):**
8. Визуальное направление §5 «Тренировочный журнал мастера» (серифные заголовки + sans, линейка показаний, оглавление, новый вид внутренних экранов) — **принято как основное** («значительно лучше… оставим его»); прототип `docs/prototypes/training-studios-direction-2026-12-29.html`.
9. Объём расширен: **не только компоновка и редизайн, но и максимальный функционал** каждой студии по итогам open-source/интернет-исследования (§6; research: `docs/TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md`). Лицензия не важна, копирование/заимствование разрешено; ведём provenance.
10. Калькуляторы «Питания» и их движки переиспользуются; новые фичи — аддитивно, без изменения существующих доказательных порогов/ключей/экспортных контрактов.
11. «Восстановление» — одна студия, 4 раздела; «До/после» — одна секция; «Нагрузка» — одна студия; `initialAnchor` — добавляем (подтверждено ранее).

**Статус:** макет и план ревизии 4 готовы к старту реализации (волна 0 → 1 → волны 2–6 с фичами §6 → 7 QA). Код ещё не менялся; перед стартом — финальное «ок».

---

## 11. Что не делаем в этом плане

- Не меняем «Студию диагностики» (`DiagnosticStudio*`, `diagnostic-studio-*`, 6 диагностических хабов) и «Биомеханику» (`Biomechanics*`, `engines/biomechanics`, `engines/cv`), включая их стили и внутренние экраны; CV-форчек с камеры (IronM и т.п.) в эту инициативу не входит.
- Не ломаем существующие доказательные формулы/пороги/медицинские формулировки, экспортные форматы и `localStorage`-ключи хабов и «Питания»; новые фичи/движки — аддитивно, существующие расчётные тесты остаются эталоном. Новые числовые/медицинские пороги — только с источником.
- Не меняем `NutritionScreen.tsx` (структуру/маршрутизацию вкладок) и `TrainingTimelineCard.tsx`; `PeriWorkoutCard` в «Питании» остаётся как есть на время волн (студийная пара — новый `StudioPeriMealSection`), переводить его на новые примитивы можно отдельным шагом по согласованию.
- Не копируем чужие бренды/логотипы/тексты под копирку; интерфейс — собственный «Тренировочный журнал», источники идей фиксируем в provenance.
- Не добавляем обязательную сеть/аккаунт/LLM: AI/MCP/импорт — опциональны, приложение остаётся offline-first.
- Не переносим «Метаболику»/«Миксы» в другие блоки; их внутренности редизайним в студии по §5.10, логика/ключи не меняются.
- Не удаляем старые id вкладок и подписи — они остаются контрактом совместимости.
- Не меняем `PlannerToolsPanel` в основных волнах (отдельная волна 7 по согласованию).
- Не коммитим/не пушим без явной команды пользователя.
