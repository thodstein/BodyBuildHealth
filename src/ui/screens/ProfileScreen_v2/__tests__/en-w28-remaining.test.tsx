/**
 * en-w28-remaining.test.tsx — EN-локализация остатка волны 28:
 *  • общий shareOutcomeText (RU байт-в-байт как apk-share, EN — Saved/Shared/Copied/Failed);
 *  • buildNotesMarkdown: RU-дефолт байт-в-байт, EN-заголовки/метаданные/вложения;
 *  • note-speech: webDictationError/nativeDictationError EN и RU-дефолт;
 *  • coach-agenda: AGENDA_SOURCES_EN / agendaSourceMeta(id, locale) и EN-подписи событий.
 */
import { describe, expect, it } from 'vitest';
import { shareOutcomeLabel } from '../../../../core/apk-share';
import { shareOutcomeText } from '../profile-i18n';
import {
  addCoachNote,
  buildNotesMarkdown,
  emptyCoachNotes,
  trashCoachNote,
  type CoachNotesStore,
} from '../../../../engines/coach/coach-notes.engine';
import { nativeDictationError, webDictationError } from '../../../../engines/note-speech';
import {
  AGENDA_SOURCES,
  AGENDA_SOURCES_EN,
  agendaSourceMeta,
  collectAgenda,
} from '../../../../engines/coach/coach-agenda.engine';

describe('shareOutcomeText — локаль исхода выдачи', () => {
  it('RU берёт подписи из общего apk-share и снимает эмодзи-префиксы (UI-W2b/W2c)', () => {
    const plain = (s: string) =>
      s
        .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    for (const outcome of ['saved', 'shared', 'copied', 'failed'] as const) {
      expect(shareOutcomeText(outcome, 'ru')).toBe(plain(shareOutcomeLabel(outcome)));
      expect(shareOutcomeText(outcome, 'ru')).not.toMatch(/\p{Extended_Pictographic}/u);
    }
    expect(shareOutcomeText('saved', 'ru')).toBe('Сохранено');
    expect(shareOutcomeText('shared', 'ru')).toBe('Отправлено');
    expect(shareOutcomeText('copied', 'ru')).toBe('Скопировано');
    expect(shareOutcomeText('failed', 'ru')).toBe('Не удалось');
  });

  it('EN отдаёт английские подписи для всех исходов', () => {
    expect(shareOutcomeText('saved', 'en')).toBe('Saved');
    expect(shareOutcomeText('shared', 'en')).toBe('Shared');
    expect(shareOutcomeText('copied', 'en')).toBe('Copied');
    expect(shareOutcomeText('failed', 'en')).toBe('Failed');
    expect(shareOutcomeText('unknown', 'en')).toBe('Failed');
  });
});

const NOW = '2026-12-01T10:00:00.000Z';

const notesSeed = (): CoachNotesStore => {
  let s = addCoachNote(
    emptyCoachNotes(),
    {
      title: 'Knee *key* #1',
      body: 'No deep squats > 100\nsecond line',
      athleteId: 'a1',
      folderId: 'f1',
      pinned: true,
      locked: true,
      dueAt: '2026-12-25',
      remindTime: '09:00',
      repeat: 'daily',
      priority: 'high',
      tags: ['knee', 'gym'],
      checklist: [
        { id: 'c1', text: 'MRI', done: true },
        { id: 'c2', text: 'Show doctor', done: false },
      ],
      attachments: [{ id: 'att1', kind: 'photo', mime: 'image/jpeg', size: 1234, name: 'scan.jpg', createdAt: NOW }],
    },
    { id: 'n1', now: NOW },
  ).store;
  s = addCoachNote(s, { title: 'General', body: 'No tags' }, { id: 'n2', now: '2026-12-02T10:00:00.000Z' }).store;
  s = addCoachNote(s, { title: 'In trash' }, { id: 'n3', now: '2026-12-03T10:00:00.000Z' }).store;
  s = trashCoachNote(s, 'n3', { now: '2026-12-04T10:00:00.000Z' });
  return s;
};

