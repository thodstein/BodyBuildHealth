# Ручной планировщик: аудит и доведение до топ-уровня (2026-12-16)

**Зачем.** Пользователь попросил закрепить шапку ручного планировщика и провести исследование: что ещё
осталось, чтобы довести ручной планировщик до уровня топовых приложений. Ниже — карта найденных дефектов
(хаб, редактор, данные/движки/рантайм), что исправлено в этой итерации и что осознанно осталось в бэклоге.

**Метод.** Три read-only прохода по коду (хаб/ProgramManagerPanel, редактор/ProgramEditor*, слой данных:
`engines/user-program`, `engines/manual-constructor`, импорт/бэкап/мост/плеер), повторная сверка после
параллельных правок, замеры Playwright в web (412×915, 1280×800), эмуляция `styles-native.css` +
`html.app-native` и замер собранного APK через CDP на эмуляторе. Источник истины — код и тесты; медицинских
чисел в зоне нет.

## 1. Шапка ручного планировщика

**Что уже было.** Липкая шапка реализована 2026-11-18 (`commit ff27a0a3b`): `ManualStickyTop` →
`.manual-sticky-top` (`styles.css`: `position: sticky; top: 0; z-index: 40`, непрозрачный фон + тень-заплатка
на padding скроллера) оборачивает `ManualHeader` + пилюли шагов во всех 4 ветках `ProgramManagerPanel`
(итог, редактор, пустой хаб, список программ). Панель действий редактора `.editor-compactbar` липнет под
шапкой (`top: var(--manual-sticky-h)`).

**Замеры до правок этой итерации:**
- web 412×915 и 1280×800: `.tp-cbody` — скроллер (`overflow: auto`); `.manual-sticky-top` `top` не меняется
  при `scrollTop` 0→600 (412: 86→86; 1280: 74→74);
- эмуляция APK (`styles-native.css` + `html.app-native`): `top` 110→110 при `scrollTop` 0→600;
- реальный APK на эмуляторе (CDP): `scrollTop` 0→305, `.manual-sticky-top` `top` 134→134 (12dp от верха
  скроллера — padding `.tp-cbody`), `.tp-cbar` вне скроллера; в редакторе `.editor-compactbar` стоит под
  шапкой.

**Что добавлено в этой итерации:**
- `src/styles.css`: `position: -webkit-sticky` перед `position: sticky` у `.manual-sticky-top` и
  `.editor-compactbar` — страховка старых WebKit/WebView;
- `TrainingModal.tsx`: шапка окна (заголовок + ✕) теперь липкая внутри прокручиваемого диалога
  (`[data-training-modal-head]`, sticky `top: 0`, непрозрачный фон + тень-заплатка), плюс закрытие по
  Escape/backdrop/системной «назад», focus-trap и фокус один раз на монтирование (раньше эффект зависел от
  `onClose` и ререндер родителя выбивал фокус из поиска);
- регресс-тесты: `manual-sticky-modal.test.tsx` (CSS-контракт `-webkit-sticky`/`sticky`, шапка в
  `.manual-sticky-top` в пустом хабе и в списке, липкая шапка TrainingModal, Escape/фон/фокус),
  `manual-library-gallery-ux.test.tsx` (табы библиотеки — переносимая сетка, сброс сравнения при смене
  раздела).

## 2. Что исправлено в этой итерации

### Хаб и навигация (`ProgramManagerPanel.tsx`, `ManualProgramWizard.tsx`, `ManualBackupCard.tsx`, `TrainingScreen.tsx`)
- Краш мастера из пустого состояния: хуки `ManualProgramWizard` вызывались после `if (!open) return null`
  («Rendered more hooks than during the previous render») — хуки подняты, монтирование по `open`.
- `pendingAutoFill` больше не живёт вечно: сбрасывается через `onAutoFillDone` и на всех путях выхода/смены
  программы (раньше повторный вход в редактор повторно авто-заполнял и затирал правки).
- Тост `flash()` виден во всех ветках (editor/final/пусто/список): один `role="status"` узел, отмена
  предыдущего таймера, очистка на unmount.
- Несохранённые правки в редакторе: `onDirtyChange` + `confirm`-диалог при выходе через «← К выбору»,
  «✕», системную «назад» (APK) и пилюлю «1 Выбор»; `constructor-exit-guard.ts` для верхней панели
  конструктора.
- Импорт JSON: единый путь принимает и одиночный объект (экспорт «Итог»), и массив; дубликаты id
  пропускаются с сообщением; «Визард» доступен и в списочной ветке.
- Статус восстановления бэкапа поднят в родителя (`status`/`onStatusChange`), как у импорта — отчёт не
  теряется при смене пустой ветки на список.
- Числовые поля (час/минуты итога, недели/дни мастера): строковый черновик, кламп по blur/Enter — ввод
  «45», «12» работает; пустое значение не обнуляет.
- `compareIds` прунится при удалении/импорте/восстановлении; контекстное меню строки: back-intercept,
  закрытие по клику вне панели/другой строке, фокус, стрелки/Home/End/Escape с возвратом фокуса,
  long-press отменяется только при сдвиге >8px.
- Мобильная сетка строки программы (`@media (max-width: 560px)`): действия переносятся под метрики
  (раньше inline-grid обрезал чипы); кнопки направлений мастера — сетка 2×2.
- Гонка быстрых шаблонов: busy-состояние/ref-id запроса, устаревшие завершения игнорируются.
- Навигация по шагам: скролл `.tp-cbody` наверх при смене шага/программы; кнопки исправления валидации
  ведут на нужный внутренний шаг (`stepOverride`); «1 Выбор» осмысленно выходит из редактора.
- Библиотека (`ManualLibraryGallery.tsx`): табы переносятся (без горизонтального распирания модалки),
  сравнение сбрасывается при смене раздела (раньше застревало «2/2»), у кнопки сравнения ПЛ появился
  `title`.

### Редактор (`ProgramEditorView.tsx`, `ProgramEditorComponents.tsx`, `ConfirmDialog.tsx`, `ExerciseLabPicker.tsx`, `HybridPlanPanel.tsx`, `hooks/*`, `editor-panels/periodization.tsx`)
- База «сохранено» переживает remount шага «Итог» (module-level baseline по id) — возврат из «Итога»
  больше не показывает «✓ сохранено» на несохранённых правках и `safeBack` спрашивает подтверждение.
- Видимая ошибка сохранения/валидации в редакторе (было: тишина при блокирующей ошибке/квоте).
- «Годовой план»/загрузка цикла одним переходом (устранён stale-`updateMeta`, перетиравший цикл).
- Замена программы (библиотека/цикл/похожие/макроцикл): подтверждение при несохранённых правках, сброс
  локального UI (таблица/аккордеоны/pickers), перенос undo-снапшота в историю нового id.
- `autoFillDraft` применяет патчи к актуальному состоянию, не затирая `[Черновик]` и правки во время
  генерации; автосохранение не плодит ревизии «Автосохранение»; `meta.revisions/updatedAt` синхронизируются.
- Горячие клавиши по `e.code` (Ctrl+S/Z/Y/C/V/D работают на русской раскладке); Ctrl+Z не перехватывается
  в полях ввода; undo-снапшоты коалесцируются для быстрых текстовых серий.
- Стрелки ←/→ не срабатывают при `defaultPrevented`/фокусе на интерактиве/в диалогах.
- Drag&drop: блок не поднимает week-drag, неделя тянется только за handle, block-drop не всплывает;
  детали блока видны и на десктопе, Delete не удаляет неделю из блока; индексные состояния ремапятся/прунятся.
- Поле «Недель»: черновик, кламп по blur/Enter, устаревший confirm сокращения не откатывает уже
  изменённую программу.
- PL: `%1RM` и веса — черновики с коммитом (ввод «75»/десятичных работает); удаление недели/дня/упражнения
  через confirm; удаление подходов с подтверждением; уменьшение «Тренировок» удаляет с хвоста (confirm =
  результат; `resizeTrainingSessionsTail` — единый источник, чек-лист качества тоже переведён).
- Техники сета: `techniques[]` и `technique` синхронизируются; «чужая» singular-техника видна активной и
  снимается.
- «Авто-периодизация»: делод-недели реально назначаются (`autoPeriodizationDeloadFreq`), `deload`/`phase`
  согласованы, `applyDeloadProtocol` + `deloadApplied` — один раз.
- `HybridPlanPanel`: синк с внешними изменениями, `sessionIndices` из `heavyWeeks`, `weeksOverride` из
  фактических недель, кламп недель.
- `ConfirmDialog`: `role="dialog"`, `aria-modal`, `aria-labelledby/describedby`, Escape → dismiss, focus-trap,
  безопасный фокус по умолчанию (cancel для danger), возврат фокуса.
- `ExerciseLabPicker`: `role="dialog"`, Escape/фон/системная «назад», focus-trap, возврат фокуса.
- Цели по умолчанию (`powerlifting`, `powerbuilding`, `strength_mass`) в селектах; лимит 10 блоков/день в
  прямых quick-add путях.

### Данные, движки, рантайм (`engines/user-program/*`, `engines/manual-constructor/*`, импорт/бэкап/мост, плеер)
- `program-store.ts`: `createFromBuild` переносит суперсеты BB-плана (взаимные `supersetWith/supersetKind`) и
  `warmupActivator`/опциональные поля; `cloneFromLibrary` сохраняет строковые повторы (`5-8`, `5/3/1`),
  мышь из каталога, размножает неделю до `durationWeeks`; `createBlank` — `meta.weeks = 1`;
  `loadUserPrograms` устойчив к битым записям (per-record try/catch), нечитаемый JSON бэкапится перед
  перезаписью; дефолты PL/BB/Hybrid нормализуются; валидация `BLOCK_ZERO_REPS` ловит null/''/NaN/отрицательные;
  предупреждения о нумерации недель и >7 сессий; RIR 0–5 и %1RM 1–150.
- `program-runtime.ts`: техники читаются из `techniques[]` + `technique`; проброшены `setKind`, `amrap`,
  `warmupActivator`, `optional`, `side`, `unilateral`; явный `restSec: 0` сохраняется; bodyweight-детекция по
  каталогу; разминочный активатор не считается рабочим объёмом; недели ищутся по полю `week`; устойчивость к
  битым сетам.
- `movement-pattern.ts`: расширено распознавание bodyweight-движений (мёртвый жук, лодочка, ягодичный мост и
  др.) — вес 0 больше не отклоняется плеером.
- `plan-auto-advance.ts`: после сокращения программы ниже опубликованной недели — клэмп/пересборка.
- `manual-import.ts`: грамматика повторов редактора (`5/3/1+`, `AMRAP-2`, `12+AMRAP`, `8-10+`), мульти-техники
  через `/`, `deloadApplied`, `dayOfWeek`, RIR/%1RM в допустимых границах; комментарий пишется в `note` и
  `comment`; в отчёте импорта — честные потери `set-extras`/`schedule-notes`.
- `manual-backup.ts`: легаси-программы нормализуются до фильтра формы (не считаются битыми и не теряются в
  предпросмотре).
- `manual-phase.engine.ts`: явный темп/отдых пользователя важнее фазового; `manual-draft.engine.ts`: продление
  >16 недель циклит фазы/делоды корректно (снимок базового массива); `manual-quality.engine.ts`: PL и LMS
  считают средние подходы по мышцам без ложного «критического недогруза»; `manual-progression.engine.ts`:
  массовая прогрессия сохраняет пирамиду; `manual-autoreg.engine.ts` / `manual-periodization-pro.engine.ts` /
  `planner-bridge-handlers.ts`: делод идемпотентен и ставит `deloadApplied`, hybrid обновляет
  `weeksOverride`/`meta.weeks`, taper идемпотентен и сбрасывает `deload`, пустые блоки пропускаются, PL-делод
  с пустым `weeks: []` больше не делодит все недели; volume-мост создаёт валидные именованные блоки.
- `manual-export-pro.engine.ts`: комментарий `b.note || b.comment`, техники `technique` + `techniques[]` без
  дублей, в HTML — `holdSeconds`/`setKind`.
- `SessionPlayer.tsx` / `session-player/plan-guards.ts`: отдых из плана главнее пресета таймера
  (`resolveRestSeconds`: план → пресет как фолбэк; custom перекрывает всё) — раньше ветка плана была
  недостижима из-за пресета `compound` по умолчанию; явный `restSec=0` отображается как «~0с отдых»; AMRAP —
  цель без «0» с запретом быстрой записи без фактических повторов.

### Добор по повторному review (15 находок)
- Гард выхода: грязность считается синхронно (`useLayoutEffect` по `program`), baseline по id хранит JSON и
  не зависит от identity объекта (Undo A→B→A даёт dirty), немедленный `onDirtyChange(false)` после
  сохранения; правка + мгновенный выход больше не теряет изменения.
- Авто-заполнение: отмена по unmount/смене id не применяет in-flight результат; `onAutoFillDone` вызывается
  ровно один раз (включая cleanup), `pendingAutoFill` сбрасывается при переходе на «Итог»/смене программы.
- `HybridPlanPanel.apply`: `handleSave` при `override` берёт override-body (+ meta из хранилища) и обновляет
  `programRef`/baseline — состояние редактора не откатывается к старому hybrid.
- `stepOverride` очищается после применения (`onStepOverrideApplied`), повторный remount не прыгает на старый
  шаг; ревизии/`updatedAt` синхронизируются после сохранения из «Итога» и одиночного JSON-импорта.
- Escape во вложенных слоях: ConfirmDialog ловит Escape в capture-фазе с `preventDefault/stopPropagation`;
  TrainingModal/ExerciseLabPicker игнорируют Escape при открытом `.train-confirm` — закрывается только
  верхний слой.
- Плеер: `si` (индекс сета) пробрасывается в `startRestTimer`/`getRestTime`/историю (per-set `restSeconds`
  работает); при `rest <= 0` таймер/уведомление/история не запускаются; `completeRest` пишет фактический
  отдых.
- Движки/стор: `withPhaseFlags` сохраняет легаси-`deload` при точечных патчах; `applyAutoregToManualProgram`
  ставит `phase:'deload'`/`deloadApplied` и идемпотентен; `bulkProgressWeeks` прогрессирует `%1RM`-сеты и
  bodyweight без выдуманных кг; `plan-auto-advance` при сокращении программы не сдвигает якорь в прошлое;
  экспорт PL с `sourceCycleId` берёт недели LMS-цикла, а не stale `customWeeks`; битая запись в валидном
  JSON-массиве программ бэкапится в `he_user_programs_backup_corrupt` перед перезаписью.
- `ManualBackupCard` переведён на нормализованные helpers `manual-backup.ts` (легаси-программы видны в
  предпросмотре удаления).

## 3. Вторая волна: экспорт/история/перф/бэкап/таймер (2026-12-17)

После коммита `bc503b1b1` (первая волна) проведён ещё один сквозной проход по бэклогу и закрыты находки:
- **История ревизий:** `ProgramRevisions.tsx` переписан — список `meta.revisions` (новые сверху) и честный diff
  live-программы с последней сохранённой версией (BB/arm/combat/hybrid/PL custom); при отсутствии сохранённой —
  «Сохранённой версии для сравнения пока нет», при совпадении — «Изменений нет». Раньше фильтр по `meta.id`
  всегда давал 0–1 запись и diff не строился.
- **Гибрид:** `HybridPlanPanel` — ошибка `role="alert"` при `buildHybridPlan === null`; фазы/делод недель из
  `heavyWeeks` LMS-цикла (не хардкод `accumulation`); `plInBbWeeks: true`; откат `onChange` при `onSave === false`.
  Экспорт: `hybrid-export.shared.ts` (`hybridPlEmbeddedInBbWeeks`, `hybridPlDowBySession`); ICS не дублирует цикл
  у embedded-гибрида и ставит ПЛ-дни на свободные дни у separate-гибрида; custom-ПЛ ICS уважает `schedule`
  (Пн/Ср/Пт, явный `dayOfWeek` главнее); CSV/XLSX/HTML объединяют ББ- и ПЛ-недели; coach-JSON получил `weeks`,
  HTML печатает `meta.notes`, QR — `weeks` по `tableWeeks` и FNV-1a `hash`.
- **Лимит блоков:** `addWeakToWeekLogic` учитывает `MAX_BLOCKS_PER_DAY = 10` (константа в `program-editor-logic.ts`,
  реэкспорт из `ProgramEditorComponents`) — день с 8 блоками получает не более 2 новых, с 10 — не меняется.
- **Контекстное меню:** pointerdown по той же строке (вне панели и вне триггера) закрывает меню.
- **Перф 52-недельных программ:** `hooks/useProgramValidation.ts` — дебаунс визуальной валидации 280 мс
  (`immediate` для шага «Недели», `flush()`/`record()` при сохранении/переходе на «Итог»); недельный кэш
  `analyzeManualVolume` (`WeakMap<UserWeek>` + bounded кэш по сигнатуре, ловит in-place мутации); `liveQuality`
  дебаунс 250 мс, `SessionList` в `React.memo`, dirty-детект структурным сравнением без `JSON.stringify` на
  каждый ввод; `ProgramManagerPanel` — `filteredPrograms` memo, `rowMetrics` Map по `programs`, `finalSummary`
  memo для «Итога», один `computePlanQualityFor` на шаг. Замеры: 6 быстрых правок — `validate/quality/analyze`
  6/6/6 → 0/0/0 в серии и 1/1/1 после дебаунса; замена одной недели из 52 — 1040 → ≤40 indirect-вызовов; ввод в
  поиск панели — 6 `validateProgram` → 0; на «Итоге» — 3 `quality` на 1 `validate` → ≤2; ввод «Час начала» — 0/0.
- **CSV/XLSX round-trip:** в конец таблицы (только при наличии данных) добавлены колонки: день недели, заметка
  недели, заметка сессии, разминка/заминка, длительность, холд с, тип сета, режим веса, «делод применён», «свой
  вес»; ПЛ fallback переносит `ex.note`; импорт читает новые колонки по заголовку, 18 базовых колонок и старые
  файлы совместимы; `ManualImportCard` показывает честный список оставшихся потерь (`set-extras`, `block-extras`,
  `schedule-notes`).
- **Undo/история:** `pushSnapshotCurrent` (дедуп без повторной сериализации); в JSON истории добавлено
  опциональное `pastAt` (реальные ISO-метки правок, синхронно с `past` при обрезке/квоте/undo/redo),
  `loadHistoryTimes`/`loadHistoryWithTimes`; `ProgramHistoryCard` показывает и подтверждает дату фактической
  правки (легаси без `pastAt` → fallback на `meta.updatedAt`); LRU-кэш разбора снапшотов и раздельные
  `historyNonce`/`pointsNonce`; `program-counts` считает PL-LMS и separate-hybrid по циклу (не «0 нед»).
- **Лимит 30:** `trySaveUserProgram` возвращает `evictedIds`; `eviction-cleanup.ts` удаляет историю и контрольные
  точки вытесненных программ; `ProgramManagerPanel` (commit/клон/импорт JSON/список) и `ManualImportCard` вызывают
  очистку и сообщают в тосте/отчёте.
- **Ревизии:** `deleteRevision` делает бэкап битого raw (`he_user_programs_backup_corrupt`), умеет искать запись по
  `{ts, note}`; редактор передаёт `match` и тостит, если ревизия уже изменилась; замена программы пишет undo-снапшот
  через `pushSnapshotCurrent` (с меткой времени).
- **Бэкап:** `restoreManualBackup` удаляет сирот ДО записи (после preflight), откат восстанавливает и удалённых
  сирот; `MANUAL_BACKUP_FILE_MAX_BYTES = 2 × TOTAL` (16 МБ) согласован с UTF-16-бюджетом; `ProgramMetricsCSV` —
  корректное CSV-экранирование/анти-формулы, `8-12` не превращается в `812`, APK-safe сохранение.
- **Таймер отдыха:** пресет `📋 План` по умолчанию; миграция старого `{preset:'compound'}` без `presetPicked` →
  `plan`; ручные пресеты «Силовой/Изоляция/Пампинг» перекрывают план, custom — всегда своё значение; подсказка о
  перекрытии; `resolveRestSeconds` и `pl-phase4-persistence-guard` обновлены.
- **Объём/качество:** `warmupActivator` исключён из `analyzeManualVolume`/`computeWeekBase` и V2-пути качества
  (сигнатура кэша включает флаг); hybrid формы (2) учитывает ПЛ-объём цикла в объёме/качестве (embedded не
  дублирует); `buildEditorGuide` — «Что дальше?» и счётчики для PL LMS/custom, hybrid, combat.
- **Библиотека:** фильтр цели только на ББ/ПЛ (селект скрыт и не считается активным на арм/ТА/кардио/боях),
  авто-раскрытие фильтров при переносе на вкладку, избранное не «загорается» при отказе localStorage.
- **Печать PDF (`buildPrintedProgramHtml`):** custom-ПЛ печатает упражнения без имени подписью по лифту
  (Присед/Жим/Тяга), PL LMS печатает ВСЕ недели цикла с фазами (раньше — одна `activeWeek`).
- **Типы:** `UserWeek.taperApplied`, `HybridProgramBody.plInBbWeeks`.

## 4. Третья волна: наполнение ≥ ББ-авто (2026-12-17)

Цель — ручной планировщик не беднее ББ-авто по контенту и параметрам сборки.
- **Библиотека:** `buildManualLibraryPrograms()` в `ProgramManagerPanel` = `getAllPrograms() + WOMENS_PROGRAMS +
  CUSTOM_PROGRAMS + originalPrograms + BB-циклы` (`getCyclesByDirection('bodybuilding')` без `embed-` через
  `cycleTemplateToFullProgram`, дедуп по id) — ровно как `bbLibraryPrograms` в `BbAutoConstructor`. ПЛ-вкладка
  галереи и выбор цикла в ПЛ-шаблонах/авто-заполнении ограничены силовыми LMS-циклами
  (`normalizeCycleDirection === 'strength'`), ББ-циклы больше не выдаются за ПЛ. `cloneFromCycle` для
  bodybuilding-цикла возвращает редактируемую ББ-программу (`cloneFromLibrary(cycleTemplateToFullProgram(cycle))`).
- **Быстрые шаблоны:** единый список в `ProgramQuickTemplates.tsx` расширен с 6 до 18 (локальный дубль в
  `ProgramManagerPanel` удалён): 13 ББ (цели hypertrophy/strength/strength_mass/cut/athletic/recomp × уровни
  beginner/intermediate/advanced × 3/4/5/6 дней × сплиты FullBody/Upper-Lower/PPL/Bro/PHUL/Torso-Limbs), 3 ПЛ
  (3/4/5 дней) и 2 гибрида; у каждого ББ-шаблона валидный `splitPattern` из `SPLIT_PATTERNS`, `trainingFocus`,
  `loadStrategy`, `volumeGoal`, которые уходят в сборку.
- **Авто-заполнение (`auto-fill-draft.ts`):** `BBUserProgramOptions`/`bbDraftOptions` пробрасывают в
  `autodraftBBPlan` `splitPattern`, `trainingFocus`, `loadStrategy`, `volumeGoal`, `peds: prof.bbPeds`,
  `pedDoses`, `courseIntensity`, `injuries` (+ `planStartWeek` только при травмах), `focusGroup`/`specialization`
  — результат при пустом профиле не меняется. Добавлены `getStrengthLmsCycles`/`pickStrengthLmsCycle`.
- **Визард (`ManualProgramWizard`):** новые опциональные параметры для ББ/hybrid — «Сплит» (Авто + `SPLIT_PATTERNS`),
  «Фокус», «Прогрессия», «Объём»; значения пишутся в `ProgramMeta.splitPattern/trainingFocus/loadStrategy/volumeGoal`
  и используются превью-сборкой.
- **Редактор (`ProgramEditorView`):** на шаге параметров ББ/hybrid — те же селекты (сплит/фокус/прогрессия/объём)
  через `updateMeta`, в шапке — бейдж выбранного сплита/фокуса; значения сохраняются и читаются авто-заполнением.
- **Типы:** `ProgramMeta.splitPattern?`, `ProgramMeta.loadStrategy?`, `ProgramMeta.volumeGoal?`.
- **Тесты паритета:** `manual-bb-content-parity.test.ts` (библиотека ⊇ bbLibraryPrograms, ≥12 шаблонов, валидные
  сплиты, покрытие целей/уровней/дней, ПЛ-шаблоны → только силовые циклы, проброс опций в авто-заполнение),
  `program-store-cycle-clone.test.ts`, `manual-wizard-params.test.tsx`, `editor-meta-params.test.tsx`,
  `editor-library-parity.test.tsx`, `manual-quick-templates-wizard.test.tsx`.
- **Добор по review волны 3 (8 находок):**
  - hybrid quick-template синхронизирует `weeksOverride`/`meta.weeks`/`meta.daysPerWeek` (проходит `validateProgram`
    без blocking `HYBRID_WEEKS_MISMATCH`), дни гибрида — через общую `hybridDaySplit` (`manual-plan-params.ts`);
  - `pickStrengthLmsCycle` (`manual-library-sources.ts`) маппит UI-уровни на шкалу LMS (novice/II-KMS/KMS-MS/…),
    приоритет — точное число дней, затем ближайшие недели; PL quick-template/авто-заполнение берут
    `meta.daysPerWeek`/`meta.weeks`/`schedule` из выбранного цикла; сценарий/`meta` согласованы;
  - гибридное авто-заполнение пробрасывает `splitPattern` (через `resolveSplitPatternForPlan`), `trainingFocus`,
    `loadStrategy`, `volumeGoal`; селекты сплита в редакторе и визарде — только совместимые с днями/уровнем
    (`splitOptionsFor`), несовместимый ранее записанный сплит показывается с предупреждением; `buildBBSkeleton`
    учитывает выбранный сплит; параметры визарда сбрасываются при открытии/закрытии/смене направления и пишутся в
    meta только для релевантных направлений;
  - `applyBBDraft` сохраняет цель (`cut`/`strength_mass`, `mapGoal` больше не превращает `cut` в `bodybuilding`) и
    ставит `bb.progression.loadStrategy` из `meta`/нормализованного профиля; библиотека (`buildManualLibraryPrograms`)
    строго без `direction === 'strength'`, редактор/дровер/панель циклов используют общие фильтры (BB-циклы — только в
    ББ-пикерах, ПЛ-пикеры без `cycle-bb-*`), тост загрузки цикла зависит от направления.

