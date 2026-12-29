# ARM-планировщик — исследование и план развития до уровня топ-планировщика (26.12.2026)

> Подготовлено: 26.12.2026, Asia/Vladivostok. Репозиторий `D:\BodyBuildHealth`.
> Основа: свежий интернет-обзор (официальные правила WAF 2026, PubMed/Europe PMC, сайты планировщиков и
> армрестлинг-приложений), аудит кода ARM v2/v3 (`src/engines/arm/*`, `src/ui/.../arm-*`) и фактические прогоны
> тестов/сборки/визуального QA. Факты — только с проверяемыми источниками; где доказательств именно по армрестлингу
> нет, это явно помечено как практика/эвристика/наблюдение.

## 1. Где мы сейчас (после волны 25–26.12.2026)

Сильные стороны ARM-планировщика (подтверждено кодом и тестами):
- **Контент:** 64 готовые программы (28 AW + 22 armlifting + 8 hybrid + 6 special), 167 упражнений с `why`/инструкциями/
  безопасностью/альтернативами, 15 принципов методики с уровнями/PMID, 74 термина глоссария.
- **Два пути и режимы:** библиотека программ (фильтры, сравнение, faithful/adapt с diff) + генерация по данным
  (Быстрый/Обычный/Про); безопасная адаптация профиля (травмы/дни/оборудование/workMax/лимит времени).
- **Исполнение и цикл:** план → календарь/плеер (`track:'arm'`), live-лог, чек-ины готовности/боли, замкнутый цикл,
  wall-анализ объёма, WhySheet с источниками, экспорт MD/CSV/XLSX/JSON/ICS/печать, бэкап/восстановление, коуч-воркспейс,
  протокол соревнований (текст/OCR/PDF).
- **Надёжность и UX (26.12):** единое хранилище вариантов v2↔legacy, импорт JSON плана/варианта с валидацией и
  переносом заметок, async-сборка в Worker с fallback, refresh после restore/cloud-sync, drag&drop календаря/заметок/
  упражнений с кнопочной альтернативой, календарь недели, PED/Pro без raw ID, EN-словарь меток и подписей,
  доступные шиты (focus-trap/aria), безопасные лимиты импорта/бэкапа, 100 ARM UI-файлов (864 теста) и 184 файла
  движка ARM (2588+ тестов).

Подтверждённые пробелы/риски (аудит 26.12 + ресёрч):
1. **Достоверность дат и правил:** в комментариях/старых текстах встречается «WAF Worlds — последние две недели сентября»;
   официальный календарь 2026 изменился (ЧМ-2026: 26.10–07.11.2026, Нью-Дели) — нужна дата-центричная модель без хардкода
   месяца и с явной версией правил WAF (`2026-WAF-Rules.pdf`, проверено 26.12.2026).
2. **Весогонка и youth-безопасность:** WAF 2026: взвешивание за 24–30 ч, вес «в ноль», можно на одну категорию выше;
   ISSN-2025 (боевые виды, не АРМ) даёт ориентиры 4.4/5.7/6.7% потерь за 24/48/72 ч, но это не безопасная цель; в UI нужен
   жёсткий возрастной гейт и запрет агрессивных схем (сауна/дегидратация) с направлением к врачу.
3. **EN-локализация:** EN-словарь меток (фазы/цели/оборудование/нагрузка/сессии/роли/показатели) внедрён; текстовые
   абзацы мастера/Про/новых экранов остаются RU — нужен полный словарь строк и переключатель без перезагрузки.
4. **Календарь соревнований:** пока нет полноценного календаря стартов (WAF/armlifting/локальные) с переносом дат,
   обратным отсчётом, взвешиванием 24–30 ч и шаблонами ICS; `arm-calendar.engine` — расчётный слой, не UI-календарь.
5. **Тренер/клуб и облако:** коуч-воркспейс локальный, без серверных ролей/шаринга; cloud-kv — LWW без merge планов.
6. **Профиль силы ARM:** есть workMax/MEV-калибровка/замеры, но нет полноценного протокола тестов 3×3 с / 3×20 с,
   L/R-трендов силы, RFD/выносливости и графиков «план vs факт» в одном окне.
7. **Боль/локоть/hook:** есть чек-ины и защита объёма, но нет явного замкнутого UI-контура «боль до/во время/утром →
   предложение замены/снижения объёма → подтверждение/отказ» с объяснением и сохранением выбора.
8. **Медиа/видео и большие каталоги:** видео-трек и медиа-пакеты развиваются отдельными волнами; ARM-упражнения не
   имеют единого офлайн-медиапака (демо/превью), а видео-калибровка в трекере пока pointer-only.
9. **Производительность/APK:** async-worker внедрён, но полный APK-прогон на устройстве/эмуляторе нужно повторять
   после каждого крупного UI-пакета; на 8 ГБ машине тяжёлые проверки идут последовательно.

## 2. Доказательная база (проверено 26.12.2026)

**Ключевой вывод:** РКИ именно по периодизации, тейперу, делоду, сгонке веса или тренировке связок в армрестлинге
не найдено. Свежие работы 2026 — наблюдательные, серии случаев или перенос из общей S&C. Любые числа в продукте
должны иметь метку «практика/эвристика/наблюдение», а не «доказано РКИ».

| Тема | Что подтверждено | Источник | Граница |
|---|---|---|---|
| Травмы/локоть | 46 соревнующихся: локоть 54.3%, плечо 23.9%, кисть 13.0%; hook–локоть OR 2.5 (95% CI 1.1–5.8), exploratory | Melkonyan 2026, PMID 42741895, doi:10.23736/S0022-4707.26.18112-2 | Опрос без клинической верификации; n=46 |
| Перелом плеча | 74 травмы vs 74 контроля: защитная зона 62.2%, нарушение оси кисть–локоть–плечо / запястье позади плеча 81.1% | Öğümsöğütlü 2026, PMID 42204597, doi:10.1186/s13102-026-01763-0 | Видеоанализ, Level 4 |
| Переломы: серии/обзоры | 153 пациента, 82% мужчины 15–34; 68 подростков (ср. 14.6), 72% — 14–15 лет | Ogawa 2022, PMID 37588473, PMID 35528993; Moloney 2021, PMID 33996446 | Наблюдательные |
| Профиль силы | 9 элитных vs 9 силовых: больше предплечье, выше момент в 3×3 с и 3×20 с; RFD выше только в 3×3 с; сильнее падение оксигенации в 3×20 с | Coletta 2025, PMID 40030076, doi:10.1519/JSC.0000000000005071 | n=9 vs 9, не норматив |
| Ротаторы плеча | 17 международников: ER/IR 57% vs норматив 66% (p=0.001) в power-тесте | Gonzaga 2026, PMID 41696553 | Поперечное, n=17 |
| Cuff-упражнения | 10 РКИ overhead-атлетов: ER сила SMD 0.25 (CI −0.48…0.98), ER:IR MD 0.06 (CI −0.54…0.65) — интервалы включают ноль | Ismaily 2026, PMID 43091336 | Не армрестлинг, очень низкая определённость |
| Тейпер | Мета-анализ 27 исследований: ~2 нед, объём −41–60%, интенсивность/частота сохранены; обзор 7 самоотчётов: 5–9 дней, объём −40–45% | Bosquet 2007, PMID 17762369; Winwood 2026, PMID 42611173 | Общий спорт; A-тейпер 3 нед — практика |
| Делод | Delphi/опрос 246: 5–7 дней, объём ↓, частота та же; РКИ нетренированных: 1 сессия/нед vs 2 не ухудшила гипертрофию/10RM | Rogerson 2024, PMID 38499934; Bell 2023, PMID 38274324; Pancar 2026, PMID 41730991 | Не АРМ; малые выборки |
| Сгонка веса | WAF 2026: взвешивание 24–30 ч, «в ноль», +1 категория; ISSN-2025: ориентиры 4.4/5.7/6.7% за 24/48/72 ч (боевые виды) | WAF 2026 PDF; ISSN 2025, PMID 40059405; Brechney 2022, PMID 35523423; Sun 2026, PMID 43118392 | Не армрестлинг; «very low» certainty; агрессивная сгонка — только с врачом |
| Возраст/юниоры | Медиальный эпикондил: 19 подростков vs 19 контролей (carrying angle 18.78° vs 14.28°, BMI 21.01 vs 17.10) | Park 2026, PMID 43114372 | Ассоциации, не скрининг-порог |
| Правила WAF 2026 | Весовые сетки Senior/Masters/GM/SGM/SSGM/Sub-Junior/Junior/Youth, Para; возраст по календарному году; взвешивание 24–30 ч; «в ноль»; +1 категория; противоречие §1.4.7 про Masters/Senior | WAF 2026 Rules PDF (10.2026): https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf; https://www.waf-armwrestling.com/armwrestling-rules/rules/ | PDF может обновляться; спорные места — «сверьте с организаторами» |
| WAF Worlds 2026 | ЧМ-2026: 26.10–07.11.2026, Нью-Дели | https://www.waf-armwrestling.com/welcome-to-the-2026-world-championships/ | Не хардкодить «сентябрь» |
| Периодизация | Обзор short-term моделей: hypertrophy → strength/power, DUP | Hartmann 2015, PMID 26133514 | Не АРМ; peaking PL без доказательного протокола (PMID 32917000) |

