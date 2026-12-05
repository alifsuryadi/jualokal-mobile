// Uji aturan discovery murni. Jalankan dengan `npm run test:domain`.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  areaMarkers,
  classifyDiscoveryOutcome,
  discoverListings,
  distanceBand,
  distanceKm,
  formatPriceShort,
  groupBySeller,
  isDistanceBand,
  latitudeRange,
  sellerInitials,
  snapToAreaCell,
} from '../src/domain/discovery.ts';

const viewerPos = { lat: -6.2, lng: 106.85 };
/** Titik `km` ke utara dari viewer. */
const north = (km) => ({ lat: viewerPos.lat + km / 111.195, lng: viewerPos.lng });

function listing(id, overrides = {}) {
  return {
    id,
    sellerId: `s-${id}`,
    category: 'pakaian',
    status: 'active',
    area: north(0.5),
    publishedAtMs: 1000,
    ...overrides,
  };
}

const viewer = { id: 'me', verified: true, position: viewerPos };

describe('distanceBand', () => {
  test('tepi band', () => {
    assert.equal(distanceBand(0), '< 1 km');
    assert.equal(distanceBand(0.999), '< 1 km');
    assert.equal(distanceBand(1), '1–3 km');
    assert.equal(distanceBand(2.999), '1–3 km');
    assert.equal(distanceBand(3), '3–5 km');
    assert.equal(distanceBand(5), '5–10 km');
    assert.equal(distanceBand(10), '5–10 km');
    assert.equal(distanceBand(10.001), null);
    assert.equal(distanceBand(-1), null);
    assert.equal(distanceBand(Number.NaN), null);
  });

  test('isDistanceBand hanya menerima empat band', () => {
    assert.equal(isDistanceBand('1–3 km'), true);
    assert.equal(isDistanceBand('1-3 km'), false);
    assert.equal(isDistanceBand('2 km'), false);
    assert.equal(isDistanceBand(undefined), false);
  });

  test('distanceKm masuk akal', () => {
    assert.ok(Math.abs(distanceKm(viewerPos, north(5)) - 5) < 0.01);
  });
});

describe('snapToAreaCell', () => {
  test('anchor di sel yang sama menghasilkan titik yang sama persis', () => {
    const a = snapToAreaCell({ lat: -6.2011, lng: 106.8412 });
    const b = snapToAreaCell({ lat: -6.2099, lng: 106.8488 });
    assert.deepEqual(a, b);
    assert.deepEqual(a, { lat: -6.205, lng: 106.845, row: -621, col: 10684, cell: '-621_10684' });
  });

  test('titik area tidak lebih dari ±0,8 km dari anchor', () => {
    const anchor = { lat: -6.20001, lng: 106.84001 };
    assert.ok(distanceKm(anchor, snapToAreaCell(anchor)) < 0.8);
  });
});

describe('discoverListings', () => {
  test('urut band, lalu terbaru, lalu id', () => {
    const results = discoverListings({
      viewer,
      listings: [
        listing('c', { area: north(4), publishedAtMs: 9000 }),
        listing('b', { area: north(0.2), publishedAtMs: 1000 }),
        listing('a', { area: north(0.3), publishedAtMs: 1000 }),
        listing('d', { area: north(0.4), publishedAtMs: 5000 }),
      ],
    });
    assert.deepEqual(results.map((r) => r.listing.id), ['d', 'a', 'b', 'c']);
    assert.deepEqual(results.map((r) => r.band), ['< 1 km', '< 1 km', '< 1 km', '3–5 km']);
  });

  test('menyaring milik sendiri, tidak aktif, kategori asing, dan di luar 10 km', () => {
    const results = discoverListings({
      viewer,
      listings: [
        listing('mine', { sellerId: 'me' }),
        listing('sold', { status: 'sold' }),
        listing('held', { status: 'held' }),
        listing('alien', { category: 'Clothing' }),
        listing('far', { area: north(10.5) }),
        listing('ok'),
      ],
    });
    assert.deepEqual(results.map((r) => r.listing.id), ['ok']);
  });

  test('filter kategori', () => {
    const listings = [listing('a'), listing('b', { category: 'buku' })];
    assert.deepEqual(
      discoverListings({ viewer, listings, category: 'buku' }).map((r) => r.listing.id),
      ['b'],
    );
  });

  test('kosong untuk viewer belum terverifikasi atau tanpa lokasi', () => {
    assert.deepEqual(discoverListings({ viewer: { ...viewer, verified: false }, listings: [listing('a')] }), []);
    assert.deepEqual(discoverListings({ viewer: { ...viewer, position: null }, listings: [listing('a')] }), []);
  });

  test('rentang lintang query mencakup radius penuh', () => {
    const range = latitudeRange(viewerPos);
    assert.ok(range.min < north(-10).lat && range.max > north(10).lat);
  });
});

describe('groupBySeller dan areaMarkers', () => {
  const cell = snapToAreaCell(north(0.5));
  const results = discoverListings({
    viewer,
    listings: [
      listing('a1', { sellerId: 'rani', area: cell, publishedAtMs: 3 }),
      listing('a2', { sellerId: 'rani', area: cell, publishedAtMs: 2 }),
      listing('b1', { sellerId: 'budi', area: cell, publishedAtMs: 1 }),
      listing('c1', { sellerId: 'citra', area: north(6) }),
    ],
  });

  test('satu baris per seller, urutan dari hasil pertama', () => {
    const groups = groupBySeller(results);
    assert.deepEqual(groups.map((g) => [g.sellerId, g.results.length, g.band]), [
      ['rani', 2, '< 1 km'],
      ['budi', 1, '< 1 km'],
      ['citra', 1, '5–10 km'],
    ]);
  });

  test('seller di sel yang sama digabung jadi grup', () => {
    const markers = areaMarkers(groupBySeller(results));
    assert.equal(markers.length, 2);
    const group = markers.find((m) => m.kind === 'group');
    assert.deepEqual(group.sellerIds, ['rani', 'budi']);
    assert.equal(group.sellerCount, 2);
    const single = markers.find((m) => m.kind === 'seller');
    assert.equal(single.sellerId, 'citra');
    assert.equal(single.listingCount, 1);
  });
});

describe('lain-lain', () => {
  test('classifyDiscoveryOutcome', () => {
    const base = { location: 'valid', discoverySucceeded: true, category: 'semua', resultCount: 0 };
    assert.deepEqual(classifyDiscoveryOutcome({ ...base, location: 'denied', discoverySucceeded: false }), {
      kind: 'location-denied',
    });
    assert.deepEqual(classifyDiscoveryOutcome({ ...base, discoverySucceeded: false }), { kind: 'discovery-failure' });
    assert.deepEqual(classifyDiscoveryOutcome({ ...base, category: 'buku' }), {
      kind: 'category-empty',
      category: 'buku',
    });
    assert.deepEqual(classifyDiscoveryOutcome(base), { kind: 'nearby-empty' });
    assert.deepEqual(classifyDiscoveryOutcome({ ...base, resultCount: 3 }), { kind: 'results', resultCount: 3 });
  });

  test('sellerInitials dan formatPriceShort', () => {
    assert.equal(sellerInitials('Rani W.'), 'RW');
    assert.equal(sellerInitials('  bayu  '), 'B');
    assert.equal(formatPriceShort(120_000), 'Rp120rb');
    assert.equal(formatPriceShort(1_250_000), 'Rp1,2jt');
    assert.equal(formatPriceShort(500), 'Rp500');
  });
});
