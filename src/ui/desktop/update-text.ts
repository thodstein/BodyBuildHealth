/**
 * update-text.ts — общие тексты и вычисления для UI автообновления Windows.
 *
 * Ошибки приходят из main-процесса кодом (errorCode) и русской деталью (error).
 * Код важнее детали: он переводится на RU/EN, а деталь используется только как
 * запасной вариант для неизвестного кода. Проценты всегда 0..100.
 */

import type { DesktopUpdateHistoryEvent, DesktopUpdateStatus } from '../../core/desktop-bridge';

/** Ошибка обновления по коду из main-процесса (RU/EN); неизвестный код → detail или общий текст. */
export function desktopUpdateErrorText(code: string, fallback: string, en: boolean): string {
  const normalized = String(code || '')
    .trim()
    .toLowerCase();
  const detail = String(fallback || '').trim();

  switch (normalized) {
    case 'network':
      return en
        ? 'Cannot reach the update server. Check your internet connection — the attempt will retry automatically.'
        : 'Нет связи с сервером обновлений. Проверьте интернет — попытка повторится автоматически.';
    case 'feed':
      if (detail) return detail;
      return en
        ? 'The release has no suitable Windows installer — auto-update is postponed.'
        : 'В релизе нет подходящего Windows-установщика — автообновление отложено.';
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
    case 'disk-space':
      return en
        ? 'Not enough free disk space to download the update. Free up some space and try again.'
        : 'Недостаточно места на диске для загрузки обновления. Освободите место и попробуйте снова.';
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

/** Дата события истории обновлений: `ДД.ММ ЧЧ:ММ` (локальное время). */
export function desktopUpdateHistoryTime(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Строка события истории автообновлений Windows (RU/EN). */
export function desktopUpdateHistoryLine(event: DesktopUpdateHistoryEvent, en: boolean): string {
  const latest = String(event.latestVersion || '').trim();
  const from = String(event.fromVersion || '').trim();
  switch (event.phase) {
    case 'available':
      return en ? `Update ${latest} available` : `Доступно обновление ${latest}`;
    case 'downloading':
      return en ? `Downloading ${latest}` : `Скачивание обновления ${latest}`;
    case 'verifying':
      return en ? `Verifying ${latest}` : `Проверка обновления ${latest}`;
    case 'ready':
      return en ? `Update ${latest} ready to install` : `Обновление ${latest} готово к установке`;
    case 'installing':
      return en ? `Installing ${latest}` : `Установка обновления ${latest}`;
    case 'installed':
      return en ? `Installed: ${from || '—'} → ${latest || '—'}` : `Установлено: ${from || '—'} → ${latest || '—'}`;
    case 'up-to-date':
      return en ? `Up to date (${from || latest || '—'})` : `Установлена последняя версия (${from || latest || '—'})`;
    case 'error':
      return en
        ? `Error: ${desktopUpdateErrorText(event.errorCode, event.message, true)}`
        : `Ошибка: ${desktopUpdateErrorText(event.errorCode, event.message, false)}`;
    default:
      return event.message || event.phase;
  }
}
