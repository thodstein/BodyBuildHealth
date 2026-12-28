/**
 * diagnostic-studio-explain.ts — «объяснение словами» для студии (волна 5).
 *
 * Это НЕ LLM и НЕ диагноз: детерминированный пересказ уже рассчитанных фактов,
 * гипотез и коррекций из снимка этапов / кейса. Правила-предохранители:
 *  - никаких новых чисел и порогов: только то, что уже есть в снимке/кейсе;
 *  - без сети и без внешних вызовов (работает офлайн, по умолчанию свёрнуто);
 *  - каждая строка помечена как факт / гипотеза / действие / оговорка;
 *  - пустой снимок → честное «объяснять нечего».
 */
import type { DiagLocale } from './diagnostic-studio-i18n';
import { diagText } from './diagnostic-studio-i18n';
import type { DiagDirectionSnapshot } from './diagnostic-studio-stages';
import type { DiagnosticCase } from './diagnostic-studio-case';

export type DiagExplainKind = 'fact' | 'hypothesis' | 'action' | 'caution';

export interface DiagExplainLine {
  kind: DiagExplainKind;
  text: string;
}

export interface DiagExplainBundle {
  title: string;
  lines: DiagExplainLine[];
  disclaimer: string;
  /** false — данных нет, пересказывать нечего (честное пустое состояние). */
  hasContent: boolean;
}

interface NormalizedSource {
  facts: Array<{ label: string }>;
  hypotheses: Array<{ label: string; confidence: string; supporting: string[] }>;
  corrections: Array<{ title: string; priority: number; dose?: string }>;
  retestLabels: string[];
}

function normalizeSource(source: DiagDirectionSnapshot | DiagnosticCase): NormalizedSource {
  if ('dynamics' in source) {
    return {
      facts: source.facts.map((f) => ({ label: f.label })),
      hypotheses: source.hypotheses.map((h) => ({
        label: h.label,
        confidence: h.confidence,
        supporting: h.supporting ?? [],
      })),
      corrections: source.corrections.map((k) => ({ title: k.title, priority: k.priority, dose: k.dose })),
      retestLabels: (source.dynamics?.retests ?? []).map((r) => r.label),
    };
  }
  return {
    facts: source.facts.map((f) => ({ label: f.label })),
    hypotheses: source.hypotheses.map((h) => ({
      label: h.label,
      confidence: h.confidence,
      supporting: h.supportingNotes ?? [],
    })),
    corrections: source.corrections.map((k) => ({ title: k.title, priority: k.priority, dose: k.dose })),
    retestLabels: source.retests.map((r) => r.factId),
  };
}

function confRu(c: string): string {
  return c === 'high' ? 'высокая' : c === 'medium' ? 'средняя' : 'низкая';
}
function confEn(c: string): string {
  return c === 'high' ? 'high' : c === 'medium' ? 'medium' : 'low';
}

export function buildDiagExplain(
  source: DiagDirectionSnapshot | DiagnosticCase,
  locale: DiagLocale = 'ru',
): DiagExplainBundle {
  const src = normalizeSource(source);
  const lines: DiagExplainLine[] = [];

  if (src.facts.length) {
    const names = src.facts
      .slice(0, 4)
      .map((f) => f.label)
      .join(', ');
    lines.push({
      kind: 'fact',
      text: diagText(
        locale,
        `Фактов: ${src.facts.length}. Основа пересказа: ${names}${src.facts.length > 4 ? ' и др.' : ''}.`,
        `Facts: ${src.facts.length}. Basis: ${names}${src.facts.length > 4 ? ' and more' : ''}.`,
      ),
    });
  }

  for (const h of src.hypotheses.slice(0, 3)) {
    const c = locale === 'en' ? confEn(h.confidence) : confRu(h.confidence);
    const sup = h.supporting.slice(0, 3).join('; ');
    lines.push({
      kind: 'hypothesis',
      text: diagText(
        locale,
        `Гипотеза (уверенность ${c}): ${h.label}${sup ? ` Сигналы: ${sup}.` : ''}`,
        `Hypothesis (confidence ${c}): ${h.label}${sup ? ` Signals: ${sup}.` : ''}`,
      ),
    });
  }

  for (const k of src.corrections.slice(0, 3)) {
    lines.push({
      kind: 'action',
      text: diagText(
        locale,
        `Коррекция P${k.priority}: ${k.title}${k.dose ? ` — ${k.dose}` : ''}.`,
        `Correction P${k.priority}: ${k.title}${k.dose ? ` — ${k.dose}` : ''}.`,
      ),
    });
  }

  if (!src.hypotheses.length) {
    lines.push({
      kind: 'caution',
      text: diagText(
        locale,
        'Данных для гипотез недостаточно — сначала заполни факты на этапе «Диагностика».',
        'Not enough data for hypotheses — fill facts on the “Diagnostics” stage first.',
      ),
    });
  }
  if (!src.corrections.length && src.hypotheses.length) {
    lines.push({
      kind: 'caution',
      text: diagText(
        locale,
        'Коррекции пока не выбраны — проверь этап «Коррекция» в хабе.',
        'No corrections selected yet — check the hub “Correction”.',
      ),
    });
  }
  if (src.retestLabels.length) {
    lines.push({
      kind: 'action',
      text: diagText(
        locale,
        `Повторная проверка: ${src.retestLabels[0]}. Сравнивать только в тех же условиях.`,
        `Retest: ${src.retestLabels[0]}. Compare only under the same conditions.`,
      ),
    });
  }

  return {
    title: diagText(locale, 'Объяснение словами', 'Plain-language explanation'),
    lines,
    disclaimer: diagText(
      locale,
      'Это пересказ уже рассчитанных фактов движков (без сети и без ИИ-диагноза). Не диагноз и не заменяет врача.',
      'This is a retelling of already computed engine facts (offline, no AI diagnosis). Not a diagnosis and does not replace a doctor.',
    ),
    hasContent: lines.length > 0,
  };
}
