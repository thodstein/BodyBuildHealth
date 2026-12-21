/**
 * bb-guardrails.engine.ts — прозрачные guardrails состава тела/питания/кардио (M-06, 2026-12-21).
 *
 * Возвращает только практические ориентиры с id реестра доказательности; ничего не назначает
 * (не медицинская диета/кардио-прескрипция). Универсальная доза кардио/профицита честно
 * помечается как «эвристика/нет данных».
 */
import { bbEvidenceCitation, bbEvidenceEntry, bbEvidenceLevelLabelRu } from './bb-evidence-registry';

export interface BBGuardrail {
  id: string;
  titleRu: string;
  textRu: string;
  evidenceId: string;
}

export interface BBCardioGuideline {
  linesRu: string[];
  evidenceIds: string[];
  hasNoUniversalDose: true;
}

const GOAL_ALIASES: Record<string, string> = {
  mass: 'mass',
  cut: 'cut',
  recomp: 'recomp',
  maintenance: 'maintenance',
  strength_mass: 'strength_mass',
};

export function bbGuardrailGoalOf(planOrInput: any): string {
  const raw = String(planOrInput?.goal ?? planOrInput?.inputSnapshot?.goal ?? 'mass');
  return GOAL_ALIASES[raw] || 'mass';
}

/** Список guardrails для плана/входа (детерминированный, только проверенные id реестра). */
export function buildBBGuardrails(planOrInput: any): BBGuardrail[] {
  const goal = bbGuardrailGoalOf(planOrInput);
  const out: BBGuardrail[] = [
    {
      id: 'protein',
      titleRu: 'Белок',
      textRu:
        'Ориентир 1.6–2.4 г/кг/сут (выше ~1.6 г/кг дополнительного прироста FFM не показано). Это рамка, а не персональная диета; связывайте с дневником питания.',
      evidenceId: 'protein_target',
    },
  ];
  if (goal === 'cut' || goal === 'recomp') {
    out.push({
      id: 'deficit',
      titleRu: 'Темп снижения веса',
      textRu:
        'Guardrail: 0.5–1%/массы тела в неделю, чтобы сохранять мышцы. Более быстрый темп в исследованиях терял LBM; индивидуальный темп — с врачом/диетологом.',
      evidenceId: 'deficit_guardrail',
    });
  }
  if (goal === 'recomp') {
    out.push({
      id: 'recomp',
      titleRu: 'Рекомпозиция',
      textRu:
        'Рекомпозиция возможна при силовых тренировках, белке и умеренном дефиците, но эффект скромнее у тренированных/стройных; мониторьте состав тела и производительность.',
      evidenceId: 'body_recomposition',
    });
  }
  if (goal === 'mass') {
    out.push({
      id: 'surplus',
      titleRu: 'Профицит калорий',
      textRu:
        'Точный «оптимальный» профицит (в т.ч. 250–500 ккал) не валидирован — это ориентир, не догма. Следите за темпом роста и самочувствием.',
      evidenceId: 'energy_surplus_unknown',
    });
  }
  out.push({
    id: 'cardio',
    titleRu: 'Кардио и активность',
    textRu:
      'Универсальной доказанной дозы кардио нет — это эвристика для расхода энергии/здоровья, дозируется индивидуально с учётом восстановления. Не является медицинским назначением.',
    evidenceId: 'cardio_guardrail_heuristic',
  });
  return out;
}

/** Кардио-ориентир (эвристика) для плана: без выдуманных «медицинских» минут. */
export function buildBBCardioGuideline(planOrInput: any): BBCardioGuideline {
  const goal = bbGuardrailGoalOf(planOrInput);
  const linesRu: string[] = [];
  if (goal === 'cut') {
    linesRu.push(
      'Цель «сушка»: кардио — инструмент дефицита и здоровья. Практический ориентир: регулярная низкоударная активность (шаги/велотренажёр/ходьба) в дни, свободные от тяжёлых ног; конкретные минуты — индивидуально (эвристика, не назначение).',
    );
  } else if (goal === 'recomp') {
    linesRu.push(
      'Цель «рекомпозиция»: умеренная активность в дополнение к силовым; не компенсируйте кардио объём тренировок; точная доза — индивидуально (эвристика).',
    );
  } else {
    linesRu.push(
      'Для массы кардио — по желанию/для здоровья; не ставьте объёмное кардио перед тяжёлыми силовыми; универсальной дозы нет (нет данных для «оптимальных минут»).',
    );
  }
  linesRu.push(
    'Кардио не является медицинским назначением; при сердечно-сосудистых заболеваниях — согласуйте с врачом.',
  );
  return { linesRu, evidenceIds: ['cardio_guardrail_heuristic'], hasNoUniversalDose: true };
}

/** Строки с цитированием реестра для UI/экспорта. */
export function bbGuardrailSourceLine(evidenceId: string): string {
  const e = bbEvidenceEntry(evidenceId);
  if (!e) return `${evidenceId}: нет данных`;
  return `${bbEvidenceLevelLabelRu(e.level)} — ${e.claimRu} (${bbEvidenceCitation(e)})`;
}
