---
name: Android Emulator
description: Boot the local Android emulator and verify the APK with the android_* tools — local debug APK build, SDK/AVD setup (incl. Google APIs image for speech), headless boot, install, WebView CDP, screenshots, logcat
---

# Android emulator (BodyBuildHealth)

Ten tools live in `.opencode/plugins/android-emulator.ts` (`android_*`). Always start with `android_status`.

## Toolchain facts

- cmdline-tools 23+ is the new Android CLI wrapper: `sdk install` hangs without a TTY and `--licenses` is a no-op. The plugin prefers classic `cmdline-tools/16.0`; `android_bootstrap` installs it when missing.
- On Windows, `.bat` wrappers (sdkmanager/avdmanager) must get stdin from a file (`< input.txt`), not a pipe — java otherwise stays alive. The plugin does this internally.
- `process.env` exposes Windows `Path` (not `PATH`); look the key up case-insensitively when prepending `JAVA_HOME/bin`, or `findstr`/java disappear from the child PATH.
- AVD home is `D:\Android\avd`; the SDK stays on C:. AVDs are created with `--path` and `ANDROID_AVD_HOME` set.
- sdkmanager auto-installs a duplicate `$SDK\emulator-2` when `emulator\` already exists — harmless warning, delete `emulator-2` to silence "inconsistent location".

## Local APK build (installed 2026-12-19)

The old "no java/gradle" limitation is gone on this machine:

- JDK 21: `C:\Users\thods\.jdks\jdk21\jdk-21.0.13.1+2`; SDK: `C:\Users\thods\AppData\Local\Android\Sdk` with `platforms;android-36`, `build-tools;36.0.0`, `cmdline-tools/16.0`, `platform-tools`, `emulator`.
- Set `JAVA_HOME`, `ANDROID_HOME`, `ANDROID_SDK_ROOT`, prepend `%JAVA_HOME%\bin` to PATH.
- Build: `npm run build` (~13 min for the full web bundle; don't run heavy suites in parallel) → `npx cap sync android` → `cd android && gradlew.bat assembleDebug --console=plain --no-daemon -Dorg.gradle.vfs.watch=false`. First clean build ~9 min (Gradle 8.14.3 + deps cached in `~/.gradle`); incremental after web-only changes ~46 s. APK: `android/app/build/outputs/apk/debug/app-debug.apk` (~138 MB).
- Windows trap: incremental build may fail `java.io.IOException: Unable to delete directory '...\compileDebugJavaWithJavac\classes'` in `node_modules/@capacitor/*/android/build`. Fix: `gradlew.bat --stop`, delete the `build` dir of every project listed in `android/capacitor.settings.gradle` plus `android/app/build` and `android/capacitor-cordova-android-plugins/build`, rerun. After a clean build web-only changes do not re-run javac.
- `sdkmanager`/`avdmanager` need JAVA_HOME in the shell that calls them (the plugin's own env may not see it).

## System image

- The repo has no `android/app/google-services.json`, so google-services is not applied. AOSP `system-images;android-36;default;x86_64` (~844 MB) is the default and is enough for UI smoke tests; pass `google_apis` only when testing Play services.
- A directory with only `.installer` is a partial install; require `package.xml` or `system.img`.
- If `sdkmanager` stalls at 0 bytes: use `curl -4`, 16 MB ranges from `https://mirrors.cloud.tencent.com/AndroidSDK/sys-img/<vendor>/<zip>` (Tencent mirrors sys-img; Aliyun/Huawei/USTC/TUNA return 404), concatenate, verify SHA-1 from `https://dl.google.com/android/repository/sys-img/<vendor>/sys-img2-3.xml`, extract into `$ANDROID_HOME/system-images/<api>/<vendor>/<abi>`. A manually extracted image needs `source.properties`; `avdmanager` still creates the AVD without `package.xml`.
- Download in 16 MB chunks, not one huge range — the mirror resets/stalls on large ranges.

## Native speech (HeSpeech) verification

- AOSP `default` image has NO `RecognitionService`: `adb shell cmd package query-services -a android.speech.RecognitionService` → none, `capabilities().recognition=false`. For real dictation use `system-images;android-36;google_apis;x86_64` (has `com.google.android.tts` + `googlequicksearchbox`, default `voice_recognition_service` = `GoogleTTSRecognitionService`). AVD `bbh_api36_google` (2048 MB RAM; 3072 MB was unstable under host memory pressure) was created with `avdmanager create avd -n bbh_api36_google -k "system-images;android-36;google_apis;x86_64" -d pixel_6 --path D:\Android\avd\bbh_api36_google.avd`.
- Debug APK enables WebView debugging (Capacitor `isDebug` = debuggable). Playwright `connectOverCDP` fails on Android WebView (`Protocol error (Browser.setDownloadBehavior): Browser context management is not supported`) — drive WebView with raw CDP: `adb forward tcp:9222 localabstract:webview_devtools_remote_<appPid>`, `GET http://127.0.0.1:9222/json` → `webSocketDebuggerUrl`, then WebSocket JSON-RPC `Runtime.evaluate` (`awaitPromise:true, returnByValue:true, userGesture:true`), `Page.captureScreenshot`. DOM `.click()` via evaluate works for React handlers (pick deepest element containing the text).
- Direct native checks in the WebView: `window.Capacitor.Plugins.HeSpeech.capabilities()` → `{recognition, synthesis}`; subscribe raw events via `addListener('recognitionText'|'recognitionError'|'recognitionEnd')`. On the emulator (no host mic) Google recognizer opens the mic and emits `error-7` (NO_MATCH) after ~10–17 s → plugin `error-7` → UI "Ничего не расслышал…". Stop → `stopRecognition` → button resets.
- Permission flow: `adb shell pm clear com.healthengine.app` resets permission + prefs; click voice → Android dialog `Allow Health Engine to record audio?`; `uiautomator dump` shows buttons ("While using the app", "Only this time", "Don’t allow" — match with care, "Allow" regex also hits "Don’t allow"). Tap via `adb shell input tap x y`. Deny → plugin `no-permission` → UI must keep specific "Микрофон запрещён…" text (not overwrite with generic "Голос недоступен") and show "Настройки микрофона" → opens `com.android.settings/.spa.SpaActivity`. API 36 has no `mResumedActivity`: check `dumpsys window\` `mCurrentFocus` or `dumpsys activity activities` `topResumedActivity`.
- Local servers: avoid port 4190 (WHATWG bad port — Node/Chromium fetch refuses it); 4180 works.

## Verified flow

1. `android_status`.
2. `android_bootstrap` (first time; `steps:["avd"]` if the image is already extracted).
3. `android_start({ avd:"bbh_api36", headless:true, timeoutSec:900 })` — first boot ~82s with AEHD.
4. `android_install({ launch:true, grant:true })` — installs `android/app/build/outputs/apk/debug/app-debug.apk`.
5. `android_screenshot({ name:"..." })` → read the returned path (Code Mode shows text, not the image).
6. `android_input({ kind:"tap", x, y })` using coordinates from the screenshot; `android_logcat({ app:true, filter:"error|CRASH|Uncaught" })` for Capacitor console.
7. `android_stop` when done.

## Traps

- `android_ui` only sees the `WebView` node for Capacitor apps; use screenshots and tap coordinates or raw CDP. uiautomator does not expose the web DOM (but does expose native dialogs like permission prompts).
- A cold headless boot uses `-gpu swiftshader_indirect`; if it fails, try windowed (`headless:false`) or `gpu:"auto"`.
- `google_apis` AVD (GMS/Play Store) in headless `swiftshader_indirect` may crash after WebView starts
  (`Failed to find EmulatedEglImage`): use `bbh_verify36` with `{ headless:true, gpu:"auto", cold:true }`
  (boot 51–114 s) or AOSP `bbh_api36` (boot ~7 s). After a crash remove stale `hardware-qemu.ini.lock`
  (directory) / `multiinstance.lock` in the `.avd` folder before restarting.
