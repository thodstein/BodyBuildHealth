import { describe, expect, it } from 'vitest';
import { hasLongEsterPed, reboundPctProtocolLabel, selectReboundPctProtocol } from '../rebound-protocol';

describe('selectReboundPctProtocol: протокол из эфира, а не только hasTest', () => {
  it('длинный эфир (энантат/деканоат) → hcg+clomid (hCG-мост)', () => {
    expect(selectReboundPctProtocol([{ id: 'test_enan', pClass: 'aas_test' }])).toBe('hcg+clomid');
    expect(selectReboundPctProtocol([{ id: 'deca', pClass: 'aas_nandrolone' }])).toBe('hcg+clomid');
    expect(hasLongEsterPed([{ id: 'test_enan' }])).toBe(true);
  });

  it('короткий эфир/орал → clomid+nolva (SERM сразу)', () => {
    expect(selectReboundPctProtocol([{ id: 'test_prop', pClass: 'aas_test' }])).toBe('clomid+nolva');
    expect(selectReboundPctProtocol([{ id: 'stanozolol', pClass: 'aas_oral17' }])).toBe('clomid+nolva');
    expect(hasLongEsterPed([{ id: 'test_prop' }])).toBe(false);
  });

  it('смешанный курс с длинным эфиром → hcg+clomid; пустой список → прежний SERM-дефолт', () => {
    expect(selectReboundPctProtocol([{ id: 'test_prop' }, { id: 'test_cyp' }])).toBe('hcg+clomid');
    expect(selectReboundPctProtocol([])).toBe('clomid+nolva');
    expect(selectReboundPctProtocol([null, { id: '' }])).toBe('clomid+nolva');
  });

  it('подписи протокола называют ветвление и не выдают модель за назначение', () => {
    expect(reboundPctProtocolLabel('hcg+clomid')).toContain('длинный эфир');
    expect(reboundPctProtocolLabel('hcg+clomid')).toContain('hCG-мост');
    expect(reboundPctProtocolLabel('clomid+nolva')).toContain('короткий эфир/орал');
  });
});
