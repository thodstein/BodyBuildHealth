# iOS (iPhone/iPad) — сборка IPA без Mac

Тот же `src/` и тот же `dist/`, что у APK и Telegram Mini App. Третий артефакт —
`.ipa`: Capacitor-проект в `ios/`, сборка на macos-раннере GitHub Actions.
Локальный Mac не нужен ни для сборки, ни для получения файла.

| Что | Где |
|---|---|
| Xcode-проект | `ios/App/App.xcworkspace` (после `pod install`) |
| Workflow | `.github/workflows/ios-build.yml` |
| Bundle id | `com.healthengine.app` (из `capacitor.config.ts` → `appId`) |
| Версия | `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` внутри IPA |
| Минимальная iOS | 16.0 (MLKit 8.x из сканера штрихкодов требует не ниже) |

## 1. Собрать (кнопкой)

GitHub → **Actions** → **ios-build** → **Run workflow**:

| Поле | Смысл |
|---|---|
| `version` | `x.y.z`; пусто = патч +1 от последнего релиза (как у APK) |
| `publish` | приложить `.ipa` к GitHub Release (файл живёт вечно, а не 30 дней) |
| `export_method` | тип подписи, если заданы секреты Apple (см. §3) |

Результат: артефакт **`he-ios-ipa`** (`HealthEngine-<версия>-ios.ipa` или
`…-ios-unsigned.ipa`) + `he-ios-dsyms` для символизации крашей. Пуш тега `v*`
собирает iOS автоматически и сам прикладывает IPA к релизу.

Шаг `Verify IPA payload` проверяет, что внутри IPA bundle id и версия совпадают
с тегом — несовпадение роняет сборку, а не уезжает молча в App Store Connect.
Для подписанной сборки шаг `Verify signed IPA` дополнительно проверяет
`codesign --verify --deep --strict`, `TeamIdentifier`, authority (Apple
Distribution/Development), `application-identifier`, HealthKit-entitlement и
совпадение встроенного профиля с импортированным (UUID/имя). Без зелёной
проверки подписи IPA не публикуется.

## 2. Бесплатно без Apple Developer Program

- **PWA (самый простой путь, 0 ₽):** открыть веб-версию приложения в Safari →
  «Поделиться» → «На экран “Домой”». Работает офлайн как PWA, без Apple ID и
  переподписок; HealthKit, нативные пуши и часть Capacitor-плагинов в PWA
  недоступны (честные веб-фолбэки).
- **Sideloadly / AltStore / SideStore с бесплатным Apple ID (0 ₽):** собрать
  неподписанный IPA (§2.1 ниже) и подписать им на Windows через Sideloadly —
  подпись живёт 7 дней, до 3 приложений, затем переподписать. Платный Apple
  Developer нужен только для постоянной подписи/TestFlight/App Store.

## 2.1. Без секретов Apple — неподписанный IPA

Если секреты (§3) не заданы, workflow собирает **неподписанный** `.ipa`
(`CODE_SIGNING_ALLOWED=NO`). Он не устанавливается напрямую, но это рабочий путь:

1. **Sideloadly** (Windows/Mac) или **AltStore / SideStore**: выбрать `.ipa`,
   войти своим Apple ID, подключить iPhone по кабелю — утилита подпишет и
   установит.
   - бесплатный Apple ID: подпись живёт **7 дней**, потом переподписать;
   - платный Apple Developer ($99/год): **1 год**;
   - одновременно максимум 3 sideload-приложения на устройстве.
2. iPhone → Настройки → Основные → VPN и управление устройством → доверять
   профилю разработчика.

Пошагово на Windows:

1. GitHub → **Releases** → последний релиз → Assets →
   `HealthEngine-<версия>-ios-unsigned.ipa`.
2. Установить **iTunes** (или Apple Devices из Microsoft Store) — Sideloadly
   нужен драйвер Apple Mobile Device; убедиться, что телефон виден.
3. Запустить Sideloadly, перетащить `.ipa`, вписать Apple ID, нажать Start.
   При первом входе Apple попросит пароль приложения —
   appleid.apple.com → Sign-In and Security → App-Specific Passwords.
4. На iPhone: Настройки → Основные → VPN и управление устройством → доверять
   профилю разработчика, затем открыть приложение.

Это же — способ поставить сборку на телефон без App Store и без ревью Apple.

