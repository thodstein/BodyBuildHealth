# Cue/Drill Pack стронга — ошибка → причина → cue → дрилл (Волны 7–8, 2026-12)

> **Цель:** наполнить стронг-слой богаче BB-Auto отдельным cue-паком по всем **18 тегам ошибок**
> (`SM_ERROR_TAG_RU`) с причиной, главным cue, 2–4 дриллами/протоколами и ссылками на реальные записи
> `SM_CORRECTIVES`, а также **16 фазовыми гайдами** (ровно по одному на каждую фазу `SM_BIOMECH`) и
> отдельным **conditioning-блоком** (3 цели `allSMCondSessions`).
>
> **Честная рамка:** новых чисел, процентов, PMID и внешних ссылок не добавлено. Все дозы/проценты/темпы
> берутся из `protocol` соответствующих коррекций `SM_CORRECTIVES` и полей сессий `SESSIONS`
> (`strength-sport-sm-conditioning.engine.ts`), cue — из `cues`/`SM_BIOMECH.loadCues`, причины — из
> `causes` коррекций + `SM_BIOMECH.biomechanicalReason`. Это образовательный методический ориентир
> приложения, **не медицинская рекомендация** и не диагноз; при боли — остановиться и обратиться к
> специалисту.

## 1. Что добавлено

| Слой | Файл | Назначение |
|---|---|---|
| Движок | `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts` | `SM_CUE_PACK` (18), `SM_CUE_PACK_EVENT_GUIDES` (16 фаз), `SM_CUE_PACK_CONDITIONING` (3 цели), поиск (`searchSmCuePack`, `searchSmCuePackEventGuides`, `searchSmCuePackConditioning`), lookup, текст для печати/копирования; чистые функции/данные, без DOM/storage, источники не мутируются |
| UI | `src/ui/screens/strength-sport/StrengthSmCuePackCard.tsx` | `StrengthSmCuePackCard` в `SectionCard`, поиск/статусы/пустое состояние, блоки тегов, 16 фазовых гайдов и conditioning; копирование текстов (волна 9), RU/EN через `useSsT` |
| Тесты движка | `src/engines/strength-sport/__tests__/ta-sm-cue-pack-2026-12.test.ts` | Покрытие 18 тегов, реальность/фазность `correctiveIds`, протоколы/cue, 16 гайдов (поля из `SM_BIOMECH`/`SM_CORRECTIVES`, P5), conditioning-блок (3 цели, source, поиск), поиск, отсутствие PMID/http/DOI, детерминизм |
| Тесты UI | `src/ui/screens/strength-sport/__tests__/ta-sm-cue-pack-ui-2026-12.test.tsx` | Рендер 18 тегов, 16 гайдов и conditioning с 3 целями; поиск/статусы/пустое/lazyBody; контент записи/гайда/цели; оговорка; 44px; без hostile-API; честное копирование |
| Док | `docs/TA-CONTENT-SM-CUE-PACK-2026-12.md` | Этот документ |

Пак **отдельный** от `CUE_LIBRARY` (`strength-sport-cue-library.engine.ts`, 28 записей, из них 6 strongman):
эти 6 записей не дублируются, у нового пака свои 18 тегов ошибок и привязка к `SM_CORRECTIVES`/`SM_BIOMECH`.

### API движка

- `SM_CUE_PACK: readonly SmCuePackEntry[]` — 18 записей в порядке ключей `SM_ERROR_TAG_RU`.
- `SM_CUE_PACK_EVENT_GUIDES: readonly SmEventCueGuide[]` — **16** фазовых гайдов: `id = phase_<weakPoint>`,
  по одному на каждую фазу `SM_BIOMECH`/`SM_WEAKPOINT_LABELS`; `phase: SMWeakPoint` — поле гайда.
- `SM_EVENT_CUE_GUIDES` — псевдоним `SM_CUE_PACK_EVENT_GUIDES` (тот же массив).
- `SM_CUE_PACK_CONDITIONING: SmConditioningPack` — conditioning-блок: `id: 'conditioning_block'`, `title`,
  `goals` (3 цели `allSMCondSessions()` с `SM_COND_LABELS` и протоколом `${sets}×${work} / ${rest}`),
  `cues`/`mistakes`/`drills` (uniq ≤5/≤5/≤8 из `SM_BIOMECH.conditioning` и 5 `sm_conditioning_*` коррекций),
  `source`.
- `getSmCuePackEntry(tag)` — запись по ключу тега (case-insensitive), `null` для пустого/неизвестного.
- `searchSmCuePack(query, { limit? })` — case-insensitive, `ё→е`, AND по словам; поля
  `tag/label/cause/cue/drills/events/phases`; пустой запрос → `[]`; `limit` ограничивает выдачу.
  Для англ. мн.ч. допускается простое совпадение без хвостовой `s` (`braces → brace`).
- `searchSmCuePackEventGuides(query, { limit? })` — тот же поиск по 16 фазовым гайдам; haystack включает
  `id/phase/event/title/why/cues/mistakes/drills/source`.
