# Режимы и детализированные пояснения (2026-12-21)

> Цикл глубокого анализа силового планировщика ТА/стронга. Документ — проектная часть про (1) три режима
> работы мастера «Быстрый / Обычный / Про» и (2) детализированные пояснения «почему это здесь» на всех
> уровнях плана. Факты сняты с рабочего дерева 2026-12-21 read-only (`read`/`grep`); чужие WIP-файлы не
> изменялись. Новых медицинских чисел, дозировок, PMID и URL здесь нет: при отсутствии источника пишется
> «нет данных» или «эвристика приложения».
>
> Связанные документы цикла (часть создаётся параллельно — этот документ на них ссылается, а не дублирует):
> `docs/TA-PLANNER-DEEP-ANALYSIS-2026-12-21.md`, `docs/TA-PLANNER-TWO-PATHS-2026-12-21.md`,
> `docs/TA-PLANNER-PED-LAYER-2026-12-21.md`, `docs/TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`,
> `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md`, `docs/TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md`
> (последний уже есть; ссылки `PAR-1…PAR-8` — из него).

**Легенда сокращений путей** (в тексте — `сокращение:строка`):

| Сокращение  | Файл                                                                                |
| ----------- | ----------------------------------------------------------------------------------- |
| `types`     | `src/engines/strength-sport/strength-sport.types.ts`                                |
| `builder`   | `src/engines/strength-sport/strength-sport-builder.engine.ts`                       |
| `cycle`     | `src/engines/strength-sport/strength-sport-ss-cycle-to-plan.engine.ts`              |
| `pool`      | `src/engines/strength-sport/strength-sport-pool.engine.ts`                          |
| `loading`   | `src/engines/strength-sport/strength-sport-loading.ts`                              |
| `progression` | `src/engines/strength-sport/strength-sport-progression.ts`                        |
| `dup`       | `src/engines/strength-sport/strength-sport-dup.ts`                                  |
| `finalize`  | `src/engines/strength-sport/strength-sport-finalize.engine.ts`                      |
| `export`    | `src/engines/strength-sport/strength-sport-export.ts`                               |
| `why`       | `src/engines/strength-sport/strength-sport-exercise-why.ts`                         |
| `instr`     | `src/engines/strength-sport/strength-sport-exercise-instructions.engine.ts`         |
| `evidence`  | `src/engines/strength-sport/strength-sport-evidence.ts`                             |
| `plan-coach` | `src/engines/strength-sport/strength-sport-plan-coach.engine.ts`                   |
| `replace`   | `src/engines/strength-sport/strength-sport-exercise-replace.engine.ts`              |
| `closed-loop` | `src/engines/strength-sport/strength-sport-closed-loop.engine.ts`                 |
| `safety`    | `src/engines/strength-sport/strength-sport-safety-advisory.engine.ts`               |
| `selector`  | `src/engines/strength-sport/strength-sport-ss-selector.engine.ts`                   |
| `ta-female` | `src/engines/strength-sport/strength-sport-ta-female.engine.ts`                     |
| `ta-masters` | `src/engines/strength-sport/strength-sport-ta-masters.engine.ts`                    |
| `ta-readiness` | `src/engines/strength-sport/strength-sport-ta-readiness.engine.ts`                |
| `weight-cut` | `src/engines/strength-sport/strength-sport-weight-cut.engine.ts`                   |
| `day-types` | `src/engines/strength-sport/strength-sport-day-types.ts`                            |
| `split-patterns` | `src/engines/strength-sport/strength-sport-split-patterns.ts`                 |
| `volume-wave` | `src/engines/strength-sport/strength-sport-volume-wave.engine.ts`                 |
| `taper`     | `src/engines/strength-sport/strength-sport-taper.engine.ts`                         |
| `autoreg`   | `src/engines/strength-sport/strength-sport-ta-autoregulation.engine.ts`             |
| `ped`       | `src/engines/strength-sport/strength-sport-ped-adaptation.ts`                       |
| `plan-io`   | `src/engines/strength-sport/strength-sport-plan-io.engine.ts`                       |
| `plan-library` | `src/engines/strength-sport/strength-sport-plan-library.engine.ts`               |
| `Constructor` | `src/ui/screens/strength-sport/StrengthSportConstructor.tsx`                      |
| `PlanView`  | `src/ui/screens/strength-sport/StrengthSportPlanView.tsx`                           |
| `StrengthUI` | `src/ui/screens/strength-sport/StrengthUI.tsx`                                      |
| `hook`      | `src/ui/screens/strength-sport/useStrengthSportWizard.ts`                           |
| `wizard-nav` | `src/ui/screens/strength-sport/strength-sport-wizard-nav.ts`                       |
| `PainCard`  | `src/ui/screens/strength-sport/StrengthPainAdvisoryCard.tsx`                        |
| `Runner`    | `src/ui/screens/strength-sport/StrengthSessionRunner.tsx`                           |
| `LogProgress` | `src/ui/screens/strength-sport/StrengthLogProgressCard.tsx`                       |
| `CoachCard` | `src/ui/screens/strength-sport/StrengthPlanCoachCard.tsx`                           |
| `MethodGuideCard` | `src/ui/screens/strength-sport/StrengthMethodologyGuideCard.tsx`              |
| `TechniqueCard` | `src/ui/screens/strength-sport/StrengthTechniqueCard.tsx`                       |

---

## 1. Резюме и принципы

**Что предлагается.**

1. **Ось режимов `workMode: 'quick' | 'normal' | 'pro'`** («Быстрый / Обычный / Про») — это ось
   **глубины и скорости работы с мастером**, а не подмена существующих осей:
   - `mode: 'weightlifting' | 'strongman' | 'hybrid'` (`types:13`) — вид спорта;
   - `level: 'beginner' | 'intermediate' | 'advanced' | 'enhanced'` (`types:15,477`) — подготовка;
   - `goal` — цель блока (`types:14,484-490`), `cycleMode: 'faithful' | 'adapt'` (`types:232`) — дословность
     интернет-цикла, `blockModel: 'strong5' | 'toro4' | 'wave'` (`types:261`) — модель периодизации.
   Режим **не меняет план-форму и движок**: одинаковый `input` даёт одинаковый план; `workMode` не входит
   в расчёты, сигнатуры и сравнение планов, а сохраняется только как метаданные (`inputSnapshot.workMode`)
   и как предпочтение UI в черновике/состоянии хука.
2. **Один UI с прогрессивным раскрытием, а не три приложения.** Тот же конструктор, те же шаги/поля/движок;
   режим меняет только: набор видимых шагов, дефолты, порядок и глубину раскрытия секций, глубину пояснений
   и доступные инструменты. Под капотом — один набор идентификаторов шагов; «Быстрый» показывает 3,
   «Обычный» — 7, «Про» — 8 (7 текущих + «Инструменты»).
3. **Пояснения «почему это здесь» — трассируемая цепочка**, а не «текст ради текста»:
   **что → зачем → как посчитано → из чего → что изменить → источник/уровень доказательности → ограничения**.
   Уровни L0 план → L1 мезоцикл/неделя → L2 день → L3 упражнение/слот → L4 сет/вес → L5 источник.
   Каждый узел имеет `source` и уровень (`expert`/`heuristic`/`no_data` или тег из `evidence.ts`);
   нет источника — честно «нет данных» / «эвристика приложения»; если факт не сохранён и не вычисляем —
   не реконструируем догадкой (а помечаем пробел).
4. **Безопасность не отключается ни в одном режиме.** Травмы/исключения, оборудование, даты, боль/красные
   флаги, `scaleUpGateSS`/критерии возврата, `bulgarianGate`, женский скрининг, мастера, готовность новичка
   IWF L1, демо-ПМ и safety-гейт повышений в `PlanView` работают всегда. В «Быстром» добавляется
   **обязательный компактный мини-скрин безопасности** до сборки (оборудование, травмы/исключения, даты,
   доступ к отметке боли/флагов) — без него кнопка сборки не активна; «быстрый» ≠ «безопаснее проскочить
   гейты».
5. **ПЭД не дозируется.** В «Быстром» дозы не спрашиваются; в «Обычном» остаётся существующая
   `ped-honesty-note`; в «Про» — расширенный ПЭД-контекст без дозирования (детали —
   `docs/TA-PLANNER-PED-LAYER-2026-12-21.md`). Сырой `details` из `adaptForPEDsSS` (`ped:71,76,81`), который
   содержит строки с мг/IU, в пояснения не выводится; ПЭД-контекст показывается без доз и без изменения объёма
   (`mrvMult = 1.00` — нет ААС-специфичных исследований; см. `PED-LAYER`/`TOP-PLAN`), только предупреждения/
   дисклеймер и честный уровень.

**Ключевые инварианты цикла.**

- Legacy без `workMode` = `normal`; старые черновики, планы, экспорт и тесты не ломаются.
- Переключение режима **неразрушающее**: значения скрытых полей остаются в состоянии и продолжают
  применяться; план не пересобирается и не меняется; при понижении до «Быстрого» показывается список
  «скрыто, но действует».
- Режим не обходит гейты и не меняет содержимое плана; `workMode` не входит в `plan.rationale`, сигнатуры
  (`PlanView:193-209`), `compareSSPlans` (`plan-library:363-378`), replan/калибровку.
- Каждое пояснение детерминировано, не мутирует вход, не читает `localStorage`/`Date`/`random` и строится
  на существующих полях/формулах/справочниках; новые коэффициенты не вводятся.
- Все медицинские/фармакологические/методические числа — только из существующих источников репозитория
  (`evidence.ts`, существующие движки/доки); новые PMID/URL — только через evidence-инструменты и
  `evidence_citation` (в этом цикле не добавляются).

---

## 2. Режимы «Быстрый / Обычный / Про»

### 2.1. Текущее состояние (факты)

| Что есть сейчас | Детали и `file:line` | Чего нет |
|---|---|---|
| Нет переключателя `про/обычный/быстрый` | Есть только оси: `mode` (`types:13`), `goal` (`types:14,484-490`), `level` (`types:15,477`), `cycleMode` (`types:232`), `blockModel` (`types:261`), `dupMode`/`intensityTech` (`types:213-214`). В UI — 5 целей, 4 уровня (`Constructor:3996-4006`), подписи `StrengthUI:206-211` (`enhanced` → «На курсе», в опциях `Constructor:4004` — «💊 На курсе») | Оси «скорость/глубина» мастера нет |
| Два quick-start пресета в шапке | `SS_QUICK_STARTS` (`wizard-nav:551-595`): `base` «Базовый старт» = ТА, сила, beginner, 8 нед × 3 дн, `compound_first`, DUP off, волна 0, `autoDeload:true`, `conditioningDay:false`, цикл `''`; `pro` «Силовой PRO» = сила, intermediate, 12 нед × 4 дн, `dupMode:'heavy_light'`, волна `byLift` ±10%, `autoDeload:true`, `conditioningDay:false`, цикл `''` (вид спорта не меняет). Кнопки — `Constructor:3685-3704` (`data-ss="quick-base|quick-pro"`), дисклеймер только в `title`/`aria-label` (`Constructor:3690-3691`), `quickStartNote` (`wizard-nav:606-608`) на экран не выведен. Применение `applyQuickStart` (`Constructor:3462-3483`) перезаписывает недели/дни/цикл/методику **без подтверждения**, меняет только параметры; ПМ/даты/травмы/оборудование не трогает (`Constructor:3459-3460`) | Это пресеты параметров, а не UI-режим; нет видимого дисклеймера и подтверждения перезаписи |
| 7 шагов, одна форма для всех | `SS_STEPS` (`wizard-nav:13-16`), `StrengthSportStep` (`hook:37`), подписи `Constructor:234-242`, `stepList`/`stepIndex/7` (`Constructor:3377-3383`), `PlannerStepNav` (`Constructor:3404-3416`). Шаги: 1 `params` (`Constructor:3959-4257`), 2 `athlete` (`:4259-4935`), 3 `outside` (`:4937-5055`), 4 `split` (`:5057-5911`), 5 `plan` (`:6938-7157`), 6 `quality` (`:5913-6341`), 7 `export` (`:6343-6936`). Лочатся только `quality` без плана и `export` без плана/года (`Constructor:3387-3388`) | Нет сценария «3 шага для новичка» и «все инструменты для тренера»; все шаги равноправны |
| Прогрессивное раскрытие только на уровне секций | `SectionCard` collapsible + `lazyBody` (`StrengthUI:216-447`). В 29 non-test `.tsx` зоны: **54** `defaultOpen={false}`, **33** упоминания `lazyBody` (из них 3 — в определении `SectionCard`, т.е. **30** использований); в `Constructor` — 20 свёрнутых секций и 0 `lazyBody`. Подсказки: **22** `hint=` в `Constructor` (+ 3 в `PainCard`, 2 в `StrengthUI`, 1 в `StrengthMeetDay`); стиль `popHintStyle` — `10.5px`, `opacity:.72` (`StrengthUI:1074-1084,1118-1122`), inline-подсказка волны — тоже 10.5px (`Constructor:4166-4177`) | Нет режимов раскрытия по глубине; ключевые пояснения спрятаны в свёрнутых карточках (`Constructor:6326-6337`, `PlanView:2536-2576`, `CoachCard:96-104`), подсказки мелкие |
| Онбординга нет | `step` стартует с `params` (`hook:123`); черновик читается, только если уже есть (`Constructor:1038-1059`); режим из хаба читается один раз ключом `he_strength_sport_mode` (`hook:124-137`) | При первом входе не объясняется, что это за мастер и с какой глубины начать |
| Safety-карточки свёрнуты | `StrengthPainAdvisoryCard defaultOpen={false}` (`Constructor:6271`), `PainCard:141,254-271` (summary/status есть); `defaultOpen={false}` у глоссариев/методики/циклов (`Constructor:6327-6336`), `CoachCard` (`Constructor:6942`), в `PlanView` — методика (`PlanView:2536-2576`), техника (`TechniqueCard:314-321`) | Критичные safety-пояснения не должны зависеть от раскрытия пользователем |
| Нет режимных инструментов | Все инструменты лежат в 7 шагах, многие — в свёрнутых секциях: «Методика и волны» (`Constructor:4108-4253`, `defaultOpen:false`), «Стронг-PRO» (`:4623-4750`, `defaultOpen:false` `:4628`), контест (`:5266-5666`, `defaultOpen:false` `:5271`), «Интернет-цикл» (`:5109-5264`), профили зала/травмы (`quality`), сезон/год (`export`), сравнение/интенсивность (`PlanView:5399,5522`) | Нет разделения «5–8 ключевых / базовые+рекомендуемые / все» |

**Фактические дефекты, которые режимы и пояснения обязаны не унаследовать** (подробнее §3.1, §3.7):

1. `plate_pinch` и `dead_hang` инъецируются финализатором (`finalize:855-875`), но отсутствуют в `SS_EX_META`
   (`pool:777-...`), `WHY` (`why:22-260`) и `KNOWN_IDS` (`instr:105`) → generic-инструкция (`instr:779-806`),
   `exerciseWhy()` возвращает `null`.
2. `sandbag_carry` инъецируется как «Чемоданная переноска» с весом 32 кг (`finalize:1145-1163`), тогда как
   каноническое имя в каталоге — «Перенос мешка» (`pool:839`; `why:233`), а ивент-плейбук описывает мешок
   (`sm-event-playbook:493`). Один id несёт два разных смысла.
3. `source` в `WHY` задан на семейство (`why:337-346`), не на упражнение; `alternatives` в инструкциях —
   просто имена по паттерну/группе (`instr:620-639`) без причин.
4. Вес сета нигде не объясняется: в `PlanView` это только числа (`PlanView:5194-5381`), `ex-why` веса не
   содержит (`PlanView:5153-5186`), печать/XLSX — цифры (`export:113-159,646-785`).
5. `plan.rationale` — свободные строки (41 `rationale.push(` в `builder` + строки в `cycle`), без источников
   на уровне строки; в UI показываются только первые 3 (`PlanView:2514-2533`), в печати — все под подписью
   «Бюджет:» (`export:553`).

### 2.2. Модель `workMode`

**Имя и тип.** `export type StrengthSportWorkMode = 'quick' | 'normal' | 'pro'` рядом с `StrengthSportMode`
(`types:13-15`); optional-поле `workMode?: StrengthSportWorkMode` в `StrengthSportInput` (`types:152-283`);
в `StrengthSportPlan` отдельного поля нет — только `inputSnapshot.workMode`. Нормализация на входе —
`normalizeSsWorkMode(raw): StrengthSportWorkMode` (валидные `'quick'|'normal'|'pro'`, иначе `'normal'`).

**Почему `workMode`, а не иначе.**

- `mode` уже занят видом спорта (`types:13`), `cycleMode` — дословностью цикла (`types:232`), `blockModel` —
  периодизацией (`types:261`), `goal` — целью; `uiMode`/`themeMode` читаются как оформление/тема, а не как
  глубина мастера. `workMode` = «как пользователь работает с планировщиком»; в UI подписи «Быстрый»,
  «Обычный», «Про», id стабильны для хранения и тестов.

**Хранение и приоритет.**

| Место | Что хранится | Правила |
|---|---|---|
| `he_ss_wizard_draft_v1` (`wizard-nav:11,37-66`; запись — `Constructor:1257-1299`) | `workMode` в data | `serializeSsWizardDraft` уже разворачивает поля; `parseSsWizardDraft` неизвестные поля сохраняет в `data`; восстановление — валидацией через `normalizeSsWorkMode` (как `draftOneOf` для `mode/goal/level`, `Constructor:1062-1068`), **до** раннего `if (hasPlan) return` (`Constructor:1060`), чтобы сохранённый план не отменял выбранный режим UI. `v:1` не меняется (аддитивно) |
| `he_ss_wizard_state_v1` (`hook:49,51-65,708-739`) | `workMode` в `WizardPersisted` | Хук — владелец состояния; эффект персиста пишет `workMode`; чтение при boot валидирует. Используется, когда черновика ещё нет/он битый |
| `inputSnapshot.workMode` (optional, `types:152-283,472`) | Метаданные сборки | Пробрасывается в `buildStrengthSportPlan`/`buildSSCyclePlan` через `input` и попадает в `snap` спредом (`builder:1782`; `cycle:1327-1336`); **не читается** ни одной формулой, не входит в `rationale`, не влияет на `plan.id`, `planWeeksSignature` (`PlanView:193-209`), `compareSSPlans` (`plan-library:363-378`), replan/калибровку; конвертация lb сохраняет поле спредом (`plan-io:237-251`) |

