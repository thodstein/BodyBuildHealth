# VX-04 — SportsReflector Open: Windows/desktop-only ассеты (2027-01-02)

> Волна 34, §8.7 `docs/MASTER-PLAN-2026-12-30.md`: тяжёлые 3D/медиа-паки — **только Windows-версия**
> (`desktop`), мобильные ветки и APK/PWA-бюджет не затрагиваются. Биомеханика/3D frozen до окна биомеханики.
> В этой волне сделан **только скрипт + документация**; `desktop/**` **не трогался**. Полный `--fetch`
> проверен 2027-01-02 в `.tmp/vx-desktop-assets` (см. §5) — в `desktop/**`/`public/**` ничего не попало.

## 1. Паки (донор SportsReflector Open, CC BY 4.0, <https://sportsreflector.com/animations>)

Замерено `node scripts/sync-vx-desktop-assets.mjs --list` (GitHub API, ветка `main`, `2027-01-02`):

| Репозиторий | `repo.size` (GitHub API) | Файлов | Сумма блобов дерева | Состав (топ по объёму) |
|---|---|---|---|---|
| `benjaminpires/sportsreflector-open-pose-3d` | 15 946 КиБ ≈ 15.57 МиБ (≈15.9 МБ decimal) | 116 | 25.43 МиБ (26 661 922 Б) | `golden-pose-108.parquet` 15.55 МиБ; 110 JSON `web-pose-tracks/*` 9.84 МиБ; CSV/MD |
| `benjaminpires/sportsreflector-open-anatomy` | 12 481 КиБ ≈ 12.19 МиБ (≈12.5 МБ) | 812 | 17.56 МиБ (18 415 665 Б) | 800 JPG-постеров 8.70 МиБ; 4 JSONL 4.05 МиБ; `assets/body.bin` 3.83 МиБ; 3 JSON 0.97 МиБ; MD |
| `benjaminpires/sportsreflector-open-gym-animations` | 30 563 КиБ ≈ 29.85 МиБ (≈30.5 МБ) | 222 | 30.58 МиБ (32 064 557 Б) | 108 MP4 26.22 МиБ; 108 JPG-постеров 4.15 МиБ; 2 JSON 0.17 МиБ; CSV |
| **Итого** | — | **1 150** | **73.57 МиБ (77 142 144 Б)** | 20 603 кадра 33-точечной 3D-позы + 800 техник/12 936 активаций/`body.bin` + 108 MP4 |

Примечание: `repo.size` в GitHub API — оценка в КиБ (сжатые объекты); сумма блобов дерева — фактический
объём скачиваемых файлов. В анализе волны 34 указывались округлённые 15.9 / 12.5 / 30.5 МБ (decimal, по `repo.size`).

## 2. Скрипт `scripts/sync-vx-desktop-assets.mjs` (Node ESM, без зависимостей)

| Команда | Сеть | Что делает |
|---|---|---|
| `node scripts/sync-vx-desktop-assets.mjs --list [--max-mb M]` | да (GitHub API: 3 repo + 3 tree) | таблица: repo, branch, `repo.size`, число файлов, сумма блобов, топ-4 расширения; итог; с `--max-mb` — вердикт влезает/отказ (ориентир). Ничего не скачивает. |
| `node scripts/sync-vx-desktop-assets.mjs --fetch [--out <dir>] [--max-mb M]` | да (raw) | скачивает все файлы 3 репозиториев в `<out>/<repo-id>/...` (структура путей сохраняется), пишет `manifest.json` (`bytes`/`sha256` каждого файла, ветка, лицензия) и `ATTRIBUTION.md`; проверяет размеры по дереву; атомарно через временную папку. |
| `node scripts/sync-vx-desktop-assets.mjs --help` | нет | справка. |

- `--out` по умолчанию: `.tmp/vx-desktop-assets/` (относительно корня репозитория). Путь **вне** `desktop/`,
  `public/`, `src/`, `docs/`, `android/`, `.git/`, `.github/`, `node_modules/`, `dist/`; попытка указать
  защищённый каталог отклоняется **до сети**. Существующая непустая папка без `manifest.json` не перезаписывается.
