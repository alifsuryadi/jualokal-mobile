import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import { messageDoc, proposalChange, responseChange, type ScheduleStatus } from '@/domain/schedule';

/**
 * Transaksi setelah bayar: pantau pesanan dan chat secara realtime (hanya saat app terbuka,
 * tanpa notifikasi push), kirim pesan, usul dan jawab jadwal. Dijaga firestore.rules.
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

export type Transaction = {
  id: string;
  role: 'buyer' | 'seller';
  buyerId: string;
  sellerId: string;
  title: string;
  priceIdr: number;
  totalIdr: number;
  thumb: string | null;
  photoKeys: string[];
  sellerPublicName: string;
  buyerPublicName: string;
  status: string;
  paidAtMs: number;
  schedule: {
    status: ScheduleStatus;
    pointName: string | null;
    lat: number | null;
    lng: number | null;
    startAtMs: number | null;
  };
};

function toTransaction(id: string, data: Record<string, unknown>, uid: string): Transaction {
  const ts = (value: unknown) => (value as Timestamp | undefined)?.toMillis?.() ?? null;
  return {
    id,
    role: data.buyer_id === uid ? 'buyer' : 'seller',
    buyerId: data.buyer_id as string,
    sellerId: data.seller_id as string,
    title: data.title as string,
    priceIdr: data.price_idr as number,
    totalIdr: data.total_idr as number,
    thumb: (data.thumb as string | null) ?? null,
    photoKeys: (data.photo_keys as string[] | undefined) ?? [],
    sellerPublicName: data.seller_public_name as string,
    buyerPublicName: data.buyer_public_name as string,
    status: data.status as string,
    paidAtMs: ts(data.paid_at) ?? 0,
    schedule: {
      status: (data.schedule_status as ScheduleStatus | undefined) ?? 'none',
      pointName: (data.schedule_point_name as string | undefined) ?? null,
      lat: (data.schedule_lat as number | undefined) ?? null,
      lng: (data.schedule_lng as number | undefined) ?? null,
      startAtMs: ts(data.schedule_start_at),
    },
  };
}

/** Pantau satu pesanan. Mengembalikan fungsi berhenti. */
export function watchTransaction(
  orderId: string,
  onData: (t: Transaction | null) => void,
  onError: (e: unknown) => void,
): Unsubscribe {
  const uid = requireUid();
  return onSnapshot(
    doc(db, 'orders', orderId),
    (snap) => onData(snap.exists() ? toTransaction(snap.id, snap.data({ serverTimestamps: 'estimate' }), uid) : null),
    onError,
  );
}

export type Message = { id: string; senderId: string; text: string; createdAtMs: number; pending: boolean };

/** Pantau chat satu pesanan, terlama dulu. Pesan yang baru dikirim memakai perkiraan waktu. */
export function watchMessages(
  orderId: string,
  onData: (messages: Message[]) => void,
  onError: (e: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'orders', orderId, 'messages'), orderBy('created_at', 'asc')),
    { includeMetadataChanges: true },
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id,
            senderId: data.sender_id as string,
            text: data.text as string,
            createdAtMs: (data.created_at as Timestamp | null)?.toMillis() ?? Date.now(),
            pending: d.metadata.hasPendingWrites,
          };
        }),
      ),
    onError,
  );
}

/** Kirim pesan yang sudah lolos filter app (rules memeriksa ulang). */
export function sendMessage(orderId: string, text: string): Promise<unknown> {
  const uid = requireUid();
  return withTimeout(addDoc(collection(db, 'orders', orderId, 'messages'), messageDoc(uid, text, serverTimestamp())));
}

export function proposeSchedule(
  orderId: string,
  input: { pointName: string; lat: number; lng: number; startMs: number },
): Promise<void> {
  requireUid();
  return withTimeout(
    updateDoc(
      doc(db, 'orders', orderId),
      proposalChange(
        { pointName: input.pointName, lat: input.lat, lng: input.lng, startAt: Timestamp.fromMillis(input.startMs) },
        serverTimestamp(),
      ),
    ),
  );
}

export function respondSchedule(orderId: string, status: 'accepted' | 'change_requested'): Promise<void> {
  requireUid();
  return withTimeout(updateDoc(doc(db, 'orders', orderId), responseChange(status, serverTimestamp())));
}

/** Pusat area publik lapak penjual: titik awal peta pemilih titik serah terima (bukan GPS penjual). */
export async function fetchLapakArea(sellerId: string): Promise<{ lat: number; lng: number } | null> {
  const snap = await withTimeout(getDocFromServer(doc(db, 'lapak', sellerId)));
  if (!snap.exists()) return null;
  return { lat: snap.data().area_lat as number, lng: snap.data().area_lng as number };
}
