import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import type { CurrentMember } from './member';
import { orderProgress, type OrderProgress } from './orderProgress';
import { formatDeadline, HOLD_MS, holdChange, holdRelease, orderDoc } from '@/domain/checkout';
import { publicNameOf, slotChange } from '@/domain/selling';
import { purchaseCountChange, tierOf } from '@/domain/tier';
import { effectivePurchaseLimit, settleMyOrders, statsOf, strikeOf } from './tier';

/**
 * Checkout: hold 5 menit, lepas hold, dan bayar simulasi (paket Spark, dijaga firestore.rules).
 * Semua waktu dari server; hitung mundur dihitung dari `hold_started_at` yang dibaca balik.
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

export class CheckoutError extends Error {
  constructor(
    readonly reason: 'held-by-other' | 'sold' | 'unavailable' | 'own-listing' | 'expired' | 'limit' | 'suspended',
    message: string,
  ) {
    super(message);
    this.name = 'CheckoutError';
  }
}

type ListingData = {
  seller_id: string;
  status: string;
  title: string;
  price_idr: number;
  category: string;
  condition: string;
  thumb?: string;
  photo_keys?: string[];
  photo_count?: number;
  defects?: string | null;
  included?: string | null;
  size?: string | null;
  hold_buyer_id?: string | null;
  hold_started_at?: Timestamp | null;
};

/**
 * Sama dengan rules: strike yang belum diproses atau pembekuan menahan checkout; selama strike
 * aktif batas beli kembali ke tier terbawah.
 */
function checkPurchaseAllowed(profile: Parameters<typeof strikeOf>[0], active: number): void {
  const strike = strikeOf(profile, Date.now());
  if (strike.suspended || strike.pending) {
    throw new CheckoutError(
      'suspended',
      strike.suspended && strike.suspendedUntilMs !== null
        ? `Beli dan jual dibekukan sampai ${formatDeadline(strike.suspendedUntilMs)}.`
        : 'Ada strike yang belum tercatat di akunmu.',
    );
  }
  const stats = statsOf(profile);
  const limit = effectivePurchaseLimit(stats, strike);
  if (active >= limit) {
    throw new CheckoutError(
      'limit',
      strike.active
        ? `Selama strike keandalan aktif, kamu boleh punya ${limit} pembelian berjalan sekaligus.`
        : `Tier ${tierOf(stats).label} boleh punya ${limit} pembelian berjalan sekaligus.`,
    );
  }
}

const startedMs = (data: ListingData) => data.hold_started_at?.toMillis() ?? null;

/**
 * Menahan listing untuk viewer (atau melanjutkan hold miliknya yang masih berlaku).
 * Mengembalikan waktu kedaluwarsa menurut jam server.
 */
export function startHold(listingId: string): Promise<{ expiresAtMs: number }> {
  return withTimeout(
    (async () => {
      const uid = requireUid();
      const ref = doc(db, 'listings', listingId);
      const profileRef = doc(db, 'member_profiles', uid);
      // Pesanan yang sudah berakhir dihitung dulu, supaya batas pembelian aktif tidak basi.
      await settleMyOrders();
      await runTransaction(db, async (tx) => {
        const [snap, profile] = await Promise.all([tx.get(ref), tx.get(profileRef)]);
        if (!snap.exists()) throw new CheckoutError('unavailable', 'Barang tidak tersedia.');
        const data = snap.data() as ListingData;
        if (data.status === 'sold') throw new CheckoutError('sold', 'Barang sudah terjual.');
        if (data.status !== 'active') throw new CheckoutError('unavailable', 'Barang tidak tersedia.');
        if (data.seller_id === uid) throw new CheckoutError('own-listing', 'Ini barangmu sendiri.');
        const started = startedMs(data);
        // Jam HP hanya dipakai untuk menebak; rules yang memutuskan dengan jam server.
        const live = data.hold_buyer_id && started !== null && started + HOLD_MS > Date.now();
        if (live && data.hold_buyer_id === uid) return; // lanjutkan hold sendiri
        if (live) throw new CheckoutError('held-by-other', 'Sedang di-checkout pembeli lain.');
        const p = profile.data() as { active_purchase_count?: number } | undefined;
        checkPurchaseAllowed(profile.data(), p?.active_purchase_count ?? 0);
        tx.update(ref, holdChange(uid, serverTimestamp()));
      });
      const after = (await getDocFromServer(ref)).data() as ListingData;
      const started = startedMs(after);
      if (after.hold_buyer_id !== uid || started === null) {
        throw new CheckoutError('held-by-other', 'Sedang di-checkout pembeli lain.');
      }
      return { expiresAtMs: started + HOLD_MS };
    })(),
  );
}

/** Melepas hold saat pembeli keluar dari checkout. Gagal pun tidak apa-apa: hold kedaluwarsa sendiri. */
export async function releaseHold(listingId: string): Promise<void> {
  try {
    await withTimeout(updateDoc(doc(db, 'listings', listingId), holdRelease()));
  } catch {
    // Diabaikan: hold yang tidak dilepas berakhir sendiri dalam 5 menit.
  }
}

