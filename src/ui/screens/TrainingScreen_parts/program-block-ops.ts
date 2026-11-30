/**
 * program-block-ops.ts — чистые операции копирования блоков/сессий/недель редактора программ.
 *
 * Выделено из ProgramEditorComponents.tsx для изолированного тестирования.
 * Все функции не зависят от React и DOM, не мутируют входные данные.
 *
 * Главное правило: при копировании блоков id пересоздаются, поэтому `supersetWith`
 * (ссылка на id партнёра) обязан переназначаться на новый id — иначе в копии ссылка
 * висит на блок оригинала и валидатор отдаёт SUPERSET_ORPHAN.
 */
import type { UserBlock, UserSession, UserWeek, UserSet } from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
import { cloneWeekProgression, firstFreeTrainingDay } from './program-editor-logic';

/** Максимум тренировочных дней в неделе: при 8+ meta.daysPerWeek становится > 7,
 *  и `isUserProgramShape`/`validateProgram` не пропускают программу к сохранению. */
export const MAX_SESSIONS_PER_WEEK = 7;

/** Глубокий клон подходов (объекты не разделяются с оригиналом). */
function cloneSets(sets: UserSet[] | undefined): UserSet[] {
  return (sets ?? []).map((set) => ({ ...set }));
}

/** Копия блоков с новыми id. `supersetWith` переназначается на новый id партнёра,
 *  если партнёр есть в этом же массиве; иначе ссылка и `supersetKind` снимаются. */
export function cloneBlocksWithNewIds(blocks: UserBlock[]): UserBlock[] {
  const idMap = new Map<string, string>();
  for (const block of blocks) idMap.set(block.id, newId('blk'));
  return blocks.map((block) => {
    const copy: UserBlock = {
      ...block,
      id: idMap.get(block.id)!,
      sets: cloneSets(block.sets),
      // Массивы/объекты метаданных тоже не разделяем с оригиналом: иначе правка
      // копии (например, разминки) незаметно меняет исходный блок.
      ...(block.warmupSets ? { warmupSets: block.warmupSets.map((warmup) => ({ ...warmup })) } : {}),
      ...(block.repsRange ? { repsRange: [...block.repsRange] as [number, number] } : {}),
      ...(block.armMetadata ? { armMetadata: { ...block.armMetadata } } : {}),
    };
    const partnerId = block.supersetWith ? idMap.get(block.supersetWith) : undefined;
    if (partnerId) {
      copy.supersetWith = partnerId;
    } else {
      delete copy.supersetWith;
      delete copy.supersetKind;
    }
    return copy;
  });
}

/** Глубокая копия сессии: новый id, новые id блоков, все поля сохранены.
 *  `patch` применяется последним (в т.ч. может переопределить blocks). */
export function cloneSessionDeep(session: UserSession, patch: Partial<UserSession> = {}): UserSession {
  return {
    ...session,
    id: newId('ses'),
    blocks: cloneBlocksWithNewIds(session.blocks ?? []),
    ...patch,
  };
}

/**
 * Копия сессии из одной недели в конец другой.
 *
 * Возвращает ИСХОДНЫЙ массив, если копировать некуда: та же неделя, нет такой
 * сессии/недели, в целевой уже 7 дней (иначе `meta.daysPerWeek` выйдет за 7 и
 * программа перестанет сохраняться). Исходные недели не мутируются.
 *
 * День недели копии — первый свободный в целевой неделе; id сессии/блоков новые,
 * `supersetWith` переназначен на новые id (см. cloneSessionDeep).
 */
