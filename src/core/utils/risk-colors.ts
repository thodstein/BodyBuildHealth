/**
 * Цвет риска — единая шкала с категориями движка (low <25, moderate <50,
 * high <75, very_high ≥75) и подписями RiskSpecMethod. Раньше здесь были
 * пороги 20/40/60/80, из-за чего 45 % называлось «умеренным», но красилось
 * как «высокий».
 */
export const getRiskColor = (value: number): string => {
  if (value < 25) return '#22c55e';
  if (value < 50) return '#eab308';
  if (value < 75) return '#f97316';
  return '#ef4444';
};
