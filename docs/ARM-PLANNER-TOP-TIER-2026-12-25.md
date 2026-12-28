# ARM-планировщик — топ-уровень и паритет с ББ-авто (25.12.2026)

> Автозапуск `/max` 25.12.2026 02:30 (Asia/Vladivostok). Репозиторий `D:\BodyBuildHealth`.
> Цель пользователя: провести исследование и поиск в интернете, довести ARM-планировщик до уровня топ-планировщика
> (не хуже ББ-авто, а по наполнению — лучше), настроить всё и показать реальную работу.
> Чужие WIP-файлы (биомеханика, `TrainingScreen.tsx`/`nav.ts`/`shared.ts` и др.) не изменялись; коммит/push не выполнялся.

## 1. Исследование (что реально проверено, а что — практика)

Проверено 25.12.2026: PubMed (MCP), OpenAlex/Crossref, официальные страницы WAF, документация/страницы топовых
планировщиков (Hevy, Boostcamp, RP Hypertrophy, JuggernautAI, Strong, TrainHeroic, TeamBuildr) и армрестлинг-приложений
(Arm Warrior, ArmProgress). Полные тексты некоторых украинских статей по периодизации армрестлинга не открылись —
использованы только как метаданные и не процитированы цифрами.

Главные выводы:
- **РКП по периодизации/тейперу/объёму/стартовой реакции именно в армрестлинге нет.** Всё доменное — перенос из общей
  S&C или тренерская практика; в UI и методике это помечено честно.
- **Периодизация и пик:** общая модель hypertrophy → strength/power → peaking, DUP (обзор PMID 26133514); тейпер ~2 недели
  с ↓ объёма на 41–60% при сохранении интенсивности/частоты (мета-анализ 27 исследований, Bosquet 2007, PMID 17762369);
  для максимальной силы в пауэрлифтинге доказательных протоколов нет (PMID 32917000). Делоад — снижать объём, но не
  выключать стимул полностью (Delphi PMID 37730925; опрос PMID 38499934; Bell 2023 PMID 38274324).
- **Армрестлинг-специфика:** ЭМГ-симуляция — агонисты pectoralis major и flexor carpi ulnaris, бицепс/pronator teres
  вторичны (PMID 19091596); элита vs силовые атлеты — больше предплечье, выше момент в 3×3 с и 3×20 с, RFD только в 3×3 с,
  сильнее падение оксигенации в 3×20 с (Coletta 2025, PMID 40030076); пронационный хват сильнее rotation/hammer у юниоров
  (Taş 2025, doi:10.17644/sbd.1738791); у элиты перекос ER/IR плеча в внутренние ротаторы (Gonzaga 2026, PMID 41696553).
- **Безопасность/травмы:** переломы плечевой кости — винтообразный механизм при смене концентрики на эксцентрику
  (Moloney 2021 PMID 33996446; Ogawa 2022 PMID 37588473, PMID 35528993); видеоанализ 74 травм vs 74 контролей —
  защитная зона 62,2%, разрыв оси кисть–локоть–плечо и запястье позади плеча 81,1% (Öğümsöğütlü 2026, PMID 42204597);
  жалобы на локоть 54,3%, связь с hook exploratory (Melkonyan 2026, PMID 42741895). ACWR — только наблюдательный флаг,
  не причинный порог (PMID 32502973). Изометрия/RFD — общие обзоры (PMID 30580468, PMID 26941023).
- **Правила WAF 2025 (проверен PDF):** взвешивание за 24–30 ч, «Ready…Go!», 30 с на Grip Up, 2 фола = поражение,
  ЧМ — последние две недели сентября, запрет бинтов/ремней во время поединка. Ссылка на 2026 Rules на странице WAF
  не открылась (404/таймаут) — перед стартом проверять актуальную редакцию.
- **Топовые планировщики (UX):** короткий опрос → программа → автопрогрессия → понятная обратная связь (Hevy Trainer,
  RP Hypertrophy, MacroFactor); библиотека с фильтрами/сравнением и билдер (Boostcamp); читаемый вызов «почему» и
  evidence-уровни — редкость даже у лидеров (дифференциатор ARM); drag&drop требует клавиатурной/кнопочной альтернативы
  (WCAG 2.5.7), цели ≥44×44 px (WCAG 2.5.5 / Material 48dp), контраст 4.5:1, reflow 320–390 px; экспорт должен включать
  JSON-бэкап с восстановлением, CSV/XLSX, печать, ICS, а не только CSV без импорта (Strong).
- **Армрестлинг-приложения:** ArmProgress (v2.0.1, 05.12.2026) — ближайший конкурент: циклы/фазы/делоад, календарь,
  напоминания, лево/право, табличные сессии, офлайн + облако; Arm Warrior — дневник + «AI Coach» без прозрачных
  доказательств; у обоих нет faithful-vs-adapt diff и видимого провенанса/уровней доказательности.

