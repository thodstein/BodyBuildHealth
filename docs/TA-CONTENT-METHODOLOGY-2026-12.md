# Контент-анализ ТА/стронга: описания упражнений и методика тренинга (2026-12-15)

> Задача: «описание упражнений в планах, что зачем почему, методика тренинга тяжёлой атлетики».
> До этого паритет с BB-Auto мерился контролами, guard-ами и числом тестов — контентный слой
> (инструкции к упражнениям, «что/зачем/почему», методика) не сравнивался и в SS отсутствовал.
>
> **Обновление 2026-12-17 (волна 6):** `strength-sport-exercise-instructions.engine.ts` расширен полями
> `stretch/peak/mmc/tempo/order/progression` для всех 99 id (таблицы по 9 паттернам + 23 точечных override; `mmc` —
> «ориентир, не диагноз», без выдуманных PMID); добавлены `listAllInstructionSummaries()` (99) и
> `searchInstructionIds(query)` (ё→е, AND по словам, RU-синонимы), а в `StrengthTechniqueCard.tsx` — поиск по всем 99 id,
> секции профиля (`technique-stretch|peak|mmc|tempo|order|progression`) и статус поиска (role=status).
>
> **Волна 7 (2026-12-17, наполнение богаче BB-Auto):** `StrengthSmEventPlaybookCard` (38 ивентов — сетап/шаги/cue/ошибки/прогрессия/
> безопасность/регламент), `StrengthTaRulesCard` (IWF Rules Pro — 8 секций/32 пункта из проверенных констант репо),
> `StrengthMethodologyGuideCard` (10 разделов/36 пунктов + все 9 evidence-тегов), `StrengthCyclesGuideCard` (32 цикла,
> источники 26 explicit/6 not_stated, сравнение), `StrengthSmCuePackCard` (18 тегов ошибок + 6 фазовых гайдов из
> `SM_CORRECTIVES`/`SM_BIOMECH`), `StrengthGlossaryProCard` (53 термина + 10 FAQ в 4 категориях). Доки:
> `docs/TA-CONTENT-SM-EVENT-PLAYBOOK-2026-12.md`, `TA-CONTENT-IWF-RULES-2026-12.md`, `TA-CONTENT-METHODOLOGY-GUIDE-2026-12.md`,
> `TA-CONTENT-CYCLES-GUIDE-2026-12.md`, `TA-CONTENT-SM-CUE-PACK-2026-12.md`, `TA-CONTENT-GLOSSARY-PRO-2026-12.md`;
> новые PMID не добавлялись, Robi/BVDG/рекорды — «нет данных».

## 1. Что есть у BB-Auto и чего не было у ТА/стронга

| Контент-актив | BB-Auto | ТА/стронг до этого прохода |
|---|---|---|
| Инструкции к упражнению | `bb-exercise-instructions.engine.ts` (309 строк): профиль `pattern`, `cues`, `stretch`/`peak`/`mmc`, `tempo`, `restSeconds`, `order`, `progression`, `mistakes`, `source` | нет: только `SS_TECHNIQUE` — 85 коротких фраз техники на 87 `SS_EX_META` и 99 id из `SS_CYCLES` |
| Покрытие техники | каталог + Exercise Lab (`exercise-biomechanics-db.ts`, `target-muscle-db.ts`), fallback по паттерну | **14 id без техники**: `ab_rollout`, `box_jump`, `db_shrug`, `deadlift_max`, `good_morning`, `hammer_curl`, `hanging_leg_raise`, `kettlebell_swing`, `ohp_seated`, `plank`, `plank_walkout`, `rope_climb`, `sandbag_toss`, `tricep_pushdown` |
| «Что / зачем / почему» | «Паттерн / Техника / Порядок / Прогрессия» в `comment` плана + `executionProfile` у упражнения | нет: `ex.comment` — только предупреждения builder (Opener, хват, контест-прогрессия, cluster, RPE-cap и т.п.) |
| Типичные ошибки | `mistakes` (Exercise Lab / каталог) | нет |
| Методика в плане | методики в параметрах (DUP, суперсеты, схемы объёма, негативы) + пояснения в шаге плана | только движковые строки `plan.rationale` (срез 3 строк) и абзац Gantt; отдельного объяснения «что/зачем/почему» нет |
| Показ в UI | `bb-step-plan.tsx`: «Техника · паттерн · темп · порядок», cues, ошибки; `bb-hub-exercise-tab.tsx` | нет |
| Печать | инструкции в комментариях/шаге плана | таблица и про-секции без объяснений упражнений и методики |
| Тесты контента | 14 тестов в 3 файлах (`bb-exercise-instructions`, `bb-instructions-level`, `bb-instructions-source`) | нет ни одного теста на полноту/содержание техники |

## 2. Что добавлено

### 2.1. `src/engines/strength-sport/strength-sport-exercise-why.ts`

Для **99 id** (все `SS_EX_META` + все упражнения `SS_CYCLES`) — запись «что / зачем / почему»:

- `what` — что развивает;
- `why` — зачем упражнение в плане ТА/стронга;
- `technique` — техника (`SS_TECHNIQUE` + 14 добитых id, теперь покрытие 100%);
- `mistakes` — типовая ошибка;
- `order` и `progression` — место в сессии и логика прогрессии по семейству;
- `family` / `familyLabel` — 8 семейств: `classic`, `pull` (тяги классики), `deadlift` (становая/RDL), `squat`, `press`,
  `accessory`, `conditioning`, `strongman`;
- `source` — источник методики по семейству (не медицинское число).

`exerciseWhy(id)` возвращает `null` для неизвестного id (честно, без шаблона-затычки);
`exerciseWhyText(id)` — компактная строка для печати; `exerciseWhyIds()` — список id.

Ключевые примеры:

| id | Семейство | Что | Зачем | Ошибка |
|---|---|---|---|---|
| `snatch` | classic | Скоростно-силовая база: тяга, подрыв, уход в сед, фиксация над головой | Соревновательное упражнение №1: объём и техника классики — ядро подготовки | перекос на носки, ранний сгиб рук, потеря фиксации над головой |
| `snatch_pull` | pull | Тяга рывковой классики до груди | Сила второй тяги и позы, 90–110% рывка | высокий таз, отрыв от бедра, сгибание рук |
| `overhead_squat_v2` | squat | Присед со штангой над головой | Сила и подвижность оверхед-позиции — прямое перенесение на рывок | прогиб в пояснице, локти вниз |
| `back_squat` | squat | Базовый присед со штангой | Силовая база ног и корпуса; коррелирует с тоталом | колени внутрь, отрыв пяток, потеря глубины |
| `tire_flip` | strongman | Переворачивание покрышки | Присед + взрыв + толчок коленом | недобор глубины, толчок руками без ног |
| `kettlebell_swing` | conditioning | Мах гирей | Взрыв бёдрами и задняя цепь | приседание вместо маха, спина |

Классификация — явными наборами (плюс fallback-regex для `classic`/`press` на оставшихся id):
`kettlebell_swing` и `box_jump` — `conditioning`, а не `strongman`; `clean_pull`/`snatch_pull` — `pull`
(Everett + Zecchin); `deadlift`/`sumo_dl`/`rdl`/`good_morning`/`deficit_pull`/`pause_pull` — отдельное семейство
`deadlift` (по `basePmFor` считаются от становой; свой источник/порядок/прогрессия, без «90–110% классики»);
`deadlift_max`/`axle_deadlift`/`car_deadlift*` — `strongman` (ивент «макс. тяга»/снаряд);
`front_squat_clean_grip` — `squat`, `face_pull`/`pullup` — `press`, `leg_press`/`calf_raise`/`hanging_leg_raise` — `accessory`.

### 2.2. `src/engines/strength-sport/strength-sport-ta-methodology.ts`

9 строк методики с источниками (`taMethodologyRows(mode?)`; строка `strongman` — только для
`strongman`/`hybrid`):

