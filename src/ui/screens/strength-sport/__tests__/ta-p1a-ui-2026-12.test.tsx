/**
 * ta-p1a-ui-2026-12.test.tsx — P1 UI-пакет A конструктора ТА/стронга
 * (docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §5.2):
 *  P1-10: кнопка «✈ Поделиться в Telegram» в экспортной карточке (share-URL, тост).
 *  P1-5: шаг «Качество» — все 16 WL-фаз (без slice(0,8)) + SM-группа для стронга, лимит 2.
 *  P1-6: женский режим «По самочувствию» → inputSnapshot.femalePhaseMode/femaleSymptomVolumePct,
 *        карточка «Тазовое дно» только для sex==='female'.
 *  P1-3: мультистарт 2–3 стартов — сезон из GPP + пиковых блоков (все weightlifting для ТА).
 *  P1-9: экспорт JSON, импорт JSON/CSV, «Пакет тренеру».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { WL_WEAKPOINT_LABELS } from '../../../../engines/strength-sport/strength-sport-weakpoint';
import { SM_WEAKPOINT_LABELS } from '../../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import { exportPlanJson, exportPlanCsv } from '../../../../engines/strength-sport/strength-sport-plan-io.engine';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const ANNUAL_KEY = 'he_strength_annual_v1';
const TEST_TIMEOUT = 40000;

// Оригиналы браузерных API: тесты экспорта подменяют их и обязаны вернуть назад.
const origOpen = window.open;
const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;
const origAnchorClick = HTMLAnchorElement.prototype.click;
const origClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  vi.restoreAllMocks();
  window.open = origOpen;
  URL.createObjectURL = origCreateObjectURL;
  URL.revokeObjectURL = origRevokeObjectURL;
  HTMLAnchorElement.prototype.click = origAnchorClick;
  if (origClipboardDesc) {
    Object.defineProperty(navigator, 'clipboard', origClipboardDesc);
  } else {
    try {
      delete (navigator as any).clipboard;
    } catch {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    }
  }
});

function makePlan(
  mode: 'weightlifting' | 'strongman' | 'hybrid' = 'weightlifting',
  patch: Record<string, any> = {},
): any {
  const plan = buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: {
      backSquat: 140,
      deadlift: 180,
      snatch: 80,
      cleanJerk: 100,
      frontSquat: 120,
      overheadPress: 70,
      yokeWalk: 220,
      farmersWalk: 150,
      atlasStone: 110,
    },
  } as any) as any;
  return { ...plan, ...patch };
}

function toastText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
}

function stepBtn(container: HTMLElement, id: string): HTMLButtonElement | null {
  return container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
}

async function openStep(container: HTMLElement, id: string) {
  await waitFor(
    () => {
      const b = stepBtn(container, id);
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
    { timeout: 5000 },
  );
  fireEvent.click(stepBtn(container, id)!);
}

async function openExport(container: HTMLElement) {
  await openStep(container, 'export');
  await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
}

/** Файл для input[type=file]: jsdom не читает File.text()/FileReader одинаково надёжно. */
function testFile(name: string, text: string, type = 'application/json') {
  const f = new File([text], name, { type });
  try {
    Object.defineProperty(f, 'text', { value: async () => text, configurable: true });
  } catch {}
  return f as File;
}

describe('P1-10: Telegram-шаринг в экспортной карточке', () => {
  it(
    'кнопка «Поделиться в Telegram» отдаёт share-URL через copyOrShareText, без window.open',
    async () => {
      const plan = makePlan('weightlifting');
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      const openSpy = vi.fn();
      window.open = openSpy as any;
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

      const { container } = render(<StrengthSportConstructor />);
      await openExport(container);

      const btn = await screen.findByRole('button', { name: /Поделиться в Telegram/ });
      fireEvent.click(btn);
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

      const url = String(writeText.mock.calls[0][0]);
      expect(url).toMatch(/^https:\/\/t\.me\/share\/url\?/);
      expect(url).toContain('strength-');
      await waitFor(() => expect(toastText(container)).toContain('Ссылка скопирована'));
      expect(openSpy).not.toHaveBeenCalled();
    },
    TEST_TIMEOUT,
  );
});

