# Web Push (web/TG) и приватность профиля (friends/public)

Статус на 2026-12-20 (волна 26): серверный каркас и клиент готовы в репозитории,
но **не задеплоены** — внешние условия отсутствуют (см. «Блокеры»). Всё, что
можно проверить локально, покрыто тестами; без ключей/сервера UI честно
показывает причину и не имитирует работу.

## 1. Web Push для фоновых напоминаний (web/TG)

APK получает фоновые напоминания через системные `LocalNotifications` (Capacitor).
На web/TG таймеры работают только при открытой вкладке, а `public/sw.js` —
самоудаляющийся legacy-воркер. Для настоящего фона добавлен отдельный контур:

- `public/push-sw.js` — Service Worker: `push` → `showNotification` (title/body/tag),
  `notificationclick` → фокус/открытие вкладки.
- `src/core/web-push.ts` — клиент:
  - `getWebPushCapability()` — честная причина недоступности: `native` (APK),
    `no-config` (нет `VITE_WEB_PUSH_PUBLIC_KEY` или облака), `no-token` (облако
    не привязано), `unsupported` (браузер/WebView), `ok`;
  - `enableWebPush()` — разрешение → `navigator.serviceWorker.register('/push-sw.js')`
    → `PushManager.subscribe({ userVisibleOnly, applicationServerKey })` →
    RPC `web_push_register` (endpoint, p256dh, auth; токен владельца `tk_...`);
  - `disableWebPush()` — `unsubscribe()` + RPC `web_push_unregister`;
  - `syncWebPushJobs(jobs)` — идемпотентная загрузка ближайших запланированных
    уведомлений (`job_key`, `title`, `body`, `at_ms`) через `web_push_sync_jobs`.
- `src/ui/screens/ProfileScreen_v2/WebPushCard.tsx` — карточка в «Настройки →
  Уведомления»: статус (доступны/включены/недоступны), причина недоступности,
  кнопка 44px «Включить/Выключить web push», последний синк, ошибки `role=alert`.
- `supabase/migrations/20261221_web_push.sql` — таблицы
  `web_push_subscriptions` (до 5 устройств на владельца) и `web_push_jobs`;
  RLS deny-all + `revoke all` для anon/authenticated; клиентские RPC
  `web_push_register` / `web_push_unregister` / `web_push_sync_jobs` работают по
  токену `tk_...`; служебные `web_push_due` и `web_push_complete` — только
  `service_role`.
- `supabase/functions/push-dispatch/index.ts` — Edge Function (Deno, `npm:web-push@3.6.7`):
  без VAPID отвечает `503 push_not_configured` со списком недостающих env;
  иначе забирает созревшие задания (`web_push_due`), рассылает и отмечает
  `web_push_complete` (при ошибках 5 подряд подписка удаляется).

### Как включить (после снятия блокеров)

