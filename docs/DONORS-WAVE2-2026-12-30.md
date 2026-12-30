# Волна «Открытые доноры 2» — отчёт (30.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** отчёт о внедрении волны 2; план-остаток — MASTER-PLAN §3.
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> Задача (`/max`, 30.12.2026): продолжить волну открытых доноров — составить расширенный список
> аналогов на GitHub, проанализировать открытый код и взять максимум фич/оформления/функционала,
> выполнить всё без остатков. Копирование разрешено, лицензия не барьер (лицензии фиксируем для
> атрибуции; бренды/логотипы чужих продуктов не используем).
> Каталоги: `docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md` (волна 2) и
> `docs/OPEN-SOURCE-DONORS-2026-12-30.md` (волна 1). Отчёт волны 1: `docs/DONORS-WAVE-2026-12-30.md`.

## 1. Что взято и где внедрено

### 1.1. Каталог упражнений v2 + прескрипция v2 в студии «Упражнение» (E-01, E-04 — закрыт задел)

- **Донор / идея:** `yuhonas/free-exercise-db` (Unlicense — данные 897 упражнений уже в репозитории,
  `src/data/exercise-catalog-v2.json`); GymCoach / openGym — weight picker, double progression, warm-up ramp.
- **Что было:** движки `exercise-catalog-v2.engine.ts` (E-01) и `exercise-prescription-v2.engine.ts` (E-04)
  готовы и покрыты тестами, но **не подключены к UI** (зафиксировано в отчёте студий как «задел»).
- **Что сделано:** новая ленивая панель `StudioExerciseV2.tsx` (кнопка «Каталог v2» в шапке `ExerciseLabMerged`):
  - поиск (RU-алиасы движка) и фильтры: мышца / оборудование (чипы-кнопки с `aria-pressed`), уровень / механика
    (`SegTextTabs`); счётчик «Найдено N из 897» — точный, поиск идёт чанками по 200 (лимит движка `MAX_LIMIT`),
    без правки движка; пагинация по 24 + «Показать ещё»;
  - карточка упражнения: RU-теги (оборудование, механика, уровень, категория, усилие), первичные/вторичные
    мышцы (RU), инструкция источника (EN, подписана честно «Инструкция · free-exercise-db (EN)», пусто →
    «нет данных»), альтернативы `exerciseV2Alternatives` (кнопки-переключатели);
  - блок «Прескрипция под зал (v2)»: только реально используемые движком входы — «Повторы (цель)» 1..30 и
    «Подходы» 1..10 (поля `goal`/`level`/`rirTarget` движок `buildPrescriptionV2` не использует — из UI убраны,
    чтобы не показывать неработающие контролы и не выдавать «RIR N» за расчёт);
  - **история из живого дневника `he_workout_log_v2`:** дневник хранит русские названия (`WorkoutSession`),
    а каталог v2 — английские, поэтому кроме авто-совпадения по нормализованному имени (`trim → lower → ё→е`)
    есть **ручной выбор упражнения дневника** (`byName` + список имён по свежести, `rx-history`/`rx-history-opt`);
    статус честный: `auto-matched` / `auto-none` («в дневнике нет упражнения с таким названием — выберите
    вручную») / `manual` (+ сброс). Из истории исключаются разминочные сеты (`setType: warmup/разминка`),
    поддержаны `weightKg` (канон) и `weight` (старый формат/импорт), `rirMissing` не превращается в RIR 0;
  - вес **не выдумывается**: нет истории → «—», честный `source` (`history` / `gym-step` / `bodyweight` /
    `no_data`), `reason`, `rounding`; warm-up ramp — таблицей `LedgerTable`; для `body only` —
    `bodyweightExercise` и отдельные честные тексты (без обещания «вес подтянется из истории»);
  - профиль зала — активный `activeGymProfile()`.
