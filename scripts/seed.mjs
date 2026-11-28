// Mengisi emulator Firestore dengan lapak dan listing contoh di sekitar sebuah titik.
//
//   npm run seed -- <lat> <lng>
//   contoh: npm run seed -- -6.1937 106.8892
//
// Titik itu sebaiknya lokasi HP saat menguji (Google Maps → tekan lama → salin koordinat).
// Hanya untuk emulator: skrip menolak berjalan kalau emulator Firestore tidak terjangkau.
// Id dokumen tetap (`seed-…`), jadi aman dijalankan berulang; titik baru menimpa yang lama.
//
// Tidak ada Home Anchor yang disimpan. Anchor contoh hanya dipakai di sini untuk menghitung
// titik area publik (dibulatkan ±1 km), sama seperti nanti saat seller aktivasi.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, Timestamp, writeBatch } from 'firebase/firestore';

import { distanceBand, distanceKm, snapToAreaCell } from '../src/domain/discovery.ts';

const [latArg, lngArg] = process.argv.slice(2);
const center = { lat: Number(latArg), lng: Number(lngArg) };
if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng) || Math.abs(center.lat) > 90 || Math.abs(center.lng) > 180) {
  console.error('Pakai: npm run seed -- <lat> <lng>   (contoh: npm run seed -- -6.1937 106.8892)');
  process.exit(1);
}

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
try {
  await fetch(`http://${host}:${port}/`, { signal: AbortSignal.timeout(2000) });
} catch {
  console.error(`Emulator Firestore tidak terjangkau di ${host}:${port}. Jalankan dulu: npm run emulators`);
  process.exit(1);
}

/** Titik sejauh `km` dari pusat ke arah `bearingDeg` (0 = utara, 90 = timur). */
function offset(km, bearingDeg) {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (km * Math.cos(rad)) / 111.195;
  const dLng = (km * Math.sin(rad)) / (111.195 * Math.cos((center.lat * Math.PI) / 180));
  return { lat: center.lat + dLat, lng: center.lng + dLng };
}

const raniAnchor = offset(0.3, 10);
const sellers = [
  // < 1 km
  { id: 'seed-rani', name: 'Rani W.', handovers: 12, partners: 9, anchor: raniAnchor },
  // Sel yang sama dengan Rani → di peta digabung jadi grup.
  { id: 'seed-bayu', name: 'Bayu P.', handovers: 3, partners: 3, anchor: { lat: raniAnchor.lat, lng: raniAnchor.lng } },
  // 1–3 km
  { id: 'seed-sari', name: 'Sari K.', handovers: 27, partners: 20, anchor: offset(2, 190) },
  // 3–5 km
  { id: 'seed-dimas', name: 'Dimas A.', handovers: 0, partners: 0, anchor: offset(4, 270) },
  // 5–10 km
  { id: 'seed-lina', name: 'Lina M.', handovers: 5, partners: 4, anchor: offset(7, 45) },
  // Di luar 10 km → tidak boleh muncul.
  { id: 'seed-joko', name: 'Joko T.', handovers: 8, partners: 6, anchor: offset(14, 135) },
];

const HOUR = 3_600_000;
const now = Date.now();
// Kategori `mainan` sengaja kosong untuk menguji "kategori kosong".
const DETAILS = {
  "seed-l01": {
    "defects": "Benang lepas sedikit di ujung lengan kiri.",
    "included": "Tanpa ikat pinggang.",
    "size": "M, lingkar dada 92 cm"
  },
  "seed-l02": {
    "defects": "Goresan halus di pelat atas. Tutup baterai agak longgar, masih menutup rapat.",
    "included": "Tali kamera, tutup lensa. Tanpa baterai.",
    "size": "11 × 6,5 × 4 cm, 280 g"
  },
  "seed-l03": {
    "defects": null,
    "included": null,
    "size": "Lingkar kepala 56–58 cm"
  },
  "seed-l04": {
    "defects": "Kulit sedikit pudar di sudut bawah.",
    "included": "Tali selempang bisa dilepas.",
    "size": "24 × 18 × 8 cm"
  },
  "seed-l06": {
    "defects": "Sol kanan agak aus di tumit.",
    "included": "Tanpa kotak.",
    "size": "EU 42"
  },
  "seed-l07": {
    "defects": "Kap lampu ada noda kecil.",
    "included": "Lampu dan 3 buku novel.",
    "size": null
  },
  "seed-l08": {
    "defects": "Layar ada goresan tipis.",
    "included": "Charger dan kartu memori 8 GB.",
    "size": null
  }
};

