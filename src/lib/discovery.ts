import {
  collection,
  doc,
  documentId,
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';

import { db } from './firebase';
import { latitudeRange, type DiscoveryListing, type LatLng } from '@/domain/discovery';

/**
 * Membaca listing aktif dan lapak publik di sekitar posisi viewer (paket Spark: query
 * langsung ke Firestore, aturan baca dijaga `firestore.rules`).
 *
 * Posisi viewer hanya dipakai di memori untuk rentang query dan band. Posisi tidak
 * ditulis ke Firestore, tidak disimpan, dan tidak di-log.
 */

export type NearbyListing = DiscoveryListing & {
  title: string;
  conditionId: string;
  priceIdr: number;
  photoKeys: string[];
  /** Thumbnail base64 untuk listing dengan foto asli; `null` untuk data seed (sketsa). */
  thumb: string | null;
  /** Jumlah foto asli di `listing_photos`; 0 untuk data seed. */
  photoCount: number;
};

export type Lapak = {
  id: string;
  publicName: string;
  successfulHandoverCount: number;
  transactionPartnerCount: number;
};

export type NearbyData = {
  listings: NearbyListing[];
  lapakById: Map<string, Lapak>;
};

export type ListingDetail = NearbyListing & {
  defects: string | null;
  included: string | null;
  size: string | null;
  holdBuyerId: string | null;
  holdStartedAtMs: number | null;
};

export type DetailResult = { kind: 'found'; listing: ListingDetail; lapak: Lapak } | { kind: 'unavailable' };

type ListingDoc = {
  seller_id: string;
  title: string;
  category: string;
  condition: string;
  price_idr: number;
  photo_keys?: string[];
  photo_count?: number;
  thumb?: string;
  status: string;
  published_at: Timestamp;
  area_lat: number;
  area_lng: number;
  defects?: string | null;
  included?: string | null;
  size?: string | null;
  hold_buyer_id?: string | null;
  hold_started_at?: Timestamp | null;
};

type LapakDoc = {
  seller_id: string;
  public_name: string;
  successful_handover_count: number;
  transaction_partner_count: number;
};

const TIMEOUT_MS = 10_000;

function toNearbyListing(id: string, data: ListingDoc): NearbyListing {
  return {
    id,
    sellerId: data.seller_id,
    category: data.category,
    status: data.status,
    area: { lat: data.area_lat, lng: data.area_lng },
    publishedAtMs: data.published_at?.toMillis() ?? 0,
    title: data.title,
    conditionId: data.condition,
    priceIdr: data.price_idr,
    photoKeys: data.photo_keys ?? [],
    thumb: data.thumb ?? null,
    photoCount: data.photo_count ?? 0,
  };
}

function toLapak(id: string, data: LapakDoc): Lapak {
  return {
    id,
    publicName: data.public_name,
    successfulHandoverCount: data.successful_handover_count ?? 0,
    transactionPartnerCount: data.transaction_partner_count ?? 0,
  };
}
/** Batas operator `in` Firestore. */
const IN_CHUNK = 30;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'deadline-exceeded' })), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function loadNearby(position: LatLng): Promise<NearbyData> {
  const range = latitudeRange(position);
  // Rules bukan filter: `status == 'active'` wajib ada supaya query diizinkan.
  const snapshot = await getDocsFromServer(
    query(
      collection(db, 'listings'),
      where('status', '==', 'active'),
      where('area_lat', '>=', range.min),
      where('area_lat', '<=', range.max),
    ),
  );

  const listings = snapshot.docs.map((docSnap) => toNearbyListing(docSnap.id, docSnap.data() as ListingDoc));

  const sellerIds = [...new Set(listings.map((listing) => listing.sellerId))];
  const lapakById = new Map<string, Lapak>();
  for (let i = 0; i < sellerIds.length; i += IN_CHUNK) {
    const chunk = sellerIds.slice(i, i + IN_CHUNK);
    const lapakSnap = await getDocsFromServer(query(collection(db, 'lapak'), where(documentId(), 'in', chunk)));
    for (const docSnap of lapakSnap.docs) {
      lapakById.set(docSnap.id, toLapak(docSnap.id, docSnap.data() as LapakDoc));
    }
  }

  // Listing tanpa lapak publik (data tidak konsisten) tidak ditampilkan.
  return { listings: listings.filter((listing) => lapakById.has(listing.sellerId)), lapakById };
}

export function fetchNearby(position: LatLng): Promise<NearbyData> {
  return withTimeout(loadNearby(position));
}

/**
 * Detail satu listing untuk layar barang. Dibaca ulang dari server supaya status terbaru
 * (mis. sudah terjual) terlihat. Listing yang tidak aktif milik orang lain ditolak rules,
 * jadi `permission-denied` diperlakukan sama dengan tidak ada: "tidak tersedia".
 */
export function fetchListingDetail(listingId: string): Promise<DetailResult> {
  return withTimeout(
    (async (): Promise<DetailResult> => {
      try {
        const snap = await getDocFromServer(doc(db, 'listings', listingId));
        if (!snap.exists()) return { kind: 'unavailable' };
        const data = snap.data() as ListingDoc;
        if (data.status !== 'active') return { kind: 'unavailable' };
        const lapakSnap = await getDocFromServer(doc(db, 'lapak', data.seller_id));
        if (!lapakSnap.exists()) return { kind: 'unavailable' };
        return {
          kind: 'found',
          listing: {
            ...toNearbyListing(snap.id, data),
            defects: data.defects ?? null,
            included: data.included ?? null,
            size: data.size ?? null,
            holdBuyerId: data.hold_buyer_id ?? null,
            holdStartedAtMs: data.hold_started_at?.toMillis() ?? null,
          },
          lapak: toLapak(lapakSnap.id, lapakSnap.data() as LapakDoc),
        };
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'permission-denied') {
          return { kind: 'unavailable' };
        }
        throw error;
      }
    })(),
  );
}
