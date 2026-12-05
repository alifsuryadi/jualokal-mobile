import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchNearby, type NearbyData } from './discovery';
import type { LatLng } from '@/domain/discovery';

/**
 * Lokasi saat app dipakai + data lapak sekitar untuk Beranda.
 *
 * Lokasi hanya foreground, dibaca saat layar dibuka atau diperbarui, disimpan di state
 * komponen saja (tidak ke AsyncStorage, Firestore, atau log), sesuai PRODUCT.md:
 * tidak ada riwayat lokasi dan tidak ada pelacakan terus-menerus.
 */

export type LocationState =
  | { status: 'checking' }
  | { status: 'needs-permission'; canAskAgain: boolean }
  | { status: 'unavailable' }
  | { status: 'ready'; position: LatLng; readAt: Date };

export type NearbyState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; data: NearbyData };

const POSITION_TIMEOUT_MS = 12_000;

export async function readPosition(): Promise<LatLng | null> {
  const fix = await readFix();
  return fix ? { lat: fix.lat, lng: fix.lng } : null;
}

/**
 * Satu kali baca posisi beserta akurasinya (meter, `null` bila tidak diketahui). Bila GPS
 * gagal, posisi terakhir sistem dipakai selama umurnya ≤ `lastKnownMaxAgeMs`.
 */
export async function readFix(lastKnownMaxAgeMs = 10 * 60_000): Promise<(LatLng & { accuracyM: number | null }) | null> {
  try {
    const current = await Promise.race([
      // High di fused provider memakai GPS sekaligus Wi-Fi/seluler. Balanced tidak memakai GPS,
      // sehingga gagal di tempat tanpa Wi-Fi (dan di emulator). Hanya sekali baca, bukan pelacakan.
      // Tanpa dialog "Location Accuracy" Google: kalau ditolak, getCurrentPosition gagal total
      // padahal GPS menyala. Tanpa dialog, provider yang tersedia tetap dipakai.
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), POSITION_TIMEOUT_MS)),
    ]);
    if (current) {
      return { lat: current.coords.latitude, lng: current.coords.longitude, accuracyM: current.coords.accuracy ?? null };
    }
  } catch {
    // GPS mati atau gagal: coba posisi terakhir yang diketahui sistem.
  }
  const last = await Location.getLastKnownPositionAsync({ maxAge: lastKnownMaxAgeMs }).catch(() => null);
  return last
    ? { lat: last.coords.latitude, lng: last.coords.longitude, accuracyM: last.coords.accuracy ?? null }
    : null;
}

export function useNearby() {
  const [location, setLocation] = useState<LocationState>({ status: 'checking' });
  const [nearby, setNearby] = useState<NearbyState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);
  const run = useRef(0);

  const load = useCallback(async (askPermission: boolean) => {
    const id = ++run.current;
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted && askPermission && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (id !== run.current) return;
    if (!permission.granted) {
      setLocation({ status: 'needs-permission', canAskAgain: permission.canAskAgain });
      setNearby({ status: 'idle' });
      return;
    }

    const position = await readPosition();
    if (id !== run.current) return;
    if (!position) {
      setLocation({ status: 'unavailable' });
      setNearby({ status: 'idle' });
      return;
    }
    setLocation({ status: 'ready', position, readAt: new Date() });

    setNearby((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    try {
      const data = await fetchNearby(position);
      if (id === run.current) setNearby({ status: 'ready', data });
    } catch {
      if (id === run.current) setNearby({ status: 'failed' });
    }
  }, []);

  useEffect(() => {
    // Membaca sistem eksternal (izin, GPS, Firestore); setState baru terjadi setelah await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
  }, [load]);

  /** Dipanggil dari tombol (bukan efek), jadi boleh langsung menandai sedang memuat. */
  const withBusy = useCallback(
    async (askPermission: boolean) => {
      setBusy(true);
      try {
        await load(askPermission);
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  return {
    location,
    nearby,
    /** True selama muat ulang yang dipicu tombol atau tarik-untuk-refresh. */
    busy,
    /** Membaca ulang lokasi dan data. */
    refresh: () => withBusy(false),
    /** Meminta izin lokasi (dialog sistem) lalu memuat. */
    requestPermission: () => withBusy(true),
  };
}
