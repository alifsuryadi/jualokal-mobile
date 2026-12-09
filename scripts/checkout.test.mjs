// Uji aturan checkout murni. Jalankan dengan `npm run test:domain`.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  claimability,
  formatCountdown,
  formatRemaining,
  handoverDeadlineMs,
  HOLD_MS,
  orderTotal,
  serviceFee,
} from '../src/domain/checkout.ts';

describe('serviceFee', () => {
  test('2% dibulatkan setengah ke atas', () => {
    assert.equal(serviceFee(120_000), 2_400);
    assert.equal(serviceFee(1_025), 21); // 20,5 → 21
    assert.equal(serviceFee(1_024), 20); // 20,48 → 20
    assert.equal(serviceFee(1_000), 20);
    assert.equal(orderTotal(450_000), 459_000);
  });

  test('selalu bilangan bulat', () => {
    for (const price of [1_000, 1_234, 99_999, 100_000_000]) assert.ok(Number.isInteger(serviceFee(price)));
  });
});

describe('claimability', () => {
  const base = { status: 'active', sellerId: 'rani', viewerId: 'budi', hold: { buyerId: null, startedAtMs: null }, nowMs: 1_000_000 };

  test('tersedia tanpa hold', () => assert.deepEqual(claimability(base), { kind: 'available' }));
  test('milik sendiri', () => assert.deepEqual(claimability({ ...base, viewerId: 'rani' }), { kind: 'own-listing' }));
  test('terjual dan ditarik', () => {
    assert.deepEqual(claimability({ ...base, status: 'sold' }), { kind: 'sold' });
    assert.deepEqual(claimability({ ...base, status: 'withdrawn' }), { kind: 'unavailable' });
  });
  test('hold milik viewer dan orang lain', () => {
    const hold = { buyerId: 'budi', startedAtMs: 900_000 };
    assert.deepEqual(claimability({ ...base, hold }), { kind: 'held-by-viewer', expiresAtMs: 900_000 + HOLD_MS });
    assert.deepEqual(claimability({ ...base, viewerId: 'citra', hold }), {
      kind: 'held-by-other',
      expiresAtMs: 900_000 + HOLD_MS,
    });
  });
  test('hold kedaluwarsa jadi tersedia lagi', () => {
    const hold = { buyerId: 'citra', startedAtMs: base.nowMs - HOLD_MS };
    assert.deepEqual(claimability({ ...base, hold }), { kind: 'available' });
  });
});

describe('format', () => {
  test('formatCountdown', () => {
    assert.equal(formatCountdown(HOLD_MS), '05:00');
    assert.equal(formatCountdown(59_001), '01:00');
    assert.equal(formatCountdown(1_000), '00:01');
    assert.equal(formatCountdown(-5_000), '00:00');
  });
  test('formatRemaining dan batas selesai 7 hari', () => {
    assert.equal(handoverDeadlineMs(0), 7 * 24 * 3_600_000);
    assert.equal(formatRemaining(2 * 86_400_000 + 5 * 3_600_000), '2 hari 5 jam');
    assert.equal(formatRemaining(3 * 3_600_000 + 12 * 60_000), '3 jam 12 menit');
    assert.equal(formatRemaining(30 * 60_000), '30 menit');
    assert.equal(formatRemaining(0), 'Lewat batas');
  });
});
