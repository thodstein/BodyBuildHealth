# ARM: роли, RLS и шеринг — статус, развёрнутый контур и проверки (28.12.2026)

Статус: **применено в живом Supabase-проекте `dbdavxlgbextipxpdibk`** 28.12.2026.
Миграция: `supabase/migrations/20261228_arm_club_server.sql` (additive), версия `20261228`
записана в `supabase_migrations.schema_migrations`; тот же SQL добавлен в `supabase/bootstrap.sql`.
Применена через Management API:
`npx supabase@2.117.0 db query --linked --project-ref dbdavxlgbextipxpdibk --file supabase/migrations/20261228_arm_club_server.sql`
(прямой `db push` на этой машине по-прежнему падает — см. `docs/AGENTS-MEMORY.md`).

## 1. Что развёрнуто на сервере (применено и проверено live)

### 1.1 Таблицы (все под RLS; прямых грантов на запись нет)
- `public.arm_club_members`: `member_id uuid PK default gen_random_uuid()`, `club_id text`
  (4–40, `^[A-Za-z0-9_-]+$`), `member_token text` (`^tk_[0-9a-f]{32,64}$`), `role` (`owner | coach |
  athlete | viewer`), `display_name`, `joined_at`, `updated_at`, `unique(club_id, member_token)`,
  индекс по `member_token`. Единственный прямой грант — `select` (self-select политика
  `arm_club_members_self_read` сверяет `member_token` с `x-user-token`; чужие строки не видны).
- `public.arm_club_invites`: `code` PK (`^[A-Za-z0-9_-]{8,64}$`), `club_id`, `role` (`coach | athlete |
  viewer`), `created_by_token`, `created_at`, `expires_at` (`> created_at`), `used_by_token`.
  Политик и грантов нет — доступ только через RPC.
- `public.arm_program_ratings`: `program_id` (`^[a-z0-9_]+$`), `rater_token`, `stars` (1..5),
  `created_at`, `updated_at`, PK `(program_id, rater_token)`. Политик и грантов нет — только RPC.

### 1.2 RPC (10 функций; `security definer`, `set search_path = public`)
Личность вызывающего берётся **только** из заголовка `x-user-token` (как в `revoke_link_code` из
`20261220_link_codes_rls_hardening.sql`); токен **не** принимается параметром. Ни одна функция не
возвращает `member_token`/`rater_token` других участников.

- `arm_club_create(p_club_id, p_display_name)` — создаёт клуб, вызывающий становится `owner`
  (`club_id` должен быть свободен: любая строка членства запрещает дубль).
- `arm_club_accept_invite(p_code)` — одноразовый инвайт под `for update`, проверка срока,
  защита роли `owner` (`#variable_conflict use_column` — иначе `on conflict (club_id, …)` конфликтует
  с выходным параметром `club_id` в `returns table`), upsert с `updated_at = now()`, пометка
  `used_by_token`.
- `arm_club_members_list()` — участники клубов, где вызывающий состоит: `club_id, member_id, role,
  display_name, joined_at` (без токенов; для чужого/невалидного токена — пусто).
- `arm_club_invite_create(p_club_id, p_role, p_ttl_hours)` — `owner` приглашает `coach|athlete|viewer`,
  `coach` — только `athlete|viewer`; TTL 1..168 часов; код 12 hex-символов (верхний регистр).
- `arm_club_invite_revoke(p_code)` — создатель инвайта или `owner` клуба; `boolean`.
- `arm_club_member_set_role(p_member_id, p_role)` — только `owner`; роль `owner` не меняется.
- `arm_club_member_remove(p_member_id)` — `owner` удаляет `coach/athlete/viewer`, `coach` — только
  `athlete/viewer`; `owner` удалить нельзя.
- `arm_club_leave()` — выйти из клуба (кроме `owner`); возвращает число удалённых строк.
- `arm_program_rate(p_program_id, p_stars)` — оценка 1..5 (upsert по `(program_id, rater_token)`).
- `arm_program_rating_summary()` — публичный агрегат `program_id, votes, avg` (без токенов).

Все функции: `revoke all on function … from public` + `grant execute … to anon, authenticated`.
Статические проверки — `src/engines/arm/__tests__/arm-club-roles-sql.test.ts` (19 тестов).

### 1.3 Живая проверка 28.12.2026 (40 проверок, все PASS)
Проверено на боевом проекте анонимным ключом (`VITE_SUPABASE_ANON_KEY`) с тестовыми токенами
`tk_<hex>` (данные после проверки удалены; в таблицах 0 строк):
- прямой `select` анонимом: `arm_club_members` → `200 []` (RLS), `arm_club_invites` и
  `arm_program_ratings` → отказ; прямой `insert` анонимом → отказ;
- `arm_club_create` без/с битым `x-user-token` → `invalid caller token`; создание → строка `owner`;
  дубль `club_id` → `club already exists`;
