# Cue/Drill Pack стронга — ошибка → причина → cue → дрилл (Волна 7, 2026-12)

> **Цель:** наполнить стронг-слой богаче BB-Auto отдельным cue-паком по всем **18 тегам ошибок**
> (`SM_ERROR_TAG_RU`) с причиной, главным cue, 2–4 дриллами/протоколами и ссылками на реальные записи
> `SM_CORRECTIVES`, а также **16 фазовыми гайдами** (по одному на каждую фазу `SM_BIOMECH`) и
> conditioning-блоком (3 цели `allSMCondSessions`).
>
> **Честная рамка:** новых чисел, процентов, PMID и внешних ссылок не добавлено. Все дозы/проценты/темпы
> берутся из `protocol` соответствующих коррекций `SM_CORRECTIVES`, cue — из `cues`/`SM_BIOMECH.loadCues`,
> причины — из `causes` коррекций + `SM_BIOMECH.biomechanicalReason`. Это образовательный методический
> ориентир приложения, **не медицинская рекомендация** и не диагноз; при боли — остановиться и обратиться
> к специалисту.

## 1. Что добавлено

| Слой | Файл | Назначение |
|---|---|---|
| Движок | `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts` | `SM_CUE_PACK` (18), `SM_CUE_PACK_EVENT_GUIDES` (16), `SM_CUE_PACK_CONDITIONING`, поиск (`searchSmCuePack`, `searchSmCuePackEventGuides`, `searchSmCuePackConditioning`), lookup, текст для печати; чистые функции/данные, без DOM/storage, источники не мутируются |
| UI | `src/ui/screens/strength-sport/StrengthSmCuePackCard.tsx` | `StrengthSmCuePackCard` в `SectionCard`, поиск/статус/пустое состояние, блоки тегов и фазовых гайдов |
| Тесты движка | `src/engines/strength-sport/__tests__/ta-sm-cue-pack-2026-12.test.ts` | Покрытие 18 тегов, реальность `correctiveIds`, протоколы/cue, гайды, поиск, отсутствие PMID/http/DOI, детерминизм |
| Тесты UI | `src/ui/screens/strength-sport/__tests__/ta-sm-cue-pack-ui-2026-12.test.tsx` | Рендер 18 тегов и ≥4 гайдов, поиск/статус/пустое, контент записи, оговорка, 44px, без hostile-API |
| Док | `docs/TA-CONTENT-SM-CUE-PACK-2026-12.md` | Этот документ |

Пак **отдельный** от `CUE_LIBRARY` (`strength-sport-cue-library.engine.ts`, 28 записей, из них 6 strongman):
эти 6 записей не дублируются, у нового пака свои 18 тегов ошибок и привязка к `SM_CORRECTIVES`/`SM_BIOMECH`.

### API движка

- `SM_CUE_PACK: readonly SmCuePackEntry[]` — 18 записей в порядке ключей `SM_ERROR_TAG_RU`.
- `SM_CUE_PACK_EVENT_GUIDES: readonly SmEventCueGuide[]` — 16 фазовых гайдов (id `phase_<weakPoint>`, по одному на `SM_BIOMECH`).
- `SM_CUE_PACK_CONDITIONING` — conditioning-блок (`goals` = `allSMCondSessions()` alactic/lactic/aerobic, cue/ошибки/дриллы из `SM_BIOMECH.conditioning`/`SM_CORRECTIVES`, source); `searchSmCuePackConditioning(query)` — поиск по блоку.
- `getSmCuePackEntry(tag)` — запись по ключу тега (case-insensitive), `null` для пустого/неизвестного.
- `searchSmCuePack(query, { limit? })` — case-insensitive, `ё→е`, AND по словам; поля
  `tag/label/cause/cue/drills/events/phases`; пустой запрос → `[]`; `limit` ограничивает выдачу.
  Для англ. мн.ч. допускается простое совпадение без хвостовой `s` (`braces → brace`).
- `searchSmCuePackEventGuides(query, { limit? })` — тот же поиск по фазовым гайдам (используется в UI).
- `smCuePackAsText(entryOrTag)` — текст для копирования/печати с оговоркой
  «методический ориентир; cue/дриллы из коррекций и биомеханики приложения; не медицинская рекомендация»;
  неизвестный тег → `''`.
- Константы: `SM_CUE_PACK_CAVEAT`, `SM_CUE_PACK_DISCLAIMER`, `SM_CUE_PACK_EVIDENCE_RU`.

