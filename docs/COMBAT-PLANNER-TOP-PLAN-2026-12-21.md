# Планировщик единоборств — полный аудит, два пути, режимы, пояснения, ПЕД и итоговый план (2026-12-21)

**Дата:** 21.12.2026
**Зона:** `src/engines/combat` (65 модулей, включая 7 новых волны 22.12) + `src/ui/screens/combat` + `src/styles-native.css` + `scripts/check-apk-markers.mjs`
**Связанные документы:**
- [`COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md`](COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md) — финальный отчёт 22.12.2026: закрытие C-P1-1…C-P1-7 и C-P2-1…C-P2-6, проверки, границы.
- [`COMBAT-PLANNER-RESEARCH-2026-12-21.md`](COMBAT-PLANNER-RESEARCH-2026-12-21.md) — интернет-исследование практик тренеров, доказательные уровни, 75 источников [S1–S75].
- [`COMBAT-GYM-PLANNING-GAPS-2026-12.md`](COMBAT-GYM-PLANNING-GAPS-2026-12.md) — история PRO-8…PRO-10 (замкнутый контур, %1RM, готовность, гейты).
- [`COMBAT-PLANNER-PRO-4-AUDIT-2026-12.md`](COMBAT-PLANNER-PRO-4-AUDIT-2026-12.md) — предыдущие волны аудита.
- [`COMBAT-PLANNER-TOP-TIER-2026-12-25.md`](COMBAT-PLANNER-TOP-TIER-2026-12-25.md) — топ-проход 25.12.2026: главная с прогрессом и пресетами, библиотека упражнений (86), методика/глоссарий (19/50), RU-подписи, HUD и «недели раньше аналитики», e2e/визуальный QA.
- [`COMBAT-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`](COMBAT-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md) — исследование рынка/доказательной базы и план развития до топ-уровня (P0/P1/P2, критерии приёмки, риски, честные границы).

---

## 0. Краткий вывод

1. **Что было.** Combat-планировщик силён в периодизации, тапере, весогонке, гейтах безопасности, объёме и печати, но **не имел** двух путей (библиотека была плоским списком 25 шаблонов в шаге «Сплит» без поиска/сравнения/адаптации), **не имел режимов** Быстрый/Обычный/Про, показывал **3 строки rationale** и текстовый отчёт вместо структурированных пояснений, а **ПЕД-контекст** шёл только из профиля без видимого UI/предупреждений.
2. **Что сделано в этой волне.**
   - Новый движок **«Готовые программы»** — `src/engines/combat/combat-ready-programs.ts`: 25 карточек с предпросмотром фаз (реальная раскладка `phaseForCombatWeekATR`), расписанием сплита, тегами, поиском/фильтрами, сравнением 2 программ, адаптацией `faithful`/`adapted` (дни/уровень/недели/цель/травмы/возраст/пол/отель/дата боя/инвентарь) с честными заметками; по умолчанию в UI — `faithful`, цель адаптации выбирается явно (`Цель шаблона` / конкретная).
   - Новый движок **пояснений** — `src/engines/combat/combat-explanations.ts`: группы «Основа плана», «Нагрузка и восстановление», «Здоровье и ограничения», «Атлет, инвентарь и данные», «ПЕД / фарма-контекст»; каждый вход → значение → эффект → основание; ПЕД-дисклеймер; `combatDataGaps` («нет данных» без выдуманных чисел); `combatExerciseWhy` (зачем/дозировка/почему/техника/статус/прогрессия/альтернативы); текстовая сводка.
   - **UI конструктора**: переключатель путей «📚 Готовые программы» ↔ «⚙ Генерация по данным» (новый `cb-ready-library.tsx`), поиск/фильтры/карточки/подробнее/сравнение/адаптация/сборка в 1 клик; режимы `⚡ Быстрый / Обычный / Про` (UI-only, не входит в `CombatInput`); `build({ inputs })` для однократной сборки по программе без stale-state; `CbPedContextCard` (`cb-ped-context.tsx`) — вещества из профиля, эффект адаптера, дисклеймер.
   - **UI плана**: `cb-why-panel.tsx` — сворачиваемая панель «🧠 Почему так: пояснения (N)» в сводке `CombatPlanView` (группы, basis-бейджи, ПЕД-дисклеймер, «Нет данных», тизер) и аккордеон «❓ Почему так?» в каждой карточке упражнения.
   - **APK/CSS**: новый раздел `124. COMBAT TWO-PATH, MODES, WHY & READY LIBRARY` в `src/styles-native.css` (все селекторы `html.app-native`, 44px тапы, без нативных контролов, reduced-motion); guard-тест a11y расширен новыми файлами; `scripts/check-apk-markers.mjs` сканирует новые файлы на `<select>`/checkbox.
   - **Тесты**: `combat-ready-programs.test.ts` (9), `combat-explanations.test.ts` (11), `combat-two-paths-modes.test.tsx` (10), `combat-plan-explanations-ui.test.tsx` (6), обновлён `combat-e3-a11y.test.ts` (12); зелёные существующие guard-сьюты; итоги ревью-фиксов — §11.1.
   - **Документ**: этот план + исследование с источниками/уровнями доказательности.
3. **Что осталось** — P1/P2 backlog в §9 (полноценный PED-пикер/синхронизация курса, faithful-тела программ по неделям, библиотека биомеханики упражнений, объёмные цели/рампа/волна как в BB-auto, стратегии прогрессии/типы делода, MEV-калибровка, JSON-бэкап, VBT-ввод, живой APK-прогон). Все пункты с приоритетом, эффектом, доказательством и критерием приёмки.

---

## 1. Как проводился аудит

1. **Три независимые разведки (read-only):**
   - паритет combat ↔ BB-auto: все входы BB-auto (Pro/Simple-глубина, `planMode`, `PedInputPanel`, тесты, библиотека, адаптация, визуал), все входы combat, матрица «параметр → где потреблён → эффект/rationale», разрывы, точки вставки, риски size/source-guard;
   - визуальные точки вставки: каркас `CombatConstructor` (7 шагов, `CbSec`, `PlannerStepNav`, статус, панели), `CombatPlanView` (`cb-plan-*`, rationale, печать/экспорт), `CombatUI` (примитивы, попапы, токены), разделы CSS 92/93/98/114/115, APK-маркеры и тест-харнессы;
   - интернет-исследование практик тренеров и UX (75 источников, уровни Г/SR-MA/RCT/К/Э).
