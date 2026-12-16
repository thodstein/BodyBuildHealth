/**
 * profile-undo-cache.test.tsx — кнопка undo, завязанная только на onProfileChange
 * (как подписчики профиля), должна оставаться при первом откате из двух шагов
 * и исчезать после отката последнего.
 */
import React, { useEffect, useState } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  _resetProfileModuleStateForTests,
  clearSnapshots,
  getSnapshotsCount,
  onProfileChange,
  pushSnapshot,
  undoLastSnapshot,
  updateSection,
} from '../../../../core/profile-manager';

const UndoListenerButton: React.FC = () => {
  const [undo, setUndo] = useState(() => getSnapshotsCount() > 0);
  useEffect(() => onProfileChange(() => setUndo(getSnapshotsCount() > 0)), []);
  if (!undo) return null;
  return (
    <button type="button" onClick={() => undoLastSnapshot()}>
      Отменить последнее изменение
    </button>
  );
};

describe('undo — кнопка по подписке onProfileChange', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
    clearSnapshots();
    updateSection('personal', { age: 30 });
    pushSnapshot();
    updateSection('personal', { age: 40 });
    pushSnapshot();
    updateSection('personal', { age: 50 });
  });

  afterEach(() => {
    cleanup();
  });

  it('два шага: после первого отката кнопка остаётся, после второго скрывается', () => {
    render(<UndoListenerButton />);
    const btn = screen.getByRole('button', { name: 'Отменить последнее изменение' });

    fireEvent.click(btn);
    expect(getSnapshotsCount()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Отменить последнее изменение' })).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Отменить последнее изменение' }));
    expect(getSnapshotsCount()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Отменить последнее изменение' })).toBeNull();
  });
});
