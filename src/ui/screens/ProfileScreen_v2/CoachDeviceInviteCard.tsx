/**
 * CoachDeviceInviteCard — «телефон атлета»: код доступа и подключение.
 *
 * Две роли на одном экране:
 *  • тренер создаёт код для пространства атлета и отзывает старый;
 *  • атлет (или второе устройство) вставляет код и получает ТОЛЬКО это
 *    пространство.
 *
 * Почему это отдельный экран, а не кнопка в карточке: тут есть необратимые
 * действия (смена кода выкидывает уже подключённый телефон), и человек должен
 * видеть границы, а не нажимать «поделиться» в списке атлетов.
 *
 * Честные границы:
 *  • код — это ключ доступа, а не «приглашение посмотреть»: кто его знает, тот
 *    видит данные пространства;
 *  • фото веса в облако не уходят (ограничение синхронизации);
 *  • телефон получает изменения при открытии приложения/возврате в него;
 *  • PIN защищает этот телефон, но не заменяет код.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { colors, withAlpha } from './ui';
import { formatProfileDate, pick, useLocale, type Locale } from './profile-i18n';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import type { DataSpaceRecord } from '../../../core/data-space';
import {
  HOME_SPACE_ID,
  activateSpaceById,
  readRegistryFromStorage,
  reloadToApplySpace,
} from '../../../core/data-space';
import { encodeSpaceInvite, ensureSpaceToken, listLiveSpaceTokens, spaceTokenRecord } from '../../../core/space-tokens';
import { joinErrorText, joinSpaceByInvite, joinedSpaceIds, leaveJoinedSpace } from '../../../core/space-invite';
import type { CoachAuditKind } from '../../../engines/coach/coach-audit.engine';

const ACCENT = colors.primary;

/**
 * Настроено ли облако в этой сборке. Считаем по env, а не импортом `cloud-kv`:
 * вкладка профиля не должна тянуть движок синхронизации в статический граф.
 * Реальный статус (запущен ли синк) проверяется в момент действия.
 */
const CLOUD_CONFIGURED = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

interface Props {
  /** Пространства-атлеты из реестра (home не передаётся). */
  spaces: DataSpaceRecord[];
  onAudit: (kind: CoachAuditKind, athleteId?: string | null) => void;
  /** Перечитать реестр после подключения/отключения. */
  onChanged?: () => void;
  /**
   * Включён ли режим тренера на этом телефоне.
   *
   * `false` — режим выключен, но телефон всё ещё подключён к данным тренера.
   * Тогда карточка не предлагает выдавать коды (их выдаёт тренер), а показывает
   * только подключение/отключение: иначе у атлета, выключившего режим, не
   * осталось бы способа выйти из чужих данных, кроме сброса приложения.
   */
  coachEnabled?: boolean;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  borderRadius: 12,
  padding: '10px 12px',
  // 16px — порог iOS: меньший шрифт в поле включает авто-зум страницы.
  fontSize: 16,
  color: 'var(--ink, #fff)',
  background: 'var(--surface-2, rgba(255,255,255,0.06))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
  outline: 'none',
  boxSizing: 'border-box',
};

const btn = (tone: 'primary' | 'ghost' | 'danger'): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 10,
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
  border:
    tone === 'primary'
      ? '1px solid transparent'
      : `1px solid ${tone === 'danger' ? 'rgba(239,68,68,0.45)' : 'var(--border-subtle, rgba(255,255,255,0.14))'}`,
  color:
    tone === 'primary'
      ? 'var(--accent-contrast, #04222a)'
      : tone === 'danger'
        ? '#fca5a5'
        : 'var(--ink-dim, rgba(255,255,255,0.82))',
  background:
    tone === 'primary'
      ? `linear-gradient(135deg, ${ACCENT}, ${withAlpha(ACCENT, 'cc')})`
      : tone === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'var(--surface-2, rgba(255,255,255,0.05))',
});

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
  borderRadius: 16,
  padding: 14,
};

const codeStyle: React.CSSProperties = {
  ...inputStyle,
  minHeight: 64,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  // Код читают глазами и выделяют вручную — не мельче 11px.
  fontSize: 12,
  lineHeight: 1.5,
  letterSpacing: 0,
  resize: 'vertical',
  color: 'rgba(255,255,255,0.9)',
};

