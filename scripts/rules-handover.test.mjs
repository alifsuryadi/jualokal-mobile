// Uji firestore.rules untuk serah terima: kehadiran, konfirmasi, klaim tidak sesuai.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteField, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';

import { snapToAreaCell } from '../src/domain/discovery.ts';
import {
  buyerConfirmChange,
  mismatchClaimChange,
  mismatchResponseChange,
  presenceChange,
  presenceClear,
  sellerConfirmChange,
} from '../src/domain/handover.ts';
import { proposalChange, responseChange, wibDayStart } from '../src/domain/schedule.ts';
import { lapakDoc } from '../src/domain/selling.ts';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules-handover',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
after(() => env.cleanup());

const db = (uid) => env.authenticatedContext(uid).firestore();
const now = () => serverTimestamp();
const AREA = snapToAreaCell({ lat: -6.2, lng: 106.85 });
const MIN = 60_000;
const NOW = Date.now();
const ok = { distanceM: 40, accuracyM: 12 };

/** Pesanan O1 (budi beli dari rani) dengan jadwal disepakati mulai `startOffsetMin` dari sekarang. */
async function seed({ startOffsetMin = 0, extra = {} } = {}) {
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
      defects: null,
      included: null,
      size: null,
      thumb: null,
      photo_keys: [],
      seller_public_name: 'Rani W.',
      buyer_public_name: 'Budi',
      status: 'paid',
      escrow: 'held_simulated',
      paid_at: new Date(NOW - 60 * MIN),
      schedule_status: 'accepted',
      schedule_point_name: 'Indomaret Jl. Pemuda',
      schedule_lat: AREA.lat,
      schedule_lng: AREA.lng,
      schedule_start_at: new Date(NOW + startOffsetMin * MIN),
      schedule_updated_at: new Date(NOW - 30 * MIN),
      ...extra,
    });
  });
}

const order = (uid) => doc(db(uid), 'orders', 'O1');
/** Usulan jadwal besok 10.00 WIB, seperti app: kehadiran lama ikut dihapus. */
const TOMORROW_10 = Timestamp.fromMillis(wibDayStart(NOW) + 24 * 60 * MIN + 10 * 60 * MIN);
const propose = ({ uid = 'rani', keepPresence = false } = {}) =>
  updateDoc(order(uid), {
    ...proposalChange({ pointName: 'Stasiun Jatinegara', lat: AREA.lat, lng: AREA.lng, startAt: TOMORROW_10 }, now()),
    ...(keepPresence ? {} : presenceClear(deleteField())),
  });
const present = (uid, role, v = ok) => updateDoc(order(uid), presenceChange(role, v, now()));
const presentBoth = { presence_buyer_at: new Date(), presence_buyer_distance_m: 30, presence_buyer_accuracy_m: 10, presence_seller_at: new Date(), presence_seller_distance_m: 20, presence_seller_accuracy_m: 9 };

describe('cek kehadiran', () => {
  test('pembeli dan penjual boleh hadir saat jendela terbuka', async () => {
    await seed();
    await assertSucceeds(present('budi', 'buyer'));
    await assertSucceeds(present('rani', 'seller'));
  });
  test('boleh 15 menit lebih awal', async () => {
    await seed({ startOffsetMin: 14 });
    await assertSucceeds(present('budi', 'buyer'));
  });
  test('terlalu awal ditolak', async () => {
    await seed({ startOffsetMin: 20 });
    await assertFails(present('budi', 'buyer'));
  });
  test('setelah jendela + 15 menit ditolak', async () => {
    await seed({ startOffsetMin: -80 });
    await assertFails(present('budi', 'buyer'));
  });
  test('jadwal belum disepakati ditolak', async () => {
    await seed({ extra: { schedule_status: 'proposed' } });
    await assertFails(present('budi', 'buyer'));
  });
  test('tidak boleh mengisi kehadiran pihak lain', async () => {
    await seed();
    await assertFails(present('budi', 'seller'));
    await assertFails(present('citra', 'buyer'));
  });
  test('jarak atau akurasi di atas 100 m ditolak', async () => {
    await seed();
    await assertFails(present('budi', 'buyer', { distanceM: 101, accuracyM: 10 }));
    await assertFails(present('budi', 'buyer', { distanceM: 10, accuracyM: 150 }));
    await assertFails(present('budi', 'buyer', { distanceM: 10.5, accuracyM: 10 }));
  });
  test('waktu harus waktu server dan tidak boleh dikirim ulang', async () => {
    await seed();
    await assertFails(updateDoc(order('budi'), presenceChange('buyer', ok, new Date())));
    await assertSucceeds(present('budi', 'buyer'));
    await assertFails(present('budi', 'buyer'));
  });
  test('koordinat tidak boleh ikut disimpan', async () => {
    await seed();
    await assertFails(updateDoc(order('budi'), { ...presenceChange('buyer', ok, now()), presence_buyer_lat: -6.2 }));
  });
  test('sebelum ada yang hadir, jadwal masih bisa diubah (kontrol)', async () => {
    await seed({ startOffsetMin: 5 });
    await assertSucceeds(propose());
  });
  test('setelah ada yang hadir dan jendela masih buka, jadwal tidak bisa diubah', async () => {
    await seed({ startOffsetMin: 5 });
    await assertSucceeds(present('rani', 'seller'));
    await assertFails(propose());
  });
  test('setelah ada yang hadir, usulan tidak bisa dijawab', async () => {
    await seed({ startOffsetMin: 5, extra: { schedule_status: 'proposed', presence_seller_at: new Date(), presence_seller_distance_m: 5, presence_seller_accuracy_m: 5 } });
    await assertFails(updateDoc(order('budi'), responseChange('accepted', now())));
    await seed({ startOffsetMin: 5, extra: { schedule_status: 'proposed' } });
    await assertSucceeds(updateDoc(order('budi'), responseChange('accepted', now())));
  });
  test('jendela lewat dengan kehadiran sepihak: penjual boleh jadwal ulang dan kehadiran dihapus', async () => {
    await seed({ startOffsetMin: -80, extra: { presence_seller_at: new Date(), presence_seller_distance_m: 5, presence_seller_accuracy_m: 5 } });
    await assertFails(propose({ keepPresence: true }));
    await assertSucceeds(propose());
    const data = (await getDoc(order('rani'))).data();
    if ('presence_seller_at' in data || data.schedule_status !== 'proposed') throw new Error('kehadiran belum terhapus');
  });
  test('jadwal ulang ditolak setelah pembeli menerima barang', async () => {
    await seed({ startOffsetMin: -80, extra: { ...presentBoth, buyer_confirmed_at: new Date() } });
    await assertFails(propose());
  });
  test('pembeli tidak bisa menjadwal ulang', async () => {
    await seed({ startOffsetMin: -80, extra: { presence_buyer_at: new Date(), presence_buyer_distance_m: 5, presence_buyer_accuracy_m: 5 } });
    await assertFails(propose({ uid: 'budi' }));
  });
});