describe('P1-5: все WL-фазы + SM-фазы для стронга на шаге «Качество»', () => {
  it(
    'ТА: показаны все 16 WL-меток (вкл. press_start), лимит 2 и снятие выбора',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting')));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'quality');
      await screen.findByText('Слабые точки', { selector: 'div' }, { timeout: 5000 });

      const wlGroup = container.querySelector('[data-ss="wl-weakpoints"]') as HTMLElement | null;
      expect(wlGroup).toBeTruthy();
      const wlKeys = Object.keys(WL_WEAKPOINT_LABELS);
      expect(wlKeys.length).toBeGreaterThanOrEqual(16);
      expect(wlGroup!.querySelectorAll('button.kit-chiptoggle').length).toBe(wlKeys.length);

      // Метка за пределами старого среза 8 (press_start — последняя в карте).
      const pressLabel = WL_WEAKPOINT_LABELS.press_start;
      const pressChip = within(wlGroup!).getByRole('button', { name: pressLabel });
      expect(pressChip).toBeTruthy();
      expect(container.querySelector('[data-ss="sm-weakpoints"]')).toBeNull();

      const buttons = within(wlGroup!).getAllByRole('button');
      const first = buttons[0];
      const second = buttons[1];
      fireEvent.click(first);
      fireEvent.click(second);
      expect(first.getAttribute('aria-pressed')).toBe('true');
      expect(second.getAttribute('aria-pressed')).toBe('true');
      expect(wlGroup!.querySelectorAll('button[data-active="true"]').length).toBe(2);

      // Третий не добавляется (кап 2).
      fireEvent.click(pressChip);
      expect(pressChip.getAttribute('aria-pressed')).toBe('false');
      expect(wlGroup!.querySelectorAll('button[data-active="true"]').length).toBe(2);

      // Снятие выбранного освобождает слот.
      fireEvent.click(first);
      expect(first.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(pressChip);
      expect(pressChip.getAttribute('aria-pressed')).toBe('true');
      expect(wlGroup!.querySelectorAll('button[data-active="true"]').length).toBe(2);
    },
    TEST_TIMEOUT,
  );

  it(
    'Стронг: группа SM-фаз (data-ss="sm-weakpoints") с общим лимитом 2',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('strongman')));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'quality');
      await screen.findByText('Слабые точки', { selector: 'div' }, { timeout: 5000 });

      const smGroup = container.querySelector('[data-ss="sm-weakpoints"]') as HTMLElement | null;
      expect(smGroup).toBeTruthy();
      const smKeys = Object.keys(SM_WEAKPOINT_LABELS);
      expect(smKeys.length).toBeGreaterThan(0);
      expect(smGroup!.querySelectorAll('button.kit-chiptoggle').length).toBe(smKeys.length);
      expect(within(smGroup!).getByRole('button', { name: SM_WEAKPOINT_LABELS.farmers_grip })).toBeTruthy();
      expect(container.querySelector('[data-ss="wl-weakpoints"]')).toBeTruthy();

      const wlGroup = container.querySelector('[data-ss="wl-weakpoints"]') as HTMLElement;
      const wlFirst = within(wlGroup).getAllByRole('button')[0];
      const smButtons = within(smGroup!).getAllByRole('button');
      const smFirst = smButtons[0];
      const smSecond = smButtons[1];

      fireEvent.click(wlFirst);
      fireEvent.click(smFirst);
      expect(smFirst.getAttribute('aria-pressed')).toBe('true');
      // Третий в сумме (WL + SM) не добавляется.
      fireEvent.click(smSecond);
      expect(smSecond.getAttribute('aria-pressed')).toBe('false');
    },
    TEST_TIMEOUT,
  );
});