- `searchSmCuePackConditioning(query, { limit? })` — отдельный поиск по conditioning-блоку (те же
  нормализация/AND/limit/пустой запрос); возвращает `[]` или `[SM_CUE_PACK_CONDITIONING]` (0/1 результат).
  Гайды ищутся только по 16 гайдам; conditioning-блок — по своим полям (title/goals/cues/mistakes/drills/source).
- `smCuePackAsText(entryOrTag)` — текст записи для копирования/печати с оговоркой
  «методический ориентир; cue/дриллы из коррекций и биомеханики приложения; не медицинская рекомендация»;
  неизвестный тег → `''`.
- `smCuePackEventGuideAsText(guide)`, `smCuePackConditioningAsText(pack)`,
  `smCuePackConditioningGoalAsText(pack, goalId)` — тексты гайда/кондиции/одной цели для копирования
  (добавлены в волне 9; `null`/`undefined`/неизвестная цель → `''`).
- `PHASE_EVENTS: Record<SMWeakPoint, string[]>` — экспорт меток ивентов по фазам (используется гайдами и
  проверяется тестом; метки — существующие русские подписи, новые сущности не вводились).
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
  id: string;                 // phase_<weakPoint>
  phase: SMWeakPoint;         // одна фаза SM_BIOMECH на гайд
  event: string;              // метки PHASE_EVENTS[phase], join(' · ')
  title: string;              // SM_BIOMECH[phase].label
  why: string;                // SM_BIOMECH[phase].biomechanicalReason
  cues: string[];             // [loadCues, ...cues[0] выбранных коррекций] (uniq ≤5)
  mistakes: string[];         // errors выбранных коррекций (по первому на запись + добор, ≤5)
  drills: string[];           // протоколы коррекций + SM_BIOMECH[phase].corrections (≤5)
  source: string;             // sm-biomechanics.engine.ts: phase (…; внешние: refs); sm-corrective.engine.ts: ids
}

