/**
 * Aturan discovery Jualokal, TypeScript murni (tanpa React, Expo, atau Firebase) supaya bisa
 * dipakai app, skrip seed, dan uji `node --test`.
 *
 * Diadaptasi dari `jualokal/src/discovery.ts` (web, dev @ 2ab8ee1) dengan keputusan tim
 * 2026-11-28 (MOBILE_PLAN §2 dan §7):
 * - Radius 10 km (web: 2 km), empat Distance Band dari DESIGN.md.
 * - Paket Spark: tidak ada server yang menghitung jarak dari Home Anchor. Setiap lapak punya
 *   **titik area publik** = Home Anchor yang dibulatkan ke grid ±1 km (`snapToAreaCell`).
 *   Pembulatan ini membuang informasi, jadi titik asli tidak bisa dihitung balik. Offset
 *   penanda versi web sengaja tidak dipakai: offset yang dihitung dari data publik bisa
 *   dikurangkan lagi.
 * - Jarak hanya dipakai untuk memilih band dan menyaring radius. Jarak persis tidak pernah
 *   ditampilkan dan tidak dipakai untuk mengurutkan.
 * - Kategori disimpan sebagai id stabil; label Indonesia ada di sini, bukan di data.
 *
 * Kode ini dipakai app, skrip seed, dan uji `node --test` (Node menjalankan file .ts langsung),
 * jadi tetap TypeScript yang bisa di-strip: tanpa enum, tanpa import.
 */

