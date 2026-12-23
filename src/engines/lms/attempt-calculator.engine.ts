/**
 * attempt-calculator.engine.ts — расчёт попыток с учётом velocity (MVT 0.15-0.25) + RPE
 * Opener 0.35-0.40 м/с (уверенно), Second 0.28-0.33, Third ~MVT
 */
import { mvtForLift, pctForVelocity, velocityForPct } from '../pro/vbt.engine';
import type { VBTLift } from '../pro/vbt.engine';

export type AttemptSet = { weight: number; velocity: number; pct: number; note: string };

export function velocityAttempts(e1RM: number, lift: VBTLift, strategy: 'conservative'|'balanced'|'aggressive' = 'balanced'): { opener: AttemptSet; second: AttemptSet; third: AttemptSet } {
  const mvt = mvtForLift(lift);
  const safe1RM = Number.isFinite(e1RM) && e1RM > 0 ? e1RM : 0;
  // Калибровка под LVP каждого движения (у приседа LVP[1.00]=0.30, у жима 0.16, у тяги 0.20):
  // opener уверенно (~90–92%), second солидно (~95–97%), third ~100–102.5% (без дубля 100%/100%).
  const liftOpenerBase: Record<VBTLift, number> = {
    squat: 0.45,
    bench: 0.31,
    deadlift: 0.35,
    ohp: 0.32,
    row: 0.36,
  };
  const liftSecondDelta: Record<VBTLift, number> = {
    squat: strategy === 'conservative' ? 0.05 : strategy === 'aggressive' ? 0.09 : 0.07,
    bench: strategy === 'conservative' ? 0.05 : strategy === 'aggressive' ? 0.09 : 0.07,
    deadlift: strategy === 'conservative' ? 0.05 : strategy === 'aggressive' ? 0.09 : 0.07,
    ohp: strategy === 'conservative' ? 0.05 : strategy === 'aggressive' ? 0.08 : 0.06,
    row: strategy === 'conservative' ? 0.05 : strategy === 'aggressive' ? 0.08 : 0.06,
  };

  const openerV = liftOpenerBase[lift] ?? 0.37;
  const secondV = Math.max(mvt + 0.06, Number((openerV - (liftSecondDelta[lift] ?? 0.07)).toFixed(2)));
  const thirdV = Number((mvt + 0.02).toFixed(2));

  const openerPctRaw = pctForVelocity(lift, openerV);
  const secondPctRaw = pctForVelocity(lift, secondV);
  const thirdPctRaw = pctForVelocity(lift, thirdV);

  // Гарантия монотонности попыток без дубля 100%/100% на приседе (где LVP клампит <= 0.30 в 1.00)
  const openerPct = Math.min(0.93, Math.max(0.86, openerPctRaw));
  const secondPct = Math.min(0.985, Math.max(openerPct + 0.03, secondPctRaw));
  const thirdTargetBoost = strategy === 'aggressive' ? 1.03 : strategy === 'conservative' ? 1.0 : 1.015;
  const thirdPct = Math.max(secondPct + 0.025, Math.max(thirdPctRaw, thirdTargetBoost));

  const roundPlate = (v: number) => Math.round(v / 2.5) * 2.5;
  const openerWeight = roundPlate(safe1RM * openerPct);
  const secondWeight = Math.max(openerWeight + 2.5, roundPlate(safe1RM * secondPct));
  const thirdWeight = Math.max(secondWeight + 2.5, roundPlate(safe1RM * thirdPct));

  const opener = { weight: safe1RM > 0 ? openerWeight : 0, velocity: openerV, pct: Math.round(openerPct * 1000) / 10, note: `Opener ~${openerV.toFixed(2)} м/с — уверенно, тройник на любой день` };
  const second = { weight: safe1RM > 0 ? secondWeight : 0, velocity: secondV, pct: Math.round(secondPct * 1000) / 10, note: `Second ~${secondV.toFixed(2)} м/с — солидный сингл, запас на третью` };
  const third = { weight: safe1RM > 0 ? thirdWeight : 0, velocity: thirdV, pct: Math.round(thirdPct * 1000) / 10, note: `Third ~MVT ${mvt.toFixed(2)}+0.02 — около отказа, по скорости последней трен. нед` };
  return { opener, second, third };
}
