import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Якорь плана: любая отправка плана в выполнение (`he_pl_runtime`) обязана
 * записать `startDate` — локальную календарную дату (YYYY-MM-DD). День плана N
 * считается N-м тренировочным днём от этой даты.
 *
 * Источник якоря зависит от продюсера:
 *  - `BbAutoConstructor` — выбранная в конструкторе дата старта мезоцикла
 *    (`planAnchorIso()` = `startDateInput` или «сегодня»): от неё же считаются
 *    недели, ICS и печать, иначе план недель расходится с плеером;
 *  - `SRCBBScreen` — `anchorForWrite(existingRt, playerDays)`, где
 *    `existingRt = readPlRuntime()`: экран зеркалит план при каждом монтировании,
 *    и безусловный «сегодня» сдвигал старт уже отправленного плана;
 *  - `PLPlanView` — момент отправки (`localIsoDate()`);
 *  - `ProgramEditorView` — payload и `startDate` собирает движок
 *    `program-runtime.ts` (`buildManualRuntimePayload`), файл лишь пишет его.
 *
 * Проверяем статически (исходники, а не рантайм): у каждой записи рядом есть
 * `startDate:` с ожидаемым выражением. Поведение `anchorForWrite` проверяется
 * отдельно — `src/core/__tests__/pl-runtime-events.test.ts`.
 */

type Producer = {
  file: string;
  /** Точное выражение после `startDate:` у «основных» записей. */
  expr: string;
  /** Сколько всего записей he_pl_runtime в файле (диапазон — допустимо и так, и так). */
  writes: number | [number, number];
  /** Сколько из них используют именно `expr` (остальные обязаны иметь свой `startDate:`). */
  anchors: number;
  /** Имя, которое обязано быть импортировано в файл (источник даты). */
  importName: string;
  /** Запись «повтор отложенного payload»: пишет уже проверенный ранее объект. */
  replayArg?: string;
  /** Payload собирается выше и проверяется отдельным `expr`-assert'ом. */
  skipTailCheck?: boolean;
};

const PRODUCERS: Producer[] = [
  {
    // 4 сборки плана (`startDate: planAnchorIso()`, включая разовую тренировку D-10) +
    // зеркало смены даты старта: оно переписывает уже опубликованный план с
    // `startDate: startDateInput` (тот же якорь, но без хелпера — дата приходит из состояния).
    file: 'src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx',
    expr: 'planAnchorIso()',
    writes: 5,
    anchors: 4,
    importName: 'localIsoDate',
  },
  {
    // Свежая зеркальная запись ставит `anchorForWrite(...)`, а повтор отложенного
    // payload (`he_pl_runtime_pending`) пишет уже валидированный объект как есть.
    // Диапазон: файл живёт в параллельной волне (replay добавляется/убирается).
    file: 'src/ui/screens/SRCBBScreen.tsx',
    expr: 'anchorForWrite(existingRt, playerDays)',
    writes: [1, 2],
    anchors: 1,
    importName: 'anchorForWrite',
    replayArg: 'pending',
    // payload собирается выше (там `startDate: anchorForWrite(...)` — проверяется
    // отдельным assert'ом), повтор пишет готовый объект.
    skipTailCheck: true,
  },
  {
    file: 'src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx',
    expr: 'localIsoDate()',
    writes: 1,
    anchors: 1,
    importName: 'localIsoDate',
  },
];

