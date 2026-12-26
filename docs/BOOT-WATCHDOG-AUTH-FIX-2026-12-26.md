# Boot-watchdog и стартовый cloud-sync (финал, v3.0.54)

**Контекст:** проверка release APK на AVD с Google Play services (`bbh_verify36`, `google_apis`,
`online: yes`) выявила ложный `#he-boot-watchdog` (`auth-start`). На AOSP `bbh_api36` (offline) не
воспроизводилось. Финальный фикс выпущен в `v3.0.54` (промежуточные `v3.0.51`–`v3.0.53` заменены:
`v3.0.51` — ошибочный fire-and-forget sync, `v3.0.52`/`v3.0.53` — ограниченный pull, но без трекинга
правок и retry после таймаута).

## Симптом

На `bbh_verify36` release `v3.0.50` показывал «Не удалось загрузить приложение. Старт застрял на шаге:
11:48:33 auth-start», `online: yes`, `errors: none`, bootLog
`watchdog-armed → bootstrap-start → db-ok → crypto-bg-start → registry-ok → auth-start`.
Скриншот: `%TEMP%\opencode\android\bbh-v3050-google-verify36-home.png`.

## Причина

1. `renderAuthModule` ждал `initKvSync` (стартовый pull Supabase) до `onLogin`. `pullWithTimeout` имел
   таймер `PULL_TIMEOUT_MS = 3000`, но он ничего не делал — зависший fetch блокировал первый рендер до
   watchdog (20 с). `flushPendingPurges()` перед pull тоже был без бюджета.
2. Watchdog в `index.html` не продлевался на прогрессе и не снимался после рендера; `db.init` имел
   бюджет 30 с (> 20 с); нативный прелюд (CSS/initNativeChrome/OTA-import) был до первого stamp;
   `ensureAdmin`+`registry.init` без промежуточных stamp; `renderApp` не идемпотентен.

## Финальный фикс (`243d69179`, `b39b4e216`, `17cbc7f6f`)

- **`src/core/cloud-kv.ts`:**
  - `pullWithTimeout(timeoutMs)` — реальный `Promise.race` с таймером (по умолчанию 3 с; `opts.pullTimeoutMs`
    для тестов). На таймауте in-flight pull отменяется (`activePullRun = null`, `pulling=false`,
    `applyingRemote=false`, `dirtyDuringPull.clear()`), `started=false`, `token=''`, `transport=null`,
    `idbEnabled=false`, таймеры сброшены, состояние `{status:'error', error:'pull timeout …'}`; init
    возвращается без `flush()`/интервала. Поздние строки транспорта не применяются и не перезаписывают
    localStorage/облако.
  - `renderAuthModule` снова ждёт `initKvSync` до `onLogin` → при рабочей сети облако подтягивается до
    первого рендера (инвариант сохранён), а худший случай ограничен 3 с + bounded purges.
  - **`tracking`:** хук localStorage ставит `mtimes`/`dirty`/meta и при выключенном синке (после таймаута):
    локальные правки не теряются и не шлют `replaceKey`/`keepAlive` (`scheduleFlush` требует `started`).
  - **Retry:** параметры init сохраняются (`retryInit`), при таймауте взводится авто-интервал
    (`pullIntervalMs`), `syncKvNow()` (кнопка/баннер «Повторить») переинициализирует синк с тем же
    бюджетом и при успехе подключает lifecycle; при повторной неудаче бросает ошибку (UI показывает
    ошибку, не «успех»).
  - **`flushPendingPurges()`** ограничен `waitAtMost(…, pullTimeoutMs)` — стартовый сетевой шаг не
    выходит за общий бюджет.
