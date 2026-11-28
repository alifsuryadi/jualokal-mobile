// Uji firestore.rules untuk alur jual: titik awal privat, lapak publik, kuota slot, listing,
// dan foto. Payload dibentuk dengan fungsi yang sama dengan app (src/domain/selling.ts).
// Jalankan dengan `npm run test:rules`.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { snapToAreaCell } from '../src/domain/discovery.ts';
import { anchorDoc, lapakDoc, listingDoc, photoDoc, photoDocId, slotChange } from '../src/domain/selling.ts';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules-jual',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const now = () => serverTimestamp();
const ANCHOR = { lat: -6.20123, lng: 106.84567 };
const AREA = snapToAreaCell(ANCHOR);
const PHOTO = 'x'.repeat(5000);

function profile(uid, overrides = {}) {
  return {
    member_id: uid,
    public_first_name: 'Rani',
    public_last_initial: 'W',
    profile_picture_path: null,
    identity_verification_status: 'simulated_verified',
    identity_verified_at: new Date(),
    verification_provider_reference: `simulation/${uid}`,
    successful_handover_count: 2,
    transaction_partner_count: 1,
    buyer_tier: 'verified_buyer',
    is_restricted: false,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

async function seedAdmin(fn) {
  await env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
}

function newLapak(uid, overrides = {}) {
  return {
    ...lapakDoc(
      { sellerId: uid, publicName: 'Rani W.', successfulHandoverCount: 2, transactionPartnerCount: 1, area: AREA },
      now(),
    ),
    ...overrides,
  };
}

/** Aktivasi seperti app: titik awal + lapak dalam satu batch. */
function activate(uid, lapakOverrides = {}) {
  const store = db(uid);
  const batch = writeBatch(store);
  batch.set(doc(store, 'seller_anchors', uid), anchorDoc(ANCHOR, now()));
  batch.set(doc(store, 'lapak', uid), newLapak(uid, lapakOverrides));
  return batch.commit();
}

/** Lapak aktif yang sudah ada, dengan `count` slot terpakai. */
async function seedSeller(uid, count = 0) {
  await seedAdmin(async (store) => {
    await setDoc(doc(store, 'member_profiles', uid), profile(uid));
    await setDoc(doc(store, 'seller_anchors', uid), { lat: ANCHOR.lat, lng: ANCHOR.lng, created_at: new Date() });
    await setDoc(doc(store, 'lapak', uid), {
      ...lapakDoc(
        { sellerId: uid, publicName: 'Rani W.', successfulHandoverCount: 2, transactionPartnerCount: 1, area: AREA },
        new Date(),
      ),
      active_listing_count: count,
    });
  });
}

const draft = {
  title: 'Kamera saku film',
  category: 'elektronik_kecil',
  condition: 'baik',
  priceIdr: 450000,
  defects: 'Goresan halus.',
  included: null,
  size: null,
};

/** Pasang listing seperti app: foto + listing + counter dalam satu batch. */
function publish(uid, listingId, { photos = 3, currentCount = 0, listing = {}, skipPhoto = null, skipSlot = false, slot = null } = {}) {
  const store = db(uid);
  const batch = writeBatch(store);
  for (let i = 0; i < photos; i++) {
    if (i === skipPhoto) continue;
    batch.set(doc(store, 'listing_photos', photoDocId(listingId, i)), photoDoc({ listingId, sellerId: uid, index: i, data: PHOTO }, now()));
  }
  batch.set(doc(store, 'listings', listingId), {
    ...listingDoc({ listingId, sellerId: uid, listing: draft, photoCount: photos, thumb: 'thumb', area: AREA }, now()),
    ...listing,
  });
  if (!skipSlot) batch.update(doc(store, 'lapak', uid), slot ?? slotChange(currentCount, listingId, 1, now()));
  return batch.commit();
}

function withdraw(uid, listingId, currentCount, { skipSlot = false } = {}) {
  const store = db(uid);
  const batch = writeBatch(store);
  batch.update(doc(store, 'listings', listingId), { status: 'withdrawn' });
  if (!skipSlot) batch.update(doc(store, 'lapak', uid), slotChange(currentCount, listingId, -1, now()));
  return batch.commit();
}

describe('aktivasi seller', () => {
  beforeEach(() => seedAdmin((store) => setDoc(doc(store, 'member_profiles', 'rani'), profile('rani'))));

  test('member terverifikasi boleh aktivasi', () => assertSucceeds(activate('rani')));

  test('titik awal hanya bisa dibaca pemiliknya', async () => {
    await activate('rani');
    await seedAdmin((store) => setDoc(doc(store, 'member_profiles', 'budi'), profile('budi')));
    await assertSucceeds(getDoc(doc(db('rani'), 'seller_anchors', 'rani')));
    await assertFails(getDoc(doc(db('budi'), 'seller_anchors', 'rani')));
    await assertFails(getDocs(collection(db('rani'), 'seller_anchors')));
  });

  test('titik awal tidak bisa diubah setelah dibuat', async () => {
    await activate('rani');
    await assertFails(updateDoc(doc(db('rani'), 'seller_anchors', 'rani'), { lat: -6.3 }));
  });

  test('lapak tanpa titik awal ditolak', () => assertFails(setDoc(doc(db('rani'), 'lapak', 'rani'), newLapak('rani'))));

  test('titik publik yang bukan tengah sel ditolak', () =>
    assertFails(activate('rani', { area_lat: ANCHOR.lat, area_lng: ANCHOR.lng })));

  test('indeks sel yang tidak cocok ditolak', () => assertFails(activate('rani', { area_row: AREA.row + 1 })));

  test('nama publik palsu ditolak', () => assertFails(activate('rani', { public_name: 'Toko Resmi' })));

  test('counter serah terima palsu ditolak', () => assertFails(activate('rani', { successful_handover_count: 99 })));

  test('slot awal palsu ditolak', () => assertFails(activate('rani', { active_listing_count: -3 })));

  test('member belum terverifikasi tidak bisa aktivasi', async () => {
    await seedAdmin((store) =>
      setDoc(doc(store, 'member_profiles', 'rani'), profile('rani', { identity_verification_status: 'unverified' })),
    );
    await assertFails(activate('rani'));
  });

  test('member yang dibatasi tidak bisa aktivasi', async () => {
    await seedAdmin((store) => setDoc(doc(store, 'member_profiles', 'rani'), profile('rani', { is_restricted: true })));
    await assertFails(activate('rani'));
  });

  test('tidak bisa aktivasi untuk uid lain', async () => {
    const store = db('budi');
    const batch = writeBatch(store);
    batch.set(doc(store, 'seller_anchors', 'rani'), anchorDoc(ANCHOR, now()));
    batch.set(doc(store, 'lapak', 'rani'), newLapak('rani'));
    await assertFails(batch.commit());
  });
});

describe('pasang listing dan kuota', () => {
  beforeEach(() => seedSeller('rani'));

  test('boleh pasang listing dengan 3 foto', () => assertSucceeds(publish('rani', 'L1')));
  test('boleh pasang listing dengan 5 foto', () => assertSucceeds(publish('rani', 'L1', { photos: 5 })));

  test('kurang dari 3 foto ditolak', () => assertFails(publish('rani', 'L1', { photos: 2 })));
  test('foto yang dijanjikan tapi tidak ada ditolak', () => assertFails(publish('rani', 'L1', { photos: 4, skipPhoto: 3 })));
  test('tanpa menaikkan counter ditolak', () => assertFails(publish('rani', 'L1', { skipSlot: true })));
  test('counter naik untuk listing lain ditolak', () =>
    assertFails(publish('rani', 'L1', { slot: slotChange(0, 'L2', 1, serverTimestamp()) })));
  test('counter naik dua ditolak', () =>
    assertFails(publish('rani', 'L1', { slot: { active_listing_count: 2, last_listing_id: 'L1', updated_at: serverTimestamp() } })));

  test('listing keenam ditolak', async () => {
    await seedSeller('rani', 5);
    await assertFails(publish('rani', 'L6', { currentCount: 5 }));
  });

  test('slot kelima masih boleh', async () => {
    await seedSeller('rani', 4);
    await assertSucceeds(publish('rani', 'L5', { currentCount: 4 }));
  });

  test('area berbeda dari lapak ditolak', () =>
    assertFails(publish('rani', 'L1', { listing: { area_lat: ANCHOR.lat, area_lng: ANCHOR.lng } })));
  test('status selain active ditolak', () => assertFails(publish('rani', 'L1', { listing: { status: 'sold' } })));
  test('harga di bawah Rp1.000 ditolak', () => assertFails(publish('rani', 'L1', { listing: { price_idr: 500 } })));
  test('harga pecahan ditolak', () => assertFails(publish('rani', 'L1', { listing: { price_idr: 1500.5 } })));
  test('kategori asing ditolak', () => assertFails(publish('rani', 'L1', { listing: { category: 'senjata' } })));
  test('judul terlalu pendek ditolak', () => assertFails(publish('rani', 'L1', { listing: { title: 'ab' } })));
  test('field tambahan ditolak', () => assertFails(publish('rani', 'L1', { listing: { featured: true } })));
  test('thumbnail terlalu besar ditolak', () =>
    assertFails(publish('rani', 'L1', { listing: { thumb: 'x'.repeat(40001) } })));

  test('tanpa lapak tidak bisa pasang listing', async () => {
    await seedAdmin((store) => setDoc(doc(store, 'member_profiles', 'budi'), profile('budi')));
    await assertFails(publish('budi', 'L1'));
  });

  test('tidak bisa pasang atas nama seller lain', async () => {
    const store = db('budi');
    await assertFails(
      setDoc(
        doc(store, 'listings', 'L1'),
        listingDoc({ listingId: 'L1', sellerId: 'rani', listing: draft, photoCount: 3, thumb: 't', area: AREA }, now()),
      ),
    );
  });

  test('counter tidak bisa diturunkan sendirian', async () => {
    await publish('rani', 'L1');
    await assertFails(updateDoc(doc(db('rani'), 'lapak', 'rani'), slotChange(1, 'L1', -1, now())));
  });

  test('counter tidak bisa dinaikkan sendirian', () =>
    assertFails(updateDoc(doc(db('rani'), 'lapak', 'rani'), slotChange(0, 'X', 1, now()))));
});

describe('tarik listing', () => {
  beforeEach(async () => {
    await seedSeller('rani');
    await publish('rani', 'L1');
  });

  test('boleh menarik listing sendiri bersama counter', () => assertSucceeds(withdraw('rani', 'L1', 1)));
  test('menarik tanpa menurunkan counter ditolak', () => assertFails(withdraw('rani', 'L1', 1, { skipSlot: true })));
  test('tidak boleh mengubah field lain saat menarik', () =>
    assertFails(updateDoc(doc(db('rani'), 'listings', 'L1'), { status: 'withdrawn', price_idr: 1000 })));
  test('tidak boleh menarik dua kali', async () => {
    await withdraw('rani', 'L1', 1);
    await assertFails(withdraw('rani', 'L1', 0));
  });
  test('slot kembali bisa dipakai setelah ditarik', async () => {
    await withdraw('rani', 'L1', 1);
    await assertSucceeds(publish('rani', 'L2', { currentCount: 0 }));
  });
  test('seller lain tidak bisa menarik', async () => {
    await seedAdmin((store) => setDoc(doc(store, 'member_profiles', 'budi'), profile('budi')));
    await assertFails(updateDoc(doc(db('budi'), 'listings', 'L1'), { status: 'withdrawn' }));
  });
});

describe('membaca listing dan foto', () => {
  beforeEach(async () => {
    await seedSeller('rani');
    await publish('rani', 'L1');
    await withdraw('rani', 'L1', 1);
    await publish('rani', 'L2', { currentCount: 0 });
    await seedAdmin(async (store) => {
      await setDoc(doc(store, 'member_profiles', 'budi'), profile('budi'));
      await setDoc(doc(store, 'member_profiles', 'citra'), profile('citra', { identity_verification_status: 'unverified' }));
    });
  });

  test('seller boleh query semua listing miliknya', async () => {
    const snap = await assertSucceeds(getDocs(query(collection(db('rani'), 'listings'), where('seller_id', '==', 'rani'))));
    if (snap.size !== 2) throw new Error(`harusnya 2, dapat ${snap.size}`);
  });
  test('orang lain tidak boleh query listing milik seller tanpa filter status', () =>
    assertFails(getDocs(query(collection(db('budi'), 'listings'), where('seller_id', '==', 'rani')))));
  test('listing yang ditarik tidak bisa dibaca orang lain', () =>
    assertFails(getDoc(doc(db('budi'), 'listings', 'L1'))));
  test('foto bisa dibaca member terverifikasi', () => assertSucceeds(getDoc(doc(db('budi'), 'listing_photos', 'L2_0'))));
  test('foto tidak bisa dibaca member belum terverifikasi', () =>
    assertFails(getDoc(doc(db('citra'), 'listing_photos', 'L2_0'))));
  test('foto tidak bisa diubah', () =>
    assertFails(updateDoc(doc(db('rani'), 'listing_photos', 'L2_0'), { data: 'y'.repeat(2000) })));
  test('foto atas nama orang lain ditolak', () =>
    assertFails(
      setDoc(doc(db('budi'), 'listing_photos', 'X_0'), photoDoc({ listingId: 'X', sellerId: 'rani', index: 0, data: PHOTO }, now())),
    ));
  test('id foto yang tidak cocok ditolak', () =>
    assertFails(
      setDoc(doc(db('rani'), 'listing_photos', 'X_9'), photoDoc({ listingId: 'X', sellerId: 'rani', index: 0, data: PHOTO }, now())),
    ));
  test('foto terlalu besar ditolak', () =>
    assertFails(
      setDoc(
        doc(db('rani'), 'listing_photos', 'X_0'),
        photoDoc({ listingId: 'X', sellerId: 'rani', index: 0, data: 'x'.repeat(900001) }, now()),
      ),
    ));
});
