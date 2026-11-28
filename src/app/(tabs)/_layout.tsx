import { Tabs } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabIcon, type TabIconName } from '@/components/TabIcon';
import { prototypeOnly, typography, useTheme } from '@/theme';

const isAndroid = Platform.OS === 'android';

/**
 * Lima bagian sesuai prototipe: Beranda, Pesanan, Lapak saya, Chat, Akun.
 * Tinggi 84 (iOS) / 88 (Android) di prototipe sudah termasuk area home indicator,
 * jadi tinggi isi bar dihitung terpisah lalu ditambah inset bawah perangkat.
 */
const tabs: { name: string; title: string; icon: TabIconName }[] = [
  { name: 'index', title: 'Beranda', icon: 'home' },
  { name: 'pesanan', title: 'Pesanan', icon: 'bag' },
  { name: 'lapak', title: 'Lapak saya', icon: 'shop' },
  { name: 'chat', title: 'Chat', icon: 'chat' },
  { name: 'akun', title: 'Akun', icon: 'user' },
];

const IOS_BAR = 50; // 84 - 34 (home indicator)
const ANDROID_BAR = 80; // bilah navigasi Material 3

export default function TabsLayout() {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();

  const dark = scheme === 'dark';
  // Tab aktif = ubin logo kecil: pil forest dengan ikon krem (warna J di logo). Lime tetap
  // khusus untuk yang "live/dekat" (band jarak, hitungan). Di mode gelap pil lime, ikon forest.
  const activeTint = dark ? colors.lime : colors.shell;
  const pill = dark ? colors.lime : colors.shell;
  const pillIcon = dark ? colors.onLime : colors.photo;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.canvas },
        tabBarActiveTintColor: activeTint,
        tabBarInactiveTintColor: colors.muted,
        tabBarAllowFontScaling: true,
        tabBarLabelStyle: [typography.tabLabel, { marginTop: isAndroid ? 4 : 3 }],
        tabBarStyle: isAndroid
          ? {
              // Surface (bukan bed-alt krem): satu keluarga dingin dengan canvas mint, jadi
              // tidak bentrok dengan halaman di atasnya; pil lime tetap jadi satu-satunya aksen.
              backgroundColor: colors.surface,
              borderTopColor: colors.line,
              borderTopWidth: StyleSheet.hairlineWidth,
              elevation: 0,
              height: ANDROID_BAR + insets.bottom,
              paddingTop: 12,
            }
          : {
              backgroundColor: colors.surface,
              borderTopColor: colors.line,
              borderTopWidth: StyleSheet.hairlineWidth,
              height: IOS_BAR + insets.bottom,
              paddingTop: 7,
            },
        tabBarIconStyle: isAndroid ? { width: 64, height: 32 } : undefined,
        tabBarBadgeStyle: {
          backgroundColor: prototypeOnly.tabPip,
          color: prototypeOnly.tabPipText,
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarAccessibilityLabel: tab.title,
            tabBarIcon: ({ focused, color }) =>
              isAndroid ? (
                <View style={[styles.indicator, focused && { backgroundColor: pill }]}>
                  <TabIcon name={tab.icon} color={focused ? pillIcon : color} />
                </View>
              ) : (
                <TabIcon name={tab.icon} color={color} />
              ),
            // Badge jumlah Chat menyusul saat data chat ada; angka "2" di prototipe fiktif.
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  indicator: {
    width: 64,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
