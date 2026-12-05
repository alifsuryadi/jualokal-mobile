import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CategoryChips } from '@/components/beranda/CategoryChips';
import { LapakRow } from '@/components/beranda/LapakRow';
import { NearbyMap } from '@/components/beranda/NearbyMap';
import { Button, Notice } from '@/components/ui';
import {
  categoryLabel,
  classifyDiscoveryOutcome,
  discoverListings,
  groupBySeller,
  type CategoryFilter,
} from '@/domain/discovery';
import { useNearby } from '@/lib/useNearby';
import { useSession } from '@/lib/session';
import { spacing, typography, useTheme } from '@/theme';

/**
 * Beranda: lapak tetangga dalam 10 km (MOBILE_PLAN §4.5–6). Dibaca dari atas ke bawah:
 * judul, peta jalan dengan area lapak, chip kategori, lalu baris lapak urut band terdekat dan terbaru.
 * Jarak hanya tampil sebagai Distance Band.
 */
export default function BerandaScreen() {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { member } = useSession();
  const { location, nearby, busy, refresh, requestPermission } = useNearby();
  const [category, setCategory] = useState<CategoryFilter>('semua');
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Posisi y tiap baris lapak, untuk lompat dari penanda peta.
  const rowY = useRef(new Map<string, number>());

  function scrollToSeller(sellerId: string) {
    const y = rowY.current.get(sellerId);
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.snug), animated: true });
  }

  const groups = useMemo(() => {
    if (nearby.status !== 'ready' || location.status !== 'ready' || !member) return [];
    const results = discoverListings({
      viewer: { id: member.id, verified: member.identityVerified, position: location.position },
      listings: nearby.data.listings,
      category,
    });
    return groupBySeller(results);
  }, [nearby, location, member, category]);

  const outcome =
    location.status === 'needs-permission'
      ? classifyDiscoveryOutcome({ location: 'denied', discoverySucceeded: false, category, resultCount: 0 })
      : location.status === 'unavailable'
        ? classifyDiscoveryOutcome({ location: 'unavailable', discoverySucceeded: false, category, resultCount: 0 })
        : nearby.status === 'failed'
          ? classifyDiscoveryOutcome({ location: 'valid', discoverySucceeded: false, category, resultCount: 0 })
          : nearby.status === 'ready'
            ? classifyDiscoveryOutcome({
                location: 'valid',
                discoverySucceeded: true,
                category,
                resultCount: groups.length,
              })
            : null;

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  const lapakById = nearby.status === 'ready' ? nearby.data.lapakById : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        ref={scrollRef}
        style={{ backgroundColor: colors.canvas }}
        contentContainerStyle={{ paddingTop: insets.top + spacing.snug, paddingBottom: spacing.section }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
      >
        <Text
          accessibilityRole="header"
          style={[typography.display, styles.title, { color: scheme === 'dark' ? colors.onShell : colors.shell }]}
        >
          Lapak tetangga
        </Text>

        {outcome?.kind === 'location-denied' && location.status === 'needs-permission' ? (
          <StateBlock
            text="Izinkan lokasi supaya Jualokal bisa menampilkan lapak dalam radius 10 km. Lokasimu tidak disimpan dan tidak ditunjukkan ke anggota lain."
            action={
              location.canAskAgain ? (
                <Button label="Izinkan lokasi" onPress={requestPermission} loading={busy} />
              ) : (
                <Button label="Buka pengaturan HP" variant="secondary" onPress={() => Linking.openSettings()} />
              )
            }
          />
        ) : null}

        {outcome?.kind === 'location-unavailable' ? (
          <StateBlock
            text="Lokasi belum terbaca. Pastikan GPS (Lokasi) di HP menyala, lalu coba lagi."
            action={<Button label="Coba lagi" variant="secondary" onPress={refresh} loading={busy} />}
          />
        ) : null}

        {outcome?.kind === 'discovery-failure' ? (
          <StateBlock
            warn
            text="Lapak sekitar belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi."
            action={<Button label="Coba lagi" variant="secondary" onPress={refresh} loading={busy} />}
          />
        ) : null}

        {outcome === null ? (
          <View style={styles.loading} accessibilityLabel="Memuat lapak sekitar">
            <ActivityIndicator color={colors.muted} />
          </View>
        ) : null}

        {location.status === 'ready' && nearby.status === 'ready' ? (
          <>
            <NearbyMap
              position={location.position}
              readAt={location.readAt}
              groups={groups}
              lapakById={nearby.data.lapakById}
              onRefresh={refresh}
              onSelectSeller={scrollToSeller}
            />
            <CategoryChips value={category} onChange={setCategory} />

            {outcome?.kind === 'nearby-empty' ? (
              <StateBlock text="Belum ada lapak dalam 10 km dari posisimu. Coba lagi nanti, tetangga baru bisa buka lapak kapan saja." />
            ) : null}
            {outcome?.kind === 'category-empty' ? (
              <StateBlock
                text={`Belum ada barang ${categoryLabel(outcome.category)} dalam 10 km.`}
                action={
                  <Button label="Lihat semua kategori" variant="secondary" onPress={() => setCategory('semua')} />
                }
              />
            ) : null}

            {lapakById
              ? groups.map((group, index) => {
                  const lapak = lapakById.get(group.sellerId);
                  return lapak ? (
                    <LapakRow
                      onLayout={(y) => rowY.current.set(group.sellerId, y)}
                      key={group.sellerId}
                      lapak={lapak}
                      band={group.band}
                      results={group.results}
                      first={index === 0}
                    />
                  ) : null;
                })
              : null}
          </>
        ) : null}
      </ScrollView>
      {/* Latar status bar: konten yang di-scroll tidak bertumpuk dengan jam dan ikon sistem. */}
      <View pointerEvents="none" style={[styles.statusBar, { height: insets.top, backgroundColor: colors.canvas }]} />
    </View>
  );
}

function StateBlock({ text, action, warn }: { text: string; action?: React.ReactNode; warn?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.state}>
      {warn ? <Notice>{text}</Notice> : <Text style={[typography.body, { color: colors.muted }]}>{text}</Text>}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: spacing.gutter },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  loading: { paddingVertical: spacing.section * 2, alignItems: 'center' },
  state: { paddingHorizontal: spacing.gutter, paddingTop: spacing.section, gap: spacing.snug },
});