## 3. Бенчмарк конкурентов (заявленные функции, 26.12.2026)

| Продукт | Что заявлено | Чему учимся / чего не копируем |
|---|---|---|
| **Hevy Trainer** | Короткий опрос → план; авто-прогрессия по верхней границе повторов; вкладка Injuries с заменой упражнений; делод каждые 6 нед (−40% вес); «не AI» | Онбординг и травмы-как-замены; но «−40%» — маркетинг, не наука |
| **Boostcamp** | 14 000+ программ, фильтры, билдер, Pro-персонализация, аналитика | Библиотека/фильтры/сравнение; но нет доказательного провенанса |
| **RP Hypertrophy** | 100+ шаблонов, Meso Builder, недельная обратная связь (pump/soreness/workload), 250+ видео | MEV→MAV→MRV и итеративная коррекция — как практика, не РКИ |
| **JuggernautAI** | Блоки hypertrophy→strength→peaking, readiness check-in меняет день, weak-points | Readiness-влияние на день; «AI» без прозрачности — не копировать |
| **Strong** | Логгер, RPE, графики; CSV-экспорт **без импорта** | Наш round-trip JSON/вариа/бэкап лучше; показывать это явно |
| **TrainHeroic / TeamBuildr** | Coach-first, библиотека программ, annual planner, тесты, AMS (боль/готовность/нагрузка) | Тренерский контур и тесты; серверные роли — P2 |
| **ArmProgress** | v2.0.1 (05.12.2026): 1700+ упражнений, 8 типов тренировок, циклы/фазы/делод, календарь/напоминания, injury tracking, L/R, офлайн+облако, 3D-анатомия | Ближайший конкурент: закрыть круг «план→стол→боль→факт→неделя», L/R и офлайн; не гнаться за «1700+» без качества |
| **ArmWarrior** | Дневник (techs/side/tension/вес), конструктор, календарь, AI Coach, дуэли/рейтинги | Дневник стола и рейтинги — P2; AI-советы без источников — не копировать |
| **armwrestling.app** | План по опросу (дата старта, дни, цели), 13 качеств силы, 9 архетипов | Идея «качества силы» полезна как таксономия; нет провенанса/травм/экспорта |
| **ArmBet** | Комьюнити/турниры/клубы/вызовы, 12 языков | Календарь событий/клубы — P2; не планировщик |

**Вывод:** наш дифференциатор — ARM-специфика + прозрачные источники/уровни + faithful/adapt с diff + замкнутый контур
и честный round-trip. Топ-уровень достигается не числом упражнений, а достоверностью, безопасностью, календарём соревнований,
профилем силы, тренерским контуром и полной локализацией/доступностью.

## 4. План развития P0/P1/P2

### P0 — без этого «топ» не признаётся (0–4 недели)

| ID | Направление | Конкретные файлы/архитектура | Критерии приёмки | Честная граница |
|---|---|---|---|---|
| **P0-1** | **Дата-центричный календарь и правила WAF 2026** | `arm-calendar.engine.ts` (убрать «сентябрь» из комментариев/эвристик, принимать даты стартов), новый `arm-competition-calendar.engine.ts` + UI-календарь в Pro/Год; `arm-rulebook-eligibility.engine.ts`; `arm-annual-model.ts` | Старт 26.10–07.11.2026 даёт корректные фазы/тейпер; календарь показывает взвешивание 24–30 ч и +1 категорию; нет хардкода месяца; предупреждение «сверьте с организаторами» для §1.4.7; тесты на границы возрастов 14/15/16/18/19/23/40/50/60/70 и веса; экспорт ICS с TZID | WAF PDF обновляется; 2027-даты вводятся пользователем/организатором |
| **P0-2** | **Весогонка/youth safety-контур** | `arm-calendar.engine.ts` (cutStatus), новый `arm-weight-cut-guard.engine.ts`; `arm-ped-methodology.ts`/UI чек-ины; `ArmAnnualTimelineV2`/план | Возраст <18: только supervised, агрессивная сгонка заблокирована; для взрослых: предупреждение о рисках, никаких «безопасных» процентов дегидратации/сауны; явная ссылка на врача; тесты на темп >0.75%/нед и на отсутствие запрещённых текстов в UI/экспорте | Нет АРМ-РКИ; ISSN/бокс — перенос, не норма |
| **P0-3** | **Полный round-trip данных** | `arm-plan-import.ts`, `arm-backup.engine.ts`, `arm-plan-viewer-v2.tsx`, `arm-annotations-panel.tsx`, `ArmAutoConstructor.tsx`; тесты экспорт→импорт | План + варианты + заметки + настройки переживают export→import→restore; бэкап валидирует JSON планов/вариантов, не тащит device-local ключи; restore/cloud-sync обновляют UI без перезагрузки; тесты на квоты/повреждённые данные | Видео/медиа в JSON не входят; облачный merge — P2 |
| **P0-4** | **Полная EN-локализация и a11y-паспорт** | `arm-i18n.ts` (словарь строк), `arm-labels-ru.ts` (EN-словарь меток уже есть), все `arm-*.tsx`, `arm-design-v2.css` | Переключатель RU/EN меняет все ARM-экраны/диалоги/экспорт (без raw enum и missing keys); тесты EN-рендера ключевых экранов; фокус/Esc/44px/контраст/таблицы-альтернативы графиков; axe/Playwright визуальный прогон 390/1440 | Технические ID/ключи не переводятся; медицинские тексты — RU/EN с одинаковым дисклеймером |
| **P0-5** | **Надёжность тяжёлых сборок/APK** | `arm-build-async.ts`, `arm-planner-v2.tsx`, e2e APK/offline smoke | 52-нед план собирается в Worker без фриза; двойной клик/устаревшая сборка не перетирают новую; fallback и таймаут покрыты тестами; APK-смоук (офлайн) в CI | Полный APK-билд только через workflow (локального gradle нет) |

### P1 — дифференциаторы (1–2 месяца)

