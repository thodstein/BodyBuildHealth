# Boot-watchdog и вход: облачный sync не блокирует первый рендер (26.12.2026)

**Контекст:** проверка release APK `v3.0.50` на AVD с Google Play services (`bbh_verify36`, `google_apis`,
`online: yes`) выявила ложный `#he-boot-watchdog`; на AOSP `bbh_api36` (offline) не воспроизводилось.
Фикс выпущен в `v3.0.51`.

## Симптом

На `bbh_verify36` release `v3.0.50` показывал оверлей «Не удалось загрузить приложение. Старт застрял на шаге:
11:48:33 auth-start»; диагностика: `online: yes`, `errors: none`, bootLog
`watchdog-armed → bootstrap-start → db-ok → crypto-bg-start → registry-ok → auth-start`.
Скриншот до фикса: `%TEMP%\opencode\android\bbh-v3050-google-verify36-home.png`.

## Причина

- `renderAuthModule` (`src/ui/auth-module.ts`) **ждал** `initKvSync(...)` (сетевой init Supabase) до вызова
  `onLogin` → первый рендер не начинался, пока не завершится/не упадёт сетевой запрос.
- Watchdog в `index.html` срабатывал через 20 с от загрузки скрипта и не продлевался на прогрессе шагов
  bootstrap; внешний `withTimeout(renderAuthModule, 20000)` совпадал с окном watchdog, поэтому оверлей
  появлялся раньше аварийного баннера входа.
- На AOSP AVD без сети `initKvSync` мгновенно возвращал `off`, поэтому баг не был виден.

## Фикс (`e038551ec`)

- `src/ui/auth-module.ts`: `onLogin(toAppProfile(user))` вызывается сразу; `initKvSync` запускается фоном
  (`void initKvSync(...).catch(console.warn)`) в обеих ветках — Telegram и локальный профиль. Синк по-прежнему
  запускается при каждом входе, но не задерживает рендер.
- `src/main.tsx`: `bootStamp()` вызывает `window.__bootWatchdogReset?.()`; таймаут `renderAuthModule` снижен
  `20000 → 15000` мс, чтобы ошибка входа успевала показать аварийный баннер и открыть приложение до watchdog.
- `index.html`: watchdog перезапускаемый (`armWatchdog`, `__bootWatchdogReset`) — 20 с это бюджет на
  **застрявший** шаг, а не на весь запуск.
- `src/ui/__tests__/auth-module-sync.test.ts`: +2 регрессионных теста (зависший `initKvSync` в локальной и
  Telegram-ветке) — 5 тестов passed.

## Проверки

- `npx vitest run src/ui/__tests__/auth-module-sync.test.ts src/data/__tests__/recipe-db-init-order.test.ts src/core/__tests__/async-timeout.test.ts` → **3 файла / 14 тестов passed** (auth-module-sync 5/5).
- `node e2e/ta-planner-smoke.mjs` → **OK (vite dev)**: TA plan flow passed, 0 page/React errors.
- `npm run build` → **exit 0** (1m41s): `exercise-media` 183 / 31.49 MiB, `exercise-catalog-media` 613 / 80.75 MiB, precache 364 entries (95 243.19 KiB).
- `npm run verify:apk-design`, `npm run verify:apk-ci` → OK; `prettier --check` по изменённым файлам → clean; `git diff --check` → exit 0.
- CI Pipeline на `e038551ec` (run `51945881986`) и на `99e5384ec` (run `51945916552`) → **success** (verify (20) + deploy).

## AVD-проверка

- **До фикса:** `bbh_verify36` (google_apis, GMS + Play Store, `online: yes`), release `v3.0.50` →
  `#he-boot-watchdog` на `auth-start` (скриншот выше).
- **После фикса (debug с `e038551ec`):** home рендерится, `FATAL EXCEPTION` нет — `%TEMP%\opencode\android\bbh-fix-google-home.png`.
- **Release `v3.0.51` на `bbh_verify36`:** `adb install -r -t -g` Success, `versionCode=3000051` /
  `versionName=3.0.51`, cold start `7149 ms`; home отрисован, watchdog отсутствует, `FATAL EXCEPTION` в logcat нет
  (`%TEMP%\opencode\android\bbh-v3051-google-home.png`, `bbh-v3051-google-home-clean.png`). Один раз системный
  диалог «System UI isn't responding» (медленный headless-эмулятор, не приложение) закрыт кнопкой Wait.
- **Замечание по AVD:** `bbh_api36_google` в headless `swiftshader_indirect` падал после старта WebView
  (`Failed to find EmulatedEglImage`); рабочий вариант — `bbh_verify36` с `gpu:"auto", cold:true` (boot ~51–114 c)
  или AOSP `bbh_api36` (boot ~7 c). Перед повторным boot при падении удалять stale `hardware-qemu.ini.lock`.

## Релиз `v3.0.51`

- Коммит `99e5384ec` (`chore(release): v3.0.51`, 3 файла: `package.json`, `package-lock.json`,
  `android/app/build.gradle` — новая синхронизация lockfile из `scripts/release-apk.mjs` сработала), тег `v3.0.51`.
- CI `android-apk.yml` run `51945920864` (`publish=true`) → **success** (prepare/build/release/publish, 7m50s);
  iOS run `51945920897` → success (unsigned IPA); GitHub Release `v3.0.51` опубликован `2026-12-26T12:19:56Z`:
  - `app-release.apk`: 288 699 990 Б (275.33 MiB), sha256 `487cdb16…6edb`; v2 signed `CN=Health Engine`, `zipalign -c 4` OK, `versionCode=3000051` / `versionName=3.0.51`, `targetSdk 36`, **183/183** `exercise-media` совпали с манифестом;
  - `app-debug.apk`: 301 926 373 Б (287.94 MiB), sha256 `cfe3b293…2eb6`;
  - `web-bundle-v3.0.51.zip`: 255 058 770 Б (243.24 MiB), sha256 `91db142f…a336`;
  - `HealthEngine-3.0.51-ios-unsigned.ipa`: 264 036 407 Б (251.81 MiB), sha256 `1065daff…fae7` (unsigned; Apple-секретов в репозитории нет).

## Остаточное / риски

- Физическое устройство и подписанная iOS-сборка (нужны Apple-сертификаты/профиль) не проверялись — внешний блокер.
- Ложный watchdog от сетевого sync устранён; если `#he-boot-watchdog` появился, это реальный сбой шага — смотреть
  `window.__bootLog`/`__bootErrors` (диагностика на экране).
- Контентные ограничения волны 5 (вертикальный клип бочки, 540p IA-клипы, personal-use лицензии, 46 variant-баз)
  без изменений: исходники максимального доступного качества, альтернативы (Piped/Invidious/Dailymotion/VK/OK и
  др.) с этой машины недоступны.
