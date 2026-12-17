/**
 * profile-user-data-correctness.test.tsx — корректность данных вкладки «Пользователь»
 * и исправления гонок auto-save/undo в useSectionState:
 * - flush pending при unmount/pagehide/visibilitychange;
 * - запись только изменившихся ключей секции (несколько секций делят training);
 * - snapshot для undo + троттлинг одновременных сохранений;
 * - генетика в нотации risk-engine-v7-matrix, cookingSkill под планировщик;
 * - синхронизация primaryGoal/peakWeek/cycleWeeks;
 * - очистка числовых полей не пишет 0.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, renderHook, fireEvent, screen, act, cleanup, within } from '@testing-library/react';
import { ProfileUserTab } from '../ProfileUserTab';
import { UserGoalsSection } from '../sections/UserGoalsSection';
import { SNP_GENOTYPE_OPTIONS } from '../sections/UserHealthSection';
import { COOKING_SKILLS, normalizeCookingSkill } from '../sections/UserDietSection';
import { useSectionState, _resetSectionStateSnapshotThrottleForTests } from '../hooks/useSectionState';
import {
  getProfile,
  getSnapshotsCount,
  undoLastSnapshot,
  _resetProfileModuleStateForTests,
} from '../../../../core/profile-manager';
import { getGeneticMultiplier } from '../../../../engines/risk-engine-v7-matrix';

const baseProfile = (): Record<string, any> => ({
  name: 'Тест',
  id: 't1',
  role: 'user',
  settings: {
    personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 },
    training: {
      primaryGoal: 'bulk',
      daysPerWeek: 4,
      minutesPerSession: 70,
      weakPoints: ['chest_upper'],
      equipment: ['barbell'],
      workMax: { chest: 100, back: 120 },
    },
    pharma: { trainingCycleWeeks: 12 },
    health: {},
    nutrition: {},
    lifestyle: {},
    system: {},
    goals: { targetWeight: 90 },
    labs: { summary: [] },
    symptoms: { recent: [] },
  },
});

const readSaved = () => JSON.parse(localStorage.getItem('he_profile_v2') || '{}');

const flushDebounce = async () => {
  await act(async () => {
    vi.advanceTimersByTime(1200);
  });
};

const openAccordion = (re: RegExp) => {
  fireEvent.click(screen.getAllByRole('button', { name: re })[0]);
};

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  _resetSectionStateSnapshotThrottleForTests();
  localStorage.setItem('he_profile_v2', JSON.stringify(baseProfile()));
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('useSectionState — flush pending и частичная запись', () => {
  it('сохраняет введённое при размонтировании до истечения debounce + создаёт snapshot', () => {
    const { result, unmount } = renderHook(() => useSectionState('personal'));
    act(() => {
      result.current[1]({ age: 42 });
    });
    unmount();

    const saved = readSaved();
    expect(saved.settings.personal.age).toBe(42);
    expect(saved.settings.personal.sex).toBe('male');
    expect(getSnapshotsCount()).toBe(1);

    act(() => {
      expect(undoLastSnapshot()).toBe(true);
    });
    expect(getProfile().settings.personal.age).toBe(30);
  });

  it('повторный undo откатывает предыдущий шаг: снимок расходуется', () => {
    const h1 = renderHook(() => useSectionState('personal'));
    act(() => {
      h1.result.current[1]({ age: 41 });
    });
    h1.unmount(); // первый снимок (age=30) + сохранение age=41
    act(() => {
      vi.advanceTimersByTime(300); // отпускаем троттлинг снимков
    });
    const h2 = renderHook(() => useSectionState('personal'));
    act(() => {
      h2.result.current[1]({ age: 42 });
    });
    h2.unmount(); // второй снимок (age=41) + сохранение age=42

    expect(readSaved().settings.personal.age).toBe(42);
    expect(getSnapshotsCount()).toBe(2);

    act(() => {
      expect(undoLastSnapshot()).toBe(true);
    });
    expect(getProfile().settings.personal.age).toBe(41);
    expect(getSnapshotsCount()).toBe(1);

    act(() => {
      expect(undoLastSnapshot()).toBe(true);
    });
    expect(getProfile().settings.personal.age).toBe(30);
    expect(getSnapshotsCount()).toBe(0);
  });

  it('сбрасывает pending на pagehide и visibilitychange(hidden)', () => {
    const { result } = renderHook(() => useSectionState('personal'));

    act(() => {
      result.current[1]({ age: 43 });
    });
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(readSaved().settings.personal.age).toBe(43);

    act(() => {
      result.current[1]({ height: 181 });
    });
    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } finally {
      if (desc) Object.defineProperty(document, 'visibilityState', desc);
      else delete (document as any).visibilityState;
    }
    const saved = readSaved();
    expect(saved.settings.personal.height).toBe(181);
    expect(saved.settings.personal.age).toBe(43);
  });

  it('две секции training пишут только свои ключи и не затирают друг друга', async () => {
    const h1 = renderHook(() => useSectionState('training'));
    const h2 = renderHook(() => useSectionState('training'));
    act(() => {
      h1.result.current[1]({ level: 'advanced' });
    });
    act(() => {
      h2.result.current[1]({
        workMaxByExercise: { bench_bar: 110 },
        workMax: { chest: 110, back: 120 },
      });
    });
    await flushDebounce();

    const t = readSaved().settings.training;
    expect(t.level).toBe('advanced');
    expect(t.workMaxByExercise).toEqual({ bench_bar: 110 });
    expect(t.primaryGoal).toBe('bulk');
    expect(t.weakPoints).toEqual(['chest_upper']);
    expect(t.daysPerWeek).toBe(4);
  });

  it('очистка числового поля (undefined) удаляет ключ и не затирает остальную секцию', async () => {
    const { result } = renderHook(() => useSectionState('personal'));
    act(() => {
      result.current[1]({ age: undefined as any });
    });
    await flushDebounce();

    const p = readSaved().settings.personal;
    expect(p.age).toBeUndefined();
    expect('age' in p).toBe(false);
    expect(p.sex).toBe('male');
    expect(p.height).toBe(180);
  });

  it('одновременное сохранение goals+training даёт один snapshot, undo откатывает оба', async () => {
    const g = renderHook(() => useSectionState('goals'));
    const t = renderHook(() => useSectionState('training'));
    act(() => {
      g.result.current[1]({ primaryGoal: 'cut' });
      t.result.current[1]({ primaryGoal: 'cut' });
    });
    await flushDebounce();

    expect(readSaved().settings.goals.primaryGoal).toBe('cut');
    expect(readSaved().settings.training.primaryGoal).toBe('cut');
    expect(getSnapshotsCount()).toBe(1);

    act(() => {
      undoLastSnapshot();
    });
    const restored = getProfile().settings;
    expect(restored.goals.primaryGoal).toBeUndefined();
    expect(restored.training.primaryGoal).toBe('bulk');
  });
});

describe('генетика — значения совпадают с risk-engine-v7-matrix', () => {
  it('опции каждого гена = ожидаемые генотипы V7 и дают те же множители', () => {
    const v7: Record<string, { sys: string; mech: number; mult: Record<string, number> }> = {
      COMT: { sys: 'neuro', mech: 1, mult: { 'Met/Met': 2.0, 'Val/Met': 1.5, 'Val/Val': 1.0 } },
      MTHFR: { sys: 'cardio', mech: 4, mult: { TT: 1.7, CT: 1.3, CC: 1.0 } },
      ESR1: { sys: 'endocrine', mech: 2, mult: { 'PvuII+': 1.4, 'PvuII-': 1.0 } },
      AGTR1: { sys: 'cardio', mech: 2, mult: { CC: 1.4, AC: 1.2, AA: 1.0 } },
      NOS3: { sys: 'cardio', mech: 5, mult: { TT: 1.3, GT: 1.15, GG: 1.0 } },
      SRD5A2: { sys: 'reproductive', mech: 5, mult: { LL: 1.8, LV: 1.4, VV: 1.0 } },
      CYP3A4: { sys: 'hepatic', mech: 6, mult: { '*22': 1.35, '*1/*22': 1.15, '*1/*1': 1.0 } },
    };

    for (const [gene, cfg] of Object.entries(v7)) {
      const options = SNP_GENOTYPE_OPTIONS[gene] || [];
      expect(options.map((o) => o.id)).toEqual(Object.keys(cfg.mult));
      for (const [id, expected] of Object.entries(cfg.mult)) {
        expect(getGeneticMultiplier({ [gene]: id } as any, cfg.sys, cfg.mech)).toBeCloseTo(expected, 5);
      }
    }
  });

  it('выбор генотипа в UI сохраняется в health.genetics в нотации V7', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.2 Здоровье/);

    fireEvent.click(screen.getByRole('button', { name: /COMT Val158Met: —/ }));
    const dialog = screen.getByRole('dialog', { name: 'COMT Val158Met' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Met\/Met/ }));

    await flushDebounce();
    expect(readSaved().settings.health.genetics.COMT).toBe('Met/Met');
  });

  it('легаси-значение "++" отображается и заменяется валидным выбором', async () => {
    const p = baseProfile();
    p.settings.health.genetics = { COMT: '++' };
    localStorage.setItem('he_profile_v2', JSON.stringify(p));

    render(<ProfileUserTab />);
    openAccordion(/1\.2 Здоровье/);

    fireEvent.click(screen.getByRole('button', { name: /COMT Val158Met: \+\+/ }));
    const dialog = screen.getByRole('dialog', { name: 'COMT Val158Met' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Val\/Val/ }));

    await flushDebounce();
    expect(readSaved().settings.health.genetics.COMT).toBe('Val/Val');
  });
});

describe('cookingSkill — совместимость с планировщиком', () => {
  it('опции только basic/medium/advanced; легаси маппятся', () => {
    expect(COOKING_SKILLS.map((o) => o.id)).toEqual(['basic', 'medium', 'advanced']);
    expect(normalizeCookingSkill('intermediate')).toBe('medium');
    expect(normalizeCookingSkill('none')).toBe('basic');
    expect(normalizeCookingSkill('basic')).toBe('basic');
    expect(normalizeCookingSkill('medium')).toBe('medium');
    expect(normalizeCookingSkill('advanced')).toBe('advanced');
    expect(normalizeCookingSkill(undefined)).toBeUndefined();
  });

  it('легаси intermediate показывается как «Средний», выбор сохраняет medium/advanced', async () => {
    const p = baseProfile();
    p.settings.nutrition = { cookingSkill: 'intermediate' };
    localStorage.setItem('he_profile_v2', JSON.stringify(p));

    render(<ProfileUserTab />);
    openAccordion(/1\.3 Питание/);

    fireEvent.click(screen.getByRole('button', { name: /Навык готовки: Средний/ }));
    const dialog = screen.getByRole('dialog', { name: 'Навык готовки' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Продвинутый/ }));

    await flushDebounce();
    expect(readSaved().settings.nutrition.cookingSkill).toBe('advanced');
  });

  it('легаси none показывается как «Базовый»', () => {
    const p = baseProfile();
    p.settings.nutrition = { cookingSkill: 'none' };
    localStorage.setItem('he_profile_v2', JSON.stringify(p));

    render(<ProfileUserTab />);
    openAccordion(/1\.3 Питание/);

    expect(screen.getByRole('button', { name: /Навык готовки: Базовый/ })).toBeTruthy();
  });
});

describe('«Пользователь»: синхронизация целей, судороги, очистка полей, гонки секций', () => {
  it('UserGoalsSection: дельта и текущий вес берутся из последнего веса дневника, а не personal.weight', () => {
    const p = baseProfile();
    p.settings.personal.weight = 85;
    p.settings.goals.targetWeight = 75;
    localStorage.setItem('he_profile_v2', JSON.stringify(p));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-12-01', weight: 83 },
        { date: '2026-12-10', weight: 79.5 },
        { date: '2026-11-15', weight: 86 },
      ]),
    );
    _resetProfileModuleStateForTests();

    const { unmount } = render(<UserGoalsSection />);
    openAccordion(/1\.6 Цели/);
    expect(screen.getByText(/До цели: сбросить 4\.5 кг/)).toBeTruthy();
    expect(screen.getByText(/Текущий вес: 79\.5 кг → цель: 75 кг/)).toBeTruthy();
    expect(screen.queryByText(/Текущий вес: 85 кг/)).toBeNull();
    unmount();

    // Без дневника — фолбэк на personal.weight.
    localStorage.removeItem('he_weight_log');
    _resetProfileModuleStateForTests();
    render(<UserGoalsSection />);
    openAccordion(/1\.6 Цели/);
    expect(screen.getByText(/До цели: сбросить 10 кг/)).toBeTruthy();
    expect(screen.getByText(/Текущий вес: 85 кг → цель: 75 кг/)).toBeTruthy();
  });

  it('UserGoalsSection: целевой вес зеркалится с he_diary_goals.weightKg и пишется обратно с сохранением ключей', async () => {
    const p = baseProfile();
    p.settings.goals = {};
    localStorage.setItem('he_profile_v2', JSON.stringify(p));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 78, waterMl: 2000 }));
    _resetProfileModuleStateForTests();

    render(<UserGoalsSection />);
    openAccordion(/1\.6 Цели/);
    expect(screen.getByRole('button', { name: /^Целевой вес: 78 кг$/ })).toBeTruthy();
    expect(screen.getByText(/До цели: сбросить 7 кг/)).toBeTruthy();
    expect(screen.getByText(/Текущий вес: 85 кг → цель: 78 кг/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Целевой вес: 78 кг$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Целевой вес' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '80' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    expect(readSaved().settings.goals.targetWeight).toBe(80);
    const diaryGoals = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
    expect(diaryGoals.weightKg).toBe(80);
    expect(diaryGoals.waterMl).toBe(2000);
    expect(screen.getByText(/Текущий вес: 85 кг → цель: 80 кг/)).toBeTruthy();
  });

  it('UserGoalsSection: очистка целевого веса убирает его из профиля и дневника, поле и дельта скрываются', async () => {
    const p = baseProfile();
    p.settings.goals = { targetWeight: 78 };
    localStorage.setItem('he_profile_v2', JSON.stringify(p));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 78, waterMl: 2000 }));
    _resetProfileModuleStateForTests();

    render(<UserGoalsSection />);
    openAccordion(/1\.6 Цели/);
    expect(screen.getByRole('button', { name: /^Целевой вес: 78 кг$/ })).toBeTruthy();
    expect(screen.getByText(/До цели: сбросить 7 кг/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Целевой вес: 78 кг$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Целевой вес' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    const savedGoals = readSaved().settings.goals;
    expect(savedGoals.targetWeight).toBeUndefined();
    expect('targetWeight' in savedGoals).toBe(false);
    const diaryGoals = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
    expect('weightKg' in diaryGoals).toBe(false);
    expect(diaryGoals.waterMl).toBe(2000);
    expect(screen.getByRole('button', { name: /^Целевой вес: —$/ })).toBeTruthy();
    expect(screen.queryByText(/До цели/)).toBeNull();
    expect(screen.queryByText(/Текущий вес: 85 кг → цель/)).toBeNull();
  });

  it('UserGoalsSection: основная цель пишется и в goals, и в training, не затирая поля', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.6 Цели/);

    fireEvent.click(screen.getByRole('button', { name: /Основная цель: Набор массы/ }));
    const dialog = screen.getByRole('dialog', { name: 'Основная цель' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Сушка/ }));

    await flushDebounce();
    const s = readSaved().settings;
    expect(s.goals.primaryGoal).toBe('cut');
    expect(s.training.primaryGoal).toBe('cut');
    expect(s.training.daysPerWeek).toBe(4);
    expect(s.goals.targetWeight).toBe(90);
  });

  it('TrainingProfileSection: цель зеркалится в goals.primaryGoal', async () => {
    render(<ProfileUserTab />);
    openAccordion(/2\.1 Профиль/);

    fireEvent.click(screen.getByRole('button', { name: /^Цель: Масса/ }));
    const dialog = screen.getByRole('dialog', { name: 'Цель' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Сушка/ }));

    await flushDebounce();
    const s = readSaved().settings;
    expect(s.training.primaryGoal).toBe('cut');
    expect(s.goals.primaryGoal).toBe('cut');
    expect(s.goals.targetWeight).toBe(90);
  });

  it('Дата шоу: native date, установка ставит goals.peakWeek=true, очистка снимает', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.6 Цели/);

    fireEvent.click(screen.getByRole('button', { name: /^Дата шоу:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Дата шоу' });
    const dateInput = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    expect(dateInput).toBeTruthy();
    expect(dateInput.style.fontSize).toBe('16px');
    expect(dateInput.style.minHeight).toBe('44px');
    fireEvent.change(dateInput, { target: { value: '2026-12-20' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    let g = readSaved().settings.goals;
    expect(g.peakShowDay).toBe('2026-12-20');
    expect(g.peakWeek).toBe(true);
    const showBtn = screen.getByRole('button', { name: /^Дата шоу: 20\.12\.2026/ });
    expect(showBtn.getAttribute('data-filled')).toBe('true');

    fireEvent.click(showBtn);
    const dialog2 = screen.getByRole('dialog', { name: 'Дата шоу' });
    const dateInput2 = dialog2.querySelector('input[type="date"]') as HTMLInputElement;
    expect(dateInput2.value).toBe('2026-12-20');
    fireEvent.change(dateInput2, { target: { value: '' } });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    g = readSaved().settings.goals;
    expect(g.peakWeek).toBe(false);
    expect(g.peakShowDay ?? '').toBe('');
  });

  it('Длительность курса синхронизируется в pharma.trainingCycleWeeks', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.6 Цели/);

    fireEvent.click(screen.getByRole('button', { name: /^Длительность курса:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Длительность курса' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '16' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await flushDebounce();
    const s = readSaved().settings;
    expect(s.goals.cycleWeeks).toBe(16);
    expect(s.pharma.trainingCycleWeeks).toBe(16);
  });

  it('«Мышечные судороги» в ОДА сохраняются в health.cramps', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.2 Здоровье/);

    fireEvent.click(screen.getByRole('button', { name: /Мышечные судороги/ }));
    await flushDebounce();

    expect(readSaved().settings.health.cramps).toBe(true);
    expect(screen.queryByRole('button', { name: /^Судороги$/ })).toBeNull();
  });

  it('очистка возраста оставляет поле пустым (undefined, не 0)', async () => {
    render(<ProfileUserTab />);

    fireEvent.click(screen.getByRole('button', { name: /Возраст: 30 лет/ }));
    const dialog = screen.getByRole('dialog', { name: 'Возраст' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await flushDebounce();
    const p = readSaved().settings.personal;
    expect(p.age).toBeUndefined();
    expect('age' in p).toBe(false);
    expect(p.height).toBe(180);
    expect(screen.getByRole('button', { name: /Возраст: —/ })).toBeTruthy();
  });

  it('правка в 2.1 и 2.2 до debounce сохраняет оба поля training', async () => {
    render(<ProfileUserTab />);
    openAccordion(/2\.1 Профиль/);
    openAccordion(/2\.2 Личные рекорды/);

    fireEvent.click(screen.getByRole('button', { name: /Уровень: —/ }));
    fireEvent.click(screen.getByRole('button', { name: /Продвинутый/ }));

    fireEvent.click(screen.getByText('Жим штанги лёжа').closest('button')!);
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '110' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await flushDebounce();
    const t = readSaved().settings.training;
    expect(t.level).toBe('advanced');
    expect(t.workMaxByExercise).toMatchObject({ bench_bar: 110 });
    expect(t.workMax.chest).toBe(110);
    expect(t.primaryGoal).toBe('bulk');
    expect(t.daysPerWeek).toBe(4);
  });

  it('числовой 0 сохраняется и показывается, попап открывается с "0"', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.3 Питание/);

    fireEvent.click(screen.getByRole('button', { name: /^Алкоголь в неделю: —$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Алкоголь в неделю' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '0' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    expect(readSaved().settings.nutrition.alcoholPerWeek).toBe(0);
    const zeroBtn = screen.getByRole('button', { name: /^Алкоголь в неделю: 0 порций$/ });
    expect(zeroBtn.getAttribute('data-filled')).toBe('true');

    fireEvent.click(zeroBtn);
    const dialog2 = screen.getByRole('dialog', { name: 'Алкоголь в неделю' });
    expect((within(dialog2).getByRole('spinbutton') as HTMLInputElement).value).toBe('0');
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Отмена' }));
  });

  it('очистка числовых полей не пишет выдуманные дефолты (питание/образ жизни/тренировки/фарма)', async () => {
    const p = baseProfile();
    p.settings.nutrition = { proteinPerKg: 2.2, fiberG: 30, omega3G: 2, sodiumG: 4, potassiumG: 3.5 };
    p.settings.lifestyle = { sleepHours: 8, baselineHrvRatio: 1, dailyWaterLiters: 2.5, cycleLengthDays: 28 };
    p.settings.pharma = { trainingCycleWeeks: 12 };
    localStorage.setItem('he_profile_v2', JSON.stringify(p));
    _resetProfileModuleStateForTests();

    render(<ProfileUserTab />);

    openAccordion(/1\.3 Питание/);
    fireEvent.click(screen.getByRole('button', { name: /^Белок\/кг: 2\.2 г\/кг$/ }));
    const dietDialog = screen.getByRole('dialog', { name: 'Белок/кг' });
    fireEvent.change(within(dietDialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(dietDialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    let saved = readSaved().settings;
    expect(saved.nutrition.proteinPerKg).toBeUndefined();
    expect('proteinPerKg' in saved.nutrition).toBe(false);
    expect(saved.nutrition.fiberG).toBe(30);
    expect(screen.getByRole('button', { name: /^Белок\/кг: —$/ })).toBeTruthy();

    openAccordion(/1\.4 Образ жизни/);
    fireEvent.click(screen.getByRole('button', { name: /^Сон: 8 часов$/ }));
    const sleepDialog = screen.getByRole('dialog', { name: 'Сон' });
    fireEvent.change(within(sleepDialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(sleepDialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    saved = readSaved().settings;
    expect(saved.lifestyle.sleepHours).toBeUndefined();
    expect('sleepHours' in saved.lifestyle).toBe(false);
    expect(saved.lifestyle.dailyWaterLiters).toBe(2.5);
    expect(screen.getByRole('button', { name: /^Сон: —$/ })).toBeTruthy();

    openAccordion(/2\.1 Профиль/);
    fireEvent.click(screen.getByRole('button', { name: /^Дней в неделю: 4$/ }));
    const daysDialog = screen.getByRole('dialog', { name: 'Дней в неделю' });
    fireEvent.change(within(daysDialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(daysDialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    saved = readSaved().settings;
    expect(saved.training.daysPerWeek).toBeUndefined();
    expect('daysPerWeek' in saved.training).toBe(false);
    expect(saved.training.minutesPerSession).toBe(70);
    expect(screen.getByRole('button', { name: /^Дней в неделю: —$/ })).toBeTruthy();

    openAccordion(/1\.5 Курс/);
    fireEvent.click(screen.getByRole('button', { name: /^Длительность цикла: 12 недель$/ }));
    const weeksDialog = screen.getByRole('dialog', { name: 'Длительность цикла' });
    fireEvent.change(within(weeksDialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(weeksDialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    saved = readSaved().settings;
    expect(saved.pharma.trainingCycleWeeks).toBeUndefined();
    expect('trainingCycleWeeks' in saved.pharma).toBe(false);
    expect(screen.getByRole('button', { name: /^Длительность цикла: —$/ })).toBeTruthy();
  });

  it('«Всего курсов» и «Прошлых курсов» зеркалируются, 0 сохраняется, очистка убирает оба', async () => {
    const p = baseProfile();
    p.settings.pharma = { totalCycles: 3, previousCycles: 2, trainingCycleWeeks: 12 };
    localStorage.setItem('he_profile_v2', JSON.stringify(p));
    _resetProfileModuleStateForTests();

    render(<ProfileUserTab />);
    openAccordion(/1\.5 Курс/);

    fireEvent.click(screen.getByRole('button', { name: /^Всего курсов: 3$/ }));
    let dialog = screen.getByRole('dialog', { name: 'Всего курсов' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    let pharma = readSaved().settings.pharma;
    expect(pharma.totalCycles).toBe(5);
    expect(pharma.previousCycles).toBe(5);
    expect(screen.getByRole('button', { name: /^Прошлых курсов: 5$/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Прошлых курсов: 5$/ }));
    dialog = screen.getByRole('dialog', { name: 'Прошлых курсов' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '0' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    pharma = readSaved().settings.pharma;
    expect(pharma.totalCycles).toBe(0);
    expect(pharma.previousCycles).toBe(0);
    expect(screen.getByRole('button', { name: /^Всего курсов: 0$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Прошлых курсов: 0$/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Всего курсов: 0$/ }));
    dialog = screen.getByRole('dialog', { name: 'Всего курсов' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    pharma = readSaved().settings.pharma;
    expect('totalCycles' in pharma).toBe(false);
    expect('previousCycles' in pharma).toBe(false);
    expect(pharma.trainingCycleWeeks).toBe(12);
  });

  it('«Время с последнего курса» сохраняет каноническое значение 1-3mo', async () => {
    render(<ProfileUserTab />);
    openAccordion(/1\.5 Курс/);

    fireEvent.click(screen.getByRole('button', { name: /^Время с последнего курса: —$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Время с последнего курса' });
    fireEvent.click(within(dialog).getByRole('button', { name: '1-3 мес' }));

    await flushDebounce();
    expect(readSaved().settings.pharma.timeSinceLastCycle).toBe('1-3mo');
  });

  it('UserPersonalSection: имя в контактах сохраняется в profile.name', async () => {
    render(<ProfileUserTab />);

    fireEvent.click(screen.getByRole('button', { name: /^Имя: Тест$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Имя' });
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Алексей' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(getProfile().name).toBe('Алексей');
    expect(readSaved().name).toBe('Алексей');
    expect(screen.getByRole('button', { name: /^Имя: Алексей$/ })).toBeTruthy();
  });
});
