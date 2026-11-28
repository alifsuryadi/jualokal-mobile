import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ItemCard } from './ItemCard';
import { Icon } from '@/components/Icon';
import { sellerInitials, type DistanceBand, type DiscoveryResult } from '@/domain/discovery';
import type { Lapak, NearbyListing } from '@/lib/discovery';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Satu baris lapak di Beranda (DESIGN.md › Layout): avatar, nama publik, jumlah serah
 * terima, Band Chip di ujung kanan, lalu rail barang yang menembus tepi kanan layar.
 */
export function LapakRow({
  lapak,
  band,
  results,
  first,
  onLayout,
}: {
  lapak: Lapak;
  band: DistanceBand;
  results: DiscoveryResult<NearbyListing>[];
  first: boolean;
  onLayout?: (y: number) => void;
}) {
  const { colors } = useTheme();

  return (
    <View
      onLayout={(event) => onLayout?.(event.nativeEvent.layout.y)}
      style={[styles.row, !first && { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}
    >
      <View
        style={styles.who}
        accessible
        accessibilityLabel={`${lapak.publicName}, ${lapak.successfulHandoverCount === 0 ? 'penjual baru' : `${lapak.successfulHandoverCount} serah terima, ${lapak.transactionPartnerCount} pembeli`}, jarak ${band}`}
      >
        <View style={[styles.avatar, { backgroundColor: colors.bed, borderColor: colors.line }]}>
          <Text style={[styles.initials, { color: colors.ink }]}>{sellerInitials(lapak.publicName)}</Text>
        </View>
        <View style={styles.identity}>
          <Text style={[typography.titleSeller, { color: colors.ink }]} numberOfLines={1}>
            {lapak.publicName}
          </Text>
          {/* Satu baris supaya muat di HP 360dp; penjual tanpa riwayat disebut apa adanya. */}
          <View style={styles.trustItem}>
            <Icon name="hand" color={colors.muted} size={16} />
            <Text style={[typography.caption, styles.trustText, { color: colors.muted }]} numberOfLines={1}>
              {lapak.successfulHandoverCount === 0
                ? 'Penjual baru'
                : `${lapak.successfulHandoverCount} serah terima, ${lapak.transactionPartnerCount} pembeli`}
            </Text>
          </View>
        </View>
        <BandChip band={band} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        {results.map((result, index) => (
          <ItemCard
            key={result.listing.id}
            listing={result.listing}
            alt={index % 2 === 1}
            onPress={() => router.push({ pathname: '/barang/[id]', params: { id: result.listing.id, band } })}
          />
        ))}
      </ScrollView>
    </View>
  );
}

/** Satu-satunya cara jarak ditampilkan: tag lime mono berisi Distance Band. */
export function BandChip({ band }: { band: DistanceBand }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.band, { backgroundColor: colors.lime }]}>
      <Text style={[typography.monoTag, { color: colors.onLime }]}>{band}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingTop: 18, paddingBottom: 6, paddingLeft: spacing.gutter, marginTop: 10 },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.snug,
    paddingRight: spacing.gutter,
    marginBottom: spacing.snug,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 16, fontWeight: '600' },
  identity: { flex: 1, gap: 2 },
  trustItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.hair },
  trustText: { flexShrink: 1 },
  band: { borderRadius: radius.band, paddingVertical: 7, paddingHorizontal: 9 },
  rail: { gap: spacing.snug, paddingRight: spacing.gutter },
});
