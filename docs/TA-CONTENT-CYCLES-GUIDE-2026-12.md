# Гид по 32 циклам ТА/стронга — контент-слой и сравнение (2026-12)

> Волна 7: наполнение ТА/стронга богаче BB-Auto. Новый справочник-гид по всем циклам
> `src/data/ss-cycles/ss-cycle-index.ts` (`SS_CYCLES`): параметры, происхождение,
> поиск/фильтры и попарное сравнение. Существующие данные циклов (`src/data/ss-cycles/*`),
> `StrengthUI.tsx` получил только опциональный `lazyBody` у `SectionCard` (волна 7, для свёрнутых тяжёлых
> карточек); карточка смонтирована в `StrengthSportConstructor.tsx` (шаг «Качество», `cycles-guide-host`,
> `defaultOpen={false}`); CI-шаг дополнен тестом.
>
> Файлы волны:
>
> - `src/engines/strength-sport/strength-sport-cycles-guide.engine.ts` — чистый движок;
> - `src/ui/screens/strength-sport/StrengthCyclesGuideCard.tsx` — UI-карточка;
> - `src/engines/strength-sport/__tests__/ta-cycles-guide-2026-12.test.ts` — 18 тестов движка;
> - `src/ui/screens/strength-sport/__tests__/ta-cycles-guide-ui-2026-12.test.tsx` — 11 UI-тестов;
> - `docs/TA-CONTENT-CYCLES-GUIDE-2026-12.md` — этот документ.

## 1. Цель

Дать пользователю один честный справочник по всем 32 циклам ТА/стронга: что это за шаблон,
сколько недель/дней/фаз, для какого уровня и периода, какое оборудование нужно, откуда взята
раскладка и чем один цикл отличается от другого — без рекомендаций «лучше/хуже», без выдуманных
авторов/ссылок/PMID и без подмены индивидуальной программы. Выбор цикла по-прежнему идёт через
ранжирование в конструкторе (`strength-sport-ss-selector.engine.ts`), а не через этот гид.

## 2. Сводка (по фактическим `SS_CYCLES` / `CYCLES_GUIDE`)

- **32 цикла**: ТА — **14**, стронг — **14**, гибрид — **4**.
- **Сумма недель — 250** (ТА 108 + стронг 116 + гибрид 26); проверяется в тесте против `SS_CYCLES`.
- **Происхождение**: **26 explicit** (строка «Источник:» есть в шапке файла) + **6 not_stated**
  (строки нет — открытый шаблон/методика приложения).
- **Флаги**: `bulgarian` — 1 цикл (`ss-ta-bulgarian`); `tmFactor: 0.9` — 1 (`ss-sm-531-4`);
  `needsSpecialty: true` — 14 циклов; диапазон дней `3→4` — 1 (`ss-sm-start-12`).
- **Сводка движка**: `cyclesGuideSummary()` → `{ total: 32, byMode: { weightlifting: 14, strongman: 14, hybrid: 4 }, totalWeeks: 250 }`.

Полная таблица записей (значения — из `meta`; уровни: Н — новичок, С — средний,
П — продвинутый, К — на курсе; оборудование — ключи `meta.equipment`):

