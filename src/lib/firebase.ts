import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, getReactNativePersistence, initializeAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

/**
 * Klien Firebase untuk app native.
 *
 * Dua mode, dipilih dari env saat bundle dibuat:
 * - **Emulator** (default, develop): Firebase Emulator Suite dengan project `demo-jualokal`
 *   (sama dengan web, ADR 0021), tanpa akun Firebase dan tanpa secret. Host emulator diambil
 *   dari alamat dev server Expo (IP LAN laptop), jadi HP di Wi-Fi yang sama bisa menjangkaunya.
 *   Bisa ditimpa dengan `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` di `.env.local`.
 * - **Hosted** (APK uji tim): project Firebase Spark. Aktif bila
 *   `EXPO_PUBLIC_FIREBASE_PROJECT_ID` dan `EXPO_PUBLIC_FIREBASE_API_KEY` diisi, biasanya di
 *   `.env.production.local` (tidak di-commit) supaya build release memakai project itu
 *   sementara `expo start` tetap memakai emulator.
 */

const hosted = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

/** `true` bila app memakai Firebase Emulator (develop), `false` untuk project hosted. */
export const USES_EMULATOR = !(hosted.apiKey && hosted.projectId);

const PROJECT_ID = USES_EMULATOR ? 'demo-jualokal' : (hosted.projectId as string);

function emulatorHost(): string {
  const override = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;
  if (override) return override;
  const devServer = Constants.expoConfig?.hostUri; // contoh "192.168.1.10:8081"
  return devServer?.split(':')[0] ?? '127.0.0.1';
}

const isFresh = getApps().length === 0;
const app = isFresh
  ? initializeApp(
      USES_EMULATOR
        ? { apiKey: 'demo-api-key', authDomain: `${PROJECT_ID}.firebaseapp.com`, projectId: PROJECT_ID }
        : {
            apiKey: hosted.apiKey,
            authDomain: hosted.authDomain ?? `${PROJECT_ID}.firebaseapp.com`,
            projectId: PROJECT_ID,
            ...(hosted.appId ? { appId: hosted.appId } : {}),
          },
    )
  : getApp();

export const EMULATOR_HOST = USES_EMULATOR ? emulatorHost() : null;

// Sesi disimpan di AsyncStorage supaya tetap masuk setelah app ditutup.
// Saat Fast Refresh modul ini dievaluasi ulang; initializeAuth hanya boleh sekali.
export const auth: Auth = isFresh
  ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })
  : getAuth(app);
export const db = getFirestore(app);

if (isFresh && EMULATOR_HOST) {
  connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, EMULATOR_HOST, 8080);
}
