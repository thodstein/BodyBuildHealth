# ARM-планировщик: два пути, data-driven генерация, все входы и режимы (2026-12-21)

> Проектная спецификация. Часть пакета `docs/ARM-PLANNER-REDESIGN-INDEX-2026-12-21.md`.
> Базируется на анализе (`ARM-PLANNER-ANALYSIS-2026-12-21.md`), паритете (`ARM-PLANNER-BB-AUTO-PARITY-2026-12-21.md`),
> исследовании (`ARM-PLANNER-RESEARCH-2026-12-21.md`) и текущем движке (`src/engines/arm/**`).
> Код в этом запуске не менялся; все числа-цели — продуктовые требования, не медицинские нормативы.

## 1. Целевая архитектура: один выход, два входа, три режима

```
                         ┌────────────────────────────┐
  ARM Home (лендинг) ──▶ │ Режим: Быстрый │ Обычный │ Про │
                         └──────────────┬─────────────┘
                                        │
              ┌─────────────────────────┴─────────────────────────┐
              ▼                                                   ▼
   ПУТЬ A «Готовые программы»                         ПУТЬ B «Генерация по данным»
   каталог полных программ (≥64)                       нормализованный вход (123+ поля,
   фильтры → деталь → сравнение →                      профиль, дневник, диагностика,
   faithful / adapt → компилятор                       фарма-контекст, readiness)
              │                                                   │
              │  ArmReadyProgram                                  │  ArmResolvedInput
              ▼                                                   ▼
   arm-ready-program.engine                        arm-generation pipeline (v2)
   (компиляция в ArmPlan + safety-override)         volume → selector → schedule →
              │                                     load → periodization → safety →
              │                                     finalize → validate → rationale
              └─────────────────────────┬─────────────────────────┘
                                        ▼
                    ArmPlan (единая схема + explanations + provenance)
                                        │
          ┌─────────────────────────────┼─────────────────────────────┐
          ▼                             ▼                             ▼
  UI/APK: план, «почему»,     Export: печать/HTML, CSV, XLSX,   Runtime: календарь,
  графики, варианты, diff     JSON, Markdown, ICS, отчёт тренеру  SessionPlayer (track:'arm'),
                                                                 live-лог → feedback → replan
```

**Принципы:**
- **Один выход** `ArmPlan`: оба пути обязаны пройти одну валидацию, safety-гейты, финализатор, объяснения и
  экспорт. Это гарантирует, что готовая программа — не «второй формат», а полноценный план.
- **Никаких декоративных полей:** каждое поле входа либо влияет на план (сеты/повторы/нагрузка/выбор/фаза/
  расписание/гейты), либо на нормативный вывод (ready-план, meet-day, дисклеймер), либо удаляется из входа.
- **Детерминизм:** одинаковый `ArmResolvedInput` + версия каталога/движка → одинаковый `ArmPlan` (включая
  объяснения). В build-path запрещены `Math.random()`, `Date.now()`, `new Date()` без явной даты; fallback на
  «сегодня» допустим только в UI-слое с явным флагом и не влияет на сохранённый план.
- **Прозрачность:** каждое изменение (включая safety-override и адаптацию готовой программы) отражается в
  структурированном `explanations[]` и `diff`.
- **Безопасность:** PED/травмы/боль/возраст/пол/лабораторные флаги — только гейты и предупреждения; никаких
  новых медицинских чисел и назначений.

## 2. Путь A — «Готовые программы»

### 2.1 Что сейчас и почему это не путь

Сейчас `ARM_PROGRAM_LIBRARY` (`arm-program-library.ts:206`) — 47 записей (27 циклов + 20 сплитов), каждая
содержит только `id/title/kind/discipline/weeks/level/tags/description/patternId?/cycleId?/source`; недели
цикла — карта фаз, сплит — шаблон недели; **ни одного упражнения/сета/дня с нагрузкой нет**. Выбор записи
лишь проставляет `patternId`/`cycleId`/`level`/`weeks` и запускает тот же параметрический билдер. Поэтому
«путь готовых программ» сегодня = 3 дублирующих пикера и никакой предсказуемости «программа как написана».

### 2.2 Модель данных `ArmReadyProgram` (новая)

```ts
type ArmProgramProvenance = {
  kind: 'official_rules' | 'evidence' | 'practice' | 'project_method';
  author?: string;              // имя тренера/организации, если реально указано
  url?: string;                 // ссылка на публичный источник
  checkedAt?: string;           // ISO-дата проверки
  note: string;                 // честная пометка (напр. «практика, не РКИ»)
};

type ArmReadyProgram = {
  id: string; title: string; subtitle?: string;
  discipline: 'armwrestling' | 'armlifting' | 'hybrid';
  goals: ArmGoal[]; levels: ArmLevel[]; techniques: ArmTechnique[];
  weeks: number; daysPerWeek: number; sessionMinutes?: number;
  equipmentProfiles: Array<'full_gym' | 'home_minimal' | 'travel'>;
  implements: ArmImplementId[];          // обязательные/желательные имплементы
  requires: { benchmarkKeys?: ArmBenchmarkKey[]; workMaxKeys?: ArmMuscleKey[]; minLevel?: ArmLevel };
  contraindications: Array<'elbow' | 'wrist' | 'shoulder' | 'humerus' | ...>;
  tags: string[];
  provenance: ArmProgramProvenance;
  description: string; whyForWhom: string[]; tradeoffs: string[];
  /** Полная структура; каждая неделя/день/упражнение — как есть, без скрытых генеративных решений. */
  weeksPlan: Array<{
    week: number; phase: ArmPhase; focus: string; note?: string;
    sessions: Array<{
      dayIndex: number; sessionTag: ArmSessionTag; title: string; focus: string;
      durationMin?: number; isTable?: boolean;
      exercises: Array<{
        exerciseId: string; role: 'primary' | 'accessory' | 'table' | 'prehab' | 'test';
        sets: number; repsRange: [number, number] | { holdSec: number };
        rir: number | [number, number]; restSec?: number; tempo?: string;
        load: { kind: 'pctWorkMax' | 'pct1rm' | 'kg' | 'bodyweight' | 'band' | 'holdSec' | 'benchmarkPct';
                value?: number; exerciseWorkMaxKey?: string; note?: string };
        cues?: string[]; note?: string;
      }>;
    }>;
  }>;
  adaptationRules: {
    allowExact: boolean; minWeeks: number; maxWeeks: number;
    canScaleVolume: boolean; canTrimForTime: boolean; canSwapEquipment: boolean;
    canAdaptInjury: boolean; canInsertPeaks: boolean;
    protectedBlocks?: string[]; // что нельзя менять в faithful-режиме без предупреждения
  };
};
```

