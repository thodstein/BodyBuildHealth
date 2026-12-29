/**
 * arm-club-roster-card.tsx — P2-2 (локальный контур): состав клуба/команды и роли.
 *
 * Локальный ростер: роль здесь — ЛОКАЛЬНАЯ метка состава (для учёта и экспорта), а не контроль доступа.
 * Серверный клуб — отдельная секция «Серверный клуб (Supabase)» (arm_club_* RPC, applied 28.12.2026;
 * см. docs/ARM-SERVER-ROLES-RLS-PLAN-2026-12-27.md): членство/роли/инвайты проверяются на сервере.
 * Участники могут ссылаться на атлетов локального коуч-воркспейса (`athleteId`), не дублируя профиль.
 * Экспорт JSON/CSV/текст, импорт JSON со слиянием (локальные записи не перетираются).
 */
import { useMemo, useState } from 'react';
import { armLocalize, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { localIsoDate } from '../../../core/local-date';
import { copyOrShareText, saveCsvApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { loadArmCoachWorkspace, type ArmCoachAthlete } from '../../../engines/arm/arm-coach-workspace.engine';
import {
  ARM_CLUB_MEMBERS_CAP,
  ARM_CLUB_ROLE_EN,
  ARM_CLUB_ROLE_ORDER,
  ARM_CLUB_ROLE_RU,
  ARM_CLUB_ROSTER_DISCLAIMER_EN,
  ARM_CLUB_ROSTER_DISCLAIMER_RU,
  addArmClubMember,
  armClubRoleCounts,
  buildArmClubRosterCsv,
  exportArmClubRosterJson,
  importArmClubRosterJson,
  loadArmClubRoster,
  mergeArmClubRosters,
  removeArmClubMember,
  saveArmClubRoster,
  setArmClubName,
  updateArmClubMember,
  type ArmClubErrorCode,
  type ArmClubMember,
  type ArmClubRole,
  type ArmClubRoster,
} from '../../../engines/arm/arm-club-roster.engine';
import {
  ARM_CLUB_DISPLAY_NAME_MAX,
  armClubServerAcceptInvite,
  armClubServerConfigured,
  armClubServerCreate,
  armClubServerInviteCreate,
  armClubServerInviteRevoke,
  armClubServerInvitesList,
  armClubServerLeave,
  armClubServerMemberRemove,
  armClubServerMemberSetRole,
  armClubServerMembers,
  armClubServerSetDisplayName,
  normalizeArmClubDisplayName,
  type ArmClubInviteActive,
  type ArmClubServerErrorCode,
  type ArmClubServerMember,
} from '../../../engines/arm/arm-club-server.engine';
import { formatArmIsoDateRu } from '../../../engines/arm/arm-plan-progress';
import { ArmNotice } from './arm-ui-states';

/**
 * Локальная дата/время серверного ISO-штампа (joined_at/expires_at):
 * RU — ДД.ММ.ГГГГ (formatArmIsoDateRu), EN — YYYY-MM-DD (localIsoDate),
 * как в остальных ARM-экранах; невалидная дата → исходная строка.
 */
function formatArmClubDateTime(iso: string, en: boolean): string {
  const raw = typeof iso === 'string' ? iso.trim() : '';
  if (!raw) return '';
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return raw;
  const day = localIsoDate(d);
  return en ? day : formatArmIsoDateRu(day);
}

/** Человекочитаемый RU/EN/ES текст ошибки серверного клуба по коду. */
function armClubServerErrorText(code: ArmClubServerErrorCode | undefined, lang: ArmLang): string {
  const t = (ru: string, enText: string) => armLocalize(lang, ru, enText);
  switch (code) {
    case 'no_token':
      return t('Облако не привязано: нет токена синхронизации.', 'Cloud is not linked: no sync token.');
    case 'invalid_token':
      return t('Токен синхронизации недействителен.', 'Sync token is invalid.');
    case 'club_exists':
      return t('Клуб с таким ID уже существует.', 'A club with this ID already exists.');
    case 'invalid_club':
      return t('Некорректный ID клуба.', 'Invalid club ID.');
    case 'invite_invalid':
      return t('Приглашение недействительно или истекло.', 'Invite is invalid or expired.');
    case 'role_forbidden':
      return t('Роль владельца нельзя изменить приглашением.', 'Owner role cannot be changed by invite.');
    case 'forbidden':
      return t('Недостаточно прав для этого действия.', 'Not enough permissions for this action.');
    case 'invalid_role':
      return t('Некорректная роль.', 'Invalid role.');
    case 'invalid_ttl':
      return t('Некорректный срок приглашения (1–168 ч).', 'Invalid invite TTL (1–168 h).');
    case 'invalid_display_name':
      return t(
        `Имя должно быть от 1 до ${ARM_CLUB_DISPLAY_NAME_MAX} символов без управляющих символов.`,
        `Name must be 1–${ARM_CLUB_DISPLAY_NAME_MAX} characters without control characters.`,
      );
    case 'invalid_program':
    case 'invalid_program_id':
      return t('Некорректный ID программы.', 'Invalid program ID.');
    case 'invalid_stars':
      return t('Оценка должна быть от 1 до 5.', 'Rating must be from 1 to 5.');
    case 'rate_limited':
      return t(
        'Слишком много новых оценок: попробуйте позже (лимит 20 в час / 100 в сутки).',
        'Too many new ratings: try again later (limit 20/hour / 100/day).',
      );
    case 'network':
      return t('Сетевая ошибка: сервер недоступен.', 'Network error: server unavailable.');
    case 'bad_response':
      return t('Некорректный ответ сервера.', 'Unexpected server response.');
    case 'server':
      return t('Ошибка сервера.', 'Server error.');
    default:
      return t('Не удалось выполнить действие.', 'Action failed.');
  }
}

/**
 * Доступ вызывающего в КОНКРЕТНОМ клубе: `caller_role` из arm_club_members_list
 * относится к клубу строки (owner в клубе A и athlete в клубе B — норма).
 * Берём роль из self-строки этого клуба, иначе из любой строки этого клуба с
 * `callerRole`. Старый сервер без v2-полей → role=null, isOwner=false (owner-кнопок нет).
 */
interface ArmClubClubAccess {
  role: ArmClubRole | null;
  isOwner: boolean;
  canSeeInvites: boolean;
}

function armClubAccessFor(members: ArmClubServerMember[], clubId: string): ArmClubClubAccess {
  let selfRow: ArmClubServerMember | null = null;
  let fallbackRole: ArmClubRole | null = null;
  for (const m of members) {
    if (m.clubId !== clubId) continue;
    if (m.isSelf) selfRow = m;
    if (!fallbackRole && m.callerRole) fallbackRole = m.callerRole;
  }
  const role: ArmClubRole | null = selfRow?.callerRole ?? fallbackRole;
  return {
    role,
    isOwner: role === 'owner' || (!!selfRow && selfRow.role === 'owner'),
    canSeeInvites: role === 'owner' || role === 'coach',
  };
}

/** Список clubId в порядке первого появления строк (без дублей). */
function armClubIdsOf(members: ArmClubServerMember[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const m of members) {
    if (seen.has(m.clubId)) continue;
    seen.add(m.clubId);
    ids.push(m.clubId);
  }
  return ids;
}

function armClubCanManageInvites(access: ArmClubClubAccess): boolean {
  return access.isOwner || access.canSeeInvites;
}

/**
 * Серверный клуб (Supabase): членство, роли и приглашения через RPC с x-user-token.
 * Это отдельный серверный список — локальный состав ниже не синхронизируется автоматически.
 */
function ArmClubServerSection(props: {
  t: (ru: string, enText: string) => string;
  en: boolean;
  lang: ArmLang;
  roleLabels: Record<ArmClubRole, string>;
}) {
  const { t, en, lang, roleLabels } = props;
  const configured = armClubServerConfigured();
  const [members, setMembers] = useState<ArmClubServerMember[]>([]);
  const [invites, setInvites] = useState<ArmClubInviteActive[]>([]);
  const [clubId, setClubId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteRole, setInviteRole] = useState<ArmClubRole>('athlete');
  const [inviteTtl, setInviteTtl] = useState('24');
  const [inviteCode, setInviteCode] = useState('');
  const [inviteExpiresAt, setInviteExpiresAt] = useState('');
  const [acceptCode, setAcceptCode] = useState('');
  const [acceptName, setAcceptName] = useState('');
  const [renameMemberId, setRenameMemberId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'ok' | 'warn'; text: string } | null>(null);

  // v2: caller_role относится к КЛУБУ строки, поэтому роль вызывающего считаем
  // отдельно по каждому clubId (сначала self-строка клуба, иначе любая строка с
  // callerRole). Старый сервер без v2-полей → role=null, owner/coach-кнопок нет.
  const clubIds = useMemo(() => armClubIdsOf(members), [members]);
  const accessByClub = useMemo(() => {
    const map = new Map<string, ArmClubClubAccess>();
    for (const cid of clubIds) map.set(cid, armClubAccessFor(members, cid));
    return map;
  }, [clubIds, members]);
  const accessFor = (cid: string): ArmClubClubAccess => accessByClub.get(cid) ?? armClubAccessFor(members, cid);
  const targetClubId = (clubId.trim() || members[0]?.clubId || '').trim();
  const targetAccess: ArmClubClubAccess = targetClubId
    ? accessFor(targetClubId)
    : { role: null, isOwner: false, canSeeInvites: false };
  const canCreateInvite = armClubCanManageInvites(targetAccess);
  // Сервер (arm_club_invite_create): owner может приглашать coach/athlete/viewer,
  // coach — только athlete/viewer (p_role='coach' для coach → forbidden).
  const inviteRoleChips: ArmClubRole[] =
    targetAccess.role === 'coach' && !targetAccess.isOwner ? ['athlete', 'viewer'] : ['coach', 'athlete', 'viewer'];
  const effectiveInviteRole: ArmClubRole = inviteRoleChips.includes(inviteRole) ? inviteRole : inviteRoleChips[0];
  const canSeeInvites = clubIds.some((cid) => armClubCanManageInvites(accessFor(cid)));
  const visibleInvites = invites.filter((inv) => armClubCanManageInvites(accessFor(inv.clubId)));
  const inviteClubIds = Array.from(new Set(visibleInvites.map((inv) => inv.clubId)));

  const fail = (code: ArmClubServerErrorCode | undefined) => {
    setNotice({ tone: 'warn', text: armClubServerErrorText(code, lang) });
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch {
      fail('network');
    } finally {
      setBusy(false);
    }
  };

  const loadInvites = async (): Promise<boolean> => {
    const res = await armClubServerInvitesList();
    if (!res.ok || !res.data) {
      fail(res.code);
      return false;
    }
    setInvites(res.data);
    return true;
  };

  const loadMembers = async (): Promise<boolean> => {
    const res = await armClubServerMembers();
    if (!res.ok || !res.data) {
      fail(res.code);
      return false;
    }
    const rows = res.data;
    setMembers(rows);
    const rowsClubIds = armClubIdsOf(rows);
    // По умолчанию выбираем клуб, где вызывающий owner/coach (чтобы секция приглашений
    // была доступна сразу), иначе — первый клуб списка.
    const manageableClub = rowsClubIds.find((cid) => armClubCanManageInvites(armClubAccessFor(rows, cid)));
    if (rows.length && !clubId.trim()) setClubId(manageableClub ?? rowsClubIds[0]);
    // Активные приглашения грузим, только если вызывающий owner/coach хотя бы в одном
    // клубе (RPC сам отдаёт инвайты лишь клубов с ролью owner/coach; на старом сервере
    // v2-полей нет → role=null → RPC не вызывается, обратная совместимость).
    if (manageableClub !== undefined) {
      const invitesOk = await loadInvites();
      if (!invitesOk) return false;
    } else {
      setInvites([]);
    }
    return true;
  };

  const onCreate = () =>
    run(async () => {
      const id = clubId.trim();
      if (!id) {
        setNotice({ tone: 'warn', text: t('Укажите ID клуба.', 'Enter the club ID.') });
        return;
      }
      const res = await armClubServerCreate(id, displayName.trim());
      if (!res.ok || !res.data) {
        fail(res.code);
        return;
      }
      setNotice({
        tone: 'ok',
        text: t(
          `Клуб создан: ${res.data.clubId} (роль: ${roleLabels[res.data.role]}).`,
          `Club created: ${res.data.clubId} (role: ${roleLabels[res.data.role]}).`,
        ),
      });
      await loadMembers();
    });

  const onRefresh = () =>
    run(async () => {
      const ok = await loadMembers();
      if (ok) setNotice({ tone: 'info', text: t('Список участников обновлён.', 'Member list refreshed.') });
    });

  const onInviteCreate = () =>
    run(async () => {
      const id = (clubId.trim() || members[0]?.clubId || '').trim();
      if (!id) {
        setNotice({ tone: 'warn', text: t('Укажите ID клуба.', 'Enter the club ID.') });
        return;
      }
      const access = armClubAccessFor(members, id);
      // Проверяем права в ЭТОМ клубе (owner/coach); coach не может пригласить coach —
      // effectiveInviteRole уже ограничен inviteRoleChips для роли coach.
      if (!armClubCanManageInvites(access)) {
        fail('forbidden');
        return;
      }
      const ttl = Number(inviteTtl);
      if (!Number.isInteger(ttl) || ttl < 1 || ttl > 168) {
        fail('invalid_ttl');
        return;
      }
      const roleToCreate: ArmClubRole =
        effectiveInviteRole === 'coach' && access.role === 'coach' && !access.isOwner ? 'athlete' : effectiveInviteRole;
      const res = await armClubServerInviteCreate(id, roleToCreate, ttl);
      if (!res.ok || !res.data) {
        fail(res.code);
        return;
      }
      setInviteCode(res.data.code);
      setInviteExpiresAt(res.data.expiresAt);
      setNotice({ tone: 'ok', text: t('Приглашение создано.', 'Invite created.') });
      await loadInvites();
    });

  const revokeInvite = (rawCode: string) =>
    run(async () => {
      const code = rawCode.trim();
      if (!code) return;
      const res = await armClubServerInviteRevoke(code);
      if (!res.ok) {
        fail(res.code);
        return;
      }
      if (res.data === false) {
        setNotice({
          tone: 'warn',
          text: t(
            'Приглашение не отозвано (не найдено или уже использовано).',
            'Invite was not revoked (not found or already used).',
          ),
        });
        return;
      }
      if (inviteCode.trim() === code) {
        setInviteCode('');
        setInviteExpiresAt('');
      }
      setInvites((prev) => prev.filter((inv) => inv.code !== code));
      setNotice({ tone: 'ok', text: t('Приглашение отозвано.', 'Invite revoked.') });
    });

  const onInviteRevoke = () => revokeInvite(inviteCode);

  const onCopyInvite = async () => {
    if (!inviteCode) return;
    try {
      const out = await copyOrShareText(inviteCode, t('Код приглашения', 'Invite code'));
      setNotice({
        tone: 'info',
        text: `${t('Код приглашения', 'Invite code')}: ${shareOutcomeLabel(out, lang === 'ru' ? 'ru' : 'en')}.`,
      });
    } catch {
      setNotice({ tone: 'warn', text: armClubServerErrorText('network', lang) });
    }
  };

  const onAccept = () =>
    run(async () => {
      // Коды инвайтов генерируются в верхнем регистре; ввод в нижнем — нормализуем.
      const code = acceptCode.trim().toUpperCase();
      if (!code) {
        setNotice({ tone: 'warn', text: t('Укажите код приглашения.', 'Enter the invite code.') });
        return;
      }
      // Имя необязательно; пустое не отправляем (совместимость со старым сервером).
      const name = normalizeArmClubDisplayName(acceptName);
      const res = await armClubServerAcceptInvite(code, name);
      if (!res.ok || !res.data) {
        fail(res.code);
        return;
      }
      setAcceptCode('');
      setAcceptName('');
      setClubId(res.data.clubId);
      setNotice({
        tone: 'ok',
        text: t(
          `Вы вошли в клуб ${res.data.clubId} как ${roleLabels[res.data.role]}.`,
          `You joined club ${res.data.clubId} as ${roleLabels[res.data.role]}.`,
        ),
      });
      await loadMembers();
    });

  const onSetRole = (member: ArmClubServerMember, nextRole: ArmClubRole) =>
    run(async () => {
      if (member.role === 'owner') return;
      const res = await armClubServerMemberSetRole(member.memberId, nextRole);
      if (!res.ok) {
        fail(res.code);
        return;
      }
      if (res.data === false) {
        setNotice({ tone: 'warn', text: t('Роль не изменена.', 'Role was not changed.') });
        return;
      }
      setMembers((prev) => prev.map((m) => (m.memberId === member.memberId ? { ...m, role: nextRole } : m)));
      setNotice({ tone: 'ok', text: t('Роль участника обновлена.', 'Member role updated.') });
    });

  const onRemove = (member: ArmClubServerMember) =>
    run(async () => {
      if (member.role === 'owner') return;
      const res = await armClubServerMemberRemove(member.memberId);
      if (!res.ok) {
        fail(res.code);
        return;
      }
      if (res.data === false) {
        setNotice({ tone: 'warn', text: t('Участник не удалён.', 'Member was not removed.') });
        return;
      }
      setMembers((prev) => prev.filter((m) => m.memberId !== member.memberId));
      setNotice({ tone: 'ok', text: t('Участник удалён.', 'Member removed.') });
    });

  const onRenameSelf = () =>
    run(async () => {
      const name = normalizeArmClubDisplayName(renameValue);
      if (!name) {
        fail('invalid_display_name');
        return;
      }
      const res = await armClubServerSetDisplayName(name);
      if (!res.ok) {
        fail(res.code);
        return;
      }
      if (res.data === false) {
        setNotice({
          tone: 'warn',
          text: t('Имя не изменено: вы не состоите в клубе.', 'Name was not changed: you are not a club member.'),
        });
        return;
      }
      setMembers((prev) => prev.map((m) => (m.isSelf ? { ...m, displayName: name } : m)));
      setRenameMemberId(null);
      setRenameValue('');
      setNotice({ tone: 'ok', text: t('Имя сохранено.', 'Name saved.') });
    });

  const onLeave = () =>
    run(async () => {
      const res = await armClubServerLeave();
      if (!res.ok) {
        fail(res.code);
        return;
      }
      if (res.data === 0) {
        // Сервер намеренно не удаляет owner (arm_club_leave: role <> 'owner') — не врём про выход.
        setNotice({
          tone: 'warn',
          text: t(
            'Владелец клуба не может выйти (0 изменений): роль owner защищена. Удалить клуб/передать владение пока нельзя.',
            'The club owner cannot leave (0 changes): the owner role is protected. Deleting the club / transferring ownership is not available yet.',
          ),
        });
        await loadMembers();
        return;
      }
      setMembers([]);
      setInvites([]);
      setInviteCode('');
      setInviteExpiresAt('');
      setRenameMemberId(null);
      setRenameValue('');
      setNotice({ tone: 'info', text: t('Вы вышли из клуба.', 'You left the club.') });
    });

  const setRoleChips: ArmClubRole[] = ['coach', 'athlete', 'viewer'];

  return (
    <div className="av2-card" data-arm="v3-club-server" aria-busy={busy || undefined}>
      <h3 className="av2-card-title">{t('Серверный клуб (Supabase)', 'Server club (Supabase)')}</h3>
      <p className="av2-sub">
        {t(
          'Членство, роли и приглашения хранятся на сервере Supabase. Это отдельный список от локального состава ниже.',
          'Membership, roles and invites are stored on the Supabase server. This is a separate list from the local roster below.',
        )}
      </p>
      {!configured ? (
        <div data-arm="v3-club-server-unavailable">
          <ArmNotice tone="info">
            {t(
              'Облачный клуб недоступен: нет входа в облако/токена синхронизации. Локальный состав ниже работает офлайн.',
              'Cloud club is unavailable: no cloud sign-in or sync token. The local roster below works offline.',
            )}
          </ArmNotice>
        </div>
      ) : (
        <>
          {notice ? <ArmNotice tone={notice.tone}>{notice.text}</ArmNotice> : null}
          <div className="av2-grid3" style={{ marginTop: 8 }}>
            <label className="av2-field">
              <span className="av2-label">{t('ID клуба', 'Club ID')}</span>
              <input
                className="av2-input"
                value={clubId}
                onChange={(e) => setClubId(e.target.value)}
                placeholder="my-club"
                aria-label={t('ID клуба (латиница, цифры, -_)', 'Club ID (latin letters, digits, -_)')}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Название клуба', 'Club display name')}</span>
              <input
                className="av2-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t('Например: Зал «Плечо»', 'e.g. "Forearm Lab"')}
                aria-label={t('Название клуба на сервере', 'Server club display name')}
              />
            </label>
            <div className="av2-field">
              <span className="av2-label">{t('Клуб', 'Club')}</span>
              <div className="av2-row">
                <button
                  type="button"
                  className="av2-btn av2-btn-primary"
                  onClick={onCreate}
                  disabled={busy}
                  data-arm="v3-club-server-create"
                >
                  {t('Создать клуб', 'Create club')}
                </button>
                <button
                  type="button"
                  className="av2-btn"
                  onClick={onRefresh}
                  disabled={busy}
                  data-arm="v3-club-server-refresh"
                >
                  {t('Участники', 'Members')}
                </button>
              </div>
            </div>
          </div>

          <h4 className="av2-sub-title" style={{ marginTop: 10 }}>
            {t('Участники клуба', 'Club members')} · {members.length}
          </h4>
          {members.length === 0 ? (
            <p className="av2-sub">
              {t(
                'Нажмите «Участники», чтобы загрузить состав с сервера.',
                'Press "Members" to load the roster from the server.',
              )}
            </p>
          ) : (
            <div className="av2-stack" style={{ marginTop: 6 }}>
              {clubIds.map((cid) => {
                const clubMembers = members.filter((m) => m.clubId === cid);
                const clubAccess = accessFor(cid);
                return (
                  <div
                    key={cid}
                    className="av2-stack"
                    data-arm="v3-club-server-club"
                    data-club={cid}
                    data-caller-role={clubAccess.role ?? ''}
                  >
                    {clubIds.length > 1 ? (
                      <h5 className="av2-sub-title" style={{ margin: 0 }}>
                        {t('клуб', 'club')}: {cid}
                      </h5>
                    ) : null}
                    {clubMembers.map((m) => {
                      const isOwnerRow = m.role === 'owner';
                      const joinedText = formatArmClubDateTime(m.joinedAt, en);
                      // Своя строка: только переименование себя (без смены роли/удаления).
                      // Чужие строки: owner-действия только если вызывающий owner В ЭТОМ клубе
                      // (caller_role относится к клубу строки — owner в A не даёт прав в B).
                      // Смена роли — только owner; удаление — owner (coach/athlete/viewer) и
                      // coach (только athlete/viewer, как в arm_club_member_remove).
                      const canChangeRole = clubAccess.isOwner && !m.isSelf && !isOwnerRow;
                      const canRemoveRow =
                        !m.isSelf &&
                        !isOwnerRow &&
                        (clubAccess.isOwner ||
                          (clubAccess.role === 'coach' && (m.role === 'athlete' || m.role === 'viewer')));
                      return (
                        <div
                          key={`${m.clubId}:${m.memberId}`}
                          className="av2-session"
                          data-arm="v3-club-server-member"
                          data-club={m.clubId}
                          data-member-id={m.memberId}
                          data-role={m.role}
                          data-self={m.isSelf ? 'true' : 'false'}
                        >
                          <div className="av2-row av2-row-between">
                            <div>
                              <strong>{m.displayName || m.memberId}</strong>{' '}
                              <span className="av2-hint" data-arm="v3-club-server-member-role">
                                {roleLabels[m.role]}
                              </span>
                              <p className="av2-sub" style={{ margin: '2px 0 0' }}>
                                {t('клуб', 'club')}: {m.clubId}
                                {joinedText ? ` · ${t('с', 'since')} ${joinedText}` : ''}
                              </p>
                            </div>
                            {m.isSelf ? (
                              renameMemberId === m.memberId ? (
                                <div
                                  className="av2-row"
                                  role="group"
                                  aria-label={t('Переименование себя', 'Rename yourself')}
                                  data-arm="v3-club-server-rename-form"
                                >
                                  <input
                                    className="av2-input"
                                    style={{ minWidth: 120 }}
                                    value={renameValue}
                                    maxLength={ARM_CLUB_DISPLAY_NAME_MAX}
                                    onChange={(e) => setRenameValue(e.target.value)}
                                    aria-label={t('Новое имя участника', 'New member name')}
                                  />
                                  <button
                                    type="button"
                                    className="av2-btn av2-btn-primary"
                                    data-arm="v3-club-server-rename-save"
                                    disabled={busy}
                                    onClick={() => onRenameSelf()}
                                  >
                                    {t('Сохранить имя', 'Save name')}
                                  </button>
                                  <button
                                    type="button"
                                    className="av2-btn"
                                    data-arm="v3-club-server-rename-cancel"
                                    disabled={busy}
                                    onClick={() => {
                                      setRenameMemberId(null);
                                      setRenameValue('');
                                    }}
                                  >
                                    {t('Отмена', 'Cancel')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="av2-btn av2-btn-ghost"
                                  data-arm="v3-club-server-rename-open"
                                  disabled={busy}
                                  onClick={() => {
                                    setRenameMemberId(m.memberId);
                                    setRenameValue(m.displayName);
                                  }}
                                >
                                  {t('Изменить имя', 'Rename')}
                                </button>
                              )
                            ) : canChangeRole || canRemoveRow ? (
                              <div
                                className="av2-row"
                                role="group"
                                aria-label={t('Роль участника на сервере', 'Server member role')}
                              >
                                {canChangeRole
                                  ? setRoleChips.map((r) => (
                                      <button
                                        key={r}
                                        type="button"
                                        className="av2-chip av2-chip-sm"
                                        data-arm="v3-club-server-member-set-role"
                                        data-role={r}
                                        aria-pressed={m.role === r}
                                        disabled={busy}
                                        onClick={() => onSetRole(m, r)}
                                      >
                                        {roleLabels[r]}
                                      </button>
                                    ))
                                  : null}
                                {canRemoveRow ? (
                                  <button
                                    type="button"
                                    className="av2-btn av2-btn-danger"
                                    data-arm="v3-club-server-member-remove"
                                    disabled={busy}
                                    onClick={() => onRemove(m)}
                                  >
                                    {t('Удалить', 'Remove')}
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {canCreateInvite ? (
            <>
              <h4 className="av2-sub-title" style={{ marginTop: 10 }}>
                {t('Приглашение', 'Invite')}
                {targetClubId ? ` · ${targetClubId}` : ''}
              </h4>
              <div className="av2-row" role="group" aria-label={t('Роль по приглашению', 'Invite role')}>
                {inviteRoleChips.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="av2-chip"
                    data-arm="v3-club-server-invite-role"
                    data-role={r}
                    aria-pressed={effectiveInviteRole === r}
                    onClick={() => setInviteRole(r)}
                  >
                    {roleLabels[r]}
                  </button>
                ))}
              </div>
              <div className="av2-grid3" style={{ marginTop: 8 }}>
                <label className="av2-field">
                  <span className="av2-label">{t('Срок, часы', 'TTL, hours')}</span>
                  <input
                    className="av2-input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={168}
                    value={inviteTtl}
                    onChange={(e) => setInviteTtl(e.target.value)}
                    aria-label={t('Срок приглашения, часы (1–168)', 'Invite TTL, hours (1–168)')}
                  />
                </label>
                <div className="av2-field">
                  <span className="av2-label">{t('Создать приглашение', 'Create invite')}</span>
                  <button
                    type="button"
                    className="av2-btn av2-btn-primary"
                    onClick={onInviteCreate}
                    disabled={busy}
                    data-arm="v3-club-server-invite-create"
                  >
                    {t('Создать код', 'Create code')}
                  </button>
                </div>
              </div>
              {inviteCode ? (
                <div className="av2-row" style={{ marginTop: 8 }}>
                  <code data-arm="v3-club-server-invite-code">{inviteCode}</code>
                  {inviteExpiresAt ? (
                    <span className="av2-hint">
                      {t('действует до', 'valid until')} {formatArmClubDateTime(inviteExpiresAt, en)}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="av2-btn"
                    onClick={() => void onCopyInvite()}
                    data-arm="v3-club-server-invite-copy"
                  >
                    {t('Копировать', 'Copy')}
                  </button>
                </div>
              ) : null}
              <div className="av2-row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="av2-btn av2-btn-danger"
                  onClick={onInviteRevoke}
                  disabled={busy || !inviteCode}
                  data-arm="v3-club-server-invite-revoke"
                >
                  {t('Отозвать последнее приглашение', 'Revoke last invite')}
                </button>
              </div>
            </>
          ) : null}

          {canSeeInvites ? (
            <>
              <h4 className="av2-sub-title" style={{ marginTop: 10 }}>
                {t('Активные приглашения', 'Active invites')} · {visibleInvites.length}
              </h4>
              {visibleInvites.length === 0 ? (
                <p className="av2-sub" data-arm="v3-club-server-invites-empty">
                  {t('Активных приглашений нет.', 'No active invites.')}
                </p>
              ) : (
                <div className="av2-stack" style={{ marginTop: 6 }} data-arm="v3-club-server-invites">
                  {inviteClubIds.map((cid) => {
                    const clubInvites = visibleInvites.filter((inv) => inv.clubId === cid);
                    // Отзыв разрешён сервером (v2) owner/coach клуба приглашения.
                    const canRevoke = armClubCanManageInvites(accessFor(cid));
                    return (
                      <div key={cid} className="av2-stack" data-arm="v3-club-server-invites-club" data-club={cid}>
                        {clubInvites.map((inv) => (
                          <div
                            key={`${inv.clubId}:${inv.code}`}
                            className="av2-session"
                            data-arm="v3-club-server-invite-row"
                            data-club={inv.clubId}
                            data-code={inv.code}
                            data-role={inv.role}
                          >
                            <div className="av2-row av2-row-between">
                              <div>
                                <code data-arm="v3-club-server-invite-row-code">{inv.code}</code>{' '}
                                <span className="av2-hint" data-arm="v3-club-server-invite-row-role">
                                  {roleLabels[inv.role]}
                                </span>
                                <p className="av2-sub" style={{ margin: '2px 0 0' }}>
                                  {t('клуб', 'club')}: {inv.clubId}
                                  {inv.expiresAt
                                    ? ` · ${t('действует до', 'valid until')} ${formatArmClubDateTime(inv.expiresAt, en)}`
                                    : ''}
                                </p>
                              </div>
                              {canRevoke ? (
                                <button
                                  type="button"
                                  className="av2-btn av2-btn-danger"
                                  data-arm="v3-club-server-invite-row-revoke"
                                  data-code={inv.code}
                                  disabled={busy}
                                  onClick={() => revokeInvite(inv.code)}
                                >
                                  {t('Отозвать', 'Revoke')}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}

          <h4 className="av2-sub-title" style={{ marginTop: 10 }}>
            {t('Принять приглашение', 'Accept invite')}
          </h4>
          <div className="av2-row">
            <input
              className="av2-input"
              style={{ flex: '1 1 200px' }}
              value={acceptCode}
              onChange={(e) => setAcceptCode(e.target.value)}
              placeholder={t('Код приглашения', 'Invite code')}
              aria-label={t('Код приглашения', 'Invite code')}
            />
            <input
              className="av2-input"
              style={{ flex: '1 1 140px' }}
              value={acceptName}
              maxLength={ARM_CLUB_DISPLAY_NAME_MAX}
              onChange={(e) => setAcceptName(e.target.value)}
              placeholder={t('Имя (необязательно)', 'Name (optional)')}
              aria-label={t('Имя участника при вступлении (необязательно)', 'Your name on join (optional)')}
            />
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              onClick={onAccept}
              disabled={busy}
              data-arm="v3-club-server-accept"
            >
              {t('Войти в клуб', 'Join club')}
            </button>
          </div>
          <div className="av2-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="av2-btn av2-btn-danger"
              onClick={onLeave}
              disabled={busy}
              data-arm="v3-club-server-leave"
            >
              {t('Выйти из клуба', 'Leave club')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function ArmClubRosterCard(props: { onToast?: (msg: string) => void }) {
  const locale = useArmLang();
  const en = locale !== 'ru';
  const t = (ru: string, enText: string) => armLocalize(locale, ru, enText);
  // Роли через armLocalize(RU, EN): ES берёт перевод из ES-словаря (armDictLookup),
  // EN — значение ARM_CLUB_ROLE_EN. Без EN-фолбэка ES не показывал бы английские роли.
  const roleLabels = Object.fromEntries(
    ARM_CLUB_ROLE_ORDER.map((r) => [r, armLocalize(locale, ARM_CLUB_ROLE_RU[r], ARM_CLUB_ROLE_EN[r])]),
  ) as Record<ArmClubRole, string>;
  // shareOutcomeLabel принимает только 'ru'|'en': для ES — английский фолбэк.
  const shareLocale: 'ru' | 'en' = locale === 'ru' ? 'ru' : 'en';
  const [roster, setRoster] = useState<ArmClubRoster>(() => loadArmClubRoster());
  // Читаем атлетов при каждом рендере: карточка коуч-воркспейса смонтирована рядом,
  // и новый атлет должен сразу появляться в чипах без перемонтирования.
  const athletes: ArmCoachAthlete[] = loadArmCoachWorkspace().athletes;
  const [name, setName] = useState('');
  const [role, setRole] = useState<ArmClubRole>('athlete');
  const [athleteId, setAthleteId] = useState('');
  const [note, setNote] = useState('');
  // Тон уведомления — структурный (по источнику сообщения, а не regex по RU/EN),
  // поэтому ошибки на ES тоже получают warn.
  const [msg, setMsg] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const [importText, setImportText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editAthleteId, setEditAthleteId] = useState('');

  const counts = useMemo(() => armClubRoleCounts(roster), [roster]);
  const athleteName = (id?: string): string => {
    if (!id) return '';
    const hit = athletes.find((a) => a.id === id);
    return hit ? hit.name : '';
  };
  const errorText = (code?: ArmClubErrorCode): string => {
    switch (code) {
      case 'name_empty':
        return t('Укажите имя участника.', 'Enter the member name.');
      case 'members_cap':
        return t(
          `Достигнут лимит участников (${ARM_CLUB_MEMBERS_CAP}).`,
          `Member limit reached (${ARM_CLUB_MEMBERS_CAP}).`,
        );
      case 'invalid_role':
        return t('Некорректная роль участника.', 'Invalid member role.');
      case 'not_found':
        return t('Участник не найден.', 'Member not found.');
      default:
        return t('Не удалось выполнить действие.', 'Action failed.');
    }
  };

  const commit = (next: ArmClubRoster, message?: string) => {
    setRoster(next);
    const res = saveArmClubRoster(next);
    if (!res.ok) {
      setMsg({
        tone: 'warn',
        text: t(
          'Не удалось сохранить состав клуба (хранилище недоступно).',
          'Could not save the club roster (storage unavailable).',
        ),
      });
      return;
    }
    if (message) {
      setMsg({ tone: 'info', text: message });
      props.onToast?.(message);
    } else {
      // успешное действие без текста (например, переименование клуба) сбрасывает старую ошибку
      setMsg(null);
    }
  };

  const add = () => {
    const now = new Date().toISOString();
    const res = addArmClubMember(
      roster,
      { name, role, ...(athleteId ? { athleteId } : {}), ...(note.trim() ? { note: note.trim() } : {}) },
      now,
    );
    if (res.code || !res.member) {
      setMsg({ tone: 'warn', text: errorText(res.code) });
      return;
    }
    setName('');
    setNote('');
    setAthleteId('');
    setRole('athlete');
    commit(res.roster, t(`Участник добавлен: ${res.member.name}.`, `Member added: ${res.member.name}.`));
  };

  const changeRole = (id: string, nextRole: ArmClubRole) => {
    const res = updateArmClubMember(roster, id, { role: nextRole }, new Date().toISOString());
    if (res.code) {
      setMsg({ tone: 'warn', text: errorText(res.code) });
      return;
    }
    commit(res.roster, t('Роль участника обновлена.', 'Member role updated.'));
  };

  const startEdit = (m: ArmClubMember) => {
    setEditingId(m.id);
    setEditName(m.name);
    setEditNote(m.note || '');
    setEditAthleteId(m.athleteId || '');
  };

  const saveEdit = (id: string) => {
    const res = updateArmClubMember(
      roster,
      id,
      {
        name: editName,
        note: editNote.trim() ? editNote.trim() : null,
        athleteId: editAthleteId || null,
      },
      new Date().toISOString(),
    );
    if (res.code) {
      setMsg({ tone: 'warn', text: errorText(res.code) });
      return;
    }
    setEditingId(null);
    commit(res.roster, t('Данные участника обновлены.', 'Member details updated.'));
  };

  const remove = (id: string) => {
    if (editingId === id) setEditingId(null);
    commit(removeArmClubMember(roster, id), t('Участник удалён из состава.', 'Member removed from the roster.'));
  };

  const renameClub = (value: string) => {
    commit(setArmClubName(roster, value));
  };

  const exportJson = async () => {
    const out = await saveTextFileApk(
      `arm-club-roster-${localIsoDate()}.json`,
      exportArmClubRosterJson(roster),
      'application/json',
    );
    setMsg({
      tone: out === 'failed' ? 'warn' : 'info',
      text: `${t('Состав сохранён (JSON)', 'Roster saved (JSON)')}: ${shareOutcomeLabel(out, shareLocale)}.`,
    });
  };

  const exportCsv = async () => {
    const out = await saveCsvApk(`arm-club-roster-${localIsoDate()}`, buildArmClubRosterCsv(roster));
    setMsg({
      tone: out === 'failed' ? 'warn' : 'info',
      text: `${t('Состав сохранён (CSV)', 'Roster saved (CSV)')}: ${shareOutcomeLabel(out, shareLocale)}.`,
    });
  };

  const shareText = async () => {
    const lines = [
      roster.clubName ? `${roster.clubName} — ${t('состав', 'roster')}` : t('Состав клуба', 'Club roster'),
      ...roster.members.map(
        (m) =>
          `• ${m.name} — ${roleLabels[m.role]}${m.athleteId && athleteName(m.athleteId) ? ` (${athleteName(m.athleteId)})` : ''}${m.note ? `: ${m.note}` : ''}`,
      ),
      t('Роли — локальные метки состава (не контроль доступа).', 'Roles are local roster labels (not access control).'),
    ];
    const out = await copyOrShareText(lines.join('\n'), t('Состав клуба', 'Club roster'));
    setMsg({
      tone: out === 'failed' ? 'warn' : 'info',
      text: `${t('Текст состава', 'Roster text')}: ${shareOutcomeLabel(out, shareLocale)}.`,
    });
  };

  const importRoster = () => {
    const parsed = importArmClubRosterJson(importText);
    if (!parsed.ok || !parsed.roster) {
      setMsg({
        tone: 'warn',
        text:
          parsed.code === 'empty'
            ? t('Вставьте JSON состава клуба.', 'Paste the club roster JSON.')
            : t('Некорректный JSON состава клуба.', 'Invalid club roster JSON.'),
      });
      return;
    }
    const merged = mergeArmClubRosters(roster, parsed.roster);
    setImportText('');
    commit(
      merged,
      t(
        `Состав импортирован (слияние с текущим, участников: ${merged.members.length}).`,
        `Roster imported (merged with the current one, members: ${merged.members.length}).`,
      ),
    );
  };

  const athleteChip = (
    id: string,
    label: string,
    active: boolean,
    onPick: () => void,
    key: string,
    dataAttrs: Record<string, string> = {},
  ) => (
    <button
      key={key}
      type="button"
      className="av2-chip"
      aria-pressed={active}
      onClick={onPick}
      {...dataAttrs}
      data-id={id || undefined}
    >
      {label}
    </button>
  );

  return (
    <div data-arm="v3-club-roster">
      <ArmClubServerSection t={t} en={en} lang={locale} roleLabels={roleLabels} />
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Клуб и состав (локально)', 'Club and roster (local)')}</h3>
        <p className="av2-sub">
          {t(
            'Локальный список состава с ролями для учёта и обмена файлами: привязка к атлетам коуч-воркспейса, экспорт и импорт JSON/CSV.',
            'A local roster with roles for record-keeping and file exchange: links to coach-workspace athletes, JSON/CSV export and import.',
          )}
        </p>
        <div data-arm="v3-club-roster-disclaimer">
          <ArmNotice tone="warn">
            {armLocalize(locale, ARM_CLUB_ROSTER_DISCLAIMER_RU, ARM_CLUB_ROSTER_DISCLAIMER_EN)}
          </ArmNotice>
        </div>
        {msg ? <ArmNotice tone={msg.tone}>{msg.text}</ArmNotice> : null}

        <label className="av2-field" style={{ marginTop: 4 }}>
          <span className="av2-label">{t('Название клуба/команды', 'Club/team name')}</span>
          <input
            className="av2-input"
            value={roster.clubName}
            onChange={(e) => renameClub(e.target.value)}
            placeholder={t('Например: Зал «Плечо»', 'e.g. "Forearm Lab"')}
            aria-label={t('Название клуба', 'Club name')}
          />
        </label>

        <div className="av2-grid3" style={{ marginTop: 8 }}>
          <label className="av2-field">
            <span className="av2-label">{t('Имя участника', 'Member name')}</span>
            <input
              className="av2-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Иван', 'Alex')}
              aria-label={t('Имя участника', 'Member name')}
            />
          </label>
          <div className="av2-field">
            <span className="av2-label">{t('Роль (локальная метка)', 'Role (local label)')}</span>
            <div className="av2-row" role="group" aria-label={t('Роль нового участника', 'New member role')}>
              {ARM_CLUB_ROLE_ORDER.map((r) =>
                athleteChip(r, roleLabels[r], role === r, () => setRole(r), `add-role-${r}`, {
                  'data-arm': 'v3-club-add-role',
                  'data-role': r,
                }),
              )}
            </div>
          </div>
          <label className="av2-field">
            <span className="av2-label">{t('Заметка', 'Note')}</span>
            <input
              className="av2-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('Зона, инвентарь, контакт…', 'Area, equipment, contact…')}
              aria-label={t('Заметка участника', 'Member note')}
            />
          </label>
        </div>
        {athletes.length > 0 ? (
          <div className="av2-field" style={{ marginTop: 8 }}>
            <span className="av2-label">{t('Привязка к атлету (необязательно)', 'Link to athlete (optional)')}</span>
            <div className="av2-row" role="group" aria-label={t('Выбор атлета', 'Choose athlete')}>
              {athleteChip('', t('Без привязки', 'No link'), athleteId === '', () => setAthleteId(''), 'athlete-none', {
                'data-arm': 'v3-club-add-athlete',
              })}
              {athletes.slice(0, 12).map((a) =>
                athleteChip(a.id, a.name, athleteId === a.id, () => setAthleteId(a.id), `athlete-${a.id}`, {
                  'data-arm': 'v3-club-add-athlete',
                }),
              )}
            </div>
          </div>
        ) : null}
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn av2-btn-primary" onClick={add} data-arm="v3-club-add">
            {t('Добавить участника', 'Add member')}
          </button>
        </div>
      </div>

      <div className="av2-card">
        <div className="av2-row av2-row-between">
          <h3 className="av2-card-title" style={{ margin: 0 }}>
            {t('Состав', 'Roster')}
          </h3>
          <span className="av2-hint" data-arm="v3-club-counts">
            {ARM_CLUB_ROLE_ORDER.map((r) => `${roleLabels[r]}: ${counts[r]}`).join(' · ')}
          </span>
        </div>
        {roster.members.length === 0 ? (
          <p className="av2-sub">
            {t('Участников пока нет — добавьте первого.', 'No members yet — add the first one.')}
          </p>
        ) : (
          <div className="av2-stack" style={{ marginTop: 8 }}>
            {roster.members.map((m) => {
              const linked = athleteName(m.athleteId);
              return (
                <div key={m.id} className="av2-session" data-arm="v3-club-member" data-member-id={m.id}>
                  <div className="av2-row av2-row-between">
                    <div>
                      <strong>{m.name}</strong>{' '}
                      <span className="av2-hint" data-arm="v3-club-member-role">
                        {roleLabels[m.role]}
                      </span>
                      {linked ? (
                        <span className="av2-sub" data-arm="v3-club-member-athlete">
                          {' '}
                          · {t('атлет', 'athlete')}: {linked}
                        </span>
                      ) : null}
                      {m.note ? <p className="av2-sub">{m.note}</p> : null}
                    </div>
                    <div className="av2-actions">
                      <button
                        type="button"
                        className="av2-btn av2-btn-ghost"
                        data-arm="v3-club-member-edit"
                        onClick={() => (editingId === m.id ? setEditingId(null) : startEdit(m))}
                      >
                        {editingId === m.id ? t('Отмена', 'Cancel') : t('Редактировать', 'Edit')}
                      </button>
                      <button
                        type="button"
                        className="av2-btn av2-btn-danger"
                        data-arm="v3-club-member-remove"
                        onClick={() => remove(m.id)}
                      >
                        {t('Удалить', 'Remove')}
                      </button>
                    </div>
                  </div>
                  <div className="av2-row" role="group" aria-label={t('Роль участника', 'Member role')}>
                    {ARM_CLUB_ROLE_ORDER.map((r) => (
                      <button
                        key={r}
                        type="button"
                        className="av2-chip"
                        aria-pressed={m.role === r}
                        data-arm="v3-club-role"
                        data-role={r}
                        onClick={() => changeRole(m.id, r)}
                      >
                        {roleLabels[r]}
                      </button>
                    ))}
                  </div>
                  {editingId === m.id ? (
                    <div style={{ marginTop: 8 }} data-arm="v3-club-member-editor">
                      <div className="av2-grid3">
                        <label className="av2-field">
                          <span className="av2-label">{t('Имя участника', 'Member name')}</span>
                          <input
                            className="av2-input"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label={t('Имя участника (редактирование)', 'Member name (editing)')}
                          />
                        </label>
                        <label className="av2-field">
                          <span className="av2-label">{t('Заметка', 'Note')}</span>
                          <input
                            className="av2-input"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            aria-label={t('Заметка участника (редактирование)', 'Member note (editing)')}
                          />
                        </label>
                        <div className="av2-field">
                          <span className="av2-label">{t('Привязка к атлету', 'Linked athlete')}</span>
                          <div
                            className="av2-row"
                            role="group"
                            aria-label={t('Выбор атлета (редактирование)', 'Choose athlete (editing)')}
                          >
                            {athleteChip(
                              '',
                              t('Без привязки', 'No link'),
                              editAthleteId === '',
                              () => setEditAthleteId(''),
                              'edit-athlete-none',
                            )}
                            {athletes
                              .slice(0, 12)
                              .map((a) =>
                                athleteChip(
                                  a.id,
                                  a.name,
                                  editAthleteId === a.id,
                                  () => setEditAthleteId(a.id),
                                  `edit-athlete-${a.id}`,
                                ),
                              )}
                          </div>
                        </div>
                      </div>
                      <div className="av2-row" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="av2-btn av2-btn-primary"
                          data-arm="v3-club-member-save"
                          onClick={() => saveEdit(m.id)}
                        >
                          {t('Сохранить участника', 'Save member')}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        <div className="av2-row" style={{ marginTop: 10 }}>
          <button type="button" className="av2-btn" onClick={() => void exportJson()} data-arm="v3-club-export-json">
            {t('Экспорт JSON', 'Export JSON')}
          </button>
          <button type="button" className="av2-btn" onClick={() => void exportCsv()} data-arm="v3-club-export-csv">
            {t('Экспорт CSV', 'Export CSV')}
          </button>
          <button type="button" className="av2-btn" onClick={() => void shareText()} data-arm="v3-club-share-text">
            {t('Поделиться списком', 'Share list')}
          </button>
        </div>
        <details style={{ marginTop: 10 }}>
          <summary className="av2-cap">
            {t('Импорт состава из JSON (слияние)', 'Import roster from JSON (merge)')}
          </summary>
          <textarea
            className="av2-textarea"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            aria-label={t('JSON состава клуба', 'Club roster JSON')}
          />
          <button
            type="button"
            className="av2-btn"
            onClick={importRoster}
            data-arm="v3-club-import"
            disabled={!importText.trim()}
          >
            {t('Импортировать (слияние)', 'Import (merge)')}
          </button>
        </details>
      </div>
    </div>
  );
}

export default ArmClubRosterCard;
