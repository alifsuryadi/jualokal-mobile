/**
 * Serah terima langsung (CONTEXT.md › In-Person Handover), versi Spark tanpa server:
 *
 * 1. Cek kehadiran: masing-masing pihak menyatakan sudah dalam 100 m dari titik serah terima,
 *    mulai 15 menit sebelum jendela sampai 15 menit setelah jendela berakhir. Yang disimpan
 *    hanya hasil, waktu, jarak (dibulatkan) dan akurasi GPS, bukan koordinat. Jaraknya
 *    dinyatakan oleh HP sendiri; rules tidak bisa membuktikannya (bukan bukti bertemu).
 * 2. Pembeli memeriksa barang terhadap Purchase Snapshot, lalu menerima, atau mengajukan
 *    klaim barang tidak sesuai (penjual tetap memegang barang).
 * 3. Penjual menyatakan barang sudah diserahkan setelah pembeli menerima: transaksi selesai
 *    dan uang simulasi diteruskan ke penjual.
 * 4. Klaim tidak sesuai dijawab penjual: diakui (uang dikembalikan, simulasi) atau dibantah
 *    (uang tetap ditahan untuk ditinjau Jualokal).
 *
 * Belum ada: no-show, strike, jalur barang palsu, foto bukti, dan pasang ulang barang setelah
 * refund. Builder di sini dipakai app dan tes rules supaya bentuk dokumennya sama.
 */

export const PRESENCE_RADIUS_M = 100;
/** Akurasi GPS terburuk yang masih diterima. Di atas ini, posisi terlalu kabur untuk 100 m. */
export const MAX_ACCURACY_M = 100;
export const CHECKIN_EARLY_MS = 15 * 60_000;
export const CHECKIN_GRACE_MS = 15 * 60_000;
export const WINDOW_MS = 60 * 60_000;

export type Role = 'buyer' | 'seller';

export function checkinWindow(startMs: number): {
  opensMs: number;
  closesMs: number;
} {
  return {
    opensMs: startMs - CHECKIN_EARLY_MS,
    closesMs: startMs + WINDOW_MS + CHECKIN_GRACE_MS,
  };
}

export function checkinPhase(nowMs: number, startMs: number): 'early' | 'open' | 'closed' {
  const { opensMs, closesMs } = checkinWindow(startMs);
  if (nowMs < opensMs) return 'early';
  if (nowMs > closesMs) return 'closed';
  return 'open';
}

export type PresenceVerdict =
  | { ok: true; distanceM: number; accuracyM: number }
  | {
      ok: false;
      reason: 'too-far' | 'inaccurate';
      distanceM: number;
      accuracyM: number;
    };

/** Jarak dan akurasi dibulatkan ke meter terdekat; keduanya harus ≤ 100 m. */
export function presenceVerdict(distanceMeters: number, accuracyMeters: number | null): PresenceVerdict {
  const distanceM = Math.round(distanceMeters);
  const accuracyM = Math.round(accuracyMeters ?? MAX_ACCURACY_M + 1);
  if (accuracyM > MAX_ACCURACY_M) return { ok: false, reason: 'inaccurate', distanceM, accuracyM };
  if (distanceM > PRESENCE_RADIUS_M) return { ok: false, reason: 'too-far', distanceM, accuracyM };
  return { ok: true, distanceM, accuracyM };
}

export function presenceChange(role: Role, verdict: { distanceM: number; accuracyM: number }, now: unknown) {
  return {
    [`presence_${role}_at`]: now,
    [`presence_${role}_distance_m`]: verdict.distanceM,
    [`presence_${role}_accuracy_m`]: verdict.accuracyM,
  };
}

export const PRESENCE_FIELDS = [
  'presence_buyer_at',
  'presence_buyer_distance_m',
  'presence_buyer_accuracy_m',
  'presence_seller_at',
  'presence_seller_distance_m',
  'presence_seller_accuracy_m',
] as const;

/**
 * Hapus catatan kehadiran saat penjual mengusulkan jadwal baru setelah jendela lewat.
 * `remove` = sentinel hapus field dari SDK (`deleteField()`); field yang tidak ada diabaikan.
 */
export function presenceClear(remove: unknown) {
  return Object.fromEntries(PRESENCE_FIELDS.map((key) => [key, remove]));
}

export function buyerConfirmChange(now: unknown) {
  return { buyer_confirmed_at: now };
}

/** Konfirmasi penjual selalu yang kedua, jadi sekaligus menyelesaikan transaksi. */
export function sellerConfirmChange(now: unknown) {
  return {
    seller_confirmed_at: now,
    status: 'completed',
    escrow: 'released_simulated',
    completed_at: now,
  };
}

export const MISMATCH_REASONS = [
  { id: 'wrong_item', label: 'Barangnya berbeda' },
  { id: 'undisclosed_damage', label: 'Ada kerusakan yang tidak disebut' },
  { id: 'condition', label: 'Kondisinya tidak sesuai' },
  { id: 'size', label: 'Ukuran tidak sesuai' },
  { id: 'missing_parts', label: 'Kelengkapannya kurang' },
] as const;

export type MismatchReason = (typeof MISMATCH_REASONS)[number]['id'];

export const MISMATCH_NOTE_MIN = 10;
export const MISMATCH_NOTE_MAX = 300;

export function mismatchReasonLabel(id: string): string {
  return MISMATCH_REASONS.find((r) => r.id === id)?.label ?? 'Barang tidak sesuai';
}

export type MismatchCheck = { ok: true; note: string } | { ok: false; error: string };

/**
 * Penjelasan klaim: 10–300 huruf. Layar klaim juga menjalankan filter chat (`checkMessage`)
 * supaya nomor HP, rekening, dan link tidak lewat jalur ini.
 */
