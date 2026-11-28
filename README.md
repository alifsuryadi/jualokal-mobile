# Jualokal Mobile

App Android/iOS Jualokal: Expo (React Native) + TypeScript + expo-router.
Rencana dan keputusan ada di [MOBILE_PLAN.md](MOBILE_PLAN.md), produk di [PRODUCT.md](PRODUCT.md),
sistem desain di [DESIGN.md](DESIGN.md).

## Menjalankan untuk pengembangan

Butuh Node, Java 11+ (untuk emulator Firestore), dan Expo Go di HP. Tidak butuh akun Firebase:
semuanya jalan di Firebase Emulator Suite dengan project `demo-jualokal` (sama dengan web).

```bash
npm install
npm --prefix functions install
```

Terminal 1, backend (Auth, Firestore, Functions):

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

UI emulator: http://127.0.0.1:4000. Data emulator disimpan di `.emulator-data/` saat emulator
dihentikan dengan Ctrl+C, jadi akun uji tetap ada di sesi berikutnya.

## Struktur

- `src/app/`: rute expo-router (onboarding, masuk/daftar, verifikasi, izin lokasi, tab).
- `src/theme/`: token desain (terang/gelap) dari `.impeccable/design.json` dan `DESIGN.md`.
- `src/lib/`: klien Firebase, sesi, dan panggilan ke backend.
- `functions/`: Cloud Functions bersama (port dari server functions web). Fase 3 berisi
  `ensureMemberProfile` dan `completeSimulatedVerification`.
- `firestore.rules`: salinan dari repo web; jaga tetap sama.
