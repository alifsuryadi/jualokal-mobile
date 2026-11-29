# Jualokal Mobile — rencana awal

Status: draf untuk didiskusikan dengan tim (2026-11-28). Belum ada repo, belum ada kode.
Sumber: `beb3k/jualokal` branch `dev` @ `2ab8ee1`, hasil meeting tim.

---

## 1. Kondisi project website sekarang

**Yang sudah nyata (persisted):**
- Login/daftar email + Google (Firebase Auth), sign-out, dashboard terproteksi.
- Profil member `member_profiles` di Firestore + verifikasi identitas **simulasi**.
- Semua logika berjalan di emulator Firebase (`demo-jualokal`). **Belum ada project Firebase hosted.**

**Yang masih Demo Mode (client-side, data palsu, di browser saja):**
- Discovery peta (MapLibre + OpenFreeMap), Seller Marker, List View, filter kategori.
- Listing, Checkout Hold 5 menit, Purchase Snapshot, Escrow simulasi.
- Penjadwalan handover, Presence Check 100 m, konfirmasi ganda, mismatch, no-show.
- Buyer Tier, Reliability Strike, Safety Report.

Di `REAL_APP_BUILD.md`, semua fase setelah profil (Seller Activation, listing, discovery, checkout,
handover, trust) masih **Pending**. Artinya: **app mobile belum punya backend untuk dipakai**,
kecuali auth + profil.

**Kabar baik:** modul domain `discovery.ts`, `checkout.ts`, `handover.ts`, `trust.ts`, `safety.ts`,
`map-points.ts` adalah TypeScript murni tanpa import React/DOM. Aturannya bisa dipakai ulang
di React Native (dan di backend) tanpa ditulis ulang.

**Masalah arsitektur untuk mobile:** logika privileged web ada di TanStack server functions dengan
cookie httpOnly `__session`. App native tidak cocok memakai pola itu. Perlu satu API bersama
(rekomendasi: Cloud Functions for Firebase, diverifikasi dengan Firebase ID token) yang dipakai
web **dan** mobile.

**Identitas visual terbaru (landing "Pond"):** forest `#173c2b`, lime `#ccfb5e`, canvas `#f4fbef`,
cream `#f7f1e5`, espresso `#31130d`; EB Garamond (display), Inter (teks), JetBrains Mono (angka/label).
App mobile sebaiknya satu keluarga dengan ini, bukan tema baru.

---

## 2. Hasil meeting vs aturan produk yang sekarang

`docs/PRODUCT.md` dibekukan untuk hackathon. Beberapa poin meeting **bertentangan** dengan ADR,
jadi tiap perubahan perlu ADR baru (disepakati tim) sebelum dibangun.

| Hasil meeting | Aturan sekarang | Perubahan yang dibutuhkan | Perlu dipastikan |
|---|---|---|---|
| Mobile app | ADR 0011: web mobile-first, native ditunda | ADR baru: app native Android/iOS | Android dulu atau keduanya? |
| Map original | Peta jalan nyata OpenFreeMap + mode Clean/Detailed | ? | **Artinya apa?** Peta asli (Google/OSM) atau peta ilustrasi khas Jualokal? |
| Fitur chat (quick chat) | ADR 0004 + PRODUCT: **tidak ada chat bebas**, hanya Structured Question | ADR baru: quick chat | Pesan template (tombol cepat) saja, atau ketik bebas + filter nomor HP/link? |
| Payment gateway | ADR 0006: Payment Partner berlisensi; prototipe simulasi | Integrasi gateway (Midtrans / Xendit) | Sandbox dulu atau uang asli? Siapa pemegang dana (escrow)? |
| Setelah diajukan maks 3 hari harus selesai | Handover harus mulai ≤ 48 jam setelah bayar | 48 jam → 72 jam (3 hari) | "Diajukan" = setelah bayar, atau setelah checkout dimulai? |
| Tier: basic, verified, trusted | Buyer Tier: Verified (1), Reliable (3), Trusted (5) pembelian aktif | Ganti nama tier, mungkin berlaku untuk buyer **dan** seller | Syarat naik tier tetap jumlah handover sukses? |
| Lokasi seller maks 3 km, titik awal pilih sendiri | Seller Convenience Zone 1 km dari Home Anchor (privat) | Zona 1 km → 3 km; seller memilih Home Anchor di peta | 3 km itu zona titik serah, atau jarak penanda di peta? |
| Buyer lihat maks 10 km dari GPS | Discovery Radius 2 km (batas permanen 10 km, ADR 0008) | Radius 2 km → 10 km | Distance Band baru, mis. `< 1 km`, `1–3 km`, `3–5 km`, `5–10 km` (jarak persis tetap disembunyikan) |
| Maks 5 produk per seller, naik tier baru bisa lebih | Tidak ada batas listing | Kuota listing per tier seller | Angka per tier? (mis. 5 / 10 / 20) |
| Website lebih ke thrifting | Barang bekas pribadi, 7 kategori | Positioning & copy | Kategori berubah (fokus fashion) atau hanya branding? |
| Revenue: fee transaksi + beli slot listing | Transaction Price tanpa fee | Fee transaksi + produk "slot tambahan" | Berapa %? Dibayar buyer atau dipotong dari seller? Harga slot? |

