/** AiCoachSheet.tsx — X-03 «AI-коуч (опционально, BYOK)».
 *
 * Внутренний лист (InlineSheet) на примитивах StudioKit. Ключ хранится только
 * локально (he_ai_coach_v1), сеть дёргается только по нажатию «Спросить
 * AI-коуча», AI ничего не меняет в плане. Без ключа работает детерминированный
 * отчёт (reportText) — офлайн.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  askAiCoach,
  isAiCoachConfigured,
  isValidAiCoachEndpoint,
  readAiCoachConfig,
  resetAiCoachConfig,
  writeAiCoachConfig,
  type AiCoachConfig,
} from '../../../engines/studios/ai-coach.engine';
import { isCapacitorNative } from '../../../core/app-platform';
import { ActionRow, Field, InlineSheet, Note, StatusTag } from './StudioKit';
import './StudioAiCoach.css';

export interface AiCoachSheetProps {
  open: boolean;
  onClose: () => void;
  reportText: string;
  summary?: string;
}

const AI_COACH_NOTE =
  'Ключ хранится только на этом устройстве и уходит лишь на указанный endpoint при нажатии «Спросить». Без ключа работает детерминированный отчёт. AI ничего не меняет в плане и не заменяет врача.';

const ENDPOINT_HINT_NATIVE =
  'В приложении доступны только https-адреса (WebView блокирует http). Локальный Ollama/LM Studio — из браузерной версии или через https-прокси.';
const ENDPOINT_HINT_WEB =
  'OpenAI-совместимый адрес: https://…; для локального LM Studio/Ollama в браузере допустим http://localhost:… / адрес локальной сети';
const INVALID_ENDPOINT_ERROR =
  'Некорректный endpoint: нужен https:// (или http:// только для localhost и локальной сети).';

export const AiCoachSheet: React.FC<AiCoachSheetProps> = ({ open, onClose, reportText, summary }) => {
  const [config, setConfig] = useState<AiCoachConfig>(() => readAiCoachConfig());
  const [status, setStatus] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const reqIdRef = useRef(0);

  useEffect(() => {
    // Любое закрытие/повторное открытие инвалидирует in-flight запрос.
    reqIdRef.current += 1;
    if (!open) {
      setLoading(false);
      return;
    }
    setConfig(readAiCoachConfig());
    setStatus('');
    setAnswer('');
    setError('');
    setLoading(false);
    setShowReport(false);
  }, [open]);

  const configured = isAiCoachConfigured(config);
  const endpointHint = isCapacitorNative() ? ENDPOINT_HINT_NATIVE : ENDPOINT_HINT_WEB;
  const patch = (p: Partial<AiCoachConfig>) => setConfig((prev) => ({ ...prev, ...p }));

  const onSave = () => {
    const endpoint = config.endpoint.trim();
    if (endpoint && !isValidAiCoachEndpoint(endpoint)) {
      setStatus('');
      setError(INVALID_ENDPOINT_ERROR);
      return;
    }
    writeAiCoachConfig({ ...config, endpoint });
    // Показываем ровно то, что реально сохранилось (а не введённое с пробелами/ошибкой).
    setConfig(readAiCoachConfig());
    setError('');
    setStatus('Настройки сохранены');
  };

  const onReset = () => {
    reqIdRef.current += 1;
    setLoading(false);
    const next = resetAiCoachConfig();
    setConfig(next);
    setAnswer('');
    setError('');
    setShowReport(false);
    setStatus('Настройки сброшены');
  };

  const onAsk = async () => {
    if (loading || !isAiCoachConfigured(config)) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setStatus('');
    setAnswer('');
    setError('');
    try {
      const res = await askAiCoach(config, { reportText, summary });
      if (reqIdRef.current !== reqId) return;
      if (res.ok) {
        setAnswer(res.text);
        setStatus('Ответ получен');
      } else {
        setError(res.error);
      }
    } finally {
      if (reqIdRef.current === reqId) setLoading(false);
    }
  };

  return (
    <InlineSheet open={open} onClose={onClose} title="AI-коуч (BYOK, опционально)" closeLabel="Закрыть">
      <div className="tstudio-aicoach">
        <div className="tstudio-row">
          <button
            type="button"
            className="tstudio-btn"
            aria-pressed={config.enabled}
            onClick={() => patch({ enabled: !config.enabled })}
          >
            {config.enabled ? 'AI-коуч включён' : 'AI-коуч выключен'}
          </button>
          <StatusTag tone={configured ? 'ok' : 'neutral'}>
            {configured ? 'Готов к запросу' : 'Нужны включение и ключ'}
          </StatusTag>
        </div>

        <Note>{AI_COACH_NOTE}</Note>

        <Field label="Endpoint (URL API)" htmlFor="aicoach-endpoint" hint={endpointHint}>
          <input
            id="aicoach-endpoint"
            className="tstudio-input"
            type="url"
            value={config.endpoint}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => patch({ endpoint: e.target.value })}
          />
        </Field>

        <Field label="Модель" htmlFor="aicoach-model">
          <input
            id="aicoach-model"
            className="tstudio-input"
            type="text"
            value={config.model}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => patch({ model: e.target.value })}
          />
        </Field>

        <Field label="API-ключ" htmlFor="aicoach-key" hint="Хранится только локально; в интерфейсе скрыт.">
          <input
            id="aicoach-key"
            className="tstudio-input"
            type="password"
            value={config.apiKey}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => patch({ apiKey: e.target.value })}
          />
        </Field>

        <ActionRow>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={onSave}>
            Сохранить настройки
          </button>
          <button type="button" className="tstudio-btn" disabled={!configured || loading} onClick={() => void onAsk()}>
            {loading ? 'Спрашиваю…' : 'Спросить AI-коуча'}
          </button>
          <button type="button" className="tstudio-btn" onClick={() => setShowReport(true)}>
            Показать детерминированный отчёт
          </button>
          <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onReset}>
            Сбросить
          </button>
        </ActionRow>

        {status ? (
          <div className="tstudio-small tstudio-muted" role="status" aria-live="polite">
            {status}
          </div>
        ) : null}

        {error ? (
          <div role="alert">
            <Note tone="danger">{error}</Note>
          </div>
        ) : null}

        {answer ? (
          <output className="tstudio-aicoach-output" aria-label="Ответ AI-коуча">
            {answer}
          </output>
        ) : null}

        {showReport ? (
          <div>
            <div className="tstudio-small tstudio-muted">Детерминированный отчёт (без сети и ключа)</div>
            <pre className="tstudio-aicoach-report">{reportText}</pre>
          </div>
        ) : null}
      </div>
    </InlineSheet>
  );
};
