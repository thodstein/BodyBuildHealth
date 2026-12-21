# ББ-авто: отчёт о выполнении плана (2026-12-21, полное закрытие + коммит)

**Основание:** `docs/BB-AUTO-FULL-ANALYSIS-PLAN-2026-12-21.md` (аудит 03:00, план волн 0–5).
**Режим:** код/тесты/доки изменены; посторонние WIP-файлы других сессий не тронуты; коммит — только своих файлов (по явной просьбе пользователя), без пуша.
**Статус:** все пункты плана закрыты кодом/тестами/доками; осознанные ограничения перечислены в §3 (в основном — EN только для нового/экспортного слоя и 3 legacy-файла без prettier-переформатирования).

---

## 1. Что сделано по волнам

### Волна 0 — зелёный базис (P0)
- **T-00:** 5 красных source-guard-тестов починены (`bb-auto-audit-2026-10-p0`, `bb-taper-pro3-e6/e8/e9/e12b`); `bb-auto-wiring` tolerant к multiline JSX/каноническому CSV. CI-шаг BB расширен с 3 до 28 файлов (движок + UI + новые замки); `e2e:bb-auto` запускается с `E2E_USE_DIST=1`.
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
- **D-02:** ratchet полноты каталога (уникальные id, technique ≥570, comments ≥110), честный fallback «нет данных» в L2; массовое заполнение comments до 100% не выполнялось (контентная задача; план допускал fallback).

### Волна 4 — выдача, UX, доступность
- **D-06 экспорт:** XLSX (4 листа: План / Объём / Почему и источники / Провенанс) через `xlsx` + `saveBlobApk`, кнопка `data-bb="export-xlsx"`; единый CSV (`buildBBPlanCsvContent`) с провенансом/источниками; печать с «Почему и источники» (RU/EN); RU/EN заголовки экспорта.
- **D-07 токены:** 1123 hex-значения заменены на `var(--token, #fallback)` (акцент/текст/успех/опасность/инфо/поверхности/…), затем ещё 149 — на `var(--bb-tint-*, #hex)`; **0 «голых» hex** в BB-UI (замок-тест). 82 `fontSize: 9` → 10; 3 `#18181b` → `var(--surface, …)`; новые компоненты на переменных, ≥44px, ≥11px.
- **D-07 визуальный QA:** `e2e/bb-auto-visual.mjs` + npm `e2e:bb-auto:visual` — 390×844 и 1440×900 × dark/light/amoled, проверка horizontal overflow и page/console ошибок, скриншоты в TEMP; прогон зелёный.
- **Декомпозиция/слой:** `src/engines/periodization/phase-periodization.ts` — канонический движок перенесён из UI (UI-файл стал ре-экспорт-шимом, `periodization/index.ts` больше не импортирует UI), `manual-types.ts` с чистыми типами; добавлены отдельные компоненты `BbWorkModePanel`, `BbWhySourcesCard`, `BbGuardrailsCard`, `BbExerciseIllustration`.
- **D-08 EN:** EN-версии объяснений L0–L3, guardrails, экспорта (заголовки/кнопки/печать), WhySources/Guardrails (RU/EN по `useLocale`). Legacy-строки монолитного конструктора (вне экспорта/новых карточек) остаются RU — см. §3.
- **D-09:** `BbExerciseIllustration.tsx` — офлайн SVG-схема целевой зоны (без внешних ассетов/видео, `role="img"`), встроена в детали упражнения шага 4.
- **D-10:** share «Почему и источники» (`copyOrShareText`, APK-safe) и кнопка «Мои программы / редактор» (`TrainingOpenTab {tab:'programs'}`) в `BbWhySourcesCard`.

### Волна 5 — тесты, CI, документация
- **Новые замки:** `bb-bb-auto-evidence-provenance.test.ts` (17), `bb-standalone-workout.test.ts` (7: standalone/guardrails/библиотека/ROM), `bb-wave-2026-12-21.test.tsx` (14), `bb-interactive-2026-12-21.test.tsx` (4 интерактивных jsdom-теста новых компонентов, без рендера монолита); обновлены `bb-catalog-consistency`, `bb-cycle-program-factors` (opt-in цикла), `bb-auto-wiring`, `bb-taper-pro3-*`, `bb-auto-audit-p0`, `bb-wave5-*` (актуальная дата шоу).
- **CI:** BB-шаг 28 файлов (вкл. новые); добавлен ночной workflow `.github/workflows/bb-auto-nightly.yml` (cron 05:15 VLAT: type-check + полный `test:bb` + build + e2e mobile + visual QA).
- **E2E:** viewport по умолчанию 390×844 (override `E2E_VIEWPORT=1440x900`), оба прогона на `vite preview` зелёные; visual QA 6 скриншотов (390×844/1440×900 × dark/light/amoled) без overflow/console errors.
- **Документация:** этот отчёт; баннер историчности в `MASTER`; чекбоксы `ZERO-DEFECTS`; статус в плане аудита; записи в `AGENTS-MEMORY`.

