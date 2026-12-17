# Strongman Event Playbook — справочник стронг-ивентов (2026-12, волна 7)

> Цель: наполнить планировщик ТА/стронга богаче BB-Auto — дать по каждому стронг-ивенту
> краткий разбор (сетап → шаги → cue → ошибки → прогрессия → безопасность → регламентная
> оговорка) на фактах уже существующих движков репозитория, без новых PMID, ссылок,
> медицинских чисел и обещаний результата.

## 1. Что добавлено

| Файл | Роль |
|---|---|
| `src/engines/strength-sport/strength-sport-sm-event-playbook.engine.ts` | Чистый движок: `SM_EVENT_PLAYBOOK` (38 записей), `getSmEventPlaybook`, `listSmEventPlaybookIds`, `searchSmEventPlaybook`, `smEventPlaybookEvidenceTag`, `formatSmEventPlaybook` |
| `src/ui/screens/strength-sport/StrengthSmEventPlaybookCard.tsx` | Карточка «Справочник стронг-ивентов»: `SectionCard` (icon 🪨, collapsible), поиск `input[type=search]`, статус, пустое состояние, раскрытые секции записи, дисклеймер |
| `src/engines/strength-sport/__tests__/ta-sm-event-playbook-2026-12.test.ts` | 10 тестов движка (покрытие, поля, честность, поиск, формат, неизменность копий) |
| `src/ui/screens/strength-sport/__tests__/ta-sm-event-playbook-ui-2026-12.test.tsx` | 7 тестов UI (рендер, поиск, пустое состояние, секции, APK-контракт) |

Карточка смонтирована в волне 7: `StrengthSportConstructor.tsx`, шаг «План», для стронга/гибрида
(`sm-event-book-host`, `defaultOpen={false}`); CI-шаг дополнен тестом.

## 2. Покрытие: 38 ивентов

Объединение `EVENT_META` (38 id, `strength-sport-event-types.ts:19-59`) и `STRONG_IDS`
(32 id, `strength-sport-pool.engine.ts:198-231`) даёт **38 ивентов** (все `STRONG_IDS`
входят в `EVENT_META`; хвост unknown пуст). Порядок `SM_EVENT_PLAYBOOK` = порядок
`Object.keys(EVENT_META)` + потенциальный хвост seed id.

| Класс (`EventMeta.class`) | Кол-во | Ивенты |
|---|---|---|
| `max` | 7 | `log_press`, `axle_press`, `circus_db_press`, `circus_db_clean`, `axle_deadlift`, `deadlift`, `deadlift_max` |
| `reps_60s` | 6 | `viking_press`, `tire_flip`, `car_deadlift_18`, `car_deadlift_side`, `keg_toss`, `sandbag_toss` |
| `medley_distance` | 7 | `yoke_walk`, `farmers_walk_heavy`, `frame_carry`, `truck_pull`, `arm_over_arm`, `sled_drag`, `sled_push` |
| `medley_time` | 1 | `sled_push_sprint` |
| `carry` | 5 | `husafell_carry`, `shield_carry`, `duck_walk`, `zercher_carry`, `sandbag_carry` |
| `hold` | 1 | `conan_wheel` |
| `loading_race` | 11 | `sandbag_load`, `sandbag_over_bar`, `sandbag_to_shoulder_ladder`, `atlas_stone_load`, `atlas_stone_over_bar`, `stone_lift`, `natural_stone_shoulder`, `sandbag_shoulder`, `keg_over_bar`, `keg_load`, `circus_db_medley` |

Уровни: **36 `expert`** (есть отдельные фазы/записи движков или `SS_TECHNIQUE`/`exercise-why`)
и **2 `heuristic`** (`circus_db_clean`, `sandbag_to_shoulder_ladder`) — общий шаблон
по классу, в `source` явно стоит «общий ориентир по классу …, не отдельный источник».

## 3. Поля `SmEventPlaybookEntry`

- `id`, `label`, `eventClass` — из `EVENT_META` (`class`), fallback `'event'`.
- `format` — кратко по классу/`EVENT_META` (max / reps / медли-дистанция / медли-время /
  загрузка / удержание / переноска; `keg_toss`/`sandbag_toss` — высота-бросок,
  `circus_db_medley` — медли-лестница, `sled_push_sprint` — спринт на время), всегда с
  пометкой «формат задаёт контест».
- `implements` — очевидный снаряд из `EVENT_META`/движков (`yoke_walk` → «йок-рама»,
  `farmers_walk_heavy` → «фермерские ручки (два снаряда)» и т.п.), у `duck_walk` — `[]`.