2. **Собственное чтение кода:** `combat.types.ts`, `combat-builder.engine.ts` (rationale, build input), `combat-ped-adaptation.ts`, `combat-periodization.engine.ts`, `combat-split-patterns.ts`, `combat-cycle-library.ts`, `useCombatWizard.ts`, `CombatConstructor.tsx` (шаги, split, build), `CombatPlanView.tsx` (сводка, rationale, карточка упражнения), `CombatUI.tsx` (токены/кит), `combat-science.ts`, guard-тесты.
3. **Замеры:** базовый прогон `src/ui/screens/combat/__tests__` — 32 файла / 300 тестов passed; targeting новых модулей и UI — см. §11.
4. **Факты и числа** — только из кода/существующих источников движка (`combat-science.ts` PMID, ISSN 2025, консенсусы) и исследовательского отчёта; где данных нет — в коде/плане так и написано («нет данных»).

---

## 2. Паритет с BB-auto: что было, что закрыто, что осталось

### 2.1 Сильные стороны combat (сохранены, не дублировались)

Периодизация ATR/linear/conjugate/camp, DUP, интенсив-техники, делод/тапер/fight-week, MEV/MAV/MRV, авто-трим, шея/хват/кор, плио/ротация по стилю, гейты (teen, травмы, мобильность, осевая, RTP, сотрясения, весогонка, Na/сауна), workMax по упражнению/группе, RIR/темп/отдых/холды, %1RM и тест-неделя, 1ПМ-журнал, готовность, ACWR/HRV, adherence «план vs факт», варианты, год, печать/CSV/XLSX/ICS, программа-плеер, инвентарь зала, impact budget (личный ориентир), coach switcher, in-season/post-fight, VBT-прескрипция по %1RM.

### 2.2 Матрица паритета (сокращённая; полная — в разведке и `combat-explanations.ts`)

| Параметр / функция | BB-auto | Combat до волны | Combat после волны | Статус |
|---|---|---|---|---|
| Два источника плана | `planMode` generic/programs/cycle + faithful/adapt `bb-step-params.tsx:377-487` | библиотека 25 циклов в шаге «Сплит», только параметры; нет поиска/сравнения/адаптации | путь «Готовые программы»: 25 карточек, поиск/фильтры (дисциплина/цель/уровень/дни/недели), подробнее (фазы/расписание/автор/оборудование), сравнение 2, `faithful`/`adapted`, «Применить» и «Собрать план» в 1 клик | ✅ P0 |
| Режимы глубины | Basic/PRO `paramsDepth` (нет Fast-мастера) | нет | `⚡ Быстрый` (1 форма → план), `Обычный` (полный мастер 7 шагов), `Про` (+блок PRO-деталей); UI-only, не в `CombatInput` | ✅ P0 |
| Пояснения «почему» | per-exercise rationale, «Почему именно это упражнение?», порядок сессии, methodology spec | 3 строки rationale + текстовый отчёт + cue/status | панель «Почему так» (5 групп, value/effect/basis, ПЕД-дисклеймер, «Нет данных») + «Почему так?» в каждой карточке упражнения (зачем/дозировка/почему/техника/статус/прогрессия/альтернативы) | ✅ P0 |
| ПЕД/фарма-контекст | `PedInputPanel` + дозы + синхронизация курса + фаза + методология + female safety + minor gate | адаптер реальный, но UI только `courseIntensity` + профиль молча; rationale нет | `CbPedContextCard` + `CbPedPicker`: классы/дозы пользователя, фаза on/cruise/pct/off, гейт <18 (raw peds + pedDoses, hard block), женское предупреждение, rationale-строка без мг, дисклеймер WADA/врач; класс без дозы = ×1.00 | ✅ закрыто 22.12 (P1) |
| Тесты/замеры | wearable, VBT-ввод, MEV-калибровка, реальные веса, autoReg, re-plan остатка, travel week | readiness, ACWR/HRV из логов, тест-неделя, 1ПМ-журнал, camp measurements/charts, test battery в календаре | + MEV-калибровка по прошлым планам, re-plan остатка, пер-недельный `travelWeeks`, вариант-тесты SJFT/TKD в батарее и UI, JSON-бэкап | ✅ закрыто 22.12 (P1), кроме честной границы VBT-ввода (вне UI по решению 2026-09-27) |
| Библиотека/пресеты | `BbProgramLibraryPicker` (поиск + 14 фильтров), gym profiles, plate presets, pro presets | плоский список 25 циклов; `CycleCatalog` вне конструктора | поиск/фильтры/сравнение/адаптация/diff faithful↔adapted в конструкторе; пресеты оборудования/плит/методик | ✅ закрыто 22.12 |
| Объёмные цели/рампа/волна | `bbVolGoal`, `bbVolumeRamp`, `bbVolumeWave`, `trainingVolumeMode` | нет (MAV-база по уровню/цели) | `volumeGoal (mev/mav/mrv)`, `volumeRamp (off/linear/step)`, `volumeWave (off/weekly/biweekly)`, `maxSessionMinutes`; UI в режиме Про; rationale/пояснения/id | ✅ закрыто 22.12 (P1) |
| Стратегии прогрессии/типы делода | 8 стратегий, 4 типа делода | фазовая прогрессия + авто-делод по триггерам | `progressionStrategy (standard/double/wave/block)` и `deloadType (standard/pump/neural/full_rest/mini)` с каноничными правилами и пояснениями | ✅ закрыто 22.12 (P2) |
| Спарринг/вес/гейты | — (ББ-авто) | сильнее BB-auto: спарринг, весогонка ISSN 2025, весовая категория, teen/female/RTP/сотрясения, impact, низкоударный режим | сохранено; всё отражено в пояснениях; impact-метрика — осознанная граница без порогов | ✅ сильнее |
| Интеграции | PDF/CSV/ICS/JSON/TXT, питание, старт исполнения | печать всей сессии и недели, CSV/XLSX/ICS, «в программу», питание/кардио payload, плеер, календарь, виджет | сохранено + JSON-бэкап (строгая форма/повторные гейты), объяснения и provenance в печати/CSV/XLSX/JSON, журнал боёв и напоминания | ✅ закрыто 22.12 |
| Визуал | topbar/sticky CTA, карточки quality, графики, heatmap | единый кит + APK-разделы 92/93/98/114/115 | разделы 124 (два пути/режимы/why/ready) и 125 (P1/P2-контролы): 44px, иерархия текста TEXT_1/2/3, без `<select>`/checkbox/нативных диалогов | ✅ P0 + P2 |

### 2.3 Проводка параметров (главный вывод аудита)

