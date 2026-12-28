# ARM top-tier — волна 28.12.2026 (утро): P2-2 локальный клуб/состав, P2-3 3D-анатомия руки, EN-срез, гигиена

Прогон `/max` 28.12.2026 07:45 (Asia/Vladivostok). База на старте: `471258782` (= `origin/main`),
наш предыдущий коммит `16d629df2`. В дереве были чужие незакоммиченные изменения других сессий
(`public/mediapipe/wasm/*`, `TrainingScreen.tsx`, `VideoLabHub.tsx`, `.tmp.driveupload.old/`, `ody-loc.txt`,
`probe*.bin`, `public/main-hero.webp`) — не трогались.

## 1. Что сделано

### 1.1 P2-2 — локальный контур клуба/состава (роли только как метки, не access control)
- `src/engines/arm/arm-club-roster.engine.ts` (новый): ключ `he_arm_club_roster_v1` (non-health,
  попадает в бэкап/облако как обычный ключ), кап `ARM_CLUB_MEMBERS_CAP = 100`, роли
  `owner | coach | athlete | viewer` (`ARM_CLUB_ROLE_RU/_EN`), честный дисклеймер RU/EN.
  - `normalizeArmClubRoster` (prototype-safe, slug-id `mem_<slug>[_N]`, дедуп «первая запись», капы);
  - `addArmClubMember` / `updateArmClubMember` (в т.ч. `null`-очистка `note`/`athleteId`) /
    `removeArmClubMember` / `setArmClubName`; `armClubRoleCounts`;
  - детерминированные `exportArmClubRosterJson` / `importArmClubRosterJson`
    (`format: 'arm-club-roster'`, коды `empty | json | format | version`, лимит 512 КБ);
  - `mergeArmClubRosters` (union по id, локальные записи не перетираются, `clubName` — локальное при
    наличии, иначе из входящего); `buildArmClubRosterCsv` (RFC-4180-подобно, CRLF, анти-формулы `'`);
  - `loadArmClubRoster` / `saveArmClubRoster` / `clearArmClubRoster`.
  - Экспорт из `src/engines/arm/index.ts`. Без часов/случайности: `nowIso` передаётся аргументом.
- UI: `src/ui/screens/TrainingScreen_parts/arm-club-roster-card.tsx` (новый) — карточка
  «Клуб и состав (локально)» в Pro → Тренер (под `ArmCoachWorkspaceCard`, `data-arm="v3-club-roster"`,
  существующие `data-arm` и вкладки не менялись): название клуба, добавление/роли/редактирование/удаление,
  привязка к атлетам локального коуч-воркспейса (`he_arm_coach_workspace_v1`, профиль не дублируется),
  экспорт JSON/CSV/текст (`src/core/apk-share.ts`), импорт JSON со слиянием, RU/EN, дисклеймер
  «роли — локальные метки состава, НЕ контроль доступа; серверные таблицы/RLS/RPC не развёрнуты —
  внешний блокер».
- Безопасный черновик SQL (на момент утренней волны): `arm_club_members`, `arm_club_invites`
  (CHECK роли/форматы, PK, RLS, self-select политика, `revoke all` + точечные гранты), `security definer
  set search_path = public` функции `arm_club_accept_invite(p_code)` и `arm_club_members_list()`.
  После ревью: личность вызывающего берётся **только** из заголовка `x-user-token` (как в
  `revoke_link_code`), токен не принимается параметром RPC; `arm_club_members_list()` возвращает
  `club_id, member_id, role, display_name, joined_at` без `member_token` других участников. Позже в тот же день черновик перенесён
  в `supabase/migrations/20261228_arm_club_server.sql`, расширен и **применён** в живом Supabase —
  см. `docs/ARM-TOP-TIER-WAVE-2026-12-28-P2-5-MESHES.md` и `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md`.
- На момент утренней волны серверные роли/RLS/RBAC/приглашения были внешним блокером (нет доступа к
  Supabase); позже 28.12.2026 доступ появился, контур развёрнут и проверен live (см. новый отчёт).