const sectionTitle: React.CSSProperties = { fontSize: 13.5, fontWeight: 800, color: 'var(--ink, #fff)' };
const hint: React.CSSProperties = { fontSize: 11, color: colors.textSubtle, lineHeight: 1.5 };

/** EN-переводы состояний (ошибки/уведомления/joinError); RU — дефолт и ключ. */
const DEVICE_MESSAGES_EN: Record<string, string> = {
  'Не удалось скопировать — выделите код в поле и скопируйте вручную.':
    'Could not copy — select the code in the field and copy it manually.',
  'Это пространство принадлежит тренеру: код на него выдаёт он, а не вы.':
    'This space belongs to the coach: they issue its code, not you.',
  'Облако не настроено — телефон атлета не получит данные. Код имеет смысл только с синхронизацией.':
    'Cloud is not configured — the athlete’s phone will not receive data. The code only works with sync.',
  'Синхронизация не запущена на этом устройстве — код не сработает. Войдите в аккаунт и повторите.':
    'Sync is not running on this device — the code will not work. Sign in and try again.',
  'Не удалось создать код для этого пространства.': 'Could not create a code for this space.',
  'Не удалось перенести данные пространства в облако. Проверьте связь и попробуйте ещё раз — код пока не выдавайте.':
    'Could not migrate the space data to the cloud. Check your connection and try again — do not share the code yet.',
  'Код создан. Данные этого пространства перенесены в облако — телефон атлета получит их целиком.':
    'Code created. This space’s data has been migrated to the cloud — the athlete’s phone will receive all of it.',
  'Не удалось создать код — проверьте связь и повторите.':
    'Could not create the code — check your connection and try again.',
  'Сменить код может только тренер: это его пространство.': 'Only the coach can rotate the code: this is their space.',
  'Не удалось сменить код — старый продолжает работать. Проверьте связь.':
    'Could not rotate the code — the old one still works. Check your connection.',
  'Код сменён. Телефон, который был подключён по старому коду, при следующем открытии очистит эти данные.':
    'Code rotated. A phone connected with the old code will clear this data the next time it opens.',
  'Не удалось сменить код — старый продолжает работать. Проверьте связь и повторите.':
    'Could not rotate the code — the old one still works. Check your connection and try again.',
  'Отключить доступ может только тренер. Чтобы уйти от него — «Отключиться» ниже.':
    'Only the coach can revoke access. To leave their data, use “Disconnect” below.',
  'Не удалось отключить телефон: синхронизация сейчас недоступна.':
    'Could not disconnect the phone: sync is currently unavailable.',
  'Телефон отключён. Его данные этого пространства удалены и на телефоне при следующем открытии. У вас данные остаются.':
    'Phone disconnected. This space’s data will be removed from that phone on its next open. Your data stays.',
  'Не удалось отключить телефон: проверьте связь и повторите.':
    'Could not disconnect the phone: check your connection and try again.',
  'Код принят, но пространство не найдено. Попробуйте ещё раз.':
    'Code accepted, but the space was not found. Try again.',
  'Нажмите «Точно отключиться?» ещё раз: данные тренера удалятся с этого телефона.':
    'Tap “Disconnect for sure?” again: the coach’s data will be deleted from this phone.',
  'Не удалось удалить данные тренера с этого телефона. Подключение сохранено — попробуйте отключиться ещё раз.':
    'Could not delete the coach’s data from this phone. The connection is kept — try disconnecting again.',
  'Отключено. Данные тренера удалены с этого телефона.':
    'Disconnected. The coach’s data has been deleted from this phone.',
  'Вставьте код, который прислал тренер.': 'Paste the code your coach sent.',
  'Это не код приглашения: он начинается с BBA1 и состоит из четырёх частей.':
    'This is not an invite code: it starts with BBA1 and has four parts.',
  'В коде повреждено имя пространства — попросите новый код.':
    'The space name in the code is corrupted — ask for a new code.',
  'В коде повреждён ключ доступа — попросите новый код.':
    'The access key in the code is corrupted — ask for a new code.',
  'В коде повреждена подпись — попросите новый код.': 'The label in the code is corrupted — ask for a new code.',
  'Код не подошёл.': 'The code did not match.',
  'Не удалось сохранить подключение: на устройстве нет места.':
    'Could not save the connection: the device is out of storage.',
};