**Дефолт и первый вход.** Дефолт — `normal`; legacy без поля = `normal` (старые черновики, планы, импорт).
При первом входе (нет валидного `workMode` ни в черновике, ни в состоянии) на шаге `params` показывается
**неблокирующая карточка явного выбора из 3 карточек** (`data-ss="work-mode-onboarding"`,
`role="group" aria-label="Выберите режим работы мастера"`), каждая — `button type="button"` с одной строкой
«что это»:

- **Быстрый** — «3 шага: мини-скрин безопасности, разумные значения по умолчанию, план и короткие
  „Почему?“».
- **Обычный** — «7 шагов: основные настройки и рекомендуемые инструменты; продвинутое — по желанию».
- **Про** — «8 шагов: все параметры и инструменты методики, faithful/adapt, цикл, сезон, сравнение,
  источники и „как посчитано“».

Выбор записывает `workMode` в черновик и состояние и сворачивает карточку; игнорирование оставляет
`normal` и не блокирует шаги/сборку (сохраняет совместимость с существующими e2e-сценариями и legacy-
пользователями). Карточка повторно открывается из переключателя («Как выбрать режим?»). Онбординг не
является модальным, чтобы не ломать `e2e/ta-planner-smoke.mjs` (кликает шаги/сборку сразу).

**Границы.** `workMode` ≠ `level` (подготовка), ≠ `mode` (спорт), ≠ `cycleMode` (дословность шаблона),
≠ `goal`, ≠ `blockModel`. «Про» не требует `level: advanced/enhanced`: уровень ограничивает только то, что
ограничивает движок (например, `bulgarianGate` — `selector:42-50`), а не доступ к настройкам. `enhanced`
в любом режиме получает ПЭД-контекст без доз.

### 2.3. Матрица режимов

**Видимые шаги.**

- Канонический список шагов расширяется одним id: `SS_STEPS = ['params','athlete','outside','split','plan',
  'quality','tools','export']` (`wizard-nav:13-16`); `'tools'` — новый шаг «Инструменты» (Про).
- `visibleStepsForWorkMode(workMode)`:
  - **quick (3):** `params` («Старт») → `split` («Сборка», содержит мини-скрин безопасности) → `plan`
    («План»). `export` скрыт как шаг — экспортные действия остаются в `PlanView` (`data-ss="exports"` уже
    есть в плане; см. e2e `ta-planner-smoke.mjs:332`). `athlete/outside/quality` как отдельные шаги скрыты;
    необходимые safety-поля рендерятся в «Старт»/«Сборка» из того же состояния.
  - **normal (7):** `params → athlete → outside → split → plan → quality → export` — как сегодня
    (`Constructor:3377`), подписи `1 Параметры … 📤 Экспорт` (`Constructor:234-242`) сохраняются.
  - **pro (8):** те же 7 + `tools` («Инструменты») между `quality` и `export`.
- `resolveSsOpenStep` (`wizard-nav:25-30`) для `'tools'` без плана возвращает `'split'`; `stepIndex`
  считается по видимому списку (`1/3`, `1/7`, `1/8`); `StrengthSportStep` в `hook:37` синхронизируется с
  `SSStep`. Legacy-черновик `step` не содержит `tools` → поведение не меняется.

**Матрица по осям.**

| Ось | Быстрый (`quick`) | Обычный (`normal`) | Про (`pro`) |
|---|---|---|---|
| Кому / цель | Новичок или атлет, которому нужен рабочий блок за 1–2 минуты: «хочу понять, что делать, и почему» | Атлет, который хочет осознанно настроить основные параметры и видеть рекомендуемые инструменты | Атлет-продвинутый или **тренер**: все параметры, циклы, сезон/год, сравнение, источники, экспорт/печать для тренера |
| Шаги | **3**: Старт · Сборка · План | **7**: 1 Параметры · 2 Атлет · 3 Вне зала · 4 Сплит · 5 План · 6 Качество · 📤 Экспорт | **8**: 7 текущих + «Инструменты» (циклы/сезон/сравнение/калибровка/справка/экспорт для тренера) |
| Путь A (готовая программа) | Карточки **3 рекомендованных** циклов из `rankedCycles` (`hook:741-766`), только не `blocked` (`selector:52-...`); выбор задаёт `cycleId`, `cycleMode` = `faithful`; карточка показывает вид спорта/недели/дни/уровень/источник/превью; если подходящих нет — честно «нет подходящих готовых программ — соберите по параметрам» | Каталог/рекомендованные карточки циклов с превью фаз/дней (`StrengthCyclesGuideCard`), по умолчанию `faithful`; «адаптировать под меня» — через «Показать все настройки»/Про | Полный каталог 32 циклов + `faithful/adapt` (переключатель, `cycleMode`), «Собрать год из циклов» (`Constructor:6994`), сезон/мультистарт |
| Путь B (генерация) | Короткая форма: вид спорта, цель, уровень, недели×дни (2–16 / 2–6), Путь A/B; остальное — дефолты | Все 7 шагов; основные поля развёрнуты, продвинутые — свёрнуты/«Показать все настройки» | Все параметры и инструменты, развёрнуто |
| Обязательный safety-скрин | **Да**, на шаге «Сборка»: оборудование, травмы/исключения, даты (старт; пик опц.), доступ к боли/красным флагам. Без 3 явных подтверждений (оборудование/травмы/даты) кнопка «Собрать план» не активна; readiness-чек-лист показывается рядом (предупреждения не блокируют, как сейчас) | Шаг 6 «Качество» + чек-лист «Готовность к сборке» (`Constructor:5816-5860`); предупреждения не блокируют; safety-карточка поднимается и раскрывается при сохранённых стоп/осторожных отметках | То же, что Обычный + все safety-блоки на виду; гейты не отключаются |
| Какие safety-вопросы обязательны **всегда** | Травмы/исключения (`injuries`, `excludedExercises`), оборудование (`equipment`), даты (`startDate`, `competitionDate`), боль/красные флаги (`SS_PAIN_LOG_KEY` — доступность и статус; заполнение не блокирует, но при сохранённом stop/caution — баннер и авто-раскрытие), ПМ-демо-баннер. **Без мини-скрина в Быстром нельзя собрать безопасный план**, потому что от травм зависит `filterByInjury`/`gentleFactor` (`pool:436-...`), от оборудования — `filterPool`/`SS_STRONG_FALLBACK` (`pool:1112-1116`), от дат — `phaseForDate`/тейпер (`progression:243-258`), от боли — `scaleUpGateSS`/closed-loop | Те же вопросы доступны в шагах 2, 3, 4, 6; ничего не скрывается | Те же + расширенные контексты (весогонка, женский модуль, мастера, ПЭД-контекст) |
| Поля: видно / редактируется | Вид спорта, цель, уровень, недели, дни; Путь A/B; оборудование, травмы/исключения, даты, ПМ ключевых лифтов; боль/флаги (кратко) | Всё основное: параметры, атлет (пол/вес/возраст/дата пика/тейпер/тактика попыток/ПМ/готовность новичка), вне зала, сплит, слабые точки, чек-ин, оборудование/травмы/мобильность, профили зала (свёрнуто), боль/флаги, экспорт/библиотека | Всё, включая `blockModel`, DUP, cluster, волну (`scope`/`byLift %`), порядок методики, `rpeCap`, `openerSingles`, `deadliftGrip`, `weightClass`, `entryTotalKg`/стратегию, весогонку, `faithful/adapt`, gym profiles, medley per-event, сезон/год/мультипик, сравнение, калибровку, closed-loop |
| Поля: скрыто (сохраняется в state) | `methodology`, `dupMode`, `intensityTech`, `volumeWavePct/scope/waveMode/waveByLift`, `blockModel`, `rpeCap`, `deadliftGrip`, `weightClass`, `taperWeeks` (если не peaking), стратегия попыток/entry total, `attemptsFromForecast`, `femalePhaseMode`, `mastersVolPct`, `weakPoints`, чек-ин, `outsideEnabled`, gym profiles, medley, весогонка, год/сезон | Pro-параметры: `DUP`/cluster/волна/порядок/`blockModel`/`rpeCap`/`openerSingles`/`deadliftGrip`/`weightClass`/`entryTotalKg`/весогонка/`faithful-adapt`/gym profiles/medley per-event/сезон/год/мультипик/сравнение — свёрнуто или доступно через «Показать все настройки» (→ Про) | — (всё на виду) |
| Инструменты | Только 5–8 ключевых: выбор пути A/B, 4 селекта (спорт/цель/уровень/недели×дни), safety-скрин, кнопка «Собрать план», «Почему?» в плане, экспорт из `PlanView` | Базовые + рекомендуемые: заготовки `base`/`pro` (с видимым дисклеймером и подтверждением), сплит-рекомендация, слабые точки, чек-ин, чек-лист готовности, боль/флаги, библиотека/печать/CSV/XLSX/ICS; closed-loop/калибровка/сравнение — свёрнуто, но safety-блок closed-loop видим всегда | Все: `faithful/adapt`, `blockModel`, DUP, cluster, волна scope/byLift %, `rpeCap`, `openerSingles`, `deadliftGrip`, `weightClass`, entry total/стратегия попыток, весогонка, gym profiles, medley per-event, сезон/год/мультипик, экспорт для тренера (`buildCoachPackageHtml`, `plan-io:978`), сравнение (`compareSSPlans`), калибровка (`pmCalibration`), closed-loop |
| Пояснения | Короткие факты-чипы (≥12px) + кнопка «Почему?» → лист/диалог: L0 3 тезиса, L1/L2 одной строкой, L3 «что/зачем» + бейдж уровня, L4 короткая формула веса (1–2 шага), L5 бейдж + «подробнее» | Свёрнутые карточки с видимым summary (`PlanView` `ex-why` + новый «Как посчитан вес?»), методика/гид/глоссарий свёрнуты; L5 раскрывающийся | Развёрнуто: L0–L5 с источниками/`evidence`, «как посчитано» по шагам, все строки rationale, альтернативы с причинами, ограничения/пробелы, план-коуч с источниками |
| Уровень `level` | Влияет только на движок/дефолты (и гейты: `bulgarianGate`, `ta-readiness`); не скрывает пояснения «снисходительно» | То же | То же; «Про» доступен и новичку (с честными предупреждениями движка) |
| `enhanced` / ПЭД | Никаких вопросов о дозах; если `level=enhanced` или в профиле есть вещества — видимая строка «ПЭД-контекст: дозы не назначаются/не спрашиваются; объём по препаратам не меняется (`mrvMult = 1.00`) — только предупреждения/дисклеймер/красные флаги (экспертный/эвристический уровень)» | Существующая `ped-honesty-note` (`Constructor:6013-6017`), без полей доз | Расширенный ПЭД-контекст и предупреждения/источники без дозирования (см. `TA-PLANNER-PED-LAYER-2026-12-21.md`); сырой `details` не выводится |
| Экспорт / печать | Действия в `PlanView` (печать/CSV/XLSX/ICS/дайджест); если `snapshot.workMode` есть — строка «собрано в режиме: Быстрый» + сводка дефолтов | Полный шаг «Экспорт» (библиотека, год/сезон, печать, CSV/XLSX/JSON/ICS/Telegram) | То же + «Экспорт для тренера» (`buildCoachPackageHtml`), «Пояснения» в печати/XLSX (см. §3.5) |

**Кому что показываем (связь с `level`).**

- **Новичок** (`beginner`): рекомендуется «Быстрый» (или «Обычный»); в «Быстром» на «Старт» — подпись
  «новичкам обычно подходит Быстрый; Обычный/Про можно включить в любой момент». В ТА + beginner движок
  вызывает `assessBeginnerReadiness` (`builder:526-529`; `ta-readiness:23-53`) и выдаёт `stage: power_only`
  при неотмеченных элементах; пояснение L0/L2 обязано показать это словами (не прятать). DUP для beginner
  движок не применяет (`dup:38-40`) — пояснение пишет «DUP не применён: уровень beginner» (`dup:38-40`), а
  не молчит.
- **Атлет** (`intermediate/advanced`): «Обычный» по умолчанию; «Про» — когда нужны цикл/сезон/сравнение или
  полный контроль волны/DUP.
- **Тренер**: «Про» + «Инструменты» + печать/XLSX «Пояснения» + `buildCoachPackageHtml`; все источники и
  ограничения на виду. «Про» не требует `advanced`; `enhanced` не «прячет» ПЭД-контекст, а показывает его
  честно (без доз).

### 2.4. Дефолты и «рекомендуемые значения» по режимам

**Существующие дефолты хука** (`hook:123-332`, `Constructor:1184-1250`) — основа «Быстрого» и «Обычного»:

| Поле | Дефолт (источник) | Быстрый | Обычный | Про |
|---|---|---|---|---|
| `mode` | ключ `he_strength_sport_mode` (`weightlifting|strongman`) или `weightlifting` (`hook:124-137`) | виден, ред. | виден, ред. | виден, ред. |
| `goal` / `level` | `strength` / `intermediate` (`hook:138-139`) | виден, ред. | виден, ред. | виден, ред. |
| `weeks` / `daysPerWeek` | `8` / `3` (`hook:140-141`), клампы 2–16 / 2–6 (`builder:144-149`) | виден, ред. | виден, ред. | виден, ред. |
| `focus` | `null` (`hook:142`) | скрыт (null) | виден | виден |
| `methodology` | `compound_first` (`hook:143`) | скрыт (дефолт) | скрыт/свёрнут | виден |
| `dupMode` | `off` (`hook:144`) | скрыт (off) | свёрнут (off) | виден |
| `intensityTech` | `none` (`hook:145`) | скрыт (none) | свёрнут | виден |
| `volumeWavePct` / scope / mode / byLift | `0` / `all` / `all` / `0` (`hook:147-150`, `Constructor:1217-1224`) | скрыт (0) | свёрнут (0) | виден |
| `autoDeload` / `conditioningDay` | `true` / `true` (`hook:317-332`) | дефолт true, показать в сводке | свёрнуто (true) | виден |
| `taperWeeks` | `normalizeTaperWeeks(boot, 1)` = `1` (`hook:286`) | дефолт (для peaking/даты), в сводке | виден на «Атлет» | виден |
| `blockModel` | `strong5` (`hook:310-316`) | скрыт (strong5) | свёрнут | виден |
| `rpeCap` / `deadliftGrip` | `9.5` / `overhand` (`hook:295-309`) | скрыты | свёрнуты | видны |
| `cycleId` / `cycleMode` | `''` (ключ `he_ss_cycle_v1`, `hook:195-201`) / `faithful` (`hook:202-208`) | Путь A: карточка → `cycleId` + `faithful`; иначе `''` | рекомендации + `faithful` | полный каталог + `faithful/adapt` |
| `weightClass` | `''` (авто по весу) (`hook:288-294`) | скрыт (авто) | авто | явно |
| `attemptsFromForecast` | `null` → эффективно `!!competitionDate` (`hook:244-253`) | скрыт | виден на «Атлет» (при дате) | виден |
| `contestStrategy` | `balanced` (`hook:365`) | дефолт (если strongman) | виден (strongman) | виден |
| `femalePhaseMode` / `mastersVolPct` | `off` / `0` (`Constructor:1212,1216`) | скрыты (off/0); при `sex=female`/`age≥35` — скрининг-подсказки в сводке | свёрнуты | видны |
| `weakPoints` / чек-ин | `[]` (`hook:376`) / `3` по 5 полям (`Constructor:1184-1193`) | скрыты ([]) | видимы на «Качество» | видны |
| `workMax` | `{...SS_DEMO_WORKMAX_SEEDS, ...boot}` (`hook:161-163`; сиды `wizard-nav:220-229`: backSquat 120, deadlift 160, snatch 70, cleanJerk 90, overheadPress 60, yokeWalk 200, farmersWalk 140, atlasStone 100) | ключевые ПМ по виду спорта (`wizard-nav:335-353`), статус «свой/демо» по `demoWorkMaxKeys` (`wizard-nav:303-316`) | «Рабочие максимумы» на «Атлет» | то же + LVP-калибровка |
| `startDate` / `sessionTime` | понедельник текущей недели (`hook:122,185-192`) / `morning` (`hook:254-256`) | старт показан, пик опц. | видимы | видимы |
| `equipment` / `injuries` / `mobility` | `[]` (нормализация `hook:167`) / `[]` / `[]` (`hook:168-171`) | **явное подтверждение** оборудования и травм на «Сборке» | видны на «Качество» (профили зала свёрнуты) | видны |
| `outsideEnabled` / `outside` | `false` / `defaultOutsideLoadFor(mode)` (`hook:174-175`) | скрыт (false; если включён ранее — в сводке «учтено») | виден на «Вне зала» | виден |
| `bodyweight`/`age`/`sex` | `80`/`30`/`male` (`hook:176-178`) | скрыты (в сводке как дефолт) | видимы | видимы |
| `weightCutKg`, `entryTotalKg`, `wlCategoryKg`, `meet2/3` | `''`, `''`, `0`, `''` (`Constructor:1228-1233`, `hook:235-240`) | скрыты | только базовая тактика попыток/entry total при дате | все видны |

**Пресеты быстрого старта** (`wizard-nav:551-595`) остаются в «Обычном» и «Про» как «Заготовки параметров»
(в «Быстром» кнопки не показываются — там есть Путь A). Обязательные исправления честности:

- `quickStartNote(p.id)` выводится **видимым текстом** рядом с кнопками (не только `title`/`aria-label`,
  `Constructor:3690-3691`): «Заготовка параметров (не рекомендация)…».
- Если применение пресета изменит не-дефолтные `weeks`/`days`/`cycleId` (или выбранный цикл), показывается
  inline-подтверждение (в стиле `resetAsk`, `Constructor:3723-3758`, без `window.confirm`): «Перезаписать
  недели/дни/цикл? ПМ, даты, травмы, оборудование не меняются».
- Пресет `base` не заменяет Путь A и не «улучшает» безопасность: он только меняет параметры
  (`Constructor:3462-3480`), ПМ/даты/травмы/оборудование не трогает.

**Сводка «Что учтено / Что взято по умолчанию»** (обязательна в «Быстром» перед кнопкой «Собрать план»;
полезна в «Обычном»; в «Про» — сворачиваемая):

