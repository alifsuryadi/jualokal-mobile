// Uji cari tempat (src/domain/place.ts) tanpa jaringan.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  parsePhotonPlaces,
  placePointName,
  flatDistanceKm,
  placeSearchBox,
  placeSubtitle,
  PLACE_RANGE_DEG,
  withinPlaceRange,
} from '../src/domain/place.ts';

const AREA = { lat: -6.19, lng: 106.89 };

function feature(props, lng, lat) {
  return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [lng, lat] } };
}

describe('jangkauan dari area lapak', () => {
  test('kotak pencarian sekitar 2 km (±0,01797°)', () => {
    assert.equal(PLACE_RANGE_DEG, 0.01797);
    assert.deepEqual(placeSearchBox(AREA), [106.87203, -6.20797, 106.90797, -6.17203]);
  });

  test('titik dalam 2 km (hitungan datar seperti rules) diterima, di luar ditolak', () => {
    assert.equal(withinPlaceRange(AREA, { lat: -6.18, lng: 106.9 }), true); // ±1,57 km
    assert.equal(withinPlaceRange(AREA, { lat: -6.19, lng: 106.908 }), false); // 2,004 km
    assert.equal(withinPlaceRange(AREA, { lat: -6.177, lng: 106.903 }), false); // diagonal 2,05 km
    assert.ok(flatDistanceKm(AREA, { lat: -6.19, lng: 106.907 }) < 2);
  });
});

