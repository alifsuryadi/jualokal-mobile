// Uji firestore.rules untuk chat pesanan dan jadwal serah terima. Payload dari src/domain.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

import { snapToAreaCell } from '../src/domain/discovery.ts';
import { messageDoc, proposalChange, responseChange, slotStart, wibDayStart } from '../src/domain/schedule.ts';
import { lapakDoc } from '../src/domain/selling.ts';
import { MUST_PASS } from './chat-samples.mjs';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules-chat',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
after(() => env.cleanup());

const db = (uid) => env.authenticatedContext(uid).firestore();
const now = () => serverTimestamp();
const AREA = snapToAreaCell({ lat: -6.2, lng: 106.85 });
const HOUR = 3_600_000;
const NOW = Date.now();
const TOMORROW = wibDayStart(NOW) + 24 * HOUR;
const at = (hour, day = TOMORROW) => Timestamp.fromMillis(slotStart(day, hour));

async function seed({ schedule = {} } = {}) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = ctx.firestore();
    await setDoc(doc(s, 'lapak', 'rani'), lapakDoc({ sellerId: 'rani', publicName: 'Rani W.', successfulHandoverCount: 0, transactionPartnerCount: 0, area: AREA }, new Date()));
    await setDoc(doc(s, 'orders', 'O1'), {
      order_id: 'O1',
      listing_id: 'O1',
      buyer_id: 'budi',
      seller_id: 'rani',
      title: 'Kamera',
      price_idr: 100000,
      fee_idr: 2000,
      total_idr: 102000,
      category: 'elektronik_kecil',
      condition: 'baik',
      thumb: null,
      photo_keys: [],
      seller_public_name: 'Rani W.',
      buyer_public_name: 'Budi',
      status: 'paid',
      escrow: 'held_simulated',
      paid_at: new Date(NOW - HOUR),
      ...schedule,
    });
  });
}

const msgs = (uid) => collection(db(uid), 'orders', 'O1', 'messages');
const order = (uid) => doc(db(uid), 'orders', 'O1');
const propose = (uid, overrides = {}) =>
  updateDoc(order(uid), {
    ...proposalChange({ pointName: 'Indomaret Jl. Pemuda', lat: AREA.lat + 0.01, lng: AREA.lng, startAt: at(10) }, now()),
    ...overrides,
  });

describe('pesan', () => {
  beforeEach(() => seed());

  test('pembeli dan penjual boleh mengirim', async () => {
    await assertSucceeds(addDoc(msgs('budi'), messageDoc('budi', 'Saya sudah di lokasi.', now())));
    await assertSucceeds(addDoc(msgs('rani'), messageDoc('rani', 'Oke, saya ke sana.', now())));
  });
  test('rules tidak menolak pesan yang lolos filter app', async () => {
    for (const text of MUST_PASS) await assertSucceeds(addDoc(msgs('budi'), messageDoc('budi', text, now())));
  });
  test('orang lain tidak boleh mengirim', () => assertFails(addDoc(msgs('citra'), messageDoc('citra', 'Halo', now()))));
  test('tidak boleh mengirim atas nama orang lain', () => assertFails(addDoc(msgs('budi'), messageDoc('rani', 'Halo', now()))));
  test('waktu harus waktu server', () => assertFails(addDoc(msgs('budi'), messageDoc('budi', 'Halo', new Date()))));
  test('pesan kosong ditolak', () => assertFails(addDoc(msgs('budi'), messageDoc('budi', '', now()))));
  test('pesan terlalu panjang ditolak', () => assertFails(addDoc(msgs('budi'), messageDoc('budi', 'a'.repeat(501), now()))));
  test('pesan belum di-trim ditolak', () => assertFails(addDoc(msgs('budi'), messageDoc('budi', ' Halo ', now()))));
  test('deret angka panjang ditolak server', () =>
    assertFails(addDoc(msgs('budi'), messageDoc('budi', 'Telp 081234567890', now()))));
  test('link ditolak server', () => assertFails(addDoc(msgs('budi'), messageDoc('budi', 'Lihat HTTPS://contoh.com', now()))));
  test('field tambahan ditolak', () =>
    assertFails(addDoc(msgs('budi'), { ...messageDoc('budi', 'Halo', now()), system: true })));

  test('hanya pihak pesanan yang bisa membaca', async () => {
    await assertSucceeds(addDoc(msgs('budi'), messageDoc('budi', 'Halo', now())));
    await assertSucceeds(getDocs(msgs('budi')));
    await assertSucceeds(getDocs(msgs('rani')));
    await assertFails(getDocs(msgs('citra')));
  });
  test('pesan tidak bisa diubah atau dihapus', async () => {
    const ref = await addDoc(msgs('budi'), messageDoc('budi', 'Halo', now()));
    const mine = doc(db('budi'), 'orders', 'O1', 'messages', ref.id);
    await assertFails(updateDoc(mine, { text: 'Diubah' }));
    await assertFails(deleteDoc(mine));
  });
});

