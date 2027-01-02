# Motion Gauntlet — процесс проверки motion-контента (VX-05, волна 34)

Дата: 02.01.2027. Источники: `docs/MASTER-PLAN-2026-12-30.md` §8.7 (VX-05), `docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md`
(разбор донора Booca All Sports и его `motion-gauntlet`), `docs/VX-01-BOOCA-2027-01-02.md` (данные Booca в репо).

## 1. Что такое gauntlet у донора (переносится как процесс, не как код)

Booca All Sports (`.claude/skills/motion-gauntlet/SKILL.md`, `.claude/agents/motion-examiner.md`) проверяет движение
по циклу: **цель → сборка → числа → картинки → независимый экзаменатор → починка**.

1. **Числа** — инструмент `check` (измерения углов/контактов/замечаний автоматической математикой).
2. **Картинки** — визуальный просмотр рендера: мужчина и женщина, 6 моментов движения, 2 стороны, кисти/пальцы.
3. **Независимый экзаменатор** (`motion-examiner`) — смотрит сам и выносит вердикт `good / repaired / fix / wrong`.
4. **Починка** — только по списку замечаний; правки пишутся в `studio/my/<motion>/edits.json`, оригинал сохраняется;
   изменённое движение навсегда помечается **Calculated**; метку **Verified** дают только мейнтейнеры.

В BodyBuildHealth переносится **процесс и гейты**, без копирования Python/MCP-кода донора (R1: никакого Python в репо).

## 2. Как процесс отражён в репозитории

| Шаг gauntlet | Чем закрыт в репо | Автоматизация |
| --- | --- | --- |
| 0. Цель / сборка | `MovementSimSpec` в `src/data/biomechanics/motion-sim/*.spec.json` (сейчас 24 спеки: 4 базовых + 20 добавленных), каталоги `full-body-joints.json` (35 суставов / 8 регионов) и `full-body-muscles.json` (107 пучков), скилл `biomechanics-motion-sim` + `body-map`; правила — `validate-motion-spec.mjs` до кода | вручную/агентом |
| 1. Числа (валидатор) | `.opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs <spec>` — схема, фазы, DOF, суставы/пучки, `bodyCoverage` 8/8, `lineOfAction: PULL`, `requiresEngineExtension`, `engineExtensions` | **авто** (CLI, exit 0/1) |
| 1b. Числа (независимая перепроверка) | `scripts/motion-gauntlet.mjs` — запускает валидатор дочерним процессом **и** своим кодом проверяет: фазы покрывают 0..100 без разрывов (первая 0, последняя 100, строго возрастают); ключевые точки кривых (`keys[]` или `start/bottom/end`) в пределах `minDeg..maxDeg`; `lineOfAction === 'PULL'`; `FULL_BODY` → `bodyCoverage` 8/8 регионов; данные Booca (`fitness-motions.json`) — паки и фазы (`start < end`, ≥0, в пределах `duration = frames/fps`, покрытие с 0 без разрывов/перехлёстов), группы/тиры/slug, наличие скачанных постеров | **авто** (CLI, exit 0/1; findings `error/warn/info`) |
| 2. Картинки | Motion Studio / 3D-вьюер биомеханики / скриншоты 390×844 и 1440×900 (light/dark/amoled), «глазами» проверяется читаемость фаз, углов, Heatmap, отсутствие overflow; для постеров Booca — `public/exercise-media/booca/img/*.webp` (375 шт.) | **вручную** (info-finding `visual` в gauntlet напоминает, что скрипт это не заменяет) |
| 3. Независимый экзаменатор | роли `reviewer` (read-only ревью P0–P3 с `file:line`) и `verifier` (независимый прогон команд PASS/FAIL), см. `AGENTS.md`/`.opencode/agents/`; вердикт по спеке/движению — `good/repaired/fix/wrong` по findings | **человек/отдельный агент**; gauntlet даёт числовой вход и список findings (info-finding `examiner`) |
| 4. Починка | исправление спеки/данных по списку findings (ошибки → exit 1), затем повторный `node scripts/motion-gauntlet.mjs --json` + `validate-motion-spec.mjs` + тесты; для Booca — повторный `node scripts/import-booca-fitness.mjs --fetch` + тесты | вручную/агентом по списку |
| 5. Гейты волны | `npm run test:biomechanics`, `npm run verify:biomechanics` (Rust CLI `he-verify`: guard 67 prod-файлов + HQ-валидация GLB/каталога/HMR), `npm run type-check` (`tsgo`), `npm run verify:apk-design`, `prettier --check` | **авто** |