- вычисляется на клиенте из текущего состояния и будущего `input` (`workModeDefaultSummary(input)`), без
  изменения плана; показывает: вид спорта/цель/уровень/недели/дни, сплит-рекомендацию, цикл (Путь A) +
  «цикл задаёт недели/дни» (как `Constructor:4072-4077`), оборудование, травмы/исключения (кол-во/«нет»),
  даты (старт/пик), ПМ (свои/демо-ключи), «по умолчанию: DUP выкл, волна 0, база первой, авто-делод вкл,
  …», активные гейты (женский скрининг, мастера, готовность новичка IWF L1, болгарский гейт), вне зала
  (если включён), ПЭД-контекст (если enhanced/вещества — «дозы не назначаются»).
- «Что взято по умолчанию» = поля, равные дефолтам режима (см. таблицу); всё, что пользователь изменил
  (в т.ч. ранее в «Про» и затем понизил режим), попадает в «учтено/изменено вами».
- **Демо-ПМ:** существующий баннер `data-ss="demo-banner"` (`Constructor:3594-3602`) и подтверждение
  «Понимаю, что план на демо-весах» (`Constructor:3603-3623`, ключ `he_ss_demo_ack_v1`) сохраняются; в
  «Быстром» баннер показывается и в сводке до сборки (демо-ключи — `demoWorkMaxKeys(workMax,
  userWorkMaxKeys)`), и в плане; `usedPlaceholderWorkMax` (`pool:711-729`, `builder:1888`) остаётся
  источником истины для placeholder-фолбэков 60/80/100/120.
- **Сводка не заменяет гейты:** `bulgarianGate`, `buildSSReadinessChecks`, `scaleUpGateSS`, демо-подтверждение
  и safety-блок `PlanView` работают как сейчас; «Быстрый» не делает исключений.

### 2.5. Потоки и UX

**Переключатель.** В шапке конструктора (`PLANNER_HEAD_BAR`, `Constructor:3672-3722`) сразу под заголовком
или в строке шапки: `data-ss="work-mode"`, `role="group" aria-label="Режим работы мастера"`, три кнопки
`<button type="button" data-ss="work-mode-quick|normal|pro" aria-pressed={workMode===id}>`. Выбор
сохраняется (черновик + состояние), **план не пересобирается** и не мутирует. Выбор `role="group"` +
`aria-pressed` (а не `role="tablist"`): все три режима показывают одну и ту же панель контента, а не
отдельные tabpanels; `aria-pressed` уже используется в зоне (например, чипы режимов `StrengthCyclesGuideCard`,
тест `ta-cycles-guide-ui-2026-12.test.tsx:166-171`) и одинаково работает в APK/WebView без roving-tabindex.
Активное состояние — не только цвет: акцентная рамка/фон + текст, `aria-pressed="true"`. Каждая кнопка —
`minHeight: 44`, `type="button"`, без нативных контролов.

**Неразрушающее переключение.**

- **Upgrade** (`quick → normal/pro`, `normal → pro`): раскрывает недостающие шаги/поля; введённые значения
  не меняются; в «Про» становятся доступны переключатель `faithful/adapt` и прочие инструменты. Ничего не
  пересобирается; существующий план остаётся как есть (его `inputSnapshot.workMode` — провенанс сборки, а
  не текущий UI-режим).
- **Downgrade** (`pro → normal/quick`, `normal → quick`): скрывает поля, **значения остаются в state** и
  продолжают применяться при следующей сборке. Если среди скрытых есть не-дефолтные (например,
  `dupMode !== 'off'`, `volumeWavePct > 0`, `blockModel !== 'strong5'`, `rpeCap !== 9.5`,
  `deadliftGrip !== 'overhand'`, `methodology !== 'compound_first'`, `intensityTech !== 'none'`,
  `outsideEnabled`, `cycleMode !== 'faithful'`, `femalePhaseMode !== 'off'`, `mastersVolPct > 0`,
  `weightCutKg`, `weakPoints.length > 0`, `taperWeeks !== 1`, `entryTotalKg`) — показывается немодальный
  баннер `data-ss="hidden-settings-notice"` (`InfoBanner tone="info"`, `role="status"`):
  «Скрыто, но продолжает действовать: DUP heavy_light · волна ±10% по лифтам · цикл …» + кнопки «Показать
  все настройки» (→ `pro`) и «Понятно» (закрыть до следующего переключения). Сброса значений нет.
- **«Из Быстрого в Обычный/Про»:** в «Быстром» после сводки — кнопка «Показать все настройки» (ведёт в
  «Про», `data-ss="quick-show-all"`); переключатель в шапке доступен всегда. В «Обычном» — «Показать все
  настройки» → «Про».
- **Первый вход:** карточка онбординга (см. §2.2); после выбора — сворачивается; выбор режима в шапке
  остаётся.

**Deep-link.** `?ssMode=quick|normal|pro` не обязателен в этой итерации (P3, опционально): если делать —
только валидные значения, приоритет ниже черновика, не писать в план. В задачах цикла не требуется.

**390 / 1440.**

- 390×844: переключатель — `display:grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap:6px`, кнопки
  full-width, `minHeight:44`, `fontSize:12`, подписи в одну строку; при ширине контейнера < 300px — столбец
  (media/`flex-wrap`). Онбординг-карточки — один столбец. Сводка — вертикальный список строк «label: value».
  `PlanView` уже проходит проверку переполнения `[data-ss="root"]` на 390px (`e2e/ta-planner-smoke.mjs:65-110`);
  новые `data-ss`-узлы (переключатель, онбординг, сводка, диалог «Почему?») добавить в тот же прогон.
- 1440×900: переключатель inline в шапке (сегмент-контрол), онбординг — 3 колонки, диалог «Почему?» —
  центрированное окно `max-width: 720px`, лист дня/недели — две колонки (summary слева/детали справа) без
  горизонтального скролла. Визуальные токены/классы — по `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`
  (`kit-*`, `ss-apk-sheet`, kit-контролы, 44px).

**A11y и маркеры состояний.**

- Переключатель: `role="group"`, `aria-pressed`, `aria-label="Режим работы: Быстрый"` и т.п., `minHeight:44`.
- Онбординг: `role="group" aria-label="Выберите режим работы мастера"`, 3 `button type="button"`,
  `data-ss="work-mode-card-quick|normal|pro"`, после выбора — `aria-live="polite"` статус через существующий
  `msg` (`role="status"`/`aria-live="polite"`, `Constructor:3940-3942`).
- `data-ss`-маркеры: `work-mode`, `work-mode-quick|normal|pro`, `work-mode-onboarding`,
  `work-mode-card-*`, `quick-safety`, `quick-safety-equipment|injuries|dates`, `quick-safety-ack-*`,
  `quick-summary`, `quick-summary-*`, `quick-show-all`, `hidden-settings-notice`; у шагов сохраняются
  существующие `data-ss` (новый `tools` — `data-ss="tools-card"`/`data-pane="tools"`).
- Кнопка сборки в «Быстром»: `data-ss="build"` сохраняется; при неполных подтверждениях — `disabled` +
  видимая причина (`data-ss="quick-safety-missing"`, `role="status"`), не только `title`.
- Диалог «Почему?»: `role="dialog" aria-modal="true"`, focus-trap через существующий `trapDialogTab`
  (`StrengthUI:1020-1041`) и `useSsDialogA11y` (`StrengthUI:1047-1071`, нужно экспортировать хук или вынести в
  общий модуль), Escape закрывает, фокус возвращается на кнопку-триггер.
- Все тексты — по-русски; плюрализации — через существующие `ru-plural`/`ruCount`; без mojibake (U+FFFD).

### 2.6. Данные, движок и совместимость

| Слой | Изменение | Совместимость / проверка |
|---|---|---|
| Типы | `StrengthSportWorkMode` + `workMode?: StrengthSportWorkMode` в `StrengthSportInput` (`types`); optional `decisionTrace?` — см. §3.3 | Additive; legacy-объекты без поля валидны; `npm run type-check` |
| Черновик/состояние | `workMode` в `he_ss_wizard_draft_v1` и `he_ss_wizard_state_v1`; UI-поле `quickSafetyAck` в черновике (не в `StrengthSportInput`) | `v:1` совместим; неизвестное/битое → `normal`; старые черновики читаются; удаление ключей не требуется |
| Движок | `builder`/`cycle` **не читают** `workMode`; спред `snap` (`builder:1782`, `cycle:1327-1336`) переносит его в `inputSnapshot`; `rationale`/формулы/`plan.id` не зависят | Guard-тест: одинаковый `input` с `workMode:'quick'` и `'pro'` → одинаковые `weeksData`, `weeklyBudget`, `rationale`, `validation`, `usedPlaceholderWorkMax`, `rationale`, а также одинаковые `plan.id`/`inputSnapshotHash` (`workMode` исключён из канонизации входа — не входит в hash/id и не влияет на контент); различие только в `inputSnapshot.workMode` |
| Сравнение/библиотека/replan | `compareSSPlans` читает только сводные поля сторон (`plan-library:342-378`); replan/калибровка/derived/finalize/plan-edit/replace `workMode` игнорируют | Существующие тесты `compareSSPlans`/replan/библиотеки не меняются; добавить тест «план из quick и normal с одинаковым input сравниваются как равные (delta 0)» |
| План-IO/экспорт | `exportPlanJson` (`plan-io:284-299`) отдаёт план как есть (поле внутри `inputSnapshot` — additive); `convertPlanWeights` сохраняет спредом (`plan-io:237-257`); импорт старого JSON без поля — `normal`; CSV 16 колонок (`export:161+`) не меняется; печать/XLSX — только метаданные/секция «Пояснения» (§3.5) | Golden-тесты печати/CSV/XLSX: без `workMode` выход байт-в-байт прежний; с `workMode` отличается только добавленной метастрокой/секцией |
| Восстановление снапшота/хаба | `applyPlanSnapshot`/хаб `he_strength_sport_mode` продолжают работать; `workMode` из черновика не перетирает план; импорт плана не обязан менять UI-режим | Тесты `constructor`/`use-strength-sport-wizard` |
| Нормализация | `normalizeSsWorkMode`: только точные `quick|normal|pro`, иначе `normal`; `parseSsWizardDraft` не бросает на мусоре | Unit-тесты на мусор/регистр/пустые значения |

**Важно про детерминизм.** Планировщик детерминирован по контенту, но `builder` читает `he_hrv_log` из
`localStorage` на этапе сборки (`builder:554-569`). Это существующее поведение: тест «режим не меняет план»
должен фиксировать одинаковое окружение (или одинаковый `localStorage`) и сравнивать контент плана после
сборки; движок пояснений (§3.3) `localStorage` **не читает**.

### 2.7. Риски «Быстрого» и меры

| Риск | Мера | Проверка |
|---|---|---|
| Пропуск травм/оборудования/дат в Быстром | Обязательный мини-скрин на шаге «Сборка»: 3 явных подтверждения (`quickSafetyAck.equipment/injuries/dates`) + показ значений в сводке; без них `build` disabled с видимой причиной. Сброс подтверждения при изменении соответствующего поля. Гейты движка (`filterByInjury`, `filterPool`, `gentleFactor`, `phaseForDate`) работают по введённым значениям | UI-тесты: disabled до acks; после acks — сборка; значения попадают в `inputSnapshot`; `usedPlaceholderWorkMax`/`injuries`/`equipment` в плане соответствуют вводу |
| Молчаливые демо-ПМ | Существующий баннер `demo-banner` + подтверждение `he_ss_demo_ack_v1`; в Быстром — демо-ключи в сводке до сборки; `usedPlaceholderWorkMax`/`SS_DEMO_WORKMAX_SEEDS` не маскируются | Тест: `workMax` из сидов без `userWorkMaxKeys` → баннер и демо-ключи в сводке; экспорт без ack заблокирован как сегодня |
| Проскочить болгарский гейт через Путь A | Карточки Пути A строятся из `rankedCycles` с `blocked`; `bulgarianGate` требует `advanced/enhanced`, `<50`, `cycleConsent`, ACWR не caution/dangerous (`selector:42-50`). В Быстром заблокированные карточки не выбираются (или показываются с причиной и без кнопки) | UI-тест: beginner/ACWR caution → болгарский цикл недоступен; consent-переключатель в Быстром отсутствует; `cycleId` заблокированного не ставится |
| Весогонка/женский скрининг/мастера/новичок IWF L1 «исчезли» при понижении режима | Down­grade не сбрасывает значения; баннер «скрыто, но действует» перечисляет `weightCutKg`, `femalePhaseMode≠off`, `mastersVolPct>0`, `beginnerReadiness`, `cycleMode≠faithful` и др.; в Быстром сводка показывает активные гейты и подсказки (`female` prompts, `masters`, `readiness`, `weightCut` дисклеймер) | UI-тест: задать в Про → переключить в Быстрый → значения в state, баннер содержит поля, сборка даёт те же `inputSnapshot` (кроме `workMode`), предупреждения весогонки/женского модуля на месте |
| Боль/красные флаги спрятаны свёрнутой карточкой | В Быстром — обязательный доступ к отметке на «Сборке» + статус; при сохранённых stop/caution `PainCard` раскрывается/поднимается, баннер; `PlanView` `savedPainSafetySS` → `buildClosedLoopAdvice` → `safetyGated` (`PlanView:297-371,1129-1157`) и `safety-override-block` (`PlanView:2250-2340`) не зависят от режима | UI-тесты по всем режимам: сохранённая красная боль → `safety-raise-hint`/`safety-override-block` присутствуют, кнопки повышения/пересборки заблокированы; caution без данных не пропускает повышение (`closed-loop:145-175`) |
| ПЭД-дозирование/раскрытие доз в Быстром/Про | В Быстром нет полей доз; ПЭД-контекст — только строка-честность (если enhanced/вещества профиля); в Про — расширенный контекст без доз; сырой `details` из `ped:71,76,81` не выводится | Guard-тест: в Быстром нет inputs для `pedDoses`/`courseIntensity`; в тексте пояснений/UI нет строк `mg`/`IU` из `ped.details`; `ped-honesty-note` в Обычном на месте; ссылка на PED-слой |
| «Быстрый» выглядит как обход гейтов | Кнопка сборки блокируется только недостающими подтверждениями мини-скрина; readiness-чек-лист (`buildSSReadinessChecks`, `wizard-nav:368-515`) остаётся на «Сборке» и его предупреждения показываются; safety-блоки `PlanView` видимы; никакого `skipSafety`-флага нет | Тест-матрица «3 режима × гейты»: readiness карточка есть, `safety-raise-hint` при stop есть, демо-баннер есть, болгарский blocked есть; экспорт демо-ack; отсутствие новых обходных пропов |
| Потеря доверия к перезаписи пресетами | Видимый дисклеймер `quickStartNote` + подтверждение перезаписи недель/дней/цикла (не ПМ/дат/травм); сообщение `msg` остаётся | UI-тесты: клик по `quick-pro` при не-дефолтных неделях → подтверждение; отмена ничего не меняет; подтверждение меняет ровно поля патча (`wizard-nav:578-593`) |
| Скрытые настройки после downgrade | Баннер со списком не-дефолтных скрытых полей + кнопка «Показать все настройки»; сводка «что учтено» | UI-тест: после `pro → quick` баннер перечисляет `DUP`/волну/цикл; state не изменился; план не изменился |

**Метрики/аналитика (локально, без сети и PII).** Опционально (P3): счётчики в `localStorage` (например,
`he_ss_workmode_metrics_v1`, без имён/весов/травм): число открытий «Почему?» по уровням, число полей,
принятых по умолчанию в Быстром (`defaultCount` из сводки), число завершённых мини-скринов, распределение
`workMode`. Назначение — проверять, что сводка дефолтов реально читается, а «Почему?» открывают. Внешних
аналитических SDK не добавлять; при отказе хранилища — тихо пропускать.

### 2.8. Задачи `TP-M-…`

> **Синхронизация с каноном (21.12.2026).** Каноническая очередь выполнения — волны W1–W9 в `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md`
> (именно она задаёт владельцев общих файлов; C-1/C-2 — W1C P0, E2-ui разнесён на W5A/5B/5C и т.д.). Таблицы волн в этом документе —
> исходная раскладка задач по потокам; канонические имена: `workMode: quick|normal|pro`, `data-ss="work-mode-quick|normal|pro"`.

Формат: ID · приоритет · файлы → что сделать → acceptance/проверки.

- **TP-M-1 · P0 · Типы, нормализация, хранение, онбординг, переключатель.**
  Файлы: `types` (`StrengthSportWorkMode`, optional `workMode` в `StrengthSportInput`), `wizard-nav`
  (`normalizeSsWorkMode`, `visibleStepsForWorkMode`, `SS_STEPS` + `'tools'`, `resolveSsOpenStep`),
  `hook` (`workMode` state + `WizardPersisted` + персист), `Constructor` (черновик: чтение/запись/валидация
  `workMode`; онбординг-карточка; переключатель; `stepList`/`stepIndex` по видимому списку; `Step` union),
  тесты `use-strength-sport-wizard.test.tsx`, `strength-sport-wizard-nav` unit, новый UI-тест режимов.
  → Acceptance: legacy без поля = `normal`; мусор → `normal`; draft/state roundtrip; онбординг только при
  отсутствии выбора; переключение не мутирует план/state; `data-ss`-маркеры; 44px; `aria-pressed`.
  → Проверки: `npm run type-check`, `npm run test:ta`, `npm run verify:apk-design`.

- **TP-M-2 · P0 · «Быстрый»: 3 шага, Путь A/B, обязательный мини-скрин, сводка «учтено/по умолчанию».**
  Файлы: `Constructor` (видимые шаги quick: `params` «Старт» / `split` «Сборка» / `plan`; блок safety-скрина
  с `quickSafetyAck` в state+черновике; карточки Пути A из `rankedCycles`; сводка `quick-summary`; кнопка
  `quick-show-all`; `disabled`+причина на `build`), возможно новый `StrengthQuickSafetyCard.tsx` (только
  если разгружает Constructor), тесты `__tests__/ta-work-modes-ui.test.tsx`, e2e quick-сценарий.
  → Acceptance: без 3 подтверждений сборка недоступна; подтверждения сбрасываются при изменении
  оборудования/травм/дат; демо-баннер и демо-ключи в сводке; заблокированные циклы не выбираются; ввод
  уходит в `inputSnapshot`; readiness-чек-лист виден; ПЭД-доз нет; «Показать все настройки» → `pro`.
  → Проверки: `npm run type-check`, `npm run test:ta`, `npm run verify:apk-design`,
  `node e2e/ta-planner-smoke.mjs`.

