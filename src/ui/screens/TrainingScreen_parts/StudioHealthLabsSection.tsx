/**
 * StudioHealthLabsSection.tsx — раздел «Анализы» студии «Здоровье» (HS-волна 1).
 *
 * Встраивает существующий `LabsScreen` (5 подвкладок: обзор/текущие/каталог/журнал/
 * тренды) в оболочку студии без дублирования кода: старт сразу с рабочих вкладок
 * (`initialSubTab="current"`), hero-обложка и кнопка «Назад в Лабораторию» в студии
 * скрыты (CSS `.health-labs-embed` + перехват клика), чтобы экран не «уезжал» в
 * полноэкранный оверлей лаборатории.
 */
import React from 'react';
import { SkeletonLines } from './StudioKit';

const LabsScreenLazy = React.lazy(() => import('../LabsScreen').then((m) => ({ default: m.LabsScreen })));

export const StudioHealthLabsSection: React.FC = () => {
  return (
    <div
      className="health-labs-embed"
      onClickCapture={(e) => {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          typeof target.closest === 'function' &&
          target.closest('button[aria-label="Назад в Лабораторию"]')
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <React.Suspense fallback={<SkeletonLines lines={4} label="Загрузка анализов" />}>
        <LabsScreenLazy initialSubTab="current" />
      </React.Suspense>
    </div>
  );
};

export default StudioHealthLabsSection;
