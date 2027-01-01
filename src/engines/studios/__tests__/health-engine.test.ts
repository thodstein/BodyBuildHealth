/**
 * health-engine.test.ts — HS-волна 1: движки студии «Здоровье».
 * Покрывают: линзу ААС, статусы 8 систем, ленту «Что изменилось», «Что делать»,
 * календарь профилактики (4 состояния + ретейст 4 недели).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { resolveHealthAasLens } from '../health-lens';
import {
  computeSystemStatuses,
  summarizeSystemStatuses,
  severityIndexToStatus,
  homaIrToStatus,
  systemStatusTone,
} from '../health-system-status.engine';
import { buildHealthWatch, markHealthWatchSeen, filterUnseenWatch, getHealthWatchSeen } from '../health-watch.engine';
import {
  buildHealthActions,
  dismissHealthAction,
  getDismissedHealthActions,
  restoreHealthActions,
} from '../health-actions.engine';
import { buildPreventionPlan, summarizePrevention, resolvePreventionPhaseKey } from '../prevention-due.engine';
import { buildLabPanels, panelForCode } from '../labs-panels.engine';
import { buildHealthScoreCards, latestLabValue } from '../health-score-cards.engine';
import type { LabCompositeResult } from '../../lab-analysis.engine';
import type { UnifiedHealthEntry } from '../../health-diary.engine';
import type { LabPoint } from '../../../core/types';

function lab(over: Partial<LabCompositeResult> = {}): LabCompositeResult {
  return {
    homaIR: null,
    liverStress: null,
    cardioRisk: null,
    inflammation: null,
    kidneyStress: null,
    hormoneScore: null,
    interpretations: [],
    ...over,
  };
}

function interp(
  code: string,
  status: 'low' | 'normal' | 'high' | 'critical_high',
  value = 10,
): LabCompositeResult['interpretations'][number] {
  return {
    code,
    value,
    status,
    mechanism: 'M',
    organ: 'O',
    system: 's',
    risk: 'R',
    riskPercent: 10,
  };
}

function pt(date: string, code: string, value: number, name = code): LabPoint {
  return { id: `${code}-${date}`, code, name, value, unit: 'u', date, phase: 'baseline' };
}

function entry(date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry {
  return {
    id: `e-${date}`,
    date,
    pain: null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...over,
  };
}

describe('health-lens — P5 линза ААС', () => {
  it('вещества/фаза курса → «На курсе» с числом веществ', () => {
    const l = resolveHealthAasLens({ phase: 'course', currentSubstances: [{ id: 't' }, { id: 'n' }] });
    expect(l.id).toBe('on_cycle');
    expect(l.label).toBe('На курсе');
    expect(l.detail).toContain('2 вещества');
  });
  it('ПКТ / мост / фертильность / после курса / натурал', () => {
    expect(resolveHealthAasLens({ phase: 'pct' }).id).toBe('pct');
    expect(resolveHealthAasLens({ phase: 'bridge' }).id).toBe('bridge');
    expect(resolveHealthAasLens({ phase: 'fertility' }).id).toBe('fertility');
    const post = resolveHealthAasLens({ phase: 'post_pct', monthsSinceLastCourse: 4 });
    expect(post.id).toBe('post_course');
    expect(post.detail).toContain('4 месяца');
    expect(resolveHealthAasLens({ phase: 'baseline', currentSubstances: [] }).id).toBe('natural');
    expect(resolveHealthAasLens(null).id).toBe('natural');
    // месяцы без фазы тоже дают «После курса»
    expect(resolveHealthAasLens({ monthsSinceLastCourse: 2 }).id).toBe('post_course');
  });
});

describe('health-system-status — P1 статусы 8 систем', () => {
  it('шкалы: severity-индекс и HOMA-IR → 6 статусов + тона', () => {
    expect(severityIndexToStatus(null)).toBe('unknown');
    expect(severityIndexToStatus(5)).toBe('optimal');
    expect(severityIndexToStatus(20)).toBe('normal');
    expect(severityIndexToStatus(45)).toBe('watch');
    expect(severityIndexToStatus(60)).toBe('elevated');
    expect(severityIndexToStatus(90)).toBe('high');
    expect(homaIrToStatus(null)).toBe('unknown');
    expect(homaIrToStatus(1)).toBe('optimal');
    expect(homaIrToStatus(2)).toBe('normal');
    expect(homaIrToStatus(3)).toBe('watch');
    expect(homaIrToStatus(4)).toBe('elevated');
    expect(homaIrToStatus(6)).toBe('high');
    expect(systemStatusTone('unknown')).toBe('muted');
    expect(systemStatusTone('normal')).toBe('ok');
    expect(systemStatusTone('watch')).toBe('warn');
    expect(systemStatusTone('high')).toBe('danger');
  });

  it('без анализов и дневника все 8 систем — unknown (не выдуманная норма)', () => {
    const rows = computeSystemStatuses({ labAnalysis: null, entries: [] });
    expect(rows.map((r) => r.id)).toEqual([
      'cardio',
      'hepatic',
      'renal',
      'endocrine',
      'metabolic',
      'hematologic',
      'inflammation',
      'musculoskeletal',
    ]);
    expect(rows.every((r) => r.status === 'unknown')).toBe(true);
    expect(summarizeSystemStatuses(rows)).toEqual({ ok: 0, attention: 0, unknown: 8, total: 8 });
  });

  it('индексы разбора → статусы; кровь по интерпретациям; боль по дневнику', () => {
    const analysis = lab({
      liverStress: 60,
      cardioRisk: 20,
      kidneyStress: 5,
      inflammation: 45,
      hormoneScore: 90,
      homaIR: 2.0,
      interpretations: [
        interp('HGB', 'low', 120),
        interp('HCT', 'high', 52),
        interp('PLT', 'normal', 250),
        interp('ALT', 'high', 80),
      ],
    });
    const entries = [
      entry('2027-01-08', { pain: { zones: { knees: 6 }, totalScore: 6 } }),
      entry('2027-01-09', { pain: { zones: { knees: 7, lower_back: 3 }, totalScore: 10 } }),
    ];
    const rows = computeSystemStatuses({ labAnalysis: analysis, entries, now: new Date('2027-01-10T12:00:00') });
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.hepatic.status).toBe('elevated');
    expect(by.cardio.status).toBe('normal');
    expect(by.renal.status).toBe('optimal');
    expect(by.inflammation.status).toBe('watch');
    expect(by.endocrine.status).toBe('high');
    expect(by.metabolic.status).toBe('normal');
    expect(by.metabolic.detail).toContain('HOMA-IR 2.0');
    // 2 abnormal гематологии (HGB low, HCT high; ALT не гематология) → watch
    expect(by.hematologic.status).toBe('watch');
    expect(by.hematologic.detail).toContain('Маркеров: 3');
    // боль: (6 + 10) / 2 = 8 → high
    expect(by.musculoskeletal.status).toBe('high');
    expect(by.musculoskeletal.value).toBe(8);
    expect(by.musculoskeletal.detail).toContain('зон: 2');
  });

  it('critical_high в крови → high; один abnormal → watch; все в норме → normal', () => {
    const crit = computeSystemStatuses({
      labAnalysis: lab({ interpretations: [interp('HGB', 'critical_high', 220)] }),
      entries: [],
    });
    expect(crit.find((r) => r.id === 'hematologic')!.status).toBe('high');
    const one = computeSystemStatuses({
      labAnalysis: lab({ interpretations: [interp('HGB', 'low', 110)] }),
      entries: [],
    });
    expect(one.find((r) => r.id === 'hematologic')!.status).toBe('watch');
    const ok = computeSystemStatuses({
      labAnalysis: lab({ interpretations: [interp('HGB', 'normal', 150)] }),
      entries: [],
    });
    expect(ok.find((r) => r.id === 'hematologic')!.status).toBe('normal');
  });
});

describe('health-watch — P3 лента «Что изменилось»', () => {
  const now = new Date('2027-01-15T12:00:00');

  it('скачок маркера ≥30% и монотонный тренд 3+ точек', () => {
    const labs = [
      pt('2026-11-01', 'ALT', 30, 'АЛТ'),
      pt('2026-12-01', 'ALT', 40, 'АЛТ'),
      pt('2027-01-05', 'ALT', 80, 'АЛТ'), // +100% к 40
      pt('2026-10-01', 'HCT', 42, 'Гематокрит'),
      pt('2026-11-15', 'HCT', 45, 'Гематокрит'),
      pt('2027-01-05', 'HCT', 49, 'Гематокрит'), // монотонный рост 3 точки → +16.7%
    ];
    const ev = buildHealthWatch({ labs, entries: [], now });
    const jump = ev.find((e) => e.kind === 'marker-jump');
    expect(jump).toBeTruthy();
    expect(jump!.severity).toBe('high');
    expect(jump!.title).toContain('+100%');
    const trend = ev.find((e) => e.kind === 'marker-trend' && e.detail.includes('42 → 45 → 49'));
    expect(trend).toBeTruthy();
    expect(trend!.title).toContain('Гематокрит');
    expect(trend!.title).toContain('устойчивый рост');
  });

  it('новый симптом, скачок боли, новая зона и скачок веса', () => {
    const entries = [
      entry('2026-12-20', { symptoms: [{ id: 's1', name: 'Головная боль', severity: 2 }] }),
      entry('2027-01-02', { pain: { zones: { knees: 2 }, totalScore: 2 } }),
      entry('2027-01-11', { pain: { zones: { knees: 3 }, totalScore: 3 } }),
      entry('2027-01-13', {
        pain: { zones: { knees: 5, lower_back: 4 }, totalScore: 9 },
        symptoms: [{ id: 's2', name: 'Шум в ушах', severity: 4 }],
      }),
    ];
    const weightLog = [
      { date: '2026-12-25', weight: 82 },
      { date: '2026-12-30', weight: 82.2 },
      { date: '2027-01-14', weight: 86.5 },
    ];
    const ev = buildHealthWatch({ labs: [], entries, weightLog, now });
    const kinds = ev.map((e) => e.kind);
    expect(kinds).toContain('new-symptom');
    expect(kinds).not.toContain('Шум в ушах'); // sanity: это не kind
    const newSym = ev.find((e) => e.kind === 'new-symptom')!;
    expect(newSym.title).toContain('Шум в ушах');
    expect(newSym.severity).toBe('warn');
    // «Головная боль» была в старом окне (90 дней) — не новая
    expect(ev.some((e) => e.kind === 'new-symptom' && e.title.includes('Головная'))).toBe(false);
    const spike = ev.find((e) => e.kind === 'pain-spike')!;
    expect(spike).toBeTruthy();
    expect(spike.title).toContain('Боль усилилась');
    expect(ev.some((e) => e.kind === 'pain-new-zone' && e.title.includes('lower_back'))).toBe(true);
    const w = ev.find((e) => e.kind === 'weight-jump')!;
    expect(w).toBeTruthy();
    expect(w.title).toContain('+5');
  });

  it('просрочки и выход маркера из нормы; фильтр непросмотренных и память', () => {
    const ev = buildHealthWatch({
      labs: [],
      labAnalysis: lab({ interpretations: [interp('HGB', 'low', 110), interp('ALT', 'critical_high', 300)] }),
      entries: [],
      overdue: [{ system: 'hepatic', name: 'Печень', count: 2, markers: ['ALT', 'AST'], criticalCount: 0 }],
      now,
    });
    expect(ev.some((e) => e.kind === 'labs-overdue' && e.severity === 'warn')).toBe(true);
    expect(ev.some((e) => e.kind === 'marker-out' && e.severity === 'high')).toBe(true);
    // приоритет: high-события выше warn/info
    expect(ev[0].severity).toBe('high');

    localStorage.removeItem('he_health_watch_v1');
    const first = ev[0];
    expect(filterUnseenWatch(ev, getHealthWatchSeen()).some((e) => e.id === first.id)).toBe(true);
    const seen = markHealthWatchSeen([first.id], now);
    expect(seen[first.id]).toBeTruthy();
    const after = filterUnseenWatch(ev, seen);
    expect(after.some((e) => e.id === first.id)).toBe(false);
    expect(localStorage.getItem('he_health_watch_v1')).toContain(first.id);
  });
});

describe('health-actions — P4 «Что делать»', () => {
  beforeEach(() => {
    localStorage.removeItem('he_health_actions_v1');
  });

  it('без анализов — «Сдать базовую панель»; просрочки и системы-поводы добавляют действия по приоритету', () => {
    const lens = resolveHealthAasLens(null);
    const noLabs = buildHealthActions({ systems: [], watch: [], lens, hasLabs: false });
    expect(noLabs[0].id).toBe('baseline-labs');
    expect(noLabs[0].section).toBe('labs');

    const systems = computeSystemStatuses({
      labAnalysis: lab({ liverStress: 80, kidneyStress: 60, cardioRisk: 20 }),
      entries: [entry('2027-01-09', { pain: { zones: { knees: 7 }, totalScore: 7 } })],
      now: new Date('2027-01-10T12:00:00'),
    });
    const watch = buildHealthWatch({
      labs: [],
      entries: [],
      labAnalysis: lab({ interpretations: [interp('ALT', 'critical_high', 300)] }),
      now: new Date('2027-01-10T12:00:00'),
    });
    const acts = buildHealthActions({ systems, watch, lens, hasLabs: true, overdueCount: 2, overdueMarkers: 5 });
    expect(acts.length).toBeLessThanOrEqual(5);
    expect(acts.length).toBeGreaterThanOrEqual(3);
    const ids = acts.map((a) => a.id);
    expect(ids).toContain('overdue-labs');
    expect(acts[0].id).toBe('overdue-labs');
    // системы danger: печень (high) и почки (renal, elevated) + боль
    expect(ids).toContain('system:hepatic');
    expect(ids).toContain('system:renal');
    expect(ids).toContain('pain-map');
    const od = acts.find((a) => a.id === 'overdue-labs')!;
    expect(od.title).toContain('(5)');
    expect(od.why).toContain('2');
    // приоритеты невозрастающие
    for (let i = 1; i < acts.length; i += 1) expect(acts[i - 1].priority).toBeGreaterThanOrEqual(acts[i].priority);
  });

  it('всё в норме → «Держать ритм»; on_cycle добавляет контроль на курсе', () => {
    const calm = buildHealthActions({
      systems: [],
      watch: [],
      lens: resolveHealthAasLens({ phase: 'baseline' }),
      hasLabs: true,
    });
    expect(calm.map((a) => a.id)).toEqual(['keep-rhythm']);

    const cycle = buildHealthActions({
      systems: [],
      watch: [],
      lens: resolveHealthAasLens({ phase: 'course', currentSubstances: [{ id: 't' }] }),
      hasLabs: true,
    });
    expect(cycle.map((a) => a.id)).toContain('lens-on-cycle');
  });

  it('скрытие/возврат действий через localStorage', () => {
    expect(getDismissedHealthActions()).toEqual([]);
    expect(dismissHealthAction('a1')).toEqual(['a1']);
    expect(dismissHealthAction('a1')).toEqual(['a1']);
    expect(dismissHealthAction('a2')).toEqual(['a1', 'a2']);
    expect(getDismissedHealthActions()).toEqual(['a1', 'a2']);
    expect(restoreHealthActions()).toEqual([]);
    expect(getDismissedHealthActions()).toEqual([]);
  });
});

describe('labs-panels — L1 панели анализов', () => {
  it('panelForCode: коды и префикс мочи; неизвестное → null', () => {
    expect(panelForCode('ALT')).toBe('liver');
    expect(panelForCode('hgb')).toBe('cbc');
    expect(panelForCode('URINE_SG')).toBe('urine');
    expect(panelForCode('LDL')).toBe('lipids');
    expect(panelForCode('UNKNOWN_X')).toBeNull();
  });

  it('группировка 12 панелей, счёт «в норме», сортировка alert → watch → normal', () => {
    const sum = buildLabPanels([
      { code: 'ALT', value: 80, status: 'high' },
      { code: 'AST', value: 30, status: 'normal' },
      { code: 'HGB', value: 150, status: 'normal' },
      { code: 'HCT', value: 55, status: 'critical_high' },
      { code: 'LDL', value: 2.5, status: 'normal' },
      { code: 'UNKNOWN_MARKER', value: 1, status: 'high' },
    ]);
    expect(sum.totalPanels).toBe(12);
    expect(sum.measuredPanels).toBe(3);
    expect(sum.totalMarkers).toBe(5);
    expect(sum.inRange).toBe(3);
    expect(sum.outOfRange).toBe(2);
    expect(sum.critical).toBe(1);
    expect(sum.panels.map((p) => p.id)).toEqual(['cbc', 'liver', 'lipids']);
    expect(sum.panels[0].status).toBe('alert');
    expect(sum.panels[0].critical).toBe(1);
    expect(sum.panels[0].label).toBe('Общий анализ крови');
    expect(sum.panels[1].status).toBe('watch');
    expect(sum.panels[1].markers.map((m) => m.code)).toEqual(['ALT', 'AST']);
    expect(sum.panels[2].status).toBe('normal');
  });

  it('пустой вход → 0 измеренных панелей из 12', () => {
    const sum = buildLabPanels([]);
    expect(sum.panels).toEqual([]);
    expect(sum.measuredPanels).toBe(0);
    expect(sum.totalPanels).toBe(12);
    expect(buildLabPanels(null).totalMarkers).toBe(0);
  });
});

describe('health-score-cards — L7 скоры карточками', () => {
  it('пустой вход → 5 карточек unknown', () => {
    const cards = buildHealthScoreCards({});
    expect(cards.map((c) => c.id)).toEqual(['homa', 'fib4', 'egfr', 'hct', 'bmi']);
    expect(cards.every((c) => c.status === 'unknown')).toBe(true);
  });

  it('расчёт HOMA-IR, FIB-4, eGFR, HCT и ИМТ по данным', () => {
    const labs = [
      pt('2026-11-01', 'AST', 40),
      pt('2026-11-01', 'ALT', 50),
      pt('2026-11-01', 'PLT', 200),
      pt('2026-11-01', 'CREATININE', 90),
      pt('2026-11-01', 'HCT', 50),
    ];
    const cards = buildHealthScoreCards({
      labs,
      labAnalysis: lab({ homaIR: 3 }),
      age: 30,
      sex: 'male',
      weightKg: 80,
      heightCm: 180,
    });
    const by = Object.fromEntries(cards.map((c) => [c.id, c]));
    expect(by.homa.status).toBe('watch');
    expect(by.homa.value).toBe('3');
    // FIB-4 = 30 * 40 / (200 * sqrt(50)) = 0.849 → ok
    expect(by.fib4.value).toBe('0.85');
    expect(by.fib4.status).toBe('ok');
    expect(by.egfr.value).not.toBe('—');
    expect(['ok', 'watch']).toContain(by.egfr.status);
    // HCT 50 у мужчины ниже эритроцитоза (51) → ok
    expect(by.hct.status).toBe('ok');
    // ИМТ = 80 / 1.8² = 24.69 → ok
    expect(by.bmi.value).toBe('24.7');
    expect(by.bmi.status).toBe('ok');
  });

  it('ступени HCT (51 → watch, 54 → alert), ИМТ 32 → alert, latestLabValue по последней дате', () => {
    expect(
      buildHealthScoreCards({ labs: [pt('2026-11-01', 'HCT', 51)], sex: 'male' }).find((c) => c.id === 'hct')!.status,
    ).toBe('watch');
    expect(
      buildHealthScoreCards({ labs: [pt('2026-11-01', 'HCT', 54)], sex: 'male' }).find((c) => c.id === 'hct')!.status,
    ).toBe('alert');
    expect(buildHealthScoreCards({ weightKg: 100, heightCm: 175 }).find((c) => c.id === 'bmi')!.status).toBe('alert');
    expect(latestLabValue([pt('2026-10-01', 'ALT', 20), pt('2026-11-01', 'ALT', 40)], ['ALT'])).toBe(40);
  });
});

describe('prevention-due — Pr1/Pr4 календарь 4 состояний', () => {
  it('фаза → ключ требований; пустая фаза = baseline', () => {
    expect(resolvePreventionPhaseKey('course')).toBe('on_cycle');
    expect(resolvePreventionPhaseKey('pct')).toBe('pct');
    expect(resolvePreventionPhaseKey('post_pct')).toBe('post_pct');
    expect(resolvePreventionPhaseKey('')).toBe('baseline');
    expect(resolvePreventionPhaseKey('none')).toBe('baseline');
  });

  it('без анализов: несданные группы — overdue, ретейста нет', () => {
    const items = buildPreventionPlan({ labs: [], phase: '', now: new Date('2027-01-10T12:00:00') });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.state === 'overdue')).toBe(true);
    expect(items.some((i) => i.id === 'retest:panel')).toBe(false);
    const sum = summarizePrevention(items);
    expect(sum.overdue).toBe(items.length);
    expect(sum.now + sum.soon + sum.planned).toBe(0);
    // группы сгруппированы по системам (id вида labs:baseline:<system>)
    expect(items[0].id.startsWith('labs:baseline:')).toBe(true);
    expect(items[0].markers && items[0].markers.length).toBeGreaterThan(0);
  });

  it('свежие анализы: недостающие маркеры — план; пересдача через ~4 недели → soon', () => {
    const now = new Date('2027-01-10T12:00:00');
    // 3 дня назад сдан только ALT — остальное из baseline не сдано
    const items = buildPreventionPlan({ labs: [pt('2027-01-07', 'ALT', 25)], phase: '', now });
    const group = items.find((i) => i.id.startsWith('labs:baseline:'));
    expect(group).toBeTruthy();
    expect(group!.state).toBe('planned');
    const retest = items.find((i) => i.id === 'retest:panel')!;
    expect(retest).toBeTruthy();
    expect(retest.dueDate).toBe('2027-02-04');
    expect(retest.state).toBe('soon');
    expect(retest.detail).toContain('шаг 4 недели');
  });

  it('старые анализы (45 дней): несданные группы — «сейчас», пересдача — overdue', () => {
    const now = new Date('2027-01-10T12:00:00');
    const items = buildPreventionPlan({ labs: [pt('2026-11-26', 'ALT', 25)], phase: '', now });
    const group = items.find((i) => i.id.startsWith('labs:baseline:'))!;
    expect(group.state).toBe('now');
    const retest = items.find((i) => i.id === 'retest:panel')!;
    expect(retest.state).toBe('overdue');
    // сортировка: overdue выше now/planned
    expect(items[0].state).toBe('overdue');
  });
});
