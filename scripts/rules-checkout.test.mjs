// Uji firestore.rules untuk checkout: hold 5 menit, lepas hold, bayar simulasi (pesanan +
// listing terjual + slot seller berkurang), dan baca pesanan. Payload dari src/domain.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

import { snapToAreaCell } from '../src/domain/discovery.ts';
import { holdChange, holdRelease, orderDoc } from '../src/domain/checkout.ts';
import { purchaseCountChange } from '../src/domain/tier.ts';
import { lapakDoc, listingDoc, slotChange } from '../src/domain/selling.ts';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules-checkout',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
after(() => env.cleanup());

const db = (uid) => env.authenticatedContext(uid).firestore();
const now = () => serverTimestamp();
const AREA = snapToAreaCell({ lat: -6.2, lng: 106.85 });
const MIN = 60_000;

function profile(uid, first, initial, overrides = {}) {
  return {
    member_id: uid,
    public_first_name: first,
    public_last_initial: initial,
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

const PRICE = 1025; // biaya layanan 20,5 → 21
const listing = {
  title: 'Kamera saku film',
  category: 'elektronik_kecil',
  condition: 'baik',
  priceIdr: PRICE,
  defects: 'Lecet kecil di tutup lensa',
  included: 'Tali dan tas kain',
  size: null,
};

/** Seller rani dengan 1 listing aktif L1 (slot 1), pembeli budi dan citra, citra2 belum verifikasi. */
async function seed({ hold = null, buyer = {} } = {}) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = ctx.firestore();
    await setDoc(doc(s, 'member_profiles', 'rani'), profile('rani', 'Rani', 'W'));
    await setDoc(doc(s, 'member_profiles', 'budi'), profile('budi', 'Budi', null, buyer));
    await setDoc(doc(s, 'member_profiles', 'citra'), profile('citra', 'Citra', 'A'));
    await setDoc(doc(s, 'member_profiles', 'dodi'), profile('dodi', 'Dodi', null, { identity_verification_status: 'unverified' }));
    await setDoc(doc(s, 'lapak', 'rani'), {
      ...lapakDoc({ sellerId: 'rani', publicName: 'Rani W.', successfulHandoverCount: 0, transactionPartnerCount: 0, area: AREA }, new Date()),
      active_listing_count: 1,
    });
    await setDoc(doc(s, 'listings', 'L1'), {
      ...listingDoc({ listingId: 'L1', sellerId: 'rani', listing, photoCount: 3, thumb: 'thumb', area: AREA }, new Date()),
      ...(hold ? { hold_buyer_id: hold.buyerId, hold_started_at: new Date(Date.now() - hold.agoMs) } : {}),
    });
  });
}

const snapshot = (buyerId, buyerName, overrides = {}) => ({
  listingId: 'L1',
  buyerId,
  sellerId: 'rani',
  title: listing.title,
  priceIdr: PRICE,
  category: listing.category,
  condition: listing.condition,
  defects: listing.defects,
  included: listing.included,
  size: listing.size,
  photoCount: 3,
  thumb: 'thumb',
  photoKeys: [],
  sellerPublicName: 'Rani W.',
  buyerPublicName: buyerName,
  ...overrides,
});

/** Bayar seperti app: pesanan + listing terjual + slot seller turun, satu tulisan. */
function pay(
  uid,
  buyerName,
  { order = {}, skipOrder = false, skipSold = false, skipSlot = false, skipCount = false, activeBefore = 0, snap = {} } = {},
) {
  const s = db(uid);
  const batch = writeBatch(s);
  if (!skipCount) batch.update(doc(s, 'member_profiles', uid), purchaseCountChange(activeBefore, 'L1', now()));
  if (!skipOrder) batch.set(doc(s, 'orders', 'L1'), { ...orderDoc(snapshot(uid, buyerName, snap), now()), ...order });
  if (!skipSold) batch.update(doc(s, 'listings', 'L1'), { status: 'sold' });
  if (!skipSlot) batch.update(doc(s, 'lapak', 'rani'), slotChange(1, 'L1', -1, now()));
  return batch.commit();
}

