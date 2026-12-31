/**
 * DesktopUpdateCard.tsx — карточка «Обновления (Windows)» в настройках.
 *
 * Только desktop: показывает статус автообновления из main-процесса
 * (DesktopUpdateStatus), даёт проверить обновления вручную и перезапустить
 * установку, когда установщик готов. Обновления обязательные: скачивание и
 * установка при выходе выполняются автоматически, кнопка перезапускает сразу.
 * Вне desktop возвращает null.
 */

import React, { useEffect, useRef, useState } from 'react';
import { isDesktopApp } from '../../core/app-platform';
import {
  desktopCheckUpdate,
  desktopGetUpdateHistory,
  desktopGetUpdateRollback,
  desktopGetUpdateState,
  desktopInstallRollback,
  desktopInstallUpdate,
  desktopOnUpdateStatus,
  type DesktopUpdateHistoryEvent,
  type DesktopUpdateRollbackState,
  type DesktopUpdateStatus,
} from '../../core/desktop-bridge';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';
import {
  desktopUpdateErrorText,
  desktopUpdateHistoryLine,
  desktopUpdateHistoryTime,
  desktopUpdatePercent,
  desktopUpdateSignatureNote,
} from './update-text';

const NOTE_TEXT_RU =
  'Обновления обязательны: приложение автоматически скачивает проверенный установщик и ставит его при выходе (кнопка перезапускает сразу). Установщик установленной версии сохраняется в папке данных (updates) как копия для ручного отката. SmartScreen: без Authenticode-сертификата Windows может показать предупреждение при ручном запуске установщика; целостность и журнал обновлений — в userData (update-history.json).';

const NOTE_TEXT_EN =
  'Updates are mandatory: the app automatically downloads the verified installer and installs it on exit (the restart button installs immediately). The installer of the installed version is kept in the data folder (updates) as a copy for manual rollback. SmartScreen: without an Authenticode certificate Windows may warn when the installer is launched manually; integrity and the update log live in userData (update-history.json).';

const cardStyle: React.CSSProperties = {
  background: 'linear-gradient(160deg, rgba(255,255,255,0.055), rgba(255,255,255,0.02))',
  border: '1px solid rgba(255,255,255,0.10)',
  borderRadius: 16,
  padding: 14,
  color: 'var(--text, #f4f7ff)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  boxSizing: 'border-box',
};

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 13.5,
  fontWeight: 800,
  color: 'var(--text, #f4f7ff)',
};

const subtitleStyle: React.CSSProperties = {
  margin: '2px 0 0',
  fontSize: 11,
  lineHeight: 1.45,
  color: 'var(--text-muted, rgba(226,236,255,0.65))',
};

const metaStyle: React.CSSProperties = {
  fontSize: 11.5,
  lineHeight: 1.45,
  color: 'var(--text-muted, rgba(226,236,255,0.65))',
};

const statusStyle: React.CSSProperties = {
  fontSize: 12,
  lineHeight: 1.45,
};

const errorStyle: React.CSSProperties = {
  fontSize: 11.5,
  lineHeight: 1.45,
  color: 'var(--danger, #f87171)',
};

const noteStyle: React.CSSProperties = {
  margin: '4px 0 0',
  fontSize: 10.5,
  lineHeight: 1.45,
  color: 'var(--text-muted, rgba(226,236,255,0.55))',
};

function buttonStyle(tone: 'primary' | 'ghost'): React.CSSProperties {
  return {
    minHeight: 44,
    padding: '8px 12px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 800,
    cursor: 'pointer',
    border: tone === 'primary' ? '1px solid transparent' : '1px solid rgba(255,255,255,0.14)',
    color: tone === 'primary' ? 'var(--accent-contrast, #04222a)' : 'var(--text, rgba(255,255,255,0.82))',
    background: tone === 'primary' ? 'var(--accent-gradient)' : 'rgba(255,255,255,0.05)',
  };
}

