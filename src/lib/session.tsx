import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { auth, USES_EMULATOR } from './firebase';
import { completeSimulatedVerification, ensureMemberProfile, errorCode, type CurrentMember } from './member';

/**
 * Status akun untuk seluruh app: onboarding, sesi Firebase, dan profil member.
 *
 * Sesi dianggap "masuk" hanya setelah profil berhasil dimuat dari backend, supaya
 * layar tidak sempat menampilkan tab sebelum status verifikasi diketahui.
 * Lokasi tidak pernah disimpan; yang disimpan hanya tanda bahwa penjelasan izin
 * lokasi sudah pernah ditampilkan.
 */

const ONBOARDING_KEY = 'jualokal.onboarding-selesai.v1';
const LOCATION_INTRO_KEY = 'jualokal.izin-lokasi-ditanya.v1';
const BOOT_TIMEOUT_MS = 8_000;

type Session = {
  ready: boolean;
  onboardingDone: boolean;
  locationAsked: boolean;
  member: CurrentMember | null;
  /** Akun Firebase ada, tapi profil gagal dimuat (mis. backend tidak terjangkau). */
  restoreError: boolean;
  finishOnboarding: () => Promise<void>;
  markLocationAsked: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  verify: (firstName: string, lastName: string | null) => Promise<void>;
  retryRestore: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [authResolved, setAuthResolved] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [locationAsked, setLocationAsked] = useState(false);
  const [member, setMember] = useState<CurrentMember | null>(null);
  const [restoreError, setRestoreError] = useState(false);
  // Saat masuk/daftar manual, profil dimuat oleh aksi itu sendiri, bukan oleh listener.
  const manualAuth = useRef(false);
  const authInitDone = useRef(false);

  useEffect(() => {
    AsyncStorage.multiGet([ONBOARDING_KEY, LOCATION_INTRO_KEY])
      .then(([[, onboarding], [, location]]) => {
        setOnboardingDone(onboarding === '1');
        setLocationAsked(location === '1');
      })
      .finally(() => setPrefsLoaded(true));
  }, []);

  const loadMember = useCallback(async () => {
    try {
      setMember(await ensureMemberProfile());
      setRestoreError(false);
    } catch (error) {
      if (errorCode(error) === 'member/session-revoked') {
        // Sesi dicabut (mis. keluar dari semua perangkat di web): kembali ke layar masuk.
        await firebaseSignOut(auth);
        setMember(null);
        setRestoreError(false);
      } else {
        setRestoreError(true);
      }
    }
  }, []);

  useEffect(() => {
    // Dengan sesi tersimpan, Firebase Auth memuat ulang user ke server sebelum listener
    // terpanggil (timeout bawaan 30–60 detik). Kalau server tidak terjangkau, jangan
    // tahan layar selama itu: setelah BOOT_TIMEOUT_MS tampilkan layar "Belum bisa terhubung".
    // Tanpa sesi tersimpan, Auth siap seketika sehingga timer ini tidak pernah terpakai.
    const bootTimer = setTimeout(() => {
      if (authInitDone.current) return;
      setRestoreError(true);
      setAuthResolved(true);
    }, BOOT_TIMEOUT_MS);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      authInitDone.current = true;
      clearTimeout(bootTimer);
      if (manualAuth.current) return;
      if (user) {
        await loadMember();
      } else {
        setMember(null);
        setRestoreError(false);
      }
      setAuthResolved(true);
    });

    return () => {
      clearTimeout(bootTimer);
      unsubscribe();
    };
  }, [loadMember]);

  const retryRestore = useCallback(async () => {
    // Jangan panggil backend sebelum Auth selesai memuat sesi: tanpa token, server akan
    // menolak dan user tersimpan akan ikut terhapus.
    if (!authInitDone.current) {
      await Promise.race([auth.authStateReady(), new Promise((r) => setTimeout(r, BOOT_TIMEOUT_MS))]);
      return; // Listener di atas yang melanjutkan begitu Auth siap.
    }
    if (auth.currentUser) await loadMember();
  }, [loadMember]);

  const runManualAuth = useCallback(async (action: () => Promise<unknown>) => {
    manualAuth.current = true;
    try {
      await action();
      try {
        setMember(await ensureMemberProfile());
        setRestoreError(false);
      } catch (error) {
        await firebaseSignOut(auth);
        throw error;
      }
    } finally {
      manualAuth.current = false;
    }
  }, []);

  const value = useMemo<Session>(
    () => ({
      ready: prefsLoaded && authResolved,
      onboardingDone,
      locationAsked,
      member,
      restoreError,
      finishOnboarding: async () => {
        await AsyncStorage.setItem(ONBOARDING_KEY, '1');
        setOnboardingDone(true);
      },
      markLocationAsked: async () => {
        await AsyncStorage.setItem(LOCATION_INTRO_KEY, '1');
        setLocationAsked(true);
      },
      signIn: (email, password) =>
        runManualAuth(() => signInWithEmailAndPassword(auth, email.trim(), password)),
      register: (email, password) =>
        runManualAuth(() => createUserWithEmailAndPassword(auth, email.trim(), password)),
      verify: async (firstName, lastName) => {
        setMember(await completeSimulatedVerification(firstName, lastName));
      },
      retryRestore,
      signOut: async () => {
        await firebaseSignOut(auth);
        setMember(null);
        setRestoreError(false);
      },
    }),
    [prefsLoaded, authResolved, onboardingDone, locationAsked, member, restoreError, runManualAuth, retryRestore],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession dipakai di luar SessionProvider.');
  return session;
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Kirim tautan untuk membuat kata sandi baru. Project hosted memakai perlindungan enumerasi
 * email, jadi email yang tidak terdaftar juga "berhasil" tanpa email terkirim. Emulator Auth
 * tidak punya perlindungan itu dan menjawab `user-not-found`; jawaban itu disamakan supaya
 * layar tidak pernah membocorkan apakah sebuah email terdaftar.
 */
export async function sendPasswordReset(email: string): Promise<void> {
  const trimmed = email.trim();
  if (!EMAIL_SHAPE.test(trimmed)) throw Object.assign(new Error('Format email salah.'), { code: 'auth/invalid-email' });
  auth.languageCode = 'id';
  try {
    await sendPasswordResetEmail(auth, trimmed);
  } catch (error) {
    if (errorCode(error) !== 'auth/user-not-found') throw error;
  }
}

/** Pesan galat yang tenang dan jelas untuk kode Firebase Auth dan `MemberError`. */
export function friendlyAuthError(error: unknown): string {
  switch (errorCode(error)) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi salah.';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'Format email belum benar.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Coba masuk.';
    case 'auth/weak-password':
      return 'Kata sandi minimal 6 karakter.';
    case 'member/session-revoked':
      return 'Sesi berakhir. Silakan masuk lagi.';
    case 'member/already-verified':
      return 'Akun ini sudah terverifikasi.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
    case 'auth/network-request-failed':
    case 'member/unavailable':
      return USES_EMULATOR
        ? 'Belum bisa terhubung ke server. Pastikan HP satu Wi-Fi dengan laptop yang menjalankan emulator.'
        : 'Belum bisa terhubung ke server. Pastikan HP tersambung ke internet, lalu coba lagi.';
    default:
      return 'Ada yang tidak beres. Coba lagi sebentar lagi.';
  }
}