| ID | Направление | Конкретные файлы | Критерии приёмки | Граница |
|---|---|---|---|---|
| **P1-1** | **ARM-профиль силы: тесты 3×3 с / 3×20 с, L/R, хваты** | `arm-measurements.engine.ts`, `arm-force-capture.engine.ts`, `arm-benchmarks.engine.ts`, новые `ArmForceProfileScreen`/карточки в Pro; графики SVG/таблицы | Ввод/хранение/повторный тест; тренд L/R и по хватам (pron/cup/rising/side/back/hammer); подписи «наблюдение/практика», без популяционных норм; экспорт | Coletta n=9×9 — ориентир, не норматив |
| **P1-2** | **Боль/локоть/hook closed loop в UI** | `arm-weekly-checkin.engine.ts`, `arm-checkin-card.tsx`, `arm-pain-monitor.engine.ts`, `arm-pro5-safety.engine.ts`, `arm-plan-viewer-v2.tsx` | Чек-ин до/во время/утром; 2 недели боли ≥4 → предложение снизить объём/заменить (accept/decline), причина и источник в WhySheet; отказ сохраняется; red flags → «стоп, к врачу»; тесты | Не диагноз; hook OR 2.5 — exploratory |
| **P1-3** | **Календарь соревнований и ICS 2.0** | `arm-competition-calendar.engine.ts` (новый), `arm-export.engine.ts`, `arm-annual-timeline-v2.tsx`, `ArmPlanViewerV2` | Добавление локального старта/ЧМ; перенос даты пересчитывает тейпер/пик; ICS с TZID/VTODO/взвешиванием; round-trip ICS-импорт; UI 390/1440 | Внешние события — без гарантии официального статуса |
| **P1-4** | **Тренер/клуб v2 (локальный → экспорт/импорт)** | `arm-coach-workspace.engine.ts`, `arm-v3-tools.tsx`, `arm-protocol-import.engine.ts`, `arm-backup.engine.ts` | Экспорт назначенного плана + импорт лога/отчёта атлета; consent-гейты; отчёт adherence/боли; тесты round-trip | Серверные роли/мультиустройство — P2 |
| **P1-5** | **Медиапак ARM-упражнений** | `assets-src/exercise-media`, `scripts/sync-exercise-media.mjs`, `public/`, `arm-exercise-library-v2.tsx` | 167 упражнений с офлайн-превью/демо (лицензии и вес под APK), lazy-load, fallback; валидация manifest | Только лицензированные ассеты; никаких «AI-видео» за реальные |
| **P1-6** | **Видео-трекер: клавиатурная калибровка и доступность** | `arm-video-tracker.tsx`, `arm-plan-viewer-v2.tsx` | Калибровка числовым вводом/клавишами (role=slider/два поля), фокус, подписи; тесты | Поза/CNN — отдельная волна |

### P2 — расширения (2–4 месяца)

| ID | Направление | Критерии приёмки | Граница |
|---|---|---|---|
| **P2-1** | Облако/мультиустройство: merge планов/вариантов/заметок | Конфликты по сущностям, а не только LWW; восстановление; consent | Требует бэкенда/аккаунта |
| **P2-2** | Серверные роли тренер/клуб, шеринг плана | RLS, приглашения, отзыв доступа, экспорт/удаление | Внешний бэкенд |
| **P2-3** | 3D-анатомия руки/техника + видео-анализ | Реалистичные `.glb`/PBR, офлайн, производительность WebView | Отдельный тяжёлый модуль |
| **P2-4** | Нутрициология/сон/состав тела в контексте плана | Только с источниками; без дозировок | Не медицинское назначение |
| **P2-5** | Языки сверх RU/EN, комьюнити/рейтинги/клубы | Поэтапно, после P0-4 | Не в ущерб точности |

## 5. Метрики и quality gates для каждой волны

- **Точность:** 0 raw enum/ID в пользовательских текстах ARM (source-guard + UI-тесты); каждый числовой эвристик имеет
  источник/метку (авто-проверка `arm-citation-integrity`/`arm-explanations`).
- **Безопасность:** возрастные/медицинские гейты, consent, запрет доз/дегидратации; тесты на red flags.
- **Надёжность:** экспорт→импорт→бэкап round-trip; лимиты импорта; квоты Storage; async-сборка без фризов.
- **Доступность/UX:** 390×844 и 1440×900 × dark/light/amoled; 0 overflow/console errors; тапы ≥44px (минимум 24px),
  контраст ≥4.5:1, фокус/Esc/aria; e2e smoke + visual QA.
- **Проверки на волну:** `npm run type-check` (tsgo), ARM-движок и ARM UI чанками (`--pool=forks`,
  `maxForks=1`), `npx prettier --check`, `npm run verify:apk-design`, `git diff --check`, `npm run build`,
  `node e2e/arm-auto-smoke.mjs`, `node e2e/arm-auto-visual.mjs`.

## 6. Честные ограничения и риски

- В армрестлинге нет РКИ по периодизации/тейперу/делоду/сгонке/связкам; все числа — практика/наблюдение, в продукте
  это должно оставаться явным.
- WAF 2026 Rules PDF доступен на 26.12.2026, но регламент может обновляться; перед стартом — проверка актуальной версии
  и организатора. В §1.4.7 есть внутреннее противоречие (Masters/Senior) — продукт не должен трактовать его однозначно.
- ArmProgress/ArmWarrior/armwrestling.app быстро развиваются; функции взяты с официальных страниц/App Store и могут
  отличаться в приложении. Конкурентный бенчмарк — не независимый аудит.
- Серверные роли, облачный merge, 3D/видео-медиа — внешние по отношению к текущему офлайн-ядру и требуют отдельных волн.

## 7. Источники

1. WAF 2026 Rules PDF: https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf
2. WAF Rules page: https://www.waf-armwrestling.com/armwrestling-rules/rules/
3. WAF World Championships 2026: https://www.waf-armwrestling.com/welcome-to-the-2026-world-championships/
4. WAF Classification: https://www.waf-armwrestling.com/classification/
5. Hevy Trainer: https://www.hevyapp.com/features/workout-plan-generator/
6. Boostcamp: https://www.boostcamp.app/
7. RP Hypertrophy: https://rpstrength.com/pages/hypertrophy-app
8. JuggernautAI: https://www.juggernautai.app/about
9. TrainHeroic: https://www.trainheroic.com/create/
10. TeamBuildr: https://www.teambuildr.com/features
11. Strong export: https://help.strongapp.io/article/235-export-workout-data
12. ArmProgress: https://apps.apple.com/us/app/armprogress-armwrestling-app/id6755335262
13. ArmWarrior: https://armwarrior.app/en/
14. armwrestling.app: https://www.armwrestling.app/
15. ArmBet: https://apps.apple.com/app/id1525205708
16. PMID 42741895; PMID 42204597; PMID 37588473; PMID 35528993; PMID 33996446; PMID 40030076; PMID 41696553;
    PMID 43091336; PMID 17762369; PMID 42611173; PMID 38499934; PMID 38274324; PMID 41730991; PMID 26133514;
    PMID 32917000; PMID 40059405; PMID 35523423; PMID 43118392; PMID 43114372.

## 8. Статус выполнения — волна 26.12.2026 (вечер)

Закрыто в этой волне (код + тесты; детали проверок — в конце раздела):

- **P0-1 / P1-3 — дата-центричный календарь соревнований и ICS 2.0:**
  - новый `src/engines/arm/arm-competition-calendar.engine.ts`: `ARM_KNOWN_EVENTS_2026` (WAF Worlds 2026 — 26.10–07.11.2026, Нью-Дели, `Asia/Kolkata`), `normalizeCompetitionEvents` (кап 100, дедуп id, чистка `__proto__`), `weighInWindowForEvent` (окно 24–30 ч из `WAF_2026_SNAPSHOT.rules.weighIn`, детерминированные настенные ISO без Z), `eventCountdown` (дни/недели/фаза), `buildArmCompetitionCalendar` (сортировка, предупреждения, `weighInRules`: «24–30 ч», «в ноль», «+1 категория выше»), `evaluateArmEventEntry` (WAF → `evaluateWafEligibility`: возрастные границы 14/15/16/18/19/23/40/50/60/70 и весовые классы из реального снапшота; не-WAF → `needs_review`), `buildArmCompetitionIcs`/`parseArmCompetitionIcs` (`VTIMEZONE`, `TZID`, `VTODO`/`DUE` для взвешивания, `VALUE=DATE`, CRLF-защита, round-trip, капы 100 событий/200k).
  - `src/engines/arm/arm-calendar.engine.ts`: убран хардкод «сентябрь», серия `waf_worlds` ссылается на WAF 2026 (26.10–07.11.2026, Нью-Дели); поведение/сигнатуры сохранены.
  - UI `src/ui/screens/TrainingScreen_parts/arm-competition-calendar-panel.tsx` (смонтирован в `ArmAnnualTimelineV2`, т.е. годовой экран и Про → Год): список стартов, отсчёт/фазы, окно взвешивания и правила WAF, добавление/перенос даты/удаление локальных стартов 2027+, экспорт/импорт ICS (файл ≤200 КБ), RU/EN.
