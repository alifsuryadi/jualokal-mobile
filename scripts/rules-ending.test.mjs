// Uji firestore.rules untuk pesanan yang berakhir tanpa serah terima (batal, tidak datang,
// kedaluwarsa bertahap), dan strike keandalan. Payload dari src/domain/ending.ts.
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, increment, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

import { holdChange } from '../src/domain/checkout.ts';
import { snapToAreaCell } from '../src/domain/discovery.ts';
import { endChange, strikePendingChange, strikeSettlementFields } from '../src/domain/ending.ts';
import { lapakDoc } from '../src/domain/selling.ts';
import { settledMark, settlementChange } from '../src/domain/tier.ts';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jualokal-rules-ending',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
after(() => env.cleanup());

const db = (uid) => env.authenticatedContext(uid).firestore();
const now = () => serverTimestamp();
const AREA = snapToAreaCell({ lat: -6.2, lng: 106.85 });
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();
const at = (offsetMs) => new Date(NOW + offsetMs);

function profile(uid, overrides = {}) {
  return {
    member_id: uid,
    public_first_name: uid,
    public_last_initial: null,
    identity_verification_status: 'simulated_verified',
    successful_handover_count: 0,
    transaction_partner_count: 0,
    is_restricted: false,
    active_purchase_count: 1,
    updated_at: new Date(),
    ...overrides,
  };
}

const present = (role) => ({
  [`presence_${role}_at`]: at(-HOUR),
  [`presence_${role}_distance_m`]: 6,
  [`presence_${role}_accuracy_m`]: 10,
});

/** O1: budi membeli dari rani, dibayar 1 jam lalu, jadwal disepakati mulai `startMs` dari sekarang. */
async function seed({ order = {}, budi = {}, rani = {}, extra = async () => {} } = {}) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = ctx.firestore();
    await setDoc(doc(s, 'member_profiles', 'budi'), profile('budi', budi));
    await setDoc(doc(s, 'member_profiles', 'rani'), profile('rani', { active_purchase_count: 0, ...rani }));
    await setDoc(
      doc(s, 'lapak', 'rani'),
      lapakDoc({ sellerId: 'rani', publicName: 'rani', successfulHandoverCount: 0, transactionPartnerCount: 0, area: AREA }, new Date()),
    );
    const data = {
      order_id: 'O1',
      listing_id: 'O1',
      buyer_id: 'budi',
      seller_id: 'rani',
      title: 'Kamera',
      price_idr: 100000,
      fee_idr: 2000,
      total_idr: 102000,
      status: 'paid',
      escrow: 'held_simulated',
      paid_at: at(-HOUR),
      schedule_status: 'accepted',
      schedule_point_name: 'Indomaret Jl. Pemuda',
      schedule_lat: AREA.lat,
      schedule_lng: AREA.lng,
      schedule_start_at: at(6 * HOUR),
      schedule_updated_at: at(-30 * MIN),
      ...order,
    };
    // `undefined` = field tidak ada (pesanan yang belum pernah diberi jadwal).
    for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key];
    await setDoc(doc(s, 'orders', 'O1'), data);
    await extra(s);
  });
}

const BY = { budi: 'buyer', rani: 'seller' };
const MEMBER = { buyer: 'budi', seller: 'rani' };

/** Akhiri O1 seperti app: pesanan + (bila ada strike) penanda di profil yang kena, satu batch. */
function end(uid, kind, strikeParty, { recordStrike = true, orderId = 'O1' } = {}) {
  const store = db(uid);
  const batch = writeBatch(store);
  batch.update(doc(store, 'orders', orderId), endChange(kind, BY[uid], strikeParty, now()));
  if (strikeParty && recordStrike) {
    batch.update(doc(store, 'member_profiles', MEMBER[strikeParty]), strikePendingChange(orderId, increment(1)));
  }
  return batch.commit();
}