## 2. Схема

```ts
interface SmCuePackEntry {
  id: string;                 // sm_cue_<tag>
  tag: string;                // ключ SM_ERROR_TAG_RU
  label: string;              // SM_ERROR_TAG_RU[tag]
  events: string[];           // группы/ивенты: Лог (log), Йок (yoke), Фермер (farmers), Камень (stone)…
  phases: string[];           // SM_TAG_PHASES[tag] (SMWeakPoint id)
  cause: string;              // causes первой выбранной коррекции + SM_BIOMECH[фаза].biomechanicalReason
  cue: string;                // дословно из cues выбранной коррекции или SM_BIOMECH[фаза].loadCues
  drills: string[];           // 2–4: target + protocol (sets×reps @pct%, tempo) + cues[0]
  correctiveIds: string[];    // реальные id SM_CORRECTIVES (фаза входит в фазы тега)
  source: string;             // sm-corrective.engine.ts: id…; sm-biomechanics.engine.ts: фаза…; методики: source коррекций
  evidence: 'expert' | 'heuristic';
}

interface SmEventCueGuide {
  id: string;
  event: string;
  title: string;
  why: string;                // SM_BIOMECH[фазы].biomechanicalReason
  cues: string[];             // loadCues фаз + cues[0] выбранных коррекций
  mistakes: string[];         // errors выбранных коррекций (по первому на запись + добор)
  drills: string[];           // протоколы коррекций + SM_BIOMECH.corrections
  source: string;
}
```

## 3. Таблица 18 тегов

| Тег | RU-лейбл | Фазы (`SM_TAG_PHASES`) | Ивенты/группы | Коррекций | Дриллов | Evidence |
|---|---|---|---|---:|---:|---|
| `dip_forward` | Подсед вперёд | `log_dip` | Лог (log), Аксель (axle) | 3 | 3 | expert |
| `dip_deep` | Слишком глубокий дип | `log_dip` | Лог (log), Аксель (axle) | 3 | 3 | expert |
| `slow_dip` | Медленный дип | `log_dip` | Лог (log), Аксель (axle) | 3 | 3 | expert |
| `rack_collapse` | Стойка плывёт (лог сползает) | `log_drive`, `log_lockout` | Лог (log), Аксель (axle), Цирк-гантель (circus_db) | 3 | 3 | expert |
| `drive_legs_off` | Жим руками без ног | `log_drive` | Лог (log), Аксель (axle) | 3 | 3 | expert |
| `lockout_forward` | Локаут перед головой | `log_lockout` | Лог (log), Аксель (axle), Цирк-гантель (circus_db) | 3 | 3 | expert |
| `clean_curl` | Тяга бицепсом на забросе | `log_clean` | Лог (log), Аксель (axle) | 3 | 3 | expert |
| `pickup_round` | Кругление на съёме | `yoke_pickup`, `farmers_pickup`, `stone_off_floor` | Йок (yoke), Фермер (farmers), Камень (stone) | 4 | 4 | expert |
| `sway` | Качание корпуса (sway) | `yoke_walk`, `farmers_carry` | Йок (yoke), Рама (frame), Фермер (farmers) | 4 | 4 | expert |
| `turn_wide` | Широкий разворот | `yoke_turn` | Йок (yoke) | 3 | 3 | expert |
| `turn_drop` | Дроп на развороте | `yoke_turn` | Йок (yoke) | 3 | 3 | heuristic |
| `grip_slip` | Хват плывёт | `farmers_grip`, `grip_support` | Фермер (farmers), Хват (grip), Аксель (axle) | 4 | 4 | expert |
| `lap_skip` | Пропуск lap (рывок вверх) | `stone_lap` | Камень (stone), Мешок (sandbag) | 3 | 3 | expert |
| `lap_slow` | Медленный lap >2с | `stone_lap` | Камень (stone), Мешок (sandbag) | 3 | 3 | expert |
| `stone_arms` | Тяга камня руками | `stone_off_floor`, `stone_load` | Камень (stone), Мешок (sandbag) | 4 | 4 | expert |
| `pop_fail` | Камень не долетает (слабый pop) | `stone_load` | Камень (stone), Мешок (sandbag), Покрышка (tire) | 4 | 4 | heuristic |
| `asym_carry` | Асимметрия переноски L/R | `farmers_carry`, `farmers_grip` | Фермер (farmers), Рама (frame), Хват (grip) | 4 | 4 | expert |
| `brace_soft` | Мягкий brace | `core_brace`, `yoke_pickup` | Кор (brace), Йок (yoke) | 4 | 4 | expert |