| id | режим | нед × дн/нед | уровни | период | оборудование | особые недели / флаги | источник |
|---|---|---|---|---|---|---|---|
| `ss-ta-general-8` | ТА | 8 × 5 | Н, С, П | base | barbell | — | explicit |
| `ss-ta-soviet-8` | ТА | 8 × 6 | С, П, К | base | barbell | — | explicit |
| `ss-ta-bulgarian` | ТА | 8 × 6 | П, К | peak | barbell | болг. daily-max | explicit |
| `ss-ta-complete-12` | ТА | 12 × 5 | С, П, К | mixed | barbell | mock 11 | explicit |
| `ss-ta-gpp-8` | ТА | 8 × 4 | Н, С, П | base | barbell | делод 4 | explicit |
| `ss-ta-technique-6` | ТА | 6 × 4 | Н | base | barbell | — | explicit |
| `ss-ta-strength-8` | ТА | 8 × 4 | С, П | base | barbell | делод 4 | explicit |
| `ss-ta-squat-spec-6` | ТА | 6 × 4 | С, П | build | barbell | — | explicit |
| `ss-ta-masters-8` | ТА | 8 × 4 | Н, С, П | base | barbell | делод 4 | explicit |
| `ss-ta-russian-12` | ТА | 12 × 5 | С, П, К | mixed | barbell | делод 4, 8; тейпер 12 | explicit |
| `ss-ta-comp-12` | ТА | 12 × 5 | С, П | peak | barbell | делод 4, 8; тейпер 12; mock 12 | explicit |
| `ss-ta-peak-4` | ТА | 4 × 5 | С, П, К | peak | barbell | делод 4 | not_stated |
| `ss-ta-base-6` | ТА | 6 × 5 | Н, С, П | base | barbell | делод 6 | not_stated |
| `ss-ta-taper-2` | ТА | 2 × 4 | С, П, К | peak | barbell | тейпер 2 | explicit |
| `ss-sm-start-12` | Стронг | 12 × 3→4 | Н, С | mixed | barbell | тейпер 12; mock 11 | explicit |
| `ss-sm-trio-12` | Стронг | 12 × 3 | Н, С, П | mixed | barbell | делод 3, 6, 9, 12 | explicit |
| `ss-sm-531-4` | Стронг | 4 × 4 | Н, С, П | build | barbell | делод 4; TM 0.9 | explicit |
| `ss-sm-cube-12` | Стронг | 12 × 4 | С, П, К | mixed | barbell, log, yoke, stone | делод 10; тейпер 12; mock 11; спец-снаряды | explicit |
| `ss-sm-base-12` | Стронг | 12 × 4 | Н, С | mixed | barbell, dumbbell | делод 4, 8, 12; спец-снаряды | explicit |
| `ss-sm-beginner-8` | Стронг | 8 × 3 | Н | base | barbell, log, farmers, stone | делод 4; спец-снаряды | explicit |
| `ss-sm-gpp-10` | Стронг | 10 × 4 | Н, С, П | base | barbell, yoke, farmers, tire | делод 4, 8; спец-снаряды | explicit |
| `ss-sm-static-12` | Стронг | 12 × 4 | С, П | mixed | barbell, log, stone | делод 4, 8; тейпер 12; спец-снаряды | explicit |
| `ss-sm-moving-8` | Стронг | 8 × 4 | С, П | build | barbell, yoke, farmers | делод 4; спец-снаряды | explicit |
| `ss-sm-loading-6` | Стронг | 6 × 4 | С, П | build | barbell, stone, sandbag, keg, log | делод 4; спец-снаряды | explicit |
| `ss-sm-peak-8` | Стронг | 8 × 4 | С, П | peak | barbell, log, stone, farmers | делод 4; тейпер 8; mock 7; спец-снаряды | explicit |
| `ss-sm-press-6` | Стронг | 6 × 4 | С, П, К | build | barbell | делод 6; спец-снаряды | not_stated |
| `ss-sm-peak-4` | Стронг | 4 × 4 | С, П, К | peak | barbell | тейпер 4; mock 3; спец-снаряды | not_stated |
| `ss-sm-taper-2` | Стронг | 2 × 4 | С, П, К | peak | barbell, log, yoke, farmers, stone | тейпер 2; спец-снаряды | explicit |
| `ss-hb-base-10` | Гибрид | 10 × 4 | Н, С, П | base | barbell, log, yoke, farmers, stone | делод 4, 8; спец-снаряды | explicit |
| `ss-hb-peak-6` | Гибрид | 6 × 4 | С, П | peak | barbell, log, yoke, farmers, stone | тейпер 6; mock 5; спец-снаряды | explicit |
| `ss-hb-mix-8` | Гибрид | 8 × 4 | Н, С, П | mixed | barbell, dumbbell | спец-снаряды | not_stated |
| `ss-hb-transit-2` | Гибрид | 2 × 3 | Н, С, П, К | base | barbell, dumbbell | делод 1, 2 | not_stated |

