/**
 * arm-pro5-platform-rules.engine.ts — PRO-5 P2 правила снарядов 2026 + LMS-формат.
 *
 * Источники (проверено 2026-12-19): живой сайт Armlifting USA на 2026-12-19
 * недоступен (зависает ~14.9KB); страницы сверены по Wayback-снимкам 2026-09-05
 * и прилинкованным официальным Google Docs / Drive PDF / Sheets (открыты live
 * 2026-12-19), плюс IronMind live (RT / Apollon Axle / Hub / Block).
 * Честно: абсолютного WR нет у Raptor 1.75" (классовый лидерборд AUSA) и
 * Fat Gripz DOH (лидерборда нет); % от абсолютного WR для них не считается —
 * только кг + правила. RT женский: IronMind WR 77.2 (Гайдученко 2012), AUSA
 * W80+ Hafsa Mason 80.0 — классовый лидерборд, не WR. IronMind Block —
 * отдельный имплемент (WR 51.40/31.55) от обобщённого pinch_block 80/45.
 * PLATFORM_WR — канон `arm-platform.engine.ts`.
 */

export interface ImplementRule {
  implement: string;
  name: string;
  grip: string;
  timing: string;
  attempts: string;
  fouls: string[];
  wrNote: string; // честно: WR или «ориентира нет»
}