export function copySessionToWeek(
  weeks: UserWeek[],
  fromWeekIdx: number,
  sessionIdx: number,
  toWeekIdx: number,
): UserWeek[] {
  if (fromWeekIdx === toWeekIdx) return weeks;
  const source = weeks[fromWeekIdx]?.sessions?.[sessionIdx];
  const target = weeks[toWeekIdx];
  const targetSessions = target?.sessions ?? [];
  if (!source || !target || targetSessions.length >= MAX_SESSIONS_PER_WEEK) return weeks;
  const copy = cloneSessionDeep(source, {
    dayOfWeek: firstFreeTrainingDay(targetSessions),
    name: `${source.name} (копия)`,
  });
  return weeks.map((week, index) =>
    index === toWeekIdx ? { ...week, sessions: [...(week.sessions ?? []), copy] } : week,
  );
}

/** Масштабирование веса с округлением до блина 2.5 кг. 0/undefined не трогаем. */
function scaleWeight(weight: number | undefined, factor: number): number | undefined {
  if (typeof weight !== 'number' || weight <= 0) return weight;
  return cloneWeekProgression(weight, factor);
}

/** Глубокая копия недели: сессии через cloneSessionDeep, phase/deload/note/armMetadata сохранены.
 *  `weightFactor` (если задан и ≠1) масштабирует веса подходов — прогрессия «Копия +2.5%». */
export function cloneWeekDeep(week: UserWeek, opts: { weekNumber: number; weightFactor?: number }): UserWeek {
  const factor = opts.weightFactor;
  const scale = typeof factor === 'number' && factor !== 1;
  const sessions = (week.sessions ?? []).map((session) => {
    const copy = cloneSessionDeep(session);
    if (!scale) return copy;
    return {
      ...copy,
      blocks: copy.blocks.map((block) => ({
        ...block,
        sets: block.sets.map((set) => {
          const weight = scaleWeight(set.weight, factor as number);
          return weight === set.weight ? set : { ...set, weight };
        }),
      })),
    };
  });
  return { ...week, week: opts.weekNumber, sessions };
}

/** Блок из буфера обмена → блок текущего дня. Новые id блока и подходов,
 *  `supersetWith`/`supersetKind` снимаются: партнёра из другого дня здесь нет. */
export function instantiatePastedBlock(block: UserBlock): UserBlock {
  const { supersetWith: _supersetWith, supersetKind: _supersetKind, ...rest } = block;
  return {
    ...rest,
    id: newId('blk'),
    sets: cloneSets(block.sets),
  };
}

/**
 * Применить схему связей суперсета к списку блоков.
 *
 * `partners` — карта «id блока → id партнёра» для участников новой связки.
 * Ссылка суперсета двусторонняя, поэтому у блока ВНЕ связки, который указывал
 * на участника, старая ссылка снимается: иначе после пересвязывания остаётся
 * односторонняя «висячая» пара (X→A, при том что A уже связан с B) и валидатор
 * ругается на грязные связи.
 */
export function applySupersetPartners(
  blocks: UserBlock[],
  partners: Map<string, string>,
  kind: UserBlock['supersetKind'],
): UserBlock[] {
  return blocks.map((block) => {
    const partner = partners.get(block.id);
    if (partner) return { ...block, supersetWith: partner, supersetKind: kind };
    if (block.supersetWith && partners.has(block.supersetWith)) {
      const { supersetWith: _drop, supersetKind: _dropKind, ...rest } = block;
      return rest;
    }
    return block;
  });
}

/** Схема связей для группы, выбранной пользователем: 2 блока — взаимная пара,
 *  3+ — цепочка с взаимным хвостом (кольцо A→B→C→A валидатор считает ошибкой связей). */
export function supersetPartnersFor(ids: string[]): Map<string, string> {
  const partners = new Map<string, string>();
  if (ids.length < 2) return partners;
  if (ids.length === 2) {
    partners.set(ids[0], ids[1]);
    partners.set(ids[1], ids[0]);
    return partners;
  }
  for (let i = 0; i < ids.length - 1; i++) partners.set(ids[i], ids[i + 1]);
  partners.set(ids[ids.length - 1], ids[ids.length - 2]);
  return partners;
}