/** Запись плана в хранилище: литерал ключа или общая константа; перенос строки допускается. */
const WRITE_RE = /localStorage\.setItem\(\s*(?:'he_pl_runtime'|PL_RUNTIME_KEY)/g;

/**
 * `ProgramEditorView` пишет план через общий конвертер `program-runtime.ts`:
 * `startDate` живёт внутри payload'а движка (обязательное поле `RuntimePayload`),
 * а не собирается на месте. Поэтому у него отдельная проверка контракта.
 */
const PROGRAM_EDITOR = 'src/ui/screens/TrainingScreen_parts/ProgramEditorView.tsx';
const BUILT_PAYLOAD_RE = /const payload = built\.payload;/;
const SERIALIZED_RE = /const serialized = JSON\.stringify\(payload\);/;
const ENGINE_CALL_RE = /buildManualRuntimePayload\(program,/;

describe('he_pl_runtime — якорь startDate у всех продюсеров', () => {
  for (const producer of PRODUCERS) {
    const name = producer.file.split('/').pop() as string;
    const src = readFileSync(producer.file, 'utf8');

    describe(name, () => {
      it('каждая запись he_pl_runtime пишет startDate (кроме повтора готового payload)', () => {
        const matches = [...src.matchAll(WRITE_RE)];
        if (Array.isArray(producer.writes)) {
          expect(matches.length).toBeGreaterThanOrEqual(producer.writes[0]);
          expect(matches.length).toBeLessThanOrEqual(producer.writes[1]);
        } else {
          expect(matches.length).toBe(producer.writes);
        }
        if (producer.skipTailCheck) return;
        for (const match of matches) {
          // До следующей записи (а не по фиксированному окну): объект записи в
          // `SRCBBScreen` длиннее 400 символов, и окно обрезало `startDate`.
          const nextWrite = src.indexOf('localStorage.setItem(', (match.index as number) + 1);
          const tail = src.slice(match.index, nextWrite === -1 ? undefined : nextWrite);
          // Повтор отложенного payload пишет ранее сохранённый и уже проверенный объект.
          if (producer.replayArg && new RegExp(`'he_pl_runtime',\\s*${producer.replayArg}\\s*\\)`).test(tail)) continue;
          expect(tail).toMatch(/startDate\s*:/);
        }
      });

      it(`startDate пишется как ${producer.expr}`, () => {
        const uses = src.match(new RegExp(`startDate: ${escapeRe(producer.expr)}`, 'g')) || [];
        expect(uses.length).toBe(producer.anchors);
      });

      it(`источник даты (${producer.importName}) импортирован в этот файл`, () => {
        expect(src).toMatch(new RegExp(`import[^;]*\\b${producer.importName}\\b[^;]*from`));
      });
    });
  }

  describe('ProgramEditorView (конвертер program-runtime)', () => {
    const src = readFileSync(PROGRAM_EDITOR, 'utf8');

    it('пишет he_pl_runtime трижды: запись, повтор по квоте и восстановление прежнего', () => {
      const matches = [...src.matchAll(WRITE_RE)];
      expect(matches.length).toBe(3);
      // Две записи — `serialized` от payload'а движка (с anchor внутри), третья — возврат
      // прежнего raw при провале квоты (значит, и прежний anchor на месте).
      const serializedWrites = src.match(/localStorage\.setItem\(\s*PL_RUNTIME_KEY,\s*serialized\s*\)/g) || [];
      expect(serializedWrites.length).toBe(2);
      const restoreWrites = src.match(/localStorage\.setItem\(\s*PL_RUNTIME_KEY,\s*previousRaw\s*\)/g) || [];
      expect(restoreWrites.length).toBe(1);
    });

    it('payload и дата приходят из buildManualRuntimePayload', () => {
      expect(src).toMatch(ENGINE_CALL_RE);
      expect(src).toMatch(BUILT_PAYLOAD_RE);
      expect(src).toMatch(SERIALIZED_RE);
      // Дату в этом файле не штампуют через new Date — только поле пользователя/движок.
      expect(src).not.toMatch(/startDate:\s*new Date/);
    });

    it('при нехватке места прежний план не теряется', () => {
      // Квота: прошлый raw сохраняется и восстанавливается при провале повторной записи.
      expect(src).toMatch(/previousRaw/);
      expect(src).toMatch(/localStorage\.setItem\(\s*PL_RUNTIME_KEY,\s*previousRaw\s*\)/);
    });
  });

  it('конструктор берёт якорь из даты старта мезоцикла, а не из момента клика', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx', 'utf8');
    // Хелпер обязан читать startDateInput и падать на «сегодня» только как fallback.
    const helper = src.match(/const planAnchorIso = \(\): string =>[^;]+;/);
    expect(helper?.[0]).toMatch(/startDateInput/);
    expect(helper?.[0]).toMatch(/localIsoDate\(\)/);
  });

  it('зеркальная запись SRCBBScreen сохраняет якорь, а не перештамповывает его', () => {
    const src = readFileSync('src/ui/screens/SRCBBScreen.tsx', 'utf8');
    // Якорь считается от текущего he_pl_runtime, а не от «сегодня».
    expect(src).toMatch(/const existingRt = readPlRuntime\(\);/);
    expect(src).toContain('startDate: anchorForWrite(existingRt, playerDays)');
    // Безусловного «сегодня» в этой записи быть не должно.
    expect(src).not.toMatch(/startDate: isoToday\(\),/);
  });
});

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
