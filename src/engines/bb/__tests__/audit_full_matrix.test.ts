import { buildBBPlan } from '../bb-builder.engine';
import { SPLIT_PATTERNS } from '../bb-split-patterns';
import { derivePattern } from '../../movement-pattern';
import { isCompoundEx } from '../bb-session-order.engine';
import { BB_MRV_TOLERANCE } from '../bb-validator.engine';

const WM = { chest: 100, back: 120, shoulders: 60, biceps: 50, triceps: 60, quads: 140, hamstrings: 100, glutes: 140, calves: 80, abs: 60, traps: 80, forearms: 40 };
const LEVELS = ['beginner','intermediate','advanced','enhanced'] as const;
const GOALS = ['mass','cut','recomp','maintenance','strength_mass'] as const;
const MAJOR_LEAD_MUSCLES = new Set(['chest','back','quads','hamstrings','glutes','shoulders','legs']);

describe('AUDIT FULL MATRIX', () => {
  it('no duplicate isolation / bad lead order across all splits/levels/goals', () => {
    const patterns = SPLIT_PATTERNS;
    let total = 0;
    for (const split of patterns) {
      for (const level of LEVELS) {
        for (const goal of GOALS) {
          const sex = split.id.startsWith('female_') ? 'female' : 'male';
          const plan = buildBBPlan({ patternId: split.id, level, goal, weeks: 1, workMax: WM, sex });
          for (const sess of plan.weeks[0].sessions) {
            const all = sess.exercises as any[];
            const work = all.filter(ex => !ex.warmupActivator);
            const firstWorkIndex = all.findIndex(ex => !ex.warmupActivator);
            if (firstWorkIndex >= 0) {
              expect(all.slice(firstWorkIndex).some(ex => ex.warmupActivator),
                `${split.id}/${level}/${goal}/${sess.sessionTag}: warmup after work`).toBe(false);
            }
            const gluteDay = /glute/i.test(String(sess.sessionTag || '')) && work.some(ex => ex.muscle === 'glutes');
            if (gluteDay && work.length) {
              expect(work[0].muscle, `${split.id}/${level}/${goal}/${sess.sessionTag}: glute lead`).toBe('glutes');
            }
            for (const ex of work) {
              if (ex.optional) continue;
              expect(Number(ex.sets), `${split.id}/${level}/${goal}/${sess.sessionTag}/${ex.name}: single work set`).toBeGreaterThanOrEqual(2);
            }
            const hasMajorCompound = work.some(ex => isCompoundEx(ex) && MAJOR_LEAD_MUSCLES.has(ex.muscle));
            if (hasMajorCompound && work.length && !gluteDay) {
              expect(isCompoundEx(work[0]),
                `${split.id}/${level}/${goal}/${sess.sessionTag}: lead=${work[0].name}`).toBe(true);
            }
            const seen = new Map<string, number>();
            for (const ex of sess.exercises) {
              if ((ex as any).warmupActivator) continue;
              const pat = derivePattern({ name: ex.name, group: ex.muscle, type: (ex as any).exerciseType } as any);
              const key = ex.muscle + ':' + pat;
              const isIso = pat.startsWith('isolation') || ['isolation_chest','isolation_back','isolation_legs_quad','isolation_legs_ham','isolation_calves','isolation_arms','core'].includes(pat) || /fly|pullover|leg_ext|leg_curl|calf_raise/.test(pat);
              // For isolation, allow 1 per session per muscle for most, 2 for leg_ext even at intermediate (quads need 2 for volume) and for advanced/enhanced.
              // PPL per-head (fabdc8245): средняя дельта получает регулярные махи + optional-финишер — 2 isolation_shoulders в Push by design.
              // Икры 2 упр в Legs (стоя+сидя) by design — логично для calves (разные головки).
              // Руки: трицепс/бицепс часто получают 2 изоляции (разные головки/углы);
              // derivePattern намеренно не различает головки внутри isolation_arms.
              if (isIso) {
                const limit = (pat === 'isolation_legs_quad' || pat === 'isolation_shoulders' || pat === 'isolation_calves' || pat === 'isolation_arms' || level === 'advanced' || level === 'enhanced') ? 2 : 1;
                const count = seen.get(key) || 0;
                if (count >= limit) {
                  // eslint-disable-next-line no-console
                  console.log(`DUP isolation ${pat} in ${sess.sessionTag} ${ex.name} level=${level} goal=${goal} split=${split.id} count=${count}`);
                }
                expect(count).toBeLessThan(limit);
                seen.set(key, count+1);
              }
            }
          }
          // Инвариант, который поймал beginner-glute overflow: effective-объём
          // (direct + indirect) не должен выходить за cap × BB_MRV_TOLERANCE.
          const volume = ((plan as any).weeklyVolume || {})[String(plan.weeks[0].week)] || {};
          for (const [muscle, raw] of Object.entries(volume as Record<string, any>)) {
            const cap = Number((plan as any).mrvByMuscle?.[muscle] || 0);
            if (!cap) continue;
            expect(Number(raw?.effectiveSets || 0), `${split.id}/${level}/${goal}/${muscle}: effective ${raw?.effectiveSets} > cap ${cap}`).toBeLessThanOrEqual(cap * BB_MRV_TOLERANCE + 1e-6);
          }
          total++;
        }
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it('beginner glute-focus weeks do not overflow MRV when all sets are at the 2-set floor', () => {
    const patterns = SPLIT_PATTERNS.filter(p => p.id === 'glute_focus_4' || p.id === 'female_upper_glute_4');
    expect(patterns).toHaveLength(2);
    for (const split of patterns) {
      for (const goal of ['mass', 'recomp', 'strength_mass'] as const) {
        const plan = buildBBPlan({ patternId: split.id, level: 'beginner', goal, weeks: 4, workMax: WM });
        for (const week of plan.weeks) {
          if ((week as any).phase === 'deload' || (week as any).deload) continue;
          const volume = ((plan as any).weeklyVolume || {})[String(week.week)] || {};
          for (const [muscle, raw] of Object.entries(volume as Record<string, any>)) {
            const cap = Number((plan as any).mrvByMuscle?.[muscle] || 0);
            if (!cap) continue;
            expect(Number(raw?.effectiveSets || 0), `${split.id}/${goal}/W${week.week}/${muscle}`).toBeLessThanOrEqual(cap * BB_MRV_TOLERANCE + 1e-6);
          }
          for (const sess of week.sessions) {
            for (const ex of sess.exercises) {
              if (!(ex as any).warmupActivator) {
                expect(Number(ex.sets), `${split.id}/${goal}/W${week.week}/${ex.name}: single work set`).toBeGreaterThanOrEqual(2);
              }
            }
          }
        }
      }
    }
  });

  it('descriptions are program-specific (contain weak/phase/selection)', () => {
    const plan = buildBBPlan({ patternId: 'ppl_6', level: 'intermediate', goal: 'mass', weeks: 1, workMax: WM, weakPoints: ['chest_upper'] });
    const push = plan.weeks[0].sessions.find(s=>s.sessionTag==='Push')!;
    const ex = push.exercises.find(e=>e.muscle==='chest' && /наклон|incline/i.test(e.name));
    expect(ex).toBeDefined();
    expect(ex!.comment).toContain('Отстающая');
    expect(ex!.comment).toContain('Накопление');
    expect(ex!.comment!.length).toBeGreaterThan(50);
    // Should contain selection rationale or phase (темп/отдых — регистр может варьировать)
    expect(ex!.comment).toMatch(/Темп|отдых/i);
  });

  it('all generation paths produce valid plans', () => {
    const splits = ['ppl_6','upper_lower_4','fullbody_3'];
    for (const pid of splits) {
      const p1 = buildBBPlan({ patternId: pid, level: 'intermediate', goal: 'mass', weeks: 2, workMax: WM });
      expect(p1.weeks.length).toBe(2);
      expect(p1.weeks[0].sessions.length).toBeGreaterThan(0);
    }
  });
});
