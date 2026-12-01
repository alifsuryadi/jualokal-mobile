# Jualokal Mobile

App Android/iOS Jualokal: Expo (React Native) + TypeScript + expo-router.
Rencana dan keputusan ada di [MOBILE_PLAN.md](MOBILE_PLAN.md), produk di [PRODUCT.md](PRODUCT.md),
sistem desain di [DESIGN.md](DESIGN.md).

## Menjalankan untuk pengembangan

Butuh Node 22.18+ (skrip seed dan uji domain menjalankan file `.ts` langsung), Java 11+ (untuk emulator Firestore), dan Expo Go di HP. Tidak butuh akun Firebase:
semuanya jalan di Firebase Emulator Suite dengan project `demo-jualokal` (sama dengan web).

```bash
npm install
```

Terminal 1, backend (Auth + Firestore):

```bash
npm run emulators
```

Terminal 2, app:

```bash
npx expo start
```

Scan QR dengan Expo Go. HP harus satu Wi-Fi dengan laptop; app menghubungi emulator di IP
laptop yang sama dengan dev server Expo. Kalau perlu alamat lain, buat `.env.local` berisi
`EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=<ip-laptop>`.

Data contoh untuk Beranda (lapak dan barang di sekitar lokasimu), dijalankan saat emulator
menyala. Ambil koordinat HP dari Google Maps (tekan lama titik lokasimu, lalu salin angkanya):

```bash
npm run seed -- -6.1937 106.8892
```

Peta butuh internet di HP (tile dari OpenFreeMap). Aplikasi tidak menyimpan lokasimu.

UI emulator: http://127.0.0.1:4000. Data emulator disimpan di `.emulator-data/` saat emulator
dihentikan dengan Ctrl+C, jadi akun uji tetap ada di sesi berikutnya.

## Dev build Android (disarankan)

Platform utama adalah Android (lihat MOBILE_PLAN §7). Fitur dengan kode native (peta MapLibre,
Google Sign-In) tidak jalan di Expo Go, jadi pengembangan memakai dev build (`expo-dev-client`).
Nama paket: `com.jualokal.app`.

Build lokal ke emulator atau HP yang tersambung USB (butuh Android Studio/SDK dan JDK 17+):

```bash
npx expo run:android
```

Perintah ini membuat folder `android/` (diabaikan git, dibuat ulang dari `app.json`), memasang
app "Jualokal" versi debug, lalu menjalankan Metro. Setelah terpasang, cukup `npx expo start`
dan buka app Jualokal di HP; tidak perlu build ulang kecuali ada paket native baru.

## APK uji tim (release, dibangun lokal)

APK release memakai project Firebase Spark (hosted), bukan emulator, dan dibagikan langsung ke
tim tanpa Play Console (MOBILE_PLAN §7). Langkah sekali saja:

1. Salin `.env.production.local.example` menjadi `.env.production.local`, lalu isi dari
   Firebase Console (Project settings → General → Your apps → app Web → Config). File ini tidak
   di-commit. Build release membacanya; `npx expo start` tetap memakai emulator.
2. Keystore release disimpan di luar repo (`~/.jualokal-keys/jualokal-release.jks`) dan
   kata sandinya di `~/.gradle/gradle.properties` (`JUALOKAL_UPLOAD_*`). Plugin
   `plugins/withReleaseSigning.js` memakainya; tanpa properti itu build jatuh ke keystore debug.
   Simpan keystore dan kata sandinya baik-baik: update APK hanya bisa dipasang di atas versi lama
   bila ditandatangani kunci yang sama.
3. Rules dan index dipasang ke project itu (perlu `npx firebase login`):

```bash
npx firebase deploy --only firestore --project <project-id>
```

Setiap kali membangun APK (naikkan `android.versionCode` di `app.json` untuk update):

```bash
npx expo prebuild --platform android
```

```bash
npx expo run:android --variant release
```

`run:android --variant release` berjalan dalam mode production, jadi `.env.production.local`
ikut terbaca (Gradle langsung tidak menjamin ini). Hasilnya di
`android/app/build/outputs/apk/release/app-release.apk`.

## Struktur

- `src/app/`: rute expo-router (onboarding, masuk/daftar, verifikasi, izin lokasi, tab).
- `src/theme/`: token desain (terang/gelap) dari `.impeccable/design.json` dan `DESIGN.md`.
- `src/lib/`: klien Firebase, sesi, dan profil member (ditulis langsung ke Firestore).
- `firestore.rules`: penjaga utama data (paket Spark, tanpa Cloud Functions; lihat MOBILE_PLAN §7).
  Uji dengan `npm run test:rules`. Repo web harus memakai file yang sama kalau berbagi project.
- `scripts/rules.test.mjs`: uji rules (`node --test` + `@firebase/rules-unit-testing`).
- `src/domain/`: aturan murni (discovery, band jarak, titik area ±1 km, validasi dan bentuk
  dokumen jual). Uji: `npm run test:domain`.
- `src/app/jual/`: aktivasi seller (pilih titik awal di peta) dan tambah barang (3–5 foto,
  dikompres di HP lalu disimpan di Firestore).
- `scripts/rules-jual.test.mjs`: uji rules seller, kuota slot, listing, dan foto. Memakai
  pembentuk dokumen yang sama dengan app.
- `scripts/seed.mjs`: data contoh lapak/listing untuk emulator (`npm run seed -- <lat> <lng>`).
