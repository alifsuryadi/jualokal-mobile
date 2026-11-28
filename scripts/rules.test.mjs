// Uji firestore.rules untuk member_profiles. Jalankan dengan `npm run test:rules`
// (menyalakan emulator Firestore sementara lewat `firebase emulators:exec`).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  documentId,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});

after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const ref = (uid, memberId = uid) => doc(db(uid), 'member_profiles', memberId);

function defaultProfile(memberId, overrides = {}) {
  return {
    member_id: memberId,
    public_first_name: null,
    public_last_initial: null,
    profile_picture_path: null,
    identity_verification_status: 'unverified',
    identity_verified_at: null,
    verification_provider_reference: null,
    successful_handover_count: 0,
    transaction_partner_count: 0,
    buyer_tier: 'verified_buyer',
    is_restricted: false,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
    ...overrides,
  };
}

function verification(memberId, overrides = {}) {
  return {
    public_first_name: 'Rani',
    public_last_initial: 'W',
    identity_verification_status: 'simulated_verified',
    identity_verified_at: serverTimestamp(),
    verification_provider_reference: `simulation/${memberId}`,
    updated_at: serverTimestamp(),
    ...overrides,
  };
}

/** Menyiapkan profil tanpa melewati rules. */
async function seed(memberId, data) {
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), 'member_profiles', memberId), data),
  );
}

describe('membuat profil', () => {
  test('boleh membuat profil default miliknya', () => assertSucceeds(setDoc(ref('rani'), defaultProfile('rani'))));

  test('tidak boleh tanpa login', () => assertFails(setDoc(ref(null, 'rani'), defaultProfile('rani'))));
  test('tidak boleh untuk uid lain', () => assertFails(setDoc(ref('rani', 'budi'), defaultProfile('budi'))));
  test('member_id harus uid sendiri', () => assertFails(setDoc(ref('rani'), defaultProfile('budi'))));

  for (const [field, value] of [
    ['buyer_tier', 'trusted_buyer'],
    ['successful_handover_count', 5],
    ['transaction_partner_count', 3],
    ['is_restricted', true],
    ['identity_verification_status', 'simulated_verified'],
    ['public_first_name', 'Rani'],
    ['verification_provider_reference', 'simulation/rani'],
    ['profile_picture_path', 'foto.jpg'],
    ['created_at', new Date('2020-01-01')],
  ]) {
    test(`tidak boleh memalsukan ${field}`, () =>
      assertFails(setDoc(ref('rani'), defaultProfile('rani', { [field]: value }))));
  }

  test('tidak boleh menambah field lain', () =>
    assertFails(setDoc(ref('rani'), defaultProfile('rani', { is_admin: true }))));

  test('tidak boleh ada field yang hilang', () => {
    const data = defaultProfile('rani');
    delete data.buyer_tier;
    return assertFails(setDoc(ref('rani'), data));
  });

  test('tidak boleh menimpa profil yang sudah ada', async () => {
    await seed('rani', defaultProfile('rani', { successful_handover_count: 4 }));
    await assertFails(setDoc(ref('rani'), defaultProfile('rani')));
  });
});

