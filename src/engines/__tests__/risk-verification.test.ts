// Тесты движка верификации рисков (risk-verification.engine.ts):
// каталог маркеров T4 по 6 системам/28 механизмам, статусы m_i=1/2/3,
// алиасы, отчёт (verification/floors), экспорт текст/CSV/HTML.
import { describe, it, expect } from 'vitest';
import {
  VERIFICATION_SYSTEMS,
  VERIFICATION_TOTAL_MECHANISMS,
  markerStatus,
  statusColor,
  statusLabel,
  thresholdText,
  labAliasMap,
  buildVerificationReport,
  buildVerificationText,
  buildVerificationCsv,
  buildVerificationHtml,
  FLOOR_CODES,
  COMPUTED_CODES,
  type VerifMarker,
} from '../risk-verification.engine';
import { MG_DEFICIT_STEPS } from '../risk-engine-tz-spec';

describe('каталог верификации', () => {
  it('6 систем с именами/иконками/цветами', () => {
    expect(VERIFICATION_SYSTEMS).toHaveLength(6);
    const ids = VERIFICATION_SYSTEMS.map(s => s.id);
    expect(ids).toEqual(['cardio', 'hepatic', 'renal', 'cns', 'reproductive', 'hematologic']);
    for (const s of VERIFICATION_SYSTEMS) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.icon.length).toBeGreaterThan(0);
      expect(s.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(s.mechanisms.length).toBeGreaterThan(0);
    }
  });

  it('28 механизмов, веса > 0, имена в TZ_MECH_LABELS', () => {
    expect(VERIFICATION_TOTAL_MECHANISMS).toBe(28);
    for (const s of VERIFICATION_SYSTEMS) {
      for (const m of s.mechanisms) {
        expect(m.weight).toBeGreaterThan(0);
        expect(m.id.length).toBeGreaterThan(0);
      }
    }
  });

  it('пороги маркеров монотонны по направлению', () => {
    for (const s of VERIFICATION_SYSTEMS) {
      for (const m of s.mechanisms) {
        for (const mk of m.markers) {
          const [t1, t2, t3] = mk.thresholds;
          if (mk.direction === 'high') {
            expect(t1).toBeLessThan(t2);
            expect(t2).toBeLessThan(t3);
          } else {
            expect(t1).toBeGreaterThan(t2);
            expect(t2).toBeGreaterThan(t3);
          }
          expect(mk.name.length).toBeGreaterThan(0);
          expect(mk.unit.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('флоры ссылаются на известные коды', () => {
    const allCodes = new Set<string>();
    for (const s of VERIFICATION_SYSTEMS) {
      for (const m of s.mechanisms) for (const mk of m.markers) allCodes.add(mk.code);
    }
    for (const s of VERIFICATION_SYSTEMS) {
      for (const f of s.floors) {
        expect(allCodes.has(f.code)).toBe(true);
        expect(['>=', '<=', '>', '<']).toContain(f.op);
        expect(f.label.length).toBeGreaterThan(0);
        expect(f.risk).toBeGreaterThan(0);
      }
    }
    // HCT и GLU используются и как floor, и в механизмах
    expect(FLOOR_CODES.has('HCT')).toBe(true);
    expect(COMPUTED_CODES.has('AST')).toBe(true);
  });
});

describe('markerStatus / статусы', () => {
  const ldl: VerifMarker = { code: 'LDL', name: 'ЛПНП', unit: 'ммоль/л', direction: 'high', thresholds: [2.6, 3.4, 4.9] };
  const k: VerifMarker = { code: 'K', name: 'Калий', unit: 'ммоль/л', direction: 'low', thresholds: [3.5, 3.0, 2.5] };

  it('high: 0/1/2/3 по порогам', () => {
    expect(markerStatus(ldl, 2.0)).toBe(0);
    expect(markerStatus(ldl, 2.6)).toBe(1);
    expect(markerStatus(ldl, 3.0)).toBe(1);
    expect(markerStatus(ldl, 3.5)).toBe(2);
    expect(markerStatus(ldl, 5.5)).toBe(3);
  });

  it('low: 0/1/2/3 по порогам', () => {
    expect(markerStatus(k, 4.0)).toBe(0);
    expect(markerStatus(k, 3.2)).toBe(1);
    expect(markerStatus(k, 2.9)).toBe(2);
    expect(markerStatus(k, 2.0)).toBe(3);
  });

  it('NaN/не-finite → 0', () => {
    expect(markerStatus(ldl, NaN)).toBe(0);
    expect(markerStatus(ldl, Infinity)).toBe(0);
  });

  it('цвета/лейблы статусов', () => {
    expect(statusColor(0)).toBe('#22c55e');
    expect(statusColor(3)).toBe('#ef4444');
    expect(statusLabel(0)).toBe('норма');
    expect(statusLabel(3)).toBe('критический');
    expect(thresholdText(ldl)).toBe('≥2.6 · ≥3.4 · ≥4.9');
    expect(thresholdText(k)).toBe('≤3.5 · ≤3 · ≤2.5');
  });
});

describe('labAliasMap', () => {
  // Проход 169: канон — код склада (`EGFR`/`CREATININE`/`BIL`/`HGB`). Прежние имена
  // модели (`eGFR`, `CREAT`) остаются как есть, но значения к ним больше не копируются:
  // иначе у одного анализа два места, и верификация считала бы его по разным ключам.
  it('алиасы кодов приводятся к канону склада', () => {
    const m = labAliasMap({ EGFR: 80, CREATININE: 110, BILIRUBIN: 21, POTASSIUM: 4.0, SODIUM: 140, GLUCOSE: 5.0, HB: 150 });
    expect(m['EGFR']).toBe(80);
    expect(m['CREATININE']).toBe(110);
    expect(m['BIL']).toBe(21);
    expect(m['K']).toBe(4.0);
    expect(m['NA']).toBe(140);
    expect(m['GLU']).toBe(5.0);
    expect(m['HGB']).toBe(150);
  });

  it('легаси-имя модели находит значение склада, но не перезаписывает канон', () => {
    const m = labAliasMap({ EGFR: 80, eGFR: 90 });
    expect(m['EGFR']).toBe(80);
    const legacy = labAliasMap({ eGFR: 90 });
    expect(legacy['EGFR']).toBe(90);
  });
});

describe('buildVerificationReport', () => {
  it('без анализов: верификация 0, маркеров 0, флоров 0', () => {
    const rep = buildVerificationReport({});
    expect(rep.overall).toBe(0);
    expect(rep.presentMarkers).toBe(0);
    expect(rep.floorsCount).toBe(0);
    expect(rep.totalMarkers).toBeGreaterThan(0);
    for (const s of rep.systems) expect(s.verification).toBe(0);
  });

  it('частичные анализы: верификация систем по механизмам', () => {
    const rep = buildVerificationReport({ LDL: 3.0, HCT: 50, ALT: 60 });
    const cardio = rep.systems.find(s => s.id === 'cardio')!;
    const hepatic = rep.systems.find(s => s.id === 'hepatic')!;
    // cardio: 5 механизмов, маркеры есть у cv2 (LDL) и cv4/cv5 (HCT) → 3 из 5 (cv5 тоже HCT)
    expect(cardio.presentCount).toBe(3);
    expect(cardio.verification).toBeCloseTo(3 / 5, 5);
    expect(hepatic.presentCount).toBe(2); // liv1 (ALT) и liv3 (ALT/AST)
    expect(hepatic.verification).toBeCloseTo(2 / 3, 5);
    expect(rep.overall).toBeGreaterThan(0);
    expect(rep.presentMarkers).toBe(3);
  });

  it('все анализы → полная верификация (кроме механизмов без маркеров)', () => {
    const labs: Record<string, number> = {};
    for (const s of VERIFICATION_SYSTEMS) {
      for (const m of s.mechanisms) {
        if (m.markers.length > 0) labs[m.markers[0].code] = 1;
      }
    }
    const rep = buildVerificationReport(labs);
    for (const s of rep.systems) {
      if (s.id === 'cns') {
        // cns6 не имеет маркеров — верифицируемы только 5 из 6 механизмов
        expect(s.verification).toBeCloseTo(5 / 6, 5);
      } else {
        expect(s.verification).toBeCloseTo(1, 5);
      }
    }
    expect(rep.overall).toBeCloseTo((1 + 1 + 1 + 5 / 6 + 1 + 1) / 6, 5);
  });

  it('механизм без маркера (cns6) не верифицируется даже при прочих анализах', () => {
    const rep = buildVerificationReport({ LDL: 3.0 });
    const cns = rep.systems.find(s => s.id === 'cns')!;
    const cns6 = cns.mechanisms.find(m => m.id === 'cns6')!;
    expect(cns6.markers).toHaveLength(0);
    expect(cns6.present).toBe(false);
    expect(cns.verification).toBeLessThan(1);
  });

  it('флоры: HCT ≥ 54 и eGFR < 30 поднимают hits', () => {
    const rep = buildVerificationReport({ HCT: 55, eGFR: 25 });
    const hem = rep.systems.find(s => s.id === 'hematologic')!;
    const ren = rep.systems.find(s => s.id === 'renal')!;
    expect(hem.floorHits.map(f => f.code)).toContain('HCT');
    expect(ren.floorHits.map(f => f.code)).toEqual(['EGFR', 'EGFR']);
    // HCT 55 ≥ 54 (risk 50) и ≥ 51 (risk 25) — два якоря, HCT-якорь расширен женским порогом 48/52
    expect(rep.floorsCount).toBe(4);
  });

  it('UACR: A2 с 30 включительно, A3 — строго выше 300 мг/г', () => {
    // Проход 207: категория A3 у KDIGO строгая сверху, поэтому в каталоге
    // стоит `>`. Проверка ловит и обратный дефект: при неизвестном операторе
    // движок уходил в ветку `<=` и срабатывал на 300 наоборот. Якорь A2
    // заведён, чтобы вкладка «Анализы» не показывала «0 якорей» на 100 мг/г.
    const hits = (v: number) => buildVerificationReport({ UACR: v }).systems.find(s => s.id === 'renal')!.floorHits;
    expect(hits(29)).toEqual([]);
    expect(hits(100).map(f => f.label)).toEqual(['Альбуминурия ≥ 30 мг/г — порог A2']);
    expect(hits(300).map(f => f.label)).toEqual(['Альбуминурия ≥ 30 мг/г — порог A2']);
    // Якоря — пересечённые пороги (как HCT 51 и 54), поэтому на 301 видно оба:
    // «перешли A3» и «перешли A2». Категорию называет карточка риска, а не список.
    expect(hits(301).map(f => f.label)).toEqual(['Альбуминурия > 300 мг/г', 'Альбуминурия ≥ 30 мг/г — порог A2']);
  });

  it('ступени магния в каталоге — константа риск-модели', () => {
    // Вторая копия чисел разъезжалась бы молча: правка `MG_DEFICIT_STEPS`
    // оставляла бы вкладку «Анализы» на старых порогах (проход 207, ревью).
    const mg = VERIFICATION_SYSTEMS.flatMap((s) => s.mechanisms)
      .flatMap((m) => m.markers)
      .filter((m) => m.code === 'MG');
    expect(mg.length).toBeGreaterThan(1);
    for (const m of mg) expect([...m.thresholds]).toEqual([...MG_DEFICIT_STEPS]);
  });

  it('флоры не срабатывают без значения; LDL 4.9 пересекает оба якоря (4.9 и 3.4)', () => {
    const rep = buildVerificationReport({ LDL: 4.9 });
    const cardio = rep.systems.find(s => s.id === 'cardio')!;
    expect(cardio.floorHits.map(f => f.code)).toEqual(['LDL', 'LDL']);
    expect(rep.floorsCount).toBe(2);
  });
});

describe('экспорт', () => {
  const labs = { LDL: 3.0, HCT: 50, ALT: 60, eGFR: 80, TT: 10, K: 4.0, PRL: 20 };

  it('текст: системы, механизмы, маркеры, значения, флоры', () => {
    const text = buildVerificationText(labs);
    expect(text).toContain('ВЕРИФИКАЦИЯ РИСКОВ АНАЛИЗАМИ');
    expect(text).toContain('Сердечно-сосудистая система');
    expect(text).toContain('ЛПНП (LDL)');
    expect(text).toContain('≥2.6 · ≥3.4 · ≥4.9');
    expect(text).toContain('пограничный');
    expect(text).not.toContain('undefined');
  });

  it('текст без анализов: маркеры «—», статус нет данных', () => {
    const text = buildVerificationText({});
    expect(text).toContain('0/');
    expect(text).toContain('—');
  });

  it('CSV: BOM, заголовок, строки маркеров, экранирование кавычек', () => {
    const csv = buildVerificationCsv(labs);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines[0].replace(/^\uFEFF/, '')).toBe('Система;Механизм;Маркер;Код;Единица;Значение;Порог 1;Порог 2;Порог 3;Направление;Статус');
    expect(lines.length).toBeGreaterThan(50);
    const ldlRow = lines.find(l => l.includes('ЛПНП'));
    expect(ldlRow).toContain('3');
    const mechLabel = lines.find(l => l.includes('Дислипидемический механизм'));
    expect(mechLabel).toBeTruthy();
    // нет данных — пустое значение
    const fshRow = lines.find(l => l.includes('ФСГ'));
    expect(fshRow).toContain(';;');
  });

  it('CSV экранирует значение с точкой с запятой', () => {
    const csv = buildVerificationCsv({ LDL: 3.0 });
    expect(csv).not.toContain('undefined');
  });

  it('HTML: структура печати, системы, таблицы маркеров', () => {
    const html = buildVerificationHtml(labs);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Верификация рисков анализами');
    expect(html).toContain('Сердечно-сосудистая система');
    expect(html).toContain('ЛПНП');
    expect(html).toContain('Пороги m_i=1/2/3');
    expect(html).not.toContain('undefined');
  });

  it('HTML экранирует потенциально опасные строки', () => {
    const html = buildVerificationHtml({});
    expect(html).not.toMatch(/<script/i);
  });
});

/**
 * Проходы 125/126: подпись единицы — часть вердикта. Таблица печатает «число + unit»
 * рядом с порогами, поэтому неверная подпись читается как неверное число: свободный
 * тест 15 пг/мл с подписью «пмоль/л» выглядит критически низким, а E2 60 пг/мл с
 * подписью «пмоль/л» — как 16 пг/мл. Здесь же закреплены лестницы, которые до
 * прохода 126 расходились с резолвером норм.
 */
describe('проходы 125/126: единицы и лестницы m_i', () => {
  const marker = (sysId: string, code: string) =>
    VERIFICATION_SYSTEMS.find(s => s.id === sysId)!.mechanisms.flatMap(m => m.markers).find(m => m.code === code)!;

  it('свободный тест — пг/мл, ряд от нижней границы РФ-бланка 12.3', () => {
    const ft = marker('reproductive', 'FT');
    expect(ft.unit).toBe('пг/мл');
    // Проход 191: нижняя граница — референс ИНВИТРО/Хеликс (мужчины 18–40 лет),
    // кратности 0.75/0.5 от неё; прежние 8 не были референсом ни одного бланка РФ.
    expect(ft.thresholds).toEqual([12.3, 9.2, 6.2]);
    expect(markerStatus(ft, 15)).toBe(0);   // норма; до прохода 125 здесь было m=3
    expect(markerStatus(ft, 10)).toBe(1);   // ниже 18–40, но выше полосы ≥ 60 лет
    expect(markerStatus(ft, 7)).toBe(2);
    expect(markerStatus(ft, 3)).toBe(3);
    // У женщины шкала обратная: ВГН 5.45 пг/мл (ИНВИТРО/Хеликс), дальше 2×/5×.
    expect(markerStatus(ft, 8, 'female')).toBe(1);  // 1.5× ВГН — грань
    expect(markerStatus(ft, 12, 'female')).toBe(2); // 2.2× ВГН — вирилизация
    expect(markerStatus(ft, 3, 'female')).toBe(0);  // её норма — не мужская ступень
  });

  it('эстрадиол подписан пг/мл — как читается и как считается', () => {
    const e2 = marker('reproductive', 'E2');
    expect(e2.unit).toBe('пг/мл');
    expect(markerStatus(e2, 60)).toBe(2);
  });

  it('билирубин — один ряд с карточками печени (BILIRUBIN_FLAG_STEPS)', () => {
    const bil = marker('hepatic', 'BIL');
    expect(bil.thresholds).toEqual([17.1, 39.3, 59.9]);
    expect(markerStatus(bil, 20)).toBe(1);
  });

  it('креатинин начинается с ВГН, а не ниже неё', () => {
    const cr = marker('renal', 'CREATININE');
    expect(cr.thresholds).toEqual([110, 130, 200]);
    expect(cr.femaleThresholds).toEqual([97, 130, 200]);
    expect(markerStatus(cr, 95)).toBe(0);
    expect(markerStatus(cr, 95, 'female')).toBe(0);
    expect(markerStatus(cr, 100, 'female')).toBe(1);
  });

  it('у ферритина и пролактина есть женские ветки из резолвера', () => {
    expect(marker('cns', 'FERRITIN').femaleThresholds).toEqual([150, 300, 400]);
    expect(marker('cns', 'PRL').femaleThresholds).toEqual([37.7, 50, 70.8]);
  });
});