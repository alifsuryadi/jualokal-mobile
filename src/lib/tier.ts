import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import { handoverDeadlineMs } from '@/domain/checkout';
import { strikeSettlementFields, strikeStatus, type StrikeStatus, type TimeLike } from '@/domain/ending';
import {
  extraSlotChange,
  FINAL_ORDER_STATUSES,
  lapakStatsSync,
  MAX_EXTRA_SLOTS,
  nextTierOf,
  purchaseLimit,
  purchaseReleaseChange,
  RELEASE_MARK,
  settledMark,
  settlementChange,
  slotPurchaseDoc,
  slotPurchaseDocId,
  slotQuota,
  tierOf,
  type MemberStats,
} from '@/domain/tier';

/**
 * Tier, pembelian aktif, dan slot (paket Spark, dijaga firestore.rules). Setiap anggota hanya
 * menulis profilnya sendiri: setelah pesanan berakhir, profil di-"settle" bersama penanda di
 * pesanan, satu pesanan per transaksi, berurutan (satu dokumen profil).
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

type ProfileData = {
  successful_handover_count?: number;
  partner_ids?: string[];
  active_purchase_count?: number;
  strike_pending?: number;
  strike_count?: number;
  last_strike_at?: Timestamp | null;
  suspended_until?: Timestamp | null;
};

/** Status strike dari profil (field lama tanpa strike = bersih). */
export function strikeOf(data: ProfileData | undefined, nowMs: number): StrikeStatus {
  return strikeStatus(
    {
      strikePending: data?.strike_pending ?? 0,
      lastStrikeAtMs: data?.last_strike_at?.toMillis() ?? null,
      suspendedUntilMs: data?.suspended_until?.toMillis() ?? null,
    },
    nowMs,
  );
}

/** Batas beli efektif: kembali ke tier terbawah selama strike aktif (sama dengan rules). */
export function effectivePurchaseLimit(stats: MemberStats, strike: StrikeStatus): number {
  return strike.active ? tierOf({ handovers: 0, partners: 0 }).purchaseLimit : purchaseLimit(stats);
}

export function statsOf(data: ProfileData | undefined): MemberStats {
  return { handovers: data?.successful_handover_count ?? 0, partners: data?.partner_ids?.length ?? 0 };
}

export type MyTier = {
  stats: MemberStats;
  tier: ReturnType<typeof tierOf>;
  next: ReturnType<typeof nextTierOf>;
  activePurchaseCount: number;
  purchaseLimit: number;
  strike: StrikeStatus;
  /** `null` kalau belum membuka lapak. */
  lapak: { activeListingCount: number; extraSlots: number; slotQuota: number } | null;
};

export function fetchMyTier(): Promise<MyTier> {
  return withTimeout(
    (async () => {
      const uid = requireUid();
      const [profile, lapak] = await Promise.all([
        getDocFromServer(doc(db, 'member_profiles', uid)),
        getDocFromServer(doc(db, 'lapak', uid)),
      ]);
      const data = profile.data() as ProfileData | undefined;
      const stats = statsOf(data);
      const extraSlots = (lapak.data()?.extra_slots as number | undefined) ?? 0;
      const strike = strikeOf(data, Date.now());
      return {
        stats,
        tier: tierOf(stats),
        next: nextTierOf(stats),
        activePurchaseCount: data?.active_purchase_count ?? 0,
        purchaseLimit: effectivePurchaseLimit(stats, strike),
        strike,
        lapak: lapak.exists()
          ? {
              activeListingCount: (lapak.data().active_listing_count as number | undefined) ?? 0,
              extraSlots,
              slotQuota: slotQuota(stats, extraSlots),
            }
          : null,
      };
    })(),
  );
}

type OrderData = {
  buyer_id: string;
  seller_id: string;
  status: string;
  paid_at?: Timestamp;
  settled_buyer?: boolean;
  settled_seller?: boolean;
  released_buyer?: boolean;
  strike_party?: 'buyer' | 'seller' | null;
  ended_at?: Timestamp;
};

const isFinal = (status: string) => (FINAL_ORDER_STATUSES as readonly string[]).includes(status);

/**
 * Settle semua pesanan milikku yang sudah berakhir tapi belum dihitung untuk peranku.
 * Mengembalikan jumlah pesanan yang di-settle. Dipanggil saat Pesanan/Akun dibuka, sebelum
 * checkout, dan setelah penjual menyelesaikan atau menjawab klaim.
 */
export async function settleMyOrders(): Promise<number> {
  const uid = requireUid();
  const [bought, sold] = await withTimeout(
    Promise.all([
      getDocsFromServer(query(collection(db, 'orders'), where('buyer_id', '==', uid))),
      getDocsFromServer(query(collection(db, 'orders'), where('seller_id', '==', uid))),
    ]),
  );
  const pending = [
    ...bought.docs
      .filter((d) => isFinal(d.data().status) && d.data().settled_buyer !== true)
      .map((d) => ({ id: d.id, role: 'buyer' as const })),
    // Penjual hanya perlu settle pesanan yang selesai, atau yang memberinya strike
    // (refund/ditinjau/batal tanpa strike tidak mengubah angkanya).
    ...sold.docs
      .filter(
        (d) =>
          (d.data().status === 'completed' || (isFinal(d.data().status) && d.data().strike_party === 'seller')) &&
          d.data().settled_seller !== true,
      )
      .map((d) => ({ id: d.id, role: 'seller' as const })),
  ];
  for (const item of pending) await settleOrder(item.id, item.role);
  return pending.length;
}

