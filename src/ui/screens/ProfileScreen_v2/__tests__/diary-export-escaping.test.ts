/**
 * diary-export-escaping.test.ts — HTML-экранирование и отсутствие фейкового QR
 * в экспорте дневников; exportAllDiariesPdf возвращает строку (без window.open).
 */
import { describe, it, expect, vi } from 'vitest';
import { buildDiariesExportHtml } from '../diary-pdf-export';
import { exportAllDiariesPdf } from '../diary-helpers';

const PAYLOAD = '<script>alert("x")</script> & \'q\'';

describe('diary-pdf-export — экранирование и без QR', () => {
  it('экспортирует заметки и заголовки безопасно', () => {
    const html = buildDiariesExportHtml({
      sleepEntries: [
        {
          date: '2026-09-01',
          hours: 7,
          quality: 4,
          awakenings: 1,
          bedtime: '23:00',
          wakeTime: '06:00',
          notes: PAYLOAD,
        },
      ],
      bpEntries: [],
      weights: [],
      injectionEntries: [],
      healthEntries: [],
      cardioLog: [],
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;');
    expect(html).not.toMatch(/Сканируйте/);
    expect(html).not.toContain('QR');
    expect(html).not.toContain('data:image/svg+xml;base64');
  });

  it('включает архивные записи сна/веса/инъекций/здоровья с честной пометкой «Архив»', () => {
    const html = buildDiariesExportHtml({
      sleepEntries: [],
      bpEntries: [],
      weights: [],
      injectionEntries: [],
      healthEntries: [],
      cardioLog: [],
      sleepArchive: [
        {
          date: '2019-01-01',
          hours: 6,
          quality: 3,
          awakenings: 1,
          bedtime: '23:00',
          wakeTime: '05:00',
          notes: 'архив-сон',
        },
      ],
      weightArchive: [{ date: '2019-02-02', weight: 70, notes: 'архив-вес' }],
      injectionArchive: [
        {
          date: '2019-03-03',
          substance: 'Архивный препарат',
          dose: '100 мг',
          zone: 'deltoid_l',
          side: 'left',
          painLevel: 1,
          pipLevel: 1,
          notes: 'архив-инъекция',
        },
      ],
      healthArchive: [{ date: '2019-04-04', pain: null, symptoms: [], notes: 'архив-здоровье' }],
    });
    expect(html).toContain('<th>Архив</th>');
    expect(html).toContain('2019-01-01');
    expect(html).toContain('архив-сон');
    expect(html).toContain('2019-02-02');
    expect(html).toContain('архив-вес');
    expect(html).toContain('2019-03-03');
    expect(html).toContain('Архивный препарат');
    expect(html).toContain('архив-инъекция');
    expect(html).toContain('2019-04-04');
    expect(html).toContain('архив-здоровье');
    expect(html).toContain('<td>да</td>');
  });
});

describe('exportAllDiariesPdf — строка HTML без window.open', () => {
  it('экранирует title/fields/meta и не открывает окно', () => {
    const openSpy = vi.spyOn(window, 'open');
    const html = exportAllDiariesPdf(
      [
        {
          title: PAYLOAD,
          entries: [
            {
              date: '2026-09-01',
              fields: [{ label: PAYLOAD, value: PAYLOAD, unit: '' }],
            },
          ],
          meta: { [PAYLOAD]: PAYLOAD },
        },
      ],
      'diaries-all.pdf',
    );
    expect(typeof html).toBe('string');
    expect(openSpy).not.toHaveBeenCalled();
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;');
    openSpy.mockRestore();
  });
});