- Тесты: `arm-club-roster.test.ts` (27), `arm-club-roles-sql.test.ts` (19, заменил черновик-тест),
  `arm-v3-club-roster.test.tsx` (8; позже 12 с серверной секцией).

### 1.2 P2-3 — 3D-анатомия руки в ARM (реальные локальные open-anatomy GLB, офлайн)
- `src/data/biomechanics/arm-anatomy-map.ts` (новый): маппинг всех 18 `ARM_MUSCLES` (+legacy
  `biceps_short`) на **группы** open-anatomy (`forearm_muscles`, `upper_arm_muscles`, `hand_muscles`,
  `deltoid`, `shoulder_muscles`, `rotator_cuff`, `back_muscles`; `core_anchor` → торс), функции
  `armMuscleAnatomyKeys`, `armTechniqueAnatomyKeys` (hook/toproll/press → `anatomyKeys`/`armKeys`/
  `torsoKeys`/`unmappedMuscles`), `armAnatomyVisibleKeys` (база руки = 7 групп мышц + 5 костей стороны,
  без дублей), `armAnatomyFocus` (цель/дистанция по якорям `shoulder/elbow/wrist`, отдельные
  координаты для female), `armAnatomyGroupLabel` (RU/EN), честные тексты гранулярности/пустого торса.
- `BiomechanicsOpenAnatomy3D.tsx` — обратно совместимые опциональные пропсы (дефолты = прежнее
  поведение байт-в-байт): `visibleKeys` (whitelist мешей, скрывает всё вне набора), `highlightedAnatomyKeys`
  (amber на несколько групп, объединение с `selectedAnatomyKeys`), `focusTarget`/`focusDistance`
  (камера на руку, лимиты 0.2..3, корректный возврат при снятии/смене `view`/`fitNonce`),
  `badgeTitle`/`hintText`/`fallbackText`/`fallbackKicker`; после ревью добавлен `locale?: 'ru' | 'en'`
  (дефолт `'ru'`) и `OPEN_ANATOMY_CHROME_TEXT` — EN-строки aria-label, загрузки, ready-пилюли, подсказки,
  бейджа, kicker и перевода причины недоступности (без кириллицы в EN-fallback; hover/подписи — `label`
  каталога).
- `BiomechanicsArmAnatomy3D.tsx` + `.css` (новые): карточка «3D-анатомия руки» — техника
  hook/toproll/press, сторона (правая/левая), пол (муж/жен), сцена только рука (без кожи/органов/
  сосудов/нервов, skeleton+muscles), список подсвеченных групп, клик по группе, честная пометка
  «группы, не отдельные мышцы; `core_anchor`/кор вне 3D-руки», без брендов/лицензий в видимом тексте.
- `BiomechanicsArmwrestlingPanel.tsx` — сегмент «Справочник | 3D-анатомия» (`role="group"`,
  `aria-pressed`, ≥44px, дефолт `guide` с прежним контентом и testid; подписи кнопок/lazy-fallback
  RU/EN через `useLocale`); 3D монтируется только на своей вкладке через `React.lazy` + `Suspense`
  (один WebGL, при возврате — размонтирование → dispose).
- Честные ограничения: в open-anatomy нет отдельных мешей для двуглавой (длинной/короткой),
  трёхглавой, брахиалиса, брахиорадиалиса, пронатора/супинатора, сгибателей/разгибателей запястья и
  пальцев, тенара — только 6 крупных групп на руку (+плечевой пояс), поэтому подсветка идёт на уровне
  групп; модель статична; загружается полный GLB (~7.6/8.1 МБ, ~1.03/1.17 млн треуг.), рендерится
  только рука; FPS/RAM на физическом Android не измерялись (SwiftShader-скриншоты).