**Batasan privasi yang tetap berlaku (tidak ikut berubah):**
- Home Anchor seller tidak pernah dikirim ke client mana pun.
- Buyer hanya melihat Distance Band, bukan jarak persis.
- Lokasi buyer tidak disimpan sebagai riwayat.
- Tidak ada pertukaran kontak/alamat/pembayaran di luar app. Jika ada quick chat, ini harus difilter.

---

## 3. Rekomendasi arsitektur

| Bagian | Pilihan | Alasan |
|---|---|---|
| App | **Expo (React Native) + TypeScript + expo-router** | Satu kode untuk Android/iOS, build & rilis lewat EAS, modul domain TS bisa dipakai ulang |
| Peta | `@maplibre/maplibre-react-native` + style OpenFreeMap (sama dengan web) | Konsisten dengan web, tanpa API key. Butuh **dev build** (tidak jalan di Expo Go) |
| Auth | Firebase Auth (email + Google Sign-In native) | Akun sama dengan website |
| Data | Firestore, rules tetap "client hanya baca miliknya" | Penulisan privileged lewat backend |
| Backend bersama | ~~Cloud Functions for Firebase~~ → **client + Firestore rules** (Spark, lihat §7) | Cloud Functions butuh paket Blaze (berbayar). Untuk capstone, aturan dijaga di rules |
| Chat | Firestore subcollection per transaksi + listener realtime | Quick chat terikat transaksi, bukan DM bebas |
| Payment | **Simulasi** (lihat §7) | Gateway butuh webhook di server (Blaze). Tidak dikejar untuk capstone |
| Notifikasi | Expo Notifications (FCM/APNs) | Chat, jadwal, deadline 3 hari |
| Lokasi | `expo-location`, hanya saat app dipakai | Sesuai aturan "tidak ada tracking terus-menerus" |
| Kode bersama | Folder `domain/` (salin dulu dari web, nanti jadi paket bersama) | Aturan tier, band, deadline tetap satu sumber |

**Konsekuensi penting:** backend bersama ini bukan pekerjaan mobile saja. Perlu disepakati siapa
yang membangun Cloud Functions (kamu, teman web, atau bersama) karena website juga harus pindah
dari server functions ke API ini.

---

## 4. Layar app (MVP)

**Masuk**
1. Onboarding singkat (3 langkah: apa Jualokal, privasi lokasi, cara serah terima)
2. Daftar / Masuk (email, Google)
3. Verifikasi identitas (simulasi dulu) → nama publik
4. Izin lokasi (penjelasan sebelum dialog sistem)

**Beli**
5. Beranda peta: radius 10 km, penanda seller, filter kategori, toggle Peta/Daftar
6. Daftar listing (urut Distance Band, lalu terbaru)
7. Preview seller (bottom sheet)
8. Detail listing: foto ≥3, kondisi, cacat, ukuran, Trust Summary seller
9. Checkout: hold 5 menit, ringkasan harga + fee, bayar (gateway)

**Transaksi**
10. Daftar pesanan (aktif / selesai)
11. Detail transaksi: timeline, sisa waktu 3 hari, quick chat
12. Penjadwalan: seller usul titik + waktu, buyer terima/minta ubah
13. Serah terima: presence check 100 m, cek barang vs snapshot, konfirmasi / klaim mismatch

**Jual**
14. Aktivasi seller: pilih titik awal di peta (privat), rekening payout, setuju aturan
15. Buat listing (kamera/galeri ≥3 foto, kategori, kondisi, harga)
16. Kelola listing: kuota "3 dari 5 slot terpakai", beli slot tambahan
17. Pesanan masuk (sisi seller)

**Akun**
18. Profil, tier & progres (basic → verified → trusted), strike
19. Laporan keamanan, bantuan, pengaturan bahasa (ID/EN)

---

## 5. Tahapan kerja

