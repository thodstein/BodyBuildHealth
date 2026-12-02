// ══════════════════════════════════════════════════════════════════════════════
//  LAB PRIORITY MAP — система приоритетов БАД/препаратов по анализам
//  Для каждого маркёра: упорядоченный список веществ (1-й/2-й/3-й выбор)
//  с порогом назначения (mild/moderate/severe) и бренд-неймом.
//
//  Интеграция:
//   - recommendation-engine.ts → getPrioritySubstances(marker, severity)
//   - engine.ts (calculateSupportTZ) → отбор по приоритету при наличии labs
//   - UI: бейдж приоритета рядом с названием вещества
// ══════════════════════════════════════════════════════════════════════════════

export type SeverityLevel = 'mild' | 'moderate' | 'severe';

export interface LabPriorityEntry {
  substanceId: string;        // id из SUPPORT_CATALOG_DATA
  priority: 1 | 2 | 3 | 4;    // 1-й/2-й/3-й/4-й выбор
  brandName?: string;         // коммерческое название (Легалон, Урсосан, и т.д.)
  reason: string;             // клиническое обоснование (почему это вещество для этого маркёра)
  minSeverity: SeverityLevel; // при какой степени отклонения назначать
}

export interface LabPriorityMap {
  marker: string;
  entries: LabPriorityEntry[];
}

// ══════════════════════════════════════════════════════════════════════════════
//  КАРТА ПРИОРИТЕТОВ
// ══════════════════════════════════════════════════════════════════════════════