export const CATEGORIES = [
  { id: 'pakaian', label: 'Pakaian' },
  { id: 'aksesori', label: 'Aksesori' },
  { id: 'elektronik_kecil', label: 'Elektronik kecil' },
  { id: 'buku', label: 'Buku' },
  { id: 'mainan', label: 'Mainan' },
  { id: 'hobi', label: 'Perlengkapan hobi' },
  { id: 'rumah_tangga', label: 'Perlengkapan rumah' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
export type CategoryFilter = CategoryId | 'semua';

export function isCategoryId(value: string): value is CategoryId {
  return CATEGORIES.some((category) => category.id === value);
}

export function categoryLabel(id: CategoryId): string {
  return CATEGORIES.find((category) => category.id === id)?.label ?? id;
}

export const CONDITIONS = [
  { id: 'seperti_baru', label: 'Seperti baru' },
  { id: 'sangat_baik', label: 'Sangat baik' },
  { id: 'baik', label: 'Baik' },
  { id: 'cukup', label: 'Cukup' },
] as const;

export type ConditionId = (typeof CONDITIONS)[number]['id'];

export function conditionLabel(id: string): string {
  return CONDITIONS.find((condition) => condition.id === id)?.label ?? '';
}

// ---------------------------------------------------------------------------
// Jarak dan band

export const DISCOVERY_RADIUS_KM = 10;

export const DISTANCE_BANDS = ['< 1 km', '1–3 km', '3–5 km', '5–10 km'] as const;
export type DistanceBand = (typeof DISTANCE_BANDS)[number];

export function isDistanceBand(value: unknown): value is DistanceBand {
  return typeof value === 'string' && (DISTANCE_BANDS as readonly string[]).includes(value);
}

/** Band untuk jarak dalam km; `null` kalau di luar radius discovery. */
export function distanceBand(distanceKm: number): DistanceBand | null {
  if (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > DISCOVERY_RADIUS_KM) return null;
  if (distanceKm < 1) return '< 1 km';
  if (distanceKm < 3) return '1–3 km';
  if (distanceKm < 5) return '3–5 km';
  return '5–10 km';
}

export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;
const toRad = (degrees: number) => (degrees * Math.PI) / 180;

/** Jarak lingkaran besar (haversine) dalam km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Rentang lintang untuk query Firestore (satu filter rentang). Bujur dan radius disaring
 * di app. Ditambah satu sel grid supaya titik area di tepi radius tidak terlewat.
 */
export function latitudeRange(center: LatLng, radiusKm = DISCOVERY_RADIUS_KM) {
  const delta = radiusKm / 111.32 + AREA_CELL_DEG;
  return { min: center.lat - delta, max: center.lat + delta };
}

// ---------------------------------------------------------------------------
// Titik area publik

/** Ukuran sel grid: 0,01° ≈ 1,1 km di sekitar khatulistiwa (Indonesia). */
export const AREA_CELL_DEG = 0.01;

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * Titik area publik untuk sebuah Home Anchor: tengah sel grid 0,01° tempat anchor berada.
 * Semua anchor di sel yang sama menghasilkan titik yang sama persis, jadi titik ini tidak
 * membocorkan posisi di dalam sel. Ini satu-satunya lokasi seller yang boleh disimpan di
 * dokumen publik.
 */
export function snapToAreaCell(anchor: LatLng): LatLng & { row: number; col: number; cell: string } {
  const row = Math.floor(anchor.lat / AREA_CELL_DEG);
  const col = Math.floor(anchor.lng / AREA_CELL_DEG);
  return {
    lat: round6((row + 0.5) * AREA_CELL_DEG),
    lng: round6((col + 0.5) * AREA_CELL_DEG),
    row,
    col,
    cell: `${row}_${col}`,
  };
}

// ---------------------------------------------------------------------------
// Discovery

export type DiscoveryListing = {
  id: string;
  sellerId: string;
  category: string;
  status: string;
  area: LatLng;
  publishedAtMs: number;
};

export type DiscoveryResult<L extends DiscoveryListing = DiscoveryListing> = {
  listing: L;
  category: CategoryId;
  band: DistanceBand;
};

type DiscoverInput<L extends DiscoveryListing> = {
  viewer: { id: string; verified: boolean; position: LatLng | null };
  listings: readonly L[];
  category?: CategoryFilter;
};

const bandRank = (band: DistanceBand) => DISTANCE_BANDS.indexOf(band);

/**
 * Listing yang boleh dilihat viewer, urut band terdekat, lalu terbaru, lalu id.
 * Hanya listing aktif, kategori resmi, bukan milik viewer sendiri, dalam 10 km.
 */
export function discoverListings<L extends DiscoveryListing>({
  viewer,
  listings,
  category = 'semua',
}: DiscoverInput<L>): DiscoveryResult<L>[] {
  const position = viewer.position;
  if (!viewer.verified || position === null) return [];

  const results: DiscoveryResult<L>[] = [];
  for (const listing of listings) {
    if (listing.status !== 'active' || listing.sellerId === viewer.id) continue;
    if (!isCategoryId(listing.category)) continue;
    if (category !== 'semua' && listing.category !== category) continue;
    const band = distanceBand(distanceKm(position, listing.area));
    if (band === null) continue;
    results.push({ listing, category: listing.category, band });
  }

  return results.sort((left, right) => {
    const byBand = bandRank(left.band) - bandRank(right.band);
    if (byBand !== 0) return byBand;
    const byNewest = right.listing.publishedAtMs - left.listing.publishedAtMs;
    if (byNewest !== 0) return byNewest;
    return left.listing.id < right.listing.id ? -1 : left.listing.id > right.listing.id ? 1 : 0;
  });
}

export type LapakGroup<L extends DiscoveryListing = DiscoveryListing> = {
  sellerId: string;
  band: DistanceBand;
  results: DiscoveryResult<L>[];
};

/**
 * Mengelompokkan hasil per seller untuk baris lapak di Beranda. Urutan baris mengikuti hasil
 * pertama tiap seller (jadi tetap band, lalu terbaru); urutan barang di dalam baris juga.
 */
export function groupBySeller<L extends DiscoveryListing>(results: readonly DiscoveryResult<L>[]): LapakGroup<L>[] {
  const groups = new Map<string, LapakGroup<L>>();
  for (const result of results) {
    const group = groups.get(result.listing.sellerId);
    if (group) group.results.push(result);
    else groups.set(result.listing.sellerId, { sellerId: result.listing.sellerId, band: result.band, results: [result] });
  }
  return [...groups.values()];
}

export type AreaMarker =
  | { kind: 'seller'; key: string; area: LatLng; sellerId: string; listingCount: number }
  | { kind: 'group'; key: string; area: LatLng; sellerIds: string[]; sellerCount: number };

/**
 * Penanda peta per titik area. Seller di sel yang sama punya titik yang sama persis, jadi
 * digabung menjadi Seller Marker Group (DESIGN.md › The Area Not Address Rule).
 */
export function areaMarkers(groups: readonly LapakGroup[]): AreaMarker[] {
  const byArea = new Map<string, { area: LatLng; sellers: { id: string; count: number }[] }>();
  for (const group of groups) {
    const area = group.results[0].listing.area;
    const key = `${area.lat},${area.lng}`;
    const entry = byArea.get(key) ?? { area, sellers: [] };
    entry.sellers.push({ id: group.sellerId, count: group.results.length });
    byArea.set(key, entry);
  }
  return [...byArea.entries()].map(([key, { area, sellers }]) =>
    sellers.length === 1
      ? { kind: 'seller', key, area, sellerId: sellers[0].id, listingCount: sellers[0].count }
      : { kind: 'group', key, area, sellerIds: sellers.map((s) => s.id), sellerCount: sellers.length },
  );
}

// ---------------------------------------------------------------------------
// Status layar

export type DiscoveryOutcome =
  | { kind: 'location-denied' }
  | { kind: 'location-unavailable' }
  | { kind: 'discovery-failure' }
  | { kind: 'category-empty'; category: CategoryId }
  | { kind: 'nearby-empty' }
  | { kind: 'results'; resultCount: number };

/**
 * Sama dengan web: masalah lokasi menang atas hasil discovery, discovery yang gagal tidak
 * pernah dianggap kosong, dan kosong karena filter beda dengan kosong di sekitar.
 */
export function classifyDiscoveryOutcome(input: {
  location: 'valid' | 'denied' | 'unavailable';
  discoverySucceeded: boolean;
  category: CategoryFilter;
  resultCount: number;
}): DiscoveryOutcome {
  if (input.location === 'denied') return { kind: 'location-denied' };
  if (input.location === 'unavailable') return { kind: 'location-unavailable' };
  if (!input.discoverySucceeded) return { kind: 'discovery-failure' };
  if (input.resultCount > 0) return { kind: 'results', resultCount: input.resultCount };
  if (input.category !== 'semua') return { kind: 'category-empty', category: input.category };
  return { kind: 'nearby-empty' };
}

/** "Rani W." → "RW". Sama dengan web. */
export function sellerInitials(publicName: string): string {
  return publicName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.replace(/[^\p{L}\p{N}]/gu, '').charAt(0))
    .join('')
    .toUpperCase();
}

/** Rp120.000 → "Rp120rb" untuk tag di rail; harga penuh untuk layar detail. */
export function formatPriceShort(priceIdr: number): string {
  if (priceIdr >= 1_000_000) {
    const juta = Math.floor(priceIdr / 100_000) / 10;
    return `Rp${String(juta).replace('.', ',')}jt`;
  }
  if (priceIdr >= 1_000) return `Rp${Math.floor(priceIdr / 1_000)}rb`;
  return `Rp${priceIdr}`;
}