**Обязательные проверки каталога (тесты-линтеры):**
- все `exerciseId` существуют в `exercise-catalog-arm` (связь 1:1, без строковых опечаток);
- `sets ≥ 1`, `reps`/`hold` в допустимых границах, `rir` целое/диапазон в 0–5, `load.kind` согласован с упражнением;
- `weeksPlan.length === weeks`, число сессий в неделю соответствует `daysPerWeek` или явно документировано;
- `provenance.kind` обязателен; для `practice`/`project_method` запрещены формулировки «доказано/РКИ»;
- ни одна программа не обещает медицинский результат; противопоказания и safety-гейты заполнены;
- каждая программа компилируется в валидный `ArmPlan` (faithful и adapt) — smoke-тест каталога.

### 2.3 Состав каталога (цель ≥64 полные программы)

| Сегмент | Кол-во | Покрытие |
|---|---:|---|
| Армрестлинг | **28** | 4 стиля (hook/toproll/press/balanced) × уровни beginner/intermediate/advanced × цели strength/peaking/hypertrophy/endurance/maintenance × 4/6/8/12 недель; 2–6 дней; full_gym/home_minimal/travel; male/female/masters/return-to-load в special |
| Армлифтинг | **22** | RT / Axle / Pinch / Hub / IronMind Block / Saxon / CoC / Silver Bullet / комбинированные; база 4–6 нед, сила 8–12, пик 4–8; 2–5 дней; split по имплементам; полный набор инвентаря/минимум |
| Гибрид (стол + платформа) | **8** | 6–12 недель, 3–5 дней; соотношение стол/зал/имплементы; подготовка к старту по армрестлингу с поддержкой хвата |
| Special | **6** | female (2), masters 40+ (1), возврат к нагрузке (1), home (1), travel (1) |
| **Итого** | **64** | + существующие 27 циклов и 20 сплитов остаются как «пресеты/влияния» и материалы для компиляции; ни один не удаляется |

**Источники контента:** (а) существующие 27 циклов/20 сплитов как структура фаз/дней; (б) проверенные
официальные правила/стандарты (WAF/AUSA/IronMind) для имплементов/попыток/взвешивания; (в) практика тренеров
из research-дока (StrengthLog, TAWF, Gegns, Max Polishchuk) — с пометкой `practice`; (г) методические
разработки проекта (`project_method`) на базе движка. **Никаких выдуманных авторств и «научных» чисел.**

### 2.4 Пользовательский сценарий пути A

1. **Home → «Готовые программы»** (или вкладка/шаг «Библиотека»).
2. **Фильтры:** дисциплина, цель, уровень, стиль, недели, дни/нед, оборудование/инвентарь, имплемент,
   special (female/masters/return/home/travel), теги; поиск; сортировка (релевантность/новизна/длина/уровень).
   Фильтры применяются мгновенно, выбранные — чипами с «×», счётчик результата, сброс.
3. **Карточка-деталь** (полный экран/шит): описание, «кому подходит/кому нет», требования (инвентарь,
   бенчмарки), структура по неделям/дням, объём по мышцам, распределение стола/зала, длительность сессии,
   сложность/нагрузка на сухожилия, provenance/источник, «почему эта программа», «ограничения и замены».
4. **Сравнение 2–4 программ:** недели, дни, объём по группам, стол/зал, оборудование, требования,
   противопоказания, provenance; отличия подсвечены.
5. **«Применить»:**
   - **Точно (`faithful`)**: программа компилируется как написана; safety-фильтры (травма/боль/возраст/
     мобильность/оборудование/медицинские гейты) могут только заблокировать или заменить опасный элемент с
     явным предупреждением и записью в `diff`; никакого «тихого» масштабирования.
   - **Адаптировать (`adapt`)**: мастер из 1–2 экранов: дата старта/пики/длительность, дни/нед и лимит времени,
     оборудование/зал, травмы/боль/мобильность, слабые точки/специализация, workMax/бенчмарки, уровень/цель;
     на выходе — `diff` (что изменено и почему) + план.
6. **Мои программы:** сохранённые готовые/адаптированные планы, избранное, недавние; «сохранить как программу»
   (из Path B) с пометкой `project_method`, если параметры не совпадают с каталогом.

**Что убираем:** три дублирующих пикера (`SplitList`, `CyclePickerList`, `ArmProgramLibraryPicker` внутри
конструктора) → один компонент библиотеки; выбор сплита/цикла остаётся в PRO как явный «пресет/влияние»
с объяснением, чем он отличается от готовой программы.

## 3. Путь B — data-driven генерация (без шаблона)

### 3.1 Что уже есть в `buildArmPlan` и что меняем

Сильные стороны текущего движка: rule-based выбор упражнений по тегу сессии и мышце, расчёт сетов/повторов/
RIR/веса, фазы/пики/тейпер/делод, финализатор с 20 проходами, safety-гейты, валидатор, worker. Проблемы:
- вход раздут и частично декоративен (см. §4);
- сплит обязателен (fallback на первый), `daysPerWeek` не выбирает сплит;
- выбор упражнений — набор эвристик без явного scoring/constraint-контракта;
- объём задаётся внутри (MRV/MEV), но нет входов `volumeGoal/volumeRamp/volumeWave`;
- объяснения — свободные строки, не связаны с упражнениями/неделями/правилами;
- статус `volumeLandmarks` всегда `optimal`; несколько багов (см. analysis §4.1).

**Целевой конвейер `buildArmPlanV2(input, deps)`** (сохраняет совместимость: старый `buildArmPlan`
делегирует в v2 после нормализации; фича-флаг на время миграции):

#### Этап 0. `resolveArmInput` (новый `arm-input-contract.ts`)
- Принимает `ArmBuilderInput` + `ArmPlannerContext` (режим, путь, профиль, дневник, диагностика, wearables,
  фарма-контекст, календарь, сохранённые замеры, предыдущие планы).
- Валидирует типы/диапазоны/даты (ISO-only), нормализует алиасы, подставляет дефолты **явно** (в `resolved`
  сохраняется источник каждого значения: `user`, `profile`, `diary`, `diagnostic`, `default`, `mode`).
- Строит `inputRefs` для будущих объяснений; блокирует сборку при критических ошибках с понятными
  сообщениями (не тостом).
- Возвращает `ArmResolvedInput` (иммутабельно; builder не читает localStorage/время).