interface SmConditioningPack {
  id: 'conditioning_block';
  title: string;
  goals: Array<{
    id: 'alactic' | 'lactic' | 'aerobic';
    label: string;            // SM_COND_LABELS[goal]
    modality: string;
    protocol: string;         // `${sets}×${work} / ${rest}` из allSMCondSessions()
    hrZone: string;
    note: string;
  }>;
  cues: string[];             // SM_BIOMECH.conditioning.loadCues + cues[0] sm_conditioning_* (uniq ≤5)
  mistakes: string[];         // errors sm_conditioning_* (uniq ≤5)
  drills: string[];           // protocol-строки sm_conditioning_* + SM_BIOMECH.conditioning.corrections (uniq ≤8)
  source: string;             // sm-biomechanics.engine.ts: conditioning; sm-corrective.engine.ts: sm_conditioning_*; sm-conditioning.engine.ts (allSMCondSessions)
}
```

## 3. Таблица 18 тегов

| Тег | RU-лейбл | Фазы (`SM_TAG_PHASES`) | Ивенты/группы | Коррекций | Дриллов | Evidence |
|---|---|---|---|---|---|---|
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

Итого: **18 записей**, **61 ссылка** на записи `SM_CORRECTIVES` (**45 уникальных id**), **61 дрилл**;
у каждой записи ≥1 `correctiveId` (фактически 3–4), 3–4 дрилла, непустые `cause`/`cue`/`events`/`phases`/`source`.
Смысл 18 тегов и их `source`-строки в волне 8 не менялись.

### 16 фазовых гайдов (`SM_CUE_PACK_EVENT_GUIDES`, Волна 8)

| Фаза `SM_BIOMECH` | id | Ивент (метки `PHASE_EVENTS`) | Коррекции (`SM_CORRECTIVES`) | cues / mistakes / drills |
|---|---|---|---|---|
| `log_dip` | `phase_log_dip` | Лог (log) · Аксель (axle) | `sm_log_dip_tech`, `sm_log_dip_strength`, `sm_log_dip_stab` | 4 / 5 / 5 |
| `log_drive` | `phase_log_drive` | Лог (log) · Аксель (axle) | `sm_log_drive_tech`, `sm_log_drive_strength`, `sm_log_drive_stab` | 4 / 5 / 5 |
| `log_lockout` | `phase_log_lockout` | Лог (log) · Аксель (axle) · Цирк-гантель (circus_db) | `sm_log_lockout_tech`, `sm_log_lockout_strength`, `sm_log_lockout_stab`, `sm_log_lockout_circus` | 5 / 5 / 5 |
| `log_clean` | `phase_log_clean` | Лог (log) · Аксель (axle) | `sm_log_clean_tech`, `sm_log_clean_strength`, `sm_log_clean_stab` | 4 / 5 / 5 |
| `yoke_pickup` | `phase_yoke_pickup` | Йок (yoke) | `sm_yoke_pickup_tech`, `sm_yoke_pickup_strength`, `sm_yoke_pickup_stab`, `sm_yoke_pickup_techvol` | 5 / 5 / 5 |
| `yoke_walk` | `phase_yoke_walk` | Йок (yoke) · Рама (frame) | `sm_yoke_walk_tech`, `sm_yoke_walk_strength`, `sm_yoke_walk_stab`, `sm_yoke_walk_zercher` | 5 / 5 / 5 |
| `yoke_turn` | `phase_yoke_turn` | Йок (yoke) | `sm_yoke_turn_tech`, `sm_yoke_turn_strength`, `sm_yoke_turn_stab`, `sm_yoke_turn_techmob` | 5 / 5 / 5 |
| `farmers_pickup` | `phase_farmers_pickup` | Фермер (farmers) | `sm_farmers_pickup_tech`, `sm_farmers_pickup_strength`, `sm_farmers_pickup_stab` | 4 / 5 / 5 |
| `farmers_carry` | `phase_farmers_carry` | Фермер (farmers) · Рама (frame) | `sm_farmers_carry_tech`, `sm_farmers_carry_strength`, `sm_farmers_carry_stab`, `sm_farmers_carry_frame` | 5 / 5 / 5 |
| `farmers_grip` | `phase_farmers_grip` | Фермер (farmers) · Хват (grip) | `sm_farmers_grip_tech`, `sm_farmers_grip_strength`, `sm_farmers_grip_stab` | 4 / 5 / 5 |
| `stone_off_floor` | `phase_stone_off_floor` | Камень (stone) | `sm_stone_off_floor_tech`, `sm_stone_off_floor_strength`, `sm_stone_off_floor_stab` | 4 / 5 / 5 |
| `stone_lap` | `phase_stone_lap` | Камень (stone) · Мешок (sandbag) | `sm_stone_lap_tech`, `sm_stone_lap_strength`, `sm_stone_lap_stab`, `sm_stone_lap_husafell` | 5 / 5 / 5 |
| `stone_load` | `phase_stone_load` | Камень (stone) · Мешок (sandbag) | `sm_stone_load_tech`, `sm_stone_load_strength`, `sm_stone_load_stab`, `sm_stone_load_sandbag` | 5 / 5 / 5 |
| `grip_support` | `phase_grip_support` | Хват (grip) · Аксель (axle) | `sm_grip_support_tech`, `sm_grip_support_strength`, `sm_grip_support_stab`, `sm_grip_support_axle` | 5 / 5 / 5 |
| `core_brace` | `phase_core_brace` | Кор (brace) | `sm_core_brace_tech`, `sm_core_brace_strength`, `sm_core_brace_stab` | 4 / 5 / 5 |
| `conditioning` | `phase_conditioning` | Медли (conditioning) · Покрышка (tire) · Сани (sled) | `sm_conditioning_tech`, `sm_conditioning_strength`, `sm_conditioning_stab`, `sm_conditioning_tyre_tech`, `sm_conditioning_tyre_strength` | 5 / 5 / 5 |

Итого по гайдам: **16 гайдов = 16 фаз `SM_BIOMECH`** (каждая ровно 1 раз), **58 ссылок** на
`SM_CORRECTIVES` (58 уникальных id; с тегами всего **63 уникальных id** пака). В каждом гайде 3–5 коррекций:
`technique` + `strength` + `stability` и профильные P5-записи, где они есть: `sm_log_lockout_circus` (circus DB),
`sm_stone_load_sandbag` (мешок), `sm_farmers_carry_frame` (рама), `sm_stone_lap_husafell` (husafell),
`sm_yoke_walk_zercher` (zercher), `sm_grip_support_axle` (аксель), `sm_conditioning_tyre_tech`/
`sm_conditioning_tyre_strength` (покрышка). Плюс объёмные записи фаз `sm_yoke_pickup_techvol`,
`sm_yoke_turn_techmob`. Все id принадлежат своей фазе — движок проверяет это при сборке гайда (`throw`).

Поля гайда: `title = SM_BIOMECH[phase].label`, `why = SM_BIOMECH[phase].biomechanicalReason`,
`event = PHASE_EVENTS[phase].join(' · ')`, `cues[0] = SM_BIOMECH[phase].loadCues`, далее `cues[0]`
выбранных коррекций (uniq ≤5); `mistakes` — `errors` выбранных коррекций (uniq, по первому на запись + добор, ≤5);
`drills` — protocol-строки `${target}: ${sets}×${reps} @${pct}% (${tempo})` + `SM_BIOMECH[phase].corrections`
(uniq ≤5); `source` — `sm-biomechanics.engine.ts: <phase> (loadCues, biomechanicalReason, corrections; внешние: refs);
sm-corrective.engine.ts: <ids>`.

## 4. Conditioning-блок (`SM_CUE_PACK_CONDITIONING`, Волна 8)

`goals` выводятся 1:1 из `allSMCondSessions()` (`strength-sport-sm-conditioning.engine.ts`) + `SM_COND_LABELS`;
протокол — `${sets}×${work} / ${rest}` «как есть», без новых чисел:

| id | label (`SM_COND_LABELS`) | modality | protocol | hrZone | note |
|---|---|---|---|---|---|
| `alactic` | Алактат (взрыв 10с) | Prowler push 100ft / sled sprint 25м | `8×10с макс / 50с (1:5)` | восстановление <130 | Скорость, не тяжёлый толчок: пустые сани + спринт-техника (EliteFTS prowler) |
| `lactic` | Лактат (medley 60с) | Prowler 10×100ft/60с / tire flip EMOM | `5×60с / 90с` | пик 170+ — терпеть | Medley 30-60с → лактат >14 ммоль/л: учимся держать темп под закислением |
| `aerobic` | Аэробная база (Zone2) | Zone2 30мин (вел/гребля/ходьба в гору) | `1×30мин / —` | 130-150 (<ANT) | База восстановления между event-днями; не мешает силе (Cerberus block) |

- `cues` (5): `SM_BIOMECH.conditioning.loadCues` («Спринт, не тяжёлый толчок — скорость.») + `cues[0]` коррекций
  `sm_conditioning_tech/strength/stab/tyre_tech` (uniq ≤5).
- `mistakes` (5): первые ошибки пяти коррекций фазы `conditioning` (`sm_conditioning_tech/strength/stab/tyre_tech/tyre_strength`).
- `drills` (8): protocol-строки этих же 5 коррекций + `SM_BIOMECH.conditioning.corrections`
  (`Prowler 10×100ft/60с`, `Tire flip EMOM`, `Sled push sprint 25м`), uniq ≤8.
- `source`: `sm-biomechanics.engine.ts: conditioning; sm-corrective.engine.ts: sm_conditioning_*;
  sm-conditioning.engine.ts (allSMCondSessions)`.
- `title`: «Кондиция стронга: медли, покрышка, сани (alactic / lactic / aerobic)» — содержит русские метки
  «покрышка»/«сани», чтобы поиск по ним находил conditioning-блок (в исходных `modality`/`note` есть
  «tire»/«сани», а «покрышка» в коррекциях стоит в косвенных падежах «покрышки/покрышку»).

## 5. Поиск, статусы и UI (Волна 8)

### Поиск

- `searchSmCuePack(query)` — по 18 тегам (без изменений волны 7).
- `searchSmCuePackEventGuides(query)` — по 16 гайдам; haystack: `id, phase, event, title, why, cues, mistakes,
  drills, source` (добавлены `phase` и `why`, поэтому запросы вроде `conditioning`, `покрышка`, `камень lap`,
  `phase_yoke_turn` находят нужные фазы). Нормализация: lowercase, `ё→е`, AND по токенам, простое англ. мн.ч.
  (`braces → brace`), пустой запрос → `[]`, `limit` работает.
- `searchSmCuePackConditioning(query)` — отдельная функция для conditioning-блока (те же правила).
  Проверено: `покрышка`, `сани`, `conditioning`, `алактат`, `alactic`, `zone2` → 1 результат;
  `zzzz`/пусто → `[]`; `покрышка сани` (AND) → 1; `покрышка zzzz` → `[]`; `limit: 0` → `[]`.
- Cond-only запрос (`алактат`): 18 тегов и 16 гайдов не совпадают (`searchSmCuePack`/`searchSmCuePackEventGuides`
  → `[]`), conditioning-блок находится. Запрос `покрышка` дополнительно находит тег `pop_fail`
  (в его `extraEvents` есть «Покрышка (tire)») и гайд `phase_conditioning`; `сани`/`conditioning` дают гайд
  `phase_conditioning` и conditioning-блок без тегов.

### UI `StrengthSmCuePackCard.tsx`

- `SectionCard` (kit) с `collapsible`, `lazyBody`, `defaultOpen` (по умолчанию `true`; в конструкторе — `false`):
  `subtitle="18 тегов ошибок · 16 фазовых гайдов · кондиция"`,
  `summary="${SM_CUE_PACK.length} тегов · ${SM_CUE_PACK_EVENT_GUIDES.length} фазовых гайдов"`.
- Поиск `data-ss="sm-cue-pack-search"`: `type="search"`, `aria-label="Поиск по ошибкам и cue стронга"`,
  kit `INPUT` + `minHeight: 44`, `fontSize: 16`, `width: 100%`.
- Статусы (`role="status"`, `aria-live="polite"`):
  - `data-ss="sm-cue-pack-status"` — «Показано N из 18 записей»;
  - `data-ss="sm-cue-pack-guides-status"` — «Гайдов: X из 16»;
  - `data-ss="sm-cue-pack-cond-status"` — «Кондиция: X из 3 целей».
- Пустое состояние `data-ss="sm-cue-pack-empty"` (`role="status"`) показывается только когда пусты все три
  коллекции: `entries.length === 0 && guides.length === 0 && !condPack`. При guide-only запросе
  (`phase_yoke_turn`) и cond-only (`алактат`) пустого состояния нет.
- Блоки:
  - `data-ss="sm-cue-pack-tags"` — 18 записей `data-sm-cue-tag={tag}` (без изменений: причина/cue/дриллы/
    correctiveIds/события/фазы/источник/уровень);
  - `data-ss="sm-cue-pack-event-guides"` — 16 записей `data-sm-event-guide-id={guide.id}` +
    `data-sm-event-guide-phase={guide.phase}`: title, event badge, «Биомеханика: why», cues, mistakes, drills, source;
  - `data-ss="sm-cue-pack-conditioning"` — показывается при пустом поиске и скрывается, если запрос не совпал
    с conditioning-блоком; заголовок `title`, `data-ss="sm-cue-pack-cond-goals"`, цели
    `data-sm-cue-cond={goal.id}` (`alactic`/`lactic`/`aerobic`) с label, модальностью, протоколом+зоной пульса,
    заметкой; cues/mistakes/drills/source;
  - `data-ss="sm-cue-pack-disclaimer"` — `SM_CUE_PACK_DISCLAIMER` («не медицинская рекомендация»).
- Волна 9: кнопки копирования `data-ss="sm-cue-pack-copy"` (теги/гайды/цели), `data-ss="sm-cue-pack-copy-conditioning"`
  (кондиция целиком), статус `data-ss="sm-cue-pack-copy-status"` с `data-copy-ok`; при скрытой кондиции
  копирование кондиции честно отвечает «Кондиция недоступна по текущему запросу поиска». Копирование идёт через
  `copyText` (`clipboard.ts`), а не напрямую `navigator.clipboard`. UI-строки локализованы RU/EN через `useSsT`.
- APK-контракт: только kit/обычные элементы (`SectionCard`/`Badge`/`INPUT`/`BTN_SMALL`), без `<select>`,
  `type="checkbox"`, `window.confirm/open/print`, `a.download`, `navigator.clipboard`; все кнопки/инпут ≥44px,
  поле поиска `fontSize: 16`. `lazyBody`: при `defaultOpen={false}` тело (поиск/блоки) не монтируется в DOM до
  первого клика по шапке.

## 6. Источники (path:line)

### `SM_CORRECTIVES` и словарь тегов

- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:93-1475` — `SM_CORRECTIVES` (96 записей:
  `id/phase/kind/target/errors/causes/level/protocol/cues/progression/regression/source`; протоколы:
  `sets/reps/pct/rir/tempo/restSeconds/distanceM`).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1478` — `SM_CORRECTIVE_PHASES` (16 фаз).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1481` — `correctivesForPhase`.
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1742-1760` — тип `SMErrorTag` (18 ключей).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1762-1781` — `SM_ERROR_TAG_RU` (18 RU-тегов).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1784-1803` — `SM_TAG_PHASES` (тег → фазы).
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1806` — `smCorrectivesByError`.
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:1573` — `correctivesForSMWeakPoint` (ранжир/доза
  не менялись; пак использует только библиотечные `protocol`).

### `SM_BIOMECH` (16 фаз)

- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:18-49` — типы `SMWeakPoint` / `SMBiomechInfo`.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:51-276` — `SM_BIOMECH` (16 фаз):
  `loadCues`, `biomechanicalReason`, `corrections`, `weakMuscles`, `references`, `intensityPct`.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:297-303` — `SM_WEAKPOINT_LABELS` / `SM_WEAKPOINT_CORRECTION`.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:305-348` — `SM_WEAKPOINT_BY_EVENT` /
  `getSMWeakPointsForEvent` (сверка групп ивентов).

Строки фаз `SM_BIOMECH` (`path:line` — начало объекта): `log_dip:52`, `log_drive:66`, `log_lockout:80`,
`log_clean:94`, `yoke_pickup:108`, `yoke_walk:122`, `yoke_turn:136`, `farmers_pickup:150`,
`farmers_carry:164`, `farmers_grip:178`, `stone_off_floor:192`, `stone_lap:206`, `stone_load:220`,
`grip_support:234`, `core_brace:248`, `conditioning:262`.

### `SM_COND_LABELS` / `SESSIONS` (conditioning)

- `src/engines/strength-sport/strength-sport-sm-conditioning.engine.ts:14-20` — `SMCondGoal`, `SM_COND_LABELS`.
- `src/engines/strength-sport/strength-sport-sm-conditioning.engine.ts:22-60` — `SMCondSession`, `SESSIONS`
  (alactic/lactic/aerobic: `modality/sets/work/rest/hrZone/note`).
- `src/engines/strength-sport/strength-sport-sm-conditioning.engine.ts:84-86` — `allSMCondSessions()`.

### `SM_CUE_PACK` (движок пака)

- `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts:84-102` — `PHASE_EVENTS` (метки ивентов по фазам).
- `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts:256-258` — `SM_CUE_PACK` (18).
- `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts:384-388` — `SM_CUE_PACK_EVENT_GUIDES` (16) /
  `SM_EVENT_CUE_GUIDES`.
- `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts:445` — `SM_CUE_PACK_CONDITIONING`.
- `src/engines/strength-sport/strength-sport-sm-cue-pack.engine.ts:508` — `searchSmCuePack`; `:532` —
  `searchSmCuePackConditioning`; `:542` — `searchSmCuePackEventGuides`; `:552` — `smCuePackAsText`; далее
  текстовые помощники гайда/кондиции.

### `SM_WEAK_CAUSE_LABELS`

- `src/engines/strength-sport/strength-sport-sm-weak-cause.engine.ts:22-29` — русские подписи причин
  (`technique` → «Техника», `mobility` → «Мобильность», `strength` → «Не хватает силы», `volume` → «Мало объёма»,
  `fatigue` → «Усталость», `grip` → «Хват»), используются в `cause` первой выбранной коррекции тега.

### Использованные записи `SM_CORRECTIVES`

- Теги: 45 уникальных id (61 ссылка) — перечислены в таблице раздела 3 и в тесте пака;
  `sm_correctives` для 18 тегов не менялись по смыслу с волны 7.
- Гайды: 58 уникальных id (по 3–5 на фазу, 16 фаз) — полный список в таблице 16 фазовых гайдов; к тегам
  добавлены профильные P5 (`sm_log_lockout_circus`, `sm_stone_load_sandbag`, `sm_farmers_carry_frame`,
  `sm_stone_lap_husafell`, `sm_yoke_walk_zercher`, `sm_grip_support_axle`, `sm_conditioning_tyre_tech`,
  `sm_conditioning_tyre_strength`), объёмные (`sm_yoke_pickup_techvol`, `sm_yoke_turn_techmob`) и базовые
  tech/strength/stab всех 16 фаз.
- Всего по паку (теги + гайды): **63 уникальных id** из 96 записей `SM_CORRECTIVES`; все `correctiveIds`/
  id в `source` существуют и принадлежат указанной фазе (проверяется тестом движка).

Внешние методики в `source` пака — ровно те, что уже указаны в `source` выбранных коррекций и
`references` фаз `SM_BIOMECH` (без PMID/URL): Heezza/JMStrength (лог, drive/lockout/clean, log volume),
McGill (brace/QL/yoke), EliteFTS (yoke turn / farmers grip / speed-strength split / prowler), Conjugate
(sled/box squat), Hindle (turn, stone 2021, lap 1.3с, load volume), Harris 2018 / JTS (high-hips, stone, lap),
Cerberus/Forge (stone extension, platform height, sandbag → stone, tyre accessories), FitnessVolt / Keogh 2014
(farmers pickup), IUSCA 2026 (ZC vs FC, carry), Heazlewood 2025 (biceps prevention, asymmetry), SBS grip /
AthleteProfile / IronMind / GripStrength CoC / WSM circus DB coaching / NSCA (trap-bar, carries volume) /
Zercher 2026 (yoke prep) / SKILL (heavy yoke/farmers/stone) / PoinT GO ankle / Rehab-практика (fatigue-first) /
Zhang dip 0.20с. Conditioning-блок использует `AthleteProfile lactate >14` / `EliteFTS prowler` / `Cerberus block` /
`Jamieson` из уже существующих `SM_BIOMECH.conditioning`/`SESSIONS`/коррекций.

### Прочитанные для сверки (не импортируются)

- `src/engines/strength-sport/strength-sport-cue-library.engine.ts` — 6 strongman-записей `CUE_LIBRARY`
  (пак отдельный, записи не дублируются).
- `src/engines/strength-sport/strength-sport-sm-carry-locomotion.engine.ts:99-108` — разворот 180° —
  сверка формулировок тегов `turn_wide`/`turn_drop`.
- `src/engines/strength-sport/strength-sport-sm-stone-fatigue.engine.ts:28-41` — lap-маркер — сверка `lap_skip`/`lap_slow`.
- `src/engines/strength-sport/strength-sport-sm-phase-timing.engine.ts:28` — нормы фаз камня — сверка формулировок.
- `src/engines/strength-sport/strength-sport-sm-log-window.engine.ts:23-38` — окно дипа — сверка тегов дипа.
- `src/engines/strength-sport/strength-sport-sm-tyre.engine.ts:29-39` — 2-я тяга покрышки — связь `pop_fail` с покрышкой.
- `src/engines/strength-sport/strength-sport-sm-safety.engine.ts:27-47` — `heazlewoodCheck` — контекст профилактики бицепса.
- `src/engines/strength-sport/strength-sport-sm-weak-cause.engine.ts:83-168` — диагностика причин (не менялась).

## 7. Честные границы и ограничения

- **Новых чисел/процентов/PMID/URL нет.** Дриллы тегов выводятся из `protocol` выбранных `SM_CORRECTIVES`
  (`sets×reps @pct% (tempo)`) и `cues[0]`; тест сверяет `target` + `protocol` для каждого `correctiveId`.
  Гайды используют `SM_BIOMECH[phase].loadCues/biomechanicalReason/corrections/references` + `protocol` строки
  выбранных коррекций; `mistakes` — только `errors` выбранных коррекций; `title`/`event` — существующие
  `SM_BIOMECH.label`/`PHASE_EVENTS` (без выдуманных сущностей). Conditioning-блок берёт цели и протоколы
  дословно из `allSMCondSessions()`/`SM_COND_LABELS`, cue/ошибки/дриллы — из `SM_BIOMECH.conditioning` и
  5 коррекций фазы `conditioning`; `source` — без PMID/URL.
- **Evidence:** 16 тегов — `expert` (экспертное/методическое правило приложения), 2 тега — `heuristic`
  (эвристика/фазовое сопоставление): `turn_drop` (в коррекциях `yoke_turn` нет отдельной записи «дроп»,
  тег приходит из замера `turnDrop`/`carryTurnS`) и `pop_fail` (в `stone_load` нет отдельной записи «pop»,
  тег также связан с замером 2-й тяги покрышки `tyreSecondPullS` в `smErrorTagsForMetrics`). Это помечено в
  `evidence` и в UI («Уровень: …»). У фазовых гайдов отдельного поля evidence нет — это фазовые методические
  сводки из `SM_BIOMECH`/`SM_CORRECTIVES`.
- **Не медицинская рекомендация.** Пак — образовательный методический ориентир; при боли/травме нужно
  остановиться и обратиться к специалисту (оговорка в карточке, в `smCuePackAsText` и текстовых помощниках).
  Пак не ставит диагноз, не заменяет тренера/врача и не анализирует видео/позу.
- **Покрытие фаз:** все 18 тегов `SM_ERROR_TAG_RU` покрыты, их фазы — 15 из 16 `SM_BIOMECH`; фаза
  `conditioning` не входит в `SM_TAG_PHASES` и покрыта отдельно: фазовым гайдом `phase_conditioning` и
  conditioning-блоком `SM_CUE_PACK_CONDITIONING` (3 цели). Итого 16/16 фаз `SM_BIOMECH` покрыты гайдами.
- **Группы ивентов** — человекочитаемые метки `PHASE_EVENTS` (Лог/Аксель/Цирк-гантель/Йок/Рама/Фермер/Хват/
  Камень/Мешок/Кор/Медли/Покрышка/Сани), сверены с `SM_WEAKPOINT_BY_EVENT` и текстами коррекций; это не
  полный список event-id движка, новых сущностей не добавлялось.
- **Поиск:** простая нормализация (lowercase, `ё→е`), AND по словам, без морфологического стемминга;
  для англ. мн.ч. добавлена совместимость хвостовой `s` (`braces → brace`). Поэтому «покрышка» ищется по
  точной форме (в `title` conditioning-блока и метке `Покрышка (tire)`), а «покрышки/покрышку» в
  коррекциях/целях сами по себе русским стеммингом не сводятся — это ограничение простого поиска.
- **Копирование/печать:** текстовые помощники (`smCuePackAsText`, `smCuePackEventGuideAsText`,
  `smCuePackConditioningAsText`, `smCuePackConditioningGoalAsText`) + UI-кнопки волны 9 через `copyText`
  (`clipboard.ts`); прямой `navigator.clipboard` в карточке не используется, hostile-API (`window.open/confirm/print`,
  `a.download`, `<select>`, checkbox) отсутствуют. При отказе буфера показывается честный статус
  «Не удалось скопировать — буфер недоступен», при скрытой кондиции — «Кондиция недоступна по текущему запросу поиска».
  UI использует kit `SectionCard`/`Badge`/`INPUT`/`BTN_SMALL`, `lazyBody` и `useSsT` (RU/EN).

## 8. Тесты и проверки

- `src/engines/strength-sport/__tests__/ta-sm-cue-pack-2026-12.test.ts` (12 тестов):
  - все 18 ключей `SM_ERROR_TAG_RU` покрыты ровно 1 раз, `SM_CUE_PACK.length === 18` (смысл тегов/их полей не
    менялся);
  - для каждой записи: `label/cause/cue/events/phases` непустые, `phases === SM_TAG_PHASES[tag]`,
    2–4 дрилла, 1–4 `correctiveIds`, все id существуют в `SM_CORRECTIVES`, фаза коррекции входит в фазы тега,
    дрилл содержит `target` + `protocol` выбранной коррекции, `cue` дословно из `cues`/`loadCues`,
    `source` содержит файлы и id, `evidence` ∈ `expert|heuristic` (есть оба);
  - `SM_CUE_PACK_EVENT_GUIDES.length === 16`, `SM_EVENT_CUE_GUIDES === SM_CUE_PACK_EVENT_GUIDES`, id
    `phase_<phase>` уникальны, покрытие всех ключей `SM_BIOMECH` и `SM_WEAKPOINT_LABELS` (каждый 1 раз);
    `phase`/`event`/`title`/`why` совпадают с `SM_BIOMECH`/`PHASE_EVENTS`; `cues[0] === loadCues`;
    `cues/mistakes/drills` выводятся из источников; id в `source` (3–6) существуют и принадлежат фазе;
    профильные P5-коррекции присутствуют в своих фазах (circus/sandbag/frame/husafell/zercher/axle/tyre);
  - `SM_CUE_PACK_CONDITIONING`: `goals` = 3 (`alactic/lactic/aerobic`) 1:1 с `allSMCondSessions()` и
    `SM_COND_LABELS`, `protocol` = `${sets}×${work} / ${rest}` (содержит sets/work); `cues` (5) = `loadCues` +
    `cues[0]` коррекций, без посимвольного сплита; `mistakes` (5) ⊆ errors коррекций; `drills` (8) = protocol-строки
    5 коррекций + `SM_BIOMECH.conditioning.corrections`; `source` содержит три файла/`sm_conditioning_*`;
  - поиск: `searchSmCuePack` (`йок/stone/braces/съем`, регистр, AND, пустой, `limit`),
    `searchSmCuePackEventGuides` (`йок` → `phase_yoke_pickup/walk/turn`, `камень lap` → `phase_stone_lap`,
    `conditioning`/`покрышка` → `phase_conditioning`, `алактат` → `[]`), `searchSmCuePackConditioning`
    (`покрышка/сани/conditioning/алактат/alactic/zone2` → 1, `zzzz`/пусто → `[]`, AND/limit/регистр);
  - во всех текстах (включая conditioning и текстовые помощники) нет `PMID`, `http(s)://`, `doi.org`;
  - `getSmCuePackEntry`, `smCuePackAsText`, `smCuePackEventGuideAsText`, `smCuePackConditioningAsText`,
    `smCuePackConditioningGoalAsText` (поля, оговорка/дисклеймер, неизвестный/`null` → `''`, детерминизм);
  - детерминизм и отсутствие мутации `SM_CORRECTIVES`/`SM_BIOMECH`/`SM_CUE_PACK`/гайдов/conditioning.
