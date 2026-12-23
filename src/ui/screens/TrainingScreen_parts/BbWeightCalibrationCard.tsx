/**
 * BbWeightCalibrationCard.tsx — калибровка весов ручной ББ/hybrid-программы по реальным весам.
 *
 * Сворачиваемая секция (по умолчанию свёрнута, кнопка-заголовок 44px, aria-expanded).
 * Список упражнений по мышцам (группы сворачиваемые), десятичный ввод веса (запятая→точка,
 * inputMode="decimal", regex), «⚡ Из дневника (N)» (оценка по последним 30 сессиям, формула
 * BB-авто), «⚖️ Применить реальные веса» (recalibrateUserWeeksWeights), «⟲ Сбросить поля»,
 * «💾 Сохранить в профиль» (явное действие: updateSection('training', { workMaxByExercise })
 * по id каталога для заполненных весов > 0 без копирования демо-дефолтов на свежей установке;
 * будущие сборки ББ-авто берут их как максимумы; текущая программа не пересобирается;
 * проверка обратным чтением getProfile()).
 * applied<=0 → предупреждение и onChange НЕ вызывается; повтор с теми же весами (ratio 1) —
 * no-op без onChange. Mount/рендер/apply/«Из дневника»/сброс профиль НЕ пишут — только кнопка
 * «Сохранить в профиль».
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { UserWeek } from '../../../engines/user-program/user-program.types';
import { groupWeightEntries, type PlanWeightEntry } from '../../../engines/bb/bb-weight-calibration.engine';
import {
  collectDiaryTopWeights,
  collectUserProgramWeightEntries,
  recalibrateUserWeeksWeights,
  seedWeightsFromDiary,
} from '../../../engines/manual-constructor/manual-bb-weight-calibration.engine';
import { getFreshInstallSettings, getProfile, hasStoredProfile, updateSection } from '../../../core/profile-manager';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { muscleLabel } from './bb-labels';
import { ACCENT, BTN, BTN_GHOST, CARD, DIM } from './training-ui';

type Tone = 'ok' | 'info' | 'warning' | 'error';

const STATUS_STYLE: Record<Tone, React.CSSProperties> = {
  ok: { color: 'var(--accent, #00e68a)', background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))' },
  info: { color: 'var(--info, #38bdf8)', background: 'var(--info-soft, rgba(56,189,248,0.14))', border: '1px solid var(--info, #38bdf8)' },
  warning: { color: 'var(--warning, #ffa502)', background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--warning, #ffa502)' },
  error: { color: 'var(--danger, #ff4757)', background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid var(--danger, #ff4757)' },
};

function diaryKey(name: string | null | undefined): string {
  return String(name ?? '')
    .toLowerCase()
    .trim();
}

const WeightInput: React.FC<{
  value: number | null;
  placeholder: string;
  ariaLabel: string;
  dataAttr: string;
  onCommit: (v: number | null) => void;
}> = ({ value, placeholder, ariaLabel, dataAttr, onCommit }) => {
  const fmt = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? String(v) : '');
  const [draft, setDraft] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(fmt(value));
  }, [value, focused]);
  const hasVal = value != null && value > 0;
  return (
    <input
      type="text"
      inputMode="decimal"
      data-manual-bb-weight-input={dataAttr}
      aria-label={ariaLabel}
      value={focused ? draft : fmt(value)}
      placeholder={placeholder}
      onFocus={() => {
        setFocused(true);
        setDraft(fmt(value));
      }}
      onChange={(ev) => {
        const next = ev.target.value;
        setDraft(next);
        const norm = next.trim().replace(',', '.');
        if (!norm) {
          onCommit(null);
          return;
        }
        if (/^(?:\d+|\d*\.\d+)$/.test(norm)) {
          const parsed = Number(norm);
          if (Number.isFinite(parsed) && parsed >= 0) onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const norm = draft.trim().replace(',', '.');
        if (!norm) {
          setDraft('');
          onCommit(null);
          return;
        }
        const parsed = Number(norm);
        if (!Number.isFinite(parsed) || parsed < 0) {
          setDraft(fmt(value));
          return;
        }
        setDraft(fmt(parsed));
        onCommit(parsed);
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') {
          (ev.currentTarget as HTMLInputElement).blur();
        } else if (ev.key === 'Escape') {
          setDraft(fmt(value));
          setFocused(false);
        }
      }}
      style={{
        width: 88,
        maxWidth: '100%',
        flexShrink: 0,
        boxSizing: 'border-box',
        minHeight: 48,
        textAlign: 'center',
        background: hasVal ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
        color: 'var(--text, #f8fafc)',
        border: hasVal ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        padding: '8px 8px',
        fontSize: 16,
        fontVariantNumeric: 'tabular-nums',
      }}
    />
  );
};

export interface BbWeightCalibrationCardProps {
  weeks: UserWeek[];
  onChange: (weeks: UserWeek[]) => void;
  showToast?: (msg: string) => void;
}

export const BbWeightCalibrationCard: React.FC<BbWeightCalibrationCardProps> = ({ weeks, onChange, showToast }) => {
  const [open, setOpen] = useState(false);
  const [actuals, setActuals] = useState<Record<string, number | null>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<{ tone: Tone; text: string } | null>(null);
  const [diaryRev, setDiaryRev] = useState(0);

  const safeWeeks = Array.isArray(weeks) ? weeks : [];
  // Пересобираем entries из текущих недель на каждом изменении — важно для идемпотентности
  // (после apply reference max уже новый, повтор с теми же actual даёт ratio 1).
  const entries = useMemo(() => collectUserProgramWeightEntries(safeWeeks), [safeWeeks]);
  const filledEntries = useMemo(
    () => entries.map((e) => ({ ...e, actualWeight: actuals[e.name] ?? null })),
    [entries, actuals],
  );
  const groups = useMemo(() => groupWeightEntries(filledEntries), [filledEntries]);
  const filled = filledEntries.filter((e) => e.actualWeight != null && e.actualWeight > 0).length;
  const profileSaveCount = filledEntries.filter(
    (e) =>
      !!e.id &&
      Number(e.referenceWeight) > 0 &&
      e.actualWeight != null &&
      Number.isFinite(Number(e.actualWeight)) &&
      Number(e.actualWeight) > 0,
  ).length;
  const hasAnyField = Object.keys(actuals).length > 0;

  const diaryMap = useMemo(() => {
    if (!open) return {} as Record<string, number>;
    try {
      return collectDiaryTopWeights(loadSessions());
    } catch {
      return {} as Record<string, number>;
    }
    // diaryRev — принудительное обновление при открытии/после подстановки.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, safeWeeks, diaryRev]);

  const diaryMatches = entries.filter((e) => {
    const cur = actuals[e.name];
    if (cur != null && cur > 0) return false;
    return (diaryMap[diaryKey(e.name)] || 0) > 0;
  }).length;

  const toggleOpen = () => {
    if (!open) setDiaryRev((v) => v + 1);
    setOpen(!open);
  };

  const handleSeedFromDiary = () => {
    try {
      const sessions = loadSessions();
      const base = entries.map((e) => ({ ...e, actualWeight: actuals[e.name] ?? null }));
      const seeded = seedWeightsFromDiary(base, sessions);
      const next: Record<string, number | null> = { ...actuals };
      let added = 0;
      for (const e of seeded) {
        const cur = next[e.name];
        if ((cur == null || cur <= 0) && e.actualWeight != null && e.actualWeight > 0) {
          next[e.name] = e.actualWeight;
          added++;
        }
      }
      setActuals(next);
      setDiaryRev((v) => v + 1);
      setStatus(
        added > 0
          ? {
              tone: 'ok',
              text: `⚡ Из дневника подставлено весов: ${added} (оценка рабочего веса по последним 30 сессиям).`,
            }
          : { tone: 'info', text: 'В дневнике нет подходящих весов для пустых полей.' },
      );
    } catch {
      setStatus({ tone: 'warning', text: '⚠ Не удалось прочитать дневник тренировок.' });
    }
  };

  const handleApply = () => {
    try {
      const res = recalibrateUserWeeksWeights(safeWeeks, filledEntries);
      if (res.applied <= 0) {
        setStatus({
          tone: 'warning',
          text: '⚠ Веса не применены: для указанных упражнений нет положительных весовых подходов (0 кг / pct / bodyweight) или введено 0 кг.',
        });
        return;
      }
      const unchanged = JSON.stringify(res.weeks) === JSON.stringify(safeWeeks);
      if (unchanged) {
        setStatus({
          tone: 'info',
          text: `Веса уже соответствуют введённым (ratio 1) — изменений нет. Применено к упражнениям — ${res.applied} (${filled} заполнено).`,
        });
        return;
      }
      onChange(res.weeks);
      const text = `✅ Применено к упражнениям — ${res.applied} (${filled} заполнено). Справочный вес — максимум по всем неделям; прогрессия между неделями сохраняется; pct/bodyweight/0 кг не масштабируются.`;
      setStatus({ tone: 'ok', text });
      showToast?.(`⚖️ Реальные веса: применено к упражнениям — ${res.applied} (${filled} заполнено).`);
    } catch {
      setStatus({ tone: 'error', text: '⚠ Не удалось применить реальные веса.' });
    }
  };

  const handleReset = () => {
    setActuals({});
    setStatus({ tone: 'info', text: 'Поля сброшены — введённые веса не применены к программе.' });
  };

  /** Явное сохранение фактических весов в профиль (workMaxByExercise по id каталога). */
  const handleSaveToProfile = () => {
    const saved: Record<string, number> = {};
    for (const e of filledEntries) {
      const val = Number(e.actualWeight);
      if (e.id && Number(e.referenceWeight) > 0 && e.actualWeight != null && Number.isFinite(val) && val > 0) {
        saved[e.id] = val;
      }
    }
    const count = Object.keys(saved).length;
    if (count === 0) {
      setStatus({
        tone: 'warning',
        text: '⚠ Нет упражнений с id каталога и заполненных весов — сохранять в профиль нечего.',
      });
      return;
    }
    try {
      // Не копируем settings из getProfile() целиком: на свежей установке он отдаёт seeded-демо
      // (30 лет / 70 кг / 15% / демо-ПМ). Берём только существующую карту максимумов (если
      // профиль уже сохранён), а на свежей установке — реальный seed, и пишем одну секцию training
      // поверх minimalWriteProfile() через updateSection.
      const prevWorkMaxRaw = hasStoredProfile()
        ? getProfile().settings.training?.workMaxByExercise
        : getFreshInstallSettings().training?.workMaxByExercise;
      const prevWorkMax =
        prevWorkMaxRaw && typeof prevWorkMaxRaw === 'object' && !Array.isArray(prevWorkMaxRaw) ? prevWorkMaxRaw : {};
      updateSection('training', { workMaxByExercise: { ...prevWorkMax, ...saved } });
      // Подтверждаем фактическое чтение из профиля, а не только возврат вызова.
      const after = getProfile();
      const stored = (after?.settings as any)?.training?.workMaxByExercise || {};
      const allPresent = Object.entries(saved).every(([id, val]) => Number(stored[id]) === Number(val));
      if (!allPresent) {
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось сохранить веса в профиль: сохранённые значения не подтверждены после записи.',
        });
        return;
      }
      setStatus({
        tone: 'ok',
        text: `Сохранено в профиль: ${count} упражнений (будущие сборки ББ-авто используют эти веса как максимумы). Текущая программа не пересобирается.`,
      });
      showToast?.(
        `💾 Сохранено в профиль: ${count} упражнений (будущие сборки ББ-авто используют эти веса как максимумы).`,
      );
    } catch {
      setStatus({
        tone: 'error',
        text: '⚠ Не удалось сохранить веса в профиль: хранилище недоступно или запись отклонена. Значения в профиле не подтверждены.',
      });
    }
  };

  return (
    <section
      data-manual-bb-weights=""
      aria-label="Калибровка весов по реальным весам"
      style={{
        ...CARD,
        padding: 10,
        borderLeft: `3px solid ${ACCENT}`,
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <button
        type="button"
        data-manual-bb-weights-toggle=""
        aria-expanded={open}
        aria-label="Калибровка весов по реальным весам"
        onClick={toggleOpen}
        style={{
          width: '100%',
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '8px 4px',
          background: 'none',
          border: 'none',
          color: 'var(--text, #fff)',
          cursor: 'pointer',
          fontFamily: 'inherit',
          textAlign: 'left',
          boxSizing: 'border-box',
        }}
      >
        <span aria-hidden style={{ fontSize: 16 }}>
          ⚖️
        </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: ACCENT, minWidth: 0, overflowWrap: 'anywhere' }}>
          Калибровка весов по реальным весам
        </span>
        <span aria-hidden style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>
          {open ? '▾' : '▸'}
        </span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, paddingTop: 4 }}>
          <div
            data-manual-bb-weights-hint=""
            style={{ fontSize: 10.5, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}
          >
            Справочный вес — максимум по всем неделям; прогрессия между неделями сохраняется; pct/bodyweight/0 кг не
            масштабируются. Введённый вес становится новым максимумом упражнения. Запись в профиль (workMaxByExercise) —
            только по кнопке «Сохранить в профиль»; текущая программа не пересобирается.
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
            <button
              type="button"
              data-manual-bb-weights-apply=""
              aria-label="Применить реальные веса к программе"
              disabled={filled === 0}
              onClick={handleApply}
              style={{
                ...BTN,
                minHeight: 44,
                flex: '1 1 180px',
                padding: '10px 12px',
                fontSize: 12,
                borderRadius: 10,
                boxSizing: 'border-box',
                ...(filled === 0 ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              ⚖️ Применить реальные веса
            </button>
            <button
              type="button"
              data-manual-bb-weights-profile-save=""
              aria-label="Сохранить введённые веса в профиль (максимумы упражнений по id каталога)"
              disabled={profileSaveCount === 0}
              onClick={handleSaveToProfile}
              style={{
                ...BTN_GHOST,
                minHeight: 44,
                flex: '1 1 160px',
                padding: '10px 12px',
                fontSize: 12,
                borderRadius: 10,
                boxSizing: 'border-box',
                ...(profileSaveCount === 0 ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              💾 Сохранить в профиль
            </button>
            <button
              type="button"
              data-manual-bb-weights-diary=""
              aria-label="Подставить веса из дневника тренировок"
              disabled={diaryMatches === 0}
              onClick={handleSeedFromDiary}
              style={{
                ...BTN_GHOST,
                minHeight: 44,
                flex: '1 1 140px',
                padding: '10px 12px',
                fontSize: 12,
                borderRadius: 10,
                boxSizing: 'border-box',
                ...(diaryMatches === 0 ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              ⚡ Из дневника ({diaryMatches})
            </button>
            <button
              type="button"
              data-manual-bb-weights-reset=""
              aria-label="Сбросить введённые веса"
              disabled={!hasAnyField}
              onClick={handleReset}
              style={{
                ...BTN_GHOST,
                minHeight: 44,
                flex: '1 1 120px',
                padding: '10px 12px',
                fontSize: 12,
                borderRadius: 10,
                boxSizing: 'border-box',
                ...(!hasAnyField ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              ⟲ Сбросить поля
            </button>
          </div>

          <div
            data-manual-bb-weights-profile-hint=""
            style={{
              fontSize: 10,
              color: profileSaveCount > 0 ? DIM : 'var(--warning, #ffa502)',
              lineHeight: 1.45,
              overflowWrap: 'anywhere',
            }}
          >
            {profileSaveCount > 0
              ? `В профиль будет сохранено упражнений: ${profileSaveCount} (id каталога, будущие сборки ББ-авто).`
              : 'Нет упражнений с id каталога и заполненных весов — сохранять в профиль нечего.'}
          </div>

          {filled === 0 && (
            <div style={{ fontSize: 10.5, color: 'var(--warning, #ffa502)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              Введите хотя бы один фактический вес (кг), чтобы пересчитать нагрузку.
            </div>
          )}

          {status && (
            <div
              role={status.tone === 'ok' || status.tone === 'info' ? 'status' : 'alert'}
              data-manual-bb-weights-status={status.tone}
              style={{
                ...STATUS_STYLE[status.tone],
                fontSize: 10,
                lineHeight: 1.45,
                borderRadius: 8,
                padding: '6px 8px',
                overflowWrap: 'anywhere',
              }}
            >
              {status.text}
            </div>
          )}

          {groups.length === 0 ? (
            <div style={{ fontSize: 11, color: DIM }}>В неделях нет упражнений для калибровки.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              {groups.map((g) => {
                const collapsed = !!collapsedGroups[g.muscle];
                const gFilled = g.items.filter((e) => e.actualWeight != null && e.actualWeight > 0).length;
                return (
                  <div
                    key={g.muscle}
                    data-manual-bb-weights-group={g.muscle}
                    style={{
                      borderRadius: 10,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: 'var(--surface-2, #181d26)',
                      minWidth: 0,
                      boxSizing: 'border-box',
                    }}
                  >
                    <button
                      type="button"
                      data-manual-bb-weights-group-toggle={g.muscle}
                      aria-expanded={!collapsed}
                      onClick={() => setCollapsedGroups((prev) => ({ ...prev, [g.muscle]: !collapsed }))}
                      style={{
                        width: '100%',
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        padding: '8px 10px',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text, #fff)',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        textAlign: 'left',
                        boxSizing: 'border-box',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: ACCENT,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {muscleLabel(g.muscle)}
                      </span>
                      <span style={{ fontSize: 10, color: DIM }}>
                        {gFilled}/{g.items.length} {collapsed ? '▸' : '▾'}
                      </span>
                    </button>
                    {!collapsed && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, minWidth: 0 }}>
                        {g.items.map((e: PlanWeightEntry) => {
                          const val = e.actualWeight;
                          return (
                            <div
                              key={e.name}
                              data-manual-bb-weight-row={e.name}
                              style={{
                                background: 'var(--surface-2, #181d26)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                borderRadius: 8,
                                padding: '8px 10px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                                minWidth: 0,
                                boxSizing: 'border-box',
                              }}
                            >
                              <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: 'var(--text, #fff)',
                                    overflowWrap: 'anywhere',
                                  }}
                                >
                                  {e.name}
                                </div>
                                <div style={{ fontSize: 10, color: DIM, overflowWrap: 'anywhere' }}>
                                  {e.role === 'primary' ? 'Основное' : 'Добивка'} · план {e.referenceWeight} кг
                                  {val != null && val > 0 ? ` · введено ${val} кг` : ''}
                                </div>
                              </div>
                              <WeightInput
                                value={val}
                                placeholder={String(e.referenceWeight)}
                                ariaLabel={`Реальный вес для ${e.name}, кг`}
                                dataAttr={e.name}
                                onCommit={(v) => setActuals((prev) => ({ ...prev, [e.name]: v }))}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default BbWeightCalibrationCard;
