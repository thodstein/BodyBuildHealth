import { describe, expect, it } from 'vitest';
import { buildBBStandaloneWorkout } from '../bb-standalone-workout.engine';
import { buildBBGuardrails, buildBBCardioGuideline, bbGuardrailSourceLine } from '../bb-guardrails.engine';
import { buildBBPlan } from '../bb-builder.engine';
import { programToBBPlan } from '../cycle-to-plan';
import { BB_TEMPLATE_PROGRAMS, FULL_PROGRAM_LIBRARY } from '../../complete-program-library.engine';
import { makeInput } from './bb-test-helpers';

const WM = {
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
};

describe('D-03: разовая тренировка (standalone)', () => {
  it('собирает 1 неделю / 1 сессию под фокус, детерминированно и с валидными сетами', () => {
    const a = buildBBStandaloneWorkout({ focus: 'upper', minutes: 45 });
    const b = buildBBStandaloneWorkout({ focus: 'upper', minutes: 45 });
    expect(a.weeks).toHaveLength(1);
    expect(a.weeks[0].sessions).toHaveLength(1);
    expect(a.weeks[0].sessions[0].exercises.length).toBeGreaterThan(2);
    expect(a.mode).toBe('standalone');
    expect(a.standaloneFocus).toBe('upper');
    expect(a.rationale.join(' ')).toMatch(/Разовая тренировка/);
    expect(a.provenance?.source).toBe('bb_auto_generic');
    expect(a.id).toBe(b.id);
    expect(JSON.stringify(a.weeks)).toBe(JSON.stringify(b.weeks));
    for (const ex of a.weeks[0].sessions[0].exercises) {
      if (ex.warmupActivator) continue;
      expect(ex.sets).toBeGreaterThanOrEqual(1);
      expect(ex.workSets?.length || 0).toBe(ex.sets);
    }
    // Разные фокусы дают разные сессии (не один и тот же шаблон).
    const legs = buildBBStandaloneWorkout({ focus: 'legs', minutes: 45 });
    const namesA = a.weeks[0].sessions[0].exercises.map((e) => e.name).join('|');
    const namesB = legs.weeks[0].sessions[0].exercises.map((e) => e.name).join('|');
    expect(namesA).not.toBe(namesB);
  });

  it('неизвестный фокус → безопасный full; оборудование ограничивает пул', () => {
    const p = buildBBStandaloneWorkout({ focus: 'nonsense', equipment: ['bodyweight'], minutes: 30 });
    expect(p.standaloneFocus).toBe('full');
    expect(p.weeks[0].sessions[0].exercises.length).toBeGreaterThan(0);
    expect(p.maxWorkingSets || p.buildContext?.maxWorkingSets || 0).toBeGreaterThan(0);
  });
});

describe('D-03: библиотека полных программ расширена (≥16 новых ББ-шаблонов)', () => {
  it('в библиотеке ≥20 программ, ≥16 новых ББ-шаблонов с уникальными id и полной структурой', () => {
    expect(BB_TEMPLATE_PROGRAMS.length).toBeGreaterThanOrEqual(16);
    expect(FULL_PROGRAM_LIBRARY.length).toBeGreaterThanOrEqual(20);
    const ids = FULL_PROGRAM_LIBRARY.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of BB_TEMPLATE_PROGRAMS) {
      expect(p.direction, p.id).toBe('bodybuilding');
      expect(p.weeks.length, p.id).toBe(p.durationWeeks);
      expect(p.daysPerWeek, p.id).toBeGreaterThanOrEqual(2);
      for (const w of p.weeks) {
        expect(w.days.length, `${p.id} w${w.week}`).toBe(p.daysPerWeek);
        for (const d of w.days) {
          expect(d.exercises.length, `${p.id} ${d.name}`).toBeGreaterThanOrEqual(4);
          for (const ex of d.exercises) {
            expect(String(ex.name).length).toBeGreaterThan(3);
            expect(ex.sets).toBeGreaterThanOrEqual(2);
            expect(ex.rir).toBeGreaterThanOrEqual(0);
            expect(ex.rir).toBeLessThanOrEqual(5);
          }
        }
      }
      expect(p.author).toContain('ББ-Авто');
      expect(p.description).toMatch(/шаблон проекта/i);
    }
  });

  it('новый шаблон реально собирается через programToBBPlan (faithful) без потери упражнений', () => {
    const prog = BB_TEMPLATE_PROGRAMS.find((p) => p.id === 'bb_ul4_base')!;
    const plan = programToBBPlan(prog, { workMax: WM, level: 'intermediate', mode: 'faithful' });
    expect(plan.weeks.length).toBeGreaterThanOrEqual(4);
    expect(plan.weeks[0].sessions.length).toBeGreaterThan(0);
    const names = plan.weeks[0].sessions.flatMap((s) => s.exercises.map((e) => e.name));
    expect(names.length).toBeGreaterThan(3);
    expect(plan.provenance?.source).toBe('bb_auto_program');
    expect(plan.provenance?.programId).toBe('bb_ul4_base');
  });
});