- Тесты: `arm-anatomy-3d.test.tsx` (18), `biomechanics-open-anatomy.test.tsx` (+1 на обратную
  совместимость, всего 16). E2E: `e2e/arm-3d-visual.mjs` (headless Chromium/SwiftShader, 390×844 и
  1440×900, dark/light/amoled, проверка непустого canvas, hook/toproll/press, сторона/пол, overflow,
  консоль; после ревью — ожидание конца загрузки до проверки fallback, ошибки импорта canvas/съёмки
  попадают в `issues`, а не в ложное «пустая сцена»).

### 1.3 EN-срез
- `ArmHeatmap.tsx`: полная RU/EN-локализация (заголовок, легенда, статусы `no landmark`/`no volume`/
  `above MRV`/`MAV→MRV`/`MEV→MAV`/`below MEV`, aria-label svg и ячеек `week N`, `ARM_MUSCLE_EN`,
  плюрализация `1 set`/`N sets`, hover/`onToast`); RU-строки и формат RU aria-label — дословно прежние.
- `arm-ped-context.engine.ts`: добавлены `armPedHonestyLineEn`, `armPedSummaryEn`,
  `armPedSafetyFlags(ctx, locale = 'ru')` (дефолт `'ru'` — прежнее поведение; в `'en'` те же
  id/severity/sourceIds и английские сообщения для 6 флагов; `female_risk` — EN-строки, если они есть,
  иначе честный EN-фолбэк без сырого русского). RU-функции не менялись.
- `arm-ped-ui.tsx`: `useArmPedState` выбирает EN-версии `summary`/`honesty`/`flags` при `locale==='en'`,
  WAF-источник и ввод веществ в EN без русских подписей.
- `arm-planner-v2.tsx`: баннер `libraryMeta.warnings` в EN показывает количество предупреждений
  (`warnings: N (technical details are shown in the Russian locale)`) вместо RU-строк.
- Тесты: `arm-heatmap.test.tsx` (+EN), `arm-ped-context.test.ts` (20, +EN-ветки),
  `arm-ped-ui-en.test.tsx` (новый).

### 1.4 Гигиена и мелкие фиксы ревью
- `arm-builder.engine.ts`: множитель `strongPoints` ×0.9 больше не «съедается» округлением при малых
  MRV (≤5): итог сравнивается с расчётом без strong-фактора (минимум на 1 подход меньше, пол 3);
  tendon-cap и humerus-cap учитывают strong-множитель; без `strongPoints` поведение идентично.
  `arm-strong-points.test.ts` +1 тест (включая `labMrvMultiplier: 0.6` и `beginner`).
- Сырые id в UI: `ArmDiagnosticsHub.tsx` — слабые точки через `ARM_BIOMECH[wp].label` (тост топ-3,
  подпись применения в планировщик, тост «Применено»), источники рекомендаций — `REC_SOURCE_RU`
  (`arm-plan-score` → «оценка плана», `arm-readiness` → «готовность», `arm-waf-2026` → «WAF 2026» и т.д.);
  тесты `arm-hub-recommendations-2026-12.test.tsx` обновлены (проверяют ярлык и отсутствие сырого id).
- `arm-protocol-import.engine.ts` и `arm-v3-tools.tsx`: источник пробы — `JSON | CSV | OCR/PDF | текст`
  (`text` в EN) вместо сырого enum; тест в `arm-v3-residuals.test.ts`.
- `arm-advanced-cards.tsx`: подписи подтянутых замеров через `ARM_MEASUREMENT_LABEL` вместо camelCase-ключей.
- Удалён неиспользуемый импорт `ARM_CHARACTER_RU` (`arm-plan-viewer-v2.tsx`); убраны лишние
  default-импорты `React` (`arm-planner-v2.tsx`, `arm-v3-tools.tsx`, `arm-ex-swap-sheet.tsx`,
  `arm-recovery-card.tsx`, `arm-technique-advisor-card.tsx`); `ArmTechniqueCard.tsx` — пояснение к
  пустому `catch`.
- `src/data/exercise-arm-media.ts`: удалены дублирующиеся ключи `reverse_curl_cable` и `wrist_curl_db`
  (вторые записи перекрывали первые — поведение не изменилось).