- `setup` (2–4), `steps` (3–5), `cues` (2–4), `mistakes` (2–4), `progression` (строка),
  `safety` (1–3), `rulesLine`, `source`, `evidence: 'expert' | 'heuristic'`.
- `rulesLine`: если у `EVENT_META[id]` есть `defaultDistanceM > 0` / `defaultTimeCapS > 0` —
  «Дефолт приложения (EVENT_META): дистанция N м, лимит N с — не регламент федерации.»;
  далее всегда «Регламент задаёт конкретный контест (вес/дистанция/лимит времени/разворот);
  единого официального свода нет — нет данных.».

`smEventPlaybookEvidenceTag(entry)` возвращает `StrengthSportEvidenceTag`-совместимый тег
(`level: 'expert' | 'heuristic'`), который UI печатает через `evidenceTagText`.

## 4. Источники фактов (репозиторий)

| Файл | Строки | Что взято |
|---|---|---|
| `strength-sport-event-types.ts` | 9–17, 19–59, 84–94 | `EventMeta`, `EVENT_META` (38 id, классы, дефолтные дистанция/лимит, `implements`), `isCarry`/`isLoading` |
| `strength-sport-contest.types.ts` | 6–39, 41–128 | `SMContestFormat`, `CONTEST_FORMAT_RU`, `CONTEST_PRESETS` — форматы/регламент задаёт контест |
| `strength-sport-sm-biomechanics.engine.ts` | 51–276, 305–344 | `SM_BIOMECH` (лог: дип/драйв/локаут/заброс; йок: съём/ходьба/разворот; фермер: съём/переноска/хват; камень: отрыв/lap/загрузка; grip/core/conditioning), `SM_WEAKPOINT_BY_EVENT` (маппинг всех ивентов на фазы) |
| `strength-sport-sm-corrective.engine.ts` | 80–443 | `SM_CORRECTIVES`: лог 82–161, йок 163–221, фермер 223–281, камень 283–341, P5 (покрышка/цирк/мешок/рама/хусафелл/зерчер/аксель) 403–443 |
| `strength-sport-sm-carry-locomotion.engine.ts` | 43–53, 55–91, 99–109 | шаг/темп/модель скорости йока и фермера, разворот 180° |
| `strength-sport-sm-log-diameter.engine.ts` | 16–29, 38–50 | классы диаметра лога и масштаб попыток |
| `strength-sport-sm-log-window.engine.ts` | 22–38 | окно дипа и поправка нагрузки под диаметр |
| `strength-sport-sm-stone-fatigue.engine.ts` | 29–41, 60–82 | lap-маркер и дрейф серии камней |
| `strength-sport-sm-tyre.engine.ts` | 30–39, 51–76 | вторая тяга покрышки, `SM_TYRE_CORRECTIVES` |
| `strength-sport-sm-safety.engine.ts` | 25–47, 66–96 | `heazlewoodCheck` (согнутые руки/бицепс), `axialMomentCheck` (йок/камень), `mixedGripCheck` |
| `strength-sport-sm-format-attempts.engine.ts` | 17–22, 33–81 | формат max/reps/medley/height, шаги высоты 0.5 м |
| `strength-sport-strongman-attempts.engine.ts` | 61–77, 134–137 | `HEIGHT_FORMAT_EVENTS`/`REPS_FORMAT_EVENTS`, `smEventFormatFor`, `buildStoneLadder` |
| `strength-sport-taper.engine.ts` | 20–70, 211–213 | `TAPER_CESSATION_DAYS` (7/6/5/4/3 д по ивентам) |
| `strength-sport-pool.engine.ts` | 198–231, 693–781, 783–869 | `STRONG_IDS`, `SS_EX_META`, `SS_TECHNIQUE` |
| `strength-sport-exercise-why.ts` | 22–260, 316–368 | `WHY` (what/why/mistakes), семейство `strongman`, источники/прогрессия по семейству |
| `strength-sport-exercise-instructions.engine.ts` | 176–235, 301–440 | инвентарь ивентов, `PROFILE_OVERRIDES` (лог/аксель/йок/фермер/камень/покрышка/зерчер/мешок) |
| `strength-sport-cue-library.engine.ts` | 335–409 | 6 strongman-cue (йок-шаг/пикап, фермер-вертикаль, камень-lap/high-hips, лог-заброс) |
| `StrengthUI.tsx` | 142–156, 209–429, 485–515, 626–653 | `INPUT`, `SectionCard`, `Badge`, `ChipToggle` |
| `StrengthGlossaryCard.tsx` / `StrengthTechniqueCard.tsx` | 472–590 / 151–330 | образец карточки: поиск, `role=status`, пустое состояние, дисклеймер, без hostile-API |