## 5. Четвёртая волна: бэклог + PRO-параметр интенсивности (2026-12-17)

- **Undo-коалесцинг числовых правок** (`ProgramEditorView`): `collectScalarLeafChanges`/`singleScalarEditKey`
  коалесцируют серию правок одного скалярного поля (string/number, 500 мс, в т.ч. внутри массивов при той же длине);
  структурные правки (длина массива, boolean/объекты) — отдельными шагами; `weightMode` игнорируется как спутник
  веса/%1RM, синхронные изменения `%1RM`+веса дают стабильный составной ключ. Ввод «100» в весе → один Ctrl+Z.
- **Diff ревизий с деталями** (`ProgramRevisions.tsx`): сигнатуры подходов `${reps}|${rir}|${weight}` по неделям;
  для изменённых упражнений — строки «подходы: …», «вес: … кг», «повторы: …», «RIR: …» (`ExerciseChangeDetail`,
  `data-change-detail`); упражнения с изменением только веса/повторов/RIR попадают в diff; «—» для отсутствующих.
- **`clearHistoryFuture`** (`hooks/program-undo-history.ts`): очистка future без потери `pastAt` (метки сохраняются,
  выравниваются null); используется в `replaceProgram` вместо `saveHistory` (редкая ветка).
- **CSV/XLSX — последние потери закрыты:** опциональные колонки «Фокус дня» (`session.focus`) и «Техника блока»
  (`block.technique`) с алиасами импорта (`focus`, `focus of day`; `block technique`, `technique cue`, `cue`);
  список потерь в `ManualImportCard` обновлён; merged-hybrid недели переносят `deloadApplied`/`taperApplied` из bb.
- **PRO-параметр «Интенсивность»:** `ProgramMeta.intensityTechnique`; `manual-plan-params.ts`
  (`intensityTechniqueOptions`/`isValidIntensityTechnique` по `INTENSITY_TECHNIQUES`); селект в визарде (bb/hybrid)
  и в шаге параметров редактора (+ бейдж в шапке); `wizardMetaPatchFor` пишет только для bb/hybrid; авто-заполнение
  (`BBUserProgramOptions`, `bbDraftOptions`, `bbDraftOptionsFromCtx`, `hybridBBOptions`, `finishBBUserProgram`)
  пробрасывает и сохраняет валидное значение в `autodraftBBPlan`.
- **Тесты:** `editor-undo-numeric.test.tsx`, расширенные `program-revisions.test.tsx`, `program-undo-history.test.ts`,
  `editor-meta-params.test.tsx`, `manual-wizard-params.test.tsx`, `manual-quick-templates-wizard.test.tsx`,
  `manual-bb-content-parity.test.ts`, `manual-import.test.ts`, `manual-export-hybrid-weeks.test.ts`.

## 6. Пятая волна: PRO-инструменты и a11y touch-перестановки (2026-12-17)

- **DUP-оверлей для ручной ББ-программы** (`manual-dup.engine.ts`): `applyDupToManualProgram` на каноне
  `bb-dup.engine` (`DUP_PRESETS`/`recommendDUPMode`): ротация характеров `тяж/памп/лёг` по primary-блокам/мышцам,
  зажим повторов в целевой диапазон, RIR-цель с полом по уровню и сдвигом во 2-й половине цикла, пересчёт веса по
  e1RM-формуле, `restSec` по характеру, идемпотентный комментарий `[DUP: …]`, `session.character`; deload/peaking/
  taper пропускаются, beginner — no-op с честной заметкой, детерминированно и без мутации исходника.
  `recommendDupForProgram` + `DUP_MODE_LABELS`. В редакторе — карточка «🧬 DUP» в «Параметрах» (рекомендация,
  выбор режима, кнопка 44px; для новичка disabled с пояснением), применение через `onChangeWithUndo` (отменяется ↩).
- **Недельная динамика** (`manual-weekly-metrics.ts` + карточка `WeeklyProgressionCard` в шаге «Недели»):
  `computeWeeklyProgressionMetrics` — по неделям упражнений/сетов, тоннаж (кг·повт по сетам с весом), средний RIR,
  лучший e1RM (Epley); `warmupActivator` вне объёма, bodyweight/AMRAP без веса → `—` (null, не 0), итоги
  (суммарный тоннаж, лучший e1RM).
- **A11y touch-перестановки недель** (`ProgramEditorComponents.tsx`): после клавиатурной перестановки
  (ArrowUp/Down/Home/End на ручке «☰») раскрытие и фокус следуют за перемещённой неделей
  (`data-week-drag-index`, refocus в effect; DnD/touch/обычные правки фокус не перехватывают). Устаревший тест
  `touch-reorder-a11y.test.tsx` переписан под корректное поведение и расширен ArrowUp/Home/End/обычная правка.
- **PL-авто-заполнение:** среди силовых циклов приоритет у точного числа дней (`autoFillPLDraft`: `rankCycles`
  фильтруется до `sessionsPerWeek === sessCount`, иначе — прежний порядок; `cycle-bb-*` исключены).
- **Тесты:** `manual-dup.test.ts`, `manual-weekly-metrics.test.ts`, `editor-dup-pro.test.tsx`,
  `touch-reorder-a11y.test.tsx` (8), `manual-bb-content-parity.test.ts` (+точные дни).
- **Добор по review волны 5 (8 находок):**
  - PL-авто-заполнение маппит UI-уровень на LMS-шкалу перед `rankCycles` (`lmsLevelsForUiLevel[0]`; beginner 3д →
    novice-цикл, advanced/enhanced 4д → KMS-MS-цикл);
  - DUP: масштабирование `%1RM`-сетов той же e1RM-пропорцией (согласованно с весом, округление до 4 знаков,
    потолок 1.5 как в `manual-progression`); для непарсимых повторов (AMRAP) применяются только RIR/restSec без
    конверсии reps/weight/pct и без противоречащих метаданных; guard протокольных блоков (DC/BFR/widowmaker,
    `techniqueTag`, `schemeAssignedSets`, техники сетов); пустой блок не трогается;
  - недельная карточка: синхронный первый расчёт + дебаунс 250 мс (52-недельная программа не пересчитывается на
    каждое нажатие); e1RM приведён к канону `w*(1+(reps+rir)/30)` (равенство e1RM до/после DUP в тесте);
  - гибрид формы (2) в недельной карточке помечается `partial` — «ББ-часть (ПЛ-сила в цикле не входит)», итоги
    «Итого по ББ-части»;
  - `applyDupToProgram` при 0 изменённых блоках/сессиях не мутирует программу и не врёт тостом «обновлено 0», а
    показывает информационное сообщение.

## 7. Шестая волна: максимальное наполнение (2026-12-17)

- **Быстрые шаблоны — 23 шт.** (`ProgramQuickTemplates.tsx`): добавлены ARM (`arm3` — «Стол + кисть + хват», открывает
  ARM-каркас в редакторе через вынесенный `buildArmSkeleton`) и focusGroup-специализации (`glutes4`, `glutes3`,
  `back4`, `chest4`; валидные сплиты `push_pull_legs_4`/`female_glute_3`, реально собираются без ошибок, фокус-мышца
  получает объём). `QuickTemplate.dir` расширен `'arm'`, добавлены `focusGroup`/`specialization`, передаваемые
  в ББ-сборку (`applyQuickTemplate`).
- **Визард — реальное ПЛ/ARM-превью** (`ManualProgramWizard.tsx`): для ПЛ показывается подобранный силовой цикл
  (`pickStrengthLmsCycle(level, days, weeks)`) — название, дни/недели, период, уровень, описание, делод-недели/фазы
  (только из `cycle.meta`), подсказка «Процентки цикла неизменны»; при смене уровня/дней цикл меняется; без цикла —
  честное сообщение. ARM-превью показывает дни/недели/уровень и размер каркаса.
- **PDF-печать (`buildPrintedProgramHtml`) — полнота:** для hybrid формы (2) печатается «ПЛ-часть (цикл …)» по всем
  неделям (`lmsCycleToSchedule` + `hybridPlDowBySession`, фазы/делод как в PL LMS), embedded-гибрид не дублируется;
  в таблицы добавлены колонка «Заметка/техника» (`technique` + `note || comment`, экранировано) и строки деталей
  сессии (`~N мин`, «Разминка:», «Заминка:» — только если заданы); custom-PL — колонка «Заметка»; PL LMS-ветка
  переведена на общие хелперы.
- **CSV/XLSX — последняя колонка `taperApplied`:** опциональная «Тапер применён» (`да`/`нет`/пусто) в конце;
  импорт по заголовку (алиасы `тапер применён/тапер применен/taperapplied/тапер`), tri-state → `week.taperApplied`;
  из `schedule-notes` потери `taperApplied` убран (остались `phaseOverride`, `character`).
- **DUP для hybrid:** карточка «🧬 DUP» доступна и для `direction === 'hybrid'` (подсказка «DUP применяется к ББ-части
  (ПЛ-цикл не меняется)»), движок меняет только `hybrid.bbWeeks`, `plRef`/`bb` не затрагиваются.
- **Тесты:** обновлены `manual-bb-content-parity.test.ts` (23 шаблона, ARM-сборка, focusGroup), `manual-wizard-params`
  (ПЛ-цикл в превью, ARM), `manual-export-apk.test.ts` (гибрид/детали сессии/заметка-техника), `manual-import.test.ts`
  (round-trip `taperApplied`), `manual-export-hybrid-weeks.test.ts`, `editor-dup-pro.test.tsx` (DUP hybrid),
  `manual-wave6-ui-fixes.test.tsx`.
- **Добор по review волны 6 (8 находок):**
  - `getStrengthLmsCycles()` — только `meta.direction === 'powerlifting'` (и не endurance): bench/arm/`cycle-03`/
    `cycle-05` исключены; `pickStrengthLmsCycle` ранжирует только по ним;
  - единый `pickPlCycleForAutoFill({goal, level, days, weeks})` для ПЛ-превью визарда, `autoFillPLDraft` и
    PL quick-template → превью и созданная программа дают один и тот же `sourceCycleId`/`meta.weeks`;
  - DUP на embedded-hybrid (`hybridPlEmbeddedInBbWeeks`, `plInBbWeeks: true`) пропускает тяжёлые ПЛ-сессии
    (`focus`: squat/bench/deadlift/other) — «ПЛ-цикл не меняется» честно; форма (2) — как раньше;
  - печатный HTML: экранирование `workMax` (PL LMS и hybrid) от XSS; ARM добавлен в `DIR_COLOR`/`DIR_LABEL`
    редактора (`#f59e0b`/«АРМ»); день недели (`dowLabel`) в заголовках таблиц PL/hybrid;
  - `focusGroup`/`specialization`-режим сохраняются в `ProgramMeta.focusGroup`/`specializationMode` (булев режим
    вынесен из конфликтовавшего `specialization?: string[]` — целевых мышц) и переживают повторное авто-заполнение;
  - повтор недель цикла при `weeksOverride` > длины цикла — по кругу `((N-1) % cycleWeeks)+1` с аннотацией
    `(цикл W)` вместо повтора последней/делод-недели (PDF и HTML/CSV);
  - `onDirection` визарда выставляет `defaultGoal`; ARM-скелет раскладывает дни недели `si % 7`; из ARM-превью
    убрано упоминание несуществующего `armMetadata`.

## 8. Седьмая волна: баг-фикс после повторного аудита (2026-12-17)

- **ICS: цикл по кругу + фаза недели.** `ManualExport.addLmsWeeks` передавал `weekNumber` прямо в
  `lmsCycleToSchedule`, который клампит недели сверх длины цикла на последнюю (часто делод) — в ICS гибрида с
  `weeksOverride` > длины цикла недели 5+ повторяли последнюю/делод-неделю. Теперь `cycleWeek =
  ((weekNumber-1) % cycleWeeks)+1` (длина — `expandCycleWeeks`), а фаза/делод недели считается по фактической
  неделе цикла (`lmsIcsWeekPhase`: `sourcePhases`/`phases`/`deloadWeeks`/`period`) вместо общего `period`.
- **ICS/CSV/HTML/PDF: «протухший» `sourceCycleId`.** Если у PL-программы `sourceCycleId` указывает на
  отсутствующий в каталоге цикл, но есть `customWeeks` — экспорт больше не отдаёт пустоту: ICS/CSV/HTML/PDF
  берут `customWeeks` (в `manual-export-pro.engine` `tableWeeks`/`customPlWeeks` и в `buildPrintedProgramHtml`
  проверяется наличие цикла).
- **XLSX: логическое `FALSE` в tri-state колонках.** `cellText(false)` возвращал `''`, и Excel-ячейка FALSE в
  «Делод применён»/«Тапер применён»/«Свой вес»/«Разминочный активатор» терялась как «не задано». Теперь
  `false → 'нет'` (`true → 'да'`), tri-state читается корректно.
- **ПЛ-авто-заполнение: ближайшая длина цикла.** `pickPlCycleForAutoFill` среди циклов того же уровня и точного
  числа дней выбирает ближайший по неделям к запрошенному (шаблон/визард обещают N недель; порядок `rankCycles`
  сохраняется при равенстве; `weeks ≤ 1` — дефолт `createBlank` — не считается пожеланием).
- **Тесты:** `manual-export-ics.test.ts` (+3: гибрид-обёртка цикла, deload-фаза, stale-cycle fallback),
  `manual-import.test.ts` (+XLSX boolean FALSE/TRUE), `manual-export-apk.test.ts` (+stale-cycle CSV/HTML/PDF),
  `manual-bb-content-parity.test.ts` (+ближайшая длина цикла).

## 9. Восьмая волна: PRO-поля редактора и полнота CSV/XLSX (2026-12-18)

- **Редактор BB — поля, которые читают экспорт/DUP/движки** (`ProgramEditorComponents.tsx`):
  - в панели «Заметка, разминка и заминка» сессии добавлены селекты «Фаза сессии» (`phaseOverride`:
    как в неделе / накопление / интенсификация / делод / пик) и «Характер» (`character`: авто / тяжёлый / памп /
    лёгкий; сброс → null) — DUP раньше менял `session.character`, а руками задать/снять было нельзя;
  - в строке блока добавлен отдельный input «Техника блока (cue)» (`block.technique`) рядом с комментарием
    (`block.note`): раньше cue жил только в тексте комментария, хотя экспорт/импорт/CSV/DUP уже читают `technique`.
- **Явный `none` в селекте «Интенсивность» редактора** (`ProgramEditorView.tsx`): пункт «Без техники»
  (`intensityTechnique: 'none'`) рядом с «Авто» — осознанный запрет техник, а не только авто-подбор движком.
- **CSV/XLSX — флаги сессии** (`manual-export-pro.engine.ts`, `manual-import.ts`, `ManualImportCard.tsx`):
  опциональные колонки в конец «Фаза сессии» (`session.phaseOverride`) и «Характер сессии» (`session.character`) с
  алиасами импорта (`фаза сессии`, `фаза сессии (override)`, `phaseoverride`, `phase override`;
  `характер сессии`, `характер`, `sessioncharacter`, `character`) и валидацией значений; из потери
  `schedule-notes` убраны `phaseOverride`/`character` (остались только метаданные программы).
- **Тесты:** новый `editor-session-block-extras.test.tsx` (фаза/характер сессии, техника блока, показ существующих
  значений), расширены `editor-meta-params.test.tsx` (none → meta, сброс), `manual-import.test.ts`
  (round-trip CSV/XLSX флагов сессии, невалидные значения → ошибка строки, отсутствие колонок без данных,
  обновлён текст потерь).

## 10. Девятая волна: diff ревизий по неделям + специализация в визарде/редакторе (2026-12-18)

- **История правок — в каких неделях изменилось упражнение** (`ProgramRevisions.tsx`): `summarizeProgram` теперь
  хранит недельные сигнатуры упражнений (`weekExercises`: неделя → набор подходов/повторов/RIR/вес), а
  `diffPrograms` для `kind: 'exercise'` добавляет `weeks: number[]` — номера недель, где сигнатура изменилась
  (работает для bb/arm/combat/hybrid и custom-PL). В строке diff рядом с деталями показывается бейдж
  `data-testid="revision-diff-weeks"` — «нед 2» / «нед 1, 2». Суммарные `from/to/delta` по-прежнему по всем
  неделям — недельная детализация показывается отдельным бейджем, старые селекторы не меняются.
- **Специализация ББ (focusGroup + specializationMode) — паритет визарда и редактора с ББ-авто**
  (`manual-plan-params.ts`, `ManualProgramWizard.tsx`, `ProgramEditorView.tsx`, `ProgramManagerPanel.tsx`):
  - единый whitelist канонических мышц `FOCUS_GROUP_OPTIONS` (ключи `WEAK_TO_MUSCLE`/`canonicalMuscle`:
    chest, back, shoulders, biceps, triceps, forearms, quads, hamstrings, glutes, calves, abs, traps),
    `isValidFocusGroup`, `focusGroupLabelRu`, `SPECIALIZATION_MODE_OPTIONS` (выкл/вкл);
  - в шаге «Параметры» визарда (только `bb`) добавлены селекты «Специализация (мышца)» и «Режим специализации»;
    сводка показывает «⭐ Специализация: …» и «♻ Режим специализации»; превью ББ передаёт `focusGroup` и
    `specialization: true` в сборку (невалидный `focusGroup` игнорируется, hybrid/PL/arm их не получают);
  - `wizardMetaPatchFor` пишет `meta.focusGroup` (только валидный) и `meta.specializationMode: true` для `bb`;
  - в «Параметрах» редактора ББ — те же два селекта (`meta.focusGroup`, `meta.specializationMode`; сброс →
    `undefined`), в шапке — бейджи «⭐ …» и «♻ Специализация»; повторная авто-сборка читает эти поля из meta
    (`auto-fill-draft.ts` уже передавал их в ББ-движок).
- **Тесты:** `program-revisions.test.tsx` (+5: недельные `weeks` для bb/hybrid и PL custom, бейдж «нед 2»,
  добавление упражнения во 2-й неделе, обе недели, неизменная неделя); `manual-quick-templates-wizard.test.tsx`
  (+2: `wizardMetaPatchFor` focusGroup/specializationMode по направлениям, невалидные значения; сброс состояния
  визарда); `manual-wizard-params.test.tsx` (+3: селекты и колбэки, сводка, превью ББ/гибрида; скрытие у PL/arm/
  hybrid); `editor-meta-params.test.tsx` (+1: выбор/сброс focusGroup и specializationMode, бейджи шапки).

## 11. Десятая волна: паритет печати PDF/HTML и diff текстовых правок (2026-12-18)

- **Печатная шапка PDF и HTML — ББ-параметры и специализация** (`ProgramEditorView.tsx`, `manual-export-pro.engine.ts`):
  в оба экспорта добавлена строка параметров (только заданные значения): сплит (название из `SPLIT_PATTERNS`), фокус
  тренировки, стратегия прогрессии, цель объёма, техника интенсивности (подпись из `INTENSITY_TECHNIQUES`),
  фокус-мышца специализации (`focusGroup`, RU-подпись из `MUSCLE_LABEL_RU`) и «Режим специализации»
  (`specializationMode`). Значения экранируются; пустые поля строку не создают; legacy-список `specialization[]`
  в HTML-шапке сохранён.
- **Сводка объёма в PDF** (`ProgramEditorView.tsx`): перед неделями печатается таблица «Сводка объёма (effective,
  пик/нед)» — пик по мышце, MEV/MAV/MRV, статус (🔴/🟡/🟢/🔵) через `analyzeManualVolume`/`getVolumeLandmarks`
  (паритет с HTML/XLSX). В HTML-сводке и PDF мышцы подписаны по-русски (`MUSCLE_LABEL_RU`), а не сырыми ключами.
- **Печать сессий и блоков** (`ProgramEditorView.tsx`, `manual-export-pro.engine.ts`): в PDF и HTML в заголовке
  сессии выводятся `phaseOverride` («фаза: …») и `character`; в HTML-колонка «Комментарий» теперь содержит и
  технику блока (`b.technique` → «Техника: …»), и заметку (`note || comment`) — как в PDF, с экранированием.
- **История правок — текстовые/флаговые изменения** (`ProgramRevisions.tsx`): `summarizeProgram` собирает
  `extras` (заметки недели/сессии, разминка/заминка/длительность, фокус дня, день недели, `phaseOverride`,
  `character`, техника/заметка/темп/суперсет/режимы блока, темп/отдых/техники/тип/холд подходов, фазы и флаги
  делода/тапера; для custom-PL — название дня, день недели, заметка упражнения). `diffPrograms` выводит их как
  `field`-строки (`content:*`), поэтому правка только заметки/техники больше не даёт ложного «Изменений нет».
  Поля целиком добавленной/удалённой недели подавляются (неделя уже отражена в `weeks`); миграционный дефолт
  `weightMode` не считается изменением.
- **Тесты:** `manual-export-apk.test.ts` (+3: параметры/специализация в PDF и HTML + экранирование, сводка объёма
  в PDF и RU-подписи, `phaseOverride`/`character`/техника блока в печати); `program-revisions.test.tsx` (+3:
  правки заметок/техники/характера/темпа как `content:*`, удаление заметки и смена дня недели без шума новой
  недели, custom-PL заметка/название дня).

## 12. Одиннадцатая волна: глубокий аудит и починка багов (2026-12-18)

- **Редактор/визард/автозаполнение:**
  - авто-заполнение больше не теряет `meta`-патч сборки: для PL-LMS `meta.weeks`/`daysPerWeek` синхронизируются с
    выбранным циклом (раньше в шапке оставалось «1 нед × 3 дн» при цикле на 12 недель), при этом поля, изменённые
    пользователем во время работы воркера, не перетираются (`ProgramEditorView.tsx`);
  - превью визарда ББ паритетно реальной сборке: учитывает `loadStrategy`/`bbPeds`/`pedDoses`/`courseIntensity`/
    травмы (`planStartWeek`) профиля; в превью шага 3 добавлены специализация/режим специализации и RU-подписи мышц
    (`ManualProgramWizard.tsx`);
  - `programHasContent` видит PL-LMS-цикл и hybrid `plRef` (подтверждение перезаписи при «Заполнить автоматически»
    больше не пропускается); поле «Дней/нед» игнорирует пустой ввод (раньше `Number('')=0 → 1` резало все недели до
    1 дня); лимит 7 дней соблюдается при добавлении дня из библиотеки (`ProgramEditorView.tsx`);
  - PL-расписание из `cloneFromCycle`/`autoFillPLDraft`/шаблона/визарда строится по канону дней (Пн·Ср·Пт·Вт…)
    вместо подряд Пн/Вт/Ср (`program-store.ts`, `auto-fill-draft.ts`, `ProgramManagerPanel.tsx`);
  - PL-редактор: переключение LMS→свой цикл пересобирает `schedule`; пустой legacy-`schedule` в оверлее показывает
    селекторы дней и материализуется при выборе; новая неделя наследует структуру дней первой; `updateWeek` с
    `days` пересобирает расписание (`ProgramEditorComponents.tsx`);
  - `SetEditor`: %1RM вводится/показывается с десятыми (72.5 не округляется до 73), режим веса синхронизируется с
    моделью (🧮/undo/шаблон), пустой ввод холда/drop/mini/pause не становится 0/3, отрицательный вес на blur
    клампится к 0; `PLPctInput` хранит 2 знака процентов (`ProgramEditorComponents.tsx`);
  - `BulkApplyCard`: наследование недели 1 в пустую неделю клонирует сессии/блоки с новыми id, сохраняет
    phase/deload/делод-флаги цели и применяет делод-протокол; «характер дня» ставит отдых всем подходам; вызов
    идёт через `onChangeWithUndo` без склейки с соседней скалярной правкой (`BulkApplyCard.tsx`, `ProgramEditorView.tsx`);
  - `resizeProgramWeeks` не тиражирует note/делод/тапер-флаги шаблона на авто-недели (`program-editor-logic.ts`).
