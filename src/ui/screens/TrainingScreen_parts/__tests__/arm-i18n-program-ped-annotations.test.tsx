/**
 * arm-i18n-program-ped-annotations.test.tsx — RU/EN-локализация ARM-экранов:
 * библиотека готовых программ, ПЭД-карточка/консоль и панель заметок.
 * RU остаётся дословным по умолчанию; переключение setLocale('en') реактивно
 * меняет подписи, aria-label, placeholder и сообщения.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmProgramLibraryV2 } from '../arm-program-library-v2';
import { ArmPedCard, ArmPedConsole } from '../arm-ped-ui';
import { ArmAnnotationsPanel } from '../arm-annotations-panel';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmAnnotations } from '../../../../engines/arm/arm-annotations.engine';

const LIBRARY_PROFILE = {
  discipline: 'armwrestling',
  goal: 'strength',
  level: 'intermediate',
  technique: 'balanced',
  gymProfileId: 'full_gym' as const,
  daysPerWeek: 4,
};

const PLAN: any = {
  weeks: [
    {
      week: 1,
      sessions: [{ exercises: [{ name: 'Жим лёжа' }, { name: 'Тяга' }] }, { exercises: [{ name: 'Сгибания' }] }],
    },
  ],
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
  clearArmAnnotations();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('ArmProgramLibraryV2: RU по умолчанию и реактивный EN', () => {
  it('RU: подписи, поиск, фильтры, деталь и причины совпадения на месте', () => {
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    expect(container.querySelector('[data-arm="v2-library"]')).toBeTruthy();
    const text = container.textContent || '';
    expect(text).toContain('Готовые программы');
    expect(text).toContain('Полные программы с неделями/днями/упражнениями');
    expect(screen.getByPlaceholderText('Поиск: hook, axle, 8 недель…')).toBeTruthy();
    expect(screen.getByLabelText('Поиск готовых программ')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Фильтры/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /★ Избранное/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /★ Сначала рекомендованные/ })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Дисциплина' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Цель' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Уровень' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Длина' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Оборудование' })).toBeTruthy();
    const reasons = container.querySelector('[data-arm="v2-compat-reasons"]')?.textContent || '';
    expect(reasons).toContain('оборудование: Полный зал');
    expect(reasons).toContain('Совпадение:');
    expect(reasons).not.toContain('full_gym');

    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    const detail = container.querySelector('[data-arm="v2-program-detail"]')!;
    const detailText = detail.textContent || '';
    expect(detailText).toContain('← К списку');
    expect(detailText).toContain('Мин. уровень');
    expect(detailText).toContain('Оборудование');
    expect(detailText).toContain('Снаряды');
    expect(detailText).toContain('Ограничения');
    expect(detailText).toContain('Источник');
    expect(detailText).toContain('Кому подходит');
    expect(detailText).toContain('Структура · неделя');
    expect(detailText).toContain('Неделя 1 · фаза');
    expect(detailText).toContain('Н1');
    expect(detailText).toContain('Применить');
    expect(detailText).toContain('Точно (faithful)');
    expect(detailText).toContain('Адаптировать');
    expect(detailText).toContain('Собрать план');
    expect(detailText).not.toMatch(/pctworkmax|full_gym|home_minimal/);
  });

  it('EN: переключение локали реактивно меняет заголовки, фильтры, деталь, aria и ошибки', () => {
    const onToast = vi.fn();
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} onToast={onToast} />);
    const reasonsBefore = container.querySelector('[data-arm="v2-compat-reasons"]')?.textContent || '';
    expect(reasonsBefore).toContain('оборудование: Полный зал');
    try {
      act(() => setLocale('en'));
      const text = container.textContent || '';
      expect(text).toContain('Ready-made programs');
      expect(text).toContain('Full programs with weeks/days/exercises');
      expect(text).not.toContain('Готовые программы');
      expect(screen.getByPlaceholderText('Search: hook, axle, 8 weeks…')).toBeTruthy();
      expect(screen.getByLabelText('Search ready-made programs')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Filters/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /★ Favorites/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /★ Recommended first/ })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Discipline' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Goal' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Level' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Length' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Equipment' })).toBeTruthy();
      for (const label of ['All', 'All goals', 'Any level', 'Any length', 'Any equipment', 'Beginner']) {
        expect(screen.getByRole('button', { name: label })).toBeTruthy();
      }
      const reasons = Array.from(container.querySelectorAll('[data-arm="v2-compat-reasons"]'))
        .map((el) => el.textContent || '')
        .join(' | ');
      expect(reasons).toContain('Match:');
      expect(reasons).toContain('equipment: Full gym');
      expect(reasons).toContain('discipline: Armwrestling');
      expect(reasons).toContain('level: intermediate');
      expect(reasons).toContain('goal: Strength');
      expect(reasons).toContain('style: Balanced');
      expect(reasons).toContain('4 days/week');
      expect(reasons).not.toContain('оборудование');

      fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
      const detail = container.querySelector('[data-arm="v2-program-detail"]')!;
      const detailText = detail.textContent || '';
      expect(detailText).toContain('← Back to list');
      expect(detailText).toContain('Min. level');
      expect(detailText).toContain('Equipment');
      expect(detailText).toContain('Implements');
      expect(detailText).toContain('Limitations');
      expect(detailText).toContain('Source');
      expect(detailText).toContain('Who it is for');
      expect(detailText).toContain('Structure · week');
      expect(detailText).toContain('Week 1 · phase');
      expect(detailText).toContain('W1');
      expect(detailText).toContain('Apply');
      expect(detailText).toContain('Faithful (as written)');
      expect(detailText).toContain('Adapt');
      expect(detailText).toContain('Build plan');
      expect(detailText).toContain('days per week');
      expect(detailText).not.toContain('Готовые программы');
      expect(detailText).not.toContain('Применить');

      fireEvent.click(screen.getByRole('button', { name: 'Adapt' }));
      expect(screen.getByText('Plan start date')).toBeTruthy();
      expect(screen.getByLabelText('Program start date')).toBeTruthy();
      expect(screen.getByLabelText('Target length, weeks')).toBeTruthy();
      for (const label of ['as in program', 'gym', 'home', 'minimal']) {
        expect(screen.getByRole('button', { name: label })).toBeTruthy();
      }
      expect(container.textContent).toContain('safety filter in both modes');

      fireEvent.change(screen.getByLabelText('Target length, weeks'), { target: { value: '1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Build plan' }));
      expect(container.textContent).toContain('Target length: 2 to 24 weeks (leave empty to keep the program length).');
      expect(onToast).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Target length, weeks'), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Build plan' }));
      expect(onToast).toHaveBeenCalledTimes(1);
      expect(String(onToast.mock.calls[0][0])).toContain('Program "');
      expect(String(onToast.mock.calls[0][0])).toContain('compiled (adapted).');
    } finally {
      act(() => setLocale('ru'));
    }
    // После возврата RU снова русские подписи
    expect(container.textContent).toContain('Готовые программы');
    expect(container.textContent).toContain('Применить');
  });
});

describe('ArmPedCard / ArmPedConsole: RU по умолчанию и реактивный EN', () => {
  it('ArmPedCard RU: статус, фаза, интенсивность, вещества и удаление', () => {
    render(<ArmPedCard ageYears={28} sex="male" />);
    expect(screen.getByText('Фарма-контекст (необязательно)')).toBeTruthy();
    expect(screen.getByText(/ARM не назначает препараты/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Не принимаю' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('group', { name: 'ПЭД-контекст: статус' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Принимаю — указать' }));
    expect(screen.getByRole('group', { name: 'Фаза фарма-контекста' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Интенсивность (необязательно)' })).toBeTruthy();
    for (const label of ['Вне курса', 'Курс', 'Круиз/мост', 'ТЗТ', 'ПКТ', 'Не знаю', 'Не указывать', 'Мягкая']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect(screen.getByPlaceholderText('Название вещества (поиск по фарма-базе)')).toBeTruthy();
    expect(screen.getByLabelText('Название вещества')).toBeTruthy();
    expect(screen.getByText('Вещества не указаны. Дозы в ARM не вводятся и не рассчитываются.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Название вещества'), { target: { value: 'неизвестночто' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    expect(screen.getByText('не распознано')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Убрать неизвестночто' })).toBeTruthy();
  });

  it('ArmPedCard EN: реактивное переключение подписей/aria/placeholder и удаление', () => {
    const { container } = render(<ArmPedCard ageYears={28} sex="male" />);
    try {
      act(() => setLocale('en'));
      expect(screen.getByText('Pharma context (optional)')).toBeTruthy();
      expect(screen.getByText(/ARM does not prescribe drugs/)).toBeTruthy();
      expect(screen.getByRole('group', { name: 'PED context: status' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Not taking' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: 'Taking — specify' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Prefer not to answer' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Taking — specify' }));
      expect(screen.getByRole('group', { name: 'Pharma context phase' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Intensity (optional)' })).toBeTruthy();
      for (const label of [
        'Off-cycle',
        'On cycle',
        'Cruise / bridge',
        'TRT',
        'PCT',
        'Not sure',
        'Not specified',
        'Mild',
        'Moderate',
        'High',
      ]) {
        expect(screen.getByRole('button', { name: label })).toBeTruthy();
      }
      expect(screen.getByPlaceholderText('Substance name (search the pharma database)')).toBeTruthy();
      expect(screen.getByLabelText('Substance name')).toBeTruthy();
      expect(screen.getByText('No substances listed. ARM does not enter or calculate doses.')).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Substance name'), { target: { value: 'неизвестночто' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
      expect(screen.getByText('not recognized')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Remove неизвестночто' }));
      expect(screen.getByText('No substances listed. ARM does not enter or calculate doses.')).toBeTruthy();
      expect(container.textContent).not.toContain('Фарма-контекст');
      expect(container.textContent).not.toContain('Не принимаю');
    } finally {
      act(() => setLocale('ru'));
    }
    expect(container.textContent).toContain('Фарма-контекст (необязательно)');
  });

  it('ArmPedConsole RU → EN: заголовок, безопасность, влияние на план, источники, очистка', () => {
    const { container } = render(
      <ArmPedConsole ageYears={25} sex="male" initial={{ pedStatus: 'declared', pharmaPhase: 'on_course' }} />,
    );
    const root = container.querySelector('[data-arm="v2-ped-console"]')!;
    const ruText = root.textContent || '';
    expect(ruText).toContain('ПЭД и фарма-контекст (Про)');
    expect(ruText).toContain('Безопасная интеграция');
    expect(ruText).toContain('Влияние на план');
    expect(ruText).toContain('существующий PED-буст');
    expect(ruText).toContain('Источники и дата проверки');
    expect(ruText).toContain('Очистить ПЭД-данные');
    expect(ruText).not.toContain('arm_ped:');
    expect(ruText).not.toContain('on_course');
    expect(screen.getByRole('button', { name: 'Курс' }).getAttribute('aria-pressed')).toBe('true');
    try {
      act(() => setLocale('en'));
      const enText = root.textContent || '';
      expect(enText).toContain('PED and pharma context (Pro)');
      expect(enText).toContain('Safe integration');
      expect(enText).toContain('Doses are not entered, recommended or calculated');
      expect(enText).toContain('Impact on plan');
      expect(enText).toContain('phase On cycle');
      expect(enText).toContain('existing PED boost');
      expect(enText).toContain('Sources and check date');
      expect(enText).toContain('Clear PED data');
      expect(enText).not.toContain('arm_ped:');
      expect(enText).not.toContain('on_course');
      expect(enText).not.toContain('Влияние на план');
      expect(screen.getByRole('button', { name: 'On cycle' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('group', { name: 'Pharma context phase' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Intensity (optional)' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'PCT' })).toBeTruthy();
    } finally {
      act(() => setLocale('ru'));
    }
    expect(root.textContent).toContain('Влияние на план');
  });

  it('ArmPedConsole: возрастной гейт 18+ переводится на EN', () => {
    const { container } = render(<ArmPedConsole ageYears={16} sex="male" />);
    expect(container.textContent).toContain('Возраст до 18 лет');
    expect(screen.queryByRole('button', { name: /Принимаю/ })).toBeNull();
    try {
      act(() => setLocale('en'));
      expect(container.textContent).toContain('Under 18: PED context is unavailable in the planner.');
      expect(container.textContent).toContain('PED and pharma context (Pro)');
      expect(screen.queryByRole('button', { name: /Taking/ })).toBeNull();
    } finally {
      act(() => setLocale('ru'));
    }
  });
});

describe('ArmAnnotationsPanel: RU по умолчанию и реактивный EN', () => {
  it('RU: секция, поля, заметка, строки и кнопки перестановки/удаления', () => {
    const { container } = render(<ArmAnnotationsPanel plan={PLAN} lines={[]} defaultOpen />);
    expect(container.querySelector("[data-arm='annotations']")).not.toBeNull();
    expect(screen.getByText('🎥 Заметки и видео к упражнениям')).toBeTruthy();
    expect(screen.getByText('Упражнение: 1 · сессия 1 · Жим лёжа')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Упражнение для заметки' })).toBeTruthy();
    expect(screen.getByLabelText('Текст заметки')).toBeTruthy();
    expect(screen.getByPlaceholderText('что чинить')).toBeTruthy();
    expect(screen.getByLabelText('Ссылка на видео')).toBeTruthy();
    expect(screen.getByText('Заметок пока нет — они попадут в печать и экспорт.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Текст заметки'), { target: { value: 'сорвался' } });
    fireEvent.click(screen.getByText('💬 Добавить заметку'));
    const list = container.querySelector("[data-arm='annotations-list']")!;
    expect(list.textContent).toMatch(/Н1 · с1 · Жим лёжа/);
    expect(list.textContent).toContain('сорвался');
    expect(screen.getByText(/Порядок заметок: перетащите строку или используйте ↑\/↓/)).toBeTruthy();
    expect(screen.getByLabelText('Поднять заметку: Жим лёжа')).toBeTruthy();
    expect(screen.getByLabelText('Опустить заметку: Жим лёжа')).toBeTruthy();
    expect(screen.getByLabelText('Удалить заметку Жим лёжа')).toBeTruthy();
    expect(container.textContent).toContain('В печать и сводку идут 1 строка из этого списка.');
  });

  it('EN: реактивно переводит подписи/aria/placeholder, строки заметок и баннер', () => {
    const { container } = render(<ArmAnnotationsPanel plan={PLAN} lines={[]} defaultOpen />);
    fireEvent.change(screen.getByLabelText('Текст заметки'), { target: { value: 'сорвался' } });
    fireEvent.click(screen.getByText('💬 Добавить заметку'));
    try {
      act(() => setLocale('en'));
      expect(container.textContent).not.toContain('Заметки и видео к упражнениям');
      expect(screen.getByText('🎥 Exercise notes and videos')).toBeTruthy();
      expect(screen.getByText('Exercise: 1 · session 1 · Жим лёжа')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Exercise for the note' })).toBeTruthy();
      expect(screen.getByLabelText('Note text')).toBeTruthy();
      expect(screen.getByPlaceholderText('what to fix')).toBeTruthy();
      expect(screen.getByLabelText('Video link')).toBeTruthy();
      expect(screen.getByText('Video (link/file name)')).toBeTruthy();
      expect(screen.getByText('💬 Add note')).toBeTruthy();
      expect(screen.getByText('🎬 Link video')).toBeTruthy();
      const list = container.querySelector("[data-arm='annotations-list']")!;
      expect(list.textContent).toMatch(/W1 · s1 · Жим лёжа/);
      expect(list.textContent).not.toMatch(/Н1 · с1/);
      expect(list.textContent).toContain('сорвался');
      expect(screen.getByText('Note order: drag a row or use ↑/↓ (keyboard/phone).')).toBeTruthy();
      expect(screen.getByLabelText('Move note up: Жим лёжа')).toBeTruthy();
      expect(screen.getByLabelText('Move note down: Жим лёжа')).toBeTruthy();
      expect(screen.getByLabelText('Delete note Жим лёжа')).toBeTruthy();
      expect(container.textContent).toContain('This list adds 1 row to print and summary.');
      expect(container.textContent).not.toContain('В печать и сводку идут');
    } finally {
      act(() => setLocale('ru'));
    }
    expect(container.textContent).toContain('💬 Добавить заметку');
    expect(container.textContent).toContain('Н1 · с1 · Жим лёжа');
  });

  it('пустой план: RU-подсказка и реактивный EN-текст', () => {
    const { container } = render(<ArmAnnotationsPanel plan={{ weeks: [] }} lines={[]} defaultOpen />);
    expect(container.textContent).toContain('Собери план — заметки привязываются к его упражнениям.');
    try {
      act(() => setLocale('en'));
      expect(container.textContent).toContain('Build a plan — notes are linked to its exercises.');
      expect(container.textContent).toContain('Exercise notes and videos');
      expect(container.textContent).not.toContain('Собери план');
    } finally {
      act(() => setLocale('ru'));
    }
    expect(container.textContent).toContain('Собери план');
  });
});
