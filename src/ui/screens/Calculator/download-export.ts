/**
 * download-export.ts — небольшие DOM-хелперы для экспорта из калькулятора:
 * скачивание текста (.ics/.txt) и печать HTML-документа (PDF через диалог печати).
 * Безопасны в SSR/jsdom: при отсутствии нужных API возвращают false, не бросают.
 */

export function downloadTextFile(filename: string, text: string, mime = 'text/plain;charset=utf-8'): boolean {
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
