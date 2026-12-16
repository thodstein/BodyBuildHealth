/**
 * coach-agenda-cart-ids.test.ts — страж лёгкого индекса id фармы/пептидов:
 * он обязан совпадать с ключами PHARMA_DB и PEPTIDE_DB, иначе классификация
 * корзины в календаре начнёт молча ошибаться.
 */
import { describe, it, expect } from 'vitest';
import { PHARMA_DB } from '../../../core/pharma-database';
import { PEPTIDE_DB } from '../../peptide-calculator.engine';
import { PEPTIDE_CART_IDS, PHARMA_CART_IDS, isKnownPharmaOrPeptideId } from '../../../data/pharma-cart-ids';

describe('лёгкий индекс id фармы/пептидов', () => {
  it('PHARMA_CART_IDS совпадает с ключами PHARMA_DB', () => {
    expect([...PHARMA_CART_IDS].sort()).toEqual(Object.keys(PHARMA_DB).sort());
  });

  it('PEPTIDE_CART_IDS совпадает с ключами PEPTIDE_DB', () => {
    expect([...PEPTIDE_CART_IDS].sort()).toEqual(Object.keys(PEPTIDE_DB).sort());
  });

  it('isKnownPharmaOrPeptideId узнаёт реальные id корзины', () => {
    expect(isKnownPharmaOrPeptideId('test_enan')).toBe(true);
    expect(isKnownPharmaOrPeptideId('bpc157')).toBe(true);
    expect(isKnownPharmaOrPeptideId('creatine')).toBe(false);
  });
});