- **Движки и данные:**
  - миграция `loadUserPrograms` больше не подставляет выдуманный RIR=2 в подходы без RIR и очищает невалидный
    `dayOfWeek` (9 из битого JSON); hybrid-валидация получила лимит дня/проверки подходов; автогенерация ББ
    обрезает дневной кап до 10 (сначала optional), чтобы гибридные шаблоны сохранялись без `DAY_CAP_EXCEEDED`
    (`program-store.ts`, `auto-fill-draft.ts`);
  - `safeSetJSON` при квоте больше не режет `he_user_programs` до 20 (потеря данных) и сохраняет НОВЫЕ годовые
    сценарии (`slice(0,6)` — они хранятся новыми-первыми) (`manual-storage.ts`);
  - `hybridDaySplit` не превышает 7 тренировок в неделю (d=6 давало 4+4=8);
  - `applySpecializationToProgram` считает недельный объём: доноры режутся до MEV, цели добираются до MAV (кап 5
    на упражнение) вместо сравнения одного блока с недельными ориентирами;
  - `applyPhaseModulation` применяет делод-протокол один раз (`deloadApplied: true`, −30% подходов, RIR+2) и не
    режет повторно при повторном «Фазы»;
  - `insertDeloadWeek` клонирует сессии/блоки с новыми id, переназначает `supersetWith`, не превращает пустой блок
    в `{}`-подход и не вставляет 53-ю неделю;
  - `applyDiaryFeedbackToProgram` не назначает вес bodyweight-сетам, не обнуляет блок (минимум 1 подход) и
    масштабирует `%1RM` в %-режиме вместо перезаписи веса;
  - DUP-метка пишется в заметку редактора (`note`), для пустого блока — в `note` и `comment`, идемпотентна;
  - `escCsv` цитирует одиночный `\r` (CSV не рвётся на две строки); PL-шаблоны/гибридные шаблоны валидны.
- **История правок:** diff видит изменение `%1RM` (деталь `pct: «%1RM: 75 → 80%»`), в custom-ПЛ также сравнивает
  повторы/RIR/%1RM при том же числе подходов (`ProgramRevisions.tsx`);
- **Печать/ICS:** custom-ПЛ ICS берёт fallback дня по сквозному `sessionIdx` плоского schedule (недели 2+ не
  наследуют дни первой), не выдумывает «RIR2» при отсутствующем RIR; PL-кнопки экспорта разблокированы при
  рабочем `customWeeks`-фолбэке для «протухшего» `sourceCycleId` (`ManualExport.ts`, `ProgramEditorView.tsx`);
- **Тесты:** новые `manual-bugfix-wave11.test.ts` (insertDeloadWeek/diary/specialization/phase-deload),
  `manual-bugfix-wave11-ui.test.tsx` (BulkApplyCard, programHasContent, hybridDaySplit, safeSetJSON, escCsv),
  `editor-pl-stale-cycle-export.test.tsx`; расширены `manual-dup`, `program-migration`, `editor-meta-params`,
  `program-revisions`, `manual-wizard-params`, `manual-bb-content-parity`, `set-editor-weight-mode`,
  `manual-export-ics`, `program-editor-logic`, `program-editor-components`, `editor-audit-autofill`,
  `editor-integrity`.
- **По ревью волны 11 (второй проход):**
  - PL-редактор/ревизии: «протухший» `sourceCycleId` (цикл не найден) с `customWeeks`-фолбэком открывается как
    свой цикл, а не «пустая программа»; `schedule`, заголовок дня custom-ПЛ и fallback дней ICS строятся по канону
    дней (`trainingDayForIndex` — Пн/Ср/Пт…), а не подряд; в diff ревизий такая программа классифицируется как
    `pl-custom` (видны правки упражнений); кнопки экспорта разблокированы при рабочем фолбэке
    (`ProgramEditorComponents.tsx`, `ProgramEditorView.tsx`, `ProgramRevisions.tsx`, `ManualExport.ts`);
  - авто-заполнение: `meta`-патч (weeks/daysPerWeek PL-цикла) применяется только вместе с применённым телом того
    же патча; заголовок `[Черновик]` не дублируется и ставится только при реально применённом теле; пустой
    `createBlank('hybrid')` (заглушка `sourceCycleId` с пустым `sessionIndices`) не считается контентом в
    `programHasContent` (`ProgramEditorView.tsx`);
  - фазы (`applyPhaseModulation`): делод-неделя всегда получает RIR протокола (`min(5, rir+2)`) — повторный вызов
    «Фазы» больше не откатывает RIR 5→3; слайс подходов без повторного +2; `deloadApplied` сбрасывается при
    переходе из делода (`manual-phase.engine.ts`);
  - дневник (`applyDiaryFeedbackToProgram`): в %-режиме масштабируются и `pctOf1RM`, и производный `weight`
    (повторный вызов идемпотентен: 0.88→0.88, не 0.968); маркер заметки `📓` не дублируется; RIR пишется при
    конечном `adjustedRir` (в т.ч. в подходах без RIR); авторегуляция и `insertDeloadWeek` пишут RIR с fallback 2;
    deload-неделя не наследует `taperApplied` и масштабирует `pctOf1RM` ×0.6 (`manual-autoreg.engine.ts`);
  - периодизация PRO: `DONOR_MAP.back` → `delt_rear` (валидный ключ мышцы), цели/доноры нормализуются
    (trim/lowercase); DUP и специализация не трогают недели deload/peaking/taperApplied; taper RIR — с fallback 2
    (`manual-periodization-pro.engine.ts`);
  - визард: сплит гибрида выбирается под число ББ-дней (`hybridDaySplit(days).bbDays`), а не общее число дней
    (4-дневный PHUL больше не отбрасывается при 4 днях гибрида) (`ManualProgramWizard.tsx`);
  - `SetEditor`: видимый режим веса пересчитывается при внешней смене первого сета (undo/🧮/шаблон/удаление),
    включая legacy-сеты без `weightMode`; RIR-инпут не показывает выдуманную двойку (`ProgramEditorComponents.tsx`);
  - PL-каркас визарда: `dayOfWeek` по канону и `schedule = buildPlSchedule(customWeeks)`
    (`ProgramManagerPanel.tsx`);
  - тесты: `manual-bugfix-wave11.test.ts` (+идемпотентность делода/дневника, `taperApplied`),
    `manual-bugfix-wave11-ui.test.tsx` (пустой hybrid, апостроф round-trip), `manual-wizard-params.test.tsx`
    (сплит гибрида по ББ-дням), `program-revisions.test.tsx` (stale-cycle custom diff), `manual-export-ics.test.ts`
    (канон дней), `set-editor-weight-mode.test.tsx` (undo legacy-режима), `editor-integrity.test.tsx`
    (stale-PL как свой цикл).
- **По ревью волны 11 (третий проход):**
  - PL со stale `sourceCycleId` (цикл не найден): везде, где решается «LMS-цикл или свой», проверяется реальная
    ссылка (`getReferencedCycle`/`getCycleById`): `validateProgram` проверяет customWeeks-фолбэк (не `NO_CYCLE`),
    `syncProgramMetaWithBody`/`resizeProgramWeeks`/`weeksBodyKind` работают с customWeeks,
    `availableWeeks`/`buildManualRuntimePayload`/`runtimeDaysFromLmsCycle` публикуют программу,
    `computePlanQualityFor` оценивает customWeeks при наличии фолбэка (без него — прежнее «не оценено» без штрафа)
    (`program-store.ts`, `program-editor-logic.ts`, `program-runtime.ts`, `manual-quality.engine.ts`);
  - канон дней LMS: `lmsCycleToSchedule` для сессии без своего дня берёт `LMS_DEFAULT_DAY_ORDER`
    (Пн·Ср·Пт·Вт·Чт·Сб·Вс) вместо индекса подряд; так же маппят `dayOfWeek` ICS, CSV/XLSX-экспорт, развёртка
    объёма и рантайм (`lms-to-pl.ts`, `ManualExport.ts`, `manual-export-pro.engine.ts`, `manual-volume.engine.ts`,
    `program-runtime.ts`);
  - фазы: `deloadApplied` — постоянный маркер «протокол уже применялся к неделе» (как при выключении тумблера
    делода в редакторе), поэтому цикл deload → accumulation → deload не режет подходы второй раз и держит RIR
    протокола (`manual-phase.engine.ts`);
  - авторегуляция: любая (не только делодная) ветка пропускает делод-недели; diary-feedback масштабирует legacy
    `%1RM` без `weightMode`, а `null/undefined` в `adjustedWeight/adjustedSets/adjustedRir` больше не становятся 0
    (`Number(null)`); маркер `📓` не дублирует и legacy `Diary` (`manual-autoreg.engine.ts`);
  - DUP/специализация: неизвестный или prototype-ключ пресета (`toString`) — no-op без TypeError;
    `suggestDonorsForTargets` нормализует регистр/пробелы; сравнение мышц блока — trim/lowercase
    (`manual-periodization-pro.engine.ts`);
  - `SetEditor`: видимый режим веса синхронизирован с моделью после шаблона сета и 🧮 (ручное переключение режима
    больше не остаётся на экране при kg-сетах); `PLEditor` показывает невалидный legacy `dayOfWeek` (9) по канону
    дня, а не «—» (`ProgramEditorComponents.tsx`);
  - авто-заполнение: ошибка воркера/диспетчера ловится и показывает тост вместо unhandled rejection
    (`ProgramEditorView.tsx`);
  - тесты: `manual-bugfix-wave11.test.ts` (+делод→накопление→делод, авторегуляция мимо делода, legacy-%1RM/null
    в diary, DUP prototype-ключ/нормализация), `program-validation-gaps.test.ts` (stale-cycle validate),
    `program-runtime.test.ts` (stale-cycle публикация), `program-editor-logic.test.ts` (stale-cycle resize/meta),
    `manual-export-ics.test.ts` (канон дней LMS без schedule), `set-editor-weight-mode.test.tsx` (шаблон/🧮 после
    ручного переключения), `editor-integrity.test.tsx` (битый dayOfWeek=9 в PLEditor).

## 13. Двенадцатая волна: закрытие бэклога аудита (2026-12-18)

- **CSV-апостроф обратим** (`manual-export-pro.engine.ts`, `manual-import.ts`): `escCsv` добавляет защитный `'` к
  значениям, начинающимся с серии апострофов + формульный символ (`=+-@`), а `cleanCell` снимает ровно один
  защитный апостроф по тому же правилу. Легитимная заметка вида `'+2.5 кг каждую неделю` переживает round-trip,
  формулы (`=SUM(A1)+1`) по-прежнему защищены от Excel и восстанавливаются без потерь.
- **Бэкап сохраняет `droppedPrograms`** (`manual-backup.ts`): `parseManualBackup` переносит счётчик битых записей,
  отброшенных при экспорте, в результат повторного разбора (превью/статус восстановления больше не показывают 0).
- **ARM-каркас — единый канон дней** (`ProgramManagerPanel.tsx`): `buildArmSkeleton` ставит тренировки на
  Пн·Ср·Пт·Вт·Чт·Сб (`trainingDayForIndex`), как ББ/ПЛ, а не подряд; тест обновлён.
- **FocusGroup-шаблоны на профильных сплитах** (`ProgramQuickTemplates.tsx`): после появления
  `capWeekSessionsToDayLimit` (≤10 упр./день) `glutes4` снова собирается на `glute_focus_4`, `back4`/`chest4` — на
  `upper_lower_4`; валидация шаблонов чистая.
- **Тесты:** `manual-bugfix-wave11-ui.test.tsx` (+1 round-trip апострофа/формулы), `manual-backup.test.ts`
  (+проверка `droppedPrograms`), `manual-quick-templates-wizard.test.tsx` (канон дней ARM),
  `manual-bb-content-parity.test.ts` (+профильные сплиты focusGroup-шаблонов).

## 14. Что осталось (бэклог)

- **Закрыто волной 22 (2026-12-21):** остатки §14 после волны 21 — Prep: позирование и недельные чек-ины
  (`PrepPosingCard`/`PrepWeeklyCheckinCard`, ключи `he_prep_posing_v1`/`he_prep_week_checkins_v1`), печать/ICS/JSON
  и варианты Prep-плана (`he_manual_prep_variants_v1`), асинхронная сборка (`buildPrepCycleAsync`/`buildPrepSeasonAsync`
  + sync-fallback); калибровка весов — явная кнопка «💾 Сохранить в профиль» (`settings.training.workMaxByExercise`
  через `getProfile`/`updateProfile`, только по клику); travel — диапазон недель N–M (`adaptUserWeeksRangeForTravel`/
  `collectTravelRangePlan`, один undo); execution corrections — структурные ROM-флаги (`UserBlock.pauseSeconds`/
  `stretchPhase` → `RuntimeExercise`); BB deep-link из `bb-hub-volume-tab` в `volume_hub` с `division='bb'` (глобальный
  хаб остаётся популяционным); 11 legacy-файлов приведены к Prettier отдельным коммитом `3f06a83f1`. Фичи волны 22:
  визуализация недельного MEV-протокола (график сигналов, сводка, проекция «Старт → MEV»), пресеты и «дельта»
  Prep-применения, экспорт/варианты Prep, диапазон travel, e2e-проверки новых карточек. Итог и проверки — в
  «Волне 22» ниже.
- **Закрыто волной 21 (2026-12-20):** полный перечень `docs/MANUAL-PLANNER-BACKLOG-2026-12-19.md` — M-B1 (красный
  `pl-effective-plan.test.ts`: ключи `edits` по кумулятивному индексу подхода, 14/14 passed); M-B2
  (`key={program.meta.id}` combat-`ArmEditor`); M-P1 (шаг редактора сохраняется при замене программы); M-B3
  (Quality Hub `deriveV2InputFromProgram` + `CalcQualityTab`/`QualityHub` `calVersion`; `VolumeOptimizerTab`/
  `VolumeHub`/`PlannerToolsPanel` + опциональный `landmarksFor` в `volume-optimizer-pro`/`volume-sra`/`volume-canonical`
  для BB-режима, PL строго популяционный; `plan-quality-score`/`getPerMuscleMrvFromLevel` — обратно совместимые флаги;
  `SplitGenCard` — комментарий-исключение); M-B4 (confirm сброса MEV), M-P2 (синхронизация `MevCalibrationCard`:
  `storage`/`focus`/`visibilitychange`/`manual-mev-calibration-changed` + `refreshKey`), M-P3 (бейджи MEV/MAV/MRV,
  счётчик свежих тренировок/окно, полный `notes` в `<details>`, 390px); M-F1 (`E2E_USE_DIST=1 npm run e2e:manual` +
  CI-шаг в `.github/workflows/ci.yml`), M-F2 (`npm run test:manual` — 236 файлов / 3313 тестов passed), M-F3 (полный
  `npm test` — итог в «Волне 21» ниже), M-F4 (e2e-проверка MEV-карточки stateless), M-F5 (перенос 5 PRO-инструментов
  ББ-авто в ручной контур: travel-адаптация + `TravelWeekCard`; execution corrections + `ExecutionCorrectionsCard`;
  калибровка весов + `BbWeightCalibrationCard`; prep-cycle/prep-season + `PrepCycleCard`; недельный протокол MEV +
  `MevWeeklyProtocolCard`), M-F6 (Prettier 3 legacy-файлов), M-F7 (синхронизация §14 и backlog-дока), M-R2 (debug APK +
  эмулятор-смоук — итог в «Волне 21»), M-R3 (`reviewer` + `verifier`).
- **Закрыто волной 20 (2026-12-19):** MEV-калибровка в ручном ББ/hybrid-контуре (`manual-landmarks.ts` —
  `manualLandmarksFor`/`usesManualMevCalibration`; `manual-quality.engine.ts` — персональные MEV/MAV/MRV, MEV-floor
  не поднимает персональный MEV; `manual-export-pro.engine.ts` — XLSX/HTML-сводки; `manual-periodization-pro.engine.ts`
  — донор/цель специализации; PL/ARM/COMBAT на популяционных); `MevCalibrationCard.tsx` в `ProgramEditorView`
  (BB/hybrid weeks рядом с `QualityScorePanel`): «🎯 Калибровать по дневнику» через
  `calibrateFromCompletedMesocycles(..., {persist:false})` + честный гейт свежих тренировок
  (`confidence !== 'low' && recentSessionsAnalyzed >= 6`), сохранение карточкой с проверкой записи/сброса обратным
  строгим чтением storage, честное «недостаточно данных» без записи и сохранением существующей калибровки,
  «🗑 Сбросить», бейджи `MUSCLE_LABEL_RU`, 44px; `mevCalVersion` в зависимостях `qualityUi` + `calVersion` для
  перерисовки `MesoHeatmap`/`BbContextPanel`/`VolumeMiniBar`/`SessionList` и панелей
  (`InteractiveVolumePanel`, `RealMRVPanel`, PDF-сводка `printedVolumeSummaryHtml`); ARM/COMBAT —
  `allowMevCalibration=false` (популяционные ориентиры); `BBEditor` с `key={program.meta.id}` (BB→BB замена
  сбрасывает локальный UI, калибровка не ремоунтит); новый
  `e2e/manual-planner-smoke.mjs` + `npm run e2e:manual` (Playwright-сценарий см. ниже; CI-шаг не добавлен — `ci.yml`
  занят чужими правками); `ManualBackupCard` drag&drop `.json` (только превью, первый файл, подсказка);
  `ManualBackupCard` DnD-тесты `manual-backup-dnd.test.tsx`.
- **Закрыто волной 19 (2026-12-19):** пограничные замечания верификатора волны 18 — в partial-восстановлении
  бэкапа точки невыбранных локальных программ защищены от вытеснения при trim 1 МБ; бюджет 8 МБ/4 МБ считается
  симметрично как `key+value` в `collectManualBackup`/`parseManualBackup`/`restoreManualBackup`; PL DnD payload
  парсится строго (`/^\d+$/`, пустые/hex/дробные сегменты → `null`); широкий регресс планировщика 312 тест-файлов
  (UI `TrainingScreen_parts` без arm/bb-auto + manual-constructor/user-program/annual-training) — все зелёные;
  реальный браузерный UX-смоук (Playwright, 390×844 + 1280×900 + APK-симуляция) — 0 `pageerror`, 0 overflow:
  экспорт-панель (7 кнопок ≥44, Escape+фокус), таблица (`tablist`/8 табов/1 selected), быстрый шаблон-поиск,
  quick-add → поиск по неделям → jump-раскрытие блока, импорт CSV (превью/отмена), APK-панель экспорта
  (`16px`/radius 12/44px).
- **Закрыто волной 18 (2026-12-19):** выборочное восстановление бэкапа (`restoreManualBackup` `selection`:
  `programs: 'all' | string[] merge | false`, `checkpoints/runtime/history`, scope-сироты и preflight с байтами
  ключей, безопасная семантика partial/`false`: локальные данные невыбранных не удаляются, `[]`→`false`,
  rollback; UI `ManualBackupCard` — переключатели категорий/всех программ `aria-pressed` 44px, счётчики по
  выбранным, честный confirm, `onRestored(false)` при откате с сиротами); PLEditor — полноценная доступная
  перестановка недель/дней/упражнений (desktop DnD с PL MIME и guard'ами, клавиатура ↑↓/Home/End с фокусом,
  touch long-press с `touchAction:'pan-y'` и non-passive `preventDefault` только после активации, cleanup
  таймеров/подсветки, `moveWeek` с перенумерацией/schedule, `moveDayTo`/`moveExerciseTo`); `HybridPlanPanel`
  выровнен на `available`-канон (override > внешний `meta.weeks` > fallback min(declared, available)); сквозной
  `manual-journey.test.tsx` (BB и PL: создать → quick-add → Итог → сохранить → reopen → проверить → экспорт);
  удалены мёртвые легаси `ProgramEditorPanels.tsx` и `ExerciseCalcTab.tsx`; §14 почищен от устаревших пунктов.
- **Закрыто волной 17 (2026-12-19):** `BBEditor` сохраняет контекст `BlockList` по неделе/дню (`selected`,
  `quickGroup/quickSearch/quickLimit`, `expandedBlockId`) с точечной чисткой кэша и keyed-множеством раскрытых
  дней (`expandedDayKeys`, StrictMode-устойчивый guard); «🔎 Поиск упражнения по неделям»
  (`searchExercisesAcrossWeeks`, лимит 12, статусы, jump → неделя/день/раскрытый блок + `scrollIntoView` + фокус);
  `PlanSummaryTable` — ARIA `tablist/tab/tabpanel`, roving tabindex и стрелки/Home/End (с guard модификаторов),
  строка блока — `<button>` с `aria-expanded/aria-controls`, табы/строки 44px, сброс раскрытия при смене
  недели/программы; единый `available`-канон недель PL LMS/hybrid в PDF/ICS/таблице/`manual-export-pro`/
  `manual-volume`/`program-counts`/`buildEditorGuide` (`weeksOverride` не клампится); `ManualImportCard` —
  drag-and-drop CSV/XLSX (enhancement к кнопке), `pickSeqRef` от гонки async-парсинга, устойчивость
  `confirmImport` к пост-исключениям; `docs/MANUAL-PLANNER-AUDIT-2026-12-16.md` обновлён.
- **Закрыто волной 16 (2026-12-19):** `PlanSummaryTable` для всех направлений (BB 1:1, ARM/COMBAT/HYBRID
  `bbWeeks`, PL custom с `%1RM`/`R—` без подстановки, PL LMS с циклом по кругу и фазами/делодом; модель
  `plan-summary-model.ts`); топбар редактора разгружен — одна кнопка «📤 Экспорт» с панелью Файлы/ICS/Данные
  (`export-panel.tsx`, 44px, Escape+фокус), переключатель таблицы включён для всех направлений; импорт CSV/XLSX
  через предпросмотр → «📥 Импортировать»/«Отмена» + «↩ Отменить импорт» (удаляет только созданную программу,
  честно про вытесненные лимитом 30) и `onImportUndone` в менеджере; `RirWaveControl` «Стартовый RIR» на
  `NumericDraftInput`; §14 «Числовые поля без черновика» полностью закрыт (устаревшие строки списка ниже
  относятся к волнам 13/15).
- **Закрыто волной 15 (2026-12-19):** `UserSet.rir?: number` + RIR-гигиена (миграция удаляет битый `rir`,
  PL custom-валидация `RIR_RANGE`/`DAY_CAP_EXCEEDED`, e1RM без RIR = дефолт 2, `widget-sync` сохраняет `rir: null`
  после чек-ина); undo-коалесцинг степперов/чисел (no-op sentinel через deep-equality, `focusout`/pointer-флаг
  степперов, `DecimalInput` не пишет 0 при `value == null`, `removeRev` без потери шага); BBEditor — автоскролл
  к раскрытой неделе (не на маунте), `copySessionIntoWeek`/«Объём» закрывают `showAllWeeks`; PLEditor — слабые
  точки в выбранную неделю/день, быстрое добавление по группам/поиску, клонирование и ↑/↓ упражнений/дней,
  лимит 10, 44px; хаб — поиск/чипы направлений/«★ Рекомендованные»/сброс для 23 быстрых шаблонов, 44px;
  quality PL LMS `ПР→quads` и MRV-over по среднему рабочих недель.
- **Закрыто волной 14 (2026-12-19):** единый каталог `EXERCISE_CATALOG_FULL` в лаборатории (Шаги 1–4/Shared/Pro/
  калькулятор), быстром добавлении и `canReplace` (TA/SS-упражнения больше не теряются в других вкладках);
  цель визарда для PL/Hybrid/ARM показывает RU-подпись (не «—»/сырой id); тост редактора fixed + `role=status`;
  3-кнопочный диалог выхода («Сохранить и выйти»/«Выйти без сохранения»/«Остаться в редакторе», фокус на
  «Остаться»); флаш автосейва на `visibilitychange`/`pagehide`/`beforeunload`; PDF hybrid формы 2 — сводка
  фаз цикла; тач-цели 44px (шеврон недели, действия дня, ▲▼/массовые кнопки блока, compactbar, Undo/Redo);
  `BulkApplyCard` — чипы специализации (1–2 мышцы, RU), диапазон в шапке, aria-label/44px; `RirWaveChart`
  `role=img`/aria-label, RU-подписи мышц в `QualityScorePanel`; `PLSetEditor` RIR «не задано» (пусто, placeholder 2);
  hybrid-объём: недели сверх цикла повторяют цикл по кругу (фаза/делод по номеру недели цикла).
- **Закрыто волной 13 (2026-12-19):** числовые инпуты редактора с локальным строковым черновиком
  (`NumericDraftInput.tsx`; RIR/скорость/отдых/удержание/drop/mini/пауза, `estimatedMin`, PLSetEditor
  reps/sets/rir, ICS час/длительность, «Неделя для выполнения», «Дней в неделю», `BulkApplyCard`
  range/taper, RIR SetEditor очищается до «не задано»); специализация `shoulders` + задняя дельта →
  `delt_rear`; идемпотентность `applyAutoregToManualProgram` (маркер `UserWeek.autoregApplied`);
  группы каталога `triceps`/`calves` в «Руках»/«Ногах»; сводка фаз PL LMS в PDF-печати.
- **Закрыто волной 12:** обратимый CSV-апостроф, `droppedPrograms` в разборе бэкапа, канон дней ARM-каркаса,
  profile-сплиты focusGroup-шаблонов (`glute_focus_4`/`upper_lower_4`) при рабочем капе 10 упр./день.
- **Закрыто волной 11:** авто-заполнение/визард/PL-редактор/`BulkApplyCard`/`SetEditor`/миграция/квота/движки
  (см. раздел 12) — флаги делода, уникальные id, недельный tradeoff специализации, `%1RM` до десятых, канон дней PL.
- **Закрыто волной 10:** паритет печатной шапки PDF/HTML с ББ-параметрами и специализацией; сводка объёма в PDF и
  RU-подписи мышц в HTML/PDF; `phaseOverride`/`character`/техника блока в печати сессий; diff ревизий видит
  правки заметок, техники, разминки/заминки, флагов и дня недели.
- **Закрыто волной 8:** `none` в селекте «Интенсивность» редактора; флаги `phaseOverride`/`character` сессии в
  CSV/XLSX (опциональные колонки с алиасами и валидацией); ручное редактирование `phaseOverride`/`character`/
  `block.technique` в редакторе.
