import { collection, documentId, getDocsFromServer, query, where, type Timestamp } from 'firebase/firestore';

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

type ListingDoc = {
  seller_id: string;
  title: string;
  category: string;
  condition: string;
  price_idr: number;
  photo_keys?: string[];
  status: string;
  published_at: Timestamp;
  area_lat: number;
  area_lng: number;
};

type LapakDoc = {
  seller_id: string;
  public_name: string;
  successful_handover_count: number;
  transaction_partner_count: number;
};

const TIMEOUT_MS = 10_000;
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

  const listings = snapshot.docs.map((docSnap): NearbyListing => {
    const data = docSnap.data() as ListingDoc;
    return {
      id: docSnap.id,
      sellerId: data.seller_id,
      category: data.category,
      status: data.status,
      area: { lat: data.area_lat, lng: data.area_lng },
      publishedAtMs: data.published_at?.toMillis() ?? 0,
      title: data.title,
      conditionId: data.condition,
      priceIdr: data.price_idr,
      photoKeys: data.photo_keys ?? [],
    };
  });

  const sellerIds = [...new Set(listings.map((listing) => listing.sellerId))];
  const lapakById = new Map<string, Lapak>();
  for (let i = 0; i < sellerIds.length; i += IN_CHUNK) {
    const chunk = sellerIds.slice(i, i + IN_CHUNK);
    const lapakSnap = await getDocsFromServer(query(collection(db, 'lapak'), where(documentId(), 'in', chunk)));
    for (const docSnap of lapakSnap.docs) {
      const data = docSnap.data() as LapakDoc;
      lapakById.set(docSnap.id, {
        id: docSnap.id,
        publicName: data.public_name,
        successfulHandoverCount: data.successful_handover_count ?? 0,
        transactionPartnerCount: data.transaction_partner_count ?? 0,
      });
    }
  }

  // Listing tanpa lapak publik (data tidak konsisten) tidak ditampilkan.
  return { listings: listings.filter((listing) => lapakById.has(listing.sellerId)), lapakById };
}

export function fetchNearby(position: LatLng): Promise<NearbyData> {
  return withTimeout(loadNearby(position));
}
