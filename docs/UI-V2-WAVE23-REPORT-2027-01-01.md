# UI v2 · Волна 23 — «Студия здоровья»: HS-2 + HS-3 (8 разделов, 20 всего)

Дата: 2027-01-01. Ветка `main`. Закрыты HS-волна 2 (§6 MASTER-PLAN: P6, L4, L8, L9, B2, B4, B6, B8, S1–S4,
S6, Pr3, Pr5, Pr6, D1–D3, V1–V3, W1, W3, X1 + разделы `dynamics`/`visit`/`devices`) и основные пункты HS-волны 3
(D4, W2, X3). B5 (ссылка на JT) и X4 (AI-ассистент) вне волны — после JT.

## 1. Реестр и оболочка

- `src/ui/screens/TrainingScreen_parts/training-studios.ts`:
  - `HealthSectionId` расширен: `dynamics` · `visit` · `devices`;
  - `HEALTH_SECTIONS` 5 → 8 (метки: «Динамика», «Визит и документы», «Устройства»; иконки `chart`/`notebook`/`cpu`,
    описания, ключевые слова поиска, виды спорта, `badgeKeys`);
  - алиасы: `summary` → `pulse`; `supplements` → `supps`; `health_dynamics`, `health_timeline`, `health_history`,
    `health_episodes`, `health_report` → `dynamics`; `health_visit`, `health_visits`, `health_documents`,
    `health_visit_prep`, `visits` → `visit`; `health_devices`, `health_device_center`, `health_wearables`,
    `health_sync`, `health_correlations`, `wearables` → `devices`;
  - `STUDIO_SECTION_COUNT` = **20** (5+2+1+4+8), `studioZoneSummary()` → «7 студий · 20 калькуляторов».
- `TrainingStudioHub.tsx`: ленивые импорты `StudioHealthDynamicsSection` / `StudioHealthVisitSection` /
  `StudioHealthDevicesSection`, `case` для `dynamics`/`visit`/`devices` с передачей `onOpenSection`.
- `TrainingIntelligenceDashboard.tsx`: `SECTION_ALIAS` дополнен `dynamics: 'health_dynamics'`, `visit: 'health_visit'`,
  `devices: 'health_devices'` (открытие раздела из избранного/поиска/недавних).
- Тесты счётчиков обновлены осознанно: `training-studios.test.ts` (58), `training-studio-dashboard.test.tsx` (9),
  `studio-modules.test.tsx` (26; 20 переключателей разделов), `health-studio.test.tsx` (7; 8 вкладок оглавления +
  алиасы новых разделов).

## 2. Новые разделы

### 2.1 «Динамика» — D1–D4

- `src/engines/studios/health-timeline.engine.ts` (D1–D3): единый таймлайн событий (анализы вне нормы, дни боли/симптомов,
  вес, аннотации курса/БАД/инъекций, профилактика) с фильтрами 7/30/90/всё и видом события; сравнение периодов
  (`compareHealthPeriods`: A vs B, дельта/%, направление «лучше/хуже/без оценки/нет данных»); отчёт за 30/90 дней
  (`buildHealthPeriodReport` + автономный HTML для печати + CSV + текст). Источники — реальные ключи
  (`he_health_diary`, `he_weight_log`, `he_sleep_diary`, `he_support_diary`, `he_wearable_history_v1`,
  `he_injection_diary`, `labs_log`/`course_log` через `useDataLink`).
- `src/engines/studios/health-episodes.ts` (D4): группировка дней боли/симптомов в эпизоды (разрыв > 7 дней — новый
  эпизод; статусы active/recent/resolved; топ-зоны по средней боли с подписями карты тела; связанные аннотации).
- `StudioHealthDynamicsSection.tsx` + `StudioHealthDynamics.css`: `StageTitle` + 4 подвкладки `SegTextTabs`
  (D1 · Таймлайн / D2 · Сравнение / D3 · Отчёт / D4 · Эпизоды), кнопки «Печать / PDF» (`printHtmlApk`) и CSV
  (`saveCsvApk`), переходы `onOpenSection('labs' | 'body' | 'prevention')`, обновление по `storage`.
