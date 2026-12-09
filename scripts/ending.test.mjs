// Uji pesanan berakhir tanpa serah terima (src/domain/ending.ts) tanpa emulator.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { HANDOVER_WINDOW_MS } from '../src/domain/checkout.ts';
import {
  AGREEMENT_DEADLINE_MS as SCHEDULE_AGREEMENT_MS,
  PROPOSAL_DEADLINE_MS as SCHEDULE_PROPOSAL_MS,
} from '../src/domain/schedule.ts';
import {
  AGREEMENT_DEADLINE_MS,
  canCancel,
  canExpire,
  cancelStrike,
  endCaption,
  endChange,
  expiryStrike,
  HANDOVER_DEADLINE_MS,
  isLateCancel,
  noShowAbsent,
  PROPOSAL_DEADLINE_MS,
  stageDeadlineMs,
  strikeSettlementFields,
  strikeStatus,
} from '../src/domain/ending.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const PAID = Date.UTC(2026, 11, 1, 1); // 1 Des 08.00 WIB
const START = PAID + DAY; // jendela 2 Des 08.00–08.30 WIB

const base = {
  status: 'paid',
  paidAtMs: PAID,
  scheduleStatus: 'accepted',
  startAtMs: START,
  buyerPresent: false,
  sellerPresent: false,
  buyerConfirmed: false,
  rescheduleStatus: null,
};

test('batas sama dengan checkout dan jadwal', () => {
  assert.equal(HANDOVER_DEADLINE_MS, HANDOVER_WINDOW_MS);
  assert.equal(PROPOSAL_DEADLINE_MS, SCHEDULE_PROPOSAL_MS);
  assert.equal(AGREEMENT_DEADLINE_MS, SCHEDULE_AGREEMENT_MS);
});

describe('batal (sama dengan website)', () => {
  test('gratis lebih dari 4 jam sebelum jendela, strike mulai tepat 4 jam sebelum dan sesudahnya', () => {
    assert.equal(cancelStrike(base, 'buyer', START - 4 * HOUR - 1), null);
    assert.equal(cancelStrike(base, 'buyer', START - 4 * HOUR), 'buyer');
    assert.equal(cancelStrike(base, 'seller', START + 30 * MIN), 'seller');
    assert.equal(isLateCancel(base, START + 3 * DAY), true);
  });

  test('jadwal belum disepakati: selalu gratis', () => {
    const proposed = { ...base, scheduleStatus: 'proposed' };
    assert.equal(cancelStrike(proposed, 'seller', START - MIN), null);
  });

  test('boleh walau sudah ada yang hadir; tidak setelah pembeli menerima barang atau pesanan berakhir', () => {
    assert.equal(canCancel(base, START - DAY / 2), true);
    assert.equal(canCancel({ ...base, buyerPresent: true }, START), true);
    assert.equal(canCancel({ ...base, buyerConfirmed: true }, START), false);
    assert.equal(canCancel({ ...base, status: 'completed' }, START), false);
  });
});

describe('tidak datang (masa tenggang 15 menit)', () => {
  const sellerHere = { ...base, sellerPresent: true };

  test('pelapor harus hadir, pihak lain belum; baru setelah 15 menit dari awal jendela', () => {
    assert.equal(noShowAbsent(sellerHere, 'seller', START + 15 * MIN), null);
    assert.equal(noShowAbsent(sellerHere, 'seller', START + 15 * MIN + 1), 'buyer');
    assert.equal(noShowAbsent(sellerHere, 'buyer', START + 2 * HOUR), null);
    assert.equal(noShowAbsent(base, 'seller', START + 2 * HOUR), null);
    assert.equal(noShowAbsent({ ...base, buyerPresent: true, sellerPresent: true }, 'seller', START + 2 * HOUR), null);
  });

  test('pembeli juga bisa melaporkan penjual', () => {
    assert.equal(noShowAbsent({ ...base, buyerPresent: true }, 'buyer', START + 20 * MIN), 'seller');
  });
});