## 3. Схема записи `CyclesGuideEntry`

Запись строится из `SS_CYCLES[i].meta` (порядок как в `SS_CYCLES`); массивы копируются,
чтобы запись нельзя было изменить через ссылку на `meta`. Все поля:

| Поле | Тип | Откуда / смысл |
|---|---|---|
| `id`, `title` | `string` | `meta.id`, `meta.title` |
| `mode` | `'weightlifting' \| 'strongman' \| 'hybrid'` | `meta.mode` |
| `modeLabel` | `'ТА' \| 'Стронг' \| 'Гибрид'` | русская метка режима |
| `weeks`, `sessionsPerWeek` | `number` | `meta.weeks`, `meta.sessionsPerWeek` |
| `sessionsPerWeekMax?` | `number` | `meta.sessionsPerWeekMax` (циклы 3→4 дн/нед) |
| `levels`, `levelsRu` | `string[]` | `meta.level` и русские метки (`Новичок`/`Средний`/`Продвинутый`/`На курсе`) |
| `period`, `periodRu` | `string` | `meta.period` (`base`/`build`/`peak`/`mixed`) и метка (`База`/`Напор`/`Пик`/`Смешанный`) |
| `equipment` | `string[]` | `meta.equipment` (ключи: `barbell`, `dumbbell`, `log`, `yoke`, `farmers`, `stone`, `sandbag`, `keg`, `tire`, …) |
| `tags` | `string[]` | `meta.tags ?? []` |
| `needsSpecialty` | `boolean` | `!!meta.needsSpecialty`: true — нужны спец-снаряды; без них фолбэк через коэффициенты с бейджем (см. `ss-types.ts` и `ss-selector`) |
| `bulgarian` | `boolean` | `!!meta.bulgarian`: daily-max протокол (в селекторе — гейт уровня/согласия/ACWR) |
| `tmFactor?` | `number` | `meta.tmFactor` (например 0.9 = 90% training max) |
| `description`, `howItWorks` | `string` | `meta.description`, `meta.howItWorks` |
| `conditions` | `string[]` | `meta.conditions` |
| `phasesCount` | `number` | длина `meta.phases ?? []` |
| `deloadWeeks`, `taperWeeks`, `mockWeeks` | `number[]` | соответствующие массивы `meta` (или `[]`) |
| `sourceLine` | `string` | строка происхождения: `'Источник (из шапки файла цикла): …'` либо `'Источник не указан в карточке цикла — открытый шаблон/методика приложения'` |
| `sourceStatus` | `'explicit' \| 'not_stated'` | есть ли «Источник:» в шапке файла цикла |

## 4. Происхождение: `explicit` vs `not_stated`

Статическая карта `CYCLES_GUIDE_SOURCE_MAP` покрывает все 32 id (проверяется тестом).
Текст после префикса `Источник (из шапки файла цикла): ` — дословный хвост строки «Источник: …»
из шапки соответствующего `src/data/ss-cycles/ss-*.ts`. Авторы/ссылки/PMID/URL не добавлялись:
что есть в шапке — то и перенесено (например `Catalyst-style general 8-week`, `Torokhtiy-гид`,
`Cube Method for Strongman`, `Winwood 2014/Sports Med 2026`, `Scribd`), чего нет — не выдумано.

**`not_stated` — 6 циклов (в шапке файла нет строки «Источник:»):**

- `ss-hb-mix-8`
- `ss-hb-transit-2`
- `ss-sm-peak-4`
- `ss-sm-press-6`
- `ss-ta-base-6`
- `ss-ta-peak-4`

Их `sourceLine` одинаков: `Источник не указан в карточке цикла — открытый шаблон/методика приложения`.
В UI у таких записей отдельный маркер `data-ss="cycle-source-not-stated"` с текстом «Источник не указан…».

**`explicit` — 26 циклов:**

