import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import type { CurrentMember } from './member';
import { snapToAreaCell, type LatLng } from '@/domain/discovery';
import {
  anchorDoc,
  lapakDoc,
  listingDoc,
  photoDoc,
  photoDocId,
  publicNameOf,
  slotChange,
  type ValidListing,
} from '@/domain/selling';

/**
 * Data jual untuk seller sendiri (paket Spark: tulis langsung, dijaga `firestore.rules`).
 * Semua penulisan memakai pembentuk dokumen dari `src/domain/selling.ts`, yang juga dipakai
 * uji rules, dan dikirim dalam satu batch supaya counter slot dan listing selalu sejalan.
 */

const TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'deadline-exceeded' })), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw Object.assign(new Error('Sesi tidak ditemukan.'), { code: 'unauthenticated' });
  return uid;
}

export type MyLapak = {
  publicName: string;
  activeListingCount: number;
  area: { lat: number; lng: number };
};

export type MyListing = {
  id: string;
  title: string;
  priceIdr: number;
  status: string;
  publishedAtMs: number;
  thumb: string | null;
  photoKeys: string[];
};

/** Lapak milik sendiri, atau `null` kalau belum aktivasi. */
export function fetchMyLapak(): Promise<MyLapak | null> {
  return withTimeout(
    (async () => {
      const snap = await getDocFromServer(doc(db, 'lapak', requireUid()));
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        publicName: data.public_name as string,
        activeListingCount: (data.active_listing_count as number | undefined) ?? 0,
        area: { lat: data.area_lat as number, lng: data.area_lng as number },
      };
    })(),
  );
}

/**
 * Aktivasi seller: titik awal privat + lapak publik di tengah sel ±1 km, satu batch.
 * Titik awal tidak pernah ditulis ke dokumen yang bisa dibaca orang lain.
 */
export function activateSeller(anchor: LatLng, member: CurrentMember): Promise<void> {
  if (!member.identityVerified) return Promise.reject(new Error('Belum terverifikasi.'));
  const uid = requireUid();
  const batch = writeBatch(db);
  batch.set(doc(db, 'seller_anchors', uid), anchorDoc(anchor, serverTimestamp()));
  batch.set(
    doc(db, 'lapak', uid),
    lapakDoc(
      {
        sellerId: uid,
        publicName: publicNameOf(member.publicFirstName, member.publicLastInitial),
        successfulHandoverCount: member.successfulHandoverCount,
        transactionPartnerCount: member.transactionPartnerCount,
        area: snapToAreaCell(anchor),
      },
      serverTimestamp(),
    ),
  );
  return withTimeout(batch.commit());
}

export function fetchMyListings(): Promise<MyListing[]> {
  return withTimeout(
    (async () => {
      // Rules bukan filter: query milik sendiri wajib memakai `seller_id == uid`.
      const snap = await getDocsFromServer(query(collection(db, 'listings'), where('seller_id', '==', requireUid())));
      return snap.docs
        .map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            title: data.title as string,
            priceIdr: data.price_idr as number,
            status: data.status as string,
            publishedAtMs: (data.published_at as Timestamp | undefined)?.toMillis() ?? 0,
            thumb: (data.thumb as string | undefined) ?? null,
            photoKeys: (data.photo_keys as string[] | undefined) ?? [],
          };
        })
        .sort((a, b) => b.publishedAtMs - a.publishedAtMs);
    })(),
  );
}

export type EncodedPhoto = { data: string };

/** Pasang listing: 3–5 foto + listing + counter slot, satu batch. */
export function publishListing(input: {
  lapak: MyLapak;
  listing: ValidListing;
  photos: EncodedPhoto[];
  thumb: string;
}): Promise<string> {
  const uid = requireUid();
  const listingId = doc(collection(db, 'listings')).id;
  const now = serverTimestamp();
  const batch = writeBatch(db);
  input.photos.forEach((photo, index) => {
    batch.set(
      doc(db, 'listing_photos', photoDocId(listingId, index)),
      photoDoc({ listingId, sellerId: uid, index, data: photo.data }, now),
    );
  });
  batch.set(
    doc(db, 'listings', listingId),
    listingDoc(
      {
        listingId,
        sellerId: uid,
        listing: input.listing,
        photoCount: input.photos.length,
        thumb: input.thumb,
        area: input.lapak.area,
      },
      now,
    ),
  );
  batch.update(doc(db, 'lapak', uid), slotChange(input.lapak.activeListingCount, listingId, 1, now));
  return withTimeout(batch.commit()).then(() => listingId);
}

/** Tarik listing dari etalase; slotnya kembali. */
export function withdrawListing(listingId: string, activeListingCount: number): Promise<void> {
  const uid = requireUid();
  const batch = writeBatch(db);
  batch.update(doc(db, 'listings', listingId), { status: 'withdrawn' });
  batch.update(doc(db, 'lapak', uid), slotChange(activeListingCount, listingId, -1, serverTimestamp()));
  return withTimeout(batch.commit());
}

/** Satu foto penuh untuk layar detail (data URI JPEG), atau `null` kalau tidak ada. */
export async function fetchListingPhoto(listingId: string, index: number): Promise<string | null> {
  const snap = await withTimeout(getDocFromServer(doc(db, 'listing_photos', photoDocId(listingId, index))));
  const data = snap.exists() ? (snap.data().data as string) : null;
  return data ? `data:image/jpeg;base64,${data}` : null;
}
