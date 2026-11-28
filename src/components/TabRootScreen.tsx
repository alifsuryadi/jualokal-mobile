import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Kerangka sementara untuk akar tab (fase 2). Menampilkan judul Display dan
 * beberapa contoh token supaya tema terang/gelap dan font bisa dicek di HP.
 */
export function TabRootScreen({ title, note }: { title: string; note: string }) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.snug }]}
    >
      <Text style={[typography.display, { color: scheme === 'dark' ? colors.onShell : colors.shell }]}>
        {title}
      </Text>
      <Text style={[typography.body, styles.note, { color: colors.muted }]}>{note}</Text>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <Text style={[typography.titleSection, { color: colors.ink }]}>Cek tema</Text>
        <Text style={[typography.caption, { color: colors.muted }]}>
          Mode {scheme === 'dark' ? 'gelap' : 'terang'} · teks UI memakai font sistem
        </Text>
        <View style={styles.row}>
          <View style={[styles.band, { backgroundColor: colors.lime }]}>
            <Text style={[typography.monoTag, { color: colors.onLime }]}>1–3 km</Text>
          </View>
          <Text style={[typography.monoPrice, { fontSize: 16, color: colors.ink }]}>Rp125.000</Text>
        </View>
      </View>

      <View style={[styles.panel, { backgroundColor: colors.shell }]}>
        <Text style={[typography.caption, { color: colors.onShell }]}>Panel forest (uang & waktu)</Text>
        <Text style={[typography.monoCountdown, { color: colors.lime }]}>04:59</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.gutter,
    paddingBottom: spacing.section,
    gap: spacing.gutter,
  },
  note: { marginTop: -spacing.tight },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    padding: spacing.gutter,
    gap: spacing.tight,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.hair },
  band: { borderRadius: radius.band, paddingVertical: 7, paddingHorizontal: 9 },
  panel: { borderRadius: radius.panel, padding: spacing.gutter, gap: spacing.tight },
});
