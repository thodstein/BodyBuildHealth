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