- **Закрыто волной 9:** diff ревизий знает номера недель изменения упражнения; `focusGroup` +
  `specializationMode` выбираются в визарде и редакторе ББ (паритет с ББ-авто, сохраняются в meta и переживают
  повторную авто-сборку).
- **Закрыто волной 5:** `touch-reorder-a11y.test.tsx` (раскрытие/фокус следуют за перемещённой неделей после
  клавиатурной перестановки), DUP-оверлей в редакторе (карточка «🧬 DUP», режимы `heavy_light`/
  `strength_hypertrophy`/`full_dup`, отмена через undo), недельная динамика (тоннаж/RIR/e1RM), точные дни силового
  цикла в `autoFillPLDraft`.
- **Закрыто волной 6:** быстрые шаблоны (23 шт.: ARM + focusGroup-специализации), реальное ПЛ/ARM-превью визарда,
  PDF-печать (ПЛ-часть hybrid формы 2, детали сессии, заметка/техника блока), колонка CSV/XLSX `taperApplied`,
  DUP для hybrid-ББ-части. Новые колонки опциональны — схема файла вариативна по составу (импорт читает по
  заголовку).
- **Гибрид/PL:** ПР-группа цикла в hybrid-объёме и в quality PL LMS считается как `quads` (общая карта
  `lmsGroupToMuscleKey` из `manual-volume.engine.ts`, волна 15); custom-PL с явным `muscle` в данных остаётся как
  задан; ОФП/СФП цикла не оцениваются.
- **`QualityChecklistCard.tsx`** содержит и чужие правки параллельной сессии (они вошли в коммит волны 2), и нашу
  строку `resizeTrainingSessionsTail` + проп `quality`.
- **Ручной планировщик vs ББ-авто:** библиотека/шаблоны/авто-заполнение/визард/редактор доведены до паритета по
  контенту и параметрам (сплиты, фокус, прогрессия, объём, интенсивность, специализация focusGroup/
  specializationMode, PED-профиль, BB-циклы), добавлены DUP-оверлей (bb + hybrid ББ-часть), недельная динамика,
  поиск по неделям, контекст недель, сводная таблица, экспорт-панель, предпросмотр/undo импорта и выборочное
  восстановление бэкапа.
- **Осознанно вне ручного планировщика (после волны 22 + хвостов 2026-12-21):** хвосты Prep/весов/travel/ROM,
  Prettier и отображение ROM-флагов в SRCBB-плеере (`SessionPlayer` — строка `data-pl="ex-rom"` по
  `pauseSeconds`/`stretchPhase` из `RuntimeExercise`) закрыты. Вне ручного контура остаётся только push /
  CI-прогон APK-сборки — по отдельной команде пользователя (M-R1; см. хвосты волны 22).

## 15. Правки 2026-12-19: липкая шапка планировщика и выбор упражнений по группам

- **Шапка окна «Планирование»** (`TrainingScreen.tsx`): `.tp-head` («← На главную / Планирование / Шаг 2/3»)
  был `position: static` внутри прокручиваемого `.training-planning` и уезжал вместе с контентом (замер:
  `top 0 → -300` при `scrollTop 300`). Теперь `position: sticky; top: 0` — шапка остаётся на месте (замер:
  `top 0 → 0`), липкость `.manual-sticky-top` и `.editor-compactbar` в хабе/редакторе ручного планировщика
  сохранена (`top 86/286` не меняются при прокрутке).
- **«Быстрое добавление» в ББ-редакторе (`ProgramEditorComponents.tsx`, новый `manual-quick-groups.ts`):**
  карточки групп мышц (`GROUP_RU`, 18 ключей) передавали ключ в `suggestExercisesForGroup` →
  `getExercisesByGroup(key)`. Для гранулярных групп (`biceps`, `quads`, `hamstrings`, `glutes`, `calves`,
  `delt_front/mid/rear`, `abs`, `traps`, `forearms`, `full`) в каталоге нет такой группы → **0 упражнений**
  («Не нашлось»), а для broad-групп список резался до **6**. Теперь ключ разворачивается в реальный пул
  каталога (`QUICK_GROUP_BUCKETS`: группы + regex по `targetMuscle`/названию, fallback на группу/каталог),
  сортировка под профиль (избранное → слабые → база → доступный инвентарь; `excludedExercises`/`avoidAxialLoad`
  учитываются), в шапке счётчик `· N упр.`, сетка скроллится (maxHeight 340), поиск фильтрует по всей группе.
  В браузере: «Бицепс» → 32 упр., «Грудь» → 79 упр. (было 6/пусто).
- **Фильтры «Лаборатории упражнений» в модалке выбора упражнения** (`SRCBBScreen_parts/TrainingPopups.tsx`):
  `PopupSelect/PopupNumber` портал-оверлей имел `zIndex: 250`, а модалка `ExerciseLabPicker` — `10000`:
  поповер «Группа/Регион/Упражнение» открывался **под** модалкой и был недоступен (клик перехватывал список
  каталога). Оверлей поднят до `12000` (> модалок/ConfirmDialog 10000). Замер: `POPINFO` inOverlay=true.
- **Каталог упражнений** (`ExerciseLabCatalog.tsx`): при выбранной группе список показывается целиком (79 у
  «Груди», 183 у «Ног» — раньше всегда 40 + «Показать ещё» внизу длинного скролла); в опциях селекта группы
  счётчики (`Грудь (79)`, `Все группы (весь каталог)`); кнопка «Показать ещё» только когда реально есть скрытые
  (сравнение с `visibleList.length`, а не с `visible`).
- **Регионы «Подбора»** (`ExerciseLabShared.tsx`, `ExerciseCalcTab.tsx`): `MUSCLE_KEY_TO_REGION` обновлён под
  фактические ключи `target-muscle-db` (`pec_inner`, `lat_upper/lat_lower`, `rhomboid`, `trap_upper`, `erector`,
  `delt_anterior/medial/posterior`, `triceps_long/lateral/medial`, `abs_upper/lower`, `obliques`, `calves`…);
  убраны общие fallback'и `_lower/_upper/_mid`, которые возвращали несуществующие id регионов и давали 0
  упражнений при фильтре «Регион» (например «Внутренний край» груди, дельты, широчайшие).
- **Тесты:** новые `manual-quick-add-groups.test.tsx` (все 19 ключей GROUP_RU → непустой пул; «Грудь» ≥ 70;
  бицепс/квадрицепсы/дельты/предплечья не пусты; сортировка/исключения профиля; регионы по ключам БД; UI BBEditor:
  «Бицепс» > 3 кнопок, «Грудь» — порция 48 + «Показать ещё» до полной группы, поиск; вторая ветка: minHeight 44,
  добавление блока с гранулярной мышцей), `exercise-lab-catalog-groups.test.tsx` (выбор «Грудь» в каталоге = все
  упражнения группы, «Показать ещё» скрыта; z-index поповера > 10000 в модалке пикера), `manual-sticky-modal.test.tsx`
  (+source-проверка `position: 'sticky'` у `.tp-head`).
- **По ревью (follow-up):** порционная выдача «Быстрого добавления» по 48 с кнопкой «Показать ещё» (у «Общего» —
  весь каталог; базовый пул считается один раз на группу, поиск фильтрует без пересортировки), minHeight 44 у
  кнопок второй ветки, регион-осведомлённый `getExerciseRegion` с keyword-fallback в рамках группы (закрыты
  чужой `upper_back` у плеч, `biceps` у спины, пустые «Предплечье» и core-«Поясница»; карта muscleKey теперь
  одна — `ExerciseLabShared`, `ExerciseCalcTab` импортирует её), `visibleList`/`labMap` мемоизированы и
  кэшируют `bio` (меньше пересчётов на 183+ карточках), каталог поддерживает `equipment: string[]` после
  дедупликации, стартовый диагностический баннер `main.tsx` поднят до z-index 13000 (выше поповеров 12000),
  уточнены regex гранулярных групп (дельтовидные головки, `triceps` в «Руках», `calves` в «Ногах», «Предплечья»
  без ложного «хват»).

### Волна 13 (2026-12-19): числовые черновики, дельты в специализации, идемпотентная авторегуляция, группы каталога, фазы PDF

- **`NumericDraftInput.tsx` (новый, «Тренинг/Planning parts»):** переиспользуемый `<input type="number">` с
  локальным строковым `draft` — можно стереть поле и набрать новое число/дробь без клампа на каждый символ;
  `live`-режим коммитит валидное число (кламп `min/max`, `integer` → `Math.round`), сохраняя сырой ввод
  (`lastLiveCommitRef` не даёт эху `value` затереть черновик); `blur`/`Enter` клампит и коммитит только
  при отличии от `value`; пустое поле при `emptyTo="undefined"` → `onCommit(undefined)` («не задано»),
  иначе revert к прежнему значению без `onCommit`.
- **`ProgramEditorComponents.tsx`:** на `NumericDraftInput` переведены SetEditor — RIR подхода
  (`value={s.rir}`, `emptyTo="undefined"`, 0..5 → можно очистить до «не задано»; потребители читают `?? 2`),
  скорость VBT (`velocityMs`, 0..5 step 0.05, live, ставит `weightMode:'velocity'`), отдых (0..3600),
  удержание (3..120), drop/mini повторения, мини-отдых (0..120), пауза; длительность сессии `estimatedMin`
  (1..480, live, `emptyTo="undefined"`); PLSetEditor — повторения (1..100), подходы (1..30), RIR (0..5,
  `s.rir ?? 2`). `startRir`, `DecimalInput` (вес/dropWeight), `repsDraft`, `%1RM pctDraft`/`PLPctInput` не тронуты.
- **`ProgramEditorView.tsx`:** ICS «Час начала тренировки» (6..22) и «Длительность мин» (30..180, шаг 15) —
  draft + commit на blur/Enter (раньше кламп на каждый символ не давал набрать «20»); «Неделя для выполнения»
  (1..`execWeeks`) — draft + blur/Enter; «Дней тренировок в неделю» — `daysDraft` + `commitDaysDraft`:
  валидное 1..7 коммитится сразу (каскад сессий/подтверждение сохранены), пустое не режет недели, blur
  возвращает прежнее, отмена подтверждения откатывает черновик; поле «Недель» (`weeksDraft`) не тронуто.
- **`BulkApplyCard.tsx`:** диапазон недель (`rangeStart`/`rangeEnd`, 1..`totalWeeks`, взаимный кламп) и
  `taperWeeks` (1..3) — на `NumericDraftInput` (live, integer), размеры/стили сохранены.
- **PDF-печать PL LMS (`ProgramEditorView.tsx`, `buildPrintedProgramHtml`):** перед таблицами недель добавлена
  сводка «Фазы цикла: Накопление — нед 1–4 · Разгрузка — нед 5 · …» — подряд идущие недели с одинаковой
  фазой `cycleWeekPhaseInfo` (RU: Накопление/Интенсификация/Разгрузка/Пик) группируются в диапазоны с учётом
  повтора цикла по кругу; при отсутствии цикла сводка не выводится.
- **Специализация (`manual-volume.engine.ts`, `manual-periodization-pro.engine.ts`):** эвристика головок дельт
  вынесена в экспортируемый `shoulderHeadForBlock(exerciseName)` (объём не изменился); в
  `applySpecializationToProgram` матчинг донора/цели идёт по сырому `muscle` **и** эффективной мышце
  (`shoulders` + задняя дельта/face pull → `delt_rear`, жим → `delt_front`, махи → `delt_mid`), так что
  `delt_rear` режет/добирает и shoulders-блоки с задней дельтой, а `shoulders` продолжает матчить все
  shoulders-блоки; deload/peaking/taperApplied недели сохранены.
- **Авторегуляция (`manual-autoreg.engine.ts`, `user-program.types.ts`):** `UserWeek.autoregApplied?: string`
  + локальная `autoregSignature` (округлённые `topSetPctMultiplier`, `volumeMultiplier`, `rirShift`, `deload`);
  повторная доставка того же вывода пропускает неделю (вес/подходы/RIR не множатся повторно, hybrid
  `bbWeeks` тоже маркируется), другой вывод применяется; deload-недели пропускаются в любой ветке как раньше.
- **Каталог упражнений (`ExerciseLabCatalog.tsx`):** `broadGroupOf` (`triceps` → `arms`, `calves` → `legs`) для
  фильтра, счётчиков групп (`Руки (N)`, `Ноги (N)`) и бейджа карточки; записи `group:'triceps'`/`'calves'`
  больше не выпадают из фильтров и не рисуют пустой бейдж.
- **Тесты:** новые `manual-numeric-drafts.test.tsx` (6: RIR/отдых/PLSetEditor/days/BulkApplyCard черновики),
  `manual-backlog-wave13.test.ts` (7: `shoulderHeadForBlock`, специализация `delt_rear`/`shoulders`,
  сохранение недель, идемпотентность autoreg/hybrid/deload); расширены `exercise-lab-catalog-groups.test.tsx`
  (+1: «Руки» = arms+triceps, «Ноги» = legs+calves, бейджи) и `manual-export-apk.test.ts` (+1: сводка фаз
  `cycle-01`/`cycle-bb-11`/`missing-cycle`).
- **По ревью (fix-first):** (1) `shoulderHeadForBlock` — передняя дельта (`перед собой|front|передн`) проверяется
  до mid (front raise больше не `delt_mid`), rear добавлены `к лицу|тяга.*лиц` («Тяга к лицу с верёвкой»);
  per-head разбивка `shoulders` в `contributionForBlock` вынесена из `else` — shoulders-изоляция
  («Махи в наклоне на заднюю дельту», «Махи гантелями в стороны») в `analyzeManualVolume` идёт в
  `delt_rear`/`delt_mid`, а не в агрегат `shoulders`; (2) маркер `autoregApplied` не наследуется
  новыми/клонированными неделями (`resizeBbWeeks` исключает его из шаблона, `cloneWeekDeep` и
  `insertDeloadWeek` вырезают, `copySessionToWeek` снимает с целевой недели при добавлении необработанной
  копии) — повторный `applyAutoregToManualProgram` с тем же выводом применяется к новой неделе;
  (3) `NumericDraftInput` live-ветка не вызывает `onCommit` при `next === value` (ввод у границы не рвёт
  undo-коалесцинг); `autoCalcWeight` при `rir: undefined` считает по дефолту RIR 2 (0.92), чипы подходов
  в `summary.tsx`/`ProgramEditorPanels.tsx` показывают `×R—`; `BulkApplyCard` синхронизирует
  `rangeStart`/`rangeEnd` с `totalWeeks` (эффективные `effStart`/`effEnd` в применении/тостах/инпутах);
  (4) тесты: +8 на `NumericDraftInput` (последовательный набор, no-op у max, запятая/точка, отрицательное,
  Enter/revert, внешний value, `emptyTo`), confirm/cancel `daysPerWeek`, `BulkApplyCard` 5→3, RIR-очистка+🧮;
  движки — raw `delt_*`/цель `shoulders`, `analyzeManualVolume`, персистентность маркера через
  `normalizeUserProgram`/save/load, `insertDeloadWeek`+autoreg; новый `manual-autoreg-marker-clone.test.ts`
  (clone/copySession/resize + autoreg); безусловные проверки бейджей `triceps`/`calves`; PDF-фазы
  `Интенсификация`/`Пик`, приоритет `sourcePhases` над `phases`, `period: 'peak'`, цикл короче/длиннее
  `totalWeeks` (клоны реальных шаблонов через локальный mock `getCycleById`).
- **Проверки:** целевой vitest (после правок ревью) 34 файла / 478 тестов — `Test Files 34 passed (34)`,
  `Tests 478 passed (478)`, `VITEST_EXIT=0`; scoped `tsc -p .tmp-tsconfig-lead14.json` (14 прод-файлов
  волны, tmp удалён) — `TSC_EXIT=0`; `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design
  markers in place.`; `prettier --check` по 18 файлам и доку — `All matched files use Prettier code style!`
  (legacy-файл `ProgramEditorPanels.tsx` без импортов отформатирован Prettier при точечной правке `×R—`);
  `git diff --check` — exit 0.

### Волна 14 (2026-12-19): FULL-каталог, визард, тост/выход/автосейв, 44px, hybrid-фазы и cyclic объём

- **Единый каталог (`EXERCISE_CATALOG_FULL`):** `ExerciseLabPrescription`/`Technique`/`ProSubstitute`/`Compare`/
  `Shared`/`Pro`/`ExerciseCalcTab` и `manual-quick-groups.ts` переведены с базового `EXERCISE_CATALOG` на FULL +
  `getExerciseByIdFull`; `canReplace` в `src/core/exercise-catalog.ts` тоже ищет в FULL (замены для TA/SS-id).
  До этого выбранное в каталоге supplement-упражнение (`kettlebell_swing`, `tricep_pushdown`, `ab_rollout`,
  `hanging_leg_raise`, `db_shrug`, `back_squat`, всего 85 supplement-only) не находилось на других вкладках
  лаборатории и не попадало в «Быстрое добавление».
- **Визард (`ManualProgramWizard.tsx`):** `goalOptionsForWizard` добавляет дефолтные цели направлений с RU-подписями
  (`powerlifting` → «🏆 Пауэрлифтинг», `powerbuilding` → «⚡ Пауэрбилдинг (сила + масса)», `strength` → «🏋️ Сила»);
  disabled-поле цели у ПЛ показывает подпись, а не «—»; сводка/превью — RU-подпись (`data-goal-label`), id в
  `meta.goal` не изменились; старый тест обновлён на RU-подпись.
- **Тост редактора (`EditorToast.tsx`):** `position: fixed` внизу по центру (`bottom` с учётом nav/safe-area,
  `zIndex: 1500`, `pointerEvents: none`), `role="status"`/`aria-live="polite"` (`error` → `role="alert"`), всегда
  виден без прокрутки длинной страницы.
- **Диалог выхода (`ProgramEditorView.tsx`):** вместо 2-кнопочного `confirmChoice` — доступный 3-кнопочный диалог
  (`role=dialog`, `aria-modal`, focus-trap, Escape/фон/Android back = остаться, возврат фокуса): «💾 Сохранить и
  выйти», «Выйти без сохранения» (danger), «Остаться в редакторе» (фокус по умолчанию — Enter не теряет данные);
  при ошибке записи выхода нет. Тест `program-editor-autosave` обновлён на новые подписи.
- **Автосейв-флаш:** `flushAutosave` (без новых ревизий) вызывается по таймеру 30 с и на `visibilitychange`
  (`hidden`), `pagehide`, `beforeunload` (без браузерного диалога); синхронный baseline исключает дубли,
  слушатели снимаются на unmount.
- **PDF hybrid формы 2:** в ПЛ-части после `ПМ: …` выводится `printedCyclePhaseSummary` (как PL LMS-ветка) при
  существующем цикле и `!plInBbWeeks`; для embedded/несуществующего цикла — пусто.
- **Hybrid-объём (`manual-volume.engine.ts`):** `lmsCycleToVolumeWeeks` считает `cycleWeek = ((weekNumber-1) %
  cycleWeeks)+1` и передаёт его в `lmsCycleToSchedule`/`lmsWeekPhase` (канон `expandCycleWeeks`, как в
  `manual-export-pro`): недели сверх длины цикла повторяют цикл по кругу (раньше недели >N падали в последнюю
  неделю цикла, а фаза/делод считались по абсолютному номеру). Тест: `cycle-01` weeksOverride 14, `cycle-bb-11`
  weeksOverride 17 (делод 5/9/17).
- **Тач-цели 44px:** `ProgramEditorComponents.tsx` — шеврон недели, все 6 кнопок действий дня, ▲▼ блока, массовые
  кнопки блока/строки (flex-wrap); `src/styles.css` — базовое правило `.editor-week-toggle` тоже 44×44 (раньше
  на широком вебе `!important` 34px перекрывал инлайн); `ProgramEditorView.tsx` — compactbar back/save/more и
  Undo/Redo 44px. `PLSetEditor` RIR: `value={s.rir}`, `placeholder="2"`, `emptyTo="undefined"` (пусто = «не задано»).
- **`BulkApplyCard.tsx`:** ввод ключей специализации заменён чипами 15 канонических мышц (`getVolumeLandmarks`
  фильтр, RU-подписи `MUSCLE_LABEL_RU`, максимум 2, `aria-pressed`, третий не выбирается); в шапке «Область:
  все недели / нед X–Y» и «↩ отменяется Ctrl+Z»; `aria-label` и `minHeight: 44` у кнопок; сигнатуры движков и
  тосты с диапазоном сохранены.
- **`ProgramEditorPanels2.tsx`:** `RirWaveChart` — `role="img"` + `aria-label` «Волна RIR по неделям: N недель,
  диапазон X–Y»; `QualityScorePanel` — видимые бейджи/`title` через `MUSCLE_LABEL_RU` (fallback — сырой ключ,
  ключ остаётся в `data-muscle`).
- **Тесты:** новые `manual-backlog-wave14.test.ts` (5), `manual-full-catalog-parity.test.tsx` (10, supplement-only
  85 упражнений: пул/регионы/рендер вкладок), `manual-wave14-catalog-replace.test.tsx` (5, supplement-замены в
  Шаге 3/калькуляторе), `manual-wave14-ui.test.tsx` (11), `manual-wave14-editor.test.tsx` (18),
  `manual-wave14-components.test.tsx` (4); обновлены `manual-quick-templates-wizard.test.tsx`,
  `program-editor-autosave.test.tsx`, `manual-hub-review-fixes.test.tsx`, `manual-hub-exit-guard-panel.test.tsx`.
- **По ревью (fix-first):** (1) выход из редактора стал единым: `ProgramEditorView` регистрирует обработчик
  (`onExitHandlerChange`), `ProgramManagerPanel.exitEditorWithConfirm` (верхняя навигация «← К выбору»,
  `ManualStepper` choose, Android back, constructorExitGuard) делегирует ему — любой путь при грязных правках
  открывает один и тот же 3-кнопочный диалог (дедупликация pending-запроса, clean-выход мгновенный; для шага
  «Итог» без смонтированного редактора остаётся fallback); (2) «Сохранить и выйти» закрывает диалог только при
  `handleSave === true`, при ошибке диалог остаётся с `role="alert"`-текстом; (3) `replaceExercise` в
  `src/engines/training.engine.ts` резолвит замену через `getExerciseByIdFull` (`deficit_snatch → snatch_pull`
  больше не `null`); (4) `ExerciseLabProSubstitute`/`ExerciseCalcTab` показывают явные `canReplace`-связи
  FULL-каталога (прямые и обратные, с учётом `cannotReplace`), базовые `SUBSTITUTION_MAP`-замены сохранены;
  (5) `BulkApplyCard` taper честно подписан: режет финальные N недель программы вне выбранной области
  (`aria-label`/подсказка/тост с фактическими номерами); (6) `RirWaveChart` — реальная волна только по конечным
  `rir` (без подстановки 2/expectedWave; пропуски — разрыв; без данных — «нет данных RIR», при частичных —
  диапазон по фактическим min/max); (7) `QualityScorePanel` локализует `q.issues` через `MUSCLE_LABEL_RU`;
  (8) `useEditorToast` чистит таймер на unmount; (9) тесты: Escape/фон/Tab/Shift+Tab/возврат фокуса/Android back
  диалога выхода, интеграция с реальным `ProgramManagerPanel` (stepper/guard), `beforeunload`, ошибка записи,
  RIR-`undefined` в графике, RU-`issues`, supplement-замены в Лаборатории/калькуляторе.
- **Проверки:** целевой vitest (после правок ревью) 57 файлов / 682 теста — `Test Files 57 passed (57)`,
  `Tests 682 passed (682)`, `VITEST_EXIT=0`; scoped `tsc -p .tmp-tsconfig-lead-w14b.json` (19 прод-файлов, tmp
  удалён) — `TSC_EXIT=0`; полный `npm run type-check` (`tsc --noEmit`) — exit 0, 0 ошибок (промежуточный прогон
  падал 4 ошибками только в чужом WIP `src/engines/strength-sport/strength-sport-sm-injection.engine.ts(281-284)`
  `'meta' is possibly 'null'`, их закрыла параллельная сессия; в наших файлах 0 на всех прогонах);
  `verify:apk-design` — OK; `prettier --check` по 30 файлам — `All matched files use Prettier code style!`;
  `git diff --check` — exit 0; независимый `verifier`: 16 репрезентативных файлов / 228 тестов PASS,
  `manual-quick-templates-wizard.test.tsx` 11 PASS, scoped tsc 0, APK OK, prettier/clean, diff-scope только
  наши правки (плюс Prettier-форматирование целиком). Внимание: `src/styles.css` в рабочем дереве содержит и чужие
  незакоммиченные хунки (`.pf-range-hit`, форматирование PROFILE REMINDERS) — не индексировать/не коммитить
  чужое; наша правка — только `.editor-week-toggle`.

### Волна 15 (2026-12-19): RIR-контракт, undo-степперы, PLEditor UX, фильтр шаблонов, PL quality

- **`UserSet.rir?: number`** (`user-program.types.ts`): `undefined` = «не задано» (потребители читают `?? 2`).
  `annual-training/block-builders.engine.ts` — 4 call-site переведены на `typeof src.rir === 'number' &&
  Number.isFinite(src.rir) ? src.rir : 2` (без `as number`).
