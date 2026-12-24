/**
 * comprehensive-report-html-escape.test.ts — stored XSS в печатном HTML-отчёте.
 *
 * Пользовательские поля (имя, заметки, метрики, рекомендации, вещества,
 * мониторинг, фото) попадают в HTML-шаблон через интерполяцию. Без экранирования
 * строка `<script>` или `"><img onerror=...>` исполняется при печати/сохранении
 * отчёта. Проверяем, что все динамические значения экранируются, а разметка и
 * легитимные значения (кириллица, проценты, статический `<b>`) не ломаются.
 */
import { describe, it, expect } from 'vitest';
import { generateComprehensiveReportHTML } from '../comprehensive-report-html';
import type { ComprehensiveReport, SupportScheduleSection } from '../comprehensive-report.engine';

const SCRIPT = '<script>alert(1)</script>';
const IMG = '"><img src=x onerror=alert(1)>';
const PHOTO_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeSupport(): SupportScheduleSection {
  return {
    course: {
      isActive: true,
      startDate: `2026-01-01${IMG}`,
      weekCurrent: 3,
      weekTotal: 16,
      phase: `Набор ${SCRIPT}`,
      substances: [
        {
          id: 'testosterone',
          name: `Тестостерон ${SCRIPT}`,
          doseDisplay: `250 мг ${IMG}`,
          route: 'inject',
          frequency: `1 р/нед ${SCRIPT}`,
          startWeek: 1,
          endWeek: 12,
          isAAS: true,
          className: `<b>ААС</b> ${SCRIPT}`,
        },
      ],
    },
    schedule: { morning: [], afternoon: [], evening: [] },
    supplements: [
      {
        id: `vit-d${IMG}`,
        name: `Витамин D ${SCRIPT}`,
        doseMg: 5000,
        unit: 'МЕ',
        source: 'profile',
      },
    ],
    medications: [
      {
        id: 'med-1',
        name: `Препарат ${SCRIPT}`,
        doseMg: 10,
        unit: 'мг',
        frequency: `2 р/д ${IMG}`,
        source: 'profile',
      },
    ],
    monitoring: [
      {
        marker: `Липиды ${SCRIPT}`,
        when: `Каждые 4 нед ${IMG}`,
        targetRange: `ЛПНП & < 3.0 ${SCRIPT}`,
      },
    ],
    pillBurden: {
      totalSubstances: 3,
      pillsPerDay: 4,
      morning: 2,
      afternoon: 1,
      evening: 1,
      feasibility: `Низкая ${SCRIPT}`,
    },
    depletionWarnings: [],
    conflicts: [],
  };
}