#### Этап 1. Цель и ограничения (`arm-constraints.ts`)
- Из `discipline/goal/level/technique/weeks/daysPerWeek/maxSessionMinutes/age/sex/injuries/pain/...` строит:
  - целевой профиль: приоритетные мышцы/паттерны, допустимые теги сессий, минимальные/максимальные объёмы;
  - жёсткие ограничения (исключённые упражнения, травмы/мобильность/боль, оборудование, лимит времени,
    возврат к нагрузке, подростковый гейт, PED/мед-флаги);
  - мягкие предпочтения (стиль, любимые упражнения, ротация, SFR, разнообразие);
  - план фаз (если не задан цикл/пики): `distributeArmPhases` + `volumeGoal/volumeRamp/volumeWave` + делоды.
- Инвариант: ни одно ограничение не «тонет» в эвристиках; каждое отражается в `constraints.log`.

#### Этап 2. Распределение объёма (`arm-volume-allocation.engine.ts`)
- Берёт `ARM_VOLUME_LANDMARKS_DB` (18 мышц × 4 уровня) и применяет:
  `volumeGoal` (MEV/MAV/MRV как цель), `volumeRamp` (standard/preloaded/flat), `volumeWave`,
  recovery-множители (сон/HRV/стресс/калории/белок/лабораторный множитель/recoveryMultOverride),
  PED-контекст (только существующие эвристики), специализацию/слабые точки, пол/возраст/bodycomp,
  ограничения по сухожилиям, ACWR/чек-ины/боль, возврат к нагрузке.
- Возвращает `weeklyTargets[muscle][week]` + `mev/mav/mrv` + `factors[]` (что и на сколько повлияло) +
  статус (`below_mev/mev/mav/mrv/over_mrv`), который реально считается (исправить E5).
- Все числа — существующие константы движка; новые коэффициенты не вводятся без источника/пометки.

#### Этап 3. Выбор упражнений (`arm-exercise-selector.engine.ts`)
- Кандидаты: каталог ARM; фильтры: оборудование (строгая модель), травмы/мобильность/боль, исключённые,
  уровень (difficulty gate), возраст/гейты, доступность по имплементам.
- Скоринг (детерминированный, без random):
  `score = wStyle·styleMatch + wWeak·weakPointMatch + wRole·roleMatch(primary/accessory/table/prehab)
  + wSFR·sfr + wFresh·rotationFreshness + wFav·favorite − wFatigue·fatigueCost − wConflict·jointConflict`
  (веса — константы движка с пометкой «эвристика», настраиваемые в PRO).
- Жёсткий tie-break по `exerciseId`/порядку каталога; учитывает `rotationMode`, `bicepsEmphasis`,
  `gripImplement`, `cooldownHistory`, замены по оборудованию и травмам.
- Результат: `selectionPlan` (на каждую роль/день/неделю) + `reasons[]` для объяснений.

#### Этап 4. Построение расписания (`arm-schedule-solver.ts`)
- Если `patternId` задан пользователем/циклом — использует его; если нет — **подбирает/генерирует** сплит под
  `daysPerWeek`, `maxSessionMinutes`, strict/preferred дни, стиль, дисциплину, оборудование, `tableTimeRatio`,
  `sparring`, фазу, травмы и восстановление (вместо fallback на первый сплит). `daysPerWeek` теперь реально
  влияет (исправить E2).
- Раскладывает недельные цели по дням: теги сессий, приоритеты, 48-часовой интервал для высокоинтенсивной
  работы одной группы и 48–72 ч для тяжёлого стола (правило-практика TAWF/StrengthLog, настраиваемое),
  «стол» отдельно от тяжёлых тянущих дней, лимит времени сессии (число упражнений/сетов), день ног/якорь,
  тест-неделя, sim-неделя, travel-неделя; опция `loadStrategy: mixed_weekly` — «трогать все качества каждую
  неделю» (практика TAWF) наряду с блочной периодизацией.
- Результат: `weeks[]` skeleton (день/тег/фокус/длительность) + причины выбора.

#### Этап 5. Нагрузка, повторы, RIR (`arm-load-prescription.engine.ts`)
- `workMax` (мышца/упражнение/бенчмарк/калибровка/предыдущий план/факт) → `effectiveWorkMax`; если максимума
  нет — вес `0`/«ориентир», НЕ выдуманное число (как сейчас).
- Проценты/RIR из существующих таблиц движка и целей/фаз/уровня; RIR 0–5 clamp; для изометрии — холды;
  для бенчмарков — kg/сек/CoC-уровень; `workMaxByExercise` — точный вес; округление до доступного шага
  (`loadIncrementKg` или 0.5 кг, если инвентарь не задан — пометка).
- `intensityTechnique` (ARM-совместимые: singles, drop-set, flat pyramid, RFD — только если явно поддержаны;
  иначе поле удаляется, см. §4.1), `tempoProfile` (если решим поддержать — иначе не добавлять),
  `restSec`/`holdSec` из каталога/правил.
- Каждый вес/повтор/RIR получает `source` и `isEstimate`.

#### Этап 6. Периодизация и прогрессия
- Фазы: `distributeArmPhases` / цикл / `peaks` / годовой блок; `loadStrategy` (auto/linear/double/wave/
  double_progression/rpe_based/top_set_backoff — только реализованные и объяснённые стратегии);
- Прогрессия по неделям: существующие `progressionForWeek` + `resolveProgressionRates` (без выдуманных
  процентов; при отсутствии ставки — явная практика по умолчанию с пометкой);
- `autoDeload`/`deloadType` (volume/neural/pump/mini — только безопасные ARM-варианты; без медицинских
  обещаний) и триггеры ACWR/боль/чек-ины/readiness;
- Тейпер: выбор модели `waf_classic (3 нед, практика)` / `short_5_9d (Winwood 2026, самоотчёты)` / `none`,
  адаптивный тейпер, мультипик; явно показывать, какая модель выбрана и почему;
- Кросс-мезо: `previousPlan`/`previousPlans`/`cooldownHistory` + факт (`diary`, compliance) → стартовые веса
  и ротация без фантазийных прибавок.

#### Этап 7. Safety-гейты и авторегуляция
- Порядок: травмы/мобильность/боль → ACWR/готовность/сон/HRV/чек-ины → возврат к нагрузке → подростковый/
  возрастной/пол/женский гейт → PED-контекст/мед-флаги → humerus-axis/hook-cap/сухожильный лимит → лимиты
  сессии/времени → equipment.
