/**
 * Filter quick chat (MOBILE_PLAN §7: template + ketik bebas, dengan filter nomor HP, link,
 * alamat, dan rekening). TypeScript murni, dipakai app dan uji.
 *
 * Ini penghalang, bukan jaminan: orang yang niat bisa menulis "nol delapan satu…". Tujuannya
 * mencegah tukar kontak yang tidak sengaja dan menjaga semua urusan tetap di Jualokal.
 *
 * Titik temu diatur lewat jadwal terstruktur, jadi alamat yang disaring hanya pola alamat
 * rumah (RT/RW, "alamat saya", "rumah saya"), bukan nama tempat umum.
 *
 * Rules punya pengaman yang SENGAJA lebih sempit (deret angka ≥ 10 tanpa pemisah, dan
 * http/www), supaya server tidak pernah menolak pesan yang sudah lolos filter ini.
 */

export const MESSAGE_MAX = 500;

export const QUICK_REPLIES = [
  'Saya sudah di lokasi.',
  'Saya terlambat sekitar 10 menit.',
  'Bisa geser ke jam lain?',
  'Barangnya masih sesuai foto?',
  'Terima kasih!',
] as const;

export type HoldReason = 'phone' | 'bank' | 'link' | 'contact-app' | 'home-address';

export type FilterResult = { ok: true; text: string } | { ok: false; reason: HoldReason; fragment: string };

/** Penjelasan untuk Held notice (DESIGN.md): tenang, tanpa ancaman. */
export const HOLD_COPY: Record<HoldReason, string> = {
  phone: 'Pesan ini berisi nomor HP. Demi keamananmu, semua obrolan tetap di Jualokal.',
  bank: 'Pesan ini berisi nomor rekening. Pembayaran selalu lewat Jualokal, bukan transfer langsung.',
  link: 'Pesan ini berisi link. Link tidak bisa dikirim di chat Jualokal.',
  'contact-app': 'Pesan ini mengajak pindah ke aplikasi lain. Semua obrolan tetap di Jualokal.',
  'home-address': 'Pesan ini berisi alamat rumah. Atur titik serah terima di tempat umum lewat jadwal.',
};

const PATTERNS: { reason: HoldReason; re: RegExp }[] = [
  // Setelah pemisah di antara angka dihapus: 08xx / +628xx / 628xx, minimal 10 digit.
  { reason: 'phone', re: /(?:\+?62|0)8\d{7,}/ },
  { reason: 'bank', re: /\d{10,}/ },
  {
    reason: 'link',
    re: /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|id|co|net|org|me|ly|link|io|app|xyz)\b|wa\.me|t\.me/i,
  },
  { reason: 'contact-app', re: /\b(?:whatsapp|telegram|instagram|wa|ig|line)\b\s*[:@]?|(?:^|\s)@[a-z0-9_.]{3,}/i },
  {
    reason: 'home-address',
    re: /\b(?:alamat(?:ku| saya| rumah)?|rumah(?:ku| saya)|kos(?:an)?(?:ku| saya)|rt\s*\.?\s*\d+|rw\s*\.?\s*\d+)\b/i,
  },
];

/** Hapus spasi, titik, dan strip di antara angka: "0812 3456-7890" → "081234567890". */
export function joinDigitRuns(text: string): string {
  return text.replace(/(\d)[\s.\-]+(?=\d)/g, '$1');
}

export function checkMessage(raw: string): FilterResult {
  const text = raw.trim().replace(/\s+/g, ' ');
  const joined = joinDigitRuns(text);
  for (const { reason, re } of PATTERNS) {
    const source = reason === 'phone' || reason === 'bank' ? joined : text;
    const match = source.match(re);
    if (match) return { ok: false, reason, fragment: match[0].trim() };
  }
  return { ok: true, text };
}
