/**
 * VoiceFoodPanel.tsx — первый класс голосового ввода еды в дневнике питания.
 *
 * Один тап по микрофону → говорим («курица двести грамм», «в обед гречка
 * сто грамм», «два яйца») → каждая финальная фраза сразу разбирается в
 * позиции очереди дневника; в панели видно, что услышано, что распознано и
 * что не нашлось в базе (без выдуманных КБЖУ). Приём пищи из фразы («в обед»)
 * переключает чипы приёма наверху листа.
 *
 * Источник диктовки — общий note-speech: нативный HeSpeech в APK (сам
 * перезапускается, пока не нажали «Стоп») и web SpeechRecognition вне APK.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { startDictation, openMicrophoneSettings, type DictationSession } from '../../../../engines/note-speech';
import { isCapacitorNative } from '../../../../core/app-platform';
import { warmVoiceFoodCatalog } from './voice-food-parser';

export interface VoiceOutcomeItem {
  name: string;
  grams: number;
  kcal: number;
}

export interface VoiceOutcome {
  raw: string;
  normalized: string;
  mealType?: string;
  items: VoiceOutcomeItem[];
  unresolved: string[];
}

interface VoiceFoodPanelProps {
  /** Сразу начать слушать при открытии (тап по «Еда голосом» = один тап). */
  autoStart?: boolean;
  onClose: () => void;
  /** Текущий приём пищи — для подписи; переключение делает onUtterance. */
  mealType: string;
  queueCount: number;
  queueKcal: number;
  /** Сохранить всю очередь (кнопка в панели). */
  onSaveAll: () => void;
  /** Разобрать фразу и добавить позиции в очередь; вернуть итог для истории. */
  onUtterance: (raw: string) => VoiceOutcome;
  /** Переключиться на текстовый OCR-ввод (фолбэк). */
  onOpenTextFallback: () => void;
  /** Отправить непонятое название в ручной поиск. */
  onSearchFallback: (query: string) => void;
}

interface VoiceHistoryEntry {
  id: number;
  raw: string;
  mealType?: string;
  items: VoiceOutcomeItem[];
  unresolved: string[];
}

/** Отказы, которые лечатся только разрешением в настройках Android. */
const VOICE_PERMISSION_CODES = new Set([
  'no-permission',
  'permission-blocked',
  'permission-timeout',
  'permission-request-failed',
  'no-activity',
]);

const VOICE_UNAVAILABLE_TEXT =
  'Голос недоступен на этом устройстве: нет ни системной диктовки, ни распознавания в браузере.';

