# UI v2 · Волна 27 — JT W11–W13: интеграции, движение-2 и контент-расширения

Дата: 2027-01-02. Ветка `main`. Закрыты JT W11 (дашборд/поиск/шаринг-ссылки/напоминания/
бэкап/избранное), W12 (импорт OpenCap CSV/MOT/TRC/JSON, экспорт OpenSim, сравнение сессий,
live-камера, корреляции с сессиями) и W13 (орто-тесты, «Мои ТТ», мини-квиз, 3D-маркеры
выключены до калибровки, глоссарий/мифы, голосовой ввод, онбординг).

## W11 — интеграции и оболочка

- `joints-studio-dashboard.ts` + `StudioJointsDashboard.tsx` (SX-01): верхний экран «Дашборд
  студии суставов» (открывается кнопкой в шапке раздела «Триггерные точки»): «сейчас болит»
  (последние записи дневника ТТ/суставов, 7-дневные счётчики), тренд 14 дн. (Δ7/средняя/
  направление), последнее «Движение», слабые звенья (последняя боль по суставу ≥5/10),
  «Мои ТТ», орто-тесты, избранное/недавние, счётчики импорта, быстрые входы (8 разделов).
  Только реальные данные; пустые состояния честные.
- `joints-studio-search.ts` (SX-02): единый поиск по студии (⌘K) по 16 областям, 119 мышцам,
  250 ТТ, гайдам, 547 исследованиям, 258 упражнениям и 5 режимам движения; хиты ведут в нужный
  раздел с целью (мышца/гайд/исследование/упражнение); пустой запрос → подсказки и недавние.
- `joints-reminders.ts` + UI (SX-14): 3 локальных напоминания (чек-ин боли, повторная проверка,
  повторный анализ движения) — вкл/выкл, время, каждые N дней, следующее срабатывание;
  хранилище `he_joints_reminders_v1`; без сервера.
- `joints-backup.ts` + UI (SX-15): экспорт/импорт JSON всех пользовательских ключей студии
  (9 ключей, версия 1, app/studio/exportedAt) со строгой валидацией (чужой app/studio, версия,
  неизвестный ключ, повреждённый JSON, не-строка) → понятные ошибки; round-trip.
- `joints-favorites.ts` + UI (SX-16): избранное (≤100) и недавние (≤30), ключи
  `he_joints_favorites_v1`/`he_joints_recent_v1`; недавние показываются в дашборде.
- Связь с Диагностикой (SX-12) — существующие кнопки «Открыть в Студии диагностики» в досье,
  «Проверке», «Движении» и оболочке студии; deep-link-механизм не менялся (frozen не тронут).
- Шаринг-карточки PNG/PDF (SX-11): сводка для врача/тренера (текст/JSON) уже экспортируется
  из дневника; в этой волне добавлен единый бэкап-экспорт и экспорт результатов движения
  (CSV/MOT/TRC); печатная PNG-карточка «моя карта боли» остаётся в существующем `BodyMapPrintSheet`
  (вкладка «Тело и боль» студии «Здоровье»).

## W12 — «Движение-2»

- `movement-io.ts` (SX-03/SX-04): импорт TRC (стандарт Motion Analysis: PathFileType/DataRate/
  Frame#/маркеры), MOT (OpenSim: endheader, inDegrees), CSV (`time` + `knee_l`/`knee_r`/`trunk_lean`
  и синонимы, `,` или `;`) и JSON (экспорт раздела) с определением формата по содержимому;
  битые/пустые файлы → `MovementIoError` с кодом (`empty/format/no_columns/no_rows/invalid_json`);
  сводка из кривых (`summarizeCurves`: мин. угол, ROM, асимметрия, повторы/шаги/кадэнс);
  экспорт: TRC (33 маркера позы), MOT (`time/tree knee_angle_l/knee_angle_r/trunk_lean`, inDegrees=yes),
  CSV кривых.
- `movement-store.ts`: сессии `he_movement_results_v1` (до 30; сводка + кривые; upsert по id,
  сортировка по createdAt).
- `movement-compare.ts` + `MovementCompareBlock` (SX-05): сравнение двух сессий «до/после» —
  дельты 7 метрик (мин. угол колена, ROM, наклон туловища, асимметрия, повторы, кадэнс, темп),
  направление ↑/↓/same и пометка «выше/ниже обычно желательно» без вердикта.
- `movement-correlations.ts` (SX-13): связь эпизодов боли дневника ТТ с сессиями движения
  (окно [дата, +2 дня]): число сессий с болью после, средняя боль в окнах против базовой,
  Δ; при <3 сессий/записей — `sufficient: false` без чисел; «связь не означает причину».
- `MovementLiveCamera` (SX-06): getUserMedia по явной кнопке → MediaPipe Pose on-device →
  2D-скелет на canvas (POSE_CONNECTIONS), угол колена (L), счётчик повторов (порог 115°/155° —
  эвристика), старт/стоп; без камеры/разрешения — честная деградация (сообщения), без мед. обещаний.
- `StudioMovement.tsx`: «Сохранить сессию», блоки сравнения/импорта-экспорта/live-камеры.

## W13 — контент-расширения

