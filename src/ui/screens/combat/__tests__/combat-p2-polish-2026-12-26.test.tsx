/**
 * combat-p2-polish-2026-12-26.test.tsx — P2-5: PNG-карточка дня, QR-панель и
 * печать карточки дня с QR из карточки сессии.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { CombatPlanView } from '../CombatPlanView';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import type { CombatInput, CombatPlan } from '../../../../engines/combat/combat.types';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const QR = 'data:image/png;base64,UXIxMjM=';

const mocks = vi.hoisted(() => ({
  saveBlobApk: vi.fn(async (_name: string, _blob: Blob): Promise<string> => 'saved'),
  printHtmlApk: vi.fn(async (_html: string, _name?: string, _fallback?: string): Promise<string> => 'saved'),
  renderCard: vi.fn((..._args: any[]): string | null => 'data:image/png;base64,iVBORw0KGgo='),
  qr: vi.fn(async (..._args: any[]): Promise<string> => 'data:image/png;base64,UXIxMjM='),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, saveBlobApk: mocks.saveBlobApk, printHtmlApk: mocks.printHtmlApk };
});

vi.mock('../../../../engines/combat/combat-day-card.engine', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    renderCombatDayCardToDataUrl: mocks.renderCard,
    buildCombatDayCardQrDataUrl: mocks.qr,
  };
});

const noop = () => undefined;

function mkPlan(extra: Partial<CombatInput> = {}): CombatPlan {
  const input: CombatInput = {
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    periodizationModel: 'linear',
    startDate: '2026-01-05',
    ...extra,
  };
  return finalizeCombatPlan(buildCombatPlan(input));
}

const PLAN = mkPlan();
const WK = PLAN.weeksData[0]!;
const SESS = WK.sessions[0]!;

function renderView(setMsg?: (s: string) => void) {
  return render(
    <CombatPlanView
      plan={PLAN}
      historyLen={0}
      onUndo={noop}
      onUpdateEx={noop}
      onMoveEx={noop}
      onSwapEx={noop}
      setMsg={setMsg}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  try {
    localStorage.clear();
  } catch {}
  cleanup();
  mocks.renderCard.mockReturnValue(PNG);
  mocks.qr.mockResolvedValue(QR);
  mocks.saveBlobApk.mockResolvedValue('saved');
  mocks.printHtmlApk.mockResolvedValue('saved');
});

describe('P2-5: PNG-карточка дня', () => {
  it('кнопка 44px, сохраняет PNG через АПК-слой с именем файла недели/дня', async () => {
    const msg = vi.fn();
    const { container } = renderView(msg);
    const btn = container.querySelector('[data-cb="cb-plan-png-card"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.style.minHeight).toBe('44px');
    fireEvent.click(btn);
    expect(mocks.renderCard).toHaveBeenCalledWith(PLAN, WK.week, SESS.day);
    await waitFor(() => expect(mocks.saveBlobApk).toHaveBeenCalledTimes(1));
    const [name, file] = mocks.saveBlobApk.mock.calls[0]!;
    expect(name).toBe(`combat-card-mma-w${WK.week}d${SESS.day}.png`);
    expect((file as File).type).toBe('image/png');
    await waitFor(() => expect(msg).toHaveBeenCalledWith(expect.stringContaining('PNG')));
  }, 30000);

  it('без 2D-канваса честно сообщает о недоступности и не зовёт сохранение', async () => {
    mocks.renderCard.mockReturnValue(null);
    const msg = vi.fn();
    const { container } = renderView(msg);
    fireEvent.click(container.querySelector('[data-cb="cb-plan-png-card"]')!);
    expect(mocks.saveBlobApk).not.toHaveBeenCalled();
    expect(msg).toHaveBeenCalledWith(expect.stringContaining('PNG'));
  }, 30000);
});

describe('P2-5: QR дня', () => {
  it('QR-панель показывает картинку и текстовый payload; кнопка 44px', async () => {
    const { container } = renderView();
    const btn = container.querySelector('[data-cb="cb-plan-qr-card"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.style.minHeight).toBe('44px');
    expect(container.querySelector('[data-cb="cb-plan-qr-panel"]')).toBeNull();
    fireEvent.click(btn);
    await waitFor(() => expect(container.querySelector('[data-cb="cb-plan-qr-panel"]')).toBeTruthy());
    expect(mocks.qr).toHaveBeenCalledTimes(1);
    const payload = String(mocks.qr.mock.calls[0]![0]);
    expect(payload).toContain('BodyBuildHealth');
    expect(payload).toContain(`нед ${WK.week} дн ${SESS.day}`);
    const img = container.querySelector('[data-cb="cb-plan-qr-panel"] img') as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe(QR);
    const text = container.querySelector('[data-cb="cb-plan-qr-payload"]')?.textContent || '';
    expect(text).toContain('BodyBuildHealth');
    expect(text.length).toBeLessThanOrEqual(220);
  }, 30000);

  it('если PNG-QR недоступен — панель всё равно показывает текст и честную пометку', async () => {
    mocks.qr.mockResolvedValue('');
    const { container } = renderView();
    fireEvent.click(container.querySelector('[data-cb="cb-plan-qr-card"]')!);
    await waitFor(() => expect(container.querySelector('[data-cb="cb-plan-qr-panel"]')).toBeTruthy());
    expect(container.querySelector('[data-cb="cb-plan-qr-panel"] img')).toBeNull();
    expect(container.textContent || '').toContain('QR недоступен');
  }, 30000);
});

describe('P2-5: печать карточки дня с QR', () => {
  it('«Печать сессии» передаёт QR в HTML карточки', async () => {
    const { container } = renderView();
    fireEvent.click(container.querySelector('[data-cb="cb-plan-print-sess"]')!);
    await waitFor(() => expect(mocks.printHtmlApk).toHaveBeenCalledTimes(1));
    const html = String(mocks.printHtmlApk.mock.calls[0]![0]);
    expect(html).toContain('<img');
    expect(html).toContain(QR);
    expect(html).toContain('data-cb-qr');
    expect(String(mocks.printHtmlApk.mock.calls[0]![1])).toBe(`combat-session-mma-w${WK.week}d${SESS.day}.html`);
  }, 30000);

  it('без QR печать всё равно открывается (HTML без img)', async () => {
    mocks.qr.mockResolvedValue('');
    const { container } = renderView();
    fireEvent.click(container.querySelector('[data-cb="cb-plan-print-sess"]')!);
    await waitFor(() => expect(mocks.printHtmlApk).toHaveBeenCalledTimes(1));
    const html = String(mocks.printHtmlApk.mock.calls[0]![0]);
    expect(html).toContain('<html');
    expect(html).not.toContain('<img');
  }, 30000);
});
