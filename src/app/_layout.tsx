import { EBGaramond_500Medium, EBGaramond_600SemiBold } from '@expo-google-fonts/eb-garamond';
import { JetBrainsMono_500Medium, JetBrainsMono_600SemiBold } from '@expo-google-fonts/jetbrains-mono';
import { useFonts } from 'expo-font';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSession } from '@/lib/session';
import { loadThemeChoice } from '@/lib/themePreference';
import { useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

/**
 * Urutan masuk: onboarding → masuk/daftar → verifikasi → penjelasan izin lokasi → tab.
 * Setiap tahap dijaga `Stack.Protected`; saat status berubah, router pindah sendiri
 * ke layar pertama yang diizinkan. Splash ditahan sampai font, sesi, dan profil siap,
 * supaya tidak ada layar yang salah sempat terlihat.
 */
function RootNavigator() {
  const theme = useTheme();
  const session = useSession();
  const [fontsLoaded, fontError] = useFonts({
    EBGaramond_500Medium,
    EBGaramond_600SemiBold,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  });
  // Pilihan tema diterapkan sebelum splash hilang, supaya tidak ada kilatan tema yang salah.
  const [themeLoaded, setThemeLoaded] = useState(false);
  useEffect(() => {
    void loadThemeChoice().finally(() => setThemeLoaded(true));
  }, []);
  const ready = (fontsLoaded || !!fontError) && session.ready && themeLoaded;

  // Latar root = canvas supaya tidak ada kilatan putih saat transisi/rotasi.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.canvas);
  }, [theme.colors.canvas]);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  const { onboardingDone, member, restoreError, locationAsked } = session;
  const signedIn = member !== null;
  const verified = member?.identityVerified === true;

  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* Ikon tombol navigasi Android ikut tema app (bukan tema HP) saat Terang/Gelap dipaksa.
          Sama seperti StatusBar: 'dark' = ikon gelap (lihat setStyle di modul native). */}
      <NavigationBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.canvas },
        }}
      >
        <Stack.Protected guard={!onboardingDone}>
          <Stack.Screen name="selamat-datang" />
        </Stack.Protected>

        <Stack.Protected guard={onboardingDone && !signedIn && !restoreError}>
          <Stack.Screen name="masuk" />
          <Stack.Screen name="daftar" />
          <Stack.Screen name="lupa-sandi" />
        </Stack.Protected>

        <Stack.Protected guard={!signedIn && restoreError}>
          <Stack.Screen name="gangguan" />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && !verified}>
          <Stack.Screen name="verifikasi" />
        </Stack.Protected>

        <Stack.Protected guard={verified && !locationAsked}>
          <Stack.Screen name="izin-lokasi" />
        </Stack.Protected>

        <Stack.Protected guard={verified && locationAsked}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="barang/[id]" />
          <Stack.Screen name="jual/aktivasi" />
          <Stack.Screen name="jual/tambah" />
          <Stack.Screen name="checkout/[id]" />
          <Stack.Screen name="transaksi/[id]" />
          <Stack.Screen name="obrolan/[id]" />
          <Stack.Screen name="jadwal/[id]" />
          <Stack.Screen name="pilih-waktu/[id]" />
          <Stack.Screen name="serah-terima/[id]" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
