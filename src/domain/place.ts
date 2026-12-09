/**
 * Cari tempat bertemu: mengubah hasil geocoder Photon (OSM) menjadi pilihan tempat yang boleh
 * dipakai sebagai titik serah terima. TypeScript murni (tanpa import) supaya bisa diuji
 * `node --test`.
 *
 * Batas jarak mengikuti website (titik umum paling jauh 2 km) dan Firestore rules. Rules tidak
 * punya fungsi kosinus, jadi jarak dihitung datar: (Δlat² + Δlng²) × 111,32² ≤ 2². Di
 * Indonesia (dekat khatulistiwa) hasilnya sedikit lebih ketat dari jarak sebenarnya. App
 * memakai rumus yang sama dengan sedikit cadangan supaya titik yang tampil pasti diterima.
 */

export type PlacePoint = { lat: number; lng: number };

export type Place = {
  id: string;
  /** Nama tempat seperti di OSM, mis. "Indomaret Haji Ten". */
  name: string;
  /** Jenis tempat dalam bahasa Indonesia (mis. "Halte"), atau null kalau tidak dikenal. */
  kind: string | null;
  /** Jalan, kecamatan, kota (yang tersedia). */
  detail: string;
  lat: number;
  lng: number;
};

/** Jarak maksimum titik serah terima dari titik area publik lapak (rules). */
export const PLACE_RANGE_KM = 2;
export const KM_PER_DEG = 111.32;
/** Cadangan di app supaya titik di tepi tidak ditolak rules karena pembulatan. */
const APP_RANGE_KM = 1.98;
/** Setengah sisi kotak pencarian (derajat), sekitar 2 km. */
export const PLACE_RANGE_DEG = Math.round((PLACE_RANGE_KM / KM_PER_DEG) * 1e5) / 1e5;

/** Panjang minimum kata kunci sebelum mencari. */
export const PLACE_QUERY_MIN = 3;

/** Sama dengan maxLength kolom "Nama tempat". */
export const PLACE_NAME_MAX = 80;

/** Kotak pencarian di sekitar area lapak: [minLng, minLat, maxLng, maxLat]. */
export function placeSearchBox(area: PlacePoint): [number, number, number, number] {
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return [
    round(area.lng - PLACE_RANGE_DEG),
    round(area.lat - PLACE_RANGE_DEG),
    round(area.lng + PLACE_RANGE_DEG),
    round(area.lat + PLACE_RANGE_DEG),
  ];
}

/** Jarak datar (km) seperti hitungan rules; di Indonesia sedikit lebih besar dari jarak asli. */
export function flatDistanceKm(area: PlacePoint, point: PlacePoint): number {
  return Math.hypot(point.lat - area.lat, point.lng - area.lng) * KM_PER_DEG;
}

export function withinPlaceRange(area: PlacePoint, point: PlacePoint): boolean {
  return flatDistanceKm(area, point) <= APP_RANGE_KM;
}

/** Jenis tempat OSM (`osm_value`) yang umum dipakai untuk bertemu, dalam bahasa Indonesia. */
const KINDS: Record<string, string> = {
  bus_stop: 'Halte',
  bus_station: 'Terminal',
  stop: 'Stasiun',
  station: 'Stasiun',
  halt: 'Stasiun',
  convenience: 'Minimarket',
  supermarket: 'Supermarket',
  mall: 'Mal',
  marketplace: 'Pasar',
  park: 'Taman',
  post_office: 'Kantor pos',
  bank: 'Bank',
  atm: 'ATM',
  fuel: 'SPBU',
  pharmacy: 'Apotek',
  cafe: 'Kafe',
  restaurant: 'Rumah makan',
  fast_food: 'Rumah makan',
  place_of_worship: 'Tempat ibadah',
  police: 'Kantor polisi',
  hospital: 'Rumah sakit',
  school: 'Sekolah',
  university: 'Kampus',
  library: 'Perpustakaan',
  townhall: 'Kantor pemerintahan',
  monument: 'Monumen',
  memorial: 'Monumen',
  attraction: 'Tempat wisata',
};

/** Baris kedua di daftar hasil: jenis tempat lalu alamat singkat. */
export function placeSubtitle(place: Place): string {
  return [place.kind, place.detail].filter(Boolean).join(', ');
}

/**
 * Bukan titik bertemu: ruas jalan (terlalu panjang) dan wilayah (kelurahan, kecamatan, kota),
 * yang titiknya hanya pusat wilayah. Halte, stasiun, dan terminal tetap lolos.
 */
const NOT_A_SPOT = new Set(['street', 'district', 'locality', 'city', 'county', 'state', 'country']);
const NOT_A_SPOT_VALUES = new Set(['motorway_junction']);

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Ubah respons GeoJSON Photon menjadi daftar tempat: hanya yang bernama (alamat rumah tanpa
 * nama dibuang), bukan ruas jalan atau wilayah, dan berada dalam jangkauan area lapak. Duplikat (nama dan
 * detail sama) disatukan.
 */
export function parsePhotonPlaces(json: unknown, area: PlacePoint): Place[] {
  const features = (json as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const feature of features) {
    const props = (feature?.properties ?? {}) as Record<string, unknown>;
    const coords = feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || typeof coords[0] !== 'number' || typeof coords[1] !== 'number') continue;
    const name = text(props.name);
    if (!name) continue;
    if (NOT_A_SPOT.has(text(props.type)) || NOT_A_SPOT_VALUES.has(text(props.osm_value))) continue;
    if (props.osm_key === 'boundary') continue;
    if (props.osm_key === 'place' && props.osm_value === 'house') continue;
    const point = { lat: coords[1], lng: coords[0] };
    if (!withinPlaceRange(area, point)) continue;
    const parts = [text(props.street), text(props.district), text(props.city)].filter(
      (part, i, all) => part && part !== name && all.indexOf(part) === i,
    );
    const detail = parts.join(', ');
    const key = `${name.toLowerCase()}|${detail.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = KINDS[text(props.osm_value)] ?? null;
    places.push({
      id: `${text(props.osm_type)}${String(props.osm_id ?? places.length)}`,
      name,
      kind,
      detail,
      ...point,
    });
  }
  return places;
}

/**
 * Isi otomatis kolom "Nama tempat": nama, ditambah jalan kalau ada (mis. "Indomaret Haji Ten,
 * Jl. H. Ten Raya"), supaya pembeli tahu cabang yang mana. Dipotong ke 80 karakter.
 */
export function placePointName(place: Place): string {
  const street = place.detail.split(', ')[0] ?? '';
  const looksLikeStreet = /^(jl\.?|jalan|gg\.?|gang)\s/i.test(street);
  const full =
    looksLikeStreet && !place.name.toLowerCase().includes(street.toLowerCase())
      ? `${place.name}, ${street}`
      : place.name;
  return full.length > PLACE_NAME_MAX ? full.slice(0, PLACE_NAME_MAX).trimEnd() : full;
}
