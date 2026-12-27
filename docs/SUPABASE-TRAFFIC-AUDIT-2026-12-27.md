# Аудит трафика Supabase и защита от повторной перегрузки egress (2026-12-27)

Контекст: проект Supabase `dbdavxlgbextipxpdibk.supabase.co` ранее упирался в
`HTTP 402 exceed_egress_quota` — клиент `cloud-kv` раз в 30 с (и на каждом
`focus`/`visibilitychange`/`online`/`app-active`) делал полный `SELECT * user_kv`
со всеми значениями. Миграция `20261220_user_kv_delta_sync.sql` (RPC
`user_kv_sync`: версия + манифест отпечатков) уже применена владельцем. Этот
аудит — про остаточный трафик: что ещё гоняет одни и те же данные и как это
закрыто в клиенте без деплоя сервера.

## 1. Живое состояние Supabase (проверено 2026-12-27, безопасные пробники)

Все запросы — только с поддельным токеном `tk_000…` (ничего не записывали в
прод), один короткий батч:

| Проверка | Ответ |
| --- | --- |
| `rpc/user_kv_sync` с `p_known_version = md5('')` | `200`, **61 байт**: `{"same": true, "version": "d41d8cd98f00b204e9800998ecf8427e"}` |
| `user_kv?select=key&id=eq.tk_000…` | `200`, `[]` (RLS по `x-user-token` работает) |
| `rpc/claim_link_code` с кодом `000-000` | `200`, `[]` (харденинг `link_codes` применён) |
| `rpc/profile_privacy_state` (после деплоя) | `200` `{"level":"private",...}` (миграция применена) |
| `rpc/web_push_register` / `web_push_sync_jobs` / `web_push_unregister` | `204` / `200 1` / `200 1` (миграция применена; строки убраны) |
| `functions/v1/push-dispatch` | без auth `401`, без/с неверным `x-push-secret` `403`, с секретом `200 {"ok":true,"due":0,...}` |

Вывод: delta-RPC и `link_codes`-харденинг живы, поэтому основной сценарий
`cloud-kv` в steady-state стоит ~61 байт на проверку версии. 2026-12-27
доприменены `20261221_web_push.sql` (исправлен `web_push_due`), `20261221_profile_privacy.sql`,
`20261227_web_push_cron.sql`; задеплоена `push-dispatch`, настроены VAPID/секреты,
pg_cron/pg_net и минутный cron; env проброшены в Vercel и workflows
(подробно — `docs/WEB-PUSH-AND-PRIVACY.md`, §3).

## 2. Что ещё гоняло одни и те же данные (найдено)

1. **Производные кэши синхронизировались как пользовательские данные.**
   `he_off_cache` (до 200 товаров, ~100–150 КБ) переписывался на каждый новый
   штрихкод, `he_retail_search_cache_v2` (до 40 запросов × 24 товара),
   `he_profile_snapshots_v1` (10 полных профилей — пишется на каждое изменение
   настроек через `useSectionState`), `he_workout_progress_cache`,
   `he_workout_stats_cache`, `he_crash_reports`, `he_search_history`,
   `he_widget_fallback_*` (очередь виджет-моста устройства). Каждая перезапись =
   `DELETE`+`POST` всего значения в `user_kv`, затем любой другой телефон тянул
   это эхом через общий манифест.
2. **Откат при недоступном RPC делал полный `select=*` каждые 30 с** в течение
   5 минут после каждого перезапуска (и по кругу для до 9 токенов тренера).
   Пауза `deltaRpcUnavailableUntil` жила только в памяти.
3. **Фоновый цикл без одиночного полёта и без затухания.** `focus` +
   `visibilitychange` + `online` + `appStateChange` + интервал запускали
   параллельные `pull()`/`flush()`; `pull()` не имел in-flight guard. При
   простое каждые 30 с опрашивались свой токен + до 8 чужих токенов пространств
   атлетов (у тренера с 20 атлетами — постоянный поток RPC/манифестов).
4. **Двойной keepalive.** На `visibilitychange hidden` вызывались и `flush()`,
   и `keepAliveFlush()` с одними и теми же dirty-ключами; `pagehide` и
   `beforeunload` дублировали keepalive-запрос. `removeItem` несуществующего
   ключа тоже помечал ключ dirty и гонял `DELETE`.
