/**
 * cardio-diary-apk-label.test.tsx — в APK печать отдаёт .html-файл, поэтому
 * пункт меню честно называется «Печать / HTML», а не «Печать / PDF».
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CardioDiary } from '../CardioDiary';
import { resetAppPlatformCache } from '../../../../../../core/app-platform';

const GOALS: Record<string, unknown> = {};

beforeEach(() => {
  localStorage.clear();
  (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
  resetAppPlatformCache();
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
});

describe('CardioDiary — честная подпись печати в APK', () => {
  it('в APK пункт меню — «Печать / HTML», без «PDF»', () => {
    render(<CardioDiary open onClose={() => {}} diaryKey="cardio" goals={GOALS} />);
    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    expect(screen.getByRole('menuitem', { name: /Печать \/ HTML/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Печать \/ PDF/ })).toBeNull();
  });
});
