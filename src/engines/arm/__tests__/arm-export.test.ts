import { describe, it, expect } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { PLATFORM_WR } from '../arm-platform.engine';
import { armExerciseWhy } from '../arm-exercise-why';
import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES } from '../arm-methodology';
import {
  armPlanExportBlockReasons,
  ArmPlanExportBlockedError,
  buildArmPrintHtml,
  buildArmProSummaryHtml,
  buildArmIcs,
  buildArmPlanCsv,
  isArmPlanExportBlocked,
} from '../arm-export.engine';

describe('arm-export', () => {
  const plan: any = (() => {
    let p: any = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
    });
    p = finalizeArmPlan(p, { level: 'intermediate' });
    return p;
  })();
  it('print html contains plan name and weeks', () => {
    const html = buildArmPrintHtml(plan);
    expect(html).toContain(plan.pattern.name);
    expect(html).toContain('Неделя 1');
    expect(html).toContain('Профессиональный блок:');
    // WR RT берётся из канона PLATFORM_WR: IronMind 130.5/77.2 (AUSA W80+ 80.0 — классовый, не WR).
    const rt = PLATFORM_WR.rolling_thunder;
    expect(rt.femaleKg).toBe(77.2);
    expect(html).toContain(`WR Rolling Thunder M ${rt.maleKg} / F ${rt.femaleKg}`);
    expect(html).not.toContain('F 80.0');
  });
  it('футер печати локализован: без tendonCap/humerus guard/table/warning/PRO/Ctrl+P/Save as PDF', () => {
    const html = buildArmPrintHtml(plan);
    for (const token of [
      'tendonCap',
      'vs Muscle',
      'humerus guard',
      'warning',
      'table ≥50%',
      'PRO:',
      'Ctrl+P',
      'Save as PDF',
    ]) {
      expect(html, token).not.toContain(token);
    }
    expect(html).toContain('потолок сухожилий 1.2× против мышц 1.7×');
    expect(html).toContain('защита плечевой кости: боковая ≤3/упр первые 4 нед');
    expect(html).toContain('>6/нед предупреждение, >9/нед блок, стол ≥50% — Кузнецов VIII');
    expect(html).toContain('Сохранить как PDF');
  });
  it('PRO-сводка: внутренний ориентир называется «ориентир», а не WR', () => {
    const base: any = {
      waf: null,
      bilateral: null,
      cut: null,
      cycle: null,
      medley: null,
      coc: null,
      regimen: null,
      supermatch: null,
      sparring: null,
      autoreg: null,
    };
    const internal = buildArmProSummaryHtml({
      ...base,
      attempts: { implement: 'saxon_bar', attempts: [90, 96, 102], wrPct: 75 },
    } as any);
    expect(internal).toContain('Saxon Bar');
    expect(internal).toContain('75% ориентира');
    expect(internal).not.toContain('75% WR');
    const rt = buildArmProSummaryHtml({
      ...base,
      attempts: { implement: 'rolling_thunder', attempts: [90, 96, 102], wrPct: 75 },
    } as any);
    expect(rt).toContain('75% WR');
  });
  it('печать офлайн: без внешнего QR-сервиса и без stale «каталог 91»', () => {
    const html = buildArmPrintHtml(plan);
    expect(html).not.toContain('qrserver');
    expect(html).not.toMatch(/<img[^>]+src="https?:\/\//);
    expect(html).not.toContain('каталог 91');
    expect(html).toContain('каталог ARM');
  });
  it('ics contains VCALENDAR and events', () => {
    const ics = buildArmIcs(plan, '2026-09-01');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART');
    expect(ics).toContain('Арм Н1');
  });
  it('ICS: day 8 (LegsCore) прижимается к 7-му дню недели, UID сохраняет day', () => {
    const base: any = plan.weeks[0].sessions[0];
    const p: any = {
      ...plan,
      weeks: [
        {
          ...plan.weeks[0],
          sessions: [
            { ...base, day: 7, sessionTag: 'A', exercises: [] },
            { ...base, day: 8, sessionTag: 'LegsCore', exercises: [] },
          ],
        },
      ],
    };
    const ics = buildArmIcs(p, '2026-09-01');
    const d7 = ics.match(/UID:arm-1-7-A@bbhealth\r\nDTSTAMP:\d{8}T\d{6}Z\r\nDTSTART;VALUE=DATE:(\d{8})\r\n/);
    const d8 = ics.match(/UID:arm-1-8-LegsCore@bbhealth\r\nDTSTAMP:\d{8}T\d{6}Z\r\nDTSTART;VALUE=DATE:(\d{8})\r\n/);
    expect(d7?.[1]).toBeTruthy();
    expect(d8?.[1]).toBe(d7?.[1]); // clamp 1..7, а не восьмой день
  });
  it('ICS: Test-сессия в том же дне не перетирает рабочую (UID с тегом)', () => {
    const base: any = plan.weeks[0].sessions[0];
    const p: any = {
      ...plan,
      weeks: [
        {
          ...plan.weeks[0],
          sessions: [
            { ...base, day: 7, sessionTag: 'A', exercises: [] },
            { ...base, day: 7, sessionTag: 'Test', exercises: [] },
          ],
        },
      ],
    };
    const ics = buildArmIcs(p, '2026-09-01');
    expect(ics).toContain('UID:arm-1-7-A@bbhealth');
    expect(ics).toContain('UID:arm-1-7-Test@bbhealth');
  });
  it('ics escaping', () => {
    const ics = buildArmIcs(plan);
    expect(ics).not.toContain('\n\n');
  });
  it('print без movement — блока движения нет (байт-в-байт)', () => {
    const html = buildArmPrintHtml(plan);
    expect(html).not.toContain('Движение схватки');
  });
  it('print с movement — блок + XSS-escape', () => {
    const html = buildArmPrintHtml(plan, {
      movement: {
        matchPhase: 'mid',
        startNote: 'Реакция 280мс',
        vectorNote: 'Слабый вектор: бок',
        foulNote: 'Фол-рейт 0.2',
        tableStrengthNote: 'Слабое звено: пронация',
        humerusDangerNote: '<script>alert(1)</script>',
      },
    });
    expect(html).toContain('Движение схватки');
    expect(html).toContain('Слабое звено: пронация');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
  it('PRO-6 M11: print без armliftMovement — блока нет; с ним — блок + XSS-escape', () => {
    expect(buildArmPrintHtml(plan)).not.toContain('Движение армлифтинга');
    const html = buildArmPrintHtml(plan, { armliftMovement: ['фаза срыва: Протяжка', '<script>alert(1)</script>'] });
    expect(html).toContain('Движение армлифтинга');
    expect(html).toContain('фаза срыва: Протяжка');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('print: why/mistakes упражнения и раздел «Методика» с источниками', () => {
    const html = buildArmPrintHtml(plan);
    const esc = (s: string) =>
      String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const allEx = plan.weeks.flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises.map((e: any) => e)));
    const ex = allEx.find((e: any) => e?.exerciseId && armExerciseWhy(String(e.exerciseId)));
    expect(ex, 'упражнение плана с exerciseId из каталога ARM').toBeTruthy();
    const why = armExerciseWhy(String(ex.exerciseId))!;
    expect(html).toContain(esc(why.what));
    expect(html).toContain(esc(why.why));
    expect(html).toContain(esc(why.mistakes));
    expect(html).toContain('🎯 Техника:');
    expect(html).toContain(why.cues.map(esc).join(' · '));
    expect(html).toContain(esc(why.tempo!));
    expect(html).toContain(esc(why.progression!));
    expect(html).toContain('Методика');
    const principle = ARM_METHODOLOGY_PRINCIPLES[0];
    expect(html).toContain(esc(principle.title));
    expect(html).toContain(esc(principle.text));
    expect(html).toContain(esc(principle.source));
    expect(html).toContain(esc(ARM_EVIDENCE_LEVEL_RU[principle.level]));
    expect(html).not.toContain(`уровень: ${principle.level}`);
  });

  it('print: cues/tempo экранируются (<=120 в подсказке → &lt;=120)', () => {
    const esc = (s: string) =>
      String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const baseEx = plan.weeks[0].sessions[0].exercises[0];
    const injected: any = {
      ...plan,
      weeks: [
        {
          ...plan.weeks[0],
          sessions: [
            {
              ...plan.weeks[0].sessions[0],
              exercises: [{ ...baseEx, exerciseId: 'wrist_curl_belt' }],
            },
          ],
        },
      ],
    };
    const why = armExerciseWhy('wrist_curl_belt')!;
    expect(why.cues.join(' ')).toContain('<=120');
    const html = buildArmPrintHtml(injected);
    expect(html).toContain('🎯 Техника:');
    expect(html).toContain(esc(why.cues[0]));
    expect(html).toContain('&lt;=120');
    expect(html).not.toContain('<=120');
  });

  it('print: текст плана/упражнения экранируется — нет неэкранированного <script>', () => {
    const baseEx = plan.weeks[0].sessions[0].exercises[0];
    const injected: any = {
      ...plan,
      pattern: { ...plan.pattern, name: 'План<script>alert(1)</script>' },
      rationale: ['<script>alert(4)</script>'],
      weeks: [
        {
          ...plan.weeks[0],
          sessions: [
            {
              ...plan.weeks[0].sessions[0],
              exercises: [
                {
                  ...baseEx,
                  name: 'Упр<script>alert(2)</script>',
                  comment: '<img src=x onerror=alert(3)>',
                },
              ],
            },
          ],
        },
      ],
    };
    const html = buildArmPrintHtml(injected);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<script>alert(2)</script>');
    expect(html).not.toContain('<script>alert(4)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(3)>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;alert(2)&lt;/script&gt;');
    // собственный скрипт печати остаётся единственным <script>
    expect(html).toContain('window.onload=()=>window.print()');
  });

  it('blocked-план не экспортируется ни в print, ни в ICS, ни в CSV', () => {
    const blocked = {
      ...plan,
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        status: 'blocked' as const,
        blocked: ['Ось humerus high', 'Ось humerus high'],
      },
    };
    expect(isArmPlanExportBlocked(blocked)).toBe(true);
    expect(armPlanExportBlockReasons(blocked)).toEqual(['Ось humerus high']);
    expect(() => buildArmPrintHtml(blocked)).toThrow(ArmPlanExportBlockedError);
    expect(() => buildArmIcs(blocked)).toThrow(/Экспорт арм-плана заблокирован/);
    expect(() => buildArmPlanCsv(blocked)).toThrow(ArmPlanExportBlockedError);
  });

  it('warning- и legacy-invalid-планы экспортируются', () => {
    const warning = {
      ...plan,
      validation: { valid: false, errors: [], warnings: ['Проверить баланс'], status: 'warning' as const, blocked: [] },
    };
    expect(isArmPlanExportBlocked(warning)).toBe(false);
    expect(buildArmPrintHtml(warning)).toContain(plan.pattern.name);
    expect(buildArmIcs(warning)).toContain('BEGIN:VCALENDAR');
    expect(buildArmPlanCsv(warning)).toContain('Неделя');
  });

  it('MRV-overflow без safety-blocked не блокирует экспорт, структурная ошибка — блокирует', () => {
    const mrvOnly = {
      ...plan,
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        status: 'blocked' as const,
        blocked: [],
        mrvOverflow: [{ muscle: 'supinators', sets: 9, mrv: 8 }],
      },
    };
    expect(isArmPlanExportBlocked(mrvOnly)).toBe(false);
    expect(buildArmPrintHtml(mrvOnly)).toContain(plan.pattern.name);
    const broken = {
      ...plan,
      validation: {
        valid: false,
        errors: ['Н1: sets != workSets'],
        warnings: [],
        status: 'blocked' as const,
        blocked: [],
      },
    };
    expect(isArmPlanExportBlocked(broken)).toBe(true);
    expect(armPlanExportBlockReasons(broken)).toEqual(['Н1: sets != workSets']);
  });

  it('blockReasons: объект с бросающим toString в blocked/errors не роняет гейт', () => {
    const hostile = {
      toString() {
        throw new Error('bad toString');
      },
      valueOf() {
        throw new Error('bad valueOf');
      },
    };
    const withHostile: any = {
      validation: {
        blocked: ['Ось humerus high', hostile, 'Ось humerus high'],
        errors: [hostile, 'Н1: sets != workSets'],
      },
    };
    let reasons: string[] = [];
    expect(() => {
      reasons = armPlanExportBlockReasons(withHostile);
    }).not.toThrow();
    expect(reasons).toEqual(['Ось humerus high', 'Н1: sets != workSets']);
    expect(isArmPlanExportBlocked(withHostile)).toBe(true);

    // Только враждебный объект без валидных строк: safeString → '' → фильтр → пусто
    // (экспорт не блокируется мусором, гейт не бросает).
    const onlyHostile: any = { validation: { blocked: [hostile], errors: [hostile] } };
    expect(armPlanExportBlockReasons(onlyHostile)).toEqual([]);
    expect(isArmPlanExportBlocked(onlyHostile)).toBe(false);

    // Пустые/пробельные/дубли отбрасываются, порядок валидных строк сохраняется.
    const dedup: any = {
      validation: {
        blocked: ['  причина  ', '', 'причина', 'причина'],
        errors: [null, undefined, ' причина ', '  '],
      },
    };
    expect(armPlanExportBlockReasons(dedup)).toEqual(['причина']);
  });

  it('PRO-сводка WAF: approxNote/eligibilityNote добавляются и экранируются', () => {
    const base: any = {
      cycle: null,
      medley: null,
      coc: null,
      bilateral: null,
      cut: null,
      supermatch: null,
      sparring: null,
      attempts: null,
      video: null,
      autoreg: null,
      cns: null,
      regimen: null,
    };
    const old = buildArmProSummaryHtml({
      ...base,
      waf: {
        ageGroup: 'ssgrandmaster70',
        weightClass: 'Open',
        entries: 1,
        weighInNote: 'ок',
        simplified: true,
        approxNote: 'упрощённая сетка <x>',
        eligibilityNote: 'возраст <14 — уточните',
      },
    } as any);
    expect(old).toContain('упрощённая сетка &lt;x&gt;');
    expect(old).toContain('возраст &lt;14 — уточните');
    const senior = buildArmProSummaryHtml({
      ...base,
      waf: { ageGroup: 'senior', weightClass: '80', entries: 1, weighInNote: 'ок', approxNote: null },
    } as any);
    expect(senior).toContain('WAF Senior');
    expect(senior).not.toContain('упрощённая');
  });
});
