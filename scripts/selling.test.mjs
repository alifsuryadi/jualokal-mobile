// Uji aturan jual murni. Jalankan dengan `npm run test:domain`.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  formatPriceInput,
  parsePriceInput,
  photoDocId,
  publicNameOf,
  slotChange,
  validateListingDraft,
} from '../src/domain/selling.ts';

const base = {
  title: '  Kamera   saku film ',
  category: 'elektronik_kecil',
  condition: 'baik',
  priceText: '450.000',
  defects: ' Goresan halus. ',
  included: '',
  size: '   ',
  photoCount: 3,
};

describe('validateListingDraft', () => {
  test('draf lengkap dirapikan', () => {
    const result = validateListingDraft(base);
    assert.equal(result.ok, true);
    assert.deepEqual(result.value, {
      title: 'Kamera saku film',
      category: 'elektronik_kecil',
      condition: 'baik',
      priceIdr: 450000,
      defects: 'Goresan halus.',
      included: null,
      size: null,
    });
  });

  test('setiap field wajib diperiksa', () => {
    const result = validateListingDraft({ ...base, title: 'ab', category: null, condition: 'rusak', priceText: '500', photoCount: 2 });
    assert.equal(result.ok, false);
    assert.deepEqual(Object.keys(result.errors).sort(), ['category', 'condition', 'photos', 'price', 'title']);
  });

  test('batas foto 3–5', () => {
    assert.equal(validateListingDraft({ ...base, photoCount: 5 }).ok, true);
    assert.equal(validateListingDraft({ ...base, photoCount: 6 }).ok, false);
  });

  test('batas harga', () => {
    assert.equal(validateListingDraft({ ...base, priceText: '1.000' }).ok, true);
    assert.equal(validateListingDraft({ ...base, priceText: '100.000.001' }).ok, false);
  });
});

describe('lain-lain', () => {
  test('parsePriceInput dan formatPriceInput', () => {
    assert.equal(parsePriceInput('Rp 120.000'), 120000);
    assert.equal(parsePriceInput(''), null);
    assert.equal(parsePriceInput('1234567890'), null);
    assert.equal(formatPriceInput(120000), '120.000');
    assert.equal(formatPriceInput(null), '');
  });

  test('publicNameOf sama dengan rules', () => {
    assert.equal(publicNameOf('Rani', 'W'), 'Rani W.');
    assert.equal(publicNameOf('Rani', null), 'Rani');
  });

  test('photoDocId dan slotChange', () => {
    assert.equal(photoDocId('abc', 2), 'abc_2');
    assert.deepEqual(slotChange(2, 'abc', -1, 'NOW'), { active_listing_count: 1, last_listing_id: 'abc', updated_at: 'NOW' });
  });
});
