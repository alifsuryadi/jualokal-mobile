/**
 * Tier anggota dan slot (diputuskan 2026-11-29, MOBILE_PLAN §7):
 *
 * - Satu tier per anggota, dihitung dari serah terima yang selesai sebagai pembeli maupun
 *   penjual: Basic → Verified (3 serah terima dengan ≥ 3 orang berbeda) → Trusted (10 serah
 *   terima dengan ≥ 5 orang berbeda). Syarat orang berbeda mencegah dua akun saling menaikkan.
 * - Tier menentukan kuota barang aktif (5 / 10 / 20) dan batas pembelian aktif (1 / 3 / 5).
 * - Slot tambahan permanen Rp5.000 per slot, maksimal +5 per penjual (pembayaran simulasi).
 *
 * Tanpa server: tiap anggota memperbarui profilnya sendiri ("settle") setelah pesanan berakhir,
 * dan menandai pesanan `settled_buyer` / `settled_seller` dalam batch yang sama supaya satu
 * pesanan tidak bisa dihitung dua kali. Rules memeriksa setiap angka terhadap pesanan itu.
 * Builder di sini dipakai app dan tes rules supaya bentuk dokumennya sama.
 */

export type Tier = 'basic' | 'verified' | 'trusted';

export const TIERS: readonly {
  id: Tier;
  label: string;
  minHandovers: number;
  minPartners: number;
  slotQuota: number;
  purchaseLimit: number;
}[] = [
  { id: 'basic', label: 'Basic', minHandovers: 0, minPartners: 0, slotQuota: 5, purchaseLimit: 1 },
  { id: 'verified', label: 'Verified', minHandovers: 3, minPartners: 3, slotQuota: 10, purchaseLimit: 3 },
  { id: 'trusted', label: 'Trusted', minHandovers: 10, minPartners: 5, slotQuota: 20, purchaseLimit: 5 },
];

export const EXTRA_SLOT_PRICE_IDR = 5000;
export const MAX_EXTRA_SLOTS = 5;

/** Status pesanan yang sudah berakhir dan boleh di-settle (tiga terakhir: src/domain/ending.ts). */
export const FINAL_ORDER_STATUSES = ['completed', 'refunded', 'disputed', 'cancelled', 'no_show', 'expired'] as const;

export type MemberStats = { handovers: number; partners: number };

export function tierOf(stats: MemberStats) {
  let current = TIERS[0];
  for (const tier of TIERS) {
    if (stats.handovers >= tier.minHandovers && stats.partners >= tier.minPartners) current = tier;
  }
  return current;
}

export function nextTierOf(stats: MemberStats) {
  const index = TIERS.findIndex((t) => t.id === tierOf(stats).id);
  return TIERS[index + 1] ?? null;
}

/** "beli 3 barang sekaligus, pasang 10 barang" (keuntungan satu tier). */
export function tierBenefits(t: (typeof TIERS)[number]): string {
  return `beli ${t.purchaseLimit} barang sekaligus, pasang ${t.slotQuota} barang`;
}

/** Kalimat syarat yang tersisa menuju tier `t`; dipakai tangga tier di Akun dan tiket selesai. */
export function tierRemainingCopy(stats: MemberStats, t: (typeof TIERS)[number]): string {
  const needHandovers = Math.max(0, t.minHandovers - stats.handovers);
  const needPartners = Math.max(0, t.minPartners - stats.partners);
  if (needHandovers > 0 && needPartners > 0) {
    return `Selesaikan ${needHandovers} serah terima lagi, dengan ${needPartners} orang yang belum pernah bertransaksi denganmu.`;
  }
  if (needHandovers > 0) return `Selesaikan ${needHandovers} serah terima lagi.`;
  return `Serah terima dengan ${needPartners} orang yang belum pernah bertransaksi denganmu.`;
}

export function slotQuota(stats: MemberStats, extraSlots: number): number {
  return tierOf(stats).slotQuota + extraSlots;
}

export function purchaseLimit(stats: MemberStats): number {
  return tierOf(stats).purchaseLimit;
}

export function tierLabel(id: Tier): string {
  return TIERS.find((t) => t.id === id)?.label ?? 'Basic';
}

/** Perubahan profil pembeli saat membayar (dalam transaksi yang sama dengan pesanan). */
export function purchaseCountChange(activeBefore: number, orderId: string, now: unknown) {
  return { active_purchase_count: activeBefore + 1, last_order_id: orderId, updated_at: now };
}

export type ProfileCounts = {
  activePurchaseCount: number;
  successfulHandoverCount: number;
  partnerIds: string[];
};

/**
 * Perubahan profil saat satu pesanan yang berakhir di-settle oleh salah satu pihaknya.
 * Pembeli: pembelian aktif berkurang (tidak di bawah 0). Selesai: +1 serah terima dan
 * pihak lain masuk daftar partner (jumlah partner = ukuran daftar).
 */
export function settlementChange(
  input: {
    role: 'buyer' | 'seller';
    status: string;
    otherId: string;
    orderId: string;
    /** Pembeli sudah melepas pesanan ini dari hitungan (lewat batas 3 hari): jangan dikurangi lagi. */
    released: boolean;
    profile: ProfileCounts;
  },
  now: unknown,
) {
  const { profile } = input;
  const completed = input.status === 'completed';
  const partnerIds =
    completed && !profile.partnerIds.includes(input.otherId) ? [...profile.partnerIds, input.otherId] : profile.partnerIds;
  return {
    active_purchase_count:
      input.role === 'buyer' && !input.released
        ? Math.max(0, profile.activePurchaseCount - 1)
        : profile.activePurchaseCount,
    successful_handover_count: profile.successfulHandoverCount + (completed ? 1 : 0),
    partner_ids: partnerIds,
    transaction_partner_count: partnerIds.length,
    last_order_id: input.orderId,
    updated_at: now,
  };
}

/** Pembeli melepas pesanan macet (lewat batas 3 hari, tanpa serah terima) dari hitungan. */
export function purchaseReleaseChange(activeBefore: number, orderId: string, now: unknown) {
  return { active_purchase_count: Math.max(0, activeBefore - 1), last_order_id: orderId, updated_at: now };
}

export const RELEASE_MARK = { released_buyer: true } as const;

export function settledMark(role: 'buyer' | 'seller') {
  return { [`settled_${role}`]: true };
}

/** Lapak menyalin angka serah terima dari profil pemiliknya (Trust Summary publik). */
export function lapakStatsSync(profile: { successfulHandoverCount: number; partnerCount: number }, now: unknown) {
  return {
    successful_handover_count: profile.successfulHandoverCount,
    transaction_partner_count: profile.partnerCount,
    updated_at: now,
  };
}

export function slotPurchaseDocId(sellerId: string, index: number): string {
  return `${sellerId}_${index}`;
}

/** Bukti pembelian slot ke-`index` (1–5), pembayaran simulasi. */
export function slotPurchaseDoc(sellerId: string, index: number, now: unknown) {
  return {
    seller_id: sellerId,
    index,
    price_idr: EXTRA_SLOT_PRICE_IDR,
    status: 'paid_simulated',
    created_at: now,
  };
}

export function extraSlotChange(extraBefore: number, now: unknown) {
  return { extra_slots: extraBefore + 1, updated_at: now };
}
