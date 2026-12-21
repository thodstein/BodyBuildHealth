# ББ-авто: отчёт о выполнении плана (2026-12-21, полное закрытие; EN исключён пользователем)

**Основание:** `docs/BB-AUTO-FULL-ANALYSIS-PLAN-2026-12-21.md` (аудит 03:00, план волн 0–5).
**Режим:** код/тесты/доки изменены; посторонние WIP-файлы других сессий не тронуты; коммит/пуш не выполнялись (вторая волна доработок — по просьбе «доделать всё кроме английского языка», без коммита).
**Статус:** все пункты плана, включая остатки D-02 (покрытие каталога 100% через честные производные), D-10 (напоминания, картинка плана, редактор программ), prettier 3 legacy-файлов и пиксельные visual-baseline замки, закрыты. EN-локализация исключена по указанию пользователя; остальные ограничения перечислены в §3.

---

## 1. Что сделано по волнам

### Волна 0 — зелёный базис (P0)
- **T-00:** 5 красных source-guard-тестов починены (`bb-auto-audit-2026-10-p0`, `bb-taper-pro3-e6/e8/e9/e12b`); `bb-auto-wiring` tolerant к multiline JSX/каноническому CSV. CI-шаг BB расширен с 3 до 30 файлов (движок + UI + новые замки); `e2e:bb-auto` запускается с `E2E_USE_DIST=1`.
- **M-01:** скрытые числовые PED-дефолты удалены из `BbAutoConstructor.tsx` (`pedDoses = {...prof.pedDoses}`); natural-ветка при пустом вводе; карточка `ped-safety-note` (harm-reduction, не назначение).
- **D-01:** дубли id каталога (`cuban_press`, `zottman_curl`) удалены; добавлен source-level ratchet-тест уникальности id.
- **P1-7:** шаг 7 персистится (`handleAdjustPlanChange`, `adjustVolume`, `adjustWeight` → `persistPlanAndRuntime`); удаление варианта — 2-клик подтверждение (`data-bb="variant-delete*"`); guard `e.workSets?.[0]` (15 мест); календарь недель — `<button type="button" aria-pressed>` + minHeight 44; удалён мёртвый инлайн-CSV; пикер: minHeight 44, focus-trap, полное описание, автор, избранное/фильтр/сортировка.

### Волна 1 — доверие и доказательность
- **`bb-evidence-registry.ts`:** 30+ записей (уровни meta/rct/review/position/practitioner/heuristic/none, PMID/DOI, дата сверки 2026-12-21, RU+EN подписи уровней), алиасы методик.
- **`bb-provenance.ts`:** канонический сериализатор + детерминированный FNV-хеш (без RNG/времени), `BBPlanProvenance`, `decisionTrace`, `attachBBProvenance`; `plan.id = 'bb-<hash>'`, `provenance`/`decisionTrace` пишутся в конце `buildBBPlan` и `programToBBPlan`; JSON-раундтрип сохраняет.
- **Исправлены переоценённые утверждения:** `smh_lengthened` (смешанные данные: Pedrosa 2022/Wolf 2025/Havers 2025), `myo_rep_match`, `fst7`, частота, профицит 250–500 (Slater 2019), белок 1.6–2.4, женский цикл (McNulty 2020).
- **`bb-glossary.ts`:** 64 термина; **`bb-explanations.engine.ts` + `bb-explanations-en.engine.ts`:** L0–L3 RU/EN с evidenceId, «нет данных», `formatBBPlanExplanationText[En]`.
- **UI/экспорт:** `BbWhySourcesCard.tsx` (L0–L3, провенанс, реестр, глоссарий-поиск, share + переход в «Мои программы», RU/EN); печать конструктора дополнена «Почему и источники»; CSV/JSON/печать/XLSX несут провенанс и источники.