- **TP-M-3 · P0 · Safety-видимость во всех режимах.**
  Файлы: `Constructor` (в `quality` и в quick «Сборка»: `PainCard` раскрывается/поднимается при сохранённых
  stop/caution; helper чтения `SS_PAIN_LOG_KEY` без дублирования порогов), `PainCard` (опциональный prop
  `forceOpen`/`summary` уже есть; не менять тексты/пороги), `PlanView` — только тесты (логика гейта не
  трогается: `savedPainSafetySS`, `safetyGated`, `safety-override-block`). Тесты по 3 режимам.
  → Acceptance: сохранённая красная/жёлтая боль → карточка раскрыта и видимый баннер; в `PlanView` всех
  режимов `safety-raise-hint`/`safety-override-block` присутствуют; `safety` гейт не ослаблен ни в одном
  режиме; `closed-loop` caution без данных по-прежнему блокирует повышение (`closed-loop:145-175`).
  → Проверки: `npm run test:ta`, `npm run type-check`.

- **TP-M-4 · P1 · Матрица «Обычный» / «Про», шаг «Инструменты», upgrade/downgrade.**
  Файлы: `Constructor` (Normal: продвинутые секции свёрнуты; `defaultOpen` по режиму; Pro: развёрнутые
  L0–L5 и `tools`-пейн; баннер `hidden-settings-notice`; «Показать все настройки»), `wizard-nav`
  (`visibleStepsForWorkMode`, `resolveSsOpenStep('tools')`), `StrengthSportPlanView.tsx` (опциональный
  `workMode`-проп для глубины, без изменения расчётов; safety-блоки не скрываются), тесты.
  → Acceptance: Normal = текущие 7 шагов/подписи; Pro = 8 шагов + инструменты; upgrade/downgrade не теряет
  state и не пересобирает план; скрытые не-дефолтные значения перечислены; safety-блоки `PlanView` видны
  во всех режимах; e2e normal-сценарий не меняется.
  → Проверки: `npm run type-check`, `npm run test:ta`, `npm run verify:apk-design`,
  `node e2e/ta-planner-smoke.mjs`.

- **TP-M-5 · P1 · Честность заготовок `base`/`pro`.**
  Файлы: `Constructor` (кнопки заготовок → секция «Заготовки параметров» с видимым `quickStartNote`;
  подтверждение перезаписи недель/дней/цикла; в Quick кнопки скрыты), `wizard-nav` (при необходимости
  helper `quickStartChangesDestructive(patch, current)`), тесты.
  → Acceptance: текст «Заготовка параметров (не рекомендация)…» виден в DOM (не только `title`); отмена
  подтверждения не меняет state; подтверждение применяет ровно патч; ПМ/даты/травмы/оборудование не
  меняются; `quick-base`/`quick-pro` отсутствуют в Quick.
  → Проверки: `npm run test:ta`, `npm run type-check`.

- **TP-M-6 · P1 · Метаданные `workMode` в печати/XLSX/JSON (без влияния на план).**
  Файлы: `export` (строка «режим мастера» в шапке/сводке печати и XLSX при наличии
  `inputSnapshot.workMode`; CSV не трогать), `plan-io` (проверка сохранения поля при конвертации/импорте —
  тестами; при необходимости ничего не менять), тесты `print.test.ts`/export.
  → Acceptance: legacy-план без поля — golden-вывод байт-в-байт; с полем — отличается только метастрокой;
  `compareSSPlans`/replan/derived не видят разницы; JSON round-trip сохраняет `workMode`.
  → Проверки: `npm run test:ta`, `npm run type-check`.

- **TP-M-7 · P2 · Локальные счётчики режимов и e2e-матрица.**
  Файлы: `hook`/`Constructor` (опциональные локальные счётчики), `e2e/ta-planner-smoke.mjs` (quick- и
  pro-прогоны + overflow 390/1440), новый тест-файл режимов.
  → Acceptance: счётчики не бросают при отказе хранилища, не содержат PII/весов; e2e покрывает quick
  (онбординг → acks → сборка → демо-баннер → «Почему?» → Escape) и сохраняет normal-сценарий.
  → Проверки: `node e2e/ta-planner-smoke.mjs`, `npm run test:ta`.

---

## 3. Детализированные пояснения «почему это здесь»

### 3.1. Текущее состояние: что уже есть и где пробелы

| Уровень | Что уже есть | Пробелы / дефекты | `file:line` |
|---|---|---|---|
| **Упражнение** | `WHY`: 99 записей `what/why/mistakes` + `EXTRA_TECHNIQUE` 14; `exerciseWhy(id)` → `{what,why,technique,mistakes,order,progression,source,family}`; 8 семейств. Инструкции: 99 id, 24 поля (`steps/cues/mistakes/equipment/alternatives/safety/stretch/peak/mmc/tempo/order/progression/restSeconds/planTempo/biomech/targetMuscle/source/evidence`); `getExerciseInstructions`; профиль техники, cue-library 28 записей; альтернативы по паттерну/группе; `alternativesFor` — имена без причин | `source` задан **на семейство**, не на упражнение (`why:337-346`); `biomech` 31/99, `targetMuscle` 22/99 (PAR-2); generic-шаблон для неизвестных id (`instr:779-806`); **`plate_pinch`/`dead_hang` отсутствуют в `SS_EX_META`/`WHY`** → generic; `sandbag_carry` подпись не совпадает с каноном; нет «почему это упражнение в этом слоте / почему не альтернатива»; `TechniqueCard` в `PlanView` свёрнут (`defaultOpen:false`) | `why:22-260,337-346,371-389`; `instr:59-99,105,115-127,620-639,718-806,846-857`; `finalize:792-879,1092-1176`; `pool:839`; `why:233`; `TechniqueCard:314-321`; `PlanView:6029` |
| **День** | `StrengthSportSession`: `day, week, sessionTag, date, time, character, focus, exercises, durationMin`; `SS_TAG_MUSCLES` (11 тегов) и `SS_SESSION_FOCUS` (11 строк); `character` в делод-неделе `'лёг'`; `focus` — мышцы строкой; `cond_day` добавляется билдером; медли/контест-комменты (`Medley:`) | Нет текста «почему день на этой позиции/в этой точке недели»; `focus` — просто список мышц; нет объяснения связи с усталостью/вне зала/ACWR; `SS_SESSION_FOCUS` нигде не выводится в план-объяснения | `types:326-337`; `day-types:6-35`; `builder:1329-1348,1415-1423`; `cycle:1057-1067`; `pool:1161+` |
| **Неделя / мезоцикл** | `StrengthSportWeek`: `phase, phaseTitle, volumeTag, deload, taper, sessions, totalSets, totalTonnage`; `rationale` строки про волну/делод/тейпер/мастерс/женский модуль; Gantt фаз и кривая объёма в `PlanView`; аудит объёма/INOL | `volumeTag` есть только при включённой волне (`builder:1479-1489`); нет структурированного «почему эта фаза сейчас» (фаза из `phaseForWeek`/`phaseForDate` + авто-делод); Gantt свёрнут; rationale строки не привязаны к неделе и без источника | `types:339-354`; `builder:740-781,1439-1526,1539-1583`; `plan-coach`; `PlanView:2578-2614`; `progress:159-258` |
| **План** | `rationale` (41 `push` в `builder` + строки `cycle`), `weeklyBudget`, `inputSnapshot`, `validation`/`buildWarnings`, `usedPlaceholderWorkMax`, `readiness/masters/female/autoregulation/forecast/volumeAudit/inolAudit/ratioWarnings`, Plan Coach (17+ шаблонных id + динамические, у каждого `source`), `ta-methodology` 9 принципов, `methodology-guide` 10 секций/36 пунктов/9 evidence-строк, `glossary-pro` 53 термина + 10 FAQ, `StrengthGlossaryCard` 37+8, `ta-rules` 8 секций/32 пункта, `sm-event-playbook` 38 ивентов, `sm-cue-pack` 18 тегов + 16 фаз + conditioning, `evidence.ts` 9 тегов с PMID; печать — rationale, методика, what/why, evidence-блок; XLSX 3 листа | В `PlanView` rationale только первые 3 строки; в печати все строки под подписью «Бюджет:» (`export:553`) без источников; `rationale`-строки не имеют `evidence`/уровня; методика/коуч/глобусы свёрнуты (`PlanView:2536-2576`; `Constructor:6326-6337,6942`); evidence-блок печати перечисляет фикс. 5 тегов + авторегуляцию, а не использованные в плане; `weeklyBudget` не раскладывается в UI по множителям; `details` ПЭД нигде не показывается (и не должен дозироваться) | `builder:494-513,597-609,658-724,1782,1859-1889`; `plan-coach:93-531`; `ta-methodology:23-115`; `evidence:28-93`; `PlanView:2514-2576`; `CoachCard:94-104`; `export:425-453,475-576,646-785` |
| **Сет / вес** | В `PlanView`/`Runner` — числа веса/повторов/RIR/дистанции/капа и `warmupSets`; в движке — детерминированная цепочка (`resolveStrengthSportWeight`, `pctForSS`, `pmForWeek`, DUP, тейпер/делод, RPE-cap, gentleFactor); `ex-why`/`ex-why-short` показывают what/why/technique/order/progression без веса | Вес нигде не объясняется: «как получилось 90 кг» отсутствует; нет разметки «ручная правка» относительно расчёта; в `PlanView` `ex-why-short` 11px, `ex-why` 11px (строка источника 10px); `ex-why` не содержит источник уровня/evidence; секции-подсказки 10.5px/`opacity:.72` | `PlanView:3988,4194-4206,5153-5186,5194-5381`; `Runner:187-188,1336,1434`; `pool:1082-1133`; `StrengthUI:1074-1084,1118-1122` |
| **Источник / доказательность** | `evidence.ts`: 9 тегов (`VBT20, ACWR, HRV, E1RM, TAPER, WEIGHT_CUT, POSE, BAR_PATH, OPENER`) с `source/design/level/note` и `evidenceTagText`; `EVIDENCE_LEVEL_RU`; используются в `TA-аудите`, методике, cue, playbook, печати, авторегуляции; `instr` имеет `KNOWN_EVIDENCE`/`GENERIC_EVIDENCE` с явным `expert`/`heuristic` | Теги не привязаны к конкретным назначениям (вес/доля/волна/порог) в UI плана; rationale-строки и hint-подсказки без источника; generic/expert-источники не выделены визуально в карточках упражнений; новые PMID не нужны и не добавляются | `evidence:13-93`; `instr:108-127`; `autoreg:88-94`; `TaAuditCards`; `PlanView`; `export:560-576` |

**Сводка фактических дефектов** (детали и решения — §3.7):

1. `plate_pinch`, `dead_hang` инъецируются (`finalize:855-875`), но без `SS_EX_META`/`WHY` → generic-инструкция
   и отсутствие «почему»; в плане они появляются только при хват-сетах >12 и наличии спецснарядов
   (`finalize:794`).
2. `sandbag_carry` в инъекции QL: `name: 'Чемоданная переноска'`, `weight: 32` (`finalize:1145-1163`) против
   «Перенос мешка» (`pool:839`, `why:233`); warning говорит «suitcase carry … (McGill yoke QL compensation)»
   (`finalize:1171`).
3. `source` на семейство (`why:337-346`), не на упражнение; `alternatives` — без причин (`instr:620-639`).
4. Вес/день/неделя/«почему не альтернатива» — без объяснений; rationale без источников; `hint` 10.5px
   (`StrengthUI:1074-1084`) и свёрнутые карточки (`PlanView:2536-2576`; `Constructor:6326-6337`).
5. `biomech` 31/99, `targetMuscle` 22/99 (PAR-2); для остальных — честно `null`/«нет данных справочника».
6. `PLAN_COACH_DISCLAIMER` и `closed-loop` уже честно помечают эвристики/отсутствие РКИ (`plan-coach:57-58`,
   `closed-loop:47-49`) — этот тон сохраняется в L0–L5.

### 3.2. Целевая модель объяснений: уровни L0–L5

**Общая структура узла** (одна на все уровни; см. API в §3.3):

| Поле | Тип | Обязательность | Смысл |
|---|---|---|---|
| `id` | `string` | да | Стабильный детерминированный ключ (`L0:plan`, `L1:w4`, `L2:w1:d1`, `L3:w1:d1:e0:snatch:occ0`, `L4:w1:d1:e0:s0`, `L5:acwr`) |
| `level` | `0..5` | да | L0 план · L1 неделя · L2 день · L3 упражнение/слот · L4 сет/вес · L5 источник |
| `ref` | `{week?, day?, exerciseId?, occurrence?, setIndex?}` | да | Адрес узла в плане |
| `title` | `string` | да | Короткий заголовок (≤ 80 символов) |
| `summary` | `string` | да | Всегда видимый 1–2-строчный ответ «почему это здесь» |
| `details` | `Array<{label, text, kind: 'fact'|'formula'|'source'|'warning'|'gap'}>` | да (≥1) | Раскрываемые детали; `formula` — шаги «как посчитано», `gap` — пробел/нет данных |
| `source` | `string[]` | да, непустой | Ссылки на код/доки репозитория (например, `strength-sport-progression.ts:87-99`); если источника нет — `['эвристика приложения (формула движка)']` или `['источник не указан']` + `uncertainty:'no_data'` |
| `evidence` | `StrengthSportEvidenceTag?` | если применимо | Только тег из `evidence.ts` (или локальный expert/heuristic того же формата со ссылкой на репозиторий), не новый PMID |
| `uncertainty` | `{level: 'expert'|'heuristic'|'low'|'moderate'|'high'|'very_low'|'no_data', note?: string}` | да | Честный уровень/оговорка |
| `dataGaps` | `string[]?` | если есть | Чего не хватает (нет trace, нет записи Lab, нет источника) |
| `handEdited` | `boolean?` | если есть | Значение изменено вручную относительно расчётного (только при валидном trace, см. §3.3) |
| `provenance` | `'trace'|'derived'|'catalog'|'manual'` | да | Откуда взято объяснение |
| `actions` | `Array<{label, target}>?` | опц. | «Что изменить»: `step:params`, `step:athlete`, `replace-exercise`, `pm-calibration`, `open-methodology` и т.п. |

**Уровни и обязательные поля содержания.**

**L0 · План.** Обязательно: вид спорта `mode`, цель `goal`, уровень `level`, `weeks`/`daysPerWeek`, `patternId`
+ имя сплита, провенанс цикла (`cycleId`/`cycleMode` из `inputSnapshot`, если цикл), `weeklyBudget` и его
множители (база уровня; ПЭД `mrvMult` = 1.00 — без доз и без автоматического вклада, см. `PED-LAYER`; лаборатория, питание, восстановление), факторы вне зала/ACWR/
VBT (если переданы), safety-сводка (травмы/оборудование/даты/боль-флаги/активные гейты), ПЭД-контекст,
демо-ПМ/placeholder, `validation/buildWarnings`, карта строк `rationale` с источниками, `workMode`-провенанс
(если есть), ограничения (что не учтено/нет данных). Действия: к шагам, к методике, к Gantt, к ПМ.

**L1 · Мезоцикл / неделя.** Обязательно: `week`, `phase` (и почему: `phaseForWeek`/`phaseForDate`/
`autoDeload`), `volumeTag` (если есть; если волна выкл — честно «не задан»), `deload`/`taper` (вид: внешний
`taperWeeks`, дат-тейпер `resolveSessionDateTaper`, Winwood/WL, toro4, делод; множители объёма/веса/RIR),
фактический объём `totalSets`/тоннаж и как он получен (пайплайн волны/фаза/мастера/бюджет; факт vs
запрошено), почему эта фаза сейчас (позиция в распределении), что изменить (если тяжело/легко). Действия:
Gantt/неделя, чек-ин, «слабая неделя».

**L2 · День.** Обязательно: `sessionTag`, `character`, `focus` (мышцы из `SS_TAG_MUSCLES` + назначение
`SS_SESSION_FOCUS`), порядок дня в неделе и сплит (`schedule` паттерна), дата/время, `durationMin`, связь с
фазой недели (тяж/лёг/памп; в делод — `'лёг'`), outside/ACWR-примечание (если применимо), медли/контест-
комментарий (если есть), safety-заметки (травмы/щадящие ограничения дня). Действия: L1, замена/дублирование
дня (если доступно в режиме).

**L3 · Упражнение / слот.** Обязательно: `role` (primary/accessory), `group`, `pattern`, `character`,
`isCompetitionLift`, `fold`/сокращение, доменное имя; почему выбран слот/упражнение (пул тега
`POOL_BY_TAG`/фильтры `filterByTier`/`filterByInjury`/`filterByMobility`/`selectDiverse`; с trace — точные
`pool/afterFilters/chosen` из `decisionTrace`, без trace — честно «выбран движком из пула; точный ранг не
сохранён»); `exerciseWhy` (`what/why/mistakes/order/progression`) и `getExerciseInstructions`
(`steps/cues/equipment/safety/biomech/targetMuscle` — если `null`, честно «нет данных справочника»);
альтернативы с причинами из `suggestExerciseAlternativesForPlan` (`replace:650+`): «почему не выбрана» —
фильтры оборудования/травм/исключений/паттерна или приоритет; `% ПМ`×вариант и вариант-коэффициент
(`variantPmFactor`, если ≠1), порядок в сессии (`orderByMethod`), темп/отдых (почему такие — `loading.ts`),
риски/щадящий режим (`gentleFactor`), источник/уровень (expert/heuristic; `KNOWN_EVIDENCE`/`GENERIC_EVIDENCE`
для каталога). Действия: «Заменить упражнение», «Техника», «К неделе/дню».

**L4 · Сет / вес.** Обязательно: для каждого упражнения в неделе/дне — цепочка «из чего получился вес» по
реальным правилам движка:
1. `basePmFor(id, workMax)` (`pool:691-693`) + `variantPmFactor(id)` (`pool:743-775`): какой ПМ/фолбэк
   (`basePmFallbackKey`, `pool:700-702`), вариант-коэффициент (если ≠1);
2. `pmForWeek(base, week, input, id)` (`progression:87-99`): `intensityK` (`progression:65-77`: цель,
   ПЭД-контекст без доз, уровень; enhanced без ПЭД = advanced, `progression:74-75`), `LIFT_K_FACTOR`
   (`progression:16-63`), `pmCap` (`79-84`), outside-штраф (`97`), шаг 0.5 кг (`98`);
