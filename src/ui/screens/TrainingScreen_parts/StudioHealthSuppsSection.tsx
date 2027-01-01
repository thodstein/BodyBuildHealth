/**
 * StudioHealthSuppsSection.tsx — раздел «БАД и препараты» студии «Здоровье» (HS-волна 1 + R-SUPPS / HS-2).
 *
 * S1 «Подбор БАД»: движки supplement-finder/supplement-optimizer (только БАД).
 * S2 «Мой стек»: he_health_stack_v1 + отметки he_health_stack_log_v1, слоты, приверженность, запас, стоимость.
 * S3 «Конфликты и синергии»: матрица «мой стек × стек» по базам проекта (`supp-interactions.engine.ts`).
 * S4 «Покрытие дефицитов»: `SuppCoverageMatrix` по анализам и дневнику питания.
 * S6 «Точечно по анализам»: tier-рекомендации `computeTierAdjustments` как есть (ориентир, не назначение).
 * S5 «Точечные расчёты»: те же 6 инструментов поддержки (`SupportCalcToolsHub`:
 * биодоступность, доза, синергия, тайминг, аналоги, паспорт вещества), что и в
 * «БАДах», без копирования кода. Кнопка «Калькулятор поддержки» в шапке хаба через
 * `onNavigate('support-calculator')` открывает главный AutoCalculator в Support.
 */