- Каждый гейт либо меняет план (с записью `appliedRules[]`), либо блокирует (с понятной причиной), либо
  выдаёт предупреждение; «молчаливых» effects нет.
- Red-флаги/боль `stop` → блокировка опасных упражнений и рекомендация к врачу (не диагноз).

#### Этап 8. Финализация, валидация, объяснения, снапшот
- Сохранить существующие ~20 проходов `arm-finalize` (баланс, MEV-floor, hook-cap, частота, тест-неделя,
  тех-курикулум, сухожилия, возврат, лимиты, порядок, холды, дедуп углов, indirect rebalance) с исправлением
  скрытых мутаций (E16) и двойного вызова `splitMuscleFrequency`.
- `validateArmPlan` + `arm-plan-score` + новые проверки: session time ≤ `maxSessionMinutes`, split соответствует
  `daysPerWeek`, все объяснения покрыты, нет `NaN`, `sets === workSets.length`, PED-гейты.
- `arm-rationale.engine.ts` строит `plan.explanations[]` (см. `ARM-PLANNER-EXPLANATIONS-2026-12-21.md`),
  а `plan.rationale[]` остаётся краткой строковой выжимкой для обратной совместимости.
- `refreshArmPlanSnapshot` + `buildContext` (нормализованный вход/источники/версия движка/каталога).

### 3.2 Почему это «грамотная data-driven генерация»

1. **Каждый вход имеет причину и следствие.** Контракт + реестр правил + тесты чувствительности (см. §4).
2. **Нет шаблонной зависимости.** Path B не требует `patternId`/`cycleId`: расписание и упражнения выводятся
   из целей, ограничений и скоринга. Готовые программы — отдельный путь A.
3. **Явная работа с отсутствием данных.** Нет максимума → нет выдуманного веса; нет дневника → базовые
   правила без ложной «персонализации»; HRV/сон — мягкие сигналы с прозрачным правилом.
4. **Конфликты разрешаются приоритетом безопасности:** травма/боль/red flag > медицинские/PED-предупреждения >
   лимит времени/оборудование > слабые точки/стиль > предпочтения.
5. **Все изменения объяснимы:** `appliedRules[]`, `explanations[]`, `selectionReasons`, `diff`.
6. **Воспроизводимость:** версия движка/каталога/правил в снапшоте; golden-тесты.

## 4. Полная карта «вход → эффект» (все параметры)

Обозначения: ✅ влияет на план/сеты/нагрузку/выбор; 🟡 частично/условно/баг/только текст; ❌ декоративно
(не читается); «Цель» — что станет после реализации (этап конвейера; для всех полей обязательна запись в
`explanations`/`rationale` при влиянии).

### 4.1 Текущие 123 поля `ArmBuilderInput`

#### A. Ядро плана

| Поле | Сейчас | Фактический эффект/проблема | Цель |
|---|---|---|---|
| `discipline` | ✅ | armwrestling/armlifting/hybrid: фильтр мышц/тегов/лимитов/тейпера | Этап 1–4: профиль дисциплины + rationale |
| `patternId` | ✅ | сплит из 20; невалидный → первый; нет авто-выбора | Этап 4: опциональный пресет; при пустом — solver |
| `level` | ✅ | лимиты, капы, difficulty gate, тейпер, старт | Этапы 1–7 + обоснование уровня |
| `goal` | ✅ | фазы, целевые множители, drop-set/endurance/суперматч-текст | Этапы 1–6: цель → объём/фазы/RIR/прогрессия |
| `technique` | ✅ | boost выбора, рабочий угол, MRV-фактор, hook-cap | Этапы 1/3/7 + выбор стиля и углов |
| `weeks` | ✅ | clamp 1..52, фазы, тест-недели | Этап 1/6 + валидация горизонта |
| `daysPerWeek` | 🟡 | только строка-подсказка; сплит не выбирается | Этап 4: авто-сплит/расписание + лимит времени |

#### B. Хват и имплементы

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `gripFocus` | ✅ | MRV хвата ×1.15/0.85; grip protocol | Этап 2/3: цель хвата + выбор упражнений |
| `gripImplement` | 🟡 | bias выбора по `IMPLEMENT_BIAS_IDS`; если упражнений нет — 0 | Этап 3: строгая привязка имплемента/альтернатив |

#### C. Максимумы, бенчмарки, калибровка, история

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `workMax` | ✅ | кг = workMax × % дня × неделя × травмы; 0 если нет | Этап 5 + честный `isEstimate` |
| `workMaxByExercise` | ✅ | точный вес упражнения | Этап 5; отображать источник и округление |
| `bench` (`rtKg, axleKg, pinchKg, hubKg, cocLevel, wristCurlLb, pronHoldSec, cupHoldSec, sideKg`) | ✅ | `effectiveArmWorkMax`→ workMaxFromBenchmarks | Этап 5; расширить недостающими имплементами (Silver Bullet, Saxon, Excalibur, FatGripz, Country Crush и др.) |
| `previousPlan` | ✅ | стартовые веса из прошлого плана × factRate | Этап 5/6 + история серии |
| `calibration` | ✅ | калибровка workMax из теста (Epley/hold) | Этап 5 + «источник: тест» |
| `calibrationPending` | ✅ | тест-блок в неделю 1 | Этап 5/6 + план тестов |
| `testWeekEvery` | ✅ | финализатор вставляет тест-неделю | Этап 6 + проверка интервала |
| `leftKg`, `rightKg` | ✅ | `planLrSplit` → unilateral bonus sets | Этап 2/4: асимметрия → доп. сеты/объём |
| `mevCalibration` | ✅ | MEV-overrides в floor | Этап 2 + 3-сигнальный протокол/дневник |
| `mevFloorZeroMuscles` | ✅ | MEV-floor для 0-сетовых мышц | Этап 2/8 |
| `coveragePriority` | ✅ | +2 упражнения/+4 сета, donor min 3, scoped frequency | Этап 1/2/4 (настраиваемый приоритет покрытия) |

#### D. Слабости, специализация, акценты

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `weakPoints` | ✅ | MRV целевых ×1.1/1.2, accessory-роль, коррекции | Этапы 2–4 + объяснение каждой точки |
| `focusGroup` | ✅ | группа фокуса | Этапы 2–4 |
| `specialization` | ✅ | спец-блок, MRV-факторы | Этапы 2/4/6 + визуал блока |
| `specializationSchedule` | ✅ | явное расписание блоков/доноров | Этапы 2/4/6 |
| `shoulderPriority` | ✅ | shoulder_stab ×1.15 | Этап 2/3 |
| `bicepsEmphasis` | ✅ | чередование incline/preacher | Этап 3 |

