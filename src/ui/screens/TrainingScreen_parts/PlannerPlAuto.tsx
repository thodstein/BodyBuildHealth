/** PlannerPlAuto.tsx — dedicated цельная ПЛ-панель (авто-планировщик пауэрлифтинга).
 * Обёртывает SRCBBScreen track="pl": каталог силовых циклов, ПМ-прогрессия, недельный план,
 * мост план→сессия, блины, авторегуляция, пиковая фаза, восстановление, безопасность. */
import React from 'react';
import { SRCBBScreen } from '../SRCBBScreen';
import { AthIcon } from '../../kit/athletic-ui';

export const PlannerPlAuto: React.FC = () => {
  return (
    <div
      className="hub-pl tp-wrap-pl ath-scope"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
    >
      <div className="ath-planner-head">
        <div className="ath-planner-head__title">
          <span className="ath-card__icon" aria-hidden="true">
            <AthIcon name="award" size={16} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>ПЛ-авто планировщик</div>
            <div className="ath-planner-head__meta">Циклы · защита исходника · тапер · помост</div>
          </div>
        </div>
      </div>
      <SRCBBScreen track="pl" />
    </div>
  );
};