- **Файлы:** `src/ui/screens/TrainingScreen_parts/StudioExerciseV2.tsx` (новый), `StudioExerciseV2.css` (новый,
  scoped `.tstudio-exv2-*`, токены `var(--ts-*)`, 44px), `__tests__/studio-exercise-v2.test.tsx` (новый, 15 тестов),
  `ExerciseLabMerged.tsx` (+24 строки: `React.lazy` + `Suspense`, состояние `v2Open`, кнопка, ранний return).
  JSON каталога (812 КБ) ушёл в отдельный lazy-чанк `StudioExerciseV2-*.js` (842.05 кБ / gzip 165.71 кБ),
  `ExerciseLabMerged-*.js` — 200.22 кБ (gzip 52.39 кБ).
- **Проверки:** `studio-exercise-v2.test.tsx` — 15 passed; регресс 8 файлов / 85 тестов (lab-exercise-ui 15,
  exercise-lab-full-parity 6, exercise-lab-picker-a11y 4, studio-exercise-detail 7, training-studio-hub 15,
  training-studio-routing 7, studio-quality-extras 13, planner-new-features 18) — passed; `npm run type-check`
  exit 0; prettier clean; `verify:apk-design` OK.
- **Визуальный QA (Playwright, dev-сервер):** 390×844 и 1440×900 × темы dark / light / amoled / apk-light;
  экраны: каталог → карточка → прескрипция → «Назад к лаборатории»; **18 проверок, 0 issues** (overflow 0,
  кнопок <24px — 0, `undefined`/`NaN`/`Infinity` в тексте нет); скриншоты —
  `C:\Users\thods\AppData\Local\Temp\opencode\exv2-qa\`.

### 1.2. Сравнение снимков качества A/B через `ProgramCompare` (L-Q3 — закрыт задел)

- **Донор / идея:** workout-cool / openGym (сравнение программ бок о бок). Компонент `ProgramCompare`
  (`StudioQualityExtras.tsx`) был готов и покрыт тестами, но нигде не отрисовывался (нет продюсера данных).
- **Что сделано:** в `QualityActions.tsx` при выборе двух снимков качества (`cmpA`/`cmpB`) после компактной
  дельты рисуется таблица `ProgramCompare` (A/B: оценка, мышцы по группам с Δ, «Поменять A/B»). Маппинг
  `QualitySnapshot → CompareProgramSide` (`cmpSide`) устойчив к битым полям: `title`/`division` строками,
  `perMuscle` через `Array.isArray`, невалидные мышцы отбрасываются; `safeHistory()` в `quality-hub-helpers.ts`
  нормализует старые/битые снимки (нет `perMuscle` → `[]`), `compareQualitySnapshots` безопасно читает
  `perMuscle`. Полей, которых в снимке нет (дни / частота / тоннаж / паттерны / оборудование), — честные «—».
- **Файлы:** `QualityActions.tsx` (подключение `ProgramCompare`; файл был не Prettier-clean и при правке
  отформатирован — в diff только форматирование + вставки, логика не менялась), `quality-hub-helpers.ts`
  (защитная нормализация снимков), `__tests__/quality-actions.test.tsx` (+2 теста: выбор A/B через
  `EditorPopupSelect`, таблица, дельты, обмен A↔B; битые снимки без `perMuscle` не роняют рендер;
  `afterEach` чистит `he_quality_history_v1`).
- **Проверки:** `quality-actions.test.tsx` — 9 passed; `quality-hub-helpers.test.ts` — 31 passed.

### 1.3. Локальный MCP-сервер своих данных (`tools/bb-mcp`, X-04)

- **Донор:** `chrisdoc/hevy-mcp` (MIT), MCP TypeScript SDK (спецификация MCP), openGym MCP.
- **Что сделано:** `tools/bb-mcp/server.mjs` — чистый Node ESM, **без зависимостей**, stdio JSON-RPC 2.0
  (newline-delimited): `initialize` (согласование `protocolVersion`: поддерживаемые `2024-11-05` / `2025-03-26` /
  `2025-06-18`, иначе последняя; `serverInfo` bbh-mcp 1.0.0), `ping`, `tools/list`, `tools/call`, уведомления —
  без ответа; проверка `jsonrpc: "2.0"` (`-32600`), ошибки `-32700 / -32601 / -32602`, пустые строки
  необязательных аргументов = «не задано». Только чтение, без сети. Кэш бэкапа/каталога — по
  `path + mtimeMs + size`; ошибки не кэшируются (свежий экспорт виден без перезапуска).
  Инструменты (5): `bbh_diary_summary`, `bbh_list_workouts` (from/to/exercise/limit), `bbh_weight_trend`,
  `bbh_list_measurements` (нули-заглушки `weightEntryToBodyMeasurement` не считаются данными — только
  положительные метрики), `bbh_search_exercises` (каталог v2, RU-подписи и алиасы мышц/оборудования).
  Источник — экспорт дневника `he.diary.backup` v2 (`backup.json` из ZIP «Скачать всё»), `--backup` / `BBH_BACKUP`;
  без бэкапа сервер стартует, data-инструменты отвечают `isError: true` с честным текстом. `--catalog` /
  `BBH_CATALOG` по умолчанию `src/data/exercise-catalog-v2.json`.
- **Файлы:** `tools/bb-mcp/server.mjs`, `tools/bb-mcp/server.test.mjs` (34 теста: протокол, 5 инструментов,
  ошибки данных, нули-заглушки замеров, инвалидация кэша по mtime/size, `--catalog`, E2E `spawn`, битый JSON
  → `-32700`, чанки stdin, отсутствие `--backup`), `tools/bb-mcp/README.md` (приватность, путь экспорта,
  конфиг MCP-клиента, таблица инструментов), `package.json` (+1 строка: `"mcp:bbh": "node tools/bb-mcp/server.mjs"`).
- **Проверки:** `npx vitest run tools/bb-mcp/server.test.mjs` — 34 passed; type-check exit 0; prettier clean.

### 1.4. Доноры волны 2 (исследование)

- **`docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md`** — расширенный каталог: **105 уникальных GitHub-репозиториев**
  (пересечений с волной 1 нет), 14 категорий: ARM/стронгмен/грип/ТА/PL-мит, замеры и фото прогресса, лаборатория,
  добавки/напоминания, вода, сон/HRV/восстановление, осанка/мобильность/ЛФК, таймеры, рецепты/покупки/запасы,
  штрихкод/этикетки/OFF, self-hosted/трекеры/медиа, awesome-списки. Метаданные — GitHub Search API
  (62 запроса, 25 карточек `repos/…`), звёзды/лицензии — строго из API (30.12.2026).
- **Разбор открытого кода (§12):** `unstrap` (recovery/energy baseline: median/MAD, dead zone, z→score, фазы
  обучения), `SparkyFitness` (аллергены «мои», отчёты, дневник), `mealie` (импорт рецепта из schema.org JSON-LD),
  `medTimer` (планировщик напоминаний-«декораторов», остатки/срок годности/snooze), `smooth-app` + `veganify`
  (персонализированный рейтинг «подходит мне», tri-state теги vegan/vegetarian/palm-oil).
- **Топ-10 кандидатов следующей волны (§13):** напоминания добавок «как medTimer»; recovery-baseline по unstrap;
  аллергены «мои» + предупреждения; OFF-теги vegan/vegetarian/palm-oil + Eco-Score; импорт рецепта JSON-LD;
  фото прогресса (3 ракурса/календарь/time-lapse); пресеты таймеров; недельный meal-plan + список покупок;
  рендер «Пищевая ценность» из данных; плеер рутин мобильности/растяжки.
- Отложенные кандидаты волны 1 не дублировались (дополнены в §13); `AutoFixQueue`/`ComplianceCard` остаются
  без продюсеров данных; frozen-модули в кандидатах не предлагаются к правке.

### 1.5. Правки по ревью (reviewer → fix-first → исправлено)

- **P0 (bb-mcp):** `bbh_list_measurements` больше не отдаёт нули-заглушки `weightEntryToBodyMeasurement`
  (только положительные метрики; запись без них не считается замером) + тест на реалистичную форму.
- **P1 (StudioExerciseV2):** история больше не теряется из-за RU/EN-имён — ручной выбор упражнения дневника
  + честный статус `auto-none`; исключены разминочные сеты; поддержаны `weightKg` и `weight`; тесты на
  `WorkoutSession`, битый JSON, «Показать ещё»/сброс пагинации, пустой поиск, хост `ExerciseLabMerged`.
- **P1 (StudioExerciseV2):** убраны контролы «Цель», «Уровень подготовки», «RIR (цель)» и вывод «RIR N» —
  движок `buildPrescriptionV2` их не использует (в расчёте только подходы и повторы).
- **P2:** кэш `bb-mcp` инвалидируется по `mtime+size`, ошибки не кэшируются (тесты на перезапись/появление).
- **P3:** `initialize` согласует `protocolVersion`; проверка `jsonrpc: "2.0"`; пустые строки необязательных
  аргументов = «не задано»; кнопка «Каталог v2» без захардкоженного числа; честные тексты для bodyweight;
  защитный `cmpSide`/`safeHistory`; тесты на `--catalog`; `afterEach`-очистка истории качества.
- **Не менялось осознанно (P3-ниты):** десятичный разделитель (`fmtNum` панели — запятая, `reason/rounding`
  движка — точка), дублирование RU-словарей из `ExerciseDetailPage`, висячие `aria-controls` у `SegTextTabs`
  (наследие примитива StudioKit) — не влияет на данные/поведение.

## 2. Сводка проверок

| Проверка | Команда | Результат |
| --- | --- | --- |
| Типы | `npm run type-check` (`tsgo --noEmit`) | exit 0 |
| Новые/изменённые тесты | 12 файлов (studio-exercise-v2 15, quality-actions 9, bb-mcp 34, quality-hub-helpers 31, lab-exercise-ui 15, full-parity 6, picker-a11y 4, studio-exercise-detail 7, training-studio-hub 15, training-studio-routing 7, planner-new-features 18, studio-quality-extras 13) | **12 passed, 174 tests passed** |
| Движки студий | `vitest run src/engines/studios/__tests__` | **23 passed, 372 tests passed** |
| APK-маркеры | `npm run verify:apk-design` | `[check-apk-markers] OK` |
| Prettier | `npx prettier --check` по всем новым/изменённым файлам | clean |
| Production-сборка | `node --max-old-space-size=6144 ./node_modules/vite/bin/vite.js build` (после правок по ревью) | `✓ built in 4m 4s`; PWA precache 463 entries (106 006.79 KiB); `StudioExerciseV2-*.js` 842.05 кБ (gzip 165.71), `ExerciseLabMerged-*.js` 200.22 кБ (gzip 52.39), `StudioExerciseV2-*.css` 4.65 кБ |
| Визуальный QA | Playwright: 390×844 / 1440×900 × dark/light/amoled/apk-light | **18 проверок, 0 issues** |
| Ревью | `reviewer` (P0–P3) | fix-first → все P0/P1/P2 и P3-критичные закрыты (см. §1.5) |
| Верификация | `verifier` (независимый прогон) | п. 1–7, 9 — PASS (type-check 0, 12/174, 23/372, APK OK, prettier clean, ревью-пункты подтверждены, scope чист); п. 8 — одно замечание: устаревшие размеры чанков в §1.1 → исправлено на фактические (842.05 / gzip 165.71; 200.22 / gzip 52.39) |

## 3. Остаток / кандидаты

- `AutoFixQueue` (L-Q2) и `ComplianceCard` (L-Pd4) по-прежнему без продюсеров данных в UI (задел).
- Кандидаты следующих волн — см. §«Топ-10» в `docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md`.
- Известные мелочи из ревью, не влияющие на данные/поведение: десятичный разделитель в текстах движка
  (точка) vs форматтере панели (запятая), дублирование RU-словарей, висячие `aria-controls` `SegTextTabs`.
