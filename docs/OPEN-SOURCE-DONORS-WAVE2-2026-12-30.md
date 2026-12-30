# Открытые доноры — волна 2 (30.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** каталог-исследование (волна 2); план-остаток перенесён в MASTER-PLAN §3 (D-серия).
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> **Задача:** расширить и углубить список open-source доноров BodyBuildHealth (аналоги сервисов и приложений),
> разобрать открытый код/документацию и вытащить конкретные фичи, UX-паттерны и алгоритмы для внедрения.
> **Позиция пользователя:** копирование разрешено, лицензия не барьер. Лицензии и звёзды всё равно фиксируем
> (для трассируемости), чужие логотипы/бренды в UI не используем, медицинские факты/пороги берём только с источником.
> **Это волна 2, волна 1 не дублируется:** каталог `docs/OPEN-SOURCE-DONORS-2026-12-30.md` (39 репозиториев,
> 12 категорий) и отчёт `docs/DONORS-WAVE-2026-12-30.md` (паспорт Open Food Facts, рекорды по диапазонам повторов).
> Отложенные кандидаты волны 1 (AI-коуч BYOK/Ollama, MCP-сервер, PaddleOCR/RapidOCR, Health Connect/Apple Health,
> ExerciseDB-медиа, Lighthouse/axe-core, uPlot) здесь не повторяются как новые — §13 их только дополняет.
> **Метод (30.12.2026):** GitHub Search API — 62 поисковых запроса (`search/repositories`, `per_page=10`, `sort=stars`,
> `fork:false archived:false`), карточки 25 репозиториев через REST `repos/{owner}/{repo}`, деревья файлов
> `git/trees/HEAD?recursive=1` (7 репозиториев), README/доки/исходники через `raw.githubusercontent.com`.
> Звёзды и лицензии — как их отдал GitHub API на 30.12.2026; «—» в колонке лицензии = GitHub лицензию не увидел.
> **Новых репозиториев в таблицах: 105** (уникальные ссылки GitHub в этом документе).
> **Разбор кода:** §12 (5 разборов: unstrap, SparkyFitness, Mealie, medTimer, Smooth-app + Veganify).
> **Топ-10 кандидатов следующей волны:** §13. **Честные пометки:** §14.

## 1. Армрестлинг, стронгмен, грип, тяжёлая атлетика, пауэрлифтинг-мит