3. `pct` недели/дня (`loading:56-61`, `PCT_BY_PHASE*` `9-14`; `pctForSS`) и округление 2.5 кг
   (`resolve:1111`);
4. фолбэк спецснарядов (`pool:1112-1116`), female-коэффициенты (`1117-1129`), `gentleFactor` травм
   (`pool:436-...`; `1130-1131`);
5. модификаторы builder: дат-/внешний тейпер (`builder:1040-1095`), делод (`1096-1099`), контест-рампа
   (`1101-1120`), RPE-cap (`1133-1145`), весогонка — объём (`1028-1032`), DUP (`dup:36-175`, метки
   `dupLabel`), интенсив-техника (`strength-sport-intensity.ts:9`);
6. итог: `workSets` (`weight/reps/rir/pct/tempo/restSeconds/dupLabel/opener/distanceM/timeCapS`), `warmupSets`
   (`warmupRampFor`), RIR/RPE (`progression:125-143`), прогрессия недели/следующего шага; «что изменить,
   если тяжело/легко» (RIR/вес/пересборка/калибровка — с честной пометкой «эвристика/не автоправка»);
7. честность: «эвристика приложения» там, где нет источника; «изменено вручную», если `handEdited`;
   «трассировка недоступна» для legacy-планов; **не реконструировать** промежуточные коэффициенты
   догадкой, если их нельзя получить из snapshot/trace/чистых функций. Для bodyweight-упражнений —
   «вес 0 (собственный вес)» (`pool:1089`, `load-model`). Действия: изменить вес/ПМ, калибровка (если режим
   позволяет), «Почему RIR/отдых».

**L5 · Источник / доказательность.** Обязательно: либо `evidence` из `evidence.ts` (`source/design/level/
note`, `evidenceTagText`, `EVIDENCE_LEVEL_RU`), либо локальный `expert`/`heuristic` тег с источником
репозитория (`instr:115-127`), либо `no_data`/«источник не указан»; отображение бейджа уровня + раскрытие
«источник · дизайн · оговорка»; запрет новых PMID/URL/коэффициентов (guard-тест, §3.4/§3.8). Для формул:
`heuristic`/`expert` с ссылкой на файл/строки и оговоркой «не персональный прогноз / РКИ в ТА нет».

**Примеры вывода (реалистичные, только из кода/формул; числа — из существующих дефолтов/примеров).**

*L0, пример 1 — Быстрый, ТА, параметрический план (без цикла), дефолты:*

- `title`: «План: Тяжёлая атлетика · Сила · Средний · 8 нед × 3 дн»
- `summary`: «Сплит „ТА 3×/нед — база“ (`wl_3`), 8 недель, цель „Сила“; собрано в режиме „Быстрый“;
  значения по умолчанию перечислены ниже».
- `details`:
  - fact: «Спорт `weightlifting`, цель `strength`, уровень `intermediate`, 8 нед, 3 дня/нед; сплит выбран
    `recommendStrengthSportPattern` (`builder:539-544`, `split-patterns`), id `wl_3`».
  - formula: «Бюджет недели `weeklyBudget` = 85 сетов при нейтральных множителях: база уровня
    `intermediate` = 85 (`builder:505`), ПЭД `mrvMult` = 1 (вещества не указаны), лаборатория/питание/
    восстановление = 1 (`builder:494-513,597-609`).»
  - fact: «Фазы 8 нед (цель „Сила“): базовое распределение `buildPhaseDistribution` — 3 накопления →
    3 интенсификации → 1 пик → 1 делод (`progression:209-218`); авто-делод перекрывает неделю 4 (нед. 7 —
    пик, её авто-делод пропускает; `builder:776-781`, `taper:130-133`), поэтому фактические фазы: 1–3
    накопление, 4 делод, 5–6 интенсификация, 7 пик, 8 делод.»
  - warning: «ПМ — демо-сиды `SS_DEMO_WORKMAX_SEEDS` (например, `backSquat` 120 кг); введите свои на шаге
    „Старт/Сборка“, иначе план не персональный (`Constructor:3594-3602`)».
  - fact: «Safety: травмы/ограничения — подтверждено „нет“; оборудование — подтверждено; даты — старт
    `YYYY-MM-DD` (понедельник), дата пика не задана; боль/флаги — не отмечены (отметку можно внести на
    „Сборке“)».
- `source`: `['strength-sport-builder.engine.ts:494-513,539-544,597-609,659-666', 'strength-sport-progression.ts:159-258', 'strength-sport-wizard-nav.ts:220-229']`;
  `uncertainty`: `{level:'expert', note:'методика/эвристики приложения; РКИ в соревновательной ТА по
  большинству тем отсутствуют'}`; `provenance: 'derived'`; `actions`: «К методике», «Открыть Gantt».

*L0, пример 2 — Про, стронгмен, enhanced, вещества в профиле (без доз):*

- `title`: «План: Силовой экстрим · Сила · На курсе · 12 нед × 4 дн»
- `summary`: «Параметрический стронг-план; ПЭД-контекст не меняет объём (`mrvMult = 1.00` — нет ААС-специфичных
  исследований; дозы не запрашиваются и не выводятся), используется только для предупреждений/дисклеймера;
  при передаче ACWR/VBT/HRV/тренда e1RM — теги доказательности в L5».
- `details`:
  - fact: «Уровень `enhanced`; в профиле указаны вещества → `adaptForPEDsSS` вызывается, но возвращает
    `mrvMult = 1.00` (`ped:48-96`; после W1A — без подстановки дефолтных доз и без dose-aware кривых),
    поэтому `computeBudget` (`builder:505-508`) получает 1.00; вклад дают только `labMrvMultiplier`
    (только явный врачебный вход с источником; иначе 1 — `builder:509`), питание и восстановление
    (`builder:510-512`). Дозы и строки `details` не показываются».
  - gap: «Если авторегуляция не передана, блок ACWR/VBT/HRV/e1RM отсутствует — это не „всё хорошо“, а
    отсутствие данных».
  - source: `['strength-sport-ped-adaptation.ts:48-96', 'strength-sport-builder.engine.ts:494-513,597-609', 'strength-sport-ta-autoregulation.engine.ts:29-95']`,
    `uncertainty:{level:'heuristic', note:'ПЭД-контекст — только предупреждения/дисклеймер; объём по препаратам не меняется (mrvMult = 1.00); не назначение'}`.

*L1, пример 1 — неделя 4 (делод) в 8-недельном ТА-плане, цель «Сила», `autoDeload:true`:*

- `title`: «Неделя 4 — делод»
- `summary`: «Авто-разгрузка: неделя 4 попадает под `autoDeloadWeeks(8)`; неделя 7 — пик и авто-делод не
  ставится; финальная неделя 8 — делод распределения».
- `details`:
  - fact: «`autoDeloadWeeks(8)` = [4, 7] (`taper:130-133`), но авто-делод включается только если сырая фаза
    не `deload`/`peaking` и следующая неделя не делод (`builder:778-779`): неделя 7 — `peaking`, значит
    делод ставится на 4-ю».
  - formula: «Для делод-недели: сеты × 0.6 (`Math.max(2, round(sets*0.6))`), вес × 0.6, RIR 4
    (`builder:1096-1099`); при этом `pctForSS('deload', …)` уже равен 0.60 (`loading:9-14`) — движок
    применяет оба множителя последовательно; формула показывается как есть (см. открытый вопрос в §3.7)».
  - fact: «`volumeTag` не задан: волна объёма выключена (`volumeWavePct: 0`) — `builder:1479-1489`».
- `source`: `['strength-sport-progression.ts:159-235', 'strength-sport-taper.engine.ts:130-133', 'strength-sport-builder.engine.ts:776-781,1096-1099', 'strength-sport-loading.ts:9-14']`;
  `uncertainty:{level:'expert', note:'методика приложения; объём/интенсивность делода — практика, не
  индивидуальный прогноз'}`; `provenance:'trace'` при наличии `decisionTrace.weeks` (иначе `derived`).

*L1, пример 2 — неделя с волной ±10% по лифтам (Про):*

- `title`: «Неделя N — волна объёма (high/base/low)»
- `summary`: «Волна задана пользователем ±10% по семействам лифтов; фактическое изменение — после
  ограничения бюджетом недели».
- `details`: formula: «`volumeWaveFactor(index, amp)` циклит +A / 0 / −A (`volume-wave:68-71`);
  `applyVolumePipeline` пересчитывает цель `round(before × Π factor)` и ограничивает −30% (`volume-wave:237-277`);
  добавка/снятие сетов — целыми, основные до 2 / вспомогательные до 1 при снятии, cap на упражнение и
  `maxSetsPerSession` (`volume-wave:116-200`); если запрошенная амплитуда упёрлась в бюджет — `rationale`
  честно пишет «факт без изменений/до …%» (`builder:1510-1526`).» `uncertainty:{level:'heuristic',
  note:'амплитуда — параметр пользователя, не норма из литературы'}`; `evidence` нет (эвристика).

*L2, пример 1 — день 1 ТА-сплита `wl_3`:*

- `title`: «День 1 · Рывок (snatch_day) · тяжёлый»
- `summary`: «Первый день сплита „ТА 3×/нед — база“: рывок + тяги + присед оверхед; фокус — квадрицепс,
  бицепс бедра, спина, плечи, трапеции».
- `details`: fact: «Паттерн `wl_3` (`split-patterns:28-45`): день 1 расписания — `snatch_day`,
  `character:'тяж'`; `focus` = `SS_TAG_MUSCLES['snatch_day']` (`quads, hamstrings, back, shoulders, traps`,
  `day-types:8`), `focus`-строка сессии = join (`builder:1344`), `character` = `тяж` (`builder:1343`),
  длительность = `exCount*12+10` (`builder:1347`)»; fact: «фаза недели — из L1; если есть outside/ACWR —
  показать их совет/множитель (`builder:660-663`; `autoreg:43-51`)»; `source`:
  `['strength-sport-split-patterns.ts:28-45', 'strength-sport-day-types.ts:6-35', 'strength-sport-builder.engine.ts:1337-1348']`;
  `uncertainty:{level:'expert'}`; `actions`: «К неделе».

*L2, пример 2 — делод-день:*

- `title`: «День 2 · Толчок (clean_day) · лёгкий (делод)»
- `summary`: «В делод-неделе характер дня принудительно „лёг“ (`builder:1343`), RIR 4 и вес ×0.6
  (`builder:1096-1099`) — это разгрузка, а не смена специализации».
- `details`: fact: «Сессия остаётся в расписании сплита (день 2 `clean_day`), но `character` = `'лёг'` из-за
  `deload`; объём/вес режутся по делод-ветке; `volumeTag` отсутствует». `source`: те же + `builder:776-781`;
  `uncertainty:{level:'expert'}`.

*L3, пример 1 — `snatch` в `snatch_day` (ТА):*

- `title`: «Рывок классический · primary · snatch_day»
- `summary`: «Классическое соревновательное движение; в пуле `snatch_day` стоит первым; база техники и
  скорости, поэтому в начале сессии и в приоритете (primary)».
- `details`:
  - fact: «`role: primary` — индекс упражнения меньше `primaryCount` (`builder:1020-1027`); `group: legs`,
    `pattern: hinge` (`pool:778`); в пуле `POOL_BY_TAG.snatch_day` — первый id (`pool:15-31`); `exerciseWhy`:
    „Скоростно-силовая база: тяга, подрыв, уход в сед, фиксация над головой“ / „Соревновательное упражнение
    №1…“ / типичная ошибка „перекос на носки…“ (`why:24-28`); техника — `SS_TECHNIQUE` (`why:383`); источник
    семейства `classic` — G. Everett (Catalyst Athletics, 2013); IWF TCRR 2025 (`why:338`).»
  - fact/gap: «Почему именно `snatch`, а не `hang_snatch`/`power_snatch`: движок выбрал из пула дня после
    фильтров оборудования/травм/мобильности (`pool`/`selection`); для legacy-плана точный ранг не сохранён
    (`provenance:'derived'`, `dataGaps:['нет decisionTrace.selections']`) — показаны доступные альтернативы
    с причинами из `suggestExerciseAlternativesForPlan` (`replace:650+`).»
  - fact: «Порядок: классика в начале сессии, пока техника свежая (`why:348-350`); `compound_first` оставляет
    порядок как есть (`builder:136-142`).»
- `source`: `['strength-sport-pool.engine.ts:15-31,778', 'strength-sport-exercise-why.ts:24-28,337-350,371-389', 'strength-sport-exercise-replace.engine.ts:650+', 'strength-sport-exercise-instructions.engine.ts:718-768']`;
  `evidence`: `KNOWN_EVIDENCE`-эквивалент (`expert`: «методика приложения; РКИ в соревновательной ТА нет»);
  `actions`: «Заменить», «Техника», «Как посчитан вес».

*L3, пример 2 — присед при травме колена:*

- `title`: «Присед со штангой · primary · strength_day»
- `summary`: «Вес снижен щадящим коэффициентом 0.6 из-за травмы колена (эвристика приложения); упражнение
  остаётся в плане, т.к. это база силы».
- `details`: fact: «`gentleFactor('back_squat', injuries)` = 0.6 при упоминании колена (`pool:436-461`);
  коэффициент применяется к уже рассчитанному весу с округлением 2.5 кг (`pool:1130-1131`) — см. L4»;
  fact: «Альтернативы с исключением нагрузки на колено фильтруются `filterByInjury`/`suggestExerciseAlternatives`
  (`replace:78-103`, `pool:406-434`)»; warning: «Это правило нагрузки приложения, не диагноз и не лечение;
  при боли — к тренеру/врачу (`instr:111-113`)»; `source`: `['strength-sport-pool.engine.ts:436-461,1130-1131',
  'strength-sport-selection.ts', 'strength-sport-exercise-replace.engine.ts:78-103']`;
  `uncertainty:{level:'heuristic', note:'щадящий коэффициент — эвристика приложения'}`.

*L3, пример 3 — `sandbag_carry`, инъекция QL в стронге:*

- `title`: «Перенос мешка (sandbag_carry) · accessory · QL prehab»
- `summary`: «Вставлено финализатором как QL-prehab (suitcase, одной рукой) 2×20 м; каноническое имя id в
  каталоге — „Перенос мешка“ (`pool:839`); 32 кг — фиксированный дефолт инъекции (`finalize:1145-1163`), не
  % ПМ».
- `details`: fact: «Инъекция: ветка QL при тяжёлом йоке/фермере (`finalize:1092-1176`), `sets:2`,
  `distanceM:20`, `weight:32`; предупреждение недели — `finalize:1168-1174`; источник методики — McGill
  yoke QL compensation (`finalize:1171`, `finalize:1092-1093`)»; gap: «Отображаемое имя в инъекции
  „Чемоданная переноска“ расходилось с каноном — исправляется в §3.7 (D-2); 32 кг — эвристика/дефолт
  приложения, не персональный ПМ»; `uncertainty:{level:'heuristic'}`; `provenance:'derived'` (после
  `decisionTrace` — `trace`).

*L4, пример 1 — вес `back_squat`, неделя 1 накопления, `strength_day`, цель «Сила», уровень «Средний»,
ПМ `backSquat` = 120 кг (демо-сид `SS_DEMO_WORKMAX_SEEDS`):*

- `title`: «90 кг · back_squat · неделя 1 (накопление)»
- `summary`: «90 кг = 75% от ПМ 120 кг; вариант ×1.0, прогрессия недели 1 = ×1.0, округление до 2.5 кг;
  ПМ 120 — демо-сид (введите свой).»
- `details` (`formula`, пошагово):
  1. «ПМ базы: `basePmFor('back_squat', workMax)` = 120 кг (`pool:691-693`; `resolveBasePm` берёт
     `workMax.backSquat`; фолбэк 60/80/100/120 не сработал); вариант: `variantPmFactor('back_squat')` = 1.0
     (`pool:743-775`)».
  2. «Прогрессия недели: `pmForWeek(120, 1, input, 'back_squat')` = 120 (неделя ≤1 → `pm0`,
     `progression:87-89`; коэффициент `k = 0.007 × LIFT_K_FACTOR.back_squat(1.0)` — `progression:8-16,65-77`;
     без ПЭД; cap не достигнут `progression:79-84`)».
  3. «Процент дня: `pctForSS('accumulation', 'strength', 'strength_day')` = 0.75 (не WL-день:
     `PCT_BY_PHASE.accumulation`, `loading:9-11,56-60`)».
  4. «`120 × 0.75 = 90` → округление до 2.5 кг = **90 кг** (`resolve:1111`); фолбэк спецснарядов не
     применяется (id не стронг), female-коэффициенты — нет, `gentleFactor` = 1 (травм нет) → 90 кг
     (`resolve:1112-1132`)».
  5. «Модификаторы builder: тейпер/делод/DUP/RPE-cap в этой неделе не сработали (неделя 1, не делод,
     `dupMode:'off'`, RIR не ≤1) — `builder:1040-1145`; `dup` не применялся».
- `warning`: «ПМ 120 кг — значение демо-сида `SS_DEMO_WORKMAX_SEEDS.backSquat` (`wizard-nav:220-229`), а не
  ваш результат: план не персональный (`Constructor:3594-3602`)».
- `source`: `['strength-sport-pool.engine.ts:691-693,743-775,1082-1133', 'strength-sport-progression.ts:8-16,65-99', 'strength-sport-loading.ts:9-14,56-61', 'strength-sport-builder.engine.ts:1020-1027,1040-1145']`;
  `uncertainty:{level:'expert', note:'проценты по фазам и коэффициенты — методика/эвристика приложения; не
  персональный прогноз'}`; `provenance:'derived'` (без `decisionTrace`) / `'trace'` (с ним);
  `actions`: «Изменить ПМ», «Изменить вес», «Почему RIR/отдых».

*L4, пример 2 — DUP `heavy_light`, тяжёлый день (сессия 0), тот же присед:*

- `title`: «92.5 кг · back_squat · тяжёлый день DUP»
- `summary`: «Тяжёлый день DUP `heavy_light`: вес ×1.03 от расчётного (90 → 92.7 → **92.5 кг**), повторы −1,
  RIR −1, `pct` +3 (кап 95), метка `тяж`.»