function updateStatusText(status: DesktopUpdateStatus | null, locale: Locale): string {
  const checking = pick(locale, 'Проверяем обновления…', 'Checking for updates…');
  if (!status) return checking;
  const latest = String(status.latestVersion || '').trim();
  const current = String(status.currentVersion || '').trim();
  switch (status.phase) {
    case 'idle':
    case 'checking':
      return checking;
    case 'up-to-date': {
      const version = current || latest;
      return version
        ? pick(locale, `Установлена последняя версия ${version}`, `Latest version ${version} is installed`)
        : pick(locale, 'Установлена последняя версия', 'Latest version is installed');
    }
    case 'available':
      return latest
        ? pick(locale, `Доступно обновление ${latest}`, `Update ${latest} is available`)
        : pick(locale, 'Доступно обновление', 'Update available');
    case 'downloading': {
      const pct = desktopUpdatePercent(status.percent);
      return latest
        ? pick(locale, `Скачивание обновления ${latest}… ${pct}%`, `Downloading update ${latest}… ${pct}%`)
        : pick(locale, `Скачивание обновления… ${pct}%`, `Downloading update… ${pct}%`);
    }
    case 'verifying':
      return pick(locale, 'Проверка целостности и подписи…', 'Verifying integrity and signature…');
    case 'ready':
      return latest
        ? pick(locale, `Обновление ${latest} готово к установке`, `Update ${latest} is ready to install`)
        : pick(locale, 'Обновление готово к установке', 'Update is ready to install');
    case 'installing':
      return pick(locale, 'Установка…', 'Installing…');
    case 'error':
      return desktopUpdateErrorText(status.errorCode || '', status.error || '', locale === 'en');
    default:
      return checking;
  }
}

