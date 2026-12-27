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

## 3. Блокеры (проверено 2026-12-27)

- **История:** 2026-12-20 проект `dbdavxlgbextipxpdibk.supabase.co` отвечал
  `HTTP 402 exceed_egress_quota`; владелец снял ограничение и применил
  `20261220_link_codes_rls_hardening.sql` + `20261220_user_kv_delta_sync.sql`.
  Проверено 2026-12-27 (поддельный токен `tk_000…`, без записи в прод):
  - `rpc/claim_link_code` с кодом `000-000` → `200 []` (харденинг `link_codes`
    работает: прямой SELECT закрыт, RPC атомарен);
  - `rpc/user_kv_sync` с `p_known_version = md5('')` → `200` и 61 байт
    `{"same": true, "version": "d41d8cd98f00b204e9800998ecf8427e"}` (дельта-RPC
    применён и в steady-state дешёвый);
  - `user_kv?select=key&id=eq.tk_000…` → `200 []` (RLS по `x-user-token`).
- **Ещё не применено (404 на 2026-12-27):** `rpc/profile_privacy_state` →
  `404 PGRST202` (`20261221_profile_privacy.sql`), `rpc/web_push_register` →
  `404 PGRST202` (`20261221_web_push.sql`), `functions/v1/push-dispatch` →
  `404 NOT_FOUND`. Эти миграции/деплой остаются шагом владельца.
- В репозитории/окружении нет `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`
  или `SUPABASE_DB_URL` и нет Supabase CLI — только `VITE_SUPABASE_URL` +
  `VITE_SUPABASE_ANON_KEY` (и app-админ логин/пароль, не DDL-доступ). Anon-ключ
  не может выполнять DDL.
- Нет VAPID-ключей и задеплоенной Edge Function/cron; поэтому `WebPushCard`
  показывает «недоступны» с причиной, а `push-dispatch` при вызове без секретов
  вернёт `503 push_not_configured`.
- **Трафик web push:** `syncWebPushJobs` (`src/core/web-push.ts`) теперь
  дедуплицирует идентичный payload: подпись массива `clean` хранится в
  `he_web_push_sync_sig_v1` (`WEB_PUSH_SYNC_SIG_KEY`) и в течение 1 минуты
  (`WEB_PUSH_SYNC_MIN_INTERVAL_MS`) повторный RPC не отправляется; подпись
  привязана к токену, endpoint и URL проекта (`scope`), очищается при
  включении/выключении, успешном `clearWebPushJobs` и в тестовом сбросе. Сами
  prefs подписки (`he_web_push_v1`) и подпись исключены из облачной
  синхронизации (`EXCLUDED_KEYS` в `cloud-kv.ts`) как свойство устройства.
  Это не заменяет серверные миграции, но убирает повторную загрузку одних и
  тех же 200 заданий на каждый возврат вкладки/правку расписания; аудит
  остального трафика — `docs/SUPABASE-TRAFFIC-AUDIT-2026-12-27.md`.

### Что сделать владельцу

1. В Supabase (SQL Editor) выполнить `20261221_web_push.sql` и
   `20261221_profile_privacy.sql` (при чистом проекте — `bootstrap.sql` +
   миграции; `20261220_*` уже применены).
2. Задеплоить `supabase/functions/push-dispatch`, задать VAPID-секреты, cron.
3. Прописать `VITE_WEB_PUSH_PUBLIC_KEY` (public) и при необходимости
   `VITE_PROFILE_PRIVACY_SERVER=1` в окружении сборки/APK workflow и пересобрать.
4. Следить за Supabase Usage → Egress; аудит остаточного трафика и клиентские
   фиксы — `docs/SUPABASE-TRAFFIC-AUDIT-2026-12-27.md`.