Артефакты и тесты:

- `scripts/motion-gauntlet.mjs` — офлайн-процесс (`--json`, `--report <path>`, `--help`; по умолчанию в репо ничего
  не пишет, exit 1 только при findings `severity: 'error'`).
- `src/engines/studios/__tests__/motion-gauntlet.test.ts` — 10 тестов: числовые проверки (валидная спека;
  фазы не с 0/не до 100/дубль/одна фаза; кривые вне `min..max`/нечисло/`start-bottom-end`; `PUSH` вместо `PULL`;
  неполное/дублирующееся/неизвестное `bodyCoverage`; `REGIONAL` без 8/8), проверки Booca (негативный `startSec`,
  `end <= start`, выход за `frames/fps`, разрыв/перехлёст, старт не с 0, `durationSec` mismatch, `frames=0`,
  битые тиры/slug/пак/постер, `checkImages=false`), CLI (`--json --report <temp>` → exit 0, 24/24 спеки,
  Booca 375/8/8, 0 ошибок, markdown-отчёт совпадает с `buildMarkdownReport`, `--help`, ошибочный флаг).
- `scripts/import-booca-fitness.mjs` — источник данных Booca для шага «Booca» gauntlet (импорт + детерминизм).
- `docs/VX-01-BOOCA-2027-01-02.md` — сами данные Booca, постеры (375 шт., 29.68 МБ; лимит 2.5 МБ снят по
  уточнению пользователя «главное качество»), провенанс/лицензии.

## 3. Лицензии и атрибуция Booca (для данных, которые проверяет gauntlet)

- Репозиторий: `https://github.com/marcohildebrandmh-ops/booca-all-sports` (ветка `main`), сайт
  `https://www.booca.org/`.
- **Код — Apache-2.0**, **данные — CC BY 4.0** (`LICENSE-DATA` донора), просьба авторов — указывать **Booca (booca.org)**.
- Атрибуция в репо: `public/exercise-media/booca/ATTRIBUTION.md`, `public/exercise-media/booca/index.json → source`,
  `src/data/booca/fitness-motions.json → source`, `BOOCA_PROVENANCE` в `booca-reference.engine.ts`, дисклеймер в UI
  («Calculated — расчётная оценка, не измерение; ориентир Booca All Sports (Apache-2.0/CC BY 4.0)»).
- Из донора взяты: 375 fitness-движений (тиры 🟢/🟡/⚪), 8 JSON-шапок паков `fitness_*.bin` (фазы/кадры/fps/оборудование),
  375 оригинальных постеров `webp` (29.68 МБ). Бинарные кадры/3D-модель/полный `app/` (~430 МБ) не брались.

## 4. Команды и фактический вывод прогона (02.01.2027)

```bash
node scripts/motion-gauntlet.mjs            # человекочитаемая сводка
node scripts/motion-gauntlet.mjs --json     # машинный вывод (детерминированный, без Date.now)
node scripts/motion-gauntlet.mjs --report <path>   # markdown-отчёт экзаменатора по явному пути
node scripts/motion-gauntlet.mjs --help
```

Фактический прогон `node scripts/motion-gauntlet.mjs --json` — **exit 0**:

```json
{
  "ok": true,
  "summary": {
    "specsTotal": 24,
    "specsPassed": 24,
    "specsFailed": 0,
    "boocaMotions": 375,
    "boocaGroups": 8,
    "boocaPacks": 8,
    "errors": 0,
    "warnings": 0,
    "infos": 27
  },
  "booca": { "motions": 375, "groups": 8, "packs": 8, "packsOk": 8 }
}
```

`findings`: 24 info по спекам (валидатор `OK` + независимые проверки), 1 info по Booca, 2 info о неавтоматизируемом
(`visual`, `examiner`); `error` и `warn` — 0. Пример info-строки по спеке:

```text
OK: straight_punch_right — FULL_BODY, тело 8/8, 6 фаз, 20 суставов/DOF (поддерживаемых 7), 31 мышц, 1.6s, pullOnly=true — фазы 0..100 OK (6); кривые в min..max OK (86 точек); PULL OK (31 мышц); покрытие тела 8/8 OK
```

Фактический человекочитаемый вывод `node scripts/motion-gauntlet.mjs` (exit 0):