export function DesktopUpdateCard() {
  const desktop = isDesktopApp();
  const locale = useLocale();
  const en = locale === 'en';
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [history, setHistory] = useState<DesktopUpdateHistoryEvent[]>([]);
  const [rollbackState, setRollbackState] = useState<DesktopUpdateRollbackState | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [installBusy, setInstallBusy] = useState(false);
  const [rollbackBusy, setRollbackBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const aliveRef = useRef(true);
  const lastPhaseRef = useRef('');

  useEffect(() => {
    aliveRef.current = true;
    if (!desktop) {
      return () => {
        aliveRef.current = false;
      };
    }
    let alive = true;
    let off: (() => void) | null = null;
    const refreshHistory = () => {
      try {
        void Promise.resolve(desktopGetUpdateHistory())
          .then((list) => {
            if (alive && Array.isArray(list)) setHistory(list);
          })
          .catch(() => {});
      } catch {
        /* история необязательна */
      }
    };
    const refreshRollback = () => {
      try {
        void Promise.resolve(desktopGetUpdateRollback())
          .then((state) => {
            if (alive) setRollbackState(state && typeof state === 'object' ? state : null);
          })
          .catch(() => {});
      } catch {
        /* откат необязателен */
      }
    };
    try {
      off = desktopOnUpdateStatus((next) => {
        if (!alive || !next || typeof next !== 'object') return;
        setStatus(next);
        if (next.phase !== lastPhaseRef.current) {
          lastPhaseRef.current = next.phase;
          refreshHistory();
          refreshRollback();
        }
      });
    } catch {
      off = null;
    }
    try {
      void Promise.resolve(desktopGetUpdateState())
        .then((initial) => {
          if (alive && initial && typeof initial === 'object') {
            lastPhaseRef.current = initial.phase;
            setStatus(initial);
          }
        })
        .catch(() => {});
      refreshHistory();
      refreshRollback();
    } catch {
      /* мост недоступен — карточка показывает ожидание */
    }
    return () => {
      alive = false;
      aliveRef.current = false;
      try {
        if (typeof off === 'function') off();
      } catch {
        /* ignore */
      }
    };
  }, [desktop]);

  if (!desktop) return null;

  const phase = status?.phase ?? 'idle';
  const currentVersion = String(status?.currentVersion || '').trim();
  const pct = desktopUpdatePercent(status?.percent ?? 0);
  const statusText = updateStatusText(status, locale);
  const signatureNote = phase === 'ready' && status ? desktopUpdateSignatureNote(status, en) : '';
  const checkDisabled =
    checkBusy || phase === 'checking' || phase === 'downloading' || phase === 'verifying' || phase === 'installing';
  const checkLabel =
    phase === 'error' ? pick(locale, 'Повторить', 'Retry') : pick(locale, 'Проверить обновления', 'Check for updates');
  const canRestart = phase === 'ready' || status?.canRestart === true;

  const handleCheck = async () => {
    if (checkDisabled) return;
    setCheckBusy(true);
    setActionError('');
    try {
      const next = await desktopCheckUpdate();
      if (aliveRef.current && next && typeof next === 'object') setStatus(next);
    } catch {
      if (aliveRef.current) {
        setActionError(
          pick(
            locale,
            'Не удалось проверить обновления. Попробуйте ещё раз.',
            'Could not check for updates. Please try again.',
          ),
        );
      }
    } finally {
      if (aliveRef.current) setCheckBusy(false);
    }
  };

  const handleInstall = async () => {
    if (installBusy) return;
    setInstallBusy(true);
    setActionError('');
    try {
      const res = await desktopInstallUpdate();
      if (!res || res.ok !== true) {
        const detail = res && typeof res.error === 'string' ? res.error.trim() : '';
        if (aliveRef.current) setActionError(detail || desktopUpdateErrorText('install', '', en));
      }
    } catch {
      if (aliveRef.current) setActionError(desktopUpdateErrorText('install', '', en));
    } finally {
      if (aliveRef.current) setInstallBusy(false);
    }
  };

  const handleRollback = async () => {
    if (rollbackBusy) return;
    setRollbackBusy(true);
    setActionError('');
    try {
      const res = await desktopInstallRollback();
      if (!res || res.ok !== true) {
        const detail = res && typeof res.error === 'string' ? res.error.trim() : '';
        if (aliveRef.current) {
          setActionError(
            detail ||
              pick(
                locale,
                'Не удалось запустить откат на предыдущую версию.',
                'Could not start rollback to the previous version.',
              ),
          );
        }
      }
    } catch {
      if (aliveRef.current) {
        setActionError(
          pick(
            locale,
            'Не удалось запустить откат на предыдущую версию.',
            'Could not start rollback to the previous version.',
          ),
        );
      }
    } finally {
      if (aliveRef.current) setRollbackBusy(false);
    }
  };

  const rollbackInfo = rollbackState?.rollback ?? null;
  const heldVersion = String(rollbackState?.heldVersion || '').trim();
  const rollbackDisabled =
    rollbackBusy ||
    installBusy ||
    checkBusy ||
    phase === 'installing' ||
    phase === 'downloading' ||
    phase === 'verifying';

  return (
    <section
      style={cardStyle}
      aria-labelledby="desktop-update-card-title"
      aria-busy={checkBusy || installBusy}
      data-testid="desktop-update-card"
      data-desktop="update-card"
    >
      <div>
        <h3 id="desktop-update-card-title" style={titleStyle}>
          {pick(locale, 'Обновления (Windows)', 'Updates (Windows)')}
        </h3>
        <p style={subtitleStyle}>
          {pick(
            locale,
            'Автоматическая проверка и загрузка · установка при выходе',
            'Automatic check and download · install on exit',
          )}
        </p>
      </div>

      <div data-desktop="update-current" style={metaStyle}>
        {`${pick(locale, 'Текущая версия', 'Current version')}: ${currentVersion || '—'}`}
      </div>

      <div
        role="status"
        aria-live="polite"
        data-desktop="update-status"
        style={{
          ...statusStyle,
          color: phase === 'error' ? 'var(--danger, #f87171)' : 'var(--text-muted, rgba(226,236,255,0.72))',
        }}
      >
        {statusText}
      </div>

      {phase === 'downloading' ? (
        <div
          role="progressbar"
          aria-label={pick(locale, 'Прогресс скачивания обновления', 'Update download progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.10)', overflow: 'hidden' }}
        >
          <div
            style={{
              height: '100%',
              width: `${pct}%`,
              background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
              transition: 'width 0.2s ease',
            }}
          />
        </div>
      ) : null}

      {signatureNote ? (
        <div data-desktop="update-signature" style={metaStyle}>
          {signatureNote}
        </div>
      ) : null}

      {actionError ? (
        <div role="alert" data-desktop="update-error" style={errorStyle}>
          {actionError}
        </div>
      ) : null}

      {rollbackInfo || heldVersion ? (
        <div data-desktop="update-rollback" style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
          {rollbackInfo ? (
            <div style={metaStyle}>
              {pick(
                locale,
                `Сохранён установщик предыдущей версии ${rollbackInfo.version} (для отката).`,
                `The previous version installer ${rollbackInfo.version} is kept (for rollback).`,
              )}
            </div>
          ) : null}
          {heldVersion && heldVersion !== currentVersion ? (
            <div data-desktop="update-rollback-hold" style={metaStyle}>
              {pick(
                locale,
                `Автообновление на ${heldVersion} приостановлено после отката; выход новой версии или «Проверить обновления» возобновят обновления.`,
                `Auto-update to ${heldVersion} is paused after rollback; a new release or "Check for updates" will resume updates.`,
              )}
            </div>
          ) : null}
          {rollbackInfo ? (
            <div>
              <button
                type="button"
                data-testid="desktop-update-rollback"
                aria-label={pick(
                  locale,
                  `Установить предыдущую версию ${rollbackInfo.version}`,
                  `Install previous version ${rollbackInfo.version}`,
                )}
                disabled={rollbackDisabled}
                onClick={() => void handleRollback()}
                style={{
                  ...buttonStyle('ghost'),
                  opacity: rollbackDisabled ? 0.55 : 1,
                  cursor: rollbackDisabled ? 'default' : 'pointer',
                }}
              >
                {rollbackBusy
                  ? pick(locale, 'Запускаем откат…', 'Starting rollback…')
                  : pick(locale, `Откатить к ${rollbackInfo.version}`, `Roll back to ${rollbackInfo.version}`)}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {history.length > 0 ? (
        <div data-desktop="update-history" style={{ marginTop: 2 }}>
          <div style={{ ...metaStyle, fontWeight: 700 }}>{pick(locale, 'История обновлений', 'Update history')}</div>
          <ul
            style={{
              listStyle: 'none',
              margin: '4px 0 0',
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {history.slice(0, 5).map((ev, index) => (
              <li key={`${ev.at}-${ev.phase}-${index}`} data-desktop="update-history-item" style={metaStyle}>
                {`${desktopUpdateHistoryTime(ev.at)} · ${desktopUpdateHistoryLine(ev, en)}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
        {canRestart ? (
          <button
            type="button"
            data-testid="desktop-update-restart"
            aria-label={pick(locale, 'Перезапустить и обновить', 'Restart and update')}
            disabled={installBusy}
            onClick={() => void handleInstall()}
            style={{
              ...buttonStyle('primary'),
              opacity: installBusy ? 0.6 : 1,
              cursor: installBusy ? 'default' : 'pointer',
            }}
          >
            {installBusy
              ? pick(locale, 'Перезапускаем…', 'Restarting…')
              : pick(locale, 'Перезапустить и обновить', 'Restart and update')}
          </button>
        ) : null}
        <button
          type="button"
          data-testid="desktop-update-check"
          aria-label={checkLabel}
          disabled={checkDisabled}
          onClick={() => void handleCheck()}
          style={{
            ...buttonStyle(phase === 'error' ? 'primary' : 'ghost'),
            opacity: checkDisabled ? 0.55 : 1,
            cursor: checkDisabled ? 'default' : 'pointer',
          }}
        >
          {checkBusy && phase !== 'error' ? pick(locale, 'Проверяем…', 'Checking…') : checkLabel}
        </button>
      </div>

      <p style={noteStyle}>{pick(locale, NOTE_TEXT_RU, NOTE_TEXT_EN)}</p>
    </section>
  );
}

export default DesktopUpdateCard;
