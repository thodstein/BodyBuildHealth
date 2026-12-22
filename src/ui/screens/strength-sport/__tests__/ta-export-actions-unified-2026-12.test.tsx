/**
 * ta-export-actions-unified-2026-12.test.tsx — единый экспортный набор export+PlanView:
 *  - source-guard: StrengthExportActions держит все 7 общих действий через core/apk-share
 *    и copyText; Constructor/PlanView импортируют и рендерят его, без дублирующих вызовов;
 *  - UI: 7 кнопок (type=button, ≥44px, aria-label), статусы отчёта/дайджеста/печати/Telegram/
 *    CSV/XLSX/ICS, demoBlocked-гейт печати;
 *  - интеграция: PlanView и шаг «Экспорт» конструктора реально рендерят [data-ss="export-actions"].
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StrengthExportActions } from '../StrengthExportActions';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import type { StrengthSportPlan, StrengthSportInput } from '../../../../engines/strength-sport/strength-sport.types';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveCsvApk: vi.fn(),
  saveBlobApk: vi.fn(),
  copyOrShareText: vi.fn(),
  shareOutcomeLabel: vi.fn((o: string) =>
    o === 'shared'
      ? '📤 Отправлено'
      : o === 'saved'
        ? '💾 Сохранено'
        : o === 'copied'
          ? '📋 Скопировано'
          : '⚠ Не удалось',
  ),
}));

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: share.printHtmlApk,
  saveTextFileApk: share.saveTextFileApk,
  saveCsvApk: share.saveCsvApk,
  saveBlobApk: share.saveBlobApk,
  copyOrShareText: share.copyOrShareText,
  shareOutcomeLabel: share.shareOutcomeLabel,
}));

const ROOT = resolve(__dirname, '../../../../..');
const ACTIONS_PATH = 'src/ui/screens/strength-sport/StrengthExportActions.tsx';
const CTOR_PATH = 'src/ui/screens/strength-sport/StrengthSportConstructor.tsx';
const EXPORT_PATH = 'src/ui/screens/strength-sport/StrengthSportExportStep.tsx';
const VIEW_PATH = 'src/ui/screens/strength-sport/StrengthSportPlanView.tsx';

const ACTIONS_SRC = readFileSync(resolve(ROOT, ACTIONS_PATH), 'utf8');
const CTOR_SRC = readFileSync(resolve(ROOT, CTOR_PATH), 'utf8');
const EXPORT_SRC = readFileSync(resolve(ROOT, EXPORT_PATH), 'utf8');
const VIEW_SRC = readFileSync(resolve(ROOT, VIEW_PATH), 'utf8');

/** Не-комментарный код: JSX/блочные комментарии и строчные `//` убираются. */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/(^|[^:])\/\/.*$/, '$1'))
    .join('\n');
}

const EXPORT_BTN_IDS = [
  'export-copy',
  'export-print',
  'export-digest',
  'export-telegram',
  'export-csv',
  'export-xlsx',
  'export-ics',
] as const;

const WL_WORKMAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function buildPlan(over: Partial<StrengthSportInput> & Record<string, unknown> = {}): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: WL_WORKMAX,
    ...over,
  } as StrengthSportInput) as StrengthSportPlan;
}

function renderActions(
  plan: StrengthSportPlan,
  props: Partial<React.ComponentProps<typeof StrengthExportActions>> = {},
) {
  function Harness() {
    const [msg, setMsg] = React.useState('');
    return (
      <>
        <StrengthExportActions plan={plan} msg={msg} setMsg={setMsg} {...props} />
        <div data-testid="export-status">{msg}</div>
      </>
    );
  }
  return render(<Harness />);
}

function statusText(): string {
  return screen.getByTestId('export-status').textContent || '';
}

function renderView(plan: StrengthSportPlan) {
  const props: any = {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 3,
    bodyweight: 80,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: 0,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
    onMedleyChange: vi.fn(),
    annual: null,
    onAnnualChange: vi.fn(),
    annualCycleSel: null,
    onAnnualCycleSel: vi.fn(),
    rankedCycles: [],
    msg: '',
    setMsg: vi.fn(),
    seasonGppWeeks: 4,
    setSeasonGppWeeks: vi.fn(),
    seasonTransWeeks: 2,
    setSeasonTransWeeks: vi.fn(),
    onExportProgram: vi.fn(),
    onBuildSeason: vi.fn(),
    onBuildAnnualFromCycles: vi.fn(),
  };
  const Wrapper = () => {
    const [msg, setMsg] = React.useState('');
    return <StrengthSportPlanView {...props} msg={msg} setMsg={setMsg} />;
  };
  return render(<Wrapper />);
}

