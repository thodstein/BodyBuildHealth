/**
 * health-reminders.test.ts — Pr5/X1 локальные напоминания о профилактике
 * (HS-волна 23): пункты из календаря профилактики (просрочено/сейчас + окно
 * пересдачи за 3 дня/в срок), план с тихими часами, синхронизация через
 * существующий native-bridge, статус разрешения, префы he_health_reminders_v1.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../core/native-bridge', () => ({
  scheduleLocalNotificationAt: vi.fn(),
  cancelLocalNotification: vi.fn(),
}));

import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../core/native-bridge';
import {
  HEALTH_REMINDER_ID_BASE,
  HEALTH_REMINDER_ID_SPAN,
  HEALTH_REMINDER_IDS_KEY,
  HEALTH_REMINDERS_KEY,
  buildHealthReminderItems,
  cancelHealthReminders,
  defaultHealthReminderPrefs,
  getHealthReminderStatus,
  healthReminderNotificationId,
  loadHealthReminderPrefs,
  planHealthReminders,
  setHealthRemindersEnabled,
  syncHealthReminders,
  type HealthReminderItem,
  type HealthReminderPrefs,
} from '../health-reminders';
import type { PreventionItem } from '../prevention-due.engine';
import type { LabPoint } from '../../../core/types';

const scheduleMock = vi.mocked(scheduleLocalNotificationAt);
const cancelMock = vi.mocked(cancelLocalNotification);

/** Пятница 15 января 2027, 12:00 локального времени. */
const NOW = new Date(2027, 0, 15, 12, 0, 0);
const TODAY = '2027-01-15';

const PREVENTION: PreventionItem[] = [
  {
    id: 'labs:baseline:hepatic',
    title: 'Досдать: Печень',
    state: 'overdue',
    dueDate: '2027-01-10',
    detail: '2 марк. вне последнего бланка: ALT, AST',
    markers: ['ALT', 'AST'],
    source: 'labs',
  },
  {
    id: 'labs:baseline:renal',
    title: 'Досдать: Почки',
    state: 'now',
    dueDate: TODAY,
    detail: '1 марк. вне последнего бланка: CREATININE',
    markers: ['CREATININE'],
    source: 'labs',
  },
  {
    id: 'labs:baseline:soon',
    title: 'Досдать: Гормоны',
    state: 'soon',
    dueDate: '2027-01-22',
    detail: '1 марк.',
    markers: ['TT'],
    source: 'labs',
  },
  {
    id: 'labs:baseline:planned',
    title: 'Досдать: Кровь',
    state: 'planned',
    dueDate: '2027-02-01',
    detail: '1 марк.',
    markers: ['HGB'],
    source: 'labs',
  },
  {
    id: 'retest:panel',
    title: 'Пересдача панели анализов',
    state: 'soon',
    dueDate: '2027-01-20',
    detail: 'Последний бланк: 2026-12-23 · следующая точка: 2027-01-20 (шаг 4 недели)',
    source: 'retest',
  },
];

function seedMaster(enabled: boolean): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({ id: 'u', name: 'Тест', role: 'user', settings: { system: { notificationsEnabled: enabled } } }),
  );
}

function lab(date: string, code = 'ALT', value = 30): LabPoint {
  return { id: `${code}-${date}`, code, name: code, value, unit: 'U/L', date, phase: 'baseline' };
}

