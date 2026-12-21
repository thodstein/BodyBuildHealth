/**
 * bb-explanations.engine.ts — структурированные объяснения ББ-авто L0–L3 (D-05, 2026-12-21).
 *
 * L0 — план целиком (источник, цель, объём, методика, ограничения).
 * L1 — недели (фазы, делод, рампа/волна).
 * L2 — дни и упражнения (почему упражнение/порядок; если причина не записана — «нет данных»).
 * L3 — подходы/вес/RIR/отдых/темп (почему такие цифры + ссылки на реестр).
 *
 * Модуль чистый и детерминированный: используется в UI-карточке, печати и экспорте.
 */
import { bbEvidenceCitation, bbEvidenceEntry, bbEvidenceLevelLabelRu } from './bb-evidence-registry';
import { buildBBPlanProvenanceLines } from './bb-provenance';
import { methodologySpecFor } from './bb-methodology-spec';
import { BB_GLOSSARY } from './bb-glossary';

export type BBExplanationLevel = 'L0' | 'L1' | 'L2' | 'L3';

export interface BBExplanationBlock {
  id: string;
  level: BBExplanationLevel;
  titleRu: string;
  linesRu: string[];
  evidenceIds: string[];
  /** Есть ли в блоке честное «нет данных» (для тестов/индикатора). */
  hasNoData?: boolean;
}

function planAny(plan: any): any {
  return plan && typeof plan === 'object' ? plan : {};
}