function openSection(container: HTMLElement, title: string) {
  const el = Array.from(container.querySelectorAll('section')).find((s) => (s.textContent || '').includes(title));
  if (!el) throw new Error(`Секция не найдена: ${title}`);
  const head = el.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  return el;
}

async function openExportStep(container: HTMLElement) {
  await waitFor(
    () => {
      const b = container.querySelector('[data-ss="steps"] button[data-step="export"]') as HTMLButtonElement | null;
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
    { timeout: 5000 },
  );
  fireEvent.click(container.querySelector('[data-ss="steps"] button[data-step="export"]')!);
  await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
}

let openSpy: ReturnType<typeof vi.fn>;
const origOpen = window.open;

beforeEach(() => {
  localStorage.clear();
  share.printHtmlApk.mockReset().mockResolvedValue('saved');
  share.saveTextFileApk.mockReset().mockResolvedValue('saved');
  share.saveCsvApk.mockReset().mockResolvedValue('saved');
  share.saveBlobApk.mockReset().mockResolvedValue('saved');
  share.copyOrShareText.mockReset().mockResolvedValue('copied');
  share.shareOutcomeLabel.mockClear();
  openSpy = vi.fn();
  window.open = openSpy as any;
});

afterEach(() => {
  cleanup();
  window.open = origOpen;
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Единый экспорт: source-guard', () => {
  it('StrengthExportActions импортирует core/apk-share и copyText, держит все 7 действий', () => {
    expect(ACTIONS_SRC).toMatch(/import \{[^}]*printHtmlApk[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(ACTIONS_SRC).toMatch(/import \{[^}]*copyOrShareText[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(ACTIONS_SRC).toContain("import { copyText } from './clipboard'");
    for (const needle of [
      'export const StrengthExportActions',
      'buildStrengthSportReport(',
      'buildStrengthPrintHtml(',
      'printHtmlApk(',
      'shareStrengthDigest(',
      'buildStrengthTelegramUrl(',
      'copyOrShareText(',
      'downloadStrengthCsv(',
      'downloadStrengthXlsx(',
      'downloadStrengthIcs(',
      "from '../../../core/apk-share'",
    ]) {
      expect(ACTIONS_SRC, needle).toContain(needle);
    }
    for (const id of EXPORT_BTN_IDS) expect(ACTIONS_SRC, id).toContain(`data-ss="${id}"`);
    expect((ACTIONS_SRC.match(/type="button"/g) || []).length).toBeGreaterThanOrEqual(7);
    expect((ACTIONS_SRC.match(/aria-label=/g) || []).length).toBeGreaterThanOrEqual(7);
    // demo-гейт печати и честные сообщения
    expect(ACTIONS_SRC).toContain('if (demoBlocked)');
    expect(ACTIONS_SRC).toContain('onDemoBlocked');
    expect(ACTIONS_SRC).toContain('⚠ Подтвердите демо-веса — план на placeholder-базе');
  });

  it('StrengthExportActions не использует нативные/браузерные пути выдачи', () => {
    const code = codeOnly(ACTIONS_SRC);
    for (const re of [
      /window\.open\s*\(/,
      /window\.print\s*\(/,
      /a\.download\s*=/,
      /navigator\.clipboard\.writeText/,
      /window\.confirm\s*\(/,
      /<select[\s>]/,
      /type="checkbox"/,
      /setAttribute\(\s*['"]download['"]/,
    ]) {
      expect(code, String(re)).not.toMatch(re);
    }
  });

  it('Constructor (через StrengthSportExportStep) и PlanView импортируют и рендерят StrengthExportActions', () => {
    expect(CTOR_SRC, 'Constructor: render шага экспорта').toContain('<StrengthSportExportStep');
    for (const [name, src] of [
      ['ExportStep', EXPORT_SRC],
      ['PlanView', VIEW_SRC],
    ] as const) {
      expect(src, `${name}: import`).toContain("import { StrengthExportActions } from './StrengthExportActions'");
      expect(src, `${name}: render`).toContain('<StrengthExportActions');
    }
  });

  it('в Constructor/ExportStep/PlanView не осталось дублирующих вызовов экспортных действий', () => {
    const ctorCode = codeOnly(CTOR_SRC);
    const exportCode = codeOnly(EXPORT_SRC);
    const viewCode = codeOnly(VIEW_SRC);
    const duplicateCalls = [
      'buildStrengthSportReport(',
      'buildStrengthPrintHtml(',
      'shareStrengthDigest(',
      'buildStrengthTelegramUrl(',
      'downloadStrengthCsv(',
      'downloadStrengthXlsx(',
      'downloadStrengthIcs(',
    ];
    for (const call of duplicateCalls) {
      if (call === 'buildStrengthSportReport(') {
        // PlanView использует отчёт в блоке Sinclair/DOTS вне экспортной секции — это по делу.
        const expStart = viewCode.indexOf('<div data-ss="exports">');
        const expEnd = viewCode.indexOf('<StrengthTrendsCard plan={plan} />');
        expect(expStart, 'PlanView exports start').toBeGreaterThan(-1);
        expect(expEnd, 'PlanView exports end').toBeGreaterThan(expStart);
        expect(viewCode.slice(expStart, expEnd), 'PlanView exports block').not.toContain(call);
        expect(viewCode.split(call).length - 1, 'PlanView legitimate report count').toBe(1);
        expect(viewCode).toContain('const reportLines = buildStrengthSportReport(plan)');
        continue;
      }
      expect(ctorCode, `Constructor duplicate ${call}`).not.toContain(call);
      expect(exportCode, `ExportStep duplicate ${call}`).not.toContain(call);
      expect(viewCode, `PlanView duplicate ${call}`).not.toContain(call);
    }
    const ctorExportStart = ctorCode.indexOf("{step === 'export' && (");
    const ctorExportEnd = ctorCode.indexOf("{step === 'plan' && plan && (");
    expect(ctorExportStart).toBeGreaterThan(-1);
    expect(ctorExportEnd).toBeGreaterThan(ctorExportStart);
    expect(ctorCode.slice(ctorExportStart, ctorExportEnd)).not.toContain('buildStrengthSportReport(');
    // Перенесённые общие вызовы не остались в PlanView-коде (в комментариях — допустимо для APK-маркеров).
    expect(viewCode).not.toContain('printHtmlApk(');
    expect(viewCode).not.toContain('copyOrShareText(');
    expect(ctorCode).not.toContain('copyOrShareText(');
  });
});

describe('StrengthExportActions: 7 кнопок и статусы', () => {
  it('7 кнопок: type=button, minHeight ≥44px, aria-label, data-ss=export-actions', () => {
    const plan = buildPlan();
    const { container } = renderActions(plan);
    expect(container.querySelector('[data-ss="export-actions"]')).toBeTruthy();
    for (const id of EXPORT_BTN_IDS) {
      const btn = container.querySelector(`[data-ss="${id}"]`) as HTMLButtonElement | null;
      expect(btn, id).toBeTruthy();
      expect(btn!.getAttribute('type'), id).toBe('button');
      expect(parseFloat(btn!.style.minHeight), id).toBeGreaterThanOrEqual(44);
      expect(btn!.getAttribute('aria-label') || '', id).toBeTruthy();
    }
  });

  it('msg родителя не дублирует live-region; standalone-статус остаётся role=status', async () => {
    const plan = buildPlan();
    const parent = render(<StrengthExportActions plan={plan} msg="Скопировано" setMsg={vi.fn()} />);
    expect(parent.container.querySelectorAll('[role="status"]').length).toBe(0);
    const hidden = Array.from(parent.container.querySelectorAll('span')).find(
      (s) => s.textContent === 'Скопировано',
    ) as HTMLElement | undefined;
    expect(hidden).toBeTruthy();
    expect(hidden!.getAttribute('aria-hidden')).toBe('true');
    expect(hidden!.getAttribute('aria-live')).toBeNull();
    parent.unmount();

    const standalone = render(<StrengthExportActions plan={plan} />);
    fireEvent.click(standalone.container.querySelector('[data-ss="export-copy"]')!);
    await waitFor(() => {
      const scoped = standalone.container.querySelector('[role="status"]') as HTMLElement | null;
      expect(scoped?.textContent).toContain('Скопировано');
    });
  });

  it('Копировать/Дайджест: copyText → «Скопировано» / «⚠ Не удалось скопировать»', async () => {
    const plan = buildPlan();
    const { container } = renderActions(plan);

    share.copyOrShareText.mockResolvedValueOnce('copied');
    fireEvent.click(container.querySelector('[data-ss="export-copy"]')!);
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    expect(String(share.copyOrShareText.mock.calls[0][0])).toContain('weightlifting');
    await waitFor(() => expect(statusText()).toContain('Скопировано'));

    share.copyOrShareText.mockResolvedValueOnce('copied');
    fireEvent.click(container.querySelector('[data-ss="export-digest"]')!);
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(2));
    const digestCopied = String(share.copyOrShareText.mock.calls[1][0]);
    expect(digestCopied).toContain('Стронг+ТА');
    // W5C: скопированный дайджест несёт provenance (как buildStrengthDigestWithHash/Telegram).
    expect(digestCopied).toContain('Происхождение:');
    await waitFor(() => expect(statusText()).toContain('Скопировано'));

    share.copyOrShareText.mockResolvedValueOnce('failed');
    fireEvent.click(container.querySelector('[data-ss="export-digest"]')!);
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(statusText()).toContain('⚠ Не удалось скопировать'));
  });

  it('Печать: printHtmlApk(html, strength-plan-<id>.html, digest) → статусы; window.open не вызывается', async () => {
    const plan = buildPlan();
    const { container } = renderActions(plan);

    fireEvent.click(container.querySelector('[data-ss="export-print"]')!);
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = share.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('Методика тренинга');
    expect(filename).toBe(`strength-plan-${plan.id}.html`);
    expect(String(fallback)).toContain('#strength-');
    await waitFor(() => expect(statusText()).toContain('🖨 Печать готова'));

    share.printHtmlApk.mockResolvedValueOnce('failed');
    fireEvent.click(container.querySelector('[data-ss="export-print"]')!);
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(statusText()).toContain('⚠ Не удалось напечатать план'));
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('Telegram: copyOrShareText(t.me/share/url, "Telegram") и статусы без window.open', async () => {
    const plan = buildPlan();
    const { container } = renderActions(plan);
    const btn = container.querySelector('[data-ss="export-telegram"]')!;

    fireEvent.click(btn);
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    const [url, title] = share.copyOrShareText.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/t\.me\/share\/url\?/);
    expect(title).toBe('Telegram');
    await waitFor(() => expect(statusText()).toContain('Ссылка скопирована — вставьте в Telegram'));
    expect(openSpy).not.toHaveBeenCalled();

    share.copyOrShareText.mockResolvedValueOnce('shared');
    fireEvent.click(btn);
    await waitFor(() => expect(statusText()).toContain('Ссылка отправлена'));

    share.copyOrShareText.mockResolvedValueOnce('failed');
    fireEvent.click(btn);
    await waitFor(() => expect(statusText()).toContain('⚠ Не удалось поделиться ссылкой'));
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('CSV/XLSX: статусы сохранён/не сохранён и HTML-XLS фолбэк', async () => {
    const plan = buildPlan();
    const { container } = renderActions(plan);
    const csvBtn = container.querySelector('[data-ss="export-csv"]')!;
    const xlsxBtn = container.querySelector('[data-ss="export-xlsx"]')!;

    share.saveCsvApk.mockResolvedValueOnce('saved');
    fireEvent.click(csvBtn);
    await waitFor(() => expect(statusText()).toContain('CSV сохранён'));

    share.saveCsvApk.mockResolvedValueOnce('failed');
    fireEvent.click(csvBtn);
    await waitFor(() => expect(statusText()).toContain('⚠ CSV не сохранён'));

    share.saveBlobApk.mockResolvedValueOnce('saved');
    fireEvent.click(xlsxBtn);
    await waitFor(() => expect(statusText()).toContain('XLSX сохранён'));

    share.saveBlobApk.mockResolvedValueOnce('failed');
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    fireEvent.click(xlsxBtn);
    await waitFor(() => expect(statusText()).toContain('XLS сохранён (HTML)'));

    share.saveBlobApk.mockResolvedValueOnce('failed');
    share.saveTextFileApk.mockResolvedValueOnce('failed');
    fireEvent.click(xlsxBtn);
    await waitFor(() => expect(statusText()).toContain('⚠ XLSX/XLS не сохранён'));
  });

  it('ICS: downloadStrengthIcs(plan, startDate); default из inputSnapshot.startDate; статусы', async () => {
    const plan = buildPlan();
    plan.weeksData.forEach((w) => w.sessions.forEach((s) => delete (s as any).date));
    (plan.inputSnapshot as any).startDate = '2027-03-01';

    const first = renderActions(plan);
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    fireEvent.click(first.container.querySelector('[data-ss="export-ics"]')!);
    await waitFor(() => expect(statusText()).toContain('ICS сохранён'));
    const firstCall = share.saveTextFileApk.mock.calls.at(-1)!;
    expect(String(firstCall[0])).toMatch(/\.ics$/);
    expect(String(firstCall[1])).toContain('DTSTART:20270301');

    cleanup();
    const second = renderActions(plan, { startDate: '2027-04-05' });
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    fireEvent.click(second.container.querySelector('[data-ss="export-ics"]')!);
    await waitFor(() => expect(statusText()).toContain('ICS сохранён'));
    const secondCall = share.saveTextFileApk.mock.calls.at(-1)!;
    expect(String(secondCall[1])).toContain('DTSTART:20270405');

    share.saveTextFileApk.mockResolvedValueOnce('failed');
    fireEvent.click(second.container.querySelector('[data-ss="export-ics"]')!);
    await waitFor(() => expect(statusText()).toContain('⚠ ICS не сохранён'));
  });

  it('demoBlocked: печать disabled, printHtmlApk не вызывается, показано demo-предупреждение', () => {
    const plan = buildPlan();
    const onDemoBlocked = vi.fn();
    const { container } = renderActions(plan, { demoBlocked: true, onDemoBlocked });
    const printBtn = container.querySelector('[data-ss="export-print"]') as HTMLButtonElement;
    expect(printBtn.disabled).toBe(true);
    expect(printBtn.getAttribute('title') || '').toContain('Подтвердите демо-веса');
    const hint = container.querySelector('[data-ss="export-demo-hint"]') as HTMLElement | null;
    expect(hint).toBeTruthy();
    expect(hint!.textContent || '').toContain('Подтвердите демо-веса');
    fireEvent.click(printBtn);
    expect(share.printHtmlApk).not.toHaveBeenCalled();
  });
});

describe('Интеграция: PlanView и Constructor рендерят StrengthExportActions', () => {
  it('PlanView: [data-ss="exports"] содержит [data-ss="export-actions"], общие и специфичные кнопки', async () => {
    const plan = buildPlan();
    const { container } = renderView(plan);
    const exp = openSection(container, 'Экспорт и шаринг');
    expect(container.querySelector('[data-ss="exports"]')).toBeTruthy();
    const actions = exp.querySelector('[data-ss="export-actions"]') as HTMLElement | null;
    expect(actions).toBeTruthy();
    for (const id of EXPORT_BTN_IDS) {
      expect(within(actions!).getByRole('button', { name: new RegExp(ariaNameFor(id)) }), id).toBeTruthy();
      expect(actions!.querySelector(`[data-ss="${id}"]`), id).toBeTruthy();
    }
    expect(within(exp).getByRole('button', { name: /🏋 Тренировка/ })).toBeTruthy();
    expect(within(exp).getByRole('button', { name: /🏁 Старт/ })).toBeTruthy();
    expect(within(exp).getByRole('button', { name: /В программу/ })).toBeTruthy();

    fireEvent.click(within(actions!).getByRole('button', { name: /🖨 Печать/ }));
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(1));
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('Constructor (шаг export): рендерит [data-ss="export-actions"] и свои JSON/тренер/импорт', async () => {
    const plan = buildPlan();
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(plan));
    const { container } = render(<StrengthSportConstructor />);
    await openExportStep(container);
    expect(container.querySelector('[data-ss="export-actions"]')).toBeTruthy();
    for (const id of EXPORT_BTN_IDS) {
      expect(container.querySelector(`[data-ss="${id}"]`), id).toBeTruthy();
    }
    expect(container.querySelector('[data-ss="export-json"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="export-coach"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="import-plan-btn"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: /В программу/ })).toBeTruthy();
  }, 30000);
});

function ariaNameFor(id: (typeof EXPORT_BTN_IDS)[number]): string {
  switch (id) {
    case 'export-copy':
      return 'Копировать';
    case 'export-print':
      return 'Печать';
    case 'export-digest':
      return 'Дайджест';
    case 'export-telegram':
      return 'Поделиться в Telegram';
    case 'export-csv':
      return 'CSV';
    case 'export-xlsx':
      return 'XLSX';
    case 'export-ics':
      return 'План \\.ics';
  }
}
