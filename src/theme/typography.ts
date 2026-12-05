import { Platform, type TextStyle } from 'react-native';

/**
 * Nama keluarga font yang dimuat di `src/app/_layout.tsx` lewat `useFonts`.
 * Font kustom di React Native butuh satu nama per ketebalan; `fontWeight` tidak memilihnya.
 * Teks UI memakai font platform (SF Pro di iOS, Roboto di Android) dengan `fontFamily` kosong.
 */
export const fontFamily = {
  serif500: 'EBGaramond_500Medium',
  serif600: 'EBGaramond_600SemiBold',
  mono500: 'JetBrainsMono_500Medium',
  mono600: 'JetBrainsMono_600SemiBold',
} as const;

const isAndroid = Platform.OS === 'android';

/** Aturan Dua Puluh Satu: EB Garamond hanya untuk 21px ke atas. */
const serif = (size: number, lineHeight: number, extra: TextStyle = {}): TextStyle => ({
  fontFamily: fontFamily.serif600,
  fontSize: size,
  lineHeight: Math.round(size * lineHeight),
  ...extra,
});

const ui = (size: number, weight: TextStyle['fontWeight'], lineHeight: number): TextStyle => ({
  fontSize: size,
  fontWeight: weight,
  lineHeight: Math.round(size * lineHeight),
});

/** Angka (harga, countdown, band, slot) selalu mono dengan angka tabular. */
const mono = (size: number | undefined, lineHeight?: number): TextStyle => ({
  fontFamily: fontFamily.mono600,
  fontVariant: ['tabular-nums'],
  ...(size !== undefined ? { fontSize: size } : null),
  ...(size !== undefined && lineHeight !== undefined
    ? { lineHeight: Math.round(size * lineHeight) }
    : null),
});

export const typography = {
  display: serif(32, 1.05, { letterSpacing: -0.16 }),
  headline: serif(30, 1.08),
  headlinePerson: serif(28, 1.05),
  title: serif(24, 1.1),
  titleSection: serif(23, 1.15),
  titleSeller: serif(21, 1.1),

  navTitle: ui(17, '600', 1.3),
  button: isAndroid ? ui(16, '500', 1.2) : ui(17, '600', 1.2),
  body: ui(16, '400', 1.4),
  labelChip: ui(15, '500', 1.2),
  caption: ui(14, '400', 1.45),
  micro: ui(12, '500', 1.3),
  tabLabel: isAndroid ? ui(12, '500', 1.2) : ui(11, '500', 1.2),

  monoMeter: mono(36, 1),
  monoCountdown: mono(32, 1),
  /** Ukuran mengikuti konteks; set `fontSize` sendiri. */
  monoPrice: mono(undefined),
  monoTagLarge: mono(18, 1),
  monoTag: mono(13, 1),
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;
