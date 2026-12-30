---
name: APK & iOS Release
description: Release via GitHub Actions — Android APK (keystore) and iOS IPA (Apple signing), version bump, tags, required checks
---

# APK/iOS release (BodyBuildHealth)

## Facts about this environment

- The web app is built by Vite into `dist/`, then Capacitor syncs it into `android/` and `ios/`.
- Locally (since 2026-12-30) there is JDK 21 at `D:\tools\jdk-21` (`JAVA_HOME`), Android SDK in
  `%LOCALAPPDATA%\Android\Sdk` (platform-tools/adb, emulator, `system-images;android-36;default;x86_64`) and AVDs in
  `D:\Android\avd` (`bbh_api36`, `bbh_verify36`) — **local smoke only** (debug-APK install/launch; see
  `.opencode/skills/android-emulator`). The **signed release APK/AAB** is still built and published only by CI in
  `.github/workflows/android-apk.yml`; there is still no `xcodebuild`/CocoaPods, iOS only in
  `.github/workflows/ios-build.yml` (`runs-on: macos-15`).
- Android CI requires the four `ANDROID_*` keystore secrets: the `build` job fails early at
  `Guard signing secrets` instead of producing an unsigned APK. Debug and release APKs of one run are signed
  with the same key, so they install over each other.
- CI APKs carry v2/v3 signatures only (no `META-INF/*.RSA`), so `keytool -printcert -jarfile` prints nothing.
  Verify with `"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs <apk>`. Known cert:
  `CN=Health Engine`, SHA-256 `3e42efa8999f43dacf68b23aa4fc12da13e5e1c18a0eccb0fd95570e3f17739d`
  (same in v3.0.29 and v3.0.30; created 2026-11-05).
- The iOS IPA is signed only when Apple secrets exist; otherwise the workflow produces an unsigned IPA
  that is installed via Sideloadly/AltStore. Details: `docs/IOS-APP.md`.

## Version rules

- `package.json` `version` is the source of truth for `versionName` / `CFBundleShortVersionString`.
- `versionCode` = `major*1e6 + minor*1e3 + patch` (so `3.0.6` → `3000006`). Never decrease it.
  The same number becomes `CFBundleVersion` for iOS.
- `node scripts/apk-version.mjs resolve --event push --ref refs/tags/vX.Y.Z` → tag defines the version.
- Push to `main` (not a tag) resolves like a manual run: patch + 1 over `package.json` / latest GitHub Release,
  `publish=true` (allowed because the ref is `refs/heads/main`). Every push to `main` therefore builds debug +
  signed release and publishes a GitHub Release.
- `node scripts/apk-version.mjs resolve --event workflow_dispatch --input-version ""` → patch + 1 over
  `package.json` / latest GitHub Release. If an APK above the latest tag was already built by hand
  (publish=false), pass `version` explicitly so the release is not a downgrade.
- `node scripts/apk-version.mjs apply --version X.Y.Z --code N` rewrites `package.json` and
  `android/app/build.gradle` (both files must stay in sync).

## How to release (Android)

1. Run `project_apk_preflight` (tool) — it checks version consistency, APK markers and the workflow guard.
2. Make sure `npm run type-check` and `npm run verify:apk-design` pass.
3. Triggers: push to `main` (auto patch +1, publishes), push a tag `vX.Y.Z` (version = tag), or manual
   `gh workflow run android-apk.yml --ref main -f version=X.Y.Z -f publish=true`.
4. Debug smoke (`smoke` job, needs `prepare` + `build`, no secrets): downloads `he-debug-apk` and runs it in an
   API 36 emulator via `reactivecircus/android-emulator-runner@v2` (`api-level: 36`, `target: default`,
   `arch: x86_64`, `profile: pixel_6`, KVM) with
   `node scripts/android-smoke.mjs --apk android-smoke/app-debug.apk --out android-smoke-report`. The script
   installs the APK with adb, starts `com.healthengine.app/.MainActivity`, waits for the resumed activity,
   checks the process is alive, takes a screenshot (`smoke-01-launch.png`, valid PNG > 20 000 bytes), scans
   logcat for `FATAL EXCEPTION`/`AndroidRuntime` crashes and writes `report.json` + `report.txt`. Artifact
   `he-android-smoke` stores the screenshot, `logcat.txt` and both reports (`if: always()`).
