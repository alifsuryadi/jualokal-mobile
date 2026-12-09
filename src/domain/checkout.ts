/**
 * Aturan checkout, TypeScript murni (dipakai app, uji, dan disalin persis ke firestore.rules).
 *
 * Keputusan 2026-11-29 (MOBILE_PLAN §7): hold 5 menit, biaya layanan 2% ditanggung pembeli,
 * pembayaran simulasi, batas serah terima selesai 7 hari sejak pembayaran berhasil.
 *
 * Waktu selalu dari server: `hold_started_at` dan `paid_at` ditulis sebagai serverTimestamp,
 * batasnya dihitung dari situ (di rules dan di app), jadi jam HP yang salah tidak mengubah
 * siapa yang boleh membayar.
 */

export const HOLD_MS = 5 * 60 * 1000;
/** Batas serah terima selesai: 7 hari setelah pembayaran (sama dengan website). */
export const HANDOVER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Biaya layanan 2%, dibulatkan ke rupiah terdekat (setengah ke atas) dengan bilangan bulat:
 * floor((harga × 2 + 50) / 100). Rumus yang sama dipakai di rules, jadi tidak ada beda
 * pembulatan antara app dan server.
 */
export function serviceFee(priceIdr: number): number {
  return Math.floor((priceIdr * 2 + 50) / 100);
}

export function orderTotal(priceIdr: number): number {
  return priceIdr + serviceFee(priceIdr);
}

export type HoldInfo = { buyerId: string | null; startedAtMs: number | null };

export type Claimability =
  | { kind: 'available' }
  | { kind: 'held-by-viewer'; expiresAtMs: number }
  | { kind: 'held-by-other'; expiresAtMs: number }
  | { kind: 'sold' }
  | { kind: 'own-listing' }
  | { kind: 'unavailable' };

/** Bisa dibeli atau tidak, dari sudut pandang viewer. Hold kedaluwarsa = tersedia lagi. */
export function claimability(input: {
  status: string;
  sellerId: string;
  viewerId: string;
  hold: HoldInfo;
  nowMs: number;
}): Claimability {
  if (input.status === 'sold') return { kind: 'sold' };
  if (input.status !== 'active') return { kind: 'unavailable' };
  if (input.sellerId === input.viewerId) return { kind: 'own-listing' };
  const { buyerId, startedAtMs } = input.hold;
  if (buyerId && startedAtMs !== null) {
    const expiresAtMs = startedAtMs + HOLD_MS;
    if (expiresAtMs > input.nowMs) {
      return buyerId === input.viewerId ? { kind: 'held-by-viewer', expiresAtMs } : { kind: 'held-by-other', expiresAtMs };
    }
  }
  return { kind: 'available' };
}

/** "04:59" untuk sisa waktu hold; tidak pernah negatif. */
export function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function handoverDeadlineMs(paidAtMs: number): number {
  return paidAtMs + HANDOVER_WINDOW_MS;
}

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "Sen, 2 Des 18.30" (jam lokal HP, format 24 jam). */
export function formatDeadline(ms: number): string {
  const d = new Date(ms);
  const time = `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${time}`;
}

/** "2 hari 5 jam" / "5 jam 12 menit" / "Lewat batas". */
export function formatRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return 'Lewat batas';
  const minutes = Math.floor(remainingMs / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} hari ${hours} jam`;
  if (hours > 0) return `${hours} jam ${mins} menit`;
  return `${mins} menit`;
}

// ---------------------------------------------------------------------------
// Pembentuk dokumen (harus cocok persis dengan firestore.rules)

export function holdChange(buyerId: string, now: unknown) {
  return { hold_buyer_id: buyerId, hold_started_at: now };
}

export function holdRelease() {
  return { hold_buyer_id: null, hold_started_at: null };
}

export type OrderSnapshot = {
  listingId: string;
  buyerId: string;
  sellerId: string;
  title: string;
  priceIdr: number;
  category: string;
  condition: string;
  /** Purchase Snapshot: cacat, kelengkapan, dan ukuran dari listing saat dibayar (boleh kosong). */
  defects: string | null;
  included: string | null;
  size: string | null;
  /** Jumlah foto asli di `listing_photos` (0 untuk data seed). */
  photoCount: number;
  thumb: string | null;
  photoKeys: string[];
  sellerPublicName: string;
  buyerPublicName: string;
};

export function orderDoc(s: OrderSnapshot, now: unknown) {
  return {
    order_id: s.listingId,
    listing_id: s.listingId,
    buyer_id: s.buyerId,
    seller_id: s.sellerId,
    title: s.title,
    price_idr: s.priceIdr,
    fee_idr: serviceFee(s.priceIdr),
    total_idr: orderTotal(s.priceIdr),
    category: s.category,
    condition: s.condition,
    defects: s.defects,
    included: s.included,
    size: s.size,
    photo_count: s.photoCount,
    thumb: s.thumb,
    photo_keys: s.photoKeys,
    seller_public_name: s.sellerPublicName,
    buyer_public_name: s.buyerPublicName,
    status: 'paid',
    escrow: 'held_simulated',
    paid_at: now,
  };
}
