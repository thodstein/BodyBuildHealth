import { describe, it, expect } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { validateArmPlan } from '../arm-validator.engine';
import { applyArmPro, buildArmProSummary } from '../arm-pro-integration.engine';
import { planSparring, sparringAllowed } from '../arm-sparring.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';

const FUTURE_MEET = shiftIsoDate(localIsoDate(), 42);

const BASE: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
};

describe('arm-pro-integration (A–J сквозной)', () => {
  it('база без PRO-полей — без PRO-строк, валиден', () => {
    const p: any = buildArmPlan({ ...BASE });
    expect(p.rationale.join(' ')).not.toMatch(/WAF/);
    expect((p.safetyWarnings || []).length).toBe(0);
    const v = validateArmPlan(p, 'intermediate');
    expect(v.mrvOverflow || []).toEqual([]);
  });
  it('WAF-карточка + малый запас → warning', () => {
    const p: any = buildArmPlan({ ...BASE, bodyWeightKg: 84.5, ageYears: 30, arm: 'both', sex: 'male' });
    expect(p.rationale.join(' ')).toMatch(/WAF Senior/);
    expect(p.rationale.join(' ')).toMatch(/кат\. 85/);
    expect(p.safetyWarnings.join(' ')).toMatch(/запас/);
  });
  it('билатеральная строка при L/R', () => {
    const p: any = buildArmPlan({ ...BASE, leftKg: 80, rightKg: 100 });
    expect(p.rationale.join(' ')).toMatch(/L\/R/);
    expect(p.safetyWarnings.join(' ')).toMatch(/Асимметрия 20%/);
  });
  it('бенчи задают веса (вместо default-30)', () => {
    const p: any = buildArmPlan({ ...BASE, bench: { wristCurlLb: 100, rtKg: 80 } });
    const wrist = p.weeks[0].sessions.flatMap((s: any) => s.exercises).find((e: any) => e.muscle === 'wrist_flexors');
    expect(wrist).toBeTruthy();
    // 100lb=45.4кг × 0.82 (тяж) ≈ 37.2 — далеко от default 30×0.82=24.6
    expect(wrist.workSets[0].weight).toBeGreaterThan(30);
    expect(p.rationale.join(' ')).toMatch(/Бенчи/);
  });
  it('дневник с болью режет объём и переводит side/pron в технику', () => {
    const clean: any = buildArmPlan({ ...BASE });
    const pain: any = buildArmPlan({
      ...BASE,
      diary: [{ dateIso: '2026-09-01', srpe: 9, elbowPain: 6 }],
    });
    const vol = (pl: any) =>
      pl.weeks[0].sessions.reduce(
        (a: number, s: any) => a + s.exercises.reduce((aa: number, e: any) => aa + e.sets, 0),
        0,
      );
    expect(vol(pain)).toBeLessThan(vol(clean));
    expect(pain.rationale.join(' ')).toMatch(/Дневник/);
    expect(pain.safetyWarnings.join(' ')).toMatch(/Авторегуляция/);
  });
  it('спарринг 100% без недельного контекста допущен; дневник с высокой sRPE даёт отдельное предупреждение авторегуляции', () => {
    // diary-sRPE сам по себе спарринг не запрещает; без недельного контекста — прежняя оговорка:
    const pro = applyArmPro({
      ...BASE,
      sparring: { intensityPct: 100, partnerDeltaKg: 0 },
      diary: [{ dateIso: '2026-09-01', srpe: 9 }],
    } as any);
    const proPlain = applyArmPro({ ...BASE, sparring: { intensityPct: 100, partnerDeltaKg: 0 } } as any);
    expect(proPlain.sparringLine).toMatch(/допущен/);
    expect(pro.sparringLine).toMatch(/допущен/);
    expect(pro.warnings.join(' ')).toMatch(/Авторегуляция/);
  });
  it('P3 #19: недельный контекст (deload/пик/недели плана) учитывается applyArmPro и приходит из builder', () => {
    // Явный недельный контекст: неделя-делод запрещает 100% спарринг (существующая логика planSparring).
    const proDeload = applyArmPro({
      ...BASE,
      sparring: { intensityPct: 100, partnerDeltaKg: 0 },
      weekContext: { week: 4, phase: 'deload' },
    } as any);
    expect(proDeload.sparringLine).toMatch(/ЗАПРЕЩЁН/);
    expect(proDeload.warnings.join(' ')).toMatch(/запрещён в делоде/i);
    const sumDeload = buildArmProSummary({
      ...BASE,
      sparring: { intensityPct: 100, partnerDeltaKg: 0 },
      weekContext: { isPeakingLast: true },
    } as any);
    expect(sumDeload.sparring?.allowed).toBe(false);
    // План-уровень: недели делода/пика из builder → предупреждение о 100% в эти недели.
    const proPlan = applyArmPro({
      ...BASE,
      weeks: 8,
      sparring: { intensityPct: 100, partnerDeltaKg: 0 },
      weekContext: { week: 1, phase: 'accumulation', deloadWeeks: [4], peakingWeeks: [8] },
    } as any);
    expect(proPlan.sparringLine).toMatch(/допущен/);
    expect(proPlan.warnings.join(' ')).toMatch(/нед 4, 8/);
    // Builder сам передаёт контекст: план, начинающийся с делода (красная готовность), → ЗАПРЕЩЁН.
    const red = buildArmPlan({
      ...BASE,
      weeks: 8,
      readinessStatus: 'red',
      sparring: { intensityPct: 100, partnerDeltaKg: 0 },
    } as any);
    expect(red.rationale.some((l: string) => l.startsWith('Спарринг 100%') && l.includes('ЗАПРЕЩЁН'))).toBe(true);
    expect((red.safetyWarnings || []).join(' ')).toMatch(/Спарринг 100%.*нед/);
  });
  it('спарринг 100% в deload/пиковую неделю — реальный запрет (sparringAllowed/planSparring)', () => {
    // Реальный гейт 100% живёт в sparringAllowed/planSparring: isDeload / isPeakingLast.
    expect(sparringAllowed({ intensityPct: 100, level: 'intermediate' }).allowed).toBe(true);
    const deload = planSparring({ intensityPct: 100, level: 'intermediate', isDeload: true });
    expect(deload.allowed).toBe(false);
    expect(deload.warnings.join(' ')).toMatch(/deload/);
    const peak = planSparring({ intensityPct: 100, level: 'intermediate', isPeakingLast: true });
    expect(peak.allowed).toBe(false);
    expect(peak.warnings.join(' ')).toMatch(/пиков/);
    expect(sparringAllowed({ intensityPct: 100, level: 'intermediate', isDeload: true }).allowed).toBe(false);
  });
  it('суперматч + ремень + видео + сгонка строки', () => {
    const p: any = buildArmPlan({
      ...BASE,
      supermatch: true,
      strapExpected: true,
      competitionDateIso: FUTURE_MEET,
      targetWeightKg: 85,
      bodyWeightKg: 87,
      sex: 'male',
      trackCsv: 't,x,y\n0,4,8\n0.1,6,7\n0.2,8,6\n0.3,10,5',
    });
    const all = p.rationale.join(' ');
    expect(all).toMatch(/Суперматч/);
    expect(all).toMatch(/Ремень/);
    expect(all).toMatch(/До старта/);
    expect(all).toMatch(/Видео/);
  });
  it('TableTech содержит radial+thumb (эпик F)', () => {
    const p: any = buildArmPlan({ ...BASE });
    const tech = p.weeks[0].sessions.find((s: any) => s.sessionTag === 'TableTech');
    expect(tech).toBeTruthy();
    const muscles = tech.exercises.map((e: any) => e.muscle);
    expect(muscles).toContain('radial_deviators');
    expect(muscles).toContain('thumb');
  });
  it('валидатор: radial-warning и taper-side-warning только warnings', () => {
    const p: any = buildArmPlan({ ...BASE, patternId: 'arm_2_table_support', weeks: 1 });
    const v = validateArmPlan(p, 'intermediate');
    expect(v.valid).toBe(true);
  });
  it('сводка тренеру: все секции структурой', () => {
    const s = buildArmProSummary({
      ...BASE,
      bodyWeightKg: 84.5,
      ageYears: 30,
      arm: 'both',
      sex: 'male',
      leftKg: 80,
      rightKg: 100,
      competitionDateIso: FUTURE_MEET,
      targetWeightKg: 85,
      supermatch: true,
      sparring: { intensityPct: 70, partnerDeltaKg: 2 },
      diary: [{ dateIso: '2026-09-01', srpe: 6 }],
      trackCsv: 't,x,y\n0,4,8\n0.1,6,7\n0.2,8,6\n0.3,10,5',
    } as any);
    expect(s.waf?.weightClass).toBe('85');
    expect(s.waf?.entries).toBe(2);
    expect(s.bilateral?.asymmetryPct).toBe(20);
    expect(s.bilateral?.weakArm).toBe('left');
    expect(s.cut).not.toBeNull();
    expect(s.supermatch?.rounds).toBeGreaterThanOrEqual(3);
    expect(s.sparring?.allowed).toBe(true);
    expect(s.video?.trajectory).toBe('outside_toproll');
    expect(s.autoreg?.volumeMult).toBe(1);
    expect(s.attempts).toBeNull(); // armwrestling — помоста нет
  });
  it('сводка пустая без PRO-ввода; попытки для лифтинга', () => {
    const empty = buildArmProSummary({ ...BASE } as any);
    expect(empty).toEqual({
      waf: null,
      bilateral: null,
      cut: null,
      supermatch: null,
      sparring: null,
      attempts: null,
      video: null,
      autoreg: null,
      cns: null,
      cycle: null,
      medley: null,
      coc: null,
      regimen: null,
    });
    const lift = buildArmProSummary({
      ...BASE,
      discipline: 'armlifting',
      workMax: { grip_support: 100 },
      sex: 'male',
    } as any);
    expect(lift.attempts?.attempts).toEqual([90, 96, 102]);
    expect(lift.attempts?.wrPct).toBeCloseTo((100 / 130.5) * 100, 0);
  });
  it('WAF 2026: мужчины 70+ и Para — официальные; женщины 60+/70+ и <14 — честные пометки', () => {
    // Мужчины 70+ — официально Open (WAF 2026, 1.3): без approxNote.
    const pro70 = applyArmPro({ ...BASE, bodyWeightKg: 80, ageYears: 72, arm: 'both', sex: 'male' } as any);
    expect(pro70.wafLine).toMatch(/WAF Super Senior Grand Master 70\+/);
    expect(pro70.wafLine).toMatch(/кат\. Open/);
    expect(pro70.wafLine).not.toMatch(/упрощ/i);
    expect(pro70.rationale.join(' ')).not.toMatch(/упрощ/i);
    const sum70 = buildArmProSummary({ ...BASE, bodyWeightKg: 80, ageYears: 72, arm: 'both', sex: 'male' } as any);
    expect(sum70.waf?.simplified).toBe(false);
    expect(sum70.waf?.approxNote).toBeNull();

    // Женские 60+/70+ в правилах WAF 2026 не выделены → approxNote попадает в wafLine и сводку.
    const proW60 = applyArmPro({ ...BASE, bodyWeightKg: 65, ageYears: 65, arm: 'both', sex: 'female' } as any);
    expect(proW60.wafLine).toMatch(/не выделены/i);
    expect(proW60.wafLine).toMatch(/60\+\/70\+/);
    expect(proW60.rationale.join(' ')).toMatch(/не выделены/i);
    const sumW60 = buildArmProSummary({ ...BASE, bodyWeightKg: 65, ageYears: 65, arm: 'both', sex: 'female' } as any);
    expect(sumW60.waf?.simplified).toBe(true);
    expect(sumW60.waf?.approxNote).toMatch(/60\+\/70\+/);

    // Para PID — официальная сетка 2026 (simplified=false, approxNote=null).
    const proPara = applyArmPro({
      ...BASE,
      bodyWeightKg: 70,
      ageYears: 30,
      arm: 'left',
      sex: 'male',
      paraClass: 'PID',
    } as any);
    expect(proPara.wafLine).toMatch(/WAF Senior/);
    expect(proPara.wafLine).toMatch(/кат\. 75/);
    expect(proPara.wafLine).not.toMatch(/упрощ/i);
    const sumPara = buildArmProSummary({
      ...BASE,
      bodyWeightKg: 70,
      ageYears: 30,
      arm: 'left',
      sex: 'male',
      paraClass: 'PID',
    } as any);
    expect(sumPara.waf?.simplified).toBe(false);
    expect(sumPara.waf?.approxNote).toBeNull();

    const proYoung = applyArmPro({ ...BASE, bodyWeightKg: 80, ageYears: 12, arm: 'both', sex: 'male' } as any);
    expect(proYoung.wafLine).toMatch(/зачётной категории нет/i);
    const sumYoung = buildArmProSummary({ ...BASE, bodyWeightKg: 80, ageYears: 12, arm: 'both', sex: 'male' } as any);
    expect(sumYoung.waf?.eligibilityNote).toMatch(/14/);
    expect(sumYoung.waf?.approxNote).toBeNull();

    const normal = buildArmProSummary({ ...BASE, bodyWeightKg: 84.5, ageYears: 30, arm: 'both', sex: 'male' } as any);
    expect(normal.waf?.simplified).toBe(false);
    expect(normal.waf?.approxNote).toBeNull();
    expect(normal.waf?.eligibilityNote).toBeNull();
  });
});
