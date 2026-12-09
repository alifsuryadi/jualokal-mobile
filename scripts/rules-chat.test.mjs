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
import {
  acceptWindowChange,
  adjustmentRequestChange,
  adjustmentReviewChange,
  messageDoc,
  proposalChange,
  rescheduleRequestChange,
  rescheduleReviewChange,
  slotStart,
  wibDayStart,
} from '../src/domain/schedule.ts';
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
const DAY = 24 * HOUR;
const NOW = Date.now();
const TOMORROW = wibDayStart(NOW) + DAY;
// Jendela mulai hh.mm WIB pada hari `day` (bawaan: besok).
const at = (hh, mm = 0, day = TOMORROW) => Timestamp.fromMillis(slotStart(day, hh * 60 + mm));

async function seed({ schedule = {}, paidAt = new Date(NOW - HOUR) } = {}) {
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
      paid_at: paidAt,
      ...schedule,
    });
  });
}

const msgs = (uid) => collection(db(uid), 'orders', 'O1', 'messages');
const order = (uid) => doc(db(uid), 'orders', 'O1');
const POINT = { pointName: 'Indomaret Jl. Pemuda', lat: AREA.lat + 0.01, lng: AREA.lng, wellLit: false };
const propose = (uid, input = {}, overrides = {}) =>
  updateDoc(order(uid), {
    ...proposalChange({ ...POINT, windows: [at(10), at(14)], ...input }, now()),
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

describe('usul jadwal (2–6 jendela 30 menit)', () => {
  beforeEach(() => seed());

  test('penjual boleh mengusulkan dua jendela', () => assertSucceeds(propose('rani')));
  test('enam jendela boleh', () =>
    assertSucceeds(propose('rani', { windows: [at(8), at(9), at(10), at(11), at(12), at(13)] })));
  test('tujuh jendela ditolak', () =>
    assertFails(propose('rani', { windows: [at(8), at(9), at(10), at(11), at(12), at(13), at(14)] })));
  test('satu jendela ditolak', () => assertFails(propose('rani', { windows: [at(10)] })));
  test('urutan tidak naik ditolak', () => assertFails(propose('rani', { windows: [at(14), at(10)] })));
  test('jendela sama ditolak', () => assertFails(propose('rani', { windows: [at(10), at(10)] })));
  test('07.00 dan 21.30 WIB boleh (21.30 dengan titik terang)', () =>
    assertSucceeds(propose('rani', { windows: [at(7), at(21, 30)], wellLit: true })));
  test('06.30 WIB ditolak', () => assertFails(propose('rani', { windows: [at(6, 30), at(10)] })));
  test('22.00 WIB ditolak', () => assertFails(propose('rani', { windows: [at(10), at(22)], wellLit: true })));
  test('mulai :15 ditolak', () => assertFails(propose('rani', { windows: [at(10, 15), at(14)] })));
  test('18.00 WIB tanpa titik terang ditolak', () => assertFails(propose('rani', { windows: [at(10), at(18)] })));
  test('18.00 WIB dengan titik terang boleh', () =>
    assertSucceeds(propose('rani', { windows: [at(10), at(18)], wellLit: true })));
  test('17.30 WIB tanpa titik terang boleh', () => assertSucceeds(propose('rani', { windows: [at(10), at(17, 30)] })));
  test('titik terang harus boolean', () => assertFails(propose('rani', {}, { schedule_well_lit: 'ya' })));
  test('waktu lampau ditolak', () =>
    assertFails(propose('rani', { windows: [Timestamp.fromMillis(slotStart(wibDayStart(NOW) - DAY, 600)), at(10)] })));
  test('melewati batas 7 hari ditolak', () => assertFails(propose('rani', { windows: [at(10), at(12, 0, TOMORROW + 7 * DAY)] })));
  test('lewat 4 jam setelah bayar ditolak', async () => {
    await seed({ paidAt: new Date(NOW - 5 * HOUR) });
    await assertFails(propose('rani'));
  });
  test('titik 1,9 km dari lapak boleh', () => assertSucceeds(propose('rani', { lat: AREA.lat + 0.017 })));
  test('titik 2,1 km dari lapak ditolak', () => assertFails(propose('rani', { lat: AREA.lat + 0.019 })));
  test('titik diagonal 2,05 km ditolak (lingkaran, bukan kotak)', () =>
    assertFails(propose('rani', { lat: AREA.lat + 0.013, lng: AREA.lng + 0.013 })));
  test('usulan hanya sekali', async () => {
    await assertSucceeds(propose('rani'));
    await assertFails(propose('rani', { windows: [at(11), at(15)] }));
  });
  test('pesanan lama berstatus minta ubah boleh diusulkan', async () => {
    await seed({ schedule: { schedule_status: 'change_requested', schedule_start_at: at(9), schedule_updated_at: new Date() } });
    await assertSucceeds(propose('rani'));
  });
  test('nama titik kosong ditolak', () => assertFails(propose('rani', { pointName: 'ab' })));
  test('tidak boleh ikut mengubah harga', () => assertFails(propose('rani', {}, { price_idr: 1 })));
  test('pembeli tidak boleh mengusulkan', () => assertFails(propose('budi')));
  test('orang lain tidak boleh mengusulkan', () => assertFails(propose('citra')));
});

const PROPOSED = {
  schedule_status: 'proposed',
  schedule_point_name: 'Indomaret Jl. Pemuda',
  schedule_lat: AREA.lat,
  schedule_lng: AREA.lng,
  schedule_well_lit: false,
  schedule_windows: [at(10), at(14)],
  schedule_updated_at: new Date(NOW - HOUR / 2),
};

describe('pilih waktu', () => {
  beforeEach(() => seed({ schedule: PROPOSED }));

  test('pembeli boleh memilih salah satu jendela', () => assertSucceeds(updateDoc(order('budi'), acceptWindowChange(at(14), now()))));
  test('waktu di luar usulan ditolak', () => assertFails(updateDoc(order('budi'), acceptWindowChange(at(11), now()))));
  test('jendela usulan yang sudah mulai ditolak', async () => {
    const past = Timestamp.fromMillis(slotStart(wibDayStart(NOW) - DAY, 600));
    await seed({ schedule: { ...PROPOSED, schedule_windows: [past, at(14)] } });
    await assertFails(updateDoc(order('budi'), acceptWindowChange(past, now())));
    await assertSucceeds(updateDoc(order('budi'), acceptWindowChange(at(14), now())));
  });
  test('penjual tidak boleh memilih', () => assertFails(updateDoc(order('rani'), acceptWindowChange(at(10), now()))));
  test('lewat 24 jam setelah bayar ditolak', async () => {
    await seed({ schedule: PROPOSED, paidAt: new Date(NOW - 25 * HOUR) });
    await assertFails(updateDoc(order('budi'), acceptWindowChange(at(10), now())));
  });
  test('tidak bisa memilih kalau belum ada usulan', async () => {
    await seed();
    await assertFails(updateDoc(order('budi'), acceptWindowChange(at(10), now())));
  });
  test('usulan lama (satu waktu) bisa diterima apa adanya', async () => {
    const legacy = { schedule_status: 'proposed', schedule_point_name: 'Indomaret', schedule_lat: AREA.lat, schedule_lng: AREA.lng, schedule_start_at: at(9), schedule_updated_at: new Date() };
    await seed({ schedule: legacy });
    await assertFails(updateDoc(order('budi'), acceptWindowChange(at(10), now())));
    await assertSucceeds(updateDoc(order('budi'), acceptWindowChange(at(9), now())));
  });
  test('pesanan tetap terbaca kedua pihak', async () => {
    await assertSucceeds(getDoc(order('budi')));
    await assertSucceeds(getDoc(order('rani')));
  });
});

describe('minta waktu lain (penyesuaian)', () => {
  beforeEach(() => seed({ schedule: PROPOSED }));
  const ask = (uid, t) => updateDoc(order(uid), adjustmentRequestChange(t, now()));

  test('pembeli boleh meminta satu waktu lain', () => assertSucceeds(ask('budi', at(16))));
  test('waktu yang sudah diusulkan ditolak', () => assertFails(ask('budi', at(10))));
  test('malam di titik yang tidak terang ditolak', () => assertFails(ask('budi', at(19))));
  test('malam di titik terang boleh', async () => {
    await seed({ schedule: { ...PROPOSED, schedule_well_lit: true } });
    await assertSucceeds(ask('budi', at(19)));
  });
  test('penjual tidak boleh meminta', () => assertFails(ask('rani', at(16))));
  test('hanya sekali', async () => {
    await assertSucceeds(ask('budi', at(16)));
    await assertSucceeds(updateDoc(order('rani'), adjustmentReviewChange(false, null, now())));
    await assertFails(ask('budi', at(17)));
    // Setelah ditolak, pembeli tetap bisa memilih jendela usulan.
    await assertSucceeds(updateDoc(order('budi'), acceptWindowChange(at(10), now())));
  });
  test('penjual menyetujui: waktu permintaan jadi jadwal', async () => {
    await assertSucceeds(ask('budi', at(16)));
    await assertFails(updateDoc(order('rani'), adjustmentReviewChange(true, at(17), now())));
    await assertFails(updateDoc(order('budi'), adjustmentReviewChange(true, at(16), now())));
    await assertSucceeds(updateDoc(order('rani'), adjustmentReviewChange(true, at(16), now())));
    const snap = await getDoc(order('rani'));
    if (snap.data().schedule_status !== 'accepted') throw new Error('status belum accepted');
  });
});

describe('jadwal ulang', () => {
  const D2 = TOMORROW + DAY;
  const accepted = (start, extra = {}) =>
    seed({ schedule: { ...PROPOSED, schedule_windows: [start, at(14, 0, D2)], schedule_status: 'accepted', schedule_start_at: start, ...extra } });
  const ask = (uid, t) => updateDoc(order(uid), rescheduleRequestChange(t, now()));
  beforeEach(() => accepted(at(10, 0, D2)));

  test('pembeli boleh meminta sekali, > 12 jam sebelumnya', () => assertSucceeds(ask('budi', at(15, 0, D2))));
  test('waktu yang sama ditolak', () => assertFails(ask('budi', at(10, 0, D2))));
  test('penjual tidak boleh meminta', () => assertFails(ask('rani', at(15, 0, D2))));
  test('12 jam atau kurang sebelum jendela ditolak', async () => {
    await accepted(Timestamp.fromMillis(NOW + 6 * HOUR));
    await assertFails(ask('budi', at(15, 0, D2)));
  });
  test('penjual menyetujui: waktu baru jadi jadwal', async () => {
    await assertSucceeds(ask('budi', at(15, 0, D2)));
    await assertFails(updateDoc(order('budi'), rescheduleReviewChange(true, at(15, 0, D2), now())));
    await assertFails(updateDoc(order('rani'), rescheduleReviewChange(true, at(16, 0, D2), now())));
    await assertSucceeds(updateDoc(order('rani'), rescheduleReviewChange(true, at(15, 0, D2), now())));
    const snap = await getDoc(order('rani'));
    if (snap.data().schedule_start_at.toMillis() !== at(15, 0, D2).toMillis()) throw new Error('jadwal tidak berubah');
  });
  test('ditolak: tidak bisa meminta lagi', async () => {
    await assertSucceeds(ask('budi', at(15, 0, D2)));
    await assertSucceeds(updateDoc(order('rani'), rescheduleReviewChange(false, null, now())));
    await assertFails(ask('budi', at(16, 0, D2)));
  });
  test('setelah jendela lama mulai, penjual tidak bisa menyetujui, tapi masih bisa menolak', async () => {
    await accepted(Timestamp.fromMillis(NOW - 5 * 60_000), {
      reschedule_status: 'pending',
      reschedule_start_at: at(15, 0, D2),
      reschedule_updated_at: new Date(NOW - DAY),
    });
    await assertFails(updateDoc(order('rani'), rescheduleReviewChange(true, at(15, 0, D2), now())));
    await assertSucceeds(updateDoc(order('rani'), rescheduleReviewChange(false, null, now())));
  });
});
