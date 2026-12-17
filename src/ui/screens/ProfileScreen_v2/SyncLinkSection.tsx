/**
 * SyncLinkSection.tsx — привязка АПК к Telegram-аккаунту одноразовым кодом.
 * Без логинов/паролей: ТГ генерирует код на 10 мин, АПК вводит код один раз
 * и получает tg-токен для user_kv. Дальше оба устройства синкаются как одно.
 *
 * Видимость: секция общая (Профиль → Настройки), внутри — ветвление по живому контексту:
 * - telegram → генерация кода;
 * - native/web (всё, что НЕ Telegram) → ввод кода / статус / отвязка.
 *   Ввод НЕ ограничен native: иначе АПК со сбоем детекции Capacitor или dist,
 *   собранный с VITE_APP_PLATFORM=telegram, молча прятал поле кода.
 */
import React, { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { isCapacitorNative, isTelegramContext } from '../../../core/app-platform';
import {
  initKvSync,
  onKvSyncStatus,
  getKvSyncState,
  getLinkedTgToken,
  saveLinkedTgToken,
  stopKvSync,
  deriveSyncToken,
  syncKvNow,
  forcePushAllKv,
  isKvCloudConfigured,
} from '../../../core/cloud-kv';
import { getSyncIdentity } from '../../../core/app-platform';
import { generateLinkCode, normalizeLinkCode, isValidLinkCodeFormat, LINK_CODE_TTL_MS } from '../../../core/link-code';
import { toastStore } from '../../../core/toast';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

function tgUserId(): string | null {
  try {
    const u = (window as any)?.Telegram?.WebApp?.initDataUnsafe?.user;
    if (u && u.id !== undefined && u.id !== null) return String(u.id);
  } catch {
    /* no-op */
  }
  return null;
}

function linkClient(tgToken?: string) {
  return createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: tgToken ? { headers: { 'x-user-token': tgToken } } : undefined,
  });
}

/**
 * Режим привязки по ЖИВЫМ детекторам (без мемоизации и без VITE_APP_PLATFORM):
 * - telegram — строгий контекст Mini App (есть initData/user): генерация кода;
 * - native — Capacitor WebView (АПК): ввод кода;
 * - web — всё остальное (браузер/PWA): тоже ввод кода (второй экран),
 *   а не «только просмотр». Иначе АПК со сбоем детекции Capacitor или dist,
 *   собранный с форсированной платформой, молча прятал ввод кода.
 */
export function resolveLinkMode(): 'telegram' | 'native' | 'web' {
  try {
    if (isTelegramContext()) return 'telegram';
  } catch {
    /* no-op */
  }
  try {
    if (isCapacitorNative()) return 'native';
  } catch {
    /* no-op */
  }
  return 'web';
}