#### E. Оборудование, ограничения, предпочтения

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `equipment` | 🟡 | фильтр; пусто = всё; неизвестное = разрешено; grip_tool по regex | Этап 3: строгая модель + `gymProfileId` как вход |
| `injuries` | ✅ | volume/weight factor, reps cap, safety override | Этапы 1/7 + явные запреты/замены |
| `mobilityRestrictions` | ✅ | блокировка упражнений | Этапы 1/7 |
| `favoriteExercises` | ✅ | приоритет выбора | Этап 3 (мягкое предпочтение) |
| `excludedExercises` | ✅ | исключение | Этапы 1/3 |

#### F. Даты, календарь, пики, тест-симуляция

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `planStartWeek` | ✅/🟡 | якорь дат; при отсутствии — `localIsoDate()` (недетерминизм) | Этап 0/6: `startDate` явный; дата в UI обязательна для дат-логики |
| `competitionDateIso` / `calStartIso` | ✅ | авто-пик, весогонка, адаптивный тейпер, `toStart` | Этапы 1/6 + мультипик |
| `calPriority` | ✅/🟡 | окно тейпера A/B/C (только если `peaks` пуст) | Этап 6 + приоритет старта в календаре |
| `peaks` | ✅ | фазы/объёмы/RIR/тейпер/восстановление | Этап 6 + таймлайн пиков |
| `calSeries` | 🟡 | только rationale-строка календаря | Этап 1/6: серия влияет на шаблон подготовки/тейпер (или удалить) |
| `supermatch` | 🟡 | `applyContestSimToPlan`/контест-сим (rounds), rationale; на объём почти не влияет | Этап 4/7: формат матча → contest-sim + объём стола/подготовки |
| `strapExpected` | 🟡 | передаётся в contest sim; вне симуляции — нет | Этап 4/7: учесть в стартовой подготовке/технике |
| `contestSim` | ✅ | последняя неделя → техника/50 % объёма/RIR+2 | Этап 6/8 + объяснение |
| `foulIds` | 🟡 | только в `buildContestSimWeek` как текст фокуса | Этап 7: фокус симуляции + рекомендации |
| `tableSession`, `tendonFuel` | 🟡 | только rationale-строки | Этап 4/7: влиять на распределение стола/добавок (или удалить) |
| `rfd`, `explosivePct`, `fastPct`, `slowIndex` | ✅ (rfd) / 🟡 (остальные — в rationale/диагностику?) | RFD speed-сеты; explosive/fast/slow — в rationale/выбор | Этапы 3/5/7: RFD-блок и VBT-условия |

#### G. Атлет/демография/внешний вид

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `sex` | ✅ | весогонка, WAF-карта, календарь, лестница; влияет на объём/подбор? частично | Этапы 1–7 (WAF-класс, female safety, программы) |
| `ageYears` | ✅ | longevity track → делод каждые 3 нед ≥50; WAF-возраст | Этапы 1/6 + возрастные гейты |
| `bodyFat`, `leanMass` | ✅ | `computeArmRecoveryMult` (частично) | Этап 2/5: обоснованный вклад только с источником/пометкой |
| `bodyWeightKg`, `targetWeightKg` | ✅ | весогонка/заметки/WAF-карта | Этапы 1/6/7 (WAF-класс, предупреждения, не медицинские протоколы) |
| `weightClass` | ❌ | **не читается** | Удалить или вычислять из веса/пола/возраста и использовать для WAF/плана |
| `arm` | 🟡 | WAF-карта (left/right/both) | Этап 7: сторона/односторонняя работа + meet-day |
| `dominantArm` | 🟡 | `planBilateralVolume` → rationale-строка; не влияет на сеты | Этапы 2/4: доминантная рука + асимметрия → распределение |
| `paraClass` | 🟡 | WAF-карта/eligibility (в pro); не влияет на план | Этап 7: гейт старта/правил + безопасные ограничения; не диагностика |

#### H. Восстановление, лаборатория, питание, PED

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `hrvMs` | ✅/🟡 | recoveryMult; при отсутствии baseline читает `he_hrv_log` | Этап 0/2: только переданные данные + baseline; без скрытого стора |
| `sleepHours` | ✅ | recoveryMult | Этап 2 + мягкий сигнал/порог-эвристика с пометкой |
| `stressLevel` | ✅ | recoveryMult | Этап 2 |
| `labMrvMultiplier` | ✅ | clamp 0.6–1.4 → MRV | Этап 2 + источник/объяснение |
| `labWarnings` | 🟡 | rationale-строки | Этап 7: предупреждения + связь с флагами (без диагноза) |
| `calorieSurplus`, `proteinPerKg` | ✅ | nutritionMult → MRV | Этап 2 + объяснение вклада |
| `pedDoses` | ✅ | `classifyPed` → `adaptForPEDs` → cap; нет PHARMA_DB | Этап 7 + `ArmPedContext` (см. PED-док) |
| `courseIntensity` | ✅ | интенсивность курса в adaptForPEDs | Этап 7; заменить/дополнить контекстом фарма-модуля |
| `enableHumerusGuard` | ✅ | opt-out side-MRV cap | Этап 7 (оставить, явно описать) |

#### I. Дневник, готовность, боль, авторегуляция

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `diary` (`dateIso, srpe, elbowPain, wristPain, velocityLossPct`) | ✅ | autoregArmFromDiary (volume/RIR/замены), CNS, ACWR, боль | Этапы 2/6/7 + объяснения |
| `diarySessions` | ✅ | cross-meso факт, per-muscle overload ×0.8 | Этапы 2/6 |
| `checkins` | ✅ | тренд боли → делод недели 1 | Этапы 2/7 |
| `painMonitor` | ✅ | stop/deload → делод недели 1 | Этапы 1/7 (высший приоритет) |
| `acwrDangerMuscles` | ✅ | ×0.8 недели 1–2 | Этапы 2/7 |
| `acwrRatio` | ✅ | adaptiveTaper/tail | Этапы 6/7 |
| `readinessStatus`, `readinessAutoApply` | ✅ | red → делод; yellow + opt-in → −15 % недели 1; иначе — рекомендации | Этапы 2/7 + отключаемость/объяснение |
| `returnToLoad` | ✅ | капы кг/RIR/холдов на все недели | Этапы 1/7 |
| `cnsCheck`, `heavyGripThisWeek`, `plannedHeavy`, `hoursSinceHeavyPull` | ✅ (при cnsCheck) | CNS-guard volumeMult | Этапы 2/7 |
| `adaptiveTaper` | ✅ | tail multipliers | Этап 6 |

