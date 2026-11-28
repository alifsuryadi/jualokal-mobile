import { type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing, typography, useTheme } from '@/theme';

/**
 * Kerangka akar tab: judul Display, isi yang bisa di-scroll, dan latar status bar supaya
 * konten yang di-scroll tidak bertumpuk dengan jam. `floating` untuk FAB di atas isi.
 */
export function TabScreen({
  title,
  children,
  refreshControl,
  floating,
  bottomSpace = spacing.section,
}: {
  title: string;
  children: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  floating?: ReactNode;
  bottomSpace?: number;
}) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <ScrollView
        refreshControl={refreshControl}
        contentContainerStyle={{ paddingTop: insets.top + spacing.snug, paddingBottom: bottomSpace }}
      >
        <Text
          accessibilityRole="header"
          style={[typography.display, styles.title, { color: scheme === 'dark' ? colors.onShell : colors.shell }]}
        >
          {title}
        </Text>
        {children}
      </ScrollView>
      <View pointerEvents="none" style={[styles.statusBar, { height: insets.top, backgroundColor: colors.canvas }]} />
      {floating}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  title: { paddingHorizontal: spacing.gutter },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0 },
});
