import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, getReactNativePersistence, initializeAuth, type Auth } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

/**
 * Klien Firebase untuk app native.
 *
 * Fase 3 hanya memakai Firebase Emulator Suite dengan project `demo-jualokal`
 * (sama dengan web, ADR 0021): tanpa akun Firebase, tanpa secret. Konfigurasi
 * project hosted menyusul saat projectnya ada.
 *
 * Host emulator diambil dari alamat dev server Expo (IP LAN laptop), jadi HP di
 * Wi-Fi yang sama bisa menjangkaunya. Bisa ditimpa dengan
 * `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` di `.env.local`.
 */

const PROJECT_ID = 'demo-jualokal';
const REGION = 'us-central1';

function emulatorHost(): string {
  const override = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;
  if (override) return override;
  const devServer = Constants.expoConfig?.hostUri; // contoh "192.168.1.10:8081"
  return devServer?.split(':')[0] ?? '127.0.0.1';
}

const isFresh = getApps().length === 0;
const app = isFresh
  ? initializeApp({
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
    })
  : getApp();

export const EMULATOR_HOST = emulatorHost();

// Sesi disimpan di AsyncStorage supaya tetap masuk setelah app ditutup.
// Saat Fast Refresh modul ini dievaluasi ulang; initializeAuth hanya boleh sekali.
export const auth: Auth = isFresh
  ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })
  : getAuth(app);
export const functions = getFunctions(app, REGION);

if (isFresh) {
  connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
  connectFunctionsEmulator(functions, EMULATOR_HOST, 5001);
}