```text
[motion-gauntlet] Motion Gauntlet (VX-05) — числа → проверки → независимый экзаменатор → починка
  спецификаций: 24 (OK 24, ошибок 0)
  [OK] armwrestling-hook.spec.json — фазы 0..100 OK (5); кривые в min..max OK (64 точек); PULL OK (19 мышц); покрытие тела 8/8 OK
  [OK] armwrestling-toproll.spec.json — фазы 0..100 OK (5); кривые в min..max OK (68 точек); PULL OK (21 мышц); покрытие тела 8/8 OK
  [OK] barbell-back-squat.spec.json — фазы 0..100 OK (6); кривые в min..max OK (100 точек); PULL OK (40 мышц); покрытие тела 8/8 OK
  [OK] barbell-bench-press.spec.json — фазы 0..100 OK (6); кривые в min..max OK (101 точек); PULL OK (41 мышц); покрытие тела 8/8 OK
  [OK] barbell-curl.spec.json — фазы 0..100 OK (5); кривые в min..max OK (44 точек); PULL OK (18 мышц); покрытие тела 8/8 OK
  [OK] barbell-deadlift.spec.json — фазы 0..100 OK (6); кривые в min..max OK (93 точек); PULL OK (41 мышц); покрытие тела 8/8 OK
  [OK] barbell-row.spec.json — фазы 0..100 OK (5); кривые в min..max OK (45 точек); PULL OK (22 мышц); покрытие тела 8/8 OK
  [OK] bulgarian-split-squat.spec.json — фазы 0..100 OK (5); кривые в min..max OK (54 точек); PULL OK (19 мышц); покрытие тела 8/8 OK
  [OK] cable-fly.spec.json — фазы 0..100 OK (5); кривые в min..max OK (44 точек); PULL OK (16 мышц); покрытие тела 8/8 OK
  [OK] clean-and-jerk.spec.json — фазы 0..100 OK (7); кривые в min..max OK (90 точек); PULL OK (21 мышц); покрытие тела 8/8 OK
  [OK] dumbbell-lateral-raise.spec.json — фазы 0..100 OK (5); кривые в min..max OK (44 точек); PULL OK (16 мышц); покрытие тела 8/8 OK
  [OK] front-squat.spec.json — фазы 0..100 OK (6); кривые в min..max OK (59 точек); PULL OK (24 мышц); покрытие тела 8/8 OK
  [OK] hip-thrust.spec.json — фазы 0..100 OK (5); кривые в min..max OK (41 точек); PULL OK (16 мышц); покрытие тела 8/8 OK
  [OK] incline-bench-press.spec.json — фазы 0..100 OK (6); кривые в min..max OK (50 точек); PULL OK (21 мышц); покрытие тела 8/8 OK
  [OK] leg-press.spec.json — фазы 0..100 OK (5); кривые в min..max OK (45 точек); PULL OK (17 мышц); покрытие тела 8/8 OK
  [OK] overhead-press.spec.json — фазы 0..100 OK (5); кривые в min..max OK (48 точек); PULL OK (22 мышц); покрытие тела 8/8 OK
  [OK] parallel-bar-dip.spec.json — фазы 0..100 OK (5); кривые в min..max OK (43 точек); PULL OK (18 мышц); покрытие тела 8/8 OK
  [OK] pull-up.spec.json — фазы 0..100 OK (6); кривые в min..max OK (56 точек); PULL OK (19 мышц); покрытие тела 8/8 OK
  [OK] romanian-deadlift.spec.json — фазы 0..100 OK (5); кривые в min..max OK (52 точек); PULL OK (23 мышц); покрытие тела 8/8 OK
  [OK] snatch.spec.json — фазы 0..100 OK (6); кривые в min..max OK (62 точек); PULL OK (23 мышц); покрытие тела 8/8 OK
  [OK] step-up.spec.json — фазы 0..100 OK (7); кривые в min..max OK (94 точек); PULL OK (26 мышц); покрытие тела 8/8 OK
  [OK] straight-punch.spec.json — фазы 0..100 OK (6); кривые в min..max OK (86 точек); PULL OK (31 мышц); покрытие тела 8/8 OK
  [OK] sumo-deadlift.spec.json — фазы 0..100 OK (6); кривые в min..max OK (62 точек); PULL OK (24 мышц); покрытие тела 8/8 OK
  [OK] triceps-pushdown.spec.json — фазы 0..100 OK (5); кривые в min..max OK (41 точек); PULL OK (15 мышц); покрытие тела 8/8 OK
  Booca: 375 движений, 8 групп, 8 паков (валидных 8/8)
  [INFO] (booca) src/data/booca/fitness-motions.json — OK: 375 движений, 8 групп, 8 паков; фазы паков в пределах duration=frames/fps, start<end, покрытие с 0 без разрывов, постеры на месте
  [INFO] (visual) docs/MOTION-GAUNTLET-PROCESS-2027-01-02.md — визуальная проверка рендера (картинки/кадры/чтение движения глазами) — ручной шаг процесса; офлайн-скрипт её не заменяет
  [INFO] (examiner) reviewer/verifier — независимый экзаменатор — роль reviewer/verifier (вердикт good/repaired/fix/wrong); скрипт даёт только числовой вход для вердикта
[motion-gauntlet] findings: error 0, warn 0, info 27; PASS (exit 0)
```

