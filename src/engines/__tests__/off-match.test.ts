/**
 * off-match.test.ts — «подходит мне» для продукта OFF:
 * mandatory (аллергены + vegan/vegetarian/gluten-free/dairy-free) = жёсткий фильтр,
 * необязательные сигналы (пальмовое масло, Eco-Score, добавки) = вес 1/2 и только причины,
 * без числового «рейтинга здоровья с потолка».
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { OffPassport } from '../off-passport';
import { matchOffProduct, readOffUserPreferences } from '../off-match';

const makePassport = (over: Partial<OffPassport> = {}): OffPassport => ({
  nutriScore: null,
  novaGroup: null,
  nutrientLevels: null,
  allergens: [],
  traces: [],
  labels: [],
  ingredientsText: null,
  vegan: 'unknown',
  vegetarian: 'unknown',
  palmOilFree: 'unknown',
  ecoScore: 'unknown',
  additives: { count: null, tags: [] },
  ...over,
});

beforeEach(() => {
  localStorage.clear();
});

describe('off-match: mandatory-ограничения — жёсткий фильтр', () => {
  it('нет предпочтений в профиле → unknown, без ложного «подходит»', () => {
    const res = matchOffProduct(makePassport({ allergens: ['milk'] }), { allergens: [], dietPrefs: [] });
    expect(res.status).toBe('unknown');
    expect(res.reasons.some((r) => r.code === 'prefs-empty' && r.effect === 'unknown')).toBe(true);
  });

  it('совпадение аллергена → no-match, причина danger/fail/вес 1', () => {
    const res = matchOffProduct(makePassport({ allergens: ['milk', 'soy'] }), { allergens: ['молоко'] });
    expect(res.status).toBe('no-match');
    const fail = res.reasons.find((r) => r.code === 'allergen-match');
    expect(fail).toBeTruthy();
    expect(fail?.tone).toBe('danger');
    expect(fail?.effect).toBe('fail');
    expect(fail?.weight).toBe(1);
    expect(fail?.text).toContain('молоко');
  });

  it('совпадение только в следах → no-match с причиной allergen-traces', () => {
    const res = matchOffProduct(makePassport({ allergens: ['soy'], traces: ['peanuts'] }), {
      allergens: ['арахис'],
    });
    expect(res.status).toBe('no-match');
    const fail = res.reasons.find((r) => r.code === 'allergen-traces');
    expect(fail?.tone).toBe('warn');
    expect(fail?.effect).toBe('fail');
    expect(fail?.weight).toBe(1);
  });

  it('аллергенов из списка нет → pass и status match', () => {
    const res = matchOffProduct(makePassport({ allergens: ['gluten'], traces: ['soy'] }), { allergens: ['молоко'] });
    expect(res.status).toBe('match');
    expect(res.reasons.find((r) => r.code === 'allergen-clear')?.effect).toBe('pass');
  });

  it('нет данных об аллергенах продукта → unknown', () => {
    const res = matchOffProduct(makePassport({ allergens: [], traces: [] }), { allergens: ['молоко'] });
    expect(res.status).toBe('unknown');
    expect(res.reasons.find((r) => r.code === 'allergen-unknown')?.effect).toBe('unknown');
  });

  it('веган: false → no-match, true → match, unknown → unknown', () => {
    const noMatch = matchOffProduct(makePassport({ vegan: false, allergens: ['soy'] }), { dietPrefs: ['vegan'] });
    expect(noMatch.status).toBe('no-match');
    expect(noMatch.reasons.find((r) => r.code === 'diet-vegan-fail')?.effect).toBe('fail');

    const ok = matchOffProduct(makePassport({ vegan: true }), { dietPrefs: ['vegan'] });
    expect(ok.status).toBe('match');
    expect(ok.reasons.find((r) => r.code === 'diet-vegan-pass')?.effect).toBe('pass');

    const unknown = matchOffProduct(makePassport({ vegan: 'unknown' }), { dietPrefs: ['vegan'] });
    expect(unknown.status).toBe('unknown');
    expect(unknown.reasons.find((r) => r.code === 'diet-vegan-unknown')?.effect).toBe('unknown');
  });

  it('веган: метка vegan=true, но в аллергенах молоко/яйца → no-match (противоречие)', () => {
    const res = matchOffProduct(makePassport({ vegan: true, allergens: ['milk'] }), { dietPrefs: ['vegan'] });
    expect(res.status).toBe('no-match');
    expect(res.reasons.find((r) => r.code === 'diet-vegan-fail')?.text).toContain('аллерген');
  });

  it('вегетарианское: vegan=true засчитывается, false → no-match', () => {
    expect(matchOffProduct(makePassport({ vegan: true }), { dietPrefs: ['vegetarian'] }).status).toBe('match');
    expect(matchOffProduct(makePassport({ vegetarian: true }), { dietPrefs: ['vegetarian'] }).status).toBe('match');
    expect(matchOffProduct(makePassport({ vegetarian: false }), { dietPrefs: ['vegetarian'] }).status).toBe('no-match');
    expect(matchOffProduct(makePassport({ vegetarian: 'unknown' }), { dietPrefs: ['vegetarian'] }).status).toBe(
      'unknown',
    );
  });

  it('без глютена: метка gluten-free → pass, аллерген глютена → no-match, нет данных → unknown', () => {
    const byLabel = matchOffProduct(makePassport({ labels: ['en:gluten-free'], allergens: ['soy'] }), {
      dietPrefs: ['gluten_free'],
    });
    expect(byLabel.status).toBe('match');
    expect(byLabel.reasons.find((r) => r.code === 'diet-gluten-free-pass')?.effect).toBe('pass');

    const byAllergen = matchOffProduct(makePassport({ allergens: ['en:gluten'] }), {
      dietPrefs: ['gluten-free'],
    });
    expect(byAllergen.status).toBe('no-match');
    expect(byAllergen.reasons.find((r) => r.code === 'diet-gluten-free-fail')?.effect).toBe('fail');

    const unknown = matchOffProduct(makePassport({ allergens: ['soy'] }), { dietPrefs: ['без глютена'] });
    expect(unknown.status).toBe('unknown');
    expect(unknown.reasons.find((r) => r.code === 'diet-gluten-free-unknown')?.effect).toBe('unknown');
  });

  it('без молочного: метка dairy-free → pass, аллерген молока → no-match', () => {
    expect(
      matchOffProduct(makePassport({ labels: ['dairy-free'], allergens: ['soy'] }), { dietPrefs: ['dairy_free'] })
        .status,
    ).toBe('match');
    const milk = matchOffProduct(makePassport({ allergens: ['milk'] }), { dietPrefs: ['lactose_free'] });
    expect(milk.status).toBe('no-match');
    expect(milk.reasons.find((r) => r.code === 'diet-dairy-free-fail')?.effect).toBe('fail');
  });

  it('неподдерживаемое предпочтение (pescatarian/keto) не выдумывает вердикт → unknown', () => {
    const res = matchOffProduct(makePassport({ allergens: ['fish'] }), { dietPrefs: ['pescatarian', 'keto'] });
    expect(res.status).toBe('unknown');
    expect(res.reasons.find((r) => r.code === 'diet-unsupported')?.effect).toBe('unknown');
  });

  it('несколько нарушений: причины отсортированы (fail раньше pass/info)', () => {
    const res = matchOffProduct(makePassport({ allergens: ['milk'], vegan: false, palmOilFree: false }), {
      allergens: ['молоко'],
      dietPrefs: ['vegan'],
    });
    expect(res.status).toBe('no-match');
    const effects = res.reasons.map((r) => r.effect);
    expect(effects.indexOf('fail')).toBeLessThan(effects.indexOf('info'));
    expect(res.reasons.filter((r) => r.effect === 'fail').length).toBeGreaterThanOrEqual(2);
  });

  it('null-паспорт → unknown с причиной product-missing, не падает', () => {
    const res = matchOffProduct(null, { allergens: ['молоко'] });
    expect(res.status).toBe('unknown');
    expect(res.reasons.some((r) => r.code === 'product-missing')).toBe(true);
  });
});

describe('off-match: необязательные сигналы (вес 1/2) и отсутствие рейтинга здоровья', () => {
  it('пальмовое масло / Eco-Score / добавки — только причины веса 1/2, статус не ломают', () => {
    const res = matchOffProduct(
      makePassport({
        allergens: ['soy'],
        palmOilFree: false,
        ecoScore: 'e',
        additives: { count: 2, tags: ['e330', 'e322'] },
      }),
      { allergens: ['молоко'] },
    );
    expect(res.status).toBe('match');

    const palm = res.reasons.find((r) => r.code === 'palm-oil');
    expect(palm?.weight).toBe(0.5);
    expect(palm?.effect).toBe('info');
    expect(palm?.tone).toBe('warn');

    const eco = res.reasons.find((r) => r.code === 'eco-score');
    expect(eco?.weight).toBe(0.5);
    expect(eco?.text).toContain('Eco-Score E');

    const additives = res.reasons.find((r) => r.code === 'additives');
    expect(additives?.weight).toBe(0.5);
    expect(additives?.text).toContain('2');
    expect(additives?.text).toContain('e330');

    // никакого числового рейтинга здоровья в результате нет
    expect(Object.keys(res).sort()).toEqual(['reasons', 'status']);
    expect(res.reasons.every((r) => r.weight === 1 || r.weight === 0.5)).toBe(true);
  });

  it('позитивные необязательные сигналы: без пальмового масла и без добавок', () => {
    const res = matchOffProduct(
      makePassport({ allergens: ['soy'], palmOilFree: true, ecoScore: 'a', additives: { count: 0, tags: [] } }),
      { allergens: ['молоко'] },
    );
    expect(res.reasons.find((r) => r.code === 'palm-oil-free')?.tone).toBe('ok');
    expect(res.reasons.find((r) => r.code === 'eco-score')?.tone).toBe('ok');
    expect(res.reasons.find((r) => r.code === 'additives-free')?.tone).toBe('ok');
  });

  it('необязательное пожелание пользователя отражается предупреждением, но не блокирует', () => {
    const res = matchOffProduct(makePassport({ allergens: ['soy'], palmOilFree: false }), {
      allergens: ['молоко'],
      palmOilFree: true,
    });
    expect(res.status).toBe('match');
    expect(res.reasons.find((r) => r.code === 'palm-oil-preference')?.weight).toBe(0.5);
  });

  it('неизвестные необязательные поля не выдумывают причины', () => {
    const res = matchOffProduct(makePassport({ allergens: ['soy'] }), { allergens: ['молоко'] });
    expect(res.reasons.some((r) => r.code === 'palm-oil' || r.code === 'palm-oil-free')).toBe(false);
    expect(res.reasons.some((r) => r.code === 'eco-score')).toBe(false);
    expect(res.reasons.some((r) => r.code === 'additives' || r.code === 'additives-free')).toBe(false);
  });
});

describe('off-match: readOffUserPreferences (профиль → аллергены + диета)', () => {
  it('читает foodAllergies и полный набор dietTypes', () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          nutrition: {
            dietType: 'vegan',
            dietTypes: ['vegan', 'vegetarian'],
            foodAllergies: ['milk'],
          },
        },
      }),
    );
    const prefs = readOffUserPreferences();
    expect(prefs.allergens).toEqual(['milk']);
    expect(prefs.dietPrefs).toEqual(['vegan', 'vegetarian']);
  });

  it('старый профиль с одиночным dietType; omnivore игнорируется', () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { nutrition: { dietType: 'vegetarian' } } }));
    expect(readOffUserPreferences().dietPrefs).toEqual(['vegetarian']);
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { nutrition: { dietType: 'omnivore' } } }));
    expect(readOffUserPreferences().dietPrefs).toEqual([]);
  });

  it('пустой профиль → пустые списки', () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    expect(readOffUserPreferences()).toEqual({ allergens: [], dietPrefs: [] });
  });
});
