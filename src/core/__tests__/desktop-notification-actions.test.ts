/**
 * desktop-notification-actions.test.ts — действия в тостах Windows-версии
 * (desktop/notification-actions.cjs): toast XML с кнопками «Отложить 10 мин» /
 * «Открыть», экранирование XML, терпимый разбор arguments и резолв активации
 * (click/action/reply, index, defaultReminderId).
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

type ToastAction = 'snooze' | 'open' | '';

interface ParsedToastArguments {
  action: ToastAction;
  id: number | null;
  title: string;
  body: string;
}

interface ToastActivation {
  action: ToastAction;
  id: number | null;
}

interface NotificationActionsModule {
  SNOOZE_MINUTES: number;
  ACTION_SNOOZE: string;
  ACTION_OPEN: string;
  ACTION_INDEX: Record<number, string>;
  escapeXml: (value: unknown, maxLength?: number) => string;
  buildReminderToastXml: (options: {
    title?: unknown;
    body?: unknown;
    reminderId: number;
    en?: boolean;
    iconFileUrl?: string;
  }) => string;
  parseToastArguments: (raw: unknown) => ParsedToastArguments;
  actionFromIndex: (index: unknown) => ToastAction;
  resolveToastActivation: (input: {
    details?: Record<string, unknown>;
    defaultReminderId?: unknown;
  }) => ToastActivation;
}

const mod = require('../../../desktop/notification-actions.cjs') as NotificationActionsModule;

const {
  SNOOZE_MINUTES,
  ACTION_SNOOZE,
  ACTION_OPEN,
  ACTION_INDEX,
  escapeXml,
  buildReminderToastXml,
  parseToastArguments,
  actionFromIndex,
  resolveToastActivation,
} = mod;

describe('desktop notification-actions: константы', () => {
  it('SNOOZE_MINUTES=10, действия snooze/open и карта индексов', () => {
    expect(SNOOZE_MINUTES).toBe(10);
    expect(ACTION_SNOOZE).toBe('snooze');
    expect(ACTION_OPEN).toBe('open');
    expect(ACTION_INDEX).toEqual({ 0: 'snooze', 1: 'open' });
  });
});

describe('desktop notification-actions: escapeXml', () => {
  it('экранирует & < > " \'', () => {
    expect(escapeXml(`<a href="x">Tom & Jerry's</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&apos;s&lt;/a&gt;',
    );
  });

  it('сохраняет кириллицу, таб и перевод строки, вырезает управляющие символы', () => {
    expect(escapeXml('Тренировка\t09:00\nПора')).toBe('Тренировка\t09:00\nПора');
    expect(escapeXml('a\u0000b\u0007c\rd\u001fe\u007ff')).toBe('abcdef');
  });

  it('null/undefined → пустая строка, числа приводятся к строке, maxLength режет до экранирования', () => {
    expect(escapeXml(null)).toBe('');
    expect(escapeXml(undefined)).toBe('');
    expect(escapeXml(42)).toBe('42');
    expect(escapeXml('abcdef', 3)).toBe('abc');
    expect(escapeXml('<&>', 2)).toBe('&lt;&amp;');
    expect(escapeXml('<&>', 0)).toBe('&lt;&amp;&gt;');
  });
});

describe('desktop notification-actions: buildReminderToastXml', () => {
  it('RU: структура toast, экранированные title/body, две кнопки с arguments и id', () => {
    const xml = buildReminderToastXml({
      title: `Тренировка <A> & "B" 'C'`,
      body: 'Пора:\n09:00 & <зал>',
      reminderId: 42,
    });
    expect(xml.startsWith('<toast launch="healthengine://open?target=notes">')).toBe(true);
    expect(xml.endsWith('</toast>')).toBe(true);
    expect(xml).toContain('<visual><binding template="ToastGeneric">');
    expect(xml).toContain(
      `<text>Тренировка &lt;A&gt; &amp; &quot;B&quot; &apos;C&apos;</text>` +
        `<text>Пора:\n09:00 &amp; &lt;зал&gt;</text>`,
    );
    expect(xml).toContain('<actions>');
    expect(xml).toContain(
      '<action content="Отложить 10 мин" arguments="action=snooze&amp;id=42" />' +
        '<action content="Открыть" arguments="action=open&amp;id=42" />',
    );
    expect(xml).not.toContain('<image');
    expect(xml).not.toContain('<audio');
    // После XML-декодирования arguments разбирается парсером.
    expect(parseToastArguments('action=snooze&id=42')).toEqual({ action: 'snooze', id: 42, title: '', body: '' });
  });

  it('EN: подписи "Snooze 10 min" / "Open"; id=0 валиден', () => {
    const xml = buildReminderToastXml({ title: 'Workout', body: 'Time to train', reminderId: 0, en: true });
    expect(xml).toContain('<action content="Snooze 10 min" arguments="action=snooze&amp;id=0" />');
    expect(xml).toContain('<action content="Open" arguments="action=open&amp;id=0" />');
    expect(xml).not.toContain('Отложить');
  });

  it('иконка только для file:/// (http/относительные игнорируются), src экранируется', () => {
    const withFile = buildReminderToastXml({
      title: 'T',
      body: 'B',
      reminderId: 7,
      iconFileUrl: 'file:///C:/Health&Engine/icon"x.png',
    });
    expect(withFile).toContain(
      '<image placement="appLogoOverride" hint-crop="circle" src="file:///C:/Health&amp;Engine/icon&quot;x.png"/>',
    );
    expect(withFile).toContain('</binding></visual><actions>');

    expect(
      buildReminderToastXml({ title: 'T', body: 'B', reminderId: 7, iconFileUrl: 'https://x/icon.png' }),
    ).not.toContain('<image');
    expect(buildReminderToastXml({ title: 'T', body: 'B', reminderId: 7, iconFileUrl: 'icon.png' })).not.toContain(
      '<image',
    );
    expect(
      buildReminderToastXml({ title: 'T', body: 'B', reminderId: 7, iconFileUrl: 'file://evil/x.png' }),
    ).not.toContain('<image');
  });

  it('XML валиден: DOMParser читает атрибуты action как action=snooze&id=42', () => {
    const xml = buildReminderToastXml({
      title: 'A & B <C>',
      body: 'Текст "в кавычках"',
      reminderId: 42,
    });
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.querySelector('toast')?.getAttribute('launch')).toBe('healthengine://open?target=notes');
    const actions = Array.from(doc.querySelectorAll('action'));
    expect(actions).toHaveLength(2);
    expect(actions[0].getAttribute('content')).toBe('Отложить 10 мин');
    expect(actions[0].getAttribute('arguments')).toBe('action=snooze&id=42');
    expect(actions[1].getAttribute('content')).toBe('Открыть');
    expect(actions[1].getAttribute('arguments')).toBe('action=open&id=42');
    expect(doc.querySelector('binding')?.getAttribute('template')).toBe('ToastGeneric');
  });

  it('невалидный reminderId → throws', () => {
    for (const bad of [-1, 1.5, Number.NaN, Infinity, '42', null, undefined, Number.MAX_SAFE_INTEGER + 2]) {
      expect(
        () => buildReminderToastXml({ title: 'T', body: 'B', reminderId: bad as unknown as number }),
        String(bad),
      ).toThrow(RangeError);
    }
    expect(() => buildReminderToastXml(undefined as never)).toThrow(RangeError);
  });
});

describe('desktop notification-actions: parseToastArguments', () => {
  const empty = { action: '', id: null, title: '', body: '' };

  it('& и ; разделители, пробелы, регистр ключей/действия', () => {
    expect(parseToastArguments('action=snooze&id=42')).toEqual({ ...empty, action: 'snooze', id: 42 });
    expect(parseToastArguments('action=open;id=42')).toEqual({ ...empty, action: 'open', id: 42 });
    expect(parseToastArguments(' Action = SNOOZE ; ID = 0 & foo=bar & junk ')).toEqual({
      ...empty,
      action: 'snooze',
      id: 0,
    });
  });

  it('URL-decoded title/body (+ как пробел), кавычки вокруг значений', () => {
    const raw =
      'action="snooze";id="7";title=%D0%A2%D1%80%D0%B5%D0%BD%D0%B8%D1%80%D0%BE%D0%B2%D0%BA%D0%B0+%D0%B7%D0%B0%D0%B2%D1%82%D1%80%D0%B0;body=%D0%9F%D0%BE%D1%80%D0%B0%20%3C%D0%B4%D0%BE%D0%BC%D0%BE%D0%B9%3E';
    expect(parseToastArguments(raw)).toEqual({
      action: 'snooze',
      id: 7,
      title: 'Тренировка завтра',
      body: 'Пора <домой>',
    });
  });

  it('XML-экранированный &amp; в arguments читается как разделитель', () => {
    expect(parseToastArguments('action=open&amp;id=19')).toEqual({ ...empty, action: 'open', id: 19 });
  });

  it('отсутствующий/невалидный/отрицательный/нецелый id → null; неизвестное действие → пусто', () => {
    expect(parseToastArguments('action=open')).toEqual({ ...empty, action: 'open', id: null });
    for (const bad of ['-1', '1.5', 'abc', '', '1e3', '42abc', '99999999999999999999', '+5']) {
      const parsed = parseToastArguments(`action=snooze&id=${bad}`);
      expect(parsed.id, bad).toBeNull();
    }
    expect(parseToastArguments('action=nope&id=1')).toEqual({ ...empty, id: 1 });
  });

  it('длинные title/body обрезаются до 200/1000 символов', () => {
    const longTitle = 'я'.repeat(300);
    const longBody = 'б'.repeat(1500);
    const parsed = parseToastArguments(
      `action=snooze&id=5&title=${encodeURIComponent(longTitle)}&body=${encodeURIComponent(longBody)}`,
    );
    expect(parsed.title).toHaveLength(200);
    expect(parsed.title).toBe(longTitle.slice(0, 200));
    expect(parsed.body).toHaveLength(1000);
    expect(parsed.body).toBe(longBody.slice(0, 1000));
  });

  it('мусор, null/number/object и битый % не бросают', () => {
    for (const raw of [null, undefined, 42, {}, [], true, '', '   ', '&&;;', 'garbage', '=x', 'action']) {
      expect(parseToastArguments(raw), String(raw)).toEqual(empty);
    }
    const broken = parseToastArguments('action=snooze&id=5&title=%E0%A4%A');
    expect(broken.action).toBe('snooze');
    expect(broken.id).toBe(5);
    expect(broken.title).toBe('%E0%A4%A');
  });
});

describe('desktop notification-actions: actionFromIndex', () => {
  it('0 → snooze, 1 → open, остальное → ""', () => {
    expect(actionFromIndex(0)).toBe('snooze');
    expect(actionFromIndex(1)).toBe('open');
    for (const bad of [2, -1, 1.5, Number.NaN, undefined, null, '0', '1', true]) {
      expect(actionFromIndex(bad), String(bad)).toBe('');
    }
  });
});

describe('desktop notification-actions: resolveToastActivation', () => {
  const empty = { action: '', id: null };

  it('arguments с action+id приоритетнее index/defaultReminderId', () => {
    expect(
      resolveToastActivation({
        details: { type: 'action', arguments: 'action=snooze&id=42', actionIndex: 1 },
        defaultReminderId: 7,
      }),
    ).toEqual({ action: 'snooze', id: 42 });
    expect(
      resolveToastActivation({
        details: { type: 'action', arguments: 'action=open;id=9', actionIndex: 0 },
        defaultReminderId: 5,
      }),
    ).toEqual({ action: 'open', id: 9 });
  });

  it('click/reply без action+id в arguments игнорируются', () => {
    expect(
      resolveToastActivation({
        details: { type: 'click', arguments: 'healthengine://open?target=notes' },
        defaultReminderId: 7,
      }),
    ).toEqual(empty);
    expect(resolveToastActivation({ details: { type: 'click' }, defaultReminderId: 7 })).toEqual(empty);
    expect(resolveToastActivation({ details: { type: 'reply', arguments: '' }, defaultReminderId: 7 })).toEqual(empty);
    expect(
      resolveToastActivation({
        details: { type: 'reply', arguments: 'action=open&id=3' },
        defaultReminderId: 7,
      }),
    ).toEqual({ action: 'open', id: 3 });
  });

  it('click с arguments action+id всё же даёт действие', () => {
    expect(
      resolveToastActivation({
        details: { type: 'click', arguments: 'action=snooze&id=11' },
        defaultReminderId: 7,
      }),
    ).toEqual({ action: 'snooze', id: 11 });
  });

  it('type=action: fallback на actionIndex + defaultReminderId', () => {
    expect(resolveToastActivation({ details: { type: 'action', actionIndex: 0 }, defaultReminderId: 77 })).toEqual({
      action: 'snooze',
      id: 77,
    });
    expect(resolveToastActivation({ details: { type: 'action', actionIndex: 1 }, defaultReminderId: 77 })).toEqual({
      action: 'open',
      id: 77,
    });
    expect(
      resolveToastActivation({
        details: { type: 'action', arguments: 'healthengine://open?target=notes', actionIndex: 1 },
        defaultReminderId: 33,
      }),
    ).toEqual({ action: 'open', id: 33 });
  });

  it('поддерживает `{index}` и прямой details-объект', () => {
    expect(resolveToastActivation({ details: { index: 1 }, defaultReminderId: 5 })).toEqual({
      action: 'open',
      id: 5,
    });
    expect(resolveToastActivation({ details: { index: 0 }, defaultReminderId: 5 })).toEqual({
      action: 'snooze',
      id: 5,
    });
    expect(resolveToastActivation({ index: 0, defaultReminderId: 5 } as never)).toEqual({ action: 'snooze', id: 5 });
    expect(
      resolveToastActivation({ type: 'action', arguments: 'action=open&id=2', defaultReminderId: 5 } as never),
    ).toEqual({ action: 'open', id: 2 });
  });

  it('индекс вне диапазона/без индекса → пусто', () => {
    expect(resolveToastActivation({ details: { type: 'action', actionIndex: 2 }, defaultReminderId: 7 })).toEqual(
      empty,
    );
    expect(resolveToastActivation({ details: { type: 'action', actionIndex: -1 }, defaultReminderId: 7 })).toEqual(
      empty,
    );
    expect(resolveToastActivation({ details: { type: 'action' }, defaultReminderId: 7 })).toEqual(empty);
    expect(resolveToastActivation({ details: { type: 'action', index: 5 }, defaultReminderId: 7 })).toEqual(empty);
  });

  it('args только с action (без id) → id из defaultReminderId; невалидный default id → null', () => {
    expect(
      resolveToastActivation({ details: { type: 'action', arguments: 'action=snooze' }, defaultReminderId: 8 }),
    ).toEqual({ action: 'snooze', id: 8 });
    expect(
      resolveToastActivation({ details: { type: 'action', arguments: 'action=snooze' }, defaultReminderId: -3 }),
    ).toEqual({ action: 'snooze', id: null });
    expect(resolveToastActivation({ details: { type: 'action', actionIndex: 0 }, defaultReminderId: 1.5 })).toEqual({
      action: 'snooze',
      id: null,
    });
    expect(resolveToastActivation({ details: { type: 'action', actionIndex: 0 }, defaultReminderId: '5' })).toEqual({
      action: 'snooze',
      id: null,
    });
  });

  it('null/undefined/мусор → пусто, никогда не бросает', () => {
    for (const bad of [null, undefined, 42, 'x', {}, { details: null }, { defaultReminderId: 5 }]) {
      expect(resolveToastActivation(bad as never), String(bad)).toEqual(empty);
    }
  });
});
