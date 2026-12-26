---
name: OpenCode Automations
description: Когда автозадачи/автоматизации OpenCode не запускаются (lastOutcome disabled/failed/late), не сработал перенос времени, надо понять, какой сервер OpenCode лидирует в планировщике, или создать разовую /max-автоматизацию
---

# OpenCode Automations: диагностика и починка

## Когда применять
- Запланированная automation-задача не стартовала или в списке `lastOutcome: "disabled" / "failed" / "late"`.
- После переноса времени задача всё равно не запускается.
- Нужно проверить, какой процесс на машине реально тикает планировщик.
- Нужно создать/поправить разовую автоматизацию (например, отложенный `/max`).

## Шаги
1. Посмотри список: `tools.automation.list` (или SQLite ниже) — `lastOutcome`, `runCount`, `nextDueAt`.
2. Прочитай состояние из БД (read-only, не блокирует сервер):
   ```js
   const { DatabaseSync } = require('node:sqlite');
   const db = new DatabaseSync('C:/Users/thods/.local/share/opencode/opencode.db', { readOnly: true });
   db.prepare('select name,status,next_due_at,retry_at,last_outcome,time_updated from automation').all();
   db.prepare("select value,time_updated from kv where key='automation:leader'").get();
   ```
   `retry_at = time_updated + 3600000` и `last_outcome='"disabled"'` → лидер считает автоматизации выключенными; `next_due_at` остаётся прежним, тик просто ждёт `retry_at`.
3. Проверь процессы и порты:
   `Get-NetTCPConnection -State Listen | ? { $_.LocalPort -in 4096,28894 }`, `Get-CimInstance Win32_Process -Filter "Name like '%opencode%'"`.
   На этой машине: 4096 = сервер из автозагрузки `%LOCALAPPDATA%\opencode-server\start-opencode-server.cmd` (Startup\OpenCode Server.vbs), 28894 = sidecar Rune/OpenCode Desktop (`opencode-cli.exe serve --service`, актуальная версия).
4. Узнай версии серверов: в `~/.local/share/opencode/log/opencode.log` ищи строки `cli starting` — там `version=`, `channel=`, `args=` (например `version=2.3.2 channel=latest local=false`).
5. Определи, живой ли лидер рабочий: создай пробу `automation.create` с `trigger {type:'at', at:'in 1 minute'}` и `action {type:'code', code:'return { state: { ok: true } };'}`. Через ~1.5 мин: `status=done, runCount=1, lastOutcome=fired` — тик работает; `disabled` с `retry_at +1ч` — лидер с выключенными автоматизациями. Пробу удали.

## Создание разовой `/max`-автоматизации
1. Сначала `tools.automation.list()` — проверь активные (`status === 'active'`) и `nextDueAt`: не ставь тяжёлый `/max` вплотную к другим активным задачам (машина 8 ГБ RAM) и убедись, что дубля на это время нет.
2. Создавай так: `tools.automation.create({ name: '<тема> (/max, ДД.ММ ЧЧ:ММ)', trigger: { type: 'at', at: 'YYYY-MM-DDTHH:mm', tz: 'Asia/Vladivostok' }, action: { type: 'prompt', prompt } })`. Поле `to` не указывай — промпт придёт в создающую сессию (вернётся её `sessionID`). Для продолжения другой сессии передай `to: { session: 'ses_...' }`.
3. Prompt: `/max` первой строкой; дата/время и «Продолжи эту сессию»; репозиторий `D:\BodyBuildHealth`; зафиксируй актуальный HEAD и релевантные доки/файлы; задача пользователя дословно по смыслу; ограничения (чужие WIP-файлы и коммиты не трогать, destructive git запрещён, коммит/push — только если пользователь явно просил); обязательное исследование с источниками (без выдуманных фактов); проверки до зелёного с конкретными командами; формат финального отчёта (сделано / подтверждено / осталось и риски / следующий шаг).
4. После create проверь: `status: 'active'`, `nextDueAt` с offset `+10:00` (02:30 по Владивостоку = 16:30Z накануне).

## Ловушки
- **Два сервера на одной БД.** Кто держит аренду `kv['automation:leader']` (upsert owner/until = now+60 с, перевзводится ~каждые 30 с) — тот и тикает; пока он жив, второй лидерство не перехватит.
- **2.3.2 (npm @opencode/cli)**: автоматизации по умолчанию выключены (флаг `experimental.automations`, `channel=latest`, `local=false`). **2.6.4 (Rune/Desktop opencode-cli.exe)**: включены по умолчанию (ключ `automations`, `cE(entries,'automations') ?? true`).
- **Не включай флаг старому 2.3.2.** После миграции БД в 2.6.4 таблицы `session`/`message`/`part` пусты (данные в `session_v2`/`session_message`/`session_part`), старый сервер не найдёт целевую сессию и промпт не доставит.
- Фикс: остановить старый сервер (`Stop-Process -Id <pid> -Force`), в `start-opencode-server.cmd` заменить `...\npm\opencode.cmd` на `C:\Users\thods\AppData\Local\Programs\ai.opencode.desktop\opencode-cli.exe` (2.6.4). Через ≤60 с лидер `automation:leader` сменится (owner GUID другой), затем пробы снова `fired`.
- `automation.list` показывает `nextDueAt` = исходный срок, а не `retry_at` (последний виден только в БД).
- Для переноса времени правь `trigger.at` с тем же `tz` через `automation.update`; после сдвига проверь, что `next_due_at` обновился, а `last_outcome`/статус не `done`.
- `tools.automation.list()` отдаёт `action.prompt` всех автоматизаций целиком — на 24.12.2026 ≈194 КБ, вывод обрезается; в Code Mode мапь/фильтруй поля до возврата (полный prompt — через `slice`).