function makeReport(): ComprehensiveReport {
  return {
    meta: {
      type: 'weekly',
      dateFrom: `2026-07-26${SCRIPT}`,
      dateTo: `2026-08-02${IMG}`,
      generatedAt: '2026-08-02T10:00:00.000Z',
      userName: `Иван ${SCRIPT} ${IMG} & "цитата" 'апостроф'`,
      age: 30,
      sex: 'male',
      period: 'cut',
      courseWeek: 3,
      coursePhase: `Фаза ${SCRIPT}`,
    },
    sections: [
      {
        id: 'labs',
        title: `Лаборатории ${SCRIPT}`,
        icon: '<img src=x onerror=alert(1)>',
        metrics: [
          {
            label: `АЛТ ${IMG}`,
            unit: `U/L ${SCRIPT}`,
            prev: 20,
            current: 35,
            delta: 15,
            deltaPct: 75,
            trend: 'up',
            status: 'warning',
            note: `Примечание ${SCRIPT}`,
          },
          {
            label: `СРБ ${SCRIPT}`,
            unit: 'мг/л',
            prev: `10${IMG}`,
            current: `0.5${SCRIPT}`,
            bound: '<',
            delta: null,
            trend: 'new',
            unproven: 'bound',
          },
        ],
      },
      {
        id: 'anthropometry',
        title: 'Антропометрия',
        icon: '📐',
        metrics: [
          {
            label: 'Вес',
            unit: 'кг',
            prev: 80,
            current: 78.5,
            delta: -1.5,
            deltaPct: -1.9,
            trend: 'down',
            status: 'normal',
          },
        ],
      },
    ],
    support: makeSupport(),
    userNotes: `Заметка: ${SCRIPT} ${IMG} & "кавычки" 'апостроф'`,
    recommendations: [
      {
        section: `Печень ${SCRIPT}`,
        priority: 'warning',
        text: `Принимать ${IMG} & <b>важное</b> "в кавычках"`,
      },
      {
        section: 'Общее',
        priority: 'info',
        text: 'Всё хорошо: 100% норма, контроль по плану.',
      },
    ],
    pedRisk: {
      riskBefore: 500,
      riskAfter: 300,
      supportScore: 40,
      systemBreakdown: {},
      mechanismDetail: [],
      subs: [`БАД ${SCRIPT}`, 'Омега-3 & D'],
      timestamp: 0,
    },
    trends: {
      weightWeekly: [
        { week: `W1 ${SCRIPT}`, kg: 82.4 },
        { week: `W2 ${IMG}`, kg: 82 },
      ],
      hrvWeekly: [
        { week: 'W1', avg: 62.4 },
        { week: 'W2', avg: 60 },
      ],
      volumeWeekly: [
        { week: 'W1', tonnes: 12.5 },
        { week: 'W2', tonnes: 11.2 },
      ],
      riskWeekly: [
        { week: 'W1', score: 410 },
        { week: 'W2', score: 390 },
      ],
    },
    photos: [
      { date: `2026-08-01${SCRIPT}`, dataUrl: PHOTO_DATA_URL, angle: 'front', label: `Фото ${IMG}` },
      {
        date: '2026-08-02',
        dataUrl: `data:image/png;base64,AAAA${IMG}`,
        angle: 'side',
        label: 'Второе фото',
      },
    ],
  };
}