Итого: **18 записей**, **61 ссылка** на записи `SM_CORRECTIVES` (49 уникальных id), **61 дрилл**;
у каждой записи ≥1 `correctiveId` (фактически 3–4), 3–4 дрилла, непустые `cause`/`cue`/`events`/`phases`/`source`.

### Фазовые гайды ивентов (`SM_CUE_PACK_EVENT_GUIDES`, 6)

| id | Ивент | Тема | Фазы `SM_BIOMECH` | Коррекции | Cues / mistakes / drills |
|---|---|---|---|---|---|
| `yoke_pickup` | Йок (yoke) | Съём: brace 2с + вертикальный съём | `yoke_pickup` | `sm_yoke_pickup_tech`, `sm_yoke_pickup_strength`, `sm_yoke_pickup_stab` | 4 / 5 / 5 |
| `yoke_walk_turn` | Йок (yoke) | Ходьба 20м и разворот 180° | `yoke_walk`, `yoke_turn` | `sm_yoke_walk_tech`, `sm_yoke_walk_stab`, `sm_yoke_turn_tech`, `sm_yoke_turn_techmob` | 5 / 5 / 5 |
| `farmers_pickup` | Фермер (farmers) | Съём без рывка | `farmers_pickup` | `sm_farmers_pickup_tech`, `sm_farmers_pickup_strength`, `sm_farmers_pickup_stab` | 4 / 5 / 5 |
| `farmers_carry_grip` | Фермер (farmers) | Переноска 40м и хват-лимитер | `farmers_carry`, `farmers_grip` | `sm_farmers_carry_tech`, `sm_farmers_carry_stab`, `sm_farmers_grip_tech`, `sm_farmers_grip_stab` | 5 / 5 / 5 |
| `stone_lap_load` | Камень (stone) | Lap 2с и загрузка на платформу | `stone_lap`, `stone_load` | `sm_stone_lap_tech`, `sm_stone_lap_strength`, `sm_stone_load_tech`, `sm_stone_load_strength` | 5 / 5 / 5 |
| `log_clean_dip_drive` | Лог (log) | Clean → dip → drive | `log_clean`, `log_dip`, `log_drive` | `sm_log_clean_tech`, `sm_log_clean_stab`, `sm_log_dip_tech`, `sm_log_dip_strength`, `sm_log_drive_tech` | 5 / 5 / 5 |

Гайды используют **23 ссылки** на `SM_CORRECTIVES` (частично пересекаются с тегами; всего по паку 49
уникальных записей). `source` каждого гайда перечисляет `sm-biomechanics.engine.ts` фазы и внешние
методики из `SM_BIOMECH.references`, а также id коррекций.

## 4. Источники (path:line)

### `SM_CORRECTIVES` и словарь тегов

- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:80-648` — `SM_CORRECTIVES` (96 записей:
  `id/phase/kind/target/errors/causes/level/protocol/cues/progression/regression/source`; протоколы:
  `sets/reps/pct/rir/tempo/restSeconds/distanceM`).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:896-903` — тип `SMErrorTag` (18 ключей).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:904-923` — `SM_ERROR_TAG_RU` (18 RU-тегов).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:925-945` — `SM_TAG_PHASES` (тег → фазы).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:947-953` — `smCorrectivesByError`.
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:650-658` — `SM_CORRECTIVE_PHASES` / `correctivesForPhase`.
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:735-802` — `correctivesForSMWeakPoint` (ранжир/доза не менялись; пак использует только библиотечные `protocol`).
- `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts` — новый пак (18 + 6), привязка к источникам выше.

### `SM_BIOMECH` (фазы, использованные в тегах/гайдах)

- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:18-49` — типы `SMWeakPoint` / `SMBiomechInfo`.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:51-276` — `SM_BIOMECH` (16 фаз):
  `loadCues`, `biomechanicalReason`, `corrections`, `weakMuscles`, `references`, `intensityPct`.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:297-303` — `SM_WEAKPOINT_LABELS` / `SM_WEAKPOINT_CORRECTION`.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:305-344` — `SM_WEAKPOINT_BY_EVENT` (сверка групп ивентов).

Строки фаз `SM_BIOMECH` (`path:line` — начало объекта): `log_dip:52`, `log_drive:66`, `log_lockout:80`,
`log_clean:94`, `yoke_pickup:108`, `yoke_walk:122`, `yoke_turn:136`, `farmers_pickup:150`,
`farmers_carry:164`, `farmers_grip:178`, `stone_off_floor:192`, `stone_lap:206`, `stone_load:220`,
`grip_support:234`, `core_brace:248`, `conditioning:262`.

### `SM_WEAK_CAUSE_LABELS`

- `src/engines/strength-sport/strength-sport-sm-weak-cause.engine.ts:22-29` — русские подписи причин
  (`technique` → «Техника», `mobility` → «Мобильность», `strength` → «Не хватает силы», `volume` → «Мало объёма»,
  `fatigue` → «Усталость», `grip` → «Хват»), используются в `cause` первой выбранной коррекции.

### Использованные записи `SM_CORRECTIVES` (49 уникальных id, `strength-sport-sm-corrective.engine.ts:<line>`)

- `log_dip`: `sm_log_dip_tech:82`, `sm_log_dip_strength:89`, `sm_log_dip_stab:95`, `sm_log_dip_volume:445`
- `log_drive`: `sm_log_drive_tech:103`, `sm_log_drive_strength:109`, `sm_log_drive_stab:115`, `sm_log_drive_volume:455`
- `log_lockout`: `sm_log_lockout_tech:123`, `sm_log_lockout_strength:130`, `sm_log_lockout_stab:136`
- `log_clean`: `sm_log_clean_tech:144`, `sm_log_clean_strength:150`, `sm_log_clean_stab:156`
- `yoke_pickup`: `sm_yoke_pickup_tech:164`, `sm_yoke_pickup_strength:170`, `sm_yoke_pickup_stab:176`, `sm_yoke_pickup_techvol:485`
- `yoke_walk`: `sm_yoke_walk_tech:184`, `sm_yoke_walk_stab:196`
- `yoke_turn`: `sm_yoke_turn_tech:204`, `sm_yoke_turn_strength:210`, `sm_yoke_turn_stab:216`, `sm_yoke_turn_techmob:500`, `sm_yoke_turn_strfat:505`
- `farmers_pickup`: `sm_farmers_pickup_tech:224`, `sm_farmers_pickup_strength:230`, `sm_farmers_pickup_stab:236`
- `farmers_carry`: `sm_farmers_carry_tech:244`, `sm_farmers_carry_stab:256`
- `farmers_grip`: `sm_farmers_grip_tech:264`, `sm_farmers_grip_strength:270`, `sm_farmers_grip_stab:276`
- `stone_off_floor`: `sm_stone_off_floor_tech:284`, `sm_stone_off_floor_strength:290`
- `stone_lap`: `sm_stone_lap_tech:304`, `sm_stone_lap_strength:310`, `sm_stone_lap_stab:316`, `sm_stone_lap_volstr:555`, `sm_stone_lap_mob:560`
- `stone_load`: `sm_stone_load_tech:324`, `sm_stone_load_strength:330`, `sm_stone_load_stab:336`, `sm_stone_load_sandbag:419`
- `grip_support`: `sm_grip_support_tech:344`, `sm_grip_support_axle:439`
- `core_brace`: `sm_core_brace_tech:364`, `sm_core_brace_strength:370`, `sm_core_brace_stab:376`

Внешние методики в `source` пака — ровно те, что уже указаны в `source` выбранных коррекций и
`references` фаз `SM_BIOMECH` (без PMID/URL): Heezza/JMStrength (лог, drive/lockout/clean, log volume),
McGill (brace/QL/yoke), EliteFTS (yoke turn / farmers grip / speed-strength split), Conjugate (sled/box squat),
Hindle (turn, stone 2021, lap 1.3с, load volume), Harris 2018 / JTS (high-hips, stone, lap), Cerberus/Forge
(stone extension, platform height, sandbag → stone), FitnessVolt / Keogh 2014 (farmers pickup), IUSCA 2026
(ZC vs FC, carry), Heazlewood 2025 (biceps prevention, asymmetry), SBS grip / AthleteProfile / IronMind /
GripStrength CoC / WSM circus DB coaching / NSCA (trap-bar, carries volume) / Zercher 2026 (yoke prep) /
SKILL (heavy yoke/farmers/stone) / PoinT GO ankle / Rehab-практика (fatigue-first) / Zhang dip 0.20с.

### Прочитанные для сверки (не импортируются)

- `src/engines/strength-sport/strength-sport-cue-library.engine.ts:335-409` — 6 strongman-записей
  `CUE_LIBRARY` (пак отдельный, записи не дублируются).
- `src/engines/strength-sport/strength-sport-sm-carry-locomotion.engine.ts:99-108` — разворот 180°
  (≤2с топ, ≤3с норма, >3с/дроп — слабое место) — использовано для формулировки тегов `turn_wide`/`turn_drop`.
- `src/engines/strength-sport/strength-sport-sm-stone-fatigue.engine.ts:28-41` — lap-маркер (≤1.2с топ,
  ≤2.0с норма, >2.0с слабый) — сверка тегов `lap_skip`/`lap_slow`.
- `src/engines/strength-sport/strength-sport-sm-phase-timing.engine.ts:28` — нормы фаз камня
  (`pull1 ≤3.0с`, `lap ≤2.0с`, `pull2 ≤3.5/2.8с`, `grip ≤1.5с`) — сверка формулировок.
- `src/engines/strength-sport/strength-sport-sm-log-window.engine.ts:23-38` — окно дипа под диаметр
  и поправка нагрузки (Renals 2018, ориентир) — сверка тегов дипа.
- `src/engines/strength-sport/strength-sport-sm-tyre.engine.ts:29-39` — 2-я тяга покрышки (≤0.6с топ,
  ≤1.0с норма) — связь `pop_fail` с покрышкой в `smErrorTagsForMetrics`.
- `src/engines/strength-sport/strength-sport-sm-safety.engine.ts:27-47` — `heazlewoodCheck` (согнутые руки,
  mixed-grip, ≥90%) — контекст профилактики бицепса (в паке — cue «руки прямые/крюки»).
- `src/engines/strength-sport/strength-sport-sm-weak-cause.engine.ts:83-168` — диагностика причин (не менялась).

## 5. Честные границы и ограничения

- **Новых чисел/процентов/PMID нет.** Дриллы выводятся из `protocol` выбранных `SM_CORRECTIVES`
  (`sets×reps @pct% (tempo)`) и `cues[0]`; тест сверяет, что для каждого `correctiveId` в дриллах есть его
  `target` и протокол. `cue` теста сверяется с `cues` выбранной коррекции или `SM_BIOMECH.loadCues`.
  `cause` — подписи `causes` первой коррекции + `SM_BIOMECH[первой фазы].biomechanicalReason`.
- **Evidence:** 16 тегов — `expert` (экспертное/методическое правило приложения), 2 тега — `heuristic`
  (эвристика/фазовое сопоставление): `turn_drop` (в коррекциях `yoke_turn` нет отдельной записи «дроп»,
  тег приходит из замера `turnDrop`/`carryTurnS`, наполнение — из `yoke_turn` causes/cues/протоколов) и
  `pop_fail` (в `stone_load` нет отдельной записи «pop», тег также связан с замером 2-й тяги покрышки
  `tyreSecondPullS` в `smErrorTagsForMetrics`). Это помечено в `evidence` и в UI («Уровень: …»).
- **Не медицинская рекомендация.** Пак — образовательный методический ориентир; при боли/травме нужно
  остановиться и обратиться к специалисту (оговорка в карточке и в `smCuePackAsText`). Пак не ставит диагноз,
  не заменяет тренера/врача и не анализирует видео/позу.
- **Покрытие фаз:** все 18 тегов `SM_ERROR_TAG_RU` покрыты, их фазы — 15 из 16 `SM_BIOMECH`. Фаза
  `conditioning` не входит ни в один `SM_TAG_PHASES` (её 5 коррекций `sm_conditioning_*`/`sm_conditioning_tyre_*`
  не используются в этом паке) — ограничение исходного словаря тегов; ивент-гайды покрывают 11 фаз
  (`yoke_pickup`, `yoke_walk`, `yoke_turn`, `farmers_pickup`, `farmers_carry`, `farmers_grip`, `stone_lap`,
  `stone_load`, `log_clean`, `log_dip`, `log_drive`).
- **Группы ивентов** — человекочитаемые метки (Лог/Аксель/Йок/Рама/Фермер/Хват/Камень/Мешок/Кор/Покрышка),
  сверены с `SM_WEAKPOINT_BY_EVENT` и текстами коррекций; это не полный список event-id движка.
- **Поиск:** простая нормализация (lowercase, `ё→е`), AND по словам, без морфологического стемминга;
  для англ. мн.ч. добавлена совместимость хвостовой `s` (`braces → brace`).
- **Копирование/печать:** UI-кнопка копирования в этот проход не добавлялась (текст для печати/копирования
  доступен через `smCuePackAsText`); UI использует kit `SectionCard`/`Badge`/`INPUT`, без `<select>`,
  checkbox и hostile-API (`window.open/confirm/print`, `a.download`, `navigator.clipboard`).

## 6. Тесты

- `src/engines/strength-sport/__tests__/ta-sm-cue-pack-2026-12.test.ts` (10 тестов):
  - все 18 ключей `SM_ERROR_TAG_RU` покрыты ровно 1 раз, `SM_CUE_PACK.length === 18`;
  - для каждой записи: `label/cause/cue/events/phases` непустые, `phases === SM_TAG_PHASES[tag]`,
    2–4 дрилла, 1–4 `correctiveIds`, все id существуют в `SM_CORRECTIVES`, фаза коррекции входит в фазы тега,
    дрилл содержит `target` + `protocol` выбранной коррекции, `cue` дословно из `cues`/`loadCues`,
    `source` содержит файлы и id, `evidence` ∈ `expert|heuristic` (есть оба);
  - `SM_CUE_PACK_EVENT_GUIDES.length` === 16 (по одному на `SM_BIOMECH`), уникальные id `phase_<phase>`, `why/cues/mistakes/drills/source` непустые; conditioning-блок (3 цели, protocol/cues/drills/source) и его поиск;
    id в `source` существуют в `SM_CORRECTIVES`;
  - во всех текстах нет `PMID`, `http(s)://`, `doi.org`;
  - `getSmCuePackEntry` (case-insensitive, неизвестный → `null`);
  - `searchSmCuePack`: `йок`/`stone`/`braces`/`съем` (ё→е), регистр, AND (`dip_forward локти`,
    `йок brace`), пустой/пробельный/мусорный → `[]`, `limit`;
  - `searchSmCuePackEventGuides`: находит гайды, AND, пустой, `limit`;
  - `smCuePackAsText`: entry/tag эквивалентны, содержит поля и оговорку, неизвестный → `''`;
  - детерминизм и отсутствие мутации `SM_CORRECTIVES`/`SM_BIOMECH`/`SM_CUE_PACK`/гайдов.
