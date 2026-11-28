/**
 * Backend bersama Jualokal (Cloud Functions for Firebase).
 *
 * Fase 3 hanya berisi dua callable untuk akun. Keduanya port langsung dari server
 * functions web (`jualokal/src/utils/auth.ts` dan `firebase.server.ts`, dev @ 2ab8ee1):
 * nama field, enum, batas validasi, dan transaksi "hanya dari unverified" sama persis,
 * supaya web dan mobile memakai dokumen `member_profiles/{uid}` yang sama.
 *
 * Aturan privasi:
 * - uid hanya diambil dari konteks auth yang sudah diverifikasi, tidak pernah dari input.
 * - Yang dikembalikan bentuk `CurrentMember`, bukan dokumen mentah.
 * - Nama belakang lengkap tidak disimpan dan tidak di-log; hanya inisialnya.
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';

initializeApp();

type IdentityVerificationStatus = 'unverified' | 'simulated_verified';
type BuyerTier = 'verified_buyer' | 'reliable_buyer' | 'trusted_buyer';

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

const MEMBER_PROFILES = 'member_profiles';

function profileRef(memberId: string) {
  return getFirestore().collection(MEMBER_PROFILES).doc(memberId);
}

function requireUser(request: CallableRequest<unknown>) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sesi tidak ditemukan.');
  return { id: request.auth.uid, email: (request.auth.token.email as string | undefined) ?? '' };
}

/** Sama dengan `loadOrCreateMemberProfile` di web: profil unverified dibuat saat pertama dipakai. */
async function loadOrCreateMemberProfile(memberId: string): Promise<MemberProfile> {
  const ref = profileRef(memberId);
  await getFirestore().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) return;
    transaction.create(ref, {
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
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const profile = (await ref.get()).data() as MemberProfile | undefined;
  if (profile === undefined) throw new HttpsError('internal', 'Profil belum tersedia.');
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
    throw new HttpsError('internal', 'Identitas publik belum lengkap.');
  }
  return {
    ...base,
    identityVerified: true,
    publicFirstName: profile.public_first_name,
    publicLastInitial: profile.public_last_initial,
  };
}

/** Pengganti `getCurrentMember` + `createSession` di web untuk klien native. */
export const ensureMemberProfile = onCall(async (request): Promise<CurrentMember> => {
  const user = requireUser(request);
  const profile = await loadOrCreateMemberProfile(user.id);
  return toCurrentMember(user, profile);
});

/** Validasi sama dengan `parseVerificationInput` di web. */
function parseVerificationInput(input: unknown) {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('publicFirstName' in input) ||
    typeof input.publicFirstName !== 'string'
  ) {
    throw new HttpsError('invalid-argument', 'Nama depan wajib diisi.');
  }

  const publicFirstName = input.publicFirstName.trim();
  const publicLastName =
    'publicLastName' in input && typeof input.publicLastName === 'string' ? input.publicLastName.trim() : '';

  if (publicFirstName.length === 0 || publicFirstName.length > 50 || publicLastName.length > 100) {
    throw new HttpsError('invalid-argument', 'Masukkan nama yang valid.');
  }

  return { publicFirstName, publicLastName: publicLastName.length === 0 ? null : publicLastName };
}

/** Port `completeSimulatedIdentityVerification`: hanya dari status unverified. */
export const completeSimulatedVerification = onCall(async (request): Promise<CurrentMember> => {
  const user = requireUser(request);
  const data = parseVerificationInput(request.data);

  await loadOrCreateMemberProfile(user.id);
  const ref = profileRef(user.id);
  await getFirestore().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const profile = snapshot.data() as MemberProfile | undefined;
    if (profile?.identity_verification_status !== 'unverified') {
      throw new HttpsError('failed-precondition', 'Akun ini sudah terverifikasi.');
    }
    transaction.update(ref, {
      public_first_name: data.publicFirstName,
      public_last_initial:
        data.publicLastName === null ? null : data.publicLastName.charAt(0).toUpperCase(),
      identity_verification_status: 'simulated_verified',
      identity_verified_at: FieldValue.serverTimestamp(),
      verification_provider_reference: `simulation/${user.id}`,
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const profile = (await ref.get()).data() as MemberProfile;
  return toCurrentMember(user, profile);
});