beforeEach(() => {
  localStorage.clear();
  scheduleMock.mockReset();
  cancelMock.mockReset();
  scheduleMock.mockResolvedValue(true);
  cancelMock.mockResolvedValue(true);
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('buildHealthReminderItems — пункты из календаря профилактики', () => {
  it('просрочено/сейчас + окно пересдачи (за 3 дня и в срок), soon/planned не попадают', () => {
    const items = buildHealthReminderItems({ prevention: PREVENTION }, NOW);
    expect(items.map((i) => i.id)).toEqual([
      'health:labs:baseline:hepatic',
      'health:labs:baseline:renal',
      'health:retest:panel:t3',
      'health:retest:panel:due',
    ]);
    expect(items.map((i) => i.dueDate)).toEqual(['2027-01-10', TODAY, '2027-01-17', '2027-01-20']);
    expect(items.map((i) => i.kind)).toEqual(['prevention', 'prevention', 'retest', 'retest']);
    expect(items.map((i) => i.tone)).toEqual(['danger', 'warn', 'signal', 'signal']);
    expect(items.every((i) => i.id.startsWith('health:'))).toBe(true);
    expect(items[0].title).toBe('Досдать: Печень');
    expect(items[1].body).toContain('CREATININE');
    expect(items[2].title).toBe('Пересдача панели анализов через 3 дня');
    expect(items[3].title).toBe('Пересдача панели анализов');
  });

  it('просроченная пересдача: только срок с tone danger, окно за 3 дня в прошлом не создаётся', () => {
    const items = buildHealthReminderItems(
      { prevention: [{ ...PREVENTION[4], state: 'overdue', dueDate: '2027-01-10' }] },
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'health:retest:panel:due',
      dueDate: '2027-01-10',
      kind: 'retest',
      tone: 'danger',
    });
  });

  it('пересдача сегодня: срок tone warn, окно за 3 дня уже прошло', () => {
    const items = buildHealthReminderItems({ prevention: [{ ...PREVENTION[4], state: 'now', dueDate: TODAY }] }, NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ dueDate: TODAY, tone: 'warn', id: 'health:retest:panel:due' });
  });

  it('пересдача через 2 дня: окно за 3 дня в прошлом — остаётся только срок', () => {
    const items = buildHealthReminderItems(
      { prevention: [{ ...PREVENTION[4], state: 'now', dueDate: '2027-01-17' }] },
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ dueDate: '2027-01-17', tone: 'signal' });
  });

  it('без анализов: просроченные пункты фазы получают срок «сегодня» и tone danger', () => {
    const items = buildHealthReminderItems({ labs: [], phase: 'baseline' }, NOW);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.kind === 'prevention')).toBe(true);
    expect(items.every((i) => i.dueDate === TODAY)).toBe(true);
    expect(items.every((i) => i.tone === 'danger')).toBe(true);
    expect(items.every((i) => i.id.startsWith('health:labs:'))).toBe(true);
  });

  it('свежий бланк (< 4 недель): пункты фазы ещё planned, остаётся окно пересдачи', () => {
    const items = buildHealthReminderItems({ labs: [lab('2026-12-23')], phase: 'baseline' }, NOW);
    expect(items.map((i) => i.id)).toEqual(['health:retest:panel:t3', 'health:retest:panel:due']);
    expect(items[1].dueDate).toBe('2027-01-20');
  });
});

