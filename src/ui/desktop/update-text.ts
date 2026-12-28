/**
 * update-text.ts — общие тексты и вычисления для UI автообновления Windows.
 *
 * Ошибки приходят из main-процесса кодом (errorCode) и русской деталью (error).
 * Код важнее детали: он переводится на RU/EN, а деталь используется только как
 * запасной вариант для неизвестного кода. Проценты всегда 0..100.
 */

import type { DesktopUpdateStatus } from '../../core/desktop-bridge';

/** Ошибка обновления по коду из main-процесса (RU/EN); неизвестный код → detail или общий текст. */
export function desktopUpdateErrorText(code: string, fallback: string, en: boolean): string {
  const normalized = String(code || '')
    .trim()
    .toLowerCase();
  const detail = String(fallback || '').trim();

  switch (normalized) {
    case 'network':
    case 'feed':
      return en
        ? 'Cannot reach the update server. Check your internet connection — the attempt will retry automatically.'
        : 'Нет связи с сервером обновлений. Проверьте интернет — попытка повторится автоматически.';
    case 'checksum-missing':
      return en
        ? 'The release has no installer checksum — auto-update is postponed for safety.'
        : 'В релизе нет контрольной суммы установщика — автообновление отложено ради безопасности.';
    case 'checksum':
      return en
        ? 'Installer checksum mismatch — the file was removed.'
        : 'Контрольная сумма установщика не совпала — файл удалён.';
    case 'signature':
      return en
        ? 'The installer signature is corrupted or invalid — installation rejected.'
        : 'Подпись установщика повреждена или недействительна — установка отклонена.';
    case 'download':
    case 'io':
      return en
        ? 'Could not download the installer. Check disk space and your connection.'
        : 'Не удалось скачать установщик. Проверьте место на диске и соединение.';
    case 'install':
      return en ? 'Could not start the update installation.' : 'Не удалось запустить установку обновления.';
    default:
      if (detail) return detail;
      return en ? 'Could not update the app. Please try again.' : 'Не удалось обновить приложение. Попробуйте ещё раз.';
  }
}

/** Строка о проверке целостности/подписи готового установщика; пустая строка — не показывать. */
export function desktopUpdateSignatureNote(status: Pick<DesktopUpdateStatus, 'signatureStatus'>, en: boolean): string {
  switch (status.signatureStatus) {
    case 'valid':
      return en ? 'Installer signature verified' : 'Подпись установщика проверена';
    case 'unsigned':
      return en
        ? 'Checksum verified · installer is unsigned (SmartScreen may warn)'
        : 'Контрольная сумма проверена · установщик без подписи (SmartScreen может предупредить)';
    case 'unknown':
      return en
        ? 'Checksum verified · signature could not be checked'
        : 'Контрольная сумма проверена · подпись проверить не удалось';
    case 'invalid':
      return en ? 'Installer signature is invalid' : 'Подпись установщика недействительна';
    default:
      return '';
  }
}

/** Процент прогресса 0..100 (целое), безопасно для NaN/выхода за границы. */
export function desktopUpdatePercent(percent: number): number {
  const value = Number.isFinite(percent) ? percent : 0;
  return Math.max(0, Math.min(100, Math.round(value * 100)));
}
