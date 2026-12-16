/**
 * arm-annual-ui.test.tsx — перенос workMax в годовой сборке ARM:
 *  - nextArmWorkMax: второй блок без явных максимумов получает их из первого;
 *  - строка итога `data-arm="annual-workmax"` (из профиля / из предыдущего блока);
 *  - вычисленный workMax сериализуется в общий годовой план.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { buildArmBlock, nextArmWorkMax, armWorkMaxOnly, isArmWorkMaxKey } from '../../../../engines/arm/arm-annual';
import { loadAnnualTrainingPlan } from '../../../../engines/annual-training/annual-training-storage';
import { armYearWorkMaxLine, armContinuityPlan, ArmAutoConstructor } from '../ArmAutoConstructor';

const ARM_CFG: any = {
  discipline: 'armwrestling',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
};

beforeEach(() => {
  localStorage.clear();
});

describe('armWorkMaxOnly: BB-ключи не попадают в ARM', () => {
  it('оставляет ARM-мышцы/алиасы, выкидывает chest/back/legs', () => {
    const wm = armWorkMaxOnly({
      wrist_flexors: 80,
      wrist: 70,
      pron: 55,
      biceps_short: 40,
      chest: 100,
      back: 110,
      legs: 140,
      default: 82,
    } as any);
    expect(wm).toEqual({ wrist_flexors: 80, wrist: 70, pron: 55, biceps_short: 40 });
    expect(isArmWorkMaxKey('grip_pinch')).toBe(true);
    expect(isArmWorkMaxKey('chest')).toBe(false);
  });
  it('nextArmWorkMax не переносит чужие ключи, exercise-id и нули', () => {
    const inherited = nextArmWorkMax(null, { wrist_flexors: 90, chest: 100, rolling_thunder: 80, pronators: 0 });
    expect(inherited).toEqual({ wrist_flexors: 90 });
  });
});

describe('nextArmWorkMax: перенос максимумов между блоками года', () => {
  const buildFirst = () =>
    buildArmBlock(
      { blockKey: 'arm-1', weeks: 4, phase: 'base' },
      { ...ARM_CFG, workMax: { wrist_flexors: 80, pronators: 60 } },
      { level: 'intermediate' },
    );

  it('второй блок без явного workMax получает максимумы первого', () => {
    const first = buildFirst();
    const inherited = nextArmWorkMax(first.armPlan, {});
    expect(inherited.wrist_flexors).toBeGreaterThan(0);
    expect(inherited.pronators).toBeGreaterThan(0);
    // Восстановление из рабочего веса по % дня не даёт фантастический максимум.
    expect(inherited.wrist_flexors!).toBeLessThanOrEqual(160);

    const second = buildArmBlock(
      { blockKey: 'arm-2', weeks: 4, phase: 'strength' },
      { ...ARM_CFG, workMax: inherited },
      { level: 'intermediate' },
    );
    const wm2 = ((second.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(Number(wm2.wrist_flexors)).toBeGreaterThan(0);
    expect(Number(wm2.pronators)).toBeGreaterThan(0);
  });

  it('явный workMax профиля важнее; без профиля и без предыдущего блока — пусто', () => {
    const first = buildFirst();
    const explicit = { wrist_flexors: 100 };
    const inherited = nextArmWorkMax(first.armPlan, {});
    expect(nextArmWorkMax(first.armPlan, explicit)).toEqual({ ...inherited, wrist_flexors: 100 });
    expect(nextArmWorkMax(null, {})).toEqual({});
    expect(nextArmWorkMax(null)).toEqual({});
    expect(nextArmWorkMax(first.armPlan, { wrist_flexors: 0 })).not.toEqual({});
  });
});

describe('armContinuityPlan: чужой/старый план не подменяет веса', () => {
  const plan = (extra: any = {}) => JSON.stringify({ weeks: [{ sessions: [] }], discipline: 'armwrestling', ...extra });
  const today = new Date('2026-12-01T00:00:00Z');
  it('свой свежий план принимается (в т.ч. обёрнутый в .plan)', () => {
    expect(armContinuityPlan({ raw: plan(), discipline: 'armwrestling', today }).reason).toBe('ok');
    expect(armContinuityPlan({ raw: JSON.stringify({ plan: { weeks: [{ sessions: [] }] } }), today }).reason).toBe(
      'ok',
    );
  });
  it('другая дисциплина — пропуск', () => {
    const r = armContinuityPlan({ raw: plan(), discipline: 'armlifting', today });
    expect(r.plan).toBeNull();
    expect(r.reason).toBe('discipline');
  });
  it('план старше 120 дней — пропуск; свежий — ок', () => {
    const old = armContinuityPlan({ raw: plan(), discipline: 'armwrestling', builtAt: '2026-06-01', today });
    expect(old.reason).toBe('age');
    const fresh = armContinuityPlan({ raw: plan(), discipline: 'armwrestling', builtAt: '2026-11-20', today });
    expect(fresh.reason).toBe('ok');
  });
  it('legacy без дисциплины/даты и битый JSON — без исключения', () => {
    expect(armContinuityPlan({ raw: plan({ discipline: undefined }), discipline: 'hybrid', today }).reason).toBe('ok');
    expect(armContinuityPlan({ raw: '{oops', today }).reason).toBe('parse');
    expect(armContinuityPlan({ raw: null, today }).reason).toBe('empty');
  });
});

describe('armYearWorkMaxLine: строка итога года', () => {
  it('перенос из предыдущего блока — до 3 мышц с русскими подписями', () => {
    const line = armYearWorkMaxLine({ wrist_flexors: 95, pronators: 70, supinators: 55, grip_support: 80 }, 'prev');
    expect(line).toBe('WorkMax из предыдущего блока: Сгибатели кисти (cup) 95 кг, Пронаторы 70 кг, Супинаторы 55 кг');
  });

  it('профиль и отсутствие данных — без выдуманных килограммов', () => {
    expect(armYearWorkMaxLine({ wrist_flexors: 80 }, 'profile')).toBe(
      'WorkMax: явный/из профиля · Сгибатели кисти (cup) 80 кг',
    );
    expect(armYearWorkMaxLine({}, 'profile')).toBe('WorkMax: явный/из профиля');
    expect(armYearWorkMaxLine({}, 'none')).toBe('WorkMax: не задан');
    expect(armYearWorkMaxLine({ wrist_flexors: 0 }, 'none')).toBe('WorkMax: не задан');
    expect(armYearWorkMaxLine({}, 'prev')).toBe('WorkMax: не задан');
    // BB-ключи не печатаются как максимумы ARM (live-аудит 2026-12).
    expect(armYearWorkMaxLine({ wrist_flexors: 80, chest: 100, back: 110, legs: 140 }, 'prev')).toBe(
      'WorkMax из предыдущего блока: Сгибатели кисти (cup) 80 кг',
    );
  });

  it('mixed (явные + перенос) — отдельная честная подпись', () => {
    expect(armYearWorkMaxLine({ wrist_flexors: 95, pronators: 60, chest: 100 }, 'mixed')).toBe(
      'WorkMax: явный/из профиля + перенос из прошлого блока · Сгибатели кисти (cup) 95 кг, Пронаторы 60 кг',
    );
    expect(armYearWorkMaxLine({}, 'mixed')).toBe('WorkMax: явный/из профиля + перенос из прошлого блока');
  });
});

describe('ArmAutoConstructor: год показывает workMax и пишет его в план', () => {
  it('строка annual-workmax рендерится, перенос сериализуется в annual-plan', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: { training: { workMax: { wrist_flexors: 80, pronators: 60 } } },
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    fireEvent.click(screen.getByText('🗓 Собрать год'));
    await screen.findByText('🗓 Год собран', { exact: false });

    const rows = document.querySelectorAll('[data-arm="annual-workmax"]');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].textContent).toContain('WorkMax: явный/из профиля');
    expect(rows[0].textContent).toContain('Сгибатели кисти (cup) 80 кг');

    const stored = loadAnnualTrainingPlan();
    expect(stored, 'общий годовой план записан').toBeTruthy();
    const armBlocks = stored!.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(armBlocks.length).toBeGreaterThan(0);
    const wm = (armBlocks[0].config as any)?.workMax as Record<string, number> | undefined;
    expect(wm?.wrist_flexors).toBe(80);
    expect(wm?.pronators).toBe(60);
  }, 90000);

  it('source-guard: переполнение localStorage в шаге года — честный текст, не успех', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');
    expect(src).toContain('he-annual-plan-quota-error');
    expect(src).toContain('НЕ сохранён: переполнение localStorage');
  });
});
