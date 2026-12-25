import React, { useMemo, useRef, useState } from 'react';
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
import { ArmNotice } from './arm-ui-states';

type OutcomeLabel = ReturnType<typeof shareOutcomeLabel>;

/** ARM-R24: локальный коуч-воркспейс (несколько атлетов, привязка планов, отчёт тренера). */
export function ArmCoachWorkspaceCard(props: {
  plan?: ArmPlan | null;
  onToast?: (msg: string) => void;
  onOpenPlan?: (plan: ArmPlan) => void;
}) {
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
    if (!res.ok) setMsg(res.error || 'Не удалось сохранить коуч-воркспейс.');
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
      setMsg(res.error);
      return;
    }
    setName('');
    setAge('');
    setNote('');
    setSex('');
    commit(res.workspace, `Атлет добавлен: ${res.athlete?.name}.`);
  };

  const attach = () => {
    if (!props.plan) {
      setMsg('Нет собранного плана для привязки.');
      return;
    }
    const athleteId = ws.activeAthleteId || ws.athletes[0]?.id;
    if (!athleteId) {
      setMsg('Сначала добавьте атлета.');
      return;
    }
    const res = attachArmPlanToCoach(
      ws,
      { athleteId, plan: props.plan, title: planTitle || undefined },
      new Date().toISOString(),
    );
    if (res.error) {
      setMsg(res.error);
      return;
    }
    setPlanTitle('');
    commit(res.workspace, `План привязан к атлету (${res.entry?.weeks} нед, ${res.entry?.totalSets} сетов).`);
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
      setMsg('Имя атлета не может быть пустым.');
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
    commit(next, 'Данные атлета обновлены.');
  };

  const exportReport = async () => {
    if (!props.plan) {
      setMsg('Нет плана для отчёта.');
      return;
    }
    const athlete = ws.athletes.find((a) => a.id === ws.activeAthleteId) || ws.athletes[0];
    const md = buildArmCoachReportMd(props.plan, { todayIso: localIsoDate(), athleteName: athlete?.name });
    const out = await saveTextFileApk(`arm-coach-report-${localIsoDate()}.md`, md, 'text/markdown;charset=utf-8');
    setMsg(`Отчёт тренера: ${shareOutcomeLabel(out)}.`);
  };

  const saveWorkspace = async () => {
    const out = await saveTextFileApk(
      `arm-coach-workspace-${localIsoDate()}.json`,
      exportArmCoachWorkspaceJson(ws),
      'application/json',
    );
    setMsg(`Коуч-воркспейс сохранён: ${shareOutcomeLabel(out)}.`);
  };

  return (
    <div data-arm="v3-coach-workspace">
      <div className="av2-card">
        <h3 className="av2-card-title">Коуч-воркспейс (локально)</h3>
        <p className="av2-sub">
          Несколько атлетов, привязанные планы и отчёт тренера. Данные хранятся только на устройстве; облако/права —
          отдельный внешний контур.
        </p>
        {msg ? <ArmNotice tone="info">{msg}</ArmNotice> : null}
        <div className="av2-grid3">
          <label className="av2-field">
            <span className="av2-label">Имя атлета</span>
            <input
              className="av2-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Иван"
              aria-label="Имя атлета"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Возраст (необязательно)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={age}
              onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Пол (необязательно)</span>
            <div className="av2-row">
              <button
                type="button"
                className="av2-chip"
                aria-pressed={sex === 'male'}
                onClick={() => setSex(sex === 'male' ? '' : 'male')}
              >
                М
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={sex === 'female'}
                onClick={() => setSex(sex === 'female' ? '' : 'female')}
              >
                Ж
              </button>
            </div>
          </label>
        </div>
        <label className="av2-field" style={{ marginTop: 8 }}>
          <span className="av2-label">Заметка тренера</span>
          <input
            className="av2-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Стиль, слабые места, травмы…"
          />
        </label>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn av2-btn-primary" onClick={add}>
            Добавить атлета
          </button>
          <button type="button" className="av2-btn" onClick={saveWorkspace}>
            Сохранить воркспейс JSON
          </button>
        </div>
      </div>

      <div className="av2-card">
        <h3 className="av2-card-title">Атлеты и планы</h3>
        {ws.athletes.length === 0 ? (
          <p className="av2-sub">Атлетов пока нет — добавьте первого.</p>
        ) : (
          <div className="av2-stack">
            {summary.athletes.map((row) => {
              const active = ws.activeAthleteId === row.athlete.id;
              const athletePlans = armCoachAthletePlans(ws, row.athlete.id);
              return (
                <div key={row.athlete.id} className="av2-session" data-arm="v3-coach-athlete">
                  <div className="av2-row av2-row-between">
                    <div>
                      <strong>{row.athlete.name}</strong> <span className="av2-sub">{row.summaryLines[0]}</span>
                      {row.athlete.note ? <p className="av2-sub">Заметка: {row.athlete.note}</p> : null}
                    </div>
                    <div className="av2-actions">
                      <button
                        type="button"
                        className="av2-chip"
                        aria-pressed={active}
                        onClick={() => commit(setActiveArmCoachAthlete(ws, row.athlete.id))}
                      >
                        {active ? 'Активный' : 'Сделать активным'}
                      </button>
                      <button
                        type="button"
                        className="av2-btn av2-btn-ghost"
                        onClick={() => (editingId === row.athlete.id ? setEditingId(null) : startEdit(row.athlete))}
                      >
                        {editingId === row.athlete.id ? 'Отмена' : 'Редактировать'}
                      </button>
                      <button
                        type="button"
                        className="av2-btn av2-btn-danger"
                        onClick={() => {
                          if (editingId === row.athlete.id) setEditingId(null);
                          commit(removeArmCoachAthlete(ws, row.athlete.id), 'Атлет и его планы удалены.');
                        }}
                      >
                        Удалить
                      </button>
                    </div>
                  </div>
                  {editingId === row.athlete.id ? (
                    <div style={{ marginTop: 8 }} data-arm="v3-coach-athlete-edit">
                      <div className="av2-grid3">
                        <label className="av2-field">
                          <span className="av2-label">Имя атлета</span>
                          <input
                            className="av2-input"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label="Имя атлета (редактирование)"
                          />
                        </label>
                        <label className="av2-field">
                          <span className="av2-label">Возраст (необязательно)</span>
                          <input
                            className="av2-input"
                            inputMode="numeric"
                            value={editAge}
                            onChange={(e) => setEditAge(e.target.value.replace(/[^\d]/g, ''))}
                            aria-label="Возраст (редактирование)"
                          />
                        </label>
                        <label className="av2-field">
                          <span className="av2-label">Пол (необязательно)</span>
                          <div className="av2-row">
                            <button
                              type="button"
                              className="av2-chip"
                              aria-pressed={editSex === 'male'}
                              aria-label="Пол: мужской"
                              onClick={() => setEditSex((prev) => (prev === 'male' ? '' : 'male'))}
                            >
                              М
                            </button>
                            <button
                              type="button"
                              className="av2-chip"
                              aria-pressed={editSex === 'female'}
                              aria-label="Пол: женский"
                              onClick={() => setEditSex((prev) => (prev === 'female' ? '' : 'female'))}
                            >
                              Ж
                            </button>
                          </div>
                        </label>
                      </div>
                      <label className="av2-field" style={{ marginTop: 8 }}>
                        <span className="av2-label">Заметка тренера</span>
                        <input
                          className="av2-input"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Стиль, слабые места, травмы…"
                          aria-label="Заметка тренера (редактирование)"
                        />
                      </label>
                      <label className="av2-field" style={{ marginTop: 8 }}>
                        <span className="av2-label">Уровень (необязательно)</span>
                        <input
                          className="av2-input"
                          value={editLevel}
                          onChange={(e) => setEditLevel(e.target.value)}
                          placeholder="novice / intermediate / pro"
                          aria-label="Уровень (редактирование)"
                        />
                      </label>
                      <div className="av2-row" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="av2-btn av2-btn-primary"
                          onClick={() => saveEdit(row.athlete.id)}
                        >
                          Сохранить атлета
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
                              {entry.weeks} нед · {entry.totalSets} сетов · {entry.savedAt}
                            </span>
                          </div>
                          <div className="av2-actions">
                            {props.onOpenPlan ? (
                              <button
                                type="button"
                                className="av2-btn"
                                onClick={() => props.onOpenPlan?.(JSON.parse(JSON.stringify(entry.plan)) as ArmPlan)}
                              >
                                Открыть
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="av2-btn av2-btn-danger"
                              onClick={() => commit(removeArmCoachPlan(ws, entry.id), 'План удалён.')}
                            >
                              Удалить
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="av2-sub" style={{ marginTop: 6 }}>
                      Планов пока нет.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <label className="av2-field" style={{ marginTop: 8 }}>
          <span className="av2-label">Название плана для привязки (необязательно)</span>
          <input
            className="av2-input"
            value={planTitle}
            onChange={(e) => setPlanTitle(e.target.value)}
            placeholder="План к старту"
          />
        </label>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={attach}
            disabled={!props.plan || ws.athletes.length === 0}
          >
            Привязать текущий план
          </button>
          <button type="button" className="av2-btn" onClick={exportReport} disabled={!props.plan}>
            Отчёт тренера (MD)
          </button>
        </div>
        <details style={{ marginTop: 10 }}>
          <summary className="av2-cap">Импорт коуч-воркспейса из JSON</summary>
          <textarea
            className="av2-textarea"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            aria-label="JSON коуч-воркспейса"
          />
          <button
            type="button"
            className="av2-btn"
            onClick={() => {
              const res = importArmCoachWorkspaceJson(importText);
              if (!res.ok) setMsg(res.error || 'Не удалось импортировать.');
              else {
                setImportText('');
                commit(
                  mergeArmCoachWorkspaces(ws, res.workspace),
                  'Коуч-воркспейс импортирован (слияние с текущим, существующие данные сохранены).',
                );
              }
            }}
          >
            Импортировать
          </button>
        </details>
      </div>
    </div>
  );
}

/** ARM-R26: импорт протокола соревнований (текст/JSON + OCR изображения/PDF через существующий пайплайн). */
export function ArmProtocolImportCard(props: { onToast?: (msg: string) => void }) {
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
    setMsg(p.result.errors.length ? `Ошибки: ${p.result.errors.slice(0, 3).join('; ')}` : null);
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
          p.result.errors.length ? `Ошибки: ${p.result.errors.slice(0, 3).join('; ')}` : 'Текстовый файл прочитан.',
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
        setMsg('OCR/PDF не вернул текст — проверьте файл или вставьте протокол вручную.');
        setPreview(null);
        return;
      }
      setText(raw);
      const p = parseArmProtocolOcrText(raw, { sex, implement: implement || undefined, dateIso: dateIso || undefined });
      setPreview(p);
      setMsg(`Файл распознан (${Math.round(Number(res?.confidence || 0) * 100)}%). Проверьте цифры перед сохранением.`);
    } catch (e: any) {
      setMsg(`Не удалось обработать файл: ${String(e?.message || e)}`);
    } finally {
      setBusy(false);
      setOcrProgress(null);
    }
  };

  const saveToPlatform = () => {
    if (!preview || saved) return;
    if (preview.result.errors.length || preview.result.entries.length === 0) {
      setMsg('Исправьте ошибки разбора: сохранять нечего.');
      return;
    }
    if (!armConsentGranted()) {
      setMsg('Нужно согласие ARM на health-данные, чтобы писать в журнал платформы.');
      return;
    }
    try {
      const res = importArmProtocolToPlatformDetailed(preview, sex);
      const total = preview.result.entries.length;
      if (res.savedCount === 0) {
        setMsg('Журнал платформы не обновлён (хранилище недоступно или запись отклонена).');
        return;
      }
      if (!res.ok) {
        // Частичная запись: не выдаём за полный успех и блокируем повтор, чтобы не плодить дубли.
        setSaved(true);
        setMsg(
          `Сохранено частично: ${res.savedCount}/${total} попыток (сбой Storage). Проверьте журнал платформы; повторная запись отключена.`,
        );
        return;
      }
      setSaved(true);
      setMsg(
        res.added >= total
          ? `Сохранено в журнал платформы: добавлено записей ${res.added}.`
          : `Сохранено в журнал платформы: попыток ${total} (лимит 52 — старые записи вытеснены).`,
      );
      props.onToast?.('Протокол сохранён в журнал платформы.');
    } catch (e: any) {
      setMsg(`Не удалось сохранить: ${String(e?.message || e)}`);
    }
  };

  const lines = armProtocolPreviewLines(preview);
  return (
    <div data-arm="v3-protocol-import">
      <div className="av2-card">
        <h3 className="av2-card-title">Импорт протокола соревнований (OCR/PDF/текст)</h3>
        <p className="av2-sub">
          Вставьте текст/CSV/JSON протокола или загрузите фото/PDF. Распознавание использует существующий OCR/PDF
          пайплайн; результат — черновик, проверьте попытки перед сохранением. Новые данные не выдумываются.
        </p>
        {msg ? <ArmNotice tone={/ошибк|не удалось/i.test(msg) ? 'warn' : 'info'}>{msg}</ArmNotice> : null}
        <div className="av2-row" style={{ marginBottom: 8 }}>
          <button type="button" className="av2-chip" aria-pressed={sex === 'male'} onClick={() => setSex('male')}>
            Мужской зачёт
          </button>
          <button type="button" className="av2-chip" aria-pressed={sex === 'female'} onClick={() => setSex('female')}>
            Женский зачёт
          </button>
          <input
            className="av2-input"
            style={{ flex: '1 1 130px' }}
            value={implement}
            onChange={(e) => setImplement(e.target.value)}
            placeholder="Снаряд (необяз.): rt/axle/pinch…"
            aria-label="Снаряд"
          />
          <input
            className="av2-input"
            style={{ flex: '0 1 130px' }}
            value={dateIso}
            onChange={(e) => setDateIso(e.target.value.trim())}
            placeholder="Дата YYYY-MM-DD"
            aria-label="Дата протокола"
          />
        </div>
        <textarea
          className="av2-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'1; 60; взял\n2; 65; не взял\nили JSON {"implement":"rt","attempts":[…]}'}
          aria-label="Текст протокола"
        />
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn av2-btn-primary" onClick={parse} disabled={!text.trim()}>
            Разобрать текст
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
            aria-label="Файл протокола"
          />
          <button type="button" className="av2-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? 'Распознаём…' : 'Файл: фото/PDF/текст'}
          </button>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setText('')}>
            Очистить
          </button>
        </div>
        {ocrProgress != null ? (
          <div className="av2-bar-track" style={{ marginTop: 8 }} aria-label="Прогресс OCR">
            <div className="av2-bar-fill" style={{ width: `${Math.round(ocrProgress * 100)}%` }} />
          </div>
        ) : null}
        {preview ? (
          <div className="av2-notice" style={{ marginTop: 10 }}>
            <strong>Предпросмотр:</strong>
            <ul>
              {lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            <button type="button" className="av2-btn av2-btn-primary" onClick={saveToPlatform} disabled={saved}>
              {saved ? 'Сохранено в журнал платформы' : 'Сохранить в журнал платформы'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** ARM-R27 (локальная часть): бэкап/восстановление ARM-данных. */
export function ArmBackupRestoreCard() {
  const [backupText, setBackupText] = useState('');
  const [summary, setSummary] = useState<ArmBackupSummary | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [replaceConfirm, setReplaceConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudInfo, setCloudInfo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cloudSync = async () => {
    setCloudBusy(true);
    try {
      const kv = await import('../../../core/cloud-kv');
      if (!kv.isKvCloudConfigured()) {
        setCloudInfo(
          'Облако не настроено в этой сборке (VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY) — используйте локальный бэкап.',
        );
        return;
      }
      if (!kv.isKvSyncEnabled()) {
        setCloudInfo(
          'Облачная синхронизация включается после входа (Telegram/аккаунт) в профиле. Ключи ARM лежат в he_* и уедут автоматически после входа.',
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
        idle: 'ожидание',
        syncing: 'синхронизация',
        synced: 'синхронизировано',
        error: 'ошибка',
        offline: 'офлайн',
        disabled: 'выключено',
        ready: 'готово',
        pending: 'в очереди',
      };
      if (changed > 0) {
        try {
          window.dispatchEvent(new Event('he-arm-plan-saved'));
          window.dispatchEvent(new Event('he-arm-storage-restored'));
        } catch {
          /* событие не критично */
        }
      }
      setCloudInfo(
        `Синхронизация ARM: ключей отмечено ${keys.length}${
          skippedHealth > 0 ? ` (health-ключи не отправлены без согласия ARM: ${skippedHealth})` : ''
        }; получено изменений ${changed}; статус: ${statusLabel[String(st.status)] || 'состояние обновлено'}${
          st.lastSyncAt ? `, последняя синхронизация ${new Date(st.lastSyncAt).toLocaleString()}` : ''
        }.`,
      );
    } catch (e: any) {
      setCloudInfo(`Ошибка синхронизации: ${String(e?.message || e)}`);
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
    setMsg(`Бэкап создан (ключей: ${backup.meta?.count || 0}); сохранение: ${shareOutcomeLabel(out)}.`);
  };

  const parseOnly = () => {
    const parsed = parseArmBackup(backupText);
    setSummary(parsed.summary);
    setMsg(
      parsed.ok
        ? `Бэкап корректен: ключей ${parsed.summary.entriesCount}.`
        : `Ошибки: ${parsed.summary.errors.join('; ')}`,
    );
  };

  const restore = () => {
    if (mode === 'replace' && !replaceConfirm) {
      // Двухшаговое подтверждение деструктивной замены ARM-ключей.
      setReplaceConfirm(true);
      setMsg('Подтвердите замену ARM-данных: нажмите кнопку ещё раз (текущие ARM-ключи будут удалены).');
      return;
    }
    const res = restoreArmBackup(backupText, { mode });
    setReplaceConfirm(false);
    setSummary(res);
    setMsg(
      res.ok
        ? `Восстановлено ключей: ${res.entriesCount} (${mode}${res.warnings.length ? `; ${res.warnings[0]}` : ''}).`
        : `Ошибки: ${res.errors.join('; ')}`,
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

  return (
    <div data-arm="v3-backup">
      <div className="av2-card">
        <h3 className="av2-card-title">Бэкап и восстановление ARM-данных</h3>
        <p className="av2-sub">
          Локальный офлайн-бэкап только ключей ARM (`he_arm_*`, а также `he_pl_runtime` для track=arm). Данные других
          треков не затрагиваются. Облачный синк требует внешнего аккаунта/бэкенда и недоступен без авторизации —
          используйте локальный бэкап.
        </p>
        {msg ? <ArmNotice tone={/ошибк/i.test(msg) ? 'warn' : 'info'}>{msg}</ArmNotice> : null}
        <div className="av2-row">
          <button type="button" className="av2-btn av2-btn-primary" onClick={make}>
            Создать бэкап
          </button>
          <button type="button" className="av2-btn" onClick={parseOnly} disabled={!backupText.trim()}>
            Проверить JSON
          </button>
          <button type="button" className="av2-btn" onClick={restore} disabled={!backupText.trim()}>
            {mode === 'replace' && replaceConfirm
              ? 'Подтвердить замену ARM'
              : `Восстановить (${mode === 'merge' ? 'объединить' : 'заменить ARM'})`}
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
            Объединить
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
            Заменить
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            aria-label="Файл бэкапа"
            onChange={async (e) => {
              const input = e.currentTarget as HTMLInputElement;
              const f = input.files?.[0];
              if (!f) return;
              // Сбрасываем значение до await: после await синтетическое событие React
              // очищает currentTarget, и повторный выбор того же файла не сработал бы.
              input.value = '';
              try {
                setBackupText(await f.text());
                setMsg('Файл бэкапа загружен — проверьте и восстановите.');
              } catch (err: any) {
                setMsg(`Не удалось прочитать файл: ${String(err?.message || err)}`);
              }
            }}
          />
          <button type="button" className="av2-btn" onClick={() => fileRef.current?.click()}>
            Открыть файл бэкапа
          </button>
        </div>
        <textarea
          className="av2-textarea"
          style={{ marginTop: 8, minHeight: 140 }}
          value={backupText}
          onChange={(e) => setBackupText(e.target.value)}
          placeholder="JSON бэкапа (или создайте кнопкой выше)"
          aria-label="JSON бэкапа ARM"
        />
        <p className="av2-sub">Ключей ARM сейчас: {listArmBackupKeys().length}.</p>
        {summary ? (
          <div className="av2-notice">
            <strong>Сводка:</strong> {summary.ok ? 'успешно' : 'ошибка'}; записей: {summary.entriesCount}; байт:{' '}
            {summary.bytes}
            {summary.warnings.length ? `; предупреждения: ${summary.warnings.slice(0, 3).join(' ')}` : ''}
            {summary.errors.length ? `; ошибки: ${summary.errors.slice(0, 3).join(' ')}` : ''}
            {summary.keys.length ? (
              <details style={{ marginTop: 6 }}>
                <summary className="av2-cap">Технические ключи в бэкапе ({summary.keys.length})</summary>
                <span className="av2-hint">
                  {summary.keys.slice(0, 12).join(', ')}
                  {summary.keys.length > 12 ? '…' : ''}
                </span>
              </details>
            ) : null}
          </div>
        ) : null}
        <details>
          <summary className="av2-cap">Что попадает в бэкап</summary>
          <p className="av2-sub">
            ARM-планы, варианты, замеры, чек-ины, аннотации, настройки/флаги, платформенный журнал и runtime ARM-недели.
            Медицинские данные других модулей не включаются.
          </p>
        </details>
      </div>
      <div className="av2-card" data-arm="v3-cloud-sync">
        <h3 className="av2-card-title">Облачная синхронизация ARM (cloud-kv)</h3>
        <p className="av2-sub">
          Ключи ARM (`he_arm_*`) уже входят в общий cloud-kv и синхронизируются после входа в аккаунт
          (Telegram/профиль). Конфликты — по ключу (last-write-wins), без слияния планов и без медиа. Эта кнопка — явная
          выгрузка/загрузка ARM-ключей сейчас.
        </p>
        {cloudInfo ? (
          <ArmNotice tone={/ошибк|не настроено/i.test(cloudInfo) ? 'warn' : 'info'}>{cloudInfo}</ArmNotice>
        ) : null}
        <div className="av2-row">
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={() => void cloudSync()}
            disabled={cloudBusy}
          >
            {cloudBusy ? 'Синхронизация…' : 'Синхронизировать ARM сейчас'}
          </button>
        </div>
      </div>
    </div>
  );
}

export type { OutcomeLabel };
