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

## 3. Что осталось (бэклог до топ-уровня)

- **Перф на 52-недельных программах:** `validateProgram` и `computePlanQualityFor` пересчитываются на каждое
  редактирование; часть `JSON.stringify` убрана из зависимостей рендера, но полный дебаунс/ленивая
  валидация по раскрытым неделям не сделаны.
- **CSV/XLSX round-trip:** не все поля переносятся (заметки недели/сессии, warmup/cooldown, `holdSeconds`,
  `setKind`, техника блока, `daysPerWeek` и часть meta); часть потерь уже раскрывается в отчёте импорта, но
  полный round-trip формата — отдельная задача (риск сломать 18-колоночный контракт).
- **`taperApplied`** хранится динамическим полем — добавить опциональное поле в `UserWeek`/`UserBlock` типы.
- **`addWeakToWeekLogic`** (слабые точки → неделя) не проверяет лимит 10 блоков/день (прямые add-пути —
  проверяют).
- **`ProgramRevisionsDiff`** всегда загружает одну запись из хранилища и не показывает diff между ревизиями.
- **`HybridPlanPanel`**: `buildHybridPlan` при `null` (неизвестный id цикла) молчит — добавить сообщение.
- **Контекстное меню строки:** pointerdown по той же строке не закрывает меню (совместимость с существующим
  тестом); можно уточнить UX.
- **`manual-export-pro`:** новые колонки (`holdSeconds`/`setKind`) добавлялись только в HTML, не в CSV/XLSX.
- **`SessionPlayer`:** пресеты «Силовой/Изоляция/Пампинг» теперь фолбэк для упражнений без планового отдыха;
  если продукт хочет явное «перекрывать план пресетом по нажатию» — нужен отдельный флаг «пользователь выбрал
  пресет вручную».
- **Чек-лист качества** после правок параллельной сессии (`QualityChecklistCard.tsx`) содержит и её WIP, и
  нашу строку `resizeTrainingSessionsTail`.
- **Повторный review не проверялся вторым проходом** после добора 15 находок — изменения покрыты тестами
  (`manual-hub-review-fixes`, `session-player-set-rest`, `manual-engines-review-fixes`,
  `program-store-corrupt-backup` и др.) и полным целевым прогоном.

## 4. Как проверять

```
node --max-old-space-size=8192 ./node_modules/vitest/vitest.mjs run <файлы> \
  --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1
npm run verify:apk-design
npm run type-check   # в дереве сейчас чужие ошибки nutrition-ветки (ProteinKidneyPanel/metabolic-hub)
```

**Результаты финальной проверки (2026-12-17):**
- целевой vitest (110 файлов): `Test Files 110 passed (110)`, `Tests 1265 passed (1265)`, exit 0;
- `npm run verify:apk-design`: `[check-apk-markers] OK`;
- `prettier --check` по всем изменённым файлам итерации: `All matched files use Prettier code style!`;
- `type-check`: 9 ошибок только в чужих файлах nutrition (`ProteinKidneyPanel.tsx`, `metabolic-hub.engine.ts`),
  в файлах итерации — 0;
- web Playwright 412×915: хаб — `.manual-sticky-top` `top` 86→86 при scroll 0→244; редактор — шапка
  `top` 86 и `.editor-compactbar` `top` 286 неизменны при scroll 0→500; модалка библиотеки —
  `aria-modal="true"`, шапка `position: sticky`, табы `display: grid` без горизонтального переполнения;
  pageerror — 0;
- APK-эмулятор (собранный debug APK, CDP): `.manual-sticky-top` `top` 134→134 при scroll 0→305 (12dp от
  верха скроллера), `.tp-cbar` вне скроллера.
