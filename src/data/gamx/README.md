# GAMX — таблицы параметров (IWF, senior total)

## Что здесь

Параметры распределения BCCG для официальной системы очков IWF **GAMX**, объявленной
22.04.2026:

- https://iwf.sport/2026/04/22/iwf-introduces-gamx-as-a-new-official-points-system/

Файлы скопированы **как есть** (байт-в-байт) из открытого проекта OWLCMS:

- `owlcms/src/main/resources/gamx/params-total-sen-men.json`
- `owlcms/src/main/resources/gamx/params-total-sen-wom.json`

Формат: JSON-массив строк `[bodyMass, mu, sigma, nu]`, по 1501 строке в каждом файле,
`bodyMass` 40.0..190.0 кг с шагом 0.1 (senior, сумма рывка и толчка — `TOTAL`).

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

`Φ` — стандартная нормальная CDF, `qnorm` — обратная к ней. Параметры `mu, sigma, nu`
интерполируются линейно между соседними строками таблицы по массе тела; масса тела
clamp-ится к диапазону 40..190 кг.

В приложении формула реализована в
`src/engines/strength-sport/strength-sport-gamx.engine.ts` (`calcGAMX`), reference-кейсы
из `GAMX2_SPEC.md` проверяются в `src/engines/strength-sport/__tests__/gamx-2026-11.test.ts`.

## Лицензия

OWLCMS распространяется по **Non-Profit Open Software License 3.0 (NPOSL-3.0)**,
Copyright © 2009-present Jean-François Lamy. Текст лицензии: https://opensource.org/licenses/NPOSL-3.0

Файлы параметров используются как данные по NPOSL-3.0; при распространении/изменении
сохраняйте указание происхождения и лицензии.

## Ограничения

- В репозитории только **senior total** таблицы. Варианты GAMX-A (age-adjusted), GAMX-U (U17),
  GAMX-M (masters), а также таблицы для рывка и толчка отдельно в OWLCMS существуют, но здесь
  их нет — без источника не добавлять.
- Таблицы нельзя править вручную: они воспроизводят официальные параметры. Любое изменение
  обязано сопровождаться reference-тестами из спецификации.