- **P0-2 — весогонка / youth safety:**
  - новый `src/engines/arm/arm-weight-cut-guard.engine.ts`: `assessArmWeightCut` (гейт <18: только наблюдение врача/тренера + согласие родителей, иначе `blocked_minor`; темп >0.75%/нед взрослые и >0.5%/нед <18 → `blocked_unsafe`; запрещённые методы — сауна/баня, ограничение жидкости, диуретики, слабительные, сплёвывание, пластиковый костюм, голодание, youth-cut → `blocked_unsafe`; `caution` при 0.5–0.75%/нед), `armWeightCutRedFlagAction` (8 красных флагов → стоп и к врачу), `containsUnsafeCutAdvice`, `formatArmWeightCutGuardNote`; источники WAF 2026 PDF §1.4, ISSN 2025 PMID 40059405, Brechney 2022 PMID 35523423, Sun 2026 PMID 43118392, ACSM 1996 PMID 8926865, NATA 2011 PMID 21669104; ISSN 4.4/5.7/6.7% — только «ориентиры наблюдений, НЕ цель», пороги 0.5/0.75%/нед — практический гейт приложения, РКИ по армрестлингу нет.
  - интегрирован в `arm-calendar.engine.ts` (`cut.guard`, статусы `blocked_minor`/`blocked_unsafe` только при переданном возрасте/методах), `planWeightCut` (`arm-competition-prep.engine.ts`, аддитивные поля), `arm-builder.engine.ts` (`safetyWarnings`/`rationale`), `arm-pro-integration.engine.ts` (warnings); UI-блок «Весогонка и безопасность» в панели календаря (возраст/вес/недели, наблюдение/согласие, запрещённые методы, красные флаги, источники); source-guard `arm-safety-source-guard.test.ts` (UI/экспорт не содержат фраз-инструкций по дегидратации/сауне).
  - новые health-ключи `he_arm_force_profile_v1`, `he_arm_pain_decisions_v1` добавлены в `ARM_HEALTH_STORAGE_KEYS` (`arm-consent.ts`).
- **P1-1 — ARM-профиль силы:**
  - новый `src/engines/arm/arm-force-profile.engine.ts`: протоколы `iso_3x3` (3×3 с — сила/RFD) и `iso_3x20` (3×20 с — выносливость), 6 хватов (`pron/cup/rising/side/back/hammer`), L/R, consent-гейт, кап 600, upsert/remove/clear, `summarizeArmForceProfile` (последние/лучшие, асимметрия L/R %, тренды по дате, план vs факт `compareArmForceToTargets`), CSV/JSON build+parse (анти-инъекции, scrub `__proto__`, кап 600); дисклеймер «наблюдение/практика, не норматив», Coletta 2025 PMID 40030076 (n=9 vs 9), Gonzaga 2026 PMID 41696553 (n=17).
  - UI `arm-force-profile-card.tsx` (форма/сводка/цель-факт/экспорт CSV+JSON/импорт JSON ≤200 КБ/удаление, RU/EN) смонтирована в Про → Данные (`arm-planner-v2.tsx`).
- **P1-2 — боль/локоть/hook closed-loop:**
  - новый `src/engines/arm/arm-pain-feedback.engine.ts`: `evaluateArmPainClosedLoop` (2 разные недели ≥4/10 → `reduce_volume` + опции `swap_exercise`/`decline`; красные флаги чек-ина, `armPainMonitor` stop или live-боль ≥7 → `stop_and_doctor`; источники Melkonyan 2026 PMID 42741895 OR 2.5 exploratory, Öğümsöğütlü 2026 PMID 42204597 Level 4, Silbernagel PMM PMC9528703; «не диагноз», порог 2 нед — эвристика), `ARM_PAIN_RED_FLAGS`, consent-gated решения `he_arm_pain_decisions_v1` (кап 20, upsert, подавление повтора в ту же неделю).
  - `arm-weekly-checkin.engine.ts` сохраняет `painTiming/painRegion/redFlags` (whitelist, дедуп, старый формат без новых ключей не меняется); `arm-checkin-card.tsx` — поля «когда/где/красные флаги», панель `data-arm="pain-closed-loop"` с accept/decline/ack, сохранением выбора и источниками; `arm-plan-viewer-v2.tsx` — панель `v2-pain-feedback` с причиной/источниками и сохранённым решением.
- **P1-6 — видео-трекер (клавиатурная/числовая калибровка):** `arm-video-tracker.tsx` — числовой input px, range-слайдер с aria-valuetext, focusable canvas (стрелки ±2, Shift ±10, Home/End, Esc), px/см, ruler по центру; drag сохранён; существующие тесты зелёные.
- **P0-4 — EN-локализация и a11y (существенное расширение, частично):** реактивный RU/EN (`useLocale`) в `arm-annual-timeline-v2.tsx`, `arm-competition-calendar-panel.tsx`, `arm-force-profile-card.tsx`, новых строках `arm-checkin-card.tsx`, `arm-exercise-library-v2.tsx`, `arm-workmax-editor.tsx`, `arm-program-library-v2.tsx`, `arm-ped-ui.tsx`, `arm-annotations-panel.tsx`, `arm-ui-states.tsx` (включая `aria-label="Закрыть"/"Close"` и режимы). RU-дефолт сохранён дословно. Остаётся RU (вне объёма волны, требует EN-полей в данных/движках): контент-данные упражнений/программ (`ARM_EXERCISES`, `ARM_READY_PROGRAMS`, `arm-exercise-why/instructions/quality`), `armPedSummaryRu`/`armPedSafetyFlags` (`arm-ped-context.engine.ts`), `ARM_PED_SOURCES[].title`, rationale движка в части предложений; тексты мастер-шагов и Про-панелей целиком не переводились.
- **P0-3 / P0-5 / P1-4:** подтверждены существующие контракты и тесты (round-trip вариантов/импорта/бэкапа/restore, async Worker + stale-guard + fallback, коуч-воркспейс/импорт протокола) — зелёные в полном прогоне ARM-тестов.
- **P1-5 (медиапак ARM-упражнений):** не выполнен в этой волне — внешний лицензированный контент; поставлена отдельная автоматизация на 26.12.2026 23:55 (`/max`: фото/видео/описания к каждому ARM-упражнению + каталог по образцу ТА/ББ).
- **P2:** внешние блокеры без изменений — серверные роли/RLS/облачный merge требуют бэкенда и аккаунта (внешний блокер, локально не проверяется); 3D-анатомия/видео-анализ — отдельная тяжёлая волна; доп. языки — после полной EN-локализации.

### Проверки волны (26.12.2026, вечер)
- ARM-движок: **189 файлов / 2708 тестов passed** (3 чанка по 63 файла: 1095 + 883 + 730; forks single). После фикс-раунда ревью повторно прогнаны затронутые/смежные файлы: 11 файлов / 430 тестов + 14 файлов / 194 теста (включая UI) — passed.
- ARM UI: **108 файлов / 912 тестов passed** (20/172 forks + 43/398 + 45/342 threads). После фикс-раунда ревью повторно: 11 затронутых UI-файлов / 88 тестов + 14-файловый таргетный прогон — passed.
- Новые/расширенные тесты: `arm-competition-calendar.test.ts` (33), `arm-weight-cut-guard.test.ts` (46), `arm-force-profile.test.ts` (21), `arm-pain-feedback.test.ts` (18), `arm-calendar-weight-guard.test.ts` (10), `arm-safety-source-guard.test.ts` (2), `arm-competition-calendar-panel.test.tsx` (7), `arm-force-profile-card.test.tsx` (9), `arm-checkin-closed-loop.test.tsx` (3), `arm-pain-viewer-feedback.test.tsx` (3), `arm-video-tracker-keyboard.test.tsx` (9), `arm-ui-states-i18n.test.tsx` (2), `arm-i18n-library-workmax.test.tsx` (6), `arm-i18n-program-ped-annotations.test.tsx` (9), `arm-annual-v2.test.tsx` (+1 EN = 6).
- `npx prettier --check` по всем нашим файлам — clean; `npm run verify:apk-design` — OK (`[check-apk-markers] OK: all APK design markers in place.`); `npm run verify:apk-ci` — OK; `git diff --check` по нашим файлам — exit 0.
- `npm run type-check` (tsgo) — **EXIT 0** (после того как чужая сессия устранила свой временный TS2322 в `strength-sport/StrengthPlanCoachCard.tsx`; наши файлы ошибок не давали).
- Production-сборка: `node --max-old-space-size=4096 ./node_modules/vite/bin/vite.js build` (sync-скрипты пропущены, чтобы не перезаписывать чужой WIP `public/mediapipe/wasm/*`) — **EXIT 0** (`✓ built in 1m 28s`), PWA precache 364 entries.
- E2E: `node e2e/arm-auto-smoke.mjs` — **PASS** (`[e2e:arm] PASS: home/library/detail/fast/plan/why/analysis/export/pro/ped`); `node e2e/arm-auto-visual.mjs` — **PASS** (`overflow/console/tap checks OK`, скриншоты `C:\Users\thods\AppData\Local\Temp\arm-auto-visual-MCX4pZ`).
- Ревью (read-only) и фикс-раунд: исправлены P1 — недельные веса-цели при заблокированной сгонке (`arm-builder.engine.ts`), обход гейта заниженным `plannedRatePctPerWeek` (`arm-weight-cut-guard.engine.ts`, берётся max(план, факт)), ложная подпись пояса при Z-старте без `timezoneOffsetMinutes` (`arm-competition-calendar.engine.ts`), а также P2: RFC 5545 all-day `DTEND` (+1 день, round-trip парсера), caution-предупреждения в плане/Pro, `shareOutcomeLabel(out, locale)`, история чек-инов (свежие 5 вместо старых), проверка границ сна/веса и ошибка удаления чек-ина, EN-подписи истории/сообщений, `minHeight 44` у импорта ICS, «Понятно, к врачу» вместо «Отклонено» для stop-решения, лимит 60 стартов без молчаливой потери, RU-запятая в «известном размере» видео-трекера, `isIsoDate` для `initialFromIso`.