describe('konfirmasi', () => {
  test('pembeli menerima setelah keduanya hadir, lalu penjual menyelesaikan', async () => {
    await seed({ extra: presentBoth });
    await assertSucceeds(updateDoc(order('budi'), buyerConfirmChange(now())));
    await assertSucceeds(updateDoc(order('rani'), sellerConfirmChange(now())));
    const snap = await getDoc(order('budi'));
    if (snap.data().status !== 'completed' || snap.data().escrow !== 'released_simulated') throw new Error('belum selesai');
  });
  test('pembeli tidak bisa menerima sebelum keduanya hadir', async () => {
    await seed({ extra: { presence_buyer_at: new Date(), presence_buyer_distance_m: 1, presence_buyer_accuracy_m: 1 } });
    await assertFails(updateDoc(order('budi'), buyerConfirmChange(now())));
  });
  test('penjual tidak bisa menyelesaikan sebelum pembeli menerima', async () => {
    await seed({ extra: presentBoth });
    await assertFails(updateDoc(order('rani'), sellerConfirmChange(now())));
  });
  test('penjual tidak bisa menerima atas nama pembeli', async () => {
    await seed({ extra: presentBoth });
    await assertFails(updateDoc(order('rani'), buyerConfirmChange(now())));
  });
  test('selesai tanpa melepas uang, atau melepas tanpa konfirmasi, ditolak', async () => {
    await seed({ extra: { ...presentBoth, buyer_confirmed_at: new Date() } });
    await assertFails(updateDoc(order('rani'), { seller_confirmed_at: now() }));
    await assertFails(updateDoc(order('rani'), { ...sellerConfirmChange(now()), escrow: 'held_simulated' }));
    await assertFails(updateDoc(order('budi'), sellerConfirmChange(now())));
  });
});

describe('klaim barang tidak sesuai', () => {
  const claim = (uid, reason = 'condition', note = 'Layar retak di pojok kiri') =>
    updateDoc(order(uid), mismatchClaimChange(reason, note, now()));

  test('pembeli boleh mengklaim setelah keduanya hadir', async () => {
    await seed({ extra: presentBoth });
    await assertSucceeds(claim('budi'));
  });
  test('tidak boleh setelah menerima barang atau sebelum hadir', async () => {
    await seed({ extra: { ...presentBoth, buyer_confirmed_at: new Date() } });
    await assertFails(claim('budi'));
    await seed();
    await assertFails(claim('budi'));
  });
  test('penjual tidak bisa mengklaim', async () => {
    await seed({ extra: presentBoth });
    await assertFails(claim('rani'));
  });
  test('alasan asing, penjelasan pendek, nomor HP, atau link ditolak', async () => {
    await seed({ extra: presentBoth });
    await assertFails(claim('budi', 'berubah_pikiran'));
    await assertFails(claim('budi', 'condition', 'rusak'));
    await assertFails(claim('budi', 'condition', 'Telp saya 081234567890 ya'));
    await assertFails(claim('budi', 'condition', 'Lihat www.contoh.com dulu'));
  });
  test('penjual mengakui: uang dikembalikan', async () => {
    await seed({ extra: { ...presentBoth, status: 'mismatch_claimed', mismatch_reason: 'condition', mismatch_note: 'Layar retak', mismatch_at: new Date() } });
    await assertFails(updateDoc(order('budi'), mismatchResponseChange('acknowledged', now())));
    await assertSucceeds(updateDoc(order('rani'), mismatchResponseChange('acknowledged', now())));
  });
  test('penjual membantah: uang tetap ditahan, tidak bisa diubah lagi', async () => {
    await seed({ extra: { ...presentBoth, status: 'mismatch_claimed', mismatch_reason: 'condition', mismatch_note: 'Layar retak', mismatch_at: new Date() } });
    await assertFails(updateDoc(order('rani'), { ...mismatchResponseChange('contested', now()), escrow: 'released_simulated' }));
    await assertSucceeds(updateDoc(order('rani'), mismatchResponseChange('contested', now())));
    await assertFails(updateDoc(order('rani'), mismatchResponseChange('acknowledged', now())));
  });
  test('selama klaim, pesanan tidak bisa diselesaikan', async () => {
    await seed({ extra: { ...presentBoth, buyer_confirmed_at: new Date(), status: 'mismatch_claimed', mismatch_reason: 'condition', mismatch_note: 'Layar retak', mismatch_at: new Date() } });
    await assertFails(updateDoc(order('rani'), sellerConfirmChange(now())));
  });
});