- `--max-mb M`: предохранитель общего объёма. При `--fetch` после чтения метаданных (до загрузки файлов)
  отказ, если сумма > M; проверено: `--fetch --max-mb 10` → exit 1, папка не создана.
- `--fetch` проверен 2027-01-02 (см. §5): полный набор 3 репозиториев / 1 150 файлов скачан в
  `.tmp/vx-desktop-assets` (вне `desktop/**` и `public/**`), `manifest.json` + `ATTRIBUTION.md` записаны.

## 3. Как запускать (Windows-дорожка)

```bash
# 1) посмотреть размеры/состав без загрузки
node scripts/sync-vx-desktop-assets.mjs --list

# 2) полный набор в desktop-only папку (≈73.57 МиБ; НЕ в desktop/** и НЕ в public/)
node scripts/sync-vx-desktop-assets.mjs --fetch --out .tmp/vx-desktop-assets

# 3) проверить предохранитель объёма (отказ до загрузки файлов)
node scripts/sync-vx-desktop-assets.mjs --fetch --max-mb 10 --out .tmp/vx-desktop-assets
```

После `--fetch`: `<out>/manifest.json` (файлы + sha256), `<out>/ATTRIBUTION.md` (CC BY 4.0), подпапки
`sportsreflector-open-pose-3d/`, `sportsreflector-open-anatomy/`, `sportsreflector-open-gym-animations/`.

## 4. Границы и что не входит

- **`desktop/**` не редактировался** и не подключался к приложению: интеграция паков в Windows-приложение —
  задача владельца Windows-дорожки (отдельное окно/решение). Этот скрипт только готовит данные в
  нейтральную папку (`--out`).
- **Биомеханика/3D frozen** до окна биомеханики: `src/engines/biomechanics/**`, `Biomechanics*3D*`,
  `public/models/anatomy_athlete.glb`, `public/biomechanics/*` не трогались.
- **APK/PWA/TG-бюджет не затрагивается**: ничего не добавлено в `public/`, `src/data/` или precache;
  мобильные ветки не менялись. Медиа ExerciseLab — отдельная задача VX-02: по уточнению пользователя
  (качество важнее) взят полный набор 108 MP4 + 108 постеров в `public/exercise-media/sportsreflector/`
  (≈30.46 МБ, вне precache; `docs/VX-02-03-SPORTSREFLECTOR-2027-01-02.md`).
- **Лицензия/атрибуция**: CC BY 4.0 (`3D Exercise Animations by SportsReflector (https://sportsreflector.com/animations) — CC BY 4.0`);
  тексты `CREDIT.md`/`LICENSE` входят в скачиваемые репозитории и сохраняются в `<out>/<repo-id>/`.
- **Риски**: `--fetch` тянет ~77 МБ / 1 150 файлов (нужен запас места и времени; GitHub API/raw лимиты —
  анонимно 60 запросов/час на API, raw без лимита API); `pose-3d` Parquet 15.55 МиБ требует отдельного
  парсера в Windows-части; golden ROM/правила — эвристики донора, не физиологическая норма.

## 5. Проверка полного `--fetch` (2027-01-02)

Команда: `node scripts/sync-vx-desktop-assets.mjs --fetch --out .tmp/vx-desktop-assets` → exit 0.

- `[vx-desktop] --fetch готово: D:\BodyBuildHealth\.tmp\vx-desktop-assets — 3 репо, 1150 файлов,
  73.78 МБ (77 365 630 Б; с manifest.json/ATTRIBUTION.md)`.
- `manifest.json`: `version: 1`, `pack: sportsreflector-desktop-assets`, `totalFiles: 1150`,
  `totalBytes: 77 142 144`; репозитории: `sportsreflector-open-pose-3d` — 116 файлов / 26 661 922 Б,
  `sportsreflector-open-anatomy` — 812 / 18 415 665 Б, `sportsreflector-open-gym-animations` — 222 / 32 064 557 Б
  (файлы с bytes/sha256, ветка, лицензия); `ATTRIBUTION.md` на месте.
- Контроль границ: `git status` не показывает изменений в `desktop/**`/`public/**`; каталог назначения —
  gitignored `.tmp/` (после проверки временная папка удаляется).
