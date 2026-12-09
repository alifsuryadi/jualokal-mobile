import type { Timestamp } from 'firebase/firestore';

import type { ScheduleStatus } from '@/domain/schedule';

/**
 * Kemajuan serah terima yang dibaca dari dokumen pesanan: jadwal dan kehadiran. Dipakai tiket
 * transaksi dan daftar Pesanan/Chat, supaya keduanya menghitung tahap dari data yang sama.
 */
export type OrderProgress = {
  buyerPresent: boolean;
  sellerPresent: boolean;
  buyerConfirmed: boolean;
  schedule: {
    status: ScheduleStatus;
    pointName: string | null;
    lat: number | null;
    lng: number | null;
    startAtMs: number | null;
    /** Jendela usulan penjual (urut naik); kosong untuk pesanan lama. */
    windowsMs: number[];
    wellLit: boolean;
    /** Waktu yang diminta pembeli lewat penyesuaian. */
    adjustStartAtMs: number | null;
  };
  /** Jadwal ulang setelah sepakat: `null` bila belum pernah diminta. */
  reschedule: { status: 'pending' | 'approved' | 'declined'; startAtMs: number | null } | null;
};

export function orderProgress(data: Record<string, unknown>): OrderProgress {
  const ms = (value: unknown) => (value as Timestamp | undefined)?.toMillis?.() ?? null;
  const windows = Array.isArray(data.schedule_windows) ? (data.schedule_windows as unknown[]) : [];
  const rescheduleStatus = data.reschedule_status as 'pending' | 'approved' | 'declined' | undefined;
  return {
    buyerPresent: data.presence_buyer_at !== undefined,
    sellerPresent: data.presence_seller_at !== undefined,
    buyerConfirmed: data.buyer_confirmed_at !== undefined,
    schedule: {
      status: (data.schedule_status as ScheduleStatus | undefined) ?? 'none',
      pointName: (data.schedule_point_name as string | undefined) ?? null,
      lat: (data.schedule_lat as number | undefined) ?? null,
      lng: (data.schedule_lng as number | undefined) ?? null,
      startAtMs: ms(data.schedule_start_at),
      windowsMs: windows.map(ms).filter((w): w is number => w !== null),
      wellLit: data.schedule_well_lit === true,
      adjustStartAtMs: ms(data.schedule_adjust_start_at),
    },
    reschedule: rescheduleStatus ? { status: rescheduleStatus, startAtMs: ms(data.reschedule_start_at) } : null,
  };
}
