# Boot-watchdog и стартовый cloud-sync (26.12.2026)

**Контекст:** проверка release APK `v3.0.50` на AVD с Google Play services (`bbh_verify36`, `google_apis`,
`online: yes`) выявила ложный `#he-boot-watchdog`. На AOSP `bbh_api36` (offline) не воспроизводилось.
Финальный фикс выпущен в `v3.0.53` (промежуточные `v3.0.51`/`v3.0.52` заменены).

## Симптом

На `bbh_verify36` release `v3.0.50` показывал «Не удалось загрузить приложение. Старт застрял на шаге:
11:48:33 auth-start», `online: yes`, `errors: none`, bootLog
`watchdog-armed → bootstrap-start → db-ok → crypto-bg-start → registry-ok → auth-start`.
Скриншот до фикса: `%TEMP%\opencode\android\bbh-v3050-google-verify36-home.png`.

## Причина

1. `renderAuthModule` ждал `initKvSync` (стартовый сетевой pull Supabase) до `onLogin`. `pullWithTimeout`
   имел таймер `PULL_TIMEOUT_MS = 3000`, но он ничего не делал — зависший fetch блокировал первый рендер
   до watchdog (20 с). На AOSP без сети `initKvSync` сразу возвращал `off`, поэтому баг был скрыт.
2. Watchdog в `index.html` не продлевался на прогрессе bootstrap и не снимался после рендера; `db.init`
   имел бюджет 30 с (> 20 с watchdog); внешний таймаут входа 20 с совпадал с окном watchdog.
3. Нативный прелюд (CSS/initNativeChrome/OTA-import) был до первого `bootStamp` и без общих границ;
   `renderApp` не был идемпотентным (поздний `onLogin` мог создать второй React-root).

## Финальный фикс (`243d69179`, `b39b4e216`)

- **`src/core/cloud-kv.ts`:** стартовый pull реально ограничен `PULL_TIMEOUT_MS` (3 с; тестовый
  `opts.pullTimeoutMs`). При таймауте in-flight pull отменяется (`activePullRun = null` → его `isCurrent()`
  ложен), синк в этой сессии выключается (`status: 'error'`, `error: 'pull timeout ...'`), `flush`/интервал
  не стартуют, поздние строки не применяются и не перезаписывают localStorage/облако. При рабочей сети
  pull успевает до рендера — инвариант «облако подтянуто до `onLogin`» сохранён.
- **`src/ui/auth-module.ts`:** восстановлен `await initKvSync(...)` до `onLogin` (гидратация до первого
  рендера; в промежуточном `v3.0.51` был ошибочный fire-and-forget, отловлен reviewer как P1).
- **`src/main.tsx`:** `bootStamp('bootstrap-enter')` в начале `bootstrap()`; стампы после native CSS
  (5 с), `initNativeChrome` (8 с), OTA-import/reset (5+5 с), `native-ready`; `db.init` 15 с (< 20 с окна);
  `auth` 15 с; `renderApp` идемпотентен (`rendered`), после первого рендера вызывает
  `__bootWatchdogDisarm()` и удаляет `#he-boot-watchdog`.
- **`index.html`:** `__bootWatchdogReset` на каждом стампе (20 с — бюджет на застрявший шаг, не на весь
  запуск); `__bootWatchdogDisarm`; `armWatchdog` не взводится при `__appBooted`.
- **Тесты:** новый `src/core/__tests__/cloud-kv-pull-timeout.test.ts` (зависший транспорт прерывается по
  `pullTimeoutMs`, поздний ответ не пишет ключи, локальная запись не уходит в облако);
  `auth-module-sync.test.ts` — порядок `sync → login` + облачные ветки (4 теста).

## Проверки

- `npx vitest run` cloud-kv* + auth-module-sync + kv-sync-button (8 файлов) → **109 passed**;
  `cloud-kv-pull-timeout` 1/1; `auth-module-sync` 4/4.
