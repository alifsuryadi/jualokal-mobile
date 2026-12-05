// Uji filter chat dan jadwal WIB. Jalankan dengan `npm run test:domain`.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkMessage, joinDigitRuns } from '../src/domain/chat.ts';
import {
  formatWindow,
  isValidSlot,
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

// 29 Nov 2026 10.30 WIB = 03.30 UTC
const NOW = Date.UTC(2026, 10, 29, 3, 30);
const DEADLINE = NOW + 3 * 86_400_000;

describe('jadwal WIB', () => {
  test('wibHour dan awal hari WIB', () => {
    assert.equal(wibHour(NOW), 10);
    assert.equal(wibDayStart(NOW), Date.UTC(2026, 10, 28, 17, 0)); // 29 Nov 00.00 WIB
  });

  test('batas jam 07.00–21.00 di sekitar tengah malam UTC', () => {
    const day = wibDayStart(NOW) + 86_400_000;
    assert.equal(isValidSlot(slotStart(day, 7), NOW, DEADLINE), true); // 00.00 UTC
    assert.equal(isValidSlot(slotStart(day, 6), NOW, DEADLINE), false);
    assert.equal(isValidSlot(slotStart(day, 21), NOW, DEADLINE), true);
    assert.equal(isValidSlot(slotStart(day, 22), NOW, DEADLINE), false);
    assert.equal(isValidSlot(slotStart(day, 7) + 30 * 60_000, NOW, DEADLINE), false); // bukan jam bulat
  });

  test('tidak boleh di masa lalu atau melewati batas 3 hari', () => {
    assert.equal(isValidSlot(slotStart(wibDayStart(NOW), 9), NOW, DEADLINE), false);
    const lastDay = wibDayStart(DEADLINE);
    assert.equal(isValidSlot(slotStart(lastDay, 9), NOW, DEADLINE), true); // 09.00–10.00 ≤ 10.30
    assert.equal(isValidSlot(slotStart(lastDay, 10), NOW, DEADLINE), false); // 10.00–11.00 > 10.30
  });

  test('pilihan hari: hari ini mulai 11.00, hari terakhir sampai 09.00', () => {
    const days = slotOptions(NOW, DEADLINE);
    assert.equal(days[0].label, 'Hari ini');
    assert.equal(days[0].hours[0], 11);
    assert.equal(days[1].label, 'Besok');
    assert.deepEqual(days.at(-1).hours.at(-1), 9);
  });

  test('formatWindow dalam WIB', () => {
    assert.equal(formatWindow(slotStart(wibDayStart(NOW), 15)), 'Min, 29 Nov, 15.00–16.00 WIB');
  });
});
