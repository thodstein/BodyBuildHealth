import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';

const ROOT = resolve(__dirname, '../../../..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('P1-7: решение по VBT — вне UI, движок для legacy/LVP, LVP оставлен', () => {
  it('новый план из конструктора не содержит VBT-полей', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 80, cleanJerk: 100 },
    } as any);
    const snap: any = p.inputSnapshot || {};
    expect(snap.velocityLossPct).toBeUndefined();
    expect(snap.vbtPerLift).toBeUndefined();
    expect(snap.vbtMap).toBeUndefined();
    expect(snap.velocityHistory).toBeUndefined();
  });

  it('legacy-вход с velocityLossPct по-прежнему собирается (обратная совместимость)', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 80, cleanJerk: 100 },
      velocityLossPct: 16,
    } as any);
    expect(p.weeksData.length).toBeGreaterThan(0);
    expect(p.weeksData[0].sessions.length).toBeGreaterThan(0);
  });

  it('источники UI: в конструкторе/мастере нет VBT-ввода, LVP-калибровка на месте', () => {
    // Группа конструктора: сам экран + вынесенные сезонный контроллер и шаги/карточки.
    const ctor = [
      'src/ui/screens/strength-sport/StrengthSportConstructor.tsx',
      'src/ui/screens/strength-sport/strength-sport-season-controller.ts',
      'src/ui/screens/strength-sport/StrengthSportQualityStep.tsx',
      'src/ui/screens/strength-sport/StrengthSportExportStep.tsx',
      'src/ui/screens/strength-sport/StrengthSportSeasonCard.tsx',
      'src/ui/screens/strength-sport/StrengthSportCheckinCard.tsx',
      'src/ui/screens/strength-sport/StrengthSportEquipmentHealthCard.tsx',
      'src/ui/screens/strength-sport/StrengthSportOutsideStep.tsx',
      'src/ui/screens/strength-sport/StrengthSportToolsStep.tsx',
      'src/ui/screens/strength-sport/StrengthSportGymProfilesBlock.tsx',
    ]
      .map(read)
      .join('\n');
    const wizard = read('src/ui/screens/strength-sport/useStrengthSportWizard.ts');
    expect(ctor).not.toMatch(/velocityLossPct\s*:/);
    expect(ctor).not.toMatch(/setVelocityLoss/);
    expect(wizard).not.toMatch(/setVelocityLossPct/);
    expect(wizard).not.toMatch(/setVbtPerLift/);
    expect(ctor).toContain('calibrateLVP');
    expect(ctor).toContain('lvpLift');
    expect(wizard).toContain('lvpLift');
  });

  it('решение зафиксировано в мастере (VBT убран), движок VBT сохранён для legacy/LVP', () => {
    const wizard = read('src/ui/screens/strength-sport/useStrengthSportWizard.ts');
    expect(wizard).toMatch(/VBT[\s\S]{0,30}убран/i);
    const vbt = read('src/engines/strength-sport/strength-sport-vbt.engine.ts');
    expect(vbt).toContain('export function velocityForSS');
    expect(vbt).toContain('export function estimate1RMFromVelocitySS');
    // В движке нет нормативных обещаний «доказано» без оговорки.
    expect(vbt).not.toMatch(/доказано/i);
  });
});