describe('hold', () => {
  beforeEach(() => seed());

  test('pembeli terverifikasi boleh menahan', () => assertSucceeds(updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('budi', now()))));
  test('seller tidak boleh menahan barangnya sendiri', () =>
    assertFails(updateDoc(doc(db('rani'), 'listings', 'L1'), holdChange('rani', now()))));
  test('member belum terverifikasi tidak boleh menahan', () =>
    assertFails(updateDoc(doc(db('dodi'), 'listings', 'L1'), holdChange('dodi', now()))));
  test('tidak boleh menahan atas nama orang lain', () =>
    assertFails(updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('citra', now()))));
  test('waktu mulai harus waktu server', () =>
    assertFails(updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('budi', new Date(Date.now() + 60 * MIN)))));
  test('tidak boleh ikut mengubah harga', () =>
    assertFails(updateDoc(doc(db('budi'), 'listings', 'L1'), { ...holdChange('budi', now()), price_idr: 1000 })));
  test('tidak boleh menahan barang terjual', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'listings', 'L1'), { status: 'sold' }));
    await assertFails(updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('budi', now())));
  });
});

describe('hold yang masih berlaku vs kedaluwarsa', () => {
  test('orang lain tidak boleh menahan saat hold masih berlaku', async () => {
    await seed({ hold: { buyerId: 'citra', agoMs: 2 * MIN } });
    await assertFails(updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('budi', now())));
  });
  test('boleh menahan setelah hold orang lain kedaluwarsa', async () => {
    await seed({ hold: { buyerId: 'citra', agoMs: 6 * MIN } });
    await assertSucceeds(updateDoc(doc(db('budi'), 'listings', 'L1'), holdChange('budi', now())));
  });
  test('pemegang hold boleh melepas', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: MIN } });
    await assertSucceeds(updateDoc(doc(db('budi'), 'listings', 'L1'), holdRelease()));
  });
  test('orang lain tidak boleh melepas hold', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: MIN } });
    await assertFails(updateDoc(doc(db('citra'), 'listings', 'L1'), holdRelease()));
  });
  test('seller tidak boleh menarik barang saat hold berlaku', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: MIN } });
    const s = db('rani');
    const batch = writeBatch(s);
    batch.update(doc(s, 'listings', 'L1'), { status: 'withdrawn' });
    batch.update(doc(s, 'lapak', 'rani'), slotChange(1, 'L1', -1, now()));
    await assertFails(batch.commit());
  });
  test('seller boleh menarik setelah hold kedaluwarsa', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: 6 * MIN } });
    const s = db('rani');
    const batch = writeBatch(s);
    batch.update(doc(s, 'listings', 'L1'), { status: 'withdrawn' });
    batch.update(doc(s, 'lapak', 'rani'), slotChange(1, 'L1', -1, now()));
    await assertSucceeds(batch.commit());
  });
});

