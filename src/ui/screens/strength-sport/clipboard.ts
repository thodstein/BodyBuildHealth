/**
 * clipboard.ts — единый честный copy для strength-sport UI.
 *
 * Раньше карточки писали в clipboard «на веру» (ловили reject в no-op и сразу
 * показывали «Скопировано»). Теперь успех подтверждается фактом:
 * на АПК выдача идёт через core/apk-share (Share/clipboard/textarea-fallback),
 * а явный nav-override (тесты) сохраняет прежнюю семантику.
 */

import { copyOrShareText } from '../../../core/apk-share';

export interface ClipboardLike {
  writeText?: (text: string) => Promise<void> | void;
}

/**
 * Копирует текст в буфер обмена. Никогда не бросает.
 * @returns true только при подтверждённом копировании.
 */
export async function copyText(text: string, nav?: { clipboard?: ClipboardLike } | null): Promise<boolean> {
  // Явный nav передан (юнит-тесты/инъекция) — прежняя логика без apk-share.
  if (nav !== undefined) {
    let clip: ClipboardLike | undefined;
    try {
      clip = nav?.clipboard;
    } catch {
      clip = undefined;
    }

    if (clip && typeof clip.writeText === 'function') {
      try {
        await clip.writeText(String(text));
        return true;
      } catch {
        return false;
      }
    }

    // Fallback для окружений без Clipboard API (старый WebView/приватный режим).
    try {
      if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
      const host = document.body || document.documentElement;
      if (!host) return false;
      const ta = document.createElement('textarea');
      ta.value = String(text);
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      host.appendChild(ta);
      try {
        ta.focus();
        ta.select();
        return document.execCommand('copy') === true;
      } finally {
        if (ta.parentNode) ta.parentNode.removeChild(ta);
      }
    } catch {
      return false;
    }
  }

  // Default-ветка: единый слой выдачи АПК (native Share / clipboard / fallback).
  try {
    const out = await copyOrShareText(String(text));
    return out !== 'failed';
  } catch {
    return false;
  }
}
