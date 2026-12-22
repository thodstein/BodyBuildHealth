# Закрытие остаточных пунктов силового планировщика ТА/стронгмена (2026-12-22)

> Третий проход цикла W1–W9: закрытие осознанно отложенных пунктов
> `PED-12`, `T-3`, `F-9`, `F-15`, `PAR-7`, CV/LLM/wearable и повторный визуальный QA.
> Не медицинская рекомендация; ПЭД-слой планировщика не дозирует (`mrvMult = 1.00`), дозы/схемы ПКТ не
> назначаются; новых медицинских чисел/PMID/DOI/URL без источника не добавлялось.

## 1. Итог по пунктам

| Пункт | Решение / результат | Где |
|---|---|---|
| **PED-12** | ✅ Закрыто: ревизия фарм-слоя по §4.7 (уровни ПКТ, «суставы/коллаген», «экстремальный рост», алиас `turinabol`, пороги/интервалы, t½); источники — проверенный список §8 PED-LAYER, новых чисел/PMID нет; 29 тест-гардов | `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`, `src/core/pharma-db/*`, `src/data/{support-dosing,aas-support-protocols,evidence-dosage-db,ped-class-matrix,drug-interactions}.ts`, `src/engines/pharma-interactions.engine.ts`, `src/data/__tests__/pharma-layer-ped12.test.ts` |
| **F-9** | ✅ Закрыто дизайн-решением: отдельный режим repeating weeks не внедряется (ROI ниже, чем у `duplicateWeekInPlan` + `applyExerciseToWeeks` + 47 циклов); зафиксирован безопасный дизайн и критерии на будущее | `docs/TA-PLANNER-F9-REPEATING-WEEKS-2026-12-22.md` |
| **PAR-7** | ✅ Закрыто решением: **101 SS-id — ядро**; расширение +20–40 не выполнялось (полный контент на каждый id и правки ~15 guard-тестов без проверяемого источника/ROI). Условие будущего расширения сохранено | §2 ниже; `docs/TA-PLANNER-TWO-PATHS-2026-12-21.md` PAR-7, `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md` §6 п.7 |
| **CV/LLM/wearable (E-2, E-3)** | ✅ Осознанно вне объёма (anti-scope): CV-видео, облачный/LLM-коучинг, соцсеть/лидерборды, глубокие wearable-API не добавляются без данных/учётных данных/отдельного продуктового решения; локальный HRV-журнал и ACWR/тренды сохранены; «AI»-ярлыков нет | §3 ниже; `docs/TA-PLANNER-BACKLOG-2026-12.md` §4 (E-2/E-3) |
| **T-3** | ✅ Частичный безопасный рефакторинг: движки `plan-edit`/`finalize` разбиты на подмодули с реэкспортами; из `Constructor`/`PlanView` вынесены неохраняемые guard-тестами блоки (хелперы, draft-инпуты, why-node, сравнение недель, внешние шаги); поведение и публичные API без изменений, тесты не менялись | §4 ниже |
| **F-15** | ✅ Каркас RU/EN: общий locale-store `he_locale_v1`, словарь `strength-sport-i18n.ts`, переключатель RU/EN в шапке, переводы ключевых строк меню/шагов/кнопок; дефолт RU байт-в-байт; тест-гард на непереведённые ключи | §5 ниже |
| **Визуальный QA** | ✅ Повторный прогон 390×844 / 1440×900 (Playwright): 0 overflow, 0 page/React errors; скриншоты и отчёт — в `%TEMP%` (в репозиторий не коммитятся) | §6 ниже |

## 2. PAR-7 — каталог упражнений: 101 SS-id зафиксировано как ядро

- **Факт:** `SS_EX_META` = `SS_TECHNIQUE` = `KNOWN_IDS` = **101** (99 базовых + `plate_pinch`/`dead_hang` после C-1);
  Exercise Lab `biomech` 92/101 и `targetMuscle` 92/101; 47 циклов и 29 сплит-паттернов; `EXERCISE_CATALOG_FULL`
  покрывает общие упражнения (BB-Auto-каталог 593 — доменное отличие, не разрыв паритета по контенту на единицу).