## 2. GAP-лист vs ББ-авто (аудит 25.12.2026) и что закрыто

| P | Разрыв/дефект | Статус 25.12 |
|---|---|---|
| P0 | «⚡ Разовая тренировка» перезаписывала основной сохранённый план | **Закрыто**: разовая сессия не пишет в `he_arm_last_plan`/`he_arm_plan_saved`, показывает пометку «не перезаписывает основной план», правки в ней не затирают сохранённый план |
| P0 | Чек-ин всегда передавал `week=1`, не было тренда/истории | **Закрыто**: неделя берётся из `armPlanProgress`, показаны тренд (`armCheckinTrend`), история последних записей и удаление |
| P0 | «Адаптировать» в библиотеке игнорировал травмы/дни/лимит сессии/WorkMax профиля | **Закрыто**: профиль (травмы, дни, уровень, цель, стиль, оборудование, лимит, workMax/bench) передаётся в `compileArmReadyProgram`; травмы — safety-фильтр в обоих режимах |
| P1 | Raw ID/enum в RU-интерфейсе (`pctworkmax`, `full_gym`, `TableHeavy`, `acute_pain`, `rt/axle`, `band`) | **Закрыто** на главных поверхностях (Home, библиотека, план, деталь, экспорт-подписи): единые карты в `arm-labels-ru.ts` + человекочитаемая нагрузка; compat-причины в UI переведены |
| P1 | Дата старта с `inputMode="numeric"` (нет `-` на мобильной клавиатуре), невалидные даты молча терялись | **Закрыто**: `type="date"` в мастере/Про/библиотеке/году; библиотека валидирует дату и целевую длину; план-вьюер показывает `validation.warnings` и `safetyWarnings` |
| P1 | WhySheet открывался на прошлой вкладке, показывал упражненческие вкладки для плана/недели | **Закрыто**: вкладка сбрасывается на «Почему» при смене цели; для плана/недели/сессии только «Почему» и «Источник» |
| P1 | `ArmSheet` без focus-trap/стабильного onClose/`aria-labelledby` | **Закрыто**: focus-trap по Tab, `aria-labelledby`, стабильный onClose через ref, Esc/фон/возврат фокуса |
| P1 | Годовой план по умолчанию подставлял выдуманные пики «Главный старт/Второй старт» | **Закрыто**: по умолчанию пусто, пример в placeholder; мусорные строки показываются предупреждением |
| P1 | WorkMax/бенчмарки — сырые JSON-тексты с молчаливым fallback | **Закрыто**: структурированный редактор `ArmWorkMaxEditor` (18 мышц + 9 бенчмарков с единицами) в Обычном шаге 5 и Про; пусто = без выдуманных весов |
| P1 | Библиотека: фильтры занимают весь первый экран, карточки без метаданных, деталь без пояснений | **Закрыто**: сворачиваемые фильтры (на desktop открыты), карточки с метаданными/совместимостью/русскими причинами, деталь со сводкой, «кому подходит», компромиссами, структурой недели, подсказками/заметками упражнений |
| P1 | Нет пользовательской библиотеки упражнений и базы знаний с источниками | **Закрыто**: новый экран «Упражнения ARM · 167» (поиск, фильтры по зонам/инвентарю, карточка с why/quality/полной инструкцией/безопасностью/альтернативами/источником) и «Методика и источники» (15 принципов с уровнями + поиск по 74 терминам глоссария) |
| P1 | Главная выглядела как набор кнопок, не было прогресса/сводки и понятных путей | **Закрыто**: hero со статистикой (64 программы, 167 упражнений, 15 принципов, 74 термина), карточка «Мой план» с прогрессом по дате и метриками (сессии/сеты/пик/средняя сессия), пустое состояние «С чего начать», 8 пресетов с описанием, плитка инструментов, видимая подсказка режима |
| P1 | Быстрый/Обычный режимы без предпросмотра «что будет собрано» и пояснений | **Закрыто**: сводка в Быстром, быстрые числовые пресеты 4/6/8/12 нед и 2–5 дней, 44/60/75/90 мин, пояснения к полям и объёму/прогрессии, понятный шаг 5 |
| P1 | План-вьюер без сводки и с дублем «Стол · тяжёлая · тяжёлая» | **Закрыто**: HUD прогресса/сводки, однорядные горизонтальные вкладки/недели, дедупликация характера сессии, человекочитаемая нагрузка/отдых, `initialWeek` с главной |
| P2 | Добавлены 2 проверенных принципа методики (тейпер 2 нед, ось кисть–локоть–плечо) — итого 15 | **Закрыто** (в пределах теста 13–15; остальные найденные источники — в разделе 6 и в этом отчёте) |
| P2 | Остаточные хвосты: единый ключ вариантов v2/legacy, импорт JSON плана, обновление состояния после restore, async-сборка, raw ID в PED-консоли/части PRO-тулз, drag&drop календаря | **Не закрыто в этой волне**, зафиксировано честно в разделе 7 |