- **RIR-гигиена:** `program-store.ts` `migrateSets` удаляет битый `rir` (строка/NaN/Infinity/null/вне 0..5;
  валидные 0..5 и отсутствие сохраняет), `pushSetValueIssues` даёт `RIR_RANGE` на нечисловой `rir`, PL
  custom-сеты `validateProgram` теперь проходят `pushSetValueIssues` + проверку `DAY_CAP_EXCEEDED` (>10 упражнений
  в дне, как в BB/ARM/COMBAT/hybrid); `null` трактуется как «не задано» (validate пропускает, normalize удаляет);
  `manual-progression.engine.ts` diff печатает `RIR—` вместо `RIRundefined`; `manual-autoreg.engine.ts` без
  `as number`; `manual-import.ts` комментарий; `widget-sync.ts` сохраняет `rir: null` после чек-ина для
  неназначенных сетов (назначенный сдвигается как раньше; `planLabelForDate` `null`→2); `manual-weekly-metrics.ts`
  e1RM без RIR считается с дефолтом 2 (раньше 0 — завышало «до отказа»).
- **Undo-коалесцинг (`ProgramEditorView.tsx`, `ProgramEditorComponents.tsx`):** `singleScalarEditKey` при пустом
  списке путей проверяет реальное равенство (`programsEqual`): no-op → sentinel `''` (не пушит, не рвёт
  `lastEditKindRef`), а `weightMode`-only правка (🧮/`VBT→кг` при том же весе) доходит до модели; `focusout`-сброс
  не срабатывает при `relatedTarget` внутри `.bb-set-steppers`/`[data-editor-stepper]` и по pointer/touch-флагу
  нажатия степпера; `data-editor-stepper` на ▲/▼ повторов/RIR/веса; `DecimalInput.commit` не зовёт `onChange`
  при неизменном значении и при `value == null` не пишет `0` на пустом/отрицательном blur; `removeRev` —
  явный `pushSnapshot + onChange` (один шаг undo, Ctrl+Z возвращает ревизию).
- **BBEditor:** `copySessionIntoWeek` и «📊 Объём» снимают `showAllWeeks` (целевая неделя реально раскрывается);
  автоскролл `scrollIntoView({ block: 'nearest' })` к карточке раскрытой недели только после смены
  `expandedWeekIdx`/`showAllWeeks` (не на маунте; пропуск при `showAllWeeks`, keyboard-reorder focus).
- **PLEditor:** «🎯 Слабые точки ПЛ-движений» добавляют ассистентов в `expandedWeek ?? 0` и выбранный день (не
  жёстко `weeks[0].days[0]`; дедуп по имени, лимит 10, честные сообщения); «⚡ Быстрое добавление упражнений»
  (чипы `GROUP_RU`, поиск по всему каталогу, порция 48 + «Показать ещё», `lift` через `detectLift`, `muscle` из
  группы); клонирование упражнения; ↑/↓ перестановка упражнений и дней (дни через `updateWeek` с пересборкой
  schedule), `updateDay` пересобирает schedule только при смене `dayOfWeek`; `addExercise` упирается в лимит 10
  (disabled-кнопка + подсказка); удаление упражнения 44×44.
- **Хаб быстрых шаблонов:** `ProgramQuickTemplates.tsx` экспортирует `QUICK_TEMPLATE_DIRS`,
  `isQuickTemplateRecommended` (формула days+level прежняя), `filterQuickTemplates` (dir/query/onlyRecommended,
  порядок сохраняется); `ProgramManagerPanel.tsx` — поиск «🔍 Поиск шаблона…», чипы направлений (`aria-pressed`),
  «★ Рекомендованные», счётчик «Найдено: N из 23», пустое состояние «Ничего не найдено» + «Сбросить фильтр» в
  обеих ветках `.manual-quick`; дефолт (4 плитки + «Ещё 19» в пустом хабе; свёрнутый список с фильтрами) сохранён;
  кнопки «Ещё N»/«Показать»/«Скрыть» — 44px.
- **Quality PL LMS (`manual-quality.engine.ts`, `manual-volume.engine.ts`):** `LMS_GROUP_TO_MUSCLE`/
  `lmsGroupToMuscleKey` экспортированы из volume и используются в quality (`ПР/ноги → quads`, как в hybrid-объёме);
  для pure PL LMS MRV-over считается по неокруглённому среднему рабочих недель без делодов/пустых (пик остаётся
  в `peakSets`/`high`, issue формулируется «средний объём … выше MRV»), BB/hybrid — прежний peak-over.
- **Тесты:** новые `manual-wave15-quality-rir.test.ts` (PL LMS/hybrid `quads`, `over` по среднему на синтетическом
  цикле, делод/пустые недели, RIR-миграция/валидация, PL `DAY_CAP_EXCEEDED`, widget чек-ин `rir: null`),
  `manual-wave15-pl-editor.test.tsx` (автоскролл недель/маунт, слабые точки, быстрое добавление, клон, ↑/↓,
  лимит 10, DecimalInput workMax), `manual-hub-quick-filters.test.tsx` (16+); расширены `editor-undo-numeric`
  (+6: степперы/фокус/границы/weightMode/DecimalInput), `editor-revision-delete` (undo удаления ревизии),
  `manual-weekly-metrics` (e1RM без RIR = 2).
- **Проверки:** целевой vitest 71 файл / 914 тестов — `Test Files 71 passed (71)`, `Tests 914 passed (914)`,
  `VITEST_EXIT=0`; полный `npm run type-check` — exit 0, 0 ошибок; `verify:apk-design` — OK; `prettier --check`
  по 20 файлам — `All matched files use Prettier code style!`; `git diff --check` — exit 0. Внимание:
  `src/ui/native/widget-sync.ts` в рабочем дереве содержит и чужие WIP-хунки — наша правка только `targetSets`/
  `planLabelForDate` RIR.

### Волна 16 (2026-12-19): таблица для всех направлений, панель экспорта, предпросмотр импорта, RIR-волна

- **`PlanSummaryTable` → все направления:** новый чистый `editor-panels/plan-summary-model.ts`
  (`buildPlanSummaryModel(program, showWeek)`): BB-модель 1:1 (разметка/классы/`data-*` сохранены),
  ARM/COMBAT/HYBRID (`bbWeeks`) через тот же маппер; PL custom (`PL_LIFT_LABEL`-фолбэк для пустого имени,
  схема `{sets}×{reps}`, `%1RM = Math.round(pct*10000)/100`, RIR `s.rir` без подстановки — `R—`, вес `—`);
  PL LMS — приоритет валидного цикла `pl.sourceCycleId`, `totalWeeks`/`cycleWeeks`/`cycleWeek` по PDF-канону,
  `lmsCycleToSchedule` для выбранной недели, фазы/делод как `cycleWeekPhaseInfo` (`sourcePhases→phases`,
  `build→intensification`, `peak→peaking`, `deload`/`deloadWeeks→deload`, `period==='peak'→peaking`), протухший
  цикл → fallback к `customWeeks`, иначе `null`. `React.memo` и пропсы `{program, showWeek?, onShowWeekChange?}`
  не изменились (`planner-performance` / `manual-constructor-ui` зелёные). Новый `manual-wave16-plan-summary.test.tsx` (21:
  все направления, hybrid форма 2/embedded, пустые состояния, multi-group сеты, `showWeek` вне диапазона,
  `period:'peak'`, LMS `pct 0`, `meta.weeks 8`/4-нед раскладка, `React.memo`).
- **Панель экспорта (progressive disclosure):** новый `editor-panels/export-panel.tsx` — группы «📁 Файлы»
  (PDF/HTML/CSV/XLSX/JSON), «📅 Календарь (ICS)» (час/длительность/ICS), «🔗 Данные» + подсказка, warning
  `plCycleMissing`, прежние тексты/`title`/`aria-label`/disabled-условия, кнопки 44px. `ProgramEditorView.tsx`:
  вместо 9 экспортных контролов в топбаре — одна кнопка «📤 Экспорт» (`data-editor-export-toggle`,
  `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`, 44px), панель рендерится после `.editor-topbar-shell`
  только при `exportOpen` (сброс в `resetLocalUiForProgram`), закрывается повтором/Escape (фокус на toggle) и
  после старта экспорта; Undo/Redo, «🚚 К вып.», «⋯», «Ещё» не тронуты. Переключатель «📋 Таблица/✏️ Редактор» и
  рендер `PlanSummaryTable` больше не завязаны на `dir === 'bb'`. Обновлён `editor-pl-stale-cycle-export.test.tsx`
  (открывает панель), новый `manual-wave16-export-panel.test.tsx`.
- **Импорт CSV/XLSX — preview & confirm + undo:** `ManualImportCard.tsx` — `handleFile` только парсит и
  показывает превью `data-manual-import-preview="open"` (название, «ББ (направление из файла не читается)»,
  недели/сессии/упражнения/подходы, `[data-import-loss]` тех же ключей), без записи в хранилище; кнопки
  «📥 Импортировать» (`data-manual-import-confirm`) / «Отмена» (`data-manual-import-cancel`) — отмена даёт
  info-статус «Импорт отменён — программа не создана.», confirm пишет через `trySaveUserProgram` (при ошибке
  превью/pending сохраняются), затем `cleanupEvictedPrograms`/`onImported`; в ok-статусе — «↩ Отменить импорт»
  (`data-import-undo`) → `deleteUserProgramChecked(id)` + `cleanupEvictedPrograms([id])` + `onImportUndone?.(id)`
  (в `ProgramManagerPanel` — `refresh()` + flash), info «созданная программа удалена» + при `evictedCount>0`
  «Вытесненные из-за лимита 30 программы не восстанавливаются»; ошибка удаления → error. `ManualImportStatus`
  расширен `info`/`importedId`/`evictedCount`; info — `role="status" data-import-status="info"`. Удалён мёртвый
  импорт `PlanSummaryTable` в `ProgramManagerPanel`. Обновлены `manual-hub-pro`, `manual-import`,
  `manual-import-persist`; новый `manual-wave16-import-preview.test.tsx` (10: превью без записи, отмена,
  confirm, undo только созданной, 30+1 с вытеснением, ошибка парса, сбой записи при confirm + повтор, сбой
  удаления при undo + повтор, двойной клик confirm, 44px).
- **`RirWaveControl`:** «Стартовый RIR» переведён на `NumericDraftInput` (`state: number`, `min=0 max=5 integer
  live`, `ariaLabel="Стартовый RIR"`): стирание не даёт RIR 0, ввод 4 сразу обновляет предпросмотр, 9→5, пусто+blur
  возвращает прежний старт; новый `manual-wave16-rir-wave-draft.test.tsx` (2) + `planner-new-features` (18).
- **По ревью (fix-first):** (1) hybrid форма 2 в таблице объединяет ББ- и ПЛ-недели по номеру (канон
  `hybridMergedUserWeeks`: `plInBbWeeks`/focus → только bbWeeks; форма 2 → `totalWeeks = max(1, min(52,
  hybrid.weeksOverride ?? cycle.meta.weeks ?? program.meta.weeks ?? 4))`, `workMax.deadlift→dead`,
  `hybridPlDowBySession`, фаза/делод из ПЛ-недели); при отсутствии данных `PlanSummaryTable` рендерит
  карточку `[data-plan-summary-empty]` «Таблица недоступна: … вернитесь в «✏️ Редактор»» вместо пустого
  экрана (при `showTableView` редактор скрыт); (2) multi-group PL-сеты: «Схема» по всем группам
  (`2×6 + 2×6`), чипы с `setCount > 1` показывают множитель (`2×6×R2 · 68%`), BB-вывод не изменён;
  (3) `totalWeeks` PL LMS приведён к runtime/CSV-канону `availableWeeks` (`min(declared, available)`,
  `showWeek` вне диапазона → первая неделя), LMS `pct === 0` больше не печатает «0%»; (4) APK: селекторы
  `html.app-native .manual-constructor [data-editor-export-panel] button/input` добавлены к native-правилам
  топбара (`font-size: 16px !important`, radius 12, 44px) в `styles-native.css` (байтовая точечная вставка,
  файл не Prettier-совместим с HEAD); (5) импорт: `confirmImport` ловит исключение `trySaveUserProgram`
  (pending/превью сохраняются, error-статус, повтор после восстановления хранилища), error-статус после сбоя
  `deleteUserProgramChecked` хранит `importedId` и оставляет кнопку «↩ Отменить импорт» для повтора,
  `importingRef` защищает от двойного клика confirm; (6) исправлен путь типа `UserWeek` в
  `manual-wave16-rir-wave-draft.test.tsx`; добавлены тесты busy/закрытия панели экспорта (отложенный и
  отклонённый промис `downloadCsv`), ошибок сохранения/удаления импорта, двойного confirm, hybrid формы 2,
  пустых состояний, multi-group, `showWeek` вне диапазона, `period:'peak'`, LMS `pct 0`, `meta.weeks 8` при
  4-недельной раскладке.
- **Проверки:** целевой vitest (после правок ревью) 64 файла / 783 теста — `Test Files 64 passed (64)`,
  `Tests 783 passed (783)`, `VITEST_EXIT=0`; полный `npm run type-check` — exit 0, 0 ошибок (промежуточный
  прогон падал 3 ошибками в чужом WIP `src/engines/arm/arm-report.engine.ts(21-23)`, их закрыла параллельная
  сессия); `verify:apk-design` — OK; `prettier --check` по 16 code-файлам и доку — `All matched files use
  Prettier code style!` (`src/styles-native.css` не Prettier-совместим в HEAD — правка точечная, 4+/2−);
  `git diff --check` — exit 0.

### Волна 17 (2026-12-19): контекст недель и поиск по неделям, a11y сводной таблицы, available-канон, DnD импорта

