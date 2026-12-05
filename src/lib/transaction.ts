import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import { distanceKm } from '@/domain/discovery';
import {
  buyerConfirmChange,
  mismatchClaimChange,
  mismatchResponseChange,
  presenceChange,
  presenceClear,
  presenceVerdict,
  sellerConfirmChange,
  type MismatchReason,
  type PresenceVerdict,
} from '@/domain/handover';
import { messageDoc, proposalChange, responseChange } from '@/domain/schedule';
import { orderProgress, type OrderProgress } from './orderProgress';
import { readFix } from './useNearby';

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
  category: string;
  condition: string;
  /** Purchase Snapshot; `undefined` untuk pesanan lama sebelum snapshot ini ada. */
  defects: string | null | undefined;
  included: string | null | undefined;
  size: string | null | undefined;
  photoCount: number;
  completedAtMs: number | null;
  /** Pembeli sudah melepas pesanan macet ini dari hitungan pembelian aktif. */
  released: boolean;
  mismatch: { reason: string; note: string; response: string | null } | null;
} & OrderProgress;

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
    category: data.category as string,
    condition: data.condition as string,
    defects: data.defects as string | null | undefined,
    included: data.included as string | null | undefined,
    size: data.size as string | null | undefined,
    photoCount: (data.photo_count as number | undefined) ?? 0,
    completedAtMs: ts(data.completed_at),
    released: data.released_buyer === true,
    mismatch:
      typeof data.mismatch_reason === 'string'
        ? {
            reason: data.mismatch_reason,
            note: (data.mismatch_note as string | undefined) ?? '',
            response: (data.mismatch_response as string | undefined) ?? null,
          }
        : null,
    ...orderProgress(data),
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

/** Pesan terakhir satu obrolan untuk pratinjau di daftar Chat; `null` kalau belum ada pesan. */
export function fetchLastMessage(orderId: string): Promise<{ mine: boolean; text: string; createdAtMs: number } | null> {
  const uid = requireUid();
  return withTimeout(
    getDocsFromServer(query(collection(db, 'orders', orderId, 'messages'), orderBy('created_at', 'desc'), limit(1))),
  ).then((snap) => {
    const d = snap.docs[0];
    if (!d) return null;
    const data = d.data();
    return {
      mine: data.sender_id === uid,
      text: data.text as string,
      createdAtMs: (data.created_at as Timestamp | null)?.toMillis() ?? 0,
    };
  });
}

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
      {
        ...proposalChange(
          { pointName: input.pointName, lat: input.lat, lng: input.lng, startAt: Timestamp.fromMillis(input.startMs) },
          serverTimestamp(),
        ),
        // Jadwal ulang setelah jendela lewat: kehadiran lama dihapus (tidak berpengaruh bila belum ada).
        ...presenceClear(deleteField()),
      },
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

// ---- Serah terima ----------------------------------------------------------------

export type CheckInResult = PresenceVerdict | { ok: false; reason: 'no-location' };

/**
 * Cek kehadiran: baca posisi sekali (posisi terakhir sistem paling tua 1 menit), hitung jarak
 * ke titik serah terima di HP, lalu simpan hasil, jarak, dan akurasinya saja.
 */
export async function checkIn(tx: Transaction): Promise<CheckInResult> {
  requireUid();
  const { lat, lng } = tx.schedule;
  if (lat === null || lng === null) return { ok: false, reason: 'no-location' };
  const fix = await readFix(60_000);
  if (!fix) return { ok: false, reason: 'no-location' };
  const verdict = presenceVerdict(distanceKm(fix, { lat, lng }) * 1000, fix.accuracyM);
  if (!verdict.ok) return verdict;
  await withTimeout(updateDoc(doc(db, 'orders', tx.id), presenceChange(tx.role, verdict, serverTimestamp())));
  return verdict;
}

export function confirmAsBuyer(orderId: string): Promise<void> {
  requireUid();
  return withTimeout(updateDoc(doc(db, 'orders', orderId), buyerConfirmChange(serverTimestamp())));
}

export function confirmAsSeller(orderId: string): Promise<void> {
  requireUid();
  return withTimeout(updateDoc(doc(db, 'orders', orderId), sellerConfirmChange(serverTimestamp())));
}

export function claimMismatch(orderId: string, reason: MismatchReason, note: string): Promise<void> {
  requireUid();
  return withTimeout(updateDoc(doc(db, 'orders', orderId), mismatchClaimChange(reason, note, serverTimestamp())));
}

export function respondMismatch(orderId: string, response: 'acknowledged' | 'contested'): Promise<void> {
  requireUid();
  return withTimeout(updateDoc(doc(db, 'orders', orderId), mismatchResponseChange(response, serverTimestamp())));
}