describe('planHealthReminders — чистый план с тихими часами', () => {
  const ITEMS: HealthReminderItem[] = buildHealthReminderItems({ prevention: PREVENTION }, NOW);

  it('выключено → пустой план; включено — только будущие срабатывания 09:00', () => {
    expect(planHealthReminders(ITEMS, { enabled: false }, NOW)).toEqual([]);
    expect(planHealthReminders(ITEMS, null, NOW)).toEqual([]);

    const at8 = new Date(2027, 0, 15, 8, 0, 0);
    const plan = planHealthReminders(ITEMS, { enabled: true }, at8);
    expect(plan.map((p) => p.id)).toEqual([
      `health:labs:baseline:renal:${TODAY}`,
      'health:retest:panel:t3:2027-01-17',
      'health:retest:panel:due:2027-01-20',
    ]);
    expect(plan[0].atMs).toBe(new Date(2027, 0, 15, 9, 0, 0).getTime());
    expect(plan[1].atMs).toBe(new Date(2027, 0, 17, 9, 0, 0).getTime());
    expect(plan[2].atMs).toBe(new Date(2027, 0, 20, 9, 0, 0).getTime());
    expect(plan.every((p) => p.shifted === false)).toBe(true);
    expect(plan.every((p) => p.id.startsWith('health:'))).toBe(true);

    // после 09:00 сегодняшний пункт уже прошёл — не планируется
    const at12 = planHealthReminders(ITEMS, { enabled: true }, NOW);
    expect(at12.map((p) => p.id)).toEqual(['health:retest:panel:t3:2027-01-17', 'health:retest:panel:due:2027-01-20']);
  });

  it('тихие часы переносят 09:00 на конец окна (shifted: true)', () => {
    const at8 = new Date(2027, 0, 15, 8, 0, 0);
    const plan = planHealthReminders(
      ITEMS,
      { enabled: true, quietEnabled: true, quietStart: '08:00', quietEnd: '10:00' },
      at8,
    );
    expect(plan).toHaveLength(3);
    expect(plan[0].atMs).toBe(new Date(2027, 0, 15, 10, 0, 0).getTime());
    expect(plan[0].shifted).toBe(true);
    expect(plan.every((p) => p.shifted === true)).toBe(true);

    // ночные 22:00–08:00 не затрагивают 09:00
    const night = planHealthReminders(
      ITEMS,
      { enabled: true, quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' },
      at8,
    );
    expect(night.every((p) => p.shifted === false)).toBe(true);
  });

  it('битые даты пропускаются, id без префикса получает health:', () => {
    const custom: HealthReminderItem[] = [
      { id: 'no-prefix', title: 'T', body: 'B', dueDate: 'not-a-date', kind: 'prevention', tone: 'warn' },
      { id: 'no-prefix', title: 'T', body: 'B', dueDate: '2027-01-20', kind: 'prevention', tone: 'warn' },
    ];
    const plan = planHealthReminders(custom, { enabled: true }, NOW);
    expect(plan).toHaveLength(1);
    expect(plan[0].id).toBe('health:no-prefix:2027-01-20');
  });

  it('числовой id уведомления детерминирован и лежит в диапазоне 790000+', () => {
    const a = healthReminderNotificationId('health:retest:panel:due:2027-01-20');
    const b = healthReminderNotificationId('health:retest:panel:due:2027-01-20');
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(HEALTH_REMINDER_ID_BASE);
    expect(a).toBeLessThan(HEALTH_REMINDER_ID_BASE + HEALTH_REMINDER_ID_SPAN);
  });
});

describe('префы he_health_reminders_v1', () => {
  it('дефолт выключен; включение сохраняется и читается; битый JSON → дефолт', () => {
    expect(defaultHealthReminderPrefs()).toEqual({ version: 1, enabled: false });
    expect(loadHealthReminderPrefs()).toEqual({ version: 1, enabled: false });
    expect(setHealthRemindersEnabled(true)).toBe(true);
    expect(JSON.parse(localStorage.getItem(HEALTH_REMINDERS_KEY) || '{}')).toEqual({ version: 1, enabled: true });
    expect(loadHealthReminderPrefs()).toEqual({ version: 1, enabled: true });
    expect(setHealthRemindersEnabled(false)).toBe(true);
    expect(loadHealthReminderPrefs()).toEqual({ version: 1, enabled: false });

    for (const raw of ['{oops', '[]', 'null', '{"enabled":"yes"}']) {
      localStorage.setItem(HEALTH_REMINDERS_KEY, raw);
      expect(loadHealthReminderPrefs()).toEqual({ version: 1, enabled: false });
    }
  });
});

describe('getHealthReminderStatus — честное разрешение', () => {
  it('в jsdom без Notification — unsupported; мастер из профиля и флаг префов', async () => {
    expect(await getHealthReminderStatus()).toEqual({
      permission: 'unsupported',
      masterEnabled: false,
      enabled: false,
    });

    seedMaster(true);
    expect(setHealthRemindersEnabled(true)).toBe(true);
    expect(await getHealthReminderStatus()).toEqual({
      permission: 'unsupported',
      masterEnabled: true,
      enabled: true,
    });
  });

  it('Notification granted/denied/default → granted/denied/prompt', async () => {
    vi.stubGlobal('Notification', { permission: 'granted' });
    expect((await getHealthReminderStatus()).permission).toBe('granted');
    vi.stubGlobal('Notification', { permission: 'denied' });
    expect((await getHealthReminderStatus()).permission).toBe('denied');
    vi.stubGlobal('Notification', { permission: 'default' });
    expect((await getHealthReminderStatus()).permission).toBe('prompt');
  });
});

describe('syncHealthReminders / cancelHealthReminders — через native-bridge', () => {
  const ITEMS: HealthReminderItem[] = buildHealthReminderItems({ prevention: PREVENTION }, NOW);
  const ENABLED: HealthReminderPrefs = { version: 1, enabled: true };

  function storedIds(): number[] {
    try {
      return JSON.parse(localStorage.getItem(HEALTH_REMINDER_IDS_KEY) || '[]') as number[];
    } catch {
      return [];
    }
  }

  it('ставит будущие пункты, сохраняет реально поставленные id; повторный синк снимает старые', async () => {
    seedMaster(true);
    const res = await syncHealthReminders(ITEMS, ENABLED, { now: NOW, quietPrefs: null });
    expect(res).toEqual({ scheduled: 2, cancelled: 0, shifted: 0, planned: 2, ok: true });
    expect(scheduleMock).toHaveBeenCalledTimes(2);
    const ids = storedIds();
    expect(ids).toHaveLength(2);
    expect(
      ids.every((id) => id >= HEALTH_REMINDER_ID_BASE && id < HEALTH_REMINDER_ID_BASE + HEALTH_REMINDER_ID_SPAN),
    ).toBe(true);
    expect(scheduleMock.mock.calls[0][0]).toBe(ids[0]);
    expect(scheduleMock.mock.calls[0][1]).toBe('Пересдача панели анализов через 3 дня');
    expect(scheduleMock.mock.calls[1][3]).toBe(new Date(2027, 0, 20, 9, 0, 0).getTime());

    const second = await syncHealthReminders(ITEMS, ENABLED, { now: NOW, quietPrefs: null });
    expect(second.cancelled).toBe(2);
    expect(second.scheduled).toBe(2);
    expect(cancelMock).toHaveBeenCalledTimes(2);
    expect(cancelMock.mock.calls.map((c) => c[0])).toEqual(ids);
  });

  it('выключено → снимает сохранённые id и ничего не ставит', async () => {
    seedMaster(true);
    await syncHealthReminders(ITEMS, ENABLED, { now: NOW, quietPrefs: null });
    scheduleMock.mockClear();
    const res = await syncHealthReminders(ITEMS, { version: 1, enabled: false }, { now: NOW, quietPrefs: null });
    expect(res).toEqual({ scheduled: 0, cancelled: 2, shifted: 0, planned: 0, ok: false });
    expect(scheduleMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(HEALTH_REMINDER_IDS_KEY)).toBeNull();
  });

  it('мастер выключен → план есть, но ничего не ставится (честный 0)', async () => {
    seedMaster(false);
    const res = await syncHealthReminders(ITEMS, ENABLED, { now: NOW, quietPrefs: null });
    expect(res).toEqual({ scheduled: 0, cancelled: 0, shifted: 0, planned: 2, ok: false });
    expect(scheduleMock).not.toHaveBeenCalled();
    expect(storedIds()).toEqual([]);
  });

  it('web/без разрешения (schedule → false): scheduled 0, ok false, tracked пуст', async () => {
    seedMaster(true);
    scheduleMock.mockResolvedValue(false);
    const res = await syncHealthReminders(ITEMS, ENABLED, { now: NOW, quietPrefs: null });
    expect(res.scheduled).toBe(0);
    expect(res.ok).toBe(false);
    expect(res.planned).toBe(2);
    expect(storedIds()).toEqual([]);
  });

  it('берёт сохранённые префы, если prefs не переданы; тихие часы из opts сдвигают', async () => {
    seedMaster(true);
    expect(setHealthRemindersEnabled(true)).toBe(true);
    const at8 = new Date(2027, 0, 15, 8, 0, 0);
    const res = await syncHealthReminders(ITEMS, undefined, {
      now: at8,
      quietPrefs: { quietEnabled: true, quietStart: '08:00', quietEnd: '10:00' },
    });
    expect(res).toEqual({ scheduled: 3, cancelled: 0, shifted: 3, planned: 3, ok: true });
    expect(scheduleMock.mock.calls[0][3]).toBe(new Date(2027, 0, 15, 10, 0, 0).getTime());
  });

  it('cancelHealthReminders снимает сохранённые id и чистит ключ', async () => {
    seedMaster(true);
    await syncHealthReminders(ITEMS, ENABLED, { now: NOW, quietPrefs: null });
    cancelMock.mockClear();
    const res = await cancelHealthReminders();
    expect(res).toEqual({ cancelled: 2 });
    expect(localStorage.getItem(HEALTH_REMINDER_IDS_KEY)).toBeNull();
  });
});