### Волна 2 — режимы и два пути
- **D-04 `BbWorkModePanel.tsx`:** ось `workMode: quick|normal|pro` (дефолт normal), сохранение в `he_bb_auto_state_v1`; панель режимов на шаге 1; «Быстрый режим» — один экран (источник/цель/дни/уровень/недели, «Что будет собрано», кнопка «Собрать в 1 клик»); `handleQuickBuild` работает и в programs (подбор программы по дням/уровню + тот же `buildBb`); переключение режима не меняет план.
- **D-03 библиотека:** добавлены **16 новых полных ББ-шаблонов** (`BB_TEMPLATE_PROGRAMS` в `complete-program-library.engine.ts`, всего в библиотеке 20 программ) — Upper/Lower 4, PPL 6, FullBody 3, Bro 5, Arnold 6, PHUL 4, Push/Pull 4, Torso/Limb 4, женские 2×4, сушка FullBody 4, рекомпозиция UL 4, новичок 3, специализации руки/плечи/ноги; честный автор «ББ-Авто (шаблон проекта)», делод, двойная прогрессия.
- **D-03 разовая тренировка:** `bb-standalone-workout.engine.ts` (1 неделя/1 сессия через тот же `buildBBPlan` + кастомный 1-дневный сплит, фокусы full/upper/lower/push/pull/legs/chest/back/shoulders/arms); UI в быстром экране (`standalone-section`, выбор фокуса, «Собрать разовую и начать»), конструктор `handleStandaloneWorkout` кладёт план в `he_pl_runtime` и открывает плеер, мезоцикл не меняется.
- **CTA-дубли:** удалены инлайн-кнопки перехода в шагах 1–3 (навигация — в sticky-баре конструктора).
- Пикер 2.0 (см. Волну 0) + фокус-трап/избранное/полное описание.

### Волна 3 — методики, данные, фиксы движка
- **P1-4:** `prescribeLoad` клампит `nextWeight` к `maxWeight`; финальный кламп «вес ≤ workMax» после всех проходов (включая поздний добор упражнений и `eccentricMult`); `eccentricMult>1` реально умножает primary на W2+; `missedDays` удаляет сессии, минимизируя потерю покрытия primary-мышц; валидатор учитывает пользовательский `maxSessionMinutes`; PRO-ключи MRV получают highVolume/level/trainingYears/isPPL/legFreqMult/recoveryOverride.
- **M-07:** женский цикл — opt-in (`cycleVolumeOptIn`, по умолчанию ×1.0; движок generic+program, UI `cycle-optin`, состояние сохраняется, запись в `decisionTrace`/`inputSnapshot`).
- **M-09:** `romProfile: full|lengthened_partial|stretch_emphasis` (`bb-rom-profile.ts`), дефолт full — no-op; опция помечает изоляцию техникой/объяснением с PMID; UI `rom-profile-card` в шаге 1; состояние сохраняется; применяется в generic и program путях.
- **M-08/M-03:** `prep-safety-card` (дегидратация/электролиты/диуретики, карб-лоадинг, РПП, «пик-неделя — нет данных», Helms 2014), `science-defaults-card` (объём/RIR/отдых/частота/периодизация/делод/амплитуда/профицит с PMID), `ped-safety-note`.
- **M-06:** `bb-guardrails.engine.ts` + `bb-guardrails-en.engine.ts` (белок 1.6–2.4, дефицит 0.5–1%/нед, рекомпозиция, профицит «не валидирован», кардио-эвристика без универсальной дозы, «не медицинское назначение»); UI `BbGuardrailsCard.tsx` в шаге 7 с кнопкой «Передать калораж/белок в питание» (существующий `handleSendToNutrition`), RU/EN.
- **M-04:** `PlanFeedbackCard` (`data-bb="next-session-card"`) явно показывает «Следующий раз: вес×повторы RIR» + источник «факт дневника / план (нет лога)».
- **D-02 (добито 2026-12-21):** покрытие контента каталога доведено до 100% через честные производные от реальных полей (без выдуманных медицинских утверждений):
  - `exerciseCatalogComment()` — хранимый `comments` приоритетен; иначе детерминированный текст из `technique/type/movementPattern/equipment/difficulty/targetMuscle/substitutionGroup` с явной пометкой «Заметки тренера: нет данных»; для упражнения вне каталога — «нет данных: упражнение вне каталога»;
  - `getSubstitutesFull()` — `SUBSTITUTION_MAP` → `canReplace` каталога → та же `substitutionGroup` → та же мышца+тип (с соблюдением `cannotReplace`/`forbidden`); прямой `getSubstitutes()` сохранён для паритета UI/лаборатории;
  - `getExerciseBio()` — при отсутствии записи в `EXERCISE_BIOMECHANICS_DB` производный профиль из полей FULL-каталога (помечен как fallback; `hasExerciseBioEntry` не изменён, ТА/стронг-паритет сохранён);
  - `getTargetMuscleForExerciseFull()` — производный выбор региона по `targetMuscle`/группе/паттерну/имени (прямая `getTargetMuscleForExercise()` оставлена строгой для ТА/стронга);
  - `catalogContentCoverage()` — сводка покрытия: **661/661** записей FULL по comments, заменам и targetMuscle; замок-тест в `bb-bb-auto-evidence-provenance.test.ts` (comments/замены/bio/target для всех 661; `bbExerciseExplanation` для неизвестного честно пишет «нет данных»);
  - **честность source:** `bb-exercise-instructions.engine.ts` различает `hasLabBio`/`hasLabTarget` (строгая карта) и производный D-02 target для показа — производный target не переводит source в `exercise-lab` (падение `bb-instructions-source` после первого прогона полного `test:bb` исправлено, целевой повтор зелёный).