describe('batal', () => {
  test('lebih dari 4 jam sebelum jendela: gratis, oleh pembeli maupun penjual', async () => {
    await seed();
    await assertSucceeds(end('budi', 'cancelled', null));
    await seed();
    await assertSucceeds(end('rani', 'cancelled', null));
  });
  test('mendadak (4 jam atau kurang): wajib strike untuk yang membatalkan, tercatat di profilnya', async () => {
    await seed({ order: { schedule_start_at: at(3 * HOUR) } });
    await assertFails(end('budi', 'cancelled', null));
    await assertFails(end('budi', 'cancelled', 'seller'));
    await assertFails(end('budi', 'cancelled', 'buyer', { recordStrike: false }));
    await assertSucceeds(end('budi', 'cancelled', 'buyer'));
  });
  test('tanpa batas atas: setelah jendela lewat dan setelah ada yang hadir tetap strike', async () => {
    await seed({ order: { schedule_start_at: at(-2 * HOUR), ...present('seller') } });
    await assertFails(end('rani', 'cancelled', null));
    await assertSucceeds(end('rani', 'cancelled', 'seller'));
  });
  test('jadwal belum disepakati: selalu gratis, tidak bisa menuduh strike', async () => {
    await seed({ order: { schedule_status: 'proposed', schedule_start_at: at(HOUR) } });
    await assertFails(end('rani', 'cancelled', 'seller'));
    await assertSucceeds(end('rani', 'cancelled', null));
  });
  test('setelah pembeli menerima barang, atau oleh orang lain: ditolak', async () => {
    await seed({ order: { schedule_start_at: at(-10 * MIN), ...present('seller'), ...present('buyer'), buyer_confirmed_at: at(-MIN) } });
    await assertFails(end('budi', 'cancelled', 'buyer'));
    await seed();
    await assertFails(
      updateDoc(doc(db('eko'), 'orders', 'O1'), endChange('cancelled', 'buyer', null, now())),
    );
  });
  test('pesanan yang sudah berakhir tidak bisa diakhiri lagi', async () => {
    await seed({ order: { status: 'completed', escrow: 'released_simulated' } });
    await assertFails(end('budi', 'cancelled', null));
  });
});

describe('tidak datang (15 menit setelah jendela mulai)', () => {
  test('penjual hadir, pembeli tidak, lewat 15 menit: pembeli kena strike', async () => {
    await seed({ order: { schedule_start_at: at(-16 * MIN), ...present('seller') } });
    await assertFails(end('rani', 'no_show', null));
    await assertFails(end('rani', 'no_show', 'buyer', { recordStrike: false }));
    await assertSucceeds(end('rani', 'no_show', 'buyer'));
  });
  test('belum 15 menit: ditolak', async () => {
    await seed({ order: { schedule_start_at: at(-14 * MIN), ...present('seller') } });
    await assertFails(end('rani', 'no_show', 'buyer'));
  });
  test('pelapor yang tidak hadir, atau keduanya tidak hadir: ditolak', async () => {
    await seed({ order: { schedule_start_at: at(-2 * HOUR), ...present('seller') } });
    await assertFails(end('budi', 'no_show', 'seller'));
    await seed({ order: { schedule_start_at: at(-2 * HOUR) } });
    await assertFails(end('rani', 'no_show', 'buyer'));
  });
  test('pembeli hadir, penjual tidak: pembeli melapor, penjual kena strike', async () => {
    await seed({ order: { schedule_start_at: at(-2 * HOUR), ...present('buyer') } });
    await assertSucceeds(end('budi', 'no_show', 'seller'));
  });
});