1. Применить `supabase/migrations/20261221_web_push.sql` в Supabase SQL Editor.
2. Сгенерировать VAPID-ключи (`npx web-push generate-vapid-keys`), **public key**
   положить в сборку как `VITE_WEB_PUSH_PUBLIC_KEY`, **private key** — только в
   секреты Edge Function: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` (`mailto:...`). `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`
   доступны функции по умолчанию. Опционально `PUSH_DISPATCH_SECRET` (тогда
   внешний cron передаёт заголовок `x-push-secret`).
3. Задеплоить `supabase/functions/push-dispatch` и повесить cron раз в минуту
   (Supabase Scheduled Function / pg_cron / Vercel Cron → URL функции).
4. Клиент после включения web push вызывает `syncWebPushJobs(planned)` при
   синхронизации due-уведомлений (см. `src/core/notifications.ts`).

## 2. Приватность профиля: private / friends / public

Фактическая модель облака — owner-only (`user_kv` + bearer-токен `tk_...`),
поэтому `private` — единственный реально обеспечиваемый уровень без серверного ACL.

- `supabase/migrations/20261221_profile_privacy.sql` — каркас серверной модели:
  - `profile_privacy` (`owner_token`, `level` ∈ `private/friends/public`),
    `profile_friends` (`owner_token`, `friend_token`, `status` ∈
    `pending/accepted/blocked`, направленные связи); RLS deny-all + `revoke all`;
  - RPC: `profile_privacy_state`, `profile_privacy_set`, `profile_friend_request`,
    `profile_friend_respond`, `profile_can_view(owner, viewer)`,
    `profile_public_card(viewer, owner)` — последняя отдаёт только заранее
    подготовленную клиентом карточку из `user_kv[he_public_profile_v1]`, а не
    весь профиль, и только при `profile_can_view = true`; блокировка перекрывает
    любой уровень; `private` не виден никому, кроме владельца;
  - все функции `security definer`, валидируют токены `tk_...`.
- `src/core/profile-privacy.ts` — клиент:
  - `getProfilePrivacyCapability()` — серверный путь доступен только при
    `VITE_PROFILE_PRIVACY_SERVER=1` + настроенном облаке + привязанном токене;
    иначе `enforceable: ['private']`, причина `server_disabled`/`cloud_disabled`/`no_token`;
  - `setPrivacyLevel('friends'|'public')` без сервера честно возвращает ошибку
    (локальный уровень не меняется); с сервером — RPC `profile_privacy_set`,
    затем локальная настройка `settings.system.privacyLevel`;
  - `getPrivacyState()`, `sendFriendRequest()`, `respondFriendRequest()` — RPC
    с валидацией токена/`self` и ошибками без исключений;
  - `describePrivacyReason()` — RU/EN объяснения.
- `src/ui/screens/ProfileScreen_v2/ProfilePrivacyCard.tsx` — карточка в
  «Настройки → 4.1 Системные»: текущий уровень, три опции `role=radio`
  (`data-settings="privacy-option"`, 44px); недоступные уровни disabled с
  подсказкой-причиной; предупреждение `role=alert`/статус `role=status`.

### Как включить friends/public

1. Применить `supabase/migrations/20261221_profile_privacy.sql`.
2. Задать в сборке `VITE_PROFILE_PRIVACY_SERVER=1` (после деплоя RPC).
3. Для публичной карточки клиент пишет безопасный срез в `he_public_profile_v1`
   (облачная синхронизация отправит ключ в `user_kv`); остальные данные профиля
   наружу не отдаются.

## 3. Статус деплоя (2026-12-27): применено и задеплоено

**История:** 2026-12-20 проект `dbdavxlgbextipxpdibk.supabase.co` отвечал
`HTTP 402 exceed_egress_quota`; позже ограничение снято, применены
`20261220_link_codes_rls_hardening.sql` и `20261220_user_kv_delta_sync.sql`
(проверено: `claim_link_code` → `200 []`, `user_kv_sync` → `200`, 61 байт
`same:true` в steady-state, RLS `user_kv` по `x-user-token`).

**Выполнено 2026-12-27 (CLI `npx supabase@2.117.0`, Management API):**

1. Применены миграции: `20261221_web_push.sql` (с исправлением
   `web_push_due`: колонки `j.at_ms`/`j.sent_at` квалифицированы — иначе
   PL/pgSQL выходной параметр `at_ms` давал runtime-ошибку `42702 column
   reference "at_ms" is ambiguous`), `20261221_profile_privacy.sql`,
   `20261227_web_push_cron.sql`. В БД подтверждены таблицы
   `web_push_subscriptions`, `web_push_jobs`, `profile_privacy`,
   `profile_friends` и все 11 RPC (`web_push_*`, `profile_*`).
2. Установлены расширения `pg_cron 1.6.4`, `pg_net 0.20.4`. В Vault записаны
   `push_dispatch_secret` и `push_dispatch_anon_key` (сами значения в репозитории
   не хранятся). Cron-задача `push-dispatch-every-minute` (`* * * * *`, active)
   вызывает `net.http_post` на функцию с Bearer-anon и `x-push-secret`.
   Подтверждено: `cron.job_run_details` — 0 неуспешных, `net._http_response` —
   HTTP 200 `{"ok":true,"due":0,"sent":0,"failed":0,"ackFailed":0}` каждую минуту.
3. Сгенерированы VAPID-ключи (`web-push@3.6.7`). В секретах Edge Function:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:<admin из
   .env>`, `PUSH_DISPATCH_SECRET` (64-hex, значение только в секретах/Vault).
   `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` уже были в секретах проекта.