- `details`: formula: «`applyDUP` для `heavy_light`: нечётные сессии (idx%2===0) — тяж: `weight =
  round(weight*1.03/2.5)*2.5` (`dup:132-149`), `reps = max(1, reps-1)`, `rir = max(0, rir-1)`,
  `pct = min(95, pct+3)`; метка `dupLabel='тяж'` (`dup:17-23,133`); после волны агрегаты синхронизируются
  (`dup:25-34,170-171`). `basis`: 90 кг из L4-1 (неделя 1) → 92.7 → **92.5 кг**»; gap: «Для `beginner` DUP
  не применяется (`dup:38-40`) — если уровень beginner, пояснение скажет „DUP не применён“»;
  `source`: `['strength-sport-dup.ts:17-175']`; `uncertainty:{level:'heuristic', note:'DUP — методический
  выбор, не доказанное превосходство (hint Constructor:4133)'}`.

*L4, пример 3 — травма колена:*

- `title`: «55 кг · back_squat · щадящий режим (травма колена)»
- `summary`: «Базовый расчёт 90 кг × `gentleFactor` 0.6 (травма колена) = 54 → округление 2.5 кг = **55 кг**.»
- `details`: formula: «`gentleFactor('back_squat', injuries)` = 0.6 (`pool:443-461`); применяется последним
  перед возвратом веса: `round(90 × 0.6 / 2.5) × 2.5 = round(21.6) × 2.5 = 22 × 2.5 = 55` (`pool:1130-1131`);
  это эвристика приложения, не медицинская рекомендация»; `source`: `['strength-sport-pool.engine.ts:436-461,1130-1131']`;
  `uncertainty:{level:'heuristic', note:'коэффициент щадящего режима — правило приложения; при боли —
  остановиться и обратиться к врачу'}`.

*L5, пример 1 — ACWR (если зона передана и повлияла):*

- `title`: «ACWR — эвристика приложения»
- `summary`: «ACWR влияет на объём (caution ×0.85, dangerous ×0.60; undertrained +1 сет) как правило
  приложения; РКИ в ТА нет.»
- `details`: fact: «Правило билдера: `builder:585-592` (week-level), `builder:309-314` (sets); сводка
  нагрузки 21 д — наблюдение, элита ТА (`evidence:36-41`); `autoreg:43-51`»; `evidence`: `EVIDENCE_ACWR`
  (`source: 'Правило приложения (эвристика); сводка нагрузки за 21 д: PMID 33276325 (наблюдательное, элита
  ТА)'`, `design:'эвристика/наблюдательное'`, `level:'heuristic'`, `note:'нет РКИ в ТА.'`); бейдж
  «эвристика · подробнее».

*L5, пример 2 — тейпер (WL_TAPER/Winwood):*

- `title`: «Тейпер — диапазоны практики (низкий уровень)»
- `summary`: «W-1 объём ×0.60 / вес ×0.90 (WL_TAPER, `taper:106-121`); диапазоны практики, пик не
  гарантируется.»
- `details`: fact: «`WL_TAPER`/`WINWOOD_TAPER` (`taper:94-121`), `taperForWLWeekFromEnd` (`taper:123-127`),
  cessation (`taper:20-70,149-153`); источник — `EVIDENCE_TAPER` (`evidence:58-63`), `level:'low'`; бейдж
  „низкий“ + раскрытие source/design/note»; `source`: `['strength-sport-taper.engine.ts:20-189', 'strength-sport-evidence.ts:58-63']`;
  `uncertainty:{level:'low', note:'опрос/SR/серия случаев; РКИ в ТА нет; пик не гарантируется'}`.

### 3.3. Как построить в движке

**Чистый API** (новый движок `src/engines/strength-sport/strength-sport-plan-explanations.engine.ts`;
без DOM/storage/Date/random; вход не мутируется):

```ts
export type StrengthPlanExplanationLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface StrengthPlanExplanationRef {
  week?: number;
  day?: number;
  exerciseId?: string;
  occurrence?: number; // 0-based вхождение id в сессии (как ExerciseLocation, replace:50-60)
  setIndex?: number;
}

export interface StrengthPlanExplanation {
  id: string;
  level: StrengthPlanExplanationLevel;
  ref: StrengthPlanExplanationRef;
  title: string;
  summary: string;
  details: Array<{
    label: string;
    text: string;
    kind: 'fact' | 'formula' | 'source' | 'warning' | 'gap';
  }>;
  source: string[];
  evidence?: StrengthSportEvidenceTag;
  uncertainty: {
    level: 'high' | 'moderate' | 'low' | 'very_low' | 'expert' | 'heuristic' | 'no_data';
    note?: string;
  };
  dataGaps?: string[];
  handEdited?: boolean;
  provenance: 'trace' | 'derived' | 'catalog' | 'manual';
  actions?: Array<{ label: string; target: string }>;
}

export interface StrengthPlanExplanationOptions {
  logs?: SSessionSetLog[]; // только для «прогрессия/задержка» в L4/LogProgress; не для плана
  levels?: StrengthPlanExplanationLevel[];
  maxNodes?: number;
  nowMs?: number; // только если используются логи с 7д-окном; по умолчанию не читать время
}

export interface StrengthPlanExplanationIndex {
  plan: StrengthPlanExplanation; // L0
  weeks: StrengthPlanExplanation[]; // L1
  days: StrengthPlanExplanation[]; // L2
  summary: string; // для коуча/сводки
  truncated?: boolean; // если превышен maxNodes
}

export function buildStrengthPlanExplanations(
  plan: StrengthSportPlan,
  snapshot?: StrengthSportInput | null,
  opts?: StrengthPlanExplanationOptions,
): StrengthPlanExplanationIndex;

export function explainPlan(plan: StrengthSportPlan, snapshot?: StrengthSportInput | null): StrengthPlanExplanation;
export function explainWeek(plan: StrengthSportPlan, week: number, snapshot?: StrengthSportInput | null): StrengthPlanExplanation;
export function explainDay(plan: StrengthSportPlan, week: number, day: number, snapshot?: StrengthSportInput | null): StrengthPlanExplanation;
export function explainExercise(
  plan: StrengthSportPlan,
  loc: { week: number; day: number; exerciseId: string; occurrence?: number },
  snapshot?: StrengthSportInput | null,
): StrengthPlanExplanation;
export function explainSetWeight(
  plan: StrengthSportPlan,
  loc: { week: number; day: number; exerciseId: string; occurrence?: number; setIndex: number },
  snapshot?: StrengthSportInput | null,
): StrengthPlanExplanation;
export function formatPlanExplanationsText(
  input: StrengthPlanExplanation | StrengthPlanExplanation[],
  opts?: { depth?: 'short' | 'full'; includeSources?: boolean },
): string;
```

- `snapshot` по умолчанию берётся из `plan.inputSnapshot`; явный аргумент — для тестов/новых сборок.
- **L3/L4 на лету**: `buildStrengthPlanExplanations` по умолчанию строит L0–L2 (сводки) и возвращает
  индекс; L3/L4 вызываются `explainExercise`/`explainSetWeight` по клику/`useMemo` (ленивость, лимит
  `maxNodes`, например 256 узлов; при превышении — `truncated:true` и не строить остаток).
- **Где живут формулы.** Не дублировать вычисления в движке объяснений:
  - вес — вынести из `resolveStrengthSportWeight` (`pool:1082-1133`) чистый шаг-разложение
    `resolveStrengthSportWeightBreakdown(id, input, pct, week, opts)` (та же функция возвращает и вес, и
    шаги: `basePm, variantFactor, pmWeek, pct, round, strongFallback, femaleFactors, gentleFactor, final`);
    существующий `resolveStrengthSportWeight` делегирует в неё (golden-тест: значения байт-в-байт совпадают
    на матрице входов);
  - бюджет — `computeBudgetBreakdown(...)` рядом с `computeBudget` (`builder:494-513`), с теми же
    множителями (`levelBase`, `pedMrvMult`, `lab`, `nut`, `rec`) и теми же округлениями; `weeklyBudget`
    (`builder:597-609`) использует её;
  - `pmForWeek`/`LIFT_K_FACTOR`/`intensityK`/`pmCap` уже экспортированы (`progression:65-99`);
    `pctForSS`/`PCT_BY_PHASE` — экспортировать `pctForSS` уже есть, таблицы можно описать ссылкой
    (`loading:9-14,56-60`); `volumeWaveFactor`, `applyVolumePipeline` (`volume-wave:68-77,237-277`);
    `resolveSessionDateTaper`/`resolveTaperPlan` (`taper`); `gentleFactor` (`pool:436-...`);
    `autoDeloadWeeks` (`taper:130-133`); `applyRpeCap` (`planner-pro`); `applyDUP` — по `dupLabel`/индексу
    сессии (без нового поля).
  - Если фактор не удаётся восстановить точно (legacy-план без trace, ручная правка, реплан/калибровка) —
    **не выдумывать**: `dataGaps: ['...']`, `uncertainty.level:'no_data'|'heuristic'`, текст «расчётная
    трассировка недоступна / значение изменено». Нельзя писать формулу, которая даёт число, отличное от
    фактического `workSets[i].weight`.
- **`decisionTrace` (optional, ограниченный, детерминированный).** Добавить в `StrengthSportPlan` optional
  поле `decisionTrace?: StrengthSportDecisionTrace` (в `plan-io`/JSON — additive; без trace всё работает).
  Предлагаемый минимум (только примитивы/идентификаторы, ≤ 24 КБ сериализованного JSON; если превышен —
  не обрезать произвольно, а не записывать тяжёлую часть и ставить `truncated: true`):
  - `v: 1`;
  - `weeks[]`: `{ week, phaseSource: 'phaseForWeek'|'phaseForDate'|'autoDeload', autoDeload?: true,
    taper?: { kind: 'date'|'winwood'|'wl'|'toro4'|'deload'|'none'; preset?: string },
    volume?: { before, requested, target, after, sources: Array<{id:'wave'|'phase'|'masters'; factor:number}> } }`;
  - `selections[]`: `{ week, day, tag, pool: number, afterFilters: number, chosen: string[], focus?: string|null,
    weakPoints?: string[] }` — «почему выбран пул/состав»; для больших планов допускается хранить только
    `selections` первой недели + флаг `templateRepeated: true`, если состав детерминированно повторяется
    (проверяется тестом; иначе — не экономить и резать по лимиту);
  - `modifiers[]` (только исключения, не весь вес): `{ week, day, exerciseId, occurrence?, kind: 'taper'|'rpeCap'|'gentle'|'female'|'strongFallback'|'contestRamp'|'weightCut'|'dup'|'manual', value?: number|string }`
    — нормальная цепочка веса восстанавливается чистыми функциями из snapshot, а модификаторы объясняют
    отклонения; DUP уже имеет `dupLabel` в сетах (`dup:20`), его можно не дублировать.
  - `truncated?: boolean` (версия схемы — `v: 1` выше; второго поля версии нет).
  Запись trace встраивается в существующие точки решений `builder` (`phase`/`autoDeload` —
  `builder:740-781`; волна — `builder:1439-1490`; выбор упражнений — `builder` цикл выбора `chosen`;
  модификаторы — `builder:1024-1145`; DUP — `dup:17-23` уже метит) и `cycle` (аналогично `cycle:1219-1264`,
  `cycle:1057-1067`). Требования: детерминизм (никаких Date/random; `id` плана не в trace), **не менять**
  содержимое плана и `rationale` — trace только дописывается; тест «план с trace без trace совпадает по
  `weeksData`, `weeklyBudget`, `rationale`, `validation`, `usedPlaceholderWorkMax`».
- **Ручные правки/пересборки.** `onUpdateSet`/`onUpdateEx`/plan-edit меняют `workSets`, не snapshot/trace:
  при наличии валидного trace расхождение «факт ≠ расчёт» → `handEdited: true`, `provenance: 'manual'`,
  summary «Изменено вручную: 95 кг вместо расчётных 90 кг (формула: …)»; если trace нет — не утверждать
  «вручную», а `dataGaps: ['расчётная трассировка недоступна']`. Операции, которые сами меняют веса
  (replan `replanRemainder` (`replan:333`), применение калибровки ПМ, замена упражнения `replace`), должны
  либо обновлять trace, либо помечать его устаревшим/удалять weight-часть → UI пишет «пересчитано
  пересборкой/калибровкой/заменой», а не «вручную» (честная причина). Не мутировать `plan` из explain-API:
  все функции возвращают новые объекты.
- **Совместимость с `plan-validate`/live-check.** Explain-API только читает; `checkStrengthSportPlanLive`
  (`plan-validate:72`) продолжает проверять фактические поля; `decisionTrace`/`workMode` не входят в
  валидацию; `plan-validate`/`fill`/`replan` не обязаны знать о trace (кроме invalidation выше).
- **Производительность.** `explainPlan/Week/Day` — O(weeks|sessions|exercises) по полям плана, без
  пересборки плана; `useMemo` в `PlanView`/`Constructor` по `[plan, explanationsRev]`; L3/L4 — по клику
  (в dialog/листе), не в общем рендере; бюджеты: L0–L2 сводного индекса для 16×6 ≤ 100 мс и ≤ 64 КБ JSON;
  один узел L3/L4 ≤ 5 мс и ≤ 4 КБ; полный набор L4 для всего плана не строится и не кэшируется целиком.
  Никаких `JSON.parse(JSON.stringify(plan))` в рендере; никаких `localStorage` (кроме уже переданных
  `logs`, которые читает вызывающий компонент, как `PlanView`/`CoachCard` сейчас).
- **Стабильность и детерминизм.** `id` узлов стабильны между вызовами (без времени/random/индексов,
  зависящих от порядка объектов); `occurrence` — как в `replace:50-60`; ручные правки не ломают адресацию
  (ref по week/day/exerciseId/occurrence/setIndex).

### 3.4. Источники и уровни доказательности

**Правила.**

1. Каждый узел: `source: string[]` (непустой) + `uncertainty.level`; `evidence` — только если есть
   подходящий тег. Если источник неизвестен — `uncertainty.level:'no_data'` и текст «нет данных» /
   «источник не указан»; для формулы приложения — `'heuristic'` и «эвристика приложения».
2. **Единый реестр** — `strength-sport-evidence.ts` (9 тегов: `VBT20, ACWR, HRV, E1RM, TAPER, WEIGHT_CUT,
   POSE, BAR_PATH, OPENER`; `evidenceTagText`, `EVIDENCE_LEVEL_RU`). PMID/URL в новом движке объяснений
   **не дублировать и не вписывать руками**: узлы ссылаются на экспортируемые константы (или их
   `evidenceTagText`), как это делает `methodology-guide` (`methodology-guide:17-29,63-77`). Локальные
   expert/heuristic теги (как `KNOWN_EVIDENCE`/`GENERIC_EVIDENCE` в `instr:115-127` или `cue-library:39-43`)
   допустимы и обязаны иметь `source` на репозиторий и `level:'expert'|'heuristic'`.
3. **Новые PMID/URL/коэффициенты в этом цикле не добавляются.** Если в будущем понадобится новый внешний
   факт — только через `evidence_literature`/`pubmed`/`evidence_citation` (проверка DOI/PMID и retraction),
   фиксация в research-доке и регистрация в `evidence.ts`; см. навык `research` и
   `docs/TA-PLANNER-PED-LAYER-2026-12-21.md`.
4. **ПЭД:** узлы про MRV-множитель помечаются `heuristic`/`expert` (не медицинская рекомендация, дозы не
   выводятся); сырой `details` (`ped:71,76,81`) запрещён к показу (содержит мг/IU).
5. **Ограничения показываются всегда:** бейдж уровня + `note` (например, «нет РКИ в ТА», «пик не
   гарантируется», «не персональный прогноз», «ориентир, не диагноз»); `dataGaps` видны в раскрытии.

**Отображение.** Бейдж уровня (`EVIDENCE_LEVEL_RU`: высокий/средний/низкий/очень низкий/экспертное-правила/
эвристика; `no_data` — «нет данных»), рядом короткая строка источника; по клику/раскрытию — `evidenceTagText`
(`source · design · уровень: … · note`) и `details.kind='source'`. В «Быстром» — компактный бейдж +
раскрытие «подробнее»; в «Обычном»/«Про» — строка источника видима. Тексты — не мельче 12px (не 10.5px
`opacity:.72`).

**Проверка (guard-тесты, §3.8).**

- каждый узел (L0–L5, включая все ветки/режимы, faithful/adapt, делод/тейпер, травмы, ПЭД-контекст) имеет
  непустой `source` и валидный `uncertainty.level`;
- `evidence` (если есть) — `level` из допустимого множества; для тегов из реестра проверяется совпадение с
  эталонным объектом/`evidenceTagText` (identity или точный текст); локальные теги обязаны иметь
  `design`/`note`;
- в файле движка объяснений нет литералов `PMID`, `DOI`, `http(s)://` (регулярка в тесте) — только ссылки
  на файлы/строки репозитория;
- нет узла с `summary/details`, где формула даёт число ≠ фактическому `weight` без пометки
  `handEdited`/`dataGaps`;
- `methodology-guide`/`evidence` не переписывают PMID вручную (существующий контракт сохраняется).

### 3.5. Где показывать: UI / APK / печать / экспорт

**Карта точек.**