const formatCodeDate = (iso: string, locale: Locale): string => {
  if (locale !== 'en') return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}`;
  return (
    formatProfileDate(iso, 'en', { day: '2-digit', month: '2-digit', year: '2-digit' }) ||
    `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(2, 4)}`
  );
};

export function CoachDeviceInviteCard({ spaces, onAudit, onChanged, coachEnabled = true }: Props) {
  const locale = useLocale();
  const T = (ru: string, en: string): string => pick(locale, ru, en);
  const M = (ru: string): string => pick(locale, ru, DEVICE_MESSAGES_EN[ru] ?? ru);
  const [selected, setSelected] = useState<string>('');
  /** Раскрытый список пространств (нативный select в APK-WebView неудобен). */
  const [spaceOpen, setSpaceOpen] = useState(false);
  const [activeSpaceIndex, setActiveSpaceIndex] = useState(0);
  const spaceWrapRef = useRef<HTMLDivElement | null>(null);
  const spaceTriggerRef = useRef<HTMLButtonElement | null>(null);
  const spaceOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinBusy, setJoinBusy] = useState(false);

  const athleteSpaces = useMemo(() => {
    void rev;
    return spaces.filter((s) => {
      if (s.id === HOME_SPACE_ID) return false;
      const rec = spaceTokenRecord(s.id);
      // Пространство, к которому ЭТОТ телефон подключился по чужому коду, — не
      // «наш атлет»: выдавать на него код (и тем более менять его) нельзя, это
      // доступ к данным тренера, а не к своим. Такие пространства — в блоке ниже.
      return !rec || rec.role === 'coach';
    });
  }, [spaces, rev]);

  // Удалённое пространство могло остаться в `selected`: тогда select показывал
  // бы пустое значение. Сбрасываемся на первое доступное, а не на «дыру».
  const spaceId = athleteSpaces.some((s) => s.id === selected) ? selected : (athleteSpaces[0]?.id ?? '');
  const space = athleteSpaces.find((s) => s.id === spaceId) ?? null;
  const tokens = useMemo(() => {
    // `rev` — чтобы перечитать после create/rotate/revoke.
    void rev;
    return listLiveSpaceTokens();
  }, [rev]);
  const joined = useMemo(() => {
    void rev;
    // Читаем реестр, а не prop: после подключения родитель может ещё не успеть
    // перерисоваться, а карточка обязана сразу показать «вы подключены».
    const ids = new Set(joinedSpaceIds());
    return readRegistryFromStorage().spaces.filter((s) => ids.has(s.id) && s.id !== HOME_SPACE_ID);
  }, [rev]);
  const rawRecord = athleteSpaces.length ? spaceTokenRecord(spaceId) : null;
  // Отозванный токен — то же, что отсутствие: код по нему больше не работает.
  const record = rawRecord && !rawRecord.revokedAt ? rawRecord : null;
  const code = record ? encodeSpaceInvite(record) : '';
  const migrated = !!record?.migratedAt;
  const hasTokenCount = tokens.length;
  const selectedSpaceIndex = athleteSpaces.findIndex((s) => s.id === spaceId);
  const bump = () => setRev((v) => v + 1);
  const clearMessages = () => {
    setError(null);
    setNotice(null);
    setConfirmRotate(false);
    setConfirmRevoke(false);
    setConfirmLeaveId(null);
  };

  useEffect(() => {
    if (!spaceOpen) return;
    setActiveSpaceIndex(selectedSpaceIndex >= 0 && selectedSpaceIndex < athleteSpaces.length ? selectedSpaceIndex : 0);
    // Список открыт: активная строка стартует с выбранной; пересчитываем только при открытии.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceOpen]);

  useEffect(() => {
    if (!spaceOpen) return;
    const onOutside = (event: Event) => {
      const wrap = spaceWrapRef.current;
      const target = event.target as Node | null;
      if (wrap && target && wrap.contains(target)) return;
      setSpaceOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('click', onOutside);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('click', onOutside);
    };
  }, [spaceOpen]);

  const closeSpaceList = (returnFocus: boolean) => {
    setSpaceOpen(false);
    if (returnFocus) spaceTriggerRef.current?.focus();
  };

  // Аппаратная «назад» в APK закрывает список, а не экран под ним.
  useAndroidBackHandler(spaceOpen, () => closeSpaceList(true));

  const selectSpaceIndex = (index: number) => {
    const option = athleteSpaces[index];
    if (!option) return;
    setSelected(option.id);
    setSpaceOpen(false);
    clearMessages();
    spaceTriggerRef.current?.focus();
  };

  const moveSpaceActive = (next: number) => {
    if (!athleteSpaces.length) return;
    const clamped = Math.max(0, Math.min(athleteSpaces.length - 1, next));
    setActiveSpaceIndex(clamped);
    const el = spaceOptionRefs.current[clamped];
    if (el && typeof el.focus === 'function') el.focus();
  };

  const onSpaceKeyDown = (event: React.KeyboardEvent) => {
    const key = event.key;
    if (!spaceOpen) {
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (!athleteSpaces.length) return;
        event.preventDefault();
        setSpaceOpen(true);
      }
      return;
    }
    if (key === 'ArrowDown') {
      event.preventDefault();
      moveSpaceActive(activeSpaceIndex + 1);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      moveSpaceActive(activeSpaceIndex - 1);
    } else if (key === 'Home') {
      event.preventDefault();
      moveSpaceActive(0);
    } else if (key === 'End') {
      event.preventDefault();
      moveSpaceActive(athleteSpaces.length - 1);
    } else if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      const idx =
        activeSpaceIndex >= 0 && activeSpaceIndex < athleteSpaces.length
          ? activeSpaceIndex
          : Math.max(0, selectedSpaceIndex);
      selectSpaceIndex(idx);
    } else if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSpaceList(true);
    }
  };

  const onSpaceBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (!spaceOpen) return;
    const next = event.relatedTarget as Node | null;
    if (next && spaceWrapRef.current?.contains(next)) return;
    setSpaceOpen(false);
  };

  const copy = async (text: string) => {
    try {
      const mod = await import('../../../core/apk-share');
      const res = await mod.copyOrShareText(text, T('Код доступа к данным', 'Data access code'));
      setNotice(res === 'failed' ? 'Не удалось скопировать — выделите код в поле и скопируйте вручную.' : null);
    } catch {
      setNotice('Не удалось скопировать — выделите код в поле и скопируйте вручную.');
    }
  };

  /** Создать код (и перенести уже накопленные данные под токен пространства). */
  const createCode = async () => {
    if (!space || busy) return;
    clearMessages();
    if (spaceTokenRecord(space.id)?.role === 'athlete') {
      setError('Это пространство принадлежит тренеру: код на него выдаёт он, а не вы.');
      return;
    }
    if (!CLOUD_CONFIGURED) {
      setError('Облако не настроено — телефон атлета не получит данные. Код имеет смысл только с синхронизацией.');
      return;
    }
    setBusy(true);
    try {
      const kv = await import('../../../core/cloud-kv');
      if (!kv.isKvCloudConfigured() || kv.getKvSyncState().status === 'off') {
        setError('Синхронизация не запущена на этом устройстве — код не сработает. Войдите в аккаунт и повторите.');
        return;
      }
      const ensured = ensureSpaceToken(space.id, {
        label: space.label,
        role: 'coach',
      });
      if (!ensured.record) {
        setError('Не удалось создать код для этого пространства.');
        return;
      }
      const ok = await kv.migrateSpaceToToken(space.id);
      if (!ok) {
        setError(
          'Не удалось перенести данные пространства в облако. Проверьте связь и попробуйте ещё раз — код пока не выдавайте.',
        );
        bump();
        return;
      }
      onAudit('invite-created', space.athleteId);
      setNotice('Код создан. Данные этого пространства перенесены в облако — телефон атлета получит их целиком.');
      bump();
    } catch {
      setError('Не удалось создать код — проверьте связь и повторите.');
    } finally {
      setBusy(false);
    }
  };

  const rotate = async () => {
    if (!space || busy) return;
    if (spaceTokenRecord(space.id)?.role === 'athlete') {
      setError('Сменить код может только тренер: это его пространство.');
      return;
    }
    if (!confirmRotate) {
      setConfirmRotate(true);
      setConfirmRevoke(false);
      return;
    }
    clearMessages();
    setBusy(true);
    try {
      const kv = await import('../../../core/cloud-kv');
      const next = await kv.rotateSpaceToken(space.id);
      if (!next) {
        setError('Не удалось сменить код — старый продолжает работать. Проверьте связь.');
        return;
      }
      onAudit('invite-rotated', space.athleteId);
      setNotice(
        'Код сменён. Телефон, который был подключён по старому коду, при следующем открытии очистит эти данные.',
      );
      bump();
    } catch {
      setError('Не удалось сменить код — старый продолжает работать. Проверьте связь и повторите.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Отключить телефон атлета: убрать облачные строки пространства и оставить
   * маркер отзыва. Данные на этом устройстве и в карточке атлета остаются.
   */
  const revokePhone = async () => {
    if (!space || busy) return;
    if (spaceTokenRecord(space.id)?.role === 'athlete') {
      setError('Отключить доступ может только тренер. Чтобы уйти от него — «Отключиться» ниже.');
      return;
    }
    if (!confirmRevoke) {
      setConfirmRevoke(true);
      setConfirmRotate(false);
      return;
    }
    clearMessages();
    setBusy(true);
    try {
      const kv = await import('../../../core/cloud-kv');
      const n = await kv.purgeSpacesFromCloud([space.id]);
      if (!n) {
        setError('Не удалось отключить телефон: синхронизация сейчас недоступна.');
        return;
      }
      onAudit('invite-revoked', space.athleteId);
      setNotice(
        'Телефон отключён. Его данные этого пространства удалены и на телефоне при следующем открытии. У вас данные остаются.',
      );
      bump();
    } catch {
      setError('Не удалось отключить телефон: проверьте связь и повторите.');
    } finally {
      setBusy(false);
    }
  };

  const join = () => {
    clearMessages();
    setJoinError(null);
    setJoinBusy(true);
    try {
      const res = joinSpaceByInvite(joinCode);
      if (!res.ok) {
        setJoinError(joinErrorText(res.error));
        return;
      }
      onAudit('space-joined');
      const switched = activateSpaceById(res.spaceId);
      if (switched.error) {
        setJoinError('Код принят, но пространство не найдено. Попробуйте ещё раз.');
        return;
      }
      setJoinCode('');
      bump();
      reloadToApplySpace();
    } finally {
      setJoinBusy(false);
    }
  };

  const leave = async (id: string) => {
    if (leavingId) return;
    if (confirmLeaveId !== id) {
      // Отключение удаляет данные тренера с этого телефона — в два нажатия.
      setConfirmLeaveId(id);
      setError(null);
      setNotice('Нажмите «Точно отключиться?» ещё раз: данные тренера удалятся с этого телефона.');
      return;
    }
    setConfirmLeaveId(null);
    setError(null);
    setNotice(null);
    setLeavingId(id);
    // Сначала удаляем базу IndexedDB (дневник, анализы, тренировки): пока её
    // удаление не подтверждено, пространство/токен остаются. Иначе при сбое
    // «Отключиться» исчезает из списка, а база висит на диске — и повторить
    // удаление уже нечем.
    try {
      const mod = await import('../../../core/db');
      await mod.deleteSpaceDatabases([id]);
    } catch {
      setLeavingId(null);
      setError(
        'Не удалось удалить данные тренера с этого телефона. Подключение сохранено — попробуйте отключиться ещё раз.',
      );
      return;
    }
    const wasActive = leaveJoinedSpace(id);
    setLeavingId(null);
    onAudit('space-left');
    bump();
    onChanged?.();
    if (wasActive) reloadToApplySpace();
    else setNotice('Отключено. Данные тренера удалены с этого телефона.');
  };

  return (
    <div data-coach="device-invite" style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <div style={sectionTitle}>
            {coachEnabled ? T('Телефон атлета', 'Athlete phone') : T('Данные тренера', 'Coach data')}
          </div>
          <div style={{ ...hint, marginTop: 2 }}>
            {coachEnabled
              ? T(
                  'Отдельный код на одно пространство. Атлет видит только свои данные, вы — все.',
                  'A separate code per space. The athlete sees only their data, you see everything.',
                )
              : T(
                  'Режим тренера выключен, но телефон подключён к данным тренера: отсюда можно отключиться.',
                  'Coach mode is off, but this phone is connected to coach data: you can disconnect here.',
                )}
          </div>
        </div>
        <span
          data-coach="device-invite-status"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: CLOUD_CONFIGURED ? ACCENT : colors.warning,
            border: `1px solid ${CLOUD_CONFIGURED ? withAlpha(ACCENT, '59') : 'rgba(245,158,11,0.4)'}`,
            borderRadius: 999,
            padding: '3px 8px',
          }}
        >
          {CLOUD_CONFIGURED
            ? T('облако настроено', 'cloud configured')
            : T('облако не настроено', 'cloud not configured')}
        </span>
      </div>

      {coachEnabled &&
        (athleteSpaces.length === 0 ? (
          <div data-coach="device-invite-empty" style={{ ...hint, marginTop: 10 }}>
            {joined.length > 0
              ? T(
                  'Этот телефон подключён к данным тренера — кодов вы не выдаёте. Управление доступом у тренера.',
                  'This phone is connected to coach data — you do not issue codes. Access is managed by the coach.',
                )
              : T(
                  'Пока нет ни одного пространства атлета. Добавьте атлета и откройте его данные — после этого можно выдать код.',
                  'No athlete spaces yet. Add an athlete and open their data — then you can issue a code.',
                )}
          </div>
        ) : (
          <>
            <div
              ref={spaceWrapRef}
              data-coach="device-invite-space-wrap"
              style={{ marginTop: 10 }}
              onKeyDown={onSpaceKeyDown}
              onBlur={onSpaceBlur}
            >
              <div id="coach-invite-space-label" style={{ ...hint, display: 'block', marginBottom: 4 }}>
                {T('Пространство атлета', 'Athlete space')}
              </div>
              <button
                ref={spaceTriggerRef}
                type="button"
                id="coach-invite-space"
                value={spaceId}
                aria-labelledby="coach-invite-space-label coach-invite-space-value"
                aria-haspopup="listbox"
                aria-expanded={spaceOpen}
                aria-controls={spaceOpen ? 'coach-invite-space-list' : undefined}
                data-coach="device-invite-space"
                data-open={spaceOpen ? 'true' : 'false'}
                onClick={() => setSpaceOpen((o) => !o)}
                style={{
                  ...inputStyle,
                  fontSize: 13.5,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                <span
                  id="coach-invite-space-value"
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {space
                    ? `${space.label}${
                        space.lastOpenedAt
                          ? T(' · открывался', ' · opened')
                          : T(' · ещё не открывался', ' · not opened yet')
                      }`
                    : T('Выберите пространство', 'Select a space')}
                </span>
                <span aria-hidden="true" style={{ fontSize: 10, color: colors.textSubtle }}>
                  {spaceOpen ? '▴' : '▾'}
                </span>
              </button>
              {spaceOpen && (
                <div
                  id="coach-invite-space-list"
                  role="listbox"
                  aria-label={T('Пространство атлета', 'Athlete space')}
                  style={{
                    marginTop: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    maxHeight: 240,
                    overflowY: 'auto',
                    padding: 4,
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                    background: colors.bgSolid,
                  }}
                >
                  {athleteSpaces.map((s, index) => {
                    const active = s.id === spaceId;
                    const highlighted = index === activeSpaceIndex;
                    return (
                      <button
                        key={s.id}
                        ref={(el) => {
                          spaceOptionRefs.current[index] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={active}
                        tabIndex={highlighted ? 0 : -1}
                        data-coach="device-invite-space-option"
                        data-value={s.id}
                        data-active={highlighted ? 'true' : undefined}
                        onFocus={() => setActiveSpaceIndex(index)}
                        onClick={() => selectSpaceIndex(index)}
                        style={{
                          minHeight: 44,
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: `1px solid ${
                            active ? withAlpha(ACCENT, '80') : highlighted ? withAlpha(ACCENT, '40') : 'transparent'
                          }`,
                          background: active ? withAlpha(ACCENT, '29') : 'rgba(255,255,255,0.03)',
                          color: 'var(--ink, #fff)',
                          fontSize: 12.5,
                          fontWeight: active ? 800 : 600,
                          cursor: 'pointer',
                          flexShrink: 0,
                          fontFamily: 'inherit',
                        }}
                      >
                        {s.label}
                        {s.lastOpenedAt
                          ? T(' · открывался', ' · opened')
                          : T(' · ещё не открывался', ' · not opened yet')}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {!record || !migrated ? (
              <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-coach="device-invite-create"
                    onClick={() => void createCode()}
                    disabled={busy || !CLOUD_CONFIGURED}
                    style={{ ...btn('primary'), opacity: busy || !CLOUD_CONFIGURED ? 0.6 : 1 }}
                  >
                    {busy
                      ? T('Готовим…', 'Preparing…')
                      : record
                        ? T('Повторить перенос', 'Retry migration')
                        : T('Создать код', 'Create code')}
                  </button>
                </div>
                {record && !migrated && (
                  // Код НЕ показываем, пока данные не перенесены: иначе телефон
                  // атлета подключится к пустому пространству и решит, что данных нет.
                  <div data-coach="device-invite-migrated" style={{ ...hint, color: colors.warning }}>
                    {T(
                      'Данные ещё не перенесены в облако: нажмите «Повторить перенос» после восстановления связи. Код пока не выдавайте.',
                      'Data has not been migrated to the cloud yet: tap “Retry migration” once the connection is back. Do not share the code yet.',
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
                <textarea
                  readOnly
                  data-coach="device-invite-code"
                  value={code}
                  spellCheck={false}
                  aria-label={T('Код для телефона атлета', 'Athlete phone code')}
                  onFocus={(e) => e.currentTarget.select()}
                  style={codeStyle}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-coach="device-invite-copy"
                    onClick={() => void copy(code)}
                    style={btn('primary')}
                  >
                    {T('Скопировать', 'Copy')}
                  </button>
                  <button
                    type="button"
                    data-coach="device-invite-rotate"
                    onClick={() => void rotate()}
                    disabled={busy}
                    style={{ ...btn(confirmRotate ? 'danger' : 'ghost'), opacity: busy ? 0.6 : 1 }}
                  >
                    {confirmRotate ? T('Точно сменить код?', 'Rotate code for sure?') : T('Новый код', 'New code')}
                  </button>
                  <button
                    type="button"
                    data-coach="device-invite-revoke"
                    onClick={() => void revokePhone()}
                    disabled={busy}
                    style={{ ...btn(confirmRevoke ? 'danger' : 'ghost'), opacity: busy ? 0.6 : 1 }}
                  >
                    {confirmRevoke
                      ? T('Точно отключить?', 'Disconnect for sure?')
                      : T('Отключить телефон', 'Disconnect phone')}
                  </button>
                </div>
                <div data-coach="device-invite-migrated" style={{ ...hint, color: colors.textSubtle }}>
                  {`${T('Данные перенесены в облако', 'Data migrated to the cloud')}${
                    record?.createdAt
                      ? ` · ${T('код от', 'code from')} ${formatCodeDate(record.createdAt, locale)}`
                      : ''
                  }`}
                </div>
              </div>
            )}
          </>
        ))}

      <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={sectionTitle}>{T('Подключиться к тренеру', 'Connect to coach')}</div>
        <div style={{ ...hint, marginTop: 2 }}>
          {T(
            'Для атлета: вставьте код, который прислал тренер. Этот телефон получит только своё пространство.',
            'For athletes: paste the code your coach sent. This phone will receive only your own space.',
          )}
        </div>
        <div data-coach="device-join-home-hint" style={{ ...hint, marginTop: 4, color: colors.textSubtle }}>
          {T(
            'Записи, сделанные на этом телефоне раньше, никуда не денутся и в пространство тренера не переедут: они остаются в домашнем профиле, и вернуться к ним можно в любой момент — кнопкой возврата к своим данным.',
            'Entries made on this phone earlier will not disappear and will not move into the coach’s space: they stay in the home profile, and you can return to them at any time using the return-to-your-data button.',
          )}
        </div>

        {joined.length > 0 && (
          <div data-coach="device-joined" style={{ marginTop: 8, display: 'grid', gap: 6 }}>
            {joined.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: `1px solid ${withAlpha(ACCENT, '40')}`,
                  background: withAlpha(ACCENT, '0f'),
                }}
              >
                <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'rgba(255,255,255,0.88)' }}>{s.label}</div>
                <button
                  type="button"
                  data-coach="device-leave"
                  data-confirming={confirmLeaveId === s.id}
                  disabled={leavingId === s.id}
                  onClick={() => void leave(s.id)}
                  style={{
                    ...btn(confirmLeaveId === s.id ? 'danger' : 'ghost'),
                    minHeight: 44,
                    fontSize: 11,
                    opacity: leavingId === s.id ? 0.6 : 1,
                  }}
                >
                  {leavingId === s.id
                    ? T('Отключаем…', 'Disconnecting…')
                    : confirmLeaveId === s.id
                      ? T('Точно отключиться?', 'Disconnect for sure?')
                      : T('Отключиться', 'Disconnect')}
                </button>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
          <textarea
            data-coach="device-join-code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder={T('BBA1.asp_… .tk_… .a.Имя', 'BBA1.asp_… .tk_… .a.Name')}
            spellCheck={false}
            aria-label={T('Код приглашения от тренера', 'Invite code from coach')}
            style={{ ...codeStyle, minHeight: 54, fontSize: 16 }}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-coach="device-join"
              onClick={join}
              disabled={joinBusy || !joinCode.trim()}
              style={{ ...btn('primary'), opacity: joinBusy || !joinCode.trim() ? 0.6 : 1 }}
            >
              {joinBusy ? T('Подключаем…', 'Connecting…') : T('Подключиться', 'Connect')}
            </button>
            {!CLOUD_CONFIGURED && (
              <span style={{ ...hint, color: colors.warning }}>
                {T('Синхронизация выключена — код не сработает.', 'Sync is off — the code will not work.')}
              </span>
            )}
          </div>
          {joinError && (
            <div
              data-coach="device-join-error"
              role="alert"
              style={{ fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
            >
              {M(joinError)}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          data-coach="device-invite-error"
          role="alert"
          style={{ marginTop: 8, fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
        >
          {M(error)}
        </div>
      )}
      {notice && (
        <div
          data-coach="device-invite-notice"
          role="status"
          style={{ marginTop: 8, fontSize: 11, color: colors.textMuted, lineHeight: 1.45 }}
        >
          {M(notice)}
        </div>
      )}

      <div style={{ marginTop: 10, ...hint, fontSize: 10.5 }}>
        {coachEnabled ? (
          <>
            {T(
              'Код — это ключ доступа к данным выбранного пространства: кто его знает, тот их видит. Новый код отключает старый телефон. Фото веса в облако не уходят. Телефон получает изменения, когда приложение открыто или снова на экране.',
              'The code is an access key to the selected space’s data: anyone who knows it can see the data. A new code disconnects the old phone. Weight photos are not uploaded to the cloud. The phone receives changes when the app is open or back on screen.',
            )}
            {hasTokenCount === 0
              ? T(' Пока ни одному устройству доступ не выдан.', ' No device has been granted access yet.')
              : ''}
          </>
        ) : (
          <>
            {T(
              'Телефон получает изменения от тренера, когда приложение открыто или снова на экране. Фото веса в облако не уходят. «Отключиться» убирает данные тренера с этого телефона — у самого тренера они остаются.',
              'The phone receives changes from the coach when the app is open or back on screen. Weight photos are not uploaded to the cloud. “Disconnect” removes the coach’s data from this phone — the coach keeps their own copy.',
            )}
          </>
        )}
      </div>
    </div>
  );
}