Новых внешних источников/PMID/URL в этом проходе нет; имена методик (Winwood, McGill,
Harris, Hindle, Heazlewood и т.д.) используются только как уже существующие пометки в
движках-источниках, без добавления ссылок.

## 5. Честные границы

- Регламент конкретного соревнования (вес, дистанция, лимит времени, разворот, высота)
  задаёт контест; единого официального свода для всех стронг-ивентов нет — в `rulesLine`
  это написано явно, дефолты `EVENT_META` помечены как «дефолт приложения, не регламент
  федерации».
- Новых медицинских чисел/дозировок/PMID/ссылок нет; числа в текстах — только уже
  существующие в репозитории ориентиры (brace 2 с, шаг 40–60 см, lap 2 с, разворот 180°,
  шаги высоты 0.5 м, дефолтные дистанция/лимит `EVENT_META`).
- 2 ивента без отдельного движка (`circus_db_clean`, `sandbag_to_shoulder_ladder`) —
  обоснованный шаблон по классу, `evidence: 'heuristic'`, `source` прямо говорит
  «общий ориентир по классу, не отдельный источник».
- `safety` — инвентарь/страховка/уважение к боли, без медицинских назначений; при боли
  текст отсылает остановиться/к специалисту.
- Карточка смонтирована в шаге «План» Constructor (для стронга/гибрида, свёрнута).

## 6. UI-контракт (`StrengthSmEventPlaybookCard`)

- `export const StrengthSmEventPlaybookCard: React.FC<{ defaultOpen?: boolean }>` (дефолт `true`).
- Корень `<div data-ss="sm-event-book">`; `SectionCard` icon «🪨», title «Справочник стронг-ивентов»,
  subtitle «техника · сетап · ошибки · прогрессия · безопасность», `strong`, `collapsible`,
  summary `38 ивентов · N источников/фаз`.
- Поиск: `data-ss="sm-event-book-search"`, `type="search"`, `aria-label="Поиск по ивентам стронга"`,
  `minHeight: 44`, `fontSize: 16`.
- Статус: `data-ss="sm-event-book-status"` `role="status"` `aria-live="polite"` —
  «Показано N из 38 ивентов».
- Пустое состояние: `data-ss="sm-event-book-empty"` `role="status"` —
  «Ничего не найдено — попробуйте другое название ивента.».
- Записи: `data-sm-event-id="<id>"`, `data-sm-event-kind="<class>"`; секции
  `data-sm-event-section="setup|steps|cues|mistakes|progression|safety|rules"` с подписями
  «Сетап», «Шаги», «Cue», «Типичные ошибки», «Прогрессия», «Безопасность», «Регламент»;
  строка источника `data-sm-event-source` («источник: …» через `evidenceTagText`).
- Дисклеймер `data-ss="sm-event-book-disclaimer"`: «Образовательный методический ориентир,
  не регламент конкретных соревнований и не медицинская рекомендация; регламент
  (вес/дистанция/лимит/разворот) задаёт контест.».
- Hostile-API отсутствуют: нет `<select>`, `type="checkbox"`, `window.confirm/open/print`,
  `a.download`, `navigator.clipboard.writeText`, `URL.createObjectURL`; все тап-таргеты ≥44px.

## 7. Тесты и проверки

- `ta-sm-event-playbook-2026-12.test.ts` (10): 38 ивентов в порядке `EVENT_META`, все
  `STRONG_IDS`, длины/непустота полей, `rulesLine` с дефолтами и оговоркой, отсутствие
  PMID/doi.org/http, expert/heuristic, `evidenceTagText`, поиск «йок»/«фермер»/«камень»,
  AND, ё→е, limit/пустой запрос, формат, неизменность копий (get/search/list).
- `ta-sm-event-playbook-ui-2026-12.test.tsx` (7): рендер без пропсов (38 записей),
  `data-sm-event-kind`, все 7 секций + источник + дисклеймер, `defaultOpen`, поиск «йок»
  (1 запись, статус, другие скрыты), «ЙОК»/«фермер»/«камень», «zzzz» → empty, сброс,
  отсутствие hostile-API в исходнике/разметке, `minHeight ≥44` у `button, input`, `fontSize 16`.
- Прогон (single-fork): свои 2 теста + `ta-exercise-instructions-2026-12`,
  `ta-technique-card-ui-2026-12`, `ta-glossary-card-ui-2026-12`, `ss-apk-controls.test.ts`,
  `ss-wiring.test.ts` — зелёные; `node scripts/check-apk-markers.mjs` — OK;
  `prettier --check` по 4 TS/TSX — clean; scoped `tsc` по engine+tsx — exit 0.
