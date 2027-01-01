/**
 * download-export.ts — небольшие DOM-хелперы для экспорта из калькулятора:
 * скачивание текста (.ics/.txt) и печать HTML-документа (PDF через диалог печати).
 * На Windows desktop — системные диалоги Electron (desktopSaveTextFile /
 * desktopPrintHtml), чтобы не зависеть от <a download>/window.open оболочки.
 * Безопасны в SSR/jsdom: при отсутствии нужных API возвращают false, не бросают.
 */
import { isDesktopApp } from '../../../core/app-platform';
import { desktopPrintHtml, desktopSaveTextFile } from '../../../core/desktop-bridge';

export interface DownloadTextFileOptions {
  /** Пропустить desktop-мост и скачать через Blob/`<a download>` (fallback после отказа моста). */
  forceBlob?: boolean;
}

export function downloadTextFile(
  filename: string,
  text: string,
  mime = 'text/plain;charset=utf-8',
  options?: DownloadTextFileOptions,
): boolean {
  if (!options?.forceBlob && isDesktopApp()) {
    // Windows: системный диалог сохранения файла (sync-API — запускаем и
    // сообщаем «принято в работу»; отмена/ошибка не роняют вызывающий экран).
    void desktopSaveTextFile(filename, text).catch(() => {});
    return true;
  }
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
  try {
    let url = '';
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([text], { type: mime });
      url = URL.createObjectURL(blob);
    }
    if (!url) return false;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
      } catch {
        /* уже отозван */
      }
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

export function openPrintWindow(html: string, opts: { width?: number; height?: number } = {}): boolean {
  if (isDesktopApp()) {
    // Windows: системный диалог печати Electron вместо popup-окна.
    void desktopPrintHtml(html).catch(() => {});
    return true;
  }
  if (typeof window === 'undefined') return false;
  try {
    const w = window.open('', '_blank', `width=${opts.width ?? 900},height=${opts.height ?? 800}`);
    if (!w) return false;
    w.document.write(html);
    w.document.close();
    setTimeout(() => {
      try {
        w.print();
      } catch {
        /* окно закрыли до печати */
      }
    }, 300);
    return true;
  } catch {
    return false;
  }
}
