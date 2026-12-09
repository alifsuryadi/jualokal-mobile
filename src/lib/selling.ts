import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  runTransaction,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';

import { slotQuota } from '@/domain/tier';
import { auth, db } from './firebase';
import { settleMyOrders, statsOf, strikeOf } from './tier';
import type { CurrentMember } from './member';
import { HOLD_MS } from '@/domain/checkout';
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
  /** Kuota barang aktif: tier (5/10/20) + slot tambahan berbayar. */
  slotQuota: number;
  extraSlots: number;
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
  /** Pembeli sedang checkout (hold masih berlaku menurut jam HP). */
  inCheckout: boolean;
};

/** Lapak milik sendiri, atau `null` kalau belum aktivasi. */
export function fetchMyLapak(): Promise<MyLapak | null> {
  return withTimeout(
    (async () => {
      const uid = requireUid();
      const [snap, profile] = await Promise.all([
        getDocFromServer(doc(db, 'lapak', uid)),
        getDocFromServer(doc(db, 'member_profiles', uid)),
      ]);
      if (!snap.exists()) return null;
      const data = snap.data();
      const extraSlots = (data.extra_slots as number | undefined) ?? 0;
      return {
        publicName: data.public_name as string,
        activeListingCount: (data.active_listing_count as number | undefined) ?? 0,
        slotQuota: slotQuota(statsOf(profile.data()), extraSlots),
        extraSlots,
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
            inCheckout:
              Boolean(data.hold_buyer_id) &&
              ((data.hold_started_at as Timestamp | undefined)?.toMillis() ?? 0) + HOLD_MS > Date.now(),
          };
        })
        .sort((a, b) => b.publishedAtMs - a.publishedAtMs);
    })(),
  );
}

export type EncodedPhoto = { data: string };

/**
 * Pasang listing: 3–5 foto + listing + counter slot. Transaksi membaca angka slot terbaru dulu,
 * karena penjualan oleh pembeli juga mengubah counter (angka di layar bisa sudah basi).
 */
export function publishListing(input: {
  lapak: MyLapak;
  listing: ValidListing;
  photos: EncodedPhoto[];
  thumb: string;
}): Promise<string> {
  const uid = requireUid();
  const listingId = doc(collection(db, 'listings')).id;
  const lapakRef = doc(db, 'lapak', uid);
  return withTimeout(
    // Strike yang belum diproses dicatat dulu (rules menolak pasang barang selama masih tertunda).
    settleMyOrders()
      .catch(() => 0)
      .then(() =>
        runTransaction(db, async (tx) => {
          const [lapak, profile] = await Promise.all([tx.get(lapakRef), tx.get(doc(db, 'member_profiles', uid))]);
          const strike = strikeOf(profile.data(), Date.now());
          if (strike.suspended || strike.pending) throw new SuspendedError(strike.suspendedUntilMs);
          const count = (lapak.data()?.active_listing_count as number | undefined) ?? 0;
          const quota = slotQuota(statsOf(profile.data()), (lapak.data()?.extra_slots as number | undefined) ?? 0);
          if (count >= quota) throw new SlotError();
          const now = serverTimestamp();
          input.photos.forEach((photo, index) => {
            tx.set(
              doc(db, 'listing_photos', photoDocId(listingId, index)),
              photoDoc({ listingId, sellerId: uid, index, data: photo.data }, now),
            );
          });
          tx.set(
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
          tx.update(lapakRef, slotChange(count, listingId, 1, now));
        }),
      ),
  ).then(() => listingId);
}

/** Beli dan jual dibekukan (strike keandalan kedua dalam 30 hari), atau strike belum tercatat. */
export class SuspendedError extends Error {
  constructor(readonly untilMs: number | null) {
    super('Beli dan jual sedang dibekukan.');
    this.name = 'SuspendedError';
  }
}

export class SlotError extends Error {
  constructor() {
    super('Semua slot sudah terpakai.');
    this.name = 'SlotError';
  }
}

export class HeldError extends Error {
  constructor() {
    super('Barang sedang di-checkout pembeli.');
    this.name = 'HeldError';
  }
}

/** Tarik listing dari etalase; slotnya kembali. Ditolak selama pembeli sedang checkout. */
export function withdrawListing(listingId: string): Promise<void> {
  const uid = requireUid();
  const lapakRef = doc(db, 'lapak', uid);
  const listingRef = doc(db, 'listings', listingId);
  return withTimeout(
    runTransaction(db, async (tx) => {
      const [lapak, listing] = await Promise.all([tx.get(lapakRef), tx.get(listingRef)]);
      const data = listing.data() as { hold_buyer_id?: string | null; hold_started_at?: Timestamp | null } | undefined;
      const started = data?.hold_started_at?.toMillis() ?? null;
      if (data?.hold_buyer_id && started !== null && started + HOLD_MS > Date.now()) throw new HeldError();
      const count = (lapak.data()?.active_listing_count as number | undefined) ?? 0;
      tx.update(listingRef, { status: 'withdrawn' });
      tx.update(lapakRef, slotChange(count, listingId, -1, serverTimestamp()));
    }),
  );
}

/** Satu foto penuh untuk layar detail (data URI JPEG), atau `null` kalau tidak ada. */
export async function fetchListingPhoto(listingId: string, index: number): Promise<string | null> {
  const snap = await withTimeout(getDocFromServer(doc(db, 'listing_photos', photoDocId(listingId, index))));
  const data = snap.exists() ? (snap.data().data as string) : null;
  return data ? `data:image/jpeg;base64,${data}` : null;
}