5. **`replaceKey` всегда делал DELETE всего ключа + POST** (2 запроса и окно,
   где ключа нет), хотя обычно прежних чанков не больше, чем новых.
6. **Зависший стартовый pull не отменялся**: по таймауту запускался retry, а
   старый `fetch` продолжал качать значения в фоне.
7. **Legacy Supabase на старте:** `main.tsx` создавал `cloud-sync`-клиент и
   `sync-queue`-клиент, открывал Realtime WebSocket и 3 подписки
   `postgres_changes` на `labs_log/nutrition_log/diagnostics_log` (без
   Supabase-auth сессии RLS `auth.uid() = user_id` их всё равно отклоняет →
   только переподключения). `sync-queue` бесконечно повторял
   `sync_status='failed'` элементы каждые 5 минут и мог запускать параллельные
   батчи.
8. **Web push:** `syncWebPushJobs` на каждый возврат вкладки/правку расписания
   отправлял до 200 заданий (до ~60–100 КБ) даже если payload не менялся.
9. **Поиск/штрихкоды:** `searchSharedCatalogByName`/`searchSharedBarcode` не
   кэшировали повторы, `saveSharedBarcode` повторно POST-ил тот же товар
   (lookup + явное сохранение сканером). *(см. раздел 3.8 — закрыто в этой же
   волне)*.

## 3. Что сделано (клиент, без деплоя Supabase)

### 3.1. `src/core/cloud-kv.ts` — исключены кэши и производные ключи
`EXCLUDED_KEYS`/`EXCLUDED_PREFIXES` (строки 101–147): `he_retail_search_cache_v2`,
`he_off_cache`, `he_workout_progress_cache`, `he_workout_stats_cache`,
`he_profile_snapshots_v1`, `he_crash_reports`, `he_search_history`,
`he_training_planning_track`, `he_widget_fallback_queue`, `he_web_push_v1`,
`he_web_push_sync_sig_v1`, префикс `he_widget_fallback_`, плюс
`he_sync_delta_rpc_until_v1`. Эти ключи не помечаются dirty, не уходят в облако
и не тянутся из него; реальные данные
(`he_profile_v2`, `he_weight_log`, `he_workout_log_v2`, `he_nutrition_diary_v2`
и т.п.) синхронизируются как раньше.

### 3.2. Откат при недоступном RPC — без колонки `value`
`SupabaseKvTransport.pullManifestOnly` (строка 3067) тянет только
`select=key,chunk_index,chunk_count,updated_at` (метаданные, без значений) и
строит манифест; `fallbackManifest` (строка 3221) докачивает значения **только
изменившихся ключей** (`fetchKeyRows`), а полный снимок делает лишь при
превышении порога изменений (40 ключей) или на первом pull устройства.
Пауза после 404/PGRST202/unexpected-ответа — 15 минут и **персистится** в
`he_sync_delta_rpc_until_v1` (`DELTA_RPC_BACKOFF_KEY`, строка 77; чтение/запись
строки 2870–2912, `markRpcUnavailable` в `pullDelta`), так что перезапуск
приложения не долбит RPC сразу; при успешном ответе пауза снимается. Остаток
паузы вне `[1..15 мин]` (сдвиг часов назад) игнорируется.

### 3.3. Один полёт, склейка событий, адаптивный фон
- `pull()` — single-flight: при активном pull параллельный вызов возвращает 0
  (строка 1778). Всё тело под `try/catch/finally`: исключение при применении
  строк (квота localStorage, сбой IndexedDB) ставит `status='error'` и
  освобождает `activePullRun`/`pulling` — синк не заклинивает навсегда.
- `runBackgroundSync` / `requestBackgroundSync` / `backgroundDelayMs` (строки
  2705–2755): `focus`/`visibilitychange`/`online`/`appStateChange` склеиваются
  (cooldown до 5 с, не чаще одного фонового цикла), при неизменной версии
  сервера интервал затухает 30 → 60 → 120 → 240 → 300 с (`PULL_IDLE_MAX_MS`,
  строка 67), при изменениях сбрасывается.
- Фоновый pull троттлит чужие токены пространств: каждый не чаще
  `SPACE_TOKEN_POLL_INTERVAL_MS = 3 мин` (строка 69), батч `SPACE_PULL_BATCH = 4`
  (строка 1725), `tokensToPull(background)` (строка 1741). Явный `pullKvNow()`
  и старт приложения по-прежнему обновляют все доступные токены.