## 3. Что реализовано (файлы)

Новые:
- `src/engines/arm/arm-plan-progress.ts` — детерминированная сводка плана (недели/сессии/сеты/пик/средняя сессия/делоды/пики) и календарный прогресс по дате старта; без системного времени/RNG.
- `src/engines/arm/__tests__/arm-plan-progress.test.ts` — 4 теста (валидация дат, сводка, до/активно/после, пустой план).
- `src/ui/screens/TrainingScreen_parts/arm-knowledge-hub.tsx` — шит «Методика и источники»: 15 принципов с уровнями/источниками и поиск по 74 терминам глоссария.
- `src/ui/screens/TrainingScreen_parts/arm-exercise-library-v2.tsx` — библиотека 167 упражнений: поиск, 7 зон, 8 типов инвентаря, карточки с Tier/SFR (как эвристика), детальный шит с техникой, безопасностью, альтернативами, источником.
- `src/ui/screens/TrainingScreen_parts/arm-workmax-editor.tsx` — структурированный редактор WorkMax (18 мышц) и бенчмарков (9 тестов) с единицами и сводкой заполнения.
- `src/ui/screens/TrainingScreen_parts/__tests__/arm-top-planner-2026-12-25.test.tsx` — 9 тестов нового слоя.

Изменены (только ARM-файлы):
- `src/ui/screens/TrainingScreen_parts/arm-planner-v2.tsx` — новая главная (hero, сводка плана, 8 пресетов, инструменты, база знаний), Быстрый (сводка + быстрые кнопки + подсказки), Обычный (подсказки, пояснения объёма/прогрессии, `type="date"`, структурированный WorkMax/бенчмарки), Про (WorkMax вместо JSON, чек-ин с реальной неделей), маршрут `exercises`, `ArmKnowledgeHub`, `initialWeek`, разовая тренировка без перезаписи сохранённого плана.
- `src/ui/screens/TrainingScreen_parts/arm-program-library-v2.tsx` — сворачиваемые фильтры, русские причины совместимости, человекочитаемая деталь (эквип/снаряды/ограничения/фаза/сессия/нагрузка/подсказки), `type="date"`, валидация даты/длины, передача safety-профиля в компилятор.
- `src/ui/screens/TrainingScreen_parts/arm-plan-viewer-v2.tsx` — HUD прогресса/сводки/предупреждений, однорядные вкладки/недели, дедупликация характера сессии, человекочитаемая нагрузка/отдых, `initialWeek`, сброс вкладки и скрытие упражненческих вкладок в `ArmWhySheet`, локализация углов работы.
- `src/ui/screens/TrainingScreen_parts/arm-labels-ru.ts` — расширенные карты (нагрузка, инвентарь, снаряды, противопоказания, теги сессий, роль, сложность, тип, стресс суставов, провенанс) и функции `armReadyLoadText`, `armExerciseLoadText`, `armCharacterRu` и др.
- `src/ui/screens/TrainingScreen_parts/arm-ui-states.tsx` — `ArmSheet`: focus-trap, `aria-labelledby`, стабильный `onClose`, Esc/фон/возврат фокуса.
- `src/ui/screens/TrainingScreen_parts/arm-checkin-card.tsx` — тренд, история, удаление, реальная неделя (передаётся из прогресса плана).
- `src/ui/screens/TrainingScreen_parts/arm-annual-timeline-v2.tsx` — без демо-пиков, предупреждения о пропущенных строках, `type="date"`.
- `src/ui/screens/TrainingScreen_parts/arm-design-v2.css` — hero/статистика/пресеты/инструменты/фильтры/карточки программ и упражнений/WorkMax/база знаний; только токены (`var(--...)`), без raw hex; горизонтальные скролл-ряды для вкладок/недель/чипов; тапы ≥44 px.
- `src/engines/arm/arm-methodology.ts` — +2 проверенных принципа (15 всего, тест 13–15): тейпер 2 нед (Bosquet 2007, PMID 17762369) и ось кисть–локоть–плечо/переломы плеча (PMID 42204597, 37588473, 35528993, 33996446).
- Обновлены существующие тесты под исправленный/актуальный контракт: `arm-planner-v2-top-tier` (разовая тренировка не перезаписывает сохранённый план; добавлен тест обычной сборки с персистентностью и событием), `arm-v3-path-a` (в UI причина совместимости теперь «оборудование: Полный зал» вместо raw `full_gym`) и `arm-export.test.ts` (пре-существующие падения из-за устаревших ожиданий UID без тега сессии; движок намеренно включает тег `arm-1-7-A`/`arm-1-8-LegsCore`, тест приведён к контракту).

## 4. Проверки (фактические результаты)

