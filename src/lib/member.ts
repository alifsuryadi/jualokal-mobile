import { httpsCallable } from 'firebase/functions';

import { functions } from './firebase';

/** Sama dengan `CurrentMember` di functions/src/index.ts dan di web. */
export type BuyerTier = 'verified_buyer' | 'reliable_buyer' | 'trusted_buyer';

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

// Default SDK 70 detik terlalu lama untuk menahan splash; 10 detik cukup untuk emulator di LAN.
const CALL_TIMEOUT_MS = 10_000;

const ensureCallable = httpsCallable<Record<string, never>, CurrentMember>(functions, 'ensureMemberProfile', {
  timeout: CALL_TIMEOUT_MS,
});
const verifyCallable = httpsCallable<{ publicFirstName: string; publicLastName: string | null }, CurrentMember>(
  functions,
  'completeSimulatedVerification',
  { timeout: CALL_TIMEOUT_MS },
);

export async function ensureMemberProfile(): Promise<CurrentMember> {
  return (await ensureCallable({})).data;
}

export async function completeSimulatedVerification(
  publicFirstName: string,
  publicLastName: string | null,
): Promise<CurrentMember> {
  return (await verifyCallable({ publicFirstName, publicLastName })).data;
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
