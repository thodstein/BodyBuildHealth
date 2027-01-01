/** AiCoachSheet.tsx — X-03/D-31 «AI-коуч (опционально, BYOK)».
 *
 * Внутренний лист (InlineSheet) на примитивах StudioKit. Ключи хранятся только
 * локально (`he_ai_coach_v1` — ручной endpoint, `he_ai_coach_byok_v1` — провайдер
 * BYOK/Ollama), сеть дёргается только по явному нажатию пользователя, AI ничего
 * не меняет в плане автоматически. Без модели работает детерминированный отчёт
 * (reportText) и офлайн-ответ из `ai-coach.engine`; при сбое/таймауте внешней
 * модели — честный откат на офлайн-ответ с пометкой.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AI_COACH_DEFAULT_MODEL,
  askAiCoach as askLegacyAiCoach,
  buildAiCoachMessages,
  buildOfflineAiCoachAnswer,
  isAiCoachConfigured,
  isValidAiCoachEndpoint,
  readAiCoachConfig,
  resetAiCoachConfig,
  writeAiCoachConfig,
  type AiCoachConfig,
} from '../../../engines/studios/ai-coach.engine';
import {
  AI_COACH_OLLAMA_DEFAULT_BASE_URL,
  AI_COACH_OPENAI_DEFAULT_BASE_URL,
  askAiCoach as askProviderAiCoach,
  clearAiCoachProviderConfig,
  defaultAiCoachProviderConfig,
  hasSavedAiCoachProviderConfig,
  isAiCoachProviderReady,
  loadAiCoachProviderConfig,
  maskApiKey,
  probeOllama,
  probeOpenAiCompatible,
  saveAiCoachProviderConfig,
  type AiCoachProviderConfig,
  type AiCoachProviderKind,
} from '../../../engines/studios/ai-coach-providers';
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

const BYOK_KEY_NOTE =
  'Ключ хранится только на этом устройстве (localStorage) и отправляется только на указанный базовый URL. Сеть — только по явному нажатию.';
const BYOK_OLLAMA_BASE_HINT =
  'По умолчанию http://localhost:11434. Допустим http:// только для localhost/локальной сети или https://.';
const BYOK_OPENAI_BASE_HINT =
  'По умолчанию https://api.openai.com/v1. Для локального OpenAI-совместимого сервера — его базовый URL.';
const BYOK_OLLAMA_NATIVE_HINT =
  'В приложении WebView блокирует http://localhost — локальный Ollama доступен из браузерной версии или через https-прокси.';
const BYOK_HEURISTIC_NOTE =
  'Офлайн-эвристика: сеть не используется. Детерминированный отчёт доступен кнопкой «Показать детерминированный отчёт», офлайн-ответ строится по вашим данным без внешней модели.';
const AI_COACH_TEXT_ONLY_NOTE =
  'Ответ AI — только текст: приложение не применяет изменения плана автоматически; любую правку вы подтверждаете и вносите вручную.';

const PROVIDER_KINDS: AiCoachProviderKind[] = ['heuristic', 'ollama', 'openai'];
const PROVIDER_LABELS: Record<AiCoachProviderKind, string> = {
  heuristic: 'Офлайн-эвристика',
  ollama: 'Ollama',
  openai: 'OpenAI-совместимый',
};

export const AiCoachSheet: React.FC<AiCoachSheetProps> = ({ open, onClose, reportText, summary }) => {
  const [config, setConfig] = useState<AiCoachConfig>(() => readAiCoachConfig());
  const [status, setStatus] = useState('');
  const [answer, setAnswer] = useState('');
  const [answerOffline, setAnswerOffline] = useState(false);
  const [fallbackReason, setFallbackReason] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [question, setQuestion] = useState('');
  const [provider, setProvider] = useState<AiCoachProviderConfig>(() => loadAiCoachProviderConfig());
  const [savedProvider, setSavedProvider] = useState<AiCoachProviderConfig>(() => loadAiCoachProviderConfig());
  const [providerSaved, setProviderSaved] = useState<boolean>(() => hasSavedAiCoachProviderConfig());
  const [byokOpen, setByokOpen] = useState(false);
  const [byokStatus, setByokStatus] = useState('');
  const [byokError, setByokError] = useState('');
  const [probeLoading, setProbeLoading] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const reqIdRef = useRef(0);
  const probeIdRef = useRef(0);

  useEffect(() => {
    // Любое закрытие/повторное открытие инвалидирует in-flight запрос (включая probe).
    reqIdRef.current += 1;
    probeIdRef.current += 1;
    if (!open) {
      setLoading(false);
      setProbeLoading(false);
      return;
    }
    setConfig(readAiCoachConfig());
    const loadedProvider = loadAiCoachProviderConfig();
    setProvider(loadedProvider);
    setSavedProvider(loadedProvider);
    setProviderSaved(hasSavedAiCoachProviderConfig());
    setByokOpen(false);
    setByokStatus('');
    setByokError('');
    setProbeLoading(false);
    setOllamaModels([]);
    setQuestion('');
    setStatus('');
    setAnswer('');
    setAnswerOffline(false);
    setFallbackReason('');
    setError('');
    setLoading(false);
    setShowReport(false);
  }, [open]);

  const legacyConfigured = isAiCoachConfigured(config);
  const activeProvider = providerSaved ? savedProvider : null;
  const byokLlmActive = Boolean(
    activeProvider && (activeProvider.kind === 'ollama' || activeProvider.kind === 'openai'),
  );
  const byokHeuristicActive = Boolean(activeProvider && activeProvider.kind === 'heuristic');
  const byokReady = activeProvider ? isAiCoachProviderReady(activeProvider) : false;
  const canAsk = byokLlmActive ? byokReady : byokHeuristicActive ? false : legacyConfigured;
  const endpointHint = isCapacitorNative() ? ENDPOINT_HINT_NATIVE : ENDPOINT_HINT_WEB;
  const patch = (p: Partial<AiCoachConfig>) => setConfig((prev) => ({ ...prev, ...p }));

  const providerSummary = providerSaved
    ? `Сохранено: ${PROVIDER_LABELS[savedProvider.kind]}${
        savedProvider.kind !== 'heuristic' && savedProvider.model ? ` · ${savedProvider.model}` : ''
      }`
    : 'Не настроено — по умолчанию офлайн-эвристика';

  const statusTagText = byokLlmActive
    ? byokReady
      ? `Готов к запросу · ${PROVIDER_LABELS[savedProvider.kind]}`
      : `Настройте ${PROVIDER_LABELS[savedProvider.kind]}`
    : byokHeuristicActive
      ? 'Офлайн-эвристика (без сети)'
      : legacyConfigured
        ? 'Готов к запросу'
        : 'Нужны включение и ключ';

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
    probeIdRef.current += 1;
    setLoading(false);
    setProbeLoading(false);
    const next = resetAiCoachConfig();
    clearAiCoachProviderConfig();
    setConfig(next);
    setProvider(defaultAiCoachProviderConfig());
    setSavedProvider(defaultAiCoachProviderConfig());
    setProviderSaved(false);
    setByokStatus('');
    setByokError('');
    setOllamaModels([]);
    setQuestion('');
    setAnswer('');
    setAnswerOffline(false);
    setFallbackReason('');
    setError('');
    setShowReport(false);
    setStatus('Настройки сброшены');
  };

  const onAsk = async () => {
    if (loading || !canAsk) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setStatus('');
    setAnswer('');
    setAnswerOffline(false);
    setFallbackReason('');
    setError('');
    try {
      if (byokLlmActive && activeProvider) {
        const messages = buildAiCoachMessages({ reportText, summary, question });
        const res = await askProviderAiCoach(activeProvider, messages);
        if (reqIdRef.current !== reqId) return;
        if (res.ok) {
          setAnswer(res.text);
          setAnswerOffline(false);
          setStatus('Ответ получен');
        } else {
          const offline = buildOfflineAiCoachAnswer({ reportText, summary, question }, { reason: res.error });
          setAnswer(offline);
          setAnswerOffline(true);
          setFallbackReason(res.error);
          setStatus('Модель недоступна — показан офлайн-ответ');
        }
        return;
      }
      const res = await askLegacyAiCoach(config, { reportText, summary, question });
      if (reqIdRef.current !== reqId) return;
      if (res.ok) {
        setAnswer(res.text);
        setAnswerOffline(false);
        setStatus('Ответ получен');
      } else {
        setError(res.error);
      }
    } finally {
      if (reqIdRef.current === reqId) setLoading(false);
    }
  };

  const onSelectProviderKind = (kind: AiCoachProviderKind) => {
    setProvider((prev) => {
      if (prev.kind === kind) return prev;
      const apiKey = prev.apiKey || '';
      if (kind === 'heuristic') {
        return { kind: 'heuristic', baseUrl: '', model: '', apiKey };
      }
      if (kind === 'ollama') {
        return {
          kind: 'ollama',
          baseUrl: prev.kind === 'ollama' && prev.baseUrl ? prev.baseUrl : AI_COACH_OLLAMA_DEFAULT_BASE_URL,
          model: prev.kind === 'ollama' ? prev.model : '',
          apiKey,
        };
      }
      return {
        kind: 'openai',
        baseUrl: prev.kind === 'openai' && prev.baseUrl ? prev.baseUrl : AI_COACH_OPENAI_DEFAULT_BASE_URL,
        model: prev.kind === 'openai' && prev.model ? prev.model : AI_COACH_DEFAULT_MODEL,
        apiKey,
      };
    });
    setByokStatus('');
    setByokError('');
  };

  const onSaveProvider = () => {
    const res = saveAiCoachProviderConfig(provider);
    if (!res.ok) {
      setByokStatus('');
      setByokError(res.error);
      return;
    }
    setProvider(res.config);
    setSavedProvider(res.config);
    setProviderSaved(true);
    setByokError('');
    setByokStatus(
      res.config.kind === 'heuristic'
        ? 'Настройки AI-модели сохранены: офлайн-эвристика'
        : `Настройки AI-модели сохранены: ${PROVIDER_LABELS[res.config.kind]}`,
    );
  };

  const onClearProvider = () => {
    probeIdRef.current += 1;
    setProbeLoading(false);
    const next = clearAiCoachProviderConfig();
    setProvider(next);
    setSavedProvider(next);
    setProviderSaved(false);
    setOllamaModels([]);
    setByokError('');
    setByokStatus('Настройки AI-модели очищены');
  };

  const onProbeOllama = async () => {
    if (probeLoading) return;
    const probeId = ++probeIdRef.current;
    setProbeLoading(true);
    setByokError('');
    setByokStatus('');
    const base = provider.kind === 'ollama' && provider.baseUrl ? provider.baseUrl : AI_COACH_OLLAMA_DEFAULT_BASE_URL;
    const res = await probeOllama(base);
    if (probeIdRef.current !== probeId) return;
    setProbeLoading(false);
    if (!res.ok) {
      setOllamaModels([]);
      setByokError(res.error);
      return;
    }
    setOllamaModels(res.models);
    setByokStatus(
      res.models.length > 0
        ? `Локальный Ollama найден: моделей ${res.models.length}`
        : 'Ollama отвечает, но моделей нет',
    );
  };

  const onCheckConnection = async () => {
    if (probeLoading) return;
    setByokError('');
    setByokStatus('');
    if (provider.kind === 'heuristic') {
      setByokStatus('Офлайн-эвристика: сеть не используется');
      return;
    }
    if (provider.kind === 'ollama') {
      await onProbeOllama();
      return;
    }
    const probeId = ++probeIdRef.current;
    setProbeLoading(true);
    const res = await probeOpenAiCompatible(provider);
    if (probeIdRef.current !== probeId) return;
    setProbeLoading(false);
    if (!res.ok) {
      setByokError(res.error);
      return;
    }
    setByokStatus(
      res.models.length > 0 ? `Соединение установлено: моделей ${res.models.length}` : 'Соединение установлено',
    );
  };

  const savedKeyMask =
    providerSaved && savedProvider.kind === 'openai' && savedProvider.apiKey ? maskApiKey(savedProvider.apiKey) : '';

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
          <StatusTag tone={canAsk ? 'ok' : 'neutral'}>{statusTagText}</StatusTag>
        </div>

        <Note>{AI_COACH_NOTE}</Note>

        <section className="tstudio-aicoach" data-ai-byok aria-label="Настройки AI-модели (BYOK)">
          <div className="tstudio-row">
            <button
              type="button"
              className="tstudio-btn"
              aria-expanded={byokOpen}
              aria-controls="aicoach-byok-panel"
              onClick={() => setByokOpen((v) => !v)}
            >
              Настройки AI-модели (BYOK)
            </button>
            <span className="tstudio-small tstudio-muted">{providerSummary}</span>
          </div>

          {byokOpen ? (
            <div id="aicoach-byok-panel" className="tstudio-aicoach">
              <div className="tstudio-row" role="group" aria-label="Провайдер AI-модели">
                {PROVIDER_KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className="tstudio-btn"
                    data-provider={kind}
                    aria-pressed={provider.kind === kind}
                    onClick={() => onSelectProviderKind(kind)}
                  >
                    {PROVIDER_LABELS[kind]}
                  </button>
                ))}
              </div>

              <Note>{BYOK_KEY_NOTE}</Note>

              {provider.kind === 'heuristic' ? <Note>{BYOK_HEURISTIC_NOTE}</Note> : null}

              {provider.kind !== 'heuristic' ? (
                <>
                  <Field
                    label="Базовый URL"
                    htmlFor="aicoach-byok-base"
                    hint={provider.kind === 'ollama' ? BYOK_OLLAMA_BASE_HINT : BYOK_OPENAI_BASE_HINT}
                  >
                    <input
                      id="aicoach-byok-base"
                      name="baseUrl"
                      className="tstudio-input"
                      type="url"
                      value={provider.baseUrl}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => setProvider((prev) => ({ ...prev, baseUrl: e.target.value }))}
                    />
                  </Field>
                  <Field
                    label="Модель (BYOK)"
                    htmlFor="aicoach-byok-model"
                    hint={
                      provider.kind === 'ollama'
                        ? 'Выберите из найденных или введите имя модели Ollama.'
                        : 'Например: gpt-4o-mini или имя модели OpenAI-совместимого сервера.'
                    }
                  >
                    <input
                      id="aicoach-byok-model"
                      name="model"
                      className="tstudio-input"
                      type="text"
                      value={provider.model}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => setProvider((prev) => ({ ...prev, model: e.target.value }))}
                    />
                  </Field>
                </>
              ) : null}

              {provider.kind === 'openai' ? (
                <Field
                  label="API-ключ (BYOK)"
                  htmlFor="aicoach-byok-key"
                  hint={
                    savedKeyMask
                      ? `Сохранённый ключ: ${savedKeyMask}. Хранится только локально; в интерфейсе скрыт.`
                      : 'Хранится только локально; в интерфейсе скрыт. Для api.openai.com обязателен, для локальных серверов может быть пустым.'
                  }
                >
                  <input
                    id="aicoach-byok-key"
                    name="apiKey"
                    className="tstudio-input"
                    type="password"
                    value={provider.apiKey || ''}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => setProvider((prev) => ({ ...prev, apiKey: e.target.value }))}
                  />
                </Field>
              ) : null}

              {provider.kind === 'ollama' && isCapacitorNative() ? (
                <Note tone="warn">{BYOK_OLLAMA_NATIVE_HINT}</Note>
              ) : null}

              {provider.kind === 'ollama' && ollamaModels.length > 0 ? (
                <div className="tstudio-row" role="group" aria-label="Модели Ollama">
                  {ollamaModels.map((modelName) => (
                    <button
                      key={modelName}
                      type="button"
                      className="tstudio-btn"
                      aria-pressed={provider.model === modelName}
                      onClick={() => setProvider((prev) => ({ ...prev, model: modelName }))}
                    >
                      {modelName}
                    </button>
                  ))}
                </div>
              ) : null}

              <ActionRow>
                {provider.kind === 'ollama' ? (
                  <button
                    type="button"
                    className="tstudio-btn"
                    disabled={probeLoading}
                    aria-busy={probeLoading}
                    onClick={() => void onProbeOllama()}
                  >
                    Найти локальный Ollama
                  </button>
                ) : null}
                {provider.kind !== 'heuristic' ? (
                  <button
                    type="button"
                    className="tstudio-btn"
                    disabled={probeLoading}
                    aria-busy={probeLoading}
                    onClick={() => void onCheckConnection()}
                  >
                    Проверить соединение
                  </button>
                ) : null}
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={onSaveProvider}>
                  Сохранить
                </button>
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onClearProvider}>
                  Очистить
                </button>
              </ActionRow>
            </div>
          ) : null}
        </section>

        {byokStatus ? (
          <div className="tstudio-small tstudio-muted" role="status" aria-live="polite">
            {byokStatus}
          </div>
        ) : null}

        {byokError ? (
          <div role="alert">
            <Note tone="danger">{byokError}</Note>
          </div>
        ) : null}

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

        <Field
          label="Вопрос AI-коучу (необязательно)"
          htmlFor="aicoach-question"
          hint="Если пусто — модель разберёт только отчёт и сводку."
        >
          <input
            id="aicoach-question"
            className="tstudio-input"
            type="text"
            value={question}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </Field>

        <ActionRow>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={onSave}>
            Сохранить настройки
          </button>
          <button type="button" className="tstudio-btn" disabled={!canAsk || loading} onClick={() => void onAsk()}>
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

        {fallbackReason ? (
          <Note tone="warn">Внешняя модель недоступна: {fallbackReason}. Показан офлайн-ответ по вашим данным.</Note>
        ) : null}

        {answer ? (
          <div>
            <div className="tstudio-row">
              <StatusTag tone={answerOffline ? 'warn' : 'ok'}>
                {answerOffline ? 'Офлайн-ответ' : 'Ответ модели'}
              </StatusTag>
            </div>
            <output className="tstudio-aicoach-output" aria-label="Ответ AI-коуча">
              {answer}
            </output>
            <div className="tstudio-small tstudio-muted">{AI_COACH_TEXT_ONLY_NOTE}</div>
          </div>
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