`--report <path>` (проверено на временном пути, в репо не коммитится): markdown-отчёт экзаменатора — 14 932 Б,
89 строк: сводка (статус, 24/24, Booca, счётчики findings), таблица 24 спек (статус + числовые проверки),
findings по severity (`error`/`warn`/`info`), раздел «Что НЕ автоматизировано». По умолчанию скрипт в репо
ничего не пишет; при необходимости лид запускает
`node scripts/motion-gauntlet.mjs --report docs/MOTION-GAUNTLET-REPORT-2027-01-02.md`.

## 5. Что НЕ автоматизировано (честные границы)

- **Визуальная картинка**: чтение рендера/кадров движения глазами (в доноре — 6 моментов, 2 стороны, мужчина и
  женщина, кисти/пальцы). Скрипт проверяет только числа; в findings есть info `visual`, но человеческий/визуальный
  QA (скриншоты 390×844 / 1440×900, Motion Studio/3D) остаётся отдельным шагом.
- **Независимый экзаменатор**: вердикт `good/repaired/fix/wrong` выносит `reviewer`/`verifier` (человек или
  отдельный агент); скрипт даёт лишь числовой вход. Автономный скрипт не является независимым экспертом.
- **Починка**: автоматического «refine» (правки углов/фаз) нет — исправления делаются по списку findings вручную/
  агентом, после чего gauntlet перезапускается.
- **3D-рендер/производительность** (FPS/RAM, dispose GL, HQ-сцена) — вне офлайн-скрипта (проверяется отдельным
  QA биомеханики).
- **Физика Н·м для 28 суставов/73 proposed-пучков**: слой `full-body.ts` — кинематико-нормированный (числа 0..1,
  не физиологическая сила); gauntlet проверяет инварианты спеки, а не полную обратную динамику.
- **Бинарные кадры паков Booca** не парсятся (только JSON-шапки); поэтому проверяются фазы/кадры/fps пака и
  метаданные движений, но не содержимое бинарных кадров.

## 6. Проверки (факт, 02.01.2027)

| Команда | Результат |
| --- | --- |
| `node scripts/motion-gauntlet.mjs --json` | exit 0; `ok: true`; 24/24 спеки; Booca 375/8/8, `packsOk: 8`; errors 0, warnings 0, infos 27 |
| `node scripts/motion-gauntlet.mjs` | exit 0; `[motion-gauntlet] findings: error 0, warn 0, info 27; PASS (exit 0)` |
| `node node_modules/vitest/vitest.mjs run src/engines/studios/__tests__/motion-gauntlet.test.ts --poolOptions.threads.maxThreads=1 --poolOptions.threads.minThreads=1 --no-file-parallelism` | 1 файл / 10 тестов passed |
| `node node_modules/vitest/vitest.mjs run src/engines/studios/__tests__/booca-reference.engine.test.ts src/ui/screens/TrainingScreen_parts/__tests__/exercise-lab-booca.test.tsx ...` | 8 файлов / 82 теста passed (см. `docs/VX-01-BOOCA-2027-01-02.md` §8) |
| `node node_modules/prettier/bin/prettier.cjs --check scripts/motion-gauntlet.mjs ...` | «All matched files use Prettier code style!» |
| `node node_modules/@typescript/native-preview/bin/tsgo --noEmit` | exit 0 |
| `node_modules/.bin/he-verify.exe apk-design` | `OK: all APK design markers in place.` |

## 7. Ссылки

- `scripts/motion-gauntlet.mjs`, `src/engines/studios/__tests__/motion-gauntlet.test.ts`
- `.opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs` — официальный валидатор спецификаций
- `docs/VX-01-BOOCA-2027-01-02.md` — данные Booca, постеры, провенанс/лицензии
- `docs/MASTER-PLAN-2026-12-30.md` §8.7 — VX-01/VX-05 и правило бюджетов
