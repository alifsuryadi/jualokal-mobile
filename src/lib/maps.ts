import { Linking, Platform } from 'react-native';

/**
 * Buka titik serah terima di app peta HP (Google Maps di Android, Apple Maps di iOS) supaya
 * pembeli bisa melihat letaknya dan minta rute. Yang dikirim hanya titik umum yang dipilih
 * penjual, bukan lokasi siapa pun. Kalau app peta tidak tersedia, jatuh ke Google Maps web.
 */
export async function openInMaps(point: { lat: number; lng: number; label: string }): Promise<void> {
  const coords = `${point.lat},${point.lng}`;
  const label = encodeURIComponent(point.label);
  const native = Platform.OS === 'ios' ? `maps:?ll=${coords}&q=${label}` : `geo:${coords}?q=${coords}(${label})`;
  try {
    await Linking.openURL(native);
  } catch {
    await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${coords}`);
  }
}
