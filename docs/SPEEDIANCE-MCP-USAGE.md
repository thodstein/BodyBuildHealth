# Speediance MCP — границы использования (без кода в приложении)

**Решение (26.12.2026):** `labatt/speediance-mcp` в APK/web **не встраиваем**. Допустимо использовать как
**внешний** локальный инструмент и как источник JSON для офлайн-импорта истории тренировок в дневник.

## Почему не встраиваем

- Python ≥3.10 + MCP-рантайм в WebView/APK — чужой стек, противоречит офлайн-first.
- Неофициальный приватный API Speediance (`api2.speediance.com` / `euapi.speediance.com`): может измениться
  без предупреждения; ToS/риск блокировки аккаунта не описаны (нет данных).
- Пароль по умолчанию хранится открытым текстом в `%APPDATA%\speediance-mcp\credentials.json`.
- Один живой слот на тип клиента (`phone`/`gym-monster`/`nano`/`bike`) — вход выбивает устройство слота.
- Нет RPE/RIR по силовым сетам, нет per-rep телеметрии, `get_exercise_history` — только недельные бакеты.
- Записи «на тренажёр» нет: только CRUD шаблонов/расписание (необратимое `delete_workout`).

## Как пользоваться снаружи (по желанию)

```bash
pipx install "git+https://github.com/labatt/speediance-mcp@8956b013105edf0eac3e9565261c1b6aad6636e5"
speediance-mcp login --no-remember      # не сохранять пароль на диск
speediance-mcp status
speediance-mcp serve                    # stdio MCP для OpenCode/Claude
```

- Не хранить пароль Speediance в BodyBuildHealth; не включать remote OAuth без необходимости.
- Данные, которые можно выгрузить в JSON для нашего офлайн-импорта (P1-3): силовые сессии (сеты: reps/weight/
  level/side; агрегаты topWeight/volume; **без RIR/RPE** → `rirMissing: true`), кардио/гребля (duration,
  distance, avgHr, calories, power, интервалы), `trainingId` для дедупликации.
- Не переносить в приложение: Python-рантайм, OAuth/пароли, live-синк, запись шаблонов обратно,
  проприетарный каталог/медиа Speediance.

## Статус

- P0-5 (этот документ) — выполнено.
- P1-3 (офлайн-импорт JSON в дневник, `src/engines/speediance-import.engine.ts`) — не реализовано,
  запланировано в `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md` §5.