#### J. TOP/матчап/Table-IQ/техника/стол

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `oppStyle`, `oppHand`, `weightDeltaKg` | ✅ | matchup volume ×1.15–1.25 на приоритетные мышцы | Этапы 2/3 + gameplan/дриллы |
| `bouts` | ✅ | Table-IQ: iqSide ×0.8 / iqRise ×1.15; containment exercise | Этапы 3/4 + объяснения |
| `gripWeek`, `gripPhase`, `gripAuto` | 🟡/✅ | `gripWeek` фиксирует фазу на все недели; `gripAuto` не доходит до injectGripProtocol | Этапы 6/8: исправить, покрыть тестом |
| `sparring` | 🟡 | rationale/warnings only | Этап 4/7: спарринг = нагрузка → лимит стола/объёма + восстановление |
| `trackCsv` | 🟡 | rationale-строка (Kinovea) | Этап 3/7: метрики трека → коррекции/выбор упражнений (или мета) |
| `ladderFrom`, `ladderValue` | 🟡 | rationale кросс-мезо строки; не выбор имплемента | Этап 3/5: лестница → следующий имплемент/цель |
| `medleyId`, `medleyAttempts` | 🟡 | только `week.note`/rationale | Этап 3/5/7: medley-событие → приоритет имплементов/тренировок и расчёт попыток |

#### K. Циклы, прогрессия, режимы, протоколы

| Поле | Сейчас | Эффект/проблема | Цель |
|---|---|---|---|
| `cycleId`, `cycleConsent` | ✅ (условно) | фазы/тейпер/коррекция только при exact fit или consent; иначе generic + note | Этап 1/6: явное согласие/предпросмотр |
| `correctionPct`, `cyclePctPerWeek`, `mesoRatePct` | ✅ | `resolveProgressionRates` → недельный множитель | Этап 5/6 + честные ставки/источник |
| `progressionStyle` | ✅ | auto/linear/double/wave | Этап 6 + расширенный `loadStrategy` |
| `cocWorking` | ✅ | финализатор добавляет CoC-покрытие | Этап 2/3/8 |
| `flatPyramid`, `flatPyramidWeightKg` | 🟡 | rationale-строка | Этап 5: реальный протокол (или удалить из входа) |
| `bloodflow`, `pumpkinArm`, `akimovHook`, `compPeriod` | 🟡 | rationale/warnings only (regimen) | Решение по каждому: реальный эффект (безопасный, с источником) или удалить из входа/оставить как заметку |
| `neverFail` | ✅ | RIR +1 ко всем сетам | Этап 5 |
| `heavySingles` | ✅ | Larratt singles 5×1 @92 % RIR1 (advanced+) | Этап 5/6 |
| `brzenkMode` | ✅ | volumeMult ×0.9 | Этап 2 |
| `ladder`, `forMode`, `forSpecialization` | 🟡 | FOR-7 rationale/gate only | Этап 2/7: FOR-блок или удалить |
| `axisCheck`, `warmupDone`, `elbowPain`, `hookCapSets` | ✅ | safety: axis → техника; боль → hook RIR+1; hook cap в финализаторе; warmup note | Этапы 1/7/8 |
| `rpeParity`, `larrattStepKg` | ✅ | RIR StrengthLog; шаг singles | Этап 5 |
| `legsAnchor` | ✅ | добавляет LegsCore-сессию (clamp MRV) | Этап 4 |
| `rotationMode` | ✅ | ротация упражнений | Этап 3 |
| `readinessAutoApply` | ✅ | см. I | Этап 7 |
| `calPriority`, `readinessStatus`, `returnToLoad`, `peaks`, `calibration`, `testWeekEvery`, `coveragePriority`, `bicepsEmphasis`, `painMonitor`, `acwrDangerMuscles`, `mevCalibration`, `adaptiveTaper`, `acwrRatio`, `intensityTechniques` | ✅ | см. выше | Этапы 2–8 |
| `intensityTechniques` | ✅ | drop-set +1 сет на pump-isolation при hypertrophy | Этап 5 |

#### L. Явно декоративные/мета (сейчас)

| Поле(я) | Сейчас | Действие |
|---|---|---|
| `weightClass` | ❌ не читается | Авторасчёт из weight/sex/age → WAF/класс; либо удалить |
| `medleyId`, `medleyAttempts`, `flatPyramid*`, `bloodflow`, `pumpkinArm`, `akimovHook`, `compPeriod`, `forMode`, `forSpecialization`, `sparring`, `supermatch`, `dominantArm`, `paraClass`, `trackCsv`, `calSeries`, `tableSession`, `tendonFuel`, `ladderFrom/Value`, `labWarnings`, `foulIds` | 🟡 текст/rationale/условно | По каждому: сделать реальный эффект (этап/правило + тест) **или** перенести в «контекст/мета» с явной надписью «не влияет на сеты, влияет на X»; из `ArmBuilderInput` убрать всё, что не участвует в генерации/выводах |
| `daysPerWeek` | 🟡 строка | Этап 4: реальный вопрос расписания |

> Полный реестр с точными `file:line` и статусами — в этом же документе; при реализации ведётся
> `arm-input-registry.ts` с машинной проверкой, что каждый ключ `ArmBuilderInput` имеет запись и тест.

### 4.2 Новые поля/контексты, которые нужно добавить

