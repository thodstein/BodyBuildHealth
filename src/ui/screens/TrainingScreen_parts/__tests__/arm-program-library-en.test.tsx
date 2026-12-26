/**
 * arm-program-library-en.test.tsx — P0-4: полная EN-локализация каталога
 * готовых ARM-программ (64) и библиотеки ARM-программ (27 циклов + 20 сплитов).
 *
 * Контракт:
 *  - все 64 программы и все 47 записей библиотеки имеют непустые EN-тексты
 *    (title/description/why/tradeoffs/focus/provenance/sessions/tags) без кириллицы;
 *  - RU-дефолт остаётся дословным (тексты/поля/заголовки прежние);
 *  - EN-рендер каталога/деталей/сравнения без ключевых RU-заголовков и кириллицы;
 *  - переключение RU↔EN реактивно через useLocale();
 *  - compatReasonRu/humanizeArmText в EN: мышцы через ARM_MUSCLE_EN (включая
 *    legacy biceps_short), сообщения компилятора без raw enum и русского текста.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ArmProgramLibraryV2, compatReasonRu, humanizeArmText } from '../arm-program-library-v2';
import { ARM_READY_PROGRAMS } from '../../../../engines/arm/arm-ready-programs';
import { ARM_PROGRAM_LIBRARY, filterArmPrograms } from '../../../../engines/arm/arm-program-library';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { setLocale } from '../../../../data/interactions-labels';
import {
  ARM_MUSCLE_EN,
  ARM_PROGRAM_LIBRARY_EN,
  ARM_READY_EXERCISES_EN,
  ARM_READY_PROGRAMS_EN,
  armLocalizeReadyMessageEn,
  armProgramEntryDescription,
  armProgramEntryTags,
  armProgramEntryTitle,
  armReadyExerciseCues,
  armReadyExerciseName,
  armReadyExerciseNote,
  armReadyProgramDescription,
  armReadyProgramProvenanceNote,
  armReadyProgramSessionText,
  armReadyProgramSubtitle,
  armReadyProgramTitle,
  armReadyProgramTradeoffs,
  armReadyProgramWeekText,
  armReadyProgramWhyForWhom,
} from '../../../../data/arm-programs-en';

const CYR = /[А-Яа-яЁё]/;
const RAW_ENUM =
  /pctworkmax|pctWorkMax|full_gym|home_minimal|project_method|official_rules|TableHeavy|TableTech|TableCup|TablePronation|TableSupination|GripHeavy|SupportGrip|ArmWrestlingBase|ArmLiftingBase|holdSec/;

const LIBRARY_PROFILE = {
  discipline: 'armwrestling',
  goal: 'strength',
  level: 'intermediate',
  technique: 'balanced',
  gymProfileId: 'full_gym' as const,
  daysPerWeek: 4,
};

const norm = (el: Element | null | undefined) =>
  String(el?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('EN-данные ARM-программ (64) и библиотеки (47)', () => {
  it('все 64 ready-программы покрыты EN: title/subtitle/description/why/tradeoffs/focus/provenance/sessions/tags', () => {
    expect(ARM_READY_PROGRAMS).toHaveLength(64);
    expect(Object.keys(ARM_READY_PROGRAMS_EN)).toHaveLength(64);
    const forbidden = /доказан|РКИ|рандомизирован/i;
    for (const p of ARM_READY_PROGRAMS) {
      const en = ARM_READY_PROGRAMS_EN[p.id];
      expect(en, `${p.id}: EN запись`).toBeTruthy();
      expect(en.id).toBe(p.id);
      expect(en.segment).toBe(p.segment);
      for (const text of [
        en.title,
        en.subtitle,
        en.description,
        en.focus,
        en.provenanceNote,
        en.provenance.note,
        ...en.whyForWhom,
        ...en.tradeoffs,
        ...en.tags,
      ]) {
        expect(String(text || '').trim().length, `${p.id}: пустое EN-поле`).toBeGreaterThan(0);
        expect(text, `${p.id}: кириллица в EN`).not.toMatch(CYR);
        expect(text, `${p.id}: запрещённая формулировка`).not.toMatch(forbidden);
      }
      expect(en.subtitle).not.toBe(p.subtitle);
      expect(en.description.length, `${p.id}: описание`).toBeGreaterThan(80);
      expect(en.provenance.kind).toBe(p.provenance.kind);
      expect(en.provenance.note).toBe(en.provenanceNote);
      expect(en.whyForWhom.length).toBeGreaterThan(0);
      expect(en.tradeoffs.length).toBeGreaterThan(0);
      expect(en.tags.length).toBeGreaterThan(0);
      expect(new Set(en.tags).size).toBe(en.tags.length);

      // Сессии (title/focus) покрыты для каждого дня и без кириллицы.
      expect(en.sessions, `${p.id}: число сессий`).toHaveLength(p.daysPerWeek);
      for (const sess of en.sessions) {
        expect(sess.title.trim()).toBeTruthy();
        expect(sess.focus.trim()).toBeTruthy();
        expect(sess.title).not.toMatch(CYR);
        expect(sess.focus).not.toMatch(CYR);
      }
      p.weeksPlan[0].sessions.forEach((sess, si) => {
        const enSess = armReadyProgramSessionText(p.id, si, 'en', sess);
        expect(enSess.title).toBe(en.sessions[si].title);
        expect(enSess.focus).toBe(en.sessions[si].focus);
        expect(enSess.title).not.toMatch(CYR);
        const ruSess = armReadyProgramSessionText(p.id, si, 'ru', sess);
        expect(ruSess).toEqual({ title: sess.title, focus: sess.focus });
      });

      // Недели: focus/note генерируются по тем же правилам, что и RU-план, но на EN.
      for (const wk of p.weeksPlan) {
        const enWeek = armReadyProgramWeekText(p.id, wk, 'en');
        expect(enWeek.focus).toBeTruthy();
        expect(enWeek.focus).not.toMatch(CYR);
        expect(enWeek.focus.toLowerCase()).toContain(en.focus.toLowerCase().slice(0, 20));
        if (wk.note) {
          expect(enWeek.note, `${p.id} W${wk.week}: note`).toBeTruthy();
          expect(enWeek.note).not.toMatch(CYR);
        }
        const ruWeek = armReadyProgramWeekText(p.id, wk, 'ru');
        expect(ruWeek.focus).toBe(wk.focus);
        expect(ruWeek.note).toBe(wk.note);
      }

      // Helpers: EN → EN-данные, RU → fallback (дословный RU-дефолт).
      expect(armReadyProgramTitle(p.id, 'en', p.title)).toBe(en.title);
      expect(armReadyProgramTitle(p.id, 'ru', p.title)).toBe(p.title);
      expect(armReadyProgramTitle('missing-id', 'en', 'Fallback title')).toBe('Fallback title');
      expect(armReadyProgramSubtitle(p.id, 'en', p.subtitle || '')).toBe(en.subtitle);
      expect(armReadyProgramSubtitle(p.id, 'ru', p.subtitle || '')).toBe(p.subtitle);
      expect(armReadyProgramDescription(p.id, 'en', p.description)).toBe(en.description);
      expect(armReadyProgramDescription(p.id, 'ru', p.description)).toBe(p.description);
      expect(armReadyProgramWhyForWhom(p.id, 'en', p.whyForWhom)).toEqual(en.whyForWhom);
      expect(armReadyProgramWhyForWhom(p.id, 'ru', p.whyForWhom)).toEqual(p.whyForWhom);
      expect(armReadyProgramTradeoffs(p.id, 'en', p.tradeoffs)).toEqual(en.tradeoffs);
      expect(armReadyProgramTradeoffs(p.id, 'ru', p.tradeoffs)).toEqual(p.tradeoffs);
      expect(armReadyProgramProvenanceNote(p.id, 'en', p.provenance.note)).toBe(en.provenanceNote);
      expect(armReadyProgramProvenanceNote(p.id, 'ru', p.provenance.note)).toBe(p.provenance.note);
    }
  });

  it('все упражнения из 64 программ имеют EN-имя/cues/note без кириллицы; ARM_MUSCLE_EN покрывает ARM_MUSCLES + biceps_short', () => {
    const used = new Set<string>();
    for (const p of ARM_READY_PROGRAMS) {
      for (const wk of p.weeksPlan) {
        for (const sess of wk.sessions) {
          for (const ex of sess.exercises) {
            used.add(ex.exerciseId);
            const fallbackName = `fallback:${ex.exerciseId}`;
            const enName = armReadyExerciseName(ex.exerciseId, 'en', fallbackName);
            expect(enName, ex.exerciseId).not.toBe(fallbackName);
            expect(enName).not.toMatch(CYR);
            expect(armReadyExerciseName(ex.exerciseId, 'ru', fallbackName)).toBe(fallbackName);
            const cues = armReadyExerciseCues(ex.exerciseId, 'en');
            expect(cues.length, `${ex.exerciseId}: cues`).toBeGreaterThan(0);
            for (const cue of cues) expect(cue).not.toMatch(CYR);
            expect(armReadyExerciseCues(ex.exerciseId, 'ru', ex.cues)).toEqual(ex.cues);
            const note = armReadyExerciseNote(ex.exerciseId, 'en', 'ru-fallback');
            expect(note).not.toBe('ru-fallback');
            expect(note).not.toMatch(CYR);
            expect(armReadyExerciseNote(ex.exerciseId, 'ru', 'ru-fallback')).toBe('ru-fallback');
          }
        }
      }
    }
    expect(used.size).toBeGreaterThan(40);
    for (const id of used) expect(ARM_READY_EXERCISES_EN[id], `exercise ${id}`).toBeTruthy();

    expect(ARM_MUSCLES.length).toBeGreaterThan(0);
    for (const muscle of [...ARM_MUSCLES, 'biceps_short' as const]) {
      const label = ARM_MUSCLE_EN[muscle];
      expect(label, `muscle ${muscle}`).toBeTruthy();
      expect(label).not.toMatch(CYR);
    }
    expect(Object.keys(ARM_MUSCLE_EN)).toHaveLength(ARM_MUSCLES.length + 1);
  });

  it('все 47 записей ARM_PROGRAM_LIBRARY (27 циклов + 20 сплитов) имеют EN title/description/tags', () => {
    expect(ARM_PROGRAM_LIBRARY).toHaveLength(47);
    expect(ARM_PROGRAM_LIBRARY.filter((e) => e.kind === 'cycle')).toHaveLength(27);
    expect(ARM_PROGRAM_LIBRARY.filter((e) => e.kind === 'split')).toHaveLength(20);
    expect(Object.keys(ARM_PROGRAM_LIBRARY_EN)).toHaveLength(ARM_PROGRAM_LIBRARY.length);

    for (const entry of ARM_PROGRAM_LIBRARY) {
      const en = ARM_PROGRAM_LIBRARY_EN[entry.id];
      expect(en, entry.id).toBeTruthy();
      expect(en.id).toBe(entry.id);
      expect(en.title.trim().length).toBeGreaterThan(3);
      expect(en.description.trim().length).toBeGreaterThan(10);
      expect(en.title).not.toMatch(CYR);
      expect(en.description).not.toMatch(CYR);
      expect(en.tags.length).toBeGreaterThan(0);
      for (const tag of en.tags) {
        expect(tag.trim()).toBeTruthy();
        expect(tag).not.toMatch(CYR);
        expect(tag).not.toMatch(/_/);
      }
      expect(entry.titleEn).toBe(en.title);
      expect(entry.descriptionEn).toBe(en.description);
      expect(entry.tagsEn).toEqual(en.tags);
      expect(armProgramEntryTitle(entry, 'en')).toBe(en.title);
      expect(armProgramEntryTitle(entry, 'ru')).toBe(entry.title);
      expect(armProgramEntryDescription(entry, 'en')).toBe(en.description);
      expect(armProgramEntryDescription(entry, 'ru')).toBe(entry.description);
      expect(armProgramEntryTags(entry, 'en')).toEqual(en.tags);
      expect(armProgramEntryTags(entry, 'ru')).toEqual(entry.tags);
    }
    // EN-поиск/теги библиотеки работают, RU-результаты не ломаются.
    const enWomen = filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'women' });
    expect(enWomen.length).toBeGreaterThan(0);
    const enGrip = filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'grip' });
    expect(enGrip.length).toBeGreaterThan(0);
    for (const e of enGrip)
      expect([...(e.tags || []), ...(e.tagsEn || [])].map((t) => t.toLowerCase())).toContain('grip');
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'женский' }).map((e) => e.id)).toEqual([
      'cycle:women_base_8',
      'split:arm_4_women_base',
    ]);
  });
});

describe('ArmProgramLibraryV2: RU-дефолт остаётся дословным', () => {
  it('список и деталь показывают прежние RU-тексты движка (без EN-подмены)', () => {
    const p0 = ARM_READY_PROGRAMS[0];
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    const text = container.textContent || '';
    expect(text).toContain('Готовые программы');
    expect(text).toContain(p0.title);
    expect(text).toContain(p0.description);
    expect(text).not.toContain('Ready-made programs');
    expect(text).not.toContain(ARM_READY_PROGRAMS_EN[p0.id].title);

    const cards = container.querySelectorAll<HTMLElement>('[data-arm="v2-program-card"]');
    expect(cards).toHaveLength(ARM_READY_PROGRAMS.length);
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Подробнее' }));
    const detail = container.querySelector<HTMLElement>('[data-arm="v2-program-detail"]')!;
    expect(detail).toBeTruthy();
    const detailText = detail.textContent || '';
    const ruWeek = p0.weeksPlan[0];
    const ruSess = ruWeek.sessions[0];
    const ruEx = ruSess.exercises[0];
    expect(detailText).toContain('← К списку');
    expect(detailText).toContain(p0.title);
    expect(detailText).toContain(p0.subtitle!);
    expect(detailText).toContain(p0.whyForWhom[0]);
    expect(detailText).toContain(p0.tradeoffs[0]);
    expect(detailText).toContain(p0.provenance.note);
    expect(detailText).toContain(ruWeek.focus);
    if (ruWeek.note) expect(detailText).toContain(ruWeek.note);
    expect(detailText).toContain(ruSess.title);
    expect(detailText).toContain(ruEx.note!);
    expect(detailText).toContain(ruEx.cues![0]);
    expect(detailText).not.toContain(ARM_READY_PROGRAMS_EN[p0.id].description);
  });
});

describe('ArmProgramLibraryV2: реактивный EN-рендер каталога/деталей/сравнения', () => {
  it('список EN: все 64 карточки без кириллицы, заголовки/поиск/фильтры EN', () => {
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    try {
      act(() => setLocale('en'));
      const text = container.textContent || '';
      expect(text).toContain('Ready-made programs');
      expect(text).toContain(ARM_READY_PROGRAMS_EN[ARM_READY_PROGRAMS[0].id].title);
      expect(text).not.toContain('Готовые программы');
      expect(screen.getByPlaceholderText('Search: hook, axle, 8 weeks…')).toBeTruthy();
      expect(screen.getByLabelText('Search ready-made programs')).toBeTruthy();
      for (const name of ['Filters', 'Favorites', 'Recommended first', 'All', 'All goals', 'Any level']) {
        expect(screen.getAllByRole('button', { name: new RegExp(name) }).length, name).toBeGreaterThan(0);
      }
      const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-arm="v2-program-card"]'));
      expect(cards).toHaveLength(64);
      for (const card of cards) {
        expect(card.textContent || '', card.querySelector('h3')?.textContent || '').not.toMatch(CYR);
        expect(card.textContent || '', card.querySelector('h3')?.textContent || '').not.toMatch(RAW_ENUM);
      }
      const reasons = container.querySelector('[data-arm="v2-compat-reasons"]')?.textContent || '';
      expect(reasons).toContain('Match:');
      expect(reasons).not.toMatch(CYR);
      expect(reasons).not.toMatch(RAW_ENUM);
      // EN-поиск по EN-названию/описанию/сессии (а не только по RU-полям движка).
      const search = screen.getByLabelText('Search ready-made programs') as HTMLInputElement;
      fireEvent.change(search, { target: { value: 'toproll homologous' } });
      expect(container.querySelectorAll('[data-arm="v2-program-card"]')).toHaveLength(0);
      fireEvent.change(search, { target: { value: 'supermatch endurance' } });
      expect(container.querySelectorAll('[data-arm="v2-program-card"]').length).toBeGreaterThan(0);
      fireEvent.change(search, { target: { value: '' } });
    } finally {
      act(() => setLocale('ru'));
    }
    expect(container.textContent).toContain('Готовые программы');
  });

  it('детали всех 64 программ EN: без кириллицы, title/subtitle/session/exercise/cues/note EN', () => {
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    try {
      act(() => setLocale('en'));
      for (const p of ARM_READY_PROGRAMS) {
        const en = ARM_READY_PROGRAMS_EN[p.id];
        const cards = container.querySelectorAll<HTMLElement>('[data-arm="v2-program-card"]');
        expect(cards, `${p.id}: список`).toHaveLength(64);
        const card = Array.from(cards).find((c) => c.querySelector('h3')?.textContent === en.title);
        expect(card, `${p.id}: карточка EN`).toBeTruthy();
        fireEvent.click(within(card!).getByRole('button', { name: 'Details' }));
        const detail = container.querySelector<HTMLElement>('[data-arm="v2-program-detail"]')!;
        expect(detail, `${p.id}: detail`).toBeTruthy();
        const detailText = detail.textContent || '';
        expect(detailText, `${p.id}: кириллица в EN-деталях`).not.toMatch(CYR);
        expect(detailText, `${p.id}: raw enum в EN-деталях`).not.toMatch(RAW_ENUM);
        expect(detailText, `${p.id}: title`).toContain(en.title);
        expect(detailText, `${p.id}: subtitle`).toContain(en.subtitle);
        expect(detailText, `${p.id}: focus`).toContain(en.focus);
        expect(detailText, `${p.id}: session title`).toContain(en.sessions[0].title);
        expect(detailText, `${p.id}: why`).toContain(en.whyForWhom[0]);
        expect(detailText, `${p.id}: tradeoff`).toContain(en.tradeoffs[0]);
        expect(detailText, `${p.id}: provenance`).toContain(en.provenanceNote);
        const ex0 = p.weeksPlan[0].sessions[0].exercises[0];
        expect(detailText, `${p.id}: exercise name`).toContain(armReadyExerciseName(ex0.exerciseId, 'en'));
        expect(detailText, `${p.id}: cue`).toContain(armReadyExerciseCues(ex0.exerciseId, 'en')[0]);
        expect(detailText, `${p.id}: note`).toContain(armReadyExerciseNote(ex0.exerciseId, 'en'));
        expect(detailText).not.toContain('← К списку');
        fireEvent.click(within(detail).getByRole('button', { name: '← Back to list' }));
      }
    } finally {
      act(() => setLocale('ru'));
    }
  }, 60000);

  it('сравнение EN: заголовки программ/таблица EN, без RU-заголовков и кириллицы', () => {
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    try {
      act(() => setLocale('en'));
      const cards = () => Array.from(container.querySelectorAll<HTMLElement>('[data-arm="v2-program-card"]'));
      fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Compare' }));
      fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Compare' }));
      fireEvent.click(screen.getByRole('button', { name: /Compare \(2\)/ }));
      const compare = container.querySelector<HTMLElement>('[data-arm="v2-program-compare"]')!;
      expect(compare).toBeTruthy();
      const text = compare.textContent || '';
      expect(text).toContain('Program comparison');
      expect(text).toContain(ARM_READY_PROGRAMS_EN[ARM_READY_PROGRAMS[0].id].title);
      expect(text).toContain(ARM_READY_PROGRAMS_EN[ARM_READY_PROGRAMS[1].id].title);
      expect(text).toContain('Clear comparison');
      expect(text).toContain('Source');
      expect(text).not.toContain('Сравнение программ');
      expect(text).not.toMatch(CYR);
      expect(text).not.toMatch(RAW_ENUM);
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('RU↔EN переключается реактивно (заголовки/карточки/детали меняются без перемонтирования)', () => {
    const p0 = ARM_READY_PROGRAMS[0];
    const en0 = ARM_READY_PROGRAMS_EN[p0.id];
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    expect(container.textContent).toContain('Готовые программы');
    expect(container.textContent).toContain(p0.title);
    act(() => setLocale('en'));
    expect(container.textContent).toContain('Ready-made programs');
    expect(container.textContent).toContain(en0.title);
    expect(container.textContent).not.toContain(p0.title);
    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Готовые программы');
    expect(container.textContent).toContain(p0.title);
    expect(container.textContent).not.toContain('Ready-made programs');
  });

  it('EN-адаптация: предупреждения и diff показываются EN (мышцы/сессии/упражнения без RU и raw-токенов)', () => {
    const onPickPlan = vi.fn();
    const profile = {
      ...LIBRARY_PROFILE,
      daysPerWeek: 2,
      injuries: ['wrist_flexors'],
    };
    const { container } = render(<ArmProgramLibraryV2 profile={profile} onPickPlan={onPickPlan} />);
    try {
      act(() => setLocale('en'));
      const card = container.querySelector<HTMLElement>('[data-arm="v2-program-card"]')!;
      fireEvent.click(within(card).getByRole('button', { name: 'Details' }));
      fireEvent.click(screen.getByRole('button', { name: 'Adapt' }));
      fireEvent.click(screen.getByRole('button', { name: 'Build plan' }));
      expect(onPickPlan).toHaveBeenCalledTimes(1);
      const meta = onPickPlan.mock.calls[0][2];
      expect(meta.warnings.length).toBeGreaterThan(0);
      expect(meta.warnings.join(' | ')).not.toMatch(CYR);
      expect(meta.warnings.join(' | ')).not.toMatch(RAW_ENUM);
      expect(meta.warnings.join(' | ')).toContain('Wrist flexors (cup)');
      expect(meta.warnings.join(' | ')).not.toContain('wrist_flexors');
      expect(meta.warnings.join(' | ')).toMatch(/days per week|days\/week/);
      expect(meta.diff.map((d: any) => d.message).join(' | ')).not.toMatch(CYR);
      expect(meta.diff.map((d: any) => d.message).join(' | ')).not.toMatch(RAW_ENUM);
      expect(meta.diff.map((d: any) => d.message).join(' | ')).not.toContain('daysPerWeek=');

      const warnNotice = container.querySelector<HTMLElement>('.av2-notice-warn')!;
      expect(warnNotice).toBeTruthy();
      expect(warnNotice.textContent || '').toContain('Warnings:');
      expect(warnNotice.textContent || '').not.toMatch(CYR);
      expect(warnNotice.textContent || '').toContain('Wrist flexors (cup)');
      const diffNotices = Array.from(container.querySelectorAll<HTMLElement>('.av2-notice'));
      const diffNotice = diffNotices.find((n) => (n.textContent || '').includes('Changes (adapted):'));
      expect(diffNotice).toBeTruthy();
      expect(diffNotice!.textContent || '').not.toMatch(CYR);
    } finally {
      act(() => setLocale('ru'));
    }
  });
});

describe('compatReasonRu / humanizeArmText / сообщения компилятора EN', () => {
  it('compat reasons EN без русских префиксов, RU-режим прежний', () => {
    expect(compatReasonRu('оборудование full_gym', 'ru')).toBe('оборудование: Полный зал');
    expect(compatReasonRu('уровень intermediate', 'ru')).toBe('уровень: средний');
    try {
      act(() => setLocale('en'));
      expect(compatReasonRu('оборудование full_gym', 'en')).toBe('equipment: Full gym');
      expect(compatReasonRu('оборудование home_minimal', 'en')).toBe('equipment: Home / minimal');
      expect(compatReasonRu('оборудование travel', 'en')).toBe('equipment: Travel / minimal');
      expect(compatReasonRu('уровень intermediate', 'en')).toBe('level: intermediate');
      expect(compatReasonRu('уровень beginner', 'en')).toBe('level: beginner');
      expect(compatReasonRu('цель strength', 'en')).toBe('goal: Strength');
      expect(compatReasonRu('цель peaking', 'en')).toBe('goal: Meet peaking');
      expect(compatReasonRu('стиль balanced', 'en')).toBe('style: Balanced');
      expect(compatReasonRu('стиль hook', 'en')).toBe('style: Hook');
      expect(compatReasonRu('дисциплина armwrestling', 'en')).toBe('discipline: Armwrestling');
      expect(compatReasonRu('длина 8 нед', 'en')).toBe('length: 8 weeks');
      expect(compatReasonRu('4 дн/нед', 'en')).toBe('4 days/week');
      expect(compatReasonRu('возврат/травмы учтены', 'en')).toBe('return-to-load/injuries considered');
      expect(compatReasonRu('женский', 'en')).toBe('female');
      for (const raw of [
        'оборудование full_gym',
        'уровень intermediate',
        'цель strength',
        'стиль balanced',
        'дисциплина armwrestling',
        'длина 8 нед',
        '4 дн/нед',
        'возврат/травмы учтены',
        'женский',
        '40+',
      ]) {
        expect(compatReasonRu(raw, 'en'), raw).not.toMatch(CYR);
      }
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('humanizeArmText EN: все ARM_MUSCLES + legacy biceps_short, raw enum → EN подписи; RU-ветка дословна', () => {
    expect(humanizeArmText('full_gym wrist_flexors intermediate', 'ru')).toBe(
      'Полный зал Сгибатели кисти (cup) средний',
    );
    expect(humanizeArmText('wrist_ext', 'ru')).toBe('Разгибатели кисти');
    for (const muscle of [...ARM_MUSCLES, 'biceps_short' as const]) {
      const out = humanizeArmText(muscle, 'en');
      expect(out, muscle).toBe(ARM_MUSCLE_EN[muscle]);
      expect(out).not.toMatch(CYR);
    }
    expect(humanizeArmText('wrist_ext', 'en')).toBe('wrist extensors');
    expect(humanizeArmText('full_gym home_minimal travel armwrestling armlifting hybrid', 'en')).toBe(
      'Full gym Home / minimal Travel / minimal Armwrestling Armlifting Hybrid',
    );
    expect(humanizeArmText('strength peaking hypertrophy endurance maintenance', 'en')).toBe(
      'Strength Meet peaking Hypertrophy Endurance Maintenance',
    );
    expect(humanizeArmText('balanced hook toproll press', 'en')).toBe('Balanced Hook Toproll Press');
    expect(humanizeArmText('official_rules evidence practice project_method', 'en')).toBe(
      'Official rules Evidence-informed Practice Project method',
    );
  });

  it('humanizeArmText EN переводит сообщения компилятора (уровень/цель/травма/оборудование/лимит/сессия)', () => {
    const cases: Array<[string, string]> = [
      [
        'Уровень изменён на «advanced» (программа заявлена для уровней: advanced, enhanced).',
        'Level changed to "advanced" (program is listed for levels: advanced, enhanced).',
      ],
      ['Цель переопределена: strength → peaking.', 'Goal overridden: strength → meet peaking.'],
      [
        'Травма (wrist_flexors): объём упражнения «Сгибание кисти с гантелью» снижен до 50%.',
        'Injury (Wrist flexors (cup)): volume of "Dumbbell wrist curl" reduced to 50%.',
      ],
      [
        'Травма (biceps_short): объём упражнения «Сгибание кисти с гантелью» снижен до 50%.',
        'Injury (Biceps (short head)): volume of "Dumbbell wrist curl" reduced to 50%.',
      ],
      [
        'Оборудование: «Сгибание кисти с гантелью» недоступно → замена «Сгибание кисти резиной» (cup_iso).',
        'Equipment: "Dumbbell wrist curl" unavailable → replacement "Band wrist curl" (same muscle/family).',
      ],
      [
        'Н1 TableHeavy: сессия сокращена под лимит 25 мин (итог ~25 мин; сеты/упражнения урезаны).',
        'W1 Table · heavy: session trimmed to the 25 min limit (total ~25 min; sets/exercises reduced).',
      ],
      [
        'Лимит времени 25 мин: Н1 TableTech сокращена (~24 мин).',
        'Time limit 25 min: W1 Table · technique trimmed (~24 min).',
      ],
    ];
    for (const [ru, en] of cases) {
      const out = humanizeArmText(ru, 'en');
      expect(out, ru).toBe(en);
      expect(out).not.toMatch(CYR);
    }
    // Неизвестная строка с raw-токенами: мягкая замена токенов, без raw underscore-токенов.
    const soft = armLocalizeReadyMessageEn('muscle wrist_flexors, goal strength, equipment full_gym');
    expect(soft).toBe('muscle Wrist flexors (cup), goal Strength, equipment Full gym');
    expect(soft).not.toContain('wrist_flexors');
    const legacy = armLocalizeReadyMessageEn('legacy biceps_short');
    expect(legacy).toContain('Biceps (short head)');
    expect(legacy).not.toMatch(CYR);
  });
});