- список: только свои клубы, без `member_token` (в т.ч. в сыром JSON), чужой токен → `[]`;
  прямой `select` под токеном участника возвращает только его строку (self-read);
- инвайт: `owner` создаёт `coach`, повторное использование → `invite is invalid or expired`;
  `coach` не может создать `coach`-инвайт (`forbidden`), но создаёт `athlete`; третий токен
  принимает инвайт; отзыв не-owner → `false`, owner → `true`, повторный → `false`,
  принятие отозванного → отказ;
- роли/удаление: `coach` не меняет роли (`forbidden`), `owner` меняет `athlete → viewer`; роль
  `owner` не меняется; `coach` не удаляет `coach`; `owner` удаляет `viewer`; `coach` выходит (1),
  `owner` выйти не может (0); не-участник не удаляет участника;
- рейтинги: `stars=9` → `invalid stars`, плохой `program_id` → `invalid program id`, без токена →
  `invalid caller token`; upsert двух токенов (5 и 4) → агрегат `votes=2, avg=4.50`, без токенов,
  читается любым вызывающим.

## 2. Клиентская часть (локальный + облачный контур)

- **Локальный состав клуба** (`he_arm_club_roster_v1`, `arm-club-roster.engine.ts`, карточка
  «Клуб и состав (локально)» в Pro → Тренер): роли — локальные метки состава для учёта и обмена
  файлами (CSV/JSON/текст, импорт-слияние), **не** контроль доступа; привязка к атлетам
  коуч-воркспейса (`athleteId`). Работает офлайн.
- **Серверный клуб** (`arm-club-server.engine.ts`, секция «Серверный клуб (Supabase)» в
  `arm-club-roster-card.tsx`): создать клуб, пригласить (роль/TTL), принять инвайт по коду,
  список участников, сменить роль/удалить (owner), выйти; личность — sync-токен устройства
  (`getActiveSyncToken()`, заголовок `x-user-token`). Без токена/облака секция честно показывает,
  что серверный клуб недоступен, и не подменяет локальный состав.
- **Оценки программ** (`arm-program-ratings.engine.ts`, `he_arm_program_ratings_v1` — локальный
  кэш агрегатов + моя оценка; `arm_program_rate` / `arm_program_rating_summary` на сервере):
  честный агрегат сообщества, без выдуманных чисел; офлайн показывается кэш последнего известного
  агрегата, отправка без сети/токена возвращает ошибку.
- **Шеринг файлами**: бэкап JSON + entity-слияние (`arm-backup-merge.engine.ts`), отчёт тренера MD,
  воркспейс JSON, план JPEG/JSON/CSV/ICS/print/MD, календарь ICS, экспорт профиля силы CSV/JSON.
  Всё офлайн, APK-safe через `src/core/apk-share.ts`.

## 3. Правила и границы

- Личность — только `x-user-token`; токен не принимается параметром RPC и не возвращается другим
  участникам (утечка `member_token` = доступ к облачным данным владельца `user_kv`).
- Прежде чем менять контур, перечитать: RLS на всех трёх таблицах; единственная политика — self-read
  на `arm_club_members`; гранты только `select` на `arm_club_members` и `execute` на 10 функций.
- Owner нельзя изменить инвайтом/`set_role`/удалить; выйти owner не может.
- Данные клуба (планы/заметки) остаются в `user_kv`; серверные таблицы содержат только членство,
  инвайты и агрегированные оценки.

## 4. Что это значит для пользователя

- Локально — как раньше: обмен планами/бэкапами/отчётами и локальный состав клуба офлайн.
- С подключённым облачным токеном — настоящий клуб на сервере: участники, роли, приглашения по
  коду, управление составом; плюс оценки программ сообщества (реальные агрегаты).
- Языки ARM-модуля: RU / EN / ES (третий язык — испанский, волна 28.12.2026 вечер, `src/data/arm-i18n*`):
  глобальный `Locale` приложения остаётся `'ru' | 'en'`, ARM-язык хранится в `he_arm_lang_v1` (по умолчанию
  следует глобальному). См. «Волна 2» ниже, `docs/ARM-TOP-TIER-WAVE-2026-12-28-EVENING.md` и
  `docs/ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` (§P2-5).

## 5. Волна 2 (28.12.2026, вечер): серверный контур v2 — применён live

Миграция `supabase/migrations/20261228_arm_club_server_v2.sql` (additive/идемпотентна; тот же блок
дописан в конец `supabase/bootstrap.sql`) **применена к живому проекту** `dbdavxlgbextipxpdibk`
(повторное применение — exit 0), версия в `supabase_migrations.schema_migrations` — `20261228`
(две миграции одной даты: v1 и v2; порядок применения — v1 → v2).

- `arm_club_members_list()` возвращает `is_self boolean`, `caller_role text` (в конце списка колонок;
  старые колонки не сдвинуты); `caller_role` — роль вызывающего **в клубе этой строки**, UI считает
  `isOwner`/`canManageRow` по каждому клубу отдельно (owner в клубе A + athlete в B → на строках B
  owner-кнопок нет); на своей строке нет смены роли/удаления, есть переименование себя и «Выйти».