| Поле/контекст | Источник | Влияние на генерацию | Режим |
|---|---|---|---|
| `path: 'ready' \| 'data'` | UI | Маршрут (A/B); не меняет математику после выбора | Все |
| `mode: 'fast' \| 'standard' \| 'pro'` | UI | Набор видимых полей, дефолты, глубина объяснений; **не** меняет план при одинаковых resolved-входах | Все |
| `readyProgramId`, `adaptationMode: 'faithful'\|'adapt'`, `targetWeeks`, `startDate`, `peakDates[]` | UI/библиотека | Путь A: компиляция/адаптация программы | Все |
| `volumeGoal: 'mev'\|'mav'\|'mrv'` | UI/PRO | Целевой объём в allocation (этап 2) | Standard/PRO |
| `volumeRamp: 'standard'\|'preloaded'\|'flat'` | UI/PRO | Вход в мезоцикл (этап 2/6) | PRO |
| `volumeWave: boolean` | UI/PRO | Волна объёма внутри фазы | PRO |
| `maxSessionMinutes: number` (45/60/75/90) | UI (все режимы, опц.) | Лимит числа упражнений/сетов/подрезка (этап 4/8) | Fast/Standard/PRO |
| `loadStrategy` (ARM-совместимый набор: auto/linear/double/wave/double_progression/rpe_based/top_set_backoff/mixed_weekly) | UI/PRO | Прогрессия/структура качеств (этап 6); `mixed_weekly` — практика TAWF «все качества каждую неделю» | Standard/PRO |
| `autoDeload: boolean`, `deloadType: 'volume'\|'neural'\|'mini'\|'full_rest'` | UI/PRO | Делод (этап 6) | Standard/PRO |
| `tempoProfile` (если подтвердим пользу/практику для ARM; иначе не добавлять) | UI/PRO | Темп/TUT (этап 5) | PRO |
| `trainingYears` (стаж) | профиль/UI | Уровень/объём/интерпретация RIR (этап 1/2) | Standard/PRO |
| `previousPlans[]` (серия), `cooldownHistory` | история/дневник | Кросс-мезо прогрессия, ротация упражнений | PRO |
| `recoveryMultOverride` (0.6–1.5) | UI/PRO | Восстановление (этап 2) | PRO |
| `hrvBaselineMs`, `hrvBaselineZ` | wearable/profile | Восстановление без чтения стора | Standard/PRO |
| `soreness010` (общая болезненность) | чек-ин | Коррекция объёма/делод | Standard/PRO |
| `vbt` (упражнение, скорость/потеря скорости) | дневник/калькулятор | Авторегуляция/интенсивность | PRO |
| `avoidAxialLoad`, `fewerCompound` (или ARM-аналоги) | UI/PRO | Ограничение типов упражнений по травмам/оборудованию | PRO |
| `gymProfileId` (`full_gym/home_minimal/travel`) | профиль/UI | equipment + доступность тренажёров (этап 3/4) | Fast/Standard/PRO |
| `loadIncrementKg` / доступные веса | профиль/UI | Округление нагрузки (этап 5) | Standard/PRO |
| `platformOrg/ruleset` (`waf_2026`/`ausa_2026`/`ironmind`/local) | UI/meet | Meet-day/eligibility/попытки/правила (этап 7/выводы) | PRO |
| `weightClass` (авторасчёт) | вес/пол/возраст/орг | WAF-класс/весогонка-предупреждения | Standard/PRO |
| `bench` расширение: `silverBulletSec`, `saxonKg`, `excaliburKg`, `fatGripzKg`, `countryCrushKg`, `hubKg` (уже есть), `blockKg`, `wristExtensorKg`, `backPressureKg` | замеры/хаб | Бенчмарки → workMax/лестница/попытки | Standard/PRO |
| `ArmPedContext` (вместо/над `pedDoses`+`courseIntensity`) | фарма-профиль/UI | Этап 7: безопасные множители/предупреждения | Standard/PRO (см. PED-док) |
| `pedStatus: 'none'\|'declared'\|'declined'`, `pharmaPhase: 'off'\|'on_course'\|'cruise'\|'trt'\|'pct'\|'unknown'`, `linkedSubstances[]` | фарма-модуль | Контекст/гейты | Standard/PRO |
| `supportStack[]` (БАДы/поддержка) | профиль/фарма | Только предупреждения/взаимодействия через существующие движки | PRO |
| `tableIq/sessions` структурировано | хаб/дневник | Выбор коррекции/объёма (уже `bouts`) | Standard/PRO |
| `measurements` (единый профиль замеров) | хаб/UI | Убирает повторный ввод RT/Axle/Pinch/CoC | Все |
| `explanationLevel` | режим/UI | Глубина объяснений (не влияет на план) | Все |

### 4.3 Внешние источники данных (адаптеры)

| Источник | Что даёт | Как попадает в генерацию |
|---|---|---|
| `UserProfile` (`arm-profile.adapter.ts`) | возраст/пол/вес/% жира/HLR/оборудование/травмы/мобильность/workMax/favorite/excluded | `resolveArmInput` (источник `profile`) |
| Дневник тренировок/`diary`/`diarySessions` | sRPE, боль, скорость, факт выполнения | ACWR, ready, feedback, cross-meso |
| Носимые (`he_wearable_daily`, `he_hrv_log`) | сон, HRV, пульс | Только через явный контекст/baseline |
| Чек-ины (`he_arm_checkins_v1`) | самочувствие/боль/мотивация | Тренд → week-1 делод/объём |
| Диагностика ARM/Armlifting (`he_arm_diagnostics_hub_*`, `he_table_iq`) | замеры, слабые точки, Table-IQ, боль | `ArmBuilderInput` + structured reasons |
| Калибровка/тест-неделя | e1RM → workMax | `calibration` + provenance |
| Фарма-профиль/курс (`PHARMA_DB`, course storage) | классы/вещества/фаза/жалобы/лабы | `ArmPedContext` (read-only) |
| Сохранённые планы/варианты/годовой план | previousPlan(s), cooldown, peaks | Прогрессия/ротация/мультипик |
| Аннотации/видео | заметки/ссылки | **Мета** (не генерация), отображаются в плане/печати |

### 4.4 Правило «без декоративных полей»

1. В `arm-input-registry.ts` перечислены все поля `ArmBuilderInput`, `ArmResolvedInput` и новые контексты.
2. Для каждого поля: `stage` (этап), `rule` (id правила), `effectTest` (тест «измени поле → план/вывод/
   explanation изменился»), `explanationTemplate`, `modes[]`, `source`.
3. CI-тест падает, если:
   - поле существует, но не имеет записи в реестре;
   - поле помечено функциональным, но тест чувствительности не меняет ни `ArmPlan`, ни `explanations`, ни
     нормативный вывод (meet/eligibility/export);
   - поле помечено мета, но используется в build-path;
   - в UI есть контрол без связи с `ArmResolvedInput`.
4. Поля, которые решено не делать функциональными (например, спорные протоколы), **удаляются из входа** и
   остаются текстом библиотеки/заметок с явной пометкой.

## 5. Режимы «Быстрый» / «Обычный» / «Про»