- `visibilitychange hidden` / `appStateChange inactive` больше не шлют keepalive
  параллельно с `flush()`: только `writeMetaNow()` + `flush()` (если не идёт
  pull) — `flushOnHide()` (строка 2758). Keepalive остался для `pagehide`/
  `beforeunload` и дедуплицируется окном 1.5 с (`keepAliveLastAt`, строка 2701).
- Ошибка `flush()` (402/429/5xx/сеть) включает экспоненциальную паузу
  `flushFailStreak` / `flushBackoffUntil` (30 с → 60 → 120 → 240 → 600 с,
  `scheduleFlushRetry`, строка 1710): одни и те же dirty-ключи больше не
  отправляются каждые 2.5–30 с; явный `flushKvNow`/`syncKvNow` и
  `forcePushAllKv` паузу обходят как жест пользователя.
- Стартовый таймаут передаёт `AbortSignal` в транспорт и вызывает `abort()`
  (строки 2589–2650; `KvPullOptions.signal` проброшен в `pullFull`,
  `pullManifestOnly`, `fetchKeyRows`, `pullDelta` и `fetch` RPC) — старый fetch
  не продолжает качать в фоне. Авто-повтор после таймаута **растит бюджет ×4**
  (3→12→48→180 с, `BOOT_PULL_RETRY_MAX_MS`, строка 62): на медленном канале
  первичный снимок дожимается, а не перезапускается с нуля каждые 30 с с теми
  же 3 секундами.
- Защита от отката часов: отрицательный elapsed не глушит keepalive/фон/cooldown;
  аномально большой остаток паузы RPC/flush/фона (часы сдвинули назад)
  сбрасывается — синк не «ждёт» до возврата часов.
- Хук `localStorage.removeItem` не помечает dirty несуществующий ключ
  (строка 1184).

### 3.4. `replaceKey` — один POST в обычном случае
`knownChunkCount` (строка 3415) смотрит прежнее число чанков в дельта-состоянии:
если прежних чанков не больше новых (или ключ новый для дельта-состояния),
`DELETE` не нужен вовсе (upsert заменяет чанки 0..N−1; новый `chunk_count` в
чанке 0 заставляет читателей игнорировать лишние старые чанки); если известных
прежних чанков больше новых — удаляется только хвост `chunk_index=gte.<N>` вместо
всего ключа. 2 запроса → 1. `forcePushAllKv` (строка 780) теперь идёт через
`flush(true)` и возвращает 0, если после выгрузки остались dirty/ошибка —
`SyncLinkSection` вместо ложного «облако перезаписано» показывает честное
«ничего не выгружено: нет данных или облако недоступно».

### 3.5. Legacy Supabase убран со старта
- `src/main.tsx` больше не импортирует и не вызывает `initCloudSync`,
  `processQueue`, `initRealtime` (включая вызов в `visibilitychange`).
- `src/core/realtime-sync.ts` — opt-in только при
  `VITE_SUPABASE_REALTIME_SYNC=1`; по умолчанию возвращает `null` без
  `createClient`/подписок; повторный вызов снимает прежние подписки; `stopRealtime`
  вызывает `removeAllChannels()` + `realtime.disconnect?.()` и очищает клиент
  (сокет не остаётся висеть при переинициализации). Причина в комментарии: без
  Supabase-auth сессии RLS отклоняет `postgres_changes`, подписки только
  переподключаются.
- `src/core/sync-queue.ts` — `isQueueItemTerminal` (failed или retries ≥ 5)
  исключает терминальные элементы из отправки навсегда, single-flight guard
  (`inFlight`) не даёт параллельным вызовам дублировать батч, ошибки
  `db.getAll/db.put/delete` не роняют процесс, `enqueueSync` не оставляет
  unhandled rejection; битые записи очереди (null/без table/id/data) отсеиваются
  до группировки и не блокируют валидные элементы, объекты с `id` удаляются из
  очереди (не перечитываются каждый цикл).