describe('bayar simulasi', () => {
  beforeEach(() => seed({ hold: { buyerId: 'budi', agoMs: MIN } }));

  test('pemegang hold boleh membayar (biaya 2% dibulatkan)', () => assertSucceeds(pay('budi', 'Budi')));
  test('pesanan kedua untuk barang yang sama ditolak', async () => {
    await assertSucceeds(pay('budi', 'Budi'));
    await assertFails(setDoc(doc(db('budi'), 'orders', 'L1'), orderDoc(snapshot('budi', 'Budi'), now())));
  });
  test('bukan pemegang hold tidak boleh membayar', () => assertFails(pay('citra', 'Citra A.')));
  test('pesanan tanpa listing terjual ditolak', () => assertFails(pay('budi', 'Budi', { skipSold: true })));
  test('listing terjual tanpa pesanan ditolak', () => assertFails(pay('budi', 'Budi', { skipOrder: true })));
  test('bayar tanpa mengurangi slot seller ditolak', () => assertFails(pay('budi', 'Budi', { skipSlot: true })));
  test('bayar tanpa menaikkan pembelian aktif ditolak', () => assertFails(pay('budi', 'Budi', { skipCount: true })));
  test('pembelian aktif palsu (tidak +1) ditolak', () => assertFails(pay('budi', 'Budi', { activeBefore: -1 })));
  test('biaya layanan salah ditolak', () => assertFails(pay('budi', 'Budi', { order: { fee_idr: 20, total_idr: PRICE + 20 } })));
  test('total salah ditolak', () => assertFails(pay('budi', 'Budi', { order: { total_idr: PRICE } })));
  test('harga snapshot palsu ditolak', () =>
    assertFails(pay('budi', 'Budi', { snap: { priceIdr: 1000 } })));
  test('cacat snapshot yang dihapus ditolak', () => assertFails(pay('budi', 'Budi', { snap: { defects: null } })));
  test('jumlah foto snapshot palsu ditolak', () => assertFails(pay('budi', 'Budi', { snap: { photoCount: 5 } })));
  test('kelengkapan snapshot palsu ditolak', () =>
    assertFails(pay('budi', 'Budi', { snap: { included: 'Tali, tas, dan lensa tambahan' } })));
  test('nama pembeli palsu ditolak', () => assertFails(pay('budi', 'Budi Santoso')));
  test('nama penjual palsu ditolak', () => assertFails(pay('budi', 'Budi', { snap: { sellerPublicName: 'Toko Resmi' } })));
  test('status pesanan selain paid ditolak', () => assertFails(pay('budi', 'Budi', { order: { status: 'completed' } })));
});

describe('bayar setelah hold kedaluwarsa', () => {
  test('ditolak', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: 6 * MIN } });
    await assertFails(pay('budi', 'Budi'));
  });
  test('tanpa hold sama sekali ditolak', async () => {
    await seed();
    await assertFails(pay('budi', 'Budi'));
  });
});

describe('slot dan pesanan', () => {
  test('orang lain tidak boleh mengurangi slot seller tanpa penjualan', async () => {
    await seed();
    await assertFails(updateDoc(doc(db('budi'), 'lapak', 'rani'), slotChange(1, 'L1', -1, now())));
  });

  test('pembeli dan penjual boleh membaca pesanan, orang lain tidak', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: MIN } });
    await assertSucceeds(pay('budi', 'Budi'));
    await assertSucceeds(getDoc(doc(db('budi'), 'orders', 'L1')));
    await assertSucceeds(getDoc(doc(db('rani'), 'orders', 'L1')));
    await assertFails(getDoc(doc(db('citra'), 'orders', 'L1')));
  });

  test('pesanan tidak bisa diubah', async () => {
    await seed({ hold: { buyerId: 'budi', agoMs: MIN } });
    await assertSucceeds(pay('budi', 'Budi'));
    await assertFails(updateDoc(doc(db('budi'), 'orders', 'L1'), { status: 'completed' }));
  });
});

describe('batas pembelian saat bayar', () => {
  // Hold kedua bisa didapat selagi hitungan masih 0; yang menahan bayar kedua adalah batas tier.
  const live = { hold: { buyerId: 'budi', agoMs: MIN } };
  test('Basic dengan 1 pembelian berjalan tidak bisa membayar yang kedua', async () => {
    await seed({ ...live, buyer: { active_purchase_count: 1 } });
    await assertFails(pay('budi', 'Budi', { activeBefore: 1 }));
  });
  test('Verified dengan 1 pembelian berjalan boleh membayar yang kedua', async () => {
    await seed({
      ...live,
      buyer: { active_purchase_count: 1, successful_handover_count: 3, transaction_partner_count: 3, partner_ids: ['a', 'b', 'c'] },
    });
    await assertSucceeds(pay('budi', 'Budi', { activeBefore: 1 }));
  });
});
