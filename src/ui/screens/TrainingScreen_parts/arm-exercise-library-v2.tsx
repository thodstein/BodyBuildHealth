/**
 * arm-exercise-library-v2.tsx — библиотека 167 ARM-упражнений для пользователя:
 * поиск, фильтры по зоне/оборудованию, карточка с «что/зачем/ошибка», инструкцией,
 * безопасностью, альтернативами и источниками. Офлайн, без внешних запросов.
 */
import React, { useMemo, useState } from 'react';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import type { Exercise } from '../../../core/types';
import { armExerciseWhy, type ArmExerciseWhy } from '../../../engines/arm/arm-exercise-why';
import { armExerciseInstruction, type ArmExerciseInstruction } from '../../../engines/arm/arm-exercise-instructions';
import { armExerciseQuality, type ArmExerciseQuality } from '../../../engines/arm/arm-exercise-quality';
import {
  ARM_EQUIP_RU,
  ARM_EXERCISE_DIFFICULTY_RU,
  ARM_EXERCISE_TYPE_RU,
  ARM_JOINT_STRESS_RU,
  ARM_TABLE_TRANSFER_RU,
  armRu,
} from './arm-labels-ru';
import { ArmBadge, ArmEmptyState, ArmSheet } from './arm-ui-states';

interface ExerciseRow {
  ex: Exercise;
  why: ArmExerciseWhy | null;
  instruction: ArmExerciseInstruction | null;
  quality: ArmExerciseQuality | null;
  group: string;
}

const GROUP_OF_SUB: Record<string, string> = {
  cup_iso: 'wrist',
  wrist_ext: 'wrist',
  wrist_roll: 'wrist',
  ulnar_iso: 'wrist',
  radial_iso: 'wrist',
  thumb_iso: 'wrist',
  pronation: 'rot',
  supination: 'rot',
  pron_sup: 'rot',
  rising: 'rot',
  side_press: 'table',
  back_drag: 'table',
  hook_drag: 'table',
  grip_support: 'grip',
  grip_pinch: 'grip',
  grip_crush: 'grip',
  hammer: 'arms',
  bicep_curl: 'arms',
  bicep_curl_long: 'arms',
  bicep_curl_short: 'arms',
  reverse_curl: 'arms',
  shoulder_ext: 'arms',
  shoulder_int: 'arms',
  core_anti: 'core',
  legs_anchor: 'core',
};

const GROUPS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Все зоны' },
  { id: 'wrist', label: 'Кисть и предплечье' },
  { id: 'rot', label: 'Пронация / супинация' },
  { id: 'table', label: 'Стол и давление' },
  { id: 'grip', label: 'Хват и снаряды' },
  { id: 'arms', label: 'Бицепс и плечо' },
  { id: 'core', label: 'Кор и ноги' },
];

const EQUIPMENT_ORDER = ['dumbbell', 'cable', 'band', 'barbell', 'grip_tool', 'machine', 'kettlebell', 'bodyweight'];

const INST_EVIDENCE_RU: Record<string, string> = {
  practice: 'практика (с PMID/DOI)',
  heuristic: 'эвристика',
  project_method: 'методика проекта',
};

const ROWS: ExerciseRow[] = ARM_EXERCISES.map((ex) => ({
  ex,
  why: armExerciseWhy(ex.id),
  instruction: armExerciseInstruction(ex.id),
  quality: armExerciseQuality(ex.id),
  group: GROUP_OF_SUB[String(ex.substitutionGroup || '')] || 'arms',
}));

function groupLabel(id: string): string {
  return GROUPS.find((g) => g.id === id)?.label || id;
}

