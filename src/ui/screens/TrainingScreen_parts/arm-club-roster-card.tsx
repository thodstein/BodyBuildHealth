/**
 * arm-club-roster-card.tsx — P2-2 (локальный контур): состав клуба/команды и роли.
 *
 * Роль здесь — ЛОКАЛЬНАЯ метка состава (для учёта и экспорта), а не контроль доступа:
 * серверные таблицы/RLS/RPC не развёрнуты (внешний блокер, см. docs/ARM-SERVER-ROLES-RLS-PLAN).
 * Участники могут ссылаться на атлетов локального коуч-воркспейса (`athleteId`), не дублируя профиль.
 * Экспорт JSON/CSV/текст, импорт JSON со слиянием (локальные записи не перетираются).
 */
import { useMemo, useState } from 'react';
import { useLocale } from '../../../data/interactions-labels';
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
import { ArmNotice } from './arm-ui-states';

export function ArmClubRosterCard(props: { onToast?: (msg: string) => void }) {
  const locale = useLocale();
  const en = locale === 'en';
  const t = (ru: string, enText: string) => (en ? enText : ru);
  const roleLabels = en ? ARM_CLUB_ROLE_EN : ARM_CLUB_ROLE_RU;
  const [roster, setRoster] = useState<ArmClubRoster>(() => loadArmClubRoster());
  // Читаем атлетов при каждом рендере: карточка коуч-воркспейса смонтирована рядом,
  // и новый атлет должен сразу появляться в чипах без перемонтирования.
  const athletes: ArmCoachAthlete[] = loadArmCoachWorkspace().athletes;
  const [name, setName] = useState('');
  const [role, setRole] = useState<ArmClubRole>('athlete');
  const [athleteId, setAthleteId] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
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
      setMsg(
        t(
          'Не удалось сохранить состав клуба (хранилище недоступно).',
          'Could not save the club roster (storage unavailable).',
        ),
      );
      return;
    }
    if (message) {
      setMsg(message);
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
      setMsg(errorText(res.code));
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
      setMsg(errorText(res.code));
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
      setMsg(errorText(res.code));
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
    setMsg(`${t('Состав сохранён (JSON)', 'Roster saved (JSON)')}: ${shareOutcomeLabel(out, locale)}.`);
  };

  const exportCsv = async () => {
    const out = await saveCsvApk(`arm-club-roster-${localIsoDate()}`, buildArmClubRosterCsv(roster));
    setMsg(`${t('Состав сохранён (CSV)', 'Roster saved (CSV)')}: ${shareOutcomeLabel(out, locale)}.`);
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
    setMsg(`${t('Текст состава', 'Roster text')}: ${shareOutcomeLabel(out, locale)}.`);
  };

  const importRoster = () => {
    const parsed = importArmClubRosterJson(importText);
    if (!parsed.ok || !parsed.roster) {
      setMsg(
        parsed.code === 'empty'
          ? t('Вставьте JSON состава клуба.', 'Paste the club roster JSON.')
          : t('Некорректный JSON состава клуба.', 'Invalid club roster JSON.'),
      );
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
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Клуб и состав (локально)', 'Club and roster (local)')}</h3>
        <p className="av2-sub">
          {t(
            'Локальный список состава с ролями для учёта и обмена файлами: привязка к атлетам коуч-воркспейса, экспорт и импорт JSON/CSV.',
            'A local roster with roles for record-keeping and file exchange: links to coach-workspace athletes, JSON/CSV export and import.',
          )}
        </p>
        <div data-arm="v3-club-roster-disclaimer">
          <ArmNotice tone="warn">{en ? ARM_CLUB_ROSTER_DISCLAIMER_EN : ARM_CLUB_ROSTER_DISCLAIMER_RU}</ArmNotice>
        </div>
        {msg ? (
          <ArmNotice
            tone={
              /не удалось|ошибк|укажите|некоррект|достигнут|лимит|could not|invalid|enter the|limit reached/i.test(msg)
                ? 'warn'
                : 'info'
            }
          >
            {msg}
          </ArmNotice>
        ) : null}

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
