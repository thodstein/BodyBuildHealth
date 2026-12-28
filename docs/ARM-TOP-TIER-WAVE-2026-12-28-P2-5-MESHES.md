# ARM top-tier — волна 28.12.2026 (день): Supabase live (клубы/рейтинги, P2-5), детальные 3D-мышцы руки, вкладка «Борьба за столом», 53 пустых catch, латентный brick

Прогон после утренней волны (`1642cd175`). Старт: `HEAD == origin/main == 1642cd175`; в дереве были
WIP других сессий (biomechanics human-muscle-rig, skills/docs, `package.json`, `TrainingScreen.tsx`,
`VideoLabHub.tsx`, `public/mediapipe/wasm/*`, probe-файлы) — не трогались.

## 1. Supabase: доступ появился — серверный контур применён и проверен live

- Миграция `supabase/migrations/20261228_arm_club_server.sql` (additive, идемпотентна) применена в
  живом проекте `dbdavxlgbextipxpdibk` через Management API:
  `npx supabase@2.117.0 db query --linked --project-ref … --file supabase/migrations/20261228_arm_club_server.sql`;
  в `supabase_migrations.schema_migrations` записана версия `20261228` (`arm_club_server`). Тот же SQL
  добавлен в `supabase/bootstrap.sql`. Черновик `supabase/drafts/20261228_arm_club_roles.draft.sql` и
  тест `arm-club-roles-sql-draft.test.ts` удалены; их заменил `arm-club-roles-sql.test.ts` (19 тестов).
- Таблицы (все под RLS, прямой записи нет): `arm_club_members` (`member_id uuid PK`, `club_id 4–40`,
  `member_token tk_…`, роль `owner|coach|athlete|viewer`, `display_name`, `joined_at`, `updated_at`,
  `unique(club_id, member_token)`, self-select политика по `x-user-token` — единственная политика),
  `arm_club_invites` (одноразовый код, TTL, `created_by_token`, `used_by_token`), `arm_program_ratings`
  (`program_id`, `rater_token`, `stars 1..5`, PK `(program_id, rater_token)`).
- 10 RPC (`security definer`, `search_path = public`, личность только из `x-user-token`, без `p_token`
  и без возврата чужих токенов): `arm_club_create`, `arm_club_accept_invite`, `arm_club_members_list`,
  `arm_club_invite_create`, `arm_club_invite_revoke`, `arm_club_member_set_role`,
  `arm_club_member_remove`, `arm_club_leave`, `arm_program_rate`, `arm_program_rating_summary`.
  Пойманный на живом проекте баг `column reference "club_id" is ambiguous` в `arm_club_accept_invite`
  исправлен директивой `#variable_conflict use_column` (добавлено в миграцию, bootstrap и статический
  тест), после чего миграция переприменена.
- **Живая проверка: 51 проверка, все PASS** (анонимный ключ из `.env`, временные токены `tk_<hex>`,
  тестовые строки после проверки удалены — в таблицах 0 строк): прямой `select/insert` анонимом
  запрещён (кроме self-select своих строк `arm_club_members`); создание клуба/дубль (в т.ч. гонка
  второго owner → отказ); создание инвайта (owner/coach, запрет owner-роли и coach→coach);
  принятие/повторное использование/отзыв инвайта; код инвайта регистронезависим (нижний регистр +
  пробелы); после удаления coach его активные инвайты перестают работать; список без `member_token`
  (в т.ч. в сыром JSON), чужой токен → `[]`; смена ролей/удаление/выход (owner нельзя
  изменить/удалить/выйти); рейтинги: валидация, upsert, агрегат `votes/avg` без токенов,
  `__proto__`/`constructor`/`prototype` отклоняются.
- **Харденинг после ревью:** частичный unique-индекс `idx_arm_club_members_one_owner` (один owner на
  клуб, `unique_violation` → `club already exists`); `member_remove`/`leave` гасят активные инвайты
  удаляемого токена; `accept_invite` нормализует код (`upper(trim())`), а `v_removed := found`
  фиксирует результат удаления участника (поймано live-проверкой); `arm_program_rate` — потолок 500
  оценок на программу (своя переоценка разрешена) и явный отказ prototype-ключей (CHECK + raise);
  `arm_program_rating_summary` — `order by votes desc limit 200`. Миграция переприменена, bootstrap
  синхронизирован.
