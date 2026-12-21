/**
 * arm-feature-flags.ts — ARM-R22: фича-флаги ARM-планировщика (безопасное хранение).
 */
export type ArmFeatureFlag =
  | 'armPlannerV2'
  | 'armReadyPrograms'
  | 'armModes'
  | 'armExplanations'
  | 'armPedContext'
  | 'armRuntimeBridge'
  | 'armUnifiedMeasurements';

export const ARM_FEATURE_FLAGS_KEY = 'he_arm_feature_flags_v1';

export const ARM_FEATURE_FLAG_DEFAULTS: Record<ArmFeatureFlag, boolean> = {
  armPlannerV2: true,
  armReadyPrograms: true,
  armModes: true,
  armExplanations: true,
  armPedContext: true,
  armRuntimeBridge: true,
  armUnifiedMeasurements: true,
};

function readRaw(): Record<string, boolean> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(ARM_FEATURE_FLAGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getArmFeatureFlags(): Record<ArmFeatureFlag, boolean> {
  const raw = readRaw();
  const out = { ...ARM_FEATURE_FLAG_DEFAULTS };
  for (const k of Object.keys(out) as ArmFeatureFlag[]) {
    if (typeof raw[k] === 'boolean') out[k] = raw[k] as boolean;
  }
  return out;
}

export function isArmFeatureEnabled(flag: ArmFeatureFlag): boolean {
  return getArmFeatureFlags()[flag];
}

export function setArmFeatureFlag(flag: ArmFeatureFlag, enabled: boolean): boolean {
  if (!(flag in ARM_FEATURE_FLAG_DEFAULTS)) return false;
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = readRaw();
    raw[flag] = !!enabled;
    localStorage.setItem(ARM_FEATURE_FLAGS_KEY, JSON.stringify(raw));
    return true;
  } catch {
    return false;
  }
}

export function resetArmFeatureFlags(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_FEATURE_FLAGS_KEY);
  } catch {
    /* ignore */
  }
}
