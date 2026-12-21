/**
 * bb-reminders-share-image.test.ts — D-10 (2026-12-21):
 * напоминания (тренировка/недельный чек-ин, APK-хук, tracked ids, resync) и
 * картинка-сводка плана (модель + canvas-отрисовка).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BB_REMINDER_ID_BASE,
  BB_REMINDER_IDS_KEY,
  BB_REMINDER_SOURCE_KEY,
  buildBBReminderPlan,
  cancelBBReminders,
  loadStoredBBReminderSource,
  loadTrackedBBReminderIds,
  makeBBReminderSource,
  resyncBBRemindersFromStored,
  syncBBReminders,
} from '../bb-reminders.engine';
import { buildBBShareImageModel, drawBBShareImage, renderBBShareImageToDataUrl } from '../bb-share-image.engine';
import { buildBBPlan } from '../bb-builder.engine';
import type { BBBuilderInput } from '../bb-builder.engine';

function makeInput(overrides: Partial<BBBuilderInput> = {}): BBBuilderInput {
  return {
    patternId: 'upper_lower_4',
    level: 'intermediate',
    goal: 'mass',
    weeks: 2,
    workMax: {
      chest: 100,
      back: 120,
      quads: 140,
      hamstrings: 100,
      glutes: 120,
      shoulders: 70,
      biceps: 50,
      triceps: 60,
      forearms: 35,
      calves: 80,
      abs: 40,
    },
    equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
    planStartWeek: '2026-12-21',
    ...overrides,
  };
}

const NOW = new Date(2026, 11, 21, 10, 0, 0); // Пн 21.12.2026 10:00 локально

describe('D-10: планирование напоминаний ББ-плана', () => {
  it('строит тренировки (18:00) и недельные чек-ины (09:00) из реальных недель плана', () => {
    const plan = buildBBPlan(makeInput());
    const reminders = buildBBReminderPlan(plan, { now: NOW, horizonDays: 21 });
    expect(reminders.length).toBeGreaterThan(0);
    const workouts = reminders.filter((r) => r.kind === 'workout');
    const checkins = reminders.filter((r) => r.kind === 'weekly_checkin');
    expect(workouts.length).toBeGreaterThanOrEqual(4);
    expect(checkins.length).toBe(2);
    expect(workouts.every((r) => r.atISO.endsWith('T18:00:00'))).toBe(true);
    expect(workouts[0].dateISO).toBe('2026-12-21');
    expect(workouts.some((r) => /Тренировка: Upper/.test(r.title))).toBe(true);
    expect(checkins[0].dateISO).toBe('2026-12-27');
    expect(checkins[0].atISO).toBe('2026-12-27T09:00:00');
    expect(checkins[0].title).toBe('Недельный чек-ин');
    expect(checkins[0].body).toContain('вес утром натощак');
    expect(reminders.every((r) => r.id >= BB_REMINDER_ID_BASE && r.id < BB_REMINDER_ID_BASE + 200)).toBe(true);
    expect(new Set(reminders.map((r) => r.id)).size).toBe(reminders.length);
    // Детерминированная сортировка и id.
    const sorted = [...reminders].sort((a, b) => a.atISO.localeCompare(b.atISO));
    expect(reminders.map((r) => r.atISO)).toEqual(sorted.map((r) => r.atISO));
    expect(buildBBReminderPlan(plan, { now: NOW, horizonDays: 21 })).toEqual(reminders);
  });

  it('прошедшие слоты пропускаются; разгрузка отмечается в заголовке; горизонт и лимит соблюдаются', () => {
    const plan = buildBBPlan(makeInput({ weeks: 1 }));
    const withDeload: any = {
      ...plan,
      weeks: plan.weeks.map((w, i) => (i === 0 ? { ...w, deload: true } : w)),
    };
    const afterStart = new Date(2026, 11, 22, 10, 0, 0); // вт 22.12 — понедельничная тренировка прошла
    const reminders = buildBBReminderPlan(withDeload, { now: afterStart, horizonDays: 7 });
    expect(reminders.some((r) => r.dateISO === '2026-12-21')).toBe(false);
    const firstWorkout = reminders.find((r) => r.kind === 'workout');
    expect(firstWorkout?.title).toMatch(/разгрузка/);
    expect(reminders.every((r) => new Date(r.atISO.replace(' ', 'T')).getTime() >= afterStart.getTime())).toBe(true);
    const capped = buildBBReminderPlan(plan, { now: NOW, maxItems: 2 });
    expect(capped).toHaveLength(2);
    expect(capped.map((r) => r.id)).toEqual([BB_REMINDER_ID_BASE, BB_REMINDER_ID_BASE + 1]);
  });

  it('план без даты старта якорится на локальную дату now; без недель — пусто', () => {
    const plan: any = buildBBPlan(makeInput());
    delete plan.planStartWeek;
    if (plan.inputSnapshot) delete plan.inputSnapshot.planStartWeek;
    const reminders = buildBBReminderPlan(plan, { now: NOW, horizonDays: 7 });
    expect(reminders.length).toBeGreaterThan(0);
    expect(reminders[0].dateISO).toBe('2026-12-21');
    expect(buildBBReminderPlan({ weeks: [] }, { now: NOW })).toEqual([]);
    expect(buildBBReminderPlan(null, { now: NOW })).toEqual([]);
  });

  it('источник напоминаний компактен и переживает JSON-раундтрип', () => {
    const plan = buildBBPlan(makeInput());
    const source = makeBBReminderSource(plan);
    expect(source.format).toBe('bb-reminder-source-v1');
    expect(source.planId).toBe(plan.id);
    expect(source.planStartWeek).toBe('2026-12-21');
    expect(source.weeks).toHaveLength(2);
    expect(source.weeks[0].sessions.length).toBe(4);
    expect(source.weeks[0].sessions[0].weekOffset).toBe(1);
    const roundtripped = JSON.parse(JSON.stringify(source));
    expect(buildBBReminderPlan(roundtripped, { now: NOW })).toEqual(buildBBReminderPlan(plan, { now: NOW }));
  });
});

describe('D-10: sync/cancel/resync и разрешения', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('syncBBReminders: планирует, сохраняет tracked ids/источник; повторный sync отменяет старые', async () => {
    const plan = buildBBPlan(makeInput());
    const scheduled: any[] = [];
    const cancelled: number[][] = [];
    const schedule = vi.fn(async (items: any[]) => {
      scheduled.push(...items);
      return { ok: true };
    });
    const cancel = vi.fn(async (ids: number[]) => {
      cancelled.push(ids);
    });
    const res = await syncBBReminders(plan, { now: NOW, horizonDays: 21 }, { schedule, cancel });
    expect(res.status).toBe('scheduled');
    expect(res.scheduled).toBe(res.reminders.length);
    expect(scheduled.length).toBe(res.scheduled);
    expect(scheduled.every((it) => it.at instanceof Date && typeof it.title === 'string')).toBe(true);
    expect(loadTrackedBBReminderIds()).toEqual(res.ids);
    expect(loadStoredBBReminderSource()?.planId).toBe(plan.id);

    const second = await syncBBReminders(plan, { now: NOW, horizonDays: 21 }, { schedule, cancel });
    expect(second.status).toBe('scheduled');
    expect(cancelled[0]).toEqual(res.ids);

    const off = await cancelBBReminders({ cancel });
    expect(off.cancelled).toBe(second.scheduled);
    expect(loadTrackedBBReminderIds()).toEqual([]);
    expect(loadStoredBBReminderSource()).toBeNull();
  });

  it('resyncBBRemindersFromStored пересобирает из сохранённого источника; без источника — null', async () => {
    expect(await resyncBBRemindersFromStored()).toBeNull();
    const plan = buildBBPlan(makeInput());
    const schedule = vi.fn(async () => ({ ok: true }));
    const cancel = vi.fn(async () => {});
    await syncBBReminders(plan, { now: NOW }, { schedule, cancel });
    schedule.mockClear();
    const res = await resyncBBRemindersFromStored({ now: NOW }, { schedule, cancel });
    expect(res?.status).toBe('scheduled');
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('permission denied/unsupported и веб-превью не планируют будильники', async () => {
    const plan = buildBBPlan(makeInput());
    const schedule = vi.fn(async () => ({ ok: true }));
    const denied = await syncBBReminders(
      plan,
      { now: NOW },
      { schedule, getCapability: async () => ({ permission: 'denied' as const }) },
    );
    expect(denied.status).toBe('denied');
    expect(schedule).not.toHaveBeenCalled();
    expect(localStorage.getItem(BB_REMINDER_IDS_KEY)).toBeNull();

    const unsupported = await syncBBReminders(
      plan,
      { now: NOW },
      { schedule, getCapability: async () => ({ permission: 'unsupported' as const }) },
    );
    expect(unsupported.status).toBe('unsupported');
    expect(schedule).not.toHaveBeenCalled();

    const preview = await syncBBReminders(plan, { now: NOW }, { isNative: () => false });
    expect(preview.status).toBe('preview');
    expect(preview.scheduled).toBe(0);
    expect(preview.reminders.length).toBeGreaterThan(0);
    expect(preview.note).toMatch(/APK|веб/);
    expect(localStorage.getItem(BB_REMINDER_IDS_KEY)).toBeNull();
  });

  it('ошибка schedule или cancel не сохраняет tracked-ключ (честный статус error)', async () => {
    const plan = buildBBPlan(makeInput());
    const failed = await syncBBReminders(plan, { now: NOW }, { schedule: async () => ({ ok: false, error: 'boom' }) });
    expect(failed.status).toBe('error');
    expect(failed.note).toContain('boom');
    expect(localStorage.getItem(BB_REMINDER_IDS_KEY)).toBeNull();
    expect(localStorage.getItem(BB_REMINDER_SOURCE_KEY)).toBeNull();
  });
});

describe('D-10: картинка-сводка плана', () => {
  it('модель содержит реальные поля плана, ID/провенанс, статистику и недели', () => {
    const plan = buildBBPlan(makeInput({ weeks: 7 }));
    const model = buildBBShareImageModel(plan);
    expect(model.width).toBe(1080);
    expect(model.height).toBe(1350);
    expect(model.brand).toContain('ББ-АВТО');
    expect(model.title).toBe(plan.pattern.name);
    expect(model.subtitle).toContain('Средний');
    expect(model.subtitle).toContain('Масса');
    expect(model.subtitle).toContain('2026-12-21');
    expect(model.planIdLine).toContain(plan.id as string);
    expect(model.stats.map((s) => s.label)).toEqual(['недель', 'тренировок/нед', 'упражнений/нед']);
    expect(model.stats[0].value).toBe('7');
    expect(model.weeks).toHaveLength(6);
    expect(model.weeks[0].title).toContain('Неделя 1');
    expect(model.weeks[0].detail).toContain('Upper');
    expect(model.moreWeeks).toContain('+ ещё 1');
    expect(model.footer).toContain('не медицинское назначение');

    const legacy: any = { weeks: [{ week: 1, sessions: [] }] };
    const legacyModel = buildBBShareImageModel(legacy);
    expect(legacyModel.planIdLine).toMatch(/legacy|не записан/);
    expect(legacyModel.weeks[0].detail).toMatch(/нет данных/);
  });

  it('drawBBShareImage рисует фон, шапку, плитки, недели и футер (без внешних ассетов)', () => {
    const plan = buildBBPlan(makeInput());
    const model = buildBBShareImageModel(plan);
    const texts: string[] = [];
    const ctx: any = {
      fillStyle: '',
      strokeStyle: '',
      font: '',
      textBaseline: '',
      textAlign: '',
      lineWidth: 1,
      fillRect: vi.fn(),
      fillText: vi.fn((t: string) => {
        texts.push(String(t));
      }),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      measureText: vi.fn((t: string) => ({ width: String(t).length * 11 })),
    };
    drawBBShareImage(ctx, model);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(texts).toContain(model.brand);
    expect(texts.join(' ')).toContain(model.title);
    expect(texts.join(' ')).toContain(model.footer);
    expect(texts.join(' ')).toContain('НЕДЕЛИ ПЛАНА');
  });

  it('renderBBShareImageToDataUrl возвращает null без 2D canvas (jsdom) и не бросает', () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as any);
    try {
      expect(renderBBShareImageToDataUrl(buildBBPlan(makeInput()))).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
