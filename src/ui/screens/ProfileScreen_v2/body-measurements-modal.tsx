/**
 * body-measurements-modal.tsx — модалка добавления веса и замеров тела.
 * Подсказки «было N», повтор прошлых замеров, фото до/после (сжатие),
 * спарклайн веса за 7 дней.
 * Presets: быстрые наборы замеров (Торс/Руки/Ноги/Состав/Полный).
 */
import React, { useMemo, useState } from 'react';
import { colors } from './ui';
import { todayIso } from './diary-helpers';
import { getWeightLog } from '../../../engines/profile-store';
import {
  DiaryModalShell,
  SectionCard,
  TextField,
  StepperInput,
  FormBanner,
  fieldInput,
  fieldLabel,
  lastEntryOf,
  findByDate,
  useDiaryDraft,
  TodayChip,
  RepeatLastChip,
  daysSince,
  btnPrimary,
  btnGhost,
} from './diary-modals';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

/* ── Модалка веса и замеров ── */

const MEASURE_GROUPS: {
  title: string;
  icon: NativeIconName;
  fields: { key: string; label: string; unit: string }[];
}[] = [
  {
    title: 'Торс',
    icon: 'user',
    fields: [
      { key: 'waistCm', label: 'Талия', unit: 'см' },
      { key: 'chestCm', label: 'Грудь', unit: 'см' },
      { key: 'hipCm', label: 'Бёдра', unit: 'см' },
      { key: 'shoulderCm', label: 'Плечи', unit: 'см' },
      { key: 'neckCm', label: 'Шея', unit: 'см' },
    ],
  },
  {
    title: 'Руки',
    icon: 'dumbbell',
    fields: [
      { key: 'bicepLeftCm', label: 'Бицепс L', unit: 'см' },
      { key: 'bicepRightCm', label: 'Бицепс R', unit: 'см' },
      { key: 'forearmLeftCm', label: 'Предплечье L', unit: 'см' },
      { key: 'forearmRightCm', label: 'Предплечье R', unit: 'см' },
    ],
  },
  {
    title: 'Ноги',
    icon: 'move',
    fields: [
      { key: 'thighLeftCm', label: 'Бедро L', unit: 'см' },
      { key: 'thighRightCm', label: 'Бедро R', unit: 'см' },
      { key: 'calfLeftCm', label: 'Икра L', unit: 'см' },
      { key: 'calfRightCm', label: 'Икра R', unit: 'см' },
    ],
  },
  {
    title: 'Состав тела',
    icon: 'layers',
    fields: [
      { key: 'bodyFat', label: 'Жир', unit: '%' },
      { key: 'muscleMass', label: 'Мышцы', unit: 'кг' },
      { key: 'waterMass', label: 'Вода', unit: '%' },
    ],
  },
];

/* ── Пресеты замеров: быстрые наборы полей ── */
const MEASURE_PRESETS: { id: string; label: string; icon: NativeIconName; fields: string[] }[] = [
  { id: 'full', label: 'Полный', icon: 'grid', fields: MEASURE_GROUPS.flatMap((g) => g.fields.map((f) => f.key)) },
  { id: 'torso', label: 'Торс', icon: 'user', fields: ['waistCm', 'chestCm', 'hipCm', 'shoulderCm', 'neckCm'] },
  {
    id: 'arms',
    label: 'Руки',
    icon: 'dumbbell',
    fields: ['bicepLeftCm', 'bicepRightCm', 'forearmLeftCm', 'forearmRightCm'],
  },
  { id: 'legs', label: 'Ноги', icon: 'move', fields: ['thighLeftCm', 'thighRightCm', 'calfLeftCm', 'calfRightCm'] },
  { id: 'bodycomp', label: 'Состав', icon: 'layers', fields: ['bodyFat', 'muscleMass', 'waterMass'] },
  { id: 'quick', label: 'Минимум', icon: 'zap', fields: ['waistCm', 'chestCm', 'bodyFat'] },
];

interface WeightDraft {
  date: string;
  values: Record<string, string>;
  notes: string;
  photos: string[];
  timeOfDay?: 'morning' | 'evening';
}

