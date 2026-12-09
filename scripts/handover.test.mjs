// Uji logika serah terima (src/domain/handover.ts) tanpa emulator.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  checkinPhase,
  checkinWindow,
  checkMismatchNote,
  finalStatusLabel,
  handoverStage,
  isMyTurn,
  mismatchClaimChange,
  mismatchResponseChange,
  presenceChange,
  presenceVerdict,
  sellerConfirmChange,
  stageTitle,
} from '../src/domain/handover.ts';

const MIN = 60_000;
const START = Date.UTC(2026, 10, 30, 8); // 15.00 WIB

describe('jendela cek kehadiran', () => {
  test('hanya selama jendela 30 menit (sama dengan website)', () => {
    assert.deepEqual(checkinWindow(START), { opensMs: START, closesMs: START + 30 * MIN });
  });
  test('fase', () => {
    assert.equal(checkinPhase(START - 1, START), 'early');
    assert.equal(checkinPhase(START, START), 'open');
    assert.equal(checkinPhase(START + 30 * MIN, START), 'open');
    assert.equal(checkinPhase(START + 30 * MIN + 1, START), 'closed');
  });
});

describe('putusan kehadiran', () => {
  test('dalam 10 m dengan akurasi ≤ 25 m diterima, dibulatkan', () => {
    assert.deepEqual(presenceVerdict(9.6, 12.4), { ok: true, distanceM: 10, accuracyM: 12 });
    assert.equal(presenceVerdict(4, 25.4).ok, true);
  });
  test('lebih dari 10 m ditolak', () => {
    assert.deepEqual(presenceVerdict(10.6, 10), { ok: false, reason: 'too-far', distanceM: 11, accuracyM: 10 });
  });
  test('akurasi buruk atau tidak diketahui ditolak lebih dulu', () => {
    assert.equal(presenceVerdict(5, 26).ok, false);
    assert.equal(presenceVerdict(5, 26).reason, 'inaccurate');
    assert.equal(presenceVerdict(20, null).reason, 'inaccurate');
  });
  test('builder hanya menyimpan hasil, bukan koordinat', () => {
    assert.deepEqual(Object.keys(presenceChange('buyer', { distanceM: 40, accuracyM: 8 }, 'T')).sort(), [
      'presence_buyer_accuracy_m',
      'presence_buyer_at',
      'presence_buyer_distance_m',
    ]);
  });
});

describe('klaim dan konfirmasi', () => {
  test('konfirmasi penjual menyelesaikan transaksi', () => {
    assert.deepEqual(sellerConfirmChange('T'), {
      seller_confirmed_at: 'T',
      status: 'completed',
      escrow: 'released_simulated',
      completed_at: 'T',
    });
  });
  test('penjelasan klaim 10–300 huruf, spasi dirapikan', () => {
    assert.equal(checkMismatchNote('rusak').ok, false);
    assert.equal(checkMismatchNote('a'.repeat(301)).ok, false);
    assert.deepEqual(checkMismatchNote('  Layar   retak di pojok kiri  '), { ok: true, note: 'Layar retak di pojok kiri' });
  });
  test('klaim dan jawaban penjual', () => {
    assert.equal(mismatchClaimChange('condition', 'Layar retak di pojok', 'T').status, 'mismatch_claimed');
    assert.equal(mismatchResponseChange('acknowledged', 'T').escrow, 'refunded_simulated');
    assert.equal(mismatchResponseChange('contested', 'T').status, 'disputed');
    assert.equal('escrow' in mismatchResponseChange('contested', 'T'), false);
  });
  test('label status akhir', () => {
    assert.equal(finalStatusLabel('paid'), null);
    assert.equal(finalStatusLabel('completed'), 'Selesai');
    assert.equal(finalStatusLabel('cancelled'), 'Dibatalkan');
    assert.equal(finalStatusLabel('expired'), 'Kedaluwarsa');
  });
});

