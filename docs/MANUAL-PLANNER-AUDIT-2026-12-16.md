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

## 12. Что осталось (бэклог)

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
- **FocusGroup-шаблоны** (`glutes4`/`back4`/`chest4`/`glutes3`) используют `push_pull_legs_4`/`female_glute_3`:
  на более профильных 4-дневных сплитах движок с `focusGroup` даёт 11 упражнений в дне (кап 10) — при желании
  вернуть профильные сплиты после смягчения капа в BB-движке.
- **Гибрид:** ПР-группа цикла в hybrid-объёме маппится в `quads` (как у embedded), тогда как чистый PL LMS
  считает `legs` (композит) — осознанно для совместимости ключей; ОФП/СФП цикла не оцениваются.
- **`QualityChecklistCard.tsx`** содержит и чужие правки параллельной сессии (они вошли в коммит волны 2), и нашу
  строку `resizeTrainingSessionsTail` + проп `quality`.
- **Ручной планировщик vs ББ-авто (наполнение):** библиотека/шаблоны/авто-заполнение/визард/редактор доведены до
  паритета по контенту и параметрам (сплиты, фокус, прогрессия, объём, интенсивность, специализация focusGroup/
  specializationMode, PED-профиль, BB-циклы), добавлены DUP-оверлей (bb + hybrid ББ-часть) и недельная динамика.
  Вне ручного планировщика остаются специфичные PRO-инструменты ББ-авто, требующие своих экранов/данных
  (MEV-калибровка, prep-season, travel-адаптация, execution-corrections, калибровка весов).
- **PDF-печать PL LMS:** фазы берутся из `sourcePhases`/`phases`/`deloadWeeks`/`period` — как в HTML-экспорте;
  общая сводка объёма (effective, пик/нед) есть в PDF с волны 10, без разбивки по фазам цикла.

## 13. Как проверять

```
node --max-old-space-size=8192 ./node_modules/vitest/vitest.mjs run <файлы> \
  --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1
npm run verify:apk-design
npm run type-check   # полный tsc; при нехватке памяти — scoped .tmp-tsconfig-scope.json (удалить после)
```

**Результаты проверок (2026-12-17):**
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
  — чисто; web Playwright: в визарде шага 2 видны новые селекты «Сплит программы», «Фокус тренировки», «Стратегия
  прогрессии», «Цель объёма» (по умолчанию «Авто»), `pageerror` — 0.
