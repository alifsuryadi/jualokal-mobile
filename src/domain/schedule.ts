/**
 * Jadwal serah terima, TypeScript murni. Semua waktu dibentuk dan ditampilkan dalam WIB (UTC+7)
 * secara eksplisit, tidak bergantung zona waktu HP (rules juga memeriksa dalam WIB).
 *
 * Disamakan dengan website (src/handover-schedule.ts, commit a761731):
 * - Jendela 30 menit, mulai tiap :00 atau :30, seluruhnya di dalam 07.00–22.00 WIB
 *   (mulai paling akhir 21.30).
 * - Penjual mengusulkan 2–6 jendela sekaligus, paling lambat 4 jam setelah pembayaran.
 *   Usulan hanya sekali.
 * - Pembeli memilih salah satu, atau meminta satu jendela lain (penyesuaian) yang lalu
 *   disetujui atau ditolak penjual, paling lambat 24 jam setelah pembayaran.
 * - Semua jendela harus selesai dalam 7 hari setelah pembayaran.
 * - Jendela yang selesai lewat 18.00 WIB butuh titik umum yang terang (dikonfirmasi penjual).
 * - Setelah sepakat, pembeli boleh meminta jadwal ulang satu kali, asal lebih dari 12 jam
 *   sebelum jendela mulai; penjual menyetujui (sebelum jendela lama mulai) atau menolak.
 */

export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

export const WINDOW_MINUTES = 30;
export const WINDOW_MS = WINDOW_MINUTES * MIN_MS;
/** Menit dalam hari WIB: mulai paling awal 07.00, mulai paling akhir 21.30 (selesai 22.00). */
export const FIRST_START_MINUTE = 7 * 60;
export const LAST_START_MINUTE = 21 * 60 + 30;
/** Jendela yang selesai lewat 18.00 WIB (mulai 18.00 ke atas) butuh titik umum yang terang. */
export const EVENING_START_MINUTE = 18 * 60;

export const MIN_WINDOWS = 2;
export const MAX_WINDOWS = 6;

export const PROPOSAL_DEADLINE_MS = 4 * HOUR_MS;
export const AGREEMENT_DEADLINE_MS = 24 * HOUR_MS;
export const COMPLETION_ALLOWANCE_MS = 7 * DAY_MS;
export const RESCHEDULE_CUTOFF_MS = 12 * HOUR_MS;

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export type ScheduleStatus =
  | 'none'
  | 'proposed'
  | 'adjustment_requested'
  | 'adjustment_declined'
  | 'accepted'
  // Pesanan lama (sebelum disamakan dengan website): diperlakukan seperti belum ada usulan.
  | 'change_requested';

export function proposalDeadlineMs(paidAtMs: number): number {
  return paidAtMs + PROPOSAL_DEADLINE_MS;
}

export function agreementDeadlineMs(paidAtMs: number): number {
  return paidAtMs + AGREEMENT_DEADLINE_MS;
}

export function completionDeadlineMs(paidAtMs: number): number {
  return paidAtMs + COMPLETION_ALLOWANCE_MS;
}

