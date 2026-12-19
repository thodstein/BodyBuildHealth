import { describe, it, expect } from 'vitest';
import {
  armDiagNextActions,
  armDiagNextActionsSummary,
  ARM_DIAG_TARGET_TABS,
  type ArmDiagNextAction,
} from '../arm-diag-next-actions.engine';
import { armDiagNextActions as fromIndex } from '../index';
import { ARM_READINESS_THRESHOLDS, assessArmReadiness } from '../arm-readiness.engine';
import { resolveArmReturnToLoad } from '../arm-return-to-load.engine';
import { SourceFileReader } from './helpers/source-reader';

const planStub: any = { weeks: [{}] };

const priorities = (actions: ArmDiagNextAction[]): number[] => actions.map((a) => a.priority);

describe('arm-diag-next-actions: приоритетная цепочка', () => {
  it('safety-first: red flag → return-to-load/боль → readiness/ACWR → предупреждения плана', () => {
    const readiness = assessArmReadiness({
      diary: [{ dateIso: '2026-01-01', srpe: ARM_READINESS_THRESHOLDS.srpeBlock }],
    });
    const hold = resolveArmReturnToLoad({ acuteSymptoms: true });
    const report = {
      summary: '',
      phaseRationale: [],
      volumeSummary: [],
      warnings: ['Кондиционирование сухожилий 14 > лимита 8 (внутренняя эвристика)'],
    };
    const actions = armDiagNextActions({
      redFlags: ['Острая боль'],
      returnToLoad: hold,
      readiness,
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrBlock },
      report,
      plan: planStub,
    });
    expect(actions.length).toBeGreaterThanOrEqual(5);
    expect(actions[0].id).toBe('red-flags');
    expect(actions[0].priority).toBe(1);
    expect(actions[0].severity).toBe('stop');
    expect(actions[0].targetTab).toBe('recovery');
    expect(actions[0].detail).toContain('Острая боль');
    expect(actions[0].detail).not.toContain('red-flags');

    const ids = actions.map((a) => a.id);
    expect(ids.indexOf('red-flags')).toBeLessThan(ids.indexOf('return-to-load-hold'));
    expect(ids.indexOf('return-to-load-hold')).toBeLessThan(ids.indexOf('readiness-red'));
    expect(ids.indexOf('readiness-red')).toBeLessThan(ids.indexOf('tendon-warnings'));
    expect(ids.indexOf('acwr-danger')).toBeLessThan(ids.indexOf('tendon-warnings'));
    expect(ids).toContain('tendon-warnings');
    // Детерминированная сортировка по priority (и severity/id при равенстве).
    const ps = priorities(actions);
    expect(ps).toEqual([...ps].sort((a, b) => a - b));
  });

  it('боль и return-to-load hold выходят раньше readiness/ACWR/предупреждений', () => {
    const readiness = assessArmReadiness({
      diary: [{ dateIso: '2026-01-01', elbowPain: ARM_READINESS_THRESHOLDS.painCaution }],
    });
    expect(readiness.status).toBe('yellow');
    expect(readiness.signals.some((s) => s.name === 'joint pain')).toBe(true);
    const hold = resolveArmReturnToLoad({ acuteSymptoms: true });
    const actions = armDiagNextActions({
      readiness,
      returnToLoad: hold,
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrBlock },
      report: {
        summary: '',
        phaseRationale: [],
        volumeSummary: [],
        warnings: ['Сессии стола 25% <30% — для армрестлинга мало стола'],
      },
      plan: planStub,
    });
    const topTwo = actions.slice(0, 2);
    expect(topTwo.map((a) => a.id)).toEqual(['pain-caution', 'return-to-load-hold']);
    expect(topTwo.every((a) => a.priority === 2)).toBe(true);
    expect(topTwo.find((a) => a.id === 'return-to-load-hold')!.severity).toBe('stop');
    expect(topTwo.find((a) => a.id === 'pain-caution')!.severity).toBe('warn');
    expect(topTwo.find((a) => a.id === 'pain-caution')!.detail).toContain('Боль');
    const later = actions.filter((a) => a.priority > 2).map((a) => a.id);
    expect(later).toEqual(expect.arrayContaining(['acwr-danger', 'readiness-yellow', 'table-warnings']));
  });

  it('return-to-load не hold, но ограничивающая фаза → warn-действие', () => {
    const rtl = resolveArmReturnToLoad({ painFreeDays: 8, readiness: 'green' });
    expect(rtl.phase).toBe('isometric');
    const actions = armDiagNextActions({ returnToLoad: rtl, plan: planStub, hasData: true });
    const a = actions.find((x) => x.id === 'return-to-load-caution')!;
    expect(a).toBeTruthy();
    expect(a.priority).toBe(2);
    expect(a.severity).toBe('warn');
    expect(a.title).toContain('изометрия');
    expect(a.title).not.toContain('workMax');
    expect(a.title).toContain(String(rtl.maxLoadPct));
    expect(a.title).toContain(String(rtl.minRir));
  });
});

