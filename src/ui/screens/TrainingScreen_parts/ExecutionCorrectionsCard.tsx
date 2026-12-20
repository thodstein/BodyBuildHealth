/**
 * ExecutionCorrectionsCard.tsx — PROF-коррекции выполнения (темп/ROM/техника) для ручного ББ/hybrid.
 *
 * Сворачиваемая секция (по умолчанию свёрнута, кнопка-заголовок 44px, aria-expanded).
 * Выбор упражнения (или «Все упражнения» — legacy без цели, с явным предупреждением),
 * типа коррекции, значения и области (все недели / неделя N); применение через
 * `applyExecutionCorrectionsToUserWeeks` + `onChange`. Legacy-коррекция из
 * ББ-диагностики без цели требует подтверждения повторным кликом. Повтор не дублирует маркер.
 * ROM выставляет структурные флаги pauseSeconds (по умолчанию 1 с; существующее значение
 * сохраняется) / stretchPhase=true (пробрасываются в RuntimeExercise) + маркер в comment и
 * cue в technique; плеер (SRCBB) — внешняя зона.
 */
import React, { useState } from 'react';
import type { UserWeek } from '../../../engines/user-program/user-program.types';
import type { ExecutionCorrection } from '../../../engines/bb/bb-execution-corrections.engine';
import {
  applyExecutionCorrectionsToUserWeeks,
  loadStoredExecutionCorrections,
} from '../../../engines/manual-constructor/manual-bb-corrections.engine';
import { catalogIdByName } from '../../../engines/manual-constructor/manual-bb-shared';
import { ACCENT, ACCENT_LINE, ACCENT_SOFT, BTN, BTN_GHOST, CARD, DIM, IN } from './training-ui';

type Tone = 'ok' | 'info' | 'warning' | 'error';
type CorrType = 'modifyTempo' | 'modifyROM' | 'modifyExecution';

