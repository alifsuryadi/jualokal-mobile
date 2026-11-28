import { useColorScheme } from 'react-native';

import { darkColors, lightColors, radius, spacing, touch, type Colors } from './tokens';
import { typography } from './typography';

export type Theme = {
  scheme: 'light' | 'dark';
  colors: Colors;
};

export const lightTheme: Theme = { scheme: 'light', colors: lightColors };
export const darkTheme: Theme = { scheme: 'dark', colors: darkColors };

/** Tema aktif mengikuti pengaturan terang/gelap sistem. */
export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}

export { radius, spacing, touch, typography };
export { fontFamily } from './typography';
export { prototypeOnly } from './tokens';
export type { Colors } from './tokens';
