/**
 * profile-user-date-time-health.test.tsx — W3-1: нативные date/time поля в PVE
 * и секциях «Пользователь», а также чипы аллергий/исключений в «Здоровье».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, screen, act, cleanup, within } from '@testing-library/react';
import { PopupValueEditor, normalizeDateValue, normalizeTimeValue } from '../ui';
import { UserLifestyleSection } from '../sections/UserLifestyleSection';
import { UserPharmaSection } from '../sections/UserPharmaSection';
import { UserHealthSection, parseChipTokens } from '../sections/UserHealthSection';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

const baseProfile = (): Record<string, any> => ({
  name: 'Тест',
  id: 't1',
  role: 'user',
  settings: {
    personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 },
    training: {},
    pharma: {},
    health: {},
    nutrition: {},
    lifestyle: {},
    system: {},
    goals: {},
    labs: { summary: [] },
    symptoms: { recent: [] },
  },
});

const loadProfile = (patch?: (p: Record<string, any>) => void) => {
  const p = baseProfile();
  if (patch) patch(p);
  localStorage.setItem('he_profile_v2', JSON.stringify(p));
  _resetProfileModuleStateForTests();
};

const readSaved = () => JSON.parse(localStorage.getItem('he_profile_v2') || '{}');

const flushDebounce = async () => {
  await act(async () => {
    vi.advanceTimersByTime(1200);
  });
};

const openAccordion = (title: string) => {
  fireEvent.click(screen.getByText(title));
};

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  loadProfile();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('PopupValueEditor — date/time', () => {
  it('date: нативный input, readable display, 44px/16px, save / cancel / clear', () => {
    const onChange = vi.fn();
    render(<PopupValueEditor label="Дата" value="2026-12-20" type="date" onChange={onChange} />);
    const btn = screen.getByRole('button', { name: 'Дата: 20.12.2026' });
    expect(btn.getAttribute('data-filled')).toBe('true');

    fireEvent.click(btn);
    let dialog = screen.getByRole('dialog', { name: 'Дата' });
    let input = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('2026-12-20');
    expect(input.style.fontSize).toBe('16px');
    expect(input.style.minHeight).toBe('44px');
    expect((dialog.querySelector('.pf-pve-clear') as HTMLElement).style.minHeight).toBe('44px');

    fireEvent.change(input, { target: { value: '2027-01-15' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(btn);
    dialog = screen.getByRole('dialog', { name: 'Дата' });
    input = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2027-01-15' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(onChange).toHaveBeenCalledWith('2027-01-15');
    expect(screen.queryByRole('dialog', { name: 'Дата' })).toBeNull();

    onChange.mockClear();
    fireEvent.click(btn);
    dialog = screen.getByRole('dialog', { name: 'Дата' });
    fireEvent.click(dialog.querySelector('.pf-pve-clear') as HTMLElement);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it('time: HH:MM, пустое значение — placeholder, очистка отдаёт undefined', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PopupValueEditor label="Время" value="" type="time" placeholder="23:00" onChange={onChange} />,
    );
    const emptyBtn = screen.getByRole('button', { name: 'Время: 23:00' });
    expect(emptyBtn.getAttribute('data-filled')).toBe('false');

    rerender(<PopupValueEditor label="Время" value="7:05" type="time" placeholder="23:00" onChange={onChange} />);
    const btn = screen.getByRole('button', { name: 'Время: 07:05' });
    expect(btn.getAttribute('data-filled')).toBe('true');

    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog', { name: 'Время' });
    const input = dialog.querySelector('input[type="time"]') as HTMLInputElement;
    expect(input.value).toBe('07:05');
    expect(input.style.fontSize).toBe('16px');
    expect(input.style.minHeight).toBe('44px');
    fireEvent.change(input, { target: { value: '22:30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(onChange).toHaveBeenCalledWith('22:30');

    onChange.mockClear();
    fireEvent.click(btn);
    const dialog2 = screen.getByRole('dialog', { name: 'Время' });
    fireEvent.change(dialog2.querySelector('input[type="time"]') as HTMLInputElement, { target: { value: '' } });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Сохранить' }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it('нормализация не пропускает произвольный текст и несуществующие даты', () => {
    expect(normalizeDateValue('2026-12-20')).toBe('2026-12-20');
    expect(normalizeDateValue(' 20.12.2026 ')).toBe('2026-12-20');
    expect(normalizeDateValue('2026-02-30')).toBe('');
    expect(normalizeDateValue('not-a-date')).toBe('');
    expect(normalizeDateValue('')).toBe('');
    expect(normalizeTimeValue('7:05')).toBe('07:05');
    expect(normalizeTimeValue('23:59')).toBe('23:59');
    expect(normalizeTimeValue('24:00')).toBe('');
    expect(normalizeTimeValue('abc')).toBe('');
  });

  it('произвольный текст в date/time попапе не сохраняется', () => {
    const onChange = vi.fn();
    render(<PopupValueEditor label="Дата" value="" type="date" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /^Дата:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Дата' });
    const input = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    for (const [arg] of onChange.mock.calls) {
      expect(arg === 'abc' || arg === 'not-a-date').toBe(false);
    }
  });
});

describe('Секции «Пользователь» — нативные дата/время', () => {
  it('Образ жизни: bedtime/wakeTime — time, lastPeriodStart — date, очистка убирает ключ, фаза считается', async () => {
    loadProfile((p) => {
      p.settings.personal.sex = 'female';
      p.settings.lifestyle = {
        bedtime: '23:00',
        wakeTime: '07:00',
        lastPeriodStart: '2026-11-01',
        cycleLengthDays: 28,
      };
    });
    render(<UserLifestyleSection />);
    openAccordion('1.4 Образ жизни');

    expect(screen.getByRole('button', { name: /^Ложусь: 23:00$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Встаю: 07:00$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Последняя менструация: 01\.11\.2026$/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Ложусь: 23:00$/ }));
    let dialog = screen.getByRole('dialog', { name: 'Ложусь' });
    const timeInput = dialog.querySelector('input[type="time"]') as HTMLInputElement;
    expect(timeInput.value).toBe('23:00');
    expect(timeInput.style.fontSize).toBe('16px');
    expect(timeInput.style.minHeight).toBe('44px');
    fireEvent.change(timeInput, { target: { value: '22:30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();
    expect(readSaved().settings.lifestyle.bedtime).toBe('22:30');

    fireEvent.click(screen.getByRole('button', { name: /^Встаю: 07:00$/ }));
    dialog = screen.getByRole('dialog', { name: 'Встаю' });
    fireEvent.change(dialog.querySelector('input[type="time"]') as HTMLInputElement, { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();
    expect('wakeTime' in readSaved().settings.lifestyle).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /^Последняя менструация: 01\.11\.2026$/ }));
    dialog = screen.getByRole('dialog', { name: 'Последняя менструация' });
    const dateInput = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    expect(dateInput.value).toBe('2026-11-01');
    fireEvent.change(dateInput, { target: { value: '2026-11-10' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();
    expect(readSaved().settings.lifestyle.lastPeriodStart).toBe('2026-11-10');
    expect(screen.getByText(/Сейчас: .* фаза, .* день из 28/)).toBeTruthy();
  });

  it('Курс / Фарма: дата старта — date, сохраняется в YYYY-MM-DD и очищается', async () => {
    loadProfile((p) => {
      p.settings.pharma = { phase: 'course', trainingCycleWeeks: 12 };
    });
    render(<UserPharmaSection />);
    openAccordion('1.5 Курс / Фарма');

    fireEvent.click(screen.getByRole('button', { name: /^Дата старта курса:/ }));
    let dialog = screen.getByRole('dialog', { name: 'Дата старта курса' });
    const dateInput = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    expect(dateInput).toBeTruthy();
    expect(dateInput.style.fontSize).toBe('16px');
    expect(dateInput.style.minHeight).toBe('44px');
    fireEvent.change(dateInput, { target: { value: '2026-07-01' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();

    let pharma = readSaved().settings.pharma;
    expect(pharma.courseStartDate).toBe('2026-07-01');
    expect(pharma.trainingCycleWeeks).toBe(12);
    const btn = screen.getByRole('button', { name: /^Дата старта курса: 01\.07\.2026$/ });
    expect(btn.getAttribute('data-filled')).toBe('true');

    fireEvent.click(btn);
    dialog = screen.getByRole('dialog', { name: 'Дата старта курса' });
    fireEvent.click(dialog.querySelector('.pf-pve-clear') as HTMLElement);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();
    pharma = readSaved().settings.pharma;
    expect('courseStartDate' in pharma).toBe(false);
    expect(pharma.trainingCycleWeeks).toBe(12);
  });

  it('Образ жизни: невалидный текст в дату не сохраняется', async () => {
    loadProfile((p) => {
      p.settings.personal.sex = 'female';
      p.settings.lifestyle = {};
    });
    render(<UserLifestyleSection />);
    openAccordion('1.4 Образ жизни');
    fireEvent.click(screen.getByRole('button', { name: /^Последняя менструация:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Последняя менструация' });
    const input = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'not-a-date' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await flushDebounce();
    expect(readSaved().settings.lifestyle.lastPeriodStart).toBeUndefined();
  });
});

describe('Здоровье — чипы аллергий и исключений', () => {
  it('parseChipTokens: строка с запятыми, массив и legacy-дубли нормализуются', () => {
    expect(parseChipTokens(' аспирин, , Аспирин, пенициллин ')).toEqual(['аспирин', 'пенициллин']);
    expect(parseChipTokens(['creatine', '', 'Creatine', 'zinc'])).toEqual(['creatine', 'zinc']);
    expect(parseChipTokens(undefined)).toEqual([]);
  });

  it('legacy-значения показываются чипами; известные аллергены переключаются, кастомные добавляются/удаляются', async () => {
    loadProfile((p) => {
      p.settings.health = {
        drugAllergies: 'пенициллин, аспирин',
        excludedSupplements: ['creatine', 'zinc'],
        excludedMeds: ['warfarin'],
      };
    });
    const { container } = render(<UserHealthSection />);
    openAccordion('1.2 Здоровье');
    const fieldOf = (name: string) => container.querySelector(`[data-health-field="${name}"]`) as HTMLElement;

    expect(container.querySelector('select, input[type="checkbox"]')).toBeNull();
    expect(within(fieldOf('drugAllergies')).getByRole('button', { name: 'Убрать пенициллин' })).toBeTruthy();
    expect(within(fieldOf('drugAllergies')).getByRole('button', { name: 'Убрать аспирин' })).toBeTruthy();
    expect(within(fieldOf('excludedSupplements')).getByRole('button', { name: 'Убрать creatine' })).toBeTruthy();
    expect(within(fieldOf('excludedSupplements')).getByRole('button', { name: 'Убрать zinc' })).toBeTruthy();
    expect(within(fieldOf('excludedMeds')).getByRole('button', { name: 'Убрать warfarin' })).toBeTruthy();

    const lactose = within(fieldOf('drugAllergies')).getByRole('button', { name: /Лактоза/ }) as HTMLElement;
    expect(lactose.getAttribute('aria-pressed')).toBe('false');
    expect(lactose.style.minHeight).toBe('44px');
    fireEvent.click(lactose);
    await flushDebounce();
    expect(readSaved().settings.health.drugAllergies).toBe('пенициллин, аспирин, Лактоза');
    expect(
      within(fieldOf('drugAllergies'))
        .getByRole('button', { name: /Лактоза/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(within(fieldOf('drugAllergies')).getByRole('button', { name: 'Убрать пенициллин' }));
    await flushDebounce();
    expect(readSaved().settings.health.drugAllergies).toBe('аспирин, Лактоза');

    const allergyInput = within(fieldOf('drugAllergies')).getByLabelText('Добавить свою аллергию') as HTMLInputElement;
    expect(allergyInput.style.minHeight).toBe('44px');
    expect(allergyInput.style.fontSize).toBe('16px');
    fireEvent.change(allergyInput, { target: { value: 'ибупрофен, сульфаниламиды' } });
    await flushDebounce();
    expect(readSaved().settings.health.drugAllergies).toBe('аспирин, Лактоза, ибупрофен, сульфаниламиды');
    fireEvent.click(within(fieldOf('drugAllergies')).getByRole('button', { name: /Лактоза/ }));
    fireEvent.click(within(fieldOf('drugAllergies')).getByRole('button', { name: 'Убрать ибупрофен' }));
    await flushDebounce();
    expect(readSaved().settings.health.drugAllergies).toBe('аспирин, сульфаниламиды');

    fireEvent.click(within(fieldOf('excludedSupplements')).getByRole('button', { name: 'Убрать creatine' }));
    await flushDebounce();
    expect(readSaved().settings.health.excludedSupplements).toEqual(['zinc']);
    const suppInput = within(fieldOf('excludedSupplements')).getByLabelText('Добавить код БАДа') as HTMLInputElement;
    fireEvent.change(suppInput, { target: { value: 'магний, q10' } });
    await flushDebounce();
    expect(readSaved().settings.health.excludedSupplements).toEqual(['zinc', 'магний', 'q10']);

    const medInput = within(fieldOf('excludedMeds')).getByLabelText('Добавить код лекарства') as HTMLInputElement;
    fireEvent.change(medInput, { target: { value: 'аспирин' } });
    fireEvent.keyDown(medInput, { key: 'Enter' });
    await flushDebounce();
    expect(readSaved().settings.health.excludedMeds).toEqual(['warfarin', 'аспирин']);
    fireEvent.click(within(fieldOf('excludedMeds')).getByRole('button', { name: 'Убрать warfarin' }));
    fireEvent.click(within(fieldOf('excludedMeds')).getByRole('button', { name: 'Убрать аспирин' }));
    await flushDebounce();
    expect(readSaved().settings.health.excludedMeds).toEqual([]);
  });

  it('кастомная аллергия добавляется кнопкой и снимается кликом; пустой список — строка ""', async () => {
    render(<UserHealthSection />);
    openAccordion('1.2 Здоровье');
    const input = screen.getByLabelText('Добавить свою аллергию') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'пенициллин' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить аллергию' }));
    await flushDebounce();
    expect(readSaved().settings.health.drugAllergies).toBe('пенициллин');
    const chip = screen.getByRole('button', { name: 'Убрать пенициллин' });
    expect(chip.style.minHeight).toBe('44px');
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip);
    await flushDebounce();
    expect(readSaved().settings.health.drugAllergies).toBe('');
  });
});
