/**
 * ss-w23-safety-preflight-ui.test.tsx — W1B (TP-B-03): Constructor передаёт
 * readinessSafety из сохранённой отметки боли/красных флагов в build path.
 *  - красный флаг/стоп в логе → план собирается, в warnings есть «Красный флаг/стоп»;
 *  - чистый лог → checked:true, без warning готовности;
 *  - лога нет → checked:false + честное «не проверялись» (не блок).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';

beforeEach(() => {
  localStorage.clear();
});

const goToSplit = () => {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
};

async function buildPlan() {
  goToSplit();
  fireEvent.click(screen.getByText(/Собрать план/));
  await waitFor(() => expect(loadStrengthSportPlan()).toBeTruthy(), { timeout: 10000 });
  return loadStrengthSportPlan()!;
}

const EMPTY_FLAGS = { acutePain: false, swelling: false, numbness: false, jointClickPain: false };

describe('W1B Constructor: readinessSafety из лога боли (TP-B-03)', () => {
  it('сохранённый красный флаг/стоп → warning в плане, сборка не падает', async () => {
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 8,
        nextMorning010: null,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: EMPTY_FLAGS,
        morningStiffness: null,
        plyoTolerated: null,
      }),
    );
    render(<StrengthSportConstructor />);
    const plan = await buildPlan();
    expect(plan.inputSnapshot?.readinessSafety?.stop).toBe(true);
    expect((plan.validation?.warnings || []).join(' ')).toMatch(/Красный флаг\/стоп/);
  }, 30000);

  it('чистый лог → checked:true, без warning про готовность/боль', async () => {
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 0,
        nextMorning010: 0,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: EMPTY_FLAGS,
        morningStiffness: 'same',
        plyoTolerated: null,
      }),
    );
    render(<StrengthSportConstructor />);
    const plan = await buildPlan();
    expect(plan.inputSnapshot?.readinessSafety?.checked).toBe(true);
    expect(plan.inputSnapshot?.readinessSafety?.stop).toBeFalsy();
    expect((plan.validation?.warnings || []).join(' ')).not.toMatch(/Красный флаг\/стоп|не проверялись/);
  }, 30000);

  it('лога нет → checked:false + честное предупреждение «не проверялись», не блок', async () => {
    render(<StrengthSportConstructor />);
    const plan = await buildPlan();
    expect(plan.inputSnapshot?.readinessSafety?.checked).toBe(false);
    const wtxt = (plan.validation?.warnings || []).join(' ');
    expect(wtxt).toMatch(/не проверялись/);
    expect(wtxt).toMatch(/это не значит/);
  }, 30000);

  it('ПЭД-профиль с объектами currentSubstances (дозы) → имена без доз, сборка не блокируется', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        pharma: {
          currentSubstances: [
            { name: 'testosterone', doseMg: 500 },
            { id: 'tren', doseMg: 200 },
          ],
        },
      }),
    );
    render(<StrengthSportConstructor />);
    const plan = await buildPlan();
    expect(plan.inputSnapshot?.peds).toEqual(['testosterone', 'tren']);
    expect(JSON.stringify(plan.inputSnapshot)).not.toContain('doseMg');
    expect((plan.inputSnapshot?.peds || []).every((x) => typeof x === 'string')).toBe(true);
  }, 30000);

  it('source-guard: critical-диагностика не удваивается для builder-плана', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/strength-sport/StrengthSportConstructor.tsx'),
      'utf8',
    );
    expect(src).toMatch(/const isBuilderPlan = \(p as any\)\?\.source\?\.path === 'builder'/);
    expect(src).toMatch(/diagnosticLevel === 'critical' && !isFaithfulCycle && !isBuilderPlan/);
  });
});