- Клиент: `arm-club-server.engine.ts` (RPC-обёртки, ошибки → коды, `armClubServerConfigured`),
  `arm-program-ratings.engine.ts` (агрегаты + моя оценка, локальный кэш `he_arm_program_ratings_v1`,
  честный офлайн-фолбэк). UI: секция «Серверный клуб (Supabase)» в `arm-club-roster-card.tsx`
  (`data-arm="v3-club-server"`, создать/пригласить/принять/состав/роль/удалить/выйти, при отсутствии
  токена/облака — честное уведомление) и `ArmProgramRatingBlock` в `arm-program-library-v2.tsx`
  (`prog-rating`, 5 звёзд, агрегат, ошибки без падения).
- Тесты: `arm-club-server.test.ts` (17), `arm-program-ratings.test.ts` (17), `arm-v3-club-roster.test.tsx`
  (12: 8 прежних + 4 новых), `arm-program-ratings-ui.test.tsx` (6).
- Нюанс честности: RPC `arm_club_members_list()` не возвращает признак «я owner», поэтому в UI
  owner-действия доступны и для чужих строк, а реальную авторизацию (включая `forbidden`) обеспечивает
  сервер; строки owner заблокированы. Документ: `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md`.

## 2. Индивидуальные 3D-мышцы руки (меши найдены: BodyParts3D, копирование разрешено)

- Источник: BodyParts3D 4.0 (`isa_BP3D_4.0_obj_99.zip`, DBCLS, CC BY 4.0; копирование/адаптация
  разрешены, атрибуция — `public/models/ARM_MUSCLES_ATTRIBUTION.md`, в UI бренды не показываются).
- Новый воспроизводимый сборщик `scripts/build-arm-muscles-glb.mjs` (чистый Node: скачивает zip в
  `%TEMP%/opencode/bp3d`, сам читает zip, парсит OBJ, пишет GLB + `arm-muscles-meta.json`; поддерживает
  `--src <dir>` для локальных OBJ и `--no-download`). Собирает `public/models/arm-muscles.glb`:
  **120 мешей** (55 мышц × 2 стороны + 5 костей × 2), **400 706 треугольников**, 291 644 вершины,
  **9.48 МБ** (≤35 МБ), без текстур (только PBR-цвета), в метрах/Y-up, с якорями shoulder/elbow/wrist.
- Покрытие: бицепс (длинная/короткая головки), трицепс (3 головки), брахиалис, брахиорадиалис,
  дельта (3 части), манжета/большая и малая круглая, клювовидно-плечевая, круглый пронатор (2 головки),
  квадратный пронатор, супинатор, сгибатели/разгибатели запястья и пальцев (FCR, FCU 2 части,
  palmaris, FDS 2 части, FDP, FPL, ECRL/ECRB, ECU 2 части, EDC, EI, EPL/EPB, APL), тенар/гипотенар,
  червеобразные, тыльные/ладонные межкостные + кости (humerus, radius, ulna, scapula, clavicle).
- `src/data/biomechanics/arm-muscle-meshes.ts`: RU/EN-подписи, маппинг 18 `ARM_MUSCLES` → конкретные
  мышцы (`ARM_KEY_TO_MUSCLE_MESHES`), `armTechniqueMuscleMeshes` (hook/toproll/press: меши + честные
  `unmappedArmKeys`: `back_pressure`, `core_anchor` — их в ассете нет), `armTechniqueMuscleLabels`,
  честные тексты гранулярности (широчайшие/корпус не входят).
- UI: `ArmMuscles3D.tsx/.css` (свой Three-сцен, один WebGL, on-demand rAF, пауза вне вьюпорта,
  dispose/forceContextLoss, raycast-клик с подписью, без примитивов) и переключатель
  «Группы | Мышцы (детально)» (`data-arm="arm-anatomy-3d-mode"`) в `BiomechanicsArmAnatomy3D.tsx`;
  по умолчанию — прежний групповой режим open-anatomy. В детальном режиме — список подсвеченных мышц,
  пометка «вне ассета» для `back_pressure`/`core_anchor`, честная гранулярность.