const STATUS_STYLE: Record<Tone, React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'rgba(0,230,138,0.08)', border: '1px solid rgba(0,230,138,0.25)' },
  info: { color: '#93c5fd', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.28)' },
  warning: { color: '#fbbf24', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

const TYPE_CHIPS: Array<{ id: CorrType; label: string }> = [
  { id: 'modifyTempo', label: 'Темп' },
  { id: 'modifyROM', label: 'Амплитуда (ROM)' },
  { id: 'modifyExecution', label: 'Техника (cues)' },
];

const PLACEHOLDER: Record<CorrType, string> = {
  modifyTempo: '3-1-1-0',
  modifyROM: 'пауза 1с в растянутой',
  modifyExecution: 'локти под 45°, пауза внизу',
};

function chipStyle(active: boolean): React.CSSProperties {
  return {
    minHeight: 44,
    padding: '8px 12px',
    borderRadius: 10,
    border: active ? `1px solid ${ACCENT_LINE}` : '1px solid var(--border, rgba(255,255,255,0.1))',
    background: active ? ACCENT_SOFT : 'var(--surface-subtle, rgba(255,255,255,0.04))',
    color: active ? ACCENT : 'var(--text, #fff)',
    fontSize: 11,
    fontWeight: active ? 800 : 600,
    cursor: 'pointer',
    fontFamily: 'inherit',
    boxSizing: 'border-box',
    maxWidth: '100%',
    overflowWrap: 'anywhere',
    textAlign: 'center',
  };
}

function collectExerciseNames(weeks: UserWeek[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of weeks || []) {
    for (const s of w?.sessions || []) {
      for (const b of s?.blocks || []) {
        const raw = String(b?.exerciseName || '').trim();
        if (!raw) continue;
        const key = raw.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(raw);
      }
    }
  }
  return out;
}

function storedTypeLabel(type: string): string {
  const t = String(type || '').toLowerCase();
  if (t === 'modifytempo') return 'Темп';
  if (t === 'modifyrom') return 'ROM';
  if (t === 'modifyexecution') return 'Техника';
  return type || 'Коррекция';
}

function storedValueLabel(c: ExecutionCorrection): string {
  if (c.tempo) return String(c.tempo);
  if (c.rom) return String(c.rom);
  if (Array.isArray(c.execCues))
    return c.execCues
      .slice(0, 2)
      .map((x) => String(x))
      .join(' · ');
  return '';
}

export interface ExecutionCorrectionsCardProps {
  weeks: UserWeek[];
  onChange: (weeks: UserWeek[]) => void;
  showToast?: (msg: string) => void;
}

export const ExecutionCorrectionsCard: React.FC<ExecutionCorrectionsCardProps> = ({ weeks, onChange, showToast }) => {
  const [open, setOpen] = useState(false);
  const [targetMode, setTargetMode] = useState<'exercise' | 'all'>('exercise');
  const [selectedExercise, setSelectedExercise] = useState<string | null>(null);
  const [corrType, setCorrType] = useState<CorrType>('modifyTempo');
  const [value, setValue] = useState('');
  const [scopeWeek, setScopeWeek] = useState<number | 'all'>('all');
  const [status, setStatus] = useState<{ tone: Tone; text: string } | null>(null);
  const [stored, setStored] = useState<ExecutionCorrection[]>(() => loadStoredExecutionCorrections());
  const [showStored, setShowStored] = useState(false);
  /** Ключ legacy-коррекции без цели, ожидающей подтверждения «ко всем упражнениям». */
  const [pendingStoredConfirm, setPendingStoredConfirm] = useState<string | null>(null);

  const safeWeeks = Array.isArray(weeks) ? weeks : [];
  const names = collectExerciseNames(safeWeeks);
  const activeExercise =
    targetMode === 'exercise'
      ? selectedExercise && names.includes(selectedExercise)
        ? selectedExercise
        : (names[0] ?? null)
      : null;
  const canApply = names.length > 0;

  const toggleOpen = () => {
    if (!open) setStored(loadStoredExecutionCorrections());
    setPendingStoredConfirm(null);
    setOpen(!open);
  };

  const buildCorrection = (): ExecutionCorrection | null => {
    const val = value.trim();
    const base: ExecutionCorrection = { type: corrType };
    if (corrType === 'modifyTempo') {
      if (!val) return null;
      base.tempo = val;
    } else if (corrType === 'modifyROM') {
      if (val) base.rom = val;
    } else {
      const cues = val
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 2);
      if (cues.length === 0) return null;
      base.execCues = cues;
    }
    if (targetMode === 'exercise' && activeExercise) {
      base.targetName = activeExercise;
      base.targetId = catalogIdByName(activeExercise);
    }
    return base;
  };

  const handleApply = () => {
    setPendingStoredConfirm(null);
    const corr = buildCorrection();
    if (!corr) {
      setStatus({
        tone: 'warning',
        text: '⚠ Укажите значение коррекции: темп (например 3-1-1-0), подпись амплитуды или cues через запятую (до 2).',
      });
      return;
    }
    try {
      const res = applyExecutionCorrectionsToUserWeeks(safeWeeks, [corr], {
        weekOnly: scopeWeek === 'all' ? undefined : scopeWeek,
      });
      if (res.touched > 0) {
        onChange(res.weeks);
        const text = `✅ Затронуто упражнений: ${res.touched}${res.applied.length ? ` (${res.applied.join(', ')})` : ''}.${
          corr.type === 'modifyROM'
            ? ' ROM: структурный флаг (pauseSeconds/stretchPhase) паузы в растянутой фазе (по умолчанию 1 с; существующее значение pauseSeconds сохраняется) + подсказка в технике.'
            : ''
        }`;
        setStatus({ tone: 'ok', text });
        showToast?.(text);
      } else {
        setStatus({
          tone: 'info',
          text: 'Изменений нет: коррекция уже применена или упражнение не найдено в выбранной области.',
        });
      }
    } catch {
      setStatus({ tone: 'error', text: '⚠ Не удалось применить коррекцию выполнения.' });
    }
  };

  const applyStoredCorrection = (c: ExecutionCorrection, idx: number) => {
    const hasTarget = Boolean(String(c.targetId || '').trim() || String(c.targetName || '').trim());
    const pendingKey = `${idx}:${JSON.stringify(c)}`;
    if (!hasTarget && pendingStoredConfirm !== pendingKey) {
      // Legacy-коррекция без цели: первый клик только предупреждает и просит подтверждение,
      // чтобы не применить её молча ко всем упражнениям области.
      setPendingStoredConfirm(pendingKey);
      setTargetMode('all');
      setStatus({
        tone: 'warning',
        text: '⚠ Коррекция без цели применится ко всем упражнениям выбранной области. Нажмите коррекцию ещё раз для подтверждения.',
      });
      return;
    }
    setPendingStoredConfirm(null);
    try {
      const res = applyExecutionCorrectionsToUserWeeks(safeWeeks, [c], {
        weekOnly: scopeWeek === 'all' ? undefined : scopeWeek,
      });
      if (res.touched > 0) {
        onChange(res.weeks);
        const target = c.targetName || c.targetId ? ` → ${String(c.targetName || c.targetId)}` : ' (все упражнения)';
        const isRom = String(c.type || '').toLowerCase() === 'modifyrom';
        const text = `✅ Из ББ-диагностики применено: ${storedTypeLabel(String(c.type || ''))}${
          isRom
            ? ' (структурный флаг pauseSeconds/stretchPhase: пауза по умолчанию 1 с в растянутой; существующее значение pauseSeconds сохраняется)'
            : ''
        }${target}; затронуто упражнений: ${res.touched}.`;
        setStatus({ tone: 'ok', text });
        showToast?.(text);
      } else {
        setStatus({
          tone: 'info',
          text: 'Коррекция из ББ-диагностики не дала изменений (уже применена или цель не найдена).',
        });
      }
    } catch {
      setStatus({ tone: 'error', text: '⚠ Не удалось применить сохранённую коррекцию.' });
    }
  };

  return (
    <section
      data-manual-bb-correction=""
      aria-label="Коррекции выполнения (темп, амплитуда, техника)"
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
        data-manual-bb-correction-toggle=""
        aria-expanded={open}
        aria-label="Коррекции выполнения (темп, амплитуда, техника)"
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
          🧬
        </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: ACCENT, minWidth: 0, overflowWrap: 'anywhere' }}>
          Коррекции выполнения (темп / ROM / техника)
        </span>
        <span aria-hidden style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>
          {open ? '▾' : '▸'}
        </span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, paddingTop: 4 }}>
          <div style={{ fontSize: 10.5, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
            Коррекция меняет темп, технику и комментарий выбранных блоков. Раньше ROM был без структурного флага
            паузы/растяжения — теперь ROM выставляет структурный флаг паузы в растянутой фазе (по умолчанию
            pauseSeconds=1, stretchPhase=true; существующее значение pauseSeconds сохраняется) для рантайма и подсказку
            в технике. Повторное применение не дублирует маркер.
          </div>

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>Упражнение</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            <button
              type="button"
              data-manual-bb-correction-ex="__all__"
              aria-pressed={targetMode === 'all'}
              onClick={() => {
                setPendingStoredConfirm(null);
                setTargetMode('all');
              }}
              style={chipStyle(targetMode === 'all')}
            >
              Все упражнения
            </button>
            {names.map((name) => {
              const active = targetMode === 'exercise' && activeExercise === name;
              return (
                <button
                  key={name}
                  type="button"
                  data-manual-bb-correction-ex={name}
                  aria-pressed={active}
                  onClick={() => {
                    setPendingStoredConfirm(null);
                    setTargetMode('exercise');
                    setSelectedExercise(name);
                  }}
                  style={chipStyle(active)}
                >
                  {name}
                </button>
              );
            })}
          </div>

          {targetMode === 'all' && pendingStoredConfirm === null && (
            <div
              role="alert"
              data-manual-bb-correction-allwarning=""
              style={{
                ...STATUS_STYLE.warning,
                fontSize: 10,
                lineHeight: 1.45,
                borderRadius: 8,
                padding: '6px 8px',
                overflowWrap: 'anywhere',
              }}
            >
              ⚠ Цель не выбрана: коррекция применится ко ВСЕМ упражнениям выбранной области.
            </div>
          )}

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>Тип коррекции</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            {TYPE_CHIPS.map((t) => (
              <button
                key={t.id}
                type="button"
                data-manual-bb-correction-type={t.id}
                aria-pressed={corrType === t.id}
                onClick={() => {
                  setPendingStoredConfirm(null);
                  setCorrType(t.id);
                }}
                style={chipStyle(corrType === t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>
            Значение{' '}
            {corrType === 'modifyTempo'
              ? '(темп, напр. 3-1-1-0)'
              : corrType === 'modifyROM'
                ? '(подпись ROM; пусто = пауза по умолчанию 1 с в растянутой + структурный флаг pauseSeconds/stretchPhase; существующее значение pauseSeconds сохраняется)'
                : '(cues через запятую, первые 2)'}
          </div>
          <input
            type="text"
            data-manual-bb-correction-value=""
            aria-label="Значение коррекции выполнения"
            value={value}
            placeholder={PLACEHOLDER[corrType]}
            onChange={(e) => {
              setPendingStoredConfirm(null);
              setValue(e.target.value);
            }}
            style={{ ...IN, minHeight: 44, width: '100%', boxSizing: 'border-box', minWidth: 0 }}
          />

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>Область</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            <button
              type="button"
              data-manual-bb-correction-week="all"
              aria-pressed={scopeWeek === 'all'}
              onClick={() => {
                setPendingStoredConfirm(null);
                setScopeWeek('all');
              }}
              style={chipStyle(scopeWeek === 'all')}
            >
              Все недели
            </button>
            {safeWeeks.map((w) => {
              const active = scopeWeek === w.week;
              return (
                <button
                  key={w.week}
                  type="button"
                  data-manual-bb-correction-week={String(w.week)}
                  aria-pressed={active}
                  onClick={() => {
                    setPendingStoredConfirm(null);
                    setScopeWeek(w.week);
                  }}
                  style={chipStyle(active)}
                >
                  Неделя {w.week}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-manual-bb-correction-apply=""
            aria-label="Применить коррекцию выполнения"
            disabled={!canApply}
            onClick={handleApply}
            style={{
              ...BTN,
              minHeight: 44,
              padding: '10px 12px',
              fontSize: 12,
              borderRadius: 10,
              width: '100%',
              boxSizing: 'border-box',
              ...(!canApply ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
            }}
          >
            Применить коррекцию
          </button>

          {stored.length > 0 && (
            <>
              <button
                type="button"
                data-manual-bb-correction-import=""
                aria-expanded={showStored}
                onClick={() => {
                  setPendingStoredConfirm(null);
                  setShowStored((v) => !v);
                }}
                style={{
                  ...BTN_GHOST,
                  minHeight: 44,
                  padding: '10px 12px',
                  fontSize: 12,
                  borderRadius: 10,
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              >
                Взять из ББ-диагностики ({stored.length})
              </button>
              {showStored && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  {stored.slice(-8).map((c, idx) => {
                    const val = storedValueLabel(c);
                    const target = String(c.targetName || c.targetId || 'все упражнения');
                    return (
                      <button
                        key={`${String(c.type)}-${idx}`}
                        type="button"
                        data-manual-bb-correction-stored={String(idx)}
                        aria-label={`Применить коррекцию из ББ-диагностики: ${storedTypeLabel(String(c.type || ''))} ${target}`}
                        onClick={() => applyStoredCorrection(c, idx)}
                        style={{ ...chipStyle(false), textAlign: 'left', width: '100%' }}
                      >
                        {storedTypeLabel(String(c.type || ''))}
                        {val ? `: ${val}` : ''} · {target}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {status && (
            <div
              role={status.tone === 'ok' || status.tone === 'info' ? 'status' : 'alert'}
              data-manual-bb-correction-status={status.tone}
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
        </div>
      )}
    </section>
  );
};

export default ExecutionCorrectionsCard;
