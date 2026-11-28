import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { Icon } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { Button, Notice } from '@/components/ui';
import { SLOT_LIMIT } from '@/domain/selling';
import { fetchMyLapak, fetchMyListings, withdrawListing, type MyLapak, type MyListing } from '@/lib/selling';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Lapak saya (prototipe "Lapak saya dan slot"): meteran 5 slot di panel forest, janji privasi
 * titik awal, lalu daftar barang. Tambah barang adalah satu-satunya aksi utama (FAB lime).
 * Barang yang ditarik tidak memakai slot. Beli slot tambahan menyusul (fase 9), jadi belum
 * ada tombolnya.
 */

type State =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'not-seller' }
  | { kind: 'seller'; lapak: MyLapak; listings: MyListing[] };

export default function LapakScreen() {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [withdrawing, setWithdrawing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const lapak = await fetchMyLapak();
      if (!lapak) {
        setState({ kind: 'not-seller' });
        return;
      }
      setState({ kind: 'seller', lapak, listings: await fetchMyListings() });
    } catch {
      setState({ kind: 'failed' });
    }
  }, []);

  // Muat ulang setiap kali tab dibuka, termasuk sesudah aktivasi atau menambah barang.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function confirmWithdraw(listing: MyListing, activeCount: number) {
    Alert.alert('Tarik dari etalase?', `"${listing.title}" tidak lagi tampil untuk tetangga dan slotnya kembali.`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Tarik',
        style: 'destructive',
        onPress: async () => {
          setWithdrawing(listing.id);
          try {
            await withdrawListing(listing.id, activeCount);
          } catch {
            Alert.alert(
              'Belum berhasil',
              'Barang belum bisa ditarik. Pastikan HP terhubung ke server, lalu coba lagi.',
            );
          }
          setWithdrawing(null);
          void load();
        },
      },
    ]);
  }

  const titleColor = scheme === 'dark' ? colors.onShell : colors.shell;

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.snug, paddingBottom: 120 }}>
        <Text accessibilityRole="header" style={[typography.display, styles.gutter, { color: titleColor }]}>
          Lapak saya
        </Text>

        {state.kind === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat lapakmu" />
          </View>
        ) : null}

        {state.kind === 'failed' ? (
          <View style={[styles.gutter, styles.block]}>
            <Notice>Lapakmu belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
            <Button label="Coba lagi" variant="secondary" onPress={load} />
          </View>
        ) : null}

        {state.kind === 'not-seller' ? (
          <View style={[styles.gutter, styles.block]}>
            <Text style={[typography.body, { color: colors.ink }]}>
              Punya barang layak pakai yang ingin dilepas? Buka lapak untuk memasang sampai {SLOT_LIMIT} barang.
            </Text>
            <View style={styles.note}>
              <Icon name="lock" color={colors.muted} size={18} />
              <Text style={[typography.caption, styles.noteText, { color: colors.muted }]}>
                Kamu memilih titik awal lapak di peta. Titik itu tidak pernah terlihat oleh siapa pun; pembeli hanya
                melihat band jarak.
              </Text>
            </View>
            <Button label="Buka lapak" onPress={() => router.push('/jual/aktivasi')} />
          </View>
        ) : null}

        {state.kind === 'seller' ? (
          <>
            <SlotMeter used={state.lapak.activeListingCount} />
            <View style={[styles.note, styles.gutter, { marginTop: spacing.snug }]}>
              <Icon name="lock" color={colors.muted} size={18} />
              <Text style={[typography.caption, styles.noteText, { color: colors.muted }]}>
                Titik awal lapakmu tidak pernah terlihat oleh siapa pun. Pembeli hanya melihat band jarak.
              </Text>
            </View>

            <Text style={[typography.titleSection, styles.gutter, styles.section, { color: colors.ink }]}>
              Barangmu
            </Text>
            {state.listings.length === 0 ? (
              <Text style={[typography.body, styles.gutter, { color: colors.muted }]}>
                Belum ada barang. Ketuk Tambah barang untuk memasang yang pertama.
              </Text>
            ) : (
              state.listings.map((listing, index) => (
                <MineRow
                  key={listing.id}
                  listing={listing}
                  last={index === state.listings.length - 1}
                  alt={index % 2 === 1}
                  busy={withdrawing === listing.id}
                  onWithdraw={() => confirmWithdraw(listing, state.lapak.activeListingCount)}
                />
              ))
            )}
          </>
        ) : null}
      </ScrollView>

      {state.kind === 'seller' && state.lapak.activeListingCount < SLOT_LIMIT ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tambah barang"
          onPress={() => router.push('/jual/tambah')}
          style={({ pressed }) => [
            styles.fab,
            { backgroundColor: colors.lime },
            pressed && { transform: [{ scale: 0.97 }] },
          ]}
        >
          <Text style={[styles.fabPlus, { color: colors.onLime }]}>+</Text>
          <Text style={[typography.button, { color: colors.onLime }]}>Tambah barang</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Slot Meter (DESIGN.md › signature): panel forest, angka mono lime, lima sel. */
function SlotMeter({ used }: { used: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`Slot barang aktif ${used} dari ${SLOT_LIMIT}`}
      style={[styles.meter, styles.gutterMargin, { backgroundColor: colors.shell }]}
    >
      <View style={styles.meterRow}>
        <Text style={[styles.meterLabel, { color: colors.onShell }]}>Slot barang aktif</Text>
        <Text style={[typography.monoMeter, { color: colors.lime }]}>
          {used}
          <Text style={[styles.meterOf, { color: colors.onShell }]}>/{SLOT_LIMIT}</Text>
        </Text>
      </View>
      <View style={styles.cells}>
        {Array.from({ length: SLOT_LIMIT }, (_, i) => (
          <View
            key={i}
            style={[
              styles.cell,
              i < used
                ? { backgroundColor: colors.lime }
                : { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(244,251,239,0.35)' },
            ]}
          />
        ))}
      </View>
      <Text style={[typography.caption, { color: colors.onShell }]}>
        Tier Basic mendapat {SLOT_LIMIT} slot. Barang yang ditarik atau terjual tidak memakai slot.
      </Text>
    </View>
  );
}

function MineRow({
  listing,
  last,
  alt,
  busy,
  onWithdraw,
}: {
  listing: MyListing;
  last: boolean;
  alt: boolean;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const { colors } = useTheme();
  const active = listing.status === 'active';
  return (
    <View
      style={[
        styles.mine,
        styles.gutterMargin,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
      ]}
    >
      <View style={[styles.thumb, { backgroundColor: alt ? colors.photoAlt : colors.photo }]}>
        <ListingImage thumb={listing.thumb} photoKeys={listing.photoKeys} />
      </View>
      <View style={styles.mineText}>
        <Text style={[typography.body, { color: colors.ink }]} numberOfLines={2}>
          {listing.title}
        </Text>
        <Text style={[typography.monoPrice, { fontSize: 15, color: colors.ink }]}>
          {formatPriceFull(listing.priceIdr)}
        </Text>
        <View style={[styles.pill, { backgroundColor: active ? colors.okBg : colors.bed }]}>
          <Text style={[styles.pillText, { color: active ? colors.okInk : colors.muted }]}>
            {active ? 'Tampil untuk tetangga' : 'Ditarik, tidak memakai slot'}
          </Text>
        </View>
      </View>
      {active ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tarik ${listing.title} dari etalase`}
          onPress={onWithdraw}
          disabled={busy}
          hitSlop={6}
          style={styles.withdraw}
        >
          {busy ? (
            <ActivityIndicator color={colors.muted} />
          ) : (
            <Text style={[typography.labelChip, { color: colors.warnInk }]}>Tarik</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  gutter: { paddingHorizontal: spacing.gutter },
  gutterMargin: { marginHorizontal: spacing.gutter },
  center: { paddingVertical: spacing.section * 2, alignItems: 'center' },
  block: { paddingTop: spacing.section, gap: spacing.snug },
  section: { marginTop: spacing.section, marginBottom: spacing.tight },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  noteText: { flex: 1 },
  meter: { marginTop: spacing.gutter, borderRadius: radius.panel, padding: spacing.gutter, gap: spacing.snug },
  meterRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  meterLabel: { fontSize: 16, fontWeight: '600' },
  meterOf: { fontSize: 18 },
  cells: { flexDirection: 'row', gap: spacing.tight },
  cell: { flex: 1, height: 40, borderRadius: radius.cell },
  mine: { flexDirection: 'row', gap: spacing.snug, paddingVertical: spacing.snug, alignItems: 'center' },
  thumb: { width: 72, height: 72, borderRadius: radius.thumb, overflow: 'hidden' },
  mineText: { flex: 1, gap: 2 },
  pill: {
    alignSelf: 'flex-start',
    minHeight: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    justifyContent: 'center',
    marginTop: 2,
  },
  pillText: { fontSize: 13, fontWeight: '600' },
  withdraw: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  fab: {
    position: 'absolute',
    right: spacing.gutter,
    bottom: spacing.gutter,
    height: 56,
    paddingHorizontal: 20,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.tight,
    shadowColor: '#173c2b',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  fabPlus: { fontSize: 24, lineHeight: 26, fontWeight: '500' },
});