export function buildBBPlanExplanation(plan: any): BBExplanationBlock[] {
  const p = planAny(plan);
  const blocks: BBExplanationBlock[] = [];
  const prov = buildBBPlanProvenanceLines(p);
  const pattern = p.pattern?.name || p.pattern?.id || 'сплит';
  const weeks = Array.isArray(p.weeks) ? p.weeks : [];
  const goal = p.goal || p.inputSnapshot?.goal || 'не задана';
  const level = p.level || p.inputSnapshot?.level || 'не задан';
  const meth = methodologySpecFor(p.methodology);

  /* ── L0: план ───────────────────────────────────────────────────── */
  blocks.push({
    id: 'plan:summary',
    level: 'L0',
    titleRu: 'План: что и почему',
    linesRu: [
      `Сплит: ${pattern}; цель: ${goal}; уровень: ${level}; недель: ${weeks.length}.`,
      `Методика: ${meth.labelRu}. ${meth.honestNote}`,
      `Объём: цель ${p.volumeGoal || p.inputSnapshot?.volumeGoal || 'MAV'}; стартовый ориентир 12–20 сетов/мышцу/нед (индивидуально); MEV/MAV/MRV — практическая эвристика.`,
      `Усилие/отдых: RIR 1–3 по умолчанию; отказ не обязателен; отдых базы 90–180 с (короткие паузы — приём плотности).`,
      ...prov,
    ],
    evidenceIds: ['volume_start_range', 'proximity_to_failure', 'rest_intervals', `meth_${meth.id}`],
  });

  if (p.volumeRamp || p.volumeWave || p.mesoTemplate || p.duplicateMode) {
    blocks.push({
      id: 'plan:schedule',
      level: 'L0',
      titleRu: 'Схема мезоцикла',
      linesRu: [
        p.volumeRamp
          ? `Вход в мезоцикл: ${p.volumeRamp} (рампа объёма — эвристика движка).`
          : 'Вход в мезоцикл: стандартная рампа.',
        p.volumeWave ? 'Волна объёма внутри фазы включена (эвристика Israetel-рамки).' : 'Волна объёма выключена.',
        p.mesoTemplate
          ? `Шаблон мезо: ${p.mesoTemplate} — практическая модель без прямых РКИ превосходства.`
          : 'Шаблон мезо: классический.',
        p.maxSessionMinutes
          ? `Бюджет времени сессии: ${p.maxSessionMinutes} мин (суперсеты/подрезка — компромисс плотности).`
          : 'Бюджет времени сессии не ограничен.',
      ],
      evidenceIds: ['periodization_hypertrophy', 'deload_weak_evidence'],
    });
  }

  /* ── L1: недели ─────────────────────────────────────────────────── */
  for (const w of weeks) {
    const wk = w?.week ?? '?';
    const phase = w?.phase || (w?.deload ? 'deload' : 'accumulation');
    const lines: string[] = [`Фаза: ${phase}${w?.deload ? ' (разгрузка)' : ''}.`];
    if (Array.isArray(w?.sessions)) lines.push(`Сессий: ${w.sessions.length}.`);
    if (typeof w?.rampMult === 'number') lines.push(`Множитель объёма недели: ×${w.rampMult.toFixed(2)}.`);
    if (phase === 'deload') {
      lines.push('Делод: инструмент управления утомлением; РКИ только у новичков — уровень «низкий/эвристика».');
    } else if (wk === 1) {
      lines.push(
        'Накопление: объём растёт, RIR снижается к интенсификации; при уравненном объёме периодизация не меняет гипертрофию.',
      );
    }
    blocks.push({
      id: `week:${wk}`,
      level: 'L1',
      titleRu: `Неделя ${wk}`,
      linesRu: lines,
      evidenceIds: phase === 'deload' ? ['deload_weak_evidence'] : ['periodization_hypertrophy'],
    });
  }

  /* ── L2/L3: дни, упражнения, сеты (первая неделя + эталон) ──────── */
  const firstWeek = weeks.find((w: any) => w?.week === 1) || weeks[0];
  if (firstWeek && Array.isArray(firstWeek.sessions)) {
    for (const s of firstWeek.sessions) {
      const exercises = Array.isArray(s?.exercises) ? s.exercises : [];
      const lines: string[] = [];
      for (const ex of exercises) {
        if (!ex) continue;
        const why = ex.rationale || ex.comment || '';
        lines.push(
          `${ex.name || ex.exerciseName || 'Упражнение'} (${ex.muscle || '?'}): ${ex.sets}×${Array.isArray(ex.repsRange) ? ex.repsRange.join('–') : (ex.reps ?? '?')} @RIR ${ex.rir ?? '?'}${why ? ` — ${why}` : ' — почему выбрано: нет данных (правило движка: цель/оборудование/паттерн).'}`,
        );
      }
      blocks.push({
        id: `day:${s.day ?? '?'}`,
        level: 'L2',
        titleRu: `День ${s.day ?? '?'}${s.sessionTag ? ` · ${s.sessionTag}` : ''}`,
        linesRu: lines.length ? lines : ['нет данных: сессия без упражнений.'],
        evidenceIds: ['exercise_order_small_effect'],
        hasNoData: lines.some((l) => l.includes('нет данных')),
      });
    }

    const primaryEx =
      firstWeek.sessions.flatMap((s: any) => (Array.isArray(s?.exercises) ? s.exercises : []))[0] || null;
    if (primaryEx) {
      const ws = Array.isArray(primaryEx.workSets) ? primaryEx.workSets : [];
      const l3: string[] = [];
      l3.push('Вес рассчитан от workMax и целевого RIR по таблице повторов с округлением к доступным дискам.');
      l3.push('RIR 1–3 — ориентир близости к отказу; отказ не обязателен при достаточном объёме.');
      if (ws.length) {
        l3.push(
          `Пример сета (${primaryEx.name || primaryEx.exerciseName || 'упражнение'}): ${ws[0].weight ?? 0} кг × ${ws[0].reps ?? primaryEx.repsRange?.[0] ?? '?'} @RIR ${ws[0].rir ?? primaryEx.rir ?? '?'}${ws[0].restSeconds ? `, отдых ${ws[0].restSeconds} с` : ''}${ws[0].tempo ? `, темп ${ws[0].tempo}` : ''}.`,
        );
      } else {
        l3.push('Сеты/веса: нет данных (workSets не заполнены — проверьте план в валидаторе).');
      }
      if (primaryEx.progressionRule) l3.push(`Правило прогрессии: ${primaryEx.progressionRule}.`);
      blocks.push({
        id: 'sets:reference',
        level: 'L3',
        titleRu: 'Почему такие вес, повторы и отдых',
        linesRu: l3,
        evidenceIds: ['proximity_to_failure', 'rest_intervals', 'load_spectrum'],
        hasNoData: !ws.length,
      });
    }
  } else {
    blocks.push({
      id: 'days:none',
      level: 'L2',
      titleRu: 'Дни и упражнения',
      linesRu: ['нет данных: в плане нет недель/сессий.'],
      evidenceIds: [],
      hasNoData: true,
    });
  }

  /* ── Ограничения и что не обещаем ───────────────────────────────── */
  blocks.push({
    id: 'plan:limits',
    level: 'L0',
    titleRu: 'Ограничения и честные оговорки',
    linesRu: [
      'План — не медицинское назначение; при боли/травмах/заболеваниях обратитесь к специалисту.',
      'MEV/MAV/MRV, делод, ACWR, VBT, продвинутые методики и авто-титрация — практические эвристики с ограниченной доказательной базой.',
      'Точный «оптимальный» профицит калорий не установлен; ориентиры белка/дефицита — общие рамки, не персональная диета.',
      'PED-слой — только контекст и harm-reduction, не назначение и не оптимизация дозировок.',
      'Если для утверждения нет источника — используется честная пометка «нет данных».',
    ],
    evidenceIds: ['mev_landmarks_heuristic', 'energy_surplus_unknown', 'ped_harms'],
  });

  return blocks;
}

export function formatBBPlanExplanationText(plan: any): string {
  const blocks = buildBBPlanExplanation(plan);
  const out: string[] = ['ПОЧЕМУ И ИСТОЧНИКИ (ББ-авто)'];
  for (const b of blocks) {
    out.push('', `[${b.level}] ${b.titleRu}`);
    for (const l of b.linesRu) out.push(`  ${l}`);
    if (b.evidenceIds.length) {
      out.push('  Доказательная база:');
      for (const id of b.evidenceIds) {
        const e = bbEvidenceEntry(id);
        if (e) out.push(`   - [${e.id}] ${bbEvidenceLevelLabelRu(e.level)}: ${e.claimRu} (${bbEvidenceCitation(e)})`);
        else out.push(`   - [${id}] нет данных`);
      }
    }
  }
  return out.join('\n');
}

export function bbGlossarySummaryLines(): string[] {
  return BB_GLOSSARY.map((t) => `${t.term} — ${t.shortRu}`);
}