- Тесты: `arm-muscles-3d.test.tsx` (10: маппинг, GLB/meta-целостность, RU/EN fallback, переключатель
  режимов, отсутствие брендов/сырых ключей). E2E `arm-3d-visual.mjs` проверяет режим мышц на 5 прогонах.

## 3. Вкладка «Борьба за столом» (3D-симуляция поединка + коррекция углов + нагрузка слабых точек)

- `src/engines/arm/arm-table-match.engine.ts` (детерминированный, без случайности/часов):
  `parseArmMatchAngles`, нагрузки `armMatchLoadForWeakPoint`/`armMatchLoads` (эвристика 20–50% в
  диапазоне, >80% ширины → warn, вне диапазона 62–95% → danger; точки без числового угла — 45% и
  честная пометка), `armMatchPower` (запас по выбранной точке + штраф за danger у остальных),
  `stepArmMatch` (соперник 0.5±0.22 по синусоиде, progress −1..+1, фазы ready/go/attack/defend/middle/
  pin_win/pin_loss), `armMatchPose` (предплечье/кисть/ротация/наклон для 3D-рига).
- `ArmWrestlingMatch3D.tsx`: 3D-сцена — стол с подушками (зелёная — вы, красная — соперник), две руки
  из `arm-muscles.glb` (сегментные группы плечо/предплечье/кисть вращаются вокруг локтя/запястья,
  без листов плечевого пояса), подсветка мышц слабых точек цветом уровня нагрузки (ok/warn/danger)
  только на вашей руке; при пересечении мышц побеждает самая тяжёлая нагрузка (danger > warn > ok,
  выбранная точка в приоритете при равенстве) — порядок списка не перекрашивает danger; рука
  соперника — нейтральный сине-серый тон; HUD позиции; вне сцены — кнопки техники, слабые точки,
  три слайдера углов (общие с «Справочником»),
  кнопка «Угол к рабочему диапазону», Старт/Пауза/Сброс, индикатор перевеса/фаз, список нагрузок с
  коррекцией и честный дисклеймер («учебная детерминированная модель, не измерение и не диагноз»).
- Монтаж: третья кнопка `biomech-armwrestling-mode-match` («Борьба за столом» / "Table match") в
  `BiomechanicsArmwrestlingPanel.tsx`, lazy + Suspense; `data-testid="armw-match"`, fallback без WebGL
  (`armw-match-fallback`) с работающими углами/нагрузками/коррекцией.
- Тесты: `arm-table-match.test.ts` (10), `arm-wrestling-match.test.tsx` (5: lazy/fallback, нагрузки,
  коррекция, техника, запуск/сброс, EN без кириллицы). E2E `arm-3d-visual.mjs`: клик по вкладке,
  канвас, запуск матча (`data-phase`/`data-progress`), смена техники, непустой скриншот.

## 4. 53 пустых `catch {}` и латентный `brick`

- `ArmAutoConstructor.tsx` (42) и `ArmDiagnosticsHub.tsx` (11): в каждый пустой `catch` добавлен
  поясняющий комментарий по смыслу `try` (поведение не менялось, без console/throw).
- Латентный `brick`: единый `isArm3dDemoKind(kind)` в `src/data/exercise-arm-media.ts`
  (`talktofit|brick` — 3D), используется в `arm-exercise-media.tsx`, `arm-exercise-library-v2.tsx` и
  `arm-exercise-guide.ts` (через `armLicensedDemoLabels`); регрессионные тесты на истинность и parity
  по всем 167 упражнениям; генератор `scripts/build-exercise-arm-media.mjs` теперь тоже эмитит helper
  (перегенерация больше не ломает сборку).
- Статический тест `arm-ui-hygiene.test.ts` (5): 0 пустых `catch {}` в ARM-исходниках, 0 `console.log`/
  `debugger` (кроме разрешённого `console.warn` в `arm-split-patterns.ts`), helper определён и
  используется без локальных дублей.

## 5. Проверки волны

- ARM-движок (Vitest threads, 6 чанков 40×5 + 1): **201 файл / 2938 тестов passed**
  (662 + 654 + 627 + 561 + 432 + 2). После правок по ревью: `arm-program-ratings.test.ts` — 20,
  `arm-club-roles-sql.test.ts` — 19, `arm-table-match.test.ts` — 10.