describe('M-09: профиль амплитуды (opt-in, full — дефолт)', () => {
  it('full: ничего не меняет; lengthened_partial: тег/объяснение на изоляции; stretch_emphasis: объяснение', () => {
    const base = buildBBPlan(makeInput({ weeks: 2, workMax: WM, planStartWeek: '2026-12-21' }));
    const explicitFull = buildBBPlan(
      makeInput({ weeks: 2, romProfile: 'full', workMax: WM, planStartWeek: '2026-12-21' }),
    );
    expect(base.romProfile).toBeUndefined();
    expect(explicitFull.id).toBe(base.id);
    expect(
      explicitFull.weeks[0].sessions[0].exercises.some((e) => /растянутые частичные/i.test(e.rationale || '')),
    ).toBe(false);

    const lp = buildBBPlan(
      makeInput({ weeks: 2, romProfile: 'lengthened_partial', workMax: WM, planStartWeek: '2026-12-21' }),
    );
    expect(lp.romProfile).toBe('lengthened_partial');
    expect(lp.rationale.join(' ')).toMatch(/растянутые частичные/i);
    const acc = lp.weeks[0].sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.role === 'accessory' && !e.warmupActivator);
    expect(acc.length).toBeGreaterThan(0);
    expect(acc.some((e) => (e.workSets || []).some((ws) => ws.technique === 'lengthened_partial'))).toBe(true);
    expect(acc.some((e) => /Pedrosa 2022/i.test(e.rationale || ''))).toBe(true);
    // Идемпотентность по составу: веса/сеты не меняются от профиля амплитуды.
    const baseShape = base.weeks.map((w) => w.sessions.map((s) => s.exercises.map((e) => `${e.name}:${e.sets}`)));
    const lpShape = lp.weeks.map((w) => w.sessions.map((s) => s.exercises.map((e) => `${e.name}:${e.sets}`)));
    expect(lpShape).toEqual(baseShape);

    const se = buildBBPlan(
      makeInput({ weeks: 2, romProfile: 'stretch_emphasis', workMax: WM, planStartWeek: '2026-12-21' }),
    );
    expect(se.romProfile).toBe('stretch_emphasis');
    expect(se.rationale.join(' ')).toMatch(/акцент на растянутой позиции/i);
    // Профиль не участвует в хеше как «мусор»: разные профили → разные id (вход изменился).
    expect(lp.id).not.toBe(base.id);
  });
});

describe('M-06: guardrails состава тела/питания/кардио', () => {
  it('для cut/recomp/mass возвращает ориентиры с валидными id реестра и без медицинских назначений', () => {
    const cut = buildBBGuardrails({ goal: 'cut' });
    const ids = cut.map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(['protein', 'deficit', 'cardio']));
    expect(cut.find((g) => g.id === 'deficit')!.textRu).toMatch(/0\.5–1%/);
    expect(cut.find((g) => g.id === 'protein')!.textRu).toMatch(/1\.6–2\.4/);
    const mass = buildBBGuardrails({ goal: 'mass' });
    expect(mass.map((g) => g.id)).toEqual(expect.arrayContaining(['protein', 'surplus', 'cardio']));
    expect(mass.map((g) => g.id)).not.toContain('deficit');
    expect(mass.find((g) => g.id === 'surplus')!.textRu).toMatch(/не валидирован/);
    const recomp = buildBBGuardrails({ goal: 'recomp' });
    expect(recomp.map((g) => g.id)).toEqual(expect.arrayContaining(['recomp', 'deficit']));
    for (const g of [...cut, ...mass, ...recomp]) {
      expect(bbGuardrailSourceLine(g.evidenceId).length).toBeGreaterThan(10);
      expect(g.textRu).not.toMatch(/назначьте|принимайте|дозировка:/i);
    }
  });

  it('кардио-ориентир честно помечен «нет универсальной дозы/эвристика»', () => {
    const g = buildBBCardioGuideline({ goal: 'cut' });
    expect(g.hasNoUniversalDose).toBe(true);
    expect(g.evidenceIds).toContain('cardio_guardrail_heuristic');
    expect(g.linesRu.join(' ')).toMatch(/эвристика/);
    expect(g.linesRu.join(' ')).toMatch(/не является медицинским назначением/);
    const plan = buildBBPlan(makeInput({ weeks: 2 }));
    const fromPlan = buildBBGuardrails(plan);
    expect(fromPlan.some((x) => x.id === 'protein')).toBe(true);
  });
});