describe('kedaluwarsa bertahap', () => {
  const NONE = { schedule_status: 'none', schedule_start_at: undefined, schedule_updated_at: undefined };
  const OFFER = { schedule_status: 'proposed', schedule_start_at: undefined, schedule_windows: [at(DAY), at(DAY + HOUR)] };

  test('belum ada usulan 4 jam setelah bayar: penjual kena strike, siapa pun boleh mengakhiri', async () => {
    await seed({ order: { ...NONE, paid_at: at(-4 * HOUR - MIN) } });
    await assertFails(end('budi', 'expired', null));
    await assertSucceeds(end('budi', 'expired', 'seller'));
  });
  test('belum ada usulan, belum 4 jam: ditolak', async () => {
    await seed({ order: { ...NONE, paid_at: at(-4 * HOUR + MIN) } });
    await assertFails(end('budi', 'expired', 'seller'));
  });
  test('usulan tidak dipilih pembeli sampai 24 jam: pembeli kena strike', async () => {
    await seed({ order: { ...OFFER, paid_at: at(-24 * HOUR - MIN) } });
    await assertFails(end('rani', 'expired', 'seller'));
    await assertSucceeds(end('rani', 'expired', 'buyer'));
  });
  test('usulan ada, belum 24 jam: ditolak (batas 4 jam tidak berlaku lagi)', async () => {
    await seed({ order: { ...OFFER, paid_at: at(-5 * HOUR) } });
    await assertFails(end('rani', 'expired', 'buyer'));
  });
  test('permintaan penyesuaian tidak dijawab penjual: penjual kena strike', async () => {
    await seed({ order: { ...OFFER, schedule_status: 'adjustment_requested', schedule_adjust_start_at: at(DAY + 2 * HOUR), paid_at: at(-24 * HOUR - MIN) } });
    await assertFails(end('budi', 'expired', 'buyer'));
    await assertSucceeds(end('budi', 'expired', 'seller'));
  });
  test('penyesuaian ditolak lalu tidak ada yang memilih: tanpa strike', async () => {
    await seed({ order: { ...OFFER, schedule_status: 'adjustment_declined', paid_at: at(-24 * HOUR - MIN) } });
    await assertFails(end('budi', 'expired', 'seller'));
    await assertSucceeds(end('budi', 'expired', null));
  });
  test('jadwal disepakati, lewat 7 hari: tanpa strike, termasuk bila hanya satu yang hadir', async () => {
    await seed({ order: { paid_at: at(-7 * DAY - MIN), schedule_start_at: at(-DAY) } });
    await assertSucceeds(end('rani', 'expired', null));
    await seed({ order: { paid_at: at(-7 * DAY - MIN), schedule_start_at: at(-DAY), ...present('buyer') } });
    await assertFails(end('budi', 'expired', 'seller'));
    await assertSucceeds(end('budi', 'expired', null));
  });
  test('jadwal ulang menunggu jawaban penjual saat 7 hari lewat: penjual kena strike', async () => {
    await seed({ order: { paid_at: at(-7 * DAY - MIN), schedule_start_at: at(-DAY), reschedule_status: 'pending', reschedule_start_at: at(-HOUR) } });
    await assertFails(end('budi', 'expired', null));
    await assertSucceeds(end('budi', 'expired', 'seller'));
  });
  test('jadwal disepakati, belum 7 hari, atau pembeli sudah menerima: ditolak', async () => {
    await seed({ order: { paid_at: at(-7 * DAY + MIN), schedule_start_at: at(-DAY) } });
    await assertFails(end('budi', 'expired', null));
    await seed({ order: { paid_at: at(-7 * DAY - MIN), ...present('buyer'), ...present('seller'), buyer_confirmed_at: at(-DAY) } });
    await assertFails(end('budi', 'expired', null));
  });
  test('pesanan lama berstatus minta ubah: seperti belum ada usulan', async () => {
    await seed({ order: { schedule_status: 'change_requested', paid_at: at(-4 * HOUR - MIN) } });
    await assertSucceeds(end('budi', 'expired', 'seller'));
  });
});

describe('penanda strike di profil', () => {
  test('tidak bisa dinaikkan tanpa pesanan yang berakhir dengan strike untuk anggota itu', async () => {
    await seed();
    await assertFails(updateDoc(doc(db('rani'), 'member_profiles', 'budi'), strikePendingChange('O1', increment(1))));
  });
  test('tidak bisa menandai orang yang bukan pihak strike', async () => {
    await seed({ order: { schedule_start_at: at(3 * HOUR) } });
    const store = db('budi');
    const batch = writeBatch(store);
    batch.update(doc(store, 'orders', 'O1'), endChange('cancelled', 'buyer', 'buyer', now()));
    batch.update(doc(store, 'member_profiles', 'rani'), strikePendingChange('O1', increment(1)));
    await assertFails(batch.commit());
  });
});