- **`src/ui/auth-module.ts`:** `await initKvSync(...)` до `onLogin` в обеих ветках (Telegram и локальной).
- **`src/main.tsx`:** stamp `bootstrap-enter` в начале `bootstrap()`; `native-css-ok` (CSS ≤5 с),
  `native-chrome-ok` (8 с), `ota-check-ok` (import/reset ≤5 с), `native-ready`, `db-ok`/`db-fail` (15 с),
  `admin-done` (10 с), `registry-ok`/`registry-fail` (10 с), `auth-start`, `auth-done`/`auth-fail` (15 с),
  `render-ok`; `renderApp` идемпотентен (`rendered`), после первого рендера `clearBootWatchdog()` снимает
  таймер и удаляет `#he-boot-watchdog`; `db.init` 15 с (< 20 с окна).
- **`index.html`:** `armWatchdog` сбрасывает таймер на каждом stamp, не взводится при `__appBooted`;
  `__bootWatchdogReset` и `__bootWatchdogDisarm` (очистка таймера и оверлея).

## Проверки

- `npx vitest run` 9 файлов (cloud-kv ×5 + `cloud-kv-pull-timeout` + auth-module-sync + kv-sync-button +
  kv-error-banner) → **114 passed**; `cloud-kv-pull-timeout` 2/2: (1) таймаут выключает синк, но трекает
  правки (`META_KEY`), не шлёт `replaceKey`/`keepAlive`, поздний ответ не применяется; (2) `syncKvNow()`
  после таймаута переинициализирует синк и применяет облако. `auth-module-sync` 4/4 (включая порядок
  `sync → login`).
- `npm run type-check` (`tsgo --noEmit`) → **exit 0**.
- `node e2e/ta-planner-smoke.mjs` → **OK (vite dev)**, TA plan flow passed, 0 page/React errors.
- CI: `17cbc7f6f` Pipeline `51960272117` success; `v3.0.54` Pipeline `51960344170` success; `android-apk`
  `51960348940` success (prepare/build/release/publish, 7m38s).

## AVD-проверка

- **До:** `bbh_verify36` (`google_apis`, GMS+Play Store, online), `v3.0.50` → `#he-boot-watchdog` на
  `auth-start` (скриншот выше).
- **Финал:** release `v3.0.54` установлен (`adb install -r -t -g` Success, `versionCode=3000054` /
  `versionName=3.0.54`), cold start `4700 ms`, home отрисован, watchdog и `FATAL EXCEPTION` в logcat нет —
  `%TEMP%\opencode\android\bbh-v3054-google-home.png`, `bbh-v3054-google-home-clean.png` (один системный
  диалог «System UI isn't responding» из-за медленного headless-эмулятора закрыт Wait; к приложению не
  относится). В эмуляторе сеть недоступна → стартовый pull завершился таймаутом 3 с, синк в `error`
  (иконка облака), локальные данные работают; правки трекаются, retry/перезапуск подтянет облако.
- **Замечание:** `bbh_api36_google` в headless `swiftshader_indirect` падает после старта WebView
  (`Failed to find EmulatedEglImage`); рабочий вариант — `bbh_verify36` `{headless:true, gpu:"auto",
  cold:true}` (51–130 с) или AOSP `bbh_api36` (~7 с); при падении удалять stale `hardware-qemu.ini.lock`.

## Релиз `v3.0.54`

- Коммит `05655fa4d` (`chore(release): v3.0.54`, 3 файла: `package.json`, `package-lock.json`,
  `android/app/build.gradle`: 3.0.53→3.0.54, versionCode 3000054; родитель — `52c148fdd` другого агента),
  тег `v3.0.54`. Наш фикс — `17cbc7f6f`.