| Fase | Isi | Hasil |
|---|---|---|
| 0. Keputusan | Jawab pertanyaan di bagian 7, tulis ADR baru di repo web bersama tim | Aturan baru disepakati |
| 1. Desain ✅ | Arah visual + prototipe layar kunci (skill frontend-design), audit UX (impeccable finish review, 3 putaran, verdict ship) | `design/prototype.html` + `DESIGN.md` + `.impeccable/design.json` |
| 2. Fondasi ✅ | Repo baru, Expo + router, tema/token, emulator via IP LAN, dev build Android (CI ringan belum) | App kosong jalan di HP |
| 3. Akun ✅ | Auth, onboarding, verifikasi simulasi, izin lokasi | Bisa masuk dengan akun yang sama dengan web |
| 4. Data & rules (Spark) ✅ | Pindahkan Functions akun ke client + rules, `src/domain/`, skrip seed emulator, rules untuk seller/listing/discovery | Tanpa Cloud Functions, semua Rp0 |
| 5. Beli ✅ | Peta, daftar, detail (preview seller lewat kartu di detail) | Discovery nyata di HP |
| 6. Jual ✅ | Aktivasi seller (titik awal privat), tambah barang dengan 3–5 foto, tarik barang, kuota 5 slot (payout, pindah titik, edit barang belum) | Seller bisa posting dari HP |
| 7. Bayar ✅ | Checkout hold 5 menit, pembayaran simulasi, fee 2% pembeli, daftar pesanan | Transaksi simulasi end-to-end |
| 8. Transaksi ✅ | Bagian 1: quick chat per pesanan (filter nomor HP/rekening/link/alamat sebagai pencegah, rules menahan deret angka ≥10 dan link), jadwal serah terima (penjual usul titik umum dekat area lapak + jendela 1 jam 07.00–22.00 WIB sebelum batas; pembeli terima/minta ubah), realtime hanya saat app terbuka, tanpa notifikasi push. Bagian 2: Purchase Snapshot (cacat, kelengkapan, ukuran, jumlah foto) ikut tersimpan di pesanan; cek kehadiran 100 m mulai 15 menit sebelum sampai 15 menit setelah jendela (jarak dihitung HP, yang disimpan hanya jarak, akurasi, dan waktu); pembeli periksa barang lalu terima atau klaim tidak sesuai (5 alasan + penjelasan), penjual menyerahkan (transaksi selesai, uang simulasi diteruskan) atau menjawab klaim (akui = refund simulasi, bantah = ditinjau). Bila jendela habis sebelum keduanya hadir, penjual mengusulkan jadwal baru dan kehadiran lama dihapus. Rules order berubah (pesanan baru wajib membawa snapshot): klien web dan APK lama tidak bisa membayar setelah rules ini dipasang. Belum: no-show dan strike, jalur barang palsu, foto bukti klaim, pasang ulang barang setelah refund | Alur sukses + mismatch |
| 9. Tier & revenue ✅ | Tier Basic/Verified/Trusted dari serah terima selesai dengan orang berbeda, kuota slot per tier, batas pembelian berjalan per tier, beli slot tambahan (simulasi), tangga tier di Akun, tier penjual di Trust Summary. Rules bayar berubah lagi (profil pembeli ikut ditulis): klien web dan APK lama tidak bisa membayar setelah rules ini dipasang | Aturan bisnis aktif |
| 10. Rilis | Polish, impeccable `audit`, APK release dibangun lokal, dibagikan langsung ke tim | APK uji |

---

## 6. Pendekatan desain (anti-slop)

- **Arah:** turunan dari landing "Pond": forest + lime + cream, serif EB Garamond untuk judul,
  angka (harga, jarak band, countdown) memakai mono. Hindari pola template: gradien ungu, kartu
  identik bertumpuk, ikon di lingkaran, glassmorphism tanpa alasan.
- **Karakter thrifting:** foto barang jadi pusat, label kondisi seperti tag harga toko loak,
  timeline transaksi seperti struk.
- **Alur kerja:**
  1. Skill `frontend-design` untuk arah visual dan prototipe layar kunci sebagai HTML berbingkai HP.
  2. Impeccable: `npx impeccable detect` (detektor slop, **khusus web**) dijalankan di prototipe HTML.
     Lalu `/impeccable critique` dan `/impeccable audit`.
  3. Setelah implementasi React Native, set `## Platform: adaptive` di `PRODUCT.md` repo mobile,
     supaya `critique`/`audit` versi native (Material 3 / HIG) bisa dipakai.
- **Catatan impeccable:** instalasi (`npx impeccable install`) menjalankan kode pihak ketiga,
  memasang hook Claude Code, dan punya telemetri (bisa dimatikan dengan `DO_NOT_TRACK=1`).
  Hanya dipasang setelah kamu setuju.

---

## 7. Keputusan

**Sudah diputuskan (2026-11-28):**
- Stack: **Expo React Native**.
- Backend bersama: **dibangun pemilik app mobile sendiri**. Website menyusul memakai data dan
  rules Firestore yang sama, dikoordinasikan dengan teman web. (Awalnya Cloud Functions, diganti
  client + rules karena paket Spark, lihat poin biaya di bawah.)
- "Map original" = **peta jalan asli** (MapLibre + OpenFreeMap seperti web, atau Google Maps).
- Quick chat = **template pesan cepat + ketik bebas**, dengan filter nomor HP, link, alamat, dan
  rekening. Chat terikat transaksi, bukan DM bebas.