- `src/ui/screens/strength-sport/__tests__/ta-sm-cue-pack-ui-2026-12.test.tsx` (11 тестов):
  - рендер без пропсов: root `data-ss="sm-cue-pack"`, блоки `sm-cue-pack-tags`/`sm-cue-pack-event-guides`/
    `sm-cue-pack-conditioning`, 18 `[data-sm-cue-tag]`, 16 `[data-sm-event-guide-id]` с
    `data-sm-event-guide-phase` и `phase_<phase>`, 3 `[data-sm-cue-cond]` (`alactic/lactic/aerobic`) с
    label/modality/protocol из `allSMCondSessions`/hrZone/note, `sm-cue-pack-cond-status`, заголовок/подзаголовок/
    summary, сворачивание;
  - запись показывает причину/cue/дриллы/correctiveIds/события/фазы/источник/уровень; гайд —
    title/event/why/cues/mistakes/drills/source; оговорка содержит «не медицинская рекомендация» и совпадает с
    `SM_CUE_PACK_DISCLAIMER`;
  - поиск: guide-only `phase_yoke_turn` (0 тегов, 1 гайд с `phase="yoke_turn"`, conditioning скрыт, пустого нет);
    `йок`/`камень`/`log` фильтруют и теги, и гайды (проверяются конкретные `phase_*` id), conditioning скрыт;
    статусы «Показано N из 18 записей» / «Гайдов: X из 16» / «Кондиция: X из 3 целей»;
    `zzzz` → 0/0/0, `sm-cue-pack-empty` role=status, conditioning скрыт; очистка возвращает все 18/16/3;
    `покрышка`/`сани`/`conditioning` → conditioning-блок + `phase_conditioning` (и тег `pop_fail` для
    `покрышка`); cond-only `алактат` → 0 тегов/0 гайдов, conditioning виден, пустого нет; `alactic` не даёт
    пустого состояния; очистка после cond-only возвращает всё;
  - `defaultOpen={false}` + `lazyBody`: до клика поиск/теги/гайды/conditioning не в DOM, после клика появляются;
  - APK-контракт: нет `<select>`, `type="checkbox"`, `window.confirm/open/print`, `a.download`,
    `navigator.clipboard`; поиск и тап-цели (включая кнопки копирования) ≥44px, `fontSize` поиска ≥16,
    `width: 100%`; статусы (теги/гайды/кондиция) `role=status`/`aria-live=polite`, пустое `role=status`;
  - честное копирование (волна 9): кнопки `sm-cue-pack-copy`/`sm-cue-pack-copy-conditioning` ≥44px,
    resolve → «Скопировано: …», reject → «Не удалось скопировать — буфер недоступен», при скрытой кондиции —
    честный отказ без ложного «Скопировано».
- Прогон (локально, один форк): `npx vitest run` этих двух тестов + смежных
  `ta-cue-library-ui-2026-12`, `ta-glossary-pro-ui-2026-12`, `ta-methodology-guide-ui-2026-12`,
  `ss-apk-controls.test.ts`, `ss-wiring.test.ts`, `ta-wave5-ui-honesty-2026-12`,
  `ss-wave14-planview-demo-copy.test.tsx` — зелёный; `node scripts/check-apk-markers.mjs` — OK;
  `npx prettier --check` по 4 ts/tsx — OK; scoped `tsc`/`tsgo` по engine+tsx — exit 0.
