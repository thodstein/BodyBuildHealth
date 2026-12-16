/**
 * arm-consent.ts — единый consent-marker для тестовых/health-замеров ARM.
 *
 * `'1'` — согласие на локальное хранение, `'0'` — отказ (переживает reload).
 * Hub использует тот же ключ; store-модули проверяют его до записи, чтобы
 * прямые вызовы (импорт результата, вкладки) не обходили гейт.
 */
export const ARM_CONSENT_KEY = 'he_arm_consent_v1';

export function armConsentGranted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ARM_CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function armConsentRefused(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ARM_CONSENT_KEY) === '0';
  } catch {
    return false;
  }
}

/**
 * Все ARM health-ключи (общий хаб, армлифтинг-хаб, согласованные store-модули):
 * чистятся одним набором при wipe и повторном согласии после отказа — иначе
 * смена marker '0'→'1' в одном хабе открывала бы скрытые ключи другого.
 */
export const ARM_HEALTH_STORAGE_KEYS = [
  'he_arm_diagnostics_hub_v4',
  'he_arm_diagnostics_hub_p1',
  'he_arm_table_iq',
  'he_arm_matchup',
  'he_arm_force_trials',
  'he_arm_measure_history',
  'he_arm_platform_log',
  'he_arm_asymmetry_hist',
  'he_arm_humerus_checks',
  'he_arm_diag_redflags',
  'he_arm_diag_scenarios',
  'he_arm_checkins_v1',
  'he_arm_annotations_v1',
  'he_arm_preferred_corr_v1',
  'he_armlifting_diag_v1',
  'he_armlifting_diag2_v1',
  'he_armlifting_diag_history',
  'he_armlift_preferred_corr_v1',
  'he_armlift_annual_sync_v1',
  'he_arm_grip_card_v1',
  'he_arm_technique_card_v1',
] as const;

export function clearArmHealthStorage(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    for (const key of ARM_HEALTH_STORAGE_KEYS) localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}