## 9. Волна 27.12.2026 (ночь): P1-5 + весь остаток P0–P2

Подробности медиа-каталога — `docs/ARM-EXERCISE-CATALOG-MEDIA-2026-12-27.md`.

### P1-5 — фото, видео и описания к каждому ARM-упражнению + каталог как ТА/ББ
- **Без «вариантных» чужих роликов** (первичный маппинг отклонён пользователем как технически
  неверный): `assets-src/exercise-arm-media/manifest.json` → `src/data/exercise-arm-media.ts`
  (`ARM_EXERCISE_MEDIA_MAP`, `ARM_EXERCISE_MEDIA_SOURCES`, `armExerciseMediaFor`): **167/167**;
  **20 `licensed`** — точное лицензированное демо (namnq CC0 9 / TalkToFit MIT 11; 40 постеров WebP
  378 КБ) + **147 `tech_animation`** — собственная техническая анимация-схема для каждого упражнения
  (`public/exercise-arm-media/tech/<id>.mp4` + 2 WebP; 640×640, 24 fps, 72 кадра / 3.0 с, H.264 CRF 23
  yuv420p faststart; 147 mp4 avg 77 КБ + 294 WebP, 17.26 МБ). `variant:false, exact:true` у всех,
  внешних URL в TS нет.
- Рендер: `scripts/lib/arm-animation-draw.mjs` (17 семейств кинематики, @napi-rs/canvas, детерминизм)
  + `scripts/render-arm-exercise-videos.mjs` (`--only/--force/--frames/--list/--verify/--out/--ffmpeg/
  --concurrency`); HUD: RU/EN имя, живой угол (иллюстрация, не норматив), фазы, стрелки, дуга сустава,
  подписи хват/снаряд/мышца, cue, дисклеймер «техническая анимация · не видео-съёмка и не норматив».
  Проверено выборочно по кадрам (cup, pronation, rolling thunder, side press, back drag, pinch, crush,
  лёжа на боку ER, антиротация, сплит-присед, thumb) — исправлены направление закрытия эспандера,
  отображение груза Rolling Thunder, угол ER лёжа, поза сплит-приседа.
- `scripts/build-exercise-arm-media.mjs` (`npm run build:exercise-arm-media` / `check:exercise-arm-media`):
  manifest+TS, `--posters` (licensed), `--check` (покрытие/файлы/атрибуция/notes/no-URL/синхрон TS).
- UI: `arm-exercise-media.tsx` (compact-превью + фото-пара кадров анимации или постеры licensed + кнопка
  «Показать видео-демо» с локальным `<video controls playsInline muted loop preload=metadata>` и
  fallback; бейдж «техническая анимация»/«лицензированное демо (точное)», note RU/EN, атрибуция/
  дисклеймер) встроен в `arm-exercise-library-v2.tsx` (карточки и шит).
- **Полные описания упражнений и видео (как в ББ):** `src/engines/arm/arm-exercise-guide.ts`
  (167/167 RU/EN): summary, targetMuscles, equipment/difficulty/movement, setup, 5 шагов,
  breathing/tempo/rest, 5 cues, mistakes, safety (боль/онемение → стоп и врач; <18 — под наблюдением;
  без выдуманных норм/доз), alternatives, progression, regression, sources/evidence + `video`
  (kind, description, 4 главы, whatToWatch, disclaimer); UI-блоки `ex-guide` и `guide-video-description`
  в шите детали библиотеки.
- **Полная EN-локализация каталога упражнений (P0-4):** `arm-exercises-en.ts` (167×4 EN-поля), EN-вывод
  `armExerciseWhy/Instruction/Quality(id, locale)`, библиотека реактивно RU/EN (поиск по обоим языкам).
- **Полная EN-локализация каталога программ (P0-4):** `src/data/arm-programs-en.ts` (64 программы:
  title/subtitle/description/focus/whyForWhom/tradeoffs/provenance note/tags/sessions; 47 записей
  библиотеки; 59 упражнений в программах; `ARM_MUSCLE_EN` + `ARM_TAG_EN`; шаблоны warnings/diff),
  `arm-program-library.ts` (`titleEn/descriptionEn/tagsEn`, EN-поиск), `arm-program-library-v2.tsx`
  (RU/EN реактивно, `humanizeArmText` EN-мышцы), `ArmProgramLibraryPicker.tsx`,
  `ArmProgramLibraryScreen.tsx`, баннер `libraryMeta` в `arm-planner-v2.tsx`.

### Остаток ревью/P2
- Типизация `ArmBuilderInput`: `weightCutMethods/weightCutSupervised/weightCutGuardianConsent`
  (сняты `as any` в builder/pro-integration), `ArmAutoConstructor` превью сгонки передаёт `ageYears` и
  weight-cut поля из `inputSnapshot`; тесты `arm-weight-cut-preview-2026-12.test.tsx`,
  `arm-calendar-weight-guard.test.ts`.
- `arm-video-tracker.tsx`: canvas — `role="slider"` + `aria-valuemin/max/now/valuetext` (подпись
  «Кадр для калибровки» сохранена); тест обновлён.
- `arm-competition-calendar.engine.ts`: окно взвешивания WAF-событий всегда из WAF-снапшота (24–30 ч),
  explicit `weighInWindowHours` перекрывает только не-WAF; тест.
- `arm-force-profile-card.tsx`: EN-лейбл «план vs факт» с протоколом; тест.
- `arm-checkin-card.tsx`: полная EN-локализация формы/подсказок/тренда/сообщений (RU-дефолт дословно),
  `arm-annual-model.ts` + `arm-annual-timeline-v2.tsx` — EN-блоки/rationale.
- `arm-weight-cut-guard.engine.ts` + `arm-competition-calendar-panel.tsx`: EN-поля результата
  (`labelEn/notesEn/blockedReasonsEn/warningsEn`), `ARM_WEIGHT_CUT_DISCLAIMER_EN`, `referralEn`,
  EN-источники; EN-рендер блока весогонки без кириллицы (50+ тестов).
- **P2-1 (облако/мультиустройство):** добавлен pure entity-level merge `arm-sync-merge.engine.ts`
  (LWW по сущностям, tombstone, ISO-валидация, детерминированный tie-break по `deviceId`, proto-scrub,
  кап 1000/вид, consent-гейт health-видов `checkin/pain_decision/force_profile`; 30 тестов) + реэкспорт
  из `arm/index.ts`. Транспорт/аккаунт/облачный сервер — внешний блокер (нет credentials/деплоя).
- **P2-2 (серверные роли/RLS/шеринг):** в репо есть Supabase-схема (`user_kv` + delta sync, privacy/web-push
  миграции), но нет ARM club/role таблиц/edge-функций и доступа к деплою Supabase — внешний блокер,
  локальных заглушек не добавляли.
- **P2-3 (3D-анатомия руки/видео-анализ):** отдельная тяжёлая волна (3D-модуль биомеханики уже существует
  отдельно; ARM-специфичная 3D-модель руки не делалась — без примитив-заглушек).