describe('arm-diag-next-actions: readiness и ACWR по существующим порогам', () => {
  it('ACWR danger/caution/ok на границах ARM_READINESS_THRESHOLDS', () => {
    const danger = armDiagNextActions({
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrBlock },
      plan: planStub,
      hasData: true,
    });
    expect(danger.find((a) => a.id === 'acwr-danger')!.priority).toBe(3);
    expect(danger.find((a) => a.id === 'acwr-danger')!.severity).toBe('warn');

    const caution = armDiagNextActions({
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrCaution },
      plan: planStub,
      hasData: true,
    });
    expect(caution.find((a) => a.id === 'acwr-caution')).toBeTruthy();
    expect(caution.find((a) => a.id === 'acwr-danger')).toBeFalsy();

    const ok = armDiagNextActions({
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrCaution - 0.01 },
      plan: planStub,
      hasData: true,
    });
    expect(ok.some((a) => a.id.startsWith('acwr-'))).toBe(false);

    const zoneOnly = armDiagNextActions({
      acwr: { zone: 'danger' },
      plan: planStub,
      hasData: true,
    });
    expect(zoneOnly.find((a) => a.id === 'acwr-danger')).toBeTruthy();

    const overallShape = armDiagNextActions({
      acwr: { overall: { ratio: ARM_READINESS_THRESHOLDS.acwrBlock } },
      plan: planStub,
      hasData: true,
    });
    expect(overallShape.find((a) => a.id === 'acwr-danger')).toBeTruthy();
  });

  it('readiness red/yellow дают действия; green/unknown — нет', () => {
    const red = assessArmReadiness({
      diary: [{ dateIso: '2026-01-01', srpe: ARM_READINESS_THRESHOLDS.srpeBlock }],
    });
    const yellow = assessArmReadiness({
      diary: [{ dateIso: '2026-01-01', srpe: ARM_READINESS_THRESHOLDS.srpeCaution }],
    });
    const green = assessArmReadiness({
      diary: [{ dateIso: '2026-01-01', srpe: ARM_READINESS_THRESHOLDS.srpeCaution - 1 }],
    });
    const redA = armDiagNextActions({ readiness: red, plan: planStub, hasData: true });
    expect(redA.find((a) => a.id === 'readiness-red')!.severity).toBe('stop');
    expect(redA.find((a) => a.id === 'readiness-red')!.priority).toBe(3);
    const yellowA = armDiagNextActions({ readiness: yellow, plan: planStub, hasData: true });
    expect(yellowA.find((a) => a.id === 'readiness-yellow')!.severity).toBe('warn');
    const greenA = armDiagNextActions({ readiness: green, plan: planStub, hasData: true });
    expect(greenA.some((a) => a.id.startsWith('readiness-'))).toBe(false);
    const unknownA = armDiagNextActions({ readiness: assessArmReadiness(), plan: planStub, hasData: true });
    expect(unknownA.some((a) => a.id.startsWith('readiness-'))).toBe(false);
  });
});

