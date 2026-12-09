/**
 * Pesanan berakhir tanpa serah terima: dibatalkan, salah satu pihak tidak datang (no-show),
 * atau lewat batas waktu (kedaluwarsa). Disamakan dengan website (src/handover-lifecycle.ts dan
 * src/handover-resolution.ts, commit a761731).
 *
 * Semua hasil: uang dikembalikan penuh ke pembeli (simulasi). Strike keandalan hanya untuk
 * pihak yang melewatkan langkahnya:
 * - Batal: gratis, kecuali jadwal sudah disepakati dan pembatalan terjadi mulai 4 jam sebelum
 *   jendela (termasuk sesudahnya); yang membatalkan kena strike.
 * - Tidak datang: setelah 15 menit dari awal jendela, hanya pihak yang tercatat hadir yang bisa
 *   melapor, dan hanya bila pihak lain belum hadir. Yang tidak datang kena strike.
 * - Kedaluwarsa bertahap: penjual belum mengusulkan 4 jam setelah bayar (strike penjual);
 *   belum sepakat 24 jam setelah bayar (strike pembeli, atau penjual bila permintaan waktu lain
 *   belum dijawab, tanpa strike bila permintaan itu ditolak); belum selesai 7 hari setelah
 *   bayar (strike penjual bila permintaan jadwal ulang belum dijawab, selain itu tanpa strike).
 *
 * Strike aktif 30 hari. Strike kedua yang berdekatan (< 30 hari) membekukan beli dan jual
 * selama 7 hari. Selama ada strike aktif, batas beli kembali ke tier terbawah.
 *
 * Firestore rules menghitung ulang semua aturan ini; fungsi di sini dipakai app (tombol dan
 * teks) dan tes. TypeScript murni tanpa import supaya bisa diuji `node --test`.
 */

export type Role = 'buyer' | 'seller';
export type EndKind = 'cancelled' | 'no_show' | 'expired';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Sama dengan schedule.ts; diuji agar tetap sama. */
export const PROPOSAL_DEADLINE_MS = 4 * HOUR;
export const AGREEMENT_DEADLINE_MS = DAY;
/** Sama dengan HANDOVER_WINDOW_MS (checkout.ts); diuji agar tetap sama. */
export const HANDOVER_DEADLINE_MS = 7 * DAY;
/** Pembatalan mulai 4 jam sebelum jendela = pembatalan mendadak (strike). */
export const LATE_CANCEL_MS = 4 * HOUR;
/** Laporan tidak datang baru bisa setelah 15 menit dari awal jendela. */
export const NO_SHOW_GRACE_MS = 15 * MIN;
export const STRIKE_ACTIVE_MS = 30 * DAY;
export const SUSPENSION_MS = 7 * DAY;

export const END_STATUSES: readonly EndKind[] = ['cancelled', 'no_show', 'expired'];

export type EndingOrder = {
  status: string;
  paidAtMs: number;
  scheduleStatus: string;
  startAtMs: number | null;
  buyerPresent: boolean;
  sellerPresent: boolean;
  buyerConfirmed: boolean;
  /** Permintaan jadwal ulang: 'pending' | 'approved' | 'declined', atau `null`. */
  rescheduleStatus: string | null;
};

const other = (role: Role): Role => (role === 'buyer' ? 'seller' : 'buyer');

function accepted(order: EndingOrder): order is EndingOrder & { startAtMs: number } {
  return order.scheduleStatus === 'accepted' && order.startAtMs !== null;
}

/** Batal selama pesanan berjalan dan pembeli belum menerima barang (setelah itu: klaim). */
export function canCancel(order: EndingOrder, _nowMs: number): boolean {
  return order.status === 'paid' && !order.buyerConfirmed;
}

/** Apakah membatalkan sekarang memberi strike ke yang membatalkan. */
export function isLateCancel(order: EndingOrder, nowMs: number): boolean {
  return accepted(order) && nowMs >= order.startAtMs - LATE_CANCEL_MS;
}

export function cancelStrike(order: EndingOrder, role: Role, nowMs: number): Role | null {
  return isLateCancel(order, nowMs) ? role : null;
}

/**
 * Pihak yang boleh dilaporkan tidak datang oleh `reporter`, atau `null` bila belum/tidak boleh:
 * sudah lewat 15 menit dari awal jendela, pelapor sudah hadir, pihak lain belum.
 */
export function noShowAbsent(order: EndingOrder, reporter: Role, nowMs: number): Role | null {
  if (order.status !== 'paid' || !accepted(order) || order.buyerConfirmed) return null;
  if (nowMs <= order.startAtMs + NO_SHOW_GRACE_MS) return null;
  const reporterPresent = reporter === 'buyer' ? order.buyerPresent : order.sellerPresent;
  const otherPresent = reporter === 'buyer' ? order.sellerPresent : order.buyerPresent;
  return reporterPresent && !otherPresent ? other(reporter) : null;
}

/** Batas yang berlaku untuk tahap jadwal saat ini. */
export function stageDeadlineMs(order: Pick<EndingOrder, 'paidAtMs' | 'scheduleStatus'>): number {
  switch (order.scheduleStatus) {
    case 'accepted':
      return order.paidAtMs + HANDOVER_DEADLINE_MS;
    case 'proposed':
    case 'adjustment_requested':
    case 'adjustment_declined':
      return order.paidAtMs + AGREEMENT_DEADLINE_MS;
    default:
      return order.paidAtMs + PROPOSAL_DEADLINE_MS;
  }
}

/** Kedaluwarsa: tahap jadwal saat ini lewat batasnya (pembeli yang sudah menerima barang tidak). */
export function canExpire(order: EndingOrder, nowMs: number): boolean {
  return order.status === 'paid' && !order.buyerConfirmed && nowMs > stageDeadlineMs(order);
}

