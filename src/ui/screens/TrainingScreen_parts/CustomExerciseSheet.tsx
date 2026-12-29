/** CustomExerciseSheet.tsx — лист «Своё упражнение» (E-03).
 *
 * Только форма и чтение выбранного файла через FileReader: движков и записи
 * в хранилище здесь нет — готовый черновик уходит родителю через onSave.
 * Мышцы вводятся строками через запятую (родитель сам разберёт их в массив).
 * Медиа: фото/видео до 2 МБ, остаётся на устройстве (data URL), в сеть не
 * отправляется. 44px-поля, механика — две текстовые кнопки с aria-pressed,
 * без нативных select/checkbox.
 */
import React, { useEffect, useId, useState } from 'react';
import { ActionRow, Field, InlineSheet, Note } from './StudioKit';
import { normalizeMediaDataUrl } from '../../../engines/studios/custom-exercise-store';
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

export const CustomExerciseSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (draft: CustomExerciseSaveDraft) => void;
  initial?: Partial<CustomExerciseDraft>;
}> = ({ open, onClose, onSave, initial }) => {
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
    setMedia(null);
    setMediaError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const trimmedName = name.trim();

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    if (!file) return;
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
          setMediaError('Файл не принят: PNG/JPEG/WebP/GIF/MP4 и не больше ~1,5 МБ.');
          return;
        }
        setMedia({
          dataUrl: normalized,
          kind,
          addedAt: new Date().toISOString(),
          fileName: file.name || 'файл',
        });
        setMediaError(null);
      };
      reader.onerror = () => {
        setMediaError('Не удалось прочитать файл.');
      };
      reader.readAsDataURL(file);
    } catch {
      setMediaError('Не удалось прочитать файл.');
    }
  };

  const handleSave = () => {
    if (!trimmedName) return;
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
                  onClick={() => setMedia(null)}
                >
                  Убрать
                </button>
              </div>
            ) : null}

            {mediaError ? (
              <p className="tstudio-exercise-error" role="alert">
                {mediaError}
              </p>
            ) : null}
          </div>
          <Note>Файл остаётся на устройстве, в сеть не отправляется</Note>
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
            disabled={!trimmedName}
          >
            Сохранить
          </button>
        </ActionRow>
      </div>
    </InlineSheet>
  );
};

export default CustomExerciseSheet;
