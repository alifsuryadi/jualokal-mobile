// Contoh pesan bersama untuk uji filter domain dan uji rules: rules tidak boleh menolak
// pesan MUST_PASS, dan filter app harus menahan MUST_HOLD (rules hanya pengaman sempit).

export const MUST_PASS = [
  'Saya sudah di lokasi.',
  'Ketemu di Indomaret Jl. Pemuda ya, jam 15.00',
  'Harganya Rp120.000 sudah pas?',
  'Bisa geser ke jam 16.00?',
  'Saya pakai kaos hijau, tunggu di depan pintu masuk',
  'Barangnya masih sesuai foto?',
  'Terima kasih banyak!',
  'Stasiun Jatinegara pintu 2 jam 10.00',
];

export const MUST_HOLD = [
  ['Hubungi saya di 0812 3456 7890', 'phone'],
  ['WA +62 812-3456-7890 ya', 'phone'],
  ['Transfer ke rek 1234567890123', 'bank'],
  ['Cek foto lain di https://contoh.com/foto', 'link'],
  ['buka www.tokosaya.id', 'link'],
  ['chat aja di whatsapp', 'contact-app'],
  ['follow ig @rani.thrift', 'contact-app'],
  ['Ambil di rumah saya aja', 'home-address'],
  ['Alamat saya Jl. Melati RT 03 RW 05', 'home-address'],
];
