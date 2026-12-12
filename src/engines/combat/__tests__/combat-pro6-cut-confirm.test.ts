import { describe, it, expect } from 'vitest';
import { buildWeightCutProtocol, weightCutProtocolAudit } from '../../combat/combat-weight-cut.engine';

/**
 * PRO-6: гейт подтверждения закрывал только воду/угли, а Na-срез и сауна
 * оставались активными при сгонке >5 кг. Политика теперь одна для четырёх рычагов.
 */
describe('PRO-6: >5 кг без подтверждения — вода/угли/Na/сауна стабильны', () => {
  it('build без подтверждения: sodium stable, heat off', () => {
    const p = buildWeightCutProtocol(6)!;
    expect(p.waterMode).toBe('stable');
    expect(p.carbMode).toBe('stable');
    expect(p.sodiumMode).toBe('stable');
    expect(p.heatSessions).toBe(false);
  });

  it('build с подтверждением: экстремальные режимы сохраняются', () => {
    const p = buildWeightCutProtocol(6, {
      confirmedManipulation: true,
      waterMode: 'load_cut',
      carbMode: 'deplete_reload',
      sodiumMode: 'moderate_cut',
      heatSessions: true,
    })!;
    expect(p.waterMode).toBe('load_cut');
    expect(p.carbMode).toBe('deplete_reload');
    expect(p.sodiumMode).toBe('moderate_cut');
    expect(p.heatSessions).toBe(true);
  });

  it('аудит блокирует ручной протокол с Na-срезом/сауной без подтверждения', () => {
    const p = buildWeightCutProtocol(6, {
      confirmedManipulation: true,
      sodiumMode: 'moderate_cut',
      heatSessions: true,
    })!;
    const unconfirmed = { ...p, confirmedManipulation: false };
    const errs = weightCutProtocolAudit(unconfirmed).errors;
    expect(errs.some((e) => e.includes('Na-срез/сауна'))).toBe(true);
    const confirmed = weightCutProtocolAudit(p).errors;
    expect(confirmed.some((e) => e.includes('Na-срез/сауна'))).toBe(false);
  });

  it('≤5 кг срез Na/сауна не требуют подтверждения', () => {
    const p = buildWeightCutProtocol(5, { heatSessions: true, sodiumMode: 'moderate_cut' })!;
    expect(weightCutProtocolAudit(p).errors.some((e) => e.includes('Na-срез/сауна'))).toBe(false);
  });
});
