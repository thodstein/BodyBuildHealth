/**
 * NativeAppLock.tsx — полноэкранная блокировка входа в APK (A-21).
 * Вынесен из src/App.tsx (инлайн-стили, navy-фон, эмодзи) на v2-токены
 * Lumen Ledger и kit-иконки: фон --bg, карточка --surface-1, акцент --accent,
 * текст --ink. Работает в dark / light / amoled без inline-стилей и hex.
 *
 * Пропсы и поведение прежние: onUnlocked вызывается только после успешной
 * биометрической аутентификации (authenticateWithBiometrics).
 */
import React, { useState } from 'react';
import { Icon, LxButton } from '../kit';
import { authenticateWithBiometrics } from '../../core/native-bridge';

export interface NativeAppLockProps {
  onUnlocked: () => void;
}

export const NativeAppLock: React.FC<NativeAppLockProps> = ({ onUnlocked }) => {
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);

  const unlock = async () => {
    setBusy(true);
    setFail(false);
    try {
      const ok = await authenticateWithBiometrics('Разблокировка Health Engine');
      if (ok) onUnlocked();
      else setFail(true);
    } catch {
      setFail(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Приложение заблокировано"
      className="native-app-lock"
      data-testid="native-app-lock"
    >
      <div className="native-app-lock__card">
        <span className="native-app-lock__icon" aria-hidden="true">
          <Icon name="shield" size={28} />
        </span>
        <h2 className="native-app-lock__title">Health Engine заблокирован</h2>
        <p className="native-app-lock__hint">Подтвердите личность отпечатком или лицом, чтобы продолжить</p>
        <div className="native-app-lock__actions">
          <LxButton
            variant="primary"
            icon="scan"
            onClick={unlock}
            disabled={busy}
            aria-busy={busy || undefined}
            className="native-app-lock__btn"
          >
            {busy ? 'Ждите…' : 'Разблокировать'}
          </LxButton>
        </div>
        {fail && (
          <p className="native-app-lock__error" role="alert">
            Не распознано — попробуйте ещё раз
          </p>
        )}
      </div>
    </div>
  );
};

export default NativeAppLock;