| Ось | Быстрый | Обычный | Про |
|---|---|---|---|
| Для кого | новичок/«просто получить план» | большинство атлетов | соревнующийся/тренер/эксперт |
| Вход | 1 экран: дисциплина, цель, уровень, недели/дни, оборудование, стиль (6 контролов) + «как в прошлый раз» | 5 шагов: путь → параметры → атлет/условия → план/правка → пояснения/экспорт | Полный консольный workspace: все 123+ полей/контекстов |
| Пути | оба (2 карточки + «собрать»); библиотека с базовыми фильтрами | оба (полноценно) | оба + пресеты/циклы как влияние |
| По умолчанию | `level=intermediate?` — нет: если профиль есть, из профиля; иначе `beginner`, `goal=strength`, `weeks=8`, `days=3`, `pattern=auto`, `technique=balanced`, `equipment=full_gym` (дефолты показываются и меняются) | из профиля/последнего плана | без скрытых дефолтов; всё видно/правится |
| Объём полей | ~6–10 | ~25–35 | все; декоративные удалены |
| План | генерируется сразу после 1 экрана; краткий вид | после шага 2–3; полный вид с правкой | полный + raw/JSON + анализ |
| Объяснения | короткие 1–2 строки + «Почему?» шит; без источников по умолчанию | средние: why/role/phase; источники по клику | полные: inputRefs, ruleId, evidence, источники, цифры |
| PED | не спрашиваем; если профиль содержит курс — мягкое предупреждение-ссылка | короткая карточка (3 варианта ответа) | полный PED-консоль |
| Диагностика/Table-IQ/бенчмарки | скрыты (используются сохранённые значения профиля) | опционально в «условиях» | полностью |
| Валидация/блокировки | только критичные ошибки простыми словами + CTA «Открыть Обычный/Про» | полная валидация с подсказками | полная + технические детали/источники |
| Годовой план/мультипик | нет | базовый годовой обзор | полный мультипик/таймлайн |
| Экспорт | печать/PDF + JSON | + CSV/XLSX/MD | все + raw JSON/диагностика/варианты |
| Настройки/контролы | крупные, 44px, один CTA на экран, прогресс-бар | прогресс-шаги, back/next, авто-сохранение | секции/табы, поиск по настройкам, hotkeys? без обязательных |
| Ограничения | не показывает PRO-термины (или глоссарий по тапу) | скрывает raw-id/продвинутые протоколы | ничего не скрыто, но всё объяснено |

**Переключение режимов:** общий `ArmResolvedInput` + `mode` в состоянии; при переходе Standard→Fast скрытые
поля продолжают действовать (показывается плашка «Ещё N настроек из Обычного/Про активны — показать»);
при переходе PRO→Standard/Fast — предложить «сбросить продвинутые к дефолтам» или сохранить; все переключения
сохраняются в состоянии формы и не теряют введённые данные. `mode` никогда не меняет план сам по себе —
только способ ввода/отображения/объяснений (одинаковые resolved-входы → одинаковый план; тест).

**Реализация:** `arm-mode.ts` (типы, дефолты, видимость полей, тексты), `ArmModeSwitch`, `ArmHome`;
существующий `ArmAutoConstructor` распиливается на шаги/секции-модули (см. visual-док и backlog).

## 6. Требования к реализации и приёмке (для Path A/B и режимов)

### 6.1 Новые/изменяемые модули (предложение)

- **Новые (P0):** `arm-input-contract.ts`, `arm-input-registry.ts`, `arm-constraints.ts`,
  `arm-volume-allocation.engine.ts`, `arm-exercise-selector.engine.ts`, `arm-schedule-solver.ts`,
  `arm-load-prescription.engine.ts`, `arm-rationale.engine.ts`, `arm-ready-program.types.ts`,
  `arm-ready-program.engine.ts`, `arm-ready-programs/{armwrestling,armlifting,hybrid,special}.ts`,
  `arm-mode.ts`, `arm-plan-runtime-bridge.ts`, `arm-ped-context.engine.ts`.
- **Изменяемые (P0/P1):** `arm-builder.engine.ts`, `arm-finalize.engine.ts`, `arm-types.ts`, `arm-annual.ts`,
  `arm-volume-landmarks.engine.ts`, `arm-exercise-why.ts`, `arm-exercise-quality.ts`, `arm-program-library.ts`,
  `arm-build-worker-handler.ts`, `arm-build-async.ts`, `arm-validator.engine.ts`, `arm-profile.adapter.ts`.
- **UI (P1):** `ArmAutoConstructor.tsx` → тонкий оркестратор + `arm-*` новые файлы (см. backlog), `ArmHome`,
  `ArmProgramLibraryScreen` (v2), `ArmModeSwitch`, `arm-why-sheet`, `arm-plan-viewer`, `arm-charts`.

### 6.2 Обязательные тесты

- **Input sensitivity:** для каждого функционального поля — минимум 1 тест, где изменение поля меняет план
  (сеты/повторы/вес/выбор/фаза/расписание/гейт) или нормативный вывод + explanation; для мета — тест
  отсутствия влияния на build-path. Автогенерация списка из реестра.
- **Path A:** линтер каталога; для каждой из ≥64 программ — компиляция `faithful` и `adapt` → валидный план;
  safety-override не может быть тихим (diff/предупреждение); адаптация под даты/травмы/оборудование/время.
- **Path B:** детерминизм (повторный вызов идентичен), отсутствие `NaN`, `sets === workSets.length`,
  phase/deload/peaking/taper-инварианты, лимит времени ≤ max, авто-сплит соответствует `daysPerWeek`,
  injury/pain/age/PED/return-to-load гейты, отсутствие максимума → вес 0/estimate, работа без дневника.
- **Режимы:** одинаковые resolved-входы в Fast/Standard/PRO дают одинаковый план; переключение сохраняет
  введённые значения; скрытые поля показывают баннер; UI-тесты Home/навигации.
- **Регрессия:** все существующие 2 424 движковых теста (или осознанно обновлённые golden-тесты с
  обоснованием) остаются зелёными; `type-check` 0; `verify:apk-design` OK; Prettier/diff-check.

### 6.3 Критерии приёмки (Definition of Done этого направления)

- [ ] `arm-input-registry.ts`: 0 полей без записи; тест автопроверки зелёный.
- [ ] Все 123 текущих поля имеют диспозицию: functional (этап+правило+тест) или удалены/мета; 0 декоративных.
- [ ] Новые поля из §4.2 реализованы или явно отложены с записью в backlog (без тихих заглушек).
- [ ] ≥64 полные программы в каталоге; компилятор/адаптация/валидация/дифф; тесты всех программ.
- [ ] Path B работает без `patternId`/`cycleId` и без шаблона; авто-сплит и лимит времени работают.
- [ ] Режимы Fast/Standard/PRO; тесты эквивалентности плана и сохранения ввода.
- [ ] Документация обновлена (audit/backlog), фича-флаги/миграция старых сохранённых планов.