## 3. Подписанный IPA / TestFlight (секреты Apple)

Нужен аккаунт Apple Developer. Добавить в **Settings → Secrets and variables →
Actions**:

| Секрет | Что это |
|---|---|
| `IOS_CERTIFICATE_BASE64` | сертификат `.p12` (`Apple Distribution` для App Store/ad-hoc, `Apple Development` для debugging) в base64 |
| `IOS_CERTIFICATE_PASSWORD` | пароль, которым защищён `.p12` |
| `IOS_PROVISIONING_PROFILE_BASE64` | provisioning profile `.mobileprovision` в base64 |
| `IOS_TEAM_ID` | Team ID (10 символов, developer.apple.com → Membership) |
| `IOS_KEYCHAIN_PASSWORD` | необязательный: пароль временной keychain в CI |

Как получить:

- **App ID**: developer.apple.com → Identifiers → `com.healthengine.app`.
  Включите capability **HealthKit** (приложение читает HRV/пульс/сон/шаги/вес
  через `@capgo/capacitor-health`; без capability codesign/профиль не примут
  entitlement `com.apple.developer.healthkit`).
- **Сертификат**: Certificates → `+` → Apple Distribution (или Apple Development
  для `debugging`) → скачать `.cer`, импортировать в Keychain Access (Mac),
  экспортировать как `.p12` с паролем.
- **Профиль**: Profiles → `+` → тип (App Store / Ad Hoc / Development) → этот
  App ID (с HealthKit) и сертификат → скачать `.mobileprovision`.
- **base64**:
  - macOS: `base64 -i certificate.p12 | pbcopy`
  - Windows PowerShell:
    `[Convert]::ToBase64String([IO.File]::ReadAllBytes("certificate.p12")) | Set-Clipboard`

Быстрая подготовка на Windows без Mac: `scripts\signing-setup.cmd` (меню) или
`scripts\signing-setup.ps1 -Action ios-csr` (ключ + CSR через OpenSSL из Git
for Windows) → загрузить CSR в Apple Developer → `-Action ios-p12`
(`distribution.cer` → `ios-cert.p12`) → положить `ios-profile.mobileprovision`
и `ios-team-id.txt` в `.signing-local/` → `-Action upload` (проверка профиля на
bundle id/team/HealthKit, загрузка секретов через `gh secret set` и запуск
сборок). Подробности — в шапке скрипта и в `docs/WINDOWS-APP.md` §4.

Workflow (`Import signing certificate + profile`) до импорта проверяет, что
профиль выпущен для `com.healthengine.app`, его TeamIdentifier совпадает с
`IOS_TEAM_ID`, а в Entitlements есть `com.apple.developer.healthkit`; затем
находит точное имя identity из `.p12` (`Apple Distribution: …` / `Apple
Development: …`). Секреты подписи должны быть заданы все четыре
(`IOS_CERTIFICATE_BASE64`, `IOS_CERTIFICATE_PASSWORD`,
`IOS_PROVISIONING_PROFILE_BASE64`, `IOS_TEAM_ID`): частично заданные секреты
роняют шаг `Detect signing mode` с понятной ошибкой, а не дают молча
неподписанный IPA. HealthKit-описания (`NSHealthShareUsageDescription`,
`NSHealthUpdateUsageDescription`) лежат в `ios/App/App/Info.plist`, сам
entitlement — в `ios/App/App/App.entitlements`
(`CODE_SIGN_ENTITLEMENTS` в `project.pbxproj`, Debug и Release); шаг
`Verify HealthKit entitlement and usage descriptions` проверяет это до сборки.

`ExportOptions.plist` собирается с `signingStyle=manual`,
`manageAppVersionAndBuildNumber=false` (Xcode не переписывает `CFBundleVersion`
вопреки тегу) и `destination=export`.

`export_method` при подписанной сборке:

| Значение | Куда годится |
|---|---|
| `app-store-connect` | App Store / TestFlight (загрузка через Transporter) |
| `release-testing` | Ad Hoc: до 100 устройств из профиля |
| `debugging` | Development: устройство из профиля, для отладки |
| `enterprise` | In-house (Apple Developer Enterprise) |

Загрузка в TestFlight — автоматически из CI (см. §3.1) или вручную: скачать IPA
из релиза → приложение **Transporter** (Mac) → Deliver. Ревью для TestFlight
внутренних тестеров не требуется.

