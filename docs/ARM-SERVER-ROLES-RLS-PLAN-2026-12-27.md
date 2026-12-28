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
- Дополнительные языки сверх RU/EN остаются отдельной задачей: для них сначала нужна полная EN
  локализация оставшихся RU-экранов и движковых пояснений. См. также
  `docs/ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` (§P2-5) и отчёт волны 28.12.2026.
