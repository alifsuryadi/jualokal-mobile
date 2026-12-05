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
  };
};

export function orderProgress(data: Record<string, unknown>): OrderProgress {
  return {
    buyerPresent: data.presence_buyer_at !== undefined,
    sellerPresent: data.presence_seller_at !== undefined,
    buyerConfirmed: data.buyer_confirmed_at !== undefined,
    schedule: {
      status: (data.schedule_status as ScheduleStatus | undefined) ?? 'none',
      pointName: (data.schedule_point_name as string | undefined) ?? null,
      lat: (data.schedule_lat as number | undefined) ?? null,
      lng: (data.schedule_lng as number | undefined) ?? null,
      startAtMs: (data.schedule_start_at as Timestamp | undefined)?.toMillis?.() ?? null,
    },
  };
}
