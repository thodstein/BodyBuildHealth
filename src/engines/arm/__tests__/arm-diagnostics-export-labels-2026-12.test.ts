/**
 * arm-diagnostics-export-labels-2026-12.test.ts — волна 20: значения
 * level/technique/scoreLevel/cause/matchPhase в HTML/CSV-экспорте диагностики
 * движения — по-русски (неизвестные — fallback как есть).
 */
import { describe, it, expect } from 'vitest';
import { buildArmDiagnosticsCsv, buildArmDiagnosticsHtml } from '../arm-diagnostics-export.engine';

const data: any = {
  date: '2026-12-19',
  level: 'intermediate',
  technique: 'toproll',
  score: 72,
  scoreLevel: 'warn',
  verificationPct: 35,
  points: [
    {
      weakPoint: 'pron_open',
      label: 'Пронация — вход',
      angleRangeDeg: [90, 120],
      keyJoint: 'пронация',
      cause: 'volume (60%)',
      causeFix: 'Добрать объём',
    },
  ],
  movement: { matchPhase: 'mid', start: 'старт ок' },
};

describe('arm diagnostics export labels (wave 20)', () => {
  it('HTML: уровень/техника/scoreLevel/причина/фаза движения по-русски', () => {
    const h = buildArmDiagnosticsHtml(data);
    expect(h).toContain('Уровень средний');
    expect(h).toContain('техника Топролл (outside)');
    expect(h).toContain('RSS 72 (внимание, v35%)');
    expect(h).toContain('объём (60%)');
    expect(h).toContain('Фаза: середина');
    expect(h).not.toContain('Уровень intermediate');
    expect(h).not.toContain('техника toproll');
    expect(h).not.toContain('RSS 72 (warn');
    expect(h).not.toContain('Фаза: mid');
  });

  it('CSV: причина и фаза движения по-русски; неизвестные значения — как есть', () => {
    const s = buildArmDiagnosticsCsv(data);
    expect(s).toContain('объём (60%)');
    expect(s).toContain('середина');
    expect(s).not.toContain('volume (60%)');

    const unknown = buildArmDiagnosticsHtml({
      ...data,
      level: 'custom_level',
      technique: 'custom_tech',
      scoreLevel: 'custom_sev',
      points: [{ weakPoint: 'x', label: 'y', cause: 'customcause (10%)' }],
      movement: { matchPhase: 'custom_phase' },
    });
    expect(unknown).toContain('Уровень custom_level');
    expect(unknown).toContain('техника custom_tech');
    expect(unknown).toContain('custom_sev');
    expect(unknown).toContain('customcause (10%)');
    expect(unknown).toContain('Фаза: custom_phase');
  });
});