| Точка | Маркер / элемент | Что показывает | Поведение, a11y, режимы |
|---|---|---|---|
| Карточка упражнения (`PlanView`) | существующие `data-ss="ex-why-short"` (`PlanView:4194-4206`) и `data-ss="ex-why"` (`5153-5186`); новые `data-ss="ex-why-open"` (кнопка «Почему?») и `data-ss="ex-weight-why"` («Как получился вес?») | L3 (упражнение/слот/альтернативы) + L4 (вес по сетам) в одном листе/диалоге с секциями | Кнопки `type="button"`, `minHeight:44`; summary-чипы видны без клика ≥12px; диалог `role="dialog" aria-modal="true" aria-label="Почему exercise…"`, focus-trap (`trapDialogTab`, `StrengthUI:1020-1041`), Escape/возврат фокуса (`useSsDialogA11y`, `StrengthUI:1047-1071` — экспортировать); Быстрый: чипы + «Почему?»; Обычный: inline `ex-why` + кнопка; Про: развёрнуто inline (`details` без диалога или с «развернуть»), источники/evidence видны; `handEdited` — бейдж «изменено вручную» |
| Сет/вес (`PlanView`) | `data-ss="set-row"` (`PlanView:5197`); кнопка/ссылка «Почему?» на уровне упражнения (`ex-weight-why`) + бейдж `data-ss="set-hand-edited"` на изменённом сете | L4 по каждому сету (формула, RIR, темп, отдых, прогрессия, «что изменить») | Не встраивать длинный текст в плотную строку сета; в Про — раскрытие под сетами; при ручной правке — плашка «изменено вручную (95 кг вместо 90 кг)» |
| Шапка дня (`PlanView`) | сессия в неделе (`data-ss="week"` `PlanView:3012`); новый `data-ss="day-why"` | L2: `sessionTag`, `character`, `focus`, порядок в неделе, фаза, outside/ACWR, медли | Кнопка/аккордеон `aria-expanded`; в Быстром — «Почему этот день?» внутри того же диалога/листа L2; в Про — inline-summary под заголовком дня |
| Шапка недели / Gantt / профиль интенсивности / heatmap | `data-ss="week"` header; `data-ss="week-why"`; подписи под Gantt (`PlanView:2578-2614`), `plan-intensity` (`PlanView:5522`), heatmap | L1: фаза, `volumeTag`, делод/тейпер, объём факт/цель, почему сейчас | Кнопка `aria-expanded`; в графиках `svg role="img"` + `<title>/aria-label` + текстовая альтернатива (summary L1) — без hover-only; подписи ≥12px |
| Сводка плана / коуч | `PlanView` rationale-блок (`PlanView:2514-2533`); новый `data-ss="plan-why"`; `StrengthPlanCoachCard` (`Constructor:6942`, `CoachCard:94-104`) | L0: цель/сплит/бюджет/фазы/safety/ПЭД-контекст/источники; rationale-строки с источником; связь советов коуча с L0/L1 | Сводка L0 видна в Быстром/Обычном (3 тезиса + «подробнее»), в Про — развёрнута; `CoachCard`: каждый tip уже имеет `source` (`plan-coach:3-41`), добавить опциональную ссылку «Почему?» на L0/L1 (проп `onOpenExplanation?`), не ломая существующих пропов; в Быстром коуч свёрнут, но safety-советы (боль/стоп/демо/ошибки валидации) показываются баннерами |
| Методика / глоссарий / техника | `MethodGuideCard` (поиск `input[type=search]`), `StrengthGlossaryProCard`/`StrengthGlossaryCard`, `TechniqueCard` (`PlanView:6029`, `TechniqueCard:314-321`) | L5: полный тег/дизайн/оговорка; deep-link по термину (например, `DUP`, `ACWR`, `20-кг правило`) из `details` | В `MethodGuideCard` добавить опциональный проп `initialQuery`/`focusItemId` (существующий поиск уже фильтрует) и deep-link из пояснения; `TechniqueCard` — источник/уровень уже есть (`TechniqueCard:559`), поднять читаемость источника до 12px |
| Раннер (`Runner`) | `data-ss="session-runner"` (`Runner:909`), `next-weight` (`Runner:1336`), `exercise` (`1279`), `rest-timer` (`1161`) | короткая строка под названием/весом: «90 кг · 75% ПМ · отдых 180 с — почему?» + inline-раскрытие `data-ss="runner-why"` | Не вложенный диалог (раннер уже полноэкранный): кнопка `aria-expanded`, inline-панель; текст из `explainSetWeight`/`explainExercise` (L3/L4 short), источник/уровень одной строкой; rest-объяснение: `restForSS` (`loading:31-55`) + значение `restSeconds` сета |
| `StrengthLogProgressCard` | `data-ss="progress-hints"` (`LogProgress:764`), `data-ss="log-progress-advisories"` (`LogProgress:849`) | «почему прогрессия/задержка»: источник/уровень advisory и связь с L4/closed-loop | Каждый advisory — строка «эвристика приложения · источник» + ссылка на пояснение веса/недели; без новых порогов |
| Печать / PDF | `buildStrengthPrintHtml` (`export:475-576`): новая секция «Пояснения к плану» (`data-print="explanations"`) по уровням L0 (сводка/бюджет/safety), L1 (компактная таблица недель: фаза, volumeTag, делод/тейпер, факт vs цель), L2 (кратко по дням), L3 (расширение существующей `buildExerciseWhySection`, `export:425-453`: + альтернативы/источник уровня/пробелы), L4 (сводная таблица «упражнение × неделя → вес и формула» без дублей), L5 (использованные теги + все 9 из реестра? — только использованные + существующий блок) | Не дублировать все 99 упражнений — только упражнения плана (уникальные по id, как сейчас `seen`); все строки через `escHtml`; не ломать существующие `data-print`-секции; если `snapshot.workMode` есть — метастрока «Режим мастера: …» |
| XLSX | `buildStrengthXlsxBuffer` (`export:646-785`): листы «План» (16 колонок), «Упражнения» (what/why), «Методика»; добавить лист «Пояснения» (L0–L5 + источники) | Additive: первые 3 листа и их колонки не менять; лист 4 — уровни/ссылки/summary/details/source/level; формулы-инъекции экранировать (`escXlsxCell`/`CSV_FORMULA`, `export:45-51`) |
| CSV / JSON | CSV 16 колонок (`export:161+`) и JSON (`plan-io:284-299`) | CSV не трогать; JSON — additive (`inputSnapshot.workMode`, `decisionTrace`, план как есть); при импорте старых — `normal`/без trace | Golden-тесты CSV/JSON |
| Копирование текста | `formatPlanExplanationsText` (`short|full`, `includeSources`) | Для «скопировать объяснение», дайджеста, Telegram | Использовать существующие `copyText`/`copyOrShareText` (`StrengthUI`/`clipboard.ts`), не `navigator.clipboard` напрямую (APK hostile API) |

**390 / 1440, kit, доступность.**

- 390×844: «Почему?» — bottom-sheet (`ss-apk-sheet`, как `POP_SHEET` в `StrengthUI:1124-1137`) на всю
  ширину, `max-height: 86vh`, внутренний скролл; кнопки-триггеры `minHeight:44`; текст деталей ≥12.5px
  (заголовки 13–15px), источники ≥11.5–12px, **не** 10.5px/`opacity:.72`; строки `details` без
  горизонтального overflow (`overflowWrap:'anywhere'`), `overflow`-проверка e2e на 390.
- 1440×900: диалог/лист — центрированное окно `max-width:720px` (двухколоночный layout summary/details при
  ширине ≥ 900 — по визуал-доку); inline-раскрытия в Про не растягиваются на всю ширину (max-width).
- Только kit-контролы (`SectionCard`, `InfoBanner`, `Badge`, `ChipToggle`, `StrengthPopupSelect`), без
  `<select>`, `<input type="checkbox">`, `window.confirm`, `a.download`, `window.open` (APK-маркеры);
  `type="button"` у всех кнопок; `aria-expanded`/`aria-controls` у раскрытий; `aria-live="polite"` для
  статуса копирования/сохранения отметки; `lazyBody` для тяжёлых скрытых тел; фокус-стили не убирать.
- Читаемость: существующие `hint` 10.5px (`StrengthUI:1074-1084`) и inline 10.5px (`Constructor:4166-4177`)
  для пояснений не использовать; перевести подсказки пояснений на ≥12px, контраст — по
  `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`.

### 3.6. Прогрессивное раскрытие и режимы

**Глубина пояснений = `workMode`; `level` — нет.** Уровень подготовки не скрывает объяснения (никакого
«новичку это знать не нужно»): `level` влияет только на содержание (гейт новичка, DUP не применяется beginner
и т.п.). Простота — по режиму, не по уровню.

| Уровень | Быстрый | Обычный | Про |
|---|---|---|---|
| L0 план | Summary 2–3 тезиса в сводке (`quick-summary`) + «Почему?» → диалог: цель/сплит/бюджет одной строкой, safety/демо-баннеры всегда снаружи, «подробнее» — источники | Карточка/строка у rationale; 3 тезиса + раскрытие «бюджет/фазы/safety/источники»; Plan Coach свёрнут, safety-советы видимы | Развёрнуто: все строки rationale с источниками, бюджет-разложение, все гейты, ПЭД-контекст, источники/пробелы |
| L1 неделя | 1 строка в шапке недели (фаза · делод/тейпер · объём факт) + «Почему?» по клику | Свёрнутая карточка `week-why` с summary; раскрытие — фаза/волна/тейпер/объём | Развёрнутые `details` с формулами (волна/фаза/делод/тейпер) и источниками |
| L2 день | 1 строка/подпись: «День N · tag · характер»; «Почему?» в диалоге | `day-why` — свёрнутая карточка с summary | Inline summary + развёрнутые детали/источники |
| L3 упражнение | Чипы «Что развивает / Зачем» + «Почему?» → диалог (what/why, роль, альтернативы кратко, бейдж уровня) | Inline `ex-why` (существующий) + раскрываемые «Почему выбран / альтернативы / источник»; `TechniqueCard` по желанию | Всё развёрнуто: роль/пул/фильтры/альтернативы с причинами/`biomech`/`targetMuscle`/риски/источники; `technique` открыта |
| L4 сет/вес | В диалоге «Почему?» вкладка/секция «Вес»: 1–2 шага формулы + «демо-ПМ/эвристика» + «изменить вес» | Кнопка «Как получился вес?» → раскрытие по упражнению (формулы по сетам, DUP/тейпер/травма, `handEdited`) | Inline под сетами/упражнением: полная цепочка по каждому сету, модификаторы, что изменить, `handEdited`, ограничения |
| L5 источник | Бейдж уровня + «подробнее» (source/design/note) | Бейдж + строка источника + раскрытие | Полный `evidenceTagText` + ссылки на методику/глоссарий + data gaps |

**Правила раскрытия.**

- Summary всегда видим; детали — по клику; состояние раскрытия — локальный state компонента (не персистить
  в план/черновик, кроме опционального `workMode`).
- **Критичные safety-пояснения не прячутся ни в одном режиме:** stop/caution-боль и красные флаги
  (`PainCard` summary/status, `PlanView` `safety-raise-hint`/`safety-override-block`), демо-ПМ-баннер,
  placeholder-ПМ, причины `blocked` болгарского цикла, `readiness` новичка, ошибки валидации/`buildWarnings`.
  Они показываются баннерами/статусами/раскрытой карточкой, а не только внутри «Почему?».
- В «Про» развёрнуто по умолчанию (кроме справочных карточек-глоссариев — их можно оставить сворачиваемыми
  с summary); в «Обычном» — свёрнуто, но summary и inline `ex-why-short` видны; в «Быстром» — минимальный
  набор + диалог.
- Контекст: если узел не относится к плану (например, L1-волна при `volumeWavePct=0`), показывать честный
  summary «волна выключена (0%) — volumeTag не задан», а не пустую карточку.

### 3.7. Контент-план закрытия пробелов (привязка к PAR-*)

| # | Пробел | Решение | Файлы / acceptance | PAR |
|---|---|---|---|---|
| C-1 | `plate_pinch`, `dead_hang` нет в `SS_EX_META`/`WHY` (`finalize:855-875`; `pool:777+`; `why:22-260`) → generic-инструкция и нет «почему» | **Решение: добавить записи в каталог**, а не исключать инъекции (они нужны как grip-prehab при хват-сетах >12 и наличии спецснарядов, `finalize:794`). Добавить в `SS_EX_META`: `plate_pinch` (name «Щипковый хват блинов», group `arms`, pattern `carry`), `dead_hang` (name «Вис на турнике», group `back`, pattern `carry`); в `WHY` — по строке `what/why/mistakes` на основе уже существующих формулировок репозитория (`finalize:801,853,874`; `sm-biomechanics:186`; без новых чисел/PMID); `SS_TECHNIQUE` — опционально, инструкция соберётся из `KNOWN_IDS` (`instr:105,718-768`); biomech/targetMuscle останутся `null` (честно). `listInstructionIds`/счётчики: 99 → **101**; обновить тесты полноты и числа в доках (PAR-8) | `pool.engine.ts`, `exercise-why.ts`, тесты `__tests__/*instructions*`/`*why*`, docs-счётчики. Acceptance: `exerciseWhy('plate_pinch'|'dead_hang') !== null`; `getExerciseInstructions` → `source:'ss-meta'` (не generic); инъекции в finalize не меняются байт-в-байт по весам/сетам; 101/101 known | PAR-7 |
| C-2 | `sandbag_carry`: инъекция подписана «Чемоданная переноска» 32 кг (`finalize:1145-1163`), канон — «Перенос мешка» (`pool:839`, `why:233`) | **Минимальное исправление сейчас:** в инъекции `name` брать канон (`getExerciseMeta('sandbag_carry').name` = «Перенос мешка»), `comment`/warning уточнить: «QL prehab: suitcase (одной рукой) 2×20 м; id sandbag_carry; 32 кг — дефолт инъекции (`finalize`), не % ПМ» (`finalize:1162,1171`); в L3 показывать `uncertainty:'heuristic'` и происхождение 32 кг. **Долг (PAR-7):** отдельный id `suitcase_carry` с полным контентом, когда каталог расширяется; тогда инъекция перейдёт на него | `finalize.engine.ts`, тест: имя инъецированного id = `SS_EX_META[id].name`; тест `strength-sport-strongman-pro-v2.test.ts:152` (ищет id — не ломается); docs | PAR-7 |
| C-3 | `source` на семейство (`why:337-346`), не на упражнение; нет URL/PMID на конкретных назначениях | Оставить семейный `source` как честный методический уровень (не выдумывать библ. ссылки); в L3/L4 показывать `source` семейства + `evidence` (expert/heuristic) + `source` формулы. Опционально расширить `WHY`-строку 4-м полем `source?` для точечных проверяемых источников — **только** если источник уже есть в репозитории (IWF TCRR 2025/Everett/Winwood/Zecchin — `why:4-9`), без новых PMID/URL. Новые внешние ссылки — только через evidence-инструменты + `evidence_citation` и регистрацию в `evidence.ts` | `exercise-why.ts`, движок объяснений, guard-тест «нет PMID/URL в новом движке» | PAR-6 |
| C-4 | `biomech` 31/99, `targetMuscle` 22/99 (PAR-2) | Закрывать только существующими БД: `getMappedBioId`/`hasExerciseBioEntry` (`instr:644-663`), `getTargetMuscleForExercise` (`instr:666-676`), `EXERCISE_ID_MAPPING`/`EXERCISE_TO_MUSCLE_KEY`; ничего не выдумывать; остаток — `null` и honest-строка «нет данных справочника». Замер после волны: сколько id резолвится (цель — максимум существующих маппингов; остаток документируется) | `strength-sport-exercise-instructions.engine.ts`, `src/data/exercise-id-mapping.ts`/`target-muscle-db.ts` (только чтение/маппинг), тесты маппинга; UI `TechniqueCard`/L3 показывает новые поля, `null` — «нет данных» | PAR-2 |
| C-5 | `alternatives` в инструкциях — имена без причин (`instr:620-639`); нет «почему не альтернатива» | L3 берёт альтернативы из `suggestExerciseAlternatives`/`suggestExerciseAlternativesForPlan` (`replace:438,650`): там уже есть `reason`, `priority`, `note` (`replace:92-103`) и учтены оборудование/травмы/исключения/bodyweight (`replace:78-90`). Показывать топ-N: имя, причина, «почему не выбрана: оборудование/травма/исключено/ниже приоритет». Если альтернатив нет — «нет доступных альтернатив в каталоге/по вашим ограничениям». `instr.alternatives` не удалять (совместимость) | `plan-explanations.engine.ts` (+ при необходимости маленький экспортируемый helper в `replace`), UI-тесты | PAR-6/PAR-7 |
| C-6 | Нет шаблонов «почему день/неделя/план» и карты rationale→источник | Новый статический контент **не раздувать**: **L2** — 0 новых записей: генератор по 12 тегам (`11` из `SS_TAG_MUSCLES` + `cond_day`; fallback «нет данных о теге») из `SS_TAG_MUSCLES`/`SS_SESSION_FOCUS` + `character`/`split-patterns`; **L1** — 0 новых записей: генератор по 6 фазам (`types:16-17`) + флагам `deload`/`taper`/`volumeTag` из `buildPhaseDistribution`/`phaseForWeek`/`phaseForDate`/`volume-wave` + `taper` (формулировки — из существующих 9 принципов и 36 пунктов гида); **L0** — 0 новых текстовых записей: генератор по полям плана + **таблица разбора строк `rationale`** (~18–22 паттерна-правила: `Режим:`, `Вне зала:`, `Recovery ×…`, `Слабые лифты:`, `Контест:`, `Весогонка`, `Кондиция:`, `Волна объёма:`, `Авто-разгрузка:`, `Тейпер`, `DUP `, `Кластер`, `Masters`, `♀`, `Авторегуляция:`, `Готовность новичка:`, `Mock-старт`, `RPE-cap`, `Хват`, `Block-модель`, `Заявки от прогноза`, `Питание W1:` и т.п.) с источником (файл/строки builder/cycle) на каждую строку. Никаких новых чисел: тексты собираются из существующих значений | `strength-sport-plan-explanations.engine.ts` (таблицы паттернов/ссылок), тесты: ни одна строка `rationale` не остаётся без сопоставления на фикстурах; неизвестная строка → `details.kind:'gap'` «строка rationale без источника» | PAR-6 |
| C-7 | «Как посчитано» нигде не экспонировано | Экспонировать реальные формулы (без изменения поведения): `weeklyBudget`/`computeBudget` — `builder:494-513,597-609` (база 60/85/110/135 `:505`; ПЭД `:507` — по канону `mrvMult = 1.00`; лаборатория `:509`; питание `:510`; восстановление `:511`; `recovery-budget.engine.ts`); наборы: `buildExerciseSets` `builder:178-380` (focus 1.25/0.92 `specialization:7-21`; weakPoints ×1.15 `builder:221-305`; outside/ACWR/VBT `builder:307-333`, ACWR `585-592`; весогонка `1028-1032`); волна `builder:1439-1526` + `volume-wave:68-77,116-277`; тейпер/делод `builder:1040-1100`, `taper:20-189`; контест-рампа `builder:1101-1120`; RPE-cap `builder:1133-1145`; вес `resolve:1082-1133` (`pool:691-693,700-702,743-775,1112-1131`), прогрессия `progression:8-99`, `pct` `loading:9-14,56-61`, `reps`/`tempo`/`rest` `loading:22-95`; `gentleFactor` `pool:436-...`; DUP `dup:36-175`; интенсив-техника `strength-sport-intensity.ts:9`; авторегуляция `autoreg:29-95`; PED-множитель `ped:48-96` (без доз). Каждый показатель получает ссылку на файл/строки; если источник — методика/эвристика, без PMID — так и помечается | `plan-explanations.engine.ts` + чистые breakdown-функции в `pool`/`builder` (или вынесенный helper) + тесты на совпадение с существующими расчётами | PAR-6 |
| C-8 | «Нет источника» / эвристики не видны в L3/L4 | Явные `uncertainty` + `dataGaps`: `gentleFactor`, `PCT_BY_PHASE`, `pmForWeek` (прогрессия), `autoDeload`, DUP, волна, RPE-cap, фикс. 32 кг, placeholder 60/80/100/120, `details` ПЭД — `heuristic`/`expert` с note «эвристика приложения; не персональный прогноз; РКИ в ТА нет»; теги `evidence.ts` — как есть; где записи нет — «нет данных» | Guard-тесты §3.8; UI-снимки | PAR-6 |
| C-9 | Справочники не связаны с планом | Связать L5/детали с существующими `methodology-guide` (10/36/9), `ta-methodology` (9), `glossary-pro` (53+10), `StrengthGlossaryCard` (37+8), `ta-rules` (8/32), cue (28), SM playbook (38), SM cue pack (18+16) через deep-link по термину (проп `initialQuery`/`focusItemId` у `MethodGuideCard`) | UI-пропсы, тесты | PAR-6 |

