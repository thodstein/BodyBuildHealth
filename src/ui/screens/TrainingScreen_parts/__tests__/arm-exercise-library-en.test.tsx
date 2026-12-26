/**
 * arm-exercise-library-en.test.tsx — P0-4: полная EN-локализация каталога ARM
 * (167 упражнений): данные arm-exercises-en, why/instruction/quality EN с
 * прежним RU-дефолтом, реактивная библиотека ArmExerciseLibraryV2 и поиск
 * одновременно по RU и EN.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { ARM_EXERCISES } from '../../../../core/exercise-catalog-arm';
import {
  ARM_EXERCISES_EN,
  armExerciseEn,
  armExerciseName,
  armExerciseTargetMuscle,
  type ArmExerciseEnFields,
} from '../../../../engines/arm/arm-exercises-en';
import { armExerciseWhy } from '../../../../engines/arm/arm-exercise-why';
import { armExerciseInstruction } from '../../../../engines/arm/arm-exercise-instructions';
import { armExerciseQuality, armExerciseQualityLine } from '../../../../engines/arm/arm-exercise-quality';
import { ArmExerciseLibraryV2 } from '../arm-exercise-library-v2';

const CYR_RE = /[А-Яа-яЁё]/;
const PLACEHOLDER_RE = /TODO|FIXME|TBD|\bundefined\b|\bnull\b|\[object Object\]/;
const RAW_TOKEN_RE = /\b(?:wrist_curl|cup_iso|side_press|grip_tool|jointStress|fatigueCost|project_method)\b/;

const norm = (el: Element | null | undefined) =>
  String(el?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

describe('arm-exercises-en: 167 упражнений и RU-фолбэк', () => {
  it('все 167 id каталога имеют непустые EN name/targetMuscle/technique/comments', () => {
    expect(ARM_EXERCISES).toHaveLength(167);
    const ids = ARM_EXERCISES.map((e) => e.id);
    const enIds = Object.keys(ARM_EXERCISES_EN);
    expect(enIds).toHaveLength(167);
    expect([...enIds].sort()).toEqual([...ids].sort());
    for (const id of ids) {
      const en = armExerciseEn(id);
      expect(en, id).not.toBeNull();
      for (const field of ['name', 'targetMuscle', 'technique', 'comments'] as const) {
        const value = String(en![field] || '').trim();
        expect(value.length, `${id}.${field}`).toBeGreaterThan(0);
        expect(PLACEHOLDER_RE.test(value), `${id}.${field}: placeholder`).toBe(false);
        expect(CYR_RE.test(value), `${id}.${field}: no cyrillic`).toBe(false);
        expect(/[A-Za-z]/.test(value), `${id}.${field}: latin`).toBe(true);
      }
    }
    expect(armExerciseEn('unknown_id_xyz')).toBeNull();
  });

  it('RU-дефолт прежний; EN при locale=en; RU-фолбэк из каталога при отсутствии EN', () => {
    expect(armExerciseName('wrist_curl_bb')).toBe('Сгибание кисти со штангой');
    expect(armExerciseName('wrist_curl_bb', 'ru')).toBe('Сгибание кисти со штангой');
    expect(armExerciseTargetMuscle('wrist_curl_bb', 'ru')).toBe('Сгибатели кисти');
    expect(armExerciseName('wrist_curl_bb', 'en')).toBe('Wrist curl with barbell');
    expect(armExerciseTargetMuscle('wrist_curl_bb', 'en')).toBe('Wrist flexors');
    expect(armExerciseName('wrist_curl_belt', 'ru')).toBe('Сгибание кисти через ремень (пояс)');
    expect(armExerciseName('wrist_curl_belt', 'en')).toBe('Wrist curl through a strap (belt)');

    const saved = ARM_EXERCISES_EN.wrist_curl_bb;
    delete (ARM_EXERCISES_EN as Record<string, ArmExerciseEnFields>).wrist_curl_bb;
    try {
      expect(armExerciseName('wrist_curl_bb', 'en')).toBe('Сгибание кисти со штангой');
      expect(armExerciseTargetMuscle('wrist_curl_bb', 'en')).toBe('Сгибатели кисти');
      expect(armExerciseEn('wrist_curl_bb')).toBeNull();
    } finally {
      (ARM_EXERCISES_EN as Record<string, ArmExerciseEnFields>).wrist_curl_bb = saved;
    }
    expect(armExerciseName('unknown_id_xyz', 'en')).toBe('');
    expect(armExerciseTargetMuscle('unknown_id_xyz', 'en')).toBe('');
  });
});

describe('armExerciseWhy: EN-вывод для всех 167 и прежний RU-дефолт', () => {
  it('RU-дефолт не изменился', () => {
    const belt = armExerciseWhy('wrist_curl_belt')!;
    expect(belt.tempo).toBe('пауза 1 с · пиковое сокращение · растянутая фаза');
    expect(belt.peak).toBe('пиковое сокращение');
    expect(belt.stretch).toBe('растянутая фаза');
    expect(belt.progression).toContain('RIR 1–2');
    expect(armExerciseWhy('wrist_curl_bb')!.what).toBe('Сгибатели кисти и сила хвата в сгибании — база cup');
    expect(armExerciseWhy('wrist_curl_bb')!.why.toLowerCase()).toContain('топролла');
    expect(armExerciseWhy('rolling_thunder')!.why).toContain('Rolling Thunder');
    expect(armExerciseWhy('wrist_ext_bb')!.tempo).toBe('пауза 1 с');
    expect(armExerciseWhy('wrist_roller')!.tempo).toBe('без паузы');
    expect(armExerciseWhy('unknown_id_xyz')).toBeNull();
  });

  it('EN what/why/mistakes/source/cues/tempo/progression непустые и без кириллицы', () => {
    for (const ex of ARM_EXERCISES) {
      const w = armExerciseWhy(ex.id, 'en');
      expect(w, ex.id).not.toBeNull();
      for (const field of ['what', 'why', 'mistakes', 'source', 'tempo', 'progression'] as const) {
        const value = String(w![field] || '').trim();
        expect(value.length, `${ex.id}.${field}`).toBeGreaterThan(0);
        expect(PLACEHOLDER_RE.test(value), `${ex.id}.${field}: placeholder`).toBe(false);
        expect(CYR_RE.test(value), `${ex.id}.${field}: no cyrillic`).toBe(false);
      }
      expect(w!.cues.length, ex.id).toBeGreaterThanOrEqual(2);
      expect(w!.cues.length, ex.id).toBeLessThanOrEqual(5);
      for (const cue of w!.cues) {
        expect(cue.trim().length, `${ex.id}.cue`).toBeGreaterThan(0);
        expect(CYR_RE.test(cue), `${ex.id}.cue: no cyrillic`).toBe(false);
      }
      if (w!.peak) expect(w!.peak, ex.id).toBe('peak contraction');
      if (w!.stretch) expect(w!.stretch, ex.id).toBe('stretched phase');
    }
    const belt = armExerciseWhy('wrist_curl_belt', 'en')!;
    expect(belt.tempo).toBe('pause 1 s · peak contraction · stretched phase');
    expect(belt.peak).toBe('peak contraction');
    expect(belt.stretch).toBe('stretched phase');
    expect(armExerciseWhy('wrist_ext_bb', 'en')!.tempo).toBe('pause 1 s');
    expect(armExerciseWhy('wrist_roller', 'en')!.tempo).toBe('no pause');
    expect(armExerciseWhy('wrist_curl_bb', 'en')!.why).toContain('cup');
    expect(armExerciseWhy('rolling_thunder', 'en')!.why).toContain('Rolling Thunder');
    expect(armExerciseWhy('incline_curl_db', 'en')!.source).toContain('PMID 37559762');
    expect(armExerciseWhy('incline_curl_db', 'en')!.source).toContain('ARM catalog / practice');
    expect(armExerciseWhy('supination_cable', 'en')!.source).toContain('PMID 42741895');
    expect(armExerciseWhy('supination_cable', 'en')!.source).toContain('doi:10.3390/app16020713');
    expect(armExerciseWhy('supination_cable', 'en')!.source).toContain('ARM catalog / practice');
    expect(armExerciseWhy('unknown_id_xyz', 'en')).toBeNull();
  });
});

describe('armExerciseInstruction: EN-инструкции для всех 167 и прежний RU-дефолт', () => {
  it('RU-дефолт не изменился', () => {
    const ru = armExerciseInstruction('wrist_curl_bb')!;
    expect(ru.setup).toContain('Снаряд: штанга. Исходное положение:');
    expect(ru.execution).toContain('Выполнить «Сгибание кисти со штангой»');
    expect(ru.alternatives.join(' | ')).toContain('(wrist_curl_belt)');
    expect(ru.safety.join(' ')).toContain('врач');
    expect(ru.source).toBe('каталог ARM / практика');
    expect(armExerciseInstruction('unknown_id_xyz')).toBeNull();
  });

  it('EN setup/execution/breathing/cues/mistakes/safety/alternatives/rest/tempo/source для всех 167', () => {
    for (const ex of ARM_EXERCISES) {
      const inst = armExerciseInstruction(ex.id, 'en');
      expect(inst, ex.id).not.toBeNull();
      expect(inst!.id).toBe(ex.id);
      for (const field of ['setup', 'execution', 'breathing', 'rest', 'tempo', 'source'] as const) {
        const value = String(inst![field] || '').trim();
        expect(value.length, `${ex.id}.${field}`).toBeGreaterThan(0);
        expect(PLACEHOLDER_RE.test(value), `${ex.id}.${field}: placeholder`).toBe(false);
        expect(CYR_RE.test(value), `${ex.id}.${field}: no cyrillic`).toBe(false);
      }
      for (const listField of ['cues', 'mistakes', 'safety', 'alternatives'] as const) {
        const list = inst![listField];
        expect(Array.isArray(list), `${ex.id}.${listField}`).toBe(true);
        expect(list.length, `${ex.id}.${listField}.length`).toBeGreaterThanOrEqual(1);
        for (const item of list) {
          expect(item.trim().length, `${ex.id}.${listField}.item`).toBeGreaterThan(0);
          expect(CYR_RE.test(item), `${ex.id}.${listField}: no cyrillic`).toBe(false);
        }
      }
      expect(inst!.cues.length, `${ex.id}.cues`).toBeGreaterThanOrEqual(2);
      expect(inst!.cues.length, `${ex.id}.cues`).toBeLessThanOrEqual(5);
      expect(
        inst!.safety.some((s) => /pain|doctor/i.test(s)),
        `${ex.id}: pain/doctor rule`,
      ).toBe(true);
      expect(['practice', 'heuristic', 'project_method'], `${ex.id}.evidence`).toContain(inst!.evidence);
      const displayed = JSON.stringify({
        setup: inst!.setup,
        execution: inst!.execution,
        breathing: inst!.breathing,
        cues: inst!.cues,
        mistakes: inst!.mistakes,
        safety: inst!.safety,
        alternatives: inst!.alternatives,
        rest: inst!.rest,
        tempo: inst!.tempo,
        source: inst!.source,
      });
      expect(/_/.test(displayed), `${ex.id}: raw enum/id in EN text`).toBe(false);
      expect(PLACEHOLDER_RE.test(displayed), `${ex.id}: displayed placeholder`).toBe(false);
    }
    const en = armExerciseInstruction('wrist_curl_bb', 'en')!;
    expect(en.setup).toContain('Equipment: barbell. Starting position:');
    expect(en.execution).toContain('Perform "Wrist curl with barbell" for "Wrist flexors"');
    expect(en.rest).toContain('Rest 45–60 s between sets');
    expect(en.source).toBe('ARM catalog / practice');
    expect(en.evidence).toBe('project_method');
    expect(en.alternatives).toContain('Wrist curl through a strap (belt)');
    expect(en.safety[en.safety.length - 1]).toContain('sharp pain');
    expect(en.safety[en.safety.length - 1]).toMatch(/doctor/i);
  });
});

describe('armExerciseQuality: EN-профиль для всех 167 и прежний RU-дефолт', () => {
  it('RU-дефолт не изменился', () => {
    const ru = armExerciseQuality('wrist_curl_bb')!;
    expect(ru.sfr).toBe(4);
    expect(ru.tier).toBe('S');
    expect(ru.rationale).toContain('Эвристика каталога ARM');
    expect(ru.rationale).toContain('пик +1');
    expect(armExerciseQualityLine(ru)).toContain('суставы: низкий');
    expect(armExerciseQualityLine(ru)).toContain('стол: прямое');
    expect(armExerciseQuality('unknown_row_xyz')).toBeNull();
  });

  it('EN rationale/name/muscle/equipment/source; tier/SFR/числа совпадают с RU', () => {
    for (const ex of ARM_EXERCISES) {
      const qRu = armExerciseQuality(ex.id)!;
      const qEn = armExerciseQuality(ex.id, 'en');
      expect(qEn, ex.id).not.toBeNull();
      expect(qEn!.tier, ex.id).toBe(qRu.tier);
      expect(qEn!.sfr, ex.id).toBe(qRu.sfr);
      expect(qEn!.jointStress, ex.id).toBe(qRu.jointStress);
      expect(qEn!.technicalDemand, ex.id).toBe(qRu.technicalDemand);
      expect(qEn!.tableTransfer, ex.id).toBe(qRu.tableTransfer);
      expect(qEn!.name, ex.id).toBe(armExerciseName(ex.id, 'en'));
      expect(qEn!.muscle, ex.id).toBe(armExerciseTargetMuscle(ex.id, 'en'));
      expect(qEn!.equipment.trim().length, ex.id).toBeGreaterThan(0);
      expect(/_/.test(qEn!.equipment), `${ex.id}: equipment raw enum`).toBe(false);
      expect(qEn!.rationale).toContain('ARM catalog heuristic');
      expect(CYR_RE.test(qEn!.rationale), `${ex.id}: rationale cyr`).toBe(false);
      expect(CYR_RE.test(qEn!.name), `${ex.id}: name cyr`).toBe(false);
      expect(CYR_RE.test(qEn!.muscle), `${ex.id}: muscle cyr`).toBe(false);
      expect(CYR_RE.test(qEn!.equipment), `${ex.id}: equipment cyr`).toBe(false);
      expect(/_/.test(qEn!.rationale), `${ex.id}: raw enum in rationale`).toBe(false);
      expect(qEn!.source).toContain('practice/heuristic');
      expect(qEn!.source).toContain('not a medical norm');
      expect(qEn!.source).not.toContain('не медицинская норма');
    }
    const en = armExerciseQuality('wrist_curl_bb', 'en')!;
    expect(en.equipment).toBe('barbell');
    expect(en.rationale).toContain('peak +1');
    expect(en.rationale).toContain('stretched phase +1');
    expect(en.rationale).toContain('tier S');
    const line = armExerciseQualityLine(en, 'en');
    expect(line).toContain('SFR 4/5');
    expect(line).toContain('Tier S');
    expect(line).toContain('joints: low');
    expect(line).toContain('table: direct');
    expect(line).toContain('heuristic');
    expect(CYR_RE.test(line)).toBe(false);
  });
});

describe('ArmExerciseLibraryV2: RU-дефолт и реактивный EN', () => {
  it('RU по умолчанию: прежние названия, why/инструкция/качество и поиск по RU', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(167);
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')[1].textContent).toContain(
      'Сгибание кисти со штангой',
    );

    const search = screen.getByLabelText('Поиск по упражнениям ARM') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Сгибание кисти со штангой' } });
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(1);
    const card = container.querySelector('[data-arm="v2-exercise-card"]') as HTMLElement;
    expect(norm(card.querySelector('.av2-exercise-card-name'))).toBe('Сгибание кисти со штангой');
    expect(card.textContent).toContain('Сгибатели кисти');
    fireEvent.click(card);

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Техника выполнения');
    expect(dialog.textContent).toContain('Исходное положение:');
    expect(dialog.textContent).toContain('Снаряд: штанга.');
    expect(dialog.textContent).toContain('Сгибатели кисти и сила хвата в сгибании — база cup');
    expect(dialog.textContent).toContain('Эвристика каталога ARM');
    expect(dialog.textContent).not.toContain('How to perform');
    expect(PLACEHOLDER_RE.test(dialog.textContent || '')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Понятно' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('EN: карточки и шит показывают EN name/target/why/instruction/quality; возврат на RU реактивен', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');

    act(() => setLocale('en'));
    try {
      expect(norm(container.querySelector('.av2-title'))).toBe('ARM exercises · 167');
      const firstCard = container.querySelector('[data-arm="v2-exercise-card"]') as HTMLElement;
      expect(norm(firstCard.querySelector('.av2-exercise-card-name'))).toBe('Wrist curl through a strap (belt)');
      expect(firstCard.textContent).toContain('Wrist flexors (cup)');
      expect(firstCard.textContent).not.toContain('Сгибание кисти через ремень');
      expect(firstCard.textContent).not.toMatch(CYR_RE);

      const search = screen.getByLabelText('Search ARM exercises') as HTMLInputElement;
      fireEvent.change(search, { target: { value: 'Wrist curl with barbell' } });
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe(
        'Showing: 1 of 167 · query "Wrist curl with barbell"',
      );
      const card = container.querySelector('[data-arm="v2-exercise-card"]') as HTMLElement;
      expect(norm(card.querySelector('.av2-exercise-card-name'))).toBe('Wrist curl with barbell');
      expect(norm(card.querySelector('.av2-exercise-why'))).toBe(
        'Main cup-vector volume for the toproll and wrist defense',
      );
      fireEvent.click(card);

      const dialog = screen.getByRole('dialog');
      expect(norm(dialog.querySelector('h2'))).toBe('Wrist curl with barbell');
      expect(dialog.textContent).toContain('How to perform');
      expect(dialog.textContent).not.toContain('Техника выполнения');
      expect(dialog.textContent).not.toContain('Что развивает');
      expect(dialog.textContent).not.toContain('Зачем в ARM');
      expect(dialog.textContent).toContain('Wrist flexors and curling grip strength — the cup base');
      expect(dialog.textContent).toContain('Main cup-vector volume for the toproll and wrist defense');
      expect(dialog.textContent).toContain(
        'Cheating with the torso and forearm, partial range, wrist collapsing into extension',
      );

      const instruction = dialog.querySelector('[data-arm="ex-instruction"]')!;
      expect(instruction.textContent).toContain(
        'Equipment: barbell. Starting position: Forearm on the bench, wrist hanging off. Curl toward yourself.',
      );
      expect(instruction.textContent).toContain('Perform "Wrist curl with barbell" for "Wrist flexors"');
      expect(instruction.textContent).toContain('Rest 45–60 s between sets');
      expect(instruction.textContent).toContain(
        'Tempo/emphasis: pause 1 s · peak contraction · stretched phase; pause 1 s; catalog flags: peak contraction · stretched phase.',
      );
      expect(instruction.textContent).toContain('Forearm on the bench');
      expect(instruction.textContent).toContain('Curl toward yourself');
      expect(instruction.textContent).toContain('Wrist curl through a strap (belt)');
      expect(instruction.textContent).toContain('sharp pain');
      expect(instruction.textContent).toMatch(/consult a doctor/i);
      expect(instruction.textContent).not.toMatch(CYR_RE);
      expect(instruction.textContent).not.toMatch(RAW_TOKEN_RE);

      const quality = dialog.querySelector('[data-arm="ex-quality"]')!;
      const qualitySub = norm(quality.querySelector('.av2-sub'));
      expect(qualitySub).toContain('ARM catalog heuristic');
      expect(qualitySub).toContain(' · direct table transfer · joints: low joint stress · technique: low');
      expect(qualitySub).not.toMatch(CYR_RE);
      expect(quality.textContent).toContain('Quality profile (heuristic)');
      expect(quality.textContent).toContain('Tier S · SFR 4/5');
      expect(quality.textContent).toContain('Source:');
      expect(quality.textContent).toContain('practice/heuristic (not a medical norm)');
      expect(quality.textContent).not.toContain('не медицинская норма');

      expect(dialog.textContent).not.toMatch(PLACEHOLDER_RE);
      expect(dialog.textContent).not.toMatch(RAW_TOKEN_RE);
      expect(dialog.textContent).not.toContain('wrist_curl_bb');
      expect(dialog.textContent).not.toContain('cup_iso');

      act(() => setLocale('ru'));
      expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');
      const dialogRu = screen.getByRole('dialog');
      expect(norm(dialogRu.querySelector('h2'))).toBe('Сгибание кисти со штангой');
      expect(dialogRu.textContent).toContain('Техника выполнения');
      expect(dialogRu.textContent).not.toContain('How to perform');
      expect(dialogRu.textContent).toContain('Сгибатели кисти и сила хвата в сгибании — база cup');
      expect(dialogRu.textContent).toContain('Снаряд: штанга.');
      expect(dialogRu.textContent).toContain('Эвристика каталога ARM');
      expect(dialogRu.textContent).not.toContain('ARM catalog heuristic');
    } finally {
      act(() => setLocale('ru'));
    }
    expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(1);
  });

  it('поиск ищет и по RU, и по EN запросам в любой локали', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);

    const searchRu = screen.getByLabelText('Поиск по упражнениям ARM') as HTMLInputElement;
    fireEvent.change(searchRu, { target: { value: 'Wrist curl with barbell' } });
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(1);
    expect(norm(container.querySelector('.av2-exercise-card-name'))).toBe('Сгибание кисти со штангой');

    act(() => setLocale('en'));
    try {
      const searchEn = screen.getByLabelText('Search ARM exercises') as HTMLInputElement;
      fireEvent.change(searchEn, { target: { value: 'Пронация на блоке' } });
      expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(1);
      expect(norm(container.querySelector('.av2-exercise-card-name'))).toBe('Cable pronation (90°)');
      fireEvent.change(searchEn, { target: { value: 'Wrist curl with barbell' } });
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe(
        'Showing: 1 of 167 · query "Wrist curl with barbell"',
      );
      expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(1);
    } finally {
      act(() => setLocale('ru'));
    }
    expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe(
      'Показано: 1 из 167 · запрос «Wrist curl with barbell»',
    );
  });
});
