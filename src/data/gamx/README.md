# GAMX — таблицы параметров (IWF: senior, GAMX-A, GAMX-U, GAMX-M)

## Что здесь

Параметры распределения BCCG для официальной системы очков IWF **GAMX**, объявленной
22.04.2026:

- https://iwf.sport/2026/04/22/iwf-introduces-gamx-as-a-new-official-points-system/

Все файлы скопированы **как есть** (байт-в-байт) из открытого проекта OWLCMS
(`owlcms/src/main/resources/gamx/`), без ручной правки.

### Варианты и файлы

| Вариант                        | Возраст               | Масса тела             | Файлы                                                                  | Строк                   |
| ------------------------------ | --------------------- | ---------------------- | ---------------------------------------------------------------------- | ----------------------- |
| **GAMX senior** (обычный GAMX) | нет (senior ≈ 25)     | 40.0–190.0 кг, шаг 0.1 | `src/data/gamx/params-total-sen-men.json`, `params-total-sen-wom.json` | 1501 каждый             |
| **GAMX-A** (age-adjusted)      | 13–40                 | 30.0–190.0 кг, шаг 0.1 | `public/gamx/params-total-age-men.json`, `params-total-age-wom.json`   | 44 828 каждый           |
| **GAMX-U** (U17)               | 7–20                  | 25.0–180.0 кг, шаг 0.1 | `public/gamx/params-total-u17-men.json`, `params-total-u17-wom.json`   | 21 714 каждый           |
| **GAMX-M** (masters)           | 30–95 муж / 30–90 жен | 40.0–190.0 кг, шаг 0.1 | `public/gamx/params-total-mas-men.json` / `params-total-mas-wom.json`  | 99 066 муж / 91 561 жен |

Формат строк:

- senior: `[bodyMass, mu, sigma, nu]` — 4 колонки;
- возрастные варианты: `[age, bodyMass, mu, sigma, nu]` — 5 колонок.

`TOTAL` — сумма рывка и толчка; отдельные таблицы OWLCMS для рывка/толчка
(`params-snatch-*`, `params-cj-*`) в приложение не включены.

### senior — статически, возрастные — лениво

Senior-таблицы лежат в `src/data/gamx` и импортируются статически: `calcGAMX` работает
offline и без сети. Возрастные таблицы лежат в `public/gamx` и загружаются лениво только
при выборе варианта GAMX-A / GAMX-U / GAMX-M:

```ts
const url = new URL(`gamx/${file}`, document.baseURI).href;
```

`loadGAMXTable` кэширует результат по `variant+sex`; при ошибке HTTP запись кэша удаляется,
чтобы загрузку можно было повторить. В APK файл читается локально из `public/gamx`, в web —
с того же origin.

## Формула

Реализация и спецификация — в OWLCMS:

- `owlcms/src/main/java/app/owlcms/data/scoring/GAMX2.java`
- `owlcms/src/main/java/app/owlcms/data/scoring/GAMX2_SPEC.md`

```
GAMX = qnorm(pBCCG(total, mu, sigma, nu)) * 100 + 1000

z   = ((total/mu)^nu - 1) / (nu * sigma)        при |nu| > 1e-10
z   = log(total/mu) / sigma                     при |nu| <= 1e-10
p   = (Φ(z) - FY2) / FY3
FY2 = Φ(-1/(sigma*|nu|)) при nu > 0, иначе 0
FY3 = Φ(1/(sigma*|nu|))
```

`Φ` — стандартная нормальная CDF, `qnorm` — обратная к ней.

Обработка параметров (как в `GAMX2.java` при `INTERPOLATE_AGE_TABLES=false`):

1. возраст clamp-ится к `[minAge, maxAge]` таблицы;
2. масса тела округляется как R `round(x, 1)` (при ровно половине — чётная десятая;
   например 60.35 → 60.4, 85.35 → 85.3);
3. берутся строки точного (clamped) возраста, масса clamp-ится к их диапазону, затем
   точная строка или линейная интерполяция `mu/sigma/nu` между соседними массами.

Senior-таблицы интерполируются по массе тела линейно между строками шага 0.1 кг.

## Реализация и проверки

В приложении:

- `src/engines/strength-sport/strength-sport-gamx.engine.ts`:
  `calcGAMX` (senior), `loadGAMXTable`, `calcGAMXFromRows`, `calcGAMXVariant`,
  `GAMX_VARIANTS`, `GAMX_AGE_GROUP_SOURCE`;
- senior reference-кейсы из `GAMX2_SPEC.md` —
  `src/engines/strength-sport/__tests__/gamx-2026-11.test.ts`;
- 8 reference-кейсов возрастных вариантов из `GAMX2ComparisonTest` (reference-калькуляторы
  huebner.shinyapps.io/GAMX и /GAMX_teams, сняты 2026-11-12) —
  `src/engines/strength-sport/__tests__/gamx-age-group-2026-12.test.ts`.

## Лицензия

OWLCMS распространяется по **Non-Profit Open Software License 3.0 (NPOSL-3.0)**,
Copyright © 2009-present Jean-François Lamy. Текст лицензии: https://opensource.org/licenses/NPOSL-3.0

Файлы параметров используются как данные по NPOSL-3.0; при распространении/изменении
сохраняйте указание происхождения и лицензии.

## Ограничения

- Таблицы нельзя править вручную: они воспроизводят официальные параметры. Любое изменение
  обязано сопровождаться reference-тестами из спецификации/сравнительных тестов OWLCMS.
- Вариант GAMX (senior / A / U17 / M) выбирает организатор соревнований; приложение не
  подставляет возрастной вариант автоматически.
- Отдельных таблиц рывка/толчка (`params-snatch-*`, `params-cj-*`) здесь нет.
