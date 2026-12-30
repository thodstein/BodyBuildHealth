/**
 * pharma-course-native.test.tsx — волна 7 (Фарма): hero-карточки на SVG,
 * напоминания (префы/построение повторов), shell без эмодзи в хроме.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { PharmaScreen } from '../screens/PharmaScreen_parts';
import {
  loadRemindPrefs,
  saveRemindPrefs,
  buildReminderItems,
  reminderIdForDay,
  allReminderIds,
  defaultRemindPrefs,
  effectivePharmaTime,
} from '../screens/PharmaScreen_parts/pharma-reminders';
import { jsDayToCapacitorWeekday } from '../../core/native-bridge';

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../core/app-platform');
  resetAppPlatformCache();
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {}
  await resetPlatform();
});

afterEach(async () => {
  cleanup();
  vi.unstubAllEnvs();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  await resetPlatform();
});

describe('Pharma hero (волна 7)', () => {
  it('hero-карточки рендерят SVG, не эмодзи', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<PharmaScreen />);
    const cards = container.querySelectorAll('.pharma-hero-card svg');
    expect(cards.length).toBe(4);
  });

  it('web-классика цела (4 карточки)', async () => {
    await resetPlatform();
    const { container } = render(<PharmaScreen />);
    expect(container.querySelectorAll('.pharma-hero-card').length).toBe(4);
  });
});

describe('pharma-reminders (чистая логика)', () => {
  it('дефолт: выкл, 09:00, Пн+Чт', () => {
    expect(defaultRemindPrefs()).toEqual({ enabled: false, time: '09:00', days: [0, 3] });
  });

  it('roundtrip префов + санитизация мусора', () => {
    saveRemindPrefs({ enabled: true, time: '25:99', days: [0, 3] });
    const p = loadRemindPrefs();
    expect(p.enabled).toBe(true);
    expect(p.days).toEqual([0, 3]);
    saveRemindPrefs({ enabled: true, time: '08:30', days: [1, 1, 9, -2, 5] });
    expect(loadRemindPrefs().days).toEqual([1, 5]);
  });

  it('id стабильны, все 7 покрыты', () => {
    expect(reminderIdForDay(0)).toBe(41000);
    expect(allReminderIds()).toHaveLength(7);
    expect(new Set(allReminderIds()).size).toBe(7);
  });

  it('Пн=0 → Capacitor 2, Вс=6 → Capacitor 1', () => {
    expect(jsDayToCapacitorWeekday(0)).toBe(2);
    expect(jsDayToCapacitorWeekday(6)).toBe(1);
    expect(jsDayToCapacitorWeekday(3)).toBe(5);
  });

  it('построение повторов: выкл/пусто → [], иначе по дням', () => {
    expect(buildReminderItems(defaultRemindPrefs(), 'T', 'B')).toEqual([]);
    const items = buildReminderItems({ enabled: true, time: '08:30', days: [0, 3] }, 'T', 'B');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: 41000, weekday: 2, hour: 8, minute: 30, title: 'T' });
    expect(items[1]).toMatchObject({ id: 41003, weekday: 5 });
  });

  it('тихие часы 22:00–08:00: 23:30 → следующий день 08:00, 07:00 → 08:00 того же дня', () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    // 23:30: Пн (jsDay 0 → Capacitor 2) → Вт 08:00 (weekday 3).
    const late = buildReminderItems({ enabled: true, time: '23:30', days: [0] }, 'T', 'B', quiet);
    expect(late).toHaveLength(1);
    expect(late[0]).toMatchObject({ id: 41000, weekday: 3, hour: 8, minute: 0, title: 'T', body: 'B' });
    // 07:00: Пн → Пн 08:00 (weekday 2, день не меняется).
    const early = buildReminderItems({ enabled: true, time: '07:00', days: [0] }, 'T', 'B', quiet);
    expect(early[0]).toMatchObject({ id: 41000, weekday: 2, hour: 8, minute: 0 });
    // Вс 23:30 → Пн 08:00 (weekday 1 → 2).
    const sunday = buildReminderItems({ enabled: true, time: '23:30', days: [6] }, 'T', 'B', quiet);
    expect(sunday[0]).toMatchObject({ id: 41006, weekday: 2, hour: 8, minute: 0 });
  });

  it('тихие часы: дубли дней схлопываются (первый id), выключено → сырые повторы', () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const dup = buildReminderItems({ enabled: true, time: '23:30', days: [0, 0] }, 'T', 'B', quiet);
    expect(dup).toHaveLength(1);
    expect(dup[0].id).toBe(41000);
    // 08:00 — ровно граница окна: без сдвига.
    const boundary = buildReminderItems({ enabled: true, time: '08:00', days: [0, 3] }, 'T', 'B', quiet);
    expect(boundary.map((x) => [x.id, x.weekday, x.hour, x.minute])).toEqual([
      [41000, 2, 8, 0],
      [41003, 5, 8, 0],
    ]);
    // Выключено/без аргумента → ровно как раньше (дубли дней не схлопываются).
    const off = buildReminderItems({ enabled: true, time: '23:30', days: [0, 0] }, 'T', 'B', {
      ...quiet,
      quietEnabled: false,
    });
    expect(off).toHaveLength(2);
    expect(off[0]).toMatchObject({ weekday: 2, hour: 23, minute: 30 });
    expect(buildReminderItems({ enabled: true, time: '23:30', days: [0] }, 'T', 'B')).toEqual([
      { id: 41000, weekday: 2, hour: 23, minute: 30, title: 'T', body: 'B' },
    ]);
  });

  it('effectivePharmaTime: фактическое время первого дня; выключено/без дней → сырое p.time', () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    expect(effectivePharmaTime({ enabled: true, time: '23:30', days: [0, 4] }, quiet)).toBe('08:00');
    expect(effectivePharmaTime({ enabled: true, time: '09:30', days: [0] }, quiet)).toBe('09:30');
    expect(effectivePharmaTime({ enabled: true, time: '23:30', days: [] }, quiet)).toBe('23:30');
    expect(effectivePharmaTime({ enabled: true, time: '23:30', days: [0] }, { ...quiet, quietEnabled: false })).toBe(
      '23:30',
    );
    expect(effectivePharmaTime({ enabled: true, time: '23:30', days: [0] })).toBe('23:30');
    expect(
      effectivePharmaTime(
        { enabled: true, time: '14:00', days: [0] },
        { quietEnabled: true, quietStart: '13:00', quietEnd: '15:00' },
      ),
    ).toBe('15:00');
  });
});

describe('PharmaCourseScreen напоминания (волна 7)', () => {
  beforeEach(() => {
    // Общий мастер уведомлений включён — иначе карточка курса честно не ставит пуши.
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: true } } }));
  });

  it('native → карточка с тогглом, днями и временем', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { RemindCard } = await import('../screens/PharmaCourseScreen');
    render(<RemindCard />);
    expect(screen.getByText('Напоминания о днях инъекций')).not.toBeNull();
    expect(screen.getByRole('switch', { name: 'Напоминания о днях инъекций' })).not.toBeNull();
    // Дни и время появляются после включения.
    expect(screen.queryByLabelText('Время напоминания')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Напоминания о днях инъекций' }));
    expect(screen.getByLabelText('Время напоминания')).not.toBeNull();
    for (const d of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']) {
      expect(screen.getByLabelText(`День ${d}`)).not.toBeNull();
    }
  });

  it('native → включение ставит статус (в jsdom пуши недоступны — честный текст)', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { RemindCard } = await import('../screens/PharmaCourseScreen');
    render(<RemindCard />);
    fireEvent.click(screen.getByRole('switch', { name: 'Напоминания о днях инъекций' }));
    expect(await screen.findByText(/Поставлено|недоступны|Не удалось/)).not.toBeNull();
  });

  it('мастер уведомлений выключен — карточка курса не включает напоминания', async () => {
    setCapacitorNative();
    await resetPlatform();
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: false } } }));
    const { RemindCard } = await import('../screens/PharmaCourseScreen');
    render(<RemindCard />);
    fireEvent.click(screen.getByRole('switch', { name: 'Напоминания о днях инъекций' }));
    expect(await screen.findByText(/выключены в настройках/i)).not.toBeNull();
    expect(screen.queryByLabelText('Время напоминания')).toBeNull();
    expect(loadRemindPrefs().enabled).toBe(false);
  });

  it('мост пушей вне native — тихий no-op (0), jsDay-маппинг', async () => {
    await resetPlatform();
    const { scheduleWeeklyReminders, cancelScheduledReminders } = await import('../../core/native-bridge');
    await expect(
      scheduleWeeklyReminders([{ id: 1, weekday: 2, hour: 9, minute: 0, title: 'T', body: 'B' }]),
    ).resolves.toBe(0);
    await expect(cancelScheduledReminders([1])).resolves.toBeUndefined();
  });
});

describe('волна 15: пустое расписание без эмодзи', () => {
  it('native-гейт: исходник ведёт пустое расписание на SVG-арт', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'PharmaCourseScreen.tsx'), 'utf-8');
    // Импорт кита + гейт рядом с пустым расписанием (защита от молчаливого отката).
    expect(src).toContain("from '../native/NativeEmpty'");
    const emptyIdx = src.indexOf('Нет препаратов');
    expect(emptyIdx).toBeGreaterThan(-1);
    const window = src.slice(Math.max(0, emptyIdx - 600), emptyIdx);
    expect(window).toContain('isNativeApp()');
    expect(window).toContain('NativeEmptyArt');
    expect(window).toContain('clipboard');
    // TG-классика с 📅 на месте (1-в-1, ветка else).
    expect(src.slice(emptyIdx - 600, emptyIdx + 400)).toContain('📅');
  });
});