Все **входы параметров** combat уже были реально подключены к движку (дисциплина/цель/уровень/недели/дни, модель, кондиция, методика, DUP, интенсив-техника, стиль, осевая, оборудование + инвентарь, мобильность, травмы, масса, пол, возраст, workMax, тест-неделя, ACWR, готовность, outside/sparring, весогонка, категория, travel, лютеин/фаза цикла, сотрясения/шея/слабая сторона, RTP, сезон, бой/тапер, длительность боя, fightSim, impact). **Разрывы были не в генерации, а в представлении и доступе:**
- `peds`/`pedDoses` и `courseIntensity` меняли объём, но **не объяснялись**;
- часть подсказок в «Параметрах» была статичной (акценты/ATR-пояснения не менялись от выбора);
- библиотека не имела фильтров/сравнения/адаптации/предпросмотра фаз;
- rationale на экране обрезался до 3 строк, а отчёт — до 5 строк rationale (`buildCombatReport`);
- не было режимов глубины и быстрого пути.

В этой волне закрыты доступ и объяснимость: каждый непустой вход попадает в `buildCombatExplanations` (value → effect → basis) и в data-gaps при отсутствии; ПЕД/курс — в отдельную группу и карточку. `workMode`/`planPath` намеренно **не** входят в `CombatInput`, чтобы переключение режима/пути не меняло `plan.id` и не ломало детерминизм.

---

## 3. Архитектура двух путей

### 3.1 Путь A — «Готовые программы»

- **Движок:** `src/engines/combat/combat-ready-programs.ts` поверх `COMBAT_CYCLE_LIBRARY` (25 шаблонов) и `COMBAT_PATTERNS`; никаких новых методик/чисел.
  - `CombatReadyProgram`: id/name/author/дисциплина/цель/уровень/недели/дни/модель/сплит/`blurb` + `patternName`, `schedulePreview` (7 дней), `trainingDays`, `phases` (группы недель из `phaseForCombatWeekATR` с фокусом), `tags`, `whoFor`, `equipmentNote` (честно: инвентарь не фиксирован шаблоном — гейт оборудования движка), `sourceNote`.
  - `listCombatReadyPrograms({discipline, goal, level, daysPerWeek, weeksMax, query})` — поиск с `ё→е` по всем полям/тегам.
  - `compareCombatReadyPrograms(a, b)` — 11 строк сравнения (дисциплина, цель, уровень, недели, дни, периодизация, сплит, фазы, дни, автор, фокус).
  - `applyCombatReadyProgram(id, athlete, mode)`:
    - `faithful` — параметры шаблона без изменений (сборка движком 1-в-1);
    - `adapted` — цель/уровень/недели (кламп 2–12)/дни; новый сплит подбирается `recommendCombatPattern` по дням и уровню (если текущий не подходит уровню); заметки о каждом изменении; дата боя/травмы/возраст <16/пол/отель/инвентарь передаются в гейты движка и честно перечисляются. Если отличий нет — заметка «изменений под атлета нет».
  - `validateCombatReadyPrograms` — покрытие фаз 1..weeks, существование сплита, отсутствие мусора/`undefined`/`NaN` в строках.
- **UI:** `cb-ready-library.tsx` (поиск, фильтры-чипы/попапы, результаты, карточки `.cb-cycle-card`, «Подробнее» с фазами/расписанием/источником, «Сравнить» (до 2) + таблица `.cb-ready-compare`, выбор `Точно по шаблону`/`Адаптировать под атлета`, «Применить» с заметками, «🚀 Собрать план по программе» → `build({ inputs: patch })` → план). Инлайн-стили + существующие классы; 44px тапы; без `<select>`/checkbox.
- **Критерий приёмки:** DOM-тест `combat-two-paths-modes.test.tsx` (переход, поиск, подробнее, сравнение), unit `combat-ready-programs.test.ts` (7 тестов).

### 3.2 Путь B — «Генерация по данным»

- **Мастер 7 шагов** (`params → athlete → outside → split → plan → quality → export`) без изменения подписей/порядка/guard-маркеров; все входы → `buildCombatInput` → `buildCombatPlan`/`finalizeCombatPlan`.
- **Одноклик:** `build(overrides?)` расширен `inputs?: Partial<CombatInput>` и мержит патч после профильных `extra`; это позволяет собрать план по готовой программе в один вызов без stale-state замыканий (сеттеры и сборка в одном тике несовместимы).
- **Объяснения:** `src/engines/combat/combat-explanations.ts` + `cb-why-panel.tsx` (в сводке `CombatPlanView` и в каждой карточке упражнения); полный текст отчёта и печать/CSV/XLSX не ломались.
- **Режимы:**
  - `Быстрый` — карточка `⚡ Быстрый старт` (дисциплина/цель/уровень/дни/недели) + «Собрать план за 1 клик»; 7-шаговая лента скрыта (1 форма → план), в плане кнопка «← Параметры» и «Все шаги» → `Обычный`.
  - `Обычный` (дефолт) — существующий полный мастер: шаги/секции/подписи не переименованы; в план добавлены только общие для всех режимов панель «Почему так» и ПЕД-карточка в шаге «Атлет».
  - `Про` — полный мастер + блок `PRO-детали параметров` (текущие методика/DUP/интенсив/кондиция/модель/внезальная/ACWR/тест-неделя/сезон/бой-симуляция/низкоударный/интенсивность курса).
  - `workMode`/`planPath` — UI-only, persist в `localStorage` (`he_combat_ui_mode_v1`, `he_combat_ui_path_v1`), не входят в `CombatInput`/`plan.id`.
- **Критерий приёмки:** существующие 32 UI-файла/300 тестов + новые тесты зелёные; `verify:apk-design` зелёный; `combat-two-paths-modes.test.tsx` проверяет переключения и отсутствие `workMode`/`planPath` в input.

### 3.3 Общность путей

Оба пути используют одну сборку `buildCombatPlan` + `finalizeCombatPlan` (гейты, валидация, тапер, весогонка, PED-адаптер, прогрессия, печать/экспорт). Путь A — это параметры шаблона + адаптация, путь B — ручные параметры. Переключение пути не сбрасывает стейт мастера (хук `useCombatWizard` остаётся смонтированным в `CombatConstructor`, панели рендерятся условно).

---

## 4. Режимы: что меняется

| Режим | Ввод | Шаги | Пояснения | Данные/безопасность |
|---|---|---|---|---|
| **⚡ Быстрый** | 5 ключевых: дисциплина, цель, уровень, дни, недели | 1 форма → план (`cb-fast-start`); лента шагов скрыта; кнопки «← Параметры» / «Все шаги» | статус + план + «Почему так» в PlanView | Все гейты движка работают; допущения видны в «Почему так» и data-gaps |
| **Обычный** (дефолт) | Полный мастер 7 шагов (как было) | 7 шагов, все CbSec-секции | «Почему так» в PlanView + «Почему так?» в упражнении | Без изменений поведения |
| **Про** | Все параметры + блок PRO-деталей | 7 шагов + `PRO-детали параметров` в шаге 1 | Полный набор пояснений/basis-бейджей | Без изменений; предохранители не скрываются |