- Тесты: `health-timeline.test.ts` (17), `health-episodes.test.ts` (8), `health-dynamics.test.tsx` (8).

### 2.2 «Визит и документы» — V1–V3

- `src/engines/studios/health-visit-report.ts` (V1): `buildVisitReport` — одностраничник для приёма (контекст пациента,
  жалобы/зоны боли за 30 дней, препараты/БАД, анализы вне нормы с датами, просроченная профилактика, сводка
  риск-скоров без собственных порогов, вопросы врачу) + `renderVisitReportHtml` (автономный HTML, светлая/тёмная
  печать) + `visitReportToText`.
- `src/engines/studios/visit-questions.ts` (V2): детерминированные вопросы по правилам (отклонения анализов,
  просроченная профилактика, высокие скоры, жалобы, препараты/БАД); пользовательские вопросы и статусы
  «открыт/спросил/ответил» в `he_health_visit_questions_v1`.
- `src/engines/studios/health-documents.ts` (V3): реестр документов `he_health_documents_v1` (метаданные PDF/фото:
  вид, дата, клиника, заметки, имя/размер файла, статус `manual|ocr_ai|confirmed`, привязанные коды), CRUD,
  привязка кодов, передача OCR-строк в существующую очередь импорта `lab-import-queue` (`enqueueDocumentLabs`);
  OCR только через существующий `processUploadedFile(..., { purpose: 'labs' })`, без фейковых распознанных значений.
- `StudioHealthVisitSection.tsx` + `StudioHealthVisit.css`: 3 Worksheet (V1/V2/V3), печать/копирование со статусом,
  фильтры документов, `onOpenSection('labs' | 'prevention' | 'body')`.
- Тесты: `health-visit-report.test.ts` (5), `visit-questions.test.ts` (13), `health-documents.test.ts` (12),
  `health-visit.test.tsx` (7).

### 2.3 «Устройства» — W1–W3

- `src/engines/studios/health-devices.engine.ts` (W1): снимок устройств (доступность Health Connect / Apple Health,
  платформа, источник, последний синк), карточки метрик (сон, HRV, пульс покоя, шаги, АД, вес; нет данных → `nodata`,
  не 0), серии по дням для спарклайнов, `summarizeCardioImport`.
- `src/engines/studios/health-baselines.engine.ts` (W3): личная база HRV (`computePersonalHrvBaseline`) и сон-база
  (`computeSleepFacts`/`avgSleepEfficiency`/`cumulativeSleepDebt`/`computeSleepRegularity`): среднее/долг/эффективность/
  регулярность, статус «данные есть / отклонение / нет данных» (отклонения — не диагноз; цель сна — из настроек, иначе
  8 ч как явный «ориентир»).
- `src/engines/studios/health-correlations.engine.ts` + `StudioHealthCorrelationsCard.tsx/.css` (W2): r Пирсона, n,
  лаги 0–3 дня, порог `MIN_N = 6`, окна 14/30/90, дисклеймер «Корреляция ≠ причина»; 8 пар по реальным данным
  (`sleep↔hrv`, `sleep↔rhr`, `sleep↔pain`, `hrv↔pain`, `steps↔pain`, `load↔pain`, `weight↔kcal`, `weight↔steps`);
  карточка с таблицей и SVG-scatter, выбор пары кликом/клавиатурой. Карточка вмонтирована в раздел «Устройства»
  (Worksheet «Связи метрик»).
- `StudioHealthDevicesSection.tsx` + `StudioHealthDevices.css`: синхронизация (`syncNativeHealthTelemetry`) с
  состояниями загрузки/ошибки, плитки метрик со спарклайнами, сон/HRV-база, импорт файлов
  (`detectCardioFormat` + `parseCardioImport`/`parseCardioZipAsync`/`parseCardioFitAsync` → итог, сохранение тем же
  путём, что импорт кардио в профиле), обновление по `he-wearable-updated`/`storage`.
- Тесты: `health-devices.test.ts` (17), `health-baselines.test.ts` (19), `health-correlations.test.ts` (26),
  `health-devices.test.tsx` (7), `health-correlations-card.test.tsx` (6).