- **Type-check:** `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit` — EXIT 0, 0 ошибок (финальный прогон после всех правок — см. ниже).
- **Vitest ARM UI:** все 99 ARM UI-файлов в 2 чанках (`--pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1`) — **856 тестов passed, 0 failed** (первый чанк 16 UI + 2 engine файла = 181 тест; второй чанк 83 UI файла = 691 тест).
- **Vitest ARM-движок (точечно):** 7 файлов / 95 тестов passed: `arm-plan-progress`, `arm-content-methodology`, `arm-explanations`, `arm-export`, `arm-xlsx-export`, `arm-ready-program-engine`, `arm-ready-program-catalog` (в `arm-export.test.ts` обновлены 2 устаревших ожидания UID без тега сессии — см. §3; после обновления 19/19 passed).
- **Prettier:** `npx prettier --check` по 20 изменённым/новым файлам — `All matched files use Prettier code style!`.
- **APK-маркеры:** `npm run verify:apk-design` — `OK: all APK design markers in place.`
- **Diff whitespace:** `git diff --check` — OK.
- **Production build:** `npm run build` — EXIT 0, `✓ built in 9m29s`, PWA `precache 354 entries`.
- **E2E smoke:** `node e2e/arm-auto-smoke.mjs` — PASS (home/library/detail/fast/plan/why/analysis/export/pro/ped).
- **Visual QA:** `node e2e/arm-auto-visual.mjs` — PASS (overflow/console/tap checks OK) на 390×844 и 1440×900, темы dark/light/amoled; 66 скриншотов — `%TEMP%\arm-auto-visual-ZSLCo1\` (11 экранов × 2 viewport × 3 темы), `summary.json` там же.
- **Type-check (финальный, после всех правок):** `tsc --noEmit` — EXIT 0, 0 строк диагностики (`arm-tsc-very-final.log`).

## 5. Визуальный QA

Прогон `e2e/arm-auto-visual.mjs` на production-сборке (66 скриншотов в `%TEMP%\arm-auto-visual-ZSLCo1\`):
- viewport **390×844** и **1440×900**; темы **dark / light / amoled**; экраны: Home, библиотека, деталь программы, упражнения, карточка упражнения, «Методика и источники», глоссарий, Быстрый старт, план-вьюер (шапка/HUD), анализ объёма, WhySheet.
- Проверки на каждом экране: горизонтальный overflow ≤2px, ошибки консоли/страницы, кнопки <24px — **0 замечаний**, все прошли. В CSS ARM-компонентов цели ≥44px (`min-height:44px`), safe-area, токены без raw hex.
- В ходе QA найдено и исправлено: (1) при переходе Home→Библиотека/Упражнения и при открытии детали программы сохранялась прокрутка внешнего контейнера (добавлен `armScrollTop()` — сброс всех скролл-контейнеров предка + `scrollIntoView`); (2) длинный список предупреждений валидатора раздувал шапку плана (теперь показывается первое предупреждение + сворачиваемое «Ещё предупреждений: N»); (3) вертикальные списки вкладок/недель переведены в однорядный горизонтальный скролл; (4) сырые `pctworkmax/full_gym/TableHeavy/acute_pain` заменены на русские подписи.
- Доказательные скриншоты после фикса прокрутки: `390x844-dark-library.png`, `390x844-dark-library-detail.png`, `390x844-dark-plan.png`, `1440x900-light-home.png` и др.

## 6. Полный список источников исследования

- WAF Rules 2025: https://www.waf-armwrestling.com/armwrestling-rules/rules/ (PDF 2025) — правила старта/фолов/взвешивания/календаря.
- Bosquet 2007 — PMID 17762369; Delphi deload — PMID 37730925; опрос 246 атлетов — PMID 38499934; Bell 2023 — PMID 38274324; обзор периодизации/DUP — PMID 26133514; пекинг PL — PMID 32917000.
- Armwrestling science: PMID 19091596 (ЭМГ-симуляция), PMID 40030076 (Coletta 2025), doi:10.17644/sbd.1738791 (Taş 2025), PMID 41696553 (Gonzaga 2026), PMID 42741895 (Melkonyan 2026), PMID 33148599/34501416/36453071 (ЛЭТ), PMID 30580468 (изометрия), PMID 26941023 (RFD), PMID 32502973 (ACWR), PMID 40059405 (ISSN 2025, боевые виды), PMID 35523423 (RWL-мета-анализ).
- Травмы: PMID 33996446 (Moloney 2021), PMID 37588473 и PMID 35528993 (Ogawa 2022), PMID 42204597 (Öğümsöğütlü 2026), PMID 36243942 (Jukes 2022), PMID 37278079 (Şahbat 2023), PMID 27852613 (желатин — суррогатная точка).
- Топовые планировщики: https://www.hevyapp.com/features/workout-plan-generator/ , https://help.hevyapp.com/hc/en-us/articles/38385724273047 , https://help.hevyapp.com/hc/en-us/articles/43572343844247 , https://www.boostcamp.app/ , https://www.boostcamp.app/features/program-builder , https://rpstrength.com/pages/hypertrophy-app , https://rpstrength.com/blogs/articles/training-volume-landmarks-muscle-growth , https://www.juggernautai.app/about , https://strong.app/ , https://help.strongapp.io/article/235-export-workout-data , https://www.trainheroic.com/create/ , https://www.teambuildr.com/features .
- Армрестлинг-приложения: https://armwarrior.app/en/ , https://armprogress.mcdevlabs.com/ , https://apps.apple.com/us/app/armprogress-armwrestling-app/id6755335262 , https://go.armbet.com/ .
- Доступность: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html , https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html , https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html , https://www.w3.org/WAI/WCAG22/Understanding/reflow.html , https://m3.material.io/foundations/designing/structure .
- Осторожно/не подтверждено: украинские статьи по макроциклу (doi:10.31392/udu-nc.series15.2025.11(198).22, doi:10.32782/2221-1217-2026-1-23, doi:10.15391/ed.2024-1.01) — только метаданные, без цитирования цифр; WAF 2026 PDF не скачался; все цифры тейпера/делода/ACWR — перенос из общей S&C, не АРМ-РКП.

## 7. Что осталось / риски

- Нет РКП именно по армрестлинг-планированию: все проценты/фазы — практика/эвристика; в UI уровни и источники помечены.
- WAF 2026 Rules нужно перепроверить перед соревнованием (PDF со страницы WAF 25.12.2026 не открылся).
- Остаточный бэклог (не в этой волне): единый ключ/миграция вариантов v2↔legacy, импорт JSON плана и обновление состояния после restore, перевод сборки на async-worker, raw ID в PED-консоли/части PRO-тулз, drag&drop календаря с кнопочной альтернативой, полный EN-перевод новых экранов.
- Проверено, что существующие ARM-тесты не ослаблены, кроме осознанных обновлений контракта (описаны в §3; 26.12 также `arm-pro5.test.ts` — интеграционный тест приведён к фактической карте StrengthLog W1–4 RIR 2–3 / W5–8 RIR 1–2, `arm-planner-features-2026-11.test.ts` — фикстура изометрии выбирает `cup_hold_iso_table` явно).

## 8. Волна 26.12.2026: закрытие остатка

Закрыто в этой волне (коммит/пуш — см. итоговый отчёт):
- **Единое хранилище вариантов** `arm-variants.ts`: чтение объединяет `he_arm_plan_variants_v2` и legacy `he_arm_plan_variants` (v2 приоритет, добор плана/полей), запись зеркалится в оба ключа с откатом при частичном сбое Storage, кап 10, `sets` выводятся из плана; `arm-storage-migrations.ts` досинхронизирует ключи и не переписывает маркер при ошибках; legacy `ArmAutoConstructor.loadArmVariants/saveArmVariants` используют общий стор (битые legacy-планы не теряются).
- **Импорт JSON плана/варианта** `arm-plan-import.ts` + UI в Export-вкладке: принимает `{weeks}`, экспорт `{version:2, plan, annotations}`, v2/legacy вариант; чистит `__proto__/constructor/prototype`, лимитирует 52 недели / 200 сетов / 400 workSets, сохраняет роли (`table/prehab/test`) и `repsRange {holdSec}`, пересобирает объяснения/снимок, импортирует валидные заметки (через consent/кап). Legacy `normalizeImportedArmPlan` теперь синтезирует безопасный `pattern` для v2-планов без pattern.
- **Бэкап/restore/cloud-sync:** `arm-backup.engine` не тащит device-local ключи (`consent/migrations/feature_flags`) и валидирует JSON планов/вариантов при разборе; после restore вызывается миграция и рассылаются `he-arm-plan-saved`/`he-arm-storage-restored` (планировщик и вьюер обновляются без перезагрузки); cloud-sync после изменений делает то же и показывает русский статус; технические ключи в сводке спрятаны в `<details>`.
- **Async-сборка:** `runBuild`/`runQuickSingleSession` используют `buildArmPlanAsync` (Worker с sync-fallback), stale-guard по sequence-ref (устаревшая сборка не перетирает новую), повторный таймаут worker после 2 срабатываний переводит сессию на sync; индикация фоновой сборки.
- **Календарь/заметки/упражнения:** в плане — недельный календарь `v2-week-calendar` с drag&drop сессий по дням и кнопками ◀/▶ (aria-label), в «Правке» — drag&drop упражнений с существующими ↑/↓, в заметках — drag&drop + кнопки ↑/↓; всё с сохранением и без потери доступности.
- **PED/PRO без raw ID:** `arm-ped-ui.tsx` переводит фазу и `arm_ped:*`-правила, `armPedSummaryRu` — фазу и медицинские флаги; роли в WhySheet/плане используют `ARM_ROLE_RU`; годовой таймлайн локализует фазу в tooltip; WorkMax/бенчмарки — правильные склонения (`ruCount`); fallback diff библиотеки не печатает JSON-объекты как есть, а маскирует muscle-id.
- **EN-слой:** в `arm-labels-ru.ts` добавлены EN-словари всех карт (дисциплины/цели/уровни/техника/фазы/оборудование/снаряды/противопоказания/провенанс/роли/нагрузка/сессии/баллы) и EN-вывод `armReadyLoadText`/`armExerciseLoadText`/`armSessionLabelRu` через `he_locale_v1`; RU остаётся дефолтом. Полный перевод текстовых абзацев экранов — в дорожной карте (P0-4).
- **ICS:** `buildArmIcs` принимает строки заметок и добавляет заметки сессии/недели/аннотаций; viewer передаёт актуальные `annotationLines`. Старт плана везде читается через `armPlanStartIso` (`planStartWeek`/`planStartDate`).
- **Проверки 26.12:** `npm run type-check` (tsgo) — 0 ошибок; ARM UI 100 файлов / **864 теста** passed; ARM-движок 184 файла / **2588 тестов** passed; Prettier — clean; `verify:apk-design` — OK; `npm run build` — EXIT 0 (1m11s); `node e2e/arm-auto-smoke.mjs` — PASS; `node e2e/arm-auto-visual.mjs` — PASS (скриншоты `%TEMP%\arm-auto-visual-PrFuyU\`); `git diff --check` — OK. Новые тесты: `arm-variants.test.ts` (4), `arm-plan-import.test.ts` (3), `arm-top-tier-residuals-2026-12-26.test.tsx` (8), `arm-plan-progress.test.ts` (4), `arm-top-planner-2026-12-25.test.tsx` (9).
- **Исследование и план развития:** `docs/ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` (WAF 2026 PDF доступен и проверен 26.12.2026: https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf ; ЧМ-2026 — 26.10–07.11.2026; P0/P1/P2 с критериями приёмки и честными границами).

## 9. Волна 26.12.2026 (вечер): P0-1/P0-2/P0-4/P1-1/P1-2/P1-3/P1-6

Выполнено по дорожной карте `docs/ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` §8 (подробный перечень и границы — там):
- **P0-1/P1-3 календарь соревнований:** `arm-competition-calendar.engine.ts` (WAF Worlds 2026 26.10–07.11, Нью-Дели; окно взвешивания 24–30 ч; +1 категория; `evaluateArmEventEntry` через `evaluateWafEligibility` с границами возрастов/весов; ICS `VTIMEZONE`/`TZID`/`VTODO`/`DUE` + round-trip парсер; `normalize`/капы/CRLF-защита), `arm-calendar.engine.ts` без хардкода «сентябрь», UI-панель `arm-competition-calendar-panel.tsx` в годовом экране (`ArmAnnualTimelineV2`) с добавлением/переносом локальных стартов 2027+, экспортом/импортом ICS, RU/EN.
- **P0-2 весогонка/youth safety:** `arm-weight-cut-guard.engine.ts` (гейт <18 только supervised+согласие; запрет агрессивной сгонки/дегидратации/сауны/диуретиков/голодания; практический гейт 0.75%/нед взрослые и 0.5%/нед <18; 8 красных флагов → к врачу; ISSN 4.4/5.7/6.7% — только «не цель»), интеграция в `arm-calendar.engine.ts`, `planWeightCut`, `arm-builder.engine.ts`, `arm-pro-integration.engine.ts`, UI-блок в календаре, source-guard на UI/экспорт; новые health-ключи в `ARM_HEALTH_STORAGE_KEYS`.
- **P1-1 профиль силы:** `arm-force-profile.engine.ts` (3×3 с / 3×20 с, 6 хватов, L/R, асимметрия/тренды/план-vs-факт, consent/кап 600, CSV/JSON round-trip, «наблюдение/практика, не норматив») + `arm-force-profile-card.tsx` в Про → Данные.
- **P1-2 боль/локоть/hook closed-loop:** `arm-pain-feedback.engine.ts` (2 недели ≥4 → reduce/swap/decline; red flags/stop/live ≥7 → стоп к врачу; источники; решения consent-gated, подавление повтора в неделю), `arm-weekly-checkin.engine.ts` (поля боли/красных флагов), UI в `arm-checkin-card.tsx` и панель с источниками в `arm-plan-viewer-v2.tsx`.
- **P1-6 видео-трекер:** `arm-video-tracker.tsx` — числовой ввод/слайдер/клавиатура (стрелки, Shift, Home/End, Esc), aria и px/см без drag.
- **P0-4 EN-локализация (частично):** реактивный RU/EN в `arm-annual-timeline-v2.tsx`, `arm-competition-calendar-panel.tsx`, `arm-force-profile-card.tsx`, новых строках `arm-checkin-card.tsx`, `arm-exercise-library-v2.tsx`, `arm-workmax-editor.tsx`, `arm-program-library-v2.tsx`, `arm-ped-ui.tsx`, `arm-annotations-panel.tsx`, `arm-ui-states.tsx`; RU-дефолт дословно сохранён. Остались RU контент-данные движков (упражнения/программы/`armPedSummaryRu`/`armPedSafetyFlags`/`ARM_PED_SOURCES[].title`) и абзацы мастер-шагов/Про-панелей.
- **P0-3/P0-5/P1-4:** подтверждены существующие тесты round-trip/бэкапа/async-Worker/коуч-воркспейса.
- **P1-5:** отдельная автоматизация 26.12.2026 23:55 (фото/видео/описания ARM-упражнений + каталог как ТА/ББ); **P2:** внешние блокеры (бэкенд/RLS/аккаунт, 3D).
- **Проверки:** ARM-движок 189 файлов / 2708 тестов passed (3 чанка), ARM UI 108 файлов / 912 тестов passed (3 чанка), после фикс-раунда ревью — таргетные прогоны 430 + 194 + 88 тестов passed; Prettier clean; `npm run type-check` (tsgo) EXIT 0; `verify:apk-design`/`verify:apk-ci` OK; production Vite build EXIT 0 (`built in 1m 28s`); `node e2e/arm-auto-smoke.mjs` PASS; `node e2e/arm-auto-visual.mjs` PASS (скриншоты `%TEMP%\arm-auto-visual-MCX4pZ`); `git diff --check` OK.

## 10. Волна 27.12.2026 (ночь): P1-5 медиа/описания + весь остаток P0–P2

- **P1-5 ARM-каталог:** 167/167 упражнений — 20 точных лицензированных демо + 147 собственных
  технических анимаций-схем (640×640, 24 fps, 3.0 с, H.264; фото-пара WebP на каждое; 17.63 МБ,
  без дублирования видео); «вариантные» чужие ролики удалены; HUD с фазами/углом/стрелкой/подписью,
  честный дисклеймер. `arm-exercise-media.tsx` встроен в библиотеку ARM (карточки/шит).
- **Описания как в ББ:** `arm-exercise-guide.ts` — 167/167 RU/EN полных гидов (summary, мышцы,
  setup, 5 шагов, дыхание/темп/отдых, cues, mistakes, safety, alternatives, progression/regression,
  sources/evidence) + видео-описание (kind, description, 4 главы, whatToWatch, disclaimer); UI-блоки
  `ex-guide` и `guide-video-description`.
- **P0-4 EN полностью для каталогов:** упражнения (`arm-exercises-en.ts`, why/instruction/quality EN),
  готовые программы (64) и библиотека (47 записей) + пикер/экран/баннер `libraryMeta`; guard/календарь/
  check-in/force card/годовой таймлайн — EN-поля и рендер; RU-дефолт дословно сохранён.
- **Остаток P2 ревью:** типы `ArmBuilderInput` + превью сгонки в `ArmAutoConstructor`; canvas
  `role=slider` + aria-valuenow; приоритет WAF-окна над explicit; EN-лейблы/протоколы; тесты квот/
  лимитов/удаления/EN.
- **P2-1:** pure entity-level merge `arm-sync-merge.engine.ts` (LWW, tombstone, ISO-валидация, tie-break
  deviceId, proto-scrub, кап 1000, consent-гейт health) — 30 тестов; транспорт/аккаунт — внешний блокер.
  **P2-2/P2-3/P2-4/P2-5** — внешние/отдельные блокеры (Supabase deploy/RLS, 3D-модуль, нутрициология,
  доп. языки) зафиксированы без заглушек.
- **Проверки:** движок 191 файл / 2764 теста passed (threads, 3 чанка); UI 114 файлов / 963 теста passed
  (3 чанка); `npm run type-check` EXIT 0; `--check` медиа OK (20 licensed / 147 tech); prettier clean;
  `verify:apk-design`/`verify:apk-ci` OK; production Vite build EXIT 0; `arm-auto-smoke` PASS;
  `arm-auto-visual` PASS (`%TEMP%\arm-auto-visual-JMnQl1`). Подробно — `docs/ARM-EXERCISE-CATALOG-MEDIA-2026-12-27.md`.

## 11. Волна 27.12.2026 (вечер): P2-1/P2-4 закрыты, подсказка техники + сильные стороны, EN-хвосты

Подробно — `docs/ARM-TOP-TIER-WAVE-2026-12-27-EVENING.md`; статус в роадмапе — §10.

- **P2-1 (локальный контур):** `arm-backup-merge.engine.ts` (entity-level слияние `arm-backup` со Storage
  через `mergeArmSyncState`, 6 видов сущностей, dry-run по умолчанию, health-consent, откат) + UI в
  `ArmBackupRestoreCard`; 26 + 7 тестов (по ревью: оба ключа плана, заметки как health-вид, схлопывание
  недель, legacy-варианты, строгий ISO, неполный откат).
- **P2-4:** `arm-recovery-evidence.engine.ts` (5 тем, 11 источников PMID+DOI, без дозировок и назначений) +
  вкладка «Восстановление и питание» в `ArmKnowledgeHub`; 14 + 7 тестов.
- **Техника/сильные стороны/подсказка техники:** `strongPoints` в builder (×0.9 поддерживающий объём,
  слабая зона приоритетнее), `arm-technique-advisor.engine.ts` (hook/toproll/press по профилю, прозрачные
  баллы 0–100, `recommended: null` при нехватке данных, границы «модель проекта, не РКИ»), UI-карточка с
  «Применить» и чипами слабых/сильных зон в Обычном мастере и Pro → Данные; 20 + 10 + 5 + 4 тестов
  (по ревью: нормализация алиасов, балл текущей техники в `keep_current`, строгие числа, мёртвые точки
  из моста, снятие пересечений weak/strong, `he_arm_plan_built_at` — дата `YYYY-MM-DD`).
- **EN-хвосты:** planner v2, viewer v2 + swap sheet, knowledge hub (оболочка), check-in (noteEn, шаблоны
  тренда), annual model/timeline (`warningsEn`), все карточки `arm-v3-tools`; убраны сырые enum/ID
  (`armReadyPrograms`, `adapt`, raw id в alt, оборудование/сложность замен).
- **Гигиена:** 11 пустых `catch {}` → комментарии; `ArmHeatmap` 18 мышц; токены в `arm-hub-pick`.
- **P2-2:** честный блокер + черновик SQL/RLS/RPC в `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md` (не применено).
  **P2-3/P2-5** — внешние блокеры (3D-модель руки; доп. языки/комьюнити).
- **Проверки:** движок 196 файлов / 2837 тестов passed (4 чанка); UI 119 файлов / 996 тестов passed (4 чанка) +
  media 4; `npm run type-check` — EXIT 0, ошибок 0 по всему проекту (в середине волны чужой WIP
  `src/engines/biomechanics/clip-edit.ts` временно давал 3 чужие ошибки, в ARM-файлах — 0); prettier clean;
  `verify:apk-design`/`verify:apk-ci` OK; `git diff --check` по нашим путям OK; production Vite build EXIT 0
  на `--max-old-space-size=6144` (PWA precache 386 entries, 97.49 MiB; на 4096 — heap-OOM после роста кодовой
  базы); `arm-auto-smoke` PASS; `arm-auto-visual` PASS (78 PNG, `%TEMP%\arm-auto-visual-Iwo0ld`).

## Итоги волны 28.12.2026 (утро)

- **P2-2 локальный контур:** `arm-club-roster.engine.ts` (`he_arm_club_roster_v1`, роли — локальные метки
  состава, не access control) + карточка «Клуб и состав (локально)» в Pro → Тренер. Позже 28.12.2026
  SQL перенесён в `supabase/migrations/20261228_arm_club_server.sql`, применён в живом Supabase и
  расширен (клубы/инвайты/роли/рейтинги программ) — см. `docs/ARM-TOP-TIER-WAVE-2026-12-28-P2-5-MESHES.md`.
- **P2-3 3D-анатомия руки:** `src/data/biomechanics/arm-anatomy-map.ts`, обратно совместимые пропсы
  `BiomechanicsOpenAnatomy3D`, `BiomechanicsArmAnatomy3D` и сегмент «Справочник | 3D-анатомия» в
  `BiomechanicsArmwrestlingPanel` (lazy, один WebGL); реальные open-anatomy GLB офлайн, подсветка на
  уровне групп (отдельных мешей бицепса/брахиалиса/пронатора в ассете нет); `e2e/arm-3d-visual.mjs`.
- **EN-срез:** `ArmHeatmap` (RU/EN), `armPedHonestyLineEn`/`armPedSummaryEn`/`armPedSafetyFlags(ctx, locale)`
  + EN-режим `arm-ped-ui`, EN-баннер `libraryMeta.warnings` (количество).
- **Гигиена/ревью:** `strongPoints` ×0.9 при MRV ≤5; сырые id в `ArmDiagnosticsHub` → ярлыки; ярлыки
  источника пробы и замеров; чистка импортов; дедуп `exercise-arm-media.ts`; e2e smoke/visual покрыли
  клуб-ростер.
- **Правки по ревью:** SQL-черновик (токен только из `x-user-token`, список без `member_token`),
  EN-строки 3D-сцены/причины fallback, живой список атлетов и ошибка Storage в карточке клуба,
  EN-остатки в viewer/панели/снаряде, устойчивость e2e.
- **Проверки:** движок 198 файлов / 2878 тестов passed; UI 122 файла / 1031 тест passed + biomechanics
  (16 + 21, ранее +42 motion-sim/i18n) + media 4; `type-check` EXIT 0; prettier clean; guards OK;
  Vite build EXIT 0 (heap 6144, PWA 389 entries, 97 904.09 KiB); `arm-auto-smoke` PASS;
  `arm-auto-visual` PASS (84 PNG); `arm-3d-visual` PASS (20 PNG). Подробно —
  `docs/ARM-TOP-TIER-WAVE-2026-12-28-MORNING.md`.
