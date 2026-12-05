import { doc, getDocFromServer, runTransaction, serverTimestamp, type Timestamp } from 'firebase/firestore';

import { auth, db } from './firebase';

/**
 * Profil member `member_profiles/{uid}`, ditulis langsung dari app (paket Spark, tanpa
 * Cloud Functions; lihat MOBILE_PLAN §7).
 *
 * Bentuk dokumen sama persis dengan yang ditulis server web lewat Admin SDK, supaya web dan
 * mobile tetap memakai dokumen yang sama. Yang menjaga aturan sekarang `firestore.rules`:
 * app hanya boleh membuat profil default miliknya sendiri, dan hanya boleh mengubah status
 * dari `unverified` ke `simulated_verified`. Counter, tier, dan pembatasan tidak bisa
 * diubah dari app.
 *
 * Nama belakang lengkap tidak pernah disimpan; hanya inisialnya.
 */

export type BuyerTier = 'verified_buyer' | 'reliable_buyer' | 'trusted_buyer';
type IdentityVerificationStatus = 'unverified' | 'simulated_verified';

type MemberProfile = {
  member_id: string;
  public_first_name: string | null;
  public_last_initial: string | null;
  profile_picture_path: string | null;
  identity_verification_status: IdentityVerificationStatus;
  identity_verified_at: Timestamp | null;
  verification_provider_reference: string | null;
  successful_handover_count: number;
  transaction_partner_count: number;
  buyer_tier: BuyerTier;
  is_restricted: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
};

type CurrentMemberBase = {
  id: string;
  email: string;
  profilePicturePath: string | null;
  successfulHandoverCount: number;
  transactionPartnerCount: number;
  buyerTier: BuyerTier;
  restricted: boolean;
};

export type CurrentMember =
  | (CurrentMemberBase & { identityVerified: false; publicFirstName: null; publicLastInitial: null })
  | (CurrentMemberBase & { identityVerified: true; publicFirstName: string; publicLastInitial: string | null });

/**
 * Kode galat milik app, supaya layar tidak bergantung pada string kode SDK Firebase.
 * - `member/session-revoked`: sesi tidak berlaku lagi, kembali ke layar masuk.
 * - `member/unavailable`: server (emulator) tidak terjangkau atau terlalu lama.
 * - `member/invalid-name`: nama tidak lolos validasi.
 * - `member/already-verified`: akun sudah terverifikasi.
 * - `member/internal`: selain itu (termasuk ditolak rules).
 */
export type MemberErrorCode =
  | 'member/session-revoked'
  | 'member/unavailable'
  | 'member/invalid-name'
  | 'member/already-verified'
  | 'member/internal';

export class MemberError extends Error {
  constructor(
    readonly code: MemberErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MemberError';
  }
}

const MEMBER_PROFILES = 'member_profiles';

// Tanpa batas waktu, SDK Firestore terus mencoba saat emulator mati dan splash tertahan.
// 10 detik cukup untuk emulator di LAN.
const CALL_TIMEOUT_MS = 10_000;

const UNAVAILABLE_CODES = new Set(['unavailable', 'deadline-exceeded', 'auth/network-request-failed']);
const REVOKED_CODES = new Set([
  'unauthenticated',
  'auth/user-token-expired',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/invalid-user-token',
  'auth/invalid-refresh-token',
]);

function toMemberError(error: unknown): MemberError {
  if (error instanceof MemberError) return error;
  const code = errorCode(error);
  if (REVOKED_CODES.has(code)) return new MemberError('member/session-revoked', 'Sesi tidak berlaku lagi.');
  // Firestore SDK kadang membungkus kegagalan refresh token sebagai "INTERNAL ASSERTION FAILED"
  // tanpa kode; kodenya hanya ada di pesan.
  const message = error instanceof Error ? error.message : '';
  if ([...REVOKED_CODES].some((revoked) => revoked.startsWith('auth/') && message.includes(revoked))) {
    return new MemberError('member/session-revoked', 'Sesi tidak berlaku lagi.');
  }
  if (UNAVAILABLE_CODES.has(code)) return new MemberError('member/unavailable', 'Server tidak terjangkau.');
  return new MemberError('member/internal', code || 'Galat tidak dikenal.');
}

async function withTimeout<T>(task: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new MemberError('member/unavailable', 'Server terlalu lama menjawab.')),
      CALL_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([task(), timeout]);
  } catch (error) {
    throw toMemberError(error);
  } finally {
    clearTimeout(timer);
  }
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new MemberError('member/session-revoked', 'Sesi tidak ditemukan.');
  return { id: user.uid, email: user.email ?? '' };
}

function profileRef(memberId: string) {
  return doc(db, MEMBER_PROFILES, memberId);
}