| id | Тема | Суть | Источник |
|---|---|---|---|
| `phases` | Фазы и блоки | Накопление 65–80% → интенсификация 75–90% → пик 85–100% → тейпер; делод каждые 3–4 нед; block 3/3/3/1 | IWF Club Coach Manual L1; TA-PLANNER-AUDIT-2026-11 §6.2; block 3/3/3/1 — `strength-sport-progression.ts` (phaseForWeek); авто-делод — `strength-sport-taper.engine.ts` (autoDeloadWeeks) |
| `intensity` | Интенсивность и коридоры весов | % ПМ × коэффициент варианта; power snatch 0.80–0.85, power clean 0.80–0.90, фронт 0.85–0.93, OHS 0.65–0.70, тяги 0.80–1.05 классики (рабочий коридор плана 90–110%) | Everett (Catalyst, 2013); Zecchin 2023 (PMID 36728004); TA-SM-PLANNER-PRO-2026-12 §2 (`VARIANT_PM_FACTOR`) |
| `volume` | Объём и волна | волна по лифтам; кламп снижения −30%; Haff 2011 ≥200/≤100 сетов; делод 45–50% | TA-PLANNER-AUDIT-2026-11 §6.2; TA-SM-PLANNER-PRO-2026-12 §9в, §10; Haff 2011; Helms |
| `variants` | Варианты классики | power/hang/muscle/дефицит/блоки/паузы; силовые варианты — техника/разгрузка | Everett 2013; TA-SM-PLANNER-PRO-2026-12 §2; `VARIANT_PM_FACTOR` (pool) |
| `rpe` | RIR / авторегуляция | RIR-ориентир в подходах; RPE-cap −2.5% (builder, MyStrengthBook); RIR/RPE валидирован для приседа/аксессуаров, но не заменяет назначение веса; HRV — совет | TA-PLANNER-AUDIT-2026-11 §6.8; `strength-sport-builder.engine.ts` (RPE-cap); Zourdos 2016; MyStrengthBook |
| `taper` | Тейпер | WL_TAPER: W-1 объём ×0.60 / вес ×0.90, W-2 ×0.70 / ×0.92, классика/приседы по таблице `TAPER_CESSATION_DAYS` (рывок/толчок 5 д, приседы 6 д; `cessationDaysFor` муж +1 д); дат-тейпер `taperLengthDaysFor` — 8 д (♂) / 5 д (♀); последний C&J 10–14 д, рывок 7–10 | TA-PLANNER-AUDIT-2026-11 §6.5; `strength-sport-taper.engine.ts` (WL_TAPER, taperCessationSummary, taperLengthDaysFor); Bosquet 2007; Winwood 2023; Everett 2016 |
| `attempts` | Попытки и старт (IWF) | 3+3, шаг 1 кг, +1 кг после успеха, 20-кг правило; 92/97/102 — эвристика; диски 20/15, замки 2×2.5 | IWF TCRR 2025 §§6.4.1, 6.6.2–6.6.13; TA-PLANNER-AUDIT-2026-11 §6.6, §6.9; TA-SM-PLANNER-PRO-2026-12 §9д |
| `special` | Женщины, мастера, юниоры | те же принципы (Kraemer 2025), фазы индивидуально (McNulty 2020; D'Souza 2026), ферритин <40 — скрининг, RED-S (IOC 2023), мастера Huebner 2019 / IMWA Q-Masters, юниоры — техника прежде веса | TA-PLANNER-AUDIT-2026-11 §6.1, §6.7, §6.9; TA-SM-PLANNER-PRO-2026-12 §7–9г; Huebner 2019/2023; IOC 2023 (PMID 37752011) |
| `strongman` | Стронг-ивенты | формат контеста определяет попытки; покрышка — фиксированная масса; йок 3–4×BW; step-тейпер Winwood | Winwood 2018 (JSCR 32(5):1181-1196); Winwood 2026 (PMID 42611173); TA-SM-PLANNER-PRO-2026-12 §2–4, §9в; `strength-sport-taper.engine.ts` (cessationDaysFor) |

### 2.3. UI плана (`StrengthSportPlanView.tsx`)

- Под заголовком каждого упражнения — короткая строка «**Что:** …» (`data-ss="ex-why-short"`),
  видна и в свёрнутой карточке.
- В раскрытой карточке — блок `data-ss="ex-why"`: «Что развивает / Зачем в плане / Техника /
  Ошибка / Порядок в сессии + Прогрессия / Источник».
- Отдельная сворачиваемая карточка методики (`data-ss="methodology"`) сразу после «Сводки плана»:
  заголовок по `plan.mode` («Методика тренинга тяжёлой атлетики» / «…стронга» / «…ТА и стронга»),
  все строки `taMethodologyRows(plan.mode)` с источниками.

### 2.4. Печать (`strength-sport-export.ts`)

- `buildExerciseWhySection(plan)` — уникальные упражнения плана с «что / зачем / техника / ошибка /
  порядок / прогрессия / источник» (все динамические строки через `escHtml`).
- `buildMethodologySection(mode)` — принципы методики с источниками.
- Обе секции вставлены в `buildStrengthPrintHtml`; CSV остаётся 16 колонок, а XLSX — настоящий бинарный
  (SheetJS): лист «План» (16 колонок) + листы «Упражнения» (что/зачем/почему) и «Методика»; HTML-XLS
  оставлен фолбэком.

## 3. Честные границы

- Все числа и коридоры — из уже проверенных источников репозитория: `docs/TA-PLANNER-AUDIT-2026-11.md` §6,
  `docs/TA-SM-PLANNER-PRO-2026-12.md` §2–4, §9–10 и кода движка (`strength-sport-builder.engine.ts`,
  `strength-sport-taper.engine.ts`, `strength-sport-pool.engine.ts` — см. колонку «Источник»); новых медицинских чисел
  в этом проходе нет.
- Внешние источники в этой среде недоступны (EPMC abort, PubMed 429) — ничего не добиралось по памяти.
- Подсобка/кондиция/стронг-аксессуары: источник помечен как «общая силовая практика / кондиция; без
  выдуманных нормативов», а не fake-ссылка.
- Волна 6 (2026-12-17) добавила `stretch/peak/mmc/tempo/order/progression` для всех 99 id инструкций и поиск по
  каталогу в `StrengthTechniqueCard`; глубокий Exercise Lab-уровень (биомеханика по фазам, адаптация темпа по уровню,
  видео/облако) остаётся вне этого прохода.

## 4. Источники

- `docs/TA-PLANNER-AUDIT-2026-11.md` §6 (IWF L1, Haff 2011, Everett/Catalyst, Zecchin 2023 PMID 36728004,
  Winwood, Bosquet 2007, Zourdos 2016, Huebner 2019/2023, IWF TCRR 2025 §6.9).
- `docs/TA-SM-PLANNER-PRO-2026-12.md` §2–4, §9–10 (VARIANT_PM_FACTOR, WL_TAPER, попытки, диски,
  RED-S/перименопауза, Helms 45–50% делода, Winwood 2018/2026).
- BB-эталон: `src/engines/bb/bb-exercise-instructions.engine.ts`, тесты `bb-exercise-instructions.test.ts`,
  `bb-instructions-level.test.ts`, `bb-instructions-source.test.ts`, UI `bb-step-plan.tsx`, `bb-hub-exercise-tab.tsx`.