export function ArmExerciseLibraryV2(props: { onBack: () => void }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [equip, setEquip] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return ROWS.filter((r) => {
      if (group !== 'all' && r.group !== group) return false;
      if (equip !== 'all' && String(r.ex.equipment || '') !== equip) return false;
      if (!query) return true;
      const hay =
        `${r.ex.name} ${r.ex.id} ${r.ex.targetMuscle || ''} ${r.ex.technique || ''} ${r.ex.comments || ''} ${r.ex.substitutionGroup || ''} ${r.why?.what || ''} ${r.why?.why || ''}`.toLowerCase();
      return hay.includes(query);
    });
  }, [q, group, equip]);

  const selected = selectedId ? ROWS.find((r) => r.ex.id === selectedId) || null : null;
  const activeFilters = (group !== 'all' ? 1 : 0) + (equip !== 'all' ? 1 : 0);

  const resetFilters = () => {
    setQ('');
    setGroup('all');
    setEquip('all');
  };

  return (
    <div data-arm="v2-exercise-library">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">Упражнения ARM · {ARM_EXERCISES.length}</h2>
          <p className="av2-sub">
            Полный каталог: техника, «что/зачем/ошибка», безопасность, альтернативы и ориентиры отдыха. Работает офлайн.
          </p>
        </div>
        <div className="av2-actions">
          <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onBack}>
            ← На главную
          </button>
        </div>
      </div>

      <div className="av2-card av2-card-tight">
        <div className="av2-filter-row">
          <input
            className="av2-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Поиск: кисть, пронация, rolling thunder, хват…"
            aria-label="Поиск по упражнениям ARM"
          />
          {activeFilters > 0 ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={resetFilters}>
              Сбросить ({activeFilters})
            </button>
          ) : null}
        </div>
        <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Зона упражнения">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              className="av2-chip av2-chip-sm"
              aria-pressed={group === g.id}
              onClick={() => setGroup(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
        <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Оборудование упражнения">
          <button
            type="button"
            className="av2-chip av2-chip-sm"
            aria-pressed={equip === 'all'}
            onClick={() => setEquip('all')}
          >
            Любой инвентарь
          </button>
          {EQUIPMENT_ORDER.filter((id) => ROWS.some((r) => r.ex.equipment === id)).map((id) => (
            <button
              key={id}
              type="button"
              className="av2-chip av2-chip-sm"
              aria-pressed={equip === id}
              onClick={() => setEquip(id)}
            >
              {armRu(ARM_EQUIP_RU, id)}
            </button>
          ))}
        </div>
        <p className="av2-sub" style={{ marginTop: 8 }} data-arm="v2-exercise-count">
          Показано: {list.length} из {ARM_EXERCISES.length}
          {q.trim() ? ` · запрос «${q.trim()}»` : ''}
        </p>
      </div>

      {list.length === 0 ? (
        <ArmEmptyState
          title="Упражнения не найдены"
          text="Измените запрос или сбросьте фильтры — в каталоге 167 упражнений по всем зонам ARM."
          actionLabel="Сбросить фильтры"
          onAction={resetFilters}
        />
      ) : (
        <div className="av2-exercise-grid">
          {list.map((r) => (
            <button
              key={r.ex.id}
              type="button"
              className="av2-exercise-card"
              data-arm="v2-exercise-card"
              onClick={() => setSelectedId(r.ex.id)}
            >
              <span className="av2-exercise-card-head">
                <span className="av2-exercise-card-name">{r.ex.name}</span>
                {r.quality ? (
                  <span className="av2-badge av2-badge-info" title="Эвристика стимул/усталость, не норма">
                    Tier {r.quality.tier} · SFR {r.quality.sfr}/5
                  </span>
                ) : null}
              </span>
              <span className="av2-sub">{r.ex.targetMuscle || 'ARM'}</span>
              <span className="av2-row" style={{ gap: 6 }}>
                <ArmBadge>{armRu(ARM_EQUIP_RU, r.ex.equipment)}</ArmBadge>
                <ArmBadge>{groupLabel(r.group)}</ArmBadge>
                <ArmBadge>{armRu(ARM_EXERCISE_DIFFICULTY_RU, r.ex.difficulty)}</ArmBadge>
              </span>
              {r.why?.why ? <span className="av2-exercise-why">{r.why.why}</span> : null}
              <span className="av2-exercise-open">Открыть технику →</span>
            </button>
          ))}
        </div>
      )}

      <ArmSheet open={!!selected} onClose={() => setSelectedId(null)} title={selected?.ex.name || 'Упражнение'}>
        {selected ? (
          <div data-arm="v2-exercise-detail">
            <div className="av2-row" style={{ marginBottom: 8 }}>
              <ArmBadge tone="info">{selected.ex.targetMuscle || 'ARM'}</ArmBadge>
              <ArmBadge>{armRu(ARM_EQUIP_RU, selected.ex.equipment)}</ArmBadge>
              <ArmBadge>{groupLabel(selected.group)}</ArmBadge>
              <ArmBadge>{armRu(ARM_EXERCISE_DIFFICULTY_RU, selected.ex.difficulty)}</ArmBadge>
              <ArmBadge>{armRu(ARM_EXERCISE_TYPE_RU, selected.ex.type)}</ArmBadge>
              {selected.ex.jointStress ? (
                <ArmBadge tone={selected.ex.jointStress === 'high' ? 'warn' : 'muted'}>
                  {armRu(ARM_JOINT_STRESS_RU, selected.ex.jointStress)}
                </ArmBadge>
              ) : null}
            </div>

            {selected.quality ? (
              <div className="av2-card av2-card-tight" data-arm="ex-quality">
                <div className="av2-row av2-row-between">
                  <strong>Профиль качества (эвристика)</strong>
                  <span className="av2-badge av2-badge-info">
                    Tier {selected.quality.tier} · SFR {selected.quality.sfr}/5
                  </span>
                </div>
                <p className="av2-sub">
                  {selected.quality.rationale} · {armRu(ARM_TABLE_TRANSFER_RU, selected.quality.tableTransfer)} ·
                  суставы: {armRu(ARM_JOINT_STRESS_RU, selected.quality.jointStress)} · техника:{' '}
                  {selected.quality.technicalDemand === 'high'
                    ? 'высокая'
                    : selected.quality.technicalDemand === 'medium'
                      ? 'средняя'
                      : 'низкая'}
                </p>
                <p className="av2-cap">Источник: {selected.quality.source}</p>
              </div>
            ) : null}

            {selected.why ? (
              <div className="av2-detail-block">
                <h3 className="av2-card-title">Что развивает</h3>
                <p>{selected.why.what}</p>
                <h3 className="av2-card-title" style={{ marginTop: 8 }}>
                  Зачем в ARM
                </h3>
                <p>{selected.why.why}</p>
                <h3 className="av2-card-title" style={{ marginTop: 8 }}>
                  Типичная ошибка
                </h3>
                <p>{selected.why.mistakes}</p>
              </div>
            ) : null}

            {selected.instruction ? (
              <div className="av2-detail-block" data-arm="ex-instruction">
                <h3 className="av2-card-title">Техника выполнения</h3>
                <p>
                  <strong>Исходное положение:</strong> {selected.instruction.setup}
                </p>
                <p>
                  <strong>Выполнение:</strong> {selected.instruction.execution}
                </p>
                <p>
                  <strong>Дыхание:</strong> {selected.instruction.breathing}
                </p>
                <p>
                  <strong>Отдых:</strong> {selected.instruction.rest}
                </p>
                <p>
                  <strong>Темп/акценты:</strong> {selected.instruction.tempo}
                </p>
                {selected.instruction.cues.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      Подсказки
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.cues.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {selected.instruction.mistakes.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      Ошибки
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.mistakes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {selected.instruction.safety.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      Безопасность
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.safety.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {selected.instruction.alternatives.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      Альтернативы
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.alternatives.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className="av2-cap" style={{ marginTop: 10 }}>
                  Источник: {selected.instruction.source} · опора:{' '}
                  {INST_EVIDENCE_RU[selected.instruction.evidence] || selected.instruction.evidence}
                </p>
              </div>
            ) : null}

            <div className="av2-row" style={{ marginTop: 12 }}>
              <button type="button" className="av2-btn av2-btn-primary" onClick={() => setSelectedId(null)}>
                Понятно
              </button>
            </div>
          </div>
        ) : null}
      </ArmSheet>
    </div>
  );
}