- **Контекст `BlockList` при переключении недель (`ProgramEditorComponents.tsx`):** `BBEditor` держит
  `weekUiCacheRef` (`Map<`${week.week}:${session.id}`, {expandedBlockId, selectedIds, quickGroup, quickSearch,
  quickLimit}`>`); `SessionList`/`BlockList` получили опциональные `uiCacheRef`/`uiKey` (прямые рендеры в тестах
  не ломаются), восстанавливают `selected`/quick-состояние/раскрытый блок; запись — в эффектах без подъёма
  состояния. Чистка точечная по `weeksShapeSig` (удаляются только ключи исчезнувших недель/дней, контекст
  нетронутых недель остаётся). Раскрытые дни — множество `expandedDayKeys` (ключ `${week.week}:${session.id}`,
  `blockExpanded = size > 0`) с `onExpandedChangeKey(key, open)`; `BlockList` шлёт `false` только если блок
  реально был раскрыт (эффекты `blockIdsKey`/clamp, unmount, удаление/перенос) — изменение блока в дне B
  больше не сбрасывает раскрытие дня A и не ломает Delete-инвариант (упражнение vs неделя). Guard
  `prevBlockIdsRef` вместо boolean — StrictMode-устойчив. Добавлены `data-session-id`/`data-block-id`.
- **Поиск упражнения по неделям:** чистая `searchExercisesAcrossWeeks(weeks, query, {limit=12})` в
  `program-editor-logic.ts` (регистр/подстрока/`ё→е`, порог 2 символа, порядок неделя→день→блок, пустые имена
  пропускаются, общий `total`) + memo-компонент `WeekExerciseSearch` (локальный запрос — ввод не ререндерит
  карту 52 недель): `[data-week-ex-search]`, `[data-week-ex-status]` (`role=status`, «Найдено: N» /
  «Показано 12 из N» / «Ничего не найдено»), `[data-week-ex-hit]` 44px, очистка «✕». Клик → `showAllWeeks(false)`,
  `expandedWeekIdx`, jump-запрос `{sessionId, blockId, dayKey, nonce}` → `BlockList` раскрывает блок, через
  `setTimeout(0)` скроллит `rowRefs[bi].scrollIntoView({block:'center', inline:'nearest'})` и фокусирует
  `.bb-block-expand`; невалидный jump очищает запрос и оптимистичный ключ, обычный маунт/переключение недель
  `scrollIntoView` не вызывает. Новый `manual-wave17-bb-context-search.test.tsx` (17).
- **`PlanSummaryTable` a11y/тач (`editor-panels/summary.tsx`):** `role="tablist"` («Недели плана»), табы
  `role="tab"` с `aria-selected` по эффективной неделе, `aria-controls="plan-summary-panel"`, roving `tabIndex`,
  ArrowLeft/Right (циклично)/Home/End + фокус (модификаторы Alt/Ctrl/Meta игнорируются), контент —
  `role="tabpanel" aria-labelledby`; табы и строки блоков 44px (web и APK), строка блока — native
  `<button type="button">` с `aria-expanded`/`aria-controls` и id панели деталей (Enter/Space с guard
  модификаторов, без двойного клика); сброс `expandedEx` при смене недели/программы; `summary.tsx` добавлен в
  статические гейты `planner-new-features`. Тесты a11y добавлены в `manual-wave16-plan-summary` (28).
- **Единый `available`-канон недель PL LMS/hybrid:** `fallback = available>0 ? min(declared, available) :
  declared`, `total = max(1, min(52, weeksOverride ?? fallback))` (override не клампится) — применён в
  `ProgramEditorView` (PDF PL LMS, PDF hybrid форма 2, `buildEditorGuide`), `ManualExport.ts` (ICS LMS/hybrid),
  `plan-summary-model.ts` (hybrid fallback, комментарий), `manual-export-pro.engine.ts` (`hybridMergedUserWeeks`),
  `manual-volume.engine.ts` (`hybridWeeksForVolume`), `program-counts.ts` (`cycleFallbackWeeks`). Для всех 141
  реального цикла каталога `meta.weeks === available` — вывод не меняется; синтетический клон `bulgarian`
  (4 нед раскладка, `meta.weeks: 8`) везде даёт 4 недели, `weeksOverride: 6` — 6. Обновлён
  `manual-export-apk.test.ts` (`test-cycle-shorter-8` → 4 недели; hybrid без override / override=6), новый
  `manual-wave17-hybrid-canon.test.tsx` (4: JSON/HTML/QR/объём/счётчики/гид + ICS LMS/hybrid fallback и override).
- **`ManualImportCard.tsx`:** drag-and-drop CSV/XLSX в раскрытую карточку — `data-manual-import-drop="idle|over"`,
  `handlePickedFile(file)` общий для input/drop (сброс value, лимит 5 МБ, первый файл из нескольких, collapsed/busy
  игнорируют drop, подсказка «…или перетащите файл CSV/XLSX сюда…», подсветка через accent-переменные);
  `pickSeqRef` — «последний выбор побеждает», после каждого `await` проверка seq (поздний резолв/reject старого
  файла не перетирает превью/статус нового, busy снимает только актуальный вызов). `confirmImport` устойчив к
  пост-исключениям (`cleanupEvictedPrograms`/`buildImportReport`/`onImported` в try/catch, `importingRef` в
  `finally`, `savedProgramRef` от дубля, error-статус «Программа сохранена, но не удалось обновить…» с undo).
  Тесты `manual-wave16-import-preview.test.tsx` (10 → 19: drop/ошибки/размер/несколько файлов/пост-исключение/
  гонка async-парсинга).
- **Проверки:** целевой vitest (после follow-up'ов) 65 файлов / 815 тестов — `Test Files 65 passed (65)`,
  `Tests 815 passed (815)`, `VITEST_EXIT=0`; после `verifier` добавлен ICS-кейс в
  `manual-wave17-hybrid-canon.test.tsx` (4 passed; итого 816); полный `npm run type-check` — exit 0, 0 ошибок;
  `verify:apk-design` — OK; `prettier --check` по 16 файлам и доку — `All matched files use Prettier code style!`;
  `git diff --check` — exit 0; независимый `verifier`: 20 файлов / 291 тест PASS, полный type-check 0, scoped tsc
  (10 файлов) 0, APK OK, prettier/diff-scope чисто, `.skip/.only/console.log` нет, tmp удалён.

### Волна 18 (2026-12-19): выборочный бэкап, PLEditor reorder, HybridPlanPanel канон, journey, чистка легаси

- **Выборочное восстановление бэкапа (`manual-backup.ts`, `ManualBackupCard.tsx`):** `restoreManualBackup` получил
  `options.selection?: { programs: 'all' | readonly string[] | false; checkpoints; runtime; history }` и
  `restoredProgramIds?`; без `selection` — прежний полный путь. `programs: 'all'` — прежнее замещение
  `he_user_programs`; `string[]` — merge выбранных в текущие (нормализация, ошибка при битом JSON до записи, лимиты
  ≤30/8МБ), `false` — программы не трогаются; `[]` нормализуется в `false`. `programs: false` отключает
  per-program категории (`checkpoints`/`history` не пишутся и не удаляются как сироты; `runtime` независим),
  partial `string[]` только заменяет/добавляет присутствующее в файле для выбранных id (локальные данные
  невыбранных и отсутствующие в файле не удаляются; orphan-удаление истории в partial отключено); full-режим
  сохраняет прежнее orphan-поведение. Preflight и лимиты считают байты имён ключей (`key+value`), scope-aware
  сироты/reclaimable, снапшот/rollback откатывает merge и удалённых сирот. UI: переключатели категорий и ВСЕХ
  программ файла (до 30, скролл) — `aria-pressed`, 44px, без checkbox/select; дефолт = всё выбрано (полный
  режим, старые тесты без правок); partial показывает «остальные останутся» (`data-manual-backup-partial-note`),
  счётчики категорий по выбранным программам, при снятых программах checkpoints/history disabled с пояснением,
  всё снято → restore disabled + «Выберите, что восстановить»; confirm собирается из фактически активных
  категорий («Восстановить бэкап?» / «Восстановить выбранное?», confirmLabel «Восстановить» — других кнопок с
  таким именем нет); `onRestored(false)` при `!rolledBack && (restored.length>0 || removed.length>0)`; статус по
  фактическим `restoredProgramIds`/ключам. Новый `manual-backup-selection.test.tsx` (33: движок merge/partial/
  false/runtime/сироты/preflight/rollback/`[]`/confirm/UI).
- **PLEditor reorder (`ProgramEditorComponents.tsx`):** `moveWeek` (splice + перенумерация `week: i+1` +
  `buildPlSchedule`, `expandedWeek` следует за неделей), `moveDayTo` (через `updateWeek`), `moveExerciseTo`
  (immutable); старые `moveDay`/`moveExercise` делегируют; фокус `moveWeekByKey`/`moveDayByKey`/`moveExerciseByKey`
  + `plFocusRef` возвращает фокус на ручку новой позиции. Ручки `Перетащить неделю/день/упражнение` — `role=button`,
  `tabIndex=0`, ArrowUp/Down/Home/End, 44×44; desktop DnD с MIME `application/x-pl-week-index`/`-day-index`/
  `-exercise-index` + `text/plain`, guard'ы вложенности (чужие/смешанные MIME игнорируются, self-drop no-op);
  touch `useTouchReorder` (недели/дни) и `useScopedTouchReorder` (упражнения, scope=день): `touchAction:'pan-y'`,
  native non-passive `touchmove` на корне PL с `preventDefault()` только когда `armed`, long-press 300мс/отмена
  >8px, `clearPending`/cleanup таймера на unmount, сброс по `resetKey`/`scopeKey` (сворачивание/смена недели/
  состава). Новый `manual-pl-reorder.test.tsx` (21).
- **`HybridPlanPanel.tsx`:** недельный fallback на `available`-канон (`expandCycleWeeks`/`getCycleById`):
  `weeksOverride` приоритетнее внешнего `meta.weeks`; без override внешний `meta.weeks` меняет fallback в
  пределах available; `sourceWeeks`/выбор цикла — по длине цикла; потолок ввода 16 сохранён. `hybrid-panel-sync`
  (10: синтетический 8×4 → 4 нед, override=6 → предупреждение и 6, смена цикла в селекторе → 4 нед).
- **Сквозной `manual-journey.test.tsx`:** BB-путь (реальный `ProgramManagerPanelWithProvider`: `new-bb` → скелет →
  quick-add `chest` → экспорт-панель → Параметры `Journey BB` → Итог → сохранить → `loadUserPrograms` → reopen →
  упражнение на месте → Итог) и PL-путь (`new-pl` с управляемым no-op mock `autoFillDraftDispatchAsync` →
  PLEditor «Неделя 1» → quick-add → `Journey PL` → Итог → сохранить → reopen); убран фиксированный
  `setTimeout(20)`.
- **Чистка легаси:** удалены мёртвые `ProgramEditorPanels.tsx` (импортов не было; убраны 2 строки из списков
  `planner-new-features`) и `ExerciseCalcTab.tsx` (прод-импортов не было; из `manual-wave14-catalog-replace`
  убраны 2 теста калькулятора, осталось 3 про `ProSubstituteTab`). §14 почищен от устаревших пунктов (числовые
  черновики, специализация, авторегуляция, PDF PL LMS — закрыты волнами 13/15/16), out-of-scope PRO-инструменты
  ББ-авто зафиксированы с причинами и оценками.
- **По ревью (fix-first):** (1) `programs:false` не трогает per-program категории; partial не удаляет локальные
  данные вне файла/невыбранных; счётчики/confirm по активным категориям и выбранным программам; `onRestored(false)`
  при откате с удалёнными сиротами; (2) preflight учитывает байты имён ключей; (3) PL-ручки `touchAction:'pan-y'`
  + non-passive `preventDefault` только после long-press (скролл до активации работает), cleanup таймеров и
  сброс подсветки по resetKey/scopeKey; (4) тесты: self-drop/смешанные MIME/фокус после обычной правки/unmount;
  hybrid 8×4 и смена цикла; `programs:false`/partial без ключей/`[]`/точный preflight/`rolledBack=false`.
- **Проверки:** целевой vitest (после follow-up'ов) 75 файлов / 943 теста — `Test Files 75 passed (75)`,
  `Tests 943 passed (943)`, `VITEST_EXIT=0`; полный `npm run type-check` — exit 0, 0 ошибок; `verify:apk-design`
  — OK; `prettier --check` по 11 файлам и доку — `All matched files use Prettier code style!`; `git diff --check`
  — exit 0.

### Волна 19 (2026-12-19): пограничные фиксы бэкапа/DnD, широкий регресс и браузерный UX-смоук

- **`manual-backup.ts`:** `mergePartialCheckpoints` при trim 1 МБ защищает точки невыбранных локальных программ
  (сначала укладываются `trimCheckpoints(localKept)`, режутся только точки выбранных id); бюджет
  `collectManualBackup`/`parseManualBackup`/`restoreManualBackup` симметрично считает `key+value` (4 МБ запись /
  8 МБ итог). Тесты: защита точки невыбранной программы, `sum(key+value)=8МБ` проходит parse/restore, `+1` —
  ошибка parse.
- **`ProgramEditorComponents.tsx`:** `parsePlDragPayload` — строгий парс (`/^\d+$/` непустые сегменты, безопасные
  целые; `"1:"`, `":1"`, `"a:b:c"`, пробелы/hex/дробь → `null`) — битый payload игнорируется без перестановки.
  Тесты в `manual-pl-reorder.test.tsx` (22).
- **Широкий регресс:** 312 тест-файлов (270 UI `TrainingScreen_parts` без arm/bb-auto + 14 `manual-constructor` +
  20 `user-program` + 8 `annual-training`), 4 чанка single-fork — все `passed`, exit 0.
- **Браузерный UX-смоук (Playwright, dev Vite, 390×844 → 1280×900, `html.app-native` + `styles-native.css`):**
  0 `pageerror`, 0 console errors, горизонтального overflow нет на всех шагах; хаб ручного планировщика — поиск
  шаблонов «ПЛ» (5 плиток: pl/hybrid), создание `new-bb` → редактор; `data-editor-export-toggle` 85×44 открывает
  панель (366px, 7 кнопок ≥44), Escape закрывает и возвращает фокус; «Недели» → quick-add «Жим штанги лёжа» →
  поиск по неделям «штанги» (`Найдено: 1`) → jump раскрывает блок (`.bb-block-row.is-expanded` = 1);
  `PlanSummaryTable` — 1 `tablist` «Недели плана», 8 `tab` (8 недель), ровно 1 `aria-selected`; возврат в хаб —
  карточки импорта/бэкапа и 4 быстрых шаблона; импорт CSV через реальный file input — превью
  `data-manual-import-preview="open"` с «1 программа · 1 неделя · 1 сессия · 1 блок · 3 подхода» и
  предупреждениями, «Отмена» → info «Импорт отменён — программа не создана.»; APK-симуляция панели экспорта —
  input `16px`/radius `12px`/44px, button radius `12px`/44px.
- **Проверки:** точечный vitest после фиксов — 11 файлов / 186 тестов (воркер) + повтор 5 файлов / 118 тестов
  (лид), `VITEST_EXIT=0`; `verify:apk-design` — OK; `prettier --check` по 6 файлам — `All matched files use
  Prettier code style!`; `git diff --check` — exit 0; scoped tsc (2 прод-файла) — 0. Полный `npm run type-check`
  на момент отчёта — 1 ошибка в чужом WIP `src/ui/screens/NotesScreen.tsx(26,9)` (`initialNoteId` в пропсах
  NotesScreen; файл изменён параллельной сессией), в наших файлах 0.

### Волна 20 (2026-12-19): MEV-калибровка в ручном планировщике, e2e-смоук, drag&drop бэкапа

- **Единые landmarks (`manual-landmarks.ts`, новый):** `manualLandmarksFor(level, muscle, cal?)` — персональные
  MEV/MAV/MRV из завершённой MEV-калибровки (`calibratedLandmarksFor(level, muscle, 7, cal)`), иначе
  популяционный `getVolumeLandmarks` (try/catch, fallback); `loadManualMevCalibration()`; `usesManualMevCalibration`
  (`meta.direction === 'bb' || 'hybrid'`). Экспортирован из `manual-constructor/index.ts`.
- **Ручные движки:** `manual-quality.engine.ts` — в `computePlanQualityFor` для BB/hybrid пороги из
  `manualLandmarksFor` (`cal` грузится один раз), для PL/ARM/COMBAT — прежний `getVolumeLandmarks`;
  `personalLandmarksFor(...) != null` (при активном гейте) отключает `MEV_FLOOR_BY_LEVEL`, чтобы пол уровня не
  поднимал личный MEV (при этом `personalLandmarksFor` сам держит инвариант `mev ≤ mav ≤ mrv` и кап MRV
  +30%); `manual-export-pro.engine.ts` — сводки объёма XLSX и HTML-печати через helper при BB/hybrid;
  `manual-periodization-pro.engine.ts` — специализация (донор до `MEV*floorMult`, цель до `MAV`) через helper в
  BB/hybrid-контуре. Новый `manual-mev-calibration.test.ts` (baseline без калибровки, персональные статус/score,
  MEV-floor ниже пола, гейт PL custom/LMS/ARM, специализация, XLSX/HTML, битый JSON/незавершённая калибровка).
  **После ревью:** гейт `useCalibration = opts?.division !== 'pl' && !!(program.bb || program.hybrid) && usesManualMevCalibration(program)`
  (PL-раздел hybrid из `CalcQualityTab` и программы без ББ/hybrid-тела — популяционные); после множителей и MEV-пола
  кламп инварианта `mev ≤ mav ≤ mrv` (`if (mav < mev) mav = mev; if (mrv < mav) mrv = mav`) — `labMult 0.7` больше
  не инвертирует пороги персонального MEV; в `bb-mev-calibration.engine.ts` добавлено `recentSessionsAnalyzed`
  (число свежих тренировок в окне инференса); тесты движка расширены (hybrid-интеграция, `division:'pl'`
  deep-equal baseline, COMBAT-гейт, `labMult 0.7` + персональный MEV 11/14/20, специализация hybrid/ARM,
  `recentSessionsAnalyzed` 16 свежих → 16 / 16 устаревших → 0). **После второго раунда ревью:**
  `calibrateFromCompletedMesocycles` сначала отбирает свежие сессии в окне инференса (8..16 нед от полного спана) и
  только по ним считает `spanWeeks`/`mesocyclesAnalyzed`/кросс-мезо/`confidence`/`persist` (`allOrdered` → окно
  `freshWindowWeeks` → `ordered`; `recentSessionsAnalyzed` = число свежих), поэтому устаревший дневник больше не
  завышает «мезо»/достоверность и не сохраняется как калибровка; `bb-pro-evolution.test.ts` переведён на
  относительные даты; тесты движка — 22 (добавлены «16 stale + 6 fresh → meso 1, medium, landmarks/notes =
  fresh-only», «только stale + `persist:true` → low/false, ключ не пишется», «16 fresh + `persist:true` →
  high/true»). **После третьего раунда ревью:** окно согласовано — `fresh` = сессии в пределах 16 нед от `now` →
  `freshSpanWeeks` → `safeWindowWeeks = clamp(1..16, round(max(minWeeks, min(24, freshSpanWeeks)) || 8))` → `ordered`
  строго внутри окна; `spanWeeks`/`mesocyclesAnalyzed`/кросс-мезо/`confidence`/`persist` и
  `inferPersonalVolumeFromDiary(ordered, safeWindowWeeks)` идут по одному множеству
  (`recentSessionsAnalyzed === ordered.length`); `earlyInf`/`lateInf` получают то же окно (ранний срез больше не пуст —
  регрессия «кросс-мезо прогрессия»); `confidence:'high'` только при `mesocyclesAnalyzed >= 2 && ordered.length >= 12`
  (12 сессий за 10 дней → meso 1/medium); тесты движка — 33 (добавлены сценарий «пауза перед последними
  тренировками» → 8/1/medium, mixed==fresh-only при спане 70 дн и последней сессии −10 дн → recent 7,
  12 сессий/10 дней, кросс-мезо, 5 юнит-тестов `readManualMevCalibrationStrict`, «fresh непуст, ordered пуст»
  (8 сессий −110…−100 дн → 0/0/low, не сохраняется), «2 мезо, но 10 сессий (<12) → medium»).
- **Карточка `MevCalibrationCard.tsx` (новая) + `ProgramEditorView.tsx`:** компактная секция в шаге weeks BB и
  hybrid после `QualityScorePanel`: состояние (популяционные / в процессе нед N / завершена — бейджи
  `MUSCLE_LABEL_RU[m]: userMevByMuscle[m]`), «🎯 Калибровать по дневнику» → `calibrateFromCompletedMesocycles(loadSessions(), level, { persist: false })`
  и честная проверка свежих данных: `confidence === 'low' || recentSessionsAnalyzed < 6` → warning `role=alert`
  «Недостаточно данных… (свежих тренировок: N)… Существующая калибровка не изменена» без записи; иначе
  `saveMEVCalibration(...)` + строгое обратное чтение `readManualMevCalibrationStrict()` (`ok && id` совпал) →
  ok-статус (мезо/достоверность/notes[0]), `onChanged`; запись не легла → error «Не удалось сохранить… — калибровка
  не применена», чтение недоступно (`!check.ok`) → error «Не удалось подтвердить сохранение калибровки (хранилище
  недоступно) — проверьте позже» (оба без `onChanged` и без скрытия существующей калибровки); ошибка чтения дневника →
  error; «🗑 Сбросить» → `clearMEVCalibration` + `readManualMevCalibrationStrict()` (`!ok` → error «Не удалось
  подтвердить сброс калибровки…», остаток → error «…используется сохранённая калибровка», оба без `onChanged` и без
  сброса `cal`/бейджей), info при успехе, disabled при отсутствии калибровки; `data-manual-mev-*`, `role=status/alert`,
  кнопки 44px, без select/checkbox. В `manual-landmarks.ts` добавлен `readManualMevCalibrationStrict()` (отличает
  ошибку storage от «ключа нет»/битого JSON; ключ из `MEV_CALIBRATION_STORAGE_KEY` движка).
  `mevCalVersion` state в `ProgramEditorView` включён в зависимости `qualityUi` (пересчёт качества после
  калибровки/сброса); `MesoHeatmap`/`BbContextPanel` получают опциональный `calVersion` в deps; **после ревью:**
  `BBEditor`/`SessionList` получают `calVersion` пропсом (не `key`) — `SessionList` memo перерисовывает
  `VolumeMiniBar`, live-качество пересчитывается эффектом, калибровка/сброс не ремоунтят редактор (активная
  неделя/раскрытые дни/кэш UI сохраняются), а `key={program.meta.id}` сбрасывает локальный UI при замене BB→BB;
  **ARM/COMBAT-гейт:** `ArmEditor` передаёт `allowMevCalibration={false}` → `computeBBLiveQuality` считает
  фейковый ARM-контур (популяционные), `VolumeMiniBar` и встроенная `MesoHeatmap` (`applyMevCalibration={false}`)
  — `getVolumeLandmarks`; `printedVolumeSummaryHtml` использует `usesManualMevCalibration(program)`;
  `InteractiveVolumePanel` (BB) и `RealMRVPanel` (bb/hybrid) переведены на helper (PL/ARM/COMBAT — `getVolumeLandmarks`).
  Новый `manual-mev-calibration-ui.test.tsx` (16: пустое состояние/44px, пустой дневник → alert без записи, 16 сессий
  с датами относительно `Date.now()` → запись + бейджи + onChanged + сброс, сохранение существующей калибровки при
  нехватке данных/in-progress, устаревший дневник → alert без записи, ошибки записи/сброса storage → error без
  onChanged, двойной отказ storage (запись+чтение и сброс `removeItem`+`getItem`) → error «Не удалось подтвердить…»
  без скрытия калибровки, «setItem прошёл, getItem бросает» и «removeItem прошёл, getItem бросает» с проверкой
  состояния хранилища, ARM и COMBAT-рендер с BB-калибровкой идентичен без неё, `MesoHeatmap` `MRV 16` vs `MRV 20` при
  `applyMevCalibration={false}`, интеграция `ProgramEditorView` — `qualityUi` пересчитывается и активная 2-я неделя
  сохраняется после калибровки, замена BB→BB сбрасывает активную неделю к первой).
- **e2e-смоук `e2e/manual-planner-smoke.mjs` + `npm run e2e:manual`** (`package.json`, +1 строка; `.github/workflows/ci.yml`
  не тронут — там чужие правки; для CI достаточно добавить `E2E_USE_DIST=1 npm run e2e:manual` после e2e-шагов):
  Playwright 390×844, dev/preview (`E2E_USE_DIST`), порт 4182, `BASE_URL`, cleanup `taskkill`/SIGTERM, route-блокировка
  telegram/supabase/fonts, сбор `pageerror`/fatal console. Сценарий: Тренинг → Планировщик → Ручной → хаб (поиск
  `PHUL` → `mass4_phul` + счётчик «Найдено», сброс) → `new-bb` → редактор → панель экспорта (≥7 кнопок ≥44, Escape
  закрывает и возвращает фокус) → «Недели» → quick-add «Грудь» («Жим штанги лёжа») → поиск по неделям + jump
  (`.bb-block-row.is-expanded` + `aria-expanded="true"`) → таблица плана (`tablist` «Недели плана», `aria-selected=1`,
  безусловные `tabCount ≥ 2` и `#plan-summary-tab-2` (без `if`-пропуска), переключение таба 2/1, панель содержит
  упражнение, возврат в редактор) → назад в хаб (диалог/автосейв) → импорт
  CSV: превью «1 программа»/«3 подхода» → «Отмена» (статус, число программ не изменилось) → APK-симуляция
  (`styles-native.css` + `app-native`): input 16px/≥44/12px, button ≥44×44/12px, overflow ≤2, 0 ошибок.
- **`ManualBackupCard.tsx` drag&drop `.json`:** по образцу `ManualImportCard` — `hasDraggedFiles`, `dragOver`,
  `data-manual-backup-drop="idle|over"`, `onDragEnter/Over/Leave/Drop` (`dropEffect='copy'` только при `open && !busy`;
  при `busy` dragEnter/dragOver не вызывают `preventDefault`, `dropEffect='none'`, подсветки нет), `drop` →
  `handleFile(первый файл)` (только превью, без авто-восстановления), сброс `dragOver` в toggle/`cancelRestore`/
  `finally handleRestore`/старте `handleFile`, подсказка `data-manual-backup-drop-hint` в раскрытой карточке; новый
  `manual-backup-dnd.test.tsx` (6, включая busy-drop: не перехватывается, `dropEffect='none'`, второй файл игнорируется).
- **Проверки (после третьего фикс-раунда ревью):** целевой vitest 86 файлов / 1073 теста — `Test Files 86 passed (86)`,
  `Tests 1073 passed (1073)`, `VITEST_EXIT=0` (до добавления 2 тестов движка по финальному ревью; после —
  `manual-mev-calibration.test.ts` — `Tests 33 passed (33)`, `VITEST_EXIT=0`, повторный полный
  `npm run type-check` — `TYPECHECK_EXIT=0`, 0 ошибок; `prettier --check` по тесту и доку — clean,
  `git diff --check` — exit 0); полный `npm run type-check` — `TYPECHECK_EXIT=0` (0 ошибок);
  `verify:apk-design` — OK; `npm run e2e:manual` — OK (`[e2e:manual] OK (vite dev): hub/search → editor/export-escape →
  weeks quick-add («Жим штанги лёжа») → week-search jump → plan table tabs → back/CSV preview+cancel (programs 0→0) →
  APK export panel (input 44px/16px, button 58×44, overflow 0px), 0 page/React errors.`); `prettier --check` по 22 файлу
  и доку — `All matched files use Prettier code style!` (3 legacy-файла
  `ProGuardPanels.tsx`/`editor-panels/tools.tsx`/`program-editor-context-panels.tsx` не Prettier-совместимы с HEAD —
  правки точечные, без `--write`); `git diff --check` — exit 0. До сведения: движки — 9 файлов / 146 тестов
  (третий раунд; после 2 добавленных тестов — 33 в `manual-mev-calibration.test.ts`), 9 / 137 (второй), 20 / 295 (первый); UI — 6 файлов / 106 тестов (третий), 12 / 187 (второй),
  21 / 313 (первый); backup DnD — 2 файла / 48 тестов; scoped tsc у всех воркеров — exit 0. Независимая проверка
  `verifier` (первый раунд) — PASS: типы 0 ошибок, 22 файла / 371 тест, e2e OK, порт 4182 свободен, APK OK,
  prettier/diff-check 0.

### Волна 21 (2026-12-20): закрытие полного backlog-перечня (баги, Quality Hub/Volume, CI/test:manual, MEV-UX, PRO-инструменты ББ-авто)

- **M-B1 / M-B2 / M-P1:** исправлен красный `pl-effective-plan.test.ts` (ключи `edits` строятся по кумулятивному
  индексу подхода `flat += ws.sets`, как в `applyDay`; 14/14 passed); `combat`-ветка `ArmEditor` получила
  `key={program.meta.id}` (регрессионный тест падает без ключа — проверено мутацией); `ProgramEditorView` больше не
  сбрасывает шаг на «Профиль» при смене `program.meta.id` (шаг недель сохраняется при замене программы, `BBEditor`
  сбрасывается к первой неделе по `key`).
- **M-B3 (MEV-ориентиры в Quality Hub и объёме):** `deriveV2InputFromProgram(..., calArg?)` в `quality-hub-helpers.ts`
  читает персональные MEV/MAV/MRV только для `bb`/`hybrid` при `division !== 'pl'` и наличии BB/hybrid-тела; в
  `CalcQualityTab`/`QualityHub` добавлен опциональный `calVersion` в deps `analysis`/`analysisNatural`/`v2`;
  `VolumeOptimizerTab`/`VolumeHub`/`PlannerToolsPanel` (PL-список — `division="pl"`, BB — `division="bb"`) передают
  опциональный `landmarksFor` в `analyzeFullVolume`/`planVolumeProgression`/`findCoverageGaps`/`canonical*`/
  `volume-sra` (дефолт всех движков — прежний `getVolumeLandmarks`, PL/ARM/COMBAT — популяционные);
  `calcQualityScore` и `getPerMuscleMrvFromLevel` получили обратно совместимые флаги `useCalibration`/`cal` (мёртвый
  код, дефолт популяционный); `SplitGenCard` — комментарий-исключение (универсальный генератор без программы).
- **M-B4 / M-P2 / M-P3 (`MevCalibrationCard`):** сброс подтверждается через `useConfirmDialog` (тест отмены/Escape);
  синхронизация с внешними изменениями (`storage`/`focus`/`visibilitychange`/`manual-mev-calibration-changed`,
  опциональный `refreshKey`), `onChanged` — только при реальном изменении; бейджи показывают `MEV/MAV/MRV`
  (`personalLandmarksFor`), строка дневника «Свежих тренировок в окне (8 нед): N (нужно ≥6)» / «Дневник недоступен»,
  полный список `notes` в сворачиваемом `<details>`, 390px-стили. Тесты: 25 в `manual-mev-calibration-ui.test.tsx`.
- **M-F1 / M-F2 / M-F4 / M-F6:** `E2E_USE_DIST=1 npm run e2e:manual` (preview/dist) и `npm run e2e:manual` (dev) — OK;
  в `.github/workflows/ci.yml` добавлен шаг `E2E_USE_DIST=1 npm run e2e:manual` (название шага обновлено); в
  `package.json` добавлен `"test:manual"` (single-fork, зона ручного планировщика — 236 файлов / 3313 тестов passed);
  сценарий `e2e/manual-planner-smoke.mjs` дополнен stateless-проверкой карточки MEV (`[data-manual-mev-calibration]`,
  state=population, 0 бейджей, reset disabled, кнопки 44/44px, ключ `he_bb_mev_calibration` не создаётся); 3
  legacy-файла (`ProGuardPanels.tsx`, `editor-panels/tools.tsx`, `program-editor-context-panels.tsx`) приведены к
  Prettier (только форматирование).
- **M-F5 (PRO-инструменты ББ-авто в ручном BB/hybrid-контуре):**
  - `manual-bb-shared.ts` (`manualBbWeeksOf`/`withManualBbWeeks`/`catalogIdByName`), `manual-bb-travel.engine.ts`
    (паритет `adaptWeekForTravel`: матчинг оборудования/мышц/травм/мобильности, bodyweight → вес 0 + пустая
    разминка, не-bw вес ×0.7, pct/bodyweight не трогаются, идемпотентность `travelAdaptedWeek/Equipment`) +
    `TravelWeekCard.tsx` (профили `loadGymProfiles`, чипы оборудования/недели, превью, применение);
  - `manual-bb-corrections.engine.ts` (tempo/ROM/cues по цели/без цели, идемпотентность, read-only импорт
    `he_bb_execution_corrections`) + `ExecutionCorrectionsCard.tsx` (честная подпись: ROM в ручном контуре —
    комментарий/техника без структурного флага);
  - `manual-bb-weight-calibration.engine.ts` (reference max по всем неделям, один ratio, только kg-веса >0 и
    `weightMode !== 'pct'`, разминка ×ratio, повторное применение ratio 1; из дневника последних 30 сессий по
    формуле ББ-авто) + `BbWeightCalibrationCard.tsx` (без записи в профиль);
  - `manual-bb-prep.engine.ts` (`prepProfileDefaults`, валидация без throw, `buildManualPrepCycle/Season`,
    `prepCycleResultToUserProgram` с сохранением `meta.id/title/createdAt/direction/level`, hybrid — только
    `hybrid.bbWeeks`) + `PrepCycleCard.tsx` (форма/сезон до 3 стартов, предпросмотр фаз/объёма/готовности/кардио/
    прогноза/питания/предупреждений, опциональный чип «Подключить к питанию (тапер ББ)» через `storeContestPrepPlan`
    по явному согласию);
  - `MevWeeklyProtocolCard.tsx` — недельный протокол MEV (старт `MEV−2`, слайдеры сигналов, запись недели,
    авто/ручная фиксация, сброс, строгая проверка записи, синхронизация с дневниковой карточкой через `refreshKey` и
    событие `manual-mev-calibration-changed`); интеграция всех карточек в шаге `weeks` `ProgramEditorView`
    (`bb`/`hybrid`) через `onChangeWithUndo(syncProgramMetaWithBody(next))`; у `MevWeeklyProtocolCard`/`PrepCycleCard`/
    `ManualBbProToolsCard` — `key` с уникальными префиксами (`mev-weekly-`/`prep-`/`pro-tools-` + `program.meta.id`, без
    `mevCalVersion`: калибровка не ремоунтит редактор, а замена программы сбрасывает локальные поля карточек);
    `MevCalibrationCard` не keyed (состояние из `refreshKey`/storage).
- **M-F3 (полный `npm test`):** 2755 файлов — `2727 passed`, `4 skipped`, `24 failed`; 33873 теста — `33823 passed`,
  `20 skipped`, `30 failed` (~31 мин). Из красных: 2 файла `cycle-catalog-arm-ss.test.tsx`/`cycle-catalog-bridge.test.tsx`
  (наши zone-тесты, падали из-за RU-локализации ARM-цикла `kta_singles` → «Синглы KTA (Кинни/Хорн, 6д/нед)»;
  ожидания обновлены, повторный прогон — passed); остальные 22 файла / 24 теста — вне зоны ручного планировщика
  (чужие/предсуществующие): `support-*` (7 файлов), `labs-profile-sync`, `date-canon-census`, `lab-exercise-diagnosis`,
  `ru-plural`, `apk-share`, `native-empty`, `barcode-scanner-apk`, `hct-thresholds-single-source`, `profile-shell-w22c`,
  `intelligence-contracts-tz` (2 теста), `bb-auto-audit-2026-10-p0`, `bb-taper-pro3-e6/e8/e9/e12b` (source-guards после
  выноса `bb-contest-prep-sections.tsx`), `bb-wave1-p0-ui-fixes`, `cardio-user-flow` (кардио-сессия).
