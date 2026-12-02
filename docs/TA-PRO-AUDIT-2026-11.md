# ТА-планировщик: pro-аудит и исследования (Nov 2026)

Статус: в работе. Документ фиксирует источники, подтверждённые дефекты и решения.
Код и тесты — единственный критерий «сделано»; ссылки на блоги/федерации ниже — практика
тренеров и правила, не медицинские назначения.

## 1. Источники

### Правила и очки

- IWF TCRR 2025/2026: 1 кг шаг, +1 кг после успеха, 20-кг правило, 1/2 мин, 30-с вызов,
  2 изменения карточки, уменьшение до старта таймера. Зеркало: `worldlift.org/iwf/docs/iwf-tcrr.pdf`.
- IWF GAMX (22.04.2026): официальная система очков; BCCG-формула и senior-total таблицы —
  OWLCMS `GAMX2.java` / `GAMX2_SPEC.md` (NPOSL-3.0), `src/data/gamx/README.md`.
- IWF Masters / IMWA Handbook 2025/26; Huebner 2020 PMID 33275639, 2022 PMID 35270401.

### Программирование и соревнование

- Catalyst Athletics: «Weightlifting Program Design: The Week Structure» (2232),
  «Tapering for Olympic Weightlifting Competition» (2236), «A Simple Guide to
  Weightlifting Competition Warm-ups» (1878).
- OlyLiftPlan (2026): «How to Select Your Attempts» (opener 95%, 2-й 100%, 3-й 104–105%),
  «The Final Two Weeks» (10–14 дней, объём −40–60%, интенсивность 88–95%),
  «Prilepin's Table» (55–65/70–75/80–85/90+; optimal/acceptable reps),
  «INOL Load Scoring» (INOL = reps/(100−intensity); Comp 0.4–1.0/сессия,
  weekly targets по фазам).
- USAW «Counting Attempts», Takano Weightlifting — счёт попыток и разминка в потоке.
- Weightlifting Canada, «Training Periodization for the Olympic Weightlifter» —
  фазы/параметры (PDF).

### Что уже было в проекте

- `docs/TA-PLANNER-AUDIT-2026-11.md` — 29 пунктов roadmap, закрыты.
- `strength-sport-ta-readiness/female/masters/attempts/mock/card/forecast/ratios`.
- 32 цикла: ТА/стронг/гибрид; parametric builder; annual/season; export/ICS.

## 2. Подтверждённые дефекты (аудит кода)

| # | Severity | Файл | Дефект | Статус |
|---|---|---|---|---|
| 1 | blocker | finalize.engine.ts | faithful-план всё равно режется финализатором (maxSets, авто-инъекции) | исправлено |
| 2 | major | ss-cycle-to-plan.engine.ts | дат-тейпер + внешний тейпер применяются оба | исправлено |
| 3 | major | finalize/builder | после мутаций не пересчитываются week.totalSets/totalTonnage | исправлено |
| 4 | major | dup.ts/builder | DUP меняет workSets, но не ex.weight/reps и суммы | исправлено |
| 5 | major | storage/annual | год собирается в обратном порядке; дубликаты планов | исправлено |
| 6 | major | annual.ts | buildAnnualWithTaper только ставит флаг, не режет объём | исправлено |
| 7 | major | ss-annual | competitionDate не проверяется на позицию в блоке | исправлено |
| 8 | major | ss-annual/UI | блоки года не проходят finalize | исправлено |
| 9 | major | useStrengthSportWizard | ПМ/пол/вес/возраст не персистятся | исправлено |
| 10 | major | Constructor | сохранённый план не загружается при монтировании | исправлено |
| 11 | major | Constructor | нет даты старта; дни не привязаны к понедельнику | исправлено |
| 12 | major | cycle/export | 5-дневный цикл ставится подряд; ICS игнорирует sess.date | исправлено |
| 13 | major | masters/builder/cycle | cap частоты Masters не применяется к плану | исправлено |
| 14 | major | pool | пустой workMax молча даёт фиктивные 60/80/100 | исправлено |
| 15 | major | volume-audit | pct не пересчитывается после тейпера/DUP | исправлено |
| 16 | major | finalize | Robi считается не по IWF-формуле, но подписан как Robi | исправлено |
| 17 | major | finalize | стронг-тотал подаётся в DOTS/Wilks/IPF GL | исправлено |
| 18 | major | cycle | mock-карточка не совпадает с explicit mock-неделей | исправлено |
| 19 | minor | season-planner | дата в прошлом → всё равно строит сезон | исправлено |
| 20 | minor | cycle/builder | wk.taper не ставится при дат-/внешнем тейпере | исправлено |
| 21 | minor | annual/UI | saveAnnualSS глотает quota, UI пишет успех | исправлено |
| 22 | minor | Constructor | правка сета: ex.weight = average, суммы stale | исправлено |
| 23 | major | pool/mobility | fallback возвращает травмирующие упражнения; shoulder не исключает жимы | исправлено |
| 24 | minor | attempts | adjustAttemptsAfterMiss может сделать third < second | исправлено |
| 25 | minor | Constructor | слайдеры цикла активны, но переопределяются шаблоном | исправлено |