export const VoiceFoodPanel: React.FC<VoiceFoodPanelProps> = ({
  autoStart = true,
  onClose,
  mealType,
  queueCount,
  queueKcal,
  onSaveAll,
  onUtterance,
  onOpenTextFallback,
  onSearchFallback,
}) => {
  const [dictating, setDictating] = useState(false);
  const [starting, setStarting] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [micSettingsNeeded, setMicSettingsNeeded] = useState(false);
  const [history, setHistory] = useState<VoiceHistoryEntry[]>([]);

  const sessionRef = useRef<DictationSession | null>(null);
  const startingRef = useRef(false);
  /** Поколение сессии: стоп/закрытие отменяет опоздавший ответ startDictation. */
  const seqRef = useRef(0);
  const mountedRef = useRef(false);
  const historyIdRef = useRef(0);
  const rootRef = useRef<HTMLElement | null>(null);
  const onUtteranceRef = useRef(onUtterance);
  useEffect(() => {
    onUtteranceRef.current = onUtterance;
  }, [onUtterance]);

  const stop = useCallback(() => {
    seqRef.current += 1;
    startingRef.current = false;
    const session = sessionRef.current;
    sessionRef.current = null;
    try {
      session?.stop();
    } catch {
      /* ignore */
    }
    setDictating(false);
    setStarting(false);
    setInterim('');
  }, []);

  const start = useCallback(async () => {
    if (startingRef.current || sessionRef.current) return;
    startingRef.current = true;
    const seq = ++seqRef.current;
    setStarting(true);
    setError('');
    setMicSettingsNeeded(false);
    setInterim('');
    // Причина отказа может прийти из движка ДО возврата null — тогда не
    // затираем её общим «недоступно» (как в OCR-панели и заметках).
    let reported = false;
    try {
      const session = await startDictation({
        lang: 'ru-RU',
        onText: (text, final) => {
          if (!mountedRef.current || seq !== seqRef.current) return;
          const heard = String(text || '').trim();
          if (!heard) return;
          if (!final) {
            setInterim(heard);
            return;
          }
          setInterim('');
          try {
            const outcome = onUtteranceRef.current(heard);
            if (!mountedRef.current || seq !== seqRef.current) return;
            if (outcome && (outcome.items.length || outcome.unresolved.length || outcome.mealType)) {
              setHistory((prev) =>
                [
                  {
                    id: ++historyIdRef.current,
                    raw: heard,
                    mealType: outcome.mealType,
                    items: outcome.items || [],
                    unresolved: outcome.unresolved || [],
                  },
                  ...prev,
                ].slice(0, 6),
              );
            }
          } catch {
            if (mountedRef.current && seq === seqRef.current) {
              setHistory((prev) =>
                [{ id: ++historyIdRef.current, raw: heard, items: [], unresolved: [heard] }, ...prev].slice(0, 6),
              );
            }
          }
        },
        onError: (message) => {
          reported = true;
          if (!mountedRef.current || seq !== seqRef.current) return;
          setError(message);
          setDictating(false);
          setInterim('');
        },
        onErrorCode: (code) => {
          if (VOICE_PERMISSION_CODES.has(code) && mountedRef.current) setMicSettingsNeeded(true);
        },
        onEnd: () => {
          if (seq !== seqRef.current) return;
          if (mountedRef.current) {
            setDictating(false);
            setInterim('');
          }
          sessionRef.current = null;
        },
      });
      if (!mountedRef.current || seq !== seqRef.current) {
        // Панель закрыли/нажали «Стоп», пока мост запускал движок — гасим сессию.
        try {
          session?.stop();
        } catch {
          /* ignore */
        }
        return;
      }
      if (session) {
        sessionRef.current = session;
        setDictating(true);
      } else if (!reported) {
        setError(VOICE_UNAVAILABLE_TEXT);
      }
    } catch {
      if (mountedRef.current && seq === seqRef.current) {
        setError('Не удалось запустить голосовой ввод. Попробуйте ещё раз или введите текстом.');
      }
    } finally {
      if (seq === seqRef.current) {
        startingRef.current = false;
        if (mountedRef.current) setStarting(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    // Прогреваем каталог, пока пользователь говорит: первая фраза разберётся мгновенно.
    warmVoiceFoodCatalog();
    // Открыли голос из строки поиска после прокрутки тела листа — панель должна быть видна.
    const root = rootRef.current;
    if (root && typeof root.scrollIntoView === 'function') {
      try {
        root.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch {
        /* WebView без options */
      }
    }
    if (autoStart) void start();
    return () => {
      mountedRef.current = false;
      seqRef.current += 1;
      startingRef.current = false;
      const session = sessionRef.current;
      sessionRef.current = null;
      try {
        session?.stop();
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = () => {
    if (dictating || starting) {
      stop();
      return;
    }
    void start();
  };

  const handleClose = () => {
    stop();
    onClose();
  };
  const handleSaveAll = () => {
    stop();
    onSaveAll();
  };
  const handleTextFallback = () => {
    stop();
    onOpenTextFallback();
  };
  const handleSearchFallback = (query: string) => {
    stop();
    // «Не нашёл 5 г сахара» → в поиск уходит «сахара», без количества/единицы.
    const cleaned = query.replace(/^\s*\d+(?:[.,]\d+)?\s*(?:г|мл|шт)\s+/i, '').trim();
    onSearchFallback(cleaned || query);
  };

  const state = dictating ? 'listening' : starting ? 'starting' : 'idle';
  const stateLabel = dictating
    ? '● Слушаю'
    : starting
      ? 'Запуск…'
      : error
        ? 'Нужно внимание'
        : history.length
          ? 'Готово'
          : 'Готов';
  const stageTitle = dictating
    ? 'Говорите — я запишу'
    : starting
      ? 'Запускаю микрофон…'
      : history.length
        ? 'Можно сказать ещё'
        : 'Нажмите на микрофон';
  const stageSub = dictating ? 'Название и граммы: «курица двести грамм»' : 'Один тап — и еда в очереди дневника';
  const micLabel = dictating
    ? 'Остановить голосовой ввод еды'
    : starting
      ? 'Запуск голосового ввода еды'
      : 'Начать голосовой ввод еды';

  return (
    <section
      ref={rootRef}
      className="nd-voice"
      aria-label="Голосовой ввод еды"
      data-voice-state={state}
      style={{
        padding: 14,
        borderRadius: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div className="nd-voice-head" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="nd-voice-badge" aria-hidden style={{ fontSize: 16 }}>
          🎙
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="nd-voice-title" style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2 }}>
            Еда голосом
          </div>
          <div className="nd-voice-subtitle" style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.3 }}>
            Скажите блюдо и граммы · приём:{' '}
            <span style={{ color: '#93c5fd', fontWeight: 700 }}>{mealType || 'Перекус'}</span>
          </div>
        </div>
        <span
          className="nd-voice-state-pill"
          data-state={state}
          style={{
            flexShrink: 0,
            fontSize: 9,
            fontWeight: 800,
            padding: '4px 8px',
            borderRadius: 999,
            background: dictating ? 'rgba(239,68,68,0.14)' : error ? 'rgba(245,158,11,0.14)' : 'rgba(96,165,250,0.12)',
            color: dictating ? '#fca5a5' : error ? '#fbbf24' : '#93c5fd',
            border: `1px solid ${dictating ? 'rgba(239,68,68,0.3)' : error ? 'rgba(245,158,11,0.28)' : 'rgba(96,165,250,0.24)'}`,
            whiteSpace: 'nowrap',
          }}
        >
          {stateLabel}
        </span>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Закрыть голосовой ввод"
          className="nd-voice-close"
          style={{
            width: 44,
            height: 44,
            flexShrink: 0,
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(255,255,255,0.05)',
            color: 'rgba(255,255,255,0.8)',
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          ✕
        </button>
      </div>

      <div
        className="nd-voice-stage"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
      >
        <button
          type="button"
          onClick={toggle}
          disabled={starting}
          aria-label={micLabel}
          aria-pressed={dictating}
          className="nd-voice-mic"
          style={{ cursor: starting ? 'wait' : 'pointer', opacity: starting ? 0.78 : 1 }}
        >
          <span className="nd-voice-ring" aria-hidden />
          <span className="nd-voice-ring nd-voice-ring--2" aria-hidden />
          <span aria-hidden>{dictating ? '⏹' : starting ? '⏳' : '🎤'}</span>
        </button>
        <div className="nd-voice-wave" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="nd-voice-bar" />
          ))}
        </div>
        <div
          className="nd-voice-stage-title"
          style={{ fontSize: 12, fontWeight: 800, color: '#fff', textAlign: 'center' }}
        >
          {stageTitle}
        </div>
        <div
          className="nd-voice-stage-sub"
          style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', textAlign: 'center' }}
        >
          {stageSub}
        </div>
      </div>

      <div
        role="status"
        aria-live="polite"
        className="nd-voice-interim"
        style={{
          minHeight: 34,
          padding: '8px 10px',
          borderRadius: 12,
          background: dictating ? 'rgba(59,130,246,0.12)' : 'rgba(255,255,255,0.03)',
          border: `1px solid ${dictating ? 'rgba(96,165,250,0.28)' : 'rgba(255,255,255,0.06)'}`,
          fontSize: dictating && interim ? 13 : 11,
          fontWeight: dictating && interim ? 700 : 500,
          color: dictating && interim ? '#fff' : 'rgba(255,255,255,0.62)',
          lineHeight: 1.4,
          overflowWrap: 'anywhere',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        {dictating
          ? interim
            ? `Слышу: ${interim}`
            : 'Слышу… скажите название и граммы'
          : starting
            ? 'Запускаю распознавание речи…'
            : history.length
              ? 'Распознанное уже в очереди — проверьте и добавьте в дневник.'
              : 'Скажите, например: «курица двести грамм»'}
      </div>

      {error && (
        <div
          role="status"
          className="nd-voice-err nd-ocr-voiceerr"
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'rgba(245,158,11,0.08)',
            border: '1px solid rgba(245,158,11,0.25)',
            color: '#fbbf24',
            fontSize: 11,
            lineHeight: 1.4,
          }}
        >
          <div>{error}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            {/* Кнопка только в APK: в браузере системных настроек приложения нет. */}
            {micSettingsNeeded && isCapacitorNative() && (
              <button
                type="button"
                onClick={() => {
                  void openMicrophoneSettings();
                }}
                aria-label="Открыть настройки микрофона"
                className="nd-voice-settings nd-ocr-voice-settings"
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.88)',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Настройки микрофона
              </button>
            )}
            <button
              type="button"
              onClick={handleTextFallback}
              aria-label="Ввести текстом вместо голоса"
              className="nd-voice-textbtn"
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid rgba(96,165,250,0.3)',
                background: 'rgba(96,165,250,0.1)',
                color: '#93c5fd',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ⌨️ Ввести текстом
            </button>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="nd-voice-history" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {history.map((entry) => {
            const partial = entry.items.length > 0 && entry.unresolved.length > 0;
            const mark = entry.items.length === 0 ? '⚠' : partial ? '⚠' : '✓';
            return (
              <div
                key={entry.id}
                className="nd-voice-entry"
                data-voice-entry={entry.items.length === 0 ? 'miss' : partial ? 'partial' : 'ok'}
                style={{
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: 'rgba(24,24,27,0.72)',
                  border: `1px solid ${entry.items.length === 0 || partial ? 'rgba(245,158,11,0.22)' : 'rgba(0,230,138,0.18)'}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                  <span
                    aria-hidden
                    style={{
                      fontSize: 12,
                      lineHeight: '16px',
                      color: entry.items.length === 0 || partial ? '#fbbf24' : '#00e68a',
                    }}
                  >
                    {mark}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 11,
                        fontStyle: 'italic',
                        color: 'rgba(255,255,255,0.76)',
                        overflowWrap: 'anywhere',
                        lineHeight: 1.35,
                      }}
                    >
                      «{entry.raw}»
                    </div>
                    {entry.mealType && (
                      <span
                        className="nd-voice-meal"
                        style={{
                          display: 'inline-block',
                          marginTop: 4,
                          fontSize: 9,
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(96,165,250,0.14)',
                          border: '1px solid rgba(96,165,250,0.24)',
                          color: '#93c5fd',
                        }}
                      >
                        → {entry.mealType}
                      </span>
                    )}
                    {entry.items.map((item, idx) => (
                      <div
                        key={`${entry.id}-item-${idx}`}
                        className="nd-voice-itemrow"
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 6,
                          flexWrap: 'wrap',
                          marginTop: 4,
                          fontSize: 11,
                        }}
                      >
                        <span style={{ fontWeight: 700, color: '#fff', overflowWrap: 'anywhere' }}>{item.name}</span>
                        <span style={{ color: 'rgba(255,255,255,0.55)', fontSize: 10 }}>{item.grams} г</span>
                        <span style={{ color: '#00e68a', fontWeight: 800, fontSize: 10 }}>
                          {Math.round(item.kcal)} ккал
                        </span>
                      </div>
                    ))}
                    {entry.unresolved.map((phrase, idx) => (
                      <div
                        key={`${entry.id}-unres-${idx}`}
                        className="nd-voice-unresolved"
                        style={{ marginTop: 4, fontSize: 10, color: '#fbbf24', lineHeight: 1.4 }}
                      >
                        Не нашёл «{phrase}» в базе.
                        <button
                          type="button"
                          onClick={() => handleSearchFallback(phrase)}
                          aria-label={`Найти в поиске: ${phrase}`}
                          className="nd-voice-searchbtn"
                          style={{
                            marginLeft: 6,
                            minHeight: 44,
                            padding: '6px 12px',
                            borderRadius: 8,
                            border: '1px solid rgba(245,158,11,0.3)',
                            background: 'rgba(245,158,11,0.1)',
                            color: '#fbbf24',
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Найти вручную
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {history.length === 0 && !dictating && !starting && !error && (
        <div className="nd-voice-examples">
          <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.45)', marginBottom: 5 }}>
            ПРИМЕРЫ ФРАЗ
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {['Курица двести грамм', 'Два яйца', 'В обед гречка сто грамм'].map((example) => (
              <span
                key={example}
                className="nd-voice-example"
                style={{
                  fontSize: 10,
                  padding: '5px 9px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.07)',
                  color: 'rgba(255,255,255,0.68)',
                }}
              >
                «{example}»
              </span>
            ))}
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', marginTop: 6, lineHeight: 1.4 }}>
            Можно несколько продуктов: «курица двести грамм и гречка сто грамм». Приём пищи: «в обед…», «на ужин…».
          </div>
        </div>
      )}

      {queueCount > 0 && (
        <button
          type="button"
          onClick={handleSaveAll}
          aria-label="Добавить распознанное в дневник"
          className="nd-voice-save"
          style={{
            width: '100%',
            minHeight: 48,
            padding: '12px 14px',
            borderRadius: 14,
            border: 'none',
            background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
            color: '#000',
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: '0 6px 20px rgba(0,230,138,0.22)',
          }}
        >
          ✓ Добавить в дневник · {queueCount} поз. · {queueKcal} ккал
        </button>
      )}

      {!error && (
        <button
          type="button"
          onClick={handleTextFallback}
          aria-label="Ввести текстом вместо голоса"
          className="nd-voice-textbtn nd-voice-textbtn--ghost"
          style={{
            width: '100%',
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 12,
            border: '1px dashed rgba(255,255,255,0.12)',
            background: 'transparent',
            color: 'rgba(255,255,255,0.65)',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ⌨️ Не расслышал? Ввести текстом
        </button>
      )}
    </section>
  );
};
