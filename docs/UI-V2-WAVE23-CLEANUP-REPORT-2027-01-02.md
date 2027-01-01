# UI v2 · Волна 23 — доработка: закрытие остатков и рисков (R1–R8)

Дата: 2027-01-02. Ветка `main`. Закрыты все пункты раздела «Остатки и риски» отчёта волны 23
(`UI-V2-WAVE23-REPORT-2027-01-01.md` §7), кроме общепроектной полной i18n-волны.

## R1 (B5) — триггерные точки: ссылка на студию «Суставы» без дублирования

- `StudioHealthBodySection.tsx`: новый проп `onOpenStudio?: (tab: string) => void`; Worksheet «Триггерные точки» —
  «Триггерные точки не дублируются в „Здоровье“: это отдельный раздел студии „Суставы“ (JT, §7 MASTER-PLAN)» +
  кнопка «Открыть студию „Суставы“» → `onOpenStudio('joints_studio')`. Без колбэка — честная подсказка без кнопки.
- `TrainingStudioHub.tsx`: `case 'body'` передаёт `onOpenStudio={(tab) => openExternal(tab)}`.
- `StudioHealthBodyExtras.css`: `.health-body-trigger-link` (scoped, 44px кнопка).
- `data-body-trigger-link="1"`; раздел `trigger_points` в реестре «Суставов» появится в волне 24+ (JT §7) — ссылка
  ведёт в студию, не в заглушку.
- Тесты: `health-body-extras.test.tsx` (+2: без колбэка/с колбэком), `health-studio-v2-guard.test.ts` (+1 в
  интеграционный блок).

## R2 (X4) — ассистент по вашим данным (локально) + AI-коуч (BYOK, опционально)

- `src/engines/studios/health-assistant.engine.ts`: снапшот `collectHealthAssistantData(input?)`, сводка
  `buildHealthAssistantSummary`, детерминированный отчёт `buildHealthAssistantReportFromData` / `buildHealthAssistantReport`
  (≤ 5500 символов, только реальные данные), локальные ответы `answerHealthQuestion(question, input?, now?)` — 9 интентов
  (`labs`, `actions`, `prevention`, `pain`, `devices`, `supps`, `score`, `dynamics`, `visit`) + `unknown` с фолбэком,
  `sources` (модули-источники), дисклеймер `HEALTH_ASSISTANT_DISCLAIMER`, 8 чипов `HEALTH_ASSISTANT_QUESTIONS`.
  Сеть не используется; нет данных → «данных пока нет».
- `StudioHealthAssistantWorksheet.tsx` + `StudioHealthAssistant.css`: Worksheet «Ассистент по вашим данным» в «Пульте»
  (после «Стриков и бейджей»): чипы и поле вопроса → локальный ответ (`role="status"`, `<output>`), кнопка «Спросить
  AI-коуча (BYOK)» открывает существующий `AiCoachSheet` с отчётом по здоровью (ключ/сеть — только по явному нажатию).
- Тесты: `health-assistant.test.ts` (19), `health-assistant.test.tsx` (6). В живом приложении:
  `verify-hs23-content` — «Ассистент по вашим данным» в «Пульте».

## R3 (B2) — 3D-боль: 93 детальных якоря на все зоны 95-зонной карты

- `src/engines/studios/pain-zone-3d-anchors.ts` — новый чистый модуль (без three.js): `DETAILED_ZONE_ANCHORS` —
  **93 якоря, по одному на каждую зону `BODY_ZONE_LIST`** (голова/лицо/челюсть/шея, ключицы/грудь/грудина/подмышки,
  живот/пупок/бока/пах/ТБС, спина/рёбра/паравертебральные/крестец/ягодицы, плечи/бицепсы/трицепсы/локти/предплечья/
  запястья/кисти/пальцы, бёдра/задние бёдра/подколенные/голени/икры/ахиллы/голеностопы/пятки/стопы/подошвы/пальцы ног)
  с координатами, измеренными по геометрии `hulk.glb` (фронт = +x, спина = −x, левая сторона = −z, правая = +z;
  стопы y ≈ −1, голова y ≈ +1), радиусами и `base`-фолбэком на легаси-ключи `PAIN_ZONES`.