- `arm_club_invites_list()` — активные (неиспользованные и неистёкшие) инвайты клубов, где вызывающий
  owner/coach: `club_id, code, role, created_at, expires_at`; токены не возвращаются; не-owner/coach —
  пустой список. UI: секция «Активные приглашения» (код, роль, срок; «Отозвать» — owner/coach клуба
  приглашения); создание инвайта — owner (любая роль) и coach (только `athlete/viewer`), как в SQL.
- `arm_club_accept_invite(p_code, p_display_name default '')` — имя при принятии (trim, 1..40, без
  управляющих символов; пустое — без имени; старый вызов с 1 аргументом совместим);
  `arm_club_set_display_name(p_display_name)` — переименовать себя во всех своих клубах
  (`invalid_display_name`); `arm_club_invite_revoke` разрешён также coach своего клуба.
- `arm_program_rate`: allowlist `program_id` `^[a-z0-9][a-z0-9_-]{2,47}$` (`invalid_program_id`),
  анти-сибил лимит — не более 20 НОВЫХ оценок в час и 100 в сутки на `member_token` (таблица событий
  `arm_rating_events` под RLS без политик/грантов; переоценка лимит не расходует; превышение —
  `rate_limited`). Гонка check-then-insert закрыта транзакционными advisory-lock'ами
  `pg_advisory_xact_lock(hashtext('arm_rate_member:' || token))` → `…'arm_rate_program:' || program_id`
  (порядок member→program, до любых select/delete/insert). Сохранены потолок 500 оценок/программа,
  `votes/avg` без токенов, запрет `__proto__`/`constructor`/`prototype`, `stars` 1..5. Строгий CHECK
  `arm_program_ratings.program_id` пересоздаётся как `NOT VALID` (legacy-строки v1 не ломают миграцию,
  новые insert/update проверяются).
- UI: даты `joinedAt/expiresAt` форматируются локально (RU `ДД.ММ.ГГГГ`, EN/ES ISO; невалидная — как
  есть); новые коды ошибок локализованы (RU/EN/ES через ARM-словари).
- **Живая проверка:** 73 проверки PASS (v2-колонки/`caller_role`, инвайты только owner/coach без
  токенов, accept с именем/без, set_display_name + валидация, запрет чужого переименования, 20 новых
  оценок ok → 21-я `rate_limited`, переоценка ok, `invalid_program_id`/`invalid stars`, v1-регресс,
  запрет прямого select `arm_rating_events`); тестовые строки удалены (0/0/0/0).
- **После ревью (29.12.2026):** обновлённая миграция пере-применена live (exit 0); проверено:
  advisory-lock'и в теле `arm_program_rate`, `arm_program_ratings_program_id_check.convalidated=false`,
  миграция `20261228` на месте, таблицы пусты (0/0/0/0); живой гонко-тест — 30 параллельных
  `arm_program_rate` одним токеном: ровно **20 accepted / 10 `rate_limited`**, строки удалены.
- **Ретенция и рост БД (29.12.2026, миграция `20261229_arm_club_rating_retention.sql`, применена live,
  версия `20261229` в `schema_migrations`):** замер до изменений — вся БД 23 MB, ARM-таблицы ≈232 kB
  (вкл. индексы), все счётчики 0/0/0/0. Добавлено: индекс `idx_arm_rating_events_created (created_at)`;
  в `arm_program_rate` — глобальная ретенция событий лимита `delete … where created_at <= now() -
  interval '2 days'` (после advisory-lock'ов, для ВСЕХ токенов: «забытые» токены больше не копят
  таблицу; окнам лимита нужны только час и сутки) + прежняя чистка своих событий; в
  `arm_club_invite_create` — чистка истёкших неиспользованных инвайтов (`expires_at <= now() and
  used_by_token is null`; принять их уже нельзя). `bootstrap.sql` синхронизирован (хвост = файл
  миграции). Живая проверка ретенции: 9/9 PASS (событие 3-суточной давности удалено вызовом
  `arm_program_rate`; истёкший инвайт удалён новым `arm_club_invite_create`; тестовые строки
  вычищены, таблицы 0/0/0/0). Тест `arm-club-roles-sql.test.ts` — 34.
- Ограничения (честно): аутентификации пользователей нет — личность по sync-токену; суточное окно
  100 оценок проверено статически/юнит-тестом (live проверено часовое 20/час, в т.ч. гонкой, и
  переоценка); потолок 500/программа live не гонялся (защищён advisory-lock'ом program);
  `arm_program_ratings` ограничен 500 строками на `program_id`, но allowlist в SQL — только regex
  (произвольные slug'и теоретически возможны; клиент шлёт id из `ARM_READY_PROGRAMS`).