export const AddBodyMeasurementsModal: React.FC<{ open: boolean; onClose: () => void; onSave: (e: any) => void }> = ({
  open,
  onClose,
  onSave,
}) => {
  const initial = (): WeightDraft => {
    const last = lastEntryOf(getWeightLog() as { date?: string }[]);
    let fallbackWeight = '80';
    try {
      const raw = localStorage.getItem('he_profile_v2');
      if (raw) {
        const profile = JSON.parse(raw);
        // Канон хранения — { settings: { personal: … } }; плоский personal — legacy.
        const personal = profile?.settings?.personal ?? profile?.personal;
        const pw = Number(personal?.weight);
        if (Number.isFinite(pw) && pw > 0) fallbackWeight = String(pw);
      }
    } catch {
      /* ignore */
    }
    return {
      date: todayIso(),
      values: {
        weight:
          last && typeof (last as Record<string, unknown>).weight === 'number'
            ? String((last as Record<string, unknown>).weight)
            : fallbackWeight,
      },
      notes: '',
      photos: [],
      timeOfDay: 'morning',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<WeightDraft>('he_draft_weight', initial);
  const [activePreset, setActivePreset] = useState<string>('full');
  const MAX_PHOTOS = 5;
  const MAX_SIZE_MB = 2;

  const notify = (msg: string, type: 'success' | 'warning' | 'error' = 'warning') => {
    if (typeof (window as any).showToast === 'function') (window as any).showToast(msg, type);
  };

  const applyPreset = (presetId: string) => {
    if (!MEASURE_PRESETS.some((p) => p.id === presetId)) return;
    // Пресет меняет только видимый набор полей — уже введённые значения не стираем.
    setActivePreset(presetId);
  };

  const prev = useMemo(() => {
    try {
      const log = getWeightLog();
      if (!log.length) return null;
      const sorted = [...log].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return sorted[0] as unknown as Record<string, unknown> | null;
    } catch {
      return null;
    }
  }, [open]);

  const weightNum = Number(draft.values.weight);
  const prevWeight = typeof prev?.weight === 'number' ? prev.weight : null;
  const weightDelta = Number.isFinite(weightNum) && prevWeight !== null ? weightNum - prevWeight : null;
  const weightInvalid = draft.values.weight === '' || !Number.isFinite(weightNum) || weightNum <= 0;

  const allMeasureFields = MEASURE_GROUPS.flatMap((g) => g.fields);
  const filledMeasures = allMeasureFields.filter((f) => {
    const v = draft.values[f.key];
    return v !== undefined && v !== '' && Number.isFinite(Number(v));
  }).length;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const remaining = MAX_PHOTOS - draft.photos.length;
    if (remaining <= 0) {
      notify(`Максимум ${MAX_PHOTOS} фото на запись`);
      return;
    }
    const toProcess = files.slice(0, remaining);
    try {
      const compressed = await Promise.all(toProcess.map((file) => compressImage(file, 800, 0.7)));
      setDraft((p) => ({ ...p, photos: [...p.photos, ...compressed].slice(0, MAX_PHOTOS) }));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Не удалось сжать фото');
    }
    e.target.value = '';
  };

  const removePhoto = (index: number) => {
    setDraft((p) => ({ ...p, photos: p.photos.filter((_, i) => i !== index) }));
  };

  const setValue = (key: string, v: string) => setDraft((p) => ({ ...p, values: { ...p.values, [key]: v } }));

  const fillFromLast = () => {
    if (!prev) return;
    const values: Record<string, string> = {};
    for (const group of MEASURE_GROUPS) {
      for (const f of group.fields) {
        const v = prev[f.key];
        if (typeof v === 'number') values[f.key] = String(v);
      }
    }
    if (typeof prev.weight === 'number') values.weight = String(prev.weight);
    setDraft((p) => ({ ...p, values: { ...values } }));
  };

  const save = () => {
    if (!draft.date || weightInvalid) return;
    const entry: Record<string, unknown> = {
      date: draft.date,
      notes: draft.notes.trim() || undefined,
      photos: draft.photos.length ? draft.photos : undefined,
      timeOfDay: draft.timeOfDay,
    };
    for (const group of MEASURE_GROUPS) {
      for (const f of group.fields) {
        const v = draft.values[f.key];
        const n = Number(v);
        if (v !== undefined && v !== '' && Number.isFinite(n)) entry[f.key] = n;
      }
    }
    entry.weight = weightNum;
    onSave(entry);
    resetDraft();
    onClose();
  };

  const spark = useMemo(
    () =>
      getWeightLog()
        .slice(-7)
        .map((e) => (typeof e.weight === 'number' ? e.weight : null)),
    [open],
  );

  const lastDate = prev?.date ? String(prev.date) : undefined;
  const existing = useMemo(() => findByDate(getWeightLog() as { date?: string }[], draft.date), [open, draft.date]);

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title="Вес и замеры тела"
      icon={<NativeIcon name="kettlebell" size={28} />}
      color="#22c55e"
      subtitle="Прошлые значения подсказывают, что измерять"
      width={460}
      onSubmit={save}
      spark={{ data: spark, color: '#22c55e' }}
      stale={lastDate ? { days: daysSince(lastDate) ?? 0 } : null}
      fill={{ current: (weightInvalid ? 0 : 1) + filledMeasures, total: 1 + allMeasureFields.length }}
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label="Дата"
            value={draft.date}
            onChange={(v) => setDraft((p) => ({ ...p, date: v }))}
            type="date"
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ ...fieldLabel, marginBottom: 4 }}>Время</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['morning', 'evening'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, timeOfDay: t }))}
                aria-pressed={draft.timeOfDay === t}
                style={{
                  border: `1px solid ${draft.timeOfDay === t ? '#22c55e' : 'rgba(255,255,255,0.18)'}`,
                  background: draft.timeOfDay === t ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.04)',
                  color: draft.timeOfDay === t ? '#4ade80' : '#ffffff',
                  borderRadius: 10,
                  padding: '7px 9px',
                  cursor: 'pointer',
                  fontSize: 11,
                  lineHeight: 1,
                  fontWeight: 700,
                  minHeight: 44,
                }}
              >
                {t === 'morning' ? '🌅 Утро' : '🌙 Вечер'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Пресеты замеров ── */}
      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ ...fieldLabel, fontSize: 11 }}>Набор:</span>
        {MEASURE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            aria-pressed={activePreset === p.id}
            style={{
              border: `1px solid ${activePreset === p.id ? '#22c55e' : 'rgba(255,255,255,0.12)'}`,
              background:
                activePreset === p.id
                  ? 'linear-gradient(135deg, rgba(34,197,94,0.26), rgba(34,197,94,0.1))'
                  : 'rgba(255,255,255,0.04)',
              boxShadow: activePreset === p.id ? '0 4px 14px rgba(34,197,94,0.22)' : 'none',
              color: activePreset === p.id ? '#fff' : '#ffffff',
              borderRadius: 999,
              padding: '7px 13px',
              cursor: 'pointer',
              fontSize: 11.5,
              lineHeight: 1.2,
              fontWeight: activePreset === p.id ? 800 : 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              minHeight: 44,
            }}
            title={p.label}
          >
            {p.icon && (
              <span style={{ display: 'inline-flex' }}>
                <NativeIcon name={p.icon} size={12} />
              </span>
            )}{' '}
            {p.label}
          </button>
        ))}
      </div>

      {weightInvalid && <FormBanner tone="error">Вес обязателен — введите число больше 0</FormBanner>}
      {existing && (
        <FormBanner tone="warning">
          Запись за {existing.date} уже есть:{' '}
          {typeof (existing as Record<string, unknown>).weight === 'number'
            ? `${(existing as Record<string, unknown>).weight} кг`
            : 'замеры'}{' '}
          — при сохранении будет заменена
        </FormBanner>
      )}

      {prev && (
        <div style={{ marginBottom: 10 }}>
          <RepeatLastChip label={`Повторить прошлые замеры (${String(prev.date || '')})`} onClick={fillFromLast} />
        </div>
      )}

      <SectionCard
        icon={<NativeIcon name="kettlebell" size={16} />}
        title="Вес"
        color="#22c55e"
        badge={weightDelta !== null ? `${weightDelta >= 0 ? '+' : ''}${weightDelta.toFixed(1)} кг` : undefined}
      >
        <StepperInput
          value={draft.values.weight || ''}
          onChange={(v) => setValue('weight', v)}
          step={0.1}
          min={20}
          max={400}
          unit="кг"
          large
          invalid={weightInvalid}
        />
        {prevWeight !== null && (
          <div
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.6)',
              marginTop: 8,
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            Прошлый вес: {prevWeight} кг · {prev && prev.date ? String(prev.date) : ''}
          </div>
        )}
      </SectionCard>

      {MEASURE_GROUPS.map((g) => {
        const activeFields = MEASURE_PRESETS.find((p) => p.id === activePreset)?.fields || [];
        const visibleFields = g.fields.filter((f) => activeFields.includes(f.key));
        if (!visibleFields.length) return null;
        return (
          <SectionCard key={g.title} icon={<NativeIcon name={g.icon} size={16} />} title={g.title} color="#22c55e">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {visibleFields.map((f) => {
                const prevVal = typeof prev?.[f.key] === 'number' ? (prev[f.key] as number) : null;
                return (
                  <div key={f.key}>
                    <TextField
                      label={f.label}
                      value={draft.values[f.key] || ''}
                      onChange={(v) => setValue(f.key, v)}
                      type="number"
                      min={0}
                      step={0.1}
                      unit={f.unit}
                      hint={prevVal !== null ? `было ${prevVal}` : undefined}
                    />
                  </div>
                );
              })}
            </div>
          </SectionCard>
        );
      })}

      <SectionCard icon={<NativeIcon name="file" size={16} />} title="Заметка и фото" color="#22c55e">
        <textarea
          value={draft.notes}
          onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
          style={{ ...fieldInput, minHeight: 52, resize: 'vertical' }}
          placeholder="Заметка"
        />
        <div style={{ marginTop: 10 }}>
          <label style={fieldLabel}>
            📷 Фото ({draft.photos.length}/{MAX_PHOTOS}, до {MAX_SIZE_MB}Мб каждое)
          </label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotoUpload}
            style={{ ...fieldInput, padding: '9px' }}
          />
          {draft.photos.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {draft.photos.map((src, i) => (
                <div
                  key={i}
                  style={{
                    position: 'relative',
                    width: 84,
                    height: 84,
                    borderRadius: 14,
                    overflow: 'hidden',
                    border: '1px solid rgba(255,255,255,0.16)',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
                  }}
                >
                  <img
                    src={src}
                    alt=""
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label="Удалить фото"
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      background: 'rgba(239,68,68,0.85)',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.25)',
                      borderRadius: 10,
                      width: 40,
                      height: 40,
                      minWidth: 40,
                      minHeight: 40,
                      cursor: 'pointer',
                      fontSize: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionCard>
    </DiaryModalShell>
  );
};

/* ── Быстрый ввод ТОЛЬКО веса (упрощённая модалка) ── */
export const AddWeightModal: React.FC<{ open: boolean; onClose: () => void; onSave: (e: any) => void }> = ({
  open,
  onClose,
  onSave,
}) => {
  const initial = (): WeightDraft => {
    const last = lastEntryOf(getWeightLog() as { date?: string }[]);
    let fallbackWeight = '80';
    try {
      const raw = localStorage.getItem('he_profile_v2');
      if (raw) {
        const profile = JSON.parse(raw);
        // Канон хранения — { settings: { personal: … } }; плоский personal — legacy.
        const personal = profile?.settings?.personal ?? profile?.personal;
        const pw = Number(personal?.weight);
        if (Number.isFinite(pw) && pw > 0) fallbackWeight = String(pw);
      }
    } catch {
      /* ignore */
    }
    return {
      date: todayIso(),
      values: {
        weight:
          last && typeof (last as Record<string, unknown>).weight === 'number'
            ? String((last as Record<string, unknown>).weight)
            : fallbackWeight,
      },
      notes: '',
      photos: [],
      timeOfDay: 'morning',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<WeightDraft>('he_draft_weight_quick', initial);

  const prev = useMemo(() => {
    try {
      const log = getWeightLog();
      if (!log.length) return null;
      const sorted = [...log].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return sorted[0] as unknown as Record<string, unknown> | null;
    } catch {
      return null;
    }
  }, [open]);

  const weightNum = Number(draft.values.weight);
  const prevWeight = typeof prev?.weight === 'number' ? prev.weight : null;
  const weightDelta = Number.isFinite(weightNum) && prevWeight !== null ? weightNum - prevWeight : null;
  const weightInvalid = draft.values.weight === '' || !Number.isFinite(weightNum) || weightNum <= 0;

  const handleSave = () => {
    if (weightInvalid) return;
    const entry = { date: draft.date, weight: weightNum, notes: draft.notes, timeOfDay: draft.timeOfDay };
    onSave(entry);
    resetDraft();
    onClose();
  };

  const spark = useMemo(
    () =>
      getWeightLog()
        .slice(-7)
        .map((e) => (typeof e.weight === 'number' ? e.weight : null)),
    [open],
  );

  const lastDate = prev?.date ? String(prev.date) : undefined;
  const existing = useMemo(() => findByDate(getWeightLog() as { date?: string }[], draft.date), [open, draft.date]);

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title="Быстрый ввод веса"
      icon={<NativeIcon name="kettlebell" size={28} />}
      color="#22c55e"
      subtitle={existing ? `Запись за ${existing.date} будет заменена` : 'Только вес, дата, время, заметка'}
      width={400}
      onSubmit={handleSave}
      spark={{ data: spark, color: '#22c55e' }}
      stale={lastDate ? { days: daysSince(lastDate) ?? 0 } : null}
      fill={{ current: weightInvalid ? 0 : 1, total: 1 }}
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label="Дата"
            value={draft.date}
            onChange={(v) => setDraft((p) => ({ ...p, date: v }))}
            type="date"
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ ...fieldLabel, marginBottom: 4 }}>Время</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['morning', 'evening'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, timeOfDay: t }))}
                aria-pressed={draft.timeOfDay === t}
                style={{
                  border: `1px solid ${draft.timeOfDay === t ? '#22c55e' : 'rgba(255,255,255,0.18)'}`,
                  background: draft.timeOfDay === t ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.04)',
                  color: draft.timeOfDay === t ? '#4ade80' : '#ffffff',
                  borderRadius: 10,
                  padding: '7px 9px',
                  cursor: 'pointer',
                  fontSize: 11,
                  lineHeight: 1,
                  fontWeight: 700,
                  minHeight: 44,
                }}
              >
                {t === 'morning' ? '🌅 Утро' : '🌙 Вечер'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <TextField
        label="Вес (кг)"
        value={draft.values.weight}
        onChange={(v) => setDraft((p) => ({ ...p, values: { ...p.values, weight: v } }))}
        type="number"
        step={0.1}
        min={1}
        placeholder="80"
      />

      {weightInvalid && <FormBanner tone="error">Вес обязателен — введите число больше 0</FormBanner>}

      {weightDelta !== null && (
        <div
          style={{
            marginTop: 8,
            fontSize: 12,
            color: weightDelta > 0 ? '#ef4444' : weightDelta < 0 ? '#22c55e' : '#ffffff',
          }}
        >
          {weightDelta > 0 ? '+' : ''}
          {weightDelta.toFixed(1)} кг от прошлого замера
        </div>
      )}

      <TextField
        label="Заметка"
        value={draft.notes}
        onChange={(v) => setDraft((p) => ({ ...p, notes: v }))}
        placeholder="Комментарий..."
      />

      <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
        <button type="submit" style={{ ...btnPrimary('#22c55e'), flex: 1 }}>
          Сохранить
        </button>
        <button type="button" onClick={onClose} style={{ ...btnGhost, flex: 1 }}>
          Отмена
        </button>
      </div>
    </DiaryModalShell>
  );
};

const compressImage = (file: File, maxDim = 800, quality = 0.7): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error(`Файл ${file.name} > 2Мб`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No canvas'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
};
