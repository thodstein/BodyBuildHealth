---
name: OpenTunnel Mobile Link Recovery
description: Когда мобильное приложение OpenCode не подключается к серверу через OpenTunnel, хотя локальный сервер и ссылка прежние
---

# OpenTunnel Mobile Link Recovery

Use when the OpenCode mobile app loses connection to this machine and the existing route must keep working without re-pairing.

## Rules
- Do not change `remote.route` or the password in `~/.config/opencode/service.json`; the phone pairing must keep working.
- Do not kill/restart the `opencode serve --service` process serving the current session (port 28894, PID may change only after a controlled reboot). It is the parent of the current PTY/session.
- Never print the tunnel token or password in responses.

## Diagnose
1. Check local server: `GET http://127.0.0.1:28894/api/info` with Basic auth from `service.json` (`opencode:<password>`). It must return 200 and advertise the existing route URL.
2. Check OpenTunnel API state with the bearer token from `~/.local/share/opentunnel/default/token` (tunnel id in `tunnel.json`).
3. Probe the public route `https://<route>.<tunnel-hostname>/api/info`. If TCP connects but TLS/HTTP stalls while the API says `online`, suspect the upstream Cloudflare-proxied bridge path (anomalyco/opentunnel#110/#114), not local OpenCode.
4. Check the direct bridge helper: `~/.local/share/opentunnel/direct-bridge/bridge.log`, `bridge.pid`, process `node direct-bridge.mjs`, startup shortcut `OpenTunnel Direct Bridge.lnk`.
5. Check the installed watchdog (2026-12-25): Scheduled Task `OpenCode Mobile Watchdog`, script `%LOCALAPPDATA%\opencode-server\watchdog.ps1`, logs `%LOCALAPPDATA%\opencode-server\watchdog.log` and `watchdog-state.json`; hourly heartbeat should say `service=OK bridge=OK public=OK`.

## Recover
- The watchdog runs hidden at logon and every minute: it starts `opencode-cli.exe serve --service` (newest CLI under `%APPDATA%\rune-opencode.stable\cli\*`) when no serve process exists, restarts a serve process that fails 3 health checks, starts `node direct-bridge.mjs` if missing, and probes the public route every 5 minutes (restarts the bridge after 3 failed probes). Watchdog logs never contain the password; it is read at runtime from `~/.local/state/opencode/service.json`.
- Manual watchdog run if needed: `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\opencode-server\watchdog.ps1"`. Do not kill the healthy serve process just to test it.
- Startup entry `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\OpenCode Watchdog.vbs` runs the watchdog hidden at logon. The old `OpenCode Server.vbs` / `start-opencode-server.cmd` (obsolete V1 server on port 4096, hardcoded password) is not autostarted anymore; backup is in `%LOCALAPPDATA%\opencode-server\backups\`. Do not use that old path.
- Start the direct bridge hidden if it is not running:
  `Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' -ArgumentList 'direct-bridge.mjs' -WorkingDirectory "$env:USERPROFILE\.local\share\opentunnel\direct-bridge" -WindowStyle Hidden`
- The helper resolves the tunnel route's A record (Fly edge), connects the bridge WebSocket directly to it with SNI `opentunnel.xyz` and the Cloudflare Origin ECC CA (`cloudflare-origin-ecc-root.pem`), while API calls still use `https://opentunnel.xyz`.
- A duplicate attach while the stock bridge owns the route returns `route_conflict`. This is expected: the helper retries until the stock bridge drops, then holds the route exclusively; the stock bridge will keep getting `route_conflict` without stealing it.
- Never patch or rely on the temporary `ot-test` directory; use the installed helper directory above.
- When editing `watchdog.ps1`, remember Windows PowerShell 5.1 returns `$null` for `.Count` on a single CimInstance — wrap process lookups in `@(...)`.

## Verify
- Run several separate HTTPS requests to `/api/info` and `/api/session`, then a keep-alive series and a short `/api/event` SSE read; all should return 200 / stream bytes.
- Optional external check: check-host.net `check-http` on `https://<route>.<tunnel-hostname>/api/info` should return 401 Unauthorized from all nodes (401 proves route reachability because auth header is omitted), not timeout.
- Confirm `bridge.log` shows `ATTACHED` and `VISITOR_OPEN`, and `service.json` route/password are unchanged.
- Confirm the watchdog task is registered and healthy: `Get-ScheduledTask -TaskName 'OpenCode Mobile Watchdog'`, `Get-ScheduledTaskInfo -TaskName 'OpenCode Mobile Watchdog'` (`LastTaskResult = 0`), and `watchdog.log` has the heartbeat.
