// Uji logika tier dan settle (src/domain/tier.ts) tanpa emulator.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { nextTierOf, purchaseLimit, settlementChange, slotQuota, tierOf } from '../src/domain/tier.ts';

describe('tier', () => {
  test('ambang Basic, Verified, Trusted', () => {
    assert.equal(tierOf({ handovers: 0, partners: 0 }).id, 'basic');
    assert.equal(tierOf({ handovers: 3, partners: 2 }).id, 'basic');
    assert.equal(tierOf({ handovers: 3, partners: 3 }).id, 'verified');
    assert.equal(tierOf({ handovers: 10, partners: 4 }).id, 'verified');
    assert.equal(tierOf({ handovers: 10, partners: 5 }).id, 'trusted');
  });
  test('kuota dan batas beli', () => {
    assert.equal(slotQuota({ handovers: 0, partners: 0 }, 0), 5);
    assert.equal(slotQuota({ handovers: 3, partners: 3 }, 2), 12);
    assert.equal(slotQuota({ handovers: 10, partners: 5 }, 5), 25);
    assert.deepEqual(
      [purchaseLimit({ handovers: 0, partners: 0 }), purchaseLimit({ handovers: 3, partners: 3 }), purchaseLimit({ handovers: 12, partners: 6 })],
      [1, 3, 5],
    );
  });
  test('tier berikutnya', () => {
    assert.equal(nextTierOf({ handovers: 0, partners: 0 })?.id, 'verified');
    assert.equal(nextTierOf({ handovers: 10, partners: 5 }), null);
  });
});

describe('settle', () => {
  const profile = { activePurchaseCount: 2, successfulHandoverCount: 4, partnerIds: ['a'] };
  const base = { role: 'buyer', status: 'completed', otherId: 'b', orderId: 'O1', released: false, profile };

  test('pembeli selesai', () => {
    assert.deepEqual(settlementChange(base, 'T'), {
      active_purchase_count: 1,
      successful_handover_count: 5,
      partner_ids: ['a', 'b'],
      transaction_partner_count: 2,
      last_order_id: 'O1',
      updated_at: 'T',
    });
  });
  test('partner yang sudah ada tidak ditambah', () => {
    assert.deepEqual(settlementChange({ ...base, otherId: 'a' }, 'T').partner_ids, ['a']);
  });
  test('refund hanya mengurangi pembelian aktif; sudah dilepas tidak dikurangi lagi', () => {
    const refunded = settlementChange({ ...base, status: 'refunded' }, 'T');
    assert.equal(refunded.successful_handover_count, 4);
    assert.equal(refunded.active_purchase_count, 1);
    assert.equal(settlementChange({ ...base, released: true }, 'T').active_purchase_count, 2);
  });
  test('penjual tidak mengubah pembelian aktif; tidak pernah di bawah 0', () => {
    assert.equal(settlementChange({ ...base, role: 'seller' }, 'T').active_purchase_count, 2);
    assert.equal(settlementChange({ ...base, profile: { ...profile, activePurchaseCount: 0 } }, 'T').active_purchase_count, 0);
  });
});