/**
 * Bayar simulasi: pesanan + listing terjual + slot seller berkurang, dalam satu transaksi
 * yang membaca listing dan lapak dulu (angka slot selalu terbaru). Kalau koneksi putus di
 * tengah, dokumen pesanan dibaca ulang dulu sebelum menyatakan gagal.
 */
export async function paySimulated(listingId: string, member: CurrentMember): Promise<void> {
  if (!member.identityVerified) throw new CheckoutError('unavailable', 'Belum terverifikasi.');
  const uid = requireUid();
  const buyerName = publicNameOf(member.publicFirstName, member.publicLastInitial);
  const listingRef = doc(db, 'listings', listingId);
  const orderRef = doc(db, 'orders', listingId);

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(listingRef);
        if (!snap.exists()) throw new CheckoutError('unavailable', 'Barang tidak tersedia.');
        const data = snap.data() as ListingData;
        if (data.status === 'sold') throw new CheckoutError('sold', 'Barang sudah terjual.');
        const started = startedMs(data);
        if (data.hold_buyer_id !== uid || started === null || started + HOLD_MS <= Date.now()) {
          throw new CheckoutError('expired', 'Waktu checkout habis.');
        }
        const lapakRef = doc(db, 'lapak', data.seller_id);
        const profileRef = doc(db, 'member_profiles', uid);
        const [lapak, profile] = await Promise.all([tx.get(lapakRef), tx.get(profileRef)]);
        const active = (profile.data()?.active_purchase_count as number | undefined) ?? 0;
        checkPurchaseAllowed(profile.data(), active);
        const lapakData = lapak.data() as { public_name: string; active_listing_count: number };
        tx.set(
          orderRef,
          orderDoc(
            {
              listingId,
              buyerId: uid,
              sellerId: data.seller_id,
              title: data.title,
              priceIdr: data.price_idr,
              category: data.category,
              condition: data.condition,
              defects: data.defects ?? null,
              included: data.included ?? null,
              size: data.size ?? null,
              photoCount: data.photo_count ?? 0,
              thumb: data.thumb ?? null,
              photoKeys: data.photo_keys ?? [],
              sellerPublicName: lapakData.public_name,
              buyerPublicName: buyerName,
            },
            serverTimestamp(),
          ),
        );
        tx.update(listingRef, { status: 'sold' });
        tx.update(lapakRef, slotChange(lapakData.active_listing_count, listingId, -1, serverTimestamp()));
        // Pembelian aktif +1 (rules menolak bila melewati batas tier).
        tx.update(profileRef, purchaseCountChange(active, listingId, serverTimestamp()));
      }),
    );
  } catch (error) {
    if (error instanceof CheckoutError) throw error;
    // Tulisannya mungkin sudah sampai sebelum koneksi putus.
    const order = await getDocFromServer(orderRef).catch(() => null);
    if (order?.exists() && order.data().buyer_id === uid) return;
    throw error;
  }
}

export type Order = {
  id: string;
  role: 'buyer' | 'seller';
  title: string;
  priceIdr: number;
  feeIdr: number;
  totalIdr: number;
  thumb: string | null;
  photoKeys: string[];
  sellerPublicName: string;
  buyerPublicName: string;
  status: string;
  paidAtMs: number;
} & OrderProgress;

function toOrder(id: string, data: Record<string, unknown>, role: Order['role']): Order {
  return {
    id,
    role,
    title: data.title as string,
    priceIdr: data.price_idr as number,
    feeIdr: data.fee_idr as number,
    totalIdr: data.total_idr as number,
    thumb: (data.thumb as string | null) ?? null,
    photoKeys: (data.photo_keys as string[] | undefined) ?? [],
    sellerPublicName: data.seller_public_name as string,
    buyerPublicName: data.buyer_public_name as string,
    status: data.status as string,
    paidAtMs: (data.paid_at as Timestamp | undefined)?.toMillis() ?? 0,
    ...orderProgress(data),
  };
}

/** Pembelian dan penjualan milik sendiri, terbaru dulu. */
export function fetchMyOrders(): Promise<{ purchases: Order[]; sales: Order[] }> {
  return withTimeout(
    (async () => {
      const uid = requireUid();
      // Rules bukan filter: query wajib memakai buyer_id atau seller_id == uid.
      const [bought, sold] = await Promise.all([
        getDocsFromServer(query(collection(db, 'orders'), where('buyer_id', '==', uid))),
        getDocsFromServer(query(collection(db, 'orders'), where('seller_id', '==', uid))),
      ]);
      const byNewest = (a: Order, b: Order) => b.paidAtMs - a.paidAtMs;
      return {
        purchases: bought.docs.map((d) => toOrder(d.id, d.data(), 'buyer')).sort(byNewest),
        sales: sold.docs.map((d) => toOrder(d.id, d.data(), 'seller')).sort(byNewest),
      };
    })(),
  );
}

/** Satu pesanan (untuk layar berhasil bayar), atau `null`. */
export async function fetchOrder(orderId: string): Promise<Order | null> {
  const uid = requireUid();
  const snap = await withTimeout(getDocFromServer(doc(db, 'orders', orderId)));
  if (!snap.exists()) return null;
  const data = snap.data();
  return toOrder(snap.id, data, data.buyer_id === uid ? 'buyer' : 'seller');
}