- Platform: **Android dulu**, iOS menyusul (sebagian besar tim memakai Android). Kode tetap Expo
  lintas platform: fitur dikembangkan dan diuji di Android (emulator + HP), iOS hanya dicek
  singkat di akhir tiap fase supaya tidak rusak. APK uji dibagikan langsung (lihat poin biaya).
  Nama paket Android: `com.jualokal.app` (permanen). `ios.bundleIdentifier` ditunda.
- Pengembangan memakai **dev build Android** (`expo-dev-client`), bukan Expo Go, karena peta
  MapLibre dan Google Sign-In butuh kode native.
- **Biaya Rp0 (capstone):** Firebase paket **Spark, tanpa kartu**. Konsekuensinya:
  - Tidak ada Cloud Functions dan Cloud Storage di project hosted. Logika ditulis di client
    (`src/domain/`), dan Firestore rules menjadi penjaga utama: validasi field, pemilik dokumen,
    dan transisi status. Functions akun yang sudah ada (`ensureMemberProfile`,
    `completeSimulatedVerification`) akan dipindah ke client + rules.
  - **Privasi dilonggarkan secara sadar:** Home Anchor tetap disimpan privat (hanya pemilik
    yang bisa membaca), tapi discovery memakai **titik publik yang disamarkan** (dibulatkan
    sekitar 1 km). Distance Band dihitung di client dari titik samaran itu.
  - Foto listing **dikompres lalu disimpan di Firestore** (diputuskan 2026-11-28, tanpa
    Cloudinary): 3–5 foto per barang, sisi terpanjang 1000 px JPEG, satu dokumen per foto di
    `listing_photos/{listingId}_{i}` (maks ±900 KB base64). Thumbnail 240 px ikut di dokumen
    listing supaya Beranda tanpa baca tambahan; foto penuh hanya dibaca di layar detail.
  - Kuota 5 slot dijaga rules lewat counter di dokumen lapak yang wajib berubah dalam batch
    yang sama dengan listing. Titik awal seller dipilih sekali (belum bisa dipindah).
  - Pembayaran **tetap simulasi**, tanpa gateway. Notifikasi push opsional.
  - APK dibangun lokal dan dibagikan langsung (tanpa Play Console). iOS tidak dikejar.
  - Selama develop tetap memakai emulator. Project Spark dibuat menjelang uji tim atau demo.

- **Checkout (diputuskan 2026-11-29):** hold 5 menit dihitung dari waktu server, biaya layanan
  **2% ditanggung pembeli** (dibulatkan ke rupiah terdekat), pembayaran **simulasi**, dan batas
  serah terima **3 hari sejak pembayaran berhasil**. Pesanan disimpan di `orders/{listingId}`,
  jadi satu barang tidak bisa terjual dua kali. Tanpa server, beberapa aturan belum bisa dipaksa:
  satu hold per pembeli, batas jumlah pembelian aktif, dan pola lepas lalu tahan lagi berulang.

- **Tier dan slot (diputuskan 2026-11-29):** satu tier per anggota, dihitung dari serah terima
  yang selesai sebagai pembeli maupun penjual. Basic → **Verified** (3 serah terima dengan ≥ 3
  orang berbeda) → **Trusted** (10 serah terima dengan ≥ 5 orang berbeda). Kuota barang aktif
  **5 / 10 / 20**, batas pembelian berjalan **1 / 3 / 5**. Slot tambahan **permanen Rp5.000**
  per slot, maksimal +5 (simulasi, bukti di `slot_purchases`). Tanpa server, tiap anggota
  men-settle profilnya sendiri setelah pesanan berakhir (penanda `settled_<peran>` di pesanan);
  pesanan yang macet lewat batas 3 hari bisa dilepas pembeli dari hitungan pembelian berjalan.
  Belum: penurunan tier karena strike atau sengketa (Buyer Tier Reset).

**Masih terbuka:**
1. Siapa yang membuat project Firebase Spark, dan kapan (cukup menjelang uji tim)?
2. ~~Fee transaksi~~ → diputuskan: 2% ditanggung pembeli (simulasi).
3. ~~Tier & slot~~ → diputuskan: lihat "Tier dan slot" di atas.
4. ~~3 hari~~ → diputuskan: sejak pembayaran berhasil.
5. **Deadline & lingkup:** kapan app harus bisa didemokan, fitur mana yang wajib di versi pertama?

---

## 8. Aturan repo

- Branch per fitur dari `dev` (`feat/…`, `fix/…`, `chore/…`), conventional commits.
- Commit hanya atas nama pemilik repo. **Tanpa trailer Co-Authored-By atau atribusi Claude.**
- Commit/push hanya setelah lulus uji di HP atau diminta.
