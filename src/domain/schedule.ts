/**
 * Jadwal serah terima, TypeScript murni. Semua waktu dibentuk dan ditampilkan dalam WIB (UTC+7)
 * secara eksplisit, tidak bergantung zona waktu HP (rules juga memeriksa dalam WIB).
 *
 * Aturan (PRODUCT.md): jam serah terima 07.00–22.00 WIB, jendela 1 jam yang dimulai tepat di
 * jam bulat, dan harus selesai sebelum batas 3 hari sejak pembayaran.
 */

export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
export const WINDOW_MS = 60 * 60 * 1000;
export const FIRST_HOUR = 7;
/** Jendela terakhir mulai 21.00 dan selesai 22.00. */
export const LAST_HOUR = 21;

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Jam WIB (0–23) dari waktu UTC dalam ms. */
export function wibHour(ms: number): number {
  return new Date(ms + WIB_OFFSET_MS).getUTCHours();
}

/** Awal hari WIB (00.00 WIB) yang memuat `ms`, dalam ms UTC. */
export function wibDayStart(ms: number): number {
  const shifted = ms + WIB_OFFSET_MS;
  return shifted - (shifted % DAY_MS) - WIB_OFFSET_MS;
}

/** Waktu mulai: hari WIB `dayStartMs` jam `hour` WIB. */
export function slotStart(dayStartMs: number, hour: number): number {
  return dayStartMs + hour * 60 * 60 * 1000;
}

export function isValidSlot(startMs: number, nowMs: number, deadlineMs: number): boolean {
  const hour = wibHour(startMs);
  const onTheHour = (startMs + WIB_OFFSET_MS) % (60 * 60 * 1000) === 0;
  return onTheHour && hour >= FIRST_HOUR && hour <= LAST_HOUR && startMs > nowMs && startMs + WINDOW_MS <= deadlineMs;
}

export type DayOption = { dayStartMs: number; label: string; hours: number[] };

/** Hari dan jam yang masih bisa dipilih, dari sekarang sampai batas serah terima. */
export function slotOptions(nowMs: number, deadlineMs: number): DayOption[] {
  const days: DayOption[] = [];
  for (let day = wibDayStart(nowMs); day < deadlineMs; day += DAY_MS) {
    const hours: number[] = [];
    for (let h = FIRST_HOUR; h <= LAST_HOUR; h++) {
      if (isValidSlot(slotStart(day, h), nowMs, deadlineMs)) hours.push(h);
    }
    if (hours.length > 0) days.push({ dayStartMs: day, label: formatWibDay(day, nowMs), hours });
  }
  return days;
}

/** "Hari ini", "Besok", atau "Rab, 2 Des" (WIB). */
export function formatWibDay(dayStartMs: number, nowMs: number): string {
  const today = wibDayStart(nowMs);
  if (dayStartMs === today) return 'Hari ini';
  if (dayStartMs === today + DAY_MS) return 'Besok';
  const d = new Date(dayStartMs + WIB_OFFSET_MS);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "Rab, 2 Des, 15.00–16.00 WIB". */
export function formatWindow(startMs: number): string {
  const d = new Date(startMs + WIB_OFFSET_MS);
  const h = d.getUTCHours();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${pad(h)}.00–${pad(h + 1)}.00 WIB`;
}

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}.00`;
}

export type ScheduleStatus = 'none' | 'proposed' | 'accepted' | 'change_requested';

// ---------------------------------------------------------------------------
// Pembentuk perubahan dokumen pesanan (harus cocok dengan firestore.rules)

export function proposalChange(
  input: { pointName: string; lat: number; lng: number; startAt: unknown },
  now: unknown,
) {
  return {
    schedule_status: 'proposed',
    schedule_point_name: input.pointName.trim(),
    schedule_lat: input.lat,
    schedule_lng: input.lng,
    schedule_start_at: input.startAt,
    schedule_updated_at: now,
  };
}

export function responseChange(status: 'accepted' | 'change_requested', now: unknown) {
  return { schedule_status: status, schedule_updated_at: now };
}

export function messageDoc(senderId: string, text: string, now: unknown) {
  return { sender_id: senderId, text, created_at: now };
}