export const LAB_PRIORITY_MAP: LabPriorityMap[] = [

  // ─── ПЕЧЕНЬ / Гепатобилиарная ───
  { marker: 'ALT', entries: [
    { substanceId: 'nac', priority: 1, brandName: 'Ацетилцистеин', reason: 'Донатор SH-групп → синтез глутатиона → детоксикация гепатотоксичных метаболитов', minSeverity: 'mild' },
    { substanceId: 'tudca', priority: 2, brandName: 'Урсосан / Урсофальк', reason: 'Гидрофильная жёлчная кислота → снижение ER-стресса, защита мембран гепатоцитов', minSeverity: 'moderate' },
    { substanceId: 'milk_thistle', priority: 3, brandName: 'Легалон / Силимар', reason: 'Силимарин → стабилизация мембран, антиоксидантная защита, регенерация', minSeverity: 'mild' },
    { substanceId: 'alpha_lipoic', priority: 4, brandName: 'Берлитион / Тиоктацид', reason: 'Активатор Nrf2 → ферменты фазы II, хелатация металлов, регенерация антиоксидантов', minSeverity: 'moderate' },
  ]},
  { marker: 'AST', entries: [
    { substanceId: 'nac', priority: 1, brandName: 'Ацетилцистеин', reason: 'Синтез глутатиона, нейтрализация свободных радикалов в гепатоцитах', minSeverity: 'mild' },
    { substanceId: 'tudca', priority: 2, brandName: 'Урсосан / Урсофальк', reason: 'Снижение ER-стресса, улучшение желчеоттока', minSeverity: 'moderate' },
    { substanceId: 'milk_thistle', priority: 3, brandName: 'Легалон / Силимар', reason: 'Мембранная защита, антиоксидантный эффект', minSeverity: 'mild' },
    { substanceId: 'alpha_lipoic', priority: 4, brandName: 'Берлитион', reason: 'Nrf2-активация, ферменты фазы II детоксикации', minSeverity: 'moderate' },
  ]},
  { marker: 'GGT', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'Урсосан / Урсофальк', reason: 'Стимуляция BSEP-зависимого желчеоттока, снижение холестаза', minSeverity: 'mild' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон / Силимар', reason: 'Силимарин → защита мембран жёлчных канальцев', minSeverity: 'mild' },
    { substanceId: 'phosphatidylcholine', priority: 3, brandName: 'Лецитин / Эссенциале', reason: 'Восстановление мембран гепатоцитов, улучшение текучести', minSeverity: 'moderate' },
  ]},
  { marker: 'Bilirubin', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'TUDCA / Урсосан (УДХК) — на выбор', reason: 'Улучшение желчеоттока, снижение конъюгированного билирубина', minSeverity: 'mild' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон', reason: 'Защита мембран, улучшение экскреции билирубина', minSeverity: 'mild' },
    { substanceId: 'vitamin_k2', priority: 3, brandName: 'Менахинон-7 (MK-7)', reason: 'Кофактор для синтеза факторов свёртывания в печени', minSeverity: 'moderate' },
  ]},
  { marker: 'DIRECT_BIL', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'TUDCA / Урсосан (УДХК) — на выбор', reason: 'Стимуляция BSEP, экскреция прямого билирубина с жёлчью', minSeverity: 'mild' },
    { substanceId: 'vitamin_k2', priority: 2, brandName: 'Менахинон-7', reason: 'Поддержка печёночного синтеза факторов свёртывания', minSeverity: 'moderate' },
  ]},
  { marker: 'ALP', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'TUDCA / Урсосан (УДХК) — на выбор', reason: 'Снижение холестатической ЩФ через улучшение желчеоттока', minSeverity: 'moderate' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон', reason: 'Мембранная защита жёлчных канальцев', minSeverity: 'moderate' },
  ]},
  { marker: 'AMMONIA', entries: [
    { substanceId: 'nac', priority: 1, brandName: 'Ацетилцистеин', reason: 'Связывание аммиака через глутатион, детоксикация', minSeverity: 'moderate' },
    { substanceId: 'glutamine', priority: 2, brandName: 'Глутамин', reason: 'Субстрат для синтеза глутамина → связывание аммиака в печени', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 3, brandName: 'Берлитион', reason: 'Активация детоксикационных путей', minSeverity: 'severe' },
  ]},
  { marker: 'LACTATE', entries: [
    { substanceId: 'coq10', priority: 1, brandName: 'Кудесан / Коэнзим Q10', reason: 'Митохондриальный перенос электронов, снижение лактата', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Берлитион', reason: 'Митохондриальная защита, антиоксидант', minSeverity: 'moderate' },
    { substanceId: 'shilajit', priority: 3, brandName: 'Мумиё / Шиладжит', reason: 'Адаптоген, улучшение клеточного энергообмена', minSeverity: 'severe' },
  ]},

  // ─── ССС / Сердечно-сосудистая ───
  { marker: 'LDL', entries: [
    { substanceId: 'bergamot', priority: 1, brandName: 'Бергамот / Кардио-Бергамот', reason: 'Полифенолы → ↓ LDL на 15-25%, без миопатии', minSeverity: 'mild' },
    { substanceId: 'fiber', priority: 2, brandName: 'Псиллиум (10–15 г/сут)', reason: 'Растворимая клетчатка → связывание жёлчных кислот → ↓ LDL', minSeverity: 'mild' },
    { substanceId: 'berberine', priority: 3, brandName: 'Берберин', reason: 'AMPK-активация → ↑ рецепторов LDL, ↓ PCSK9', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 4, brandName: 'Астаксантин 12 мг', reason: 'Защита частиц LDL от перекисного окисления', minSeverity: 'moderate' },
  ]},
  { marker: 'HDL', entries: [
    { substanceId: 'bergamot', priority: 1, brandName: 'Бергамот', reason: 'Улучшение соотношения ApoB/ApoA1 и липидного профиля', minSeverity: 'mild' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: 'Повышение функциональности HDL, защита от окисления', minSeverity: 'mild' },
    { substanceId: 'vitamin_e', priority: 3, brandName: 'Витамин E / Токоферол', reason: 'Антиоксидантная защита HDL от окисления', minSeverity: 'moderate' },
  ]},
  { marker: 'Triglycerides', entries: [
    { substanceId: 'omega3', priority: 1, brandName: 'Омакор / икосапент этил (очищенный ЭПК)', reason: '↓ синтез ТГ в печени (единственное доказанное показание для ЭПК)', minSeverity: 'mild' },
    { substanceId: 'berberine', priority: 2, brandName: 'Берберин', reason: 'AMPK-активация → ↓ синтез ТГ', minSeverity: 'moderate' },
    { substanceId: 'l_carnitine', priority: 3, brandName: 'L-Карнитин', reason: '↑ β-окисления СЖК, ↓ ТГ', minSeverity: 'moderate' },
  ]},
  { marker: 'BP_SYSTOLIC', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис', reason: 'Блокада AT1-рецепторов → вазодилатация, ↓ АД, нефропротекция', minSeverity: 'mild' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет', reason: 'β1-селективная блокада + NO-модуляция → ↓ АД + ↓ ЧСС', minSeverity: 'moderate' },
    { substanceId: 'diosmin', priority: 3, brandName: 'Диосмин / Детралекс', reason: 'Флавоноид → улучшение тонуса вен, микроциркуляции', minSeverity: 'mild' },
  ]},
  { marker: 'BP_DIASTOLIC', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис', reason: 'ARB → ↓ периферического сопротивления → ↓ диастолы', minSeverity: 'mild' },
    { substanceId: 'diosmin', priority: 2, brandName: 'Диосмин / Детралекс', reason: 'Венотоник, улучшение микроциркуляции', minSeverity: 'moderate' },
    { substanceId: 'pycnogenol', priority: 3, brandName: 'Пикногенол', reason: '↑ NO → вазодилатация, ↓ диастолического АД', minSeverity: 'moderate' },
  ]},
  { marker: 'HR', entries: [
    { substanceId: 'nebivolol', priority: 1, brandName: 'Небилет', reason: 'β1-блокада → ↓ ЧСС, ↓ работа сердца + NO-вазодилатация', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 2, brandName: 'Магний цитрат / Малат', reason: 'Блокада Ca-каналов → расслабление миокарда, ↓ ЧСС', minSeverity: 'mild' },
    { substanceId: 'l_theanine', priority: 3, brandName: 'L-Теанин', reason: '↑ α-волны → ↓ симпатического тонуса → ↓ ЧСС', minSeverity: 'mild' },
  ]},
  { marker: 'CK', entries: [
    { substanceId: 'coq10', priority: 1, brandName: 'Кудесан / Коэнзим Q10', reason: 'Митохондриальный субстрат → ↓ повреждения миоцитов → ↓ КФК', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 2, brandName: 'Магний', reason: 'Антиишемический эффект, ↓ мышечного повреждения', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 3, brandName: 'Берлитион', reason: 'Антиоксидантная защита миоцитов', minSeverity: 'severe' },
  ]},
  { marker: 'NT_PROBNP', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис', reason: '↓ преднагрузки → ↓ растяжения миокарда → ↓ NT-proBNP', minSeverity: 'moderate' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет', reason: '↓ работы сердца → ↓ напряжения стенки → ↓ NT-proBNP', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 3, brandName: 'Кудесан', reason: 'Энергетическая поддержка миокарда', minSeverity: 'severe' },
  ]},
  { marker: 'ENDOTHELIN1', entries: [
    { substanceId: 'pycnogenol', priority: 1, brandName: 'Пикногенол', reason: '↑ eNOS → ↑ NO → ↓ эндотелина-1', minSeverity: 'moderate' },
    { substanceId: 'telmisartan', priority: 2, brandName: 'Микардис (Rx — врач)', reason: 'ARB → ↓ экспрессии ET-1', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 3, brandName: 'Астаксантин 12 мг', reason: '↓ окислительного стресса эндотелия → ↓ ET-1', minSeverity: 'severe' },
  ]},
  { marker: 'NO_MARKER', entries: [
    { substanceId: 'pycnogenol', priority: 1, brandName: 'Пикногенол', reason: 'Активация eNOS → ↑ синтез NO', minSeverity: 'mild' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет (Rx — врач)', reason: 'β3-агонизм → ↑ NO-зависимая вазодилатация', minSeverity: 'moderate' },
    { substanceId: 'telmisartan', priority: 3, brandName: 'Микардис (Rx — врач)', reason: 'ARB → улучшение функции эндотелия', minSeverity: 'moderate' },
  ]},

  // ─── ГЕМАТОЛОГИЯ / Кровь ───
  { marker: 'HCT', entries: [
    { substanceId: 'serrapeptase', priority: 1, brandName: 'Серрапептаза / Серрата', reason: 'Расщепление α2-макроглобулина → ↑ фибринолиз → улучшение текучести крови', minSeverity: 'mild' },
    { substanceId: 'nattokinase', priority: 2, brandName: 'Наттокиназа', reason: 'Прямая активация плазминогена → фибринолиз, ↓ вязкости', minSeverity: 'mild' },
    { substanceId: 'naringin', priority: 3, brandName: 'Нарингин / Грейпфрут экстракт', reason: 'Поддержка реологии, контроль дозировки с CYP3A4', minSeverity: 'moderate' },
    { substanceId: 'lumbrokinase', priority: 4, brandName: 'Лумброкиназа', reason: 'Мощный фибринолитик, ↓ фибриногена', minSeverity: 'severe' },
  ]},
  { marker: 'HGB', entries: [
    { substanceId: 'serrapeptase', priority: 1, brandName: 'Серрапептаза', reason: 'Улучшение микроциркуляции, ↓ вязкости при высоком Hb', minSeverity: 'mild' },
    { substanceId: 'nattokinase', priority: 2, brandName: 'Наттокиназа', reason: 'Фибринолиз, ↓ тромбообразования при высоком Hb', minSeverity: 'mild' },
    { substanceId: 'curcumin_sup', priority: 3, brandName: 'Куркумин', reason: 'Поддержка реологии и эндотелия при высоком Hb (без железа!)', minSeverity: 'moderate' },
  ]},
  { marker: 'PLT', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин', reason: '↓ воспалительного тромбоцитоза', minSeverity: 'moderate' },
    { substanceId: 'nattokinase', priority: 2, brandName: 'Наттокиназа', reason: 'Фибринолитик при тромбоцитозе (не при антикоагулянтах)', minSeverity: 'moderate' },
  ]},
  { marker: 'D-dimer', entries: [
    { substanceId: 'serrapeptase', priority: 1, brandName: 'Серрапептаза', reason: 'Расщепление фибрина в плазме → ↓ D-димера', minSeverity: 'mild' },
    { substanceId: 'nattokinase', priority: 2, brandName: 'Наттокиназа', reason: 'Активация плазминогена → ↓ фибрина → ↓ D-димера', minSeverity: 'mild' },
    { substanceId: 'naringin', priority: 3, brandName: 'Нарингин', reason: 'Реологическая поддержка (учитывать CYP3A4)', minSeverity: 'moderate' },
    { substanceId: 'lumbrokinase', priority: 4, brandName: 'Лумброкиназа', reason: 'Фибринолитик (консультация врача обязательна)', minSeverity: 'severe' },
  ]},
  { marker: 'Fibrinogen', entries: [
    { substanceId: 'serrapeptase', priority: 1, brandName: 'Серрапептаза', reason: 'Протеолиз фибриногена → ↓ уровня', minSeverity: 'moderate' },
    { substanceId: 'nattokinase', priority: 2, brandName: 'Наттокиназа', reason: 'Прямой фибринолитик, ↓ фибриногена', minSeverity: 'moderate' },
    { substanceId: 'curcumin_sup', priority: 3, brandName: 'Куркумин', reason: '↓ воспалительной гиперфибриногенемии', minSeverity: 'moderate' },
  ]},
  { marker: 'ESR', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин / Куркуминоид', reason: 'NF-κB-ингибиция → ↓ воспалительных маркёров → ↓ СОЭ', minSeverity: 'mild' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: '↓ окислительного стресса и системного воспаления', minSeverity: 'mild' },
    { substanceId: 'ashwagandha', priority: 3, brandName: 'Ашваганда (вне курса ААС)', reason: 'Иммуно-модуляция (не на курсе ААС)', minSeverity: 'moderate' },
  ]},

  // ─── ПОЧКИ / Почечная ───
  { marker: 'Creatinine', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал / Astragalus membranaceus', reason: 'Антиапоптозный эффект в клубочках, ↓ протеинурии, ↑ eGFR', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Осмопротекция, антиоксидантная защита тубулярных клеток', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 3, brandName: 'Кордицепс / Cordyceps sinensis', reason: 'Улучшение почечного кровотока, ↓ креатинина', minSeverity: 'moderate' },
  ]},
  { marker: 'Urea', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал', reason: '↓ катаболизма белков → ↓ мочевины, нефропротекция', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Осмопротекция тубулярных клеток', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 3, brandName: 'Кордицепс', reason: 'Улучшение почечной гемодинамики', minSeverity: 'moderate' },
  ]},
  { marker: 'CYSTATIN_C', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал', reason: 'Антиапоптозный эффект → ↓ повреждения клубочков → ↓ цистатина C', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 2, brandName: 'Кордицепс', reason: 'Улучшение почечного кровотока, нефропротекция', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 3, brandName: 'Таурин', reason: 'Защита тубулярных клеток', minSeverity: 'moderate' },
  ]},
  { marker: 'URIC_ACID', entries: [
    { substanceId: 'taurine', priority: 1, brandName: 'Таурин', reason: '↑ экскреция уратов почками → ↓ мочевой кислоты', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 2, brandName: 'Кордицепс', reason: '↓ синтеза уратов, ↑ экскреция', minSeverity: 'moderate' },
    { substanceId: 'astragalus', priority: 3, brandName: 'Астрагал', reason: 'Нефропротекция при гиперурикемии', minSeverity: 'severe' },
  ]},
  { marker: 'EGFR', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал', reason: '↑ клубочковой фильтрации, нефропротекция', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Защита тубулярных клеток, улучшение фильтрации', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 3, brandName: 'Кордицепс', reason: 'Улучшение почечного кровотока → ↑ eGFR', minSeverity: 'moderate' },
  ]},
  { marker: 'PROTEIN_URINE', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал', reason: 'Доказано ↓ протеинурии при хронической болезни почек', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Защита тубулярных клеток от протеинового повреждения', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 3, brandName: 'Кордицепс', reason: 'Улучшение почечной гемодинамики, ↓ протеинурии', minSeverity: 'moderate' },
  ]},
  { marker: 'MICROALB', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал', reason: '↓ микроальбуминурии на ранних стадиях нефропатии', minSeverity: 'mild' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Защита тубулярных клеток', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 3, brandName: 'Кордицепс', reason: 'Улучшение почечного кровотока', minSeverity: 'moderate' },
  ]},

  // ─── ЭНДОКРИННАЯ / Гормоны ───
  { marker: 'TT', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк (пиколинат / бисглицинат)', reason: 'Кофактор 17β-HSD → синтез тестостерона, ↓ ароматизации', minSeverity: 'moderate' },
    { substanceId: 'boron', priority: 2, brandName: 'Бор (3 мг/день)', reason: '↓ SHBG → ↑ свободного T, ↓ экскреции T почками', minSeverity: 'moderate' },
    { substanceId: 'tongkat_ali', priority: 3, brandName: 'Тонгкат Али / Eurycoma longifolia', reason: '↑ LH → ↑ синтеза T, ↓ SHBG', minSeverity: 'moderate' },
    { substanceId: 'shilajit', priority: 4, brandName: 'Мумиё / Шиладжит', reason: '↑ синтеза T через гонадотропный эффект', minSeverity: 'severe' },
  ]},
  { marker: 'FT', entries: [
    { substanceId: 'boron', priority: 1, brandName: 'Бор (3-6 мг/день)', reason: '↓ SHBG → ↑ свободного T (доказано +28% за 7 дней)', minSeverity: 'moderate' },
    { substanceId: 'tongkat_ali', priority: 2, brandName: 'Тонгкат Али', reason: '↑ свободного T через ↓ SHBG', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк', reason: 'Кофактор синтеза T, ↓ ароматизации', minSeverity: 'moderate' },
  ]},
  { marker: 'E2', entries: [
    { substanceId: 'dim', priority: 1, brandName: 'DIM / Индол-3-карбинол', reason: 'Сдвиг метаболизма E2 в сторону 2-гидрокси (защитный)', minSeverity: 'mild' },
    { substanceId: 'indinol', priority: 2, brandName: 'Индинол / Indinol Forte', reason: 'I3C → DIM в организме, ↓ эстрогенной нагрузки', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк', reason: 'Ингибиция ароматазы (через ↓ PGE2)', minSeverity: 'moderate' },
  ]},
  { marker: 'PRL', entries: [
    { substanceId: 'vitex', priority: 1, brandName: 'Витекс / Агнукастон', reason: 'Дофаминергический эффект → ↓ пролактина (натуральный)', minSeverity: 'mild' },
    { substanceId: 'p5p', priority: 2, brandName: 'P-5-P / Пиридоксаль-5-фосфат', reason: 'Кофактор L-ДОФА → дофамин → ↓ пролактина', minSeverity: 'mild' },
    { substanceId: 'cabergoline', priority: 3, brandName: 'Достинекс / Каберголин', reason: 'D2-агонист → мощное ↓ пролактина (применяется при >40 нг/мл)', minSeverity: 'moderate' },
  ]},
  { marker: 'LH', entries: [
    { substanceId: 'enclomiphene', priority: 1, brandName: 'Энкломифен / Androxal', reason: 'Антагонист эстрогеновых рецепторов гипофиза → ↑ LH/FSH', minSeverity: 'moderate' },
    { substanceId: 'daa', priority: 2, brandName: 'D-аспарагиновая кислота (DAA)', reason: '↑ GnRH → ↑ LH (краткосрочно 7-12 дней)', minSeverity: 'moderate' },
    { substanceId: 'tamoxifen', priority: 3, brandName: 'Тамоксифен / Нолвадекс', reason: 'SERM → ↑ LH/FSH в ПКТ', minSeverity: 'moderate' },
  ]},
  { marker: 'FSH', entries: [
    { substanceId: 'enclomiphene', priority: 1, brandName: 'Энкломифен / Androxal', reason: 'Антагонист рецепторов → ↑ FSH/LH', minSeverity: 'moderate' },
    { substanceId: 'daa', priority: 2, brandName: 'DAA', reason: '↑ GnRH → ↑ FSH/LH', minSeverity: 'moderate' },
    { substanceId: 'tamoxifen', priority: 3, brandName: 'Тамоксифен', reason: 'SERM для восстановления оси HPTA', minSeverity: 'moderate' },
  ]},
  { marker: 'SHBG', entries: [
    { substanceId: 'boron', priority: 1, brandName: 'Бор (3-6 мг)', reason: 'Доказано ↓ SHBG на 20-30% → ↑ свободного T', minSeverity: 'moderate' },
    { substanceId: 'tongkat_ali', priority: 2, brandName: 'Тонгкат Али', reason: '↓ SHBG через ↓ экспрессии гена SHBG', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк', reason: '↓ SHBG при дефиците Zn', minSeverity: 'moderate' },
  ]},
  { marker: 'DHT', entries: [
    { substanceId: 'saw_palmetto', priority: 1, brandName: 'Со Пальметто / Сереноа', reason: 'Ингибиция 5α-редуктазы → ↓ DHT (мощный растительный)', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Ингибиция 5α-редуктазы (особенно при дефиците Zn)', minSeverity: 'moderate' },
  ]},
  { marker: 'CORTISOL', entries: [
    { substanceId: 'ashwagandha', priority: 1, brandName: 'Ашваганда / KSM-66', reason: '↓ кортизола на 20-30% (доказано в RCT), адаптоген', minSeverity: 'mild' },
    { substanceId: 'phosphatidylserine', priority: 2, brandName: 'Фосфатидилсерин', reason: '↓ кортизола при стрессе (особенно после тренировок)', minSeverity: 'moderate' },
    { substanceId: 'magnesium_l_threonate', priority: 3, brandName: 'Mg L-треонат', reason: '↓ HPA-оси, улучшение сна → ↓ кортизола', minSeverity: 'moderate' },
    { substanceId: 'l_theanine', priority: 4, brandName: 'L-Теанин', reason: '↑ α-волны → ↓ стресс-ответа → ↓ кортизола', minSeverity: 'mild' },
  ]},
  { marker: 'DHEA_S', entries: [
    { substanceId: 'ashwagandha', priority: 1, brandName: 'Ашваганда / KSM-66', reason: '↑ DHEA-S через адаптогенный эффект', minSeverity: 'moderate' },
    { substanceId: 'shilajit', priority: 2, brandName: 'Мумиё / Шиладжит', reason: '↑ DHEA-S, ↑ T (доказано в исследованиях)', minSeverity: 'moderate' },
    { substanceId: 'pregnenolone', priority: 3, brandName: 'Прегненолон / "гормон памяти"', reason: 'Прямой предшественник DHEA-S', minSeverity: 'severe' },
  ]},
  { marker: 'TSH', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк', reason: 'Кофактор TRH → TSH → T4, ↓ TSH при дефиците Zn', minSeverity: 'moderate' },
    { substanceId: 'selenium_sup', priority: 2, brandName: 'Селен (200 мкг)', reason: 'Кофактор дейодиназы D1 → T4→T3, ↓ TSH', minSeverity: 'moderate' },
    { substanceId: 'ashwagandha', priority: 3, brandName: 'Ашваганда', reason: '↓ TSH при субклиническом гипотиреозе', minSeverity: 'moderate' },
  ]},
  { marker: 'FT3', entries: [
    { substanceId: 'ashwagandha', priority: 1, brandName: 'Ашваганда', reason: '↑ T3/T4 при субклиническом гипотиреозе', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Кофактор дейодиназы, ↓ конверсии T4→T3 при дефиците', minSeverity: 'moderate' },
    { substanceId: 'selenium_sup', priority: 3, brandName: 'Селен', reason: 'Кофактор дейодиназы D1/D2 → T4→T3', minSeverity: 'moderate' },
  ]},
  { marker: 'FT4', entries: [
    { substanceId: 'ashwagandha', priority: 1, brandName: 'Ашваганда', reason: '↑ синтеза T4 в щитовидной железе', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Кофактор синтеза T4', minSeverity: 'moderate' },
    { substanceId: 'selenium_sup', priority: 3, brandName: 'Селен', reason: 'Защита щитовидной железы от окислительного стресса', minSeverity: 'moderate' },
  ]},

  // ─── МЕТАБОЛИЧЕСКАЯ / Глюкоза ───
  { marker: 'GLU', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин (500 мг × 3)', reason: 'AMPK-активация → ↑ чувствительности к инсулину, ↓ глюкозы (сопоставимо с метформином)', minSeverity: 'mild' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Берлитион / Тиоктацид', reason: '↑ транспорта глюкозы (GLUT4), ↓ инсулинорезистентности', minSeverity: 'moderate' },
    { substanceId: 'chromium', priority: 3, brandName: 'Хром (пиколинат)', reason: 'Кофактор инсулиновых рецепторов, ↓ глюкозы', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 4, brandName: 'Таурин', reason: '↑ чувствительности β-клеток, ↓ глюкозы', minSeverity: 'moderate' },
  ]},
  { marker: 'HbA1c', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: '↓ HbA1c на 0.7-1.0% (мета-анализ), AMPK-активация', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Берлитион', reason: '↓ инсулинорезистентности → ↓ гликирования Hb', minSeverity: 'moderate' },
    { substanceId: 'chromium', priority: 3, brandName: 'Хром', reason: 'Кофактор инсулина → ↓ глюкозы → ↓ HbA1c', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 4, brandName: 'Витамин D3', reason: '↑ чувствительности к инсулину при дефиците D', minSeverity: 'moderate' },
  ]},
  { marker: 'INS', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: 'AMPK → ↑ чувствительности к инсулину → ↓ уровня инсулина', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Берлитион', reason: 'GLUT4-транспорт → ↓ потребности в инсулине', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Магний', reason: 'Кофактор инсулиновых рецепторов (↓ Mg = ↑ IR)', minSeverity: 'moderate' },
  ]},
  { marker: 'HOMAIR', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: 'Доказано ↓ HOMA-IR на 40-50% (мета-анализ)', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Берлитион', reason: '↓ IR через GLUT4-транспорт', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Магний', reason: '↓ IR при дефиците Mg (кофактор тирозинкиназы)', minSeverity: 'moderate' },
  ]},
  { marker: 'HOMOCYSTEINE', entries: [
    { substanceId: 'methylfolate', priority: 1, brandName: 'Метилфолат (5-MTHF)', reason: 'Активная форма фолата → реметилирование гомоцистеина', minSeverity: 'moderate' },
    { substanceId: 'methylcobalamin', priority: 2, brandName: 'Метилкобаламин (B12)', reason: 'Кофактор метионинсинтазы → гомоцистеин → метионин', minSeverity: 'moderate' },
    { substanceId: 'tmg', priority: 3, brandName: 'ТМГ / Бетаин', reason: 'Донор метильных групп → ↓ гомоцистеина на 10-15%', minSeverity: 'moderate' },
    { substanceId: 'vitamin_b6', priority: 4, brandName: 'B6 / P-5-P', reason: 'Кофактор цистатионин-β-синтазы → транссульфурирование', minSeverity: 'moderate' },
  ]},

  // ─── ВОСПАЛЕНИЕ / Иммунная ───
  { marker: 'CRP', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин (с пиперином)', reason: 'NF-κB-ингибиция → ↓ воспалительных цитокинов → ↓ СРБ', minSeverity: 'mild' },
    { substanceId: 'berberine', priority: 2, brandName: 'Берберин', reason: 'AMPK + ↓ провоспалительных цитокинов → ↓ СРБ', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 3, brandName: 'Астаксантин 12 мг', reason: '↓ окислительного стресса и системного воспаления', minSeverity: 'mild' },
    { substanceId: 'bergamot', priority: 4, brandName: 'Бергамот / Кардио-Бергамот', reason: 'Полифенолы → ↓ СРБ и провоспалительного статуса', minSeverity: 'moderate' },
    { substanceId: 'probiotic', priority: 4, brandName: 'Пробиотик (Lactobacillus+)', reason: '↓ системного воспаления через ось кишечник-иммунитет', minSeverity: 'moderate' },
  ]},
  { marker: 'TNF_ALPHA', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин (с пиперином)', reason: 'NF-κB-ингибиция → ↓ экспрессии TNF-α', minSeverity: 'moderate' },
    { substanceId: 'berberine', priority: 2, brandName: 'Берберин', reason: 'AMPK + снижение провоспалительных цитокинов → ↓ TNF-α', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 3, brandName: 'Астаксантин 12 мг', reason: '↓ провоспалительных цитокинов (TNF-α/IL-6)', minSeverity: 'moderate' },
  ]},
  { marker: 'IL6', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин (с пиперином)', reason: 'NF-κB-ингибиция → ↓ IL-6', minSeverity: 'moderate' },
    { substanceId: 'berberine', priority: 2, brandName: 'Берберин', reason: 'AMPK + ↓ провоспалительных цитокинов → ↓ IL-6', minSeverity: 'moderate' },
    { substanceId: 'bergamot', priority: 3, brandName: 'Бергамот', reason: 'Полифенолы → ↓ IL-6 и системного воспаления', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 4, brandName: 'Астаксантин 12 мг', reason: '↓ окислительного стресса → ↓ IL-6', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 4, brandName: 'Витамин D3 (2000–4000 МЕ)', reason: '↓ IL-6 через VDR-рецепторы (при дефиците D)', minSeverity: 'moderate' },
  ]},

  // ─── ВИТАМИНЫ И МИНЕРАЛЫ ───
  { marker: 'VITD', entries: [
    { substanceId: 'vitamin_d3', priority: 1, brandName: 'Витамин D3 (2000–4000 МЕ)', reason: 'Восполнение дефицита, ↑ 25(OH)D (EFSA UL 4000 МЕ/сут)', minSeverity: 'mild' },
    { substanceId: 'vitamin_k2', priority: 2, brandName: 'K2 / Менахинон-7 (MK-7)', reason: 'Кофактор для использования D3 (синтез остеокальцина)', minSeverity: 'mild' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Магний', reason: 'Кофактор гидроксилирования D3 в печени/почках', minSeverity: 'moderate' },
  ]},
  { marker: 'B12', entries: [
    { substanceId: 'methylcobalamin', priority: 1, brandName: 'Метилкобаламин / B12-Метил', reason: 'Активная форма B12, ↑ уровня в сыворотке, ↑ метилирование', minSeverity: 'moderate' },
    { substanceId: 'folate', priority: 2, brandName: 'Фолат / Метилфолат', reason: 'Синергия с B12 для эритропоэза, ↓ гомоцистеина', minSeverity: 'moderate' },
    { substanceId: 'tmg', priority: 3, brandName: 'ТМГ / Бетаин', reason: 'Донор метильных групп (синергия с B12)', minSeverity: 'moderate' },
  ]},
  { marker: 'FOL', entries: [
    { substanceId: 'methylfolate', priority: 1, brandName: 'Метилфолат (5-MTHF)', reason: 'Активная форма фолата, ↑ уровня фолата в сыворотке', minSeverity: 'moderate' },
    { substanceId: 'methylcobalamin', priority: 2, brandName: 'Метилкобаламин', reason: 'Синергия с фолатом для синтеза ДНК', minSeverity: 'moderate' },
    { substanceId: 'tmg', priority: 3, brandName: 'ТМГ', reason: 'Поддержка метилирования (синергия с фолатом)', minSeverity: 'moderate' },
  ]},
  { marker: 'FERRITIN', entries: [] }, // двусторонний (низкий vs высокий) + строгий gate по HCT/Hb — через TIER_RULES и guardrail
  { marker: 'IRON', entries: [
    { substanceId: 'vitamin_c', priority: 1, brandName: 'Витамин C / Аскорбинка', reason: '↑ всасывания железа в кишечнике (только при подтверждённом дефиците без ↑HCT)', minSeverity: 'moderate' },
    { substanceId: 'folate', priority: 2, brandName: 'Фолат', reason: 'Кофактор эритропоэза при дефиците железа', minSeverity: 'moderate' },
    { substanceId: 'vitamin_b12', priority: 3, brandName: 'B12', reason: 'Синергия для эритропоэза', minSeverity: 'moderate' },
  ]},
  { marker: 'MAGNESIUM', entries: [
    { substanceId: 'magnesium', priority: 1, brandName: 'Магний (цитрат/малат/глицинат)', reason: 'Прямое восполнение дефицита Mg', minSeverity: 'mild' },
    { substanceId: 'magnesium_l_threonate', priority: 2, brandName: 'Mg L-треонат (Magtein)', reason: 'Преодолевает ГЭБ, ↑ Mg в мозге, улучшение сна', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 3, brandName: 'Таурин', reason: 'Синергия с Mg для работы сердца и нервной системы', minSeverity: 'moderate' },
  ]},
  { marker: 'ZINC', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк (пиколинат 25 мг)', reason: 'Восполнение дефицита, ↑ иммунитета (EFSA UL 25 мг/сут)', minSeverity: 'mild' },
    { substanceId: 'boron', priority: 2, brandName: 'Бор', reason: 'Синергия с Zn для синтеза T, ↓ SHBG', minSeverity: 'moderate' },
  ]},
  { marker: 'SELENIUM', entries: [
    { substanceId: 'selenium_sup', priority: 1, brandName: 'Селен (200 мкг / Selenomethionine)', reason: 'Субстрат для синтеза селено-протеинов (EFSA UL 255 мкг/сут)', minSeverity: 'mild' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Синергия Se+Zn для иммунитета и щитовидной железы', minSeverity: 'moderate' },
  ]},
  { marker: 'POTASSIUM', entries: [
    { substanceId: 'magnesium', priority: 1, brandName: 'Магний', reason: 'Синергия Mg+K для ритма сердца, ↓ аритмий', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Осмопротекция, баланс электролитов', minSeverity: 'moderate' },
  ]},
  { marker: 'CALCIUM', entries: [
    { substanceId: 'vitamin_k2', priority: 1, brandName: 'K2 (MK-7)', reason: 'Направляет Ca в кости, ↓ кальцификации сосудов (без D3 при гиперкальциемии!)', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 2, brandName: 'Магний', reason: 'Антагонист Ca, ↓ сосудистой кальцификации', minSeverity: 'moderate' },
  ]},

  // ─── ПРОСТАТА ───
  { marker: 'PSA', entries: [
    { substanceId: 'saw_palmetto', priority: 1, brandName: 'Со Пальметто / Простамол', reason: '5α-редуктаза ингибиция → ↓ DHT → ↓ PSA, ↓ гиперплазии', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Антиоксидантная защита простаты, ↓ воспаления', minSeverity: 'moderate' },
  ]},

  // ─── КОСТИ ───
  { marker: 'PARATHYROID', entries: [
    { substanceId: 'vitamin_d3', priority: 1, brandName: 'Витамин D3', reason: '↑ всасывания Ca → ↓ ПТГ (feedback)', minSeverity: 'moderate' },
    { substanceId: 'vitamin_k2', priority: 2, brandName: 'K2 (MK-7)', reason: '↑ остеокальцина → ↓ ПТГ', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Магний', reason: 'Кофактор секреции ПТГ, чувствительности рецепторов', minSeverity: 'moderate' },
  ]},
  { marker: 'OSTEOCALCIN', entries: [
    { substanceId: 'vitamin_k2', priority: 1, brandName: 'K2 (MK-7)', reason: 'γ-карбоксилирование остеокальцина → активная форма', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 2, brandName: 'Витамин D3', reason: '↑ синтеза остеокальцина в остеобластах', minSeverity: 'moderate' },
  ]},

  // ─── НОВЫЕ: проблемно-ориентированные маркеры ───
  { marker: 'NT_PROBNP', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис', reason: 'ARB → ↓ постнагрузки → ↓ растяжения миокарда → ↓ NT-proBNP', minSeverity: 'mild' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет', reason: 'β1-блокада + NO → ↓ ЧСС + ↓ АД → ↓ NT-proBNP', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 3, brandName: 'Коэнзим Q10', reason: 'Митохондриальная поддержка миокарда → ↓ NT-proBNP', minSeverity: 'moderate' },
  ]},
  { marker: 'GGT', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'Урсосан / Урсофальк', reason: 'Стимуляция BSEP-зависимого желчеоттока, снижение холестаза', minSeverity: 'mild' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон / Силимар', reason: 'Силимарин → защита мембран жёлчных канальцев', minSeverity: 'mild' },
    { substanceId: 'phosphatidylcholine', priority: 3, brandName: 'Лецитин / Эссенциале', reason: 'Восстановление мембран гепатоцитов', minSeverity: 'moderate' },
  ]},
  { marker: 'BILE_ACIDS', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'Урсосан / Урсофальк', reason: 'Гидрофильная жёлчная кислота → конкуренция с токсичными жёлчными к-тами', minSeverity: 'mild' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон', reason: 'Защита гепатоцитов от детергентного действия жёлчных кислот', minSeverity: 'moderate' },
  ]},
  { marker: 'ALDOSTERONE', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис', reason: 'ARB → ↓ секреции альдостерона → ↓ задержка Na+/H₂O', minSeverity: 'mild' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: 'Осморегулятор → ↓ альдостерон через нормализацию Na+/K+', minSeverity: 'moderate' },
  ]},
  { marker: 'RENIN', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис', reason: 'ARB → ↑ ренина по обратной связи (компенсаторно), ↓ эффект ATII', minSeverity: 'moderate' },
  ]},
  { marker: 'VITAMIN_B6', entries: [
    { substanceId: 'p5p', priority: 1, brandName: 'Пиридоксаль-5-фосфат / B6', reason: 'Активная форма B6 → ↓ пролактина (дофаминергический кофактор)', minSeverity: 'mild' },
    { substanceId: 'methylfolate', priority: 2, brandName: 'Метилфолат', reason: 'Метилирование + гомоцистеин (синергия с B6)', minSeverity: 'mild' },
  ]},
  { marker: 'COPPER', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк', reason: 'Антагонист меди — конкурентное всасывание, восстановление Zn:Cu', minSeverity: 'moderate' },
  ]},
  { marker: 'ZINC', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк (пиколинат 30-50 мг)', reason: 'Кофактор ароматазы, 5α-редуктазы, >300 ферментов', minSeverity: 'mild' },
    { substanceId: 'boron', priority: 2, brandName: 'Бор', reason: 'Синергия с цинком — ↑ тестостерон + ↓ SHBG', minSeverity: 'mild' },
  ]},
  { marker: 'SELENIUM', entries: [
    { substanceId: 'selenium_sup', priority: 1, brandName: 'Селен 200 мкг', reason: 'Кофактор глутатионпероксидазы → антиоксидантная защита', minSeverity: 'mild' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Синергия: Zn + Se → тиреоидная функция', minSeverity: 'mild' },
  ]},
  { marker: 'VITAMIN_E', entries: [
    { substanceId: 'vitamin_e', priority: 1, brandName: 'Витамин E (токоферол)', reason: 'Антиоксидант ЛПНП → защита от окисления → ↓ атеросклероз', minSeverity: 'mild' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: 'Синергия: защищает липидные мембраны от перекисного окисления', minSeverity: 'mild' },
  ]},
  { marker: 'DFI', entries: [
    { substanceId: 'nac', priority: 1, brandName: 'Ацетилцистеин', reason: 'Донатор SH-групп → восстановление глутатиона → ↓ оксидативного повреждения ДНК', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 2, brandName: 'Коэнзим Q10 300 мг', reason: 'Митохондриальная защита сперматозоидов → ↓ DFI', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк 25 мг', reason: 'Стабилизация хроматина сперматозоидов → ↓ фрагментации (EFSA UL 25 мг)', minSeverity: 'moderate' },
    { substanceId: 'selenium_sup', priority: 4, brandName: 'Селен 200 мкг', reason: 'GPx-4 → защита ДНК сперматозоидов от перекисного окисления', minSeverity: 'severe' },
  ]},
  { marker: 'TPO_AB', entries: [
    { substanceId: 'selenium_sup', priority: 1, brandName: 'Селен 200 мкг', reason: '↓ аутоантител к ТПО на 20-40% за 3-6 мес', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 2, brandName: 'Витамин D3 2000–4000 МЕ', reason: 'Иммуномодуляция → ↓ аутоиммунного воспаления', minSeverity: 'moderate' },
  ]},
  { marker: 'MPV', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин', reason: '↓ COX-2 → мягкая антиагрегация и ↓ воспалительной активации тромбоцитов', minSeverity: 'moderate' },
    { substanceId: 'garlic_extract', priority: 2, brandName: 'Чеснок (аллицин)', reason: 'Антиагрегант через ↓ TXA2 → ↓ активации тромбоцитов', minSeverity: 'moderate' },
    { substanceId: 'nattokinase', priority: 3, brandName: 'Наттокиназа', reason: 'Реологическая поддержка (учитывать риск кровотечения с антикоагулянтами)', minSeverity: 'moderate' },
  ]},

  // ═══════════════════════════════════════════════════════════════
  //  ДОБАВЛЕНО: НОВЫЙ БЛОК — РАСШИРЕНИЕ ПРИОРИТЕТОВ (49.markers.edu)
  //  Клинически валидированные вещества для ранее непокрытых маркёров
  // ═══════════════════════════════════════════════════════════════

  // ─── ГЕПАТОБИЛИАРНАЯ: синтетическая функция ───
  { marker: 'TOTAL_PROTEIN', entries: [
    { substanceId: 'whey_protein', priority: 1, brandName: 'Сывороточный протеин 30-40 г', reason: '↑ синтез альбумина и глобулинов — субстрат аминокислот', minSeverity: 'mild' },
    { substanceId: 'leucine', priority: 2, brandName: 'Лейцин 5-10 г', reason: ' ↑ mTOR → синтез белка в печени', minSeverity: 'mild' },
    { substanceId: 'glutamine', priority: 3, brandName: 'Глутамин 10 г', reason: 'Глутаминовый пул для синтеза белка, иммунитета', minSeverity: 'moderate' },
    { substanceId: 'col_ii', priority: 4, brandName: 'Колострум 1-2 г', reason: '↑ фактор роста + аминокислоты', minSeverity: 'moderate' },
  ]},
  { marker: 'ALB', entries: [
    { substanceId: 'whey_protein', priority: 1, brandName: 'Сывороточный протеин 30-40 г', reason: 'Главный субстрат альбумина в печени', minSeverity: 'moderate' },
    { substanceId: 'leucine', priority: 2, brandName: 'Лейцин', reason: ' ↑ синтез белка через mTOR', minSeverity: 'moderate' },
    { substanceId: 'glutamine', priority: 3, brandName: 'Глутамин 10 г', reason: 'Аминокислота для синтеза белка, кишечный барьер', minSeverity: 'moderate' },
    { substanceId: 'bcaa', priority: 4, brandName: 'BCAA 5-10 г', reason: 'Валин+лейцин+изолейцин — ↓ распада альбумина', minSeverity: 'moderate' },
  ]},
  { marker: 'CHOLINESTERASE', entries: [
    { substanceId: 'phosphatidylcholine', priority: 1, brandName: 'Эссенциале / Фосфоглив', reason: 'Холин-донатор → ↑ синтеза холинэстеразы в печени', minSeverity: 'moderate' },
    { substanceId: 'alpha_gpc', priority: 2, brandName: 'Alpha-GPC 300 мг', reason: '40% холина в мозг + синергия с печенью', minSeverity: 'moderate' },
    { substanceId: 'citicoline', priority: 3, brandName: 'Цитиколин 250-500 мг', reason: 'CDP-холин → донатор холина', minSeverity: 'moderate' },
    { substanceId: 'milk_thistle', priority: 4, brandName: 'Легалон', reason: 'Регенерация гепатоцитов → ↑ синтеза белка', minSeverity: 'severe' },
  ]},

  // ─── СЕРДЦЕ: миокард ───
  { marker: 'TROPONIN_I', entries: [
    { substanceId: 'coq10', priority: 1, brandName: 'Коэнзим Q10 300 мг', reason: 'Митохондриальная защита кардиомиоцитов — перенос электронов', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: 'Защита мембран кардиомиоцитов (при ↑ тропонина — срочно кардиолог/ER!)', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg-глицинат 400 мг', reason: '↑ расслабление миокарда, ↓ ЧСС, ↓ экстрасистолий', minSeverity: 'mild' },
    { substanceId: 'l_carnitine', priority: 4, brandName: 'L-Карнитин 2-3 г', reason: 'Транспорт СЖК в митохондрии → ↓ цитотоксичности ацил-CoA', minSeverity: 'moderate' },
  ]},
  { marker: 'CK_MB', entries: [
    { substanceId: 'coq10', priority: 1, brandName: 'Кудесан 300 мг', reason: 'Митохондрии миокарда', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: 'Антиоксидантная защита миокарда (сравнить с тропонином)', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg 400 мг', reason: 'Спазмы миокарда ↓', minSeverity: 'moderate' },
    { substanceId: 'l_carnitine', priority: 4, brandName: 'L-Карнитин 2 г', reason: '↑ митохондриальная энергия', minSeverity: 'severe' },
  ]},
  { marker: 'BNP', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис 40-80 мг (Rx — врач)', reason: 'ARB → ↓ постнагрузки BNP-натрийурез', minSeverity: 'mild' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет 2.5-5 мг (Rx — врач)', reason: ' ↓ ЧСС → ↓ потребность миокарда', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 3, brandName: 'Коэнзим Q10 300 мг', reason: 'Митохондрии миокарда', minSeverity: 'moderate' },
    { substanceId: 'd_ribose', priority: 4, brandName: 'D-рибоза 5 г', reason: '↑ АТФ при сердечной недостаточности', minSeverity: 'severe' },
  ]},
  { marker: 'INR', entries: [
    { substanceId: 'vitamin_k2', priority: 1, brandName: 'Менахинон-7 100-200 мкг', reason: 'Кофактор факторов свёртывания (НЕ при приёме варфарина без врача!)', minSeverity: 'moderate' },
    { substanceId: 'vitamin_k1', priority: 2, brandName: 'Филлохинон (по врачу)', reason: 'Антидот при передозировке антикоагулянтов/высоком МНО', minSeverity: 'severe' },
  ]},
  { marker: 'APTT', entries: [] }, // Удлинённое АЧТВ = склонность к кровотечению/дефицит факторов — антиагреганты ПРОТИВОПОКАЗАНЫ, диагностика у гематолога!

  // ─── РЕНТНЫЕ: ранние маркёры ───
  { marker: 'NGAL', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал 1000 мг', reason: 'Тубулярный протектор при ↑ NGAL', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 2, brandName: 'Кордицепс 1.5 г', reason: ' ↑ почечный кровоток, антифиброз', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 3, brandName: 'Таурин 2 г', reason: 'Осморегулятор, осмопротектор канальцев', minSeverity: 'moderate' },
    { substanceId: 'resveratrol', priority: 4, brandName: 'Резвератрол 200 мг', reason: 'Анти-воспалительный + антиоксидант канальцев', minSeverity: 'severe' },
  ]},
  { marker: 'KIM1', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал 1000 мг', reason: 'Тубулярный протектор, маркёр KIM-1 ↓', minSeverity: 'moderate' },
    { substanceId: 'cordyceps', priority: 2, brandName: 'Кордицепс 1.5 г', reason: 'Анти-воспалительный, проксимальный каналец', minSeverity: 'moderate' },
    { substanceId: 'resveratrol', priority: 3, brandName: 'Резвератрол', reason: 'Антифиброзный при тубулярном стрессе', minSeverity: 'severe' },
    { substanceId: 'nac', priority: 4, brandName: 'NAC 1200 мг', reason: 'Глутатион тубулярных клеток', minSeverity: 'severe' },
  ]},
  { marker: 'UACR', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис 40-80 мг (Rx — врач)', reason: 'ARB → ↓ внутриклубочкового давления → ↓ микроальбуминурии', minSeverity: 'moderate' },
    { substanceId: 'astragalus', priority: 2, brandName: 'Астрагал 1000 мг', reason: ' ↓ протеинурии', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 3, brandName: 'Витамин D3 2000–4000 МЕ', reason: '↓ RAS через VDR → ↓ внутриклубочковая гипертензия', minSeverity: 'moderate' },
    { substanceId: 'taurine', priority: 4, brandName: 'Таурин 2 г', reason: '↑ осмопротекция клубочка', minSeverity: 'severe' },
  ]},

  // ─── ГЕМАТОЛОГИЯ: эритроциты/ретикулоциты ───
  { marker: 'RBC', entries: [
    { substanceId: 'nattokinase', priority: 1, brandName: 'Наттокиназа', reason: 'Фибринолиз и ↓ вязкости крови при эритроцитозе', minSeverity: 'moderate' },
    { substanceId: 'naringin', priority: 2, brandName: 'Нарингин 500 мг', reason: 'Реологическая поддержка (учитывать CYP3A4)', minSeverity: 'moderate' },
    { substanceId: 'quercetin', priority: 3, brandName: 'Кверцетин 500 мг', reason: ' ↓ вязкости крови через ↑ эластичность RBC', minSeverity: 'severe' },
  ]},
  { marker: 'RETICULOCYTES', entries: [] }, // высокий ретикулоцитоз ≠ дефицит железа; диагностика в паре с ОАК
  { marker: 'HAPTOGLOBIN', entries: [
    { substanceId: 'vitamin_e', priority: 1, brandName: 'Витамин E 200–400 МЕ', reason: 'Антиоксидант мембран RBC → ↓ гемолиза', minSeverity: 'moderate' },
    { substanceId: 'curcumin_sup', priority: 2, brandName: 'Куркумин', reason: ' ↓ воспалительного гемолиза', minSeverity: 'moderate' },
    { substanceId: 'quercetin', priority: 3, brandName: 'Кверцетин', reason: ' ↓ пероксидации мембран RBC', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 4, brandName: 'Альфа-липоевая 600 мг', reason: 'Регенерация GSH мембран RBC', minSeverity: 'severe' },
  ]},
  { marker: 'ERYTHROPOIETIN', entries: [] }, // высокий EPO может быть вторичным к гипоксии/апноэ/ААС — железо без ферритина/HCT запрещено
  { marker: 'WBC', entries: [
    { substanceId: 'vitamin_d3', priority: 1, brandName: 'Витамин D3 2000–4000 МЕ', reason: 'Иммуномодулятор при лейкоцитозе/лейкопении', minSeverity: 'moderate' },
    { substanceId: 'curcumin_sup', priority: 2, brandName: 'Куркумин 500 мг', reason: 'Противовоспалительная модуляция', minSeverity: 'moderate' },
    { substanceId: 'andrographis', priority: 3, brandName: 'Андрографис 400 мг', reason: 'Иммуномодуляция, ↓ гипер-ответа', minSeverity: 'severe' },
  ]},
  { marker: 'Neutrophils', entries: [
    { substanceId: 'vitamin_d3', priority: 1, brandName: 'Витамин D3', reason: ' ↓ нейтрофильного воспаления', minSeverity: 'moderate' },
    { substanceId: 'curcumin_sup', priority: 2, brandName: 'Куркумин', reason: ' ↓ NF-κB в нейтрофилах', minSeverity: 'moderate' },
    { substanceId: 'berberine', priority: 3, brandName: 'Берберин 500 мг', reason: 'AMPK-активация → ↓ воспаления', minSeverity: 'moderate' },
    { substanceId: 'probiotic', priority: 4, brandName: 'Пробиотик LGG+BB12', reason: 'Регуляция нейтрофилов через кишечник', minSeverity: 'moderate' },
  ]},
  { marker: 'Lymphocytes', entries: [
    { substanceId: 'andrographis', priority: 1, brandName: 'Андрографис', reason: ' ↑ CD4+ лимфоциты (исследования)', minSeverity: 'moderate' },
    { substanceId: 'beta_glucan', priority: 2, brandName: 'Бета-глюкан ячменя 250 мг', reason: ' ↑ NK и лимфоцитов через дектин-1', minSeverity: 'moderate' },
    { substanceId: 'colostrum', priority: 3, brandName: 'Колострум 1-2 г', reason: ' ↓ факторов ↓-лимфоцитов', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 4, brandName: 'Витамин D3', reason: 'Субстрат для Th-клеток', minSeverity: 'moderate' },
  ]},

  // ─── КОАГУЛЯЦИЯ: Δ-димер/Фибриноген ─── (расширения)
  // (D_DIMER и FIBRINOGEN уже есть выше)
  { marker: 'OSTEOCALCIN', entries: [ // Было, расширяем ключевыми субстратами
    { substanceId: 'vitamin_k2', priority: 1, brandName: 'K2 (MK-7) 100-200 мкг', reason: 'γ-Carboxylation остеокальцина → активная форма', minSeverity: 'mild' },
    { substanceId: 'vitamin_d3', priority: 2, brandName: 'Витамин D3 5000 МЕ', reason: ' ↑ синтез остеокальцина в остеобластах', minSeverity: 'mild' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg 300-400 мг', reason: 'Кофактор остеобластов', minSeverity: 'moderate' },
    { substanceId: 'boron', priority: 4, brandName: 'Бор 3-6 мг', reason: ' ↑ остеокальцина через ↑ витамина D', minSeverity: 'moderate' },
  ]},

  // ─── ЭНДОКРИННАЯ: адренал/гипофиз ───
  // Проход 190: у повышенного прогестерона у мужчины нет «корректирующей»
  // добавки и тем более нет препарата. Каберголин — агонист D2 и снижает
  // ПРОЛАКТИН, а не прогестерон (плюс свои риски), «прогестиновой гинекомастии»
  // у мужчины нет: грудь растёт от эстрадиола и пролактина. Витекс/ашваганда/П5П
  // источника на этот анализ не имеют. Находка ведёт к врачу — `TIER_RULES.PROG`.
  { marker: 'PROG', entries: [] },
  { marker: 'ANDROSTENEDIONE', entries: [
    { substanceId: 'dim', priority: 1, brandName: 'DIM 100-200 мг', reason: 'Индол-3-карбинол → ↓ ароматизация андростен., ↓ E2', minSeverity: 'mild' },
    { substanceId: 'indinol', priority: 2, brandName: 'Индол-3-карбинол 400 мг', reason: ' ↓ CYP19 (ароматаза) → ↓ E2 из андростендиона', minSeverity: 'moderate' },
    { substanceId: 'chrysin', priority: 3, brandName: 'Хризин 500-1000 мг', reason: 'Флавоноид-ингибитор ароматазы', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 4, brandName: 'Цинк', reason: 'Ароматаза-ингибитор (кофактор)', minSeverity: 'moderate' },
  ]},
  { marker: 'ACTH', entries: [
    { substanceId: 'ashwagandha', priority: 1, brandName: 'KSM-66 600 мг', reason: ' ↓ АКТГ и кортизола через HPA-ос', minSeverity: 'moderate' },
    { substanceId: 'phosphatidylserine', priority: 2, brandName: 'ФС 400-600 мг', reason: ' ↓ АКТГ → ↓ кортизола', minSeverity: 'moderate' },
    { substanceId: 'magnesium_l_threonate', priority: 3, brandName: 'Mg-L-треонат 144 мг', reason: 'Снижение возбудимости гипоталамуса', minSeverity: 'moderate' },
    { substanceId: 'l_theanine', priority: 4, brandName: 'L-теанин 200-400 мг', reason: 'Анксиолитик, ↓ HPA-активации', minSeverity: 'mild' },
  ]},
  { marker: 'OH17_PROGESTERONE', entries: [
    { substanceId: 'dim', priority: 1, brandName: 'DIM 200 мг', reason: 'Индолы модулируют CYP → ↓ 17-OHP', minSeverity: 'moderate' },
    { substanceId: 'indinol', priority: 2, brandName: 'Индол-3-карбинол', reason: 'Индукция CYP1A1, ароматаза-модуляция', minSeverity: 'moderate' },
    { substanceId: 'p5p', priority: 3, brandName: 'B6 (P-5-P) 10–25 мг', reason: 'Дофаминергический кофактор (EFSA UL 12 мг/сут длительно)', minSeverity: 'moderate' },
  ]},

  // ─── ГАСТРО/ПАНКРЕАС ───
  { marker: 'AMYLASE', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин 500 мг', reason: 'Анти-воспалительный при панкреатите', minSeverity: 'moderate' },
    { substanceId: 'nac', priority: 2, brandName: 'NAC 1200 мг', reason: ' ↓ оксидативного стресса в pancreas', minSeverity: 'severe' },
    { substanceId: 'probiotic', priority: 3, brandName: 'Пробиотик', reason: ' ↓ кишечной воспалительной трансформации', minSeverity: 'moderate' },
  ]},
  { marker: 'LIPASE', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин', reason: ' ↓ воспаления поджелудочной', minSeverity: 'moderate' },
    { substanceId: 'nac', priority: 2, brandName: 'NAC 1200 мг', reason: 'Антиоксидант', minSeverity: 'severe' },
    { substanceId: 'papain', priority: 3, brandName: 'Папаин 500 мг', reason: ' ↓ нагрузки на поджелудочную (фермент)', minSeverity: 'moderate' },
  ]},

  // ─── ЛИПИДЫ: валидируемые ───
  { marker: 'APO_B', entries: [
    { substanceId: 'bergamot', priority: 1, brandName: 'Бергамот 1000 мг', reason: '↓ ApoB/LDL полифенолами', minSeverity: 'mild' },
    { substanceId: 'fiber', priority: 2, brandName: 'Псиллиум 10–15 г', reason: 'Связывание жёлчных кислот → ↓ ApoB/LDL', minSeverity: 'mild' },
    { substanceId: 'berberine', priority: 3, brandName: 'Берберин 500 мг ×2-3р', reason: 'AMPK → ↓ PCSK9, ↑ рецепторов LDL', minSeverity: 'moderate' },
    { substanceId: 'ezetimibe', priority: 4, brandName: 'Эзетимиб 10 мг (Rx — врач)', reason: ' ↓ кишечной абсорбции холестерина', minSeverity: 'severe' },
  ]},
  { marker: 'APO_A1', entries: [
    { substanceId: 'bergamot', priority: 1, brandName: 'Бергамот 1000 мг', reason: 'Улучшение липидного профиля ApoB/ApoA1', minSeverity: 'mild' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: 'Защита HDL/ApoA1 от окисления', minSeverity: 'mild' },
    { substanceId: 'pantethine', priority: 3, brandName: 'Пантетин 450 мг', reason: ' ↑ APOA1 мягко', minSeverity: 'moderate' },
    { substanceId: 'curcumin_sup', priority: 4, brandName: 'Куркумин 500 мг', reason: ' ↑ PPARα → ↑ APOA1', minSeverity: 'moderate' },
  ]},
  { marker: 'LP_A', entries: [
    { substanceId: 'astaxanthin', priority: 1, brandName: 'Астаксантин 12 мг', reason: '↓ окисления фосфолипидов Lp(a)', minSeverity: 'moderate' },
    { substanceId: 'l_carnitine', priority: 2, brandName: 'L-Карнитин 2 г', reason: ' ↑ окисления жиров, поддержка эндотелия', minSeverity: 'moderate' },
    { substanceId: 'vitamin_c', priority: 3, brandName: 'Витамин C 1000 мг', reason: ' ↓ окисления Lp(a) → ↓ атерогенности', minSeverity: 'moderate' },
  ]},

  // ─── ЭНДОКРИННАЯ: IGF / GH / IGFBP3 — без PED (MK-677/CJC/GHRP запрещены как поддержка!) ───
  { marker: 'IGF1', entries: [] },
  { marker: 'GH', entries: [] },
  { marker: 'IGFBP3', entries: [] },

  // ─── МЕТАБОЛИЧЕСКАЯ: Глюкоза/инсулин ───
  { marker: 'C_PEPTIDE', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин 500 мг', reason: ' AMPK → ↓ глюконеогенеза → ↓ C-пептида', minSeverity: 'moderate' },
    { substanceId: 'metformin_mr', priority: 2, brandName: 'Метформин MR 500-1000 мг (Rx — врач)', reason: ' ↓ глюконеогенеза → ↓ C-пептида при IR', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 3, brandName: 'Альфа-липоевая 600 мг', reason: ' ↑ GLUT4 → ↓ IR', minSeverity: 'moderate' },
    { substanceId: 'chromium', priority: 4, brandName: 'Хром 200–400 мкг', reason: ' ↑ чувствительности к инсулину', minSeverity: 'mild' },
  ]},
  { marker: 'FRUCTOSAMINE', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: ' ↓ средне 2-3 нед глюкозы → ↓ фруктозамина', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Альфа-липоевая', reason: ' ↑ IR', minSeverity: 'moderate' },
    { substanceId: 'chromium', priority: 3, brandName: 'Хром', reason: ' ↑ чувствительности инсулина', minSeverity: 'moderate' },
    { substanceId: 'inositol', priority: 4, brandName: 'Инозитол 2000 мг', reason: ' ↓ IR → ↓ фруктозамина', minSeverity: 'moderate' },
  ]},
  { marker: 'PROINSULIN', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: ' ↓ IR → ↓ проинсулина', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Альфа-липоевая', reason: ' ↑ GLUT4', minSeverity: 'moderate' },
    { substanceId: 'chromium', priority: 3, brandName: 'Хром', reason: ' Инсулин/IR', minSeverity: 'moderate' },
    { substanceId: 'inositol', priority: 4, brandName: 'Инозит', reason: ' ↓ инозита в β клетках → ↓ проинс', minSeverity: 'severe' },
  ]},

  // ─── ИММУНОГЕННЫЕ: цитокины ───
  { marker: 'IL1B', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин + пиперин', reason: ' ↓ NLRP3 inflammasome → ↓ IL-1β', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: ' ↓ провоспалительных цитокинов IL-1β', minSeverity: 'moderate' },
    { substanceId: 'bromelain', priority: 3, brandName: 'Бромелайн 500 мг', reason: ' ↓ COX-2 + ↓ IL-1β', minSeverity: 'moderate' },
    { substanceId: 'sulforaphane', priority: 4, brandName: 'Сульфорафан (брокколи)', reason: 'Nrf2 → ↓ IL-1β', minSeverity: 'severe' },
  ]},
  { marker: 'LDH', entries: [
    { substanceId: 'coq10', priority: 1, brandName: 'CoQ10', reason: 'Митохондрии, ↓ анаэробного LDH', minSeverity: 'moderate' },
    { substanceId: 'alpha_lipoic', priority: 2, brandName: 'Альфа-липоевая', reason: 'Антиоксидант', minSeverity: 'moderate' },
    { substanceId: 'nac', priority: 3, brandName: 'NAC', reason: 'Глутатион-предшественник', minSeverity: 'moderate' },
    { substanceId: 'pqq', priority: 4, brandName: 'PQQ 20 мг', reason: 'Митохондриальный биогенез', minSeverity: 'severe' },
  ]},

  // ─── АУТОИММУННАЯ: щитовидная ───
  { marker: 'TG_AB', entries: [
    { substanceId: 'selenium_sup', priority: 1, brandName: 'Селен 200 мкг', reason: ' ↓ аутоантител к ТГ (исследования)', minSeverity: 'moderate' },
    { substanceId: 'vitamin_d3', priority: 2, brandName: 'Витамин D3', reason: ' ↓ аутоиммунитета', minSeverity: 'moderate' },
    { substanceId: 'inositol', priority: 3, brandName: 'Мио-инозитол 600 мг', reason: ' ↓ ТПО-АТ, синергично с Se', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 4, brandName: 'Цинк', reason: ' ↓ аутоиммунитета', minSeverity: 'moderate' },
  ]},

  // ─── ЭЛЕКТРОЛИТЫ ───
  { marker: 'SODIUM', entries: [
    { substanceId: 'taurine', priority: 1, brandName: 'Таурин 2-3 г', reason: 'Осморегулятор, ↑ Na+/K+-баланс', minSeverity: 'mild' },
    { substanceId: 'magnesium', priority: 2, brandName: 'Mg', reason: 'Кофактор Na+/K+-АТФ-азы', minSeverity: 'moderate' },
  ]},
  { marker: 'PHOSPHORUS', entries: [
    { substanceId: 'vitamin_d3', priority: 1, brandName: 'Витамин D3 (2000–4000 МЕ)', reason: 'Всасывание фосфора (только при дефиците D)', minSeverity: 'moderate' },
    { substanceId: 'vitamin_k2', priority: 2, brandName: 'K2', reason: 'Регуляция Ca/P', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg', reason: 'Кофактор, ↑ фосфора в костях', minSeverity: 'moderate' },
  ]},
  { marker: 'CHLORIDE', entries: [
    { substanceId: 'taurine', priority: 1, brandName: 'Таурин 2 г', reason: 'Осмо-баланс Cl- с Na+/K+', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 2, brandName: 'Mg', reason: 'Кофактор для Cl-каналов', minSeverity: 'moderate' },
    { substanceId: 'betaine', priority: 3, brandName: 'Бетаин TMG 1000 мг', reason: 'Осмолит', minSeverity: 'moderate' },
  ]},
  { marker: 'OSMOLALITY', entries: [
    { substanceId: 'taurine', priority: 1, brandName: 'Таурин 3 г', reason: 'Главный осмолит, ↑ клеточной защиты', minSeverity: 'moderate' },
    { substanceId: 'betaine', priority: 2, brandName: 'Бетаин 1000 мг', reason: 'Осмолит почек', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg', reason: 'Кофактор Na+/K+ → осмоляльность', minSeverity: 'moderate' },
  ]},
  { marker: 'ANION_GAP', entries: [
    { substanceId: 'thiamine', priority: 1, brandName: 'B1 (тиамин) 100-300 мг', reason: ' ↑ пируватдегидрогеназы → ↓ лактата', minSeverity: 'severe' },
    { substanceId: 'taurine', priority: 2, brandName: 'Таурин', reason: ' ↓ почечной нагрузки', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg', reason: 'Кофактор лактатдеген', minSeverity: 'moderate' },
    { substanceId: 'betaine', priority: 4, brandName: 'Бетаин', reason: ' ↓ метилмалоновая ацидемия', minSeverity: 'severe' },
  ]},
  { marker: 'URINE_PH', entries: [
    { substanceId: 'taurine', priority: 1, brandName: 'Таурин', reason: ' ↑ щёлочности мочи', minSeverity: 'moderate' },
    { substanceId: 'betaine', priority: 2, brandName: 'Бетаин', reason: 'Метаболит осмолит', minSeverity: 'moderate' },
  ]},
  { marker: 'URINE_OSM', entries: [
    { substanceId: 'taurine', priority: 1, brandName: 'Таурин', reason: 'Регулятор почечной осмоляльности', minSeverity: 'moderate' },
    { substanceId: 'astragalus', priority: 2, brandName: 'Астрагал', reason: ' ↑ концентрационной способности почек', minSeverity: 'moderate' },
    { substanceId: 'betaine', priority: 3, brandName: 'Бетаин', reason: 'Осмолит', minSeverity: 'moderate' },
  ]},

  // ─── ПЕЧЁНОЧНЫЕ: субстраты ───
  { marker: 'VITAMIN_A', entries: [
    { substanceId: 'vitamin_a', priority: 1, brandName: 'Ретинил пальмитат 2500–5000 МЕ', reason: 'Прямой источник ретинола (EFSA UL 3000 мкг = 10000 МЕ)', minSeverity: 'moderate' },
    { substanceId: 'beta_carotene', priority: 2, brandName: 'β-каротин 10 мг', reason: 'Провитамин A, безопасный', minSeverity: 'mild' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк 25 мг', reason: 'Кофактор ретинол-дегидрогеназы', minSeverity: 'moderate' },
  ]},
  { marker: 'TIBC', entries: [
    { substanceId: 'iron_lipofer', priority: 1, brandName: 'Липосомальное железо 30 мг', reason: ' ↑ железа → ↓ ОЖСС', minSeverity: 'moderate' },
    { substanceId: 'vitamin_c', priority: 2, brandName: 'Витамин C 500 мг', reason: '6× ↑ абсорбции железа', minSeverity: 'mild' },
    { substanceId: 'methylfolate', priority: 3, brandName: 'Метилфолат', reason: 'Эритропоэз + Fe', minSeverity: 'moderate' },
    { substanceId: 'lactoferrin', priority: 4, brandName: 'Лактоферрин', reason: ' ↑ абсорбции железа кишечником', minSeverity: 'moderate' },
  ]},
  { marker: 'TRANSFERRIN', entries: [
    { substanceId: 'iron_lipofer', priority: 1, brandName: 'Липосомальное железо', reason: ' ↑ Fe → ↓ трансферрина (sat ↑)', minSeverity: 'moderate' },
    { substanceId: 'vitamin_c', priority: 2, brandName: 'Витамин C', reason: 'Усвоение', minSeverity: 'moderate' },
    { substanceId: 'vitamin_b6', priority: 3, brandName: 'B6', reason: 'Кофактор синтеза', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 4, brandName: 'Цинк', reason: 'Антагонист Fe — ↓ трансферрина', minSeverity: 'moderate' },
  ]},
  { marker: 'UIBC', entries: [
    { substanceId: 'iron_lipofer', priority: 1, brandName: 'Липосомальное железо', reason: ' ↑ Fe → ↓ UIBC', minSeverity: 'moderate' },
    { substanceId: 'vitamin_c', priority: 2, brandName: 'Витамин C', reason: '↑ всасывания', minSeverity: 'mild' },
    { substanceId: 'methylfolate', priority: 3, brandName: 'Метилфолат', reason: 'Эритропоэз', minSeverity: 'moderate' },
    { substanceId: 'copper_supp', priority: 4, brandName: 'Медь', reason: 'Кофактор церулоплазмина для Fe', minSeverity: 'severe' },
  ]},

  // ─── КОСТЬ: субстраты ───
  { marker: 'CALCITONIN', entries: [
    { substanceId: 'vitamin_d3', priority: 1, brandName: 'Витамин D3', reason: ' ↑ Ca-чувств. → ↑ кальцитонина', minSeverity: 'moderate' },
    { substanceId: 'vitamin_k2', priority: 2, brandName: 'K2', reason: 'γ-Carboxylation', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg', reason: 'Кофактор для D3', minSeverity: 'moderate' },
    { substanceId: 'boron', priority: 4, brandName: 'Бор', reason: ' ↑ кальцитонина через эстрогены', minSeverity: 'moderate' },
  ]},
  { marker: 'GLOBULIN', entries: [
    { substanceId: 'colostrum', priority: 1, brandName: 'Колострум 1-2 г', reason: 'Иммуноглобулины', minSeverity: 'moderate' },
    { substanceId: 'whey_protein', priority: 2, brandName: 'Сывороточный протеин', reason: '↑ субстрата глобулинов', minSeverity: 'moderate' },
    { substanceId: 'probiotic', priority: 3, brandName: 'Пробиотик', reason: 'IgA-синтез', minSeverity: 'moderate' },
    { substanceId: 'glutamine', priority: 4, brandName: 'Глутамин', reason: 'Субстрат иммунных клеток', minSeverity: 'moderate' },
  ]},

  // ─── UCUM-СИРОТЫ и уникальные карты (дубли CREATININE/UREA/BIL/DIRECT_BIL/TG/D_DIMER/FIBRINOGEN удалены и сведены через MARKER_ALIASES) ───
  { marker: 'TROPONIN', entries: [
    { substanceId: 'coq10', priority: 1, brandName: 'CoQ10 300 мг', reason: 'Митохондрии миокарда (при ↑ тропонина — срочно кардиолог/ER)', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: 'Защита мембран миокарда', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 3, brandName: 'Mg', reason: 'Анти-аритмия', minSeverity: 'moderate' },
    { substanceId: 'l_carnitine', priority: 4, brandName: 'L-Карнитин', reason: 'Митохондрии', minSeverity: 'severe' },
  ]},
  { marker: 'ECHO_LV_MASS', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис 40-80 мг (Rx — врач)', reason: 'Регрессия ГЛЖ', minSeverity: 'moderate' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет (Rx — врач)', reason: ' ↓ работы сердца → ↓ ГЛЖ', minSeverity: 'moderate' },
    { substanceId: 'spironolactone', priority: 3, brandName: 'Спиронолактон 25-50 мг (Rx — врач)', reason: ' ↓ фиброза миокарда', minSeverity: 'severe' },
    { substanceId: 'coq10', priority: 4, brandName: 'CoQ10 300 мг', reason: 'Митохондриальная поддержка миокарда', minSeverity: 'moderate' },
  ]},
  { marker: 'ECHO_EF', entries: [
    { substanceId: 'carvedilol', priority: 1, brandName: 'Карведилол 12.5-25 мг (Rx — врач)', reason: ' ↓ смертности при HFrEF', minSeverity: 'severe' },
    { substanceId: 'ramipril', priority: 2, brandName: 'Рамиприл 5-10 мг (Rx — врач)', reason: ' ↓ ремоделирования', minSeverity: 'severe' },
    { substanceId: 'spironolactone', priority: 3, brandName: 'Спиронолактон (Rx — врач)', reason: ' ↓ фиброза', minSeverity: 'severe' },
    { substanceId: 'coq10', priority: 4, brandName: 'CoQ10 300 мг', reason: 'Митохондрии миокарда', minSeverity: 'moderate' },
  ]},
  { marker: 'ECHO_LA', entries: [
    { substanceId: 'telmisartan', priority: 1, brandName: 'Микардис (Rx — врач)', reason: ' ↓ ЛП через ↓ постнагрузки', minSeverity: 'moderate' },
    { substanceId: 'nebivolol', priority: 2, brandName: 'Небилет (Rx — врач)', reason: ' ↓ ЧСС → ↓ ЛП', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 3, brandName: 'Астаксантин 12 мг', reason: 'Защита предсердий от окислительного стресса', minSeverity: 'moderate' },
    { substanceId: 'magnesium', priority: 4, brandName: 'Mg 400 мг', reason: ' ↓ аритмии предсердий', minSeverity: 'moderate' },
  ]},

  // ─── ИЗОФОРМЫ, ФЕРТИЛЬНОСТЬ ───
  { marker: 'INHIBIN_B', entries: [ // был алиас INHB → INHIBIN_B; теперь канонический
    { substanceId: 'nac', priority: 1, brandName: 'NAC 1200 мг', reason: ' ↓ оксидативного стресса клеток Сертоли', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 2, brandName: 'CoQ10', reason: 'Митохондрии Сертоли', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк 25 мг', reason: ' ↑ клетки Сертоли (EFSA UL 25 мг)', minSeverity: 'moderate' },
    { substanceId: 'selenium_sup', priority: 4, brandName: 'Селен 200 мкг', reason: 'GSH-пероксидаза Сертоли', minSeverity: 'moderate' },
  ]},
  { marker: 'AMH', entries: [
    { substanceId: 'nac', priority: 1, brandName: 'NAC', reason: ' ↓ оксидативного стресса, ↑ AMH', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 2, brandName: 'CoQ10', reason: 'Митохондрии', minSeverity: 'moderate' },
    { substanceId: 'ashwagandha', priority: 3, brandName: 'Ашваганда', reason: 'Антиоксидант', minSeverity: 'moderate' },
    { substanceId: 'shilajit', priority: 4, brandName: 'Шиладжит (мумиё)', reason: 'Адаптоген и омоложение клеток', minSeverity: 'moderate' },
  ]},
  { marker: 'ESTRADIOL_SENS', entries: [ // особо важен при гиперэстрогении
    { substanceId: 'anastrozole', priority: 1, brandName: 'Анастрозол 0.25-0.5 мг', reason: ' ↑ ингибиции CYP19 (aromatase)', minSeverity: 'moderate' },
    { substanceId: 'dim', priority: 2, brandName: 'DIM 100-200 мг', reason: 'Индол-3-карбинол → ↓ CYP19', minSeverity: 'moderate' },
    { substanceId: 'exemestane', priority: 3, brandName: 'Экземестан 12.5 мг', reason: 'Стероидный ИА ( irreversible)', minSeverity: 'severe' },
    { substanceId: 'indinol', priority: 4, brandName: 'Индол-3-карбинол 400 мг', reason: 'Аналог DIM', minSeverity: 'moderate' },
  ]},
  { marker: 'PROGESTERONE', entries: [] }, // = PROG; совета нет — см. комментарий у PROG
  { marker: 'PREALBUMIN', entries: [
    { substanceId: 'whey_protein', priority: 1, brandName: 'Сывороточный', reason: 'Субстрат синтеза', minSeverity: 'moderate' },
    { substanceId: 'bcaa', priority: 2, brandName: 'BCAA', reason: 'Синтез белка', minSeverity: 'moderate' },
    { substanceId: 'leucine', priority: 3, brandName: 'Лейцин', reason: ' mTOR', minSeverity: 'moderate' },
    { substanceId: 'glutamine', priority: 4, brandName: 'Глутамин', reason: 'Субстрат', minSeverity: 'severe' },
  ]},
  { marker: 'MAR_TEST', entries: [
    { substanceId: 'serrapeptase', priority: 1, brandName: 'Серрапептаза', reason: ' ↓ иммунных комплексов', minSeverity: 'moderate' },
    { substanceId: 'bromelain', priority: 2, brandName: 'Бромелайн 500 мг', reason: ' ↓ иммунных комплексов', minSeverity: 'moderate' },
    { substanceId: 'nac', priority: 3, brandName: 'NAC', reason: ' ↓ оксидативного', minSeverity: 'moderate' },
    { substanceId: 'curcumin_sup', priority: 4, brandName: 'Куркумин', reason: ' ↓ аутоиммунитета', minSeverity: 'moderate' },
  ]},
  { marker: 'HDS', entries: [
    { substanceId: 'nac', priority: 1, brandName: 'NAC 1200-2400 мг', reason: 'Глутатион', minSeverity: 'moderate' },
    { substanceId: 'coq10', priority: 2, brandName: 'CoQ10 300 мг', reason: 'Митохондрии', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 3, brandName: 'Цинк 50 мг', reason: 'Стабилизация хроматина', minSeverity: 'moderate' },
    { substanceId: 'astaxanthin', priority: 4, brandName: 'Астаксантин 8-12 мг', reason: 'Антиоксидант сперматозоидов', minSeverity: 'severe' },
  ]},

  // ─── ЭХО СЕРДЦА (фиктивные ids — используются в ECHO_*) ───
  // (ECHO_LV_MASS, ECHO_EF, ECHO_LA выше)

  // ═══════════════════════════════════════════════════════════════
  //  ДОБАВЛЕНО: НЕДОСТАЮЩИЕ МАРКЁРЫ (audit 2026-08-10)
  // ═══════════════════════════════════════════════════════════════

  // ─── Алиасы маркёров (UPPERCASE из lab-tier-ranges → canonical) ───
  { marker: 'CHOLESTEROL_TOTAL', entries: [
    { substanceId: 'bergamot', priority: 1, brandName: 'Бергамот', reason: '↓ синтеза холестерина', minSeverity: 'mild' },
    { substanceId: 'fiber', priority: 2, brandName: 'Псиллиум 10–15 г', reason: 'Связывание жёлчных кислот → ↓ общего холестерина', minSeverity: 'mild' },
    { substanceId: 'berberine', priority: 3, brandName: 'Берберин', reason: 'AMPK → ↓ синтез холестерина', minSeverity: 'moderate' },
  ]},
  { marker: 'TESTOSTERONE', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк', reason: 'Кофактор 17β-HSD, синтез T', minSeverity: 'moderate' },
    { substanceId: 'boron', priority: 2, brandName: 'Бор', reason: '↓ SHBG → ↑ свободного T', minSeverity: 'moderate' },
    { substanceId: 'tongkat_ali', priority: 3, brandName: 'Тонгкат Али', reason: '↑ LH → ↑ синтез T', minSeverity: 'moderate' },
  ]},
  { marker: 'TOTAL_T', entries: [
    { substanceId: 'zinc_sup', priority: 1, brandName: 'Цинк', reason: 'Кофактор синтеза T', minSeverity: 'moderate' },
    { substanceId: 'boron', priority: 2, brandName: 'Бор', reason: '↓ SHBG', minSeverity: 'moderate' },
  ]},
  { marker: 'FREE_TESTOSTERONE', entries: [
    { substanceId: 'boron', priority: 1, brandName: 'Бор', reason: '↓ SHBG → ↑ свободного T (+28%)', minSeverity: 'moderate' },
    { substanceId: 'tongkat_ali', priority: 2, brandName: 'Тонгкат Али', reason: '↑ свободного T', minSeverity: 'moderate' },
  ]},
  { marker: 'ESTRADIOL', entries: [
    { substanceId: 'dim', priority: 1, brandName: 'DIM', reason: 'Сдвиг метаболизма E2 в сторону 2-гидрокси', minSeverity: 'mild' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Ингибиция ароматазы', minSeverity: 'moderate' },
  ]},
  { marker: 'PROLACTIN', entries: [
    { substanceId: 'vitex', priority: 1, brandName: 'Витекс', reason: 'Дофаминергический эффект → ↓ пролактина', minSeverity: 'mild' },
    { substanceId: 'p5p', priority: 2, brandName: 'P5P', reason: 'Кофактор L-ДОФА → дофамин', minSeverity: 'mild' },
    { substanceId: 'cabergoline', priority: 3, brandName: 'Достинекс (Rx — врач, строго по анализам)', reason: 'D2-агонист (подтверждённый высокий пролактин)', minSeverity: 'moderate' },
  ]},
  { marker: 'HSCRP', entries: [
    { substanceId: 'curcumin_sup', priority: 1, brandName: 'Куркумин', reason: 'NF-κB → ↓ hs-СРБ', minSeverity: 'mild' },
    { substanceId: 'astaxanthin', priority: 2, brandName: 'Астаксантин 12 мг', reason: '↓ окислительного стресса и сосудистого воспаления', minSeverity: 'mild' },
    { substanceId: 'berberine', priority: 3, brandName: 'Берберин', reason: '↓ провоспалительных цитокинов', minSeverity: 'moderate' },
  ]},
  { marker: 'T3_FREE', entries: [
    { substanceId: 'selenium_sup', priority: 1, brandName: 'Селен', reason: 'Кофактор дейодиназы D1/D2 → T4→T3', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Кофактор дейодиназы', minSeverity: 'moderate' },
  ]},
  { marker: 'T4_FREE', entries: [
    { substanceId: 'selenium_sup', priority: 1, brandName: 'Селен', reason: 'Защита щитовидной железы', minSeverity: 'moderate' },
    { substanceId: 'zinc_sup', priority: 2, brandName: 'Цинк', reason: 'Кофактор синтеза T4', minSeverity: 'moderate' },
  ]},
  { marker: 'FOLATE', entries: [
    { substanceId: 'methylfolate', priority: 1, brandName: 'Метилфолат (5-MTHF)', reason: 'Активная форма фолата', minSeverity: 'moderate' },
    { substanceId: 'methylcobalamin', priority: 2, brandName: 'B12', reason: 'Синергия с фолатом', minSeverity: 'moderate' },
  ]},

  // ─── МАРКЁРЫ МОЧИ (ОАМ) ───
  { marker: 'URINE_GLUCOSE', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: 'AMPK → ↓ глюкозы → ↓ глюкозурии', minSeverity: 'moderate' },
    { substanceId: 'chromium', priority: 2, brandName: 'Хром', reason: 'Кофактор инсулина → ↓ глюкозы', minSeverity: 'moderate' },
  ]},
  { marker: 'URINE_KETONES', entries: [
    { substanceId: 'berberine', priority: 1, brandName: 'Берберин', reason: '↓ кетогенеза через AMPK (если не кето-диета)', minSeverity: 'moderate' },
  ]},
  { marker: 'URINE_LEUKOCYTES', entries: [
    { substanceId: 'd_mannose', priority: 1, brandName: 'D-Манноза', reason: 'Профилактика инфекции МВП, ↑ вымывания бактерий', minSeverity: 'mild' },
    { substanceId: 'cranberry', priority: 2, brandName: 'Клюква (проантоцианидины)', reason: '↓ адгезии E.coli к слизистой МВП', minSeverity: 'mild' },
    { substanceId: 'vitamin_c', priority: 3, brandName: 'Витамин C', reason: '↑ иммунитет МВП, ↓ бактериальной активности', minSeverity: 'moderate' },
  ]},
  { marker: 'URINE_NITRITE', entries: [
    { substanceId: 'd_mannose', priority: 1, brandName: 'D-Манноза', reason: 'Антибактериальное действие МВП', minSeverity: 'mild' },
    { substanceId: 'cranberry', priority: 2, brandName: 'Клюква', reason: '↓ адгезии бактерий', minSeverity: 'mild' },
  ]},
  { marker: 'URINE_BLOOD', entries: [
    { substanceId: 'astragalus', priority: 1, brandName: 'Астрагал', reason: 'Нефропротекция при гематурии', minSeverity: 'moderate' },
    { substanceId: 'vitamin_c', priority: 2, brandName: 'Витамин C', reason: '↑ прочности капилляров клубочков', minSeverity: 'moderate' },
  ]},
  { marker: 'URINE_SPECIFIC_GRAVITY', entries: [
    { substanceId: 'electrolyte_balance', priority: 1, brandName: 'Электролиты Na/K/Mg', reason: 'Нормализация водного баланса', minSeverity: 'mild' },
  ]},
  { marker: 'UROBILINOGEN', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'TUDCA', reason: 'Улучшение желчеоттока → ↓ уробилиногена', minSeverity: 'mild' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон', reason: 'Защита гепатоцитов', minSeverity: 'moderate' },
  ]},
  { marker: 'URINE_BILIRUBIN', entries: [
    { substanceId: 'tudca', priority: 1, brandName: 'TUDCA', reason: 'Стимуляция BSEP → ↓ билирубина в моче', minSeverity: 'mild' },
    { substanceId: 'milk_thistle', priority: 2, brandName: 'Легалон', reason: 'Защита жёлчных канальцев', minSeverity: 'moderate' },
  ]},
];

// ══════════════════════════════════════════════════════════════════════════════
//  ФУНКЦИИ ДОСТУПА
// ══════════════════════════════════════════════════════════════════════════════

const PRIORITY_INDEX: Record<string, LabPriorityEntry[]> = {};
for (const m of LAB_PRIORITY_MAP) PRIORITY_INDEX[m.marker] = m.entries;

const MARKER_ALIASES: Record<string, string> = {
  'Glucose': 'GLU',
  'Cortisol': 'CORTISOL',
  'Vitamin D (25-OH)': 'VITD',
  'Prolactin': 'PRL',
  'PSA total': 'PSA',
  'DHEA-S': 'DHEA_S',
  'Total T': 'TT',
  'Free T': 'FT',
  'Insulin': 'INS',
  'HOMA-IR': 'HOMAIR',
  'Homocysteine': 'HOMOCYSTEINE',
  'B12': 'B12',
  'Ferritin': 'FERRITIN',
  // Унификация с UCUM_MAP — алиасы для консистентности калькулятора
  'Creatinine': 'Creatinine',
  'Urea': 'UREA',
  'D-dimer': 'D-dimer',
  // Cross-case aliases для BioStack MARKER_OPTIONS (UPPERCASE → PRIORITY_INDEX key)
  'BILIRUBIN': 'Bilirubin',
  'CREATININE': 'Creatinine',
  'TRIGLYCERIDES': 'Triglycerides',
  'D_DIMER': 'D-dimer',
  'HCT': 'HCT',
  'HbA1c': 'HbA1c',
  'CORTISOL': 'CORTISOL',
  'TSH': 'TSH',
  'FT3': 'FT3',
  'FT4': 'FT4',
  'E2': 'E2',
  'PRL': 'PRL',
  'FERRITIN': 'FERRITIN',
  'VITD': 'VITD',
  'TT': 'TT',
  'FT': 'FT',
  'LH': 'LH',
  'FSH': 'FSH',
  'SHBG': 'SHBG',
  'DHT': 'DHT',
  'PROG': 'PROG',
  'DHEA_S': 'DHEA_S',
  'TPO_AB': 'TPO_AB',
  'INS': 'INS',
  'HOMAIR': 'HOMAIR',
  'HGB': 'HGB',
  'Fibrinogen': 'Fibrinogen',
  'FIBRINOGEN': 'Fibrinogen',
  'Bilirubin': 'Bilirubin',
  'Bilirubin total': 'Bilirubin',
  'Hemoglobin': 'HGB',
  'HEMOGLOBIN': 'HGB',
  'Triglycerides': 'Triglycerides',
  'TriG': 'Triglycerides',
  'TG': 'Triglycerides',
  'TP': 'TOTAL_PROTEIN',
  'NA': 'SODIUM',
  'K': 'POTASSIUM',
  'CA': 'CALCIUM',
  'P': 'PHOSPHORUS',
  'MG': 'MAGNESIUM',
  'INHB': 'INHIBIN_B',
  'AMH_conf': 'AMH',
  'Progesterone': 'PROG',
  'Estradiol sens': 'ESTRADIOL_SENS',
  'Troponin': 'TROPONIN',
  'BIL': 'Bilirubin',
  'UREA': 'Urea',
  'DBIL': 'DIRECT_BIL',
  'HOMA': 'HOMAIR',
  'A/G ratio': 'A_G_RATIO',
  'URIC_ACID': 'URIC_ACID',
  'UA': 'URIC_ACID',
  'eGFR': 'EGFR',
  'Sodium': 'SODIUM',
  'Potassium': 'POTASSIUM',
  'Calcium': 'CALCIUM',
  'Phosphorus': 'PHOSPHORUS',
  'Magnesium': 'MAGNESIUM',
  // Алиасы для UPPERCASE маркёров из lab-tier-ranges (audit 2026-08-10)
  'CHOLESTEROL_TOTAL': 'CHOLESTEROL_TOTAL',
  'TESTOSTERONE': 'TESTOSTERONE',
  'TOTAL_T': 'TOTAL_T',
  'FREE_TESTOSTERONE': 'FREE_TESTOSTERONE',
  'ESTRADIOL': 'ESTRADIOL',
  'PROLACTIN': 'PROLACTIN',
  'HSCRP': 'HSCRP',
  'T3_FREE': 'T3_FREE',
  'T4_FREE': 'T4_FREE',
  'FOLATE': 'FOLATE',
  'URINE_PH': 'URINE_PH',
  'URINE_OSM': 'URINE_OSM',
  'URINE_GLUCOSE': 'URINE_GLUCOSE',
  'URINE_KETONES': 'URINE_KETONES',
  'URINE_LEUKOCYTES': 'URINE_LEUKOCYTES',
  'URINE_NITRITE': 'URINE_NITRITE',
  'URINE_BLOOD': 'URINE_BLOOD',
  'URINE_SPECIFIC_GRAVITY': 'URINE_SPECIFIC_GRAVITY',
  'UROBILINOGEN': 'UROBILINOGEN',
  'URINE_BILIRUBIN': 'URINE_BILIRUBIN',
};

function resolveMarker(marker: string): string {
  return MARKER_ALIASES[marker] || marker;
}

/**
 * Получить приоритетные вещества для маркёра с учётом степени отклонения.
 * Возвращает упорядоченный по priority список (1-й → 2-й → 3-й...).
 */
export function getPrioritySubstances(marker: string, severity: SeverityLevel): LabPriorityEntry[] {
  const key = resolveMarker(marker);
  const entries = PRIORITY_INDEX[key];
  if (!entries) return [];
  const order: SeverityLevel[] = ['mild', 'moderate', 'severe'];
  const sevIdx = order.indexOf(severity);
  return entries
    .filter(e => order.indexOf(e.minSeverity) <= sevIdx)
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Получить 1-й выбор для маркёра (самый приоритетный).
 */
export function getFirstChoice(marker: string): LabPriorityEntry | undefined {
  const key = resolveMarker(marker);
  const entries = PRIORITY_INDEX[key];
  if (!entries || entries.length === 0) return undefined;
  return [...entries].sort((a, b) => a.priority - b.priority)[0];
}

/**
 * Получить брендовое название вещества (если есть в приоритетной карте).
 */
export function getBrandName(substanceId: string): string | undefined {
  for (const entries of Object.values(PRIORITY_INDEX)) {
    for (const e of entries) {
      if (e.substanceId === substanceId) return e.brandName;
    }
  }
  return undefined;
}

/**
 * Получить причину назначения для вещества по конкретному маркёру.
 */
export function getPriorityReason(marker: string, substanceId: string): string | undefined {
  const key = resolveMarker(marker);
  const entries = PRIORITY_INDEX[key];
  if (!entries) return undefined;
  const e = entries.find(x => x.substanceId === substanceId);
  return e?.reason;
}

/**
 * Получить приоритет вещества (1/2/3/4) для конкретного маркёра.
 */
export function getSubstancePriority(marker: string, substanceId: string): number | undefined {
  const key = resolveMarker(marker);
  const entries = PRIORITY_INDEX[key];
  if (!entries) return undefined;
  const e = entries.find(x => x.substanceId === substanceId);
  return e?.priority;
}

/**
 * Ищет приоритет вещества по ВСЕМ маркёрам (возвращает минимальный = наивысший).
 */
export function getSubstancePriorityAny(substanceId: string): number | undefined {
  let best: number | undefined;
  for (const entries of Object.values(PRIORITY_INDEX)) {
    const e = entries.find(x => x.substanceId === substanceId);
    if (e && (best === undefined || e.priority < best)) best = e.priority;
  }
  return best;
}

/**
 * Все маркёры, для которых есть приоритетная карта.
 */
export function getMappedMarkers(): string[] {
  return Object.keys(PRIORITY_INDEX);
}

/**
 * Все вещества из приоритетной карты (уникальные).
 */
export function getAllPrioritySubstanceIds(): string[] {
  const ids = new Set<string>();
  for (const entries of Object.values(PRIORITY_INDEX)) {
    for (const e of entries) ids.add(e.substanceId);
  }
  return [...ids];
}

/**
 * Определить степень отклонения маркёра по значению и норме.
 */
export function deriveSeverity(value: number, defaultValue: number, higherIsWorse: boolean): SeverityLevel {
  return deriveSeverityOrNull(value, defaultValue, higherIsWorse) ?? 'mild';
}

/**
 * Определяет степень отклонения маркёра или `null`, если значение в норме.
 */
export function deriveSeverityOrNull(value: number, defaultValue: number, higherIsWorse: boolean): SeverityLevel | null {
  if (higherIsWorse) {
    if (value <= defaultValue) return null;
    const ratio = value / defaultValue;
    if (ratio >= 3.0) return 'severe';
    if (ratio >= 2.0) return 'moderate';
    return 'mild';
  } else {
    if (value >= defaultValue) return null;
    const ratio = defaultValue / Math.max(value, 0.01);
    if (ratio >= 3.0) return 'severe';
    if (ratio >= 2.0) return 'moderate';
    return 'mild';
  }
}