import React, { useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { localIsoDate } from '../../../core/local-date';
import { SupportCalcToolsHub } from '../SupportScreen_parts/SupportCalcToolsHub';
import { readFlatLabs } from '../../../engines/lab-flat';
import {
  analyzeStackInteractions,
  canonicalStackId,
  resolveCatalogIdByName,
  stackSubstanceName,
  STACK_INTERACTION_KIND_LABELS,
  STACK_INTERACTION_SEVERITY_LABELS,
  type StackInteractionKind,
  type StackInteractionSeverity,
} from '../../../engines/studios/supp-interactions.engine';
import {
  addStackItem,
  readHealthStack,
  readStackLog,
  removeStackItem,
  scheduleStackView,
  stackAdherence,
  stackMonthlyCost,
  stackSupplyStatus,
  takeStackItem,
  unmarkStackItem,
  updateStackItem,
  STACK_SLOT_LABELS,
  STACK_SUPPLY_LABELS,
  STACK_TIMINGS,
  type HealthStack,
  type HealthStackItem,
  type HealthStackLog,
  type NewStackItemInput,
  type StackSupplyState,
  type StackTimingSlot,
} from '../../../engines/studios/supp-stack-view';
import {
  computeTierAdjustments,
  type TierAddSub,
  type TierAdjustmentResult,
  type TierNutritionTip,
  type TierTitration,
} from '../../../data/lab-tier-recommendations';
import { LAB_TIERS, getTierLabel, tierMarkerKey, type Tier } from '../../../data/lab-tier-ranges';
import { StudioHealthSuppsFinder } from './StudioHealthSuppsFinder';
import { SuppCoverageMatrix } from './SuppCoverageMatrix';
import {
  ActionRow,
  EmptyState,
  Field,
  LedgerTable,
  MetricFigure,
  Note,
  StageTitle,
  StatusTag,
  Worksheet,
  type LedgerColumn,
} from './StudioKit';
import './StudioHealthSuppsExtras.css';

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';
type TierSummaryRow = TierAdjustmentResult['tierSummary'][number];

export interface StudioHealthSuppsSectionProps {
  onNavigate?: (tab: string) => void;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function timingLabelList(timing: StackTimingSlot[]): string {
  const list = Array.isArray(timing) ? timing : [];
  const ordered = STACK_TIMINGS.filter((t) => list.includes(t));
  return ordered.map((t) => STACK_SLOT_LABELS[t]).join(', ');
}

function supplyTone(status: StackSupplyState): Tone {
  if (status === 'ok') return 'ok';
  if (status === 'ending') return 'warn';
  if (status === 'overdue') return 'danger';
  return 'neutral';
}

function interactionTone(kind: StackInteractionKind): Tone {
  if (kind === 'conflict') return 'danger';
  if (kind === 'caution') return 'warn';
  if (kind === 'synergy') return 'ok';
  return 'neutral';
}

function severityTone(severity: StackInteractionSeverity): Tone {
  if (severity === 'high') return 'danger';
  if (severity === 'moderate') return 'warn';
  return 'neutral';
}

function tierTone(tier: Tier): Tone {
  if (tier >= 3) return 'danger';
  if (tier === 2) return 'warn';
  return 'signal';
}

function markerTitle(marker: string): string {
  const def = LAB_TIERS[tierMarkerKey(marker)];
  return def?.label || marker;
}

export const StudioHealthSuppsSection: React.FC<StudioHealthSuppsSectionProps> = ({ onNavigate }) => {
  const linked = useDataLink();
  const settings = linked.profile?.settings as
    { pharma?: { phase?: string }; personal?: Record<string, unknown> } | undefined;
  const phase = String(settings?.pharma?.phase || '');
  const personal: Record<string, unknown> = settings?.personal || {};
  const sex: 'male' | 'female' = personal.sex === 'female' ? 'female' : 'male';
  const ageNum = Number(personal.age);
  const age = Number.isFinite(ageNum) && ageNum > 0 ? ageNum : undefined;
  const today = localIsoDate();

  const [stack, setStack] = useState<HealthStack>(() => readHealthStack());
  const [log, setLog] = useState<HealthStackLog>(() => readStackLog());
  const [stackMsg, setStackMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [addName, setAddName] = useState('');
  const [addDose, setAddDose] = useState('');
  const [addTiming, setAddTiming] = useState<StackTimingSlot[]>(['day']);
  const [addDaysLeft, setAddDaysLeft] = useState('');
  const [addDosesLeft, setAddDosesLeft] = useState('');
  const [addDosesPerDay, setAddDosesPerDay] = useState('1');
  const [addPrice, setAddPrice] = useState('');
  const [addPills, setAddPills] = useState('');

  const supply = useMemo(() => stackSupplyStatus(stack.items), [stack.items]);
  const supplyById = useMemo(() => new Map(supply.map((row) => [row.id, row] as const)), [supply]);
  const schedule = useMemo(() => scheduleStackView(stack.items), [stack.items]);
  const adherence = useMemo(() => stackAdherence(stack.items, log), [stack.items, log]);
  const monthlyCost = useMemo(() => stackMonthlyCost(stack.items), [stack.items]);
  const overdueRows = supply.filter((row) => row.status === 'overdue');
  const endingRows = supply.filter((row) => row.status === 'ending');

  const setMessage = (kind: 'ok' | 'err', text: string) => setStackMsg({ kind, text });

  const appendFromFinder = (input: NewStackItemInput): boolean => {
    const sid = input.substanceId || input.name;
    const token = canonicalStackId(sid);
    if (token && stack.items.some((it) => canonicalStackId(it.substanceId || it.id) === token)) {
      setMessage('err', `Уже в стеке: ${input.name}`);
      return false;
    }
    const before = stack.items.length;
    const next = addStackItem({ ...input, substanceId: sid, startedAt: input.startedAt || today });
    if (next.items.length > before) {
      setStack(next);
      setMessage('ok', `Добавлено в стек: ${input.name}`);
      return true;
    }
    setMessage('err', 'Не удалось сохранить стек — проверьте доступность localStorage');
    return false;
  };

  const toggleAddTiming = (slot: StackTimingSlot) => {
    setAddTiming((prev) => {
      const next = prev.includes(slot) ? prev.filter((t) => t !== slot) : [...prev, slot];
      return STACK_TIMINGS.filter((t) => next.includes(t));
    });
  };

  const submitAddItem = () => {
    const name = addName.trim();
    if (!name) {
      setMessage('err', 'Укажите название позиции');
      return;
    }
    const substanceId = resolveCatalogIdByName(name) || name.toLowerCase().replace(/\s+/g, '_');
    const token = canonicalStackId(substanceId);
    if (token && stack.items.some((it) => canonicalStackId(it.substanceId || it.id) === token)) {
      setMessage('err', `Уже в стеке: ${name}`);
      return;
    }
    const daysLeft = parseOptionalNumber(addDaysLeft);
    const dosesLeft = parseOptionalNumber(addDosesLeft);
    const dosesPerDay = parseOptionalNumber(addDosesPerDay);
    const price = parseOptionalNumber(addPrice);
    const pills = parseOptionalNumber(addPills);
    const before = stack.items.length;
    const next = addStackItem({
      name,
      substanceId,
      doseText: addDose.trim(),
      timing: addTiming.length > 0 ? addTiming : (['day'] as StackTimingSlot[]),
      daysLeft: daysLeft == null ? null : Math.max(0, Math.trunc(daysLeft)),
      dosesLeft: dosesLeft == null ? null : Math.max(0, Math.trunc(dosesLeft)),
      dosesPerDay: dosesPerDay != null && dosesPerDay > 0 ? dosesPerDay : 1,
      pricePerPack: price != null && price >= 0 ? price : null,
      pillsPerPack: pills != null && pills > 0 ? Math.trunc(pills) : null,
      startedAt: today,
    });
    if (next.items.length > before) {
      setStack(next);
      setMessage('ok', `Добавлено в стек: ${name}`);
      setAddName('');
      setAddDose('');
      setAddTiming(['day']);
      setAddDaysLeft('');
      setAddDosesLeft('');
      setAddDosesPerDay('1');
      setAddPrice('');
      setAddPills('');
    } else {
      setMessage('err', 'Не удалось сохранить стек — проверьте доступность localStorage');
    }
  };

  const toggleTakenToday = (item: HealthStackItem) => {
    const taken = log[today]?.[item.id] === true;
    const nextLog = taken ? unmarkStackItem(item.id, today) : takeStackItem(item.id, today);
    setLog(nextLog);
    setMessage('ok', taken ? `Отметка снята: ${item.name}` : `Принято сегодня: ${item.name}`);
  };

  const replenishItem = (item: HealthStackItem) => {
    const currentDays = supplyById.get(item.id)?.daysLeft ?? null;
    const base = currentDays != null && currentDays > 0 ? currentDays : 0;
    const next = updateStackItem(item.id, { daysLeft: base + 30 });
    setStack(next);
    setMessage('ok', `Запас пополнен на 30 дней: ${item.name}`);
  };

  const removeItem = (item: HealthStackItem) => {
    const before = stack.items.length;
    const next = removeStackItem(item.id);
    if (next.items.length < before) {
      setStack(next);
      setMessage('ok', `Удалено из стека: ${item.name}`);
    } else {
      setMessage('err', 'Не удалось удалить позицию');
    }
  };

  const interactionItems = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ id: string; name: string }> = [];
    for (const item of stack.items) {
      const sid = item.substanceId || item.id;
      const token = canonicalStackId(sid) || sid;
      if (seen.has(token)) continue;
      seen.add(token);
      out.push({ id: sid, name: item.name });
    }
    return out;
  }, [stack.items]);

  const interactionReport = useMemo(
    () => analyzeStackInteractions(interactionItems.map((it) => it.id)),
    [interactionItems],
  );

  const interactionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const it of interactionItems) map.set(it.id, it.name);
    return map;
  }, [interactionItems]);

  const nameOfInteraction = (id: string) => interactionNameById.get(id) || stackSubstanceName(id);

  const interactionCellMap = useMemo(() => {
    const map = new Map<string, { kind: StackInteractionKind; severity: StackInteractionSeverity }>();
    for (const cell of interactionReport.matrix) {
      map.set(`${cell.a}\u0000${cell.b}`, { kind: cell.kind, severity: cell.severity });
    }
    return map;
  }, [interactionReport.matrix]);

  const interactionCounts = useMemo(() => {
    const out: Record<StackInteractionKind, number> = {
      conflict: 0,
      caution: 0,
      synergy: 0,
      unknown: 0,
    };
    let highConflicts = 0;
    for (const pair of interactionReport.pairs) {
      out[pair.kind] += 1;
      if (pair.kind === 'conflict' && pair.severity === 'high') highConflicts += 1;
    }
    return { ...out, highConflicts };
  }, [interactionReport.pairs]);

  const knownPairs = interactionReport.pairs.filter((pair) => pair.kind !== 'unknown');

  const matrixColumns: LedgerColumn<{ id: string; name: string }>[] = [
    {
      key: 'self',
      label: 'Мой стек',
      render: (row) => <span className="health-supps-int-mx-self">{row.name}</span>,
    },
    ...interactionItems.map((col) => ({
      key: `col-${col.id}`,
      label: <span className="health-supps-int-mx-col">{col.name}</span>,
      render: (row: { id: string; name: string }) => {
        if (row.id === col.id) return <span aria-hidden="true">—</span>;
        const cell = interactionCellMap.get(`${row.id}\u0000${col.id}`);
        if (!cell) return <span aria-hidden="true">—</span>;
        return (
          <span className="health-supps-int-mx-cell" data-kind={cell.kind}>
            <StatusTag tone={interactionTone(cell.kind)}>{STACK_INTERACTION_KIND_LABELS[cell.kind]}</StatusTag>
          </span>
        );
      },
    })),
  ];

  const latestLabPoints = useMemo(() => {
    const valid: Array<{ code: string; value: number; unit?: string; date?: string }> = [];
    for (const lab of linked.labs || []) {
      if (!lab || typeof lab !== 'object') continue;
      const code = String(lab.code || '')
        .trim()
        .toUpperCase();
      const value = Number(lab.value);
      if (!code || !Number.isFinite(value)) continue;
      const point: { code: string; value: number; unit?: string; date?: string } = { code, value };
      if (typeof lab.unit === 'string' && lab.unit.trim()) point.unit = lab.unit.trim();
      if (typeof lab.date === 'string' && lab.date.trim()) point.date = lab.date.trim();
      valid.push(point);
    }
    valid.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const byCode = new Map<string, { code: string; value: number; unit?: string; date?: string }>();
    for (const point of valid) byCode.set(point.code, point);
    return Array.from(byCode.values());
  }, [linked.labs]);

  const flatLabs = useMemo(() => readFlatLabs(latestLabPoints), [latestLabPoints]);

  const tierAdjustments = useMemo(
    () => (Object.keys(flatLabs.values).length > 0 ? computeTierAdjustments(flatLabs.values, sex) : null),
    [flatLabs, sex],
  );

  const tierSummaryColumns: LedgerColumn<TierSummaryRow>[] = [
    {
      key: 'marker',
      label: 'Маркер',
      render: (row) => (
        <span>
          <strong>{markerTitle(row.marker)}</strong> <span className="health-supps-int-src">{row.marker}</span>
        </span>
      ),
    },
    {
      key: 'value',
      label: 'Значение',
      align: 'right',
      render: (row) => <span>{row.value}</span>,
    },
    {
      key: 'tier',
      label: 'Ступень',
      render: (row) => <StatusTag tone={tierTone(row.tier)}>{getTierLabel(row.tier)}</StatusTag>,
    },
  ];

  const addSubColumns: LedgerColumn<TierAddSub>[] = [
    {
      key: 'marker',
      label: 'Маркер',
      render: (row) => <span>{markerTitle(row.marker)}</span>,
    },
    {
      key: 'substance',
      label: 'Добавка (движок)',
      render: (row) => (
        <span>
          <strong>{stackSubstanceName(row.id)}</strong> <span className="health-supps-int-src">{row.id}</span>
        </span>
      ),
    },
    {
      key: 'tier',
      label: 'Ступень',
      render: (row) => <StatusTag tone={tierTone(row.tier)}>{getTierLabel(row.tier)}</StatusTag>,
    },
    {
      key: 'why',
      label: 'Обоснование движка',
      render: (row) => (
        <span>
          {row.reason}
          {row.dose ? ` · доза движка: ${row.dose}` : ''}
        </span>
      ),
    },
  ];

  const titrationColumns: LedgerColumn<TierTitration>[] = [
    {
      key: 'marker',
      label: 'Маркер',
      render: (row) => <span>{markerTitle(row.marker)}</span>,
    },
    {
      key: 'substance',
      label: 'Вещество',
      render: (row) => (
        <span>
          <strong>{stackSubstanceName(row.id)}</strong> <span className="health-supps-int-src">{row.id}</span>
        </span>
      ),
    },
    {
      key: 'factor',
      label: 'Множитель',
      align: 'right',
      render: (row) => <span>×{row.factor}</span>,
    },
    {
      key: 'tier',
      label: 'Ступень',
      render: (row) => <StatusTag tone={tierTone(row.tier)}>{getTierLabel(row.tier)}</StatusTag>,
    },
    {
      key: 'why',
      label: 'Обоснование движка',
      render: (row) => <span>{row.reason}</span>,
    },
  ];

  const nutritionColumns: LedgerColumn<TierNutritionTip>[] = [
    {
      key: 'marker',
      label: 'Маркер',
      render: (row) => <span>{markerTitle(row.marker)}</span>,
    },
    {
      key: 'action',
      label: 'Действие',
      render: (row) => <strong>{row.action}</strong>,
    },
    {
      key: 'target',
      label: 'Ориентир движка',
      render: (row) => <span>{row.target}</span>,
    },
    {
      key: 'tier',
      label: 'Ступень',
      render: (row) => <StatusTag tone={tierTone(row.tier)}>{getTierLabel(row.tier)}</StatusTag>,
    },
  ];

  return (
    <div className="health-supps">
      <StageTitle
        title="БАД и препараты"
        hint="Подбор БАД, «Мой стек» с приверженностью и запасом, конфликты и синергии, покрытие дефицитов, точечно по анализам и 6 расчётов поддержки."
      />

      <Worksheet
        label="Подбор БАД"
        desc="Путь пользователя: findSupplements → карточки; buildStack + explainStack → стек; optimizeStack → рекомендации по рискам приложения"
      >
        <StudioHealthSuppsFinder onAddToStack={appendFromFinder} />
      </Worksheet>

      <Worksheet
        label="Мой стек"
        desc="Доза, время приёма, отметки «принял сегодня», запас и ориентир стоимости. Реплика: localStorage (he_health_stack_v1 / he_health_stack_log_v1)"
      >
        <div className="health-stack">
          <div className="health-stack-metrics">
            <MetricFigure value={stack.items.length} label="позиций в стеке" />
            <MetricFigure
              value={adherence.pct == null ? 'нет данных' : `${adherence.pct}%`}
              label="приверженность · 7 дней"
              hint={`${adherence.taken} из ${adherence.expected} отметок`}
              tone={
                adherence.pct == null ? 'neutral' : adherence.pct >= 80 ? 'ok' : adherence.pct >= 50 ? 'warn' : 'danger'
              }
            />
            <MetricFigure
              value={monthlyCost == null ? 'нет данных' : `≈ ${monthlyCost.toLocaleString('ru-RU')} ₽`}
              label="в месяц (ориентир)"
              hint="цена упаковки ÷ таблеток × приёмов/день"
            />
            <MetricFigure
              value={overdueRows.length + endingRows.length}
              label="заканчивается / просрочено"
              tone={overdueRows.length > 0 ? 'danger' : endingRows.length > 0 ? 'warn' : 'ok'}
              hint={STACK_SUPPLY_LABELS.ending + ' ≤ 7 дн.'}
            />
          </div>

          {stackMsg ? (
            <p className="health-stack-status" role="status" data-kind={stackMsg.kind}>
              {stackMsg.text}
            </p>
          ) : null}

          {overdueRows.length + endingRows.length > 0 ? (
            <ul className="health-stack-alerts" aria-label="Запас заканчивается или просрочен">
              {overdueRows.map((row) => (
                <li key={`overdue-${row.id}`}>
                  <StatusTag tone="danger">{STACK_SUPPLY_LABELS.overdue}</StatusTag> {row.name}
                  {row.daysLeft != null ? ` — осталось ${row.daysLeft} дн.` : ''}
                </li>
              ))}
              {endingRows.map((row) => (
                <li key={`ending-${row.id}`}>
                  <StatusTag tone="warn">{STACK_SUPPLY_LABELS.ending}</StatusTag> {row.name} — осталось {row.daysLeft}{' '}
                  дн.
                </li>
              ))}
            </ul>
          ) : null}

          {stack.items.length === 0 ? (
            <EmptyState
              title="Стек пуст"
              hint="Добавьте позицию вручную ниже или начните с «Подбора БАД» — слоты, приверженность, запас и стоимость появятся здесь."
            />
          ) : (
            <>
              <ul className="health-stack-items" aria-label="Позиции моего стека">
                {stack.items.map((item) => {
                  const supplyRow = supplyById.get(item.id);
                  const status: StackSupplyState = supplyRow?.status || 'unknown';
                  const daysLeft = supplyRow?.daysLeft ?? null;
                  const takenToday = log[today]?.[item.id] === true;
                  return (
                    <li key={item.id} className="health-stack-item">
                      <div className="health-stack-item-head">
                        <span className="health-stack-item-name">{item.name}</span>
                        <StatusTag tone={supplyTone(status)}>{STACK_SUPPLY_LABELS[status]}</StatusTag>
                      </div>
                      <div className="health-stack-item-meta">
                        {item.doseText ? <span>Доза: {item.doseText}</span> : null}
                        <span>Приём: {timingLabelList(item.timing)}</span>
                        {daysLeft != null ? <span>Осталось: {daysLeft} дн.</span> : <span>Остаток: нет данных</span>}
                        {item.form ? <span>Форма: {item.form}</span> : null}
                        {item.withFood ? <span>С едой</span> : null}
                      </div>
                      <div className="health-stack-item-actions">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={takenToday}
                          aria-label={`Принял сегодня: ${item.name}`}
                          className="health-stack-check"
                          onClick={() => toggleTakenToday(item)}
                        >
                          {takenToday ? '✓ Принял сегодня' : 'Принял сегодня'}
                        </button>
                        <button
                          type="button"
                          className="tstudio-btn"
                          data-kind="ghost"
                          aria-label={`Пополнить запас на 30 дней: ${item.name}`}
                          onClick={() => replenishItem(item)}
                        >
                          +30 дн.
                        </button>
                        <button
                          type="button"
                          className="tstudio-btn"
                          data-kind="ghost"
                          aria-label={`Удалить из стека: ${item.name}`}
                          onClick={() => removeItem(item)}
                        >
                          Удалить
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="health-stack-slots" role="list" aria-label="Расписание приёма по слотам">
                {schedule.map((slot) => (
                  <div className="health-stack-slot" role="listitem" key={slot.id} aria-label={`Слот: ${slot.label}`}>
                    <div className="health-stack-slot-head">
                      <strong>{slot.label}</strong>
                      <span>{slot.items.length}</span>
                    </div>
                    {slot.items.length > 0 ? (
                      <ul className="health-stack-slot-list">
                        {slot.items.map((entry) => (
                          <li key={`${slot.id}-${entry.id}`} className="health-stack-slot-item">
                            <strong>{entry.name}</strong>
                            {entry.doseText ? ` · ${entry.doseText}` : ''}
                            {entry.withFood ? ' · с едой' : ''}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="health-stack-slot-empty">—</p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="health-stack-add" role="group" aria-label="Добавить позицию в мой стек">
            <div className="health-stack-add-title">
              <strong>Добавить позицию</strong>
            </div>
            <div className="health-stack-form-grid">
              <Field label="Название БАД" htmlFor="health-stack-add-name">
                <input
                  id="health-stack-add-name"
                  className="tstudio-input"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="Магний"
                />
              </Field>
              <Field label="Доза" htmlFor="health-stack-add-dose">
                <input
                  id="health-stack-add-dose"
                  className="tstudio-input"
                  value={addDose}
                  onChange={(e) => setAddDose(e.target.value)}
                  placeholder="400 мг"
                />
              </Field>
              <Field label="Осталось дней" htmlFor="health-stack-add-days">
                <input
                  id="health-stack-add-days"
                  className="tstudio-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={addDaysLeft}
                  onChange={(e) => setAddDaysLeft(e.target.value)}
                  placeholder="30"
                />
              </Field>
              <Field label="Осталось приёмов" htmlFor="health-stack-add-doses-left">
                <input
                  id="health-stack-add-doses-left"
                  className="tstudio-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={addDosesLeft}
                  onChange={(e) => setAddDosesLeft(e.target.value)}
                  placeholder="например 60"
                />
              </Field>
              <Field label="Приёмов в день" htmlFor="health-stack-add-per-day">
                <input
                  id="health-stack-add-per-day"
                  className="tstudio-input"
                  type="number"
                  inputMode="decimal"
                  min={0.5}
                  step={0.5}
                  value={addDosesPerDay}
                  onChange={(e) => setAddDosesPerDay(e.target.value)}
                />
              </Field>
              <Field label="Цена упаковки, ₽" htmlFor="health-stack-add-price">
                <input
                  id="health-stack-add-price"
                  className="tstudio-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={addPrice}
                  onChange={(e) => setAddPrice(e.target.value)}
                  placeholder="900"
                />
              </Field>
              <Field label="Таблеток в упаковке" htmlFor="health-stack-add-pills">
                <input
                  id="health-stack-add-pills"
                  className="tstudio-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={addPills}
                  onChange={(e) => setAddPills(e.target.value)}
                  placeholder="60"
                />
              </Field>
            </div>
            <div className="health-supps-group" role="group" aria-label="Время приёма">
              <div className="tstudio-field-label">Время приёма</div>
              <div className="health-supps-chips">
                {STACK_TIMINGS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    className="health-supps-chip"
                    aria-pressed={addTiming.includes(slot)}
                    aria-label={`Время приёма: ${STACK_SLOT_LABELS[slot]}`}
                    onClick={() => toggleAddTiming(slot)}
                  >
                    {STACK_SLOT_LABELS[slot]}
                  </button>
                ))}
              </div>
            </div>
            <ActionRow>
              <button type="button" className="tstudio-btn" data-kind="primary" onClick={submitAddItem}>
                Добавить в стек
              </button>
            </ActionRow>
          </div>
        </div>
      </Worksheet>

      <Worksheet
        label="Конфликты и синергии"
        desc="Матрица «мой стек × стек» и пары из существующих баз проекта; пара без записи — «нет данных», а не «безопасно»"
      >
        <div className="health-supps-int">
          {stack.items.length < 2 ? (
            <EmptyState
              title="Нужно минимум 2 позиции"
              hint="Добавьте БАД в «Мой стек» или из «Подбора БАД» — здесь появятся конфликты, осторожности, синергии и пары без данных."
            />
          ) : (
            <>
              <div className="health-supps-stack-metrics">
                <MetricFigure
                  value={interactionCounts.conflict}
                  label="конфликты"
                  tone={interactionCounts.conflict > 0 ? 'danger' : 'ok'}
                  hint={interactionCounts.highConflicts > 0 ? `высоких: ${interactionCounts.highConflicts}` : undefined}
                />
                <MetricFigure
                  value={interactionCounts.caution}
                  label="осторожно"
                  tone={interactionCounts.caution > 0 ? 'warn' : 'neutral'}
                />
                <MetricFigure
                  value={interactionCounts.synergy}
                  label="синергии"
                  tone={interactionCounts.synergy > 0 ? 'ok' : 'neutral'}
                />
                <MetricFigure value={interactionCounts.unknown} label="нет данных" />
              </div>

              {knownPairs.length > 0 ? (
                <ul className="health-supps-int-list" aria-label="Найденные взаимодействия в стеке">
                  {knownPairs.map((pair) => (
                    <li key={`${pair.a}|${pair.b}`} className="health-supps-int-item" data-kind={pair.kind}>
                      <div className="health-supps-stack-item-head">
                        <strong>
                          {nameOfInteraction(pair.a)} + {nameOfInteraction(pair.b)}
                        </strong>
                        <span className="health-supps-finder-tags">
                          <StatusTag tone={interactionTone(pair.kind)}>
                            {STACK_INTERACTION_KIND_LABELS[pair.kind]}
                          </StatusTag>
                          <StatusTag tone={severityTone(pair.severity)}>
                            {STACK_INTERACTION_SEVERITY_LABELS[pair.severity]}
                          </StatusTag>
                        </span>
                      </div>
                      <p className="health-supps-int-note">{pair.note}</p>
                      <span className="health-supps-int-src">Источник: {pair.source}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Note tone="neutral">
                  Для пар этого стека в существующих базах проекта записей нет — все пары помечены «нет данных о
                  взаимодействии».
                </Note>
              )}

              {interactionReport.groups.length > 0 ? (
                <div className="health-supps-int-groups" aria-label="Стеки эффектов">
                  <div className="tstudio-field-label">Стеки эффектов (общие системы по каталогу)</div>
                  {interactionReport.groups.map((group) => (
                    <div key={group.effect} className="health-supps-int-group">
                      <div className="health-supps-int-group-head">{group.effect}</div>
                      <div className="health-supps-int-note">
                        {group.items.map((id) => nameOfInteraction(id)).join(' · ')}
                      </div>
                      <p className="health-supps-int-group-note">{group.note}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              <div>
                <div className="tstudio-field-label">Матрица «мой стек × стек»</div>
                <LedgerTable<{ id: string; name: string }>
                  columns={matrixColumns}
                  rows={interactionItems}
                  rowKey={(row) => row.id}
                  ariaLabel="Матрица взаимодействий: мой стек × стек"
                />
              </div>

              <Note
                tone="warn"
                source="support-interactions-db.ts · support-synergy-network.ts · support-catalog-data.ts"
              >
                Конфликты, осторожности и синергии — из существующих баз проекта; это помощник, а не фармацевтическая
                проверка и не назначение. Пары «нет данных» не означают безопасность.
              </Note>
            </>
          )}
        </div>
      </Worksheet>

      <Worksheet
        label="Покрытие дефицитов"
        desc="Матрица «дефицит × что закрывает в стеке»: низкие маркеры анализов (tier-рекомендации) и микронутриенты дневника питания"
      >
        <SuppCoverageMatrix items={stack.items} labs={linked.labs} sex={sex} age={age} />
      </Worksheet>

      <Worksheet
        label="Точечно по анализам"
        desc="Tier-рекомендации computeTierAdjustments по последним значениям (единицы — readFlatLabs); формулировки движка как есть"
      >
        <div className="health-supps-tier">
          {!tierAdjustments ? (
            <EmptyState
              title="Анализов пока нет"
              hint="Добавьте анализы в разделе «Анализы» — tier-ориентиры по отклонениям появятся здесь. Это ориентир, не назначение; обсудите с врачом."
            />
          ) : (
            <>
              <p className="health-supps-tier-latest">
                Последних маркеров: {latestLabPoints.length}. Шкала ступеней: 1 — грань, 2 — лечение, 3 — экстренно. Это
                ориентир, не назначение; обсудите с врачом.
              </p>
              {tierAdjustments.stopCourse ? (
                <Note tone="danger" source="lab-tier-recommendations.ts · computeTierAdjustments">
                  STOP COURSE: движок рекомендует остановить курс и обратиться к врачу. Ниже — алерты и шаги движка как
                  есть.
                </Note>
              ) : null}
              {tierAdjustments.tierSummary.length > 0 ? (
                <div className="health-supps-tier-block">
                  <p className="health-supps-tier-subtitle">Маркеры вне нормы ({tierAdjustments.tierSummary.length})</p>
                  <LedgerTable<TierSummaryRow>
                    columns={tierSummaryColumns}
                    rows={tierAdjustments.tierSummary}
                    rowKey={(row, i) => `${row.marker}-${i}`}
                    ariaLabel="Маркеры вне нормы по tier-шкале"
                  />
                </div>
              ) : null}
              {tierAdjustments.alerts.length > 0 ? (
                <div className="health-supps-tier-block">
                  <p className="health-supps-tier-subtitle">Алерты движка ({tierAdjustments.alerts.length})</p>
                  <ul className="health-supps-finder-warn" aria-label="Алерты tier-рекомендаций">
                    {tierAdjustments.alerts.map((alert, i) => (
                      <li key={`${alert.marker}-${i}`}>
                        <StatusTag tone="danger">{getTierLabel(alert.tier)}</StatusTag> {alert.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {tierAdjustments.addSubs.length > 0 ? (
                <div className="health-supps-tier-block">
                  <p className="health-supps-tier-subtitle">
                    Добавки, предложенные движком ({tierAdjustments.addSubs.length})
                  </p>
                  <LedgerTable<TierAddSub>
                    columns={addSubColumns}
                    rows={tierAdjustments.addSubs}
                    rowKey={(row, i) => `${row.marker}-${row.id}-${i}`}
                    ariaLabel="Добавки по tier-рекомендациям"
                  />
                </div>
              ) : null}
              {tierAdjustments.titrations.length > 0 ? (
                <div className="health-supps-tier-block">
                  <p className="health-supps-tier-subtitle">Титрование ({tierAdjustments.titrations.length})</p>
                  <LedgerTable<TierTitration>
                    columns={titrationColumns}
                    rows={tierAdjustments.titrations}
                    rowKey={(row, i) => `${row.marker}-${row.id}-${i}`}
                    ariaLabel="Титрование по tier-рекомендациям"
                  />
                </div>
              ) : null}
              {tierAdjustments.nutrition.length > 0 ? (
                <div className="health-supps-tier-block">
                  <p className="health-supps-tier-subtitle">
                    Питание и образ жизни ({tierAdjustments.nutrition.length})
                  </p>
                  <LedgerTable<TierNutritionTip>
                    columns={nutritionColumns}
                    rows={tierAdjustments.nutrition}
                    rowKey={(row, i) => `${row.marker}-${row.action}-${i}`}
                    ariaLabel="Питание и образ жизни по tier-рекомендациям"
                  />
                </div>
              ) : null}
              {tierAdjustments.tierSummary.length === 0 &&
              tierAdjustments.alerts.length === 0 &&
              tierAdjustments.addSubs.length === 0 &&
              tierAdjustments.titrations.length === 0 &&
              tierAdjustments.nutrition.length === 0 ? (
                <Note tone="neutral">
                  Отклонений по tier-шкале нет (или значения в норме) — рекомендаций движок не выдал.
                </Note>
              ) : null}
              <Note tone="neutral" source="lab-tier-recommendations.ts · computeTierAdjustments">
                Ориентир, не назначение; обсудите с врачом. Дозы и формулировки — как есть из движка, без пересчёта и
                без назначения ААС.
              </Note>
            </>
          )}
        </div>
      </Worksheet>

      <Note tone="neutral" source="SupportCalcToolsHub — 6 режимов">
        Расчёты — помощник, а не назначение. Главный калькулятор поддержки остался в разделе «БАДы»: кнопка «Калькулятор
        поддержки» в шапке расчётов откроет его.
      </Note>
      <Worksheet
        label="Точечные расчёты"
        desc="Те же 6 инструментов, что в «БАДах», перенесены в студию без дублирования кода"
      >
        <SupportCalcToolsHub
          s={{}}
          labs={
            linked.labs as unknown as Array<{
              code?: string;
              name?: string;
              value?: number;
              unit?: string;
              date?: string;
            }>
          }
          course={
            linked.course as unknown as Array<{
              substanceId?: string;
              doseValue?: number;
              doseUnit?: string;
              frequency?: string | number;
              startWeek?: number;
              endWeek?: number;
            }>
          }
          phase={phase}
          onOpenMainCalculator={() => onNavigate?.('support-calculator')}
        />
      </Worksheet>
    </div>
  );
};

export default StudioHealthSuppsSection;