describe('parsePhotonPlaces', () => {
  const json = {
    type: 'FeatureCollection',
    features: [
      feature(
        {
          osm_type: 'N',
          osm_id: 1,
          osm_key: 'shop',
          osm_value: 'convenience',
          type: 'house',
          name: 'Indomaret Haji Ten',
          street: 'Jl. H. Ten Raya',
          district: 'Pulo Gadung',
          city: 'Jakarta Timur',
        },
        106.8798,
        -6.1891,
      ),
      // Alamat rumah tanpa nama: dibuang.
      feature(
        {
          osm_type: 'N',
          osm_id: 2,
          osm_key: 'place',
          osm_value: 'house',
          type: 'house',
          street: 'Jl. Pemuda',
          housenumber: '5',
        },
        106.88,
        -6.19,
      ),
      // Wilayah luas: dibuang.
      feature(
        { osm_type: 'R', osm_id: 3, osm_key: 'place', osm_value: 'city', type: 'city', name: 'Jakarta Timur' },
        106.9,
        -6.2,
      ),
      // Wilayah (kelurahan) dan simpang tol: dibuang.
      feature(
        { osm_type: 'R', osm_id: 8, osm_key: 'place', osm_value: 'village', type: 'district', name: 'Rawamangun' },
        106.88,
        -6.19,
      ),
      feature(
        {
          osm_type: 'R',
          osm_id: 10,
          osm_key: 'boundary',
          osm_value: 'administrative',
          type: 'other',
          name: 'Pulo Gadung',
        },
        106.9,
        -6.19,
      ),
      feature(
        {
          osm_type: 'N',
          osm_id: 11,
          osm_key: 'highway',
          osm_value: 'motorway_junction',
          type: 'house',
          name: 'Rawamangun',
        },
        106.88,
        -6.2,
      ),
      // Ruas jalan: dibuang (halte di jalan itu tetap boleh).
      feature(
        {
          osm_type: 'W',
          osm_id: 7,
          osm_key: 'highway',
          osm_value: 'primary',
          type: 'street',
          name: 'Jalan Raya Bogor',
        },
        106.87,
        -6.25,
      ),
      // Di luar jangkauan rules: dibuang.
      feature(
        {
          osm_type: 'N',
          osm_id: 4,
          osm_key: 'shop',
          osm_value: 'convenience',
          type: 'house',
          name: 'Indomaret Bekasi',
        },
        107.0,
        -6.19,
      ),
      // Duplikat nama dan detail: disatukan.
      feature(
        {
          osm_type: 'W',
          osm_id: 5,
          osm_key: 'shop',
          osm_value: 'convenience',
          type: 'house',
          name: 'Indomaret Haji Ten',
          street: 'Jl. H. Ten Raya',
          district: 'Pulo Gadung',
          city: 'Jakarta Timur',
        },
        106.8799,
        -6.1892,
      ),
      // Taman tanpa jalan; kecamatan sama dengan kota tidak diulang.
      feature(
        {
          osm_type: 'W',
          osm_id: 6,
          osm_key: 'leisure',
          osm_value: 'park',
          type: 'other',
          name: 'Taman Rawamangun',
          district: 'Pulo Gadung',
          city: 'Pulo Gadung',
        },
        106.885,
        -6.195,
      ),
    ],
  };

  test('hanya tempat bernama, bukan wilayah luas, di dalam jangkauan, tanpa duplikat', () => {
    const places = parsePhotonPlaces(json, AREA);
    assert.deepEqual(
      places.map((p) => [p.id, p.name, p.kind, p.detail]),
      [
        ['N1', 'Indomaret Haji Ten', 'Minimarket', 'Jl. H. Ten Raya, Pulo Gadung, Jakarta Timur'],
        ['W6', 'Taman Rawamangun', 'Taman', 'Pulo Gadung'],
      ],
    );
    assert.deepEqual([places[0].lat, places[0].lng], [-6.1891, 106.8798]);
    assert.equal(placeSubtitle(places[0]), 'Minimarket, Jl. H. Ten Raya, Pulo Gadung, Jakarta Timur');
  });

  test('jenis tidak dikenal: baris kedua hanya alamat', () => {
    const [place] = parsePhotonPlaces(
      {
        features: [
          feature(
            {
              osm_type: 'N',
              osm_id: 9,
              osm_key: 'amenity',
              osm_value: 'bench',
              name: 'Bangku Taman',
              district: 'Pulo Gadung',
            },
            106.89,
            -6.19,
          ),
        ],
      },
      AREA,
    );
    assert.equal(place.kind, null);
    assert.equal(placeSubtitle(place), 'Pulo Gadung');
  });

  test('respons rusak atau kosong menghasilkan daftar kosong', () => {
    assert.deepEqual(parsePhotonPlaces(null, AREA), []);
    assert.deepEqual(parsePhotonPlaces({}, AREA), []);
    assert.deepEqual(parsePhotonPlaces({ features: [{ properties: { name: 'X' } }] }, AREA), []);
  });
});

describe('placePointName', () => {
  const base = { id: 'x', kind: null, lat: 0, lng: 0 };

  test('nama ditambah jalan supaya cabangnya jelas', () => {
    assert.equal(
      placePointName({ ...base, name: 'Indomaret Haji Ten', detail: 'Jl. H. Ten Raya, Pulo Gadung' }),
      'Indomaret Haji Ten, Jl. H. Ten Raya',
    );
    assert.equal(
      placePointName({ ...base, name: 'Monas 3', detail: 'Jalan Medan Merdeka Barat, Gambir' }),
      'Monas 3, Jalan Medan Merdeka Barat',
    );
  });

  test('tanpa jalan, atau jalan sudah ada di nama: nama saja', () => {
    assert.equal(placePointName({ ...base, name: 'Monas Timur', detail: 'Gambir, Jakarta' }), 'Monas Timur');
    assert.equal(
      placePointName({ ...base, name: 'Halte Jl. Pemuda', detail: 'Jl. Pemuda, Rawamangun' }),
      'Halte Jl. Pemuda',
    );
  });

  test('dipotong ke 80 karakter', () => {
    const name = placePointName({ ...base, name: 'A'.repeat(70), detail: 'Jalan Panjang Sekali Nomor Satu' });
    assert.equal(name.length, 80);
  });
});