- **P2-4 (нутрициология/сон/состав тела в контексте плана):** ARM-движка нутрициологии нет; без
  проверенных источников/РКИ не добавляли (нутрициология уже в профильных модулях).
- **P2-5 (языки сверх RU/EN, комьюнити/рейтинги):** только после полной EN; не в этой волне.

### Проверки волны (27.12.2026)
- ARM-движок (threads, 3 чанка 64/64/63): **191 файл / 2764 теста passed** (1113 + 904 + 747).
- ARM UI (threads, 3 чанка 40/40/34): **114 файлов / 963 теста passed** (430 + 254 + 279).
- `npm run type-check` (tsgo) — **EXIT 0**; `node scripts/build-exercise-arm-media.mjs --check` —
  `CHECK OK: ARM=167, licensed=20, tech=147, sources=20`; `npx prettier --write/--check` — clean;
  `node --check` скриптов рендера — OK; `verify:apk-design` / `verify:apk-ci` — OK.
- Production Vite build (direct, без sync-скриптов) — **EXIT 0** (PWA precache 363 entries, 95.8 MiB);
  `node e2e/arm-auto-smoke.mjs` — **PASS**; `node e2e/arm-auto-visual.mjs` — **PASS**
  (`overflow/console/tap checks OK`, скриншоты `%TEMP%\arm-auto-visual-JMnQl1`).
- Медиа-файлы: 147 mp4 (avg 77 КБ, min 46 / max 111 КБ) + 294 WebP tech + 40 постеров licensed =
  17.63 МБ в `public/exercise-arm-media` (без дублирования видео каталога).

## 10. Волна 27.12.2026 (вечер): P2-1 в локальном контуре, P2-4 (источники), подсказка техники + сильные стороны, EN-хвосты

Подробный отчёт — `docs/ARM-TOP-TIER-WAVE-2026-12-27-EVENING.md`.

- **P2-1 (применение `arm-sync-merge`):** `arm-backup-merge.engine.ts` — entity-level слияние файла
  `arm-backup` с текущим Storage (6 видов сущностей, LWW, date-only → T00:00:00Z, health-consent,
  предпросмотр по умолчанию, капы хранения, откат при ошибке) + UI «Слияние с другим устройством по
  сущностям (LWW)» в `ArmBackupRestoreCard` (proTab `backup`); 26 тестов движка + 7 UI. По ревью: план
  пишется в оба ключа (`he_arm_plan_saved` + `he_arm_last_plan`, читается и обёртка `{plan}`), `built_at`
  обновляется при том же payload; заметки — health-вид (согласие ARM на устройстве); чек-ины/решения по
  боли схлопываются по неделе; legacy-варианты читаются; строгий ISO; неполный откат сообщается.
- **P2-4 (восстановление с источниками, без дозировок):** `arm-recovery-evidence.engine.ts` — 5 тем
  (сон, энергодиступность/REDs, состав тела, белок, плечо в армрестлинге) и 11 источников PMID+DOI
  (Walsh 2021, Milewski 2014, Charest 2020, Mountjoy 2023 IOC REDs, Torstveit 2023, Stellingwerff 2023
  REDs CAT2, Delany 2025, Jäger 2017, Thomas 2016, Aragon 2026, Öğümsöğütlü 2026); вкладка
  «Восстановление и питание» в `ArmKnowledgeHub` (RU/EN, поиск); 14 + 7 тестов.
- **Подсказка техники и сильные стороны:** `strongPoints?` в `ArmBuilderInput` (поддерживающий объём ×0.9,
  приоритет слабым зонам; реестр входов обновлён; дефолтные планы не меняются); `arm-technique-advisor.engine.ts`
  (hook/toproll/press по слабым/сильным зонам, мёртвым точкам, профилю силы по хватам, травмам и текущей
  технике; баллы 0–100, причины RU/EN, `recommended: null` без данных/явного перевеса, границы «не РКИ»);
  UI-карточка с «Применить» и чипами зон в Обычном мастере и Pro → Данные; 20 + 10 + 5 + 4 тестов.
  Техника уже влияла на программу (приоритет упражнений, MRV ×1.3, рабочие углы, RIR, курикулум) — теперь
  к этому добавлены сильные стороны и рекомендация техники. По ревью: нормализация алиасов
  (`normalizeArmMuscle`) для weak/strong/focus, балл текущей техники в `keep_current`, строгие числа,
  мёртвые точки из моста диагностики, снятие пересечений weak/strong в `patch`/bridge,
  `he_arm_plan_built_at` — локальная дата `YYYY-MM-DD` (было `Date.now()`).
- **EN-хвосты:** планировщик v2 (весь видимый UI, опции, подсказки, aria), viewer v2 + swap sheet
  (locale в вызовы движков, человекочитаемые подписи вместо сырых ключей), knowledge hub (оболочка),
  check-in (`noteEn` источников + исправленные EN-шаблоны тренда), annual model/timeline (`warningsEn`,
  W-недели, ISO-дата), все три карточки `arm-v3-tools`; убраны сырые `armReadyPrograms`/`adapt`, raw id в
  alt медиа и оборудование/сложность в пикере замен `ArmAutoConstructor`.
- **Гигиена:** 11 пустых `catch {}` в 9 движках → объясняющие комментарии; `ArmHeatmap` на 18 мышцах
  (`ARM_MUSCLES`, раньше 12); токены темы в `arm-hub-pick`.
- **P2-2:** `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md` — честный блокер (нет доступа к Supabase) +
  черновик SQL/RLS/RPC и инструкция ручного деплоя (не применено).
- **P2-3 / P2-5:** без изменений (внешние/отдельные блокеры: 3D-модель руки; доп. языки/комьюнити).

### Проверки волны (27.12.2026, вечер)
- ARM-движок (threads, 4 чанка по 49 файлов): **196 файлов / 2837 тестов passed** (764 + 748 + 750 + 575).
- ARM UI (threads, 4 чанка 30/30/30/29): **119 файлов / 996 тестов passed** (334 + 224 + 216 + 222);
  `exercise-arm-media.test.ts` — 4 passed.
- `npm run type-check` (tsgo) — **EXIT 0, ошибок 0** по всему проекту (в середине волны чужой WIP
  `src/engines/biomechanics/clip-edit.ts` временно давал 3 чужие ошибки; в ARM-файлах ошибок не было;
  к концу волны чужая сессия его починила). `npx prettier --check` — clean; `verify:apk-design` /
  `verify:apk-ci` — OK; `git diff --check` по нашим путям — exit 0.
- Production Vite build (direct, без sync-скриптов) — **EXIT 0**: на `--max-old-space-size=6144`
  (PWA precache 386 entries, 97.49 MiB; на 4096 после роста кодовой базы — heap-OOM);
  `node e2e/arm-auto-smoke.mjs` — **PASS** (`home/library/detail/fast/plan/why/analysis/export/pro/ped/backup-merge-preview`);
  `node e2e/arm-auto-visual.mjs` — **PASS** (`overflow/console/tap checks OK`, 78 PNG в
  `%TEMP%\arm-auto-visual-Iwo0ld`, +12 новых: `knowledge-recovery`, `standard-zones-advisor`).

## Волна 28.12.2026 (утро) — P2-2 локальный клуб/состав, P2-3 3D-анатомия руки, EN-срез, гигиена

- **P2-2 (локальный контур):** `arm-club-roster.engine.ts` (`he_arm_club_roster_v1`, роли
  `owner|coach|athlete|viewer` — только метки состава, НЕ access control; cap 100; JSON export/import
  `arm-club-roster`; merge без перетирания локальных; CSV с анти-формулами) + карточка «Клуб и состав
  (локально)» в Pro → Тренер (`arm-club-roster-card.tsx`, привязка к атлетам коуч-воркспейса, экспорт
  JSON/CSV/текст, импорт-слияние); SQL перенесён в `supabase/migrations/20261228_arm_club_server.sql`,
  **применён** в живом Supabase (версия 20261228) и расширен приглашениями/ролями/рейтингами программ
  (40 live-проверок PASS) + клиент `arm-club-server.engine.ts` и оценки в библиотеке программ.
  См. `docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md` и `docs/ARM-TOP-TIER-WAVE-2026-12-28-P2-5-MESHES.md`.