---

## 2. Чем подтверждено

| Проверка | Результат |
|---|---|
| `npm run type-check` | **0 ошибок** |
| `npm run build` | **успешно** (PWA sw, 328 precache entries) |
| `npm run verify:apk-design` / `verify:apk-ci` | **OK** (маркеры и workflow-гейты) |
| `bb-bb-auto-evidence-provenance` + `bb-standalone-workout` + `bb-wave-2026-12-21` + `bb-interactive-2026-12-21` | **17 + 7 + 14 + 4 = 42/42 passed** |
| Engine-регресс (10 файлов: methodology-spec/wiring, deterministic-*, ped-gates, parameter-propagation, program-passthrough, plan-matrix-coverage, exercise-count-benchmark, catalog-consistency) | **100/100 passed** |
| Аудит-регресс (zero-defects, critical-2026-12, critical-pass2, pass3, pro-evolution) | **71/71 passed** |
| UI-регресс (14 файлов: auto-smoke/wiring/nav, wave6-design-ux, a11y-dialogs, auto-apk-controls, params-single-source, pro-evolution-ui, zero-defects-ui, roadmap-ui-fixes, wave2-apk-ui-fixes, plan-step-iterations, ex-swap-strict, wave-2026-12-21) | **116/116 passed** |
| 5 ранее красных source-guard-тестов | **101/101 passed** |
| `E2E_USE_DIST=1 npm run e2e:bb-auto` (390×844) | **OK (vite preview), 0 page/React errors** |
| `E2E_USE_DIST=1 E2E_VIEWPORT=1440x900 npm run e2e:bb-auto` | **OK** |
| `npm run e2e:bb-auto:visual` | **OK: 390×844 & 1440×900 × dark/light/amoled, 0 overflow/console errors** (6 скриншотов в TEMP) |
| Полный `npm run test:bb` (340 файлов, чанками по ~70, single-fork) | **340/340 файлов пройдено**: 138 файлов из первого прогона (3 падения исправлены: source-guard `getVolumeWaveFactor`, финальный кламп workMax для `eccentricMult`, дата шоу `2026-12-20`→`2027-06-20`); оставшиеся 202 файла — 3 чанка: 66 passed + 4 skipped (20 skip — тяжёлые `bb-cycle-audit-*` без `BB_CYCLE_AUDIT_FULL=1`), 70/70 passed, 61 passed после фикса `bb-taper-pro3-e9` (regex tolerant к `minHeight: 44, minWidth: 36`, 376/377 → файл 4/4) |
| Все BB-UI тесты `TrainingScreen_parts/__tests__/bb-*` (57 файлов) | **57/57 файлов passed** после фикса `bb-wave1-p0-ui-fixes` (ожидал `e.workSets[0]` и `min={0} max={5}` в одну строку; обновлено под `e.workSets?.[0]`และ multiline; в `bb-step-adjust` добавлен guard `workSets?.[0]` ещё в 6 местах) |
| `git diff --check` (наши файлы) | чисто |

---

## 3. Что осталось / риски (честно)

1. **EN-локализация:** движок объяснений/guardrails/экспорт/новые карточки — RU/EN; тысячи legacy-строк внутри монолитного `BbAutoConstructor` и старых шагов остаются на русском (fallback RU при locale=en). Это единственный заметный незакрытый «хвост» D-08.
2. **Каталог:** комментарии/биомеханика заполнены не на 100% (fallback «нет данных» + ratchet), массового контентного заполнения не было (медицинские/методические тексты не выдумывались).
3. **Vite-бандл:** чанк training-data > 500 КБ (штатное предупреждение, не блокер); бюджет бандла после декомпозиции не пересматривался отдельным лимитом.
4. **Полный `test:bb`** пройден чанками (340 файлов; 20 skip — 4 тяжёлых `bb-cycle-audit-*` включаются только с `BB_CYCLE_AUDIT_FULL=1`); ночной workflow `bb-auto-nightly.yml` добавлен для постоянного полного прогона в CI.
5. **Визуальный QA** — скриншоты и проверка overflow/ошибок сделаны; пиксельные baseline-снимки в репозиторий не коммитились.
6. **Prettier:** 3 больших legacy-файла (`bb-contest-prep-sections.tsx`, `bb-contest-prep-post-sections.tsx`, `bb-step-prep-cycle.tsx`) имеют старые неморфтированные участки — не переформатировались, чтобы не ломать source-guard'ы.
7. **Коммит:** только наши файлы (список — в сообщении коммита); чужие WIP-правки и untracked-доки других сессий не включены; push не выполнялся.

---

## 4. Следующий шаг

- Продолжить EN-перевод legacy-строк конструктора (словарь `bb-i18n` + постепенное оборачивание строк) и закоммитить отдельной волной.
- Прогнать `bb-auto-nightly.yml` в GitHub Actions (воркфлоу синтаксически проверен локально, но реальный CI-запуск — после пуша/PR).