- E2E: `arm-auto-smoke.mjs` — сценарий Pro → Тренер (клуб-ростер: добавление, роль, счётчики,
  дисклеймер, импорт-слияние JSON); `arm-auto-visual.mjs` — скриншоты `pro-coach-club` (6 тем/размеров;
  локальный состав клуба очищается перед каждой темой, чтобы участники не накапливались).

### 1.5 Правки по ревью (reviewer, fix-first)
- **SQL-черновик:** RPC больше не принимают токен параметром (`p_token`), а `arm_club_members_list()`
  не возвращает `member_token` других участников; добавлены статические тесты на отсутствие `p_token`,
  на отсутствие `member_token` в `returns table`/выборке и на заголовочный `x-user-token`.
- **3D EN:** служебные строки сцены и причина fallback локализованы (`OPEN_ANATOMY_CHROME_TEXT`,
  `locale`), `ARM_ANATOMY_FALLBACK_EN` содержит `{reason}`; тесты на RU-дефолты и EN без кириллицы.
- **Карточка клуба:** список атлетов перечитывается при каждом рендере (новый атлет коуч-воркспейса
  появляется без перемонтирования), переименование клуба идёт через `commit` (ошибка Storage
  показывается, а не глотается), расширен regex тона предупреждений; убраны лишние default-импорты `React`.