describe('arm-diag-next-actions: предупреждения отчёта и аудита', () => {
  it('ArmReport.warnings → сухожилия / MRV / стол с корректными вкладками', () => {
    const report = {
      summary: '',
      phaseRationale: [],
      volumeSummary: [],
      warnings: [
        'Кондиционирование сухожилий 14 > лимита 8 (внутренняя эвристика) — спортивная работа до 10/нед без капа',
        '⚠ Пик wrist_flexors (Н3): эффективно 12/нед (прямые 10 · косвенные 2 = 83% прямых) > MRV 10×1.15 — перебор в основном прямой работой.',
        'Сессии стола 0% <30% — для армрестлинга мало стола (Кузнецов VIII ≥50%)',
      ],
    };
    const actions = armDiagNextActions({ report, plan: planStub, hasData: true });
    const tendon = actions.find((a) => a.id === 'tendon-warnings')!;
    expect(tendon).toBeTruthy();
    expect(tendon.priority).toBe(4);
    expect(tendon.severity).toBe('warn');
    expect(tendon.targetTab).toBe('recovery');
    expect(tendon.detail).toContain('Кондиционирование сухожилий');

    const mrv = actions.find((a) => a.id === 'mrv-warnings')!;
    expect(mrv).toBeTruthy();
    expect(mrv.detail).toContain('MRV');
    expect(mrv.targetTab).toBe('wrist');
    expect(mrv.actionLabel).toBeTruthy();

    const table = actions.find((a) => a.id === 'table-warnings')!;
    expect(table).toBeTruthy();
    expect(table.targetTab).toBe('pressure');
    expect(table.detail).toContain('Сессии стола');
    expect(table.detail).not.toContain('Table sessions');
  });

  it('audit: mrvOverflow/tendonWarnings/humerusWarnings/missing/duplicates честно маппятся', () => {
    const audit = {
      missing: ['pron_open', 'cup_hold'],
      coveragePct: 83,
      duplicates: ['wrist_curl_db'],
      mrvOverflow: [{ muscle: 'side_pressure', sets: 12, mrv: 9 }],
      tendonWarnings: ['Кондиционирование сухожилий 12 > лимита 9'],
      humerusWarnings: ['Side pressure 10 сетов/нед — проверить humerus guard'],
    };
    const actions = armDiagNextActions({ audit, plan: planStub, hasData: true });
    const mrv = actions.find((a) => a.id === 'mrv-warnings')!;
    expect(mrv).toBeTruthy();
    expect(mrv.detail).toContain('Боковое давление');
    expect(mrv.detail).not.toContain('side_pressure');
    expect(mrv.targetTab).toBe('pressure');
    const tendon = actions.find((a) => a.id === 'tendon-warnings')!;
    expect(tendon).toBeTruthy();
    expect(tendon.targetTab).toBe('recovery');
    const humerus = actions.find((a) => a.id === 'humerus-warnings')!;
    expect(humerus).toBeTruthy();
    expect(humerus.targetTab).toBe('pressure');
    const missing = actions.find((a) => a.id === 'audit-missing')!;
    expect(missing).toBeTruthy();
    expect(missing.detail).toContain('pron_open');
    expect(missing.detail).toContain('83%');
    expect(missing.targetTab).toBe('correction');
    const dup = actions.find((a) => a.id === 'audit-duplicates')!;
    expect(dup.targetTab).toBe('correction');
    expect(dup.detail).toContain('Сгибание кисти с гантелью');
    expect(dup.detail).not.toContain('wrist_curl_db');

    const flagged = armDiagNextActions({
      audit: { tendonOverload: true, shoulderRisk: true },
      plan: planStub,
      hasData: true,
    });
    const tendonFlag = flagged.find((a) => a.id === 'tendon-warnings')!;
    expect(tendonFlag.detail).toBe('Перегруз сухожилий');
    expect(tendonFlag.detail).not.toContain('tendonOverload');
    const shoulderFlag = flagged.find((a) => a.id === 'humerus-warnings')!;
    expect(shoulderFlag.detail).toBe('Риск плеча/ротаторов');
    expect(shoulderFlag.detail).not.toContain('shoulderRisk');
  });

  it('plan.validation используется как audit-фолбэк, когда audit не передан', () => {
    const plan: any = {
      weeks: [{}],
      validation: {
        warnings: ['Баланс кисти: wrist_flexors перегружен — проверить баланс'],
        mrvOverflow: [{ muscle: 'wrist_flexors', sets: 12, mrv: 10 }],
        tendonWarnings: ['Кондиционирование сухожилий 13 > лимита 10'],
      },
    };
    const actions = armDiagNextActions({ plan, hasData: true });
    expect(actions.find((a) => a.id === 'mrv-warnings')).toBeTruthy();
    expect(actions.find((a) => a.id === 'tendon-warnings')).toBeTruthy();
    const balance = actions.find((a) => a.id === 'balance-warnings')!;
    expect(balance).toBeTruthy();
    expect(balance.targetTab).toBe('wrist');
  });
});

