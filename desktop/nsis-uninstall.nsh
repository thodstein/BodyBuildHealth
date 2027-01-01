; desktop/nsis-uninstall.nsh — NSIS include для деинсталляции Health Engine (D-09/D-17).
;
; Подключается через electron-builder nsis.include. Выполняется при удалении
; приложения (customUnInstall). Чистит системные следы, оставленные приложением:
;   1) регистрацию протокола healthengine:// (HKCU\Software\Classes\healthengine,
;      app.setAsDefaultProtocolClient в desktop/main.cjs);
;   2) задачи Планировщика в папке \HealthEngine\ (Reminder-*, reminder-tasks.cjs);
;   3) Run-запись автозапуска (app.setLoginItemSettings в desktop/main.cjs).
; Пользовательские данные в %APPDATA%\Health Engine НЕ удаляются
; (deleteAppDataOnUninstall: false в electron-builder.cjs).
;
; Ограничения: задачи Планировщика удаляются через PowerShell (Get-ScheduledTask /
; Unregister-ScheduledTask) — на машинах с отключённым/заблокированным PowerShell
; задачи могут остаться; они ссылаются на удалённый exe и не срабатывают.
; -WakeToRun для фоновых напоминаний не ставится (ПК не будится из сна).

!macro customUnInstall
  ; 1. Протокол healthengine:// (HKCU, регистрируется setAsDefaultProtocolClient).
  DeleteRegKey HKCU "Software\Classes\healthengine"

  ; 2. Автозапуск: значение = имя приложения (app.setName('Health Engine')), а также
  ;    варианты имени из прошлых сборок/electron-builder.
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Health Engine"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.healthengine.app"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCT_FILENAME}"

  ; 3. Задачи Планировщика \HealthEngine\Reminder-* (все задачи папки приложения).
  ;    $$ в строке NSIS превращается в литеральный $ для PowerShell (-Confirm:$false).
  nsExec::ExecToLog `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-ScheduledTask -TaskPath '\HealthEngine\' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$$false -ErrorAction SilentlyContinue"`
  Pop $0
!macroend
