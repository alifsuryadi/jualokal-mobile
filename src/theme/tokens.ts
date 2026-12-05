/**
 * Token desain Jualokal Mobile.
 *
 * Sumber: `.impeccable/design.json` (extensions.colorMeta) dan frontmatter `DESIGN.md`.
 * Warna diambil dari design.json; tipografi, radius, dan spacing hanya ada di DESIGN.md.
 * Angka px di prototipe dipakai apa adanya sebagai dp di React Native.
 *
 * Aturan penting (lihat DESIGN.md):
 * - `lime`, `onLime`, `sketchInk` satu nilai untuk terang dan gelap.
 * - `onLime` TETAP #173c2b di mode gelap; jangan alias ke `shell` (shell berubah di gelap).
 * - `photo`/`photoAlt` tetap krem di gelap (hanya sedikit redup); `bed`/`bedAlt` ikut gelap.
 */

const fixed = {
  lime: '#ccfb5e',
  onLime: '#173c2b',
  sketchInk: '#31130d',
} as const;

export const lightColors = {
  ...fixed,
  canvas: '#f4fbef',
  surface: '#fbfef8',
  shell: '#173c2b',
  onShell: '#f4fbef',
  limeSoft: '#e4f9b0',
  limeLine: '#b6e34a',
  bed: '#f7f1e5',
  bedAlt: '#ece6d6',
  photo: '#f7f1e5',
  photoAlt: '#ece6d6',
  ink: '#17251e',
  muted: '#42554b',
  line: 'rgba(23,60,43,0.16)',
  lineStrong: 'rgba(23,60,43,0.3)',
  focus: '#173c2b',
  warnInk: '#7a3f0c',
  warnBg: '#fbecd6',
  warnLine: '#efc993',
  okInk: '#1f5a3a',
  okBg: '#dcefdc',
  mapLand: '#e6f0df',
  mapRoad: '#ffffff',
  mapPark: '#cfe6cf',
  mapArea: 'rgba(23,60,43,0.10)',
  you: '#2f6fe0',
  // Peran semantik: isian aksi utama, dan pilihan aktif (chip/tab). Di terang keduanya forest.
  primary: '#173c2b',
  onPrimary: '#f4fbef',
  selected: '#173c2b',
  onSelected: '#f4fbef',
  selectedLine: '#173c2b',
} as const;

export type ColorName = keyof typeof lightColors;
export type Colors = Record<ColorName, string>;

export const darkColors: Colors = {
  ...fixed,
  // Sedikit di atas hitam dan teks sedikit di bawah putih: kontras tetap tinggi (13:1) tanpa
  // berpendar di mata saat dibaca lama.
  canvas: '#121d16',
  surface: '#19281f',
  shell: '#1d3326',
  onShell: '#e8f2e1',
  limeSoft: '#2a3d1a',
  limeLine: '#4f6b22',
  bed: '#22291f',
  bedAlt: '#1b2a20',
  photo: '#e4dccb',
  photoAlt: '#d8d0bd',
  ink: '#dbe6d5',
  muted: '#a3b5a8',
  line: 'rgba(204,251,94,0.14)',
  lineStrong: 'rgba(204,251,94,0.28)',
  focus: '#ccfb5e',
  warnInk: '#f2c48a',
  warnBg: '#3a2a16',
  warnLine: '#6b4a1e',
  okInk: '#a9e3b6',
  okBg: '#183524',
  mapLand: '#17271d',
  mapRoad: '#2a3d31',
  mapPark: '#1d3426',
  mapArea: 'rgba(204,251,94,0.12)',
  you: '#6ea2ff',
  // Gelap: lime penuh hanya untuk SATU aksi utama, dan lebih dalam dari lime murni supaya
  // tidak menyilaukan. Pilihan aktif = wash lumut dengan tinta dan garis lime (bukan bidang lime).
  primary: '#b4da5a',
  onPrimary: '#173c2b',
  selected: '#2b4220',
  onSelected: '#ccfb5e',
  selectedLine: '#6e9436',
};

/**
 * Warna yang dipakai prototipe tapi BELUM menjadi token di design.json.
 * Jangan dipakai di tempat lain sebelum diputuskan masuk sistem desain.
 */
export const prototypeOnly = {
  /** Pip jumlah di tab Chat (`.tab .pip` di design/prototype.html). */
  tabPip: '#c2410c',
  tabPipText: '#ffffff',
} as const;

export const radius = {
  bubbleTail: 6,
  band: 8,
  cell: 10,
  thumb: 12,
  bed: 16,
  card: 18,
  panel: 22,
  pill: 999,
} as const;

export const spacing = {
  hair: 4,
  tight: 8,
  snug: 12,
  gutter: 16,
  section: 24,
} as const;

/** Target sentuh minimum (DESIGN.md › Layout). */
export const touch = {
  min: 44,
  listRow: 56,
  button: 54,
} as const;