- `PainZone3D.tsx`: `ZoneAnchor` + `base?`/`detail?`; пропсы `anchors?: ZoneAnchor[]` и `showChips?: boolean`
  (по умолчанию — прежние 13 якорей и чипы); `anchorBaseKey`, `anchorZoneValue` (приоритет детального ключа,
  затем легаси-базового), `anchorLabel` (подписи из 95-зонной карты), `chipZonesForAnchors`; реэкспорт
  `DETAILED_ZONE_ANCHORS`; репейнт/рейкаст/подсказка/чипы работают с любым набором якорей; стартовый ракурс камеры
  развёрнут лицом к зрителю (фронт +x), подписи hover — из карты тела.
- `StudioHealthPain3D.tsx`: передаёт `anchors={DETAILED_ZONE_ANCHORS}`, `showChips={false}` и 95-зонные значения
  `normalizeZonesToDetail(zones)` (легаси-9 раскладываются по сторонам без потерь); `aggregateZonesForPain3D` /
  `PAIN3D_ZONE_GROUPS` сохранены для совместимости и тестов.
- Покрытие поверхности меша геодезическим назначением: **84%** вершин (было ~59% на 13 якорях), пустых/слабых зон
  нет (минимум 9 вершин на зону). Проверено отладочным рендером `hulk.glb` (все зоны + подписи) и реальным UI:
  текстурированная модель + мягкая подсветка зон с болью (без отладочных сфер/цветов).
- Тесты: `PainZone3D.test.ts` (16: прежние 12 + 4 новых — 93 якоря = 93 зоны каталога, координаты/радиусы/base,
  `assignVertexZones`, `anchorZoneValue`/`anchorLabel`/`chipZonesForAnchors`), `health-body-extras.test.tsx`
  (B2-блок: 93 якоря, `showChips=false`, 95-зонные значения без агрегации), guard (+1: якоря без three.js).
- В живом приложении: `preview-3d` — 3D открывается в «Теле и боли», canvas 544×418, ошибок 0; на скриншоте
  текстурированная модель с подсветкой груди/колена/поясницы.

## R4 (Pr3) — скрининг «натурала» по официальному РФ-источнику

- Источник: «Приказ Минздрава России от 27.04.2021 № 404н (ред. от 15.06.2026) „Об утверждении Порядка проведения
  профилактического медицинского осмотра и диспансеризации определенных групп взрослого населения“», Приложение № 1
  (перечни исследований 1-го этапа по возрастам для мужчин и женщин 18–64 и 65+). Текст сверен 01.01.2027 по
  `https://sudact.ru/law/prikaz-minzdrava-rossii-ot-27042021-n-404n/` (таблицы распарсены по возрастам).
- `prevention-screening.ts`: 15 правил (`bmi`, `bp`, `cholesterol`, `glucose`, `fluorography`, `ecg`, `iop`, `cbc`,
  `hepatitis_c`, `fit` (муж. 40–64 чётные / жен. 40–62 чётные / 65–75 ежегодно), `psa` (45, 50, 55, 60, 64),
  `mammography` (жен. 40–64 чётные + 66–74 чётные), `cervix_cytology` (18–63 каждые 3 года), `gynecologist` (жен.
  18–99), `egd` (45)) с точными возрастами; `validateScreeningRules` (обязательный непустой `source`), `agesBySex`,
  `buildNaturalScreening({ age, sex })` → `ready` (matched + upcoming) / `need_profile` / `no_source`;
  константы `SCREENING_SOURCE_DOC`, `SCREENING_SOURCE_URL`, `SCREENING_SOURCE_CHECKED`, `SCREENING_DISCLAIMER`;
  хелперы `describeScreeningNextAge`, `screeningSexLabel`.