- **Решение:** расширение на +20–40 аксессуаров **не выполняется**. Причины: (1) критерий бэклога требует на каждый
  новый id полный набор (`SS_EX_META` + `SS_TECHNIQUE` + `WHY` + инструкции/профиль + запись в каталоге/лабораторных
  алиасах) и синхронного обновления ~15 guard-тестов счётчиков; (2) нет проверяемого внешнего источника на новые
  названия/методики/why сверх методики репозитория — выдумывать контент запрещено; (3) текущее ядро покрывает
  соревновательные движения ТА/стронга и все 47 циклов; (4) ROI ниже, чем у уже существующих `duplicateWeekInPlan`,
  `applyExerciseToWeeks`, выбора альтернатив и каталога программ.
- **Если расширение понадобится:** каждый новый id = `SS_EX_META` + `SS_TECHNIQUE` + `WHY` + инструкции (source
  `ss-meta`/`methodology`, evidence без PMID) + запись в `SS_CATALOG_SUPPLEMENT` (или существующий id полного
  каталога) + `SS_BIO_ALIAS`/`SS_TARGET_MUSCLE_ALIAS` (или честный `null` с обновлением null-сетов) + обновление
  всех счётчиков (`ss-wave14-catalog-integrity`, `ss-wave16-technique-depth`, `ss-w23-lab-alternatives`,
  `ss-w23-injection-integrity`, `ta-exercise-profile-2026-12`, `ta-exercise-instructions-2026-12`,
  `ta-content-methodology-2026-12`, UI `ta-technique-search-ui-2026-12`, `ss-w23-path-b-ui` и текст «101 id» в
  `StrengthSportConstructor.tsx`). Без полного набора id не добавлять.

## 3. CV / облачный коучинг / LLM / wearable (E-2, E-3) — anti-scope

- **Не реализуем:** CV-видеоанализ техники, облачный коучинг, LLM-коуч, соцсеть/лидерборды, платные подписки и
  маркетинговые ярлыки «AI»/«валидировано», глубокие интеграции Oura/WHOOP/Garmin.
- **Почему:** нет проверяемых данных/API/учётных данных в среде; методология CV/LLM-коучинга не валидирована для
  силовых видов и не может быть добавлена без выдуманных чисел/порогов; офлайн/APK-архитектура и приватность
  требуют отдельного продукт-решения и DoD; существующие честные механизмы (локальный `he_hrv_log`, ACWR/тренды,
  readiness advisory с пометкой «эвристика/не диагноз», `POSE_STATUS_NOTE`) покрывают текущую потребность.
- **Что сохранено:** никаких обещаний «AI»/«валидировано», честные «нет данных», офлайн-работа планировщика,
  отсутствие скрытых сетевых зависимостей в UI-потоке (T-5).
- **Триггер пересмотра:** отдельный продуктовый запрос + источник/API/бюджет + критерии приватности и качества;
  до этого — anti-scope (E-2/E-3 в бэклоге).

## 4. T-3 — рефакторинг крупных файлов (частичный, безопасный)

- **Движки (без изменения публичного API, тесты не менялись):**
  - `strength-sport-plan-edit.engine.ts` 1509 → 142 строки (тонкий barrel) + `strength-sport-plan-edit-shared.ts`
    (197), `-catalog.ts` (511), `-exercise.ts` (159), `-duplicate.ts` (360), `-order.ts` (219).
  - `strength-sport-finalize.engine.ts` 1558 → 1180 строк + `strength-sport-classification.engine.ts` (73:
    Sinclair/Robi/IWF), `strength-sport-report.engine.ts` (112: `buildStrengthSportReport`),
    `strength-sport-finalize-measure.ts` (159: измерение недели/дистанции/захваты),
    `strength-sport-finalize-week.ts` (65: осевая нагрузка). `finalizeStrengthSportPlan` остался в исходном файле;
    чистые хелперы вынесены без изменения порядка мутаций/вывода.
- **UI (без изменения поведения, guard-тесты не менялись):**
  - `StrengthSportConstructor.tsx` 9061 → 8390 строк (после F-15/чистки импортов; файловых строк): `strength-sport-constructor-helpers.ts`,
    `StrengthSportOutsideStep.tsx`, `StrengthSportToolsStep.tsx`, `StrengthSportGymProfilesBlock.tsx`,
    `strength-sport-gym-profiles-handlers.ts`; публичные реэкспорты (`WM_LABEL_RU`, `seasonExtendTarget`,
    `applyMedleyPreviewLabel`, `recomputeMedleyComment`) сохранены.
  - `StrengthSportPlanView.tsx` 6494 → 5484 строки (после F-15/чистки импортов; файловых строк): `strength-sport-planview-helpers.ts`, `PlanDraftInputs.tsx`,
    `SsWhyNodeView.tsx`, `PlanWeeksCompareCard.tsx`, `PlanWlMeetCard.tsx`; `isSSWarnMsg` и guard-якоря сохранены.