- ТА (12): `ss-ta-general-8`, `ss-ta-soviet-8`, `ss-ta-bulgarian`, `ss-ta-complete-12`, `ss-ta-gpp-8`,
  `ss-ta-technique-6`, `ss-ta-strength-8`, `ss-ta-squat-spec-6`, `ss-ta-masters-8`, `ss-ta-russian-12`,
  `ss-ta-comp-12`, `ss-ta-taper-2`.
- Стронг (12): `ss-sm-start-12`, `ss-sm-trio-12`, `ss-sm-531-4`, `ss-sm-cube-12`, `ss-sm-base-12`,
  `ss-sm-beginner-8`, `ss-sm-gpp-10`, `ss-sm-static-12`, `ss-sm-moving-8`, `ss-sm-loading-6`,
  `ss-sm-peak-8`, `ss-sm-taper-2`.
- Гибрид (2): `ss-hb-base-10`, `ss-hb-peak-6`.

Карта статическая (браузер не читает комментарии `.ts` в рантайме). Если шапка цикла в
`src/data/ss-cycles` изменится, `sourceLine`/`sourceStatus` нужно обновить в карте движка;
тест сверяет id/статусы и отсутствие `PMID`/`http`/`doi.org`.

## 5. API движка (контракты)

Модуль чистый: без DOM/storage/RNG, не мутирует `SS_CYCLES`/`meta` (проверяется тестом).

- `CYCLES_GUIDE: CyclesGuideEntry[]` — 32 записи в порядке `SS_CYCLES`.
- `CYCLES_GUIDE_SOURCE_MAP` — карта id → `{ sourceStatus, sourceLine }` (все 32).
- Константы: `CYCLES_GUIDE_MODE_LABEL_RU`, `CYCLES_GUIDE_LEVEL_LABEL_RU`,
  `CYCLES_GUIDE_PERIOD_LABEL_RU`, `CYCLES_GUIDE_EQUIPMENT_LABEL_RU`,
  `CYCLES_GUIDE_NOT_STATED_SOURCE`, `CYCLES_GUIDE_DISCLAIMER`;
  `cyclesGuideEquipmentLabelRu(key)` — русская метка оборудования (фолбэк — сам ключ).
- `getCyclesGuide(id)` → `CyclesGuideEntry | undefined`.
- `listCyclesGuideIds()` → `string[]` (32 id в порядке `SS_CYCLES`).
- `filterCyclesGuide(input)` — детерминированная фильтрация, порядок `CYCLES_GUIDE`, без мутаций;
  `filterCyclesGuide()` / `{}` → все 32:
  - `mode?: 'weightlifting' | 'strongman' | 'hybrid'` — точное совпадение;
  - `level?: string` — вхождение в `entry.levels`;
  - `period?: string` — точное совпадение `entry.period`;
  - `maxWeeks?: number` — `entry.weeks <= maxWeeks` (нечисло/`NaN` игнорируется);
  - `equipment?: string | string[]` — **доступное ⊇ требуемого**: цикл проходит, если все его
    `equipment` входят в переданный набор (case-insensitive). Пустой набор = фильтр не применяется.
    Пример: `['barbell']` → 19 циклов, `['barbell', 'dumbbell']` → 22;
  - `query?: string` — case-insensitive, `ё→е`, trim; слова через пробел — **AND** (каждое слово
    должно встретиться хотя бы в одном из полей: `title`, `description`, `howItWorks`, `conditions`,
    `tags`, `sourceLine`, `id`). Например, `'стронг куб'` → только `ss-sm-cube-12`.
- `compareCyclesGuide(aId, bId)` → `CyclesGuideComparison | null` (неизвестный id → `null`);
  только факты `meta`, без рекомендаций:
  - `a`, `b` — записи гида;
  - `weeks: { a, b, delta }` (`delta = b − a`);
  - `sessionsPerWeek: { a, b, delta }`;
  - `levels: { a, b, same, onlyA, onlyB }` (сравнение как множеств);
  - `period: { a, b, same }`;
  - `equipment: { a, b, same, onlyA, onlyB }` (как множеств);
  - `deloadWeeks: { a, b, same }`, `taperWeeks: { a, b, same }` (как наборы недель);
  - `phasesCount: { a, b, delta }`.
  Массивы в результате — копии; мутация результата не меняет `CYCLES_GUIDE`.