Исследование (progressive disclosure, defaults, wizards, [S70–S73]) подтверждает: режим должен менять глубину и скорость ввода, а не доказательную логику; предохранители обязательны во всех режимах.

---

## 5. «Параметр наполнения → эффект в генерации и пояснениях»

Полный перечень входов `CombatInput`; для каждого указан эффект в движке и отражение в пояснениях (`combat-explanations.ts` / UI). Источник правила — код движка (см. `file:line` в разведке/модулях).

| Параметр | Эффект в генерации | Где показан пользователю |
|---|---|---|
| `discipline` | Акценты пула (шея/хват/ротация/тяга), cap PED, нормативы |
| `goal` | Диапазоны повторов/RIR, объём, кондиция, фазы (power/endurance/maintenance/camp/weight_cut) | «Основа плана» → Цель + эффект |
| `level` | Капы объёма/сетов/сплитов; enhanced открывает PED-контекст | Уровень + эффект |
| `weeks`, `daysPerWeek` | Раскладка фаз, выбор сплита, недельный бюджет/тапер | «Длина и частота» + сплит |
| `periodizationModel` | ATR 5/3/2 / linear / conjugate / camp_8 (делод 3/1, тапер) | Периодизация + эффект модели |
| `methodology` | Порядок упражнений (compound/pre/post exhaust) | «Методика порядка» |
| `dupMode` | Волны интенсивности по дням (RIR/повторы; зоны плио/шеи/холды защищены) | DUP |
| `intensityTech` | Техника последнего подхода/серии (rest-pause/myo/cluster/contrast) | Интенсив-техника |
| `conditioningMode` | Сессии кондиции выбранной модальности / auto / off | Кондиция |
| `fightStyle` | Перераспределение акцентов + нарратив | Стиль боя |
| `avoidAxialLoad` | Исключение осевых движений | «Без осевой нагрузки» |
| `lowImpactMode` | Замена прыжкового плио/слэма безударными | «Меньше ударной нагрузки» |
| `equipment`, `equipmentInventory` | Фильтр пула/замены, шаг веса снаряда | Оборудование / Инвентарь зала |
| `mobilityRestrictions`, `injuries` | Фильтр по биомеханике; травмы — исключение/щадящий режим (вес/объём/RIR) | Ограничения/Травмы + гейты |
| `bodyweight`, `sex`, `age` | Вес тела-упражнений, КБЖУ/LEA, teen/female гейты, скрининг шеи/сгонки | Масса/Возраст/Пол |
| `workMax`, `workMaxByExercise` | Стартовые веса; точный якорь → `%1RM`/e1RM | Рабочие максимумы |
| `testWeekEvery`, `testWeekResults` | Инъекция тестовой сессии, pending-веса, e1RM-якорь | Тестовая неделя |
| `acwr` | Множитель объёма ×0.6/×0.85/×1.1, RIR-кап; триггер авто-делода | ACWR (sRPE) |
| `readiness` | Пост-проход finalize: RIR/объём/делод для текущей недели (идемпотентно) | Чек-ин готовности |
| `outsideLoad`, `sparringLoad` | Множитель объёма зала, снижение частоты, срезы/лимиты спарринга | Нагрузка вне зала / Спарринг |
| `weightCutKg`, `weightCutProtocol`, `weightClass*`, `travelMode` | Фазы camp/taper/fight_week, объём, КБЖУ/ORS, контроль темпа сгонки, пул отеля ×0.9 | Весогонка/категория/отель |
| `fightDate`, `taperWeeks`, `fightMinutes`, `fightSim` | Тапер/fight-week/пост-бой, профиль энергосистем, раунды/EMOM | Дата боя/тапер/длительность/бой |
| `seasonMode`, `inSeasonSessions` | 1–2 сессии/нед, объём ≤40 %, без делода/тапера | «В сезоне» |
| `avoidAxialLoad`/шейные гейты: `concussionHistory`, `neckExtensionKg`, `neckFlexExtRatio`, `neckLevelOverride`, `weakSide`, `rtpIncomplete` | Ошибки-блокировки/щадящие режимы, уровень шеи, унилатеральная добивка | Здоровье и ограничения |
| `favoriteExercises`, `excludedExercises`, `labMrvMultiplier`, `bodyFat`, `leanMass`, `hrvMs`, `sleepHours`, `stressLevel`, `calorieSurplus`, `proteinPerKg` | Профильные множители восстановления/питания/лаборатории, фильтр пула | Атлет/профиль (в пояснениях при наличии; иначе data-gap) |
| `peds`, `pedDoses`, `courseIntensity` | `adaptForPEDsCombat`: множитель MRV до дисциплинарного капа (борьба 1.45 / ММА 1.38 / бокс 1.32 / кик 1.33; сгонка ≤1.18), dimishing 0.85/0.70 для комбинаций, ±3 % mild/heavy; лимиты сетов on-course | Группа «ПЕД / фарма-контекст» + `CbPedContextCard` + дисклеймер (без дозировок) |
| `autoDeloadWeek`, `autoDeloadReasons`, `autoDeloadAppliedWeek` | Форсированный делод, сдвиг ATR, cooldown 3 нед | «Авто-делод» |
| `diaryTrendCB`, `diaryFactProgress`, `diaryFactBase` | Авторегуляция веса/RIR по тренду e1RM, факт +6 % от базы, капы | Упражнение «Прогрессия» + rationale |
| `previousPlanId`/мезо-цикл | Прогрессия между мезоциклами (идемпотентно) | Рабочие максимумы/rationale |
| `startDate`, `lutealPhase`, `cyclePhase` | Даты недель/боя, женские модуляции | Здоровье/даты |
| `styleVariant` | Вариант стиля (кикбоксинг full/light/point, муай-тай, борьба вольная/греко, БЖЖ gi/no-gi): rationale, bias кондиции при `auto`, вариант-тесты SJFT/TKD; валиден только для своей дисциплины | Чипы «Вариант стиля», пояснения, батарея тестов |
| `volumeGoal`, `volumeRamp`, `volumeWave`, `maxSessionMinutes` | Цель MEV/MAV/MRV (база бюджета), рампа/волна (недельный масштаб ≤1; `biweekly` — 2-нед блоки), лимит сессии (трим сетов accessory-first, пол 2 сета, warning при shortfall) | Про-карточка «Объём, прогрессия и разгрузка», пояснения, rationale |
| `progressionStrategy`, `deloadType` | Стратегия прогрессии (standard/double/wave/block) и тип делода (standard/pump/neural/full_rest/mini); планировочные пресеты, не мед. нормы | Про-карточка, rationale, пояснения из канонических правил |
| `pedPhase` | Фаза ПЕД-контекста on/cruise/pct/off: pct/off отключают PED-надбавку; сырой minor-gate <18 срабатывает всегда | `CbPedPicker`, группа «ПЕД / фарма-контекст», rationale |
| `sourceTemplate` | Происхождение из готовой программы (id/mode/notes) → `plan.source`, rationale, печать/CSV/XLSX/JSON; ручная правка программируемых полей инвалидирует источник | Плашка `data-cb="plan-source"`, ready-библиотека, diff faithful↔adapted |
| `mevCalibration` | Персональная планировочная калибровка ориентиров объёма по прошлым планам (фактор 0.8–1.2, кламп [0,40], влияет на суммарный недельный бюджет; групповые пороги финализатора — базовые) | Про-карточка + индикатор/сброс в статусе, пояснения |
| `travelWeeks` | Явный список недель отеля (1..weeks): только они получают пул bodyweight/band и ×0.9; пусто + `travelMode:'hotel'` = весь план | `CbTravelWeeks` (виден всегда), пояснения, rationale |
| `testWeekOffset` | Внутренний сдвиг каденции тестовых недель для пересобранного остатка (`(week + offset) % testWeekEvery === 0`); в merged snapshot не сохраняется | Служебный контракт replan (документирован в типах и тестах) |

