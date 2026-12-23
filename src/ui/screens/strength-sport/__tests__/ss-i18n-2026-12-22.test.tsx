/**
 * ss-i18n-2026-12-22.test.tsx — F-15: каркас RU/EN для ключевых строк силового
 * планировщика ТА/стронгмена.
 *
 * Дефолт RU (общий locale-store `he_locale_v1`), переключатель RU/EN меняет
 * ключевые строки меню/шапки; все ключевые строки имеют EN-перевод (гард против
 * «полу-EN»). Глубокие легаси-блоки остаются RU-only — это остаток, не полный EN.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { attemptCardLine } from '../../../../engines/strength-sport/strength-sport-ta-card.engine';
import { shareOutcomeLabel } from '../../../../core/apk-share';
import { getLocale, setLocale } from '../../../../data/interactions-labels';
import type { StrengthSportExplanationNode } from '../../../../engines/strength-sport/strength-sport-plan-explanations.engine';
import { SS_EN_DICT, SS_I18N_KEY_STRINGS, ssT, useSsT } from '../strength-sport-i18n';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportLocaleToggle } from '../StrengthSportLocaleToggle';
import { StrengthSportOutsideStep } from '../StrengthSportOutsideStep';
import { StrengthSportCheckinCard } from '../StrengthSportCheckinCard';
import { SsWhyNodeView, safeExplainNode } from '../SsWhyNodeView';

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('F-15: словарь RU/EN', () => {
  it('каждая ключевая строка меню/кнопок имеет непустой EN-перевод, отличный от RU', () => {
    expect(SS_I18N_KEY_STRINGS.length).toBeGreaterThan(20);
    for (const key of SS_I18N_KEY_STRINGS) {
      const en = SS_EN_DICT[key];
      expect(en, `нет EN-перевода для «${key}»`).toBeTruthy();
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
    }
  });

  it('все записи SS_EN_DICT имеют непустой EN-перевод, отличный от RU', () => {
    for (const [ru, en] of Object.entries(SS_EN_DICT)) {
      expect(typeof en, `EN для «${ru}» — строка`).toBe('string');
      expect(en.trim().length, `пустой EN для «${ru}»`).toBeGreaterThan(0);
      expect(en, `EN совпадает с RU для «${ru}»`).not.toBe(ru);
    }
  });

  it('ssT: RU по умолчанию, EN из словаря, неизвестная строка → честный RU-fallback', () => {
    expect(ssT('ru', 'План')).toBe('План');
    expect(ssT('en', 'План')).toBe('Plan');
    expect(ssT('en', 'неизвестная строка')).toBe('неизвестная строка');
    expect(ssT('ru', 'неизвестная строка')).toBe('неизвестная строка');
  });

  it('useSsT отдаёт L(ru, en?) и реагирует на смену locale', () => {
    let api: ReturnType<typeof useSsT> | null = null;
    const Probe: React.FC = () => {
      api = useSsT();
      return <span>{api.L('План')}</span>;
    };
    const { container } = render(<Probe />);
    expect(container.textContent).toBe('План');
    expect(api!.locale).toBe('ru');
    act(() => setLocale('en'));
    expect(container.textContent).toBe('Plan');
    expect(api!.locale).toBe('en');
  });
});

describe('F-15: переключатель RU/EN меняет ключевые строки UI', () => {
  it('StrengthSportLocaleToggle: aria-pressed и переключение locale', () => {
    const { container } = render(<StrengthSportLocaleToggle />);
    const ru = container.querySelector('[data-ss="ss-locale-ru"]') as HTMLButtonElement;
    const en = container.querySelector('[data-ss="ss-locale-en"]') as HTMLButtonElement;
    expect(ru).toBeTruthy();
    expect(en).toBeTruthy();
    expect(ru.type).toBe('button');
    expect(en.type).toBe('button');
    expect(ru.getAttribute('aria-label')).toBeTruthy();
    expect(en.getAttribute('aria-label')).toBeTruthy();
    expect(ru.getAttribute('aria-pressed')).toBe('true');
    expect(en.getAttribute('aria-pressed')).toBe('false');
    expect(ru.style.minHeight).toBe('44px');
    expect(en.style.minHeight).toBe('44px');
    fireEvent.click(en);
    expect(getLocale()).toBe('en');
    expect(en.getAttribute('aria-pressed')).toBe('true');
    expect(ru.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(ru);
    expect(getLocale()).toBe('ru');
  });

  it('Constructor: EN переводит заголовок PRO и кнопки шапки, RU возвращает исходный текст', () => {
    const { container } = render(<StrengthSportConstructor />);
    expect(container.textContent).toContain('Тяжёлая атлетика — PRO');
    expect(container.textContent).toContain('Мои планы');

    const en = container.querySelector('[data-ss="ss-locale-en"]') as HTMLButtonElement;
    expect(en, 'в шапке мастера должен быть переключатель RU/EN').toBeTruthy();
    fireEvent.click(en);

    expect(getLocale()).toBe('en');
    expect(container.textContent).toContain('Olympic Weightlifting — PRO');
    expect(container.textContent).not.toContain('Тяжёлая атлетика — PRO');
    expect(container.textContent).toContain('My plans');
    expect(container.textContent).toContain('Start over');
    // Переключение режима работы переводит подписи и описание.
    expect(container.textContent).toContain('Quick');
    expect(container.textContent).toContain('Normal');

    const ru = container.querySelector('[data-ss="ss-locale-ru"]') as HTMLButtonElement;
    fireEvent.click(ru);
    expect(getLocale()).toBe('ru');
    expect(container.textContent).toContain('Тяжёлая атлетика — PRO');
    expect(container.textContent).toContain('Мои планы');
  });

  it('StrengthSportOutsideStep: EN переводит заголовок, подписи и aria-label, RU возвращает исходный текст', () => {
    const { container } = render(
      <StrengthSportOutsideStep
        outsideEnabled
        setOutsideEnabled={() => {}}
        outside={{ sessionsPerWeek: 2, avgDurationMin: 60, avgSRPE: 7 }}
        setOutside={() => {}}
        outsideMetrics={null}
        diaryLoad={null}
        acwr={null}
        navRow={null}
      />,
    );
    expect(container.textContent).toContain('Вне зала — поле / кроссфит');
    expect(container.textContent).toContain('Нагрузка вне зала');
    expect(container.textContent).toContain('Сессий / нед');
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe(
      'Вне зала: сессий в неделю',
    );

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Outside the gym — field / crossfit');
    expect(container.textContent).toContain('Outside-gym load');
    expect(container.textContent).toContain('Sessions / wk');
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe(
      'Outside the gym: sessions per week',
    );
    expect(container.textContent).not.toContain('Вне зала — поле / кроссфит');
  });

  it('StrengthSportCheckinCard: RU по умолчанию, EN переводит заголовок/подписи/aria-label/сообщения, RU возвращает исходный текст', () => {
    const { container } = render(
      <StrengthSportCheckinCard
        checkin={{ eventFatigue: 1, grip: 2, back: 1, sleep: 2, appetite: 1 }}
        setCheckin={vi.fn()}
        setAutoDeload={vi.fn()}
        setMsg={vi.fn()}
        clearMsgLater={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('Чек-ин недели');
    expect(container.textContent).toContain('1.4/5 · делод?');
    const head = screen.getByRole('button', { name: /Чек-ин недели/ });
    if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe('Усталость event-дня');
    expect(container.textContent).toContain('Усталость event-дня');
    expect(container.textContent).toContain('Скор 1.4/5');
    expect(container.textContent).toContain('Включить сейчас');
    expect(container.textContent).toContain('Сохранить чек-ин');

    // Свернуть, чтобы снова показать summary, и переключить locale.
    fireEvent.click(screen.getByRole('button', { name: /Чек-ин недели/ }));
    act(() => setLocale('en'));
    expect(container.textContent).toContain('Weekly check-in');
    expect(container.textContent).not.toContain('Чек-ин недели');
    expect(container.textContent).toContain('1.4/5 · deload?');
    fireEvent.click(screen.getByRole('button', { name: /Weekly check-in/ }));
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe('Event-day fatigue');
    expect(container.textContent).toContain('Event-day fatigue');
    expect(container.textContent).toContain('Score 1.4/5');
    expect(container.textContent).toContain('Enable now');
    expect(container.textContent).toContain('Save check-in');

    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Чек-ин недели');
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe('Усталость event-дня');
  });

  it('SsWhyNodeView: fallback и подписи переводятся на рендере, смена locale реактивна; node data остаётся RU', () => {
    const node = safeExplainNode(() => {
      throw new Error('boom');
    }, 'Почему такой план?');
    expect(node.summary).toBe('Пояснение недоступно: нет данных.');
    expect(node.source).toEqual(['источник не указан']);
    expect(node.dataGaps).toEqual(['не удалось построить пояснение']);

    const { container } = render(<SsWhyNodeView node={node} workMode="normal" />);
    expect(container.textContent).toContain('Пояснение недоступно: нет данных.');
    expect(container.textContent).toContain('derived · по фактам плана');
    expect(container.textContent).toContain('источник не указан');
    expect(container.textContent).toContain('не удалось построить пояснение');

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Explanation unavailable: no data.');
    expect(container.textContent).toContain('derived · from plan facts');
    expect(container.textContent).toContain('source not specified');
    expect(container.textContent).toContain('failed to build explanation');
    expect(container.textContent).not.toContain('Пояснение недоступно: нет данных.');
    expect(container.querySelector('[data-ss="why-node"]')?.getAttribute('data-node-id')).toBe('why-unavailable');
    expect(node.summary).toBe('Пояснение недоступно: нет данных.');

    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Пояснение недоступно: нет данных.');
    expect(container.textContent).toContain('derived · по фактам плана');
  });

  it('SsWhyNodeView: уровень/провенанс/оговорка реактивно переключаются RU/EN', () => {
    const node: StrengthSportExplanationNode = {
      id: 'why-reactivity',
      level: 'set',
      title: 'Сет 1',
      summary: 'Сводка',
      details: [],
      source: ['strength-sport-evidence'],
      evidence: { source: 'evidence-registry', level: 'high', tag: 'ACWR' },
      uncertainty: { level: 'derived', note: 'заметка' },
      provenance: 'trace',
    };
    const { container } = render(<SsWhyNodeView node={node} workMode="normal" />);
    expect(container.textContent).toContain('Уровень: высокий');
    expect(container.textContent).toContain(' · тег ACWR');
    expect(container.textContent).toContain('trace · decisionTrace');
    expect(container.textContent).toContain('Уровень/оговорка: производное (расчёт)');

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Level: high');
    expect(container.textContent).toContain(' · tag ACWR');
    expect(container.textContent).toContain('trace · decision trace');
    expect(container.textContent).toContain('Level/caveat: derived (calculation)');
    expect(container.textContent).not.toContain('Уровень: высокий');
  });
});

describe('F-15: фиксы ревью — стабильный L, локальные исходы и канонический RU в данных', () => {
  it('useSsT: L стабилен между рендерами без смены locale и меняется при смене locale', () => {
    const refs: Array<ReturnType<typeof useSsT>['L']> = [];
    const Probe: React.FC = () => {
      const [n, setN] = React.useState(0);
      const api = useSsT();
      refs.push(api.L);
      return (
        <button type="button" onClick={() => setN((v) => v + 1)}>
          {n}:{api.L('План')}
        </button>
      );
    };
    const { container } = render(<Probe />);
    const first = refs[refs.length - 1];
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(refs[refs.length - 1], 'L не пересоздаётся на обычном рендере').toBe(first);
    act(() => setLocale('en'));
    expect(refs[refs.length - 1], 'L обновляется при смене locale').not.toBe(first);
    expect(container.textContent).toContain('Plan');
    act(() => setLocale('ru'));
    expect(container.textContent).toContain('План');
  });

  it('attemptCardLine: RU по умолчанию, EN по locale (TaReferencePanel/PlanWlMeetCard передают locale)', () => {
    expect(attemptCardLine()).toBe('1:00 · 2 изменения · последний вызов 0:30');
    expect(attemptCardLine({}, 'en')).toBe('1:00 · 2 changes · last call 0:30');
    const dir = resolve(__dirname, '..');
    for (const f of ['TaReferencePanel.tsx', 'PlanWlMeetCard.tsx']) {
      const src = readFileSync(resolve(dir, f), 'utf8');
      expect(src, `${f}: locale передан в attemptCardLine`).toContain('attemptCardLine({}, locale)');
    }
  });

  it('shareOutcomeLabel: локальные исходы в export/season-контроллере передают locale', () => {
    expect(shareOutcomeLabel('saved', 'en')).toBe('💾 Saved');
    expect(shareOutcomeLabel('copied', 'en')).toBe('📋 Copied');
    expect(shareOutcomeLabel('failed', 'en')).toBe('⚠ Failed');
    expect(shareOutcomeLabel('saved')).toBe('💾 Сохранено');
    const dir = resolve(__dirname, '..');
    const actions = readFileSync(resolve(dir, 'StrengthExportActions.tsx'), 'utf8');
    const controller = readFileSync(resolve(dir, 'strength-sport-season-controller.ts'), 'utf8');
    expect(actions).toContain('shareOutcomeLabel(out, locale)');
    expect(controller.match(/shareOutcomeLabel\(out, locale\)/g)?.length).toBe(2);
    expect(controller).toContain('const { locale, L } = useSsT();');
  });

  it('Constructor: персист (rationale/adaptations/nutrition note) остаётся каноническим RU без L(); EN-подписи ПМ/режима/мобильности переведены', () => {
    const src = readFileSync(resolve(__dirname, '..', 'StrengthSportConstructor.tsx'), 'utf8');
    expect(src).not.toMatch(/p\.rationale\.push\(\s*L\(/);
    expect(src).not.toMatch(/reason:\s*L\('critical:/);
    expect(src).not.toContain('note: L(`TA/стронг');
    expect(src).toContain("p.rationale.push('CRITICAL gate: объём ×0.85 RIR+1 (score≤49)')");
    expect(src).toContain("reason: 'critical: объём ×0.85, RIR+1'");
    expect(src).toContain('note: `TA/стронг ${input.mode} ${input.weeks}нед`');
    expect(src).toContain('SS_WM_LABEL_EN');
    expect(src).toContain('SS_MODE_EN');
    expect(src).toContain('SS_MOBILITY_EN');
    expect(src).not.toMatch(
      /aria-label=\{L\(`\$\{WM_LABEL_RU\[k\] \|\| k\}, кг`, `\$\{WM_LABEL_RU\[k\] \|\| k\}, kg`\)\}/,
    );
  });
});
