/**
 * medley-preview-wiring-2026-12.test.tsx — медли-слайдеры до сборки доходят до
 * inputSnapshot плана (Strongman), а правка medley после сборки синхронизирует
 * подпись переноски (`sets×distanceMм`) с новыми workSets.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { applyMedleyPreviewLabel, recomputeMedleyComment, StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function goToSplit() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

function carryEx() {
  return {
    id: 'yoke_walk',
    sets: 3,
    reps: '3×20м',
    workSets: [
      { reps: 1, rir: 2, weight: 100, distanceM: 20, timeCapS: 60 },
      { reps: 1, rir: 2, weight: 100, distanceM: 20, timeCapS: 60 },
      { reps: 1, rir: 2, weight: 100, distanceM: 20, timeCapS: 60 },
    ],
  } as any;
}

describe('applyMedleyPreviewLabel', () => {
  it('carry: дистанция/cap в workSets, подпись как у билдера, sets не меняется', () => {
    const ex = carryEx();
    applyMedleyPreviewLabel(ex, 25, 90);
    expect(ex.reps).toBe('3×25м');
    expect(ex.sets).toBe(3);
    expect(ex.workSets).toHaveLength(3);
    for (const ws of ex.workSets) {
      expect(ws.distanceM).toBe(25);
      expect(ws.timeCapS).toBe(90);
    }
  });

  it('carry: только cap — подпись берёт текущую дистанцию сета', () => {
    const ex = carryEx();
    applyMedleyPreviewLabel(ex, undefined, 120);
    expect(ex.reps).toBe('3×20м');
    for (const ws of ex.workSets) expect(ws.timeCapS).toBe(120);
  });

  it('загрузка (камень): cap обновляется, диапазон повторов и комментарий не переписываются', () => {
    const stone = {
      id: 'atlas_stone_load',
      sets: 3,
      reps: '3-5',
      comment: 'Medley финишер',
      workSets: [
        { reps: 3, rir: 2, weight: 100, distanceM: 0, timeCapS: 60 },
        { reps: 3, rir: 2, weight: 100, distanceM: 0, timeCapS: 60 },
      ],
    } as any;
    applyMedleyPreviewLabel(stone, 0, 75);
    expect(stone.reps).toBe('3-5');
    expect(stone.sets).toBe(3);
    for (const ws of stone.workSets) {
      expect(ws.distanceM).toBe(0);
      expect(ws.timeCapS).toBe(75);
    }
    // Маркер финишера сохраняется; cap не дописывается regex-догадкой в комментарий.
    expect(stone.comment).toBe('Medley финишер');
  });

  it('recomputeMedleyComment: сумма дистанций, max cap группы, один Medley: на первом carry', () => {
    const yoke: any = {
      id: 'yoke_walk',
      name: 'Йок',
      sets: 3,
      reps: '3×20м',
      comment: 'Opener 90% 1×1',
      workSets: [
        { distanceM: 20, timeCapS: 60 },
        { distanceM: 20, timeCapS: 60 },
      ],
    };
    const farmers: any = {
      id: 'farmers_walk_heavy',
      name: 'Фермер',
      sets: 3,
      reps: '3×40м',
      comment: 'Medley: старый мусор',
      workSets: [{ distanceM: 40, timeCapS: 60 }],
    };
    const stone: any = {
      id: 'atlas_stone_load',
      name: 'Камень',
      sets: 3,
      reps: '3-5',
      comment: 'Medley финишер',
      workSets: [{ distanceM: 0, timeCapS: 75 }],
    };
    // Правка только cap у йока: суммарная дистанция остаётся 60м, cap = max группы (90).
    applyMedleyPreviewLabel(yoke, undefined, 90);
    recomputeMedleyComment([yoke, farmers, stone]);
    expect(yoke.comment).toContain('Opener 90% 1×1');
    expect(yoke.comment).toContain('Medley: Йок → Фермер 60м (90с переход, cap 90с)');
    expect(farmers.comment || '').not.toMatch(/Medley\s*:/);
    expect(stone.comment).toBe('Medley финишер');
    const noteCount = [yoke, farmers, stone].filter((e) => /Medley\s*:/.test(e.comment || '')).length;
    expect(noteCount).toBe(1);

    // Повторный пересчёт не копит старые сегменты.
    recomputeMedleyComment([yoke, farmers, stone]);
    expect((yoke.comment || '').match(/Medley\s*:/g) || []).toHaveLength(1);
  });

  it('recomputeMedleyComment: префикс Contest Medley сохраняется', () => {
    const yoke: any = {
      id: 'yoke_walk',
      name: 'Йок',
      sets: 3,
      reps: '3×30м',
      comment: 'Contest Medley: Йок → Фермер 70м (90с переход, cap 90с)',
      workSets: [{ distanceM: 30, timeCapS: 90 }],
    };
    const farmers: any = {
      id: 'farmers_walk_heavy',
      name: 'Фермер',
      sets: 3,
      reps: '3×40м',
      workSets: [{ distanceM: 40, timeCapS: 75 }],
    };
    applyMedleyPreviewLabel(yoke, undefined, 120);
    recomputeMedleyComment([yoke, farmers]);
    expect(yoke.comment).toContain('Contest Medley: Йок → Фермер 70м (90с переход, cap 120с)');
    expect(farmers.comment || '').not.toMatch(/Medley\s*:/);
    expect([yoke, farmers].filter((e) => /Medley\s*:/.test(e.comment || ''))).toHaveLength(1);
  });
});

describe('Medley превью → input плана', () => {
  it('strongman: слайдер дистанции до сборки и trainingYears профиля попадают в inputSnapshot', async () => {
    // Стаж из UnifiedSettings (loadTrainingProfile читает settings.training.experience).
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { experience: 7 } } }));
    localStorage.setItem('he_strength_sport_mode', 'strongman');

    const { container } = render(<StrengthSportConstructor />);
    goToSplit();

    const medley = container.querySelector("[data-ss='medley']") as HTMLElement | null;
    expect(medley).not.toBeNull();
    const ranges = medley!.querySelectorAll('input[type="range"]');
    expect(ranges.length).toBe(6);
    // Превью до сборки: первый слайдер — дистанция йока (10-50м, шаг 5): ставим 25.
    fireEvent.change(medleySlider(container, 'Дистанция: Йок'), { target: { value: '25' } });
    expect(medley!.textContent).toContain('25м');

    fireEvent.click(screen.getByText(/Собрать план/));
    await screen.findByText('Сводка плана', {}, { timeout: 8000 });

    const saved = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
    expect(saved.mode).toBe('strongman');
    // Дефолтный medleyPreview больше не уходит в input; в снапшот попадает только
    // реально тронутое поле (distanceM йока) — cap/остальные строки не перетираются.
    expect(saved.inputSnapshot?.medleyPreview).toBeUndefined();
    expect(saved.inputSnapshot?.medleyEvents).toEqual([{ id: 'yoke_walk', distanceM: 25 }]);
    expect(saved.inputSnapshot?.trainingYears).toBe(7);
  }, 15000);

  it('контест-пресет без правок слайдеров сохраняет дистанции/cap контеста (medleyEvents пуст)', async () => {
    localStorage.setItem('he_strength_sport_mode', 'strongman');
    const { container } = render(<StrengthSportConstructor />);
    goToSplit();

    // Открываем карточку контеста и выбираем пресет USS <105 (yoke 20/60, farmers 40/75).
    const contestHead = screen.getByRole('button', { name: /Контест — пакет ивентов/ });
    if (contestHead.getAttribute('aria-expanded') === 'false') fireEvent.click(contestHead);
    fireEvent.click(screen.getByRole('button', { name: /USS <105/ }));
    // Контест: yoke 30м / cap 90с, farmers 40м / cap 75с.
    fireEvent.change(screen.getByLabelText('Йок: дистанция, м'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Йок: лимит, с'), { target: { value: '90' } });

    fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLButtonElement);
    await screen.findByText('Сводка плана', {}, { timeout: 8000 });

    const saved = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
    expect(saved.inputSnapshot?.medleyPreview).toBeUndefined();
    expect(saved.inputSnapshot?.medleyEvents || []).toEqual([]);
    const eventEx = saved.weeksData
      .flatMap((w: any) => w.sessions)
      .filter((s: any) => s.sessionTag === 'event_day')
      .flatMap((s: any) => s.exercises);
    const yoke = eventEx.find((e: any) => e.id === 'yoke_walk');
    const farmers = eventEx.find((e: any) => e.id === 'farmers_walk_heavy');
    expect(yoke).toBeTruthy();
    expect(farmers).toBeTruthy();
    expect(yoke.workSets[0].distanceM).toBe(30);
    expect(yoke.workSets[0].timeCapS).toBe(90);
    expect(farmers.workSets[0].distanceM).toBe(40);
    expect(farmers.workSets[0].timeCapS).toBe(75);
  }, 20000);

  it('после сборки без правок и reload повторная сборка не создаёт medleyEvents/medleyPreview', async () => {
    localStorage.setItem('he_strength_sport_mode', 'strongman');
    const first = render(<StrengthSportConstructor />);
    goToSplit();
    fireEvent.click(first.container.querySelector('[data-ss="build"]') as HTMLButtonElement);
    await screen.findByText('Сводка плана', {}, { timeout: 8000 });
    const saved1 = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
    expect(saved1.inputSnapshot?.medleyPreview).toBeUndefined();
    expect(saved1.inputSnapshot?.medleyEvents || []).toEqual([]);
    first.unmount();

    // Reload: план гидратирует мастер; повторная сборка без правок слайдеров
    // не должна превращать дефолты в touched.
    const second = render(<StrengthSportConstructor />);
    const splitBtn = second.container.querySelector('[data-ss="steps"] button[data-step="split"]') as HTMLButtonElement;
    await waitFor(() => expect(splitBtn).toBeTruthy());
    fireEvent.click(splitBtn);
    await waitFor(() => expect(second.container.querySelector('[data-ss="build"]')).toBeTruthy());
    const beforeId = saved1.id;
    fireEvent.click(second.container.querySelector('[data-ss="build"]') as HTMLButtonElement);
    await waitFor(
      () => {
        const rebuilt = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
        expect(rebuilt.id).not.toBe(beforeId);
        expect(rebuilt.inputSnapshot?.medleyPreview).toBeUndefined();
        expect(rebuilt.inputSnapshot?.medleyEvents || []).toEqual([]);
      },
      { timeout: 8000 },
    );
  }, 25000);
});

function strongmanPlanWithEvents(): any {
  return buildStrengthSportPlan({
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 90,
    sex: 'male',
    workMax: {
      backSquat: 180,
      deadlift: 200,
      overheadPress: 80,
      yokeWalk: 220,
      farmersWalk: 150,
      atlasStone: 110,
    },
  } as any);
}

/** План стронга с контестными параметрами переноски (кап задан явно, без contest-цепочки implements). */
function strongmanPlanWithCaps(opts: { yokeCap?: number; farmersCap?: number } = {}): any {
  const yokeCap = opts.yokeCap ?? 60;
  const farmersCap = opts.farmersCap ?? 60;
  return buildStrengthSportPlan({
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 90,
    sex: 'male',
    workMax: {
      backSquat: 180,
      deadlift: 200,
      overheadPress: 80,
      yokeWalk: 220,
      farmersWalk: 150,
      atlasStone: 110,
    },
    contest: {
      name: 'caps',
      events: [
        { id: 'yoke_walk', format: 'medley_distance', distanceM: 20, timeCapS: yokeCap },
        { id: 'farmers_walk_heavy', format: 'medley_distance', distanceM: 40, timeCapS: farmersCap },
      ],
    },
  } as any);
}