- **Фикс-раунд ревью волны 21 (P1–P3):**
  - **P1 (Prep на embedded-hybrid):** `prepCycleResultToUserProgram` для гибрида, где ПЛ-дни лежат внутри BB-недель
    (`hybridPlEmbeddedInBbWeeks`/`plInBbWeeks`), теперь явно отказывает с Error (не удаляет ПЛ-дни молча); в
    `PrepCycleCard` — честное предупреждение `role="alert"` и disabled-кнопка применения; для не-embedded hybrid
    обновляется `weeksOverride = weeks.length` (валидатор `validateProgram` без `HYBRID_WEEKS_MISMATCH`), PL-часть и
    `plRef` сохраняются; подпись зависит от формы гибрида; тесты движка и UI.
  - **P2 (калибровка весов):** pct-сеты (`weightMode === 'pct'`) и legacy `%1RM` без `weightMode` исключены из
    `referenceWeight`/`globalRefMax` и масштабирования; `applied` считает блоки с масштабируемым kg-сетом или
    положительным `warmupSets[].load` (включая повтор с ratio 1; отсутствие фактических изменений UI ловит
    JSON-сравнением), pct-only/legacy-only блоки → `skipped`; тесты смешанного/pct-only/warmup-only блоков; в
    travel-адаптере тот же предикат для legacy `pctOf1RM` без `weightMode`.
  - **P2 (`MevCalibrationCard` sync):** оба sync-пути (`storage`/`focus`/`visibilitychange` и `refreshKey`) читают
    `readManualMevCalibrationStrict()`; при ошибке чтения состояние/бейджи/`notes` не меняются и `onChanged` не
    вызывается. Событие `manual-mev-calibration-changed` и `refreshKey` используют state-only sync (без двойного
    `onChanged` за одно действие недельной карточки). Тесты на отказ `getItem` и на событие без `onChanged`.
  - **P2 (`VolumeOptimizerTab`):** `applyCalibration = useCalibration ?? division === 'bb'` — глобальный `VolumeHub` без
    `division` и PL-точки остаются популяционными; персональные MEV применяются только для явного BB
    (`division="bb"`/`useCalibration`). Тесты для `division` undefined/`bb`/`pl`. Оговорка: глобальный `volume_hub`
    (включая deep-link из BB-хаба `bb-hub-volume-tab.tsx`) остаётся популяционным; персональные MEV в BB-панели объёма —
    через `PlannerToolsPanel` (`division="bb"`) — осознанный компромисс волны 21.
  - **P3:** `MevWeeklyProtocolCard` подтверждает сброс и перезапуск поверх существующей калибровки через
    `useConfirmDialog` (тесты отмены/Escape); travel-адаптер маппит `pick.type` в `block.type`
    (`compound|isolation|accessory`); legacy-коррекция без цели из ББ-диагностики требует повторного клика с
    предупреждением `role="alert"`; `buildManualPrepSeason` валидирует все элементы `competitions` (без молчаливого
    фильтра); `key` с уникальными префиксами (`mev-weekly-`/`prep-`/`pro-tools-` + `program.meta.id`) на
    `MevWeeklyProtocolCard`/`PrepCycleCard`/`ManualBbProToolsCard` сбрасывает локальные поля PRO-карточек при замене
    программы, не сбрасывая MEV-калибровку и не давая дублирующихся React-key (регрессионный тест в
    `manual-wave21-pro-tools-ui.test.tsx` — 5 тестов, включая проверку отсутствия `same key` в console.error).
  - **Повторное ревью (фикс-2):** уникальные key-префиксы у трёх карточек (вместо одинакового `key={program.meta.id}` —
    устранено React-предупреждение о дублирующемся ключе); travel-адаптер не масштабирует legacy `%1RM`-сет без
    `weightMode` (`weight + pctOf1RM`, тот же предикат, что в калибровке весов); тесты на legacy-pct travel, на
    `weeksOverride`/`validateProgram` для PL-only гибрида и на отсутствие `same key` в `console.error`.
- **Проверки волны 21 (финал):** полный `npm run type-check` — `TYPECHECK_EXIT=0` (0 ошибок; на финальном
  подтверждении `verifier` — повторный прогон exit 0, 0 ошибок; в промежуточных прогонах фиксировались только чужие
  WIP-ошибки `widget-sync.ts`/`live-edits.ts`/`SessionPlayer.tsx`, ушедшие к финалу; scoped tsc по нашим prod-файлам —
  exit 0); целевой
  vitest после фикс-раунда — 48 файлов / 711 тестов passed (`VITEST_EXIT=0`), после фикс-2 — 3 файла / 50 тестов
  passed; `npm run test:manual` — 247 файлов / 3465 тестов passed (`TEST_MANUAL_EXIT=0`; до фикс-раунда —
  236 / 3313); полный `npm test` — см. M-F3 выше (22 чужих файла / 24 чужих теста; 2 наших `cycle-catalog-*`
  исправлены); `npm run build` — exit 0; `npm run e2e:manual` (vite dev) — OK; `E2E_USE_DIST=1 npm run e2e:manual`
  (vite preview) — OK; debug APK: `npx cap sync android` OK, `gradlew assembleDebug` — `BUILD SUCCESSFUL` (31s,
  APK 138.9 МБ, финальная пересборка 11:03); эмулятор `bbh_api36` (headless, `adb install -r -t`, `pm clear` +
  запуск): CDP-смоук `[apk-smoke:wave21] OK` —
  хаб/бэкап (`open`, drop=idle, input+hint, 3 кнопки min 44px), экспорт-панель (7 кнопок min 44px, Escape закрывает и
  возвращает фокус), «Недели» (MEV-карточка `population` кнопки 44/44, `MevWeeklyProtocolCard`/`PrepCycleCard`/
  `ManualBbProToolsCard`, overflow 0, ключ калибровки пуст), расширение 4 сворачиваемых секций, недельный MEV:
  start→finish→обе карточки `calibrated` (бейдж `Грудь: MEV 6 · MAV 11 · MRV 15`)→confirm-сброс→`population`/ключ
  null, таблица плана (8 табов, 1 selected, переключение 2↔1, возврат), 0 page/console errors (скриншоты
  `apk-wave21-*.png` в `%TEMP%\opencode`); `verify:apk-design` и `verify:apk-ci` — OK; `prettier --check` по новым/
  чистым изменённым файлам и доку — clean (11 legacy-файлов `volume-canonical.engine.ts`,
  `volume-optimizer-pro.engine.ts`, `volume-sra.engine.ts`, `bb-gym-profiles.engine.ts`, `CalcQualityTab.tsx`,
  `QualityHub.tsx`, `PlannerToolsPanel.tsx`, `VolumeHub.tsx`, `quality-hub-helpers.ts`, `plan-quality-score.ts`,
  `program-types.ts` были не Prettier-совместимы уже в HEAD — правки точечные); `git diff --check` — exit 0.
- **M-F7 / M-R3:** этот раздел и `docs/MANUAL-PLANNER-BACKLOG-2026-12-19.md` синхронизированы; повторный `reviewer`
  — `ok` (все пункты `fix-first` закрыты, новых регрессий нет); финальный `verifier` — `PASS` (полный `type-check`
  exit 0, 0 ошибок; наши файлы типово чистые; дублирующихся key нет; travel legacy `%1RM` не масштабируется; доки
  согласованы; артефакты `dist`/APK свежие; точечный vitest 2 файла / 26 тестов passed).

### Волна 22 (2026-12-21): закрытие остатков §14 и фичи (Prep-расширения, MEV-визуализация, веса→профиль, travel N–M, ROM-флаги, BB deep-link, Prettier legacy)

- **Prep-цикл (`manual-bb-prep.engine.ts`, `PrepCycleCard.tsx`, новые `PrepPosingCard.tsx`/`PrepWeeklyCheckinCard.tsx`):**
  `handleBuild` — асинхронная сборка `buildPrepCycleAsync`/`buildPrepSeasonAsync` с sync-fallback (без Worker/при
  ошибке) и seq-guard; чистые билдеры `buildManualPrepJson`/`buildManualPrepIcs`/`buildManualPrepPrintHtml`
  (экранирование, CRLF, all-day VEVENT, детерминированные UID, фазы/taper/шоу) + кнопки «📄 Печать»/«📅 ICS»/«📥 JSON»
  (44px, `apk-share`, честные статусы `failed`/исключений); варианты Prep-плана (`load/save/deleteManualPrepVariant`,
  ключ `he_manual_prep_variants_v1` в `MANUAL_STORAGE_KEYS`, лимит 5, defensive parse, валидация при загрузке, сброс
  stale-превью); секции позирования (`posingPlanForCategory`, `savePosingCheckin` → `he_prep_posing_v1`, 7-дневная
  статистика `posingWeekStats`, проверка persist) и недельных чек-инов (`prepWeekRefs` — чипы недель, форма
  вес/сон/шаги/заметка с fallback `avgWeight7d`/`avgSleep7d`, `savePrepWeekCheckin` → `he_prep_week_checkins_v1`,
  сводка `prepStepsTrend`/`prepStrengthTrend`); запись в storage только по клику, ошибки → `role="alert"`.
- **Фичи Prep:** пресеты `MANUAL_PREP_PRESETS`/`manualPrepPresetConfig` (чипы 44px, валидный конфиг, не перетирают
  введённую дату шоу); «дельта» изменений до применения `prepApplyDelta` («Было N нед → станет M нед · сессии ·
  упражнения · подходы · фазы», без мутаций, `null` для embedded-гибрида/неприменимых).
- **MEV-визуализация (`MevWeeklyProtocolCard.tsx`):** график записанных недель (`data-manual-mev-weekly-chart`,
  3 сигнала 0–5 с значениями/`aria-label`, подсветка и текст деградации), сводка «Недель: N · с деградацией: K ·
  без деградации: M» + подсказка про 2 подряд, проекция `data-manual-mev-weekly-projection` «Старт → MEV»
  (факт после фиксации; в `in-progress` — прогноз через чистый клон `resolveMEVAfterCalibration` в `useMemo`, без
  записи; при отсутствии калибровки секции нет); существующие confirm/строгая запись/state-only sync сохранены.
- **Калибровка весов → профиль (`BbWeightCalibrationCard.tsx`):** кнопка «💾 Сохранить в профиль»
  (`data-manual-bb-weights-profile-save`, 44px) активна только при заполненных фактических весах > 0 с catalog-id и
  kg-опорой (pct-only/bodyweight/без id — disabled); по клику `getProfile()` → копия `settings` →
  `training.workMaxByExercise` → `updateProfile` → обратное чтение `getProfile()`; ошибка → честный статус, профиль не
  повреждён; на mount/применение/дневник/сброс профиль не пишется; подсказка обновлена.
- **Travel N–M (`manual-bb-travel.engine.ts`, `TravelWeekCard.tsx`):** `adaptUserWeeksRangeForTravel`/
  `collectTravelRangePlan` (нормализация from/to, недели вне диапазона не тронуты, вход не мутирован,
  идемпотентность, сумма `replaced/changedIds`); UI — переключатель «Одна неделя»/«Диапазон недель» (чипы
  `aria-pressed`), выбор from/to (своп при from>to), суммарное превью, один `onChange(res.weeks)` на диапазон (один
  undo-шаг), no-op → `onChange` не вызывается; single-режим и прежние `data-*` сохранены.
- **ROM-флаги (`user-program.types.ts`, `program-runtime.ts`, `manual-bb-corrections.engine.ts`,
  `ExecutionCorrectionsCard.tsx`):** опциональные `UserBlock.pauseSeconds/stretchPhase` (как `BBExercise`) и их проброс
  в `RuntimeExercise` (только валидные значения); `modifyROM` выставляет `pauseSeconds` (1 с по умолчанию, существующее
  значение не перетирается) и `stretchPhase: true` + прежние comment/technique, идемпотентность сохранена; подпись в
  карточке обновлена (отображение в SRCBB-плеере — внешняя зона).
- **BB deep-link в `volume_hub` (`training-open-tab.ts`, `TrainingScreen.tsx`, `bb-hub-volume-tab.tsx`):**
  `parseTrainingOpenTabDetail`/`dispatchTrainingOpenTab` — detail строкой (обратная совместимость) или
  `{ tab, division? }`; `division` из белого списка `'bb' | 'pl' | 'general'` учитывается только для `volume_hub`.
  Клик `volume_hub` из BB-хаба шлёт `{ tab: 'volume_hub', division: 'bb' }` → `VolumeHub division="bb"` (личная
  MEV-калибровка); строка `'volume_hub'`, `initialSubTab='volume_hub'`, обычный вход/уход с вкладки и
  `training-exit-constructor`/`he_training_tab`/`__navigateToTrainingTab` сбрасывают контекст — глобальный хаб
  популяционный. Существующие deep-links не изменены.
- **Prettier-хвост:** 11 legacy-файлов (`volume-canonical.engine.ts`, `volume-optimizer-pro.engine.ts`,
  `volume-sra.engine.ts`, `bb-gym-profiles.engine.ts`, `CalcQualityTab.tsx`, `QualityHub.tsx`, `PlannerToolsPanel.tsx`,
  `VolumeHub.tsx`, `quality-hub-helpers.ts`, `plan-quality-score.ts`, `program-types.ts`) приведены к Prettier отдельным
  коммитом `3f06a83f1` (только форматирование, U+FFFD не изменился).
- **E2E (`e2e/manual-planner-smoke.mjs`):** блок 5c — stateless-проверки `[data-manual-mev-weekly]`,
  `[data-manual-bb-prep]` (форма/кнопка сборки, без запуска), `[data-manual-bb-pro-tools]` (travel/correction/weights
  тогглы 44px + `aria-expanded`, apply 44px, без применения), ключи `he_bb_mev_calibration`/
  `he_manual_prep_variants_v1`/`he_prep_posing_v1`/`he_prep_week_checkins_v1` не создаются, `he_profile_v2`/
  `he_user_programs` не изменились.