### 3.6. Web push — дедуп идентичного payload
`src/core/web-push.ts`: `WEB_PUSH_SYNC_SIG_KEY = 'he_web_push_sync_sig_v1'` и
`WEB_PUSH_SYNC_MIN_INTERVAL_MS = 60_000` (строки 22–28). `syncWebPushJobs`
считает подпись массива `clean` и в пределах 1 минуты не шлёт RPC, если тот же
payload уже успешно загружен; подпись привязана к токену, endpoint и URL проекта
(`scope`, строка ~558), так что смена аккаунта/подписки не пропускает загрузку.
Окно сокращено до 1 минуты осознанно: серверные `web_push_sync_jobs`/
`web_push_unregister` удаляют все незавершённые задания владельца, и подпись
другого устройства этого не видит — короткое окно ограничивает возможный пропуск.
Подпись очищается при `enableWebPush`, `disableWebPush`, успешном
`clearWebPushJobs` и `_resetWebPushForTests`. Сами prefs подписки
(`he_web_push_v1`) и подпись (`he_web_push_sync_sig_v1`) исключены из
облачной синхронизации как свойство устройства/браузера.

### 3.7. Отображение Supabase в трафике
При выключенных web push/VAPID `syncWebPushJobs` возвращает `unavailable` без
сети; `profile-privacy`/`web-push` делают запросы только по явному действию
пользователя (когда появятся серверные RPC); `cloud-sync.ts` больше не
инициализируется на старте.

### 3.8. Поиск/штрихкоды (та же волна)
`src/engines/food-barcode-catalog.engine.ts` — только in-memory кэш/дедуп (не
localStorage, наружу ничего не пишется):
- `searchSharedBarcode`: кэш по очищенному штрихкоду — попадание 10 минут
  (`BARCODE_CACHE_TTL_MS`), негативный результат (`null`) 60 с
  (`BARCODE_MISS_CACHE_TTL_MS`); лимит `BARCODE_CACHE_MAX_ENTRIES = 200`
  (вытеснение самых старых, освежение recency при попадании); одновременные
  одинаковые запросы склеиваются (`barcodeInflight`); сетевые/HTTP-ошибки не
  кэшируются.
- `searchSharedCatalogByName`: кэш по нормализованному запросу + лимиту
  (кламп 1..30), TTL 2 минуты (`QUERY_CACHE_TTL_MS`), максимум 40 записей
  (`QUERY_CACHE_MAX_ENTRIES`, вытеснение самой старой), склейка одновременных
  одинаковых запросов (`queryInflight`); пустая выдача кэшируется, ошибка — нет.
- `saveSharedBarcode`: дедуп одинакового payload (barcode + sig тела POST) в
  окне 30 минут (`SAVE_DEDUPE_WINDOW_MS`) — повторный POST не уходит, возврат
  `true`; сигнатура (`savedSig`, лимит `SAVED_SIG_MAX_ENTRIES = 200`) сохраняется
  только после `res.ok`; одновременные одинаковые сохранения склеиваются
  (`saveInflight`); у POST есть таймаут `AbortSignal.timeout?.(5000)`. После
  успешного POST негативный/устаревший кэш штрихкода удаляется, `queryCache`
  очищается — сохранённый товар виден следующему поиску, а не прячется за
  кэшем.
- Свежесть всех кэшей проверяется через `isFresh(at, ttl)` с неотрицательным
  возрастом: откат часов назад считается «несвежо» и не продлевает TTL/дедуп.
- `_resetFoodBarcodeCatalogCacheForTests()` очищает все карты; TTL/лимиты
  экспортированы для тестов.

## 4. Чем подтверждено (тесты и команды)

- `src/core/__tests__/cloud-kv-traffic.test.ts` (17 тестов) — исключения
  кэшей/физических ключей, запись кэша не dirty, `removeItem` несуществующего,
  keepalive-дедуп и откат часов, single-flight pull, AbortSignal по таймауту,
  apply-исключение не заклинивает `activePullRun`, авто-повтор стартового pull
  с выросшим бюджетом дожимает медленный канал, адаптивный фон
  `[100, 300, 700]` мс, склейка focus+online, hidden не тянет, троттл чужих
  токенов (boot 5 → фон 3 → фон 1 → явный pull 5), откат 404 без `select=*` и
  только изменённые ключи, персист паузы RPC между перезапусками, пауза при
  ошибке flush (30 с, без повтора на каждую правку), `forcePushAllKv` обходит
  паузу и честно возвращает 0 при отказе, `replaceKey` 1 POST (и для нового
  ключа), DELETE только хвоста.
