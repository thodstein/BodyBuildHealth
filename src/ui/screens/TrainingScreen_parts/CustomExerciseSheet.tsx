/** CustomExerciseSheet.tsx — лист «Своё упражнение» (E-03).
 *
 * Только форма и чтение выбранного файла через FileReader: движков и записи
 * в хранилище здесь нет — готовый черновик уходит родителю через onSave.
 * Мышцы вводятся строками через запятую (родитель сам разберёт их в массив).
 * Медиа: фото/видео до 2 МБ, остаётся на устройстве (data URL), в сеть не
 * отправляется. Фото перед сохранением перекодируется через canvas
 * (stripImageMetadata), чтобы убрать EXIF/GPS; если очистить не удалось —
 * честная пометка «Метаданные не удалось очистить — фото сохранено как есть».
 * Экспорт/импорт своих упражнений: JSON-файл до 1 МБ через saveTextFileApk и
 * строгий parseCustomExercisesExport (новые id, дубли по названию пропускаются).
 * 44px-поля, механика — две текстовые кнопки с aria-pressed,
 * без нативных select/checkbox.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { ActionRow, Field, InlineSheet, Note } from './StudioKit';
import {
  MAX_CUSTOM_EXERCISES_EXPORT_BYTES,
  isCustomExercisesExportWithinLimit,
  loadCustomExercises,
  normalizeMediaDataUrl,
  parseCustomExercisesExport,
  serializeCustomExercisesExport,
  stripImageMetadata,
} from '../../../engines/studios/custom-exercise-store';
import { saveTextFileApk } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import './TrainingStudio.css';
import './StudioExerciseExtras.css';

export interface CustomExerciseDraft {
  name: string;
  primaryMuscles: string;
  secondaryMuscles: string;
  equipment: string;
  pattern?: string;
  mechanic?: 'compound' | 'isolation';
  notes?: string;
}

export type CustomExerciseMediaKind = 'image' | 'gif' | 'video';

export interface CustomExerciseMedia {
  dataUrl: string;
  kind: CustomExerciseMediaKind;
  addedAt: string;
}

export type CustomExerciseSaveDraft = CustomExerciseDraft & {
  media?: CustomExerciseMedia | null;
};

export const MAX_CUSTOM_MEDIA_BYTES = 2 * 1024 * 1024;

const MEDIA_KIND_RU: Record<CustomExerciseMediaKind, string> = {
  image: 'Изображение',
  gif: 'GIF',
  video: 'Видео',
};

const IMAGE_NAME_RE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const VIDEO_NAME_RE = /\.(mp4|webm|mov|m4v)$/i;

/** Проверяет, что строка — допустимый data URL изображения/видео (не произвольный MIME). */
export function isAllowedMediaDataUrl(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return /^data:(?:image\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+);base64,[a-z0-9+/]+={0,2}$/i.test(trimmed);
}

function mediaKindOfFile(file: File): CustomExerciseMediaKind | null {
  const type = typeof file.type === 'string' ? file.type.toLowerCase() : '';
  if (type === 'image/gif') return 'gif';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  const name = typeof file.name === 'string' ? file.name : '';
  if (/\.gif$/i.test(name)) return 'gif';
  if (IMAGE_NAME_RE.test(name)) return 'image';
  if (VIDEO_NAME_RE.test(name)) return 'video';
  return null;
}

interface MediaDraft extends CustomExerciseMedia {
  fileName: string;
}

function mergeInitial(initial?: Partial<CustomExerciseDraft>) {
  return {
    name: initial?.name ?? '',
    primaryMuscles: initial?.primaryMuscles ?? '',
    secondaryMuscles: initial?.secondaryMuscles ?? '',
    equipment: initial?.equipment ?? '',
    pattern: initial?.pattern ?? '',
    mechanic: (initial?.mechanic === 'isolation' ? 'isolation' : 'compound') as 'compound' | 'isolation',
    notes: initial?.notes ?? '',
  };
}

interface TransferStatus {
  tone: 'ok' | 'error' | 'neutral';
  text: string;
}

