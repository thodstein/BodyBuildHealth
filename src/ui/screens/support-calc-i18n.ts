/**
 * support-calc-i18n.ts — H9: RU/EN-словарь для хаба «Точечные расчёты» и
 * новых/ключевых блоков главного калькулятора поддержки (сценарии, режимы
 * «Быстро/Обычно/Про», календарь .ics, опции подбора).
 *
 * База — общий locale-store (`data/interactions-labels`: `he_locale_v1`,
 * RU по умолчанию, EN поверх). Неизвестная строка → честный RU-fallback.
 * Глубокие легаси-блоки `Calc.mapper.tsx` (28 механизмов, протоколы) пока
 * RU-only — это зафиксировано в отчёте как остаток, а не выдаётся за полный EN.
 */
import { getLocale, pick, setLocale, useLocale, type Locale } from '../../data/interactions-labels';

export { getLocale, pick, setLocale, useLocale, type Locale };

export const CALC_EN_DICT: Record<string, string> = {
  // ── Хаб «Точечные расчёты» ──
  'Точечные расчёты': 'Point calculators',
  '6 инструментов · помощник, не второй калькулятор': '6 tools · helper, not a second calculator',
  'Калькулятор поддержки': 'Support calculator',
  'Как это работает:': 'How it works:',
  ' каждый инструмент отвечает на один точечный вопрос (форма, доза, синергия, тайминг, замена, паспорт). Полный план, стек и расписание строит':
    ' each tool answers one focused question (form, dose, synergy, timing, switch, passport). The full plan, stack and schedule are built by',
  ' калькулятор поддержки': ' the support calculator',
  '. ААС и рецептурные здесь не дозируются.': '. AAS and prescription drugs are not dosed here.',
  Биодоступность: 'Bioavailability',
  'Расчёт дозы': 'Dose calculator',
  Синергия: 'Synergy',
  Тайминг: 'Timing',
  Аналоги: 'Alternatives',
  Паспорт: 'Passport',
  'Формы, эквивалент, усилители': 'Forms, equivalence, enhancers',
  'Доза по весу/цели и анализам': 'Dose by weight/goal and labs',
  'Совместимость стека': 'Stack compatibility',
  'Расписание приёма': 'Intake schedule',
  'Замены среди БАДов': 'Supplements alternatives',
  'Всё о веществе': 'Everything about a substance',
  'Точечно: формы и био конкретного вещества': 'Focused: forms and bioavailability of one substance',
  'Окно · предел · ориентир плана': 'Window · limit · plan reference',
  'Совместимость · конфликты · истощения': 'Compatibility · conflicts · depletion',
  'Утро/день/вечер · еда · ААС-зона': 'Morning/noon/evening · food · AAS zone',
  'Только БАД ↔ БАД, без ААС': 'Supplements ↔ supplements only, no AAS',
  'Био + доза + тайминг + лабы': 'Bio + dose + timing + labs',
  'Точечный помощник: один вопрос — один ответ. План, стек и расписание — в калькуляторе поддержки.':
    'Point helper: one question — one answer. Plan, stack and schedule live in the support calculator.',

  // ── Сценарии расчёта ──
  '🗂 Сценарии расчёта': '🗂 Scenarios',
  'Сохраните текущую анкету, анализы и фазу. Потом измените данные и нажмите «Δ Сравнить» — покажем, что изменилось в составе, дозах и риске.':
    'Save the current profile, labs and phase. Change the inputs later and tap “Δ Compare” to see what changed in the plan, doses and risk.',
  '💾 Сохранить текущий расчёт': '💾 Save current calculation',
  '🔀 Сравнить два сценария (A↔B)': '🔀 Compare two scenarios (A↔B)',
  '← Сравнение с текущим': '← Compare with current',
  'A↔B: выберите два сценария кнопкой «Δ» (выбрано {n}/2). Сравнение покажет, что изменилось от A к B.':
    'A↔B: pick two scenarios with “Δ” (selected {n}/2). The diff shows what changed from A to B.',
  'Сценариев пока нет. После сохранения здесь появится список — можно загрузить снимок обратно или сравнить его с текущим расчётом.':
    'No scenarios yet. Once saved, they appear here — load a snapshot back or compare it with the current calculation.',
  '📂 Загрузить': '📂 Load',
  'Δ Сравнить': 'Δ Compare',
  'Δ Скрыть': 'Δ Hide',
  'Δ Выбрать': 'Δ Select',
  '🗑 Удалить': '🗑 Delete',
  'Новое имя сценария': 'New scenario name',
  'Сохранить имя': 'Save name',
  'Отменить переименование': 'Cancel rename',
  'Переименовать сценарий: {name}': 'Rename scenario: {name}',
  'Удалить сценарий: {name}': 'Delete scenario: {name}',
  'Сценарий не найден': 'Scenario not found',
  'текущий расчёт': 'current calculation',
  'Что изменилось: {from} → {to}': 'What changed: {from} → {to}',
  'Не удалось открыть окно печати — разрешите всплывающие окна':
    'Could not open the print window — allow pop-ups for this site',
  '✓ PDF': '✓ PDF',
  нет: 'none',
  'Сохранено: «{name}»': 'Saved: “{name}”',
  'Лимит {n} сценариев': 'Limit of {n} scenarios',
  'Лимит {n} сценариев — удалите один, чтобы сохранить новый': 'Limit of {n} scenarios — delete one to save a new one',
  'Не удалось сохранить сценарий: хранилище недоступно': 'Could not save the scenario: storage unavailable',
  'Удалено: «{name}»': 'Deleted: “{name}”',
  'Загружен сценарий «{name}»': 'Loaded scenario “{name}”',
  'Не удалось загрузить сценарий: повреждённые данные': 'Could not load the scenario: corrupted data',
  'Имя сценария обновлено': 'Scenario renamed',
  'Сохраните два сценария, чтобы сравнить их между собой': 'Save two scenarios to compare them with each other',
  'Не удалось пересчитать сценарий: {msg}': 'Could not recalculate the scenario: {msg}',
  'Не удалось пересчитать сценарий': 'Could not recalculate the scenario',
  'Скрыть сравнение': 'Hide comparison',
  'Изменений нет — расчёты совпадают.': 'No changes — the calculations match.',
  'Риск до поддержки: {a}% → {b}% ({d} п.п.)': 'Risk before support: {a}% → {b}% ({d} pp)',
  'Риск после поддержки: {a}% → {b}% ({d} п.п.)': 'Risk after support: {a}% → {b}% ({d} pp)',
  '⚠ Статус риска: было «{from}» → стало «{to}». Неполный/не рассчитанный риск нельзя читать как точный процент.':
    '⚠ Risk status: was “{from}” → now “{to}”. Incomplete or missing risk must not be read as an exact percentage.',
  'ВХОДНЫЕ ДАННЫЕ': 'INPUT DATA',
  ПЛАН: 'PLAN',
  'Позиций в плане: было {a} → стало {b}': 'Plan items: was {a} → now {b}',
  'Добавлено ({n}): {list}': 'Added ({n}): {list}',
  'Убрано ({n}): {list}': 'Removed ({n}): {list}',
  'Дозы: {list}': 'Doses: {list}',
  'Состав и дозы плана не изменились.': 'Plan composition and doses are unchanged.',
  'Сравнение пересчитывает снимки анкеты одним движком. Это не медицинская рекомендация — решение по препаратам принимает врач.':
    'The comparison recalculates snapshots with the same engine. This is not medical advice — a doctor decides on medications.',
  '📋 Копировать Δ': '📋 Copy Δ',
  '✓ Скопировано': '✓ Copied',
  '📄 Врачу': '📄 For doctor',
  '✓ Врачу': '✓ For doctor',
  '🖨 PDF': '🖨 PDF',
  '💾 В избранное': '💾 To favorites',
  '✓ В избранном': '✓ In favorites',
  'Не удалось сохранить в избранное: сценарий не найден': 'Could not save to favorites: scenario not found',
  'Не удалось пересчитать сценарий для избранного': 'Could not recalculate the scenario for favorites',
  'Не удалось сохранить в избранное: хранилище недоступно': 'Could not save to favorites: storage unavailable',
  'Сценарий сохранён в избранное': 'Scenario saved to favorites',
  'Фаза: {from} → {to}': 'Phase: {from} → {to}',
  'Неделя курса: {from} → {to}': 'Course week: {from} → {to}',
  'Вес: {from} → {to} кг': 'Weight: {from} → {to} kg',
  'Возраст: {from} → {to}': 'Age: {from} → {to}',
  'Пол: {from} → {to}': 'Sex: {from} → {to}',
  'Дата анализов: {from} → {to}': 'Lab date: {from} → {to}',
  Курс: 'Course',
  Мост: 'Bridge',
  ПКТ: 'PCT',
  Фертильность: 'Fertility',
  ЗГТ: 'TRT',
  База: 'Base',
  женский: 'female',
  мужской: 'male',
  неполный: 'incomplete',
  'не рассчитан': 'not calculated',

  // ── Режимы отображения (H10) ──
  'Режим отображения': 'View mode',
  Быстро: 'Quick',
  Обычно: 'Normal',
  Про: 'Pro',
  'Только главное: план, риск и предупреждения. Дополнительные карточки скрыты.':
    'Essentials only: plan, risk and warnings. Secondary cards are hidden.',
  'Все основные карточки и сценарии — как обычно.': 'All core cards and scenarios, as usual.',
  'Показывает всё и сразу раскрывает мониторинг анализов.': 'Shows everything and expands lab monitoring.',
  'Режим меняет только отображение — расчёт и дозы те же.':
    'Mode changes presentation only — the calculation and doses stay the same.',

  // ── Календарь / .ics (H11) ──
  '📅 Календарь и напоминания': '📅 Calendar and reminders',
  'Расписание приёма (.ics)': 'Intake schedule (.ics)',
  'График анализов K0–K10 (.ics)': 'Lab schedule K0–K10 (.ics)',
  'Скачать расписание приёма для календаря (14 дней, напоминание за 15 мин).':
    'Download the intake schedule for your calendar (14 days, 15 min reminder).',
  'Скачать график анализов K0–K10 для календаря (напоминание за сутки).':
    'Download the K0–K10 lab schedule for your calendar (1 day reminder).',
  'Время приёма и даты анализов — ориентир; календарь можно поправить. Напоминания — внутри .ics, системные уведомления приложения не дублируются.':
    'Intake times and lab dates are a guide; you can edit them in the calendar. Reminders live inside the .ics and do not duplicate app notifications.',
  '⏰ Расписание приёма ещё не рассчитано — нажмите «Применить»/пересчитайте план.':
    '⏰ The intake schedule is not calculated yet — apply or recalculate the plan.',
  'Нет активных карточек анализов для экспорта.': 'No active lab cards to export.',
  'Скачано: {name} ({n} событий)': 'Downloaded: {name} ({n} events)',
  'Не удалось скачать файл': 'Could not download the file',
  '📅 В календарь (.ics)': '📅 To calendar (.ics)',
  '📅 Расписание в календарь': '📅 Schedule to calendar',
  'Напоминание в самом файле календаря; системные напоминания приложения не меняются.':
    'The reminder is inside the calendar file; app notifications are unchanged.',
  'Дата-ориентир: ': 'Anchor date: ',
  'Дата-ориентир': 'Anchor date',
  'Не назначение.': 'Not a prescription.',
  'Справочный расчёт, а не медицинская рекомендация. Дозы и поддержку подбирает врач по анализам; при симптомах — к специалисту.':
    'Reference calculation, not medical advice. A doctor selects doses and support based on lab tests; if symptoms occur, see a specialist.',

  // ── Главный калькулятор: карточки PED / фазы / опций ──
  'Дополнительные PED': 'Additional PEDs',
  'Выбор фазы': 'Phase selection',
  'Курс ААС': 'AAS course',
  'ЗГТ (TRT)': 'TRT',
  'Опции подбора': 'Matching options',
  '(по умолчанию выкл.)': '(off by default)',
  'Анализы из дневника': 'Labs from diary',
  'свежие анализы из Лаборатории подставляются автоматически':
    'fresh labs from the Lab section are filled in automatically',
  'Учёт принятых добавок': 'Count taken supplements',
  'уже принимаемые перекрывают позиции плана (по дозе)': 'supplements you already take cover plan items (by dose)',
  'Генетика (MTHFR/HFE)': 'Genetics (MTHFR/HFE)',
  'корректировка плана по маркерам профиля': 'plan adjustment by profile markers',
  'Рацион покрывает вещество': 'Diet covers a substance',
  'покрытое дневником питания помечается, но остаётся в плане':
    'items covered by the nutrition diary are marked but stay in the plan',

  // ── Хаб: «Тайминг» ──
  'Тайминг-планировщик приёма БАД': 'Supplement timing planner',
  'БАДы + фарма/пептиды (ААС — отдельно, не смешиваются). Система распределит по времени суток с учётом конкуренции.':
    'Supplements + pharma/peptides (AAS are separate and never mixed). The planner distributes them across the day taking competition into account.',
  'Поиск БАД...': 'Search supplements...',
  'Выбрано: {n}. Нажмите для удаления.': 'Selected: {n}. Tap to remove.',
  'Копировать план': 'Copy plan',
  'Выберите БАДы для составления расписания': 'Select supplements to build a schedule',
  'Предупреждения о конкуренции': 'Competition warnings',
  '⏰ Канон тайминга ({n})': '⏰ Timing canon ({n})',
  'Источники: NIH ODS, GoodRx 2026, VitaminDB 2026. На один день эффект мал; на месяцы — значим.':
    'Sources: NIH ODS, GoodRx 2026, VitaminDB 2026. A single day matters little; months matter.',
  '💉 AAS-тайминг (отдельно{n})': '💉 AAS timing (separate{n})',
  'Поиск ААС (тестостерон, трен...)...': 'Search AAS (testosterone, tren...)...',
  'Выбрано: {n} из 6. Нажмите для удаления.': 'Selected: {n} of 6. Tap to remove.',
  '💉 инъекции': '💉 injections',
  '💊 орально': '💊 oral',
  '❓ путь?': '❓ route?',
  '— нет в БД': '— not in DB',
  'В справочнике БД: {x}': 'DB reference: {x}',
  '🩸 LAB — таб «Синергия» → Мониторинг анализов.': '🩸 LAB — “Synergy” tab → Lab monitoring.',
  'РАСПИСАНИЕ ПРИЁМА БАД': 'SUPPLEMENT INTAKE SCHEDULE',

  // ── Хаб: «Аналоги» ──
  'Поиск клинически обоснованной замены препарата на основе механизмов действия, терапевтического класса и грейда доказательности.':
    'Find a clinically grounded replacement based on mechanisms of action, therapeutic class and evidence grade.',
  '🔍 Выберите препарат для замены': '🔍 Choose a substance to replace',
  'Введите название БАДа...': 'Enter a supplement name...',
  'Только БАД ↔ БАД. ААС и рецептурные не заменяются добавками — их доза и взаимодействия в калькуляторе поддержки/фарма-калькуляторе.':
    'Supplements ↔ supplements only. AAS and prescription drugs are not replaced with supplements — see the support / pharma calculator for their doses and interactions.',
  '✕ Сбросить': '✕ Reset',
  '🚫 Исключить из поиска (опционально)': '🚫 Exclude from search (optional)',
  '+ добавить...': '+ add...',
  'Рекомендуемая замена': 'Recommended replacement',
  'Найден клинически обоснованный аналог': 'A clinically grounded alternative found',
  '↑ Грейд улучшен': '↑ Evidence grade improved',
  'Терапевтический класс: {x}': 'Therapeutic class: {x}',
  'Высокий (A)': 'High (A)',
  'Умеренный (B)': 'Moderate (B)',
  'Низкий (C)': 'Low (C)',
  'Почти нет данных (D)': 'Almost no data (D)',
  'Цена упаковки — витрина продавца с датой проверки; «₽/мес» выше — оценка, а не счёт.':
    'Pack price is the seller’s listing with its check date; “₽/month” above is an estimate, not a bill.',
  'Форма: ': 'Form: ',
  'Доза: ': 'Dose: ',
  'Тайминг: ': 'Timing: ',
  '⚠️ Внимание к дозировке': '⚠️ Dose caution',
  'Рекомендуемая доза: {x}': 'Recommended dose: {x}',
  '⚠️ Аналог не найден': '⚠️ No alternative found',
  'Для данного препарата не найден клинически обоснованный аналог в базе данных. Попробуйте исключить меньше веществ или выбрать другой препарат.':
    'No clinically grounded alternative was found in the database for this substance. Try excluding fewer substances or choose another one.',
  '💡 Калькулятор анализирует механизмы действия, терапевтический класс и грейд доказательности для подбора наиболее подходящей замены. Грейд A — высокий уровень доказательств, B — умеренный, C — низкий (механистический).':
    '💡 The calculator analyses mechanisms, therapeutic class and evidence grade to pick the best replacement. Grade A — high evidence, B — moderate, C — low (mechanistic).',
  Упаковка: 'Pack',
  исходник: 'original',
  'нет данных': 'no data',
  жен: 'female',
  муж: 'male',
  лет: 'y.o.',
  кг: 'kg',
  'тот же класс («{x}»), ': 'same class (“{x}”), ',
  'Паспорт вещества: всё из хаба в одном месте. Новых чисел нет — сборка из био/дозы/тайминга/синергии/лабов.':
    'Substance passport: everything from the hub in one place. No new numbers — assembled from bioavailability/dose/timing/synergy/labs.',
  '📄 Паспорт вещества': '📄 Substance passport',
  'Введите название (магний, креатин, NAC...)': 'Enter a name (magnesium, creatine, NAC...)',
  'Био: ': 'Bio: ',
  ' · ⚠ маркетинг': ' · ⚠ marketing',
  'опт.': 'opt.',
  '🎯 Размеченные исходы': '🎯 Labeled outcomes',
  '💉 AAS-тайминг: {x}': '💉 AAS timing: {x}',
  Инъекции: 'Injections',
  Орально: 'Oral',
  'Путь?': 'Route?',
  ' · в справочнике: {x}': ' · DB reference: {x}',
  'Детали — тайминг → 💉 AAS-зона. Не назначение.': 'Details — Timing → 💉 AAS zone. Not a prescription.',
  'Поиск по названию, описанию...': 'Search by name, description...',
  '📂 Категория': '📂 Category',
  'Все категории': 'All categories',
  '📦 Тип': '📦 Type',
  'Все типы': 'All types',
  БАД: 'Supplement',
  Фарма: 'Pharma',
  Пептиды: 'Peptides',
  '🔀 Сортировка': '🔀 Sort',
  'По биодоступности': 'By bioavailability',
  'По алфавиту': 'Alphabetically',
  'По числу форм': 'By number of forms',
  'Скрыть ААС/Rx/пептиды': 'Hide AAS/Rx/peptides',
  'Показать ААС/Rx/пептиды': 'Show AAS/Rx/peptides',
  '📈 График эффективной дозы': '📈 Effective dose chart',
  '🚀 Усилители всасывания': '🚀 Absorption enhancers',
  '⚠ Конкуренция за всасывание': '⚠ Absorption competition',
  '📋 Принципы биодоступности': '📋 Bioavailability principles',
  '🔄 Эквивалентная доза': '🔄 Equivalent dose',
  '🔬 Место всасывания': '🔬 Absorption site',
  '🎯 Терапевтическое окно': '🎯 Therapeutic window',
  '⏱ Период полувыведения': '⏱ Half-life',
  '🍽 С чем и когда': '🍽 With what and when',
  'Лучше:': 'Better:',
  'Избегать:': 'Avoid:',
  '🩸 Лабораторный контроль': '🩸 Lab monitoring',
  '💡 Умный подбор формы': '💡 Smart form selection',
  'Контекст: {x}': 'Context: {x}',
  'Доза ААС здесь не считается — она в калькуляторе поддержки/фарма-калькуляторе.':
    'AAS doses are not calculated here — see the support / pharma calculator.',
  '🧮 Точечный расчёт дозы': '🧮 Focused dose calculator',
  'Одно вещество, один вопрос: доза в окне и пределах реестра. Сравнение и стек — в главном калькуляторе поддержки.':
    'One substance, one question: dose within the window and registry limits. Comparison and stack live in the main support calculator.',
  'Поиск БАД по названию или id': 'Search supplements by name or id',
  'Вещество (БАД)': 'Substance (supplement)',
  '⚖️ Соль ↔ элемент': '⚖️ Salt ↔ element',
  '👤 Параметры': '👤 Parameters',
  '🧪 Анализы': '🧪 Labs',
  'Поиск ААС/Rx/пептида': 'Search AAS/Rx/peptide',
  'Выберите вещества (до 10)': 'Choose substances (up to 10)',
  'Выберите БАДы/препараты из каталога. При выборе 2+ появляется полный анализ стека: совместимость, конфликты, истощения, нагрузка.':
    'Choose supplements/drugs from the catalog. With 2+ selected you get a full stack analysis: compatibility, conflicts, depletion, load.',
  Вещество: 'Substance',
  'Поиск по названию...': 'Search by name...',
  '🔁 Дубли нутриента в стеке ({n})': '🔁 Nutrient duplicates in the stack ({n})',
  синергия: 'synergy',
  конфликт: 'conflict',
  осторожность: 'caution',
  неизвестно: 'unknown',
  'Режим приёма': 'Intake mode',
  'Справочник взаимодействий': 'Interactions reference',
  'Поиск по веществу или эффекту...': 'Search by substance or effect...',
  Все: 'All',
  Высокая: 'High',
  Средняя: 'Medium',
  Низкая: 'Low',
  Сохранить: 'Save',
  Копировать: 'Copy',
  Врачу: 'For doctor',
  Готово: 'Done',
};

/** Перевод строки по точному RU-ключу; EN → словарь, иначе честный RU-fallback. */
export function trCalc(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return CALC_EN_DICT[ru] ?? ru;
}

/** Шаблон с подстановкой `{key}`: сначала переводится шаблон, потом значения. */
export function trCalcT(locale: Locale, ruTemplate: string, vars: Record<string, string | number>): string {
  let out = trCalc(locale, ruTemplate);
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{${k}}`).join(String(v));
  }
  return out;
}

/** Хелпер-хук для компонентов: `const L = useCalcT(); L('...')`. */
export function useCalcT(): {
  locale: Locale;
  t: (ru: string) => string;
  tf: (ru: string, vars: Record<string, string | number>) => string;
} {
  const locale = useLocale();
  return {
    locale,
    t: (ru: string) => trCalc(locale, ru),
    tf: (ru: string, vars: Record<string, string | number>) => trCalcT(locale, ru, vars),
  };
}