## 3. Расширения существующих разделов

| Раздел | Пункт | Файлы (новые) | Что добавлено | Тесты |
|---|---|---|---|---|
| Пульт | P6 дайджест недели | `health-digest.engine.ts`, `StudioHealthPulseExtras.tsx/.css` | Сводка 7 дней: индекс и дельта, лента изменений, боль/симптомы vs прошлая неделя, новые анализы, просрочки; «главное» и «что дальше»; снимки недель `he_health_digest_v1` | `health-digest.test.ts` (13) |
| Пульт | X3 стрики/бейджи | `health-streaks.ts` | Серии дневника/замеров (сегодня/вчера не обрывают), «лучшая серия», бейджи 3/7/30 дн., замеры 3/7, свежие анализы 90 дн. с прогрессом | `health-streaks.test.ts` (13) |
| Анализы | L4 до/после | `labs-compare.engine.ts`, `StudioHealthLabsExtras.css` | Сравнение периодов A→B по маркерам: было/стало, Δ и Δ%, флаги по норме через `interpretLabs`/`getLabNorm` (без своих порогов), сводка улучшилось/ухудшилось/новые | `labs-compare.test.ts` (7) |
| Анализы | L8 «Спроси почему» | `health-explain.engine.ts`, `HealthExplainSheet.tsx` | Правила-объяснения без LLM: находки по отклонениям и скорам, возможные причины из `BloodStackMacro`, связанные маркеры, безопасные шаги, источники (`LabsPanels: *`, `ClinicalRiskScores: *`, …), дисклеймер; шит на `InlineSheet` | `health-explain.test.ts` (11) |
| Анализы | L9 отчёт | `labs-report.engine.ts` | Отчёт по всем анализам: панели/маркеры/флаги, автономный HTML (печать/PDF), CSV, текст | `labs-report.test.ts` (7) |
| Тело и боль | B2 3D-боль | `StudioHealthPain3D.tsx`, `StudioHealthBodyExtras.tsx/.css` | Ленивый wrapper над существующим `PainZone3D` (`hulk.glb`) по кнопке «Показать 3D»; агрегация 95 зон → 7 базовых зон (13 сторон); пояснение «подробные 95 зон — на 2D-карте»; jsdom/WebGL-фолбэк | `health-body-extras.test.tsx` (15) |
| Тело и боль | B4 связь с тренировками | `pain-correlation.engine.ts` | Боль в дни тренировок vs отдыха vs следующий день, топ-зоны, триггеры, упражнения; правило средних задокументировано; дисклеймер «наблюдение, не доказанная причина» | `pain-correlation.test.ts` (17) |
| Тело и боль | B6 карта врачу | `BodyMapPrintSheet.tsx` | Печатная карта: топ зон за 30 дн., эпизоды, нейро-блок, автономный HTML с экранированием и печатной темой; `printHtmlApk` | (в UI-тесте) |
| Тело и боль | B8 нейро/психика | `health-neuro.engine.ts` | Сводка `neuro`-дневника: дни, средний/макс балл, тренд 7 vs 7, топ-симптомы (подписи из `NEURO_SYMPTOMS`), осторожный дисклеймер | `health-neuro.test.ts` (18) |
| БАД и препараты | S1 подбор | `StudioHealthSuppsFinder.tsx`, `StudioHealthSuppsExtras.css` | Форма `findSupplements` (цель, состояния, статус ААС, бюджет, опыт), `buildStack`+`explainStack`, `optimizeStack` по рискам профиля; «Добавить в стек»; без дозирования ААС | `health-supps-extras.test.tsx` (12) |
| БАД и препараты | S2 мой стек | `supp-stack-view.ts` | Стек `he_health_stack_v1` (+ лог приёма `he_health_stack_log_v1`): слоты утро/день/вечер/ночь/натощак, отметки «принял сегодня», приверженность 7 дн., запас (`ending ≤ 7`, `overdue ≤ 0`), стоимость/мес | (в UI-тесте) |
| БАД и препараты | S3 конфликты/синергии | `supp-interactions.engine.ts` | Матрица «мой стек × стек», пары из существующих `ALL_INTERACTIONS`/каталога, приоритет conflict > caution > synergy, пары без данных → `unknown` («нет данных о взаимодействии»), стеки эффектов по системам | `supp-interactions.test.ts` (11) |
| БАД и препараты | S4 покрытие дефицитов | `SuppCoverageMatrix.tsx` | Матрица «дефицит → что закрывает в стеке» по анализам (`computeTierAdjustments` + `readFlatLabs`) и дневнику питания (`micronutrient-report`), только пространство `supplement` | (в UI-тесте) |
| БАД и препараты | S6 точечно по анализам | — (в `StudioHealthSuppsSection.tsx`) | `computeTierAdjustments(labs, sex)`: питание/добавки/титрации/алерты/stopCourse — дословно safe wording движка + пометка «ориентир, не назначение» | (в UI-тесте) |
| Профилактика | Pr3 скрининг | `prevention-screening.ts`, `StudioHealthPreventionExtras.tsx/.css` | Реестр правил с обязательным проверенным источником (`validateScreeningRules`); в репозитории РФ-источников нет → `SCREENING_RULES = []`, статус `no_source` с честным «нет данных, рекомендации не формируются» | `prevention-screening.test.ts` (8) |
| Профилактика | Pr5/X1 напоминания | `health-reminders.ts` | Пункты профилактики (просрочено/сейчас) и пересдача панели (за 3 дня и в срок), план уведомлений с тихими часами через `core/notifications.ts`, статус разрешения, вкл/выкл, `he_health_reminders_v1` + `he_health_reminder_ids_v1` (id 790000–794999) | `health-reminders.test.ts` (19) |
| Профилактика | Pr6 what-if | `health-risk-whatif.ts` | Слайдеры ЛПНП %, САД, HbA1c, вес, «бросить курить» → PREVENT/SCORE2 до/после (Δ п.п.) только через `computePrevent`/`computeScore2`; нет базы → список недостающих данных; дисклеймер «модель, не прогноз» | `health-risk-whatif.test.ts` (17) |