describe('P1-6: женский режим «По самочувствию» + карточка «Тазовое дно»', () => {
  it(
    'выбор female → «По самочувствию» −10% → snapshot плана; карточка «Тазовое дно» видна и переживает ремаунт',
    async () => {
      const view = render(<StrengthSportConstructor />);
      const { container } = view;
      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));

      const sexBtn = screen.getByLabelText('Пол');
      fireEvent.click(sexBtn);
      const sexDialog = await screen.findByRole('dialog', { name: 'Пол' }, { timeout: 5000 });
      fireEvent.click(within(sexDialog).getByText('Женский'));
      expect(sexBtn.textContent).toContain('Женский');

      // Карточка «Тазовое дно» — только в женском режиме.
      const pelvic = container.querySelector('[data-ss="pelvic-floor-card"]') as HTMLElement | null;
      expect(pelvic).toBeTruthy();
      expect(pelvic!.textContent || '').toContain('Тазовое дно');
      // Волна 15: карточка ленивая (lazyBody) — раскрываем перед проверкой тела.
      const pelvicHead = pelvic!.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
      expect(pelvicHead).toBeTruthy();
      if (pelvicHead!.getAttribute('aria-expanded') !== 'true') fireEvent.click(pelvicHead!);
      expect(pelvic!.textContent || '').toContain('не диагноз');

      // Открыть «Женский скрининг».
      const femaleTitle = screen.getByText('Женский скрининг', { selector: 'div' });
      const femaleSection = femaleTitle.closest('section') as HTMLElement;
      expect(femaleSection).toBeTruthy();
      const head = femaleSection.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
      expect(head).toBeTruthy();
      if (head!.getAttribute('aria-expanded') !== 'true') fireEvent.click(head!);

      // Фаза цикла → По самочувствию.
      fireEvent.click(screen.getByLabelText('Фаза цикла'));
      const phaseDialog = await screen.findByRole('dialog', { name: 'Фаза цикла' }, { timeout: 5000 });
      fireEvent.click(within(phaseDialog).getByText('По самочувствию'));

      const symBtn = await screen.findByLabelText('Снижение по самочувствию', {}, { timeout: 5000 });
      fireEvent.click(symBtn);
      const pctDialog = await screen.findByRole('dialog', { name: 'Снижение по самочувствию' }, { timeout: 5000 });
      fireEvent.click(within(pctDialog).getByText((t) => /10\s*%/.test(t)));

      fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
      fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
      fireEvent.click(screen.getByText(/Собрать план/));
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });

      await waitFor(
        () => {
          const raw = localStorage.getItem(PLAN_KEY);
          expect(raw).toBeTruthy();
          const saved = JSON.parse(raw!);
          expect(saved.inputSnapshot?.femalePhaseMode).toBe('symptoms');
          expect(saved.inputSnapshot?.femaleSymptomVolumePct).toBe(10);
        },
        { timeout: 10000 },
      );

      // Ремаунт: режим и % восстанавливаются из inputSnapshot (эффект гидратации).
      view.unmount();
      const second = render(<StrengthSportConstructor />);
      // Волна 5: шаг тоже переживает remount (черновик → «5 План»), открываем «2 Атлет» пилюлей.
      await openStep(second.container, 'athlete');
      await waitFor(
        () => {
          const sym = screen.queryByLabelText('Снижение по самочувствию');
          expect(sym).toBeTruthy();
          expect(sym!.textContent || '').toContain('10');
        },
        { timeout: 5000 },
      );
      expect(second.container.querySelector('[data-ss="pelvic-floor-card"]')).toBeTruthy();
      expect(screen.getByLabelText('Фаза цикла').textContent || '').toContain('По самочувствию');
    },
    TEST_TIMEOUT,
  );

  it(
    'календарь цикла и категория IWF восстанавливаются из inputSnapshot после ремаунта',
    async () => {
      const plan = makePlan('weightlifting');
      plan.inputSnapshot = {
        ...(plan.inputSnapshot || {}),
        sex: 'female',
        femalePhaseMode: 'calendar',
        femaleCycleStartDate: '2027-01-05',
        femaleCycleLengthDays: 30,
        femaleLutealVolumePct: 15,
        wlCategoryKg: 69,
      } as any;
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));

      render(<StrengthSportConstructor />);
      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));

      const cycleStart = (await screen.findByLabelText('Первый день цикла', {}, { timeout: 5000 })) as HTMLInputElement;
      expect(cycleStart.value).toBe('2027-01-05');
      expect(screen.getByLabelText('Длина цикла').textContent || '').toContain('30 дн');
      expect(screen.getByLabelText('Снижение в лютеиновой').textContent || '').toContain('−15%');
      expect(screen.getByLabelText('Категория IWF').textContent || '').toContain('69');
    },
    TEST_TIMEOUT,
  );
});