> Честно: по армрестлингу открытых доноров на GitHub практически нет (0–1★, часто без лицензии); наш модуль
> `src/engines/arm/**` (frozen) закрывает больше, чем все найденные вместе. Ниже — что есть и что из этого годится как идея.

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [pavelmetalarm/armwrestling_training_planner](https://github.com/pavelmetalarm/armwrestling_training_planner) | Apache-2.0 | 0 | Планировщик/учёт тренировок армрестлера (Shell) | ARM-модуль шире: `arm-builder.engine.ts`, `arm-periodization.engine.ts`, `arm-weekly-checkin.engine.ts`, `arm-start-reaction.engine.ts`, `arm-contest-sim.engine.ts`, `arm-table-*.engine.ts`, `arm-rulebook.ts`. Брать нечего |
| [semigalian/ready-go](https://github.com/semigalian/ready-go) | — | 0 | Тренажёр реакции старта: случайные звуковые сигналы, настраиваемые интервалы (TS) | Есть `arm-start-reaction.engine.ts`, `arm-start-strap.engine.ts`. Идея: рандомные аудио-сигналы в стартовом тренажёре ARM |
| [waynebridgeman/ReadyGo](https://github.com/waynebridgeman/ReadyGo) | — | 0 | Reaction/referee training (HTML) | Есть `arm-rulebook.ts`, `arm-foul-risk.engine.ts`, `arm-rulebook-simulation.engine.ts`; новых идей нет |
| [MTsyvian/ArmWrestling-Training-Generator-App](https://github.com/MTsyvian/ArmWrestling-Training-Generator-App) | — | 1 | Учебный генератор тренировок (Java) | Ценности нет: генератор у нас в `arm-builder.engine.ts` / `arm-exercise-selector.engine.ts` |
| [Strength-Notes/StrengthNotes](https://github.com/Strength-Notes/StrengthNotes) | GPL-3.0 | 3 | PL + ТА + стронгмен (JavaScript) | Стронгмен у нас: `strength-sport-sm-stone-fatigue.engine.ts`, `strength-sport-sm-carry-path.engine.ts`, `strength-sport-sm-log-diameter.engine.ts`, `strength-sport-sm-hold.engine.ts`, `strength-sport-sm-tyre.engine.ts`, `strength-sport-strongman-attempts.engine.ts` (frozen). У нас шире |
| [zackary-clark/strongman-tracker](https://github.com/zackary-clark/strongman-tracker) | — | 2 | React/Apollo-клиент трекера стронгмена | Идея дневника покрыта `strength-sport-sm-diary.engine.ts`, `strength-sport-sm-storage.engine.ts` |
| [VitoMinheere/flutter_grip_trainer](https://github.com/VitoMinheere/flutter_grip_trainer) | GPL-3.0 | 0 | Вариации и прогрессии тренировки хвата (Flutter) | Есть `strength-sport-grip.engine.ts`, `strength-sport-sm-grip-calibration.engine.ts`, `arm-grip.engine.ts`, `arm-grip-protocol.engine.ts`, `arm-coc-ladder.engine.ts`; идея «лестницы» уже покрыта |
| [bluebelmont/grip-trainer-web](https://github.com/bluebelmont/grip-trainer-web) | — | 0 | B.I.G Hang Timer 2.0 — PWA для виса | Идея таймера виса: `WorkoutTimersPanel.tsx` + `federation-grip-mobility.engine.ts`; отдельный экран не нужен |
| [FCTanner/grip_intervals](https://github.com/FCTanner/grip_intervals) | — | 0 | R-таймер интервалов для hangboard | То же, что и выше |
| [Aadarsh-T/oly-companion](https://github.com/Aadarsh-T/oly-companion) | MIT | 0 | ТА-компаньон для Hevy: weak-link (окна 8/12/52 нед), зоны интенсивности против таблицы Прилепина, Sinclair по 4-нед. блокам, «следующая сессия» в реальных блинах, make rate | Есть `strength-sport-ta-norms.engine.ts`, `strength-sport-ta-weak-cause.engine.ts`, `strength-sport-ta-imtp.engine.ts`, `strength-sport-ta-inol.engine.ts`, `strength-sport-ta-ratios.engine.ts`, `strength-sport-ta-forecast.engine.ts`, `strength-sport-ta-meet-strategy.engine.ts`, `strength-sport-ta-simulator.engine.ts`, `strength-sport-ta-v5.engine.ts` (frozen). Идея: доля удачных попыток (make rate) — проверить `strength-sport-attempt-log.engine.ts` при следующем окне strength-sport |
| [euanwm/OpenWeightlifting](https://github.com/euanwm/OpenWeightlifting) | BSD-3-Clause | 43 | Открытая база результатов тяжёлой атлетики (Go, сайт) — аналог OpenPowerlifting для ТА | У нас `openpowerlifting-import.engine.ts` (только PL). Идея: источник истории ТА — только вне frozen-модулей |
| [dcmshi/oly-program-generator](https://github.com/dcmshi/oly-program-generator) | MIT | 0 | Генератор ТА-программ (Python) | Покрыто `strength-sport-ta-*`; нового нет |
| [sebastianpantin/attempt-planner](https://github.com/sebastianpantin/attempt-planner) | MIT | 0 | Monte-Carlo подбор попыток на соревнованиях (Rust/WASM): оценка максимумов по прошлым митам, day form (2 разброса примерно по 3% + корреляция 0.4), strength-miss vs technical-miss (логистическая кривая), 20 000/1 000 000 симуляций, bomb-out риск, поиск плана под цель/риск, реплан после каждой попытки, правила IPF (2.5 кг, не легче штанги, тяжелее после удачной) | Есть `strength-sport-attempts.engine.ts`, `strength-sport-attempt-log.engine.ts`, `strength-sport-contest-simulator.engine.ts`, `periodization-meet-pct.engine.ts`, `pl-meet-registry.engine.ts` (frozen). Идея — вероятностный «шанс цели / bomb-out» и реплан по факту попытки; сильный кандидат на следующее окно strength-sport, не в этой волне |
| [allyxzs/ara1713](https://github.com/allyxzs/ara1713) | MIT | 0 | Локальный планировщик попыток (TS, EN/PT/ES) | То же; идея-минимум |

## 2. Тело: замеры, вес, фото прогресса

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [oliexdev/openScale](https://github.com/oliexdev/openScale) | GPL-3.0 | 2 773 | Вес + 22 метрики тела, Bluetooth-весы (Kotlin) | Есть `body-composition.engine.ts` (Navy BF `estimateBF_Navy`, `calcFFMI`, `calcBMI`, `projectWeight`), `body-measurements-modal.tsx` (талия, грудь, шея, предплечья/бёдра/икры L-R), `MeasurementRatios.tsx`, `weight-photo-store.ts`. BLE-весов нет и не тянем |
| [matthiasn/lotti](https://github.com/matthiasn/lotti) | GPL-3.0 | 1 218 | Хьюмик: привычки, задачи, замеры тела, дневные заметки (Flutter) | Есть `ProfileHabitsCard.tsx`, `gamification.full.ts`, замеры тела, `NotesScreen.tsx`. Новых идей нет |
| [QuantumPhysique/trale](https://github.com/QuantumPhysique/trale) | AGPL-3.0 | 266 | Трекер веса с прогнозом (Flutter) | Прогноз веса уже есть: `projectWeight` в `body-composition.engine.ts`, `predictive-analytics.engine.ts`, `WeightDiary` |
| [devanymoe/fitpic-backend](https://github.com/devanymoe/fitpic-backend) / [fitpic-frontend](https://github.com/devanymoe/fitpic-frontend) | — | 8 / 5 | FitPic: фотографии прогресса «в одинаковых условиях» (React Native) | Есть `PhotoTimeline` в `StudioWeeklyExtras.tsx` (ключ `he_body_photos_v1` в `StudioRecoveryMetabolicSection.tsx`) и `WeightDiary/PhotoTimeline.tsx`. Идеи: 3 слота (спереди/сзади/сбоку), календарь дней с фото, сравнение двух дат бок о бок, time-lapse — §12.2 |
| [drakmanga/BodyTrack](https://github.com/drakmanga/BodyTrack) | MIT | 1 | Self-hosted замеры: вес, конфигурируемые метрики, графики, фото, мультипрофиль | Идея: конфигурируемые метрики + мультипрофиль (у нас поля фиксированные, профиль один) |
| [pkirilin/food-diary](https://github.com/pkirilin/food-diary) | AGPL-3.0 | 31 | Web-приложение: питание + вес (TS) | Покрыто `NutritionDiary.tsx` + `WeightDiary` |
| [cihadaydemir/prorgress-tracker](https://github.com/cihadaydemir/prorgress-tracker) | — | 1 | Фото трансформации + вес + обхваты | Покрыто `PhotoTimeline` + `body-measurements-modal.tsx` |
| [Ksushik/FitME](https://github.com/Ksushik/FitME) | MIT | 1 | Калории, упражнения, программы, замеры, фото (Flutter) | Покрыто студиями и дневниками; новых идей нет |

## 3. Лаборатория и анализы крови

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [ashugaev/bloodboy-biomarkers-tracker](https://github.com/ashugaev/bloodboy-biomarkers-tracker) | AGPL-3.0 | 26 | Трекер анализов: PDF drag-and-drop + встроенный PDF-viewer, любые биомаркеры и единицы, авто-конвертация единиц, «аномалии» (сильные колебания между тестами), IndexedDB, сохранённые фильтры таблицы, бэкап в Google Drive (`latest/`, `history/YYYY/MM/`, manifest) | Есть `labs.engine.ts`, `lab-norms.engine.ts`, `lab-trend.engine.ts`, `biomarker-regex-engine.ts`, `pdf-parser.engine.ts`, `lab-diary.engine.ts`, `lab-code-bridge.ts`, `LabsScreen_parts/*` (`LabsResults`, `LabsOverview`, `LabsInvestigations`, `ExtendedLabsTab`, `LabsSchedule`, `lab-trend-visuals.ts`). Идеи: сохранённые фильтры таблицы результатов; фильтр «сильные колебания между тестами» в `lab-trend.engine.ts`; просмотр PDF-бланка рядом с результатами |
| [csxiaoyaojianxian/BloodTestReportOCR](https://github.com/csxiaoyaojianxian/BloodTestReportOCR) | Apache-2.0 | 34 | OCR общего анализа крови (китайские бланки) + разбор (Python) | У нас Tesseract + `ocr-preprocess.ts` + `biomarker-regex-engine.ts`; алгоритмы под китайские таблицы к нашим бланкам не применимы |
| [andrii1812/blood-test-ocr](https://github.com/andrii1812/blood-test-ocr) | MIT | 5 | Оцифровка бумажных анализов в SQLite (TS) | Идея пайплайна «скан -> БД»; у нас IndexedDB/localStorage |
| [kolstr/thyroid-level-tracker](https://github.com/kolstr/thyroid-level-tracker) | — | 2 | Локальный трекер гормонов щитовидной железы | Частный случай общих панелей: `lab-norms.engine.ts` + `LabsScreen_parts/ExtendedLabsTab.tsx` |
| [bhansconnect/lifeblood](https://github.com/bhansconnect/lifeblood) | BSD-3-Clause | 3 | Анализ и трекинг анализов крови во времени (Reason) | Идеи не новые |

## 4. Добавки, лекарства, напоминания о приёме

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [Futsch1/medTimer](https://github.com/Futsch1/medTimer) | MIT | 706 | Напоминания о лекарствах: гибкие расписания (перерывы, дни недели, интервалы в окне дня), weekend mode, snooze (в т.ч. по геолокации), доп. дозы «на лету», alarm-уведомления, контроль остатка упаковки и срока годности, подтверждение/отклонение приёма -> история (график/таблица/календарь), CSV-экспорт истории, JSON-бэкап, теги/фильтры | Есть `src/core/support-reminders.ts` (слоты, primary/smart, ID 43000–43005), `src/core/reminders.ts`, `src/engines/notification-engine.ts`, `SupportScreen_parts/SupplementComplianceCard.tsx`, `SupportDiaryView.tsx`, `support-diary-logic.ts`, `src/engines/studios/supplement-timeline.engine.ts`, `supplement-compliance.engine.ts`. По grep нет: остаток/«заканчивается», срок годности, weekend mode, snooze, интервал в окне дня, календарь приёма — §12.4 |
| [situerte37/open-supplement-studio](https://github.com/situerte37/open-supplement-studio) | AGPL-3.0 (код) / CC BY-NC-SA 4.0 (данные) | 1 | Браузерный «верстак» добавок: 171 нутриент, 24 «лестницы» биодоступности форм, MILP-солвер (YALPS) под цели, 5-мерный Stack Score, расписание 3x8, правила хранения (холодильник/нельзя), 28 взаимодействий с лекарствами, 6 противопоказаний, share-URL со снятием приватных данных | Есть `SupportScreen_parts/*` (`SupportBioavailability.tsx`, `SupportInteractionsView.tsx`, `SupportAnalogCalculator.tsx`, `supportProtocol*.tsx`), `support-hub-*.engine.ts`, `biostack-*.ts`, `stack-optimizer.engine.ts`, `src/engines/support-plan/**`. Идеи: визуальная «лестница биодоступности» форм и 3x8-полоса расписания приёма; их данные (CC BY-NC-SA) не берём без проверки первоисточников |
| [magikh0e/ha-medication-reminder](https://github.com/magikh0e/ha-medication-reminder) | MIT | 51 | Интеграция Home Assistant: учёт доз + companion-напоминания | Не актуально; у нас свои напоминания + `ProfileScreen_v2/WebPushCard.tsx` |
| [gillesheinesch/sms-medication-reminder](https://github.com/gillesheinesch/sms-medication-reminder) | MIT | 7 | SMS-напоминание в фиксированное время | Не актуально (офлайн-first) |
| [chrissmithphd/longevity-stack-tracker](https://github.com/chrissmithphd/longevity-stack-tracker) | — | 0 | Longevity-стек: важность добавок, Zone 2/VO2max | Идея «рейтинг важности» стека; факты долголетия — только через evidence-контур |
| [dimitrimckay/the_stack](https://github.com/dimitrimckay/the_stack) | — | 1 | HTML-трекер пептидов/добавок | Ничего нового |

## 5. Вода и гидратация

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [2d-inc/WaterTracker](https://github.com/2d-inc/WaterTracker) | MIT | 36 | Трекер воды (Dart) | Есть цель воды `water-target.ts` (`resolveWaterTargetMl`, источники plan/profile/custom/fallback), `planner-water-timeline.ts`, `hydration.engine.ts` (Na/K/Mg и K/Na), запись воды из FAB (тесты `native-fab-web-water`). Идея: напоминание «пить» по интервалу + серия дней (в `src/core/reminders.ts` сейчас вес/еда/тренировка, воды нет) |
| [sinansonmez/WaterTracker](https://github.com/sinansonmez/WaterTracker) | MIT | 33 | Android-трекер воды с ежедневным напоминанием (Kotlin) | То же |
| [SteveLeungYL/WaterTracker](https://github.com/SteveLeungYL/WaterTracker) | MIT | 19 | SwiftUI/SwiftData, HealthKit + CloudKit | То же; синк с HealthKit — вне веб-контура |
| [Yigtwxx/WaterPulse](https://github.com/Yigtwxx/WaterPulse) | MIT | 6 | Кросс-платформенный трекер воды, «умные» напоминания, FastAPI + PostgreSQL | Идеи UI-напоминаний; не нужен сервер |
| [demonbazillionz/aqora](https://github.com/demonbazillionz/aqora) | GPL-3.0 | 4 | Приватный Android-трекер воды | Ничего нового |
| [AnukarOP/Water-Reminder-desktop-app](https://github.com/AnukarOP/Water-Reminder-desktop-app) | MIT | 4 | Десктоп-напоминание о воде с настраиваемым интервалом | Идея: интервал напоминаний в `reminders.ts` |

## 6. Сон, HRV, восстановление, нагрузка

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [sayed0am/unstrap](https://github.com/sayed0am/unstrap) | Apache-2.0 (README: MIT или Apache-2.0 на выбор) | 86 | Локальный Android-компаньон для Amazfit Helio Strap: Recovery, Energy (body battery), Body signals, Skin temp, SpO2, дыхание, сон (стадии, score, SRI), TRIMP/Strain/Form, VO2max; «sentences first, numbers second», «one tap to the why» | Есть `readiness.engine.ts` (сон + качество + пробуждения + хронотип + HRV ratio), `pro/hrv-baseline.engine.ts` (lnRMSSD, SWC, CV), `strength-sport-hrv.engine.ts`, `sleep-facts.engine.ts` (`cumulativeSleepDebt`, `computeSleepRegularity` — круговое СКО + social jetlag), `sleep-correlation.engine.ts`, `sleep-integration.engine.ts`, `evening-sleep.engine.ts`, `recovery-budget.engine.ts`, `recovery-optimization.engine.ts`, `recovery-techniques-encyclopedia.engine.ts`, `StudioRecoveryMetabolicSection.tsx`, `SleepDiary.tsx`. Чего нет (идеи unstrap): персональный baseline median/MAD + dead zone + z->score, learning phases, body-signal Watch/Alert (не диагноз), Energy/body battery, SRI по минутным слотам, sleep balance, TRIMP/Strain/Form (Banister у нас в `lms/cardio-pmc.engine.ts`). Разбор — §12.1 |
| [Aura-healthcare/hrv-analysis](https://github.com/Aura-healthcare/hrv-analysis) | GPL-3.0 | 466 | Python-пакет анализа HRV (временная/частотная области) | У нас только lnRMSSD/SWC/CV в `pro/hrv-baseline.engine.ts`; идеи метрик (RMSSD, pNN50, LF/HF, Пуанкаре) — ориентир для расширения, числа только с источниками |
| [rhenanbartels/hrv](https://github.com/rhenanbartels/hrv) | BSD-3-Clause | 213 | Python-пакет HRV (Jupyter) | То же |
| [JanCBrammer/OpenHRV](https://github.com/JanCBrammer/OpenHRV) | LGPL-2.1 | 186 | HRV-биофидбек с нагрудным ремнём (дыхание по ритму) | Идея: «дыхательная пауза» в студии восстановления без камеры/железа |
| [Vic-41148/somn](https://github.com/Vic-41148/somn) | GPL-3.0 | 34 | Android-трекер сна: умные будильники, сонар, аналитика, без облака | Идея: «умное окно пробуждения» в `evening-sleep.engine.ts` / `SleepDiary` |
| [riyadmondol2006/WakeNudge](https://github.com/riyadmondol2006/WakeNudge) | Apache-2.0 | 22 | Будильник с миссиями (математика, QR, NFC, шаги, приседания) | Идея для геймификации утренних привычек (`gamification.full.ts`) |
| [oaeide/hello-sense-server](https://github.com/oaeide/hello-sense-server) | MIT | 23 | Self-hosted сервер для Hello Sense (сон) | Не актуально |
| [wjwhitmire/pulse](https://github.com/wjwhitmire/pulse) | MIT | 2 | Local-first тренировки + восстановление: импорт GPX/FIT/Apple Health/Strava/Whoop, load, HRV, сон, сила | Идея: импорт Whoop-экспорта (как `cardio-import.engine.ts` для FIT/TCX/GPX) |
| [immohann/pulsewell](https://github.com/immohann/pulsewell) | MIT | 0 | Local-first recovery/strain/sleep (TS) | То же, что unstrap, но проще; отдельно не нужен |

## 7. Осанка, мобильность, реабилитация, ЛФК

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [allenv0/AirPosture](https://github.com/allenv0/AirPosture) | MIT | 1 070 | AirPods как «постуральный коуч» (Swift, нативно) | Модуля `posture` в коде нет (grep по `src` — 0 файлов). Нативно не переносится; идея: таймер-напоминание «сядь ровно» в студии «Суставы» |
| [monolesan/fix-posture](https://github.com/monolesan/fix-posture) | MIT | 205 | Веб-эксперимент: PoseNet/ML5 размывает экран при плохой осанке | Камера/TF.js — CV-модуль frozen, новый ML-стек не тянем; идея та же (напоминание без камеры) |
| [Haimantika/plank-posture](https://github.com/Haimantika/plank-posture) | MIT | 97 | AI-тренер планки (Python, CV) | Справочно (CV frozen) |
| [twixupmysleeve/Posture](https://github.com/twixupmysleeve/Posture) | — | 70 | Pose-фидбэк по осанке в упражнениях (Python) | Справочно (CV frozen) |
| [EBranosley/PhysicalTherapist_app](https://github.com/EBranosley/PhysicalTherapist_app) | — | 1 | PT web: планы мобильности, прогресс пациента, назначения терапевта | Есть `mobility-assessment.engine.ts`, `mobility-protocol.engine.ts`, `stretch-session.engine.ts`, `arm-rehab.engine.ts`, `return-to-training.engine.ts`, `pain-insights.engine.ts`; роль коуча/пациента — `coach/*`, `role-view.engine.ts` |
| [itzsid/physical-therapy](https://github.com/itzsid/physical-therapy) | — | 0 | ЛФК-программа: интерактивная анатомия + 4-недельные программы (TS) | Идея: 4-недельный шаблон ЛФК в `StudioJointsExtras.tsx` / `joint-report.engine.ts` |
| [Frecuenza/agua-workout-yoga-stretch](https://github.com/Frecuenza/agua-workout-yoga-stretch) | MIT | 3 | Плеер рутин (йога/стретчинг/мобильность): шаги «время или повторы» (никогда оба), полноэкранный плеер с TTS, отдых между рутинами, статистика (streak, 7-дневный график), CSV import/export рутин, image-only режим | Есть `mobility-protocol.engine.ts`, `stretch-session.engine.ts`, `warmup-joints.engine.ts`, `orthopedic-load-engines.ts`, `federation-grip-mobility.engine.ts`, `arm-mobility.engine.ts`, `armlift-mobility.engine.ts`, `joint-symptom-log.ts`, `StudioJointsExtras.tsx`; идеи: шаги «время/повторы» + TTS-озвучка + CSV-импорт/экспорт + streak — §13 (№10) |

## 8. Таймеры: отдых, интервалы, HIIT

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [a-mabe/OpenHIIT](https://github.com/a-mabe/OpenHIIT) | MIT | 123 | Интервальный таймер (Flutter): неограниченные конфиги, save/load, экспорт/импорт конфигов, цветовое кодирование, подписи упражнений на экране, аудио/визуальные сигналы каждого перехода | Есть `WorkoutTimersPanel.tsx` (B1 пилюля отдыха, B2 интервальный табата/EMOM, B3 часы сессии), `TimersTab.tsx`, `CardioSessionTimer.tsx`, `SRCBBScreen_parts/session-player/RestTimerViews.tsx`, `ItemCountdownTimer.tsx`, `cardio-interval-presets.engine.ts`, `combat-round-timer.ts` + `cb-round-timer.tsx`, `goal-timer-checklist.engine.ts`, `TempoPacerV2`. Идеи: сохранение/загрузка своих пресетов таймера, экспорт/импорт, подписи упражнений в интервалах, цветовые коды, звук/вибро на переходе — §13 (№7) |
| [blockbasti/just_another_workout_timer](https://github.com/blockbasti/just_another_workout_timer) | MIT | 169 | Сборка, тайминг и трекинг тренировок (Flutter) | Идея: «собрать тренировку из таймеров» — частично `TimersTab.tsx` / конструктор |
| [Kaiji-Z/workout-timer](https://github.com/Kaiji-Z/workout-timer) | MIT | 28 | Таймер отдыха между подходами + 870 упражнений + AI-план (Flutter) | Каталог упражнений v2 (897 записей) и таймер отдыха уже есть |
| [JosephDoUrden/SetTimer](https://github.com/JosephDoUrden/SetTimer) | MIT | 13 | Минималистичный таймер подходов/интервалов | Покрыто `RestTimerPill` |
| [amanvermanbd11111/Advanced-Workout-timer](https://github.com/amanvermanbd11111/Advanced-Workout-timer) | MIT | 8 | Таймер с голосом, пресетами и статистикой (Flutter) | Идея: голосовые счёты (TTS) и пресеты |

## 9. Рецепты, meal planning, покупки, запасы продуктов

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [mealie-recipes/mealie](https://github.com/mealie-recipes/mealie) | AGPL-3.0 | 14 331 | Self-hosted менеджер рецептов + meal planner + список покупок (Vue/REST): импорт рецепта по URL (schema.org JSON-LD без AI, AI-компилятор опционален), meal planner (в т.ч. правила), список покупок с секциями/лейблами, cookbooks, масштаб рецепта в списке, нутриенты на порцию (11 полей `Nutrition`) | Есть `RecipesTabModern.tsx`, `diary/RecipeCreateModal.tsx`, `diary/RecipeComponentsList.tsx`, `diary/IngredientRowsEditor.tsx`, `diary/recipe-to-diary.ts`, `IndividualPlan/recipe-engine.ts` (`decomposeRecipe`, `scaleComponentAmount`, `CookProfile`), `meal-plan-engine.ts`, `planner-*.ts`, `data/recipe-db-p*.ts`; список покупок: `shopping-list.engine.ts` (`SHOPPING_CATEGORIES`), `ShoppingListPanel.tsx`, `diary/shopping-list.ts`, `planner-grocery-smart.ts`. Взять: JSON-LD-импорт рецепта, правила meal-plan, объединение/масштаб позиций — §12.3 |
| [TomBursch/kitchenowl](https://github.com/TomBursch/kitchenowl) | AGPL-3.0 | 3 970 | Self-hosted список покупок + рецепты (Flutter + Flask) | Идеи UI списка покупок (код не разбирался); наш `ShoppingListPanel.tsx` + `shopping-list.engine.ts` уже с категориями |
| [grocy/grocy](https://github.com/grocy/grocy) | MIT | 9 828 | «ERP кухни»: склад (остатки, `min_stock_amount`, срок годности `default_best_before_days`, штрихкод, единицы и коэффициенты, локации), список покупок, план питания, рецепты, задачи; OFF-плагин поиска по штрихкоду; шорткаты дат (`+1m`, `MMDD`); PWA | Есть список покупок и `food-availability.ts`, но «склада/остатков» нет (`pantry` в коде не найден). Взять идею: мини-склад (остаток, срок годности, «заканчивается» -> в список покупок) + быстрый ввод дат |
| [julianpoy/RecipeSage](https://github.com/julianpoy/RecipeSage) | NOASSERTION (README: AGPL-3.0 для личного использования, коммерческое — отдельная лицензия) | 1 051 | PWA: импорт рецепта из URL/картинки/PDF/текста, КБЖУ на порцию с автозаполнением по вставленной этикетке, drag-and-drop meal planner, «умный» список покупок (объединяет похожие), масштабирование и конвертация единиц в инструкциях, поиск с опечатками, импорт из Paprika/Tandoor/JSON-LD/CSV | Есть `nutrition-label-parser.ts` (парсер этикетки), `recipe-engine.ts` (масштаб компонентов), `shopping-list.engine.ts`. Взять идеи: авто-КБЖУ рецепта из вставленной этикетки, объединение похожих позиций в списке покупок, масштаб ингредиентов, JSON-LD-импорт/экспорт |
| [TraceApps/cooktrace](https://github.com/TraceApps/cooktrace) | AGPL-3.0 | 230 | Self-hosted менеджер рецептов (один Docker) | Новых идей нет |
| [alexbates/Tamari](https://github.com/alexbates/Tamari) | GPL-3.0 | 152 | Менеджер рецептов (Flask) | Новых идей нет |
| [reaper47/recipya-rs](https://github.com/reaper47/recipya-rs) | AGPL-3.0 | 41 | Менеджер рецептов (Rust) | Новых идей нет |
| [pickeld/pick-a-recipe](https://github.com/pickeld/pick-a-recipe) | MIT | 67 | AI-извлечение рецептов из TikTok/YouTube/Instagram -> импорт в Tandoor/Mealie | Вне офлайн-контура; идея «импорт из видео» не берём |
| [umangsh/famnom](https://github.com/umangsh/famnom) | NOASSERTION | 13 | Макро- и микронутриентный трекер + meal planner (Python) | Микронутриенты уже есть: `studios/micronutrient-report.engine.ts`, `nutrient-gap-filler.engine.ts` |
| [davidhealey/waistline](https://github.com/davidhealey/waistline) | — | 766 | Трекер еды/калорий/веса на Cordova + Framework7 (тот же гибрид WebView+JS, что у нас Capacitor) | Идея: UX быстрого ввода еды в гибридном стеке (код не разбирался); дневник v2 уже есть |
| [brandonp2412/FitBook](https://github.com/brandonp2412/FitBook) | MIT | 189 | Офлайн-база еды + OFF-сканер (Flutter; тот же автор, что Flex из волны 1) | Офлайн-базы у нас: `src/data/usda-foods.ts`, `food-barcode-catalog.engine.ts`, `data-space` |

## 10. Штрихкод, этикетки, Open Food Facts

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [openfoodfacts/smooth-app](https://github.com/openfoodfacts/smooth-app) | Apache-2.0 | 1 490 | Официальное мобильное приложение OFF (Flutter): персональный матчинг продуктов (важность критериев 0/1/2/4, `mandatory` с `minimum_match: 20`), сравнение продуктов одной категории, критерии Eco-Score / добавки и UPF / соль / аллергены / Nutri-Score, knowledge panels | Есть `openfoodfacts.engine.ts` (`PRODUCT_FIELDS`), `off-passport.ts` (Nutri-Score, NOVA, nutrient levels, allergens/traces/labels, состав), `diary/OffPassportBadges.tsx`, `BarcodeScanner.tsx`, `barcode-lookup.engine.ts`. Нет полей `ingredients_analysis_tags`, `additives_tags`, `ecoscore_grade`; нет персонального «подходит мне» — §12.5 |
| [frontendnetwork/veganify](https://github.com/frontendnetwork/veganify) | MIT | 68 | EAN -> веган/вегетарианец/пальмовое масло/animal-test-free; tri-state `yes/no/unknown`; проверка списка ингредиентов; Quagga.js | В `planner-diet-prefs.ts` есть диеты vegan/vegetarian, но в OFF-паспорте тегов vegan нет. Взять: tri-state чипы (`getTriState`, `getGrade` — белый список a–e) |
| [nutritionix/nutrition-label](https://github.com/nutritionix/nutrition-label) | MIT | 190 | Рендер FDA-этикетки (jQuery-плагин) из любых нутриентов | Есть `nutrition-label-parser.ts` (парсинг текста этикетки) и `diary/LabelNutritionPanel.tsx` (редактируемый OCR-черновик), рендера этикетки нет. Взять идею: предпросмотр/печать этикетки из данных (своя вёрстка, без jQuery) |
| [openfoodfacts/openfoodfacts-js](https://github.com/openfoodfacts/openfoodfacts-js) | Apache-2.0 | 269 | Официальный JS-клиент OFF | У нас свой `openfoodfacts.engine.ts`; справочно |
| [openfoodfacts/robotoff](https://github.com/openfoodfacts/robotoff) | AGPL-3.0 | 122 | ML-инсайты по продуктам OFF | Справочно, не тянем |
| [openfoodfacts/open-prices](https://github.com/openfoodfacts/open-prices) | AGPL-3.0 | 118 | Открытая база цен на продукты | Идея (опционально): цена в списке покупок |
| [jimmc414/food_additive_and_nutrition_scanner_app](https://github.com/jimmc414/food_additive_and_nutrition_scanner_app) | MIT | 2 | OCR этикеток + локальная SQLite-база добавок | Идея: справочник E-номеров (только с источником) |

## 11. Self-hosted и приложения-аналоги (новые, не из волны 1)

### 11.1. Платформы и сервисы

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [CodeWithCJ/SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness) | NOASSERTION (README: source-available, не open source, некоммерческая лицензия) | 7 661 | Семейный self-hosted аналог MyFitnessPal/Flo/Hevy: питание (16 провайдеров), вода, сон, голодание, настроение, замеры, лекарства, цикл, тренировки, чекин-фото, AI-чат, MCP, 8+ интеграций | См. §12.2: аллерген-предпочтения, 3 фото прогресса, Daily scores (rings), недельный meal-plan, per-result диапазоны анализов, Share cards, Year in Review, травмы/боль |
| [fastenhealth/Fasten-onprem](https://github.com/fastenhealth/Fasten-onprem) | GPL-3.0 | 2 792 | Персональная медицинская карта (Go): записи, лекарства, провайдеры, импорт C-CDA/JSON | У нас `src/core/data-backup.ts`, `DiaryDataCenter.tsx`, `pdf-parser.engine.ts`, архив бланков — кандидат волны 1 (paperless-ngx); сервер не тянем |
| [endurain-project/endurain](https://github.com/endurain-project/endurain) | AGPL-3.0 | 2 501 | Self-hosted Strava-клон: активности, соцфичи, gear | Кардио покрыто `cardio-import.engine.ts`, `cardio-diary.engine.ts`, `cardio-pmc.engine.ts`, `cardio-records.engine.ts`; соцфичи не нужны |
| [thomaschampagne/elevate](https://github.com/thomaschampagne/elevate) | MPL-2.0 | 1 471 | Аналитика Strava (TS/Angular/D3) | Графики — `chart.js`; идеи метрик активности справочно |
| [jovandeginste/workout-tracker](https://github.com/jovandeginste/workout-tracker) | NOASSERTION (в awesome-списке — MIT) | 1 265 | Self-hosted бег/GPX-трекер (Go) | Покрыто `cardio-import.engine.ts` + `cardio-records.engine.ts` |
| [LiamMorrow/LiftLog](https://github.com/LiamMorrow/LiftLog) | AGPL-3.0 | 633 | Local-first лифтинг + опциональная лента шаринга | Идея: лента/шаринг тренировок; у нас `bb-share-image.engine.ts`, `arm-export.engine.ts`, `strength-sport-export.ts` |
| [itskovacs/wingfit](https://github.com/itskovacs/wingfit) | NOASSERTION | 540 | Планы тренировок, PR, данные часов (FastAPI + Angular) | Покрыто студиями (`src/engines/studios/*`) и `strength-history.engine.ts` |
| [TraceApps/lifttrace](https://github.com/TraceApps/lifttrace) | AGPL-3.0 | 146 | Self-hosted лифтинг-трекер, один Docker-контейнер | Новых идей нет |
| [Townzc/liftcut-tracker](https://github.com/Townzc/liftcut-tracker) | MIT | 67 | Тренировки + питание + прогресс, guest mode, AI-планирование | Идея guest mode (у нас профиль один, onboarding есть) |
| [guillermoscript/calistenia-app](https://github.com/guillermoscript/calistenia-app) | MIT | 27 | Калистеника + питание + AI-коуч (React Native) | Идея: блок калистеники в каталоге упражнений |

### 11.2. Трекеры, планы, медиа

| Донор | Лиц. | ★ | Что это | Что уже есть у нас / что взять |
|---|---|---:|---|---|
| [Iamlooker/Kenko](https://github.com/Iamlooker/Kenko) | GPL-3.0 | 232 | Конструктор и логгер тренировок (Kotlin) | Покрыто студиями «Упражнение»/«Нагрузка» |
| [brodeurlv/fastnfitness](https://github.com/brodeurlv/fastnfitness) | BSD-3-Clause | 322 | Android: лифты, кардио, метрики, графики + встроенный плеер | Идея плеера не нужна; графики есть |
| [oliexdev/openWorkout](https://github.com/oliexdev/openWorkout) | GPL-3.0 | 153 | Кондиционные тренировки с готовыми планами | Покрыто `cardio-templates.engine.ts`, `cardio-interval-presets.engine.ts` |
| [bcspragu/stronk](https://github.com/bcspragu/stronk) | MIT | 17 | Веб-трекер 5/3/1 (Go/Svelte) | Покрыто `progression-dsl.engine.ts`, `progression-rules.engine.ts` |
| [Bruno-366/Unbroken](https://github.com/Bruno-366/Unbroken) | MIT | 3 | PWA strength+cardio по Tactical Barbell | Покрыто студиями + `cardio-templates.engine.ts` |
| [Dieterbe/body.build](https://github.com/Dieterbe/body.build) | AGPL-3.0 | 42 | Научные программы и макросы, «fitness wikipedia» (JS) | Идея: справочные статьи с источниками — `articles.engine.ts` есть |
| [wayneschuller/strengthjourneys](https://github.com/wayneschuller/strengthjourneys) | AGPL-3.0 | 15 | Барбелл-калькуляторы + анализ, PR/e1RM/тоннаж/heatmap, AI-ассистент, вход через Google Sheets | Покрыто `strength-history.engine.ts`, `e1rm.ts`, `training-heat.engine.ts` |
| [workout-lol/workout-lol](https://github.com/workout-lol/workout-lol) | MIT | 1 573 | Простой конструктор плана тренировок (JS) | Покрыто `manual-plan-builder.ts`, `TrainingConstructor` |
| [bryllim/workout-guide](https://github.com/bryllim/workout-guide) | MIT | 1 478 | 302 открытые иллюстрации упражнений + npm-пакет (Astro) | Медиа-донор (картинки, не видео); проверить лицензию каждого изображения и бюджет APK, как ExerciseDB в волне 1 |
| [mazurio/bodyweight-fitness-android](https://github.com/mazurio/bodyweight-fitness-android) | NOASSERTION | 327 | Калистеника / bodyweight (Kotlin) | Идея: блок bodyweight-прогрессий в каталоге v2 |
| [classy-giraffe/BuffBook](https://github.com/classy-giraffe/BuffBook) | NOASSERTION (в awesome-списке — CC BY-NC-SA) | 10 | Научный гайд по гипертрофии (Jekyll) | Справочно для `articles.engine.ts` (факты — только с источниками) |
| [dredfort42/dredfit](https://github.com/dredfort42/dredfit) | GPL-3.0 | 4 | Адаптивный bodyweight: один вопрос после сессии -> следующая тренировка | Идея: «одно-вопросная» адаптация в `next-set-coach.engine.ts` / утреннем чек-ине |
| [NeXTormer/NeverSkip](https://github.com/NeXTormer/NeverSkip) | AGPL-3.0 | 6 | Планировщик/трекер (Flutter, Firebase) | Новых идей нет |
| [ramzan/dicegainz](https://github.com/ramzan/dicegainz) | GPL-3.0 | 13 | Случайная генерация тренировок по General Gainz (Kotlin, 2022) | Идея «брось кости» для разминки/челленджей |
| [Dieterbe/awesome-health-fitness-oss](https://github.com/Dieterbe/awesome-health-fitness-oss) | Unlicense | 60 | Курируемый список OSS health/fitness-проектов | Источник: оттуда найдены openScale, LiftLog, lotti, body.build, strengthjourneys, trale, waistline, FitBook и др. |
| [jrhizor/awesome-nutrition-tracking](https://github.com/jrhizor/awesome-nutrition-tracking) | CC0-1.0 | 158 | Список OSS-трекеров питания | Источник для будущих волн |

## 12. Разбор открытого кода: 5 самых перспективных новых доноров

### 12.1. sayed0am/unstrap — Recovery/Energy-модель и UX «простыми словами» (Apache-2.0 или MIT)

**Что читали:** `README.md`, `docs/algorithms/calculations.md` (700 строк, v1.2.0, описано по коду `ReadinessModel.kt`, `ChargeModel.kt`, `LoadModel.kt`, `MaxHrModel.kt`), заголовки `recovery.md`/`readiness-calibration.md`.

**Что в коде/документации:**
- **Персональный baseline:** центр = медиана прошлых значений, разброс = 1.4826 x MAD, с полом (HRV в ln-шкале 0.05; RHR 2 bpm; дыхание 0.5; кожа 0.15 ×C; SpO2 0.5%). Baseline от 7 значений, окно до 60 ночей. z = (сегодня — центр)/разброс.
- **Dead zone:** `z_eff = sign(z) x max(0, abs(z) - 0.5)`; затем `score = 100/(1+e^-(1.19*z+ln 4))` (обычная ночь = 80, а не 100).
- **Readiness (0–100):** веса HRV 30%, RHR 22%, сон 16%, sleep balance 12%, температура 6%, дыхание 4%, вчерашняя нагрузка 4%, SpO2 3% (recovery index 0%, только показ). Нет HRV и RHR -> оценки нет. **Red-flag cap:** любой сигнал ниже 40 ограничивает Readiness значением score+30; при Alert — не выше 54.
- **Learning phases:** 0–6 валидных ночей — сигналы скрыты, 7–13 — «learning», 14–27 — оценка, 28+ — «calibrated».
- **Body signals:** Watch/Alert по RHR (+>=4 bpm и >=2 разброса), температуре (+>=0.5 ×C и >=2 разброса), дыханию (+>=2/мин и >=2 разброса), HRV-поддержке (z<=-2); Alert по 2 ночам подряд RHR, 2 семействам в одну ночь, 3 из 7 ночей и т.д.; держится до 2 ночей подряд без флага.
- **Energy 0–100 (body battery):** минутная симуляция с состояниями Sleep/Not worn/No data/Exercise/Exercise recovery/Activity/Stress/Relax/Rest, заряд от сна (глубина/лёгкий/REM, релаксация по пульсу, HRV-фактор, длина сна / sleep need), расход от TRIMP, стресса, «Not worn».
- **Нагрузка:** Banister TRIMP/мин (муж: x*0.64*e^(1.92x), жен: x*0.86*e^(1.67x)); **Strain = 21 x (1-e^(-TRIMP/180))**; Fitness/Fatigue — EWMA 42/7 дней, Form = fitness - fatigue; острый:хронический — описательно, в Readiness не входит.
- **Сон:** score = 0.7 x duration + 0.3 x continuity (WASO: до 30 мин бесплатно, 120 мин = 0); **SRI = -100 + 200 x (совпавшие минутные слоты / валидные пары)** по слотам 12:00–12:00 за 8 дней, порог 120 ч валидных пар, полосы по квинтилям UK Biobank (Windred 2024: <72 нерегулярный, 72–78, 79–86, 87+); **sleep balance** — средневзвешенный недобор за 14 дней с кэпом 2 ч и затуханием 0.906 за день; sleep need 8 ч (18–64), 7.5 ч (65+), пользователь 7–9 ч.
- **UX:** «Answers, not dashboards», «sentences first, numbers second», каждый показатель сравнивается с собственным обычным, «one tap to the why».

**Что взять и куда:**
1. Новый чистый движок `src/engines/studios/recovery-baseline.engine.ts`: baseline (median/MAD + полы), dead zone, z->score, статус обучения (n<7 / 7–13 / 14–27 / 28+), sleep balance (взвешенный недобор вместо суммы). Входы уже есть: `he_sleep_diary` (`sleep-facts.engine.ts`), `he_hrv_log` (`pro/hrv-baseline.engine.ts`), вес/сон в профиле.
2. В `readiness.engine.ts` добавить v2-функцию (не ломая текущую `calcReadiness`): HRV/RHR-вклад через z-score, red-flag cap, Alert-статус. Вывод в `StudioRecoveryMetabolicSection.tsx` / `StudioWeeklyExtras.tsx` (WeeklyCheckIn) — строками «как у тебя обычно», без диагнозов.
3. «Energy» упрощённо: от `he_sleep_diary` (часы/качество/пробуждения, дневной сон) + нагрузка тренировки/кардио — шкала 0–100 на дашборде восстановления (помечать как эвристика).
4. SRI из `sleep-facts.engine.ts` заменить/дополнить: сейчас там круговое СКО + social jetlag (`computeSleepRegularity`), SRI — отдельная функция для случаев, когда есть минуты стадий (появится с Health Connect — кандидат волны 1).
5. Формулировки: «предложение, потом число», «против твоего обычного», «почему» — в `StudioExplainSheet.tsx` уже есть паттерн.
6. Не брать: Kotlin/BLE-протокол Amazfit, «Habit Age», медицинские ярлыки; любые числа — с пометкой «wellness-эвристика» и ссылкой на первоисточник (Phillips 2017, Windred 2024, Tanaka, Banister).

### 12.2. CodeWithCJ/SparkyFitness — кладезь фич вокруг дневника (source-available, некоммерческая)

**Что читали:** `README.md`, 12 доков `docs/src/features/*.md` (`food/health-score`, `settings/allergen-preferences`, `food/import-from-online`, `check-in/photos`, `daily-scores`, `exercises/mobility-statistics`, `injuries`, `lab-results`, `food/meal-plans`, `check-in/fasting-mood`, `share-cards`, `holidays-and-year-in-review`).

**Что взять (по убыванию ценности):**
1. **Аллергены пользователя:** 15 общих аллергенов + свои, в нижнем регистре, предупреждающий бейдж на продуктах; «Sync Allergens» тянет аллергены OFF для сохранённых продуктов. У нас `he_food_allergens` уже есть (`unified-profile.ts:402`, `planner-restrictions.ts`), а `off-passport.ts` уже парсит `allergens`/`traces` OFF (`off-passport.ts:134`). Взять: пересечение «мои аллергены» x теги OFF -> бейдж в `OffPassportBadges.tsx` и в дневнике.
2. **Фото прогресса:** 3 слота (Front/Back/Side), календарь дней с фото, Compare двух дней, Time-lapse слота. У нас `PhotoTimeline` (`StudioWeeklyExtras.tsx:817`, `he_body_photos_v1` в `StudioRecoveryMetabolicSection.tsx:21`) и `WeightDiary/PhotoTimeline.tsx` — расширить слотами/сравнением.
3. **Daily scores:** 3 кольца (Morning recovery / Strain / Sleep); Recovery против «своего обычного» (до 60 ночей, последние 7 исключены, нужно >=28 опорных); 7-ночный тренд HRV 45% / RHR 30% / сон 25%; «обычный диапазон» = медиана 60 ночей +- 0.5 SD; Strain = якорь 95-й перцентиль последних 90 дней (мин. 100, по умолчанию 250 пока <14 дней).
4. **Лаборатория:** каждый результат хранит свою единицу и свой диапазон и оценивается против диапазона, с которым пришёл; единицы не конвертируются (другой юнит не рисуется на графике, но виден в списке). У нас есть `DYNAMIC_REFS`/`DynamicRefRange` (`core/constants.ts:447`, `core/types.ts:1383`) — проверить, хранится ли диапазон из бланка в результате (`lab-diary.engine.ts`) и добавить его в `LabsResults.tsx`.
5. **Meal Plans:** недельный шаблон (дата начала/конца, «активный» план) автоматически пишется в дневник. Идея для `IndividualPlan/meal-plan-engine.ts` + `planner-day-reconciler.ts`.
6. **Health Score:** локальный расчёт Nutri-Score (2023) если OFF-грейд отсутствует/не совпал; OFF-грейд сохраняется, только если serving не менял kcal/жиры/насыщ/сахара/натрий/белок/клетчатку/FVL/категорию; иначе считается свой; нет обязательных полей — грейда нет. Кандидат в `off-passport.ts` (числа — только с первоисточником алгоритма).
7. **Share cards** (на устройстве), **Year in Review** (слайды), **праздничные эффекты с уважением `prefers-reduced-motion`**, **травмы** (область/сторона/дата + боль рядом с графиками, «не диагностирует»).
8. **12 доков** используем как чек-лист фич при развитии дневника/студий; код сервера/интеграции/AI/MCP не переносим (AI и MCP — отложенные кандидаты волны 1).

### 12.3. mealie-recipes/mealie — импорт рецепта из schema.org JSON-LD (AGPL-3.0)

**Что читали:** `README.md`, дерево файлов, `mealie/services/recipe/import_workflow/compilers/structured_data.py`, `mealie/schema/recipe/recipe_nutrition.py`, миграции shopping-list (`recipe_scale` у позиции, label settings).

**Что в коде:**
- Пайплайн импорта `import_workflow` (steps + compilers). `StructuredDataCompiler`: сырой JSON, HTML с `<script type="application/ld+json">` (schema.org `Recipe`) или plain text компилируются **без AI**; AI подключается только для «грязных» источников.
- `Nutrition` (Pydantic): 11 строковых полей — calories, carbohydrateContent, cholesterolContent, fatContent, fiberContent, proteinContent, saturatedFatContent, sodiumContent, sugarContent, transFatContent, unsaturatedFatContent (camelCase-алиасы).
- Модели meal plan (`mealie/db/models/household/mealplan.py`), shopping list (`shopping_list.py`), масштаб рецепта у позиции списка покупок, «лейблы» секций списка.

**Что взять и куда:**
1. Чистый клиентский парсер `src/engines/studios/recipe-import.engine.ts`: из текста/HTML достаёт `<script type="application/ld+json">`, находит `@type` = `Recipe` (в т.ч. массив `@graph`), берёт `name`, `recipeIngredient[]`, `recipeInstructions` (строка / `HowToStep` / `HowToSection`), `recipeYield`, `prepTime`/`cookTime` (ISO-8601), `nutrition` (`NutritionInformation`: calories, proteinContent, carbohydrateContent, fatContent, fiberContent, sugarContent, sodiumContent, saturatedFatContent), `image`. Никакой сети: пользователь вставляет URL-текст/HTML или JSON-LD — CORS не мешает.
2. UI: `NutritionScreen_parts/diary/RecipeCreateModal.tsx` — кнопка «Вставить из JSON-LD/HTML», предпросмотр, правка, сохранение в рецепты (`RecipesTabModern.tsx`); расчёт КБЖУ на порцию через существующий `recipe-engine.ts`/`recipe-to-diary.ts`; тесты на фикстурах schema.org.
3. Идеи для списка покупок: `recipe_scale` (масштаб рецепта) в позиции `shopping-list.engine.ts` + объединение одинаковых ингредиентов; секции/лейблы.
4. Лицензия AGPL-3.0 — реализуем своим TS-кодом (не копируем Python).

### 12.4. Futsch1/medTimer — планировщик напоминаний-«декораторов» и остатки (MIT)

**Что читали:** `README.md`, дерево, `WeekendModeSchedulingDecorator.kt`, `WindowedIntervalScheduling.kt`, `OutOfStockScheduling.kt`, `scheduling/*` (`StandardScheduling`, `IntervalScheduling`, `LinkedScheduling`, `ExpirationDateScheduling`, `ReminderGrouping`, `SchedulingSimulator`), `database/backup/JSON*Backup.kt`.

**Что в коде:**
- Интерфейс `Scheduling` + фабрика; **декораторы** поверх базового расписания: `WeekendModeSchedulingDecorator` — в выходные дни, если время попало в окно [weekendStart, weekendEnd), сдвигает на конец окна; `OutOfStockScheduling` — ежедневное напоминание, если `medicine.amount <= reminder.outOfStockThreshold`; `WindowedIntervalScheduling` — интервалы внутри окна дня; `LinkedScheduling` — цепочки; `ExpirationDateScheduling` — срок годности; `SchedulingSimulator` — детерминированная симуляция расписания (для тестов).
- Бэкапы раздельными JSON (`JSONMedicineBackup`, `JSONReminderEventBackup`, `JSONSettingsBackup`), CSV-экспорт истории, подтверждение/отклонение приёма.

**Что взять и куда:**
1. Расширить `SupReminderSettings` в `src/core/support-reminders.ts`: остаток (`amount`, `threshold`, `unit`), срок годности, weekend mode (дни + окно), окно-интервал (с/по + каждые N ч), snooze; чистые функции-«декораторы» (`applyWeekendShift`, `needsRefill`, `windowedSlots`) + зеркальный `SchedulingSimulator` в тестах (Vitest, фейковое время).
2. UI: `SupportScreen_parts/SupportDiaryView.tsx` / `SupplementComplianceCard.tsx` — поля настроек, бейдж «заканчивается», «истёк срок»; календарь/таблица принятых доз из журнала (`support-diary-logic.ts`); экспорт истории CSV и бэкап JSON (у нас `src/core/data-backup.ts`).
3. Не копировать: геолокационный snooze (нужен Play Services), alarm-тип Android.
4. Итог: наиболее дешёвая в реализации высокая польза (см. §13 №1).

### 12.5. openfoodfacts/smooth-app + frontendnetwork/veganify — «подходит мне» и tri-state теги (Apache-2.0 / MIT)

**Что читали:** README smooth-app, `personalized_ranking_model.dart`, `assets/metadata/init_preferences_en.json`, дерево; veganify: `product-helpers.ts`, `product-actions.ts`, `IngredientsCheck/actions.ts`, README.

**Что в коде:**
- smooth-app: `MatchedScoreV2(product, productPreferences)` сортирует продукты по персональному скорингу; уровни важности критериев: `not_important` (нет фактора), `important` factor 1, `very_important` factor 2, `mandatory` factor 4 + `minimum_match: 20`; README: критерии — Eco-Score, добавки/UPF, соль, аллергены, Nutri-Score; сравнение 3 брендов одной категории.
- veganify: `getTriState(true/false/undefined)` -> `yes/no/unknown`, `getGrade` с белым списком a–e; типизированные статусы `FetchStatus` (`INVALID`, `NOT_FOUND`, `TIMEOUT`, `SERVER_ERROR`); проверка ингредиентов -> `surely_vegan / maybe_not_vegan / not_vegan / unknown`.

**Что взять и куда:**
1. В `openfoodfacts.engine.ts` (`PRODUCT_FIELDS`, строка 65) добавить `ingredients_analysis_tags,additives_tags,additives_n,ecoscore_grade`; в `off-passport.ts` — tri-state поля `vegan`, `vegetarian`, `palmOilFree`, `ecoScore`, `additives` (фактические значения тегов OFF проверить на живом продукте; мусор/неизвестно -> `unknown`, бейдж не рисуем).
2. Чистая функция «матч под мои критерии» (напр. `off-match.ts` или в `off-passport.ts`): критерии из диет-предпочтений (`planner-diet-prefs.ts`: vegan/vegetarian/keto/...), аллергенов (`he_food_allergens`) и целей; `mandatory` = жёсткий фильтр, остальные веса 1/2; результат — `match/unknown/no-match`, как у smooth-app (зелёный/серый/красный), без «здоровье-рейтинга» с потолка.
3. UI: `diary/OffPassportBadges.tsx`, карточка в `AddFoodPanel.tsx`, `BarcodeScanner.tsx`; скелетон/ошибки по типу FetchStatus (у нас есть `barcode-lookup.engine.ts`).
4. Не брать: Flutter-код, knowledge panels OFF (данные), логотипы.

## 13. Топ-10 кандидатов следующей волны (приоритет)

Оценка: польза — «высокая / средняя»; трудоёмкость — S (день-два), M (несколько дней + тесты), L (неделя+). Все точки интеграции — в не-frozen модулях (не `engines/biomechanics/**`, не `engines/cv/**`, не `Biomechanics*`/`Diagnostic*`, не `NutritionScreen.tsx`).

| # | Кандидат (доноры) | Польза | Трудоёмкость | Точка интеграции |
|---:|---|---|---|---|
| 1 | Напоминания добавок «как medTimer»: остаток/«заканчивается», срок годности, weekend mode, окно-интервал, snooze, календарь приёма, CSV/JSON | Высокая | M | `src/core/support-reminders.ts` (расширить `SupReminderSettings` + чистые функции), `SupportScreen_parts/SupportDiaryView.tsx`, `SupplementComplianceCard.tsx`, `support-diary-logic.ts`, `studios/supplement-timeline.engine.ts`, тесты с фейковым временем |
| 2 | Recovery-baseline (unstrap): median/MAD + dead zone + z->score, learning phases, Watch/Alert, Energy, SRI, sleep balance | Высокая | M–L | Новый `src/engines/studios/recovery-baseline.engine.ts` (`__tests__`), подключение в `readiness.engine.ts`, `sleep-facts.engine.ts`, `pro/hrv-baseline.engine.ts`, UI — `StudioRecoveryMetabolicSection.tsx`, `StudioWeeklyExtras.tsx` |
| 3 | Аллергены «мои» + предупреждения на продуктах/в дневнике (SparkyFitness) | Высокая | S–M | `off-passport.ts` (сопоставление тегов OFF с `he_food_allergens`), `diary/OffPassportBadges.tsx`, `planner-restrictions.ts`, строки дневника `NutritionScreen_parts/diary/*` |
| 4 | OFF-теги vegan/vegetarian/palm-oil, добавки, Eco-Score + «подходит мне» (smooth-app, veganify) | Средняя | S–M | `openfoodfacts.engine.ts` (`PRODUCT_FIELDS`), `off-passport.ts`, `diary/OffPassportBadges.tsx`, `AddFoodPanel.tsx`, `BarcodeScanner.tsx` |
| 5 | Импорт рецепта из JSON-LD/HTML (schema.org) + КБЖУ на порцию (mealie, RecipeSage) | Высокая | M | Новый `src/engines/studios/recipe-import.engine.ts`, `diary/RecipeCreateModal.tsx`, `RecipesTabModern.tsx`, `recipe-engine.ts`, `nutrition-label-parser.ts` (вставка этикетки) |
| 6 | Фото прогресса: 3 ракурса, календарь, сравнение, time-lapse (SparkyFitness, FitPic) | Средняя | M | `StudioRecoveryMetabolicSection.tsx` (`he_body_photos_v1`), `StudioWeeklyExtras.tsx` (`PhotoTimeline`), `ProfileScreen_v2/diaries/WeightDiary/PhotoTimeline.tsx` |
| 7 | Пресеты таймеров: save/load, экспорт/импорт, подписи упражнений, цвета, сигналы перехода (OpenHIIT) | Средняя | S–M | `WorkoutTimersPanel.tsx`, `TimersTab.tsx`, `cardio-interval-presets.engine.ts`, `src/core/db.ts` (persist) |
| 8 | Недельный шаблон meal-plan с автозаполнением дневника + объединение/масштаб позиций списка покупок (SparkyFitness, mealie, RecipeSage) | Средняя | M | `IndividualPlan/meal-plan-engine.ts`, `planner-day-reconciler.ts`, `planner-grocery-smart.ts`, `shopping-list.engine.ts`, `ShoppingListPanel.tsx` |
| 9 | Рендер «Пищевая ценность» из данных + авто-КБЖУ рецепта из вставленной этикетки (nutrition-label, RecipeSage) | Средняя | S | `diary/LabelNutritionPanel.tsx`, `nutrition-label-parser.ts`, новый компонент в `NutritionScreen_parts/diary/` |
| 10 | Плеер рутин мобильности/растяжки: шаги «время/повторы», TTS, CSV-импорт/экспорт, streak (Agua) | Средняя | M | `stretch-session.engine.ts`, `mobility-protocol.engine.ts`, `StudioJointsExtras.tsx`, `WorkoutTimersPanel.tsx` |

**Вне топ-10 (следующий эшелон):** мини-склад по Grocy (остаток/срок годности -> список покупок); Monte-Carlo attempt planner (только когда разморозят `strength-sport-attempts*`); bloodboy — сохранённые фильтры и «аномалии» в `lab-trend.engine.ts`; OpenHRV — дыхательная пауза; WakeNudge — «миссии» пробуждения; `attempt-planner`/`ara1713` — вероятностный план попыток; `nutrilabel`-рендер уже в №9.

**Чем дополняются отложенные кандидаты волны 1:** Health Connect/Apple Health — минуты стадий сна для SRI/sleep balance (№2) и тренировки/пульс для TRIMP/Energy; AI-коуч BYOK/Ollama — паттерны команд из SparkyFitness (`ai-command-patterns.md`) при подтверждении изменений; MCP-сервер — те же сущности (дневник/план/добавки), что и в наших studio-движках; PaddleOCR/RapidOCR — табличные бланки анализов (№3/№5 по духу); ExerciseDB-медиа — сравнить с `bryllim/workout-guide` (иллюстрации) по бюджету APK; uPlot — не нужен, пока `chart.js` тянет (unstrap-графики простые).

## 14. Честные пометки

- **Сетевые запросы:** 62 поисковых запроса GitHub Search API (`sort=stars`, `per_page=10`, `fork:false archived:false`), 25 карточек `repos/{owner}/{repo}` + 1 fail (404 — `Gadgetbridge/Gadgetbridge`, репозиторий не там), 7 деревьев `git/trees?recursive=1`, README/доки/исходники — `raw.githubusercontent.com`. В ходе волны дважды ловили 403 rate-limit на запросе `mobility workout in:name` — повторили после паузы, результат получен. Звёзды и лицензии — на дату запроса 30.12.2026 и могут измениться.
- **Лицензии:** «—» = GitHub API не увидел лицензию (не значит «без лицензии» юридически); `NOASSERTION` = GitHub не распознал — у SparkyFitness README прямо говорит «source-available, не open source, некоммерческая», у RecipeSage — AGPL для личного использования/коммерческая отдельно, у `jovandeginste/workout-tracker` в awesome-списке указана MIT при NOASSERTION в API. Перед копированием кода — смотреть LICENSE в репозитории.
- **Что не проверено:** для большинства строк категорий 1–11 читались только метаданные API (описание/язык/звёзды/лицензия); README читались у mealie, SparkyFitness, grocy, medTimer, smooth-app, unstrap, OpenHIIT, veganify, nutrition-label, RecipeSage, bloodboy, fix-posture, attempt-planner, oly-companion, open-supplement-studio, endurain, agua, двух awesome-списков. Исходники читались только у 5 доноров §12 (+ grocy: `migrations/0001.sql`). Утверждения «у нас этого нет» — по grep (`posture` — 0 файлов; `ingredients_analysis`/`eco` в OFF-движке не найдены; `stock`/`snooze`/`weekend` в support-напоминаниях не найдены; «склад» — не найден); «у нас есть» — по именам файлов/экспортам, не по глубокому чтению каждого движка.
- **ARM/strongman/grip:** открытых доноров уровня «взять код» не найдено (0–3★); наш frozen-модуль `src/engines/arm/**` и `src/engines/strength-sport/**` богаче. Новые идеи по ним — только как кандидаты на следующее окно разморозки, не в этой волне.
- **Медицина:** Recovery/Readiness/Strain/SRI/sleep balance у unstrap и Daily scores у SparkyFitness — wellness-эвристики, не диагнозы; любые новые числа/пороги при внедрении сверять с первоисточниками (Phillips 2017, Windred 2024, Tanaka и др.) и помечать «не медицинская оценка».
- **Изменения в коде приложения:** не вносились (это исследовательский документ); ничего не коммитилось. Формат — Prettier.