export function checkMismatchNote(raw: string): MismatchCheck {
  const note = raw.trim().replace(/\s+/g, ' ');
  if (note.length < MISMATCH_NOTE_MIN) return { ok: false, error: 'Jelaskan bedanya, minimal 10 huruf.' };
  if (note.length > MISMATCH_NOTE_MAX) return { ok: false, error: 'Maksimal 300 huruf.' };
  return { ok: true, note };
}

export function mismatchClaimChange(reason: MismatchReason, note: string, now: unknown) {
  return {
    status: 'mismatch_claimed',
    mismatch_reason: reason,
    mismatch_note: note,
    mismatch_at: now,
  };
}

export function mismatchResponseChange(response: 'acknowledged' | 'contested', now: unknown) {
  return response === 'acknowledged'
    ? {
        status: 'refunded',
        escrow: 'refunded_simulated',
        mismatch_response: response,
        mismatch_responded_at: now,
      }
    : {
        status: 'disputed',
        mismatch_response: response,
        mismatch_responded_at: now,
      };
}

/** Tahap serah terima dari sudut pandang satu pihak, untuk tiket dan tombol aksi. */
export type HandoverStage =
  | 'not-scheduled'
  | 'checkin-early'
  | 'checkin-open'
  | 'checkin-closed'
  | 'waiting-other'
  | 'inspect' // keduanya hadir, pembeli memeriksa barang
  | 'handover' // pembeli sudah menerima, penjual menyerahkan
  | 'completed'
  | 'mismatch'
  | 'refunded'
  | 'disputed';

export function handoverStage(
  input: {
    role: Role;
    status: string;
    scheduleStatus: string;
    startAtMs: number | null;
    buyerPresent: boolean;
    sellerPresent: boolean;
    buyerConfirmed: boolean;
  },
  nowMs: number,
): HandoverStage {
  if (input.status === 'completed') return 'completed';
  if (input.status === 'mismatch_claimed') return 'mismatch';
  if (input.status === 'refunded') return 'refunded';
  if (input.status === 'disputed') return 'disputed';
  if (input.scheduleStatus !== 'accepted' || input.startAtMs === null) return 'not-scheduled';
  if (input.buyerConfirmed) return 'handover';
  if (input.buyerPresent && input.sellerPresent) return 'inspect';
  const mePresent = input.role === 'buyer' ? input.buyerPresent : input.sellerPresent;
  const phase = checkinPhase(nowMs, input.startAtMs);
  // Jendela lewat sebelum keduanya hadir: siapa pun yang sudah hadir, perlu jadwal baru.
  if (phase === 'closed') return 'checkin-closed';
  if (mePresent) return 'waiting-other';
  return phase === 'early' ? 'checkin-early' : 'checkin-open';
}

/** Judul tahap dari sudut pandang `role`; dipakai tiket transaksi dan daftar Pesanan. */
export function stageTitle(stage: HandoverStage, role: Role, other: string, scheduleStatus: string): string {
  const seller = role === 'seller';
  switch (stage) {
    case 'not-scheduled':
      return scheduleStatus === 'proposed'
        ? seller
          ? 'Menunggu jawaban pembeli'
          : 'Penjual mengusulkan jadwal'
        : scheduleStatus === 'change_requested'
          ? seller
            ? 'Pembeli minta jadwal lain'
            : 'Menunggu jadwal baru'
          : seller
            ? 'Atur jadwal serah terima'
            : 'Menunggu jadwal dari penjual';
    case 'checkin-early':
      return 'Jadwal disepakati';
    case 'checkin-open':
      return 'Saatnya serah terima';
    case 'checkin-closed':
      return 'Waktu serah terima lewat';
    case 'waiting-other':
      return `Menunggu ${other} di titik`;
    case 'inspect':
      return seller ? `${other} memeriksa barang` : 'Periksa barangnya';
    case 'handover':
      return seller ? 'Serahkan barangnya' : 'Menunggu penjual';
    case 'completed':
      return 'Transaksi selesai';
    case 'mismatch':
      return seller ? 'Pembeli mengajukan klaim' : 'Menunggu jawaban penjual';
    case 'refunded':
      return 'Uang dikembalikan';
    case 'disputed':
      return 'Ditinjau Jualokal';
  }
}

/**
 * Apakah langkah berikutnya ada di tangan `role` (tiket menampilkan aksi utama untuknya).
 * Sama dengan tombol di tiket: jadwal (penjual), jawab usulan dan periksa barang (pembeli),
 * check-in (keduanya), serahkan barang dan jawab klaim (penjual).
 */
export function isMyTurn(stage: HandoverStage, role: Role, scheduleStatus: string): boolean {
  const seller = role === 'seller';
  switch (stage) {
    case 'not-scheduled':
      return seller ? scheduleStatus !== 'proposed' : scheduleStatus === 'proposed';
    case 'checkin-open':
      return true;
    case 'checkin-closed':
    case 'handover':
    case 'mismatch':
      return seller;
    case 'inspect':
      return !seller;
    default:
      return false;
  }
}

/** Label singkat status pesanan untuk daftar Pesanan. `null` = masih berjalan (tampilkan batas waktu). */
export function finalStatusLabel(status: string): string | null {
  switch (status) {
    case 'completed':
      return 'Selesai';
    case 'mismatch_claimed':
      return 'Klaim barang tidak sesuai';
    case 'refunded':
      return 'Uang dikembalikan (simulasi)';
    case 'disputed':
      return 'Ditinjau Jualokal';
    default:
      return null;
  }
}

/** Jam WIB "14.45" (UTC+7, tanpa DST). */
export function formatWibTime(ms: number): string {
  const d = new Date(ms + 7 * 3_600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}.${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