describe('buildNotesMarkdown — EN и RU-дефолт', () => {
  it('RU по умолчанию байт-в-байт совпадает с явным locale=ru', () => {
    const store = notesSeed();
    const opts = {
      athleteName: (id: string) => (id === 'a1' ? 'Иван' : id),
      folderName: (id: string) => (id === 'f1' ? 'Колено' : id),
    };
    const byDefault = buildNotesMarkdown(store, opts);
    expect(byDefault).toBe(buildNotesMarkdown(store, { ...opts, locale: 'ru' }));
    expect(byDefault).toBe(buildNotesMarkdown(store, opts, 'ru'));
    expect(byDefault.startsWith('# Заметки\n')).toBe(true);
    expect(byDefault).toContain('Атлет: Иван');
    expect(byDefault).toContain('Папка: Колено');
    expect(byDefault).toContain('Закреплена');
    expect(byDefault).toContain('Заблокирована PIN');
    expect(byDefault).toContain('Теги: #knee #gym');
    expect(byDefault).toContain('Срок: 2026-12-25');
    expect(byDefault).toContain('Напоминание: 09:00');
    expect(byDefault).toContain('Повтор: ежедневно');
    expect(byDefault).toContain('Приоритет: высокий');
    expect(byDefault).toContain('- [x] MRI');
    expect(byDefault).toContain('- [ ] Show doctor');
    expect(byDefault).toContain('Вложения (файлы не входят в Markdown): фото «scan.jpg» (1234 Б)');
    expect(byDefault).not.toContain('In trash');

    const emptyRu = buildNotesMarkdown(emptyCoachNotes());
    expect(emptyRu).toContain('# Заметки');
    expect(emptyRu).toContain('Заметок пока нет');
  });

  it('EN переводит заголовок, метаданные, повтор, приоритет и вложения', () => {
    const store = notesSeed();
    const md = buildNotesMarkdown(store, {
      athleteName: (id: string) => (id === 'a1' ? 'Ivan' : id),
      folderName: (id: string) => (id === 'f1' ? 'Knee' : id),
      locale: 'en',
    });
    expect(md.startsWith('# Notes\n')).toBe(true);
    expect(md).not.toMatch(/[А-Яа-яЁё]/);
    expect(md).toContain('Athlete: Ivan');
    expect(md).toContain('Folder: Knee');
    expect(md).toContain('Pinned');
    expect(md).toContain('PIN locked');
    expect(md).toContain('Tags: #knee #gym');
    expect(md).toContain('Due: 2026-12-25');
    expect(md).toContain('Reminder: 09:00');
    expect(md).toContain('Repeat: daily');
    expect(md).toContain('Priority: high');
    expect(md).toContain('- [x] MRI');
    expect(md).toContain('- [ ] Show doctor');
    expect(md).toContain('Attachments (files are not included in Markdown): photo “scan.jpg” (1234 B)');
    expect(md).not.toContain('In trash');
    expect(buildNotesMarkdown(store, { locale: 'en' })).toBe(buildNotesMarkdown(store, {}, 'en'));

    const emptyEn = buildNotesMarkdown(emptyCoachNotes(), { locale: 'en' });
    expect(emptyEn).toContain('# Notes');
    expect(emptyEn).toContain('No notes yet');
    expect(emptyEn).not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('note-speech — ошибки диктовки EN и RU-дефолт', () => {
  it('webDictationError: RU по умолчанию и явный ru совпадают; EN без кириллицы', () => {
    const codes = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'no-speech', 'aborted', 'other'];
    for (const code of codes) {
      const ru = webDictationError({ error: code });
      expect(webDictationError({ error: code }, 'ru')).toBe(ru);
      expect(ru).toMatch(/[А-Яа-яЁё]/);
      const en = webDictationError({ error: code }, 'en');
      expect(en).not.toBe(ru);
      expect(en).not.toMatch(/[А-Яа-яЁё]/);
      expect(en).toMatch(/[A-Za-z]/);
    }
    expect(webDictationError({ error: 'not-allowed' })).toContain('Микрофон запрещён');
    expect(webDictationError({ error: 'not-allowed' }, 'en')).toContain('Microphone access is blocked');
    expect(webDictationError({ error: 'no-speech' }, 'en')).toContain('Nothing heard');
  });

  it('nativeDictationError: RU по умолчанию и явный ru совпадают; EN переводит все коды', () => {
    const codes = [
      'no-permission',
      'permission-blocked',
      'permission-timeout',
      'permission-request-failed',
      'no-activity',
      'bridge-timeout',
      'bridge-error',
      'cancelled',
      'superseded',
      'not-available',
      'error-6',
      'error-7',
      'error-2',
      'error-4',
      'error-11',
      'error-3',
      'error-8',
      'error-10',
      'start-failed',
      'not-started',
      'error-42',
    ];
    for (const code of codes) {
      const ru = nativeDictationError(code);
      expect(nativeDictationError(code, 'ru')).toBe(ru);
      expect(ru).toMatch(/[А-Яа-яЁё]/);
      const en = nativeDictationError(code, 'en');
      expect(en).not.toBe(ru);
      expect(en).not.toMatch(/[А-Яа-яЁё]/);
      expect(en).toMatch(/[A-Za-z]/);
    }
    expect(nativeDictationError('no-permission')).toContain('Микрофон');
    expect(nativeDictationError('no-permission', 'en')).toContain('Microphone access is blocked');
    expect(nativeDictationError('error-7', 'en')).toContain('Nothing heard');
  });
});

function mem(pairs: Record<string, unknown>) {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(pairs)) {
    map.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  return { getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null) };
}

describe('coach-agenda — EN-метаданные источников и подписи событий', () => {
  it('AGENDA_SOURCES_EN совпадает по id и не меняет RU-метаданные', () => {
    expect(AGENDA_SOURCES_EN.map((s) => s.id)).toEqual(AGENDA_SOURCES.map((s) => s.id));
    expect(agendaSourceMeta('training').label).toBe('Тренировки');
    expect(agendaSourceMeta('training', 'ru').label).toBe('Тренировки');
    expect(agendaSourceMeta('training', 'en').label).toBe('Training');
    expect(agendaSourceMeta('training', 'en').short).toBe('Train.');
    expect(agendaSourceMeta('food_shop', 'en').label).toBe('Food shopping');
    for (const src of AGENDA_SOURCES_EN) {
      expect(src.label).not.toMatch(/[А-Яа-яЁё]/);
      expect(src.hint).not.toMatch(/[А-Яа-яЁё]/);
    }
    // RU-объект не мутирован EN-подписями.
    expect(AGENDA_SOURCES.find((s) => s.id === 'training')?.hint).toContain('Дни по графику');
  });

  it('collectAgenda: RU-дефолт байт-в-байт, EN переводит структурные заголовки/детали', () => {
    const storage = mem({
      he_reminders_v1: { weigh: { enabled: true, time: '07:15' } },
      he_weight_log: [{ date: '2026-11-02', weight: 90 }],
      he_injection_schedule: [{ id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [0], active: true }],
    });
    const opts = {
      from: '2026-11-02',
      to: '2026-11-02',
      today: '2026-11-02',
      sources: ['weigh', 'injections'] as const,
    };
    const ruDefault = collectAgenda(storage, opts);
    const ruExplicit = collectAgenda(storage, { ...opts, locale: 'ru' });
    expect(ruDefault).toEqual(ruExplicit);
    const weighRu = ruDefault.find((ev) => ev.source === 'weigh');
    expect(weighRu?.title).toBe('Взвешивание');
    expect(weighRu?.detail).toContain('Напоминание');
    const injRu = ruDefault.find((ev) => ev.source === 'injections');
    expect(injRu?.title).toBe('Инъекция · Test E 250');

    const en = collectAgenda(storage, { ...opts, locale: 'en' });
    const weighEn = en.find((ev) => ev.source === 'weigh');
    expect(weighEn?.title).toBe('Weigh-in');
    expect(weighEn?.detail).toContain('Reminder');
    expect(weighEn?.detail).not.toMatch(/[А-Яа-яЁё]/);
    expect(weighEn?.time).toBe('07:15');
    const injEn = en.find((ev) => ev.source === 'injections');
    expect(injEn?.title).toBe('Injection · Test E 250');
    expect(injEn?.id).toBe(injRu?.id);
  });
});