describe('usul jadwal', () => {
  beforeEach(() => seed());

  test('penjual boleh mengusulkan', () => assertSucceeds(propose('rani')));
  test('pembeli tidak boleh mengusulkan', () => assertFails(propose('budi')));
  test('07.00 WIB (00.00 UTC) boleh', () => assertSucceeds(propose('rani', { schedule_start_at: at(7) })));
  test('06.00 WIB ditolak', () => assertFails(propose('rani', { schedule_start_at: at(6) })));
  test('21.00 WIB boleh', () => assertSucceeds(propose('rani', { schedule_start_at: at(21) })));
  test('22.00 WIB ditolak', () => assertFails(propose('rani', { schedule_start_at: at(22) })));
  test('bukan jam bulat ditolak', () =>
    assertFails(propose('rani', { schedule_start_at: Timestamp.fromMillis(slotStart(TOMORROW, 10) + 30 * 60_000) })));
  test('waktu lampau ditolak', () =>
    assertFails(propose('rani', { schedule_start_at: Timestamp.fromMillis(NOW - 2 * HOUR) })));
  test('melewati batas 3 hari ditolak', () =>
    assertFails(propose('rani', { schedule_start_at: at(12, TOMORROW + 3 * 24 * HOUR) })));
  test('titik jauh dari lapak ditolak', () => assertFails(propose('rani', { schedule_lat: AREA.lat + 1 })));
  test('nama titik kosong ditolak', () => assertFails(propose('rani', { schedule_point_name: 'ab' })));
  test('tidak boleh ikut mengubah harga', () => assertFails(propose('rani', { price_idr: 1 })));
  test('orang lain tidak boleh mengusulkan', () => assertFails(propose('citra')));
});

describe('jawab jadwal', () => {
  const proposed = () =>
    seed({
      schedule: {
        schedule_status: 'proposed',
        schedule_point_name: 'Indomaret Jl. Pemuda',
        schedule_lat: AREA.lat,
        schedule_lng: AREA.lng,
        schedule_start_at: at(10),
        schedule_updated_at: new Date(),
      },
    });
  beforeEach(proposed);

  test('pembeli boleh menerima', () => assertSucceeds(updateDoc(order('budi'), responseChange('accepted', now()))));
  test('pembeli boleh minta ubah', () =>
    assertSucceeds(updateDoc(order('budi'), responseChange('change_requested', now()))));
  test('penjual tidak boleh menerima usulannya sendiri', () =>
    assertFails(updateDoc(order('rani'), responseChange('accepted', now()))));
  test('status lain ditolak', () => assertFails(updateDoc(order('budi'), responseChange('completed', now()))));
  test('tidak bisa menerima kalau belum ada usulan', async () => {
    await seed();
    await assertFails(updateDoc(order('budi'), responseChange('accepted', now())));
  });
  test('penjual boleh mengusulkan ulang setelah diterima', async () => {
    await assertSucceeds(updateDoc(order('budi'), responseChange('accepted', now())));
    await assertSucceeds(propose('rani', { schedule_start_at: at(14) }));
  });
  test('pesanan tetap terbaca kedua pihak', async () => {
    await assertSucceeds(getDoc(order('budi')));
    await assertSucceeds(getDoc(order('rani')));
  });
});