/** Sama dengan `loadOrCreateMemberProfile` di web: profil unverified dibuat saat pertama dipakai. */
async function loadOrCreateMemberProfile(memberId: string): Promise<MemberProfile> {
  const ref = profileRef(memberId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists()) return;
    transaction.set(ref, {
      member_id: memberId,
      public_first_name: null,
      public_last_initial: null,
      profile_picture_path: null,
      identity_verification_status: 'unverified',
      identity_verified_at: null,
      verification_provider_reference: null,
      successful_handover_count: 0,
      transaction_partner_count: 0,
      buyer_tier: 'verified_buyer',
      is_restricted: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  });

  const profile = (await getDocFromServer(ref)).data() as MemberProfile | undefined;
  if (profile === undefined) throw new MemberError('member/internal', 'Profil belum tersedia.');
  return profile;
}

function toCurrentMember(user: { id: string; email: string }, profile: MemberProfile): CurrentMember {
  const base: CurrentMemberBase = {
    id: user.id,
    email: user.email,
    profilePicturePath: profile.profile_picture_path,
    successfulHandoverCount: profile.successful_handover_count,
    transactionPartnerCount: profile.transaction_partner_count,
    buyerTier: profile.buyer_tier,
    restricted: profile.is_restricted,
  };

  if (profile.identity_verification_status === 'unverified') {
    return { ...base, identityVerified: false, publicFirstName: null, publicLastInitial: null };
  }
  if (profile.public_first_name === null) {
    throw new MemberError('member/internal', 'Identitas publik belum lengkap.');
  }
  return {
    ...base,
    identityVerified: true,
    publicFirstName: profile.public_first_name,
    publicLastInitial: profile.public_last_initial,
  };
}

/** Pengganti `getCurrentMember` web: memuat profil, membuatnya kalau belum ada. */
/**
 * Sesi tersimpan bisa sudah tidak berlaku (akun dihapus, sandi diganti di web, data emulator
 * di-reset). Token diperbarui paksa dulu supaya hal itu ketahuan sebagai `session-revoked`
 * (kembali ke layar Masuk), bukan sebagai galat Firestore yang membuat app tertahan di layar
 * "Belum bisa terhubung". Tanpa jaringan, galatnya tetap `unavailable`.
 */
async function ensureFreshToken() {
  const user = auth.currentUser;
  if (!user) throw new MemberError('member/session-revoked', 'Sesi tidak ditemukan.');
  await user.getIdToken(true);
}

export function ensureMemberProfile(): Promise<CurrentMember> {
  return withTimeout(async () => {
    await ensureFreshToken();
    const user = requireUser();
    return toCurrentMember(user, await loadOrCreateMemberProfile(user.id));
  });
}

/** Validasi sama dengan `parseVerificationInput` di web; rules memeriksa ulang di server. */
export function parseVerificationInput(firstName: string, lastName: string | null) {
  const publicFirstName = firstName.trim();
  const publicLastName = (lastName ?? '').trim();
  if (publicFirstName.length === 0 || publicFirstName.length > 50 || publicLastName.length > 100) {
    throw new MemberError('member/invalid-name', 'Masukkan nama yang valid.');
  }
  return {
    publicFirstName,
    publicLastInitial: publicLastName.length === 0 ? null : publicLastName.charAt(0).toUpperCase(),
  };
}

/** Port `completeSimulatedIdentityVerification`: hanya dari status unverified. */
export function completeSimulatedVerification(
  firstName: string,
  lastName: string | null,
): Promise<CurrentMember> {
  return withTimeout(async () => {
    const user = requireUser();
    const data = parseVerificationInput(firstName, lastName);

    await loadOrCreateMemberProfile(user.id);
    const ref = profileRef(user.id);
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      const profile = snapshot.data() as MemberProfile | undefined;
      if (profile?.identity_verification_status !== 'unverified') {
        throw new MemberError('member/already-verified', 'Akun ini sudah terverifikasi.');
      }
      transaction.update(ref, {
        public_first_name: data.publicFirstName,
        public_last_initial: data.publicLastInitial,
        identity_verification_status: 'simulated_verified',
        identity_verified_at: serverTimestamp(),
        verification_provider_reference: `simulation/${user.id}`,
        updated_at: serverTimestamp(),
      });
    });

    return toCurrentMember(user, (await getDocFromServer(ref)).data() as MemberProfile);
  });
}

/** "Rani W." atau "Rani" untuk nama tunggal. */
export function publicName(member: CurrentMember): string | null {
  if (!member.identityVerified) return null;
  return member.publicLastInitial
    ? `${member.publicFirstName} ${member.publicLastInitial}.`
    : member.publicFirstName;
}

export function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
}