- ARM UI (чанки 32/32/32/30): **126 файлов / 1065 тестов passed** (363 + 246 + 214 + 242);
  `biomechanics-lab-hub.test.tsx` — 21 passed отдельно; `arm-v3-club-roster.test.tsx` — 14
  (включая owner-leave=0 и верхний регистр кода инвайта).
- `npm run type-check` (tsgo) — **EXIT 0** (в середине волны чужие WIP-ошибки
  `BiomechanicsLiveAnatomy3D.tsx`/`biomechanics-armlifting-en.ts` исчезли к концу — их починила
  другая сессия).
- `npx prettier --check` по нашим файлам (кроме `.glb`/`.sql`) — clean; `git diff --check` — exit 0;
  `verify:apk-design` — OK; `verify:apk-ci` — OK; `verify:biomechanics` — OK (65 prod-файлов).
- Production Vite build (`--max-old-space-size=6144`, напрямую) — **EXIT 0**, PWA precache
  **393 entries, 98 043.60 KiB** (включает `arm-muscles.glb` и новые lazy-чанки).
- `node e2e/arm-auto-smoke.mjs` — **PASS** (`…/backup-merge-preview/club-roster`);
  `node e2e/arm-auto-visual.mjs` — **PASS** (84 PNG, `%TEMP%\arm-auto-visual-U2KC50`);
  `node e2e/arm-3d-visual.mjs` — **PASS** (`OK: arm 3D visual QA passed`, 5 прогонов, **40 PNG**:
  группы + женская модель + мышцы + борьба, `%TEMP%\arm-3d-visual-RtLFBp`).
- Живой Supabase: **51/51 проверок PASS** (33 базовых + 7 отзыв/удаление + 11 харденинг: нижний
  регистр кода, каскад инвайтов при удалении coach, `club already exists` для второго owner,
  отказ `__proto__`/`constructor`), тестовые данные удалены (0/0/0 строк).

## 6. Что осталось / честные границы

- **Языки сверх RU/EN** (вторая часть P2-5) не добавлялись: по роадмапу они идут «только после полной
  EN», а вне RU/EN остаются крупные RU-only экраны (`ArmAutoConstructor`, `ArmliftingDiagnosticsHub`,
  `ArmDiagnosticsHub`, `arm-hub-*`, `arm-rulebook-panel` и др.) и тексты движковых пояснений
  (`arm-rationale`, `arm-exercise-guide/why`, глоссарий/методология); выбор третьего языка — продуктовое
  решение. Это отдельная волна, не скрытая заглушка.
- Серверный контур проверен функционально (RLS/RPC/инвайты/рейтинги), но без нагрузочного теста и без
  отдельного тестового проекта; SQL остаётся additive и воспроизводимым из миграции. Защита от
  сибил-накрутки рейтингов ограничена потолком 500 оценок на программу (аутентификации пользователей
  в контуре нет — личность = sync-токен); перечня активных инвайтов для owner в UI нет (инвайты
  удалённого участника гасятся автоматически, отзыв — по коду).
- В UI серверного клуба owner-действия показываются и для не-owner строк (сервер вернёт `forbidden`) —
  осознанный компромисс без признака «я owner» в RPC. Принятый по инвайту участник получает пустой
  `display_name` (в списке виден UUID) — RPC переименования пока нет.
- 3D-сцена борьбы — учебная сегментная анимация (плечо/предплечье/кисть как группы мешей) без
  полноценной физики тканей; нагрузка — эвристика по углу, не измерение силы.
- `arm-muscles.glb` не сжат meshopt/Draco (9.48 МБ, 400 706 треуг.) и декодируется целиком в обеих
  3D-сценах; на физическом Android WebView FPS/RAM не измерялись (нужен замер и, при необходимости,
  meshopt-сжатие/лёгкий subset для сцены борьбы).
- BodyParts3D-набор содержит только анатомическую мужскую модель; в детальном режиме выбор пола скрыт
  и в UI есть пометка об этом. Клик по мышце в 3D-сцене (raycast-подпись) тестами jsdom не покрыт —
  проверяется визуально/e2e.