describe('kedaluwarsa bertahap', () => {
  const none = { ...base, scheduleStatus: 'none', startAtMs: null };

  test('penjual belum mengusulkan 4 jam setelah bayar: strike penjual', () => {
    assert.equal(stageDeadlineMs(none), PAID + 4 * HOUR);
    assert.equal(canExpire(none, PAID + 4 * HOUR), false);
    assert.equal(canExpire(none, PAID + 4 * HOUR + 1), true);
    assert.equal(expiryStrike(none), 'seller');
    assert.equal(expiryStrike({ ...none, scheduleStatus: 'change_requested' }), 'seller'); // pesanan lama
  });

  test('belum sepakat 24 jam setelah bayar', () => {
    const proposed = { ...base, scheduleStatus: 'proposed', startAtMs: null };
    assert.equal(canExpire(proposed, PAID + DAY), false);
    assert.equal(canExpire(proposed, PAID + DAY + 1), true);
    assert.equal(expiryStrike(proposed), 'buyer');
    assert.equal(expiryStrike({ ...proposed, scheduleStatus: 'adjustment_requested' }), 'seller');
    assert.equal(expiryStrike({ ...proposed, scheduleStatus: 'adjustment_declined' }), null);
  });

  test('jadwal disepakati: batas 7 hari; strike penjual hanya bila jadwal ulang belum dijawab', () => {
    assert.equal(canExpire(base, PAID + 7 * DAY), false);
    assert.equal(canExpire(base, PAID + 7 * DAY + 1), true);
    assert.equal(expiryStrike(base), null);
    assert.equal(expiryStrike({ ...base, sellerPresent: true }), null);
    assert.equal(expiryStrike({ ...base, rescheduleStatus: 'pending' }), 'seller');
    assert.equal(expiryStrike({ ...base, rescheduleStatus: 'declined' }), null);
  });

  test('pembeli yang sudah menerima barang: tidak kedaluwarsa', () => {
    assert.equal(canExpire({ ...base, buyerConfirmed: true }, PAID + 8 * DAY), false);
  });
});

describe('strike di profil', () => {
  const t = (ms) => ({ seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6 + 123 });
  const empty = { strikePending: 1, strikeCount: 0, lastStrikeAt: null, suspendedUntil: null };

  test('strike pertama: peringatan saja, tanpa pembekuan', () => {
    const f = strikeSettlementFields(empty, t(PAID));
    assert.deepEqual(f, { strike_pending: 0, strike_count: 1, last_strike_at: t(PAID), suspended_until: null });
  });

  test('strike kedua < 30 hari: beku 7 hari dari strike terbaru, presisi nanodetik terjaga', () => {
    const first = strikeSettlementFields({ ...empty, strikePending: 2 }, t(PAID));
    const second = strikeSettlementFields(
      { strikePending: first.strike_pending, strikeCount: 1, lastStrikeAt: first.last_strike_at, suspendedUntil: null },
      t(PAID + 10 * DAY),
    );
    assert.deepEqual(second.suspended_until, { seconds: t(PAID + 17 * DAY).seconds, nanoseconds: t(PAID).nanoseconds });
    assert.equal(second.strike_count, 2);
  });

  test('urutan settle tidak mengubah hasil', () => {
    const a = t(PAID);
    const b = t(PAID + 10 * DAY);
    const one = (x, y) => {
      const f = strikeSettlementFields({ ...empty, strikePending: 2 }, x);
      return strikeSettlementFields(
        { strikePending: 1, strikeCount: 1, lastStrikeAt: f.last_strike_at, suspendedUntil: f.suspended_until },
        y,
      );
    };
    assert.deepEqual(one(a, b), one(b, a));
  });

  test('strike berjarak ≥ 30 hari: tidak beku', () => {
    const f = strikeSettlementFields({ ...empty, strikeCount: 1, lastStrikeAt: t(PAID) }, t(PAID + 30 * DAY));
    assert.equal(f.suspended_until, null);
  });

  test('status: aktif 30 hari, beku sampai batasnya, pending menahan checkout', () => {
    const s = strikeStatus({ strikePending: 1, lastStrikeAtMs: PAID, suspendedUntilMs: PAID + 7 * DAY }, PAID + 8 * DAY);
    assert.deepEqual(
      [s.active, s.suspended, s.pending],
      [true, false, true],
    );
    assert.equal(strikeStatus({ strikePending: 0, lastStrikeAtMs: PAID, suspendedUntilMs: null }, PAID + 30 * DAY).active, false);
  });
});

describe('dokumen dan teks', () => {
  test('perubahan pesanan selalu mengembalikan uang', () => {
    assert.deepEqual(endChange('no_show', 'seller', 'buyer', 'NOW'), {
      status: 'no_show',
      escrow: 'refunded_simulated',
      ended_by: 'seller',
      ended_at: 'NOW',
      strike_party: 'buyer',
    });
  });

  test('strike hanya disebut ke pihak yang kena', () => {
    const input = { kind: 'no_show', endedBy: 'seller', strikeParty: 'buyer' };
    assert.match(endCaption({ ...input, role: 'buyer' }, 'Rani W.'), /Rani W\. melaporkan kamu tidak datang.*strike/);
    assert.doesNotMatch(endCaption({ ...input, role: 'seller' }, 'Budi'), /strike/);
  });
});