- `StudioHealthPreventionExtras.tsx` (`NaturalScreeningWorksheet`): возраст из профиля (`birthDate`/`birthYear`/`age`),
  пол из `personal.sex|gender`; «Возраст: N · пол · исследований сейчас: K», список `matched` (StatusTag «сейчас»),
  «Далее по возрасту» (топ-5 возрастов), источник + дисклеймер «не назначение»; без профиля — `need_profile`.
- Тесты: `prevention-screening.test.ts` (37), `health-prevention-extras.test.tsx` (14).

## R5 (Pr5/X1) — health-напоминания в общем сбросе уведомлений

- `src/core/notifications.ts`: канал «Здоровья» `HEALTH_REMINDER_IDS_KEY = 'he_health_reminder_ids_v1'`, диапазон
  790000–794999 (совпадает с `health-reminders.ts`); `TrackedReminderOverrides.health`; id канала входят в
  `cancelUserNotificationAlarms` (cancel-only) и `cancelAllUserNotifications`; после успешной отмены ключ чистится
  (`clearTrackedStorageKey(HEALTH_REMINDER_IDS_KEY)`), при сбое моста — остаётся.
- Тесты: `notifications-reset-cancel.test.ts` +3 (всего 8): id из storage и overrides, границы диапазона (795000/789999
  отбрасываются), preserveState не удаляет ключ, сбой моста сохраняет ключ; сверка констант с движком.

## R6 (W2) — история носимого устройства 30 → 180 дней

- `src/core/health-telemetry-bridge.ts`: `WEARABLE_HISTORY_MAX_DAYS = 180`, `saveWearableDaily` режет историю по нему
  (было `slice(-30)`); комментарии обновлены. 90-дневное окно корреляций и HRV-baseline наполняются реальными данными.
- Тесты: `health-telemetry-history.test.ts` (3): кап 180 дней, 100-дневный импорт не урезается и
  `computeHealthCorrelations({ windowDays: 90 })` видит n > 30, обновление записи за ту же дату без дублей.

## R7 (V3) — файлы документов сохраняются локально (OCR после перезагрузки)

- `src/engines/studios/health-document-files.ts` — новый модуль: IndexedDB `he_health_documents_files_db` (store
  `files`, ключ — id документа, запись `{ id, name, type, size, blob, savedAt }`), лимит 25 МБ, в VITEST — in-memory
  Map, при недоступном IndexedDB — безопасный фолбэк на память сессии; все операции async и не бросают;
  `saveDocumentFile`, `loadDocumentFile`, `hasDocumentFile`, `listDocumentFileIds`, `removeDocumentFile`,
  `clearDocumentFiles`, `_resetHealthDocumentFilesForTests`.
- `StudioHealthVisitSection.tsx` (`VisitDocumentsWorksheet`): на монтировании подтягивает сохранённые id, при
  добавлении документа сохраняет файл и пишет честный статус (сохранён локально / не удалось — доступен в сессии),
  «Разобрать (OCR)» берёт файл из сессии или из IndexedDB (работает после перезагрузки), при отсутствии файла —
  честное сообщение без смены статуса; удаление документа удаляет и файл; Note переписан (метаданные в
  `he_health_documents_v1`, файл — локально в IndexedDB, на сервер ничего не уходит).
- Тесты: `health-document-files.test.ts` (9: round-trip/перезапись/список/удаление, валидация id/имени/размера,
  очередность, IndexedDB-путь и фолбэки), `health-visit.test.tsx` (10: персистентность через unmount/remount и OCR
  из сохранённого файла, пропавший файл, честный отказ сохранения).

## R8 (EN) — RU/EN-хром новых разделов и блоков

- `health-studio-i18n.ts` — хук `useHealthT()` → `{ t, locale }` (через `useLocale`/`pick`, RU по умолчанию).
- `training-studios.ts`: `StudioSectionDef.descEn?: string` + EN-описания 8 разделов «Здоровья»;
  `TrainingStudioHub.tsx`: `sectionDesc()` использует `descEn` при `locale === 'en'` (оглавление, заголовок,
  обзор).