export function expiryStrike(order: EndingOrder): Role | null {
  switch (order.scheduleStatus) {
    case 'accepted':
      return order.rescheduleStatus === 'pending' ? 'seller' : null;
    case 'proposed':
      return 'buyer';
    case 'adjustment_requested':
      return 'seller';
    case 'adjustment_declined':
      return null;
    default:
      return 'seller';
  }
}

/**
 * Perubahan dokumen pesanan saat berakhir. `strikeParty` dihitung app dengan fungsi di atas;
 * rules menolak bila tidak sama dengan hitungannya sendiri.
 */
export function endChange(kind: EndKind, endedBy: Role, strikeParty: Role | null, now: unknown) {
  return {
    status: kind,
    escrow: 'refunded_simulated',
    ended_by: endedBy,
    ended_at: now,
    strike_party: strikeParty,
  };
}

/** Penanda di profil pihak yang kena strike, ditulis pihak yang mengakhiri pesanan (batch sama). */
export function strikePendingChange(orderId: string, increment: unknown) {
  return { strike_pending: increment, strike_order_id: orderId };
}

/** Bentuk minimal Timestamp Firestore; dipakai supaya hitungan tidak kehilangan presisi nanodetik. */
export type TimeLike = { seconds: number; nanoseconds: number };

const toMs = (t: TimeLike) => t.seconds * 1000 + t.nanoseconds / 1e6;
const later = (a: TimeLike, b: TimeLike) => (toMs(a) >= toMs(b) ? a : b);
const plusDays = (t: TimeLike, days: number): TimeLike => ({
  seconds: t.seconds + days * 86_400,
  nanoseconds: t.nanoseconds,
});

export type StrikeProfile = {
  strikePending: number;
  strikeCount: number;
  lastStrikeAt: TimeLike | null;
  suspendedUntil: TimeLike | null;
};

/**
 * Field strike di profil saat pihak yang kena strike men-settle pesanannya. Waktu strike =
 * waktu pesanan berakhir (bukan waktu settle), dan hasilnya sama apa pun urutan dua strike
 * yang di-settle: pembekuan 7 hari dihitung dari strike yang lebih baru.
 */
export function strikeSettlementFields(profile: StrikeProfile, endedAt: TimeLike) {
  const prev = profile.lastStrikeAt;
  const lastStrikeAt = prev ? later(prev, endedAt) : endedAt;
  const close = prev !== null && Math.abs(toMs(prev) - toMs(endedAt)) < STRIKE_ACTIVE_MS;
  const candidate = plusDays(lastStrikeAt, SUSPENSION_MS / DAY);
  const suspendedUntil = close
    ? profile.suspendedUntil
      ? later(profile.suspendedUntil, candidate)
      : candidate
    : profile.suspendedUntil;
  return {
    strike_pending: Math.max(0, profile.strikePending - 1),
    strike_count: profile.strikeCount + 1,
    last_strike_at: lastStrikeAt,
    suspended_until: suspendedUntil,
  };
}

export type StrikeStatus = {
  /** Strike terakhir masih dalam 30 hari: batas beli turun ke tier terbawah. */
  active: boolean;
  activeUntilMs: number | null;
  suspended: boolean;
  suspendedUntilMs: number | null;
  /** Ada strike yang belum diproses (settle); checkout dan pasang barang menunggu ini. */
  pending: boolean;
};

export function strikeStatus(
  input: { strikePending: number; lastStrikeAtMs: number | null; suspendedUntilMs: number | null },
  nowMs: number,
): StrikeStatus {
  const activeUntilMs = input.lastStrikeAtMs === null ? null : input.lastStrikeAtMs + STRIKE_ACTIVE_MS;
  return {
    active: activeUntilMs !== null && activeUntilMs > nowMs,
    activeUntilMs,
    suspended: input.suspendedUntilMs !== null && input.suspendedUntilMs > nowMs,
    suspendedUntilMs: input.suspendedUntilMs,
    pending: input.strikePending > 0,
  };
}

/** Judul tiket untuk pesanan yang berakhir tanpa serah terima, dari sudut pandang `role`. */
export function endTitle(kind: EndKind): string {
  switch (kind) {
    case 'cancelled':
      return 'Pesanan dibatalkan';
    case 'no_show':
      return 'Serah terima tidak terjadi';
    case 'expired':
      return 'Pesanan kedaluwarsa';
  }
}

/**
 * Keterangan hasil: siapa yang mengakhiri, uang, dan strike (hanya disebut ke pihak yang kena;
 * strike pihak lain tidak ditampilkan app).
 */
export function endCaption(
  input: { kind: EndKind; role: Role; endedBy: Role; strikeParty: Role | null },
  other: string,
): string {
  const { kind, role, endedBy, strikeParty } = input;
  const mine = endedBy === role;
  const money = role === 'buyer' ? 'Uangmu dikembalikan penuh (simulasi).' : 'Uang dikembalikan ke pembeli (simulasi).';
  const head =
    kind === 'cancelled'
      ? mine
        ? 'Kamu membatalkan pesanan ini.'
        : `${other} membatalkan pesanan ini.`
      : kind === 'no_show'
        ? mine
          ? `Kamu melaporkan ${other} tidak datang.`
          : `${other} melaporkan kamu tidak datang ke titik.`
        : 'Batas waktu jadwal lewat sebelum serah terima.';
  const strike =
    strikeParty === role
      ? ' Kamu mendapat 1 strike keandalan (aktif 30 hari, tidak tampil di profil publikmu).'
      : '';
  return `${head} ${money}${strike}`;
}