**Принцип:** все поля, которые движок читает, перечислены; пояснения не обещают эффект, которого нет в коде, и при отсутствии данных пишут «Нет данных» (гэпы).

---

## 6. ПЕД / фарма-контекст и предупреждения

- **Что делает движок (не менялось):** `combat-ped-adaptation.ts` — `adaptForPEDsCombat(peds, pedDoses, courseIntensity, discipline, goal)` → `mrvMult` + `details`; применяется в `combat-builder.engine.ts` (объём/капы сетов) и `combat-limits.ts`/`combat-finalize`/`combat-test-week` (лимиты on-course). Дисциплинарные капы: борьба 1.45, ММА 1.38, бокс 1.32, кикбоксинг 1.33; при `weight_cut` ≤1.18; `courseIntensity`: mild ×0.97, heavy ×1.03; несколько классов — diminishing 0.85/0.70.
- **Источник данных:** профиль `he_profile_v2.pharma.currentSubstances` (id/name + doseMg → id[] + doses{}), читается в `readProfileExtra`; `level='enhanced'` — уровень «На курсе».
- **Что добавлено в UI:** `cb-ped-context.tsx` `CbPedContextCard` в шаге «Атлет»: показывает переданные вещества (только названия, **без дозировок**), объясняет эффект адаптера и что `На курсе` без списка веществ не даёт PED-надбавки, выводит дисклеймер `COMBAT_PED_DISCLAIMER` (образовательная поправка объёма, не назначение доз/схем/ПКТ; антидопинг WADA и здоровье — к врачу/специалисту). В `CombatPlanView` — группа «ПЕД / фарма-контекст» с тем же дисклеймером.
- **Честные границы:** планировщик не назначает дозировки/схемы/ПКТ и не оценивает допустимость к соревнованиям; WADA/TUE — внешние правила ([S42–S44]); риски PED — Endocrine Society/umbrella review ([S39, S40]); БАДы — IOC consensus ([S41]).
- **Закрыто 22.12.2026:** PED-пикер `CbPedPicker` (классы/дозы пользователя — без рекомендаций, пустая доза не даёт надбавки), фаза on/cruise/pct/off, женское предупреждение, minor-gate <18 по сырым веществам и `pedDoses` (hard block, включая off/pct), rationale-строка PED в `plan.rationale` (классы/фаза/множитель, без мг/доз; сырой `details` адаптера намеренно не печатается, чтобы не тащить дозы в текст), группа «ПЕД / фарма-контекст» в пояснениях. Вне планировщика остаются только медицинские/антидопинговые решения (врач, WADA/TUE).

---

## 7. Визуал и APK

- **Новый раздел CSS:** `124. COMBAT TWO-PATH, MODES, WHY & READY LIBRARY` в конце `src/styles-native.css`; все селекторы с префиксом `html.app-native`; без raw accent hex; `min-height` тапов ≥44px; без `min-height: 40px`; reduced-motion для анимаций; адаптивная сетка path-карточек 2 колонки → 1 на узких экранах.
- **Классы/хуки:** `cb-path-mode`, `cb-path-switch`, `cb-path-btn`, `cb-path-ready`, `cb-path-data`, `cb-mode-switch`, `cb-ready-library`, `cb-ready-search`, `cb-ready-filters`, `cb-ready-count`, `cb-ready-adapt`, `cb-ready-notes`, `cb-ready-compare-wrap`, `cb-ready-compare`, `cb-ready-compare-clear`, `cb-ready-cards`, `cb-ready-empty`, `cb-ready-card`, `cb-ready-phases`, `cb-ready-schedule`, `cb-ready-tags`, `cb-ready-detail`, `cb-ready-actions`, `cb-ready-more`, `cb-ready-compare-btn`, `cb-ready-apply`, `cb-ready-build`, `cb-fast-start`, `cb-fast-build`, `cb-fast-allsteps`, `cb-fast-planbar`, `cb-pro-details`, `cb-ped-context`, `cb-ped-title`, `cb-ped-row`, `cb-ped-list`, `cb-ped-warning`, `cb-ped-note`, `cb-why-panel`, `cb-why-toggle`, `cb-why-teaser`, `cb-why-body`, `cb-why-group`, `cb-why-item`, `cb-why-basis`, `cb-why-gap`, `cb-ex-why`, `cb-ex-why-body`; data-хуки: `data-cb="path-ready|path-data|fast-start|pro-details|ready-library|ready-count|ready-adapt|ready-notes|ready-compare|ready-detail|ped-context|ped-substances|why-panel|why-toggle|why-teaser|why-gaps|ex-why|ex-why-body"`, `data-why-id`, `data-why-active`, `data-program-id` на карточках программ.
- **APK-маркеры:** существующие обязательные хуки в `CombatUI/CombatConstructor/CombatPlanView/combat-annual-card/...` сохранены; `'data-cb': 'step'`, `.cb-steps` через `navAttrs`, `.cb-msg` live-region, `.cb-chip` 44px, CSS-заголовки 92/93/98/114/115/124/125 обязательны; `verify:apk-design` зелёный. `scripts/check-apk-markers.mjs` расширен сканированием новых и старых combat-UI файлов на `<select>`/checkbox.
- **Токены:** фиолетово-пурпурная палитра combat сохранена (ACCENT `#a855f7`, ACCENT_2 `#ec4899` — в `CombatUI.tsx`); `TEXT_1 #FFFFFF`, `TEXT_2 rgba(255,255,255,0.86)`, `TEXT_3 rgba(255,255,255,0.64)` — иерархия текста как в BB-auto (мёртвые `SURFACE_*` удалены).
- **Скриншоты/UI-проверка:** план — 390×844 и 1440×900 (dev-сервер `http://localhost:3000`, путь Тренинг → `planning-track-open`/Единоборства, переключение путей/режимов, раскрытие сравнения/«Почему так»); фактические результаты и метрики — в §11, скриншоты в `%TEMP%/opencode/combat-qa/`.