describe('comprehensive-report-html: экранирование динамических данных', () => {
  const report = makeReport();
  const html = generateComprehensiveReportHTML(report);

  it('не содержит сырых тегов и инъекций из payload-строк', () => {
    expect(html).not.toContain('<script');
    expect(html).not.toContain('</script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('"><img');
    expect(html).not.toContain('</style><script');
  });

  it('печатает опасные строки экранированными сущностями', () => {
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&amp;');
    expect(html).toContain('&quot;');
    expect(html).toContain('&#39;');
  });

  it('DOM-разбор не находит исполняемых элементов и обработчиков', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelectorAll('script')).toHaveLength(0);
    const handlerAttrs = Array.from(doc.querySelectorAll('*')).flatMap((el) =>
      Array.from(el.attributes)
        .filter((a) => a.name.toLowerCase().startsWith('on'))
        .map((a) => `${el.tagName}:${a.name}`),
    );
    expect(handlerAttrs).toEqual([]);
  });

  it('сохраняет базовую структуру отчёта, таблицы и статическую разметку', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('<title>Health Report — ');
    expect(html).toContain('Комплексный отчёт');
    expect(html).toContain('<table style="width:100%;border-collapse:collapse;">');
    expect(html).toContain('<b>Пациент:</b>');
    expect(html).toContain('Метрика');
    expect(html).toContain('Рекомендации для врача');
  });

  it('не меняет видимый текст заметок и заголовка (декодируется обратно)', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('.notes-box')?.textContent).toBe(report.userNotes);
    expect(doc.title).toBe(`Health Report — ${report.meta.userName}`);
    expect(doc.querySelector('h1')?.textContent).toContain(`2026-07-26${SCRIPT}`);
  });

  it('легитимные значения (кириллица, %, статический <b>) рендерятся как раньше', () => {
    expect(html).toContain('Антропометрия');
    expect(html).toContain('-1.5 кг (-1.9%)');
    expect(html).toContain('+75.0%');
    expect(html).toContain('НОРМА');
    expect(html).toContain('Всё хорошо: 100% норма, контроль по плану.');
    expect(html).toContain('Сушка');
    expect(html).toContain('♂');
    // Пользовательский `<b>` экранирован, статический `<b>` — нет.
    expect(html).toContain('&lt;b&gt;важное&lt;/b&gt;');
    expect(html).toContain('</b>');
  });

  it('data:image base64 остаётся валидным, а кавычки в dataUrl экранируются', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const imgs = doc.querySelectorAll('img');
    expect(imgs).toHaveLength(2);
    expect(html).toContain(`src="${PHOTO_DATA_URL}"`);
    expect(imgs[0].getAttribute('src')).toBe(PHOTO_DATA_URL);
    expect(imgs[1].getAttribute('src')).toBe(report.photos![1].dataUrl);
    expect(imgs[1].hasAttribute('onerror')).toBe(false);
    expect(html).toContain('data:image/png;base64,AAAA&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Второе фото');
  });

  it('в src фото пропускает только data:image base64 — внешние URL и javascript отклоняются', () => {
    const hostile = makeReport();
    hostile.photos = [
      { date: '2026-01-01', dataUrl: 'https://evil.example/tracker.png', angle: 'other', label: 'tracking' },
      { date: '2026-01-02', dataUrl: 'javascript:alert(1)', angle: 'other', label: 'js' },
      { date: '2026-01-03', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=', angle: 'other', label: 'html' },
      { date: '2026-01-04', dataUrl: PHOTO_DATA_URL, angle: 'other', label: 'ок' },
    ];
    const out = generateComprehensiveReportHTML(hostile);
    expect(out).not.toContain('evil.example');
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('data:text/html');
    const doc = new DOMParser().parseFromString(out, 'text/html');
    const imgs = doc.querySelectorAll('img');
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute('src')).toBe(PHOTO_DATA_URL);
    expect(out).toContain('ок');
  });

  it('экранирует priority рекомендации и неизвестный статус', () => {
    const hostile = makeReport();
    hostile.recommendations = [
      {
        section: 'Общее',
        priority: `info${SCRIPT}` as unknown as 'info',
        text: 'ok',
      },
    ];
    hostile.sections[0].metrics[0].status = SCRIPT as unknown as 'warning';
    const out = generateComprehensiveReportHTML(hostile);
    expect(out).not.toContain('<script');
    expect(out).toContain('[INFO&lt;SCRIPT&gt;ALERT(1)&lt;/SCRIPT&gt;]');
    expect(out).toContain('—');
  });

  it('печатает блоки безопасности (дефициты, конфликты) и прямой pedRisk без раздела ped_risk', () => {
    const withSafety = makeReport();
    // В фикстуре нет раздела ped_risk — блок риска всё равно обязан печататься.
    expect(withSafety.sections.some((s) => s.id === 'ped_risk')).toBe(false);
    withSafety.support.depletionWarnings = [
      { depleter: 'Тестостерон', depleted: 'Магний', recommendation: 'Добавить магний' },
      { depleter: SCRIPT, depleted: IMG, recommendation: `приём ${SCRIPT}` },
    ];
    withSafety.support.conflicts = [
      { a: 'Цинк', b: 'Медь', effect: 'Конкуренция', severity: 'средний', advice: 'Разнести приём' },
      { a: SCRIPT, b: IMG, effect: `эффект ${SCRIPT}`, severity: SCRIPT, advice: IMG },
    ];
    const out = generateComprehensiveReportHTML(withSafety);
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img src=x');
    expect(out).toContain('⚠ Предупреждения по дефицитам');
    expect(out).toContain('Тестостерон → Магний');
    expect(out).toContain('Добавить магний');
    expect(out).toContain('⚠ Конфликты поддержки');
    expect(out).toContain('Цинк + Медь');
    expect(out).toContain('Конкуренция');
    expect(out).toContain('средний');
    expect(out).toContain('Разнести приём');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(out).toContain('Риск-оценка PED');
    expect(out).toContain('PED риск');
    expect(out).toContain('Риск до поддержки');
    expect(out).toContain('500 баллов');
    expect(out).toContain('300 баллов');
    expect(out).toContain('Активные БАД');
  });
});