/** Menit dalam hari WIB (0–1439) dari waktu UTC dalam ms. */
export function wibMinuteOfDay(ms: number): number {
  const d = new Date(ms + WIB_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Jam WIB (0–23) dari waktu UTC dalam ms. */
export function wibHour(ms: number): number {
  return new Date(ms + WIB_OFFSET_MS).getUTCHours();
}

/** Awal hari WIB (00.00 WIB) yang memuat `ms`, dalam ms UTC. */
export function wibDayStart(ms: number): number {
  const shifted = ms + WIB_OFFSET_MS;
  return shifted - (shifted % DAY_MS) - WIB_OFFSET_MS;
}

/** Waktu mulai: hari WIB `dayStartMs` pada menit `minute` (WIB). */
export function slotStart(dayStartMs: number, minute: number): number {
  return dayStartMs + minute * MIN_MS;
}

export function needsWellLitPoint(startMs: number): boolean {
  return wibMinuteOfDay(startMs) >= EVENING_START_MINUTE;
}

/** Jendela sah: tepat :00/:30, di dalam 07.00–22.00 WIB, belum mulai, selesai sebelum batas 7 hari. */
export function isValidSlot(startMs: number, nowMs: number, paidAtMs: number): boolean {
  const minute = wibMinuteOfDay(startMs);
  return (
    startMs % (WINDOW_MINUTES * MIN_MS) === 0 &&
    minute >= FIRST_START_MINUTE &&
    minute <= LAST_START_MINUTE &&
    startMs > nowMs &&
    startMs + WINDOW_MS <= completionDeadlineMs(paidAtMs)
  );
}

export type DayOption = { dayStartMs: number; label: string; minutes: number[] };

/** Hari dan jam mulai yang masih bisa dipilih, dari sekarang sampai batas 7 hari. */
export function slotOptions(nowMs: number, paidAtMs: number): DayOption[] {
  const days: DayOption[] = [];
  const end = completionDeadlineMs(paidAtMs);
  for (let day = wibDayStart(nowMs); day < end; day += DAY_MS) {
    const minutes: number[] = [];
    for (let m = FIRST_START_MINUTE; m <= LAST_START_MINUTE; m += WINDOW_MINUTES) {
      if (isValidSlot(slotStart(day, m), nowMs, paidAtMs)) minutes.push(m);
    }
    if (minutes.length > 0) days.push({ dayStartMs: day, label: formatWibDay(day, nowMs), minutes });
  }
  return days;
}

export type WindowsCheck = { ok: true; windows: number[] } | { ok: false; error: string };

/**
 * Usulan penjual: 2–6 jendela berbeda, semuanya sah. Dikembalikan urut naik (rules mewajibkan
 * urutan naik ketat, sekaligus menjamin tidak ada yang sama).
 */
export function checkProposalWindows(starts: number[], nowMs: number, paidAtMs: number, wellLit: boolean): WindowsCheck {
  const windows = [...new Set(starts)].sort((a, b) => a - b);
  if (windows.length < MIN_WINDOWS) return { ok: false, error: `Pilih paling sedikit ${MIN_WINDOWS} waktu.` };
  if (windows.length > MAX_WINDOWS) return { ok: false, error: `Paling banyak ${MAX_WINDOWS} waktu.` };
  if (!windows.every((w) => isValidSlot(w, nowMs, paidAtMs))) {
    return { ok: false, error: 'Ada waktu yang sudah lewat. Pilih ulang.' };
  }
  if (!wellLit && windows.some(needsWellLitPoint)) {
    return { ok: false, error: 'Waktu mulai 18.00 WIB butuh titik umum yang terang. Centang konfirmasinya, atau pilih waktu lebih awal.' };
  }
  return { ok: true, windows };
}

/** "Hari ini", "Besok", atau "Rab, 2 Des" (WIB). */
export function formatWibDay(dayStartMs: number, nowMs: number): string {
  const today = wibDayStart(nowMs);
  if (dayStartMs === today) return 'Hari ini';
  if (dayStartMs === today + DAY_MS) return 'Besok';
  const d = new Date(dayStartMs + WIB_OFFSET_MS);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "14.30" dari menit dalam hari. */
export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}.${String(minute % 60).padStart(2, '0')}`;
}

/** "14.30–15.00" (WIB) dari waktu mulai. */
export function formatWindowTime(startMs: number): string {
  const m = wibMinuteOfDay(startMs);
  return `${formatMinute(m)}–${formatMinute(m + WINDOW_MINUTES)}`;
}

/** "Rab, 2 Des, 15.00–15.30 WIB". */
export function formatWindow(startMs: number): string {
  const d = new Date(startMs + WIB_OFFSET_MS);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${formatWindowTime(startMs)} WIB`;
}

// ---------------------------------------------------------------------------
// Pembentuk perubahan dokumen pesanan (harus cocok dengan firestore.rules)

/** Usulan penjual (sekali): titik, konfirmasi titik terang, dan 2–6 waktu mulai (urut naik). */
export function proposalChange(
  input: { pointName: string; lat: number; lng: number; wellLit: boolean; windows: unknown[] },
  now: unknown,
) {
  return {
    schedule_status: 'proposed',
    schedule_point_name: input.pointName.trim(),
    schedule_lat: input.lat,
    schedule_lng: input.lng,
    schedule_well_lit: input.wellLit,
    schedule_windows: input.windows,
    schedule_updated_at: now,
  };
}

/** Pembeli memilih salah satu waktu yang diusulkan. */
export function acceptWindowChange(startAt: unknown, now: unknown) {
  return { schedule_status: 'accepted', schedule_start_at: startAt, schedule_updated_at: now };
}

/** Pembeli meminta satu waktu lain (bukan salah satu usulan). */
export function adjustmentRequestChange(startAt: unknown, now: unknown) {
  return { schedule_status: 'adjustment_requested', schedule_adjust_start_at: startAt, schedule_updated_at: now };
}

/** Penjual menyetujui (waktu permintaan jadi jadwal) atau menolak permintaan penyesuaian. */
export function adjustmentReviewChange(approve: boolean, adjustStartAt: unknown, now: unknown) {
  return approve
    ? { schedule_status: 'accepted', schedule_start_at: adjustStartAt, schedule_updated_at: now }
    : { schedule_status: 'adjustment_declined', schedule_updated_at: now };
}

/** Pembeli meminta jadwal ulang (sekali per pesanan, > 12 jam sebelum jendela). */
export function rescheduleRequestChange(startAt: unknown, now: unknown) {
  return { reschedule_status: 'pending', reschedule_start_at: startAt, reschedule_updated_at: now };
}

/** Penjual menyetujui (waktu baru jadi jadwal) atau menolak jadwal ulang. */
export function rescheduleReviewChange(approve: boolean, newStartAt: unknown, now: unknown) {
  return approve
    ? {
        reschedule_status: 'approved',
        reschedule_updated_at: now,
        schedule_start_at: newStartAt,
        schedule_updated_at: now,
      }
    : { reschedule_status: 'declined', reschedule_updated_at: now };
}

/** Jadwal ulang masih bisa diminta: belum pernah, dan jendela mulai lebih dari 12 jam lagi. */
export function canRequestReschedule(
  input: { scheduleStatus: string; startAtMs: number | null; rescheduleStatus: string | null },
  nowMs: number,
): boolean {
  return (
    input.scheduleStatus === 'accepted' &&
    input.startAtMs !== null &&
    input.rescheduleStatus === null &&
    input.startAtMs - nowMs > RESCHEDULE_CUTOFF_MS
  );
}

export function messageDoc(senderId: string, text: string, now: unknown) {
  return { sender_id: senderId, text, created_at: now };
}