- **P2-3 (3D-анатомия руки, офлайн):** `src/data/biomechanics/arm-anatomy-map.ts` (маппинг 18 `ARM_MUSCLES`
  на группы open-anatomy, `armTechniqueAnatomyKeys`, `armAnatomyVisibleKeys`, `armAnatomyFocus`),
  обратно совместимые пропсы `BiomechanicsOpenAnatomy3D` (`visibleKeys`, `highlightedAnatomyKeys`,
  `focusTarget/focusDistance`, `badgeTitle/hintText/fallbackText/fallbackKicker`), новый
  `BiomechanicsArmAnatomy3D` (техника hook/toproll/press, сторона, пол, честная гранулярность) и
  сегмент «Справочник | 3D-анатомия» в `BiomechanicsArmwrestlingPanel` (lazy, один WebGL, dispose);
  `e2e/arm-3d-visual.mjs`. Отдельных мешей бицепса/брахиалиса/пронатора в ассете нет — подсветка на
  уровне групп; `core_anchor`/торс — текстовая пометка.
- **EN-срез:** `ArmHeatmap` полностью RU/EN (RU-дефолт дословно); `armPedHonestyLineEn` /
  `armPedSummaryEn` / `armPedSafetyFlags(ctx, locale)` и EN-выбор в `arm-ped-ui`; EN-баннер
  `libraryMeta.warnings` (количество) в `arm-planner-v2`.
- **Гигиена/ревью:** `strongPoints` ×0.9 больше не съедается округлением при MRV ≤5 (сравнение с
  расчётом без strong-фактора, tendon/humerus cap учитывают множитель); сырые id в
  `ArmDiagnosticsHub` (слабые точки → `ARM_BIOMECH.label`, источники рекомендаций → `REC_SOURCE_RU`),
  человеческие ярлыки источника пробы (`JSON|CSV|OCR/PDF|текст`) и подписей замеров; удалён
  неиспользуемый импорт и лишние default-импорты `React`; убраны дубли ключей в
  `exercise-arm-media.ts`; e2e smoke/visual расширены клуб-ростером (`club-roster`, `pro-coach-club`).
- **Правки по ревью (fix-first):** SQL-черновик — личность вызывающего только из `x-user-token`,
  RPC без `p_token`, `arm_club_members_list()` не возвращает `member_token`; 3D-сцена — служебные
  строки RU/EN (`OPEN_ANATOMY_CHROME_TEXT`, `locale`), EN-fallback с причиной; карточка клуба —
  живой список атлетов, ошибка Storage при переименовании показывается; EN-остатки в
  `arm-plan-viewer-v2` (количество + пометка про русскую локаль), подписи снаряда/pанели; надёжность
  e2e (ожидание загрузки до fallback-проверки, ошибки canvas в issues, очистка состава между темами).
- **Проверки:** движок 198 файлов / 2878 тестов passed (5 чанков по 40); UI 122 файла / 1031 тест
  passed (16+16 / 32 / 32 / 26) + biomechanics 16+21 (+42 motion-sim/i18n) + media 4; `type-check`
  EXIT 0; prettier clean; `verify:apk-design` / `verify:apk-ci` / `verify:biomechanics` OK;
  `git diff --check` 0; production Vite build EXIT 0 на heap 6144 (PWA precache 389 entries,
  97 904.09 KiB); `arm-auto-smoke` PASS (с `club-roster`); `arm-auto-visual` PASS (84 PNG, +6
  `pro-coach-club`); `arm-3d-visual` PASS (5 прогонов, 20 PNG). Подробно —
  `docs/ARM-TOP-TIER-WAVE-2026-12-28-MORNING.md`.

## Волна 28.12.2026 (день) — Supabase live (P2-2/P2-5), детальные 3D-мышцы, «Борьба за столом», гигиена

- **Supabase доступен → применено live:** `supabase/migrations/20261228_arm_club_server.sql` (версия
  `20261228` в `schema_migrations`, тот же блок в `bootstrap.sql`): `arm_club_members`,
  `arm_club_invites`, `arm_program_ratings` под RLS; 10 RPC (`arm_club_create/accept_invite/
  members_list/invite_create/invite_revoke/member_set_role/member_remove/leave`, `arm_program_rate/
  rating_summary`), личность только из `x-user-token`; исправлен живой баг ambiguous `club_id`
  (`#variable_conflict use_column`). **40 live-проверок PASS**, тестовые строки удалены.
- **P2-5 клиент:** `arm-club-server.engine.ts` + секция «Серверный клуб (Supabase)» в
  `arm-club-roster-card.tsx` (создать/инвайт/принять/состав/роль/удалить/выйти); `arm-program-ratings`
  (кэш `he_arm_program_ratings_v1` + `ArmProgramRatingBlock` в библиотеке программ); черновик SQL и
  draft-тест удалены; тесты 17 + 17 + 4 + 6.
- **Меши руки (BodyParts3D, CC BY 4.0):** `scripts/build-arm-muscles-glb.mjs` →
  `public/models/arm-muscles.glb` (120 мешей, 400 706 треуг., 9.48 МБ, 55 мышц × 2 + 5 костей × 2),
  `arm-muscle-meshes.ts`, `ArmMuscles3D` и режим «Группы | Мышцы (детально)» в
  `BiomechanicsArmAnatomy3D`; `ARM_MUSCLES_ATTRIBUTION.md`; тесты 10; e2e-режим мышц.
- **Вкладка «Борьба за столом»:** `arm-table-match.engine.ts` (детерминированные нагрузки/фазы/поза),
  `ArmWrestlingMatch3D.tsx` (стол, две руки из `arm-muscles.glb`, подсветка слабых точек по нагрузке,
  слайдеры углов, «к рабочему диапазону», старт/пауза/сброс, исход), третья кнопка
  `biomech-armwrestling-mode-match`; тесты 10 + 5; e2e-проверка сцены борьбы.
- **Гигиена/латентное:** 53 пустых `catch {}` закрыты пояснениями (`ArmAutoConstructor` 42,
  `ArmDiagnosticsHub` 11); `isArm3dDemoKind` (talktofit|brick) — единый helper в data, используется
  UI/движком/генератором `build-exercise-arm-media.mjs`; статический `arm-ui-hygiene.test.ts`.
- **Харденинг по ревью:** один owner на клуб (частичный unique-индекс + `unique_violation`);
  удаление/выход гасят активные инвайты токена; `accept_invite` — регистронезависимый код и
  корректный `v_removed := found`; рейтинги — потолок 500/программа, `limit 200` в сводке, запрет
  `__proto__`/`constructor`/`prototype` (SQL CHECK + RPC + клиент), перечитывание кэша после сети,
  честный `ok:false` при сбое Storage; в 3D-матче подсветка только на своей руке и по принципу
  max-severity, учёт `active`, удалены мёртвые refs; UI: owner-leave=0 честно сообщается, код
  инвайта нормализуется в UPPER, пометка о мужской модели в детальном режиме, локализация подписи
  выбранной мышцы.
- **Проверки:** движок 201 файл / 2938 тестов passed; UI 126 файлов / 1065 тестов passed +
  biomechanics-lab-hub 21; `type-check` EXIT 0; prettier clean; guards OK; Vite build EXIT 0 (PWA 393
  entries, 98 043.60 KiB); `arm-auto-smoke`/`arm-auto-visual` PASS (84 PNG); `arm-3d-visual` PASS
  (40 PNG: группы/мышцы/борьба); живой Supabase 51/51 проверок PASS. Подробно —
  `docs/ARM-TOP-TIER-WAVE-2026-12-28-P2-5-MESHES.md`.
- **Остаток:** языки сверх RU/EN (третий язык + полная EN глубоких RU-экранов/движковых пояснений) —
  отдельная волна/продуктовое решение; `arm-muscles.glb` без meshopt-сжатия (9.5 МБ, замер FPS/RAM на
  Android — отдельно); у приглашённых пустой `display_name`, перечня активных инвайтов в UI нет
  (гасятся при удалении/выходе); сибил-защита рейтингов ограничена потолком 500/программу.

## Волна 28.12.2026 (вечер) — весь остаток: атлеты за столом, Supabase v2, meshopt, RU/EN/ES, raycast

