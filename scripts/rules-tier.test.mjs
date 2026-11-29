// Uji firestore.rules untuk tier: kuota slot per tier, slot berbayar, batas pembelian aktif,
// settle setelah pesanan berakhir, dan lepas pesanan macet. Payload dari src/domain/tier.ts.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

import { holdChange } from '../src/domain/checkout.ts';
import { snapToAreaCell } from '../src/domain/discovery.ts';
import { lapakDoc, listingDoc, photoDoc, photoDocId, slotChange } from '../src/domain/selling.ts';
import {
  extraSlotChange,
  lapakStatsSync,
  purchaseReleaseChange,
  RELEASE_MARK,
  settledMark,
  settlementChange,
  slotPurchaseDoc,
  slotPurchaseDocId,
} from '../src/domain/tier.ts';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules-tier',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const db = (uid) => env.authenticatedContext(uid).firestore();
const now = () => serverTimestamp();
const AREA = snapToAreaCell({ lat: -6.2, lng: 106.85 });
const DAY = 86_400_000;

function profile(uid, overrides = {}) {
  return {
    member_id: uid,
    public_first_name: uid,
    public_last_initial: null,
    profile_picture_path: null,
    identity_verification_status: 'simulated_verified',
    identity_verified_at: new Date(),
    verification_provider_reference: `simulation/${uid}`,
    successful_handover_count: 0,
    transaction_partner_count: 0,
    buyer_tier: 'verified_buyer',
    is_restricted: false,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

const VERIFIED = { successful_handover_count: 3, transaction_partner_count: 3, partner_ids: ['a', 'b', 'c'] };
const ALMOST = { successful_handover_count: 9, transaction_partner_count: 5, partner_ids: ['a', 'b', 'c', 'd', 'e'] };

async function seedAdmin(fn) {
  await env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
}

function lapak(uid, overrides = {}) {
  return {
    ...lapakDoc({ sellerId: uid, publicName: uid, successfulHandoverCount: 0, transactionPartnerCount: 0, area: AREA }, new Date()),
    ...overrides,
  };
}

function order(id, overrides = {}) {
  return {
    order_id: id,
    listing_id: id,
    buyer_id: 'budi',
    seller_id: 'rani',
    title: 'Kamera',
    price_idr: 100000,
    fee_idr: 2000,
    total_idr: 102000,
    status: 'completed',
    escrow: 'released_simulated',
    paid_at: new Date(Date.now() - DAY),
    ...overrides,
  };
}

// ---- Kuota slot ------------------------------------------------------------------

function publish(uid, listingId, currentCount) {
  const store = db(uid);
  const batch = writeBatch(store);
  for (let i = 0; i < 3; i++) {
    batch.set(doc(store, 'listing_photos', photoDocId(listingId, i)), photoDoc({ listingId, sellerId: uid, index: i, data: 'x'.repeat(5000) }, now()));
  }
  const draft = { title: 'Kaos band', category: 'pakaian', condition: 'baik', priceIdr: 50000, defects: null, included: null, size: null };
  batch.set(doc(store, 'listings', listingId), listingDoc({ listingId, sellerId: uid, listing: draft, photoCount: 3, thumb: 't', area: AREA }, now()));
  batch.update(doc(store, 'lapak', uid), slotChange(currentCount, listingId, 1, now()));
  return batch.commit();
}

async function seedSeller(profileOverrides = {}, lapakOverrides = {}) {
  await seedAdmin(async (s) => {
    await setDoc(doc(s, 'member_profiles', 'rani'), profile('rani', profileOverrides));
    await setDoc(doc(s, 'seller_anchors', 'rani'), { lat: AREA.lat, lng: AREA.lng, created_at: new Date() });
    await setDoc(doc(s, 'lapak', 'rani'), lapak('rani', lapakOverrides));
  });
}

describe('kuota slot per tier', () => {
  test('Basic: barang ke-6 ditolak', async () => {
    await seedSeller({}, { active_listing_count: 5 });
    await assertFails(publish('rani', 'L6', 5));
  });
  test('Basic + 1 slot tambahan: barang ke-6 boleh, ke-7 ditolak', async () => {
    await seedSeller({}, { active_listing_count: 5, extra_slots: 1 });
    await assertSucceeds(publish('rani', 'L6', 5));
    await assertFails(publish('rani', 'L7', 6));
  });
  test('Verified: sampai 10 barang', async () => {
    await seedSeller(VERIFIED, { active_listing_count: 9 });
    await assertSucceeds(publish('rani', 'L10', 9));
    await assertFails(publish('rani', 'L11', 10));
  });
  test('3 serah terima dengan 2 orang saja tetap Basic', async () => {
    await seedSeller({ successful_handover_count: 3, transaction_partner_count: 2, partner_ids: ['a', 'b'] }, { active_listing_count: 5 });
    await assertFails(publish('rani', 'L6', 5));
  });
});

describe('slot berbayar', () => {
  const buy = (n, { skipDoc = false, docOverrides = {}, index = n } = {}) => {
    const store = db('rani');
    const batch = writeBatch(store);
    if (!skipDoc) batch.set(doc(store, 'slot_purchases', slotPurchaseDocId('rani', index)), { ...slotPurchaseDoc('rani', index, now()), ...docOverrides });
    batch.update(doc(store, 'lapak', 'rani'), extraSlotChange(n - 1, now()));
    return batch.commit();
  };
  beforeEach(() => seedSeller());

  test('beli slot pertama dengan bukti pembayaran', () => assertSucceeds(buy(1)));
  test('tanpa bukti pembayaran ditolak', () => assertFails(buy(1, { skipDoc: true })));
  test('harga selain Rp5.000 ditolak', () => assertFails(buy(1, { docOverrides: { price_idr: 1000 } })));
  test('loncat ke slot ke-3 ditolak', () => assertFails(buy(3)));
  test('maksimal 5 slot tambahan', async () => {
    await seedSeller({}, { extra_slots: 5 });
    await assertFails(buy(6));
  });
  test('tidak bisa membeli untuk lapak orang lain', async () => {
    await assertFails(
      setDoc(doc(db('budi'), 'slot_purchases', slotPurchaseDocId('rani', 1)), slotPurchaseDoc('rani', 1, now())),
    );
  });
  test('bukti hanya bisa dibaca pemiliknya', async () => {
    await assertSucceeds(buy(1));
    await assertSucceeds(getDoc(doc(db('rani'), 'slot_purchases', 'rani_1')));
    await assertFails(getDoc(doc(db('budi'), 'slot_purchases', 'rani_1')));
  });
});

// ---- Batas pembelian aktif -----------------------------------------------------------

describe('batas pembelian aktif', () => {
  async function seedListing(buyerOverrides) {
    await seedAdmin(async (s) => {
      await setDoc(doc(s, 'member_profiles', 'budi'), profile('budi', buyerOverrides));
      await setDoc(doc(s, 'listings', 'L1'), { listing_id: 'L1', seller_id: 'rani', status: 'active', price_idr: 50000 });
    });
  }
  const hold = () => updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('budi', now()));

  test('Basic dengan 1 pembelian aktif tidak bisa menahan barang lain', async () => {
    await seedListing({ active_purchase_count: 1 });
    await assertFails(hold());
  });
  test('Basic tanpa pembelian aktif boleh menahan (profil lama tanpa field)', async () => {
    await seedListing({});
    await assertSucceeds(hold());
  });
  test('Verified boleh sampai 3', async () => {
    await seedListing({ ...VERIFIED, active_purchase_count: 2 });
    await assertSucceeds(hold());
    await seedListing({ ...VERIFIED, active_purchase_count: 3 });
    await assertFails(hold());
  });
});

// ---- Settle --------------------------------------------------------------------------

function settle(uid, role, orderId, status, profileCounts, { released = false, otherId, mark = true, overrides = {} } = {}) {
  const store = db(uid);
  const batch = writeBatch(store);
  batch.update(doc(store, 'member_profiles', uid), {
    ...settlementChange(
      { role, status, otherId: otherId ?? (role === 'buyer' ? 'rani' : 'budi'), orderId, released, profile: profileCounts },
      now(),
    ),
    ...overrides,
  });
  if (mark) batch.update(doc(store, 'orders', orderId), settledMark(role));
  return batch.commit();
}

const fresh = { activePurchaseCount: 1, successfulHandoverCount: 0, partnerIds: [] };

describe('settle', () => {
  async function seedOrder(o = {}, budi = { active_purchase_count: 1 }, rani = {}) {
    await seedAdmin(async (s) => {
      await setDoc(doc(s, 'member_profiles', 'budi'), profile('budi', budi));
      await setDoc(doc(s, 'member_profiles', 'rani'), profile('rani', rani));
      await setDoc(doc(s, 'orders', 'O1'), order('O1', o));
    });
  }

  test('pembeli: selesai = +1 serah terima, +1 partner, pembelian aktif −1', async () => {
    await seedOrder();
    await assertSucceeds(settle('budi', 'buyer', 'O1', 'completed', fresh));
    const p = (await getDoc(doc(db('budi'), 'member_profiles', 'budi'))).data();
    if (p.active_purchase_count !== 0 || p.successful_handover_count !== 1 || p.partner_ids[0] !== 'rani') throw new Error('angka salah');
  });
  test('penjual: selesai = +1 serah terima, pembelian aktif tetap', async () => {
    await seedOrder();
    await assertSucceeds(settle('rani', 'seller', 'O1', 'completed', { activePurchaseCount: 0, successfulHandoverCount: 0, partnerIds: [] }));
  });
  test('tidak bisa settle dua kali', async () => {
    await seedOrder();
    await assertSucceeds(settle('budi', 'buyer', 'O1', 'completed', fresh));
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', { activePurchaseCount: 0, successfulHandoverCount: 1, partnerIds: ['rani'] }));
  });
  test('pesanan yang belum berakhir tidak bisa di-settle', async () => {
    await seedOrder({ status: 'paid', escrow: 'held_simulated' });
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', fresh));
  });
  test('refund: hanya pembelian aktif yang berkurang', async () => {
    await seedOrder({ status: 'refunded', escrow: 'refunded_simulated' });
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', fresh));
    await assertSucceeds(settle('budi', 'buyer', 'O1', 'refunded', fresh));
  });
  test('partner yang sama tidak dihitung dua kali', async () => {
    await seedOrder({}, { active_purchase_count: 1, successful_handover_count: 1, transaction_partner_count: 1, partner_ids: ['rani'] });
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', { activePurchaseCount: 1, successfulHandoverCount: 1, partnerIds: ['rani'] }, { overrides: { partner_ids: ['rani', 'rani'], transaction_partner_count: 2 } }));
    await assertSucceeds(settle('budi', 'buyer', 'O1', 'completed', { activePurchaseCount: 1, successfulHandoverCount: 1, partnerIds: ['rani'] }));
  });
  test('angka serah terima palsu ditolak', async () => {
    await seedOrder();
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', fresh, { overrides: { successful_handover_count: 5 } }));
  });
  test('partner palsu ditolak', async () => {
    await seedOrder();
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', fresh, { otherId: 'citra' }));
  });
  test('penanda tanpa perubahan profil, atau profil tanpa penanda, ditolak', async () => {
    await seedOrder();
    await assertFails(updateDoc(doc(db('budi'), 'orders', 'O1'), settledMark('buyer')));
    await assertFails(settle('budi', 'buyer', 'O1', 'completed', fresh, { mark: false }));
  });
  test('tidak bisa memberi tanda settle untuk pihak lain', async () => {
    await seedOrder();
    const store = db('budi');
    const batch = writeBatch(store);
    batch.update(doc(store, 'member_profiles', 'budi'), settlementChange({ role: 'buyer', status: 'completed', otherId: 'rani', orderId: 'O1', released: false, profile: fresh }, now()));
    batch.update(doc(store, 'orders', 'O1'), settledMark('seller'));
    await assertFails(batch.commit());
  });
  test('orang luar tidak bisa settle pesanan orang lain', async () => {
    await seedOrder();
    await seedAdmin((s) => setDoc(doc(s, 'member_profiles', 'citra'), profile('citra')));
    await assertFails(settle('citra', 'buyer', 'O1', 'completed', fresh));
  });
  test('serah terima ke-10 dengan 5 orang menjadikan Trusted (kuota 20)', async () => {
    await seedOrder({ seller_id: 'f' }, { ...ALMOST, active_purchase_count: 1 });
    await assertSucceeds(
      settle('budi', 'buyer', 'O1', 'completed', { activePurchaseCount: 1, successfulHandoverCount: 9, partnerIds: ALMOST.partner_ids }, { otherId: 'f' }),
    );
  });
});

describe('lepas pesanan macet', () => {
  async function seedStuck(paidDaysAgo) {
    await seedAdmin(async (s) => {
      await setDoc(doc(s, 'member_profiles', 'budi'), profile('budi', { active_purchase_count: 1 }));
      await setDoc(doc(s, 'orders', 'O1'), order('O1', { status: 'paid', escrow: 'held_simulated', paid_at: new Date(Date.now() - paidDaysAgo * DAY) }));
    });
  }
  const release = (uid = 'budi') => {
    const store = db(uid);
    const batch = writeBatch(store);
    batch.update(doc(store, 'member_profiles', uid), purchaseReleaseChange(1, 'O1', now()));
    batch.update(doc(store, 'orders', 'O1'), RELEASE_MARK);
    return batch.commit();
  };

  test('sebelum batas 3 hari ditolak', async () => {
    await seedStuck(2);
    await assertFails(release());
  });
  test('setelah batas 3 hari boleh, sekali saja', async () => {
    await seedStuck(4);
    await assertSucceeds(release());
    await assertFails(release());
  });
  test('penjual tidak bisa melepas', async () => {
    await seedStuck(4);
    await seedAdmin((s) => setDoc(doc(s, 'member_profiles', 'rani'), profile('rani', { active_purchase_count: 1 })));
    await assertFails(release('rani'));
  });
  test('setelah dilepas lalu selesai: serah terima dihitung, pembelian aktif tidak dikurangi lagi', async () => {
    await seedStuck(4);
    await assertSucceeds(release());
    await seedAdmin((s) => updateDoc(doc(s, 'orders', 'O1'), { status: 'completed' }));
    const after = { activePurchaseCount: 0, successfulHandoverCount: 0, partnerIds: [] };
    await assertSucceeds(settle('budi', 'buyer', 'O1', 'completed', after, { released: true }));
  });
});

describe('sinkron Trust Summary lapak', () => {
  test('lapak menyalin angka profil pemilik, bukan angka karangan', async () => {
    await seedSeller(VERIFIED);
    await assertSucceeds(updateDoc(doc(db('rani'), 'lapak', 'rani'), lapakStatsSync({ successfulHandoverCount: 3, partnerCount: 3 }, now())));
    await assertFails(updateDoc(doc(db('rani'), 'lapak', 'rani'), lapakStatsSync({ successfulHandoverCount: 30, partnerCount: 3 }, now())));
    await assertFails(updateDoc(doc(db('budi'), 'lapak', 'rani'), lapakStatsSync({ successfulHandoverCount: 3, partnerCount: 3 }, now())));
  });
});
