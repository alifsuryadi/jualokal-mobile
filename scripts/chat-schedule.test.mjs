// Uji filter chat dan jadwal WIB. Jalankan dengan `npm run test:domain`.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkMessage, joinDigitRuns } from '../src/domain/chat.ts';
import {
  canRequestReschedule,
  checkProposalWindows,
  formatWindow,
  isValidSlot,
  needsWellLitPoint,
  slotOptions,
  slotStart,
  wibDayStart,
  wibHour,
} from '../src/domain/schedule.ts';
import { MUST_HOLD, MUST_PASS } from './chat-samples.mjs';

describe('filter chat', () => {
  for (const text of MUST_PASS) {
    test(`lolos: ${text}`, () => assert.equal(checkMessage(text).ok, true));
  }
  for (const [text, reason] of MUST_HOLD) {
    test(`ditahan (${reason}): ${text}`, () => {
      const result = checkMessage(text);
      assert.equal(result.ok, false);
      assert.equal(result.reason, reason);
    });
  }
  test('pemisah di antara angka digabung', () => assert.equal(joinDigitRuns('0812 3456-7890'), '081234567890'));
});

// 29 Nov 2026 10.30 WIB = 03.30 UTC; dibayar saat itu, batas selesai 7 hari kemudian.
const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 10, 29, 3, 30);
const PAID = NOW;
const DEADLINE = PAID + 7 * 24 * HOUR;
const at = (dayOffset, hh, mm = 0) => slotStart(wibDayStart(NOW) + dayOffset * 24 * HOUR, hh * 60 + mm);

describe('jadwal WIB (sama dengan website)', () => {
  test('wibHour dan awal hari WIB', () => {
    assert.equal(wibHour(NOW), 10);
    assert.equal(wibDayStart(NOW), Date.UTC(2026, 10, 28, 17, 0)); // 29 Nov 00.00 WIB
  });

  test('jendela 30 menit: mulai 07.00 sampai 21.30, tiap :00 atau :30', () => {
    assert.equal(isValidSlot(at(1, 7), NOW, PAID), true); // 00.00 UTC
    assert.equal(isValidSlot(at(1, 6, 30), NOW, PAID), false);
    assert.equal(isValidSlot(at(1, 21, 30), NOW, PAID), true);
    assert.equal(isValidSlot(at(1, 22), NOW, PAID), false);
    assert.equal(isValidSlot(at(1, 9, 15), NOW, PAID), false);
  });

  test('tidak boleh di masa lalu atau selesai lewat batas 7 hari', () => {
    assert.equal(isValidSlot(at(0, 10, 30), NOW, PAID), false);
    assert.equal(isValidSlot(at(0, 11), NOW, PAID), true);
    assert.equal(isValidSlot(at(7, 10), NOW, PAID), true); // 10.00–10.30 ≤ 10.30
    assert.equal(isValidSlot(at(7, 10, 30), NOW, PAID), false);
    assert.equal(DEADLINE, at(7, 10, 30));
  });

  test('pilihan hari: hari ini mulai 11.00, hari terakhir sampai 10.00', () => {
    const days = slotOptions(NOW, PAID);
    assert.equal(days[0].label, 'Hari ini');
    assert.equal(days[0].minutes[0], 11 * 60);
    assert.equal(days[1].label, 'Besok');
    assert.equal(days[1].minutes.length, 30);
    assert.equal(days.at(-1).minutes.at(-1), 10 * 60);
  });

  test('formatWindow dalam WIB', () => {
    assert.equal(formatWindow(at(0, 15)), 'Min, 29 Nov, 15.00–15.30 WIB');
    assert.equal(formatWindow(at(0, 21, 30)), 'Min, 29 Nov, 21.30–22.00 WIB');
  });

  test('usulan 2–6 waktu berbeda, diurutkan; mulai 18.00 butuh titik terang', () => {
    assert.equal(checkProposalWindows([at(1, 9)], NOW, PAID, false).ok, false);
    assert.equal(checkProposalWindows([at(1, 9), at(1, 9)], NOW, PAID, false).ok, false);
    assert.deepEqual(checkProposalWindows([at(1, 10), at(1, 9)], NOW, PAID, false), { ok: true, windows: [at(1, 9), at(1, 10)] });
    const seven = [7, 8, 9, 10, 11, 12, 13].map((h) => at(1, h));
    assert.equal(checkProposalWindows(seven, NOW, PAID, false).ok, false);
    assert.equal(needsWellLitPoint(at(1, 17, 30)), false); // selesai tepat 18.00
    assert.equal(needsWellLitPoint(at(1, 18)), true);
    assert.equal(checkProposalWindows([at(1, 9), at(1, 18)], NOW, PAID, false).ok, false);
    assert.equal(checkProposalWindows([at(1, 9), at(1, 18)], NOW, PAID, true).ok, true);
  });

  test('jadwal ulang: sekali, harus lebih dari 12 jam sebelum mulai', () => {
    const base = { scheduleStatus: 'accepted', startAtMs: NOW + 12 * HOUR + 1, rescheduleStatus: null };
    assert.equal(canRequestReschedule(base, NOW), true);
    assert.equal(canRequestReschedule({ ...base, startAtMs: NOW + 12 * HOUR }, NOW), false);
    assert.equal(canRequestReschedule({ ...base, rescheduleStatus: 'declined' }, NOW), false);
  });
});