- **3D-сцена борьбы:** стол и **два полных атлета** из `anatomy_athlete.glb` (35 костей / 107 пучков,
  корпус/голова/руки/ноги) — `arm-match-athlete.ts`: карта ARM-мышц на пучки полного тела (включая
  `back_pressure`/`core_anchor` → спина/кор), `armMatchAthleteDrive` (наклон/боковой наклон/скрутка
  корпуса по прогрессу боя), IK борющейся руки (кисть в захвате, локоть к подушке) и второй руки
  (упор в стол); подсветка слабых точек + мышц корпуса как работающих; HUD «Корпус в борьбе»;
  `SkeletonUtils.clone`, `poseArmMatchAthlete`, тест `arm-match-athletes.test.tsx` (8).
- **Supabase v2 (live):** миграция `20261228_arm_club_server_v2.sql` (bootstrap синхронизирован) —
  `is_self/caller_role` в `arm_club_members_list`, `arm_club_invites_list`, имя при `accept_invite`
  и `arm_club_set_display_name`, лимиты оценок 20/час и 100/сутки (`arm_rating_events`), allowlist
  `program_id`; 73 live-проверки PASS, тестовые строки удалены (0/0/0/0); UI: owner-действия только
  owner'у (по клубу строки), секция активных приглашений (owner/coach), coach создаёт
  `athlete/viewer`, локальные даты, RU/EN/ES-ошибки; после ревью — advisory-lock'и
  member→program в `arm_program_rate`, CHECK `program_id` как `NOT VALID`; миграция пере-применена
  live, гонка 30 параллельных RPC → ровно 20 accepted / 10 `rate_limited`.
- **meshopt:** `arm-muscles.glb` 9.48 МБ → **2.39 МБ** (`EXT_meshopt_compression` +
  `KHR_mesh_quantization`, без потерь мешей/треугольников), `MeshoptDecoder` в `ArmMuscles3D`,
  тест `arm-muscles-glb.test.ts` (4).
- **Языки ARM — RU / EN / ES (испанский):** `src/data/arm-i18n.ts` (`ArmLang`, `he_arm_lang_v1`,
  `armL/armLocalize/armPick/armLDeep`, шаблонные ключи `{0}`, вложенный перевод аргументов, приоритет
  UI над движком, prototype-safe словарь, шаблоны ≥2 букв + цифровые однобуквенные), словари
  `src/data/arm-i18n/{en,es}/` (20 партиций × 2: `ui-01…07`, `eng-01…12` — все 192 файла движка ARM,
  `catalog-01` — 47 имён упражнений + 11 целевых мышц каталога), **EN 10 866 / ES 11 037** уникальных
  ключей, паритет-тест `arm-i18n-parity.test.ts` (в т.ч. все 167 имён и 51 мышца каталога EN/ES);
  тумблер `arm-locale-toggle.tsx` (RU/EN/ES); переведены все ARM UI-экраны (кроме 4 файлов чужого
  WIP — см. остаток), имена упражнений в плане/конструкторе/библиотеке через `armLocalize`,
  `arm-labels-ru.ts` ES-осведомлён; рендер-тесты EN/ES по группам экранов (8 файлов).
- **Raycast-клик:** `arm-muscle-pick.ts` + `arm-muscle-pick.test.ts` (5, проверка visible по предкам) —
  выбор мышцы лучом без WebGL.
- **Проверки:** движок 203 файла / 2971 тест; UI 136 файлов / 1157 тестов + biomechanics-lab-hub 27;
  `type-check` EXIT 0; prettier clean (122 файла); guards OK; Vite build EXIT 0 (до доработок ревью;
  после — бандлинг завершён, шаг PWA-плагина прерван нехваткой RAM); e2e smoke/visual/3d PASS.
- **Остаток:** 4 ARM-файла с чужим незакоммиченным WIP (`ArmDiagnosticsHub.tsx`,
  `ArmliftingDiagnosticsHub.tsx`, `arm-hub-panels.tsx`, `arm-hub-tabs1.tsx`) не локализованы —
  применить после коммита их сессии; не-ARM экраны в ES показывают RU (глобальный `Locale` не
  расширялся); `meshoptimizer` для сборки GLB берётся из `node_modules` (в `package.json` не заявлен);
  FPS/RAM на физическом Android не измерялись. Подробно — `docs/ARM-TOP-TIER-WAVE-2026-12-28-EVENING.md`
  (§8 — доработки по независимому ревью: i18n-ядро/каталог, ES-хвосты, клуб по клубам, SQL-locks).

## Волна 29.12.2026 (утро) — остаток без локализации + контроль роста Supabase

- **Клуб:** coach удаляет `athlete/viewer` в UI (как `arm_club_member_remove`); смена роли — owner;
  тест `arm-v3-club-roster.test.tsx` (25).
- **3D:** текстуры gltf освобождаются на unmount (`collectMaterialTextures` → dispose в cleanup и в
  ветке «размонтирован до загрузки») в `ArmWrestlingMatch3D.tsx` и `ArmMuscles3D.tsx`.
- **meshopt:** `meshoptimizer ^0.18.1` закреплён в `devDependencies` (`package.json` + lock).
- **Supabase (ретенция, live):** миграция `20261229_arm_club_rating_retention.sql` (v2.1) — индекс
  `arm_rating_events(created_at)`, глобальная чистка событий старше 2 суток в `arm_program_rate`
  (после advisory-lock'ов), чистка истёкших неиспользованных инвайтов в `arm_club_invite_create`;
  замер: БД 23 MB, ARM-таблицы ≈232 kB, счётчики 0/0/0/0; живой тест ретенции 9/9 PASS; версия
  `20261229` в `schema_migrations`; `arm-club-roles-sql.test.ts` — 34.
- **Проверки:** `tsgo` EXIT 0; движок 203 файла / 2976 тестов; UI 138 файлов / 1168 тестов;
  guards OK; prettier clean; production Vite build **EXIT 0** (`built in 10m 8s`, PWA precache
  426 entries / 101 935.08 KiB, `sw.js` сгенерирован); e2e `arm-auto-smoke`/`arm-auto-visual` (84 PNG)/
  `arm-3d-visual` (40 PNG) — PASS. Подробно — `docs/ARM-TOP-TIER-WAVE-2026-12-28-EVENING.md` §9.

## Волна 29.12.2026 (день) — локализация 4 оставшихся ARM-файлов (EN/ES)

- **Партиции словарей** `ui-08` (`arm-hub-tabs1.tsx`, 149 записей), `ui-09` (`arm-hub-panels.tsx`, 144),
  `ui-10` (`ArmDiagnosticsHub.tsx`, 128), `ui-11` (`ArmliftingDiagnosticsHub.tsx`, 345) в
  `src/data/arm-i18n/partitions.json`, новые `en/es/ui-08…ui-11.ts`, подключены в `en/index.ts`/`es/index.ts`;
  уникальных ключей **EN 11 505 / ES 11 676** (+639 на язык).
- **Файлы:** `armL`/`useArmLang` во всех 4 файлах; композитные строки движков переводятся по частям
  (`armliftCorrectionTitle`, `armliftCorrectionSource`, `armliftSpecFocusLocalized`,
  `armDiagNextActionsSummaryI18n`, `armRecSummaryLine`, `armPainNoteText`); подписи табов и WAF-класс
  `М-/Ж-` → `M-/F-`; RU-вывод байт-в-байт. `ArmPanelHeader` (`BiomechanicsArmPanelShared.tsx`) — на ARM-языке.
- **Тест:** `biomechanics-armwrestling-en.test.tsx` (4) — вкладка «Армрестлинг» биомеханики в EN/ES без
  кириллицы (закрыт пункт итерации 18 биомеханики; ARM-коммит `1acfff5e3` перевёл панель на ARM i18n).
- **Проверки:** parity 4 passed; целевые сьюты 10 файлов / 148 тестов passed; `npm run type-check` exit 0;
  prettier clean; `verify:apk-design`/`verify:biomechanics` OK; EN/ES DOM-сканы: ArmLift 4/4 вкладки — 0,
  ArmDiag 4/6 — 0. Остаток: `arm-hub-tabs2.tsx:825` (`mvVector.note` без `armL`), RU-only `OrthoScreenCard.tsx`.
  Подробно — `docs/ARM-I18N-WAVE-2026-12-29.md`.
