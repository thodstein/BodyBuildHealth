/**
 * arm-constructor-wave10-2026-12.test.tsx — wave 10 (ARM-конструктор):
 *  - карточка «🏋️ Зал и поездки» (hook="gym-profile") в шаге «Сплит и цикл»:
 *    профили full_gym/home_minimal/travel, сводка доступности (gym-fit),
 *    адаптация выбранной недели (gym-adapt-week) с заметками и flash;
 *  - SFR-подсказки замен в редакторе упражнения (data-arm="swap-sfr"),
 *    кандидаты отсортированы по Tier/SFR (swapCandidatesFor).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor, swapCandidatesFor } from '../ArmAutoConstructor';
import { armExerciseQuality } from '../../../../engines/arm/arm-exercise-quality';
import { armExerciseAllowedForProfile } from '../../../../engines/arm/arm-gym-profiles';
import { ARM_EXERCISES } from '../../../../core/exercise-catalog-arm';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

function flashText(): string {
  return document.querySelector('[data-arm="msg"]')?.textContent || '';
}

function storedPlan(): any {
  const raw = localStorage.getItem('he_arm_last_plan') || '{}';
  const parsed = JSON.parse(raw);
  return parsed.plan || parsed;
}

function fitNumbers(container: HTMLElement): { avail: number; total: number; text: string } {
  const el = container.querySelector('[data-arm="gym-fit"]');
  expect(el, 'gym-fit').toBeTruthy();
  const text = el!.textContent || '';
  const m = /Доступно (\d+)\/(\d+)/.exec(text);
  expect(m, text).toBeTruthy();
  return { avail: Number(m![1]), total: Number(m![2]), text };
}

function catalogForExercise(ex: any): any {
  if (ex?.exerciseId) {
    const byId = (ARM_EXERCISES as any[]).find((e) => e.id === ex.exerciseId);
    if (byId) return byId;
  }
  return (ARM_EXERCISES as any[]).find((e) => e.name === ex?.name) || null;
}

describe('ARM wave 10: source-guard', () => {
  it('профили зала/поездок, адаптация недели и SFR-подсказки подключены', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-gym-profiles'");
    expect(SRC).toContain('ARM_GYM_PROFILES');
    expect(SRC).toContain('armGymProfileOrDefault(gymProfileId)');
    expect(SRC).toContain('summarizeArmGymFit(viewPlan, gymProfileId)');
    expect(SRC).toContain('buildArmTravelWeek(viewPlan, weekSel, gymProfileId)');
    // Wave 11: профиль персистится (ленивое чтение ключа), дефолт — full_gym при битом значении.
    expect(SRC).toContain('ARM_GYM_PROFILE_KEY');
    expect(SRC).toContain('armGymProfile(raw)');
    expect(SRC).toContain(": 'full_gym';");
    expect(SRC).toContain('hook="gym-profile"');
    expect(SRC).toContain("title={armL('🏋️ Зал и поездки')}");
    expect(SRC).toContain('data-arm="gym-fit"');
    expect(SRC).toContain('data-arm="gym-adapt-week"');
    expect(SRC).toContain('data-arm="gym-adapt-notes"');
    expect(SRC).toContain('data-arm={`gym-profile-${p.id}`}');
    expect(SRC).toContain('gym-profile-${p.id}');
    expect(SRC).toContain('data-arm="swap-sfr"');
    expect(SRC).toContain('sortSwapCandidatesByQuality');
    expect(SRC).toContain('armExerciseQuality(c.id)');
    expect(SRC).toContain('Tier ${q.tier}');
    expect(SRC).toContain('SFR ${q.sfr}/5');
  });
});

describe('ARM wave 10: сортировка замен по эвристике SFR/Tier', () => {
  it('кандидаты cup_iso отсортированы Tier S→A→B→C, SFR↓, имя; без себя', () => {
    const cands = swapCandidatesFor({
      exerciseId: 'wrist_curl_bb',
      name: 'Сгибание кисти со штангой',
      muscle: 'wrist_flexors',
      substitutionGroup: 'cup_iso',
    });
    expect(cands.length).toBeGreaterThanOrEqual(2);
    expect(cands.some((c) => c.id === 'wrist_curl_bb')).toBe(false);
    const rank: Record<string, number> = { S: 0, A: 1, B: 2, C: 3 };
    const keys = cands.map((c) => {
      const q = armExerciseQuality(c.id);
      expect(q, `качество ${c.id}`).toBeTruthy();
      return { tier: rank[q!.tier] ?? 9, sfr: q!.sfr, name: c.name, id: c.id };
    });
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1];
      const b = keys[i];
      const cmp =
        a.tier !== b.tier
          ? a.tier - b.tier
          : a.sfr !== b.sfr
            ? b.sfr - a.sfr
            : a.name < b.name
              ? -1
              : a.name > b.name
                ? 1
                : a.id < b.id
                  ? -1
                  : a.id > b.id
                    ? 1
                    : 0;
      expect(cmp, `${a.name} (${a.tier}/${a.sfr}) <= ${b.name} (${b.tier}/${b.sfr})`).toBeLessThanOrEqual(0);
    }
  });
});

describe('ARM wave 10: карточка «Зал и поездки» + SFR-подсказки в конструкторе', () => {
  it('до сборки — подсказка; после сборки — fit, адаптация недели, повторное нажатие и SFR в редакторе', async () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Зал и поездки/);

    // Профили и пустое состояние до сборки плана.
    expect(container.querySelector('[data-arm="gym-profile-full_gym"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="gym-profile-home_minimal"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="gym-profile-travel"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="gym-profile-full_gym"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-arm="gym-no-plan"]')?.textContent || '').toContain('План ещё не собран');
    expect(container.querySelector('[data-arm="gym-fit"]')).toBeNull();
    expect(container.querySelector('[data-arm="gym-adapt-week"]')).toBeNull();

    // Сборка плана (дефолтные параметры: intermediate, armwrestling, 8 нед).
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 90000 });

    // SFR-подсказки в редакторе первого упражнения.
    const toggle = screen.getAllByRole('button', { name: /Править / })[0];
    expect(toggle).toBeTruthy();
    fireEvent.click(toggle);
    const sfrEl = container.querySelector('[data-arm="swap-sfr"]');
    expect(sfrEl, 'swap-sfr').toBeTruthy();
    const sfrText = sfrEl!.textContent || '';
    expect(sfrText).toContain('SFR');
    expect(sfrText).toContain('Tier');
    expect(sfrText).toContain('/5');
    expect(container.querySelector('[data-arm="swap-meta"]')).toBeTruthy();
    fireEvent.click(toggle);

    // Возвращаемся в шаг «Сплит и цикл», открываем карточку зала/поездок.
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Зал и поездки/);

    const fitFull = fitNumbers(container);
    expect(fitFull.total).toBeGreaterThan(0);
    expect(fitFull.avail).toBe(fitFull.total);
    expect(fitFull.text).toContain('замены: 0');
    expect(container.querySelector('[data-arm="gym-adapt-week"]')).toBeNull();

    // Дом/минимум: часть упражнений недоступна, появляется кнопка адаптации.
    fireEvent.click(container.querySelector('[data-arm="gym-profile-home_minimal"]')!);
    const fitHome = fitNumbers(container);
    expect(fitHome.avail).toBeLessThan(fitHome.total);
    expect(fitHome.text).toContain('недоступно:');
    expect(container.querySelector('[data-arm="gym-unavailable"]')?.textContent || '').toContain('Недоступно:');
    expect(container.querySelector('[data-arm="gym-adapt-week"]')).toBeTruthy();

    // Поездка/отель: доступных не больше, чем дома; кнопка адаптации недели 1.
    fireEvent.click(container.querySelector('[data-arm="gym-profile-travel"]')!);
    const fitTravel = fitNumbers(container);
    expect(fitTravel.avail).toBeLessThanOrEqual(fitHome.avail);
    expect(fitTravel.avail).toBeLessThan(fitTravel.total);
    expect(fitTravel.text).toMatch(/замены: \d+/);
    const adaptBtn = container.querySelector<HTMLButtonElement>('[data-arm="gym-adapt-week"]');
    expect(adaptBtn).toBeTruthy();
    expect(adaptBtn!.textContent || '').toContain('Адаптировать неделю 1');

    const beforePlan = storedPlan();
    expect(Array.isArray(beforePlan.weeks)).toBe(true);
    expect(beforePlan.weeks.length).toBeGreaterThan(1);
    const beforeWeek1Count = (beforePlan.weeks[0].sessions || []).reduce(
      (n: number, s: any) => n + (s.exercises || []).length,
      0,
    );
    const beforeOtherWeeks = JSON.stringify(beforePlan.weeks.slice(1));

    fireEvent.click(adaptBtn!);

    // Flash и заметки честные; применены замены/снятия.
    const flash = flashText();
    expect(flash).toContain('Поездка/отель');
    expect(flash).toContain('адаптирована');
    const m = /замен: (\d+), снято: (\d+)/.exec(flash);
    expect(m, flash).toBeTruthy();
    const changed = Number(m![1]);
    const removed = Number(m![2]);
    expect(changed + removed).toBeGreaterThan(0);
    const notes = container.querySelector('[data-arm="gym-adapt-notes"]')?.textContent || '';
    expect(notes).toContain('Замена по доступному оборудованию');
    expect(notes).toContain('пересчитайте');

    const afterPlan = storedPlan();
    const afterWeek1 = afterPlan.weeks[0];
    const afterWeek1Ex: any[] = [];
    for (const sess of afterWeek1.sessions || []) for (const ex of sess.exercises || []) afterWeek1Ex.push(ex);
    expect(afterWeek1Ex.length).toBe(beforeWeek1Count - removed);
    expect(JSON.stringify(afterPlan.weeks[0])).not.toBe(JSON.stringify(beforePlan.weeks[0]));
    // Остальные недели не тронуты.
    expect(JSON.stringify(afterPlan.weeks.slice(1))).toBe(beforeOtherWeeks);
    // Все оставшиеся упражнения недели 1 доступны в профиле «Поездка/отель».
    expect(afterWeek1Ex.length).toBeGreaterThan(0);
    for (const ex of afterWeek1Ex) {
      const cat = catalogForExercise(ex);
      expect(cat, `каталог для ${ex.name}`).toBeTruthy();
      expect(armExerciseAllowedForProfile(cat.id, 'travel'), `${ex.name} доступно в поездке`).toBe(true);
      if (Array.isArray(ex.workSets)) expect(ex.workSets.length).toBe(ex.sets);
    }
    // Сводка обновилась: доступных в плане стало больше.
    const fitAfter = fitNumbers(container);
    expect(fitAfter.avail).toBeGreaterThan(fitTravel.avail);
    // Снятые без замены упражнения уменьшают общее число упражнений плана;
    // адаптирована только неделя 1 → доступных становится ровно на changed больше
    // (остальные недели до своей адаптации остаются недоступными).
    expect(fitAfter.total).toBe(fitTravel.total - removed);
    expect(fitAfter.avail).toBe(fitTravel.avail + changed);

    // Повторная адаптация той же недели: изменений нет.
    const adaptAgain = container.querySelector<HTMLButtonElement>('[data-arm="gym-adapt-week"]');
    expect(adaptAgain).toBeTruthy();
    fireEvent.click(adaptAgain!);
    expect(flashText()).toContain('изменений нет');
    expect(container.querySelector('[data-arm="gym-adapt-notes"]')?.textContent || '').toContain('уже доступна');
  }, 120000);

  it('правка в другой неделе переживает адаптацию выбранной недели (база — viewPlan)', async () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 90000 });

    const pill = (n: number) =>
      Array.from(document.querySelectorAll('[data-arm="week-pills"] button')).find((b) =>
        (b.getAttribute('aria-label') || '').startsWith(`Неделя ${n},`),
      ) as HTMLButtonElement | undefined;
    fireEvent.click(pill(2)!);
    const editBtn = screen.getAllByRole('button', { name: /Править / })[0] as HTMLButtonElement;
    fireEvent.click(editBtn);
    const name = (editBtn.getAttribute('aria-label') || '').replace(/^Править\s+/, '');
    const setsInput = screen.getByLabelText(`Сеты ${name}`) as HTMLInputElement;
    const oldSets = Number(setsInput.value);
    const newSets = oldSets === 5 ? 6 : 5;
    fireEvent.change(setsInput, { target: { value: String(newSets) } });
    fireEvent.click(editBtn);

    const before = storedPlan();
    expect(before.weeks.length).toBeGreaterThan(1);
    const week2Before = JSON.stringify(before.weeks[1]);
    const hasEdited = (week: any) =>
      (week.sessions || []).some((s: any) =>
        (s.exercises || []).some((ex: any) => ex.name === name && ex.sets === newSets),
      );
    expect(hasEdited(before.weeks[1]), 'правка недели 2 сохранена до адаптации').toBe(true);

    // Неделя 1 выбирается для адаптации; правка недели 2 должна уцелеть.
    fireEvent.click(pill(1)!);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Зал и поездки/);
    fireEvent.click(container.querySelector('[data-arm="gym-profile-travel"]')!);
    const adaptBtn = container.querySelector<HTMLButtonElement>('[data-arm="gym-adapt-week"]');
    expect(adaptBtn, 'кнопка адаптации недели 1').toBeTruthy();
    fireEvent.click(adaptBtn!);

    const after = storedPlan();
    expect(JSON.stringify(after.weeks[1]), 'правка недели 2 не потеряна').toBe(week2Before);
    expect(hasEdited(after.weeks[1])).toBe(true);
  }, 120000);
});