describe('P1-3: мультистарт 2–3 стартов', () => {
  it(
    'собирает сезон из GPP + пиковых блоков: ТА → все weightlifting, даты стартов, totalWeeks',
    async () => {
      const plan = makePlan('weightlifting');
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), competitionDate: '2027-01-15' };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));

      const { container } = render(<StrengthSportConstructor />);
      await openExport(container);

      const block = container.querySelector('[data-ss="multi-meet"]') as HTMLElement | null;
      expect(block).toBeTruthy();
      expect(block!.textContent || '').toContain('Мультистарт: 2–3 старта');
      const input2 = within(block!).getByLabelText('Дата 2-го старта') as HTMLInputElement;
      const input3 = within(block!).getByLabelText('Дата 3-го старта') as HTMLInputElement;
      expect(input2.type).toBe('date');
      expect(input3.type).toBe('date');
      const buildBtn = within(block!).getByRole('button', {
        name: /Собрать сезон из 2–3 стартов/,
      }) as HTMLButtonElement;
      expect(buildBtn.disabled).toBe(false);

      // Без даты 2-го старта — ошибка, сезон не пишется.
      fireEvent.click(buildBtn);
      await waitFor(() => expect(toastText(container)).toContain('Укажите дату 2-го старта'));
      expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();

      // 2 старта: 2027-01-15 (из competitionDate) + 2027-03-20.
      fireEvent.change(input2, { target: { value: '2027-03-20' } });
      expect(input2.value).toBe('2027-03-20');
      fireEvent.click(buildBtn);
      await waitFor(() => expect(localStorage.getItem(ANNUAL_KEY)).toBeTruthy(), { timeout: 15000 });

      let ann = JSON.parse(localStorage.getItem(ANNUAL_KEY)!);
      let built = ann.blocks.filter((b: any) => b.status === 'built');
      expect(built.length).toBe(2);
      expect(built.map((b: any) => b.competitionDate)).toEqual(['2027-01-15', '2027-03-20']);
      expect(built.every((b: any) => b.plan?.mode === 'weightlifting')).toBe(true);
      expect(ann.blocks.every((b: any) => b.mode === 'weightlifting')).toBe(true);
      expect(ann.blocks.some((b: any) => b.mode === 'strongman')).toBe(false);
      expect(ann.blocks.some((b: any) => String(b.id).startsWith('gpp_'))).toBe(true);
      expect(ann.totalWeeks).toBeGreaterThan(0);
      expect(ann.blocks.reduce((a: number, b: any) => a + b.weeks, 0)).toBe(ann.totalWeeks);

      // Мультистарт: у каждого блока свой старт за 41 день (6 недель) до своего старта,
      // competitionDate дошёл до плана, последняя неделя подходит к дате старта.
      for (const b of built) {
        expect(b.plan.inputSnapshot?.competitionDate).toBe(b.competitionDate);
        const startIso = b.plan.inputSnapshot?.startDate;
        expect(startIso, `startDate блока ${b.id}`).toBeTruthy();
        const startDiff = Math.round(
          (Date.parse(`${b.competitionDate}T00:00:00Z`) - Date.parse(`${startIso}T00:00:00Z`)) / 86400000,
        );
        expect(startDiff).toBe(41);
        const lastWeek = b.plan.weeksData[b.plan.weeksData.length - 1];
        const sessionDates = (lastWeek?.sessions || [])
          .map((s: any) => s.date)
          .filter((x: unknown): x is string => typeof x === 'string')
          .sort();
        expect(sessionDates.length).toBeGreaterThan(0);
        const lastDate = sessionDates[sessionDates.length - 1];
        const daysToMeet = Math.round(
          (Date.parse(`${b.competitionDate}T00:00:00Z`) - Date.parse(`${lastDate}T00:00:00Z`)) / 86400000,
        );
        expect(daysToMeet).toBeGreaterThanOrEqual(0);
        expect(daysToMeet).toBeLessThanOrEqual(8);
      }
      expect(built[0].plan.inputSnapshot.startDate).not.toBe(built[1].plan.inputSnapshot.startDate);

      // 3 старта: + 2027-05-30.
      fireEvent.change(input3, { target: { value: '2027-05-30' } });
      expect(input3.value).toBe('2027-05-30');
      fireEvent.click(buildBtn);
      await waitFor(
        () => {
          const raw = localStorage.getItem(ANNUAL_KEY);
          expect(raw).toBeTruthy();
          expect(JSON.parse(raw!).blocks.filter((b: any) => b.status === 'built').length).toBe(3);
        },
        { timeout: 15000 },
      );

      ann = JSON.parse(localStorage.getItem(ANNUAL_KEY)!);
      built = ann.blocks.filter((b: any) => b.status === 'built');
      expect(built.map((b: any) => b.competitionDate)).toEqual(['2027-01-15', '2027-03-20', '2027-05-30']);
      expect(ann.blocks.every((b: any) => b.mode === 'weightlifting')).toBe(true);
      expect(ann.blocks.some((b: any) => b.mode === 'strongman')).toBe(false);
      expect(ann.totalWeeks).toBeGreaterThan(0);
    },
    TEST_TIMEOUT,
  );

  it(
    'слишком близкие даты стартов → ошибка, annual не пишется',
    async () => {
      const plan = makePlan('weightlifting');
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), competitionDate: '2027-01-15' };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.removeItem(ANNUAL_KEY);

      const { container } = render(<StrengthSportConstructor />);
      await openExport(container);

      const block = container.querySelector('[data-ss="multi-meet"]') as HTMLElement;
      const input2 = within(block).getByLabelText('Дата 2-го старта') as HTMLInputElement;
      fireEvent.change(input2, { target: { value: '2027-02-15' } });
      fireEvent.click(within(block).getByRole('button', { name: /Собрать сезон из 2–3 стартов/ }) as HTMLButtonElement);
      await waitFor(() => expect(toastText(container)).toContain('Даты стартов пересекаются'));
      expect(toastText(container)).toContain('минимум 56 дн');
      expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();
    },
    TEST_TIMEOUT,
  );
});