- `src/ui/screens/strength-sport/__tests__/ta-sm-cue-pack-ui-2026-12.test.tsx` (8 тестов):
  - рендер без пропсов: root `data-ss="sm-cue-pack"`, блоки `sm-cue-pack-tags`/`sm-cue-pack-event-guides`/`sm-cue-pack-conditioning`,
    18 `[data-sm-cue-tag]`, 16 `[data-sm-event-guide-id]`, 3 `[data-sm-cue-cond]`, заголовок/подзаголовок, сворачивание и summary;
  - запись показывает `Причина`, `Cue`, `Дриллы`, `[data-sm-cue-correctives]` со всеми id, события/фазы,
    `Источник`/уровень; гайд показывает title/event/why/cues/mistakes/drills/source;
  - поиск `йок`/`камень`/`log` фильтрует записи, обновляет `role=status` «Показано N из 18 записей»,
    `zzzz` → `data-ss="sm-cue-pack-empty"` role=status и 0 записей/гайдов, очистка → возврат 18;
  - оговорка содержит «не медицинская рекомендация» и совпадает с `SM_CUE_PACK_DISCLAIMER`;
  - source-guard: нет `<select>`, `type="checkbox"`, `window.confirm/open/print`, `a.download`,
    `navigator.clipboard`; поиск и тап-цели ≥44px, `fontSize` поиска ≥16, `width: 100%`.
- Прогон (локально): `npx vitest run` двух новых тестов + смежных
  `ta-cue-library-ui-2026-12`, `ta-technique-card-ui-2026-12`, `ta-glossary-card-ui-2026-12`,
  `ss-apk-controls.test.ts`, `ss-wiring.test.ts` — зелёный; `node scripts/check-apk-markers.mjs` — OK;
  `npx prettier --check` по новым файлам — OK; scoped `tsc` по engine+tsx — exit 0.
