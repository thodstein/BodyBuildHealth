/** StudioKidneyPeriExtras.tsx — дополнительные карточки студий почек,
 * пери-воркаутного питания и добавок: сетка KDIGO, «Что-если», подсказки
 * приёмов и таймлайн добавок.
 *
 * Только представление: ячейки, строки, подсказки и таймлайн приходят готовыми
 * пропсами (структурные типы ниже), расчётов и импортов движков нет.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit, классы
 * `.tstudio-kidney-*`, `.tstudio-peri-*`, `.tstudio-supp-*`, токены темы,
 * 44px-цели, без нативных select/checkbox и без цветовых подсказок без текста.
 */
import React from 'react';
import { Note, StageTitle, StatusTag, Stepper } from './StudioKit';
import { ExplainButton } from './StudioExplainSheet';
import './TrainingStudio.css';
import './StudioKidneyPeriExtras.css';

const DASH = '—';

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function finiteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (!finiteNumber(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function textOrDash(v: string | null | undefined): string {
  return typeof v === 'string' && v.trim() ? v.trim() : DASH;
}

/* ── Сетка KDIGO: СКФ × альбуминурия ───────────────────────────────────── */

type KidneyRisk = 'low' | 'moderate' | 'high' | 'very_high' | 'unknown';

const GFR_CATEGORIES = ['G1', 'G2', 'G3', 'G4', 'G5'] as const;
const ALBUMINURIA_CATEGORIES = ['A1', 'A2', 'A3'] as const;

const KIDNEY_RISK_LABEL_RU: Record<KidneyRisk, string> = {
  low: 'низкий',
  moderate: 'умеренный',
  high: 'высокий',
  very_high: 'очень высокий',
  unknown: 'нет данных',
};

function normalizeKidneyRisk(risk: unknown): KidneyRisk {
  switch (risk) {
    case 'low':
    case 'moderate':
    case 'high':
    case 'very_high':
    case 'unknown':
      return risk;
    default:
      return 'unknown';
  }
}

export interface KidneyHeatmapProps {
  cells: {
    gfrCategory: string;
    albuminuria: string;
    label: string;
    risk: 'low' | 'moderate' | 'high' | 'very_high' | 'unknown';
    active: boolean;
  }[];
  gfrLabel?: string;
  albuminuriaLabel?: string;
}

export const KidneyHeatmap: React.FC<KidneyHeatmapProps> = ({ cells, gfrLabel, albuminuriaLabel }) => {
  const list = Array.isArray(cells) ? cells : [];
  const byKey = new Map<string, (typeof list)[number]>();
  for (const cell of list) {
    if (!cell || typeof cell !== 'object') continue;
    const gfr = String(cell.gfrCategory ?? '')
      .trim()
      .toUpperCase();
    const albuminuria = String(cell.albuminuria ?? '')
      .trim()
      .toUpperCase();
    if (!gfr || !albuminuria) continue;
    const key = `${gfr}|${albuminuria}`;
    if (!byKey.has(key)) byKey.set(key, cell);
  }

  const gfrText = textOrDash(gfrLabel) === DASH ? 'СКФ' : (gfrLabel as string).trim();
  const albuminuriaText = textOrDash(albuminuriaLabel) === DASH ? 'Альбуминурия' : (albuminuriaLabel as string).trim();
  // Если движок отдаёт расширенные категории KDIGO (G3a/G3b), показываем их
  // отдельными строками; иначе — стандартные 5 строк (совместимость с тестами/старыми данными).
  const rawGfr: string[] = [];
  for (const cell of list) {
    if (!cell || typeof cell !== 'object') continue;
    const raw = String(cell.gfrCategory ?? '').trim();
    if (raw && !rawGfr.some((x) => x.toUpperCase() === raw.toUpperCase())) rawGfr.push(raw);
  }
  const order = ['G1', 'G2', 'G3', 'G3a', 'G3b', 'G4', 'G5'];
  const gfrRows: readonly string[] =
    rawGfr.length > 0 ? order.filter((o) => rawGfr.some((r) => r.toUpperCase() === o.toUpperCase())) : GFR_CATEGORIES;

  return (
    <section className="tstudio-kidney" aria-label="Сетка KDIGO: СКФ и альбуминурия">
      <div className="tstudio-kidney-wrap">
        <table className="tstudio-kidney-grid" aria-label={`Сетка KDIGO 2024: ${gfrText} и ${albuminuriaText}`}>
          <thead>
            <tr>
              <th scope="col" className="tstudio-kidney-corner">
                <span className="tstudio-kidney-axis">{gfrText}</span>
                <span className="tstudio-kidney-axis tstudio-kidney-axis-sub">{albuminuriaText}</span>
              </th>
              {ALBUMINURIA_CATEGORIES.map((a) => (
                <th key={a} scope="col" className="tstudio-kidney-col">
                  {a}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gfrRows.map((g) => (
              <tr key={g}>
                <th scope="row" className="tstudio-kidney-row">
                  {g}
                </th>
                {ALBUMINURIA_CATEGORIES.map((a) => {
                  const cell = byKey.get(`${g.toUpperCase()}|${a}`);
                  const risk = normalizeKidneyRisk(cell?.risk);
                  const riskLabel = KIDNEY_RISK_LABEL_RU[risk];
                  const label = cell ? textOrDash(cell.label) : DASH;
                  const active = cell?.active === true;
                  const cellAriaLabel = `СКФ ${g}, альбуминурия ${a}: ${label}; риск: ${riskLabel}${
                    active ? '; текущее' : ''
                  }`;
                  return (
                    <td
                      key={a}
                      className="tstudio-kidney-cell"
                      data-risk={risk}
                      data-active={active ? 'true' : undefined}
                      aria-current={active ? 'true' : undefined}
                      aria-label={cellAriaLabel}
                    >
                      <span className="tstudio-kidney-cell-label">{label}</span>
                      <span className="tstudio-kidney-risk" data-risk={risk}>
                        {riskLabel}
                      </span>
                      {active ? <span className="tstudio-kidney-active">● текущее</span> : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tstudio-kidney-note">Сетка KDIGO 2024; не диагноз — интерпретация врача</p>
    </section>
  );
};

/* ── «Что-если»: ползунки-степперы и строки ориентиров ─────────────────── */

type WhatIfTone = 'ok' | 'warn' | 'danger' | 'neutral';

function normalizeWhatIfTone(tone: unknown): WhatIfTone {
  switch (tone) {
    case 'ok':
    case 'warn':
    case 'danger':
    case 'neutral':
      return tone;
    default:
      return 'neutral';
  }
}

export interface WhatIfLine {
  id: string;
  label: string;
  value: number;
  unit: string;
  note: string;
  tone: 'ok' | 'warn' | 'danger' | 'neutral';
}

export interface WhatIfSlidersProps {
  proteinGPerDay: number;
  waterMlPerDay?: number;
  weightKg?: number;
  trainingDays?: number;
  onChange: (patch: { proteinGPerDay?: number; waterMlPerDay?: number; trainingDays?: number }) => void;
  lines: WhatIfLine[];
  onExplain?: () => void;
}

export const WhatIfSliders: React.FC<WhatIfSlidersProps> = ({
  proteinGPerDay,
  waterMlPerDay,
  weightKg,
  trainingDays,
  onChange,
  lines,
  onExplain,
}) => {
  const proteinValue = finiteNumber(proteinGPerDay) ? proteinGPerDay : 0;
  const waterValue = finiteNumber(waterMlPerDay) ? waterMlPerDay : null;
  const trainingValue = finiteNumber(trainingDays) ? trainingDays : 0;
  const weightText = finiteNumber(weightKg) ? `${fmtNum(weightKg)} кг` : DASH;
  const lineList = Array.isArray(lines) ? lines : [];

  return (
    <section className="tstudio-peri-sliders" aria-label="Что-если">
      <StageTitle title="Что-если" hint="Меняйте ориентиры — строки пересчитываются без изменения плана." />

      <div className="tstudio-peri-context">
        <span className="tstudio-peri-context-label">Вес тела</span>
        <span className="tstudio-peri-context-value">{weightText}</span>
      </div>

      <div className="tstudio-peri-controls">
        <div className="tstudio-peri-control">
          <span className="tstudio-peri-control-label">Белок г/сут</span>
          <Stepper
            label="Белок г/сут"
            value={proteinValue}
            onChange={(v) => onChange({ proteinGPerDay: v })}
            min={40}
            max={400}
            step={5}
          />
          <span className="tstudio-peri-control-hint">40–400 г, шаг 5</span>
        </div>

        {waterValue !== null ? (
          <div className="tstudio-peri-control">
            <span className="tstudio-peri-control-label">Вода мл/сут</span>
            <Stepper
              label="Вода мл/сут"
              value={waterValue}
              onChange={(v) => onChange({ waterMlPerDay: v })}
              min={500}
              max={6000}
              step={100}
            />
            <span className="tstudio-peri-control-hint">500–6000 мл, шаг 100</span>
          </div>
        ) : null}

        <div className="tstudio-peri-control">
          <span className="tstudio-peri-control-label">Тренировок/нед</span>
          <Stepper
            label="Тренировок/нед"
            value={trainingValue}
            onChange={(v) => onChange({ trainingDays: v })}
            min={0}
            max={14}
            step={1}
          />
          <span className="tstudio-peri-control-hint">0–14 в неделю</span>
        </div>
      </div>

      {lineList.length === 0 ? (
        <p className="tstudio-peri-empty">Нет строк для оценки — измените параметры.</p>
      ) : (
        <ul className="tstudio-peri-lines" aria-label="Ориентиры что-если">
          {lineList.map((line, i) => {
            const tone = normalizeWhatIfTone(line?.tone);
            const label = textOrDash(line?.label);
            const unit = typeof line?.unit === 'string' ? line.unit.trim() : '';
            const valueText = finiteNumber(line?.value) ? `${fmtNum(line.value)}${unit ? ` ${unit}` : ''}` : DASH;
            const note = textOrDash(line?.note);
            return (
              <li key={line?.id || `line-${i}`} className="tstudio-peri-line" data-tone={tone}>
                <div className="tstudio-peri-line-main">
                  <span className="tstudio-peri-line-label">{label}</span>
                  <span className="tstudio-peri-line-value">{valueText}</span>
                </div>
                <div className="tstudio-peri-line-meta">
                  <StatusTag tone={tone}>{note}</StatusTag>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {onExplain ? (
        <div className="tstudio-peri-sliders-actions">
          <button type="button" className="tstudio-btn" onClick={onExplain}>
            Как считается
          </button>
        </div>
      ) : null}
    </section>
  );
};

/* ── Подсказки продуктов к пери-приёму ─────────────────────────────────── */

export interface PeriMealSuggestion {
  id: string;
  name: string;
  grams: number;
  kcal: number;
  carbsG: number;
  proteinG: number;
  reason: string;
}

export interface PeriMealSuggestionsProps {
  title: string;
  suggestions: PeriMealSuggestion[];
  onLog?: (suggestionId: string) => void;
  emptyHint?: string;
}

export const PeriMealSuggestions: React.FC<PeriMealSuggestionsProps> = ({ title, suggestions, onLog, emptyHint }) => {
  const list = Array.isArray(suggestions) ? suggestions : [];
  const titleText = textOrDash(title);
  const sectionLabel = titleText === DASH ? 'Подсказки к приёму' : titleText;
  const hintText =
    typeof emptyHint === 'string' && emptyHint.trim() ? emptyHint.trim() : 'Нет подходящих продуктов в базе';

  return (
    <section className="tstudio-peri-meals" aria-label={sectionLabel}>
      {titleText !== DASH ? <h3 className="tstudio-peri-meals-title">{titleText}</h3> : null}

      {list.length === 0 ? (
        <p className="tstudio-peri-meals-empty">{hintText}</p>
      ) : (
        <ul className="tstudio-peri-meals-list" aria-label={sectionLabel}>
          {list.map((s, i) => {
            const name = textOrDash(s?.name);
            const gramsText = finiteNumber(s?.grams) ? `${fmtNum(s.grams)} г` : DASH;
            const kcal = finiteNumber(s?.kcal) ? fmtNum(s.kcal) : DASH;
            const carbs = finiteNumber(s?.carbsG) ? fmtNum(s.carbsG) : DASH;
            const protein = finiteNumber(s?.proteinG) ? fmtNum(s.proteinG) : DASH;
            const macrosText = `${kcal} ккал · У: ${carbs} г · Б: ${protein} г`;
            const reason = textOrDash(s?.reason);
            return (
              <li key={s?.id || `suggestion-${i}`} className="tstudio-peri-suggestion">
                <div className="tstudio-peri-suggestion-body">
                  <div className="tstudio-peri-suggestion-head">
                    <h4 className="tstudio-peri-suggestion-name">{name}</h4>
                    <span className="tstudio-peri-suggestion-grams">{gramsText}</span>
                  </div>
                  <p className="tstudio-peri-suggestion-macros">{macrosText}</p>
                  <p className="tstudio-peri-suggestion-reason">{reason}</p>
                </div>
                {onLog ? (
                  <button type="button" className="tstudio-btn tstudio-peri-suggestion-log" onClick={() => onLog(s.id)}>
                    Записать
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <div className="tstudio-row">
        <ExplainButton topic="peri_pre_post" label="Как считаются порции" />
      </div>
    </section>
  );
};

/* ── Таймлайн добавок и кофеина ────────────────────────────────────────── */

export interface SupplementTimelineItem {
  id: string;
  name: string;
  dose: string;
  note: string;
  source?: string;
  caffeineMg?: number;
}

export interface SupplementTimelineSlot {
  id: string;
  label: string;
  items: SupplementTimelineItem[];
}

export interface SupplementTimelineResult {
  slots: SupplementTimelineSlot[];
  totalCaffeineMg: number;
  caffeineWarning: string | null;
  notes: string[];
}

export interface SupplementTimelineProps {
  result: SupplementTimelineResult;
}

export const SupplementTimeline: React.FC<SupplementTimelineProps> = ({ result }) => {
  const slots = Array.isArray(result?.slots) ? result.slots : [];
  const notes = Array.isArray(result?.notes)
    ? result.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    : [];
  const warning =
    typeof result?.caffeineWarning === 'string' && result.caffeineWarning.trim() ? result.caffeineWarning.trim() : null;
  const totalText = `Всего кофеина: ${fmtNum(result?.totalCaffeineMg)} мг`;
  const hasAnyItems = slots.some((slot) => Array.isArray(slot?.items) && slot.items.length > 0);

  return (
    <section className="tstudio-supp-timeline" aria-label="Таймлайн добавок">
      <div className="tstudio-row">
        <ExplainButton topic="supplement_dose" label="Откуда дозы и предупреждения" />
      </div>

      {slots.length === 0 || !hasAnyItems ? (
        <p className="tstudio-supp-empty">Таймлайн пуст — выберите добавки</p>
      ) : (
        <ol className="tstudio-supp-slots">
          {slots.map((slot, slotIndex) => {
            const items = Array.isArray(slot?.items) ? slot.items : [];
            const slotLabel = textOrDash(slot?.label);
            return (
              <li key={slot?.id || `slot-${slotIndex}`} className="tstudio-supp-slot">
                <h3 className="tstudio-supp-slot-label">{slotLabel}</h3>
                {items.length === 0 ? (
                  <p className="tstudio-supp-slot-empty">Нет добавок в этом слоте</p>
                ) : (
                  <ul className="tstudio-supp-items">
                    {items.map((item, itemIndex) => {
                      const caffeineText = finiteNumber(item?.caffeineMg) ? `${fmtNum(item.caffeineMg)} мг` : null;
                      const source = typeof item?.source === 'string' ? item.source.trim() : '';
                      const note = textOrDash(item?.note);
                      return (
                        <li key={item?.id || `item-${itemIndex}`} className="tstudio-supp-item">
                          <div className="tstudio-supp-item-head">
                            <span className="tstudio-supp-item-name">{textOrDash(item?.name)}</span>
                            <span className="tstudio-supp-item-dose">{textOrDash(item?.dose)}</span>
                          </div>
                          <p className="tstudio-supp-item-note">{note}</p>
                          {caffeineText !== null || source ? (
                            <div className="tstudio-supp-item-meta">
                              {caffeineText !== null ? (
                                <span className="tstudio-supp-item-caffeine">
                                  Кофеин: <span className="tstudio-supp-item-caffeine-v">{caffeineText}</span>
                                </span>
                              ) : null}
                              {source ? (
                                <span className="tstudio-supp-item-source">
                                  Источник: <span className="tstudio-supp-item-source-v">{source}</span>
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <p className="tstudio-supp-total">{totalText}</p>

      {warning ? <Note tone="warn">{warning}</Note> : null}

      {notes.length > 0 ? (
        <ul className="tstudio-supp-notes" aria-label="Примечания к таймлайну">
          {notes.map((note, i) => (
            <li key={i} className="tstudio-supp-note">
              {note.trim()}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
};