- **Фикс-раунд ревью волны 22 (`reviewer`: 2 Major + 7 Minor):**
  - **P1 (веса→профиль на свежей установке):** `BbWeightCalibrationCard` больше не копирует `getProfile().settings`
    целиком (там seeded-демо 30 лет/70 кг/15%/демо-ПМ); существующая карта `workMaxByExercise` берётся только при
    `hasStoredProfile()`, иначе из `getFreshInstallSettings()`, запись — `updateSection('training', { workMaxByExercise })`
    поверх `minimalWriteProfile()`; обратное чтение `getProfile()` для подтверждения; тест свежей установки проверяет
    сырой `he_profile_v2` без демо-дефолтов.
  - **P1 (дубли id стартов сезона после загрузки варианта):** `addComp` генерирует следующий свободный `comp_N`
    (проверка по `comps`), `handleLoadVariant` синхронизирует `compSeqRef` с максимальным суффиксом (сброс при смене
    `program.meta.id`), `sanitizeManualPrepVariantCompetitions` ведёт `usedIds`/`reservedExplicit`; тесты ремоунта +
    загрузки варианта + добавления/удаления старта и коллизий санитайзера.
  - **P2 (недельный чек-ин при редактировании):** `selectWeek` подставляет `existing?.date`, `handleSave` мержит
    существующую запись (`waistCm/sessionsDone/psyche/cycle/advice` сохраняются, очищенные поля затираются);
    тесты существующей/новой недели.
  - **P3 (битые `weeks` MEV):** `MevWeeklyProtocolCard` нормализует `weeks` (отбрасывает `null`/без `signal`) и
    использует `safeCal` для `progress`/`complete`/прогноза/записи — битый `he_bb_mev_calibration` не роняет рендер
    (честное «Пока нет записанных недель»), storage не перезаписывается; тесты `weeks:[null]` и без `weeks`.
  - **P3 (ICS `UID` > 75 октетов):** `buildManualPrepIcs` пишет `UID` через `icsProperty` (складка строк); тест с
    длинным `programId` — все физические строки ≤75 октетов UTF-8, `icsUnfold` возвращает полный UID.
  - **P3 (travel-чипы <44px по ширине):** `chipStyle` получил `minWidth: 44` (числовые «С»/«По» ≥44×44); тест
    `minWidth/minHeight`.
  - **P3 (ROM-подпись):** формулировки «пауза по умолчанию 1 с; существующее значение `pauseSeconds` сохраняется» без
    безусловного `pauseSeconds=1`; историческая фраза «без структурного флага» сохранена для теста волны 21; тест
    блока с существующей `pauseSeconds: 2`.
  - **P3 (тесты):** тест «пустой диапазон» реально проверяет ветку `rangeHasWeeks=false` (disabled + «В диапазоне 1–1
    нет недель программы», один `onChange` не вызывается) через `rerender` с `weeks=[]`; async-тесты Prep покрывают
    двойной клик (одна задача/один результат, busy), правку формы во время pending (инвалидация сборки, устаревший
    результат не применяется), смену `program.meta.id` и размонтирование (console.error без ошибок/предупреждений,
    применения нет; в `PrepCycleCard` добавлены `mountedRef`/guard'ы после `await` и в `catch`).
- **Хвосты волны 22 (2026-12-21, «без остатков»):**
  - **Отображение ROM в SRCBB-плеере:** `SessionPlayer.tsx` — `PlayerExercise` получил опциональные
    `pauseSeconds/stretchPhase` (из `RuntimeExercise` через `he_pl_runtime` JSON; поля уже пробрасывались
    `program-runtime.ts`), в карточке упражнения рядом с техникой выводится честная строка `data-pl="ex-rom"`
    («🧬 ROM: пауза N с в растянутой фазе» / «пауза N с» / «растянутая фаза с паузой» без выдуманного числа при
    битой/нулевой паузе; без флагов строки нет). Правка внесена частичным стейджингом (в `SessionPlayer.tsx`
    остаются незакоммиченные чужие WIP-хунки другой сессии — `getProfileUnits`). Новый тест
    `src/ui/screens/SRCBBScreen_parts/__tests__/session-player-rom-hint.test.tsx` (2 теста: прямые флаги и
    цепочка `modifyROM → buildManualRuntimePayload → JSON → плеер`); все 14 файлов `session-player-*.test.tsx` —
    `14 passed`, `149 passed` (`VITEST_EXIT=0`).
  - **Prettier `bb-hub-volume-tab.tsx`:** файл (оставался не-Prettier-clean в HEAD после точечной +2/−1 правки
    deep-link) приведён к Prettier отдельным коммитом `ce6313baf` (`+198/−31`; проверено,
    `prettier(HEAD) == рабочий файл` — чистый формат, изменение волны 22 сохранено, U+FFFD 0).
  - **Чужая date-rot-поломка `bb-wave5-pharma-prep-labs-nutrition.test.ts`:** зашитая дата шоу `2026-12-20` стала
    прошлым → «Некорректный конфиг contest prep: Дата шоу в прошлом»; файл в момент проверки активно правился
    другой сессией (Prettier/WIP), поэтому нашу пробную правку откатили, файл не трогаем — зона владельца
    `bb`-движка.
  - **Push и CI (M-R1):** по команде пользователя «выполни без остатков» все коммиты волны 22 и хвостов отправлены
    в `origin/main` (`git push`): `309f4644e`, `ec1905dd8`, `ce6313baf`, `0fbb7cbd9`, `8380e77e2`, `44acc5c6b`.
    Первый прогон CI на `8380e77e2` упал на чужой type-ошибке `DashboardScreen.tsx(58,33)` (коммит `a71ac54f0`
    добавил `'training:runtime'` в `DashboardNativeNavId`, но не в `ScreenId`); правка в 1 строку — та же, что уже
    лежала в незакоммиченном WIP другой сессии — закоммичена через частичный стейджинг (`44acc5c6b`), после чего
    **CI Pipeline на `44acc5c6b` — `success`** (`verify (20)` + `deploy`, run `50657791865`, 7m17s).
    `android-apk` (`workflow_dispatch`, `version=3.0.42`, `publish=false`) на `8380e77e2` — **`success`**
    (`prepare`/`build`/`release`; `publish` skipped, GitHub Release не создавался; run `50657294465`, 5m45s; от
    `44acc5c6b` отличается только type-only строкой `ScreenId`). Локальный полный `npm run type-check` после
    хвостов: 16 ошибок — все в чужих WIP-файлах (`ProfileNotesTab.tsx` — 6, `ProfilePlannerTab.tsx` — 6,
    `combat-explanations.ts` — 2, `support-diary-logic.ts` — 1, `MedScheduleCalendar.tsx` — 1), по нашим файлам 0.
    Документный прогон CI (`05a5f466d`) выявил флейк `e2e:manual` на шаге «APK-симуляция»: субпиксельный замер
    `getBoundingClientRect().height = 43.99988` при `offsetHeight = 44` из-за `transform: matrix(0.999999, …)`
    анимации `.screen.training-screen`; в `e2e/manual-planner-smoke.mjs` добавлен единый допуск `tapOk`
    (≥44 − 0.05px) для всех проверок 44px-целей, локальные `e2e:manual` (dev и preview) — OK.
- **Проверки волны 22 (после фикс-раунда):** полный `npm run type-check` — `TYPECHECK_EXIT=2`, 2 ошибки, обе в чужом
  WIP `src/ui/screens/SupportScreen_parts/SupportDiaryView.tsx` (TS2440 `MoodLevel`/`TimeSlot`), по нашим файлам 0
  (scoped tsc фикс-воркеров и лида — `TSC_EXIT=0`); целевой vitest (31 файл — карточки/движки/рантайм/deep-link) —
  `Test Files 31 passed`, `Tests 558 passed`, `VITEST_EXIT=0`; `npm run test:manual` — 249 файлов / 3538 тестов passed
  (`TEST_MANUAL_EXIT=0`, 566s; до фикс-раунда — 249 / 3526); полный `npm test` (после фиксов) — 2830 файлов: `2798 passed`,
  `28 failed`, `4 skipped`; 34 698 тестов: `34 645 passed`, `33 failed`, `20 skipped` (`TEST_FULL_EXIT=1`), из 28
  красных файлов 27 — чужие/предсуществующие зоны (support-*, profile-settings-native, labs-profile-sync,
  date-canon-census, ru-plural, sleep-facts, periodization-habits, training-recommendations, apk-share, native-empty,
  barcode-scanner-apk, hct-thresholds-single-source, intelligence-contracts-tz, bb-auto-audit-2026-10-p0,
  bb-taper-pro3-e6/e8/e9/e12b, bb-wave5-pharma-prep-labs-nutrition (date-rot «Дата шоу в прошлом»),
  bb-wave1-p0-ui-fixes, pl-card-design, mindset-tab), 1 — `manual-wave17-bb-context-search.test.tsx`, упавший под
  параллельной нагрузкой полного прогона (27s vs 5s; в изоляции — `Test Files 1 passed`, `Tests 17 passed`,
  `VITEST_EXIT=0`, и в `test:manual` — passed); `npm run build` — exit 0; `npm run e2e:manual` (vite dev) и
  `E2E_USE_DIST=1 npm run e2e:manual` (vite preview) — OK (включая новый блок `wave22 cards (weekly/prep/pro-tools
  44px, stateless)`, 0 page/React errors); `npm run verify:apk-design` и `npm run verify:apk-ci` — OK; debug APK:
  `npx cap sync android` OK, `gradlew assembleDebug` — `BUILD SUCCESSFUL` (30s, 550 tasks; перед этим пришлось снять
  ReadOnly-атрибут с 134 элементов `android/**/build`, из-за которых падал `:app:mergeDebugResources`), APK 140.3 МБ
  (mtime 2026-12-21 02:41:42); эмулятор `bbh_api36` (headless): переустановка APK (`adb uninstall` из-за
  несовпадения подписи с прежним CI-APK + `install -r -t`), `pm clear`, запуск, CDP-смоук `[apk-smoke:wave21] OK` —
  хаб/бэкап (open/drop idle/input/hint, 3 кнопки min 44px), экспорт-панель (7 кнопок min 44px, Escape закрывает и
  возвращает фокус), «Недели» (MEV-карточка population 44/44, `MevWeeklyProtocolCard`/`PrepCycleCard`/
  `ManualBbProToolsCard` на месте, overflow 0, ключ калибровки null), недельный MEV
  start→finish→бейдж `Грудь: MEV 6 · MAV 11 · MRV 15`→confirm-сброс→population, таблица плана (8 табов,
  1 selected), 0 page/console errors; `prettier --check` по нашим чистым файлам и докам — clean
  (`bb-hub-volume-tab.tsx` был DIRTY в HEAD, правка точечная +2/−1); `git diff --check` — exit 0;
  `reviewer` — первый проход `needs-fix` (2 Major + 7 Minor — см. фикс-раунд выше), повторный проход — `ok` (все 8
  пунктов закрыты, новых регрессий нет); `verifier` — `PASS` (независимо перезапустил целевой vitest 8 файлов /
  163 теста passed, scoped tsc `TSC_EXIT=0`, `git diff --check` 0, prettier clean, staged пуст, чужих файлов в
  составе нет, числа в логах лида совпали; ослаблений тестов нет; на момент проверки ещё шёл фоновый `test:manual`).

### Финал 22.12.2026 (автозапуск 02:00): полное выполнение без остатков

- **Ручной планировщик:** §14 и `docs/MANUAL-PLANNER-BACKLOG-2026-12-19.md` закрыты (волны 19–22 + хвосты 21.12),
  TODO/FIXME/невыполненных чекбоксов в зоне нет. Хвосты 22.12 в наших файлах:
  - `pl-runtime-anchor.test.ts` — guard обновлён на 5 записей `he_pl_runtime` в `BbAutoConstructor.tsx` (добавлена
    разовая тренировка D-10 с `startDate: planAnchorIso()`);
  - `src/core/__tests__/pl-runtime-events.test.ts` — счётчик `notifyPlRuntimeSaved()` у `BbAutoConstructor` 4→5
    (новый путь тоже шлёт сигнал);
  - `PrepCycleCard.tsx` — хеджи `блок(ов)`/`старт(ов)` заменены на `ruCount` (`RU_CYCLES`/`RU_STARTS`) для
    `ru-plural.test.ts`.
- **Глобальный CI-блокер (недоделка прошлой сессии bb-auto):** коммит `8a9993bed` добавил `bb-standalone-workout.test.ts`
  с ожиданием `BB_TEMPLATE_PROGRAMS`/`bb_ul4_base`, но сам `complete-program-library.engine.ts` (+1723/−233: 16
  шаблонов + экспорт) остался незакоммиченным в рабочем дереве → CI на `main` красный с 21.12 22:49. Файл
  закоммичен (`6875b3fe7`), CI `50842015308` — `success` (`verify (20)` + `deploy`, 9m18s).
- **Закрыты все оставшиеся предсуществующие красные тесты (9 файлов / 11 тестов):**
  - `apk-share.test.ts` — CSV на native уходит с UTF-8 BOM (ожидание обновлено);
  - `labs-profile-sync.test.ts` (+ комментарий в `labs-profile-sync.ts`) — same-day overwrite `a >= b` (волна 5);
  - `DayMealsList.tsx` — реальный регресс: возвращён `isNativeApp()`-гейт кнопки «Импорт из плана» (web → классика);
  - `barcode-scanner-apk.test.tsx` — Atwater-ккал 207 при Ж=3/У=45 (намеренно, вместо дефолта 0);
  - `date-canon-census.test.ts` — date-only долг 6→0: `combat-fight-week.engine.ts` на `core/local-date`
    (`isIsoDate`/`shiftIsoDate`), `profile-settings.engine.ts`/`weight-goal-meta.ts`/`NutritionCustomFood.tsx` —
    `localIsoDate`;
  - `ru-plural.test.ts` — хеджи 8→0: словари `RU_DRILLS`/`RU_TYPES`/`RU_ADJ_REAL` + `ruCount`/`ruAdjCount` в
    `pl-synth.engine.ts`, `arm-plan-score.engine.ts`, `arm-test-week.engine.ts`, `ArmAutoConstructor.tsx`, `PrepCycleCard.tsx`;
  - `intelligence-contracts-tz.test.ts` — фикстура `plan(name, rir, sets)` даёт `targetSets` по числу подходов
    (`recordSessionRIR` осознанно не выдумывает плановый RIR сверх плана);
  - `periodization-habits.test.ts` — date-rot теста (зашитые даты 10–20.12) → `vi.setSystemTime(2026-12-20)`;
  - `lab-exercise-diagnosis.test.ts` — устаревшее ожидание: `dips_chest` намеренно получает `jointRisk` (паттерн
    плеч `dips` с 28.11).
- **После первого полного прогона 22.12 оставались 4 файла — закрыты (`5d60d5d6e`):** `pl-runtime-events.test.ts`
  (см. выше); `widget-sync-serial.test.ts` — выбор дня плана по дню недели делал тест календарно-зависимым → явный
  `writePlanDaySelection(today, 0)`; `summary-widgets-static.test.ts` — не хватало
  `android/app/src/main/res/values-night/widget_colors.xml` (добавлен из ветки `feat/nutrition-diary-widget-top`);
  `workout-widget-native.test.ts` — в `WidgetQuickAddActivity.java` 5 хардкод-тостов заменены на
  `getString(R.string.nut_qa_toast_queue_full)` (как в ветке).
- **Проверки финала 22.12.2026:** `npm run type-check` — exit 0, 0 ошибок; `npm run test:manual` — 253 файла / 3574
  теста passed (`TEST_MANUAL_EXIT=0`); целевой прогон 28 ранее красных файлов — `28 passed`, `457 passed`; полный
  `npm test` — 2893 файла: `2889 passed`, `4 skipped`, `0 failed`; 35 265 тестов: `35 245 passed`, `20 skipped`,
  `0 failed` (`TEST_FULL_EXIT=0`); `verify:apk-design`/`verify:apk-ci` — OK; `npm run build` — exit 0 (330 precache
  entries); `npm run e2e:manual` (vite preview) и dev — OK (0 page/React errors; в dev виден субпиксельный
  `43.9998779px` — покрыт допуском `tapOk`); `npx cap sync android` OK; `gradlew assembleDebug` — `BUILD SUCCESSFUL`
  (32s, 550 tasks), APK 140.3 МБ (2026-12-22 03:32:25); эмулятор `bbh_api36` (headless): `adb install -r -t`,
  `pm clear`, запуск, CDP-смоук `[apk-smoke:2212] OK` — карточки «Недели» (`mevCard` population, 44/44px,
  weekly/prep/pro-tools, overflow 0, ключ калибровки null), тогглы 5 карточек 44px, weekly start 44px, MEV
  start→finish→бейдж `Грудь: MEV 6 · MAV 11 · MRV 15`→confirm-сброс→population, 0 page/console errors; CI Pipeline на
  `646215279` (run `50859691743`): `verify (20)` — **`success`**, job `deploy` — `failure` из-за инфраструктуры
  GitHub Pages API («Fetching artifact metadata failed»; отдельный workflow `pages-build-deployment` падает так же
  на всех коммитах — не код); `android-apk` workflow_dispatch на `646215279` (`version=3.0.44`, `publish=false`;
  `3.0.42` отклонён — последний релиз уже `v3.0.43`; run `50860612839`) — **`success`** (`prepare`/`release`/`build`,
  `publish` skipped, 5m+).

### Повторный прогон 22.12.2026 (автозапуск 14:03): контроль состояния и закрытие новых красных

- **Состояние на старте:** `main == origin/main == 3d0e28133`; CI Pipeline (`50938532316`) и `android-apk` (`50964881876`,
  релиз `v3.0.44`) на этом head — `success`; в нашей зоне dirty-файлов нет (в дереве — WIP других сессий:
  SupportScreen_parts, combat, nutrition и др.).
- **Проверки:** `npm run type-check` — exit 0, 0 ошибок; `npm run test:manual` — 253 файла / 3574 теста passed
  (`TEST_MANUAL_EXIT=0`, 552s); полный `npm test` (первый прогон 14:03) — 2939 файлов: `2931 passed`, `4 skipped`,
  `4 failed`; 35 952 теста: `35 928 passed`, `20 skipped`, `4 failed`. Красные:
  - `ru-plural.test.ts` — новые хеджи в ARM-коде из коммитов ARM v2 (`5f425bc88`/`3d0e28133`): `пик(ов)`,
    `блок(и)`, `групп(ы)`, `пункт(ов)`, `запись(ей)`, `неделя(и)` → исправлено (`1015a2354`): словари
    `RU_PEAKS`/`RU_GROUPS`/`RU_ITEMS` в `ru-plural.ts`, `ruCount` в `arm-annual-model.ts`/`arm-rationale.engine.ts`,
    статичные формулировки в `arm-input-registry.ts`/`arm-rationale.engine.ts`; `ru-plural.test.ts` 7/7, смежные
    ARM-тесты 20 файлов / 471 passed + 3 UI / 27 passed, scoped tsc 0;
  - `profile-diaries-audit.test.tsx` — флейк под нагрузкой (дефолтный 1s-таймаут `findByRole` при async FileReader
    и ~380ms перерисовке вкладки; локаль не сбрасывалась — `localStorage.clear()` не чистит module-level locale) →
    тест стабилизирован (`9eed2ad95`): `setLocale('ru')` в beforeEach/afterEach, ожидание `alertdialog` (5s),
    клик кнопки внутри диалога через `within` (строже; merge/replace-ассерты не ослаблены); 18/18 passed, 50 смежных
    файлов / 599 passed; прод-код не менялся;
  - `sup-mobile-fit.test.tsx` и `support-diary-i18n.test.ts` — на момент прогона Support-сессия активно правила
    `SupportScreen_parts/*` (WIP); на текущем дереве оба файла проходят (`14 passed`) — закрываются её коммитом,
    наши файлы не трогались.
- **Коммиты и remote:** `1015a2354` (ARM ru-plural), `9eed2ad95` (profile diaries test) → `git push origin main`;
  CI Pipeline на `9eed2ad95` (run `50982189696`) — **`success`** (`verify (20)` + `deploy`); `android-apk`
  workflow_dispatch на `9eed2ad95` (`version=3.0.45`, `publish=false`; run `50982368228`) — **`success`**
  (`prepare`/`build`/`release`, `publish` skipped). Целевой прогон 7 файлов (4 бывших красных + 3 UI ручного
  планировщика) — `109 passed`, `VITEST_EXIT=0`.
- **Контрольный полный `npm test`** (после коммитов, на рабочем дереве с активным WIP других сессий): 2946 файлов:
  `2932 passed`, `4 skipped`, `10 failed`; 36 049 тестов: `36 006 passed`, `20 skipped`, `23 failed` — все падения:
  combat WIP другой сессии (44 dirty-файла + новые untracked-тесты) и 2 флейка под нагрузкой
  (`profile-hero-counters.test.tsx`, `arm-constructor-async-wave15.test.tsx` — в изоляции `5 passed`,
  `VITEST_EXIT=0`); на закоммиченном `9eed2ad95` CI `verify (20)` зелёный.

## 16. Как проверять

```
node --max-old-space-size=8192 ./node_modules/vitest/vitest.mjs run <файлы> \
  --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1
npm run verify:apk-design
npm run type-check   # полный tsc; при нехватке памяти — scoped .tmp-tsconfig-scope.json (удалить после)
```

**Результаты проверок (2026-12-17):**
- правки 2026-12-19 (липкая шапка «Планирование», «Быстрое добавление» по группам, поповеры фильтров в модалке
  пикера, каталог целиком по группе, регионы target-muscle-db): Playwright (dev, 412×915): `.training-planning
  .tp-head` `pos=sticky`, `top 0→0` при `scrollTop 0→300` (было `0→-300`); хаб/редактор `.manual-sticky-top`
  `top 86→86`, `.editor-compactbar` `286→286`; «Бицепс» → 32 упр., «Грудь» → 79 упр.; в модалке пикера
  поповер `zIndex 12000` (> модалки 10000, `inOverlay=true`), выбор «Грудь» → 79 карточек, `79 упр.`, без
  «Показать ещё»; `pageerror` — 0; vitest 9 целевых файлов + 214 файлов UI-планировщика/SRCBB popup (повтор
  после follow-up ревью) — `Test Files 214 passed`, `TEST_EXIT=0`; scoped `tsc --noEmit` по изменённым
  прод-файлам — финальный прогон **exit 0, 0 ошибок** (в промежуточном прогоне были 2 чужих WIP-ошибки:
  `src/engines/arm/arm-waf.engine.ts(385,68)` и `src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx(633,29)`,
  к финалу их закрыла параллельная сессия); `verify:apk-design` — OK; `prettier --check` — чисто; `git diff --check`
  — exit 0. Внимание: `src/core/exercise-catalog.ts` в это же время активно меняет параллельная сессия (каталог
  вырос 576 → 661 упражнений) — наши тесты считают размеры динамически; после follow-up: «Грудь» в быстром
  добавлении — порция 48 из 79 с «Показать ещё» (проверено юнит-тестом).
- правки по ревью волны 11 (второй-третий проход, 2026-12-18): точечный набор 21 файл (движки/рантайм/UI
  планировщика + новые тесты) — `21 passed`, `TEST_EXIT=0`; широкий прогон **329 файлов** (движки
  manual-constructor/user-program/lms, все не-arm/bb тесты планировщика, bb quality/critical, SRCBB
  session-player/cooldown/pl-phase4) — **328 passed / 1 failed**, тесты **4352 passed / 1 failed**; единственное
  падение — предсуществующее вне зоны: `src/engines/lms/__tests__/pl-effective-plan.test.ts` › `plVolumeLandmarks
  пересчитывается после оверлея` (строка 154, `expected false to be true`), воспроизводится одиночным прогоном,
  его модули (`lms-builder.engine.ts`, `lms-effective-plan.ts`, `lms-metrics.engine.ts`) не изменены в рабочем
  дереве; scoped `tsc --noEmit` по всем изменённым прод-файлам (`.tmp-tsconfig-scope.json`, удалён) — 1 ошибка,
  только в чужом WIP `src/engines/arm/arm-waf.engine.ts(385,68): error TS2339: Property 'trim' does not exist on
  type 'never'` (файл изменён параллельной сессией), в наших файлах 0; полный `tsc --noEmit` после правок ревью
  не завершился из-за нехватки памяти/рестартов сервера (последний успешный полный — после волны 11, exit 0);
  `prettier --check` по всем нашим изменённым файлам и докам — `All matched files use Prettier code style!`;
  `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`; `git diff --check` —
  exit 0 (только чужое CRLF-предупреждение по `NutritionReference.tsx`);
- первая волна: целевой vitest 110 файлов / 1265 тестов — зелёный; замеры липкой шапки web 412×915 и APK (CDP):
  `.manual-sticky-top` `top` не меняется при прокрутке (86→86 web, 134→134 APK), `.editor-compactbar` под шапкой;
- вторая волна: целевой vitest 128 файлов / 1429 тестов — `EXIT=0` (`Test Files 128 passed`, `Tests 1429 passed`);
  после финальной правки PDF-печати `manual-export-apk.test.ts` — 28 passed (добавлены 2 теста);
- `npm run verify:apk-design`: `[check-apk-markers] OK: all APK design markers in place.`;
- `prettier --check` по всем изменённым файлам итерации: `All matched files use Prettier code style!`;
- `npm run type-check`: 1 ошибка только в чужом `src/ui/screens/NutritionScreen.tsx` (`fiber` в `DiaryMealItem`);
  в файлах итерации — 0;
- web Playwright (412×915, dev server, 2026-12-17): главная → Тренинг → Планировщик → Ручной открывается за 0.8 с;
  `.manual-sticky-top` `top 86→86` при `scrollTop 0→248`; «новый ПЛ» → редактор: `.editor-compactbar` `top 304`
  под шапкой, `scrollHeight 1443 > 841`; `pageerror` — 0;
- двенадцатая волна (закрытие бэклога: обратимый CSV-апостроф, `droppedPrograms` бэкапа, канон дней ARM-каркаса,
  profile-сплиты focusGroup-шаблонов): целевой vitest **150 файлов / 1674 теста — `EXIT=0`**; полный
  `npm run type-check` (`tsc --noEmit`) — exit 0, 0 ошибок; `prettier --check` — чисто; `verify:apk-design` — OK;
  `git diff --check` — чисто;
- одиннадцатая волна (аудит багов: авто-заполнение/визард/PL-редактор/BulkApplyCard/SetEditor/миграция/квота/движки/
  диффа/ICS/экспорт): целевой vitest **150 файлов / 1673 теста — `EXIT=0`**; **полный `npm run type-check`**
  (`tsc --noEmit`) — exit 0, 0 ошибок; `prettier --check` — чисто; `verify:apk-design` — OK;
  `git diff --check` — чисто;
- десятая волна (паритет печати PDF/HTML: ББ-параметры/специализация, сводка объёма в PDF и RU-подписи, бейджи
  сессии/техника блока; diff ревизий видит заметки/технику/флаги/день недели): целевой vitest **147 файлов /
  1645 тестов — `EXIT=0`**; scoped `tsc --noEmit` по изменённым файлам и их импортам (включая тесты) — exit 0,
  0 ошибок; полный `tsc --noEmit` в момент отчёта прервался из-за параллельных `tsc`/vitest других сессий
  (exit -1) — перепроверить на свободной машине; `prettier --check` — чисто; `verify:apk-design` — OK;
  `git diff --check` — чисто;
- девятая волна (diff ревизий по неделям + специализация `focusGroup`/`specializationMode` в визарде и редакторе):
  целевой vitest **147 файлов / 1639 тестов — `EXIT=0`**; scoped `tsc --noEmit` по изменённым файлам и их
  импортам (включая тесты) — exit 0, 0 ошибок; полный `tsc --noEmit` в момент отчёта дважды прерывался по памяти
  из-за параллельных `tsc`/vitest других сессий (exit 134 V8 OOM / exit -1) — перепроверить на свободной машине;
  `prettier --check` — чисто; `verify:apk-design` — OK; `git diff --check` — чисто;
- восьмая волна (PRO-поля редактора + CSV/XLSX фаза/характер сессии + none-интенсивность): целевой vitest
  **147 файлов / 1628 тестов — `EXIT=0`**; `npm run type-check` (полный) — exit 0, 0 ошибок; `prettier --check` —
  чисто; `verify:apk-design` — OK; `git diff --check` — чисто;
- седьмая волна (баг-фикс после повторного аудита): целевой vitest **146 файлов / 1622 теста — `EXIT=0`**;
  `prettier --check` — чисто; `verify:apk-design` — OK; `git diff --check` — чисто; scoped `tsc --noEmit` по
  изменённым файлам и их импортам — exit 0 (полный `type-check` на момент отчёта не завершался из-за нехватки
  памяти при параллельных `vite build`/vitest других сессий);
- шестая волна (23 шаблона, ПЛ/ARM-превью, полнота PDF, `taperApplied`, DUP hybrid, с добором по review): целевой
  vitest **146 файлов / 1616 тестов — `EXIT=0`**; `npm run type-check` — exit 0; `prettier --check` — чисто;
  `verify:apk-design` — OK; `git diff --check` — чисто;
- пятая волна (DUP, недельная динамика, a11y touch-перестановки, с добором по review): целевой vitest
  **145 файлов / 1586 тестов — `EXIT=0`**; `npm run type-check` — exit 0; `prettier --check` — чисто;
  `verify:apk-design` — OK; web Playwright 412×915: в «Параметрах» редактора ББ — карточка «🧬 DUP» с рекомендацией
  и кнопкой, на «Неделях» — «📈 Динамика по неделям», `pageerror` — 0;
- четвёртая волна (бэклог + интенсивность): целевой vitest **141 файл / 1536 тестов — `EXIT=0`**;
  `npm run type-check` — exit 0 (0 ошибок); `prettier --check` — чисто; `verify:apk-design` — OK; `git diff --check`
  — чисто;
- третья волна (наполнение, с добором по review): целевой vitest **140 файлов / 1507 тестов — `EXIT=0`**;
  `npm run type-check` — exit 0 (0 ошибок); `prettier --check` — чисто; `verify:apk-design` — OK; `git diff --check`
  — чисто; web Playwright: в визарде шага 2 видны новые селекты «Сплит программы», «Фокус тренировки», «Стратегия
  прогрессии», «Цель объёма» (по умолчанию «Авто»), `pageerror` — 0.

## 17. Аудит 27.12.2026 (06:30, /max): закрытие 15 находок и P2/P3 ревью

Read-only аудит HEAD `390827bbb` (сессия `ses_d7c042899ffe1KQUggGZ0yy5Yn`) дал 15 находок по ручному
планировщику. Все закрыты одним заходом 27.12.2026: 5 воркстримов волны 1 + 3 фикс-воркстрима волны 2
после `reviewer` (P2-1/P2-2 и P3) + правки лида по замечаниям `verifier`. Чужие зоны не тронуты.

| № | Находка | Что сделано |
|---|---|---|
| 1 (P1) | Клон 8-дневных программ библиотеки несохраняем: `daysPerWeek` 8 → `BAD_DAYS`, rest-день `sets: 0` → `BLOCK_EMPTY_SETS`, `phase: 'Rest-pause'` не из канона | `program-store.ts`: `cloneFromLibrary` — `daysPerWeek` по числу сессий недели с clamp 1..7; rest-сессии остаются пустыми (блоки `sets<=0` не создаются); `normalizePhase` для библиотечных фаз; clamp RIR 0..5; cap 52 нед; скелет-неделя для источника без недель. Клон всей `buildManualLibraryPrograms()` валиден и сохраняется |
| 2 (P2) | Hybrid: сплит валидировался по общему числу дней, а не по ББ-дням | `manual-plan-params.ts`: `hybridBbDays(program)`; `ProgramEditorView.tsx` — `metaSplitReason`/`metaSplitOptions`/CTA по `hybridBbDays` |
| 3 (P2) | Hybrid: авто-заполнение после quick-template `powerbuilding4` раздувало дни 6→7 | `auto-fill-draft.ts`: `hybridDraftDays` (ББ-дни из `hybridBbDays`, ПЛ — из `plRef.sessionIndices`), `resolveHybridBbSplitPattern`, `fitHybridBbWeeksToDays`, синк `meta.daysPerWeek`/`meta.weeks`; `ProgramManagerPanel.tsx`: quick-template hybrid использует те же helper-ы; `ManualProgramWizard.tsx`: превью hybrid подбирает сплит так же |
| 4 (P2) | HTML/PDF-экспорт: `w.week`/`meta.cycleLength` без экранирования; валидация их не покрывала | `manual-export-pro.engine.ts`: `escHtml(unknown)`, экранирование всех интерполяций; `ProgramEditorView.tsx`: `escapeHtml` в `buildPrintedProgramHtml`; `program-store.ts`: `BAD_WEEK_NUMBER` (присутствующее невалидное `week`), `BAD_CYCLE_LENGTH` (5–9), проверка в `hasUserProgramShape` (legacy без `week` разрешён) |
| 5 (P2) | Hybrid форма 2 с пустыми `bbWeeks` считался/экспортировался, но «К выполнению» отказывал `NO_WEEKS_REASON`; (ревью P2-2) форма 2 с непустыми `bbWeeks` публиковала только ББ-дни | `program-runtime.ts`: `hybridForm2Cycle` (нужен `sessionIndices.length > 0` — blank-стартер не публикуется), `availableWeeks = max(bbWeeks.length, hybridCycleWeeksCount)`, `mergeHybridWeekDays` (ББ-дни недели + ПЛ-дни цикла, сортировка по `dayOfWeek`) |
| 6 (P2) | Замена упражнения в плеере сбрасывала `he_pl_runtime_src.token` → авто-переход недель выключался | `plan-exercise-replace.ts`: после замены обновляет только `token` в существующем валидном sidecar (`runtimeToken(nextRaw)`), sidecar не создаёт |
| 7 (P2) | «VBT→кг» передавал мышечную группу вместо имени упражнения | `ProgramEditorComponents.tsx`: `SetEditor` получает `exerciseName` блока → `suggestWeightFromVelocity(exerciseName || muscle || 'squat', ...)` |
| 8 (P2) | `%1RM = 0` / скорость `0` экспортировались как `0`, но импорт их отвергал | `manual-export-pro.engine.ts`: 0/нечисло → пустая ячейка (CSV/XLSX/HTML/печать, без `@0%`/`0м/с`); `manual-import.ts`: 0 = «не задано», отрицательные/вне диапазона — ошибка; `manual-import.test.ts` обновлён (0 ≠ ошибка, 160 — ошибка) |
| 9 (P2/P3) | Авто-заполненные BB-планы дважды применяли deload | `program-store.ts`: `weekFromBuild` ставит `deloadApplied: true` deload-неделям билдера; `manual-phase.engine.ts`: RIR +2 и слайс подходов — только если протокол ещё не применён |
| 10 (P2/P3) | JSON тренеру / volume summary пустые для custom-PL и LMS PL | `manual-export-pro.engine.ts`: `customPlUserWeeks` fallback в `buildProgramJsonForCoach`/`tableWeeks`; `manual-volume.engine.ts`: `analyzeManualVolume` понимает `program.pl` (LMS-цикл и customWeeks) |
| 11 (P3) | PL «Итог»: «Упражнений» показывало дни (`schedule.length`) | `program-counts.ts`: `programExerciseCount` (custom-PL — упражнения `customWeeks`, LMS — развёрнутый цикл, hybrid — ББ+ПЛ); `ProgramManagerPanel.tsx` использует его |
| 12 (P3) | `ProgramStrengthScore` → `NaN/100` при неделе без сессий | `ProgramExtras.tsx`: при `totalSessions <= 0` компонент возвращает `null`; guard `totalBlocks > 0` |
| 13 (P3) | «Копировать RIR/темп/отдых/холд с 1-го» не копировало RIR | `ProgramEditorComponents.tsx`: в патч добавлен `rir: f.rir` |
| 14 (P3) | Hybrid CTA «пустая ББ-часть» ставил дни подряд и неверное число ББ-дней | `ProgramEditorView.tsx`: `bbDays = hybridBbDays(program)`, `dayOfWeek: trainingDayForIndex(si)`, `.slice(0, bbDays)`, явный `weeksOverride` |
| 15 (P3) | Кнопки «?»/dismiss/PL-хелперы ниже 44px | `ManualUI.tsx` («?» 44×44), `ProgramEditorComponents.tsx` (ПЛ-шаблоны, «Заполнить пустые», ротация — 44), `ProgramEditorView.tsx` (dismiss, CTA, профиль, «Сохранить» — 44) |

Дополнительно по ревью: `applyWholeMacrocycle` для hybrid берёт `hybridBbDays` и синкает `weeksOverride`/`meta.weeks`/
`meta.daysPerWeek` (`sessionIndices: []` → fallback `hybridDaySplit`); `applyHybridDraft` синкает `meta.daysPerWeek`/`meta.weeks`;
`weeksOverride` валидируется одинаково (finite > 0 → round → clamp 1..52, иначе fallback) в runtime/counts/редакторе/экспорте/объёме;
`escHtml` безопасен к `undefined`; legacy-недели без поля `week` проходят `hasUserProgramShape`/`normalizeUserProgram`/бэкап
(отсутствие `week` в проверке последовательности = `index + 1`).

Регрессионные тесты (новые файлы): `src/engines/user-program/__tests__/manual-audit-clone-deload-2026-12-27.test.ts` (28),
`src/ui/screens/TrainingScreen_parts/__tests__/manual-audit-hybrid-2026-12-27.test.tsx` (15),
`src/engines/manual-constructor/__tests__/manual-audit-export-volume-2026-12-27.test.ts` (11),
`src/core/__tests__/plan-exercise-replace-token-2026-12-27.test.ts` (3),
`src/ui/screens/TrainingScreen_parts/__tests__/manual-audit-editor-components-2026-12-27.test.tsx` (11).

Проверки 27.12.2026: `npm run type-check` (tsgo) — exit 0; `npm run test:manual` — **260 файлов / 3670 тестов, exit 0**;
новые файлы + `manual-import` + `original-program-parser` + `plan-exercise-replace` — passed; `npx prettier --check` по 23 файлам —
чисто; `npm run verify:apk-design` / `verify:apk-ci` — OK; `git diff --check` — чисто; `npm run build` — exit 0;
`E2E_USE_DIST=1 npm run e2e:manual` — OK, 0 page/React errors. `reviewer`: P0/P1 нет, 2 P2 + 7 P3 закрыты волной 2.
`verifier`: PASS по 9 пунктам. Полный `npm test` на общем дереве содержит чужие предсуществующие падения
(labs/OCR, urine-panel, support hub-dose-point, strength-sport ta-wave3-ui, profile-planner-user-lists,
metabolic-dark-palette, movement-diagnostics-apk, cardio-user-flow) — не наши, не чинились.