const listings = [
  { id: 'seed-l01', seller: 'seed-rani', title: 'Gaun batik midi', category: 'pakaian', condition: 'seperti_baru', price: 120_000, photo: 'dress', ageH: 2 },
  { id: 'seed-l02', seller: 'seed-rani', title: 'Kamera saku film', category: 'elektronik_kecil', condition: 'baik', price: 450_000, photo: 'camera', ageH: 5 },
  { id: 'seed-l03', seller: 'seed-rani', title: 'Topi kanvas', category: 'aksesori', condition: 'sangat_baik', price: 35_000, photo: 'cap', ageH: 30 },
  { id: 'seed-l04', seller: 'seed-bayu', title: 'Tas kulit selempang', category: 'aksesori', condition: 'sangat_baik', price: 210_000, photo: 'handbag', ageH: 1 },
  { id: 'seed-l05', seller: 'seed-bayu', title: 'Rok lipit', category: 'pakaian', condition: 'baik', price: 75_000, photo: 'dress', ageH: 50 },
  { id: 'seed-l06', seller: 'seed-sari', title: 'Sepatu kanvas, 42', category: 'pakaian', condition: 'baik', price: 180_000, photo: 'sneakers', ageH: 3 },
  { id: 'seed-l07', seller: 'seed-sari', title: 'Lampu meja + 3 buku', category: 'buku', condition: 'cukup', price: 95_000, photo: 'books-lamp', ageH: 20 },
  { id: 'seed-l08', seller: 'seed-dimas', title: 'Kamera digital lama', category: 'elektronik_kecil', condition: 'cukup', price: 1_250_000, photo: 'camera', ageH: 8 },
  { id: 'seed-l09', seller: 'seed-dimas', title: 'Topi rajut (terjual)', category: 'aksesori', condition: 'baik', price: 40_000, photo: 'cap', ageH: 70, status: 'sold' },
  { id: 'seed-l10', seller: 'seed-lina', title: 'Set cat air', category: 'hobi', condition: 'seperti_baru', price: 60_000, photo: 'books-lamp', ageH: 4 },
  { id: 'seed-l11', seller: 'seed-lina', title: 'Tas belanja kanvas', category: 'rumah_tangga', condition: 'baik', price: 25_000, photo: 'handbag', ageH: 12 },
  { id: 'seed-l12', seller: 'seed-joko', title: 'Sepatu lari, 40', category: 'pakaian', condition: 'cukup', price: 150_000, photo: 'sneakers', ageH: 6 },
];

const env = await initializeTestEnvironment({
  projectId: 'demo-jualokal',
  firestore: { host, port: Number(port) },
});

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const batch = writeBatch(db);
  const areas = new Map();

  for (const seller of sellers) {
    const area = snapToAreaCell(seller.anchor);
    areas.set(seller.id, area);
    batch.set(doc(db, 'lapak', seller.id), {
      seller_id: seller.id,
      public_name: seller.name,
      successful_handover_count: seller.handovers,
      transaction_partner_count: seller.partners,
      area_lat: area.lat,
      area_lng: area.lng,
      area_row: area.row,
      area_col: area.col,
      area_cell: area.cell,
      is_active: true,
      active_listing_count: listings.filter((l) => l.seller === seller.id && (l.status ?? 'active') === 'active').length,
      last_listing_id: null,
      created_at: Timestamp.fromMillis(now),
      updated_at: Timestamp.fromMillis(now),
    });
  }

  for (const item of listings) {
    const area = areas.get(item.seller);
    batch.set(doc(db, 'listings', item.id), {
      listing_id: item.id,
      seller_id: item.seller,
      title: item.title,
      category: item.category,
      condition: item.condition,
      price_idr: item.price,
      photo_keys: [item.photo],
      status: item.status ?? 'active',
      published_at: Timestamp.fromMillis(now - item.ageH * HOUR),
      area_lat: area.lat,
      area_lng: area.lng,
      defects: DETAILS[item.id]?.defects ?? null,
      included: DETAILS[item.id]?.included ?? null,
      size: DETAILS[item.id]?.size ?? null,
    });
  }

  await batch.commit();
});

await env.cleanup();
console.log(`Seed selesai: ${sellers.length} lapak, ${listings.length} listing di sekitar ${center.lat}, ${center.lng}.`);
for (const seller of sellers) {
  const band = distanceBand(distanceKm(center, snapToAreaCell(seller.anchor))) ?? 'di luar 10 km';
  console.log(`  ${seller.name.padEnd(9)} ${band}`);
}
console.log('Dari titik itu: 5 lapak dan 10 barang aktif tampil (Joko di luar 10 km). Kategori Mainan kosong.');
