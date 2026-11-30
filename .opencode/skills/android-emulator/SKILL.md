---
name: Android Emulator
description: Boot the local Android emulator and verify the APK with the android_* tools — SDK/AVD setup, headless boot, install, screenshots, input and logcat
---

# Android emulator (BodyBuildHealth)

Ten tools live in `.opencode/plugins/android-emulator.ts` (`android_*`). Always start with `android_status`.

## Toolchain facts

- cmdline-tools 23+ is the new Android CLI wrapper: `sdk install` hangs without a TTY and `--licenses` is a no-op. The plugin prefers classic `cmdline-tools/16.0`; `android_bootstrap` installs it when missing.
- On Windows, `.bat` wrappers (sdkmanager/avdmanager) must get stdin from a file (`< input.txt`), not a pipe — java otherwise stays alive. The plugin does this internally.
- `process.env` exposes Windows `Path` (not `PATH`); look the key up case-insensitively when prepending `JAVA_HOME/bin`, or `findstr`/java disappear from the child PATH.
- AVD home is `D:\Android\avd`; the SDK stays on C:. AVDs are created with `--path` and `ANDROID_AVD_HOME` set.

## System image

- The repo has no `android/app/google-services.json`, so google-services is not applied. AOSP `system-images;android-36;default;x86_64` (~844 MB) is the default and is enough for UI smoke tests; pass `google_apis` only when testing Play services.
- A directory with only `.installer` is a partial install; require `package.xml` or `system.img`.
- If `sdkmanager` stalls at 0 bytes: use `curl -4`, 16 MB ranges from `https://mirrors.cloud.tencent.com/AndroidSDK/sys-img/<vendor>/<zip>` (Tencent mirrors sys-img; Aliyun/Huawei/USTC/TUNA return 404), concatenate, verify SHA-1 from `https://dl.google.com/android/repository/sys-img/<vendor>/sys-img2-3.xml`, extract into `$ANDROID_HOME/system-images/<api>/<vendor>/<abi>`. A manually extracted image needs `source.properties`; `avdmanager` still creates the AVD without `package.xml`.
- Download in 16 MB chunks, not one huge range — the mirror resets/stalls on large ranges.

## Verified flow

1. `android_status`.
2. `android_bootstrap` (first time; `steps:["avd"]` if the image is already extracted).
3. `android_start({ avd:"bbh_api36", headless:true, timeoutSec:900 })` — first boot ~82s with AEHD.
4. `android_install({ launch:true, grant:true })` — installs `android/app/build/outputs/apk/debug/app-debug.apk`.
5. `android_screenshot({ name:"..." })` → read the returned path (Code Mode shows text, not the image).
6. `android_input({ kind:"tap", x, y })` using coordinates from the screenshot; `android_logcat({ app:true, filter:"error|CRASH|Uncaught" })` for Capacitor console.
7. `android_stop` when done.

## Traps

- `android_ui` only sees the `WebView` node for Capacitor apps; use screenshots and tap coordinates. uiautomator does not expose the web DOM.
- Local APK builds are still unavailable (no gradle); use the `android-apk` CI workflow.
- A cold headless boot uses `-gpu swiftshader_indirect`; if it fails, try windowed (`headless:false`) or `gpu:"auto"`.
