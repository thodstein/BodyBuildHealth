# Методика и доказательность ТА/стронга — Method Guide PRO (2026-12, Волна 7)

> Цель: дать ТА/стронгу и гибриду такой же богатый справочник методики/периодизации/доказательности,
> как BB-Auto, но с **честными уровнями доказательности** и разбором типичных ошибок новичка.
>
> Состав: движок `strength-sport-methodology-guide.engine.ts` (10 разделов, **36 пунктов**, реестр **9
> evidence-тегов**), карточка `StrengthMethodologyGuideCard.tsx` (поиск по пунктам и реестру, статус,
> пустое состояние, оговорка) и тесты. Новых PMID/URL и новых медицинских чисел нет — все факты из
> существующих движков/доков репозитория.

## 1. Движок: `src/engines/strength-sport/strength-sport-methodology-guide.engine.ts`

Чистые данные/функции без DOM/storage. Экспорты:

- `MG_SECTIONS` — 10 разделов (`phases`, `intensity`, `volume`, `taper`, `attempts`, `autoregulation`,
  `special`, `strongman`, `evidence`, `beginner`), у каждого `id/title/subtitle`.
- `MG_GUIDE_ITEMS` — **36 пунктов** `{ id, section, title, body, source, level? }`; каждый `source` —
  конкретный файл/док/секция (без URL и PMID); `level` — один из 6 уровней доказательности либо
  `method` («методический ориентир») / `no_data` («нет данных»).
- `MG_LEVEL_RU` — русские подписи уровней: 6 значений из `EVIDENCE_LEVEL_RU` + `method`/`no_data`.
- `MG_EVIDENCE_ROWS` — реестр **9 тегов**; строки строятся программно из `EVIDENCE_*`:
  `id` (VBT20/ACWR/HRV/E1RM/TAPER/WEIGHT_CUT/POSE/BAR_PATH/OPENER), `constName`, `label`,
  `level`, `levelText` (`EVIDENCE_LEVEL_RU`), `text` (`evidenceTagText`), `pmids` (извлекаются из
  `tag.source` по `\b\d{7,8}\b`, порядок сохранён), `honesty`, `source: 'strength-sport-evidence.ts'`.
- `listMgEvidenceRows()` — копия массива реестра.
- `searchMgGuide(query, { limit? })` — регистр/ё→е, AND по словам, поиск по `title/body/source`;
  пустой/пробельный запрос → `[]`.
- `searchMgEvidence(query)` — тот же нормализатор по `id/label/text/honesty/levelText` для фильтрации
  реестра в UI; пустой запрос → `[]`.
- `methodologyGuideAsText()` — текст для печати/копирования: все разделы/пункты/реестр + оговорка
  «методический ориентир… не медицинская рекомендация», без `http`/`doi.org`.

### 1.1. Разделы и число пунктов

