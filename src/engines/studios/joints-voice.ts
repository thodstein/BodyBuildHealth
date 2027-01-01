/**
 * joints-voice.ts — JT W13 (SX-18): голосовой ввод заметок дневника (Web Speech API).
 *
 * Опционально: без поддержки/разрешения — обычное поле ввода (кнопка не показывается
 * или возвращает false). Ничего не отправляется в сеть (распознавание — средствами ОС/браузера).
 */
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechCtor | null {
  try {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
  } catch {
    return null;
  }
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

/**
 * Запустить распознавание (ru-RU, одна фраза). Возвращает false, если API недоступно.
 * Результат приходит в onResult (текст), по завершении — onEnd.
 */
export function startVoiceDictation(onResult: (text: string) => void, onEnd?: (error?: string) => void): boolean {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return false;
  try {
    const rec = new Ctor();
    rec.lang = 'ru-RU';
    rec.continuous = false;
    rec.interimResults = false;
    let got = false;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        const alt = ev.results[i]?.[0]?.transcript;
        if (alt) parts.push(alt);
      }
      const text = parts.join(' ').trim();
      if (text) {
        got = true;
        onResult(text);
      }
    };
    rec.onerror = (ev) => {
      onEnd?.(ev.error || 'error');
    };
    rec.onend = () => {
      if (got) onEnd?.();
    };
    rec.start();
    return true;
  } catch {
    return false;
  }
}

/** Слить надиктованный текст в заметку (лимит как у дневника). */
export function appendDictatedText(note: string, dictated: string, maxLen = 500): string {
  const t = dictated.trim();
  if (!t) return note;
  const merged = note.trim() ? `${note.trim()} ${t}` : t;
  return merged.slice(0, maxLen);
}