export const PLATFORM_RULES_2026: ImplementRule[] = [
  {
    implement: 'rolling_thunder',
    name: 'Rolling Thunder (60мм, 2 3/8")',
    grip: 'Хват ~по центру вращающейся ручки (15" Olympic pin + карабин), ручка ~параллельна земле; thumbless запрещён; касание невращающейся части = No lift',
    timing: '1 минута после вызова имени; контроль 1с до down-сигнала; ручка/рука не касаются тела',
    attempts:
      '60с после вызова: без лимита попыток в эту минуту; промах = попыток больше нет (AUSA-hosted RT PDF; IronMind live — 1 мин после вызова, без лимита попыток, 1 с контроль до down-сигнала); «заявки только вверх» — не правило RT, а эвристика LMS-формата (зависит от регламента)',
    fouls: [
      'Протяжка рукой/ручкой вверх по ноге = немедленный No lift',
      'Касание невращающейся части',
      'Касание тела / опора',
      'Сброс до down-сигнала / нет 1с контроля',
      'Thumbless',
      'Кроме мела — ничего',
    ],
    // IronMind live 2026-12-19: WR M 130.5 / F 77.2 (Гайдученко 22.09.2012);
    // AUSA Rolling Thunder leaderboard официально: W80+ Hafsa Mason 80.0
    // (классовый лидерборд; M125+ Тюкалов 130.5) — не единый абсолютный WR.
    wrNote:
      'IronMind WR (live 2026-12-19): M 130.5 / F 77.2 (Гайдученко 22.09.2012); AUSA Rolling Thunder leaderboard: W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR (M125+ Тюкалов 130.5); шкала приложения — 77.2',
  },
  {
    implement: 'apollon_axle',
    name: 'Apollon Axle (2″ = 51 мм)',
    grip: 'Только DOH, костяшки вперёд; thumbless и hook запрещены; сумо разрешено; лямки/разнохват нельзя',
    timing:
      'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала. AUSA-hosted PDF: время стартует, когда Axle загружен — 60с, чтобы начать подъём (пункта про 1с/лимит попыток в PDF нет)',
    attempts:
      'IronMind live: 1 минута после вызова, без лимита попыток в минуту; AUSA-hosted PDF не задаёт лимит 4 попыток и шаг 5/10 кг; Rising Bar — до 4 успешных попыток (регламент формата), LMS — 60с/без лимита попыток',
    fouls: [
      'Отдых на бёдрах / движение вниз',
      'Сброс до down-сигнала / не возврат на платформу',
      'Колени не заблокированы / плечи не назад',
      'Thumbless или hook',
      'Разнохват / лямки',
    ],
    // IronMind WR M 237.5 / F 137.9. Worlds 2026 — отдельный Axle 60мм (2 3/8"):
    // 60с на завершение подъёма после вызова; пункта «без лимита попыток» нет.
    wrNote:
      'IronMind WR: M 237.5 / F 137.9; AUSA Axle leaderboard: W80+ top 132.5, M125+ 237.5 (классовый). Worlds 2026 — отдельный Axle 60мм (2 3/8"): 60с на завершение подъёма после вызова, без пункта «без лимита попыток»',
  },
  {
    implement: 'saxon_bar',
    name: 'Saxon Bar 3"×4" (80×100 мм)',
    grip: 'DOH, костяшки вперёд; пальцы/ладони не могут заходить под гриф; thumbless-запрета в правилах Saxon нет',
    timing:
      '60с: по PDF — начать подъём после загрузки грифа; по Google Doc — завершить подъём после вызова имени. Worlds 2026 (2"×5" DL Medley, 60с, обычно 3 пина): промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100',
    attempts:
      'Super Series 2026 (Stage 1): без лимита попыток, но хост обязан объявить лимит, если он есть; промах = закончил, ниже идти нельзя; минимального шага увеличения нет (хост обязан объявить, если шаг ограничен)',
    fouls: [
      'Пальцы/ладони под грифом',
      'Пересгибание коленей (rebending knees)',
      'Захват не DOH / костяшки не вперёд',
      'Попытка на меньшем весе после промаха (Super Series: нельзя)',
    ],
    // Worlds 2026 — отдельная дисциплина: Saxon 2"×5" DL Medley (60с, обычно 3 пина;
    // промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м
    // пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).
    wrNote:
      'Единого абсолютного WR нет: AUSA 3"×4" leaderboard top M 142.5 / F 83; AUSA 2"×5" top M 140.6 / F 78 (классовые). Внутренний ориентир приложения 133 — не WR',
  },
  {
    implement: 'hub',
    name: 'IronMind Hub',
    grip: '15" pin; на старте все 5 подушечек пальцев рабочей руки касаются плиты у основания Hub; хват «дверная ручка» запрещён; Hub ~параллельно земле',
    timing:
      'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала, встать прямо и ждать down-сигнал; AUSA-hosted PDF: 1 минута, без лимита попыток (1с явно не прописана, фразы «fail = no further» нет)',
    attempts:
      '60с после вызова: без лимита попыток в минуту (лимита 4 попыток нет). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): любая комбинация пальцев выше фланца / вокруг периметра (не внутрь круга), не все пальцы обязаны касаться на старте; pin 10–15", 1 минута, без лимита попыток',
    fouls: [
      'Хват «дверной ручкой»',
      'Не все 5 подушечек на базе Hub на старте (Traditional)',
      'Касание тела',
      'Наклон Hub / не параллельно земле',
      'Нет стойки прямо / сброс до down-сигнала',
    ],
    wrNote:
      'IronMind WR: M 44.80 / F 28.51; AUSA Traditional Hub leaderboard top: M 40.8 / F 23.0 (классовый лидерборд)',
  },
  {
    implement: 'ironmind_block',
    name: 'IronMind Block (Blockbuster Pinch Grip Block)',
    grip: 'Хват по центру блока; 15" Olympic pin IronMind + карабин; блок ~параллельно земле; thumbless запрещён; вес включает Block + pin + карабин = 7.5 lb / 3.4 кг',
    timing:
      'IronMind live (2026-12-19): 1 минута после вызова; контроль 1с до down-сигнала; ждать down-сигнал; только обычный мел (жидкий запрещён). AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ/событие: 1 минута после вызова, без лимита попыток, thumbless запрещён, pin 15" IronMind, ~параллель, ждать down-сигнал, только мел (явного «1с» в PDF нет)',
    attempts: '60с после вызова: неограниченное число попыток в эту минуту (без лимита попыток)',
    fouls: [
      'Thumbless',
      'Сброс/движение вниз до down-сигнала / нет 1с контроля (IronMind live)',
      'Не по центру блока',
      'Блок не ~параллелен земле',
      'Касание тела / опора',
      'Кроме обычного мела — ничего (жидкий мел запрещён)',
    ],
    wrNote:
      'IronMind WR (live 2026-12-19): M 51.40 (Толонен 09.06.2018) / F 31.55 (Робертс 13.05.2017); AUSA IronMind Block leaderboard top M 46.49 / F 21.1 — классовый, ниже WR; AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ; обобщённый блок хаба 80/45 — не WR IronMind Block',
  },
  {
    implement: 'raptor_1h',
    name: 'Raptor 1.75" (1H)',
    grip: '10–15" pin; хват по центру, ~параллельно; thumbless запрещён, hook запрещён; свободная рука не касается тела/снаряда; касание невращающейся части = No lift; протяжка вверх по ноге = No lift',
    timing: '60с на завершение подъёма после вызова имени (Google Doc Raptor)',
    attempts:
      'Super Series Stage 1 (One Hand 1.75" Raptor DL): неограниченно попыток (хост может ограничить), промах = закончил / ниже идти нельзя, минимального шага нет; в самом Google Doc Raptor нет текста про LMS/unlimited/only-up',
    fouls: [
      'Протяжка рукой/ручкой вверх по ноге = No lift',
      'Касание невращающейся части',
      'Thumbless',
      'Hook (замок)',
      'Свободная рука касается тела/снаряда',
    ],
    wrNote: 'AUSA 1.75" Raptor leaderboard: top M 127.5 / F 82.5 — классовый лидерборд, единого абсолютного WR нет',
  },
  {
    implement: 'grandfather_clock',
    name: 'Grandfather Clock / Hilt',
    grip: 'Аутентичный Rogue Grandfather Clock или Grip Genie Hilt; pin ≤15"; thumbless запрещён; пальцы не под низ; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся',
    timing: '1 минута после вызова имени; блоки под ноги разрешены; без видео-апелляции',
    attempts:
      'В минуту после вызова — без лимита попыток; промах = попыток больше нет. Super Series Stage 1 (Rogue Grandfather Clock DL): промах = закончил / ниже нельзя; минимального шага увеличения нет (хост обязан объявить лимит, если он есть)',
    fouls: [
      'Thumbless',
      'Пальцы под низ',
      'Свободная рука касается тела',
      'Опора весом на ноги (случайное касание ноги/диска допустимо)',
      'Промах → ниже идти нельзя (Super Series)',
    ],
    wrNote:
      'Внутренний ориентир приложения, не WR; AUSA Rogue GFC leaderboard top: M 137.2 / F 100.2 (классовый лидерборд)',
  },
  {
    implement: 'anvil',
    name: 'SSE (Staniewicz) Anvil (Worlds)',
    grip: 'Официальная SSE Anvil; Olympic loading pin ≤15" + карабин; thumbless запрещён; чрезмерно широкая сумо-стойка запрещена; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся',
    timing: '1 минута после вызова имени; блоки под ноги разрешены; без видео-апелляции',
    attempts: '60с после вызова: без лимита попыток в минуту; промах = попыток больше нет (лимита 4 попыток нет)',
    fouls: [
      'Thumbless',
      'Чрезмерно широкая сумо-стойка',
      'Свободная рука касается тела',
      'Опора весом на ноги (случайное касание ноги/диска допустимо)',
      'Вращение на локауте — down-сигнала нет',
    ],
    wrNote:
      'Внутренний ориентир приложения, не WR; SSE (Staniewicz) Anvil ≠ Rogue Anvil: AUSA Rogue Anvil leaderboard top M 117.9 / F 90.7; лидерборда SSE Anvil не найдено',
  },
  {
    implement: 'country_crush',
    name: 'Country Crush 2" (2H)',
    grip: 'Аутентичная текущая ручка; 15" Olympic pin; хват по центру, ~параллельно; DOH; thumbless запрещён; контакт с телом запрещён, кроме случайного',
    timing: '1 минута после вызова имени; попыток в минуту — без лимита; промах = попыток больше нет',
    attempts:
      '60с после вызова: без лимита попыток; промах = попыток больше нет (COUNTRY CRUSH RULES v2024; шага 2.5/5 кг нет)',
    fouls: [
      'Протяжка вверх по ноге = No lift',
      'Thumbless',
      'Контакт с телом (кроме случайного)',
      'Разнохват / не DOH',
    ],
    wrNote:
      'Внутренний ориентир приложения, не WR; AUSA 2" Country Crush leaderboard top: M 220.4 / F 132.5 (мастер; Carl Myerscough 220.0 в личной таблице) — «лучший известный ~198» устарел',
  },
  {
    implement: 'fat_gripz_doh',
    name: 'Two Hand DOH Blue Fat Gripz DL',
    grip: 'Genuine Blue Fat Gripz; гриф 20 кг или 45 lb; диаметр ≥27 мм; DOH костяшки вперёд; thumbless и hook запрещены; сумо разрешено',
    timing:
      'Super Series Stage 2: официальное событие «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 минута после вызова имени',
    attempts:
      'Super Series: без лимита попыток (хост может ограничить), промах = закончил / ниже нельзя, минимального шага увеличения нет (хост обязан объявить лимит, если он есть)',
    fouls: ['Отдых на бёдрах / движение вниз', 'Thumbless', 'Hook', 'Лямки', 'Не DOH / костяшки не вперёд'],
    wrNote:
      'Ориентира нет (лидерборда нет) — только кг (честно); официальное событие Super Series Stage 2, а не просто тренажёрный аксессуар',
  },
];