| Раздел (`id`) | Пунктов | Содержание (кратко) |
|---|---:|---|
| `phases` | 4 | block 3/3/3/1 и адаптив коротких циклов; коридоры фаз 65–80 → 75–90 → 85–100%; делод каждые 3–4 нед и авто-делод 4/7/11; `technique`/`peaking`/стронг 5-фаз |
| `intensity` | 4 | % ПМ × коэффициент варианта (`VARIANT_PM_FACTOR`); коридоры вариантов/тяг; мягкий чекер соотношений; кривая ПМ недели |
| `volume` | 3 | волна тяжёлая/средняя/лёгкая + Haff 2011 ≥200/≤100; кламп −30% (`applyVolumePipeline`, factor ≥ 0.7); делод 45–50% (Helms) |
| `taper` | 4 | `WL_TAPER` W-2 ×0.70/×0.92, W-1 ×0.60/×0.90, cessation по `TAPER_CESSATION_DAYS` (классика 5 д, присед 6 д; `cessationDaysFor` муж +1 д); длительность по полу (`taperLengthDaysFor`); границы доказательности (РКИ в ТА нет); `WINWOOD_TAPER` |
| `attempts` | 4 | стратегии 90/95/100, 92/97/102, 93/98/102, шаг 1 кг, +1 кг; IWF правила (20-кг правило, взвешивание за 2 ч, опенер −2%); прыжки/opener-эвристики; доли зачёта медалистов |
| `autoregulation` | 4 | RIR/RPE (Zourdos 2016); RPE-cap −2.5% (по умолчанию 9.5); VBT 20%/HRV advisory/ACWR/e1RM — эвристики; границы прогнозов (ошибка 2.6–4.1 кг) |
| `special` | 3 | женщины: те же принципы, фазы индивидуально (McNulty 2020, D'Souza 2026), 5×5 и утомление (McLellan 2018); скрининг ферритин <40/RED-S/тазовое дно/ACL-оговорка; мастера 35+ и юниоры |
| `strongman` | 3 | формат контеста и попытки; cessation по ивентам (`TAPER_CESSATION_DAYS`, male +1); 16 фаз `SM_BIOMECH` и 18 тегов `SM_ERROR_TAG_RU` |
| `evidence` | 3 | шкала 6 уровней; как устроен реестр 9 тегов; честные границы «РКИ в соревновательной ТА нет» |
| `beginner` | 4 | готовность IWF L1 (4 обязательных + OHS рекомендательно); техника/дневник прежде веса; частые ошибки (вес раньше техники, гонка объёма, лишний тейпер); разбор ошибок по фазам/тегам |
| **Итого** | **36** | 10 разделов |

## 2. Реестр доказательности: 9 тегов (как в `strength-sport-evidence.ts`)

Уровни — `EVIDENCE_LEVEL_RU`; текст — `evidenceTagText`; PMID-ы — ровно из `source` исходного тега
(сверяется тестом программно, не по памяти).

| id | Константа | Название | Уровень | PMIDs | Оговорка (`honesty`) |
|---|---|---|---|---|---|
| VBT20 | `EVIDENCE_VBT20` | VBT: потеря скорости 20% (velocity loss) | низкий (`low`) | 27038416, 35038063, 36178597 | порог 20% — эвристика приложения, не норма; доказательства из resistance training, не из соревновательной ТА; не автоправка веса |
| ACWR | `EVIDENCE_ACWR` | ACWR — отношение острой и хронической нагрузки | эвристика (`heuristic`) | 33276325 | эвристика приложения + наблюдательное в элите ТА; РКИ в ТА нет; не автоправка веса |
| HRV | `EVIDENCE_HRV` | HRV-ориентированная авторегуляция | низкий (`low`) | 34639599, 33383719, 21273908 | только совет (advisory), не автоправка веса; SR/MA по выносливости + малые наблюдения, для ТА не валидировано |
| E1RM | `EVIDENCE_E1RM` | Тренд e1RM по дневнику | эвристика (`heuristic`) | 41710435 | эвристика приложения + малое исследование VBT-прогноза у подростков; не персональный прогноз |
| TAPER | `EVIDENCE_TAPER` | Тейпер и пик (ТА и стронг) | низкий (`low`) | 35976755, 42611173, 31373973 | РКИ в соревновательной ТА нет: диапазоны практики (опрос/SR/серия случаев); пик не гарантируется |
| WEIGHT_CUT | `EVIDENCE_WEIGHT_CUT` | Весогонка и взвешивание | низкий (`low`) | 37729517, 26701827, 28475465 | опрос/малые исследования/правила федерации; образовательно и предупреждения, не медицинская рекомендация |
| POSE | `EVIDENCE_POSE` | Видео-поза (оценка движения) | низкий (`low`) | 39807293, 35089977, 32079484 | валидационные малые выборки; ориентир/тренд, не диагноз |
| BAR_PATH | `EVIDENCE_BAR_PATH` | Траектория штанги (барпас) | низкий (`low`) | 32854406, 35089977, 32079484 | описательное исследование + валидации; единого «идеального» барпаса нет; оценка — ориентир от личного baseline, не «оптимальность» |
| OPENER | `EVIDENCE_OPENER` | Стартовые попытки (opener) | низкий (`low`) | 39543189, 33095691, 33721983, 41160036 | описательное + ретроспективные PL-аналогии; ориентир, не персональный прогноз |

Примечание: ранее в `TaAuditCards.tsx` (L327–380) показывались только 5 из 9 тегов
(`TAPER`, `OPENER`, `WEIGHT_CUT`, `BAR_PATH`, `POSE`); новая карточка показывает все 9 через
`MG_EVIDENCE_ROWS`, ничего не меняя в существующем `TaAuditCards.tsx`.

## 3. UI: `src/ui/screens/strength-sport/StrengthMethodologyGuideCard.tsx`

- `StrengthMethodologyGuideCard: React.FC<{ defaultOpen?: boolean }>` (по умолчанию открыта),
  корень `data-ss="methodology-guide"`.
- `SectionCard`: icon `📚`, title «Методика и доказательность — PRO», subtitle
  «периодизация · тейпер · попытки · авторегуляция · 6 уровней · 9 тегов доказательности», `collapsible`,
  summary «36 пунктов · 9 тегов доказательности · 10 разделов».
- Поиск: `input[type=search] data-ss="methodology-guide-search"`, `aria-label="Поиск по методике и
  доказательности"`, `minHeight ≥ 44`, `fontSize 16`, ширина 100%.
- Статус `data-ss="methodology-guide-status"` `role="status"` `aria-live="polite"`:
  «Показано N из M пунктов · K из 9 тегов доказательности».
- Группы по разделам: `data-mg-section="<id>"`; пункты `data-mg-item="<id>"` (title, body, «Источник: …»,
  уровень из `MG_LEVEL_RU` при наличии).
- Блок «Реестр доказательности (9 тегов)»: `data-ss="methodology-guide-evidence"`, строки
  `data-mg-evidence="<id>"` — label, уровень (`levelText` из `EVIDENCE_LEVEL_RU`), `text`, PMIDs
  текстом `PMID …`, `honesty`.
- Фильтрация поиска: фильтруются и пункты (`searchMgGuide`), и строки реестра (`searchMgEvidence`);
  если в реестре совпадений нет — блок реестра скрывается; пустое состояние
  `data-ss="methodology-guide-empty"` `role="status"` показывается, когда совпадений нет нигде.
- Оговорка внизу (`data-ss="methodology-guide-disclaimer"`):
  «Методика — образовательный ориентир приложения: часть параметров — настройки/эвристики (РКИ в
  соревновательной ТА по большинству тем отсутствуют), не медицинская рекомендация.»
- Только kit/обычные `button`/`input`; нет `<select>`, `checkbox`, `window.confirm/open/print`,
  `a.download`, `navigator.clipboard`; все тап-таргеты ≥44px.

## 4. Источники (`path:line` / доки)

- `src/engines/strength-sport/strength-sport-ta-methodology.ts:23-120` — 9 строк методики и режимы.
- `src/engines/strength-sport/strength-sport-evidence.ts:13-93` — `EVIDENCE_LEVEL_RU`,
  `evidenceTagText`, 9 тегов `EVIDENCE_*`.
- `src/engines/strength-sport/strength-sport-taper.engine.ts:20-70` (`TAPER_CESSATION_DAYS`),
  `:72-83` (`taperLengthDaysFor`), `:85-121` (`WINWOOD_TAPER`/`WL_TAPER`), `:129-136`
  (`autoDeloadWeeks`), `:147-166` (`cessationDaysFor`/`isEventCessated`), `:197-223`
  (`buildTaperRationale`).
- `src/engines/strength-sport/strength-sport-attempts.engine.ts:11-32` (стратегии, шаг 1 кг, 20 кг),
  `:36-180` (доли зачёта), `:189-202` (`wlAttemptsFor`, `nextAttemptAfterMake`), `:230-301`
  (`validateAttemptSequence`, `buildWLMeetPlan`), `:347-361` (`wlAttemptRationale`).
- `src/engines/strength-sport/strength-sport-ta-ratios.engine.ts:17-47, 76-100` — `RATIO_BANDS`,
  `checkLiftRatios`.
- `src/engines/strength-sport/strength-sport-ta-readiness.engine.ts:11-54` — `READINESS_ITEMS`
  (4 обязательных + OHS рекомендательно), `assessBeginnerReadiness`.
- `src/engines/strength-sport/strength-sport-progression.ts:1-104, 153-258` — `pmForWeek`/`pmCap`,
  `rpeForWeek`, `buildPhaseDistribution`/`phaseForWeek`/`phaseForDate`.
- `src/engines/strength-sport/strength-sport-volume-wave.engine.ts:237-277` — `applyVolumePipeline`,
  кламп −30% (factor ≥ 0.7).
- `src/engines/strength-sport/strength-sport-finalize.engine.ts:227-237` — делод 45–50% / warning >60%.
- `src/engines/strength-sport/strength-sport-builder.engine.ts:727-808, 1152-1160, 1559, 1722` —
  авто-делод, RPE-cap, пайплайн объёма/кламп.
- `src/engines/strength-sport/strength-sport-planner-pro.engine.ts:66-75` — `RPE_CAP_DEFAULT`,
  `applyRpeCap` (−2.5%, округление к 2.5 кг).
- `src/engines/strength-sport/strength-sport-pool.engine.ts:647-691` — `VARIANT_PM_FACTOR`,
  `variantPmFactor`.
- `src/engines/strength-sport/strength-sport-ta-female.engine.ts:6-60, 99-175` — женский скрининг,
  фазовая политика, ферритин <40, RED-S, тазовое дно.
- `src/engines/strength-sport/strength-sport-ta-masters.engine.ts:1-83` — мастера 35+, 5-летние
  группы, частота, тейпер, доля результата.
- `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:18-51, 357-389` — 16 фаз
  `SM_BIOMECH`, дип лога 8–12 см.
- `src/engines/strength-sport/strength-sport-sm-corrective.engine.ts:896-945` — `SM_ERROR_TAG_RU`
  (18 тегов), `SM_TAG_PHASES`.
- `src/engines/strength-sport/strength-sport-weakpoint.ts:13-70` — 16 слабых точек и коррекции.
- `docs/TA-PLANNER-AUDIT-2026-11.md` §6.1–6.9 — новичок, объём/интенсивность, соотношения, прогресс,
  тейпер, попытки, мастера/женщины, авторегуляция, IWF-правила.
- `docs/TA-SM-PLANNER-PRO-2026-12.md` §2–4, §9в, §9ж, §10 — `VARIANT_PM_FACTOR`, кламп −30%,
  попытки/тайпер, контент-слой, источники.
- `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` §4.1–4.2, §9.3 — доказательная база (дизайн/уровни,
  «доказано/спорно/нет данных», таблица PMID).
- `docs/TA-CONTENT-METHODOLOGY-2026-12.md` §2.2, §3 — методика ТА, честные границы.
- `src/ui/screens/strength-sport/TaAuditCards.tsx:327-380` — как сейчас показываются 5 из 9
  evidence-тегов (не изменялся).
- Новые файлы: `src/engines/strength-sport/strength-sport-methodology-guide.engine.ts`,
  `src/ui/screens/strength-sport/StrengthMethodologyGuideCard.tsx`,
  `src/engines/strength-sport/__tests__/ta-methodology-guide-2026-12.test.ts`,
  `src/ui/screens/strength-sport/__tests__/ta-methodology-guide-ui-2026-12.test.tsx`.

## 5. Честные границы

- Все числа/коридоры/формулировки — из существующих движков и доков репозитория; новых PMID, URL,
  доз и медицинских норм нет. PMID-ы в движке берутся только из `strength-sport-evidence.ts`
  (программное извлечение + сверка тестом), в текст пунктов не копируются.
- Часть параметров — настройки/эвристики приложения: порог VBT 20%, ACWR, тренд e1RM, RPE-cap −2.5%,
  стратегии попыток 90/95/100 · 92/97/102 · 93/98/102, кламп −30%, проценты фаз/вариантов.
  Это не автоправка веса и не персональный прогноз.
- **РКИ в соревновательной ТА по большинству тем нет** (тейпер/пик, выбор попыток, VBT-пороги в
  рывке/толчке, HRV-управление, фазовая периодизация у элиты, мастера/юниоры, весогонка) — пишем
  «нет данных» и диапазоны практики; пик/результат не гарантируются.
- Материал — образовательный ориентир приложения, **не медицинская рекомендация**. Женский скрининг
  (ферритин <40, RED-S, тазовое дно) — подсказки из существующего `ta-female`/docs, не диагноз и не
  назначение; лечебные решения — только врач.
- Весогонка — только образование/предупреждения; никаких автогенерируемых граммов воды/соли/углей.
- Поза/барпас — ориентир/тренд по малым валидационным выборкам, не диагноз и не «оптимальность»;
  доли зачёта попыток — групповые данные элиты, не прогноз конкретной попытки.
- Карточка смонтирована в волне 7: `StrengthSportConstructor.tsx`, шаг «Качество», `methodology-guide-host`,
  `defaultOpen={false}`; CI-шаг дополнен тестом. Прочие существующие экраны не менялись.

## 6. Тесты и проверки

- `src/engines/strength-sport/__tests__/ta-methodology-guide-2026-12.test.ts`:
  - 10 секций, 36 пунктов, уникальные id, непустые поля, валидные секции/уровни;
  - источники конкретны, без URL/`doi.org` и без 7–8-значных чисел (PMID) в пунктах;
  - `MG_EVIDENCE_ROWS` = 9, id/constName/label/level/levelText/text/source совпадают с
    `EVIDENCE_*`/`EVIDENCE_LEVEL_RU`/`evidenceTagText`; `pmids` равны PMID, извлечённым из `source`
    каждого тега, и объединение совпадает с PMID всех 9 тегов;
  - `searchMgGuide`: пустой → `[]`, «тейпер», «20», AND «20 кг», ё→е («объем»/«объём»), регистр, limit;
  - `searchMgEvidence`: фильтр реестра (HRV/тейпер/zzzz);
  - `methodologyGuideAsText`: все секции/пункты/реестр, PMID, «методический ориентир» /
    «не медицинская рекомендация», без `http`/`doi.org`.
- `src/ui/screens/strength-sport/__tests__/ta-methodology-guide-ui-2026-12.test.tsx`:
  - рендер без пропсов: `data-ss="methodology-guide"`, 10 групп `data-mg-section`, 36 пунктов
    `data-mg-item`, 9 строк `data-mg-evidence`, PMID/уровни/оговорка, `§` и «Источник:»;
  - свёрнутый summary «36 пунктов · 9 тегов доказательности · 10 разделов»;
  - поиск «тейпер»/«HRV»/«zzzz»/пробелы: фильтрация пунктов и реестра, статус
    `role=status`, пустое состояние `role=status`, скрытие блока реестра без совпадений;
  - APK-контракт: нет `select`/`checkbox`/`confirm`/`window.open`/`download`/`clipboard`;
    `input[type=search]` minHeight ≥44, fontSize 16, width 100%, все тап-таргеты ≥44px.
- Смежные регресс-проверки: `ta-evidence-registry-2026-12.test.ts`,
  `ta-content-methodology-2026-12.test.ts`, `ta-glossary-card-ui-2026-12.test.tsx`,
  `ss-apk-controls.test.ts`, `ss-wiring.test.ts`.