5. `publish: true` creates the GitHub Release with APK + OTA (live update) assets, but only for a tag ref
   or `main`; `workflow_dispatch` on a branch that is not `main` cannot publish.
6. Publication gates: `publish` runs only when `build`, `smoke` and the signed `release` job all succeeded
   (`needs.smoke.result == 'success'` && `needs.release.result == 'success'`), refuses to publish without
   `app-release.apk`, and both artifact jobs run `apksigner verify --print-certs`. A green `build` with a red
   `release` or a red `smoke` publishes nothing (smoke gates publish; its report is in `he-android-smoke`).
7. Never commit a keystore or secrets; `.gitignore`, `.opencodeignore` and `opencode.json` permissions
   already block editing `.env*`.

## Local debug smoke (no CI)

- Start an emulator (AVD `bbh_api36` or `bbh_verify36` in `D:\Android\avd`; `JAVA_HOME=D:\tools\jdk-21`,
  `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`) and make sure `adb devices` shows exactly one `device`.
- Use a locally built debug APK (`npm run build` → `npx cap sync android` → `cd android && gradlew.bat assembleDebug`,
  output `android/app/build/outputs/apk/debug/app-debug.apk`) or the `he-debug-apk` artifact from CI.
- Run `node scripts/android-smoke.mjs --apk <path-to-app-debug.apk> --out <dir>`. Exit codes: 0 — all checks
  pass, 1 — a smoke check failed, 2 — usage/config error (bad flags, no adb, not exactly one online device,
  missing APK). Artifacts in `--out`: `smoke-01-launch.png`, `logcat.txt`, `report.json`, `report.txt`.
- The script is Node >= 20 with builtins only and resolves `adb` from `ANDROID_HOME` / `ANDROID_SDK_ROOT`,
  `%LOCALAPPDATA%\Android\Sdk`, `C:\Android\Sdk`, `~/Android/Sdk` or `PATH`.

## If android-apk fails before signing

- Ignore the job name `release`; find the failed step with
  `gh run view <id> --json jobs --jq '.jobs[]|{name,steps:[.steps[]|{name,conclusion}]}'`.
  `--log-failed` shows `UNKNOWN STEP` plus checkout noise; the real error is at the tail.
- A failure in `Web build + Capacitor sync` (~1 min, before JDK/SDK) is Vite/TypeScript, not signing. Most often
  code imports a new file that was never committed (`Could not resolve './x'`). Run `npm run type-check`
  locally, commit the whole wave (all new modules together), then re-dispatch the workflow.

## How to release (iOS)

1. `gh workflow run ios-build.yml --ref main -f version=X.Y.Z -f publish=true`
   (or Actions → ios-build → Run workflow), no Mac needed.
2. Artifacts: `he-ios-ipa` (`HealthEngine-<v>-ios.ipa` signed / `-ios-unsigned.ipa`) and `he-ios-dsyms`.
   With `publish=true` the job waits up to 6 minutes for the release that `android-apk` creates from the
   same tag, then uploads the IPA there (avoids two parallel `gh release create`).
3. Signing secrets: `IOS_CERTIFICATE_BASE64`, `IOS_CERTIFICATE_PASSWORD`,
   `IOS_PROVISIONING_PROFILE_BASE64`, `IOS_TEAM_ID` (+ optional `IOS_KEYCHAIN_PASSWORD`).
   `export_method`: `app-store-connect` | `release-testing` | `debugging` | `enterprise`.
   TestFlight: `upload=true` + `ASC_KEY_ID` / `ASC_ISSUER_ID` / `ASC_KEY_BASE64`
   (App Store Connect API key, needs an existing app record for the bundle id).
4. iOS 16.0 minimum (MLKit 8.x of the barcode scanner). Project uses CocoaPods on purpose: the scanner has
   no `Package.swift`.
5. A tag `v*` runs **both** workflows, so one tag releases APK + IPA.
6. Never commit certificates or provisioning profiles.
