import { parsePhotonPlaces, placeSearchBox, type Place, type PlacePoint } from '@/domain/place';

/**
 * Cari tempat lewat Photon (geocoder gratis berbasis OpenStreetMap, komoot). Yang dikirim hanya
 * kata kunci dan titik area publik lapak (sudah dibulatkan ±1 km), bukan GPS siapa pun. Layanan
 * ini dipakai bersama, jadi pemanggil wajib menunda ketikan (debounce) dan membatalkan
 * permintaan lama.
 */
const PHOTON_URL = 'https://photon.komoot.io/api/';

/**
 * Photon menolak User-Agent bawaan okhttp (403), jadi app mengirim UA sendiri. Sengaja netral:
 * tanpa data anggota. Boleh diganti nama app kalau ingin dikenali pengelola layanan.
 */
const USER_AGENT = 'MarketplaceApp/0.1 (Android; place search)';

export async function searchPlaces(query: string, area: PlacePoint, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({
    q: query.trim(),
    limit: '10',
    lat: String(area.lat),
    lon: String(area.lng),
    bbox: placeSearchBox(area).join(','),
  });
  const response = await fetch(`${PHOTON_URL}?${params.toString()}`, {
    signal,
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`photon ${response.status}`);
  return parsePhotonPlaces(await response.json(), area);
}