- **Что осознанно не выносилось:** блоки, чьи строки/маркеры закреплены source-guard'ами (`ss-wiring`,
  `ss-apk-controls`, `ss-a11y-dialogs`, `ta-export-actions-unified`, `ss-wave13`, `ss-constructor-save-honesty`,
  `ss-wave-tire-season`, `ta-p0-ui`, `ta-work-modes-ui`, `ta-wave3-ui`, `ss-w23-path-b-ui`, `ss-annual-overlay-consumers`,
  `strongman-audit-2026-10-ui`, `scripts/check-apk-markers.mjs`) — `build`, недели/сеты, экспорт, сезон, годовой
  блок, `applyPlanSnapshot`, критический safety-гейт. Это честный остаток: дальнейший шаг — координированное
  обновление guard'ов отдельной волной.
- **Критерий:** поведение байт-в-байт, импорт-циклы отсутствуют, публичные API сохранены, тесты не менялись;
  таргетные прогоны T-3: 23 файла/400 тестов (движки) + 24 файла/284 теста (UI guard/render) + 2/18 (gym/medley)
  + 18/221 после F-15 — passed; `type-check` exit 0.

## 5. F-15 — каркас RU/EN

- `src/ui/screens/strength-sport/strength-sport-i18n.ts`: `SS_EN_DICT` (RU-ключ → EN), `SS_I18N_KEY_STRINGS`
  (обязательные ключи меню/кнопок), `ssT(locale, ru)` (EN из словаря, неизвестное → честный RU-fallback),
  `useSsT()` (хук на общем locale-store `data/interactions-labels`, ключ `he_locale_v1`, дефолт RU).
- `StrengthSportLocaleToggle.tsx`: переключатель RU/EN (kit-кнопки `type="button"`, `aria-pressed`, `aria-label`,
  ≥44px, `data-ss="ss-locale-toggle"`), смонтирован в шапке мастера и плана.
- Переведены ключевые строки меню/шагов/кнопок Constructor и PlanView: заголовки режимов, шаги 1–8 и
  Старт/Сборка/План, режимы работы и их описания, «Мои планы», «Начать заново», «Назад/Далее», «Собрать план»,
  «Сводка плана», «Сравнение недель», «Экспорт и шаринг», кнопки истории/раскрытия («Отменить правку»,
  «Повторить», «Показать все», «Свернуть»). Глубокие легаси-блоки (внутренние тексты недель/карточек) остаются
  RU-only — честный остаток, не выдаётся за полный EN. Дефолт RU не меняет существующий текст.
- Тест-гард `ss-i18n-2026-12-22.test.tsx` (5 тестов, passed): все `SS_I18N_KEY_STRINGS` имеют непустой
  EN-перевод, отличный от RU; `ssT('ru', s) === s`; `useLocale`/`setLocale` реактивны; переключатель меняет
  ключевые строки Constructor (EN: `Olympic Weightlifting — PRO`, `My plans`, `Start over`, `Quick`/`Normal`;
  RU возвращает исходный текст). Глубокие легаси-блоки — осознанно RU-only (зафиксировано как остаток, не
  выдаётся за полный EN).

## 6. Визуальный QA 390×844 / 1440×900

- Повторный Playwright-прогон после правок (22.12.2026): сценарий «мастер → Сплит → Сборка плана → План →
  Пояснения/Экспорт → переключатель EN → RU» на 390×844 и 1440×900; **6 скриншотов** + `report.json` в
  `%TEMP%\opencode\ta-visual-2026-12-22\` (в репозиторий не коммитятся).
- Результат: `ok: true`, overflow **0** во всех 6 проверках состояний (`docScrollWidth == viewport`, `offenders: []`),
  `pageErrors: 0`, `fatalConsole: 0`; переключатель EN меняет заголовок PRO (`hasEnglishTitle: true`).
- Скриншоты: `01-split-390`, `02-plan-390`, `03-plan-explain-390`, `04-plan-exports-390`, `05-plan-1440`,
  `06-split-1440`.
