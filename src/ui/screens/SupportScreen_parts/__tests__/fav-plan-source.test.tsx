/**
 * fav-plan-source.test.tsx — таб «План» читает посчитанный движком план
 * (effectiveLevel), а не пустой SUPPORT_LEVELS. Раньше таб был вечно пуст,
 * «Из моих стеков» мутировал in-memory объект + reload (всё терялось),
 * удаления дёргали location.reload, валидации орали через alert().
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { SupportFavoritesView } from '../SupportFavoritesView';
import { SupportStacksView } from '../SupportStacksView';
import { SupportManualPicker } from '../SupportManualPicker';
import { SupportScreen } from '../../SupportScreen';

const noop = () => {};

function planMocks(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    catalogSubstances: [
      { id: 'sub_a', name: 'A-витамин' },
      { id: 'sub_b', name: 'B-минерал' },
      { id: 'sub_c', name: 'C-добавка' },
    ],
    favTab: 'plan',
    setFavTab: noop,
    favSearch: '',
    setFavSearch: noop,
    favRefresh: 0,
    setFavRefresh: noop,
    SUPPORT_LEVELS: {},
    supportLevel: 'mid',
    calcSupport: noop,
    setPlanSaved: noop,
    planSubTab: 'active',
    setPlanSubTab: noop,
    archivedPlans: [],
    setArchivedPlans: noop,
    expandedArchiveId: null,
    setExpandedArchiveId: noop,
    cartItems: [],
    setCartItems: noop,
    setCalcResult: noop,
    setCalcDone: noop,
    setSupportLevel: noop,
    setCourseWeekState: noop,
    setBoostEnabled: noop,
    setJointMode: noop,
    setEnhancedSubs: noop,
    setMyPlansRefresh: noop,
    reportGenerated: false,
    setReportGenerated: noop,
    mixGoals: [],
    setMixGoals: noop,
    mixWorkoutType: 'moderate',
    setMixWorkoutType: noop,
    mixTimeOfDay: 'morning',
    setMixTimeOfDay: noop,
    setSection: noop,
    setTab: noop,
    setSupportView: noop,
    setCalcView: noop,
    linked: {},
    jointMode: false,
    boostEnabled: false,
    setShowModal: noop,
    effectiveLevel: {
      subs: ['sub_a', 'sub_b'],
      dosages: { sub_a: { mg: 100, timing: 'утро' }, sub_b: { mg: 250, timing: 'вечер' } },
    },
    enhancedSubs: [],
    showToast: noop,
    ...over,
  };
}

describe('fav plan source', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('действующий план показывает вещества и дозы из движка', () => {
    const { container, queryByText } = render(<SupportFavoritesView s={planMocks()} />);
    expect(container.textContent).toContain('A-витамин');
    expect(container.textContent).toContain('B-минерал');
    // Единая единица дозы: «100 мг» (пробел и естественная единица вещества),
    // а не прежнее «100мг» / «мг для всего».
    expect(container.textContent).toContain('100 мг');
    expect(container.textContent).toContain('вечер');
    expect(queryByText(/Нет препаратов в плане/)).toBeNull();
  });

  it('пустой план движка — честное пустое состояние', () => {
    const { container } = render(
      <SupportFavoritesView s={planMocks({ effectiveLevel: { subs: [], dosages: {} } })} />,
    );
    expect(container.textContent).toContain('Нет препаратов в плане');
  });

  it('добавление стека идёт через setEnhancedSubs, без reload', () => {
    localStorage.setItem(
      'savedStacks',
      JSON.stringify([{ id: 'st1', name: 'Тестовый стек', subs: ['sub_a', 'sub_c'], dosages: {} }]),
    );
    const setEnhancedSubs = vi.fn();
    const showToast = vi.fn();
    const { getByText } = render(
      <SupportFavoritesView s={planMocks({ setEnhancedSubs, showToast })} />,
    );
    fireEvent.click(getByText('📦 Из моих стеков'));
    expect(getByText('Тестовый стек')).not.toBeNull();
    fireEvent.click(getByText(/Добавить \(1\)/));
    // sub_a уже в плане — добавляется только sub_c
    expect(setEnhancedSubs).toHaveBeenCalledWith(['sub_c']);
    expect(showToast).toHaveBeenCalledWith('✅ В план добавлено: 1');
  });

  it('удаление сохранённого плана чистит стор тиком, без reload', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{ id: 7, name: 'P', date: new Date().toISOString(), subs: [] }]),
    );
    const setMyPlansRefresh = vi.fn();
    const { getByText } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans', setMyPlansRefresh })} />,
    );
    fireEvent.click(getByText('🗑'));
    expect(JSON.parse(localStorage.getItem('he_my_plans') || '[]')).toEqual([]);
    expect(setMyPlansRefresh).toHaveBeenCalled();
  });

  it('сохранённый план с неполным риском подписан, а не «доказанные проценты»', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{
        id: 'p1', name: 'План Средний', level: 'mid', week: 4,
        subs: ['sub_a', 'sub_b'], dosages: {}, date: new Date().toISOString(),
        riskBefore: 420, riskAfter: 300, supportScore: 70,
        mechanismCoverage: { covered: 3, total: 6, percent: 50 },
        riskStatus: 'partial', unmodeledDrugs: ['unknown_drug_xyz'],
        derivedSupport: ['ginger'],
      }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans' })} />,
    );
    expect(container.textContent).toContain('План Средний');
    expect(container.textContent).toContain('нед. 4');
    expect(container.textContent).toContain('Риск неполный');
    expect(container.textContent).toContain('unknown_drug_xyz');
    expect(container.textContent).toContain('Оценочное покрытие (q=C)');
    expect(container.textContent).toContain('ginger');
    // 100 − остаточный риск подписан как «Снижение риска», а не «Покрытие»:
    // это разные величины, и старая подпись выдавала риск-скор за покрытие.
    expect(container.textContent).toContain('Снижение риска: 70/100');
    // Настоящее покрытие механизмов — отдельно, с числителем/знаменателем.
    expect(container.textContent).toContain('Механизмы: 50% (3 из 6)');
  });

  it('старый план без mechanismCoverage не рисует пустую строку механизмов', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{ id: 11, name: 'Без мех.', level: 'mid', date: new Date().toISOString(), subs: ['sub_a'], riskBefore: 40, riskAfter: 25, supportScore: 75 }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans' })} />,
    );
    expect(container.textContent).not.toContain('Механизмы:');
    expect(container.textContent).toContain('Снижение риска: 75/100');
  });

  it('план без механизмов риска (0 из 0) не показывает «Механизмы: 0%»', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{ id: 12, name: 'Нет данных', level: 'mid', date: new Date().toISOString(), subs: [], riskBefore: 0, riskAfter: 0, supportScore: 100, mechanismCoverage: { covered: 0, total: 0, percent: 0 } }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans' })} />,
    );
    expect(container.textContent).not.toContain('Механизмы:');
  });

  it('сохранённый план с превышением UL не выглядит «чистым»', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{
        id: 13, name: 'С UL', level: 'mid', date: new Date().toISOString(), subs: ['nac', 'vitamin_d3'],
        riskBefore: 40, riskAfter: 25, supportScore: 75,
        ulWarnings: [
          { substanceId: 'nac', currentDoseMg: 3234, ulMg: 2400, percentUL: 135, risk: 'Превышение UL', recommendation: '…', appliedDoseMg: 2400 },
          { substanceId: 'vitamin_d3', currentDoseMg: 149, ulMg: 100, percentUL: 149, risk: 'Превышение UL', recommendation: '…', appliedDoseMg: 100 },
        ],
      }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans' })} />,
    );
    expect(container.textContent).toContain('UL по фактическим дозам: 2');
  });

  it('старый план без ulWarnings — строки UL нет', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{ id: 14, name: 'Без UL', level: 'mid', date: new Date().toISOString(), subs: ['nac'], riskBefore: 40, riskAfter: 25, supportScore: 75 }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans' })} />,
    );
    expect(container.textContent).not.toContain('UL по фактическим дозам');
  });

  it('старый план без supportScore/недели — без «NaN» и «undefined»', () => {
    localStorage.setItem(
      'he_my_plans',
      JSON.stringify([{ id: 9, name: 'Старый', level: 'basic', date: new Date().toISOString(), subs: ['sub_a'], riskBefore: 50, riskAfter: 40 }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ planSubTab: 'myplans' })} />,
    );
    expect(container.textContent).not.toContain('NaN');
    expect(container.textContent).not.toContain('undefined');
    expect(container.textContent).toContain('60/100');
  });

  it('старый расчёт калькулятора без riskStatus подписан как «старый формат»', () => {
    localStorage.setItem(
      'he_saved_calc_results',
      JSON.stringify([{
        id: 'c1', supportLevel: 'mid', date: new Date().toISOString(), subs: ['sub_a'],
        calcResult: { riskBeforeSupport: 42, riskAfterSupport: 30, supportScore: 70 },
      }]),
    );
    const { container } = render(
      <SupportFavoritesView s={planMocks({ favTab: 'calculator' })} />,
    );
    expect(container.textContent).toContain('Риск: 42% → 30%');
    expect(container.textContent).toContain('расчёт без статуса риска (старый формат)');

    cleanup();
    localStorage.setItem(
      'he_saved_calc_results',
      JSON.stringify([{
        id: 'c2', supportLevel: 'mid', date: new Date().toISOString(), subs: ['sub_a'],
        calcResult: { riskBeforeSupport: 42, riskAfterSupport: 30, supportScore: 70, riskStatus: 'partial', unmodeledDrugs: ['unknown_drug_xyz'] },
      }]),
    );
    const second = render(<SupportFavoritesView s={planMocks({ favTab: 'calculator' })} />);
    expect(second.container.textContent).toContain('риск неполный');
    expect(second.container.textContent).toContain('unknown_drug_xyz');
  });
});

describe('stacks view save source', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  function stacksMocks(over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      stackName: 'Мой стек',
      setStackName: noop,
      SUPPORT_LEVELS: {},
      supportLevel: 'mid',
      savedStacks: [],
      setSavedStacks: noop,
      expandedStack: null,
      setExpandedStack: noop,
      getStackDisplayName: (st: { name?: string; id: string }) => st.name || st.id,
      catalogSubstances: [],
      effectiveLevel: { subs: ['x1'], dosages: { x1: { mg: 50, timing: 'вечер' } } },
      showToast: noop,
      ...over,
    };
  }

  it('сохранение пишет живой план в стор и персистит', () => {
    const setSavedStacks = vi.fn();
    const showToast = vi.fn();
    const { getByText } = render(
      <SupportStacksView s={stacksMocks({ setSavedStacks, showToast })} />,
    );
    fireEvent.click(getByText('Сохранить'));
    expect(setSavedStacks).toHaveBeenCalledTimes(1);
    const saved = setSavedStacks.mock.calls[0][0];
    expect(saved[0].subs).toEqual(['x1']);
    expect(saved[0].dosages).toEqual({ x1: { mg: 50, timing: 'вечер' } });
    const persisted = JSON.parse(localStorage.getItem('savedStacks') || '[]');
    expect(persisted[0].subs).toEqual(['x1']);
    expect(showToast).toHaveBeenCalledWith('✅ Стек сохранён');
  });

  it('пустой план — тост вместо пустого стека', () => {
    const setSavedStacks = vi.fn();
    const showToast = vi.fn();
    const { getByText } = render(
      <SupportStacksView
        s={stacksMocks({
          setSavedStacks,
          showToast,
          effectiveLevel: { subs: [], dosages: {} },
        })}
      />,
    );
    fireEvent.click(getByText('Сохранить'));
    expect(setSavedStacks).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Нет препаратов в калькуляторе');
  });
});

describe('manual picker plan badge', () => {  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  function pickerMocks(over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      onClose: noop,
      enhancedSubs: [],
      setEnhancedSubs: noop,
      catalogSubstances: [
        { id: 'fav_a', name: 'Фав-А' },
        { id: 'fav_b', name: 'Фав-Б' },
      ],
      allSupport: [],
      ALL_STACKS: [],
      catalogSupport: [],
      SUPPORT_LEVELS: {},
      supportLevel: 'mid',
      MECH_TRANSLATIONS_RU: {},
      MECH_LABELS: {},
      setFavRefresh: noop,
      showToast: noop,
      planSubs: ['fav_a'],
      ...over,
    };
  }

  it('вещество из живого плана помечено «в плане», счётчик честный', () => {
    localStorage.setItem('he_support_favorites', JSON.stringify(['fav_a', 'fav_b']));
    const { container, getByText } = render(<SupportManualPicker {...(pickerMocks() as unknown as React.ComponentProps<typeof SupportManualPicker>)} />);
    fireEvent.click(getByText('⭐ Избранное'));
    // бейдж «в плане» ровно один — у fav_a из движка, а не из пустого SUPPORT_LEVELS
    expect(container.textContent).toContain('В плане: 1');
    expect(getByText('в плане')).not.toBeNull();
  });

  it('без planSubs бейджа нет — ничего не выдумываем', () => {
    localStorage.setItem('he_support_favorites', JSON.stringify(['fav_a', 'fav_b']));
    const { container, queryByText } = render(
      <SupportManualPicker {...(pickerMocks({ planSubs: [] }) as unknown as React.ComponentProps<typeof SupportManualPicker>)} />,
    );
    fireEvent.click(queryByText('⭐ Избранное')!);
    expect(container.textContent).toContain('В плане: 0');
    expect(queryByText('в плане')).toBeNull();
  });
});

describe('saved plan load merges subs', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('загрузка сохранённого плана доводит вещества до действующего плана', async () => {
    localStorage.setItem(
      'he_saved_support_plans',
      JSON.stringify([
        { id: 11, date: new Date().toISOString(), plan: { level: 'mid', subs: ['plan_sub_x'] } },
      ]),
    );
    const { container, getByText, findByText } = render(<SupportScreen />);
    // hero → инфо → избранное → план (действующий, со списком «Мои планы»)
    fireEvent.click(getByText('Общая информация'));
    // Разделы грузятся ленивыми чанками — ждём появления следующего шага.
    fireEvent.click(await findByText(/Избранное · Дневник/));
    fireEvent.click(await findByText('📋 План'));
    // загрузка сохранённого плана
    fireEvent.click(await findByText('📂'));
    // вещество из загруженного плана видно в действующем плане (даже без
    // записи в каталоге — таблица показывает фолбэк, а не дропает строку)
    await waitFor(() => {
      expect(container.textContent).toContain('plan sub x');
      expect(container.textContent).toContain('✅ План сохранён');
    }, { timeout: 15000 });
  });
});

describe('level and modes modal entry', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('кнопка открывает модалку уровней (раньше её ничто не открывало)', () => {
    const setShowModal = vi.fn();
    const { getByText } = render(
      <SupportFavoritesView s={planMocks({ setShowModal })} />,
    );
    fireEvent.click(getByText('⚙️ Уровень и режимы'));
    expect(setShowModal).toHaveBeenCalledWith('intel');
  });

  it('чипы режимов видны при включённых режимах', () => {
    const { getByText } = render(
      <SupportFavoritesView s={planMocks({ jointMode: true, boostEnabled: true })} />,
    );
    expect(getByText('🦴 Суставы')).not.toBeNull();
    expect(getByText('🔥 Усиление')).not.toBeNull();
  });

  it('сквозной флоу: уровень + суставы применяются и модалка закрывается', async () => {
    const { container, getByText, queryByText, findByText } = render(<SupportScreen />);
    fireEvent.click(getByText('Общая информация'));
    fireEvent.click(await findByText(/Избранное · Дневник/));
    fireEvent.click(await findByText('📋 План'));
    fireEvent.click(await findByText('⚙️ Уровень и режимы'));
    // модалка открылась
    expect(getByText('Выберите уровень поддержки')).not.toBeNull();
    fireEvent.click(getByText('🟡 Средний'));
    // экран результата с тумблерами режимов
    fireEvent.click(getByText('🦴 ➕ Суставы'));
    fireEvent.click(getByText('✅ Принять и добавить'));
    fireEvent.click(getByText('✅ Применить уровень + суставы'));
    // модалка закрылась, режим виден в плане
    expect(queryByText('Выберите уровень поддержки')).toBeNull();
    expect(getByText('🦴 Суставы')).not.toBeNull();
    expect(container.querySelector('.sup-modals')).toBeNull();
  });

  it('сквозной флоу: выбор недели курса из плана', async () => {
    const { getByText, queryByText, findByText } = render(<SupportScreen />);
    fireEvent.click(getByText('Общая информация'));
    fireEvent.click(await findByText(/Избранное · Дневник/));
    fireEvent.click(await findByText('📋 План'));
    // стартовая неделя видна на кнопке
    expect(getByText('📅 Неделя 6')).not.toBeNull();
    fireEvent.click(getByText('📅 Неделя 6'));
    expect(getByText('📅 Выберите неделю курса')).not.toBeNull();
    fireEvent.click(getByText('Неделя 3'));
    // модалка закрылась, неделя в плане обновилась
    expect(queryByText('📅 Выберите неделю курса')).toBeNull();
    expect(getByText('📅 Неделя 3')).not.toBeNull();
  });
});