/** Алиасы ключей снарядов: UI/каталог (`raptor_175`, `fat_gripz`) → ключи PLATFORM_RULES_2026. */
const PLATFORM_RULE_ALIASES: Record<string, string> = {
  raptor_175: 'raptor_1h',
  raptor: 'raptor_1h',
  fat_gripz: 'fat_gripz_doh',
  blue_fat_gripz: 'fat_gripz_doh',
  block: 'ironmind_block',
  im_block: 'ironmind_block',
  'ironmind block': 'ironmind_block',
  ironmind_block: 'ironmind_block',
};

export function platformRuleFor(implement: string): ImplementRule | undefined {
  const raw = String(implement || '').toLowerCase();
  const key = PLATFORM_RULE_ALIASES[raw] || raw;
  return PLATFORM_RULES_2026.find((r) => r.implement === key);
}

/** Канон LMS-формата 2026 одной строкой (честно: шаг — эвристика приложения,
 *  1 с — правило живых страниц IronMind, а не общего LMS-формата AUSA). */
export const LMS_RULES_2026 =
  'LMS (General Rules, 2026): открывающий вес обязателен; 60с после вызова имени, попыток внутри минуты без лимита; промах = попыток больше нет. Шаг 2.5/5 кг — эвристика приложения: правила шаг не фиксируют (Super Series: минимального увеличения нет, хост обязан объявить лимиты). 1с контроль до down-сигнала — правило живых страниц IronMind (RT/Axle/Hub/Block), не общее правило LMS-формата AUSA; RT: только мел.';

/** LMS-лесенка до цели (паритет planLastManStanding, без импорта): только вверх. */
export function lmsLadderTo(targetKg: number): number[] {
  const t = Number(targetKg);
  if (!Number.isFinite(t) || t <= 0) return [];
  const step = t >= 100 ? 5 : 2.5;
  const out: number[] = [];
  let w = Math.round(t * 0.85 * 2) / 2;
  if (w < 2.5) w = 2.5;
  let guard = 0;
  while (w < t && guard++ < 12) {
    out.push(w);
    w = Math.round((w + step) * 2) / 2;
  }
  out.push(Math.round(t * 2) / 2);
  return out;
}