export const CustomExerciseSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (draft: CustomExerciseSaveDraft) => void;
  initial?: Partial<CustomExerciseDraft>;
  /** Вызывается после успешного импорта (added/skipped) — родитель может обновить список. */
  onImported?: (result: { added: number; skipped: number }) => void;
}> = ({ open, onClose, onSave, initial, onImported }) => {
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const nameId = `custom-ex-name-${baseId}`;
  const equipmentId = `custom-ex-equipment-${baseId}`;
  const primaryId = `custom-ex-primary-${baseId}`;
  const secondaryId = `custom-ex-secondary-${baseId}`;
  const patternId = `custom-ex-pattern-${baseId}`;
  const notesId = `custom-ex-notes-${baseId}`;

  const [name, setName] = useState(() => mergeInitial(initial).name);
  const [primaryMuscles, setPrimaryMuscles] = useState(() => mergeInitial(initial).primaryMuscles);
  const [secondaryMuscles, setSecondaryMuscles] = useState(() => mergeInitial(initial).secondaryMuscles);
  const [equipment, setEquipment] = useState(() => mergeInitial(initial).equipment);
  const [pattern, setPattern] = useState(() => mergeInitial(initial).pattern);
  const [mechanic, setMechanic] = useState<'compound' | 'isolation'>(() => mergeInitial(initial).mechanic);
  const [notes, setNotes] = useState(() => mergeInitial(initial).notes);
  const [media, setMedia] = useState<MediaDraft | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaMeta, setMediaMeta] = useState<'stripped' | 'kept' | null>(null);
  const [mediaPending, setMediaPending] = useState(false);
  const [transferStatus, setTransferStatus] = useState<TransferStatus | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const mediaRequestRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const next = mergeInitial(initial);
    setName(next.name);
    setPrimaryMuscles(next.primaryMuscles);
    setSecondaryMuscles(next.secondaryMuscles);
    setEquipment(next.equipment);
    setPattern(next.pattern);
    setMechanic(next.mechanic);
    setNotes(next.notes);
    mediaRequestRef.current += 1;
    setMedia(null);
    setMediaError(null);
    setMediaMeta(null);
    setMediaPending(false);
    setTransferStatus(null);
    setTransferBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const trimmedName = name.trim();

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    if (!file) return;
    // Новый выбор файла отменяет незавершённую очистку предыдущего.
    mediaRequestRef.current += 1;
    setMediaPending(false);
    if (typeof file.size === 'number' && file.size > MAX_CUSTOM_MEDIA_BYTES) {
      setMediaError('Файл больше 2 МБ — выберите файл поменьше.');
      return;
    }
    const kind = mediaKindOfFile(file);
    if (!kind) {
      setMediaError('Поддерживаются изображения и видео MP4.');
      return;
    }
    if (typeof FileReader === 'undefined') {
      setMediaError('Чтение файла недоступно на этом устройстве.');
      return;
    }
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        // Тот же валидатор и лимит, что у хранилища (custom-exercise-store):
        // PNG/JPEG/WebP/GIF/MP4 и не длиннее 2 000 000 символов data URL.
        // Иначе лист принимал файл, а хранилище молча его отбрасывало.
        const normalized = normalizeMediaDataUrl(result, kind);
        if (!normalized) {
          setMedia(null);
          setMediaMeta(null);
          setMediaPending(false);
          setMediaError('Файл не принят: PNG/JPEG/WebP/GIF/MP4 и не больше ~1,5 МБ.');
          return;
        }
        const requestId = mediaRequestRef.current + 1;
        mediaRequestRef.current = requestId;
        const applyMedia = (dataUrl: string, meta: 'stripped' | 'kept' | null) => {
          if (mediaRequestRef.current !== requestId) return;
          setMediaPending(false);
          setMedia({
            dataUrl,
            kind,
            addedAt: new Date().toISOString(),
            fileName: file.name || 'файл',
          });
          setMediaMeta(meta);
          setMediaError(null);
        };
        if (kind === 'image') {
          // Фото: перекодируем через canvas, чтобы вырезать EXIF/GPS. Пока
          // очистка идёт, «Сохранить» заблокирована (mediaPending), иначе
          // черновик ушёл бы без выбранного фото или со старым. Если
          // canvas/Image недоступны или декодирование не удалось — честно
          // сохраняем исходник как есть и показываем пометку.
          setMedia(null);
          setMediaMeta(null);
          setMediaError(null);
          setMediaPending(true);
          void stripImageMetadata(normalized)
            .then((res) => applyMedia(res.dataUrl, res.stripped ? 'stripped' : 'kept'))
            .catch(() => applyMedia(normalized, 'kept'));
        } else {
          // GIF (анимация) и видео не перекодируем — метаданные не очищаются.
          applyMedia(normalized, null);
        }
      };
      reader.onerror = () => {
        setMediaPending(false);
        setMediaError('Не удалось прочитать файл.');
      };
      reader.readAsDataURL(file);
    } catch {
      setMediaPending(false);
      setMediaError('Не удалось прочитать файл.');
    }
  };

  const handleExportCustom = async () => {
    if (transferBusy) return;
    const list = loadCustomExercises();
    if (list.length === 0) {
      setTransferStatus({ tone: 'neutral', text: 'Своих упражнений пока нет — экспортировать нечего' });
      return;
    }
    try {
      const json = serializeCustomExercisesExport();
      // Не отдаём файл, который наш же импорт отклонит по лимиту 1 МБ.
      if (!isCustomExercisesExportWithinLimit(json)) {
        setTransferStatus({
          tone: 'error',
          text: 'Файл экспорта больше 1 МБ — импорт такой файл отклонит; уменьшите или уберите медиа',
        });
        return;
      }
      setTransferBusy(true);
      const filename = `custom-exercises-${localIsoDate()}.json`;
      const outcome = await saveTextFileApk(filename, json, 'application/json;charset=utf-8');
      if (outcome === 'failed') {
        setTransferStatus({ tone: 'error', text: '⚠ Не удалось сохранить файл своих упражнений' });
        return;
      }
      setTransferStatus({ tone: 'ok', text: `📤 Сохранено упражнений: ${list.length} → ${filename}` });
    } catch {
      setTransferStatus({ tone: 'error', text: '⚠ Не удалось подготовить экспорт своих упражнений' });
    } finally {
      setTransferBusy(false);
    }
  };

  const handleImportFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    if (!file) return;
    // Сброс, чтобы повторный выбор того же файла снова вызвал onChange.
    try {
      input.value = '';
    } catch {
      /* ignore */
    }
    if (typeof file.size === 'number' && file.size > MAX_CUSTOM_EXERCISES_EXPORT_BYTES) {
      setTransferStatus({ tone: 'error', text: 'Файл больше 1 МБ — импорт отменён' });
      return;
    }
    if (typeof FileReader === 'undefined') {
      setTransferStatus({ tone: 'error', text: 'Чтение файла недоступно на этом устройстве' });
      return;
    }
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const result = parseCustomExercisesExport(text);
        if (!result.ok) {
          setTransferStatus({ tone: 'error', text: result.error });
          return;
        }
        if (result.added === 0) {
          setTransferStatus({
            tone: 'neutral',
            text: `Новых упражнений нет — все уже есть в библиотеке (пропущено дублей: ${result.skipped})`,
          });
        } else {
          const skippedNote = result.skipped > 0 ? `, пропущено дублей по названию: ${result.skipped}` : '';
          setTransferStatus({ tone: 'ok', text: `Добавлено своих упражнений: ${result.added}${skippedNote}` });
        }
        onImported?.({ added: result.added, skipped: result.skipped });
      };
      reader.onerror = () => {
        setTransferStatus({ tone: 'error', text: 'Не удалось прочитать файл' });
      };
      reader.readAsText(file);
    } catch {
      setTransferStatus({ tone: 'error', text: 'Не удалось прочитать файл' });
    }
  };

  const handleSave = () => {
    if (!trimmedName || mediaPending) return;
    const draft: CustomExerciseSaveDraft = {
      name: trimmedName,
      primaryMuscles: primaryMuscles.trim(),
      secondaryMuscles: secondaryMuscles.trim(),
      equipment: equipment.trim(),
      pattern: pattern.trim(),
      mechanic,
      notes: notes.trim(),
      media: media ? { dataUrl: media.dataUrl, kind: media.kind, addedAt: media.addedAt } : null,
    };
    onSave(draft);
  };

  return (
    <InlineSheet open={open} onClose={onClose} title="Своё упражнение" closeLabel="Закрыть">
      <div className="tstudio-exercise-sheet">
        <p className="tstudio-small tstudio-muted tstudio-exercise-sheet-intro">
          Добавьте упражнение в личную библиотеку. Мышцы перечисляйте через запятую.
        </p>

        <div className="tstudio-grid-2">
          <Field label="Название" htmlFor={nameId} hint={trimmedName ? undefined : 'Укажите название упражнения'}>
            <input
              id={nameId}
              type="text"
              className="tstudio-input"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              placeholder="Например, Жим гантелей лёжа"
              autoComplete="off"
            />
          </Field>
          <Field label="Оборудование" htmlFor={equipmentId} hint="Штанга, гантели, блок…">
            <input
              id={equipmentId}
              type="text"
              className="tstudio-input"
              value={equipment}
              onChange={(e) => setEquipment(e.currentTarget.value)}
              placeholder="гантели"
              autoComplete="off"
            />
          </Field>
          <Field label="Основные мышцы" htmlFor={primaryId} hint="Через запятую">
            <input
              id={primaryId}
              type="text"
              className="tstudio-input"
              value={primaryMuscles}
              onChange={(e) => setPrimaryMuscles(e.currentTarget.value)}
              placeholder="грудь, трицепс"
              autoComplete="off"
            />
          </Field>
          <Field label="Дополнительные мышцы" htmlFor={secondaryId} hint="Через запятую">
            <input
              id={secondaryId}
              type="text"
              className="tstudio-input"
              value={secondaryMuscles}
              onChange={(e) => setSecondaryMuscles(e.currentTarget.value)}
              placeholder="плечи"
              autoComplete="off"
            />
          </Field>
          <Field label="Паттерн движения" htmlFor={patternId} hint="Необязательно">
            <input
              id={patternId}
              type="text"
              className="tstudio-input"
              value={pattern}
              onChange={(e) => setPattern(e.currentTarget.value)}
              placeholder="жим"
              autoComplete="off"
            />
          </Field>
        </div>

        <Field label="Механика">
          <div className="tstudio-exercise-mechanic" role="group" aria-label="Механика упражнения">
            <button
              type="button"
              className="tstudio-exercise-mech-btn"
              aria-pressed={mechanic === 'compound'}
              onClick={() => setMechanic('compound')}
            >
              Многосуставное
            </button>
            <button
              type="button"
              className="tstudio-exercise-mech-btn"
              aria-pressed={mechanic === 'isolation'}
              onClick={() => setMechanic('isolation')}
            >
              Односуставное
            </button>
          </div>
        </Field>

        <Field label="Заметки" htmlFor={notesId} hint="Необязательно">
          <textarea
            id={notesId}
            className="tstudio-input tstudio-exercise-textarea"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.currentTarget.value)}
            placeholder="Техника, ориентиры, ощущения"
          />
        </Field>

        <Field label="Медиа" hint="Фото или видео MP4 до 2 МБ">
          <div className="tstudio-exercise-media">
            <label className="tstudio-btn tstudio-exercise-file-btn">
              Прикрепить фото или видео
              <input
                type="file"
                className="tstudio-exercise-file-input"
                accept="image/*,video/mp4"
                aria-label="Файл упражнения"
                onChange={handleFileChange}
              />
            </label>

            {media ? (
              <div className="tstudio-exercise-media-preview">
                {media.kind !== 'video' ? (
                  <img
                    className="tstudio-exercise-media-thumb"
                    src={media.dataUrl}
                    alt={`Предпросмотр: ${media.fileName}`}
                  />
                ) : null}
                <div className="tstudio-exercise-media-info">
                  <span className="tstudio-exercise-media-name">{media.fileName}</span>
                  <span className="tstudio-exercise-media-kind">{MEDIA_KIND_RU[media.kind]}</span>
                </div>
                <button
                  type="button"
                  className="tstudio-btn tstudio-exercise-media-remove"
                  onClick={() => {
                    mediaRequestRef.current += 1;
                    setMedia(null);
                    setMediaMeta(null);
                    setMediaError(null);
                    setMediaPending(false);
                  }}
                >
                  Убрать
                </button>
              </div>
            ) : null}

            {mediaPending ? (
              <p className="tstudio-small tstudio-muted" role="status">
                Обрабатываем фото: очищаем метаданные…
              </p>
            ) : null}

            {mediaError ? (
              <p className="tstudio-exercise-error" role="alert">
                {mediaError}
              </p>
            ) : null}

            {mediaMeta === 'stripped' ? <Note>Метаданные фото (EXIF/GPS) очищены перекодированием</Note> : null}
            {mediaMeta === 'kept' ? (
              <Note tone="warn">Метаданные не удалось очистить — фото сохранено как есть</Note>
            ) : null}
          </div>
          <Note>Файл остаётся на устройстве, в сеть не отправляется</Note>
        </Field>

        <Field
          label="Перенос своих упражнений"
          hint="Файл JSON до 1 МБ: экспорт всех своих упражнений или импорт из резервной копии"
        >
          <div className="tstudio-exercise-media">
            <div className="tstudio-row">
              <button type="button" className="tstudio-btn" onClick={handleExportCustom} disabled={transferBusy}>
                Экспорт своих упражнений (JSON)
              </button>
              <label className="tstudio-btn tstudio-exercise-file-btn">
                Импорт своих упражнений (JSON)
                <input
                  type="file"
                  className="tstudio-exercise-file-input"
                  accept=".json,application/json"
                  onChange={handleImportFileChange}
                />
              </label>
            </div>
            {transferStatus ? (
              <p
                className={transferStatus.tone === 'error' ? 'tstudio-exercise-error' : 'tstudio-small tstudio-muted'}
                role={transferStatus.tone === 'error' ? 'alert' : 'status'}
              >
                {transferStatus.text}
              </p>
            ) : null}
          </div>
          <Note>
            Импорт создаёт новые id и пропускает упражнения с уже существующими названиями. Файл остаётся на устройстве.
          </Note>
        </Field>

        <ActionRow align="right">
          <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="tstudio-btn"
            data-kind="primary"
            onClick={handleSave}
            disabled={!trimmedName || mediaPending}
          >
            Сохранить
          </button>
        </ActionRow>
      </div>
    </InlineSheet>
  );
};

export default CustomExerciseSheet;