describe('arm-diag-next-actions: пробелы данных, детерминизм, контракт', () => {
  it('пустой вход → info-действия о пробелах данных', () => {
    const actions = armDiagNextActions({});
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.every((a) => a.severity === 'info')).toBe(true);
    expect(actions.every((a) => a.priority === 5)).toBe(true);
    const ids = actions.map((a) => a.id);
    expect(ids).toContain('plan-missing');
    expect(ids).toContain('data-missing');
    expect(armDiagNextActions()).toEqual(actions);
    expect(armDiagNextActions(null)).toEqual(actions);
  });

  it('нет плана / нет согласия / нет данных → отдельные info-действия', () => {
    const actions = armDiagNextActions({ plan: null, hasConsent: false, hasData: false });
    const ids = actions.map((a) => a.id);
    expect(ids).toEqual(['consent-missing', 'data-missing', 'plan-missing']);
    expect(actions.every((a) => a.severity === 'info' && a.priority === 5)).toBe(true);
    // При hasConsent/hasData true и наличии плана data-gap действий нет.
    const ok = armDiagNextActions({ plan: planStub, hasConsent: true, hasData: true });
    expect(ok).toEqual([]);
  });

  it('детерминизм и сортировка; targetTab только из белого списка', () => {
    const input = {
      redFlags: ['numb'],
      returnToLoad: resolveArmReturnToLoad({ acuteSymptoms: true }),
      readiness: assessArmReadiness({
        diary: [{ dateIso: '2026-01-01', elbowPain: ARM_READINESS_THRESHOLDS.painBlock }],
      }),
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrCaution },
      report: {
        summary: '',
        phaseRationale: [],
        volumeSummary: [],
        warnings: ['Кондиционирование сухожилий 12 > лимита 8', '⚠ Пик grip_support > MRV 10'],
      },
      audit: { missing: ['pron_open'] },
      plan: planStub,
      hasConsent: false,
      hasData: false,
    };
    const a = armDiagNextActions(input);
    const b = armDiagNextActions(input);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(3);
    for (let i = 1; i < a.length; i++) {
      const prev = a[i - 1];
      const cur = a[i];
      expect(prev.priority).toBeLessThanOrEqual(cur.priority);
      if (prev.priority === cur.priority) expect(prev.id < cur.id).toBe(true);
    }
    for (const act of a) {
      if (act.targetTab) expect(ARM_DIAG_TARGET_TABS).toContain(act.targetTab);
      expect(act.id).toBeTruthy();
      expect(act.title).toBeTruthy();
      expect(act.detail).toBeTruthy();
      expect(act.actionLabel).toBeTruthy();
    }
    // Уникальные id в одном ответе.
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
  });

  it('armDiagNextActionsSummary: строки по порядку, пустой список честно сообщает', () => {
    const actions = armDiagNextActions({
      redFlags: ['Острая боль'],
      acwr: { ratio: ARM_READINESS_THRESHOLDS.acwrBlock },
      plan: planStub,
      hasData: true,
    });
    const lines = armDiagNextActionsSummary(actions);
    expect(lines).toHaveLength(actions.length);
    expect(lines[0]).toContain('1. [stop]');
    expect(lines[0]).toContain('Стоп');
    expect(lines.join('\n')).toContain('ACWR');
    expect(lines.join('\n')).toContain('зона «опасно»');
    expect(lines.join('\n')).not.toContain('ACWR danger');
    expect(lines.join('\n')).not.toContain('(arm-acwr)');
    const empty = armDiagNextActionsSummary([]);
    expect(empty).toHaveLength(1);
    expect(empty[0]).toMatch(/Действий по диагностике нет/);
    expect(armDiagNextActionsSummary(null)).toEqual(empty);
  });

  it('экспорт через index доступен', () => {
    expect(fromIndex).toBe(armDiagNextActions);
  });

  it('источник не содержит новых числовых порогов ACWR/боли и использует канон движков', () => {
    const src = new SourceFileReader('src/engines/arm/arm-diag-next-actions.engine.ts').text;
    expect(src).toContain('ARM_READINESS_THRESHOLDS');
    expect(src).toContain('armAcwrZoneFor');
    expect(src).not.toMatch(/\b1\.5\b/);
    expect(src).not.toMatch(/\b1\.3\b/);
    expect(src).not.toMatch(/Date\.now\(|Math\.random\(/);
  });
});
