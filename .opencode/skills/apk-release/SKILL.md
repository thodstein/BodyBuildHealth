---
name: APK & iOS Release
description: Release via GitHub Actions — Android APK (keystore) and iOS IPA (Apple signing), version bump, tags, required checks
---

# APK/iOS release (BodyBuildHealth)

## Facts about this environment

- The web app is built by Vite into `dist/`, then Capacitor syncs it into `android/` and `ios/`.
- Locally there is **no** `java`, `gradle`, `ANDROID_HOME`, `xcodebuild` or CocoaPods — Android builds only in
  `.github/workflows/android-apk.yml`; iOS only in `.github/workflows/ios-build.yml` (`runs-on: macos-15`).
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
- `node scripts/apk-version.mjs resolve --event workflow_dispatch --input-version ""` → patch + 1 over
  `package.json` / latest GitHub Release. If an APK above the latest tag was already built by hand
  (publish=false), pass `version` explicitly so the release is not a downgrade.
- `node scripts/apk-version.mjs apply --version X.Y.Z --code N` rewrites `package.json` and
  `android/app/build.gradle` (both files must stay in sync).

## How to release (Android)

1. Run `project_apk_preflight` (tool) — it checks version consistency, APK markers and the workflow guard.
2. Make sure `npm run type-check` and `npm run verify:apk-design` pass.
3. Either push a tag `vX.Y.Z`, or trigger the workflow:
   `gh workflow run android-apk.yml --ref main -f version=X.Y.Z -f publish=true`
4. `publish: true` creates the GitHub Release with APK + OTA (live update) assets, but only for a tag ref
   or `main`; `workflow_dispatch` on a branch that is not `main` cannot publish.
5. Publication gates: `publish` runs only when both `build` and the signed `release` job succeeded
   (`needs.release.result == 'success'`), refuses to publish without `app-release.apk`, and both artifact
   jobs run `apksigner verify --print-certs`. A green `build` with a red `release` publishes nothing.
6. Never commit a keystore or secrets; `.gitignore`, `.opencodeignore` and `opencode.json` permissions
   already block editing `.env*`.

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
