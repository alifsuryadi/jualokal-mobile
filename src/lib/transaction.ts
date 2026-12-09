import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import { distanceKm } from '@/domain/discovery';
import {
  cancelStrike,
  endChange,
  expiryStrike,
  noShowAbsent,
  strikePendingChange,
  type EndingOrder,
  type EndKind,
  type Role,
} from '@/domain/ending';
import {
  buyerConfirmChange,
  mismatchClaimChange,
  mismatchResponseChange,
  presenceChange,
  presenceVerdict,
  sellerConfirmChange,
  type MismatchReason,
  type PresenceVerdict,
} from '@/domain/handover';
import {
  acceptWindowChange,
  adjustmentRequestChange,
  adjustmentReviewChange,
  messageDoc,
  proposalChange,
  rescheduleRequestChange,
  rescheduleReviewChange,
} from '@/domain/schedule';
import { orderProgress, type OrderProgress } from './orderProgress';
import { readFix } from './useNearby';

/**
 * Transaksi setelah bayar: pantau pesanan dan chat secara realtime (hanya saat app terbuka,
 * tanpa notifikasi push), kirim pesan, usul, pilih, dan ubah jadwal. Dijaga firestore.rules.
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
  /** Pesanan berakhir tanpa serah terima (batal, tidak datang, kedaluwarsa). */
  endedBy: Role | null;
  strikeParty: Role | null;
  endedAtMs: number | null;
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
    endedBy: (data.ended_by as Role | undefined) ?? null,
    strikeParty: (data.strike_party as Role | null | undefined) ?? null,
    endedAtMs: ts(data.ended_at),
    ...orderProgress(data),
  };
}

/** Bentuk yang dipakai aturan berakhir (src/domain/ending.ts). */
export function endingOrderOf(tx: Transaction): EndingOrder {
  return {
    status: tx.status,
    paidAtMs: tx.paidAtMs,
    scheduleStatus: tx.schedule.status,
    startAtMs: tx.schedule.startAtMs,
    buyerPresent: tx.buyerPresent,
    sellerPresent: tx.sellerPresent,
    buyerConfirmed: tx.buyerConfirmed,
    rescheduleStatus: tx.reschedule?.status ?? null,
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

const ts = (ms: number) => Timestamp.fromMillis(ms);

function updateOrder(orderId: string, change: Record<string, unknown>): Promise<void> {
  requireUid();
  return withTimeout(updateDoc(doc(db, 'orders', orderId), change));
}

/** Penjual: titik bertemu dan 2–6 waktu mulai (sudah lolos checkProposalWindows, urut naik). */
export function proposeSchedule(
  orderId: string,
  input: { pointName: string; lat: number; lng: number; wellLit: boolean; windowsMs: number[] },
): Promise<void> {
  return updateOrder(
    orderId,
    proposalChange({ ...input, windows: input.windowsMs.map(ts) }, serverTimestamp()),
  );
}

/** Pembeli memilih salah satu waktu usulan. */
export function acceptWindow(orderId: string, startMs: number): Promise<void> {
  return updateOrder(orderId, acceptWindowChange(ts(startMs), serverTimestamp()));
}

/** Pembeli meminta satu waktu lain (sekali). */
export function requestAdjustment(orderId: string, startMs: number): Promise<void> {
  return updateOrder(orderId, adjustmentRequestChange(ts(startMs), serverTimestamp()));
}

/** Penjual menyetujui atau menolak waktu yang diminta pembeli. */
export function reviewAdjustment(orderId: string, approve: boolean, adjustStartMs: number | null): Promise<void> {
  return updateOrder(
    orderId,
    adjustmentReviewChange(approve, adjustStartMs === null ? null : ts(adjustStartMs), serverTimestamp()),
  );
}

/** Pembeli meminta jadwal ulang (sekali, > 12 jam sebelum jendela). */
export function requestReschedule(orderId: string, startMs: number): Promise<void> {
  return updateOrder(orderId, rescheduleRequestChange(ts(startMs), serverTimestamp()));
}

/** Penjual menyetujui atau menolak jadwal ulang. */
export function reviewReschedule(orderId: string, approve: boolean, newStartMs: number | null): Promise<void> {
  return updateOrder(
    orderId,
    rescheduleReviewChange(approve, newStartMs === null ? null : ts(newStartMs), serverTimestamp()),
  );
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

// ---- Berakhir tanpa serah terima -------------------------------------------------

/**
 * Akhiri pesanan dan, bila ada yang kena strike, naikkan penanda di profilnya dalam satu batch
 * (rules memeriksa keduanya bersama dan menghitung ulang siapa yang kena strike dengan waktu server).
 */
function endOrder(tx: Transaction, kind: EndKind, strikeParty: Role | null): Promise<void> {
  requireUid();
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', tx.id), endChange(kind, tx.role, strikeParty, serverTimestamp()));
  if (strikeParty) {
    const memberId = strikeParty === 'buyer' ? tx.buyerId : tx.sellerId;
    batch.update(doc(db, 'member_profiles', memberId), strikePendingChange(tx.id, increment(1)));
  }
  return withTimeout(batch.commit());
}

export function cancelOrder(tx: Transaction): Promise<void> {
  return endOrder(tx, 'cancelled', cancelStrike(endingOrderOf(tx), tx.role, Date.now()));
}

export function reportNoShow(tx: Transaction): Promise<void> {
  const absent = noShowAbsent(endingOrderOf(tx), tx.role, Date.now());
  if (!absent) return Promise.reject(Object.assign(new Error('Belum bisa melapor.'), { code: 'failed-precondition' }));
  return endOrder(tx, 'no_show', absent);
}

export function expireOrder(tx: Transaction): Promise<void> {
  return endOrder(tx, 'expired', expiryStrike(endingOrderOf(tx)));
}