describe('verifikasi simulasi', () => {
  beforeEach(() => seed('rani', defaultProfile('rani', { created_at: new Date(), updated_at: new Date() })));

  test('boleh dari unverified', () => assertSucceeds(updateDoc(ref('rani'), verification('rani'))));
  test('boleh tanpa nama belakang', () =>
    assertSucceeds(updateDoc(ref('rani'), verification('rani', { public_last_initial: null }))));
  test('boleh inisial non-ASCII', () =>
    assertSucceeds(updateDoc(ref('rani'), verification('rani', { public_last_initial: 'Ö' }))));

  test('tidak boleh untuk uid lain', () => assertFails(updateDoc(ref('budi', 'rani'), verification('rani'))));
  test('tidak boleh verifikasi ulang', async () => {
    await assertSucceeds(updateDoc(ref('rani'), verification('rani')));
    await assertFails(updateDoc(ref('rani'), verification('rani', { public_first_name: 'Budi' })));
  });
  test('tidak boleh kembali ke unverified', async () => {
    await assertSucceeds(updateDoc(ref('rani'), verification('rani')));
    await assertFails(
      updateDoc(ref('rani'), { identity_verification_status: 'unverified', updated_at: serverTimestamp() }),
    );
  });
  test('nama depan kosong ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { public_first_name: '' }))));
  test('nama depan 51 huruf ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { public_first_name: 'a'.repeat(51) }))));
  test('nama depan belum di-trim ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { public_first_name: ' Rani ' }))));
  test('inisial lebih dari satu huruf ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { public_last_initial: 'Wi' }))));
  test('inisial huruf kecil ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { public_last_initial: 'w' }))));
  test('provider reference palsu ditolak', () =>
    assertFails(
      updateDoc(ref('rani'), verification('rani', { verification_provider_reference: 'simulation/budi' })),
    ));
  test('status selain simulated_verified ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { identity_verification_status: 'verified' }))));
  test('waktu verifikasi palsu ditolak', () =>
    assertFails(updateDoc(ref('rani'), verification('rani', { identity_verified_at: new Date('2020-01-01') }))));

  for (const [field, value] of [
    ['buyer_tier', 'trusted_buyer'],
    ['successful_handover_count', 9],
    ['is_restricted', true],
    ['created_at', new Date('2020-01-01')],
    ['member_id', 'budi'],
  ]) {
    test(`tidak boleh ikut mengubah ${field}`, () =>
      assertFails(updateDoc(ref('rani'), { ...verification('rani'), [field]: value })));
  }
});

describe('membaca dan menghapus', () => {
  beforeEach(() => seed('rani', defaultProfile('rani', { created_at: new Date(), updated_at: new Date() })));

  test('boleh membaca profil sendiri', () => assertSucceeds(getDoc(ref('rani'))));
  test('tidak boleh membaca profil orang lain', () => assertFails(getDoc(ref('budi', 'rani'))));
  test('tidak boleh membaca tanpa login', () => assertFails(getDoc(ref(null, 'rani'))));
  test('tidak boleh menghapus profil sendiri', () => assertFails(deleteDoc(ref('rani'))));
  test('koleksi lain tertutup', () => assertFails(getDoc(doc(db('rani'), 'listings', 'x'))));
});

describe('lapak dan listings', () => {
  const lapak = { seller_id: 'budi', public_name: 'Budi S.', area_lat: -6.205, area_lng: 106.845 };
  const listingDoc = (status) => ({ seller_id: 'budi', status, category: 'buku', area_lat: -6.205, area_lng: 106.845 });

  beforeEach(async () => {
    const stamp = { created_at: new Date(), updated_at: new Date() };
    await seed('rani', defaultProfile('rani', { ...stamp, ...verifiedFields('rani') }));
    await seed('citra', defaultProfile('citra', stamp)); // belum terverifikasi
    await env.withSecurityRulesDisabled(async (ctx) => {
      const store = ctx.firestore();
      await setDoc(doc(store, 'lapak', 'budi'), lapak);
      await setDoc(doc(store, 'listings', 'aktif'), listingDoc('active'));
      await setDoc(doc(store, 'listings', 'terjual'), listingDoc('sold'));
    });
  });

  const activeQuery = (uid) =>
    query(collection(db(uid), 'listings'), where('status', '==', 'active'), where('area_lat', '>=', -6.3), where('area_lat', '<=', -6.1));

  test('member terverifikasi boleh membaca lapak', () => assertSucceeds(getDoc(doc(db('rani'), 'lapak', 'budi'))));
  test('member terverifikasi boleh query lapak per id (seperti app)', () =>
    assertSucceeds(getDocs(query(collection(db('rani'), 'lapak'), where(documentId(), 'in', ['budi', 'x'])))));
  test('member terverifikasi boleh query listing aktif', () => assertSucceeds(getDocs(activeQuery('rani'))));
  test('member terverifikasi boleh membaca listing aktif', () =>
    assertSucceeds(getDoc(doc(db('rani'), 'listings', 'aktif'))));

  test('query tanpa filter status ditolak', () =>
    assertFails(getDocs(query(collection(db('rani'), 'listings'), where('area_lat', '>=', -6.3)))));
  test('listing terjual milik orang lain tidak bisa dibaca', () =>
    assertFails(getDoc(doc(db('rani'), 'listings', 'terjual'))));
  test('member belum terverifikasi tidak boleh membaca lapak', () =>
    assertFails(getDoc(doc(db('citra'), 'lapak', 'budi'))));
  test('member belum terverifikasi tidak boleh query listing', () => assertFails(getDocs(activeQuery('citra'))));
  test('akun tanpa profil tidak boleh query listing', () => assertFails(getDocs(activeQuery('dodi'))));
  test('tanpa login tidak boleh membaca lapak', () => assertFails(getDoc(doc(db(null), 'lapak', 'budi'))));
  test('tanpa login tidak boleh query listing', () =>
    assertFails(getDocs(query(collection(db(null), 'listings'), where('status', '==', 'active')))));

  test('tidak boleh membuat lapak', () => assertFails(setDoc(doc(db('rani'), 'lapak', 'rani'), { ...lapak, seller_id: 'rani' })));
  test('tidak boleh mengubah lapak orang lain', () =>
    assertFails(updateDoc(doc(db('rani'), 'lapak', 'budi'), { public_name: 'X' })));
  test('tidak boleh membuat listing', () =>
    assertFails(setDoc(doc(db('rani'), 'listings', 'baru'), { ...listingDoc('active'), seller_id: 'rani' })));
  test('tidak boleh mengubah listing', () =>
    assertFails(updateDoc(doc(db('rani'), 'listings', 'aktif'), { status: 'sold' })));
  test('tidak boleh menghapus listing', () => assertFails(deleteDoc(doc(db('rani'), 'listings', 'aktif'))));
});

function verifiedFields(memberId) {
  return {
    public_first_name: 'Rani',
    public_last_initial: 'W',
    identity_verification_status: 'simulated_verified',
    identity_verified_at: new Date(),
    verification_provider_reference: `simulation/${memberId}`,
  };
}