Итог новых UI-тестов расширений: `health-pulse-extras.test.tsx` (8), `health-labs-extras.test.tsx` (8),
`health-body-extras.test.tsx` (15), `health-supps-extras.test.tsx` (12), `health-prevention-extras.test.tsx` (9).

## 4. Безопасность и честность данных

- Никаких выдуманных норм, доз, порогов, диагнозов или рекомендаций скрининга: только существующие движки/справочники
  и реальные локальные данные; нет данных → «—»/«нет данных» (не 0 и не «норма»).
- Pr3: реестр скрининга пуст, пока нет проверенных РФ-источников; правила без `source` отбрасываются валидатором.
- W2: обязательный дисклеймер «Корреляция ≠ причина», порог `n ≥ 6`, «недостаточно данных» не скрывается.
- B4: «наблюдение, а не доказанная причина»; B8: «наблюдение, не диагноз»; Pr6: «модель, не прогноз»;
  V1/L8/L9: «не диагноз и не назначение» + источники из модулей проекта.
- В БАД-разделе нет дозирования ААС; S4 считает закрытием дефицита только позиции пространства `supplement`.

## 5. Guard, тесты, проверки

- Новый страж `__tests__/health-studio-v2-guard.test.ts` (**48 тестов**): реестр 8/20 и поиск по ключевым словам;
  все 41 новый файл существуют; новые движки без `console.*`/`debugger`/`TODO`/`any`; новые CSS — без
  `gradient(`/`backdrop-filter`/`!important`/сырых hex и `rgb(...)`-литералов, каждый селектор под `.health-*`/`.supp-cov`,
  есть `prefers-reduced-motion`; новые TSX — без эмодзи и сырых h2–h4 в JSX (шаблонный печатный HTML исключён),
  инлайн-стиль только CSS-переменная (`--hs-pct`); интеграция (lazy-импорты хаба, `case`, CSS-импорты, default-экспорты,
  карточка корреляций в «Устройствах», ленивый `PainZone3D`).
- `npx tsgo --noEmit -p tsconfig.json` → **exit 0** (исправлено 2 ошибки типов: `HEALTH_RETEST_LEAD_DAYS: number`
  и `SECTION_ALIAS` дашборда +3).
