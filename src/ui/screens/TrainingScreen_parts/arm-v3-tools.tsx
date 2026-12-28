import { useMemo, useRef, useState } from 'react';
import type { ArmPlan } from '../../../engines/arm/arm-types';
import { localIsoDate } from '../../../core/local-date';
import { saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { buildArmCoachReportMd } from '../../../engines/arm/arm-export.engine';
import {
  addArmCoachAthlete,
  armCoachAthletePlans,
  attachArmPlanToCoach,
  buildArmCoachWorkspaceSummary,
  exportArmCoachWorkspaceJson,
  importArmCoachWorkspaceJson,
  loadArmCoachWorkspace,
  mergeArmCoachWorkspaces,
  removeArmCoachAthlete,
  removeArmCoachPlan,
  saveArmCoachWorkspace,
  setActiveArmCoachAthlete,
  updateArmCoachAthlete,
  type ArmCoachWorkspace,
} from '../../../engines/arm/arm-coach-workspace.engine';
import { armConsentGranted, ARM_HEALTH_STORAGE_KEYS } from '../../../engines/arm/arm-consent';
import {
  armProtocolPreviewLines,
  importArmProtocolToPlatformDetailed,
  parseArmProtocolOcrText,
  parseArmProtocolText,
  type ArmProtocolImportPreview,
} from '../../../engines/arm/arm-protocol-import.engine';
import {
  createArmBackup,
  parseArmBackup,
  restoreArmBackup,
  listArmBackupKeys,
  type ArmBackupSummary,
} from '../../../engines/arm/arm-backup.engine';
import { migrateArmStorage } from '../../../engines/arm/arm-storage-migrations';
import {
  ARM_BACKUP_MERGE_KIND_LABELS_EN,
  ARM_BACKUP_MERGE_KIND_LABELS_RU,
  mergeArmBackupEntities,
  summarizeArmBackupEntityMerge,
  type ArmBackupEntityMergeResult,
} from '../../../engines/arm/arm-backup-merge.engine';
import { ArmNotice } from './arm-ui-states';
import { armL, armPick, useArmLang } from '../../../data/arm-i18n';

type OutcomeLabel = ReturnType<typeof shareOutcomeLabel>;

/** ARM-R24: локальный коуч-воркспейс (несколько атлетов, привязка планов, отчёт тренера). */
export function ArmCoachWorkspaceCard(props: {
  plan?: ArmPlan | null;
  onToast?: (msg: string) => void;
  onOpenPlan?: (plan: ArmPlan) => void;
}) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [ws, setWs] = useState<ArmCoachWorkspace>(() => loadArmCoachWorkspace());
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | ''>('');
  const [note, setNote] = useState('');
  const [planTitle, setPlanTitle] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAge, setEditAge] = useState('');
  const [editSex, setEditSex] = useState<'male' | 'female' | ''>('');
  const [editNote, setEditNote] = useState('');
  const [editLevel, setEditLevel] = useState('');
  const summary = useMemo(() => buildArmCoachWorkspaceSummary(ws), [ws]);

  const commit = (next: ArmCoachWorkspace, message?: string) => {
    setWs(next);
    const res = saveArmCoachWorkspace(next);
    if (!res.ok)
      setMsg(
        locale === 'ru'
          ? res.error || 'Не удалось сохранить коуч-воркспейс.'
          : armPick(locale, 'Не удалось сохранить коуч-воркспейс.', 'Could not save the coach workspace.'),
      );
    else if (message) setMsg(message);
  };

  const add = () => {
    const res = addArmCoachAthlete(
      ws,
      {
        name,
        note: note || undefined,
        ...(sex ? { sex } : {}),
        ...(age.trim() && Number.isFinite(Number(age)) ? { ageYears: Number(age) } : {}),
      },
      new Date().toISOString(),
    );
    if (res.error) {
      setMsg(
        locale === 'ru'
          ? res.error
          : armPick(
              locale,
              'Не удалось добавить атлета: проверьте имя и попробуйте ещё раз.',
              'Could not add the athlete: check the name and try again.',
            ),
      );
      return;
    }
    setName('');
    setAge('');
    setNote('');
    setSex('');
    commit(res.workspace, t(`Атлет добавлен: ${res.athlete?.name}.`, `Athlete added: ${res.athlete?.name}.`));
  };

  const attach = () => {
    if (!props.plan) {
      setMsg(t('Нет собранного плана для привязки.', 'No built plan to attach.'));
      return;
    }
    const athleteId = ws.activeAthleteId || ws.athletes[0]?.id;
    if (!athleteId) {
      setMsg(t('Сначала добавьте атлета.', 'Add an athlete first.'));
      return;
    }
    const res = attachArmPlanToCoach(
      ws,
      { athleteId, plan: props.plan, title: planTitle || undefined },
      new Date().toISOString(),
    );
    if (res.error) {
      setMsg(
        locale === 'ru'
          ? res.error
          : armPick(
              locale,
              'Не удалось привязать план: проверьте данные и попробуйте ещё раз.',
              'Could not attach the plan: check the data and try again.',
            ),
      );
      return;
    }
    setPlanTitle('');
    commit(
      res.workspace,
      t(
        `План привязан к атлету (${res.entry?.weeks} нед, ${res.entry?.totalSets} сетов).`,
        `Plan attached to the athlete (${res.entry?.weeks} wk, ${res.entry?.totalSets} sets).`,
      ),
    );
  };

  const startEdit = (athlete: ArmCoachWorkspace['athletes'][number]) => {
    setEditingId(athlete.id);
    setEditName(athlete.name);
    setEditNote(athlete.note || '');
    setEditAge(athlete.ageYears != null ? String(athlete.ageYears) : '');
    setEditSex(athlete.sex || '');
    setEditLevel(athlete.level || '');
  };

  const saveEdit = (athleteId: string) => {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setMsg(t('Имя атлета не может быть пустым.', 'Athlete name cannot be empty.'));
      return;
    }
    const patch: Record<string, unknown> = {
      name: trimmedName,
      note: editNote.trim(),
      level: editLevel.trim(),
      ageYears: editAge.trim() ? Number(editAge) : null,
    };
    // Пустой выбор пола — явная очистка поля (null), а не «оставить как было».
    (patch as any).sex = editSex || null;
    const next = updateArmCoachAthlete(ws, athleteId, patch as any, new Date().toISOString());
    setEditingId(null);
    commit(next, t('Данные атлета обновлены.', 'Athlete data updated.'));
  };

  const exportReport = async () => {
    if (!props.plan) {
      setMsg(t('Нет плана для отчёта.', 'No plan for the report.'));
      return;
    }
    const athlete = ws.athletes.find((a) => a.id === ws.activeAthleteId) || ws.athletes[0];
    const md = buildArmCoachReportMd(props.plan, { todayIso: localIsoDate(), athleteName: athlete?.name });
    const out = await saveTextFileApk(`arm-coach-report-${localIsoDate()}.md`, md, 'text/markdown;charset=utf-8');
    const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
    setMsg(`${t('Отчёт тренера', 'Coach report')}: ${outcome}.`);
  };

  const saveWorkspace = async () => {
    const out = await saveTextFileApk(
      `arm-coach-workspace-${localIsoDate()}.json`,
      exportArmCoachWorkspaceJson(ws),
      'application/json',
    );
    const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
    setMsg(`${t('Коуч-воркспейс сохранён', 'Coach workspace saved')}: ${outcome}.`);
  };

  return (
    <div data-arm="v3-coach-workspace">
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Коуч-воркспейс (локально)', 'Coach workspace (local)')}</h3>
        <p className="av2-sub">
          {t(
            'Несколько атлетов, привязанные планы и отчёт тренера. Данные хранятся только на устройстве; облако/права — отдельный внешний контур.',
            'Multiple athletes, attached plans and a coach report. Data is stored on this device only; cloud/access rights are a separate external contour.',
          )}
        </p>
        {msg ? <ArmNotice tone="info">{msg}</ArmNotice> : null}
        <div className="av2-grid3">
          <label className="av2-field">
            <span className="av2-label">{t('Имя атлета', 'Athlete name')}</span>
            <input
              className="av2-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Иван', 'Ivan')}
              aria-label={t('Имя атлета', 'Athlete name')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Возраст (необязательно)', 'Age (optional)')}</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={age}
              onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Пол (необязательно)', 'Sex (optional)')}</span>
            <div className="av2-row">
              <button
                type="button"
                className="av2-chip"
                aria-pressed={sex === 'male'}
                onClick={() => setSex(sex === 'male' ? '' : 'male')}
              >
                {t('М', 'M')}
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={sex === 'female'}
                onClick={() => setSex(sex === 'female' ? '' : 'female')}
              >
                {t('Ж', 'F')}
              </button>
            </div>
          </label>
        </div>
        <label className="av2-field" style={{ marginTop: 8 }}>
          <span className="av2-label">{t('Заметка тренера', 'Coach note')}</span>
          <input
            className="av2-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('Стиль, слабые места, травмы…', 'Style, weaknesses, injuries…')}
          />
        </label>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn av2-btn-primary" onClick={add}>
            {t('Добавить атлета', 'Add athlete')}
          </button>
          <button type="button" className="av2-btn" onClick={saveWorkspace}>
            {t('Сохранить воркспейс JSON', 'Save workspace JSON')}
          </button>
        </div>
      </div>

      <div className="av2-card">
        <h3 className="av2-card-title">{t('Атлеты и планы', 'Athletes and plans')}</h3>
        {ws.athletes.length === 0 ? (
          <p className="av2-sub">{t('Атлетов пока нет — добавьте первого.', 'No athletes yet — add the first one.')}</p>
        ) : (
          <div className="av2-stack">
            {summary.athletes.map((row) => {
              const active = ws.activeAthleteId === row.athlete.id;
              const athletePlans = armCoachAthletePlans(ws, row.athlete.id);
              return (
                <div key={row.athlete.id} className="av2-session" data-arm="v3-coach-athlete">
                  <div className="av2-row av2-row-between">
                    <div>
                      <strong>{row.athlete.name}</strong> <span className="av2-sub">{armL(row.summaryLines[0])}</span>
                      {row.athlete.note ? (
                        <p className="av2-sub">
                          {t('Заметка:', 'Note:')} {row.athlete.note}
                        </p>
                      ) : null}
                    </div>
                    <div className="av2-actions">
                      <button
                        type="button"
                        className="av2-chip"
                        aria-pressed={active}
                        onClick={() => commit(setActiveArmCoachAthlete(ws, row.athlete.id))}
                      >
                        {active ? t('Активный', 'Active') : t('Сделать активным', 'Make active')}
                      </button>
                      <button
                        type="button"
                        className="av2-btn av2-btn-ghost"
                        onClick={() => (editingId === row.athlete.id ? setEditingId(null) : startEdit(row.athlete))}
                      >
                        {editingId === row.athlete.id ? t('Отмена', 'Cancel') : t('Редактировать', 'Edit')}
                      </button>
                      <button
                        type="button"
                        className="av2-btn av2-btn-danger"
                        onClick={() => {
                          if (editingId === row.athlete.id) setEditingId(null);
                          commit(
                            removeArmCoachAthlete(ws, row.athlete.id),
                            t('Атлет и его планы удалены.', 'Athlete and their plans deleted.'),
                          );
                        }}
                      >
                        {t('Удалить', 'Delete')}
                      </button>
                    </div>
                  </div>
                  {editingId === row.athlete.id ? (
                    <div style={{ marginTop: 8 }} data-arm="v3-coach-athlete-edit">
                      <div className="av2-grid3">
                        <label className="av2-field">
                          <span className="av2-label">{t('Имя атлета', 'Athlete name')}</span>
                          <input
                            className="av2-input"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label={t('Имя атлета (редактирование)', 'Athlete name (editing)')}
                          />
                        </label>
                        <label className="av2-field">
                          <span className="av2-label">{t('Возраст (необязательно)', 'Age (optional)')}</span>
                          <input
                            className="av2-input"
                            inputMode="numeric"
                            value={editAge}
                            onChange={(e) => setEditAge(e.target.value.replace(/[^\d]/g, ''))}
                            aria-label={t('Возраст (редактирование)', 'Age (editing)')}
                          />
                        </label>
                        <label className="av2-field">
                          <span className="av2-label">{t('Пол (необязательно)', 'Sex (optional)')}</span>
                          <div className="av2-row">
                            <button
                              type="button"
                              className="av2-chip"
                              aria-pressed={editSex === 'male'}
                              aria-label={t('Пол: мужской', 'Sex: male')}
                              onClick={() => setEditSex((prev) => (prev === 'male' ? '' : 'male'))}
                            >
                              {t('М', 'M')}
                            </button>
                            <button
                              type="button"
                              className="av2-chip"
                              aria-pressed={editSex === 'female'}
                              aria-label={t('Пол: женский', 'Sex: female')}
                              onClick={() => setEditSex((prev) => (prev === 'female' ? '' : 'female'))}
                            >
                              {t('Ж', 'F')}
                            </button>
                          </div>
                        </label>
                      </div>
                      <label className="av2-field" style={{ marginTop: 8 }}>
                        <span className="av2-label">{t('Заметка тренера', 'Coach note')}</span>
                        <input
                          className="av2-input"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder={t('Стиль, слабые места, травмы…', 'Style, weaknesses, injuries…')}
                          aria-label={t('Заметка тренера (редактирование)', 'Coach note (editing)')}
                        />
                      </label>
                      <label className="av2-field" style={{ marginTop: 8 }}>
                        <span className="av2-label">{t('Уровень (необязательно)', 'Level (optional)')}</span>
                        <input
                          className="av2-input"
                          value={editLevel}
                          onChange={(e) => setEditLevel(e.target.value)}
                          placeholder="novice / intermediate / pro"
                          aria-label={t('Уровень (редактирование)', 'Level (editing)')}
                        />
                      </label>
                      <div className="av2-row" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="av2-btn av2-btn-primary"
                          onClick={() => saveEdit(row.athlete.id)}
                        >
                          {t('Сохранить атлета', 'Save athlete')}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {athletePlans.length > 0 ? (
                    <div className="av2-stack" style={{ marginTop: 8 }}>
                      {athletePlans.map((entry) => (
                        <div
                          key={entry.id}
                          className="av2-row av2-row-between"
                          data-arm="v3-coach-plan"
                          data-plan-id={entry.id}
                        >
                          <div>
                            <strong>{entry.title}</strong>{' '}
                            <span className="av2-sub">
                              {t(
                                `${entry.weeks} нед · ${entry.totalSets} сетов`,
                                `${entry.weeks} wk · ${entry.totalSets} sets`,
                              )}{' '}
                              · {entry.savedAt}
                            </span>
                          </div>
                          <div className="av2-actions">
                            {props.onOpenPlan ? (
                              <button
                                type="button"
                                className="av2-btn"
                                onClick={() => props.onOpenPlan?.(JSON.parse(JSON.stringify(entry.plan)) as ArmPlan)}
                              >
                                {t('Открыть', 'Open')}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="av2-btn av2-btn-danger"
                              onClick={() =>
                                commit(removeArmCoachPlan(ws, entry.id), t('План удалён.', 'Plan deleted.'))
                              }
                            >
                              {t('Удалить', 'Delete')}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="av2-sub" style={{ marginTop: 6 }}>
                      {t('Планов пока нет.', 'No plans yet.')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <label className="av2-field" style={{ marginTop: 8 }}>
          <span className="av2-label">
            {t('Название плана для привязки (необязательно)', 'Plan name for attaching (optional)')}
          </span>
          <input
            className="av2-input"
            value={planTitle}
            onChange={(e) => setPlanTitle(e.target.value)}
            placeholder={t('План к старту', 'Plan for the start')}
          />
        </label>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={attach}
            disabled={!props.plan || ws.athletes.length === 0}
          >
            {t('Привязать текущий план', 'Attach current plan')}
          </button>
          <button type="button" className="av2-btn" onClick={exportReport} disabled={!props.plan}>
            {t('Отчёт тренера (MD)', 'Coach report (MD)')}
          </button>
        </div>
        <details style={{ marginTop: 10 }}>
          <summary className="av2-cap">
            {t('Импорт коуч-воркспейса из JSON', 'Import coach workspace from JSON')}
          </summary>
          <textarea
            className="av2-textarea"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            aria-label={t('JSON коуч-воркспейса', 'Coach workspace JSON')}
          />
          <button
            type="button"
            className="av2-btn"
            onClick={() => {
              const res = importArmCoachWorkspaceJson(importText);
              if (!res.ok)
                setMsg(
                  locale === 'ru'
                    ? res.error || 'Не удалось импортировать.'
                    : armPick(
                        locale,
                        'Не удалось импортировать коуч-воркспейс: некорректный JSON.',
                        'Import failed: the coach workspace JSON is invalid.',
                      ),
                );
              else {
                setImportText('');
                commit(
                  mergeArmCoachWorkspaces(ws, res.workspace),
                  t(
                    'Коуч-воркспейс импортирован (слияние с текущим, существующие данные сохранены).',
                    'Coach workspace imported (merged with the current one, existing data kept).',
                  ),
                );
              }
            }}
          >
            {t('Импортировать', 'Import')}
          </button>
        </details>
      </div>
    </div>
  );
}

/** ARM-R26: импорт протокола соревнований (текст/JSON + OCR изображения/PDF через существующий пайплайн). */
export function ArmProtocolImportCard(props: { onToast?: (msg: string) => void }) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [text, setText] = useState('');
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [implement, setImplement] = useState('');
  const [dateIso, setDateIso] = useState('');
  const [preview, setPreview] = useState<ArmProtocolImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const parse = () => {
    const p = parseArmProtocolText(text, { sex, implement: implement || undefined, dateIso: dateIso || undefined });
    setPreview(p);
    setSaved(false);
    setMsg(
      p.result.errors.length
        ? locale === 'ru'
          ? `Ошибки: ${p.result.errors.slice(0, 3).join('; ')}`
          : armPick(
              locale,
              `Ошибки: ${p.result.errors.length} — исправьте исходный текст.`,
              `Parse errors: ${p.result.errors.length} — fix the source text.`,
            )
        : null,
    );
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setMsg(null);
    setSaved(false);
    const name = file.name.toLowerCase();
    const isText = file.type.includes('text') || /\.(txt|csv|json)$/i.test(name);
    try {
      if (isText) {
        const raw = await file.text();
        setText(raw);
        const p = parseArmProtocolText(raw, { sex, implement: implement || undefined, dateIso: dateIso || undefined });
        setPreview(p);
        setMsg(
          p.result.errors.length
            ? locale === 'ru'
              ? `Ошибки: ${p.result.errors.slice(0, 3).join('; ')}`
              : armPick(
                  locale,
                  `Ошибки: ${p.result.errors.length} — исправьте исходный текст (текстовый файл прочитан).`,
                  `Parse errors: ${p.result.errors.length} — fix the source text (text file read).`,
                )
            : t('Текстовый файл прочитан.', 'Text file read.'),
        );
        return;
      }
      setBusy(true);
      setOcrProgress(0);
      const { processUploadedFile } = await import('../../../core/ocr-engine');
      const res: any = await processUploadedFile(file, {
        purpose: 'labs',
        onProgress: (f: number) => setOcrProgress(Math.max(0, Math.min(1, f))),
      });
      const raw = String(res?.text || res?.rawText || '');
      if (!raw.trim()) {
        setMsg(
          t(
            'OCR/PDF не вернул текст — проверьте файл или вставьте протокол вручную.',
            'OCR/PDF returned no text — check the file or paste the protocol manually.',
          ),
        );
        setPreview(null);
        return;
      }
      setText(raw);
      const p = parseArmProtocolOcrText(raw, { sex, implement: implement || undefined, dateIso: dateIso || undefined });
      setPreview(p);
      setMsg(
        `${t('Файл распознан', 'File recognized')} (${Math.round(Number(res?.confidence || 0) * 100)}%). ${t(
          'Проверьте цифры перед сохранением.',
          'Verify the numbers before saving.',
        )}`,
      );
    } catch (e: any) {
      setMsg(`${t('Не удалось обработать файл', 'Could not process the file')}: ${String(e?.message || e)}`);
    } finally {
      setBusy(false);
      setOcrProgress(null);
    }
  };

  const saveToPlatform = () => {
    if (!preview || saved) return;
    if (preview.result.errors.length || preview.result.entries.length === 0) {
      setMsg(t('Исправьте ошибки разбора: сохранять нечего.', 'Fix the parsing errors: nothing to save.'));
      return;
    }
    if (!armConsentGranted()) {
      setMsg(
        t(
          'Нужно согласие ARM на health-данные, чтобы писать в журнал платформы.',
          'ARM consent for health data is required to write to the platform log.',
        ),
      );
      return;
    }
    try {
      const res = importArmProtocolToPlatformDetailed(preview, sex);
      const total = preview.result.entries.length;
      if (res.savedCount === 0) {
        setMsg(
          t(
            'Журнал платформы не обновлён (хранилище недоступно или запись отклонена).',
            'Platform log was not updated (storage unavailable or write rejected).',
          ),
        );
        return;
      }
      if (!res.ok) {
        // Частичная запись: не выдаём за полный успех и блокируем повтор, чтобы не плодить дубли.
        setSaved(true);
        setMsg(
          t(
            `Сохранено частично: ${res.savedCount}/${total} попыток (сбой Storage). Проверьте журнал платформы; повторная запись отключена.`,
            `Partially saved: ${res.savedCount}/${total} attempts (Storage failure). Check the platform log; repeat save is disabled.`,
          ),
        );
        return;
      }
      setSaved(true);
      setMsg(
        res.added >= total
          ? t(
              `Сохранено в журнал платформы: добавлено записей ${res.added}.`,
              `Saved to the platform log: ${res.added} entries added.`,
            )
          : t(
              `Сохранено в журнал платформы: попыток ${total} (лимит 52 — старые записи вытеснены).`,
              `Saved to the platform log: ${total} attempts (52-entry cap — oldest entries evicted).`,
            ),
      );
      props.onToast?.(t('Протокол сохранён в журнал платформы.', 'Protocol saved to the platform log.'));
    } catch (e: any) {
      setMsg(`${t('Не удалось сохранить', 'Could not save')}: ${String(e?.message || e)}`);
    }
  };

  // В EN/ES не показываем RU-строки движка (`armProtocolPreviewLines`): только структурная сводка цифр.
  const previewLines = (() => {
    if (!preview) return [] as string[];
    if (locale === 'ru') return armProtocolPreviewLines(preview);
    const r = preview.result;
    const sourceEn =
      preview.source === 'json'
        ? 'JSON'
        : preview.source === 'csv'
          ? 'CSV'
          : preview.source === 'ocr'
            ? 'OCR/PDF'
            : armPick(locale, 'текст', 'text');
    const implementEn = r.implement
      ? (
          { rolling_thunder: 'Rolling Thunder', axle: "Apollon's Axle", apollon_axle: "Apollon's Axle" } as Record<
            string,
            string
          >
        )[r.implement] || r.implement.replace(/_/g, ' ')
      : '—';
    const out = [
      armPick(
        locale,
        `Источник: ${sourceEn}; снаряд: ${implementEn}; дата: ${r.dateIso || '—'}.`,
        `Source: ${sourceEn}; implement: ${implementEn}; date: ${r.dateIso || '—'}.`,
      ),
    ];
    if (r.entries.length) {
      out.push(
        armPick(
          locale,
          `Попытки: ${r.entries.length}; лучшая: ${r.bestKg} кг; всего: ${r.totalKg} кг${
            r.wrPct ? `; ${r.wrPct}% WR` : ''
          }.`,
          `Attempts: ${r.entries.length}; best: ${r.bestKg} kg; total: ${r.totalKg} kg${
            r.wrPct ? `; ${r.wrPct}% WR` : ''
          }.`,
        ),
      );
    }
    const issues = (r.warnings?.length || 0) + (r.errors?.length || 0);
    if (issues > 0)
      out.push(
        armPick(
          locale,
          `Предупреждения/ошибки: ${issues} (технические детали показаны в русской локали).`,
          `Warnings/errors: ${issues} (technical details are shown in the Russian locale).`,
        ),
      );
    return out;
  })();
  return (
    <div data-arm="v3-protocol-import">
      <div className="av2-card">
        <h3 className="av2-card-title">
          {t('Импорт протокола соревнований (OCR/PDF/текст)', 'Competition protocol import (OCR/PDF/text)')}
        </h3>
        <p className="av2-sub">
          {t(
            'Вставьте текст/CSV/JSON протокола или загрузите фото/PDF. Распознавание использует существующий OCR/PDF пайплайн; результат — черновик, проверьте попытки перед сохранением. Новые данные не выдумываются.',
            'Paste the protocol text/CSV/JSON or upload a photo/PDF. Recognition uses the existing OCR/PDF pipeline; the result is a draft, verify attempts before saving. No new data is invented.',
          )}
        </p>
        {msg ? (
          <ArmNotice tone={/ошибк|не удалось|error|failed|could not|no se pudo|inválid/i.test(msg) ? 'warn' : 'info'}>
            {msg}
          </ArmNotice>
        ) : null}
        <div className="av2-row" style={{ marginBottom: 8 }}>
          <button type="button" className="av2-chip" aria-pressed={sex === 'male'} onClick={() => setSex('male')}>
            {t('Мужской зачёт', "Men's division")}
          </button>
          <button type="button" className="av2-chip" aria-pressed={sex === 'female'} onClick={() => setSex('female')}>
            {t('Женский зачёт', "Women's division")}
          </button>
          <input
            className="av2-input"
            style={{ flex: '1 1 130px' }}
            value={implement}
            onChange={(e) => setImplement(e.target.value)}
            placeholder={t('Снаряд (необяз.): rt/axle/pinch…', 'Implement (optional): rt/axle/pinch…')}
            aria-label={t('Снаряд', 'Implement')}
          />
          <input
            className="av2-input"
            style={{ flex: '0 1 130px' }}
            value={dateIso}
            onChange={(e) => setDateIso(e.target.value.trim())}
            placeholder={t('Дата YYYY-MM-DD', 'Date YYYY-MM-DD')}
            aria-label={t('Дата протокола', 'Protocol date')}
          />
        </div>
        <textarea
          className="av2-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t(
            '1; 60; взял\n2; 65; не взял\nили JSON {"implement":"rt","attempts":[…]}',
            '1; 60; lifted\n2; 65; missed\nor JSON {"implement":"rt","attempts":[…]}',
          )}
          aria-label={t('Текст протокола', 'Protocol text')}
        />
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn av2-btn-primary" onClick={parse} disabled={!text.trim()}>
            {t('Разобрать текст', 'Parse text')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.pdf,.txt,.csv,.json,application/pdf"
            onChange={(e) => {
              void handleFile(e.target.files?.[0] || null);
              e.currentTarget.value = '';
            }}
            style={{ display: 'none' }}
            aria-label={t('Файл протокола', 'Protocol file')}
          />
          <button type="button" className="av2-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? t('Распознаём…', 'Recognizing…') : t('Файл: фото/PDF/текст', 'File: photo/PDF/text')}
          </button>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setText('')}>
            {t('Очистить', 'Clear')}
          </button>
        </div>
        {ocrProgress != null ? (
          <div className="av2-bar-track" style={{ marginTop: 8 }} aria-label={t('Прогресс OCR', 'OCR progress')}>
            <div className="av2-bar-fill" style={{ width: `${Math.round(ocrProgress * 100)}%` }} />
          </div>
        ) : null}
        {preview ? (
          <div className="av2-notice" style={{ marginTop: 10 }}>
            <strong>{t('Предпросмотр:', 'Preview:')}</strong>
            <ul>
              {previewLines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            <button type="button" className="av2-btn av2-btn-primary" onClick={saveToPlatform} disabled={saved}>
              {saved
                ? t('Сохранено в журнал платформы', 'Saved to the platform log')
                : t('Сохранить в журнал платформы', 'Save to the platform log')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** ARM-R27 (локальная часть): бэкап/восстановление ARM-данных. */
export function ArmBackupRestoreCard() {
  const locale = useArmLang();
  const t = (ru: string, enText: string) => armPick(locale, ru, enText);
  const kindLabels = armPick(locale, ARM_BACKUP_MERGE_KIND_LABELS_RU, ARM_BACKUP_MERGE_KIND_LABELS_EN);
  const resolutionLabels: Record<string, string> = {
    local: t('побеждает локальная запись', 'local record wins'),
    remote: t('побеждает запись из бэкапа', 'backup record wins'),
    removed: t('удалено надгробием', 'removed by tombstone'),
    both_kept: t('сохранены обе', 'both kept'),
  };
  const [backupText, setBackupText] = useState('');
  const [summary, setSummary] = useState<ArmBackupSummary | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [replaceConfirm, setReplaceConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudInfo, setCloudInfo] = useState<string | null>(null);
  const [entityConsent, setEntityConsent] = useState(false);
  const [entityMerge, setEntityMerge] = useState<ArmBackupEntityMergeResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cloudSync = async () => {
    setCloudBusy(true);
    try {
      const kv = await import('../../../core/cloud-kv');
      if (!kv.isKvCloudConfigured()) {
        setCloudInfo(
          t(
            'Облако не настроено в этой сборке (VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY) — используйте локальный бэкап.',
            'Cloud is not configured in this build (VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY) — use the local backup.',
          ),
        );
        return;
      }
      if (!kv.isKvSyncEnabled()) {
        setCloudInfo(
          t(
            'Облачная синхронизация включается после входа (Telegram/аккаунт) в профиле. Ключи ARM лежат в he_* и уедут автоматически после входа.',
            'Cloud sync is enabled after signing in (Telegram/account) in the profile. ARM keys live in he_* and are uploaded automatically after sign-in.',
          ),
        );
        return;
      }
      const healthSet = new Set<string>(ARM_HEALTH_STORAGE_KEYS as readonly string[]);
      const consent = armConsentGranted();
      // listArmBackupKeys уже включает he_pl_runtime только для track='arm' (и не отдаёт
      // health-ключи без согласия); маркер согласия не синхронизируем.
      const allArmKeys = listArmBackupKeys().filter(
        (k) => (k.startsWith('he_arm_') || k === 'he_pl_runtime') && k !== 'he_arm_consent_v1',
      );
      const keys = consent ? allArmKeys : allArmKeys.filter((k) => k === 'he_pl_runtime' || !healthSet.has(k));
      // listArmBackupKeys не отдаёт health-ключи без согласия, поэтому фактически
      // пропущенные health-ключи считаем по localStorage (для честной подсказки пользователю).
      let skippedHealth = 0;
      if (!consent) {
        try {
          if (typeof localStorage !== 'undefined') {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && healthSet.has(k)) skippedHealth++;
            }
          }
        } catch {
          skippedHealth = 0;
        }
      }
      kv.touchKvKeys(keys);
      const changed = await kv.syncKvNow();
      const st = kv.getKvSyncState();
      const statusLabel: Record<string, string> = {
        idle: t('ожидание', 'idle'),
        syncing: t('синхронизация', 'syncing'),
        synced: t('синхронизировано', 'synced'),
        error: t('ошибка', 'error'),
        offline: t('офлайн', 'offline'),
        disabled: t('выключено', 'disabled'),
        ready: t('готово', 'ready'),
        pending: t('в очереди', 'pending'),
      };
      if (changed > 0) {
        try {
          window.dispatchEvent(new Event('he-arm-plan-saved'));
          window.dispatchEvent(new Event('he-arm-storage-restored'));
        } catch {
          /* событие не критично */
        }
      }
      const lastSync = st.lastSyncAt
        ? new Date(st.lastSyncAt).toLocaleString(locale === 'ru' ? 'ru-RU' : locale === 'es' ? 'es-ES' : 'en-US')
        : '';
      const healthNote =
        skippedHealth > 0
          ? armPick(
              locale,
              ` (health-ключи не отправлены без согласия ARM: ${skippedHealth})`,
              ` (health keys not sent without ARM consent: ${skippedHealth})`,
            )
          : '';
      const status = statusLabel[String(st.status)] || armPick(locale, 'состояние обновлено', 'state updated');
      const lastSyncNote = lastSync
        ? armPick(locale, `, последняя синхронизация ${lastSync}`, `, last sync ${lastSync}`)
        : '';
      setCloudInfo(
        armPick(
          locale,
          `Синхронизация ARM: ключей отмечено ${keys.length}${healthNote}; получено изменений ${changed}; статус: ${status}${lastSyncNote}.`,
          `ARM sync: keys marked ${keys.length}${healthNote}; changes received ${changed}; status: ${status}${lastSyncNote}.`,
        ),
      );
    } catch (e: any) {
      setCloudInfo(`${t('Ошибка синхронизации', 'Sync error')}: ${String(e?.message || e)}`);
    } finally {
      setCloudBusy(false);
    }
  };

  const make = async () => {
    const { backup, warnings } = createArmBackup(typeof localStorage !== 'undefined' ? localStorage : null, {
      exportedAt: new Date().toISOString(),
    });
    const json = JSON.stringify(backup, null, 2);
    setBackupText(json);
    setEntityMerge(null);
    setSummary({
      ok: true,
      format: backup.format,
      version: backup.version,
      exportedAt: backup.exportedAt,
      entriesCount: backup.meta?.count || 0,
      bytes: backup.meta?.bytes || 0,
      keys: backup.meta?.keys || [],
      errors: [],
      warnings,
    });
    const out = await saveTextFileApk(`arm-backup-${localIsoDate()}.json`, json, 'application/json');
    const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
    setMsg(
      t(
        `Бэкап создан (ключей: ${backup.meta?.count || 0}); сохранение: ${outcome}.`,
        `Backup created (keys: ${backup.meta?.count || 0}); saved: ${outcome}.`,
      ),
    );
  };

  const parseOnly = () => {
    const parsed = parseArmBackup(backupText);
    setSummary(parsed.summary);
    setMsg(
      parsed.ok
        ? t(
            `Бэкап корректен: ключей ${parsed.summary.entriesCount}.`,
            `Backup is valid: keys ${parsed.summary.entriesCount}.`,
          )
        : locale === 'ru'
          ? `Ошибки: ${parsed.summary.errors.join('; ')}`
          : armPick(
              locale,
              `Ошибки: ${parsed.summary.errors.length} (детали показаны в русской локали).`,
              `Invalid backup: ${parsed.summary.errors.length} error(s); technical details are shown in the Russian locale.`,
            ),
    );
  };

  const restore = () => {
    if (mode === 'replace' && !replaceConfirm) {
      // Двухшаговое подтверждение деструктивной замены ARM-ключей.
      setReplaceConfirm(true);
      setMsg(
        t(
          'Подтвердите замену ARM-данных: нажмите кнопку ещё раз (текущие ARM-ключи будут удалены).',
          'Confirm replacing ARM data: press the button again (current ARM keys will be deleted).',
        ),
      );
      return;
    }
    const res = restoreArmBackup(backupText, { mode });
    setReplaceConfirm(false);
    setEntityMerge(null);
    setSummary(res);
    const modeText = mode === 'merge' ? 'merge' : 'replace';
    const warnText =
      res.warnings.length === 0
        ? ''
        : locale === 'ru'
          ? `; ${res.warnings[0]}`
          : armPick(locale, `; предупреждений: ${res.warnings.length}`, `; warning: ${res.warnings.length}`);
    setMsg(
      res.ok
        ? locale === 'ru'
          ? `Восстановлено ключей: ${res.entriesCount} (${mode}${warnText}).`
          : armPick(
              locale,
              `Восстановлено ключей: ${res.entriesCount} (${mode}${warnText}).`,
              `Restored keys: ${res.entriesCount} (${modeText}${warnText}).`,
            )
        : locale === 'ru'
          ? `Ошибки: ${res.errors.join('; ')}`
          : armPick(
              locale,
              `Ошибки: ${res.errors.length} (детали показаны в русской локали).`,
              `Restore failed: ${res.errors.length} error(s); technical details are shown in the Russian locale.`,
            ),
    );
    if (res.ok) {
      try {
        migrateArmStorage();
      } catch {
        /* миграция не критична для сообщения */
      }
      // Сообщаем смонтированным ARM-экранам, что Storage изменился: планировщик
      // перечитывает активный план, вьюер — варианты, без перезагрузки страницы.
      try {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('he-arm-plan-saved'));
          window.dispatchEvent(new Event('he-arm-storage-restored'));
        }
      } catch {
        /* события не критичны для результата restore */
      }
    }
  };

  // health-виды пишутся/сливаются только при локальном согласии ARM на устройстве:
  // без него загрузчики (`loadArmCheckins`/`loadArmAnnotations`/…) всё равно вернут [].
  const entityHealthConsent = () => entityConsent && armConsentGranted();

  const entityMergeSummary = (res: ArmBackupEntityMergeResult): string =>
    locale === 'en'
      ? summarizeArmBackupEntityMerge(res, 'en')
      : locale === 'ru'
        ? summarizeArmBackupEntityMerge(res, 'ru')
        : armPick(locale, summarizeArmBackupEntityMerge(res, 'ru'), summarizeArmBackupEntityMerge(res, 'en'));

  const previewEntityMerge = () => {
    const res = mergeArmBackupEntities(backupText, { healthConsent: entityHealthConsent(), apply: false });
    setEntityMerge(res);
    setMsg(entityMergeSummary(res));
  };

  const applyEntityMerge = () => {
    const res = mergeArmBackupEntities(backupText, { healthConsent: entityHealthConsent(), apply: true });
    setEntityMerge(res);
    setMsg(entityMergeSummary(res));
    if (res.ok && res.applied) {
      try {
        migrateArmStorage();
      } catch {
        /* миграция не критична для сообщения */
      }
      try {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('he-arm-plan-saved'));
          window.dispatchEvent(new Event('he-arm-storage-restored'));
        }
      } catch {
        /* события не критичны для результата слияния */
      }
    }
  };

  return (
    <div data-arm="v3-backup">
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Бэкап и восстановление ARM-данных', 'ARM data backup and restore')}</h3>
        <p className="av2-sub">
          {t(
            'Локальный офлайн-бэкап только ключей ARM (`he_arm_*`, а также `he_pl_runtime` для track=arm). Данные других треков не затрагиваются. Облачный синк требует внешнего аккаунта/бэкенда и недоступен без авторизации — используйте локальный бэкап.',
            'Local offline backup of ARM keys only (`he_arm_*`, plus `he_pl_runtime` for track=arm). Other tracks are not touched. Cloud sync needs an external account/backend and is unavailable without sign-in — use the local backup.',
          )}
        </p>
        {msg ? (
          <ArmNotice tone={/ошибк|error|failed|не выполнено|válid|no se pudo|falló/i.test(msg) ? 'warn' : 'info'}>
            {msg}
          </ArmNotice>
        ) : null}
        <div className="av2-row">
          <button type="button" className="av2-btn av2-btn-primary" onClick={make}>
            {t('Создать бэкап', 'Create backup')}
          </button>
          <button type="button" className="av2-btn" onClick={parseOnly} disabled={!backupText.trim()}>
            {t('Проверить JSON', 'Validate JSON')}
          </button>
          <button type="button" className="av2-btn" onClick={restore} disabled={!backupText.trim()}>
            {mode === 'replace' && replaceConfirm
              ? t('Подтвердить замену ARM', 'Confirm ARM replacement')
              : mode === 'merge'
                ? t('Восстановить (объединить)', 'Restore (merge)')
                : t('Восстановить (заменить ARM)', 'Restore (replace ARM)')}
          </button>
          <button
            type="button"
            className="av2-chip"
            aria-pressed={mode === 'merge'}
            onClick={() => {
              setMode('merge');
              setReplaceConfirm(false);
            }}
          >
            {t('Объединить', 'Merge')}
          </button>
          <button
            type="button"
            className="av2-chip"
            aria-pressed={mode === 'replace'}
            onClick={() => {
              setMode('replace');
              setReplaceConfirm(false);
            }}
          >
            {t('Заменить', 'Replace')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            aria-label={t('Файл бэкапа', 'Backup file')}
            onChange={async (e) => {
              const input = e.currentTarget as HTMLInputElement;
              const f = input.files?.[0];
              if (!f) return;
              // Сбрасываем значение до await: после await синтетическое событие React
              // очищает currentTarget, и повторный выбор того же файла не сработал бы.
              input.value = '';
              try {
                setBackupText(await f.text());
                setEntityMerge(null);
                setMsg(
                  t(
                    'Файл бэкапа загружен — проверьте и восстановите или слейте по сущностям.',
                    'Backup file loaded — validate and restore, or merge entity by entity.',
                  ),
                );
              } catch (err: any) {
                setMsg(`${t('Не удалось прочитать файл', 'Could not read the file')}: ${String(err?.message || err)}`);
              }
            }}
          />
          <button type="button" className="av2-btn" onClick={() => fileRef.current?.click()}>
            {t('Открыть файл бэкапа', 'Open backup file')}
          </button>
        </div>
        <textarea
          className="av2-textarea"
          style={{ marginTop: 8, minHeight: 140 }}
          value={backupText}
          onChange={(e) => {
            setBackupText(e.target.value);
            setEntityMerge(null);
          }}
          placeholder={t('JSON бэкапа (или создайте кнопкой выше)', 'Backup JSON (or create it with the button above)')}
          aria-label={t('JSON бэкапа ARM', 'ARM backup JSON')}
        />
        <p className="av2-sub">
          {t('Ключей ARM сейчас', 'ARM keys now')}: {listArmBackupKeys().length}.
        </p>
        {summary ? (
          <div className="av2-notice">
            <strong>{t('Сводка', 'Summary')}:</strong> {summary.ok ? t('успешно', 'ok') : t('ошибка', 'error')};{' '}
            {t('записей', 'entries')}: {summary.entriesCount}; {t('байт', 'bytes')}: {summary.bytes}
            {summary.warnings.length
              ? locale === 'ru'
                ? `; предупреждения: ${summary.warnings.slice(0, 3).join(' ')}`
                : armPick(
                    locale,
                    `; предупреждений: ${summary.warnings.length}`,
                    `; ${t('предупреждений', 'warnings')}: ${summary.warnings.length}`,
                  )
              : ''}
            {summary.errors.length
              ? locale === 'ru'
                ? `; ошибки: ${summary.errors.slice(0, 3).join(' ')}`
                : armPick(
                    locale,
                    `; ошибки: ${summary.errors.length} (детали показаны в русской локали)`,
                    `; errors: ${summary.errors.length} (technical details are shown in the Russian locale)`,
                  )
              : ''}
            {summary.keys.length ? (
              <details style={{ marginTop: 6 }}>
                <summary className="av2-cap">
                  {t(
                    `Технические ключи в бэкапе (${summary.keys.length})`,
                    `Technical keys in the backup (${summary.keys.length})`,
                  )}
                </summary>
                <span className="av2-hint">
                  {summary.keys.slice(0, 12).join(', ')}
                  {summary.keys.length > 12 ? '…' : ''}
                </span>
              </details>
            ) : null}
          </div>
        ) : null}
        <details>
          <summary className="av2-cap">{t('Что попадает в бэкап', 'What goes into the backup')}</summary>
          <p className="av2-sub">
            {t(
              'ARM-планы, варианты, замеры, чек-ины, аннотации, настройки/флаги, платформенный журнал и runtime ARM-недели. Медицинские данные других модулей не включаются.',
              'ARM plans, variants, measurements, check-ins, annotations, settings/flags, platform log and the ARM week runtime. Medical data of other modules is not included.',
            )}
          </p>
        </details>
      </div>

      <div className="av2-card" data-arm="v3-backup-entity-merge">
        <h3 className="av2-card-title">
          {t('Слияние с другим устройством по сущностям (LWW)', 'Entity-level merge with another device (LWW)')}
        </h3>
        <p className="av2-sub">
          {t(
            'Файл бэкапа раскладывается на сущности (план, варианты, заметки, чек-ины, решения по боли, профиль силы) и сливается с текущим устройством по времени записи; при равном времени — детерминированный tie-break. Сначала предпросмотр: Storage не меняется до кнопки «Применить».',
            'The backup file is split into entities (plan, variants, notes, check-ins, pain decisions, force profile) and merged with this device by modification time; ties are broken deterministically. Preview first: storage is not changed until you press "Apply".',
          )}
        </p>
        <div className="av2-row">
          <button
            type="button"
            className="av2-chip"
            aria-pressed={entityConsent}
            data-arm="v3-backup-merge-consent"
            onClick={() => {
              setEntityConsent((v) => !v);
              setEntityMerge(null);
            }}
          >
            {t(
              'Согласие на health-данные (заметки, чек-ины, боль, профиль силы)',
              'Consent for health data (notes, check-ins, pain, force profile)',
            )}
          </button>
          {entityConsent && !armConsentGranted() ? (
            <span className="av2-hint" data-arm="v3-backup-merge-consent-hint">
              {t(
                'Согласие ARM на устройстве не выдано — health-виды не будут слиты. Включите согласие ARM в профиле/чек-ине.',
                'ARM consent is not granted on this device — health kinds will not be merged. Enable ARM consent in the profile/check-in.',
              )}
            </span>
          ) : null}
        </div>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="av2-btn"
            data-arm="v3-backup-merge-preview"
            onClick={previewEntityMerge}
            disabled={!backupText.trim()}
          >
            {t('Предпросмотр слияния по сущностям', 'Preview entity merge')}
          </button>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            data-arm="v3-backup-merge-apply"
            onClick={applyEntityMerge}
            disabled={!backupText.trim()}
          >
            {t('Применить слияние по сущностям', 'Apply entity merge')}
          </button>
        </div>
        {entityMerge ? (
          <div className="av2-notice" data-arm="v3-backup-merge-result" role="status" style={{ marginTop: 8 }}>
            <strong>
              {entityMerge.ok
                ? entityMerge.applied
                  ? t('Слияние применено', 'Merge applied')
                  : t('Предпросмотр (Storage не изменён)', 'Preview (storage unchanged)')
                : t('Слияние не выполнено', 'Merge failed')}
            </strong>
            <ul className="av2-list">
              {entityMerge.kinds.map((k) => (
                <li key={k.kind} className="av2-hint">
                  {kindLabels[k.kind]}: {t('локально', 'local')} {k.localCount} · {t('в бэкапе', 'in backup')}{' '}
                  {k.remoteCount} · {t('итого', 'merged')} {k.mergedCount}
                  {k.conflicts > 0 ? ` · ${t('конфликтов', 'conflicts')} ${k.conflicts}` : ''}
                  {k.changed
                    ? entityMerge.applied
                      ? ` · ${t('обновлено', 'updated')}`
                      : ` · ${t('будет обновлено', 'will be updated')}`
                    : ''}
                </li>
              ))}
            </ul>
            {entityMerge.conflicts.length > 0 ? (
              <details>
                <summary className="av2-cap">
                  {t(`Конфликты (${entityMerge.conflicts.length})`, `Conflicts (${entityMerge.conflicts.length})`)}
                </summary>
                <ul className="av2-list">
                  {entityMerge.conflicts.slice(0, 8).map((c) => (
                    <li key={`${c.kind}:${c.id}`} className="av2-hint">
                      {kindLabels[c.kind as keyof typeof kindLabels] || t('неизвестный вид', 'unknown kind')} · {c.id}:{' '}
                      {resolutionLabels[c.resolution] || t('разрешено детерминированно', 'resolved deterministically')}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {entityMerge.warnings.length > 0 ? (
              locale === 'ru' ? (
                <details>
                  <summary className="av2-cap">Предупреждения ({entityMerge.warnings.length})</summary>
                  <ul className="av2-list">
                    {entityMerge.warnings.slice(0, 8).map((w, i) => (
                      <li key={i} className="av2-hint">
                        {w}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="av2-hint" style={{ marginBottom: 0 }}>
                  {armPick(
                    locale,
                    `Предупреждения: ${entityMerge.warnings.length}. Технические детали показаны в русской локали.`,
                    `Warnings: ${entityMerge.warnings.length}. Technical details are shown in the Russian locale.`,
                  )}
                </p>
              )
            ) : null}
            {entityMerge.errors.length > 0 ? (
              locale === 'ru' ? (
                <ul className="av2-list">
                  {entityMerge.errors.map((e, i) => (
                    <li key={i} className="av2-hint">
                      {e}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="av2-hint" style={{ marginBottom: 0 }}>
                  {armPick(
                    locale,
                    `Ошибки: ${entityMerge.errors.length}. Технические детали показаны в русской локали.`,
                    `Errors: ${entityMerge.errors.length}. Technical details are shown in the Russian locale.`,
                  )}
                </p>
              )
            ) : null}
            {entityMerge.healthSkipped ? (
              <p className="av2-hint" style={{ marginBottom: 0 }}>
                {t(
                  'Health-виды не сливаются без согласия выше — включите переключатель согласия и повторите.',
                  'Health kinds are not merged without the consent toggle above — enable it and repeat.',
                )}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="av2-card" data-arm="v3-cloud-sync">
        <h3 className="av2-card-title">{t('Облачная синхронизация ARM (cloud-kv)', 'ARM cloud sync (cloud-kv)')}</h3>
        <p className="av2-sub">
          {t(
            'Ключи ARM (`he_arm_*`) уже входят в общий cloud-kv и синхронизируются после входа в аккаунт (Telegram/профиль). Конфликты — по ключу (last-write-wins), без слияния планов и без медиа. Эта кнопка — явная выгрузка/загрузка ARM-ключей сейчас.',
            'ARM keys (`he_arm_*`) are part of the shared cloud-kv and sync after signing in (Telegram/profile). Conflicts are resolved per key (last-write-wins), without merging plans and without media. This button explicitly uploads/downloads ARM keys now.',
          )}
        </p>
        {cloudInfo ? (
          <ArmNotice
            tone={
              /ошибк|не настроено|error|not configured|no se pudo|no configurad|falló/i.test(cloudInfo)
                ? 'warn'
                : 'info'
            }
          >
            {cloudInfo}
          </ArmNotice>
        ) : null}
        <div className="av2-row">
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={() => void cloudSync()}
            disabled={cloudBusy}
          >
            {cloudBusy ? t('Синхронизация…', 'Syncing…') : t('Синхронизировать ARM сейчас', 'Sync ARM now')}
          </button>
        </div>
      </div>
    </div>
  );
}

export type { OutcomeLabel };
