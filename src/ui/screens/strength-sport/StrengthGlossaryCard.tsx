/**
 * StrengthGlossaryCard.tsx — словарь терминов и FAQ для ТА/стронга (Волна 6).
 * Только статический образовательный контент приложения: без медицинских
 * рекомендаций, дозировок и выдуманных нормативов; численные параметры —
 * настройки/эвристики методики, а не гарантия результата.
 */
import React from 'react';
import { ACCENT, INPUT, SectionCard, TEXT_3 } from './StrengthUI';

export const GLOSSARY_CATEGORIES = [
  { id: 'basics', label: 'Основы' },
  { id: 'method', label: 'Методика' },
  { id: 'strongman', label: 'Силовой экстрим' },
  { id: 'analytics', label: 'Аналитика' },
  { id: 'safety', label: 'Честность данных' },
] as const;

export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number]['id'];

export interface GlossaryTerm {
  id: string;
  term: string;
  category: GlossaryCategory;
  categoryLabel: string;
  definition: string;
  note?: string;
}

export interface GlossaryFaq {
  id: string;
  question: string;
  category: GlossaryCategory;
  categoryLabel: string;
  definition: string;
  note?: string;
}

export const STRENGTH_GLOSSARY_TERMS: GlossaryTerm[] = [
  {
    id: 'snatch',
    term: 'Рывок (snatch)',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Классическое соревновательное упражнение: штанга берётся с пола в сед одним непрерывным движением и фиксируется над головой. В плане — ядро техники и объёма классики.',
  },
  {
    id: 'clean_jerk',
    term: 'Толчок (взятие + толчок)',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Два движения подряд: подъём штанги на грудь (взятие) и выталкивание вверх с уходом в подсед (толчок). В интерфейсе может называться «взятие + толчок».',
  },
  {
    id: 'squat_under',
    term: 'Подсед',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Быстрый уход под снаряд в приёме (рывок, взятие, толчок), чтобы поймать и зафиксировать вес в нужной позиции. Глубина и жёсткость зависят от варианта упражнения и задачи недели.',
    note: 'Подсед — не «чем глубже, тем лучше»: конкретика техники — в карточке техники упражнения.',
  },
  {
    id: 'push_press',
    term: 'Швунг (push press)',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Жим с небольшим подседанием ногами и без второго приёма (без подседа в толчок). Вспомогательное упражнение для силы оверхед-позиции, а не соревновательное движение.',
  },
  {
    id: 'pull',
    term: 'Тяга (классическая)',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Рывковая или толчковая тяга как отдельное упражнение/вариант: сила ног и спины в первой и второй тяге. Диапазоны процентов от ПМ — методические настройки, а не норматив.',
  },
  {
    id: 'back_squat',
    term: 'Присед со штангой на спине',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Базовое силовое упражнение для ног и корпуса. В плане ТА/стронга — силовая база, связанная с тоталом и переносом силы в классику.',
  },
  {
    id: 'front_squat',
    term: 'Фронт-присед',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Присед со штангой на груди (в т.ч. в хвате для взятия). Акцент на корпус и приём штанги на грудь, полезен как силовой вариант и аксессуар.',
  },
  {
    id: 'work_max',
    term: 'ПМ (рабочий максимум)',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Введённый пользователем максимальный вес (ориентир 1ПМ) для лифта; от него планируются проценты и веса подходов. Если ПМ не задан или некорректен, движок использует placeholder-базу.',
  },
  {
    id: 'placeholder_pm',
    term: 'Placeholder-ПМ (60/80/100/120)',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Демо-база весов 60/80/100/120, которую движок подставляет, если рабочие максимумы (ПМ) не заданы или некорректны. План на placeholder-ПМ — не персональный: числа нужны только чтобы построить демо-раскладку.',
    note: '60/80/100/120 — настройка движка, а не норматив и не прогноз результата; заполните ПМ на шаге «Параметры».',
  },
  {
    id: 'rpe',
    term: 'RPE (rate of perceived exertion)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Субъективная оценка тяжести подхода по шкале от 1 до 10, где 10 — максимум. В плане используется как ориентир авторегуляции, а не замена назначению веса.',
    note: 'RPE/RIR валидированы для приседа и аксессуаров (Zourdos 2016); это не универсальная замена расчёту веса.',
  },
  {
    id: 'rir',
    term: 'RIR (reps in reserve)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Сколько чистых повторений осталось «в запасе» до отказа: RIR 0 — отказ, RIR 2 — примерно два повтора в запасе. В плане задаёт ориентир усилия в подходе.',
  },
  {
    id: 'e1rm',
    term: 'e1RM (оценка 1ПМ)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Расчётная оценка разового максимума по рабочему подходу (вес и повторы). Ориентир для аналитики и сравнения недель, а не измеренный на соревновании максимум.',
    note: 'Точность зависит от подхода и числа повторов; отсутствие данных — не ноль и не прогресс.',
  },
  {
    id: 'volume',
    term: 'Объём',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Суммарная тренировочная работа: обычно число результативных подходов или повторов. В методике ТА/стронга — ориентир распределения нагрузки по неделям.',
  },
  {
    id: 'tonnage',
    term: 'Тоннаж',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Объём, выраженный через вес: сумма «вес × повторы» по результативным подходам. Используется для сравнения нагрузки недель и формы волны.',
  },
  {
    id: 'intensity',
    term: 'Интенсивность',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Нагрузка относительно ПМ: проценты от максимума или рабочий вес. В плане задаётся коридорами и процентами от ПМ, а не «тяжестью ощущений».',
  },
  {
    id: 'inol',
    term: 'INOL',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Показатель нагрузки подхода/упражнения (Hristov), связывающий повторы и процент от ПМ. В приложении используется в аналитике тоннажа и объёма как ориентир, а не медицинская норма.',
  },
  {
    id: 'dup',
    term: 'DUP (heavy/light/wave)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Дневная волнообразная периодизация: чередование тяжёлых, средних и лёгких дней/волн внутри цикла. Вариант распределения объёма, а не доказанное превосходство над ровной раскладкой.',
  },
  {
    id: 'volume_wave',
    term: 'Волна объёма',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Пользовательский параметр в процентах, который повышает и снижает недельный объём по неделям. В faithful-цикле не применяется: объём держится по шаблону источника, показывается предупреждение.',
  },
  {
    id: 'mesocycle',
    term: 'Мезоцикл',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Блок из нескольких недель с общей фазой и целью (например, накопление → интенсификация → пик). Block-модель 3/3/3/1 — пример раскладки из методики приложения.',
  },
  {
    id: 'deload',
    term: 'Делод (разгрузка)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Неделя со сниженным объёмом/нагрузкой для разгрузки: в методике — каждые 3–4 недели, порядка 45–50% рабочей недели (Haff 2011; Helms). В faithful-цикле берётся из шаблона.',
  },
  {
    id: 'taper',
    term: 'Тейпер',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Плавное снижение объёма перед стартом при сохранении интенсивности. В движке — настройки WL_TAPER для ТА и step-тейпер по ивентам для стронга (Winwood).',
  },
  {
    id: 'peak_block',
    term: 'Пик / соревновательный блок',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Завершающая фаза цикла с фокусом на стартовые попытки и восстановление перед соревнованием. Пик — настройка планирования, а не гарантия результата на старте.',
  },
  {
    id: 'gpp',
    term: 'GPP (general physical preparation)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Общая физическая подготовка: базовая работа вне узкой специализации (сила, выносливость, подвижность). В сезонном плане под GPP отводятся отдельные недели до специализированного блока.',
  },
  {
    id: 'attempts',
    term: 'Попытки (opener / 2-я / 3-я)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'В рывке и толчке по три попытки (3+3): шаг 1 кг, после успешной попытки вес автоматически +1 кг; 20-кг правило связывает сумму первых попыток с заявленным тоталом. Схема ~92/97/102 — эвристика приложения, а не правило федерации.',
  },
  {
    id: 'faithful_cycle',
    term: 'Faithful-цикл (дословный)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Режим, в котором сеты, повторы и проценты из шаблона берутся 1-в-1, без срезок гардами и без волны объёма. Предупреждения показываются, но раскладка источника не меняется; это режим по умолчанию.',
  },
  {
    id: 'adapt_cycle',
    term: 'Adapt-цикл (адаптированный)',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Faithful-основа плюс поверх применяются гарды билдера: ACWR/VBT, бюджет объёма, RIR-шифты, DUP/волна объёма и порядок методики. Это адаптация настроек, а не обещание большего результата.',
  },
  {
    id: 'contest_event',
    term: 'Контест / ивент (стронг)',
    category: 'strongman',
    categoryLabel: 'Силовой экстрим',
    definition:
      'Соревновательное упражнение или этап стронга: йок, фермерская переноска, камень, жим лога/оси, покрышка и т.п. Формат ивента определяет, что планируется — попытки, повторы, дистанция или время.',
  },
  {
    id: 'yoke',
    term: 'Йок (yoke walk)',
    category: 'strongman',
    categoryLabel: 'Силовой экстрим',
    definition:
      'Переноска тяжёлой рамы на плечах на дистанцию или время. В методике приложения — стронг-ивент с потолком нагрузки 3–4×BW и отдельным cessation-окном в step-тейпере.',
    note: 'Потолок 3–4×BW — ориентир методики, а не норматив для всех спортсменов.',
  },
  {
    id: 'farmers_walk',
    term: 'Фермерская переноска (farmers walk)',
    category: 'strongman',
    categoryLabel: 'Силовой экстрим',
    definition:
      'Переноска двух тяжёлых снарядов на дистанцию/время; развивает хват, корпус и работу на переноску. Вес и дистанция — параметры упражнения, подбираемые по плану и самочувствию.',
  },
  {
    id: 'atlas_stone',
    term: 'Камень (atlas stone)',
    category: 'strongman',
    categoryLabel: 'Силовой экстрим',
    definition:
      'Подъём или загрузка тяжёлого камня на платформу/плечо. В плане — стронг-ивент, где важны техника, хват и сцепление, а не только абсолютная сила.',
  },
  {
    id: 'axle_log_press',
    term: 'Axle / log press',
    category: 'strongman',
    categoryLabel: 'Силовой экстрим',
    definition:
      'Жим толстого грифа (axle) или бревна (log) над головой. В стронге — отдельный ивент/аксессуар с повышенными требованиями к хвату и оверхед-позиции.',
  },
  {
    id: 'tire_flip',
    term: 'Покрышка (tire flip)',
    category: 'strongman',
    categoryLabel: 'Силовой экстрим',
    definition:
      'Переворачивание тяжёлой покрышки за счёт ног и корпуса. В методике — снаряд с фиксированной массой: прогрессия идёт повторами/подходами, а не процентами от ПМ.',
  },
  {
    id: 'weight_cut',
    term: 'Весогонка',
    category: 'analytics',
    categoryLabel: 'Аналитика',
    definition:
      'Планируемое снижение массы тела к соревнованию или весовой категории. В приложении — параметр и предупреждения; снижение объёма применяется только в adapt-режиме.',
    note: 'Приложение не даёт медицинских рекомендаций по весогонке; резкое или большое снижение — повод обратиться к специалисту.',
  },
  {
    id: 'acwr',
    term: 'ACWR (acute:chronic workload ratio)',
    category: 'analytics',
    categoryLabel: 'Аналитика',
    definition:
      'Отношение недавней (острой) нагрузки к накопленной (хронической) базе за более длинный период. В приложении — ориентир резкости прироста нагрузки и предупреждение, а не диагноз.',
  },
  {
    id: 'vbt',
    term: 'VBT (velocity-based training)',
    category: 'analytics',
    categoryLabel: 'Аналитика',
    definition:
      'Контроль и планирование по скорости штанги: скорость/потеря скорости подхода и зоны. В приложении — ориентир и поля для замеров, а не автоматическое назначение веса.',
  },
  {
    id: 'week_compare',
    term: 'Сравнение недель',
    category: 'analytics',
    categoryLabel: 'Аналитика',
    definition:
      'Сопоставление недельных показателей (объём, тоннаж, интенсивность/нагрузка) соседних недель плана или факта с планом. Помогает увидеть волну, делод, тейпер и отклонения; при неполных данных сравнение не строится.',
  },
  {
    id: 'no_data',
    term: '«Нет данных»',
    category: 'safety',
    categoryLabel: 'Честность данных',
    definition:
      'Честная пометка приложения, когда для утверждения, норматива или рекорда нет проверяемого источника либо не введены данные. Отсутствие данных не считается нулём и не заменяется выдуманным числом.',
  },
];