- `cyclesGuideSummary()` → `{ total, byMode: { weightlifting, strongman, hybrid }, totalWeeks }`
  (считается из `CYCLES_GUIDE`; сейчас 32 / 14-14-4 / 250).
- `formatCyclesGuideText(entry)` → многострочный текст для копирования/печати: заголовок, id, режим,
  период, недели/дни, уровни, оборудование, особенности, фазы/делоды/тейпер/mock, описание,
  как работает, условия, теги, `sourceLine` и оговорка `CYCLES_GUIDE_DISCLAIMER`:
  «Источник — из шапки файла цикла; если не указан — методика приложения/открытый шаблон;
  не индивидуальная программа и не гарантия результата; выбор — через ранжирование в конструкторе.»

## 6. UI `StrengthCyclesGuideCard`

`export const StrengthCyclesGuideCard: React.FC<{ defaultOpen?: boolean }>` (`defaultOpen = true`).

- Корень `data-ss="cycles-guide"`; `SectionCard` с иконкой `🗂️`, заголовком «Гид по 32 циклам»,
  подзаголовком «сравнение · происхождение · выбор по режиму/уровню/неделям/оборудованию»,
  `collapsible`, `defaultOpen`, summary «32 циклов · ТА 14 · стронг 14 · гибрид 4».
- Поиск: `input[type=search] data-ss="cycles-guide-search"`, `aria-label="Поиск по циклам"`,
  `minHeight: 44`, `fontSize: 16`; фильтр — kit-чипы (обычные `<button type="button">` со стилями
  `CHIP`/`CHIP_ACTIVE`): режим (`data-ss="cycles-guide-mode"`, `data-mode="all|weightlifting|strongman|hybrid"`,
  `aria-pressed`), уровень (`data-ss="cycles-guide-level"`, `data-level="all|beginner|intermediate|advanced|enhanced"`),
  период (`data-ss="cycles-guide-period"`, `data-period`), максимум недель (`data-ss="cycles-guide-weeks"`,
  `data-max-weeks="all|6|8|12"`) и доступное оборудование (`data-ss="cycles-guide-equip"`, `data-equipment`, мультивыбор).
- Статус `data-ss="cycles-guide-status"` (`role="status"`, `aria-live="polite"`):
  «Показано N из 32 циклов». При одном выбранном для сравнения — `data-ss="cycles-guide-picked"`
  (`role="status"`): «Выбран 1 из 2 циклов для сравнения — выберите второй.».
  Пустая выдача — `data-ss="cycles-guide-empty"` (`role="status"`):
  «Ничего не найдено — измените фильтр или запрос.»
- Строка цикла: `data-cycle-id="<id>"`, `data-cycle-mode="<mode>"`; заголовок, бейдж режима,
  `нед · дни/нед · период · уровень`, оборудование, бейджи «нужны спец-снаряды» / «болгарский daily-max» /
  «TM 90%» / «N фаз», описание, строка источника (`data-ss="cycle-source"`, `data-source-status`),
  для `not_stated` — `data-ss="cycle-source-not-stated"`.
- Кнопки на запись: «Подробнее»/«Свернуть» (`data-ss="cycle-toggle"`, `aria-expanded`, `type=button`,
  ≥44px; раскрывает `data-ss="cycle-details"`: как работает, условия, делоды/тейпер/mock/теги) и
  «В сравнение»/«Убрать из сравнения» (`data-ss="cycle-pick"`, `aria-pressed`, ≥44px).