### Волна 4 — выдача, UX, доступность
- **D-06 экспорт:** XLSX (4 листа: План / Объём / Почему и источники / Провенанс) через `xlsx` + `saveBlobApk`, кнопка `data-bb="export-xlsx"`; единый CSV (`buildBBPlanCsvContent`) с провенансом/источниками; печать с «Почему и источники» (RU/EN); RU/EN заголовки экспорта.
- **D-07 токены:** 1123 hex-значения заменены на `var(--token, #fallback)` (акцент/текст/успех/опасность/инфо/поверхности/…), затем ещё 149 — на `var(--bb-tint-*, #hex)`; **0 «голых» hex** в BB-UI (замок-тест). 82 `fontSize: 9` → 10; 3 `#18181b` → `var(--surface, …)`; новые компоненты на переменных, ≥44px, ≥11px.
- **D-07 визуальный QA:** `e2e/bb-auto-visual.mjs` + npm `e2e:bb-auto:visual` — 390×844 и 1440×900 × dark/light/amoled, проверка horizontal overflow и page/console ошибок; анимации/переходы отключены (`reducedMotion` + style), поэтому снимки детерминированы. **Пиксельные baseline:** 6 PNG в `e2e/baselines/bb-auto/` (обновление `UPDATE_BB_VISUAL_BASELINE=1`), сравнение через `@napi-rs/canvas`: попиксельный diff (порог 20%) + сеточный 48×48 (порог 12%) для устойчивости к шрифтам между ОС; локально 6/6 matched, 0.00% diff.
- **Декомпозиция/слой:** `src/engines/periodization/phase-periodization.ts` — канонический движок перенесён из UI (UI-файл стал ре-экспорт-шимом, `periodization/index.ts` больше не импортирует UI), `manual-types.ts` с чистыми типами; добавлены отдельные компоненты `BbWorkModePanel`, `BbWhySourcesCard`, `BbGuardrailsCard`, `BbExerciseIllustration`.
- **D-08 EN:** EN-версии объяснений L0–L3, guardrails, экспорта (заголовки/кнопки/печать), WhySources/Guardrails (RU/EN по `useLocale`). Legacy-строки монолитного конструктора (вне экспорта/новых карточек) остаются RU — EN исключён пользователем из текущей задачи, см. §3.
- **D-09:** `BbExerciseIllustration.tsx` — офлайн SVG-схема целевой зоны (без внешних ассетов/видео, `role="img"`), встроена в детали упражнения шага 4.
- **D-10 (добито 2026-12-21):**
  - **Напоминания:** `src/engines/bb/bb-reminders.engine.ts` — тренировки из плана в 18:00 (по `weekOffset`/`day` от `planStartWeek`, при отсутствии даты — от локальной даты `now`), недельный чек-ин в конце недели в 09:00, горизонт 21 день, лимит 40, детерминированные id `650000..650199` (вне зарезервированных диапазонов), компактный источник `he_bb_reminder_source_v1`, tracked ids `he_bb_reminder_ids_v1`; `syncBBReminders`/`cancelBBReminders`/`resyncBBRemindersFromStored`, разрешения и превью — как у существующего нативного слоя (`@capacitor/local-notifications`); интеграция в `src/core/notifications.ts` (`rescheduleStoredReminderAlarms` → `bbAuto`, `cancelUserNotificationAlarms`/`cancelAllUserNotifications` снимают 650000+ и чистят ключи);
  - **UI:** `BbRemindersCard.tsx` в шаге 7 (`data-bb="reminders-card"`, превью, «Включить/Выключить», 44px, без «голых» hex);
  - **Картинка плана:** `src/engines/bb/bb-share-image.engine.ts` — чистая модель + отрисовка на 2D canvas 1080×1350 (название/уровень/цель/старт, статистика недель/тренировок/упражнений, ID и хеш входа, до 6 недель, футер «не медицинское назначение»); кнопка `data-bb="why-share-image"` в `BbWhySourcesCard` сохраняет/шарит PNG через `saveBlobApk` (APK-safe);
  - **Редактор:** кнопка `data-bb="why-open-editor"` шлёт `planning-track-open` = `manual` (ProgramManagerPanel/ProgramEditorView); существующая кнопка «Мои программы» (`training-open-tab {tab:'programs'}`) теперь реально обрабатывается в `TrainingScreen.tsx` (ветка `programs`/`library`).