export const STRENGTH_GLOSSARY_FAQ: GlossaryFaq[] = [
  {
    id: 'faq_placeholder',
    question: 'Почему веса бывают демо/placeholder и что это значит?',
    category: 'basics',
    categoryLabel: 'Основы',
    definition:
      'Если ПМ не заданы или некорректны, движок строит веса от placeholder-базы 60/80/100/120 — это демо-раскладка, а не ваш максимум. Покажите реальные ПМ, чтобы план стал персональным.',
    note: 'Демо-веса — настройка движка, не прогноз и не норматив.',
  },
  {
    id: 'faq_rpe_cap',
    question: 'Что делает RPE-cap и почему это эвристика?',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'RPE-cap — правило builder: если тяжёлый сингл достигает cap, вес снижается на 2.5% (правило MyStrengthBook). Это эвристика методики, а не доказанный физиологический закон; RIR/RPE — ориентир, а не замена назначению веса.',
    note: 'RPE/RIR валидированы для приседа и аксессуаров (Zourdos 2016), но не заменяют расчёт веса.',
  },
  {
    id: 'faq_volume_rct',
    question: 'Есть ли РКИ по распределению объёма в ТА?',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Прямых РКИ по распределению объёма именно в соревновательной тяжёлой атлетике в приложении нет — нет данных. Строки методики опираются на IWF Club Coach Manual L1, Haff 2011, обзоры и практику, поэтому это ориентиры и эвристики, а не доказанное превосходство.',
  },
  {
    id: 'faq_official_records',
    question: 'Почему приложение не даёт официальные рекорды/формулы федераций?',
    category: 'safety',
    categoryLabel: 'Честность данных',
    definition:
      'Официальные данные федераций (Robi, BVDG, рекорды и квалификационные нормативы) — нет данных: проверяемого официального источника с датой в приложении нет, поэтому цифры не подставляются. Доступные калькуляторы (GAMX, Sinclair 2025–2028, Q-Points, Q-Masters) идут со своими источниками.',
    note: 'Sinclair — метрика сравнения, а не «текущий официальный» показатель; неподтверждённые формулы не используются.',
  },
  {
    id: 'faq_dates',
    question: 'Что означают даты старта и дата пика?',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Дата старта задаёт календарную привязку недель плана, а дата пика/соревнования — обратный отсчёт для пика и тейпера. Если старт позже соревнования, тейпер не построится и проверка готовности покажет предупреждение; это настройки, а не гарантия результата.',
  },
  {
    id: 'faq_cycle_modes',
    question: 'Чем faithful-цикл отличается от adapt?',
    category: 'method',
    categoryLabel: 'Методика',
    definition:
      'Faithful — дословная раскладка шаблона: сеты, повторы и проценты 1-в-1, без срезок и волны объёма (только предупреждения). Adapt — та же основа плюс гарды билдера: ACWR/VBT, бюджет объёма, RIR-шифты, DUP/волна и порядок методики; это настройка, а не обещание результата.',
  },
  {
    id: 'faq_week_compare',
    question: 'Что такое «сравнение недель» и зачем оно?',
    category: 'analytics',
    categoryLabel: 'Аналитика',
    definition:
      'Это сопоставление недельных метрик (объём, тоннаж, интенсивность/нагрузка) между соседними неделями плана или с фактом из дневника. Оно помогает увидеть волну, делод, тейпер и отклонения; при неполных данных сравнение не строится и ничего не додумывается.',
  },
  {
    id: 'faq_medical',
    question: 'Даёт ли приложение медицинские рекомендации?',
    category: 'safety',
    categoryLabel: 'Честность данных',
    definition:
      'Нет: словарь и методика — образовательные материалы приложения, а не медицинская рекомендация, диагноз или лечение. При боли, травме или вопросах по весогонке обратитесь к врачу или профильному специалисту; приложение помогает планировать и вести наблюдения.',
  },
];