- `npm run verify:apk-design` → `[check-apk-markers] OK: all APK design markers in place.`
- Vitest (целевые наборы):
  - движки — **21 файл / 308 тестов** (20 новых файлов = 270 тестов + существующий `health-engine` 38);
  - UI и реестр — **18 файлов / 210 тестов** (9 новых UI-файлов = 80 + обновлённые/существующие 130);
  - guard v2 — **1 файл / 48 тестов**;
  - итого **40 файлов / 566 тестов**, все passed; финальный повторный прогон затронутых файлов — 9 файлов / 198.
- Prettier: все новые файлы (движки, тесты, TSX, CSS, guard, отчёт) и все изменённые существующие файлы — clean.

## 6. Визуальный QA (`.tmp/qa/qa-health-studio.mjs`, 8 разделов)

- Скрипт QA расширен на 8 разделов; вкладка выбирается точно по id (`#tstudio-tab-health-<id>` /
  `#tstudio-tab-m-health-<id>`), потому что `hasText('Динамика')` ловил слово «динамика» в описании «Тело и боль».
- **web: 32 скриншота** (390×844 и 1440×900 × dark/light) — **contrast 0, issues 0, pageErrors 0**;
- **native light 390: 8 скриншотов** — **contrast 0, issues 0, pageErrors 0**;
- контентная проверка `.tmp/qa/verify-hs23-content.mjs`: в 8 разделах присутствуют все новые блоки
  (P6/X3, L4/L8/L9, B2/B4/B6/B8, S1–S4/S6, Pr3/Pr5/Pr6, D1–D4, V1–V3, W1–W3 + корреляции) — **TOTAL_MISSING 0,
  PAGE_ERRORS 0** (D2/D3/D4 проверены переключением подвкладок).

## 7. Остатки и риски (честно)

- **B5** (триггерные точки — ссылка/слой на раздел `trigger_points` студии «Суставы») — студия JT ещё не построена
  (волны 24+); **X4** (AI-ассистент, BYOK/локально) — вне волны 23.
- **B2**: 3D использует существующие 13 якорей/7 базовых зон `PainZone3D`; расширение до 40–60 якорей требует замера
  геометрии `hulk.glb` (отдельная ассет-задача), подробные 95 зон остаются на 2D-карте.
- **Pr3**: проверенных РФ-источников скрининга в репозитории нет → раздел честно показывает «нет данных»;
  реестр готов принимать правила только с источником.
- **Pr5/X1**: id health-уведомлений 790000–794999 не входят в `cancelAllUserNotifications` (общий модуль не менялся);
  снятие — через `syncHealthReminders`/`cancelHealthReminders` из UI; в web/без разрешения `scheduled: 0` с честным
  статусом.
- **W2**: история носимого в приложении ограничена 30 днями (`saveWearableDaily` режет `slice(-30)`) — окно 90 дней
  честно показывает фактическое `n`.
- **V3**: `File` живёт только в памяти сессии — после перезагрузки кнопка OCR для старого документа disabled
  с подсказкой (подтвердить вручную можно); OCR идёт через существующий `processUploadedFile(..., { purpose: 'labs' })`.
- **S2**: для «Моего стека» заведены новые ключи `he_health_stack_v1` / `he_health_stack_log_v1` (доза, слоты,
  запас, стоимость); существующий `he_support_diary` не дублируется и не ломается.
- **EN**: новые разделы и блоки — RU (как и остальные разделы «Здоровья»; у новых разделов есть `labelEn` в реестре);
  полная RU/EN-полировка студии — в финальной волне.

## 8. Состав коммита

- 41 новый прод-файл (20 движков/движковых модулей + 12 TSX + 9 CSS), 30 новых тест-файлов, 12 изменённых файлов
  (реестр, хаб, дашборд, 5 секций, 4 теста счётчиков), 3 документа (`UI-V2-WAVE23-REPORT-2027-01-01.md`,
  `MASTER-PLAN-2026-12-30.md`, `DESIGN-V2.md`). Итого 86 файлов.