async function settleOrder(orderId: string, role: 'buyer' | 'seller'): Promise<void> {
  const uid = requireUid();
  const profileRef = doc(db, 'member_profiles', uid);
  const orderRef = doc(db, 'orders', orderId);
  const lapakRef = doc(db, 'lapak', uid);
  await withTimeout(
    runTransaction(db, async (tx) => {
      const [profile, order, lapak] = await Promise.all([tx.get(profileRef), tx.get(orderRef), tx.get(lapakRef)]);
      const o = order.data() as OrderData | undefined;
      if (!o || !isFinal(o.status) || o[`settled_${role}`] === true) return;
      const p = profile.data() as ProfileData | undefined;
      const change = settlementChange(
        {
          role,
          status: o.status,
          otherId: role === 'buyer' ? o.seller_id : o.buyer_id,
          orderId,
          released: o.released_buyer === true,
          profile: {
            activePurchaseCount: p?.active_purchase_count ?? 0,
            successfulHandoverCount: p?.successful_handover_count ?? 0,
            partnerIds: p?.partner_ids ?? [],
          },
        },
        serverTimestamp(),
      );
      // Strike pesanan ini milikku: diproses sekarang (waktu strike = saat pesanan berakhir).
      const strike =
        o.strike_party === role && o.ended_at
          ? strikeSettlementFields(
              {
                strikePending: p?.strike_pending ?? 0,
                strikeCount: p?.strike_count ?? 0,
                lastStrikeAt: p?.last_strike_at ?? null,
                suspendedUntil: p?.suspended_until ?? null,
              },
              o.ended_at,
            )
          : null;
      tx.update(
        profileRef,
        strike
          ? {
              ...change,
              ...strike,
              last_strike_at: toTimestamp(strike.last_strike_at),
              suspended_until: strike.suspended_until ? toTimestamp(strike.suspended_until) : null,
            }
          : change,
      );
      tx.update(orderRef, settledMark(role));
      // Trust Summary di lapak ikut angka profil terbaru (rules membaca profil sesudah batch).
      if (lapak.exists() && o.status === 'completed') {
        tx.update(
          lapakRef,
          lapakStatsSync(
            { successfulHandoverCount: change.successful_handover_count, partnerCount: change.transaction_partner_count },
            serverTimestamp(),
          ),
        );
      }
    }),
  );
}

function toTimestamp(t: TimeLike): Timestamp {
  return new Timestamp(t.seconds, t.nanoseconds);
}

/** Pesanan pembelian yang macet lewat batas 3 hari dan masih dihitung sebagai pembelian aktif. */
export function canReleasePurchase(order: { status: string; paidAtMs: number; released: boolean }, nowMs: number) {
  return (
    (order.status === 'paid' || order.status === 'mismatch_claimed') &&
    !order.released &&
    nowMs > handoverDeadlineMs(order.paidAtMs)
  );
}

export function releaseStuckPurchase(orderId: string): Promise<void> {
  const uid = requireUid();
  const profileRef = doc(db, 'member_profiles', uid);
  const orderRef = doc(db, 'orders', orderId);
  return withTimeout(
    runTransaction(db, async (tx) => {
      const [profile, order] = await Promise.all([tx.get(profileRef), tx.get(orderRef)]);
      const o = order.data() as OrderData | undefined;
      if (!o || o.buyer_id !== uid || o.released_buyer === true) return;
      const active = (profile.data() as ProfileData | undefined)?.active_purchase_count ?? 0;
      tx.update(profileRef, purchaseReleaseChange(active, orderId, serverTimestamp()));
      tx.update(orderRef, RELEASE_MARK);
    }),
  );
}

export class ExtraSlotLimitError extends Error {
  constructor() {
    super(`Slot tambahan sudah maksimal (${MAX_EXTRA_SLOTS}).`);
    this.name = 'ExtraSlotLimitError';
  }
}

/** Beli 1 slot tambahan permanen (Rp5.000, simulasi): bukti pembayaran + lapak, satu transaksi. */
export function buyExtraSlot(): Promise<number> {
  const uid = requireUid();
  const lapakRef = doc(db, 'lapak', uid);
  return withTimeout(
    runTransaction(db, async (tx) => {
      const lapak = await tx.get(lapakRef);
      if (!lapak.exists()) throw new Error('Lapak belum dibuka.');
      const extra = (lapak.data().extra_slots as number | undefined) ?? 0;
      if (extra >= MAX_EXTRA_SLOTS) throw new ExtraSlotLimitError();
      const index = extra + 1;
      tx.set(doc(db, 'slot_purchases', slotPurchaseDocId(uid, index)), slotPurchaseDoc(uid, index, serverTimestamp()));
      tx.update(lapakRef, extraSlotChange(extra, serverTimestamp()));
      return index;
    }),
  );
}