describe('akibat strike', () => {
  async function seedHold(budi) {
    await seed({
      budi: { active_purchase_count: 0, ...budi },
      extra: (s) => setDoc(doc(s, 'listings', 'L2'), { listing_id: 'L2', seller_id: 'eko', status: 'active', price_idr: 50000 }),
    });
  }
  const hold = () => updateDoc(doc(db('budi'), 'listings', 'L2'), holdChange('budi', now()));
  const VERIFIED = { successful_handover_count: 3, transaction_partner_count: 3, partner_ids: ['a', 'b', 'c'] };

  test('strike belum diproses: checkout ditolak', async () => {
    await seedHold({ strike_pending: 1 });
    await assertFails(hold());
  });
  test('dibekukan: checkout ditolak sampai batasnya lewat', async () => {
    await seedHold({ suspended_until: at(DAY) });
    await assertFails(hold());
    await seedHold({ suspended_until: at(-MIN) });
    await assertSucceeds(hold());
  });
  test('strike aktif: batas beli kembali 1 walau tier Verified', async () => {
    await seedHold({ ...VERIFIED, active_purchase_count: 1, last_strike_at: at(-DAY) });
    await assertFails(hold());
    await seedHold({ ...VERIFIED, active_purchase_count: 1, last_strike_at: at(-31 * DAY) });
    await assertSucceeds(hold());
  });
});

describe('settle strike', () => {
  const ENDED = Timestamp.fromMillis(NOW - HOUR);
  const ended = { status: 'cancelled', escrow: 'refunded_simulated', ended_by: 'buyer', ended_at: ENDED, strike_party: 'buyer' };
  const counts = { activePurchaseCount: 1, successfulHandoverCount: 0, partnerIds: [] };
  const ts = (t) => (t ? new Timestamp(t.seconds, t.nanoseconds) : null);

  function settle(uid, role, strikeProfile, overrides = {}) {
    const store = db(uid);
    const batch = writeBatch(store);
    const strike = strikeProfile ? strikeSettlementFields(strikeProfile, ENDED) : {};
    batch.update(doc(store, 'member_profiles', uid), {
      ...settlementChange(
        { role, status: 'cancelled', otherId: role === 'buyer' ? 'rani' : 'budi', orderId: 'O1', released: false, profile: counts },
        now(),
      ),
      ...(strikeProfile
        ? { ...strike, last_strike_at: ts(strike.last_strike_at), suspended_until: ts(strike.suspended_until) }
        : {}),
      ...overrides,
    });
    batch.update(doc(store, 'orders', 'O1'), settledMark(role));
    return batch.commit();
  }

  test('strike pertama: pending turun, jumlah naik, waktu = saat pesanan berakhir, tanpa beku', async () => {
    await seed({ order: ended, budi: { strike_pending: 1 } });
    await assertFails(settle('budi', 'buyer', null));
    await assertSucceeds(
      settle('budi', 'buyer', { strikePending: 1, strikeCount: 0, lastStrikeAt: null, suspendedUntil: null }),
    );
  });
  test('strike kedua < 30 hari: wajib beku 7 hari dari strike terbaru', async () => {
    const prev = Timestamp.fromMillis(NOW - 10 * DAY);
    await seed({ order: ended, budi: { strike_pending: 1, strike_count: 1, last_strike_at: prev } });
    const p = { strikePending: 1, strikeCount: 1, lastStrikeAt: prev, suspendedUntil: null };
    await assertFails(settle('budi', 'buyer', p, { suspended_until: null }));
    await assertSucceeds(settle('budi', 'buyer', p));
  });
  test('pihak yang tidak kena strike tidak boleh mengubah field strike', async () => {
    await seed({ order: { ...ended, strike_party: null }, budi: { strike_pending: 0 } });
    await assertFails(settle('budi', 'buyer', null, { strike_count: 0, last_strike_at: null }));
    await assertSucceeds(settle('budi', 'buyer', null));
  });
});
