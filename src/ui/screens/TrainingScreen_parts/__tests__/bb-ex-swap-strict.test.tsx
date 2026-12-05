/**
 * bb-ex-swap-strict.test.tsx — §4.2 мастер-плана: своп ББ-плана внутри жёсткой группы.
 * Для упражнения из STRICT_EXERCISE_GROUPS список замен — только однотипные движения;
 * вне группы — прежний фолбэк по group.
 *
 * Модалка рендерится в портал (document.body), поэтому renderToStaticMarkup не
 * подходит — используем клиентский render из testing-library.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { BbExSwapModal } from '../bb-step-ex-swap';

function renderModal(currentName: string, muscle: string, search = '') {
  return render(
    <BbExSwapModal
      builtPlan={{ weeks: [] } as any}
      exSwapModal={{ si: 0, ei: 0, muscle, currentName }}
      exSwapSearch={search}
      setExSwapSearch={() => {}}
      dialogRef={React.createRef<HTMLDivElement>()}
      onReplace={() => {}}
      onClose={() => {}}
    />,
  );
}

describe('§4.2 жёсткая группа в своп-модалке', () => {
  it('жим под 30°: замена только внутри группы (без разводок), с подписью', () => {
    renderModal('Жим штанги на наклонной (30°)', 'chest');
    // Подпись ограниченного пула + переключатель на всю мышцу.
    expect(screen.getByText(/Однотипные движения/)).toBeTruthy();
    expect(screen.getByText('Вся мышца')).toBeTruthy();
    expect(screen.queryByText('Разводка гантелей лёжа')).toBeNull();
  });

  it('вне жёсткой группы — фолбэк по group (разводки видны)', () => {
    renderModal('Жим штанги лёжа', 'chest');
    expect(screen.queryByText(/Однотипные движения/)).toBeNull();
    expect(screen.getByText('Разводка гантелей лёжа')).toBeTruthy();
  });

  it('поиск фильтрует и внутри жёсткой группы', () => {
    renderModal('Жим штанги на наклонной (30°)', 'chest', 'гантелей');
    // В жёстком пуле остаётся только вариант с гантелями.
    expect(screen.getByText('Жим гантелей на наклонной (30°)')).toBeTruthy();
    expect(screen.queryByText('Жим штанги на наклонной (30°)')).toBeNull();
    expect(screen.queryByText('Жим в Смите на наклонной')).toBeNull();
  });
});
