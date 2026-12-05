/**
 * `getReactNativePersistence` ada di build React Native `@firebase/auth` (yang dipakai Metro
 * lewat kondisi "react-native"), tapi tidak ikut di tipe publik `firebase/auth`.
 * Deklarasi ini hanya menambahkan tipenya; implementasinya dari paket asli.
 */
import type { Persistence } from 'firebase/auth';

declare module 'firebase/auth' {
  interface ReactNativeAsyncStorage {
    setItem(key: string, value: string): Promise<void>;
    getItem(key: string): Promise<string | null>;
    removeItem(key: string): Promise<void>;
  }
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