### 3.1. TestFlight одной кнопкой (CI)

В workflow есть вход `upload`. При `upload: true` и подписанной
`app-store-connect`-сборке шаг `Upload to TestFlight` сам отправляет IPA через
`xcrun altool`. Нужны ещё три секрета:

| Секрет | Что это |
|---|---|
| `ASC_KEY_ID` | Key ID ключа App Store Connect API (10 символов) |
| `ASC_ISSUER_ID` | Issuer ID (UUID из того же раздела) |
| `ASC_KEY_BASE64` | файл `AuthKey_XXXXXXXXXX.p8` в base64 |

Где взять: **App Store Connect → Users and Access → Integrations → App Store
Connect API → Team Keys → `+`** (роль App Manager). `.p8` скачивается один раз —
второй раз Apple его не отдаст, положите в надёжное место.

Важно:

- В App Store Connect должна быть создана запись приложения (**Apps → `+` → New
  App**) с bundle id `com.healthengine.app` — `altool` не создаёт её сам.
- `CFBundleVersion` (наш `versionCode`) должен быть больше последнего
  загруженного билда — скрипт считает его из версии, так что достаточно нового
  тега/версии.
- Ошибка загрузки не валит релиз: IPA остаётся в артефакте `he-ios-ipa`, в Summary
  будет предупреждение, а файл можно залить через Transporter.
- Обработка билда в TestFlight занимает 5–15 минут, потом он появляется у
  тестировщиков.

## 4. Локально на Mac (если Mac всё-таки есть)

```bash
npm ci
npm run build:ios          # vite build + npx cap sync ios (он же ставит pod)
cd ios/App && pod install
open App.xcworkspace       # Xcode: схема App → Product → Archive
```

`ios/App/App/public` и `ios/App/Pods` в git не лежат — это build-output,
`cap sync` пересоздаёт их из `dist/` и `node_modules/`.

## 5. Ограничения iOS-версии (осознанные, не баги сборки)

- **Биометрия.** `BiometryPlugin` написан только под Android; на iOS карточка
  увидит отсутствие плагина и предложит WebAuthn. Для WebAuthn в WKWebView
  нужны Associated Domains — пока не настроены, поэтому вход по Face ID
  недоступен. Нужен отдельный iOS-плагин, если это критично.
- **Push.** В проекте нет `aps-environment` entitlement и ключа APNs. Без них
  `PushNotifications` не получит токен — нужен Apple Developer + capability
  «Push Notifications» в `project.pbxproj` и профиль с push.
- **HealthKit.** Включён в entitlements ради `@capgo/capacitor-health`;
  подписанный профиль обязан включать HealthKit (workflow проверяет это заранее).
  Внешний блокер: без секретов Apple (сертификат/профиль/Team ID) реальный
  подписанный IPA собрать нельзя — до их добавления публикуется неподписанный
  `.ipa` для Sideloadly/AltStore.
- **Иконка.** Сейчас в `Assets.xcassets/AppIcon.appiconset` дефолтная иконка
  Capacitor. Для App Store нужна своя 1024×1024 PNG **без альфа-канала**.
- **Виджеты и шорткаты** (Android-only слой в `android/`) на iOS отсутствуют.
- **Штрихкоды.** Проект на CocoaPods, а не SPM: у
  `@capacitor-mlkit/barcode-scanning` нет `Package.swift`, и со SPM сканер
  молча выпал бы из сборки. Его MLKit 8.x требует iOS 16+, поэтому
  `platform :ios, '16.0'` в `ios/App/Podfile` и `IPHONEOS_DEPLOYMENT_TARGET`
  в проекте подняты до 16.0.

## 6. Живые обновления (OTA)

`@capawesome/capacitor-live-update` работает и на iOS: приложение ищет в
последнем GitHub Release тот же `web-bundle-<tag>.zip`, который публикует
`android-apk`. Отдельный iOS-бандл не нужен — `dist/` один.

## 7. Правила версии

- Тег `vX.Y.Z` → `CFBundleShortVersionString = X.Y.Z`,
  `CFBundleVersion = major*1e6 + minor*1e3 + patch` (например `3.0.25` → `3000025`).
- Версия считается тем же `scripts/apk-version.mjs`, что у APK: тег, APK и IPA
  не расходятся. Уменьшать номер нельзя — App Store Connect отклонит загрузку,
  а установленное приложение не увидит обновление.