describe('comprehensive-report-html: период и цели', () => {
  it('произвольные 7/14/30/90 дней печатают «Произвольный период · даты», а не «Месяц»', () => {
    const cases: Array<[string, string, string]> = [
      ['2026-08-01', '2026-08-08', '01.08.2026 — 08.08.2026'],
      ['2026-08-01', '2026-08-15', '01.08.2026 — 15.08.2026'],
      ['2026-08-01', '2026-08-31', '01.08.2026 — 31.08.2026'],
      ['2026-05-01', '2026-07-30', '01.05.2026 — 30.07.2026'],
    ];
    for (const [dateFrom, dateTo, range] of cases) {
      const report = makeReport();
      report.meta = { ...report.meta, type: 'monthly', dateFrom, dateTo, periodMode: 'custom' } as any;
      const html = generateComprehensiveReportHTML(report);
      expect(html).toContain(`📊 Комплексный отчёт | Произвольный период · ${range}`);
      expect(html).not.toContain('Месяц');
      expect(html).not.toContain('Период 90д');
    }
  });

  it('пресеты 7д/30д/90д печатают свои подписи в шапке', () => {
    const preset = (mode: '7d' | '30d' | '90d', dateFrom: string, dateTo: string, expected: string) => {
      const report = makeReport();
      report.meta = {
        ...report.meta,
        type: mode === '7d' ? 'weekly' : 'monthly',
        dateFrom,
        dateTo,
        periodMode: mode,
      } as any;
      const html = generateComprehensiveReportHTML(report);
      expect(html).toContain(`📊 Комплексный отчёт | ${expected}`);
    };
    preset('7d', '2026-08-01', '2026-08-08', 'Неделя 7д');
    preset('30d', '2026-08-01', '2026-08-31', 'Месяц 30д');
    preset('90d', '2026-05-01', '2026-07-30', 'Период 90д');
  });

  it('старый monthly 7/14 дней без periodMode не называется «Месяц»', () => {
    for (const [dateFrom, dateTo, range] of [
      ['2026-08-01', '2026-08-08', '01.08.2026 — 08.08.2026'],
      ['2026-08-01', '2026-08-15', '01.08.2026 — 15.08.2026'],
    ] as const) {
      const report = makeReport();
      report.meta = { ...report.meta, type: 'monthly', dateFrom, dateTo } as any;
      const html = generateComprehensiveReportHTML(report);
      expect(html).toContain(`Произвольный период · ${range}`);
      expect(html).not.toContain('Месяц');
    }
  });

  it('цели: hypertrophy/bulk/mass/default/неизвестная (экранируется)', () => {
    const expected: Array<[string, string]> = [
      ['hypertrophy', 'Гипертрофия'],
      ['bulk', 'Набор массы'],
      ['mass', 'Набор массы'],
      ['maintenance', 'Поддержание'],
      ['cut', 'Сушка'],
      ['recomp', 'Рекомпозиция'],
      ['health', 'Здоровье'],
      ['unknown-goal', 'unknown-goal'],
    ];
    for (const [goal, label] of expected) {
      const report = makeReport();
      report.meta = { ...report.meta, period: goal } as any;
      const html = generateComprehensiveReportHTML(report);
      expect(html, goal).toContain(`<b>Период:</b> ${label} |`);
    }
    const hostile = makeReport();
    hostile.meta = { ...hostile.meta, period: '<script>x</script>' } as any;
    const hostileHtml = generateComprehensiveReportHTML(hostile);
    expect(hostileHtml).toContain('<b>Период:</b> &lt;script&gt;x&lt;/script&gt; |');
    expect(hostileHtml).not.toContain('<b>Период:</b> <script>');
    const empty = makeReport();
    empty.meta = { ...empty.meta, period: '' } as any;
    expect(generateComprehensiveReportHTML(empty)).toContain('<b>Период:</b> Поддержание |');
  });
});
