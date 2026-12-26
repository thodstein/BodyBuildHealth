/**
 * labs-risk-date-canon.test.ts — лаборатория и риски считают дни по локальному канону.
 *
 * Контекст. `LabsScreen` и `RiskScreen` брали «сегодня» и границы окон как
 * `toISOString().slice(0, 10)` (UTC), тогда как даты анализов и записей журнала
 * пишутся по локальному канону (workout-logger / lab-diary → core/local-date).
 * Последствия: снимок/отчёт получал вчерашнюю дату при записи вечером, в имя
 * выгружаемого файла попадал вчерашний день, а стартовые даты окон комплаенса
 * («3 месяца назад», «N недель назад», «28 дней назад») сдвигались на сутки.
 *
 * Честно о силе этого лока. Здесь НЕТ поведенческой проверки рендера, и это
 * сознательно: экспорт идёт через нативный мост (`saveCsvApk` / `saveTextFileApk`
 * / `printHtmlApk`), а экраны LabsScreen/RiskScreen — тяжёлые god-компоненты,
 * требующие полного провайдера профиля; цена такой обвязки здесь выше ценности
 * этих мест (сдвиг окна на сутки и вчерашняя дата в имени файла не меняют
 * решение пользователя, в отличие от контура дневников, где расходились ключи
 * записей). Поэтому здесь source-guard, проверенный мутацией: возврат любого
 * date-only вызова в этих файлах роняет тест. Поведенческие локи на записи
 * дневников и окнах анализов живут в date-canon-census / report-date-canon /
 * training-calendar-local-dates / diary-date-canon.
 *
 * Проход 159: та же форма «сегодня», записанная вторым способом —
 * `toISOString().split('T')[0]` — цензом не ловилась (он считает только `.slice(0, 10)`).
 * На экране «Риск» из-за неё утренний день не попадал в историю, а в каталоге
 * анализов дата записи уезжала на вчера. Гард теперь знает обе формы.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ФАЙЛЫ = [
  'src/ui/screens/LabsScreen.tsx',
  'src/ui/screens/RiskScreen.tsx',
  'src/ui/components/UnifiedLabPanel.tsx',
  'src/ui/screens/LabsScreen_parts/LabDiaryTab.tsx',
];
/** Обе формы date-only: `.slice(0, 10)` и `.split('T')[0]`. */
const DATE_ONLY = /\.toISOString\(\)\s*(?:\.slice\(\s*0\s*,\s*10\s*\)|\.split\(\s*['"]T['"]\s*\)\s*\[\s*0\s*\])/g;
const КОД_ФАЙЛА = (rel: string) => {
  const src = readFileSync(join(process.cwd(), rel), 'utf8');
  // Комментарии не считаются: ценз их снимает, и гард должен вести себя так же.
  return { src, код: src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '') };
};

describe('лаборатория и риски: канон дат', () => {
  it('в лаборатории и рисках нет date-only вызовов (обе формы)', () => {
    for (const rel of ФАЙЛЫ) {
      const { код } = КОД_ФАЙЛА(rel);
      const остатки = код.match(DATE_ONLY) || [];
      expect(остатки, `${rel}: вернулись date-only вызовы`).toEqual([]);
    }
  });

  it('поверхности берут даты из core/local-date', () => {
    for (const rel of ФАЙЛЫ) {
      const { src } = КОД_ФАЙЛА(rel);
      expect(src, `${rel}: нет импорта канона`).toMatch(/import\s*\{[^}]*localIsoDate[^}]*\}\s*from\s*'(?:\.\.\/)+core\/local-date'/);
    }
  });

  it('стартовые даты окон комплаенса считаются по канону, а не по UTC', () => {
    const { код } = КОД_ФАЙЛА('src/ui/screens/RiskScreen.tsx');
    // Окна старта курса («N недель назад» / «28 дней назад») — два хвоста на localIsoDate(d).
    const хвосты = код.match(/return localIsoDate\(d\);/g) || [];
    expect(хвосты.length, 'ожидались две start-даты окон на localIsoDate(d)').toBe(2);
    // Синтетическая дата «3 месяца назад» для пустых анализов убрана: без анализов
    // комплаенс = «Нет данных», а не «Критический» по выдуманной дате.
    expect(код).not.toMatch(/d\.setMonth\(d\.getMonth\(\) - 3\)/);
    // Сдвиг самой календарной арифметики не трогаем — меняется только извлечение дня.
    expect(код, 'календарная арифметика окон должна остаться').toMatch(/d\.setDate\(d\.getDate\(\) - 28\)/);
    expect(код, 'календарная арифметика окон должна остаться').toMatch(/d\.setDate\(d\.getDate\(\) - 7 \* Math\.max\(1, minStart\)\)/);
  });
});