describe('tahap serah terima', () => {
  const base = {
    role: 'buyer',
    status: 'paid',
    scheduleStatus: 'accepted',
    startAtMs: START,
    buyerPresent: false,
    sellerPresent: false,
    buyerConfirmed: false,
  };
  test('belum ada jadwal disepakati', () => {
    assert.equal(handoverStage({ ...base, scheduleStatus: 'proposed' }, START), 'not-scheduled');
  });
  test('sebelum, saat, dan setelah jendela', () => {
    assert.equal(handoverStage(base, START - 30 * MIN), 'checkin-early');
    assert.equal(handoverStage(base, START), 'checkin-open');
    assert.equal(handoverStage(base, START + 2 * 60 * MIN), 'checkin-closed');
  });
  test('sudah hadir menunggu pihak lain, lalu periksa, lalu serahkan', () => {
    assert.equal(handoverStage({ ...base, buyerPresent: true }, START), 'waiting-other');
    // Jendela lewat dengan kehadiran sepihak: perlu jadwal baru, bukan menunggu selamanya.
    assert.equal(handoverStage({ ...base, buyerPresent: true }, START + 2 * 60 * MIN), 'checkin-closed');
    assert.equal(handoverStage({ ...base, buyerPresent: true, sellerPresent: true }, START + 2 * 60 * MIN), 'inspect');
    assert.equal(handoverStage({ ...base, buyerPresent: true, sellerPresent: true }, START), 'inspect');
    assert.equal(
      handoverStage({ ...base, role: 'seller', buyerPresent: true, sellerPresent: true, buyerConfirmed: true }, START),
      'handover',
    );
  });
  test('status akhir mengalahkan jadwal', () => {
    assert.equal(handoverStage({ ...base, status: 'completed' }, START), 'completed');
    assert.equal(handoverStage({ ...base, status: 'mismatch_claimed' }, START), 'mismatch');
    assert.equal(handoverStage({ ...base, status: 'disputed' }, START), 'disputed');
    for (const status of ['cancelled', 'no_show', 'expired']) {
      assert.equal(handoverStage({ ...base, status, buyerPresent: true }, START), 'ended');
    }
  });
});

describe('giliran dan judul tahap di daftar', () => {
  test('jadwal: penjual mengusulkan, pembeli menjawab', () => {
    assert.equal(isMyTurn('not-scheduled', 'seller', 'none'), true);
    assert.equal(isMyTurn('not-scheduled', 'buyer', 'none'), false);
    assert.equal(isMyTurn('not-scheduled', 'seller', 'proposed'), false);
    assert.equal(isMyTurn('not-scheduled', 'buyer', 'proposed'), true);
    assert.equal(isMyTurn('not-scheduled', 'seller', 'change_requested'), true);
    // Permintaan waktu lain: giliran penjual; ditolak: pembeli memilih dari usulan.
    assert.equal(isMyTurn('not-scheduled', 'seller', 'adjustment_requested'), true);
    assert.equal(isMyTurn('not-scheduled', 'buyer', 'adjustment_requested'), false);
    assert.equal(isMyTurn('not-scheduled', 'buyer', 'adjustment_declined'), true);
    assert.equal(stageTitle('not-scheduled', 'seller', 'Wulan P.', 'adjustment_requested'), 'Pembeli minta waktu lain');
  });
  test('check-in, periksa, serahkan, klaim', () => {
    assert.equal(isMyTurn('checkin-early', 'buyer', 'accepted'), false);
    assert.equal(isMyTurn('checkin-open', 'buyer', 'accepted'), true);
    assert.equal(isMyTurn('checkin-open', 'seller', 'accepted'), true);
    assert.equal(isMyTurn('waiting-other', 'seller', 'accepted'), false);
    // Tidak ada yang hadir: tidak ada langkah (tunggu batas 7 hari atau batalkan).
    assert.equal(isMyTurn('checkin-closed', 'seller', 'accepted'), false);
    assert.equal(isMyTurn('checkin-closed', 'buyer', 'accepted'), false);
    // Jadwal ulang menunggu jawaban penjual.
    assert.equal(isMyTurn('checkin-early', 'seller', 'accepted', { buyerPresent: false, sellerPresent: false, reschedulePending: true }), true);
    // Hanya satu yang hadir: dia yang melapor.
    const onlyBuyer = { buyerPresent: true, sellerPresent: false };
    assert.equal(isMyTurn('checkin-closed', 'buyer', 'accepted', onlyBuyer), true);
    assert.equal(isMyTurn('checkin-closed', 'seller', 'accepted', onlyBuyer), false);
    assert.equal(isMyTurn('checkin-closed', 'seller', 'accepted', { buyerPresent: false, sellerPresent: true }), true);
    assert.equal(isMyTurn('inspect', 'buyer', 'accepted'), true);
    assert.equal(isMyTurn('inspect', 'seller', 'accepted'), false);
    assert.equal(isMyTurn('handover', 'seller', 'accepted'), true);
    assert.equal(isMyTurn('mismatch', 'seller', 'accepted'), true);
    assert.equal(isMyTurn('completed', 'seller', 'accepted'), false);
  });
  test('judul mengikuti peran', () => {
    assert.equal(stageTitle('not-scheduled', 'buyer', 'Uji T.', 'proposed'), 'Pilih waktu serah terima');
    assert.equal(stageTitle('not-scheduled', 'seller', 'Wulan P.', 'proposed'), 'Menunggu pembeli memilih waktu');
    assert.equal(stageTitle('not-scheduled', 'seller', 'Wulan P.', 'none'), 'Usulkan jadwal serah terima');
    assert.equal(stageTitle('waiting-other', 'buyer', 'Uji T.', 'accepted'), 'Menunggu Uji T. di titik');
    assert.equal(stageTitle('inspect', 'seller', 'Wulan P.', 'accepted'), 'Wulan P. memeriksa barang');
  });
});