### Волна 5 — тесты, CI, документация
- **Новые замки:** `bb-bb-auto-evidence-provenance.test.ts` (18), `bb-standalone-workout.test.ts` (7), `bb-reminders-share-image.test.ts` (11: напоминания/разрешения/ошибки/источник + модель/отрисовка картинки), `bb-wave-2026-12-21.test.tsx` (14), `bb-interactive-2026-12-21.test.tsx` (4), `bb-d10-2026-12-21.test.tsx` (6: интерактив карточки напоминаний, редактор/картинка, source-guard); обновлены `bb-catalog-consistency`, `bb-cycle-program-factors` (opt-in цикла), `bb-auto-wiring`, `bb-taper-pro3-*`, `bb-auto-audit-p0`, `bb-wave5-*` (актуальная дата шоу), `notifications.test.ts` (канал 650000+).
- **CI:** BB-шаг расширен (30 файлов, вкл. новые `bb-reminders-share-image` и `bb-d10`); ночной workflow `.github/workflows/bb-auto-nightly.yml` (cron 05:15 VLAT: type-check + полный `test:bb` + build + e2e mobile + visual QA с baseline).
- **Prettier:** 3 legacy-файла (`bb-contest-prep-sections.tsx`, `bb-contest-prep-post-sections.tsx`, `bb-step-prep-cycle.tsx`) отформатированы; source-guard `bb-taper-pro3-e9` смягчён к переносу строки (`menstrualFlag:\s*...`).
- **Документация:** этот отчёт; баннер историчности в `MASTER`; чекбоксы `ZERO-DEFECTS`; статус в плане аудита; записи в `AGENTS-MEMORY` (не включены в коммит, т.к. файл содержит чужие WIP-правки).

---

## 2. Чем подтверждено

| Проверка | Результат |
|---|---|
| `npm run type-check` | **0 ошибок** |
| `npm run build` | **успешно** (PWA sw, 328 precache entries) |
| `npm run verify:apk-design` / `verify:apk-ci` | **OK** (маркеры и workflow-гейты) |
| `bb-bb-auto-evidence-provenance` + `bb-standalone-workout` + `bb-reminders-share-image` + `bb-wave-2026-12-21` + `bb-interactive-2026-12-21` + `bb-d10-2026-12-21` | **18 + 7 + 11 + 14 + 4 + 6 = 60/60 passed** |
| `notifications` + `notifications-wave26` + `reminders` (core) | **passed** (вкл. новый тест канала 650000+ и `bbAuto` в reschedule) |
| Engine-регресс (10 файлов: methodology-spec/wiring, deterministic-*, ped-gates, parameter-propagation, program-passthrough, plan-matrix-coverage, exercise-count-benchmark, catalog-consistency) | **100/100 passed** |
| Аудит-регресс (zero-defects, critical-2026-12, critical-pass2, pass3, pro-evolution) | **71/71 passed** |
| UI-регресс (14 файлов: auto-smoke/wiring/nav, wave6-design-ux, a11y-dialogs, auto-apk-controls, params-single-source, pro-evolution-ui, zero-defects-ui, roadmap-ui-fixes, wave2-apk-ui-fixes, plan-step-iterations, ex-swap-strict, wave-2026-12-21) | **116/116 passed** |
| 5 ранее красных source-guard-тестов | **101/101 passed** |
| `E2E_USE_DIST=1 npm run e2e:bb-auto` (390×844) | **OK (vite preview), 0 page/React errors** |
| `E2E_USE_DIST=1 E2E_VIEWPORT=1440x900 npm run e2e:bb-auto` | **OK** |
| `npm run e2e:bb-auto:visual` | **OK: 6/6 pixel baselines matched, max pixel diff 0.00%, max grid diff 0.00%, 0 overflow/console errors** |
| Полный `npm run test:bb` (341 файл, single-fork) | **336 passed + 4 skipped (20 тестов skip)**; 1 failed — `bb-instructions-source` (производный D-02 target делал source `exercise-lab` вместо `catalog`), исправлено разделением `hasLabTarget`/производного target; целевой повтор: `bb-instructions-source` 4/4, `bb-exercise-instructions` 8/8, `bb-bb-auto-evidence-provenance` 18/18, `bb-instructions-level` 2/2, `ss-wave14-catalog-integrity` 5/5, `ss-wave16-technique-depth` 5/5 — всё зелёное; других падений в полном прогоне нет |
| Все BB-UI тесты `TrainingScreen_parts/__tests__/bb-*` (58 файлов) | **58/58 файлов / 490 тестов passed** (вкл. новый `bb-d10`; ранее красный `bb-wave1-p0-ui-fixes` починен) |
| Каталог/ТА-паритет (D-02): `bb-summary`, `bb-exercise-instructions`, `bb-catalog-consistency`, `ss-wave16-technique-depth`, `manual-wave14-catalog-replace`, `training-pure` | **passed** (покрытие FULL 661/661; ТА/стронг сохраняют строгий null вне своей карты) |
| Prettier (`--check` по всем изменённым/новым файлам) | **зелёный** (вкл. 3 legacy-файла и `e2e/bb-auto-visual.mjs`) |
| `git diff --check` (наши файлы) | чисто |