/** Человеческий текст состояния облака вместо сырого 'idle'/'error'. */
function syncStatusText(s: ReturnType<typeof getKvSyncState>): string {
  if (s.status === 'off') return 'облако выключено — локальный режим, данные только на этом телефоне';
  if (s.status === 'syncing') return 'синхронизирую…';
  if (s.status === 'error') return 'нет связи — изменения копятся в телефоне';
  if (s.lastSyncAt) {
    const d = new Date(s.lastSyncAt);
    return 'синхронизировано в ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  return 'ждёт первой синхронизации';
}

export const SyncLinkSection: React.FC = () => {
  const [mode, setMode] = useState<'telegram' | 'native' | 'web'>(() => resolveLinkMode());
  const [code, setCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [busySync, setBusySync] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [syncState, setSyncState] = useState(() => getKvSyncState());
  const [linked, setLinked] = useState(() => !!getLinkedTgToken());
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  const syncStatus = syncState.status;
  const cloudConfigured = isKvCloudConfigured();
  const cloudActive = cloudConfigured && syncState.status !== 'off';
  // Реальный токен привязки (а не только локальный флаг состояния).
  const linkedNow = linked && !!getLinkedTgToken();

  useEffect(() => {
    const off = onKvSyncStatus((s) => setSyncState(s));
    return off;
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  useEffect(() => {
    setMode(resolveLinkMode());
  }, []);

  useEffect(() => {
    if (!linkedNow) setConfirmUnlink(false);
  }, [linkedNow]);

  if (!cloudConfigured) {
    return (
      <div style={box} aria-label="Синхронизация ТГ и АПК">
        <div style={title}>🔗 Синхронизация ТГ ↔ АПК</div>
        <div style={sub}>Облако не настроено в ЭТОЙ сборке (нет Supabase-ключей) — поле ввода кода скрыто.</div>
        <div style={hint}>
          Что делать: соберите АПК из того же окружения, что и ТГ-билд — в корне проекта должен быть .env с
          VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY, затем npm run build:native и cap sync. В Telegram Mini App (где
          ключи есть) код создаётся как обычно.
        </div>
      </div>
    );
  }

  const createCode = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const tgId = tgUserId();
      if (!tgId) throw new Error('Откройте приложение через Telegram-бота');
      const tgToken = await deriveSyncToken(tgId);
      const c = generateLinkCode();
      const client = linkClient(tgToken);
      const expIso = new Date(Date.now() + LINK_CODE_TTL_MS).toISOString();
      const { error } = await client.from('link_codes').insert({
        code: c,
        tg_token: tgToken,
        expires_at: expIso,
      });
      if (error) throw new Error(error.message);
      setCode(c);
      setExpiresAt(Date.now() + LINK_CODE_TTL_MS);
      setMsg('Код создан — введите его в АПК в течение 10 минут.');
    } catch (e) {
      setMsg('Не получилось: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revokeCode = async () => {
    if (!code) return;
    try {
      const client = linkClient();
      const { error } = await client.from('link_codes').delete().eq('code', code);
      if (error) throw new Error(error.message || 'ошибка удаления кода');
    } catch (e) {
      // Не врём «код отозван», если Supabase вернул ошибку (RLS/сеть):
      // код продолжает действовать до истечения TTL.
      setMsg('Не удалось отозвать код: ' + ((e as Error).message || 'проверьте связь и попробуйте ещё раз'));
      return;
    }
    setCode('');
    setExpiresAt(0);
    setMsg('Код отозван.');
  };

  const consumeCode = async () => {
    const c = normalizeLinkCode(input);
    if (!isValidLinkCodeFormat(c)) {
      setMsg('Код — 6 цифр (например 482-913).');
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const client = linkClient();
      const { data, error } = await client
        .from('link_codes')
        .select('code,tg_token,expires_at,used')
        .eq('code', c)
        .limit(1);
      if (error) throw new Error(error.message);
      const row = (data || [])[0] as any;
      if (!row) throw new Error('Код не найден — проверьте цифры или создайте новый в ТГ.');
      if (row.used) throw new Error('Код уже использован — создайте новый в ТГ.');
      if (Date.parse(row.expires_at) <= Date.now()) throw new Error('Код истёк — создайте новый в ТГ.');
      if (!row.tg_token || !String(row.tg_token).startsWith('tk_')) throw new Error('Битый код — создайте новый в ТГ.');
      // One-time: атомарно забираем код (used=false → true) и требуем, чтобы
      // Supabase вернул обновлённую строку — иначе два устройства могли бы
      // одновременно пройти проверку row.used=false и получить один токен.
      // JS-клиент резолвит { data, error }, а не бросает исключение.
      try {
        const claim = (await client
          .from('link_codes')
          .update({ used: true })
          .eq('code', c)
          .eq('used', false)
          .select('code')) as unknown as {
          error?: { message?: string } | null;
          data?: unknown;
        };
        if (claim?.error) throw new Error(claim.error.message || 'ошибка обновления кода');
        const claimedRows = Array.isArray(claim?.data) ? claim.data : claim?.data ? [claim.data] : [];
        if (claimedRows.length === 0) throw new Error('код уже использован');
        // Удаление best-effort: used=true уже не позволит использовать код повторно.
        try {
          await client.from('link_codes').delete().eq('code', c);
        } catch {
          /* ignore */
        }
      } catch (e) {
        throw new Error('Не удалось подтвердить одноразовость кода: ' + ((e as Error).message || 'ошибка сети'));
      }
      saveLinkedTgToken(String(row.tg_token));
      const ident = getSyncIdentity();
      await initKvSync(ident.id, { token: String(row.tg_token) });
      setLinked(true);
      setInput('');
      setMsg('✅ Привязано — данные ТГ подтягиваются в АПК.');
    } catch (e) {
      setMsg('Не получилось: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const unlink = () => {
    if (!confirmUnlink) {
      // Токен привязки стирается безвозвратно — спрашиваем подтверждение в два шага.
      setConfirmUnlink(true);
      setMsg(null);
      return;
    }
    setConfirmUnlink(false);
    stopKvSync();
    setLinked(false);
    setSyncState(getKvSyncState());
    const text = 'Отвязано — дальше АПК работает локально.';
    setMsg(text);
    toastStore.info(text);
  };

  /** Ручная синхронизация: выгрузка локального + загрузка с другого устройства. */
  const syncNow = async () => {
    if (busySync || syncStatus === 'off') return;
    setBusySync(true);
    setMsg(null);
    try {
      const applied = await syncKvNow();
      setMsg(applied > 0 ? '🔄 Новые данные с другого устройства получены' : '✅ Данные синхронизированы с облаком');
    } catch (e) {
      setMsg('Не удалось синхронизировать: ' + (e as Error).message);
    } finally {
      setBusySync(false);
    }
  };

  /**
   * Полная перевыгрузка: локальная версия перезаписывает облако. Нужна, когда
   * облако «уверено», что его данные новее, и обычная синхронизация молчит —
   * на телефоне видны одни данные, на втором устройстве другие.
   */
  const forcePush = async () => {
    if (pushing || syncStatus === 'off') return;
    setPushing(true);
    setMsg(null);
    try {
      const n = await forcePushAllKv();
      setMsg(
        n > 0
          ? `⬆️ Выгружено ключей: ${n}. Облако перезаписано данными этого телефона.`
          : 'Выгружать нечего — локальных данных нет.',
      );
    } catch (e) {
      setMsg('Не получилось выгрузить: ' + (e as Error).message);
    } finally {
      setPushing(false);
    }
  };

  const remainSec = expiresAt ? Math.max(0, Math.round((expiresAt - now) / 1000)) : 0;

  return (
    <div style={box} aria-label="Синхронизация ТГ и АПК">
      <div style={title}>🔗 Синхронизация ТГ ↔ АПК</div>
      <div style={sub}>
        {mode === 'telegram' && 'Создайте код — введите его в АПК один раз. Логин и пароль не нужны.'}
        {mode !== 'telegram' &&
          (cloudActive
            ? linkedNow
              ? `Привязано · облако: ${syncStatusText(syncState)}`
              : `Облако подключено: ${syncStatusText(syncState)}`
            : linkedNow
              ? 'Привязано, но синхронизация выключена — локальный режим, данные только на этом телефоне.'
              : mode === 'native'
                ? 'Локальный режим: данные только на этом телефоне. Введите код из Telegram — данные станут общими.'
                : 'Локальный режим: данные только на этом телефоне. Введите код из Telegram — этот браузер станет вторым устройством.')}
      </div>

      {mode === 'telegram' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!code ? (
            <button onClick={createCode} disabled={busy} style={btn}>
              {busy ? '…' : '🔗 Создать код для АПК'}
            </button>
          ) : (
            <>
              <div style={codeBox} role="status" aria-label={`Код привязки ${code}`}>
                {code}
              </div>
              <div style={hint}>
                ⏳ Осталось {Math.floor(remainSec / 60)}:{String(remainSec % 60).padStart(2, '0')} · одноразовый
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={createCode} disabled={busy} style={btnGhost}>
                  🔄 Новый код
                </button>
                <button onClick={revokeCode} style={btnGhost}>
                  ✕ Отозвать
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {mode !== 'telegram' && !linkedNow && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {cloudActive ? (
            <div style={statusRow} role="status">
              <span aria-hidden="true">☁️</span>
              <span>{syncStatusText(syncState)}</span>
            </div>
          ) : (
            <div style={warnBox}>
              ⚠️ Пока не привязано, данные живут только в этом телефоне. Удаление приложения или сброс хранилища сотрёт
              их без возможности восстановить.
            </div>
          )}
          <input
            value={input}
            onChange={(e) => setInput(normalizeLinkCode(e.target.value))}
            placeholder="482-913"
            inputMode="numeric"
            maxLength={7}
            aria-label="Код привязки из Telegram"
            style={codeInput}
          />
          <button onClick={consumeCode} disabled={busy || !isValidLinkCodeFormat(normalizeLinkCode(input))} style={btn}>
            {busy ? '…' : '🔗 Привязать к Telegram'}
          </button>
          <div style={hint}>
            После привязки: общий профиль, дневники и планы. Переустановка лечится повторным кодом.
          </div>
        </div>
      )}

      {mode !== 'telegram' && linkedNow && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={hint}>✅ Привязано к ТГ-аккаунту · облако: {syncStatusText(syncState)}</div>
          {confirmUnlink ? (
            <div role="group" aria-label="Подтверждение отвязки" style={confirmBox}>
              <div style={confirmText}>
                Отвязать устройство от Telegram? Токен привязки будет удалён без возможности восстановления. Облачные
                данные останутся в Telegram; привязаться снова можно новым кодом.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={unlink}
                  style={{
                    ...btnGhost,
                    flex: 1,
                    borderColor: 'rgba(239,68,68,0.5)',
                    color: '#fecaca',
                  }}
                >
                  Отвязать навсегда
                </button>
                <button onClick={() => setConfirmUnlink(false)} style={{ ...btnGhost, flex: 1 }}>
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <button onClick={unlink} style={btnGhost}>
              ✕ Отвязать
            </button>
          )}
        </div>
      )}

      {cloudConfigured && (
        <div style={statusRow} role="status" aria-live="polite" aria-label="Состояние облака">
          <span aria-hidden="true">{syncStatus === 'error' ? '⚠️' : syncStatus === 'syncing' ? '⟳' : '☁️'}</span>
          <span>{syncStatusText(syncState)}</span>
        </div>
      )}

      {cloudConfigured && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            onClick={syncNow}
            disabled={busySync || syncStatus === 'off'}
            style={{ ...btnGhost, opacity: busySync || syncStatus === 'off' ? 0.6 : 1 }}
            aria-label="Синхронизировать с облаком сейчас"
          >
            {busySync ? '⟳ Синхронизирую…' : '🔄 Синхронизировать сейчас'}
          </button>
          <button
            onClick={forcePush}
            disabled={pushing || syncStatus === 'off'}
            style={{ ...btnGhost, opacity: pushing || syncStatus === 'off' ? 0.6 : 1 }}
            aria-label="Выгрузить все данные в облако заново"
            title="Перезаписать облако данными этого телефона (лечит рассинхрон между устройствами)"
          >
            {pushing ? '⬆️ Выгружаю…' : '⬆️ Выгрузить всё заново'}
          </button>
        </div>
      )}

      {msg && (
        <div style={msgBox} role="status">
          {msg}
        </div>
      )}
    </div>
  );
};

const box: React.CSSProperties = {
  border: '1px solid rgba(52,211,153,0.35)',
  borderRadius: 16,
  padding: '12px 14px',
  background: 'linear-gradient(135deg, rgba(52,211,153,0.12), rgba(52,211,153,0.03))',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const title: React.CSSProperties = { fontSize: 14, fontWeight: 800, color: '#fff' };
const sub: React.CSSProperties = { fontSize: 12, color: '#fff', opacity: 0.85, lineHeight: 1.5 };
const hint: React.CSSProperties = { fontSize: 11.5, color: '#fff', opacity: 0.75, lineHeight: 1.5 };

const btn: React.CSSProperties = {
  minHeight: 48,
  borderRadius: 14,
  border: '1px solid rgba(52,211,153,0.5)',
  background: 'linear-gradient(135deg, rgba(52,211,153,0.3), rgba(52,211,153,0.1))',
  color: '#fff',
  fontSize: 13.5,
  fontWeight: 800,
  cursor: 'pointer',
};

const btnGhost: React.CSSProperties = {
  minHeight: 44,
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,0.16)',
  background: 'rgba(255,255,255,0.05)',
  color: '#fff',
  fontSize: 12.5,
  fontWeight: 700,
  cursor: 'pointer',
  padding: '0 14px',
};

const codeBox: React.CSSProperties = {
  fontSize: 32,
  fontWeight: 800,
  letterSpacing: 4,
  textAlign: 'center',
  color: '#fff',
  fontVariantNumeric: 'tabular-nums',
  padding: '10px 0',
  border: '1px dashed rgba(52,211,153,0.5)',
  borderRadius: 14,
  background: 'rgba(0,0,0,0.25)',
};

const codeInput: React.CSSProperties = {
  minHeight: 52,
  borderRadius: 14,
  border: '1px solid rgba(52,211,153,0.5)',
  background: 'rgba(0,0,0,0.3)',
  color: '#fff',
  fontSize: 24,
  fontWeight: 800,
  letterSpacing: 3,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
};

const msgBox: React.CSSProperties = {
  fontSize: 12,
  color: '#fff',
  background: 'rgba(0,0,0,0.3)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 12,
  padding: '8px 10px',
  lineHeight: 1.5,
};

const confirmBox: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '10px 12px',
  borderRadius: 12,
  border: '1px solid rgba(239,68,68,0.35)',
  background: 'rgba(239,68,68,0.10)',
};

const confirmText: React.CSSProperties = {
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.5,
};

const statusRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 12,
  color: '#fff',
  opacity: 0.9,
  padding: '6px 10px',
  borderRadius: 12,
  background: 'rgba(0,0,0,0.25)',
  border: '1px solid rgba(255,255,255,0.10)',
};

const warnBox: React.CSSProperties = {
  fontSize: 11.5,
  lineHeight: 1.5,
  color: '#fbbf24',
  background: 'rgba(251,191,36,0.10)',
  border: '1px solid rgba(251,191,36,0.35)',
  borderRadius: 12,
  padding: '8px 10px',
};
