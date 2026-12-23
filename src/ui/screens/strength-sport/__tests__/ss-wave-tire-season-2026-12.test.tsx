/**
 * ss-wave-tire-season-2026-12.test.tsx — UI-проводка трёх входов конструктора ТА/стронг:
 * волна объёма (volumeWavePct, параметр пользователя), вес снаряда tire/sled (а не прокси)
 * и кнопка «расширить горизонт» сезона (24 → 26 нед).
 * Поведение движка здесь НЕ проверяется — только UI-контракт.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor, WM_LABEL_RU, seasonExtendTarget } from '../StrengthSportConstructor';
import { TaAuditCards } from '../TaAuditCards';
import { readFileSync } from 'fs';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-finalize.engine';
import {
  loadSeasonPlan,
  saveSeasonPlan,
} from '../../../../engines/strength-sport/strength-sport-season-planner.engine';
import { saveStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

beforeEach(() => {
  localStorage.clear();
});

describe('seasonExtendTarget', () => {
  it('сезон длиннее горизонта → фактическая длина', () => {
    // {requestedWeeks, totalWeeks}: просили 24, вышло 26 → расширяем до 26.
    expect(seasonExtendTarget({ requestedWeeks: 24, totalWeeks: 26 })).toBe(26);
  });

  it('горизонт уже покрывает сезон → кнопки нет', () => {
    expect(seasonExtendTarget({ requestedWeeks: 26, totalWeeks: 26 })).toBeNull();
    expect(seasonExtendTarget({ requestedWeeks: 24, totalWeeks: 24 })).toBeNull();
  });

  it('фактическая длина больше 52 нед → null (за пределами горизонта планировщика)', () => {
    expect(seasonExtendTarget({ requestedWeeks: 50, totalWeeks: 60 })).toBeNull();
    expect(seasonExtendTarget({ requestedWeeks: 24, totalWeeks: 60 })).toBeNull();
    expect(seasonExtendTarget(null)).toBeNull();
  });
});

describe('WM_LABEL_RU', () => {
  it('снаряды стронга подписаны как снаряд, а не как лифт', () => {
    expect(WM_LABEL_RU.tire).toBe('Покрышка (снаряд)');
    expect(WM_LABEL_RU.sled).toBe('Сани (снаряд)');
  });
});

describe('конструктор: волна объёма и снаряды', () => {
  it('шаг 1: селектор «Волна объёма» есть, выбор 10% уходит в саммари карточки', () => {
    const { container } = render(<StrengthSportConstructor />);
    // Конструктор открывается на шаге 1 (params) — карточка «Методика и волны» уже в DOM.
    expect(document.body.textContent).toContain('Режим и цель');

    const waveInput = screen.getByLabelText('Волна объёма, %') as HTMLInputElement;
    expect(waveInput.value).toBe('0');

    // Свободная амплитуда 0-20% (числовой ввод), а не список.
    fireEvent.change(waveInput, { target: { value: '10' } });

    expect((screen.getByLabelText('Волна объёма, %') as HTMLInputElement).value).toBe('10');
    expect(container.textContent).toContain('волна ±10%');
  });

  it('стронг: поля «Покрышка (снаряд)» и «Сани (снаряд)» отрисованы', () => {
    localStorage.setItem('he_strength_sport_mode', 'strongman');
    render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByText(/Далее → 2 Атлет/));

    expect(document.body.textContent).toContain('Покрышка (снаряд)');
    expect(document.body.textContent).toContain('Сани (снаряд)');
  });

  it('кнопка «Расширить горизонт» существует и зовёт widenSeasonHorizon из движка', () => {
    // Полный рендер шага «Экспорт» требует собранного плана и пройденных шагов
    // мастера — здесь проверяем саму проводку (source-guard), а поведение
    // расширения покрыто движком (widenSeasonHorizon) и юнитами seasonExtendTarget.
    const card = readFileSync('src/ui/screens/strength-sport/StrengthSportSeasonCard.tsx', 'utf8');
    const ctrl = readFileSync('src/ui/screens/strength-sport/strength-sport-season-controller.ts', 'utf8');
    const ctor = readFileSync('src/ui/screens/strength-sport/StrengthSportConstructor.tsx', 'utf8');
    const src = [ctor, ctrl, card].join('\n');
    expect(card).toContain('data-ss="season-extend"');
    expect(card).toMatch(/\{seasonExtendTo != null && \(/);
    expect(ctrl).toMatch(/widenSeasonHorizon\(seasonPlan\)/);
    // Кнопка не пересобирает сезон повторным подбором (это давало дрейф 22 → 24).
    expect(src).not.toMatch(/recommendSeasonPlan\(\{ \.\.\.seasonInputNow, weeks:/);
    // Горизонт мастера синхронизируется с принятой длиной (отдельный стейт).
    expect(ctrl).toMatch(/setSeasonHorizon\(target\)/);
    // Слайдер мезоцикла (2–16) не получает 17–52: builder молча обрезал бы до 16.
    expect(src).not.toMatch(/setWeeks\(target\)/);
  });

  it('клик по кнопке расширяет горизонт; волна гидрируется из снапшота плана', () => {
    // Настоящий план (не мок) — иначе stored-план не пройдёт проверку хранилища.
    const plan = finalizeStrengthSportPlan(
      buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 4,
        startDate: '2027-01-04',
        volumeWavePct: 10,
        workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 160, deadlift: 200 },
      } as any),
    );
    expect(saveStrengthSportPlan(plan)).toBe(true);
    const seededSeason = {
      presetId: 'year_2peak',
      presetLabel: 'Год (2 пика)',
      mode: 'weightlifting',
      totalWeeks: 26,
      requestedWeeks: 24,
      blocks: [
        { phase: 'gpp', cycleId: 'ss-ta-gpp-8', weeks: 8, title: 'GPP', targetWeeks: 8, note: '' },
        { phase: 'base', cycleId: 'ss-ta-base-8', weeks: 8, title: 'База', targetWeeks: 8, note: '' },
        { phase: 'build', cycleId: 'ss-ta-build-6', weeks: 6, title: 'Наращивание', targetWeeks: 6, note: '' },
        { phase: 'peak', cycleId: 'ss-ta-peak-4', weeks: 4, title: 'Пик', targetWeeks: 4, note: '' },
      ],
      rationale: ['Итог 26 нед (сумма длин циклов; расхождение с горизонтом — честное)'],
      warnings: ['Сезон 26 нед длиннее окна 24 нед на 2: старт не помещается — уберите блок'],
    } as any;
    expect(saveSeasonPlan(seededSeason)).toBe(true);

    render(<StrengthSportConstructor />);
    // Гидрирование: план собран с волной 10% — поле должно показывать 10.
    expect((screen.getByLabelText('Волна объёма, %') as HTMLInputElement).value).toBe('10');

    fireEvent.click(screen.getByText(/Экспорт/));
    const btn = screen.getByText(/Расширить горизонт до 26 нед/);
    fireEvent.click(btn);

    expect(document.body.textContent).toContain('Горизонт расширен: 24 → 26 нед');
    expect(loadSeasonPlan()?.requestedWeeks).toBe(26);
    expect(loadSeasonPlan()?.totalWeeks).toBe(26);
    expect(loadSeasonPlan()?.blocks.map((b) => b.cycleId)).toEqual(seededSeason.blocks.map((b: any) => b.cycleId));
    // Значение 26 видно в контроле (а не «Выбрать…»): опции добирают текущий горизонт.
    expect((screen.getByLabelText('Горизонт сезона, недель') as HTMLInputElement).value).toBe('26');
  });

  it('контрол «Горизонт сезона» 4-52: выбор 40 нед уходит в сезон, слайдер 2-16 не меняется', () => {
    const plan = finalizeStrengthSportPlan(
      buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 4,
        startDate: '2027-01-04',
        workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 160, deadlift: 200 },
      } as any),
    );
    expect(saveStrengthSportPlan(plan)).toBe(true);
    render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByText(/Экспорт/));

    // Слайдер мезоцикла остаётся в домене 2-16.
    const slider = document.querySelector('input[type="range"]') as HTMLInputElement | null;
    if (slider) {
      expect(Number(slider.min || 2)).toBeGreaterThanOrEqual(2);
      expect(Number(slider.max || 16)).toBeLessThanOrEqual(16);
    }

    fireEvent.change(screen.getByLabelText('Горизонт сезона, недель'), { target: { value: '40' } });
    fireEvent.click(screen.getByText(/Рассчитать сезон/));

    expect(loadSeasonPlan()?.requestedWeeks).toBe(40);
  });

  it('дневник попыток: старт сохраняется и сдвигает модельную вероятность', () => {
    localStorage.clear();
    const plan: any = {
      inputSnapshot: { sex: 'male', bodyweight: 85 },
      workMax: {},
      weeksData: [],
      ratioWarnings: [],
      validation: { ok: true, warnings: [], errors: [] },
    };
    render(<TaAuditCards plan={plan} />);
    expect(document.body.textContent).toContain('Дневник попыток');
    expect(document.body.textContent).toContain('нет записей — только групповая оценка');

    fireEvent.click(screen.getByText('Дневник попыток'));
    // По-попыточный ввод: по умолчанию все 3 зачётные; снимаем 2-ю и 3-ю в рывке,
    // в толчке снимаем все три.
    fireEvent.click(screen.getByLabelText('Рывок 2-я'));
    fireEvent.click(screen.getByLabelText('Рывок 3-я'));
    fireEvent.click(screen.getByLabelText('Толчок 1-я'));
    fireEvent.click(screen.getByLabelText('Толчок 2-я'));
    fireEvent.click(screen.getByLabelText('Толчок 3-я'));
    fireEvent.click(screen.getByText('+ старт'));

    const saved = JSON.parse(localStorage.getItem('he_ss_attempt_log_v1') || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].snatchMade).toBe(1);
    expect(saved[0].cleanJerkMade).toBe(0);
    expect(saved[0].snatchWins).toEqual([1, 0, 0]);
    expect(saved[0].cleanJerkWins).toEqual([0, 0, 0]);
    expect(document.body.textContent).toMatch(/личные 1\/3/);
    expect(document.body.textContent).toMatch(/личные 0\/3/);
    // После добавления старта подпись «нет записей» уходит.
    expect(document.body.textContent).not.toContain('нет записей');
  });

  it('параметры фаз/masters/категории есть в конструкторе (source-guard)', () => {
    const src = readFileSync('src/ui/screens/strength-sport/StrengthSportConstructor.tsx', 'utf8');
    expect(src).toContain('label="Фаза цикла"');
    expect(src).toContain('label="Объём masters"');
    expect(src).toContain('label="Категория IWF"');
    expect(src).toContain('femalePhaseMode');
    expect(src).toContain('mastersVolumePct');
    expect(src).toContain('wlCategoryKg');
  });

  it('волна по лифтам: контролы режима и четырёх семейств есть (source-guard)', () => {
    const src = readFileSync('src/ui/screens/strength-sport/StrengthSportConstructor.tsx', 'utf8');
    expect(src).toContain('label="Режим волны"');
    expect(src).toContain('Волна ${label}, %');
    expect(src).toContain('volumeWaveByLift');
  });

  it('по-блочные цели сезона: переключатель и поля есть (source-guard)', () => {
    const card = readFileSync('src/ui/screens/strength-sport/StrengthSportSeasonCard.tsx', 'utf8');
    const ctrl = readFileSync('src/ui/screens/strength-sport/strength-sport-season-controller.ts', 'utf8');
    expect(card).toMatch(/ariaLabel=(?:"Цели по блокам"|\{L\('Цели по блокам'\)\})/);
    expect(card).toContain('Блок ${ph.label}, нед');
    expect(ctrl).toContain('blockWeeks');
  });

  it('карточка старта показывает диски на штангу по попыткам', () => {
    const plan: any = {
      inputSnapshot: { sex: 'male', bodyweight: 85 },
      workMax: {},
      weeksData: [],
      ratioWarnings: [],
      validation: { ok: true, warnings: [], errors: [] },
      wlMeetPlan: {
        strategy: 'balanced',
        snatch: { opener: 95, second: 100, third: 105, target: 105 },
        cleanJerk: { opener: 120, second: 125, third: 130, target: 130 },
      },
    };
    render(<TaAuditCards plan={plan} />);
    fireEvent.click(screen.getByText('Соревновательный день'));
    expect(document.body.textContent).toContain('Диски на сторону');
    expect(document.body.textContent).toMatch(/рывок 95кг: 25\+10/);
  });

  it('progHash не содержит volumeWavePct (волна — форма объёма, не новый мезо)', () => {
    const src = readFileSync('src/ui/screens/strength-sport/StrengthSportConstructor.tsx', 'utf8');
    const start = src.indexOf('const progHash = progHashOf({');
    expect(start).toBeGreaterThan(0);
    const end = src.indexOf('});', start);
    expect(end).toBeGreaterThan(start);
    const block = src.slice(start, end);
    expect(block).not.toContain('volumeWavePct');
    expect(src.slice(start - 300, start)).toMatch(/volumeWavePct в хэш НЕ входит/);
  });
});