function openStrongmanPlan(plan: any): HTMLElement {
  localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(plan));
  localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'strongman' }));
  const { container } = render(<StrengthSportConstructor />);
  return container;
}

function medleySlider(container: HTMLElement, aria: string): HTMLInputElement {
  const el = container.querySelector(`[data-ss="medley"] input[aria-label="${aria}"]`) as HTMLInputElement | null;
  expect(el, `slider ${aria}`).toBeTruthy();
  return el!;
}

/** Упражнения event_day первой недели (комментарий медли пересчитывается в каждой неделе своя). */
function eventDayExercisesOf(saved: any): any[] {
  return ((saved.weeksData || [])[0]?.sessions || [])
    .filter((s: any) => s.sessionTag === 'event_day')
    .flatMap((s: any) => s.exercises || []);
}

describe('Medley per-row после сборки (handleMedleyChange)', () => {
  it('правка слайдера в PlanView сохраняет план и обновляет snapshot/комментарий/превью хука', async () => {
    const plan = strongmanPlanWithCaps();
    const oldPlanId = plan.id;
    const container = openStrongmanPlan(plan);
    const medley = await waitFor(() => {
      const el = container.querySelector('[data-ss="medley"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    // В event_day первым идёт фермер (порядок пула), поэтому правим его по aria-label.
    fireEvent.change(medleySlider(container, 'Дистанция: Фермер тяжёлый'), { target: { value: '30' } });
    await waitFor(() => {
      const savedList = JSON.parse(localStorage.getItem('he_strength_sport_plans_v1') || '[]');
      const evs = savedList[0]?.inputSnapshot?.medleyEvents || [];
      expect(evs).toEqual([{ id: 'farmers_walk_heavy', distanceM: 30 }]);
    });
    fireEvent.change(medleySlider(container, 'Cap: Фермер тяжёлый'), { target: { value: '90' } });
    await waitFor(() => {
      const savedList = JSON.parse(localStorage.getItem('he_strength_sport_plans_v1') || '[]');
      expect(savedList.length).toBeGreaterThan(0);
      const saved = savedList[0];
      const eventExercises = eventDayExercisesOf(saved);
      const farmers = eventExercises.find((e: any) => e.id === 'farmers_walk_heavy');
      const yoke = eventExercises.find((e: any) => e.id === 'yoke_walk');
      expect(farmers).toBeTruthy();
      expect(yoke).toBeTruthy();
      expect(farmers.workSets[0].distanceM).toBe(30);
      expect(farmers.workSets[0].timeCapS).toBe(90);
      expect(yoke.workSets[0].distanceM).toBe(20);
      expect(yoke.workSets[0].timeCapS).toBe(60);
      // Комментарий пересчитан по группе: сумма 30 + 20 = 50м, cap = max(90, 60) = 90с;
      // заметка только на первом упражнении группы (фермер).
      expect(String(farmers.comment || '')).toContain('Medley:');
      expect(String(farmers.comment || '')).toContain('50м');
      expect(String(farmers.comment || '')).toContain('(90с переход, cap 90с)');
      expect(String(yoke.comment || '')).not.toMatch(/Medley\s*:/);
      expect(eventExercises.filter((e: any) => /Medley\s*:/.test(String(e.comment || '')))).toHaveLength(1);
      // Волна 13 (fix): правка после сборки попадает в inputSnapshot плана; только
      // тронутые поля фермера, без дефолтного medleyPreview и чужих строк.
      expect(saved.inputSnapshot?.medleyPreview).toBeUndefined();
      expect(saved.inputSnapshot?.medleyEvents).toEqual([{ id: 'farmers_walk_heavy', distanceM: 30, timeCapS: 90 }]);
      expect(loadStrengthSportPlan()?.weeksData[0].sessions.some((s) => s.sessionTag === 'event_day')).toBe(true);
    });

    // Повторная сборка использует обновлённое состояние хука medleyPreview/medleyTouched.
    const splitBtn = container.querySelector('[data-ss="steps"] button[data-step="split"]') as HTMLButtonElement;
    expect(splitBtn).toBeTruthy();
    fireEvent.click(splitBtn);
    await waitFor(() => expect(container.querySelector('[data-ss="build"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLButtonElement);
    await waitFor(
      () => {
        const rebuilt = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
        expect(rebuilt.id).not.toBe(oldPlanId);
        expect(rebuilt.inputSnapshot?.medleyPreview).toBeUndefined();
        expect(rebuilt.inputSnapshot?.medleyEvents).toEqual([
          { id: 'farmers_walk_heavy', distanceM: 30, timeCapS: 90 },
        ]);
      },
      { timeout: 8000 },
    );
  }, 20000);

  it('правка только cap йока: суммарная дистанция 60м, cap = max группы, второй Medley: не появляется', async () => {
    const plan = strongmanPlanWithCaps();
    const container = openStrongmanPlan(plan);
    await waitFor(() => {
      const el = container.querySelector('[data-ss="medley"]') as HTMLElement | null;
      expect(el).toBeTruthy();
    });
    // Меняем cap у йока (20м/60с, фермер 40м/60с) — дистанция/кап фермера не тронуты.
    fireEvent.change(medleySlider(container, 'Cap: Прогулка с коромыслом (yoke)'), { target: { value: '90' } });
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
      const eventEx = eventDayExercisesOf(saved);
      const yoke = eventEx.find((e: any) => e.id === 'yoke_walk');
      const farmers = eventEx.find((e: any) => e.id === 'farmers_walk_heavy');
      expect(yoke).toBeTruthy();
      expect(farmers).toBeTruthy();
      expect(yoke.workSets[0].distanceM).toBe(20);
      expect(yoke.workSets[0].timeCapS).toBe(90);
      expect(farmers.workSets[0].distanceM).toBe(40);
      expect(farmers.workSets[0].timeCapS).toBe(60);
      const withNote = eventEx.filter((e: any) => /Medley\s*:/.test(String(e.comment || '')));
      expect(withNote).toHaveLength(1);
      // Заметка на первом упражнении группы (фермер идёт первым в event_day).
      expect(withNote[0].id).toBe('farmers_walk_heavy');
      expect(String(withNote[0].comment || '')).toContain('Medley:');
      expect(String(withNote[0].comment || '')).toContain('60м');
      expect(String(withNote[0].comment || '')).toContain('(90с переход, cap 90с)');
      expect(String(yoke.comment || '')).not.toMatch(/Medley\s*:/);
      expect(saved.inputSnapshot?.medleyPreview).toBeUndefined();
      expect(saved.inputSnapshot?.medleyEvents).toEqual([{ id: 'yoke_walk', timeCapS: 90 }]);
    });
  }, 20000);

  it('правка дистанции фермера пересчитывает общий комментарий и не создаёт второй Medley:', async () => {
    const plan = strongmanPlanWithCaps();
    const container = openStrongmanPlan(plan);
    await waitFor(() => {
      const el = container.querySelector('[data-ss="medley"]') as HTMLElement | null;
      expect(el).toBeTruthy();
    });
    fireEvent.change(medleySlider(container, 'Дистанция: Фермер тяжёлый'), { target: { value: '50' } });
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
      const eventEx = eventDayExercisesOf(saved);
      const yoke = eventEx.find((e: any) => e.id === 'yoke_walk');
      const farmers = eventEx.find((e: any) => e.id === 'farmers_walk_heavy');
      expect(farmers.workSets[0].distanceM).toBe(50);
      expect(farmers.workSets[0].timeCapS).toBe(60);
      expect(yoke.workSets[0].distanceM).toBe(20);
      const withNote = eventEx.filter((e: any) => /Medley\s*:/.test(String(e.comment || '')));
      expect(withNote).toHaveLength(1);
      expect(withNote[0].id).toBe('farmers_walk_heavy');
      expect(String(withNote[0].comment || '')).toContain('70м');
      expect(String(yoke.comment || '')).not.toMatch(/Medley\s*:/);
      expect(saved.inputSnapshot?.medleyEvents).toEqual([{ id: 'farmers_walk_heavy', distanceM: 50 }]);
    });
  }, 20000);

  it('контест-префикс Contest Medley сохраняется после правки cap', async () => {
    const plan: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      bodyweight: 90,
      sex: 'male',
      workMax: {
        backSquat: 180,
        deadlift: 200,
        overheadPress: 80,
        yokeWalk: 220,
        farmersWalk: 150,
        atlasStone: 110,
      },
      contest: {
        name: 'test medley',
        events: [
          { id: 'yoke_walk', format: 'medley_distance', distanceM: 30, timeCapS: 90 },
          { id: 'farmers_walk_heavy', format: 'medley_distance', distanceM: 40, timeCapS: 75 },
          {
            id: 'medley_1',
            format: 'medley_distance',
            implements: ['yoke_walk', 'farmers_walk_heavy'],
            timeCapS: 120,
          },
        ],
      },
    } as any);
    const container = openStrongmanPlan(plan);
    await waitFor(() => {
      const el = container.querySelector('[data-ss="medley"]') as HTMLElement | null;
      expect(el).toBeTruthy();
    });
    fireEvent.change(medleySlider(container, 'Cap: Прогулка с коромыслом (yoke)'), { target: { value: '120' } });
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
      const eventEx = eventDayExercisesOf(saved);
      const yoke = eventEx.find((e: any) => e.id === 'yoke_walk');
      const farmers = eventEx.find((e: any) => e.id === 'farmers_walk_heavy');
      const note = String(yoke?.comment || '');
      expect(note).toContain('Contest Medley:');
      expect(note).toContain('70м');
      expect(note).toContain('(90с переход, cap 120с)');
      expect(note).not.toMatch(/(?:^|· )Medley:/);
      expect(String(farmers?.comment || '')).not.toMatch(/Medley\s*:/);
      expect(eventEx.filter((e: any) => /(?:Contest\s+)?Medley\s*:/.test(String(e.comment || '')))).toHaveLength(1);
      expect(saved.inputSnapshot?.medleyEvents).toEqual([{ id: 'yoke_walk', timeCapS: 120 }]);
    });
  }, 20000);

  it('отказ хранилища (квота) → сообщение «Правка не сохранена (квота)», план не меняется', async () => {
    const plan = strongmanPlanWithEvents();
    const container = openStrongmanPlan(plan);
    const medley = await waitFor(() => {
      const el = container.querySelector('[data-ss="medley"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    const before = localStorage.getItem('he_strength_sport_plan_v1') || '';
    const origSet = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'he_strength_sport_plan_v1' || k === 'he_strength_sport_plans_v1') {
        const e: any = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      }
      origSet(k, v);
    });
    const ranges = medley.querySelectorAll('input[type="range"]');
    fireEvent.change(ranges[0], { target: { value: '35' } });
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Правка не сохранена (квота)'),
    );
    expect(localStorage.getItem('he_strength_sport_plan_v1')).toBe(before);
  });
});