- `npm run type-check` (`tsgo --noEmit`) → **exit 0**.
- `node e2e/ta-planner-smoke.mjs` → **OK (vite dev)**, TA plan flow passed, 0 page/React errors.
- `npm run build` → exit 0; `npx cap sync android` + `gradlew assembleDebug --no-daemon` → **BUILD SUCCESSFUL**
  (40 с; debug APK 290.37 MiB).
- CI: `243d69179`+`b39b4e216` CI Pipeline `51951943285`/`51952624091` → success; релиз `v3.0.53` CI Pipeline
  `51953050615` → success (verify (20)+deploy); iOS `51953055305` → success.

## AVD-проверка

- **До фикса:** `bbh_verify36` (`google_apis`, GMS+Play Store, `online: yes`), release `v3.0.50` →
  `#he-boot-watchdog` на `auth-start`.
- **После фикса (debug `243d69179`):** home отрисован, `FATAL EXCEPTION` нет —
  `%TEMP%\opencode\android\bbh-v3052-google-home-2.png`.
- **Release `v3.0.53` на `bbh_verify36`:** `adb install -r -t -g` Success, `versionCode=3000053` /
  `versionName=3.0.53`, cold start `4507 ms`, home отрисован без watchdog, `FATAL EXCEPTION` в logcat нет —
  `%TEMP%\opencode\android\bbh-v3053-google-home.png` (жёлтая иконка облака ожидаема: в эмуляторе сеть
  недоступна, синк выключился по 3-секундному таймауту; локальные данные работают).
- **Замечание:** `bbh_api36_google` в headless `swiftshader_indirect` падал после старта WebView
  (`Failed to find EmulatedEglImage`); рабочий вариант — `bbh_verify36` с `{ headless:true, gpu:"auto",
  cold:true }` (boot 51–130 с) или AOSP `bbh_api36` (~7 с); при падении удалять stale
  `hardware-qemu.ini.lock`.

## Релиз `v3.0.53`

- Коммит `3cae24382` (`chore(release): v3.0.53`, 3 файла: `package.json`, `package-lock.json`,
  `android/app/build.gradle`: 3.0.52→3.0.53, versionCode 3000053), тег `v3.0.53`.
- CI `android-apk.yml` run `51953055328` (`publish=true`) → **success** (prepare/release/build/publish, 7m59s);
  GitHub Release `v3.0.53` опубликован `2026-12-26T13:24:05Z`:
  - `app-release.apk`: 288 700 370 Б (275.33 MiB), sha256 `7b5a825a…a77e`; v2 signed `CN=Health Engine`,
    `zipalign -c 4` OK, `versionCode=3000053` / `versionName=3.0.53`, `targetSdk 36`, **183/183**
    `exercise-media` совпали с манифестом;
  - `app-debug.apk`: 301 926 713 Б (287.94 MiB), sha256 `f9728e32…78de`;
  - `web-bundle-v3.0.53.zip`: 255 059 045 Б (243.24 MiB), sha256 `84709bdc…5cba`;
  - `HealthEngine-3.0.53-ios-unsigned.ipa`: 264 036 451 Б (251.81 MiB), sha256 `11df6298…8b01`
    (unsigned; Apple-сертификатов в репозитории нет).

## Остаточное / риски

- Стартовый pull ограничен 3 с: при медленной/недоступной сети облачный синк в этой сессии выключен
  (`error`, жёлтая иконка) до перезапуска/ручного sync; локальные данные не теряются и не перезаписывают
  облако (поздние ответы игнорируются). При рабочей сети гидратация идёт до первого рендера как раньше.
- Физическое устройство и подписанная iOS-сборка (нужны Apple-сертификаты/профиль) не проверялись —
  внешний блокер.
- Контентные ограничения волны 5 (вертикальный клип бочки, 540p IA-клипы, personal-use лицензии,
  46 variant-баз) без изменений.
