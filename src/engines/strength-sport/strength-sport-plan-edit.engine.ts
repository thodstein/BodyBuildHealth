/**
 * strength-sport-plan-edit.engine.ts — волна 16/17/18: правки плана ТА/стронга.
 *
 * Чистые действия (immutable, без Date/random, вход не мутируется):
 *  - applyExerciseToWeeks: применить упражнение из недели/дня ко всем/последующим
 *    неделям плана (полная копия workSets/warmupSets/сетов/веса/темпа/отдыха/
 *    комментария/характера; id/name — исходного упражнения). В целевой неделе
 *    берётся сессия того же дня; если такого дня нет — первая сессия недели
 *    с честным warning, что день не найден (волна 17); если упражнения там нет —
 *    неделя пропускается с warning (новые упражнения не создаются). Если в
 *    целевой сессии id встречается несколько раз — обновляются все вхождения;
 *    если дубль id в исходной сессии — error «правка неоднозначна» (волна 17),
 *    кроме случая, когда loc.occurrence явно задаёт 0-based вхождение среди
 *    дублей (тогда источником берётся именно оно; в целевых неделях по-прежнему
 *    обновляются все вхождения этого id).
 *    Сравнение «уже совпадает» — нормализованное глубокое (без учёта порядка
 *    ключей), чтобы не было ложного «изменено»; копия весов в deload/taper-неделю
 *    сопровождается warning «веса скопированы как есть (включая deload/taper)».
 *    scope='later' на последней неделе — отдельный warning «Позже недель нет».
 *  - removeExerciseFromPlan: удалить упражнение из сессии (единственное упражнение
 *    сессии удалить нельзя; дубль id в сессии — неоднозначная правка → error,
 *    если loc.occurrence не задан; с occurrence удаляется ровно выбранное вхождение).
 *  - addExerciseToSession (волна 17/18): добавить упражнение из каталога ТА/стронга
 *    в сессию (loc задаёт неделю/день; loc.exerciseId не используется, новое
 *    упражнение — третий аргумент). Каталог — listInstructionIds() ∪ SS_EX_META.
 *    Волна 18: перед добавлением проверяется доступность в контексте плана
 *    (inputSnapshot.equipment/excludedExercises/injuries/mobilityRestrictions и
 *    режим plan.mode: стронг-ивенты в weightlifting недоступны, «недоступно для ТА»;
 *    спецснаряды без hasSpecialtyEquipment — «нужны спецснаряды» (кроме канонического
 *    фолбэка переносок farmers_walk_heavy — как в pool.equipmentAllows); dumbbell/machine/
 *    cable/barbell при явном equipment — «нужно оборудование: …»; исключённые —
 *    «исключено в настройках»; жёсткие травмы/мобильность — error по тем же
 *    фильтрам builder filterByInjury/isMobilityRestricted). При мягких травмах
 *    (injuries непустой, но не заблокировано) — честный warning «Ограничения/травмы
 *    не проверены автоматически — убедитесь, что упражнение допустимо».
 *    Соревновательные/сильные id (isOly || isStrong) получают primary-параметры
 *    builder: role='primary', isCompetitionLift=true, sets/reps/rest/tempo как
 *    для isPrimary (restForSS/tempoForSS с 'тяж', repsForSS(..., isPrimary), сетов
 *    4 в рабочей фазе), character deload-недели = 'лёг'; workSets.tempo у oly-
 *    движений получает суффикс ` · RPE ${10 - rir}` как builder:422-423. Обычные
 *    аксессуары — прежние параметры (role='accessory', 'памп', 3 сета и т.д.).
 *    Мета упражнения — SS_EX_META → полный каталог EXERCISE_CATALOG_FULL/алиасы
 *    (getExerciseMeta) → честный generic pattern 'unknown' (волна 19). Вес — только
 *    при реальном ПМ (basePmFallbackKey === null) через resolveStrengthSportWeight;
 *    bodyweight — вес 0/pct 0; иначе вес 0, pct не пишем. Warning различает причины
 *    (волна 19): нет реального ПМ — «ПМ не задан — задай вес вручную»; реальный ПМ
 *    есть, но резолвер дал 0 (округление/процент) — «Вес не рассчитан по ПМ — задай
 *    вес вручную». Неизвестный id, дубль id в
 *    сессии или отсутствующая сессия → error (дубль выбран error'ом, чтобы не
 *    плодить коллизии key={ex.id}/replaceKey и предупреждение живой валидации).
 *  - searchAddableExercisesSS (волна 17/18): детерминированный поиск по каталогу
 *    (id/русское имя/каталожное имя/why.what/pattern/group/алиасы из
 *    EXERCISE_ALIAS_MAP и EXERCISE_ID_MAP); пустой запрос — первые limit по
 *    стабильному порядку id; без Date/random. Волна 18: третий аргумент plan
 *    добавляет к опциям available/reason (та же доступность, что у
 *    addExerciseToSession: оборудование — по replacementEquipment/подсказкам
 *    каталога + hasSpecialtyEquipment; режим — strong-движения в WL; исключения;
 *    жёсткие травмы/мобильность). Без plan все опции available:true. Недоступные
 *    опции НЕ отфильтровываются — возвращаются с available:false и reason, чтобы
 *    UI показал disabled-строку с причиной; limit применяется к итоговому списку.
 *  - duplicateWeekInPlan (волна 18): глубокая копия недели loc.week вставляется
 *    сразу после исходной в weeksData. Копия получает week = source.week + 1;
 *    все существующие недели с week > source.week сдвигаются +1 (week и
 *    session.week); если после перенумерации есть дубли номеров — error без
 *    изменения плана. plan.weeks = weeksData.length; inputSnapshot.weeks (если
 *    inputSnapshot — объект) тоже = weeksData.length, чтобы reload/гидратация
 *    мастера не откатывали длину плана. Валидные ISO-даты (isIsoDate,
 *    без UTC-ловушек): у копии +7 дней, у сдвинутых недель +7 дней; невалидные/
 *    отсутствующие даты не трогаем. mockMeetWeek/mockMeet.week/strongmanMock.week
 *    (если число > source.week) сдвигаются +1 — карточка указывает ту же неделю.
 *    startDate/competitionDate/rationale не меняются (replan-маркер
 *    rationale и так меняет sig сам; derived может обновить mock-строку).
 *    recomputeWeekTotals для копии и сдвинутых недель, refreshStrengthSportDerived.
 *    changedWeeks — отсортированные номера реально затронутых недель (новая копия
 *    + все сдвинутые). Warnings: deload/taper-источник — «Фаза/делод/тапер
 *    скопированы как есть…»; источник — последняя неделя плана — «Последняя неделя
 *    продублирована — проверьте taper/mock-старт»; plan.weeks до операции ≥ 16
 *    (или итог > 16) — «Длина плана N недель превышает типичный диапазон мастера
 *    (2..16)» (не запрет).
 *  - duplicateDayInPlan (волна 18): глубокая копия сессии loc.week/loc.day
 *    добавляется В КОНЕЦ week.sessions; day = max(существующих day) + 1 (без дублей
 *    day), session.week = номер недели. Дата НЕ выдумывается: копия остаётся на
 *    дате исходной сессии, поэтому при наличии даты — warning «Дата дублированной
 *    сессии совпадает с исходной — при необходимости поправьте даты/сдвигом плана».
 *    character/focus/durationMin/loadScore/exercises копируются как есть.
 *    recomputeWeekTotals недели, refreshStrengthSportDerived, changedWeeks: [week].
 *    Warnings: deload/taper-неделя; mock/taper-неделя (mockMeetWeek/mockMeet.week/
 *    strongmanMock.week/week.taper) — «проверьте taper/mock-старт».
 *  - copyExerciseToSession (волна 18): глубокая копия упражнения src (с поддержкой
 *    src.occurrence через locateExercise) добавляется В КОНЕЦ exercises целевой
 *    сессии dst. Та же сессия (та же неделя/день) — no-op: ok:true, changedWeeks: [],
 *    warning «Упражнение уже в этой сессии» (возвращается глубокая копия плана).
 *    Другая сессия, где уже есть упражнение с тем же exerciseId — ok:false, error
 *    «Упражнение уже есть в этой сессии» (как addExerciseToSession, без дублей id).
 *    Иначе — копируются все поля упражнения; recomputeWeekTotals целевой недели,
 *    refreshStrengthSportDerived; changedWeeks: [целевая неделя]. Warnings: целевая
 *    deload/taper-неделя — «Веса скопированы как есть (deload/taper)…»; character
 *    копии отличается от character целевой сессии — «Характер сессии другой —
 *    проверьте RIR/отдых». Волна 21 (F-7): `supersetGroup` при копировании в ДРУГУЮ
 *    сессию снимается у копии (группа локальна для сессии); если у исходного была
 *    непустая группа — warning «Суперсет не копируется между сессиями».
 *
 *  - Волна 21 (B-8): все успешные ручные правки выставляют plan.buildWarningsStale = true
 *    (снимок buildWarnings не перезаписывается — инвариант волны 16; гейт мезоцикла
 *    при stale считает живые validation.warnings). No-op/error снимок не помечают.
 *  - Волна 21 (B-6): при сдвиге номера mock-недели (duplicateWeekInPlan: oldN → oldN+1)
 *    rationale-строки `🏁 Mock-неделя N: ...` получают новый номер (число после
 *    «Mock-неделя» в начале строки; чужие строки не трогаются).
 *  - Волна 21 (B-19): duplicateWeekInPlan при валидной inputSnapshot.competitionDate
 *    добавляет честный warning «Дата соревнований не изменена при дублировании недели…»
 *    (дата не пересчитывается).
 *  - Волна 21 (F-1): moveWeekInPlan/moveDayInWeek — обмен недели/дня с соседним по
 *    порядку массива (dir −1 — выше/раньше, +1 — ниже/позже), перенумерация прежним
 *    отсортированным набором номеров (1..N или с пропусками), mock-ссылки и
 *    rationale-номер переносятся вместе с контентом недели, даты сессий остаются
 *    как есть (warning), warning о журнале, totals/derived, immutable; на краях —
 *    no-op ok:true с warning.
 *  - Волна 21 (F-8): setWeekPhaseTitleInPlan — задать/очистить пользовательское
 *    название блока недели (phaseTitle): trim, пустая строка/null удаляют поле,
 *    длинная строка сохраняется как есть (валидатор предупредит >60), без изменений —
 *    no-op ok:true / changedWeeks: []; ошибка недели → error; refreshStrengthSportDerived
 *    (validation) + buildWarningsStale = true при реальной правке.
 *  - Волна 21 (F-7): суперсеты (supersetGroup) — linkSupersetWithNext/unlinkSuperset
 *    живут в strength-sport-supersets.engine.ts; здесь duplicateWeekInPlan/
 *    duplicateDayInPlan/applyExerciseToWeeks/removeExerciseFromPlan переносят поле
 *    как часть упражнения (cloneValue; группа остаётся локальной для сессии),
 *    copyExerciseToSession снимает supersetGroup у копии в другую сессию + warning.
 *
 * После правок: recomputeWeekTotals только изменённых недель и
 * refreshStrengthSportDerived(copy) (аудиты/валидация/placeholder/производные).
 * rationale не дописываем (в отличие от replanRemainder маркеров нет).
 * Волна 2A: все правки сохраняют `plan.source` (глубокая копия плана); дубли
 * (duplicateWeekInPlan/duplicateDayInPlan) и копирование упражнения (copyExerciseToSession)
 * добавляют запись в `source.derivedFrom` ('duplicate'/'copy'), не переписывая путь/происхождение.
 */

export type { PlanEditScope, PlanEditLoc, PlanEditResult } from './strength-sport-plan-edit-shared';
export type { AddableExerciseOptionSS } from './strength-sport-plan-edit-catalog';
export { addExerciseToSession, searchAddableExercisesSS } from './strength-sport-plan-edit-catalog';
export { applyExerciseToWeeks, removeExerciseFromPlan } from './strength-sport-plan-edit-exercise';
export { copyExerciseToSession, duplicateDayInPlan, duplicateWeekInPlan } from './strength-sport-plan-edit-duplicate';
export { moveDayInWeek, moveWeekInPlan, setWeekPhaseTitleInPlan } from './strength-sport-plan-edit-order';