---

## 3. Что осталось / риски (честно)

1. **EN-локализация (исключена пользователем):** движок объяснений/guardrails/экспорт/новые карточки — RU/EN; legacy-строки монолитного `BbAutoConstructor` и старых шагов остаются на русском; новые напоминания и картинка плана — RU. Это осознанно исключённый объём, не дефект текущей задачи.
2. **Каталог:** контент закрыт производными от реальных полей (100% FULL: comments/замены/bio/target) с явной пометкой «нет данных» для отсутствующих авторских заметок/точных биомеханических записей; массового ручного заполнения медицинских/методических текстов не было (и не выдумывалось).
3. **Vite-бандл:** чанк training-data > 500 КБ (штатное предупреждение, не блокер); бюджет бандла после декомпозиции не пересматривался отдельным лимитом.
4. **`date-canon-census.test.ts`** падает из-за чужих незакоммиченных изменений других сессий (`arm/`, `combat/`, `labs-scheduler`, `lms`, `profile-settings`, `nutrition`), не входящих в нашу задачу; наши файлы в списке долга отсутствуют. Не чинилось, чтобы не трогать чужой WIP.
5. **Полный `test:bb`:** 341 файл; 4 тяжёлых `bb-cycle-audit-*` (20 тестов) skip без `BB_CYCLE_AUDIT_FULL=1`. В полном прогоне был 1 fail (`bb-instructions-source`), исправлен и перепроверен точечно вместе со всеми зависимыми тестами; повторный полный прогон не запускался (предыдущий занял ~25 мин в фоне). Ночной workflow `bb-auto-nightly.yml` добавлен для постоянного полного прогона в CI.
6. **Визуальные baseline** — 6 PNG лежат в `e2e/baselines/bb-auto/` (не закоммичены, т.к. коммит не запрашивался); сгенерированы на Windows/Chromium; для Linux-CI предусмотрены сеточный порог 12% и override `BB_VISUAL_MAX_DIFF`/`BB_VISUAL_MAX_GRID_DIFF`; первый ночной прогон в CI нужно сверить.
7. **Коммит:** не выполнялся по явному указанию пользователя («Не коммить и не пушить без отдельной просьбы»); чужие WIP-правки и untracked-доки других сессий не включены.

---

## 4. Следующий шаг

- По отдельной просьбе — закоммитить только наши файлы (вкл. `e2e/baselines/bb-auto/*.png`, `bb-reminders.engine.ts`, `bb-share-image.engine.ts`, `BbRemindersCard.tsx`, обновлённые `notifications.ts`, `exercise-catalog.ts`, `target-muscle-db.ts`, `exercise-biomechanics-db.ts`, `bb-exercise-instructions.engine.ts`, 3 legacy UI и тесты) и запушить.
- Прогнать `bb-auto-nightly.yml` в GitHub Actions (реальный CI-запуск и сверка visual baseline на Linux).
- Отдельной волной (если владелец решит) — EN-перевод legacy-строк конструктора и RU-текстов напоминаний/картинки плана.