**Открытый вопрос для волны E1 (честно зафиксировать, не «чинить» молча).** В `builder:1096-1099` делод-ветка
умножает `built.weight` на 0.6, а `pctForSS('deload', …)` уже возвращает 0.60 (`loading:9-14`), т.е. для
делод-недели вес проходит два множителя (≈0.36 от ПМ). L4 обязан показывать фактическую цепочку как есть;
если это не намеренное поведение — отдельный аудит/задача с тестами, а не тихое изменение в рамках
пояснений.

### 3.8. Тесты, метрики, производительность

**Unit-тесты движка** (`src/engines/strength-sport/__tests__/strength-sport-plan-explanations.test.ts`):

- детерминизм: два вызова дают глубоко равный результат; вход (`plan`, `snapshot`) не мутируется
  (`JSON.stringify` до/после); нет `Date`/`random`/`localStorage` (импорт модуля без DOM); `id` узлов
  стабильны;
- golden-снапшоты (или фикстуры-строки) для 3 планов: ТА 8×3 параметрический (дефолты Быстрого), стронг
  12×4 с event-днём/медли, faithful-цикл + adapt-цикл; сверять L0/L1/L2 и по одному L3/L4; проверять, что
  формулы в `details` дают фактический вес;
- темы: faithful vs adapt (`resolve:1093-1109`: faithful без `pmForWeek`), делод/тейпер, DUP heavy/light и
  wave, RPE-cap, травма (`gentleFactor`), female-коэффициенты, strong fallback, весогонка (объём), волна
  по лифтам/бюджет, ПЭД-контекст без доз (в тексте нет строк `mg`/`IU` из `details`), `enhanced` без ПЭД =
  advanced в прогрессе (`progression:74-75`);
- ручные правки: изменить `workSet.weight` → `handEdited:true`, summary содержит «изменено вручную» и
  расчётное значение; после «пересборки/калибровки» (trace инвалидирован) — `handEdited` не ставится,
  ставится «пересчитано …»; legacy-план без `decisionTrace` → `dataGaps`, `provenance:'derived'`,
  отсутствие ложных «вручную»;
- `workMode` не влияет на план: одинаковый `input` с `quick` vs `pro` → одинаковые `weeksData`,
  `rationale`, `weeklyBudget`, `validation`, `usedPlaceholderWorkMax` (сравнение без `id` и
  `inputSnapshot.workMode`); `compareSSPlans` delta 0; trace с/без — содержимое плана совпадает;
- source-guard: у каждого узла непустой `source`, валидный `uncertainty.level`; `evidence` только из
  реестра/допустимых локальных; нет литералов `PMID|DOI|https?://` в новом движке; каждая строка
  `rationale` фикстур сопоставлена или помечена `gap`; нет узла с формулой, дающей число ≠ факту без
  пометки;
- производительность: L0–L2 для 16×6 укладываются в бюджет (≤ 100 мс, ≤ 64 КБ JSON) на CI-машине; один
  L3/L4 ≤ 5 мс; `maxNodes` реально ограничивает; повторный вызов с тем же входом — без роста памяти
  (кэш не обязателен, но если есть — с ограничением).

**UI-тесты** (`src/ui/screens/strength-sport/__tests__/ta-work-modes-ui.test.tsx`,
`ta-plan-explanations-ui.test.tsx`):

- онбординг: показывается только без `workMode`; 3 карточки/кнопки; выбор пишет черновик/состояние; без
  выбора шаги/сборка работают как normal (совместимость);
- переключатель: 3 кнопки `aria-pressed`, 44px, переключение не вызывает сборку/не меняет план/state;
  upgrade показывает поля; downgrade скрывает, значения целы, баннер перечисляет не-дефолтные скрытые поля,
  «Показать все настройки» ведёт в Про;
- Quick: 3 видимых шага; `build` disabled без 3 acks с видимой причиной; acks сбрасываются при изменении
  полей; демо-баннер/демо-ключи в сводке; readiness-чек-лист присутствует; карточки Пути A не показывают
  заблокированные циклы; нет полей доз ПЭД; «скрыто, но действует» для заданных в Про значений;
- Normal/Pro: Normal = 7 шагов/подписи как раньше; Pro = 8 шагов + `tools`; в Про развёрнутые пояснения/
  источники; safety-блоки видны во всех режимах;
- диалог «Почему?»: открытие по `ex-why-open`/`ex-weight-why`/`day-why`/`week-why`; `role="dialog"`,
  `aria-modal="true"`, начальный фокус внутри, Tab не выходит (focus-trap), Escape закрывает, фокус
  возвращается на триггер; кнопки ≥44px; `Runner`-раскрытие inline (`aria-expanded`);
- safety-матрица: stop/caution-отметка → `safety-raise-hint`/`safety-override-block` в `PlanView` во всех
  режимах; demo-ack; болгарский blocked; caution без данных не разблокирует повышение.

**E2E** (`e2e/ta-planner-smoke.mjs`, существующий смоук 430×932 и 390×844, проверка overflow `:65-110`):

- normal-сценарий не меняется (регресс);
- quick-сценарий: Тренинг → Планировщик → Стронг+ТА → онбординг → Быстрый → мини-скрин (acks) → собрать →
  `[data-ss="exports"]` attached, план сохранён, демо-баннер при пустых ПМ → «Почему?» → диалог открыт →
  Escape → overflow 390×844 и 430×932 без переполнения;
- pro-сценарий (если `tools` включён в волне): шаг «Инструменты» открывается, normal-клик `4 Сплит`
  по-прежнему работает в default.

**Счётчики/метрики для отчёта волны:** число узлов объяснений на фикстурный план (L0=1, L1=weeks, L2=days,
L3=exercises occurrences, L4=sets по запросу); размер JSON L0–L2; время; число строк rationale, покрытых
источником (цель 100% на фикстурах, остальные — `gap`); число known инструкций 99→101 (после C-1); число
покрытых `biomech/targetMuscle` (факт после PAR-2); результаты e2e/overflow.

### 3.9. Пошаговый план внедрения (волны, файлы, disjoint, acceptance)

> **Синхронизация с каноном (21.12.2026).** Каноническая очередь — W1–W9 `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md`; эта таблица —
> исходная раскладка по потокам (M1/2a/2b/E2-content/E2-ui). При расхождении приоритет у TOP-PLAN (C-1/C-2 → W1C P0; E2-ui → W5A/5B/5C;
> движок пояснений E1 → W3B; слои `types`/Constructor — по владельцам волн TOP-PLAN).

| Волна | Состав | Файлы (disjoint) | Acceptance / проверки |
|---|---|---|---|
| **1 · M1** (P0) | Типы + нормализация + хранение + онбординг + переключатель + видимые шаги (`SS_STEPS` + `tools`) | `types`, `wizard-nav`, `hook`, `Constructor` (минимально: шапка/онбординг/черновик/stepList), UI/хук-тесты | TP-M-1; legacy normal; `npm run type-check`, `npm run test:ta`, `npm run verify:apk-design` |
| **2a · M2** (P0, параллельно E1) | Быстрый: 3 шага, Путь A/B, обязательный мини-скрин, сводка, safety-видимость (M3 можно включить сюда), e2e quick | `Constructor`, новый `StrengthQuickSafetyCard.tsx` (при необходимости), `PainCard` (только prop/раскрытие), тесты, `e2e/ta-planner-smoke.mjs` (quick-блок) | TP-M-2/TP-M-3; acks/демо/гейты/ПЭД; `type-check`, `test:ta`, `verify:apk-design`, `node e2e/ta-planner-smoke.mjs` |
| **2b · E1** (P0, параллельно M2) | Движок объяснений: новый файл, breakdown-функции веса/бюджета (без изменения поведения), `decisionTrace` в `builder`/`cycle` + optional поле в `types` (после M1), source-guard, unit-тесты | `strength-sport-plan-explanations.engine.ts` (new), `pool`, `builder`, `cycle`, `types` (только optional `decisionTrace`), `plan-explanations.test.ts`, тесты `builder/cycle/print` | §3.3/§3.8 unit-блок; план байт-в-байт без trace; `npm run test:ta`, `npm run type-check` |
| **3a · E2-content** (P1) | C-1 (`plate_pinch`/`dead_hang`), C-2 (`sandbag_carry`), C-5 (альтернативы с причинами в движке), C-4 (PAR-2 маппинги) | `pool`, `exercise-why.ts`, `finalize`, `instr`, `replace`, data-маппинги, тесты полноты | C-1…C-5 acceptance; `npm run test:ta`, `npm run type-check` |
| **3b · E2-ui** (P1) | UI пояснений: `ex-why-open`/`ex-weight-why`/диалог, `day-why`/`week-why`, L0-карточка, Runner inline, LogProgress источники, `TechniqueCard` читаемость, глубокие ссылки; M4 (Normal/Pro/`tools`) + M5 (заготовки) + M6 (печать/XLSX метаданные) | `StrengthSportPlanView.tsx`, `StrengthUI.tsx` (экспорт `useSsDialogA11y`/ховк), `StrengthSessionRunner.tsx`, `StrengthLogProgressCard.tsx`, `StrengthTechniqueCard.tsx`, `StrengthMethodologyGuideCard.tsx`, `CoachCard`, `Constructor` (M4/M5), `export`, `wizard-nav` (M5 helper), новые UI-компоненты диалога/листа (если выделяются), UI-тесты, e2e | TP-M-4/5/6 + §3.5/§3.6; `type-check`, `test:ta`, `verify:apk-design`, e2e, overflow 390/1440 |
| **4 · E3** (P2) | Печать/XLSX секция «Пояснения» (если не в 3b), deep-link глоссарий/методика, `formatPlanExplanationsText`, локальные метрики, полный e2e-матрикс, обновление доков/счётчиков (PAR-8) | `export`, `MethodGuideCard`/глоссарии, `plan-explanations.engine.ts` (formatter), `StrengthSportPlanView.tsx`, e2e, docs | §3.5/§3.8; все проверки цикла |

**Порядовка и disjoint.** M1 владеет `types`/`wizard-nav`/`hook`; после M1 M2 (UI) и E1 (движок) не пересекаются
по файлам (E1 не трогает UI; M2 не трогает движок/`types`, кроме нового optional-пропа). E2-content трогает
только движковые файлы контента; E2-ui — только UI/печать. Если объём велик, M4/M5/M6 выносятся в отдельную
волну после E2-ui.

**Что осознанно вне рамок цикла:**

- никаких новых медицинских чисел, дозировок, PMID, URL; никаких новых коэффициентов/порогов в движке;
- ПЭД не дозируется и не получает полей доз в UI (даже в Про — только контекст/предупреждения/источники);
- никаких отдельных приложений/роутов под режимы; deep-link `?ssMode=` — опционально P3 и не блокирует;
- не менять формулы/пороги движка (включая отмеченный открытый вопрос по делоду — отдельный аудит);
- не менять CSV (16 колонок), первые 3 листа XLSX и существующие `data-print`-секции; только additive;
- не переписывать `instr.alternatives`/`WHY` массово и не добавлять новых упражнений каталога, кроме C-1
  (2 инъекционных id) и, при отдельном решении PAR-7, `suitcase_carry`;
- не менять normal-поведение по умолчанию, кроме перечисленного в TP-M-4/5/6 и safety-видимости;
- никакой внешней аналитики/PII; счётчики — только локальные и опциональные;
- не переводить UI на другие языки и не менять дизайн-токены вне визуал-дока.

---

## 4. Сквозные связи

| Документ / тема | Связь с этим документом |
|---|---|
| `docs/TA-PLANNER-TWO-PATHS-2026-12-21.md` | Пути A (готовая программа) и B (генерация) — общий контракт: в «Быстром» Путь A — 3 рекомендованные карточки из `rankedCycles` (`hook:741-766`), Путь B — короткая форма; «Обычный»/«Про» дают каталог/превью и `faithful/adapt`; режим не создаёт третий путь и не дублирует каталог (его метаданные/происхождение — в TWO-PATHS; здесь только точки входа и гейты) |
| `docs/TA-PLANNER-PED-LAYER-2026-12-21.md` | ПЭД никогда не дозируется: «Быстрый» не спрашивает дозы (только строка-честность при enhanced/веществах профиля), «Обычный» сохраняет `ped-honesty-note` (`Constructor:6013-6017`), «Про» — расширенный контекст/предупреждения/источники; `mrvMult` в L0 объясняется без доз (=1.00 по канону PED-LAYER); сырой `details` (`ped:71,76,81`) запрещён к выводу; уровень `enhanced` не равен «назначению»; рассогласование «enhanced база 135 без ПЭД» (`builder:505`) vs «enhanced = advanced в прогрессе» (`progression:74-75`) фиксируется в L0 как факт движка и закрывается по PED-слою, а не в режимах |
| `docs/TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` | Токены/компоненты/kit-контролы, `ss-apk-sheet`, 390/1440, 44px, контраст, шкала типографики (пояснения ≥12–13px, не 10.5px/`opacity:.72`), a11y-паттерны переключателя/диалога/листа, скриншоты в `%TEMP%`; визуальные детали не дублируются |
| `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md` | Волны TP-M/E встраиваются в общий порядок TOP-PLAN (сначала M1 + E1, затем M2/E2, потом E3); acceptance/проверки — из §2.8, §3.8–3.9, §5 |
| `docs/TA-PLANNER-DEEP-ANALYSIS-2026-12-21.md` | Общий контекст аудита; этот документ уточняет режимы/пояснения и не пересматривает движковые пороги |
| `docs/TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md` (`PAR-1…PAR-8`) | `PAR-1` — путь A/каталог (режимные карточки); `PAR-2` — `biomech/targetMuscle` (C-4); `PAR-3` — ПЭД-слой (сквозной); `PAR-4` — тесты новых фич (§3.8); `PAR-5` — визуальные аналоги (Gantt/профиль интенсивности с подписями L1); `PAR-6` — методика/источники/пояснения (C-3/C-5/C-6/C-7/C-8/C-9); `PAR-7` — каталог (C-1/C-2); `PAR-8` — обновить счётчики в доках (99→101 и др.) |

---

## 5. Чек-лист приёмки и проверок

**Для этого документа (docs-only).**

- [x] Файл создан только один: `docs/TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`; существующие файлы не
      изменялись, коммитов нет.
- [x] Ключевые `file:line` проверены `read`/`grep` по рабочему дереву 2026-12-21; новые медицинские числа/
      PMID/URL не добавлялись; спорные места (делод-множитель, число known-id 99→101, объём PAR-2) помечены
      явно.
- [ ] `npx prettier --check "docs/TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md"` → чисто (выполняется после
      форматирования).
- [ ] `git diff --check` → 0; `git status --short` показывает только этот новый файл (плюс чужие WIP
      параллельных сессий, которые не трогались).

**Для волн реализации (`TP-M-*`, `E*`).**

1. `npm run type-check` → exit 0.
2. `npm run test:ta` → зелёный (включая новые unit/UI-тесты §3.8; `workMode`-guard, source-guard,
   детерминизм/отсутствие мутаций, safety-матрица 3 режимов, legacy normal).
3. `npm run verify:apk-design` → зелёный (kit-контролы, 44px, без нативных/hostile API, без raw accent hex).
4. `node e2e/ta-planner-smoke.mjs` → зелёный: normal-регресс + quick-сценарий (онбординг → safety acks →
   сборка → демо-баннер → «Почему?» → Escape) + отсутствие горизонтального overflow на 390×844 и 430×932.
5. Prettier по изменённым файлам (`npx prettier --check ...`) → чисто; `git diff --check` → 0.
6. Визуальный прогон 390×844 и 1440×900 (dev-сервер `http://127.0.0.1:3000`, `BROWSER=none`; скриншоты
   только в `%TEMP%`, не в репозитории): переключатель/онбординг/сводка/диалог «Почему?»/Quick-3 шага/
   Pro-8 шагов; без переполнений, фокус-ловушка и Escape работают, текст пояснений ≥12px, 44px-тапы.
7. Read-only ревью `reviewer` и независимый `verifier`: сверка `file:line`, отсутствие обхода гейтов,
   отсутствие дублей источников/новых PMID.
8. **Safety-чек (обязательный):**
   - режимы не открывают обход гейтов: в Quick `build` недоступен без 3 подтверждений мини-скрина;
     readiness-чек-лист (`wizard-nav:368-515`) виден; `savedPainSafetySS` → `closed-loop` → `safetyGated`
     (`PlanView:297-371,1129-1157`) и `safety-override-block` (`PlanView:2250-2340`) работают во всех
     режимах; caution без данных по-прежнему блокирует повышение (`closed-loop:145-175`); `bulgarianGate`
     (`selector:42-50`) не обходится через Путь A; демо-ПМ-баннер и ack (`Constructor:3594-3623`) на месте;
   - **ПЭД без доз:** в Быстром нет полей доз; в UI/пояснениях нет строк доз из `ped.details`
     (`ped:71,76,81`); `ped-honesty-note` в Обычном на месте; `enhanced` показывает контекст, а не
     назначение; `mrvMult` объясняется без дозирования;
   - подтверждено, что `workMode` не меняет план (`input` с `quick`/`pro` → одинаковый контент),
     `compareSSPlans`/replan/derived/библиотека не затронуты; legacy без поля = `normal`; CSV/старые
     печатные секции не изменились байт-в-байт без `workMode`.