- Переведены статические UI-строки (~700 `t(...)`/`pick(...)`) в 12 новых компонентах: `StudioHealthDynamicsSection`,
  `StudioHealthVisitSection`, `StudioHealthDevicesSection`, `StudioHealthCorrelationsCard`,
  `StudioHealthAssistantWorksheet`, `StudioHealthPulseExtras`, `StudioHealthPreventionExtras`, `StudioHealthBodyExtras`,
  `StudioHealthPain3D`, `StudioHealthSuppsFinder`, `SuppCoverageMatrix`, `HealthExplainSheet` (заголовки, подписи,
  кнопки, поля, подсказки, пустые состояния, колонки, aria-label, статус-сообщения). RU-строки сохранены байт-в-байт
  (тесты в RU-локали не менялись).
- Остаются RU (как и во всей студии): тексты, генерируемые движками (события таймлайна, статусы/выводы отчётов,
  ответы ассистента и его чипы, дисклеймеры, названия зон/симптомов, `rule.title/hint` и т.п.), а также
  HS-1-разделы и оболочка (`tagline`, линейка показаний, «← Все студии»). Полная i18n — в финальной волне.
- Тесты: `health-studio-en.test.tsx` (12: hub desc + Dynamics/D1–D4, Visit/Devices, Assistant, Correlations,
  Pulse/Body/Prevention extras, SuppCoverage, Pain3D), живая проверка `verify-en-layout.mjs`: EN-описания и заголовки
  новых разделов, 390px — переполнений 0, ошибок 0.

## Проверки

| Команда | Результат |
|---|---|
| `npx vitest run` (движки + core, 25 файлов) | `Test Files 25 passed (25) · Tests 376 passed (376)` |
| `npx vitest run` (UI + Profile, 25 файлов) | `Test Files 25 passed (25) · Tests 343 passed (343)` |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| `npx prettier --check` (39 изменённых/новых файлов) | clean |
| QA `qa-health-studio.mjs` web | `SHOTS 32 ISSUES 0 PAGEERRORS 0 CONTRAST 0` |
| QA `qa-health-studio.mjs` native light | `SHOTS 8 ISSUES 0 PAGEERRORS 0 CONTRAST 0` |
| `verify-hs23-content.mjs` | 8 разделов, все новые блоки (`TOTAL_MISSING 0`), `PAGE_ERRORS 0` |
| `preview-3d.mjs` (реальный 3D) | canvas 544×418, `errors 0` (текстурированная модель, подсветка зон) |
| `verify-en-layout.mjs` (EN, 390px) | 8/8 разделов `ok`, `EN_OVERFLOW_ISSUES 0`, `PAGE_ERRORS 0` |
| Скан остатков (38 файлов) | 0 реальных TODO/FIXME/console/debugger (только тексты guard-тестов) |

Итого целевых тестов после доработки: **50 файлов / 719 тестов** (было 40 / 566 в волне 23).

## Остатки и риски (честно)

- **EN**: переведён только UI-хром новых компонентов и описания разделов; динамические строки движков, HS-1-разделы и
  оболочка (`tagline`, readings, «← Все студии») остаются RU — полная RU/EN-волна впереди (UI-W7).
- **B5**: ссылка ведёт в студию «Суставы» (раздел `trigger_points` появится в JT, волна 24+); дублирования данных нет.
- **Pr3**: правила привязаны к редакции приказа от 15.06.2026; при новых изменениях приказа требуется актуализация
  (`SCREENING_SOURCE_CHECKED`).
- **B2**: 93 якоря покрывают 84% вершин меша (остальное — мелкие складки/пальцы/подошвы); порог
  `Int8Array`-индексации в `mesh-zone-mapping` допускает до 127 зон — запас есть.
- **X4**: локальные ответы детерминированы и ограничены 9 интентами; AI-коуч — только BYOK и по явному нажатию.
- **V3**: файл в IndexedDB живёт в рамках origin/устройства; в приватном режиме браузера — только сессия (UI сообщает).
- Локальный `vite build` не запускался (RAM ~8 ГБ; прод-сборку проверяет CI); `act(...)`-предупреждения в тестах —
  pre-existing, не падения.