- Сравнение: при 2 выбранных — `data-ss="cycles-compare"`: заголовок A/B, подпись
  `data-ss="cycles-compare-note"` «Сравнение параметров шаблонов, не рекомендация: выбор цикла — по
  уровню/доступности/цели; план строится в конструкторе.», таблица строк
  `data-ss="compare-row"` с `data-metric` = `weeks`, `sessionsPerWeek`, `levels`, `period`,
  `equipment`, `deloadWeeks`, `taperWeeks`, `phasesCount`, `source` (ячейки `compare-a`/`compare-b`/
  `compare-delta`), полные строки источника A/B (`data-ss="cycles-compare-source"`) и кнопка
  «Очистить» (`data-ss="cycles-compare-clear"`, ≥44px). Третий выбор заменяет первый (B vs C).
- Внизу — оговорка `data-ss="cycles-guide-disclaimer"` (`CYCLES_GUIDE_DISCLAIMER`).
- APK-контракт: все интерактивные элементы — `button`/`input` с inline `minHeight >= 44`;
  у всех кнопок `type="button"`; нет нативных селектов, чекбоксов, `window.confirm/open/print`,
  `a.download`, `navigator.clipboard`. Используются токены/компоненты `StrengthUI`
  (`SectionCard`, `Badge`, `BTN_SMALL`, `CHIP`/`CHIP_ACTIVE`, `INPUT`, `ACCENT*`, `TEXT_3`).

## 7. Честные границы

- Гид — справочник **шаблонов**, а не индивидуальная программа и не гарантия результата; выбор
  цикла и сборка плана остаются за конструктором/ранжированием (`strength-sport-ss-selector.engine.ts`).
- Сравнение показывает только фактические различия `meta` (числа/множества/булевы) и не содержит
  оценок «лучше/хуже».
- Происхождение берётся только из шапок файлов `src/data/ss-cycles/ss-*.ts`; если строки
  «Источник:» нет — так и написано («источник не указан»), авторы/ссылки/PMID/URL не придумываются.
  Новых медицинских чисел/рекомендаций в этой волне нет.
- Карта происхождения статическая; при изменении шапок циклов её нужно синхронизировать вручную
  (тест проверяет покрытие id, статусы и отсутствие ссылок).

## 8. Проверки (фактические результаты прогона)

| Проверка | Результат |
|---|---|
| `npx vitest run src/engines/strength-sport/__tests__/ta-cycles-guide-2026-12.test.ts --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1` | 1 файл, **17 тестов passed** |
| `npx vitest run src/ui/screens/strength-sport/__tests__/ta-cycles-guide-ui-2026-12.test.tsx --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1` | 1 файл, **10 тестов passed** |
| `npx vitest run` регресс: `ta-plan-library-ui-2026-12`, `ta-wizard-draft-nav-2026-12`, `ta-glossary-card-ui-2026-12`, `ss-apk-controls.test.ts`, `ss-wiring.test.ts` | 5 файлов, **62 теста passed** |
| `node scripts/check-apk-markers.mjs` | `OK: all APK design markers in place.` |
| `npx prettier --check` по 4 новым код-файлам | `All matched files use Prettier code style!` |
| scoped `tsc --ignoreConfig --noEmit --strict` по движку + `StrengthCyclesGuideCard.tsx` (+ `src/vite-env.d.ts`) | exit 0 |
| полный `tsc --noEmit` | не запускался (ограничение RAM по заданию) |

Тесты движка покрывают: покрытие/порядок/уникальность 32 id, совпадение с `meta` и копирование
массивов, флаги (болгарский/TM/спец-снаряды/3→4 дн), карту 26 explicit / 6 not_stated и отсутствие
PMID/http/doi.org, фильтры (режим/уровень/период/maxWeeks/equipment⊇/поиск с ё→е и AND),
иммутабельность, `compareCyclesGuide` (числа/множества/`null`/копии), `cyclesGuideSummary` (32/14-14-4/250)
и `formatCyclesGuideText` с оговоркой. UI-тесты покрывают: 32 записи и порядок, сворачиваемость и
summary, поиск («болгар», «cube», «объём»/«объем», «zzzz» → пустое состояние), фильтры режима/уровня,
6 маркеров «источник не указан» vs explicit, раскрытие деталей, сравнение 2 циклов (таблица 9 строк,
ячейки, источник, очистка, замена третьим выбором), APK-контракт (≥44px, `type=button`, без hostile API).
