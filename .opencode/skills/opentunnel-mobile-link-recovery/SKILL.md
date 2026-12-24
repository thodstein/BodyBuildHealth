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

## Recover
- Start the direct bridge hidden if it is not running:
  `Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' -ArgumentList 'direct-bridge.mjs' -WorkingDirectory "$env:USERPROFILE\.local\share\opentunnel\direct-bridge" -WindowStyle Hidden`
- The helper resolves the tunnel route's A record (Fly edge), connects the bridge WebSocket directly to it with SNI `opentunnel.xyz` and the Cloudflare Origin ECC CA (`cloudflare-origin-ecc-root.pem`), while API calls still use `https://opentunnel.xyz`.
- A duplicate attach while the stock bridge owns the route returns `route_conflict`. This is expected: the helper retries until the stock bridge drops, then holds the route exclusively; the stock bridge will keep getting `route_conflict` without stealing it.
- Never patch or rely on the temporary `ot-test` directory; use the installed helper directory above.

## Verify
- Run several separate HTTPS requests to `/api/info` and `/api/session`, then a keep-alive series and a short `/api/event` SSE read; all should return 200 / stream bytes.
- Optional external check: check-host.net `check-http` on `https://<route>.<tunnel-hostname>/api/info` should return 401 Unauthorized from all nodes (401 proves route reachability because auth header is omitted), not timeout.
- Confirm `bridge.log` shows `ATTACHED` and `VISITOR_OPEN`, and `service.json` route/password are unchanged.