- CI `android-apk.yml` run `51960348940` (`publish=true`) → **success** (7m38s); GitHub Release `v3.0.54`
  опубликован `2026-12-26T14:28:16Z`:
  - `app-release.apk`: 290 247 495 Б (276.80 MiB), sha256 `c4f8fff9…ee08`; v2 signed `CN=Health Engine`,
    `zipalign -c 4` OK, `versionCode=3000054` / `versionName=3.0.54`, `targetSdk 36`, **183/183**
    `exercise-media` совпали с манифестом (missing 0/mismatch 0/extra 0);
  - `app-debug.apk`: 303 500 822 Б (289.44 MiB), sha256 `57c81a0f…d3b9`;
  - `web-bundle-v3.0.54.zip`: 256 604 985 Б (244.72 MiB), sha256 `aa9ef9b4…a3fc`.
  - `HealthEngine-3.0.54-ios-unsigned.ipa`: 265 582 205 Б (253.28 MiB), sha256 `67f9bb69…0276`,
    опубликована 2026-12-26T18:57:57Z после успешного rerun iOS run `51960348680` (attempt 3: prepare/build/publish
    success; первые две попытки инфраструктура отменяла на `build`). Apple-секретов в репозитории нет —
    сборка unsigned.

## Дозакрытие P2 (27.12.2026)

- **`src/core/cloud-kv.ts`:** персист-очередь `dirty` в `localStorage` под `PENDING_DIRTY_KEY =
  'he_sync_pending_dirty_v1'` (in-memory `pendingDirty`). Пишется в `markDirty`, `markRemoved`, `touchKvKeys`,
  `forcePushAllKv`, `reconcileLocalKeys` и при локальной победе/слиянии в `pull`; снимается после успешного
  `replaceKey`/`removeKey` в `flush` и при разрешении конфликта в пользу облака/слияния; очищается в
  `stopKvSync` (отвязка) и `_resetKvForTests`. `loadPendingDirty` поднимает очередь на старте (исключая
  excluded-ключи), `initKvSync` после успешного pull снимает ключи, которые облако перезаписало.
- **Тесты:** `src/core/__tests__/cloud-kv-pull-timeout.test.ts` — 5 тестов: таймаут без outbound, ручной retry,
  новый ключ из timeout-сессии переживает перезапуск и уходит в облако, облако новее перезаписывает и не
  выгружается, `stopKvSync` очищает очередь. Также закрыты: быстрая ошибка стартового pull (HTTP/сеть) больше не считается успешным pull — flush и lifecycle не стартуют, `retryInit` ждёт retry; `flush`/`scheduleFlush` запрещены на время стартового pull (`bootPullInProgress`), чтобы dirty не ушёл в обход LWW; при отмене pull дописывается отложенная мета (`flushPendingMetaWrites`), а ключ из персист-очереди без mtime побеждает облако; `wipeRevokedSpace`/`purgeOneSpace` чистят `pendingDirty` своего пространства. Итог: 9 файлов cloud-kv/auth/UI — **121 passed** (`cloud-kv-pull-timeout` 8, `cloud-kv-space-tokens` +1);
  `npm run type-check` — exit 0.

## Остаточное / риски

- При недоступной сети стартовый pull завершается таймаутом 3 с: синк в этой сессии в `error`, но правки
  трекаются (mtimes/dirty), авто-retry раз в `pullIntervalMs` (30 с) и кнопка «Повторить»/«Синхронизировать»
  переинициализируют синк; при успехе lifecycle подключается. Поздние ответы зависшего pull игнорируются.
- ~~Остаточный edge (reviewer P2): новый `he_*`-ключ из timeout-сессии терялся после перезапуска~~
  **Закрыт 27.12.2026** персист-очередью `dirty` (`PENDING_DIRTY_KEY`, см. раздел «Дозакрытие P2»).
- Физическое устройство и подписанная iOS-сборка (нужны Apple-сертификаты/профиль) не проверялись; unsigned
  IPA `v3.0.54` опубликована (rerun run `51960348680`, attempt 3 success).
- Контентные ограничения волны 5: вертикальный клип бочки заменён 27.12.2026 на WSM 2010
  (VK Video, 1280×720, 9.08 с, `docs/TA-MEDIA-KEG-VK-720P-2026-12-27.md`); остаются 540p IA-клипы,
  personal-use лицензии, 45 variant-назначений.