- `cloud-kv-delta.test.ts` (19) — 404-откат проверяет `select` без `value`,
  отсутствие повторной докачки неизменённых ключей; остальная дельта-логика без
  изменений. Всего `cloud-kv*.test.ts` — 128 тестов (7 файлов).
- `legacy-network-cleanup.test.ts` (7) — статический guard `main.tsx`,
  realtime default-off/opt-in/переподписка + закрытие сокета
  (`removeAllChannels`/`disconnect`), `isQueueItemTerminal`, single-flight
  `processQueue`, битые элементы очереди не блокируют валидные, `failed` после
  MAX_RETRIES не отправляется повторно.
- `web-push.test.ts` — 14 (одинаковый payload не шлётся повторно, изменившийся
  шлётся, смена токена/scope шлётся заново, после
  `clearWebPushJobs`/истечения окна шлётся снова).
- `coach-inbox.test.ts` (17), `coach-persistence-ui.test.tsx` (15),
  `planner-weight-adaptation-real-only.test.ts` (9),
  `planner-weight-adaptation-save-reject.test.tsx` (1).
- `data-space-integration.test.ts`, `retail-search.test.ts`,
  `openfoodfacts.engine.test.ts`, `openfoodfacts.slots.test.ts`,
  `barcode-lookup.engine.test.ts` (10) + `food-barcode-catalog-cache.test.ts`
  (26: TTL/негативный кэш/inflight/вытеснение 200/дедуп POST/ошибки не
  кэшируются/откат часов/инвалидация после успешного save/таймаут POST).
- `sync-link-section.test.tsx` + `sync-link-section-extra.test.tsx` — честное
  сообщение при 0 выгруженных ключей сохранено без регрессий.
- Сводный прогон (lead): **22 файла / 313 тестов passed**, `npm run type-check`
  (`tsgo`) exit 0, `npm run verify:apk-design` OK, `vite build` exit 0,
  prettier/`git diff --check` чистые.

## 5. Оценка экономии (порядок величины)

| Источник | Было | Стало |
| --- | --- | --- |
| Кэши/снимки (`he_off_cache`, retail, snapshots, crash, widget fallback и т.п.) | до 50–150 КБ на каждое изменение: DELETE+POST + манифест на все устройства | 0 байт в облаке, ключи не dirty |
| RPC недоступен (404) | `select=*` (все значения) каждые 30 с × токены, 5 мин после каждого запуска | метаданные без `value` + только изменившиеся ключи + пауза 15 мин (персист) |
| Простой фон | RPC каждые 30 с × (1 + до 8 чужих токенов) | затухание до 5 мин; чужие токены не чаще 3 мин (батч 4) |
| focus+visibility+online | до 3 параллельных pull подряд | один фон, cooldown до 5 с |
| hidden/unload | flush+keepalive и pagehide+beforeunload дублировались | keepalive один раз за 1.5 с, hidden без keepalive |
| `replaceKey` | DELETE всего ключа + POST (2 запроса; для нового ключа тоже 2) | 1 POST (в т.ч. новый ключ); DELETE только `chunk_index >= N` при известном уменьшении |
| Legacy Realtime/очередь | WebSocket + 3 подписки + клиенты supabase-js на старте; вечный ретрай failed; битая запись блокирует очередь | нет на старте; realtime opt-in + removeAllChannels/disconnect; failed не ретраится; битые записи отсеиваются |
| Ошибка flush (402/429/5xx) | те же dirty-ключи каждые 2.5–30 с | пауза 30 с → 60 → 120 → 240 → 600 с; force-жест обходит |
| Стартовый таймаут на медленном канале | таймаут 3 с каждые 30 с с нуля, строки выбрасываются | бюджет повтора ×4 (3→12→48→180 с), старый fetch отменяется AbortSignal |
| Сбой при применении строк (квота/IDB) | `activePullRun` мог остаться занятым навсегда | try/catch/finally освобождает, status error, следующий pull работает |
| Web push jobs | до 200 заданий на каждый возврат/правку | идентичный payload+scope (token/endpoint/URL) пропускается 1 мин |
| Каталог/штрихкоды | каждый одинаковый запрос — сеть; повторный `saveSharedBarcode` — POST | in-memory кэш с лимитами (10 мин/60 с/200, поиск 2 мин/40), склейка inflight, дедуп POST 30 мин/200, инвалидация после save, таймаут POST |