---

## 8. Что сделано в этой волне (файлы)

**Движок**
- `src/engines/combat/combat-ready-programs.ts` — новый (библиотека готовых программ, фильтры, сравнение, адаптация, валидация).
- `src/engines/combat/combat-explanations.ts` — новый (структурированные пояснения, гэпы, почему упражнение, ПЕД-контекст, текстовая сводка).
- `src/engines/combat/__tests__/combat-ready-programs.test.ts` — новый (9 тестов).
- `src/engines/combat/__tests__/combat-explanations.test.ts` — новый (11 тестов).

**UI**
- `src/ui/screens/combat/useCombatWizard.ts` — UI-only `workMode`/`planPath` с persist, без влияния на `CombatInput`.
- `src/ui/screens/combat/CombatConstructor.tsx` — переключатель путей, режимы, быстрый старт, PRO-детали, интеграция библиотеки, `build({ inputs })`, ПЕД-контекст.
- `src/ui/screens/combat/cb-ready-library.tsx` — новый (путь «Готовые программы»).
- `src/ui/screens/combat/cb-ped-context.tsx` — новый (ПЕД-контекст и предупреждения).
- `src/ui/screens/combat/CombatPlanView.tsx` — вставка `CbWhyPanel` в сводку и `CbExerciseWhy` в карточку упражнения (порядок guarded-маркеров сохранён).
- `src/ui/screens/combat/cb-why-panel.tsx` — новый (панель «Почему так» + «Почему так?» упражнения).
- `src/ui/screens/combat/__tests__/combat-two-paths-modes.test.tsx` — новый.
- `src/ui/screens/combat/__tests__/combat-plan-explanations-ui.test.tsx` — новый.

**Стили / guard / доки**
- `src/styles-native.css` — раздел `124. COMBAT TWO-PATH, MODES, WHY & READY LIBRARY`.
- `src/ui/screens/combat/__tests__/combat-e3-a11y.test.ts` — список исходников для dead-selector проверки расширен новыми компонентами.
- `scripts/check-apk-markers.mjs` — новые combat-файлы включены в скан нативные контролов.
- `docs/COMBAT-PLANNER-RESEARCH-2026-12-21.md`, `docs/COMBAT-PLANNER-TOP-PLAN-2026-12-21.md`.

---

## 9. Что осталось: backlog P0/P1/P2

### P0 — закрыто в этой волне
| # | Пункт | Критерий приёмки | Статус |
|---|---|---|---|
| C-P0-1 | Путь «Готовые программы» (поиск/фильтры/подробнее/сравнение/faithful-adapt/сборка в 1 клик) | `combat-ready-programs.test.ts` 9/9 + DOM `combat-two-paths-modes.test.tsx` (10) | ✅ |
| C-P0-2 | Путь «Генерация по данным» + `build({inputs})` | 316 UI-тестов combat зелёные + новый тест | ✅ |
| C-P0-3 | Режимы Быстрый/Обычный/Про без потери наполнения и без влияния на план | DOM-тест режимов; `workMode`/`planPath` не в `CombatInput` | ✅ |
| C-P0-4 | Пояснения «Почему так» + почему упражнение + «Нет данных» | `combat-explanations.test.ts` 11/11 + UI-тест панели (6) | ✅ |
| C-P0-5 | ПЕД-контекст и предупреждения (без дозировок) в шаге «Атлет» и плане | UI-тест `CbPedContextCard`/панели, дисклеймер | ✅ |
| C-P0-6 | Визуал/APK новых элементов (44px, токены, без нативных контролов) | `npm run verify:apk-design` + `combat-e3-a11y.test.ts` | ✅ |

### P1 — заметно повышает качество

**Статус 22.12.2026: все пункты C-P1-1…C-P1-7 закрыты** (реализация, тесты, UI, скриншоты — см. `COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md`).

| # | Пункт | Эффект | Доказательство/источник | Критерий приёмки |
|---|---|---|---|---|
| C-P1-1 | **Faithful-тела готовых программ:** недельные сессии шаблона (а не только параметры), provenance `plan.source`/templateId, diff faithful↔adapted | Шаблон перестаёт быть только набором параметров; воспроизводимость | UX defaults/wizards [S70–S72]; текущие шаблоны — параметры | План несёт `source.templateId`; печать/JSON показывают; тесты на 2 шаблона |
| C-P1-2 | **PED-пикер и синхронизация курса в combat:** классы/дозы → `peds/pedDoses`, фаза (on/cruise/PCT/off), female safety, minor-gate <18, rationale-строка PED в `plan.rationale` | Паритет с BB-auto по вводу, а не только чтению профиля | WADA [S42–S44]; Endocrine Society [S39]; umbrella [S40] | UI без нативных контролов; `adaptForPEDsCombat.details` в rationale; тесты; дисклеймер остаётся |
| C-P1-3 | **Библиотека биомеханики/инструкций упражнений:** why/how/risks/muscles/pattern/evidence на упражнение (аналог BB `bb-summary`/`bb-exercise-instructions`) | Глубина «Почему так?» уровня BB-auto | ACSM [S12]; NSCA [S11]; обзоры [S1–S8] | Карточка упражнения показывает инструкцию/биомеханику/риски; тесты; без выдуманных норм |
| C-P1-4 | **Объёмные цели/рампа/волна как в BB-auto:** `volGoal`, `volumeRamp`, `volumeWave`, режим standard/high, лимит времени сессии | Тренер управляет объёмной стратегией, а не только MAV-базой | ACSM progression [S12]; MA объёма [S50–S52] | Поля входят в `CombatInput`/id; rationale; UI-режим Про; тесты матрицы |
| C-P1-5 | **Дисциплина-специфичные стили и тесты:** кикбоксинг full/light/point, борьба вольная/греко-римская, муай-тай, БЖЖ gi/no-gi; SJFT/TKD-тесты в батарее | Ближе к практике тренеров, честнее профили | [S8, S9, S57, S58] | Новые поля/тесты движка + UI; «доказательств мало» для узких данных |
| C-P1-6 | **MEV-калибровка, ре-план остатка, пер-недельный travel, JSON-бэкап** | Паритет с BB-auto по замкнутому контуру | BB-auto parity; UX [S70] | Соответствующие сервисы/кнопки; тесты |
| C-P1-7 | **Скриншоты 390×844/1440×900 + визуальный QA новых экранов** (Playwright/chrome-devtools, а11y-контраст, overflow 0) | Подтверждение UX/дизайна, а не только маркеров | WCAG 2.2 [S75], touch targets [S74] | Скриншоты в `%TEMP%`; отчёт §11; 0 overflow |