- `joint-ortho-tests.ts` + UI (SX-07): 10 общеизвестных ортопедических приёмов (SLR, FABER,
  Thomas, Trendelenburg, Empty can, Hawkins–Kennedy, Phalen, Thompson, активное вращение шеи,
  наблюдение приседа на одной ноге) с описанием, шагами, «что означает» и «осторожно»;
  история результатов (`he_joint_ortho_tests_v1`: тест, сторона L/R/both, результат
  positive/negative/unclear, заметка), последние по каждому тесту, удаление; дисклеймер
  «справочно, не диагноз; выполняет специалист».
- `trigger-point-my-points.ts` + досье (SX-08): кнопка «Моя ТТ» на каждой точке (отметка/снятие,
  `he_tp_my_points_v1`: foundAt/tender/helped/note), сводка (всего/болезненных, по мышцам,
  топ «что помогло»), показ в дашборде.
- `trigger-quiz.ts` + дашборд (SX-10): мини-квиз 10 вопросов (факты из импортированного
  справочника) с вариантами, «верно/неверно» + пояснение, итоговый счёт; детерминированно.
- `trigger-point-3d-markers.ts` (SX-17): маркеры ТТ в 3D выключены до калибровки
  (`TP_3D_MARKER_CALIBRATION = null`, `canShowTriggerPointMarkers() === false`), в 3D-атласе
  честная пометка; подсветка структур по имени мышцы остаётся.
- `StudioTriggerPointsGuides.tsx` (SX-20): быстрые кнопки «Глоссарий (123 термина)» и
  «Мифы и правда» (импортированные гайды `glossary`, `myths-truths`).
- `joints-voice.ts` + дневник (SX-18): Web Speech API (`SpeechRecognition`/`webkitSpeechRecognition`,
  ru-RU) — кнопка «Надиктовать заметку» только при поддержке; результат дописывается в заметку
  (≤500); без API — обычное поле.
- Онбординг (SX-19): блок «Как пользоваться разделом (3 шага)» в шапке раздела, показывается
  один раз (`he_tp_onboarding_v1`), кнопка «Понятно, больше не показывать».

## Файлы

- Новые движки: `joints-favorites.ts`, `joints-backup.ts`, `joints-reminders.ts`,
  `joint-ortho-tests.ts`, `trigger-point-my-points.ts`, `movement-io.ts`, `movement-store.ts`,
  `movement-compare.ts`, `movement-correlations.ts`, `joints-studio-search.ts`,
  `joints-studio-dashboard.ts`, `joints-voice.ts`, `trigger-point-3d-markers.ts` (+ `__tests__`).
- Данные: `src/data/studios/trigger-quiz.ts`.
- UI: `StudioJointsDashboard.tsx/.css`, `StudioMovementExtras.tsx`; изменены
  `StudioTriggerPoints.tsx`, `StudioTriggerPointsMuscle.tsx`, `StudioTriggerPointsDiary.tsx`,
  `StudioTriggerPointsGuides.tsx`, `StudioTriggerPoints3D.tsx`, `StudioTriggerPoints.css`,
  `StudioMovement.tsx`, `StudioMovement.css`, `TrainingStudioHub.tsx`.
- Тесты: `joints-studio-w11.test.ts` (29), `movement-io.test.ts` (16), `studio-joints-extras.test.tsx` (16),
  `trigger-points-v2-guard.test.ts` (расширен).

## Проверки

| Команда | Результат |
|---|---|
| `npx vitest run` (движки W11–W13 + движение-2) | 38 passed (2 файла) |
| `npx vitest run` (UI W11–W13 + guard + hub) | 53 passed (3 файла) |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npm run verify:apk-design` | OK |
| QA `qa-trigger-points.mjs` (с онбордингом и дашбордом) | `SHOTS 52 ISSUES 0 PAGEERRORS 0 CONTRAST 0` |
| QA `qa-movement.mjs` (со сравнением и live-блоком) | `SHOTS 24 ISSUES 0 PAGEERRORS 0 CONTRAST 0` |
| prettier | clean (31 файл) |

## Остатки и риски (честно)

- **SX-06 live-камера**: требует камеру и MediaPipe-ассеты; в headless-QA камера недоступна —
  проверена деградация (сообщение) и рендер блока; реальный поток кадров не снимался в QA.
- **SX-11 шаринг PNG**: отдельная PNG-карточка «моя карта боли» для студии «Суставы» не
  добавлялась (есть печатная карта тела в «Здоровье» и экспорт сводки/JSON/CSV/MOT/TRC); PDF-шаринг
  = существующий `printHtmlApk` в «Здоровье»/«Динамике».
- **SX-12**: связь с Диагностикой — существующие deep-link кнопки; создание кейса/ретеста внутри
  `DiagnosticStudioHub` не добавлялось (frozen-хаб не трогали).
- **SX-17**: 3D-маркеры ТТ не подключены (нет калибровки координат) — выключены явно.
- **SX-07**: описания тестов — общеизвестные приёмы осмотра (справочно; выполняет специалист),
  не медицинские рекомендации; порогов и «норм» нет.
- **Голосовой ввод** зависит от браузера (Chrome/Edge/WebView с SpeechRecognition); в Firefox
  кнопка не показывается.
- **Орто-тесты/квиз** — контент на русском; EN-локализация этих блоков не добавлялась.