4. Задеплоена `supabase/functions/push-dispatch` (временный workdir с пустым
   `.env` из-за BOM корневого `.env`; `--use-api`): `ACTIVE`, version 1,
   `verify_jwt=true`. Смоук: без Authorization → `401
   UNAUTHORIZED_NO_AUTH_HEADER`; с anon-JWT без/с неверным `x-push-secret` →
   `403 forbidden`; с верным секретом → `200 {"ok":true,"due":0,...}`.
5. Смоук RPC (поддельные токены `tk_aaa…`/`tk_bbb…`, затем полная уборка строк):
   `profile_privacy_state/set`, `profile_friend_request/respond`,
   `profile_can_view` (false→true), `profile_public_card`, `web_push_register`
   (204), `web_push_sync_jobs` (200, 1), `web_push_unregister` (200, 1),
   `web_push_due` с anon → `401 permission denied`. После уборки:
   `privacy_left=friends_left=subs_left=jobs_left=0`.
6. Клиентские env: в Vercel добавлены `VITE_WEB_PUSH_PUBLIC_KEY` и
   `VITE_PROFILE_PRIVACY_SERVER=1` (Production/Preview/Development); в GitHub
   создана переменная `VITE_WEB_PUSH_PUBLIC_KEY`; workflows
   `android-apk.yml`, `ios-build.yml`, `windows-build.yml` пробрасывают
   `VITE_WEB_PUSH_PUBLIC_KEY: ${{ vars.VITE_WEB_PUSH_PUBLIC_KEY }}` и
   `VITE_PROFILE_PRIVACY_SERVER: '1'` в build-шаги. `.vercelignore` дополнен
   whitelist скриптов/доков сборки (`he-verify.mjs`, `sync-exercise-media.mjs`,
   `build-exercise-media-data.mjs`, `sync-exercise-catalog-media.mjs`,
   `build-exercise-catalog-media-data.mjs`, `build-biomechanics-talktofit.mjs`,
   `FORMAT.md`/`PROVENANCE.md` talktofit), а `vercel-build` heap поднимался до
   6144/5120 (пробовали оба значения): сборка проходит postinstall/media/talktofit
   и доходит до `vite build`, но падает OOM контейнера Vercel (`SIGKILL`;
   ограничение build-машины/размера бандла, локальный `npm run build` с 8192
   проходит). Env уже заданы и применятся при успешной сборке Vercel.
7. **Трафик web push:** `syncWebPushJobs` (`src/core/web-push.ts`)
   дедуплицирует идентичный payload: подпись `clean` в
   `he_web_push_sync_sig_v1`, окно 1 минута, scope по token+endpoint+URL;
   очистка при enable/disable/clear/reset. `he_web_push_v1` и подпись исключены
   из облачной синхронизации (`EXCLUDED_KEYS` в `cloud-kv.ts`).

### Обслуживание и остаток

1. Ротация секретов: `PUSH_DISPATCH_SECRET` — обновить секрет функции, Vault
   `push_dispatch_secret` и cron-задачу (`20261227_web_push_cron.sql` идемпотентно
   пересоздаёт её из Vault); `VAPID_*` — обновить секреты функции и публичный
   ключ в Vercel env + GitHub variable; после смены VAPID клиентам нужно
   переподписаться (старые PushManager-подписки станут невалидны).
2. Cron идёт раз в минуту (~43 тыс. вызовов Edge Function в месяц) — следить за
   Usage/Edge Function Invocations и Egress; при необходимости интервал можно
   увеличить в `20261227_web_push_cron.sql`.
3. `.env*` в репозитории не редактировались (правило репо); для локального
   запуска web push/приватности задавать env процессами:
   `VITE_WEB_PUSH_PUBLIC_KEY` и `VITE_PROFILE_PRIVACY_SERVER=1`.
4. Следующая сборка APK/iOS/Windows получит новые env из workflows; уже
   собранные бинарники нужно пересобрать для friends/public UI (web/TG
   обновляется деплоем Vercel).
5. Аудит остального трафика и клиентские фиксы —
   `docs/SUPABASE-TRAFFIC-AUDIT-2026-12-27.md`.