## 3. Pro-функции, добавленные/добавляемые

- **INOL-аудит** (`strength-sport-ta-inol.engine.ts`): Comp = рывок+толчок,
  STR = приседы/тяги/жимы; weekly targets по фазе; карточка в `TaAuditCards`.
- **Meet day** (`strength-sport-ta-meet-day.engine.ts`): разминка 60→5 мин,
  веса от opener, окно попытки по потоку; карточка.
- Инвариантные тесты: `ta-invariants` (32 цикла), `ta-builder-invariants`
  (матрица режим/цель/уровень/частота/ПМ), `ta-inol`, `ta-meet-day`.
- Закрытие хвостов: заявки по умолчанию — auto projected при дате старта (явное выключение сохраняется);
  per-session time — утро/вечер в плане и ICS; дат-тейпер — один слой + предупреждение;
  bodyweight-метаданные, strongman event-mock и GAMX-A/U17/M закрыты в 2026-12 (ниже).
- Инвариантные тесты: 32 цикла × режимы/цели/уровни/частоты/ПМ; UI persistence/startDate/ICS; annual/storage.

## 4. Проверки

| Команда | Результат |
|---|---|
| `tsc --noEmit` (TA-граф) | 0 ошибок; полный проект красный только в чужом WIP `IndividualPlanContext.tsx` / `NutritionDiary.tsx` (nutrition) |
| `vitest src/engines/strength-sport` | 114 файлов / 1596 тестов |
| `vitest src/ui/screens/strength-sport` | 21 файл / 128 тестов |
| `npm run verify:apk-design` | OK |
| `npm run build` | OK, precache 300 entries; `dist/gamx` 22.5 МБ lazy-assets |
| `git diff --check` | 0 |

## 5. Границы, закрытые в 2026-12

- **Age-group GAMX** (GAMX-A/U17/M): добавлены официальные TOTAL-таблицы OWLCMS
  (age 13–40, U17 7–20, masters 30–95/30–90) в `public/gamx`; формула BCCG и
  R-округление массы; 8 reference-кейсов OWLCMS/huebner; карточка `TaGamxCard`
  с явным выбором варианта (senior по умолчанию, авто-правила по возрасту нет).
- **Strongman mock**: `plan.strongmanMock` строится из фактических сетов mock-недели
  (`buildStrongmanMockFromWeek`) и пересобирается после finalize; карточка
  `TaStrongmanMockCard`; IWF 3+3 к стронгу не применяется; для параметрического
  пика — честно помеченная проекция по ПМ.
- **IWF mock-старт**: `plan.mockMeet.week` + `mockMeetFromExplicitWeek` в `ta-mock`;
  после ручной правки сета `refreshStrengthSportDerived` пересобирает заявки,
  карточка «Mock-старт» и отчёт совпадают с фактической mock-неделей; `mockMeetWeek`
  бэкфиллится у старых планов и переживает временный `mockMeet=null`, warmup/warnings
  восстанавливаются из недели/plan-поля.
- **bodyweight**: модель нагрузки упражнения — `Exercise.loadModel` в каталоге;
  builder и INOL читают метаданные, а не глобальный whitelist; `pullup_weighted`
  и `bulgarian_split` остаются с внешним весом, явный `bodyweight:true` в цикле сильнее.
- **Rolling 3/1**: UI показывает «3 / 4 дня», 7-дневный preview со сдвигом и
  предупреждение «в некоторых неделях 6 сессий — не ошибка слайдера»;
  frequency-penalty при высокой внезальной считает фактические 5-6 сессий,
  а не слайдер 3, и форсит 3×.

Технические ограничения (не продуктовые TODO): age-group таблицы — только TOTAL
(рывок/толчок отдельно приложению не нужны); 22.5 МБ таблиц грузятся лениво
(web — после первого выбора варианта, APK — локально).