function normalizeSearch(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').trim();
}

function matchesQuery(query: string, fields: Array<string | undefined>): boolean {
  if (!query) return true;
  return fields.some((field) => typeof field === 'string' && normalizeSearch(field).includes(query));
}

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'var(--surface-2, #181d26)',
};

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

export interface StrengthGlossaryCardProps {
  /** Открыта ли карточка по умолчанию (словарь всегда можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

export const StrengthGlossaryCard: React.FC<StrengthGlossaryCardProps> = ({ defaultOpen = true }) => {
  const [query, setQuery] = React.useState('');
  const normalizedQuery = normalizeSearch(query);

  const filteredTerms = React.useMemo(
    () =>
      STRENGTH_GLOSSARY_TERMS.filter((item) => matchesQuery(normalizedQuery, [item.term, item.definition, item.note])),
    [normalizedQuery],
  );

  const filteredFaq = React.useMemo(
    () =>
      STRENGTH_GLOSSARY_FAQ.filter((item) =>
        matchesQuery(normalizedQuery, [item.question, item.definition, item.note]),
      ),
    [normalizedQuery],
  );

  const isEmpty = filteredTerms.length === 0 && filteredFaq.length === 0;

  const groups = GLOSSARY_CATEGORIES.map((category) => ({
    category,
    terms: filteredTerms.filter((item) => item.category === category.id),
    faq: filteredFaq.filter((item) => item.category === category.id),
  })).filter((group) => group.terms.length > 0 || group.faq.length > 0);

  return (
    <div data-ss="glossary-card">
      <SectionCard
        icon="📚"
        title="Словарь терминов и FAQ"
        subtitle="ТА · стронг · методика · аналитика · честность данных"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={`${STRENGTH_GLOSSARY_TERMS.length} терминов · ${STRENGTH_GLOSSARY_FAQ.length} вопросов FAQ`}
      >
        <div style={cardStyle}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            Поиск по словарю
            <input
              type="search"
              data-ss="glossary-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по терминам и FAQ…"
              aria-label="Поиск по словарю терминов"
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="glossary-search-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            Показано {filteredTerms.length} из {STRENGTH_GLOSSARY_TERMS.length} терминов · {filteredFaq.length} из{' '}
            {STRENGTH_GLOSSARY_FAQ.length} вопросов FAQ
          </div>

          {isEmpty && (
            <div data-ss="glossary-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              Ничего не найдено — попробуйте другое слово или откройте FAQ.
            </div>
          )}

          {!isEmpty &&
            groups.map(({ category, terms, faq }) => (
              <div
                key={category.id}
                data-glossary-category-group={category.id}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div
                  data-glossary-category-heading={category.id}
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: ACCENT,
                    lineHeight: 1.3,
                    letterSpacing: 0.02 * 12,
                    paddingLeft: 8,
                    borderLeft: `2px solid ${ACCENT}`,
                  }}
                >
                  {category.label}
                </div>
                {terms.map((item) => (
                  <div
                    key={item.id}
                    data-glossary-term={item.id}
                    data-glossary-kind="term"
                    data-glossary-category={item.category}
                    style={entryStyle}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>{item.term}</div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{item.definition}</div>
                    {item.note && (
                      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.82 }}>{item.note}</div>
                    )}
                  </div>
                ))}
                {faq.map((item) => (
                  <div
                    key={item.id}
                    data-glossary-term={item.id}
                    data-glossary-kind="faq"
                    data-glossary-category={item.category}
                    style={entryStyle}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                        {item.question}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: ACCENT,
                          background: 'rgba(0,230,138,0.12)',
                          border: '1px solid rgba(0,230,138,0.24)',
                          borderRadius: 6,
                          padding: '1px 6px',
                        }}
                      >
                        FAQ
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{item.definition}</div>
                    {item.note && (
                      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.82 }}>{item.note}</div>
                    )}
                  </div>
                ))}
              </div>
            ))}

          <div data-ss="glossary-disclaimer" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
            {
              'Материал — образовательный словарь приложения, не медицинская рекомендация; численные параметры методики — настройки, а не гарантия результата.'
            }
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