### P2 — полировка и данные

**Статус 22.12.2026: C-P2-1, C-P2-3, C-P2-4, C-P2-5, C-P2-6 закрыты; C-P2-2 — осознанная граница** (валидированной метрики ударной нагрузки нет, impact budget — личный ориентир без гейтов).

| # | Пункт | Комментарий |
|---|---|---|
| C-P2-1 | Стратегии прогрессии (двойная/волновая/блок) и типы делода (pump/neural/full-rest/mini) как явные выборы | Сейчас прогрессия фазовая + авто-делод по триггерам |
| C-P2-2 | Trade-off «ударная метрика»: валидированной кумулятивной метрики нет; impact budget — личный ориентир | Не превращать в гейт без источника |
| C-P2-3 | Унификация цветовой иерархии текста `CombatUI` (TEXT_2/TEXT_3) и премиум-токенов с BB-auto | Визуальная полировка без ломки текущего вида |
| C-P2-4 | Объяснения в печати/CSV/XLSX/JSON и `plan.rationale` (сейчас — панель/UI; `combatExplanationSummary` готов к выводу) | Additive, с тестами экспорта |
| C-P2-5 | Пресеты оборудования/плит и Pro-пресеты методик | Паритет с BB-auto |
| C-P2-6 | Синхронизация с журналом соревнований/боёв и напоминания | Вне текущего контура |

---

## 10. Риски, границы, «нет данных»

1. **Нет валидированной кумулятивной метрики ударной нагрузки** — `impactLoad` остаётся сводкой, «impact budget» — личный ориентир; никаких порогов не добавлялось.
2. **Тейпер боевой недели/делод** — экстраполяция общих мета-анализов (Bosquet 2007 [S59], Wang 2023 [S60]) и практики; combat-специфичных RCT нет; в текстах — «практика/ориентир».
3. **Шея и сотрясения** — тренировка шеи повышает силу шеи, но не доказанная защита от сотрясения ([S21, S29]); скрининговые ориентиры движка — не диагноз.
4. **ACWR** — не предиктор травм ([S46]); в плане — только существующие зоны/множители и триггеры, без обещаний прогноза.
5. **ПЕД** — только образовательный контекст/предупреждения; никаких дозировок, схем, ПКТ; WADA/TUE и здоровье — вне планировщика ([S39–S44]).
6. **Женщины/подростки** — фаза цикла/индивидуальные паттерны, teen-гейт и предупреждения; данных по женщинам в ММА/БЖЖ/кикбоксинге мало ([S68, S69]); AAP/CPS против подросткового бокса ([S67]).
7. **Faithful-программа** — с 22.12.2026 даёт недельный скелет шаблона (`weeksPreview`: фазы + слоты сплита), provenance `plan.source` (шаблон/автор/режим/заметки) и diff faithful↔adapted; конкретные упражнения по-прежнему строит движок по параметрам шаблона, а не внешний опубликованный текст программы — это честно отражено в `sourceNote` и FINAL-REPORT.
8. **APK-прогон на устройстве** — сборка только через workflow; локально проверяются маркеры/типы/тесты/веб-скриншоты.
9. **Исследование** — уровни доказательности проставлены по типу публикации; прямых RCT по единоборствам мало, выборки преимущественно мужские; UX-рекомендации — эвристики, не медицинские доказательства.
10. **Технические риски:** `CombatConstructor.tsx` остаётся крупным (≈4.5k строк) с source-guard тестами на точные строки; новые режимы/пути добавлены аддитивно и UI-only; `CombatUI`/`styles-native.css` требуют аккуратности с dead-selector guard (расширен). Unrelated WIP других сессий (например, `Calc.mapper.tsx`) может влиять на общий `tsc` — в отчёте указывается отдельно.

---

## 11. Проверки