- **EN-остатки:** `arm-plan-viewer-v2` в EN показывает количество `validation.errors/warnings` и
  `safetyWarnings` с честной пометкой «details are shown in the Russian locale» (вместо RU-строк),
  предупреждения импорта — количеством; `arm-v3-tools` — человеческие подписи снаряда в EN
  (Rolling Thunder / Apollon's Axle); `arm-planner-v2` не пишет «warnings: 0» при пустом списке;
  `ArmDiagnosticsHub` fallback слабых точек в подписи моста — через `ARM_MUSCLE_RU`.
- **Новые тесты:** strongPoints для tendon-cap / `side_pressure` (humerus-cap) / `gripFocus`;
  CSV-инъекция в `note`; ошибка Storage при переименовании клуба и живое обновление атлетов;
  SQL token-leak guard; EN-строки 3D-сцены и карта причин.
- **Повторная проверка ревью (minor):** EN-сообщение импорта плана больше не вставляет RU-строки
  `res.warnings` (количество + пометка про русскую локаль, локальные заметки — как есть); успешное
  переименование клуба сбрасывает старый текст ошибки; try/catch для press/female-скриншотов и
  проверка `femaleStats.error` в `e2e/arm-3d-visual.mjs`; уточнены формулировки в
  `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md`. Новых blocker/major по повторной проверке нет.

## 2. Честные границы и остаток
- **P2-2 серверная часть** (таблицы/RLS/RPC/приглашения на Supabase): черновик SQL готов и покрыт
  статическими тестами, но **не применялся** — нет доступа к проекту/credentials. Локальный ростер даёт
  только метки состава, экспорт/импорт и учёт; это прямо написано в UI и документации.
- **P2-3 3D**: гранулярность — группы open-anatomy, а не отдельные мышцы (в ассете их нет); `core_anchor`/
  торс в 3D-руке не подсвечиваются (только текстовая пометка); модель статична; полный GLB декодируется
  целиком (~7.6–8.1 МБ, ~1 млн треуг.); FPS/RAM на реальном Android/GPU не измерялись; камера в
  focus-режиме использует ракурс `oblique`.
- **EN-остаток**: крупные RU-only экраны (`ArmAutoConstructor`, `ArmDiagnosticsHub`,
  `ArmliftingDiagnosticsHub`, `arm-hub-tabs1/2`, `arm-hub-panels`, `arm-rulebook-panel`,
  `arm-advanced-cards`, `arm-live-log-card`, `arm-video-tracker`, контент `ArmKnowledgeHub`) и часть строк
  движка (plan explanations/rationale/validation, глоссарий, методология) — отдельная волна.
- **P2-5** (доп. языки/комьюнити/рейтинги) — не в этой волне; закрыто частично/отдельно позже 28.12.2026:
  серверные клубы/приглашения, рейтинги программ, детальные мышцы и вкладка «Борьба за столом» —
  `docs/ARM-TOP-TIER-WAVE-2026-12-28-P2-5-MESHES.md`; языки сверх RU/EN остаются отдельной задачей.
- Пустые `catch {}` в крупных ARM UI-файлах (54: `ArmAutoConstructor` 42, `ArmDiagnosticsHub` 11,
  `ArmTechniqueCard` 1 — последний закрыт комментарием) — механический дифф на отдельную волну;
  a11y-нарушений (кнопки без обработчиков, поля без label/aria, иконки без aria-label) не найдено.
- Латентное: `arm-exercise-media.tsx` считает 3D-демо и `brick`, движок (`arm-exercise-guide.ts`) —
  только `talktofit`; в данных записей `brick` нет (`LICENSED_DEMO` типизирован как `talktofit | namnq`).

## 3. Проверки волны (28.12.2026, утро; после правок по ревью)
- ARM-движок (Vitest threads, 5 чанков по 40/40/40/40/38): **198 файлов / 2878 тестов passed**
  (638 + 656 + 621 + 556 + 407). Ранее (до правок по ревью) 4 чанка по 50 дали 2875 тестов; третий
  50-файловый чанк один раз упал нативным `0xC0000005` (крэш воркера, не тест) — те же файлы зелёные
  при разбиении на 25+25; после правок полный прогон на чанках по 40 прошёл без падений.
- ARM UI (threads, чанки 16+16 / 32 / 32 / 26): **122 файла / 1031 тест passed**
  (146 + 217 + 244 + 218 + 206). Первый 32-файловый чанк один раз упал на `ENOSPC: no space left on
  device` (на диске C оставалось ~1.8 ГБ; упали 4 файла `arm-constructor-*` на сборе) — они же и весь
  первый чанк зелёные при повторном прогоне 16+16; к коду отношения не имело.
- `biomechanics-open-anatomy.test.tsx` — 16 passed, `biomechanics-lab-hub.test.tsx` — 21 passed
  (+ ранее `biomechanics-motion-sim.test.tsx` / `biomechanics-i18n.test.tsx` — 42 passed);
  `exercise-arm-media.test.ts` — 4 passed.
- `npm run type-check` (tsgo) — **EXIT 0**; `npx prettier --check` по нашим файлам (кроме `.sql`) — clean;
  `verify:apk-design` — OK; `verify:apk-ci` — OK; `verify:biomechanics` — OK (62 prod-файла — часть
  добавлена другими сессиями, open-anatomy 128/133 мешей, 147 структур, 41 группа мышц);
  `git diff --check` по нашим путям — exit 0; SQL-черновик — LF, без хвостовых пробелов.
- Production Vite build (direct, без sync-скриптов) — **EXIT 0** на `--max-old-space-size=6144`
  (PWA precache 389 entries, 97 904.09 KiB; в финальной сборке дерево включает и параллельный WIP
  других сессий); один прогон сборки был прерван рестартом сервера окружения, пересобран с нуля.
- `node e2e/arm-auto-smoke.mjs` — **PASS**
  (`home/library/detail/fast/plan/why/analysis/export/pro/ped/backup-merge-preview/club-roster`).
- `node e2e/arm-auto-visual.mjs` — **PASS** (`overflow/console/tap checks OK`, 84 PNG в
  `%TEMP%\arm-auto-visual-O0bh1S`, +6 новых `pro-coach-club`, состав клуба очищается между темами).
- `node e2e/arm-3d-visual.mjs` — **PASS** (`OK: arm 3D visual QA passed`, 5 прогонов 390×844 dark/light/
  amoled + 1440×900 dark/light, 20 PNG в `%TEMP%\arm-3d-visual-czCixS`).
