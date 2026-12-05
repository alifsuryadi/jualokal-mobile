import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

/**
 * Pilihan tampilan anggota: ikut sistem, selalu terang, atau selalu gelap. Disimpan di HP
 * (bukan di server) dan diterapkan lewat `Appearance.setColorScheme`, sehingga `useTheme`,
 * status bar, dan komponen native ikut tanpa perlu meneruskan pilihan ke tiap layar.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'jualokal.themeChoice';

let current: ThemeChoice = 'system';
const listeners = new Set<() => void>();

function isChoice(value: unknown): value is ThemeChoice {
  return value === 'system' || value === 'light' || value === 'dark';
}

function apply(choice: ThemeChoice) {
  // 'unspecified' melepas paksaan dan kembali mengikuti pengaturan sistem.
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}

/** Baca pilihan tersimpan dan terapkan; dipanggil sekali sebelum splash disembunyikan. */
export async function loadThemeChoice(): Promise<void> {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  current = isChoice(saved) ? saved : 'system';
  if (current !== 'system') apply(current);
  listeners.forEach((listener) => listener());
}

export async function setThemeChoice(choice: ThemeChoice): Promise<void> {
  current = choice;
  apply(choice);
  listeners.forEach((listener) => listener());
  await AsyncStorage.setItem(KEY, choice).catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => current);
}