| Проверка | Команда | Результат |
|---|---|---|
| Финальная волна 22.12.2026 (C-P1/P2) | `npx vitest run src/engines/combat/__tests__` (116 файлов) + `src/ui/screens/combat/__tests__` (36 файлов); `tsc --noEmit` (6 ГБ); `verify:apk-design`; Playwright 390×844/1440×900 | движок **116 / 1622 passed**, UI **36 / 346 passed**, `tsc` **exit 0**, маркеры **OK**, QA: overflow 0 / app-ошибок 0 / новые тапы ≥44px; ревью fix-first (1 BLOCKER + 8 MAJOR + 5 MINOR) закрыто; подробности — в `COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md` |
| Повторный `/max`-проход 23.12.2026 (аудит остатков) | `npx vitest run src/ui/screens/combat/__tests__ --reporter=dot`; `node --max-old-space-size=6144 ./node_modules/vitest/vitest.mjs run src/engines/combat/__tests__ --reporter=dot`; `tsc --noEmit` (6 ГБ); `npm run verify:apk-design`; Prettier по изменённым файлам; `git diff --check` | движок **117 / 1658 passed**, UI **39 / 373 passed**, `tsc` **exit 0**, маркеры **OK**, Prettier clean, whitespace clean; закрыто 11 MAJOR + 11 MINOR + хвосты (движок/JSON/журнал/батарея/replan/UI/готовые программы/пресеты/доки; см. §5 `COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md`) |
| Новые движковые тесты (волна 21.12) | `npx vitest run src/engines/combat/__tests__/combat-ready-programs.test.ts src/engines/combat/__tests__/combat-explanations.test.ts` | 2 файла / **20 passed** (9 + 11; включая неделю фазы, холд-дубль, ×0.85/протокол, разрешённый сплит, инвариант дни↔сплит, trim поиска) |
| Точечно новые UI + guard-сьюты (после фиксов ревью) | `npx vitest run` по `combat-two-paths-modes`, `combat-plan-explanations-ui`, `combat-e3-a11y` | 3 файла / **28 passed** (10 + 6 + 12); ранее до фиксов — 10 файлов / 68 passed |
| Combat UI сьют целиком | `npx vitest run src/ui/screens/combat/__tests__ --reporter=dot` | 34 файла / **316 passed** (было 32/300) |
| Движок combat целиком | `node --max-old-space-size=6144 ./node_modules/vitest/vitest.mjs run src/engines/combat/__tests__ --reporter=dot` | 106 файлов / **1496 passed** (было 1490) |
| Типы | `npm run type-check` (4 ГБ) / `node --max-old-space-size=6144 ./node_modules/typescript/bin/tsc --noEmit` | штатный 4-ГБ скрипт в этом workspace падает по heap без диагностик; независимый 6-ГБ прогон: **STATUS=0, 0 `error TS`** (3204 файла, 172 с; снимок до финальных фиксов ревью). После фиксов ревью изменения используют существующие типы (`CombatSet.pct/targetVelocity`, `CombatWeek.phase` и т.д.) и покрыты тестами; повторный 6-ГБ прогон после них не завершён из-за перезапусков среды — остаточный риск, не «зелёный полный tsc после фиксов» |
| APK-маркеры | `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| Формат/whitespace | `npx prettier --check <все файлы волны>`, `git diff --check` | `All matched files use Prettier code style!`; whitespace-ошибок нет (только CRLF-предупреждения чужих файлов) |
| Scope | `git status --short -- src/engines/combat src/ui/screens/combat src/styles-native.css scripts/check-apk-markers.mjs` | изменены/добавлены только файлы волны; чужие WIP не тронуты; временный `tsconfig.combat-check.json` удалён. Verifier отметил в общем `src/styles-native.css` посторонние hunks других сессий вне добавленного §124 (toast `z-index`, focus-visible профиля/инструментов, `.pf-head` на 380px) — мы их не вносили |
| Ревью | `reviewer` (read-only) | вердикт **fix-first**: 9 MAJOR + 11 MINOR; все MAJOR и ключевые MINOR исправлены (см. §11.1), повторные сьюты/маркеры/формат зелёные |
| Верификация | `verifier` (read-only) + собственные прогоны | вердикт **PARTIAL**: тесты, APK-маркеры, Prettier, §124 (scope/44px/reduced-motion), UI-only состояние, два пути, режимы, вставки PlanView, запрещённые API — **PASS**; единственное замечание по scope — чужие hunks в общем `styles-native.css` вне §124 (не наши); документные несоответствия (классы §7, type-check §11, формулировка «Обычный» §3.2) исправлены. Поздние прогоны после фиксов ревью: UI 34/316, движок 106/1496, точечные 28 + 22 passed |
| Визуальный QA | Playwright (Chromium headless) на `npm run dev`: 390×844 (моб. APK-портрет) и 1440×900, состояния data-normal / pro / ready / ready-detail / ready-compare / fast / plan-why | **overflow 0** во всех состояниях; **0** app-ошибок page/console (сетевой шум Supabase 402/WebSocket отфильтрован как окружение); ready: 25 карточек, поиск «бокс» → 9, сравнение открывается; fast: `stepNav=0`, `fast-start=1`; pro: `pro-details=1`; plan-why: панель раскрыта; новые интерактивные элементы ≥44px на 390 (единственные 2 мелких по ширине — существующие иконки печати/загрузки 38×44 и 41×44 в PlanView, не из этой волны — P3); скриншоты в `%TEMP%/opencode/combat-qa/`, не в репозитории |

### 11.1. Исправлено по итогам ревью (fix-first → зелёные повторные прогоны)

**MAJOR**
1. `combatExerciseWhy(ex, plan, weekNumber?)` + `CbExerciseWhy week={wk.week}` — фаза недели берётся из переданной недели (fallback по ссылке на объект, затем id), а не из первой недели с тем же id упражнения.
2. `CbWhyPanel` и `combatExplanationSummary` больше не прячут `active=false`: неприменённые/граничные пункты (`noSnapshot`, `enhancedNoList`, `pedNone`, `pedDisclaimer`) рендерятся приглушённо с пометкой «не применено»/«граница» и попадают в текстовую сводку (`○`).
3. Failure-путь ready-сборки: `buildReadyProgram` **всегда** переключает `planPath` на `data` — при ошибке валидации план с красным блоком ошибок виден, а не скрыт за библиотекой.
4. Патч готовой программы сбрасывает чужую весогонку: при `goal !== 'weight_cut'` в `inputs` уходят `weightCutKg: 0, weightCutProtocol: null`; `effectiveWcProtocol` используется и для журнала сгонки/тоста.
5. Инвариант «дни = sessionsPerRotation»: адаптация 4 дня для новичка (или смена уровня при том же сплите) пишет фактическую частоту сплита (3×/нед) и объясняет это заметкой.
6. Дефолт адаптации — **«Точно по шаблону»** (`faithful`), добавлен явный выбор «Цель шаблона» / конкретной цели в блоке адаптации; скрытая цель визарда больше не переписывает шаблон.
7. `goalEffect('weight_cut', input)` различает ветки: при активном протоколе — множитель/фазы протокола, без протокола — `×0.85`; ложное «×0.85» при протоколе убрано.
8. «Длина и частота» показывают разрешённый план (`plan.weeks`, `plan.patternId`, фактическое число сессий недели 1) и отдельно отмечают, если движок скорректировал сплит; сырой `weeks`/`patternId` больше не вводят в заблуждение.
9. «Прогрессия» честно перечисляет исключения (холды/изометрии, плио, вес тела, щадящий режим травмы, RTP, ACWR «перегруз») и приостановку в делоде/тапере/весогонке.

**MINOR (исправлены ключевые)**
- Холд в «Дозировке» — без дубля времени (`3 × 30с (холд), RIR 3`), `%1RM`/скорость для холда и для смешанных сетов берутся из `workSets` и подавляются у холдов.
- `workMax`-строка появляется только при реальных максимумах; `norm()` поиска тримит пробелы; подростковая заметка переформулирована (действуют возрастные ограничения).
- «Подробнее» в библиотеке получил `aria-controls`/`id`; `handleBuild` — `try/catch`, `busyId`/`disabled`/`aria-busy`; `toggleCompare` без side-effect внутри updater; `CbPedContextCard` учитывает fallback `pharma.doses`.
- Тесты расширены: неделя 2+ фазы, холд/прогрессия, весогонка протокол/без, разрешённый сплит, `workMax`, legacy/enhanced панели, days↔pattern, trim, faithful/adapted UI, `aria-controls`, fallback доз, source-guard failure-пути.
- Документ §7 (классы/хуки) приведён к фактическому коду.

Примечания QA:
- На 1440×900 веб-сборка без `html.app-native` показывает старые кнопки шагов высотой 38px (правило 44px для APK живёт под `html.app-native` в `styles-native.css`); новые элементы имеют инлайн `minHeight: 44` и в вебе, и в APK. В APK-слое правило `[data-cb='step']`/`.cb-chip` 44px сохранено и проверяется guard-тестом.
- Визуально проверены скриншоты `m390-03-ready.png` (путь, режим, поиск/фильтры, 25 карточек) и `m390-07-plan-why.png` (шапка плана, фазы, пояснения с basis-бейджами). Скриншоты сняты до косметической правки текста бейджа шапки (ready/fast теперь явно подписаны `📚 Готовые программы` / `⚡ Быстрый старт`), сама правка покрыта DOM-тестом.