## 6. Остаточные риски и что осталось (честно)

1. **Серверный `user_kv_sync` всё ещё отдаёт полный манифест всех ключей при
   каждом изменении версии** (включая свой же push: после upload версия на
   сервере меняется, и следующий фоновый pull получает манифест отпечатков).
   Клиентские меры (исключение кэшей, затухание фона, троттл токенов) снижают
   частоту, но радикальное решение — новый RPC, возвращающий только
   изменившиеся ключи (или подтверждение версии после собственного push). Это
   требует применения SQL владельцем; в этой волне не деплоилось.
2. Первый pull на новом устройстве по-прежнему скачивает все значения
   (`select=*`) один раз — это неизбежный первичный снапшот; авто-повтор
   стартового таймаута теперь растит бюджет (3→12→48→180 с), но при обрыве
   сети/таймауте страницы дочитываются заново (прогресс по страницам не
   персистится).
3. `pushIdb` отправляет изменённые записи IndexedDB по одной (1 POST на запись
   после оптимизации `replaceKey`); батчирование — возможный следующий шаг.
   Если запись ключа с неизвестным прежним числом чанков оставила на сервере
   «хвост» старых чанков, читатели его игнорируют (новый `chunk_count` в чанке
   0), а следующая запись этого ключа с меньшим числом чанков удаляет хвост.
4. Web push дедуп: если другое устройство того же аккаунта очистило задания на
   сервере, это устройство с тем же payload может пропустить повторную загрузку
   до истечения окна 1 минута (scope привязан к token/endpoint/URL; серверного
   etag/версии заданий в текущей миграции нет). Миграции и функция задеплоены
   2026-12-27; cron раз в минуту вызывает `push-dispatch` (Vault-секреты).
5. Кэш каталога штрихкодов — только в памяти сессии (после перезагрузки первый
   запрос снова в сеть; лимиты 200/40, откат часов и инвалидация после save
   учтены; узкая гонка «поиск стартовал до save и завершился после» ограничена
   TTL 2 мин/60 с).
6. Архивы отчётов (`he_lab_reports`, `he_risk_reports`,
   `he_nutrition_report_archive`, `he_training_reports` и т.п.) всё ещё
   синхронизируются (чтобы история отчётов была на других устройствах); если
   они станут большими — вынести в IndexedDB/локально.
7. В окружении нет доступа к SQL/Management API Supabase — миграции/деплой
   функций может применить только владелец. Клиентские правки совместимы и с
   применённой `user_kv_sync`, и с проектом без неё (откат на метаданные).
   *(Supabase-часть выполнена 2026-12-27; остаётся только необязательная
   delta-RPC v2.)*
8. Vercel-сборка production после фиксов `.vercelignore` доходит до `vite build`,
   но падает OOM контейнера Vercel (`SIGKILL`, heap `vercel-build` 6144/5120 —
   пробовали оба); это ограничение памяти build-машины/размера бандла, не Supabase. Vercel env
   (`VITE_WEB_PUSH_PUBLIC_KEY`, `VITE_PROFILE_PRIVACY_SERVER=1`) уже заданы и
   применятся при успешной сборке; локальный `npm run build` проходит.

## 7. Что осталось владельцу

1. Следить за Supabase Usage → Egress и Edge Function Invocations (cron раз в
   минуту ≈ 43 тыс. вызовов/мес; при необходимости увеличить интервал в
   `20261227_web_push_cron.sql`).
2. (Опционально, следующий шаг по трафику) SQL-миграция с дельта-RPC v2:
   возвращать для известной версии только изменившиеся ключи и/или принимать
   подтверждение версии после собственного push — тогда манифест перестанет
   скачиваться после каждой локальной записи.
3. Ротация секретов по мере необходимости — процедура в
   `docs/WEB-PUSH-AND-PRIVACY.md` §3 (VAPID/`PUSH_DISPATCH_SECRET`/Vault/cron).
4. Проверить в Supabase Logs/Usage, что после обновления клиента
   `user_kv` запросы с `select=*` в steady-state отсутствуют (только первый
   pull и редкие полные снимки при >40 изменённых ключах).
5. Пересобрать APK/iOS/Windows на следующем релизе, чтобы friends/public и
   web push env попали в бинарники (workflows уже пробрасывают переменные).