describe('P1-9: экспорт JSON, импорт JSON/CSV, «Пакет тренеру»', () => {
  it(
    '«📦 JSON» скачивает файл strength-plan-<id>.json, «Пакет тренеру» печатает HTML с заявками',
    async () => {
      const plan = makePlan('weightlifting');
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));

      const createObjectURL = vi.fn().mockReturnValue('blob:json');
      const revokeObjectURL = vi.fn();
      const downloads: { href: string; download: string }[] = [];
      const clickSpy = vi.fn(function (this: HTMLAnchorElement) {
        downloads.push({ href: this.href, download: this.download });
      });
      URL.createObjectURL = createObjectURL as any;
      URL.revokeObjectURL = revokeObjectURL as any;
      HTMLAnchorElement.prototype.click = clickSpy as any;

      const fakeDoc = { write: vi.fn(), close: vi.fn() };
      const fakeWin = { document: fakeDoc, print: vi.fn() };
      const openSpy = vi.fn().mockReturnValue(fakeWin);
      window.open = openSpy as any;

      const { container } = render(<StrengthSportConstructor />);
      await openExport(container);

      fireEvent.click(screen.getByText(/📦 JSON/));
      await waitFor(() => expect(toastText(container)).toContain('JSON'));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0][0] as Blob;
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('application/json');
      expect(blob.size).toBeGreaterThan(50);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(downloads.length).toBe(1);
      expect(downloads[0].download).toBe(`strength-plan-${plan.id}.json`);
      expect(downloads[0].href).toBe('blob:json');
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledTimes(1), { timeout: 2500 });

      fireEvent.click(screen.getByText(/Пакет тренеру/));
      await waitFor(() => expect(toastText(container)).toContain('Пакет тренеру'));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy.mock.calls[0][0]).toBe('');
      expect(openSpy.mock.calls[0][1]).toBe('_blank');
      expect(fakeDoc.write).toHaveBeenCalledTimes(1);
      const html = String(fakeDoc.write.mock.calls[0][0]);
      expect(html.length).toBeGreaterThan(500);
      expect(html).toContain('Заявки');
      expect(fakeDoc.close).toHaveBeenCalledTimes(1);
      expect(fakeWin.print).toHaveBeenCalledTimes(1);
    },
    TEST_TIMEOUT,
  );

  it(
    'скрытый input импорта: JSON заменяет и сохраняет план, невалидный JSON — ошибка без замены, CSV — импорт',
    async () => {
      const seed = makePlan('weightlifting', { id: 'seed-plan' });
      localStorage.setItem(PLAN_KEY, JSON.stringify(seed));

      const { container } = render(<StrengthSportConstructor />);
      await openExport(container);

      const fileInput = container.querySelector('[data-import-plan]') as HTMLInputElement | null;
      expect(fileInput).toBeTruthy();
      expect(fileInput!.getAttribute('aria-label')).toBe('Импорт плана JSON/CSV');
      expect(fileInput!.style.display).toBe('none');
      expect(screen.getByRole('button', { name: /Импорт плана/ })).toBeTruthy();

      // Валидный JSON (волна 13: импорт синхронизирует мастер и открывает шаг «План»).
      const incoming = makePlan('weightlifting', { id: 'imported-json-plan' });
      const jsonText = exportPlanJson(incoming);
      const jsonFile = testFile('plan.json', jsonText, 'application/json');
      fireEvent.change(fileInput!, { target: { files: [jsonFile] } });
      await waitFor(
        () => {
          const raw = localStorage.getItem(PLAN_KEY);
          expect(raw).toBeTruthy();
          expect(JSON.parse(raw!).id).toBe('imported-json-plan');
        },
        { timeout: 5000 },
      );
      await waitFor(() => expect(toastText(container)).toContain('План импортирован'));
      const storedJson = JSON.parse(localStorage.getItem(PLAN_KEY)!);
      expect(storedJson.weeksData.length).toBe(incoming.weeksData.length);
      // Импорт открывает шаг «5 План» (мастер синхронизирован со снапшотом).
      await waitFor(() => expect(stepBtn(container, 'plan')?.getAttribute('aria-current')).toBe('step'), {
        timeout: 5000,
      });

      // Возвращаемся на экспорт: невалидный JSON — ошибка, план не заменён.
      await openExport(container);
      const fileInput2 = container.querySelector('[data-import-plan]') as HTMLInputElement;
      const badFile = testFile('bad.json', '{ это не json', 'application/json');
      fireEvent.change(fileInput2, { target: { files: [badFile] } });
      await waitFor(() => expect(toastText(container)).toContain('Импорт:'), { timeout: 5000 });
      expect(toastText(container)).toMatch(/JSON|Некорректн/i);
      expect(JSON.parse(localStorage.getItem(PLAN_KEY)!).id).toBe('imported-json-plan');

      // CSV (тот же input ещё на шаге экспорта).
      const csvFile = testFile('plan.csv', exportPlanCsv(incoming), 'text/csv');
      fireEvent.change(fileInput2, { target: { files: [csvFile] } });
      await waitFor(
        () => {
          const saved = JSON.parse(localStorage.getItem(PLAN_KEY)!);
          expect(saved.patternId).toBe('imported-csv');
        },
        { timeout: 5000 },
      );
      expect(JSON.parse(localStorage.getItem(PLAN_KEY)!).mode).toBe('weightlifting');
    },
    TEST_TIMEOUT,
  );
});
