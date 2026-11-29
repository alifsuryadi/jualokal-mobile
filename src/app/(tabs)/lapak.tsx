import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { Icon } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { TabScreen } from '@/components/TabScreen';
import { Button, Notice } from '@/components/ui';
import { BASIC_SLOT_LIMIT } from '@/domain/selling';
import { EXTRA_SLOT_PRICE_IDR, MAX_EXTRA_SLOTS } from '@/domain/tier';
import { fetchMyLapak, fetchMyListings, HeldError, withdrawListing, type MyLapak, type MyListing } from '@/lib/selling';
import { buyExtraSlot, settleMyOrders } from '@/lib/tier';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Lapak saya (prototipe "Lapak saya dan slot"): meteran slot di panel forest (kuota tier
 * 5/10/20 + slot tambahan berbayar), janji privasi titik awal, lalu daftar barang. Tambah
 * barang adalah satu-satunya aksi utama (FAB). Beli slot tambahan = tombol sekunder di bawah
 * meteran (Rp5.000 permanen, simulasi). Barang yang ditarik atau terjual tidak memakai slot.
 */

type State =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'not-seller' }
  | { kind: 'seller'; lapak: MyLapak; listings: MyListing[] };

export default function LapakScreen() {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);

  const load = useCallback(async () => {
    try {
      // Pesanan yang sudah selesai dihitung dulu: tier (dan kuota) bisa naik.
      await settleMyOrders().catch(() => 0);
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

  function confirmWithdraw(listing: MyListing) {
    Alert.alert('Tarik dari etalase?', `"${listing.title}" tidak lagi tampil untuk tetangga dan slotnya kembali.`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Tarik',
        style: 'destructive',
        onPress: async () => {
          setWithdrawing(listing.id);
          try {
            await withdrawListing(listing.id);
          } catch (error) {
            Alert.alert(
              'Belum berhasil',
              error instanceof HeldError
                ? 'Seorang pembeli sedang checkout barang ini. Coba lagi setelah 5 menit.'
                : 'Barang belum bisa ditarik. Pastikan HP terhubung ke server, lalu coba lagi.',
            );
          }
          setWithdrawing(null);
          void load();
        },
      },
    ]);
  }

  function confirmBuySlot(lapak: MyLapak) {
    Alert.alert(
      'Beli 1 slot tambahan?',
      `${formatPriceFull(EXTRA_SLOT_PRICE_IDR)}, berlaku selamanya (pembayaran simulasi). Slot tambahan ke-${lapak.extraSlots + 1} dari ${MAX_EXTRA_SLOTS}.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: `Bayar ${formatPriceFull(EXTRA_SLOT_PRICE_IDR)}`,
          onPress: async () => {
            setBuying(true);
            try {
              await buyExtraSlot();
            } catch {
              Alert.alert('Belum berhasil', 'Slot belum terbeli. Pastikan HP terhubung ke server, lalu coba lagi.');
            }
            setBuying(false);
            void load();
          },
        },
      ],
    );
  }

  return (
    <TabScreen
      title="Lapak saya"
      bottomSpace={120}
      floating={
        state.kind === 'seller' && state.lapak.activeListingCount < state.lapak.slotQuota ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tambah barang"
            onPress={() => router.push('/jual/tambah')}
            style={({ pressed }) => [
              styles.fab,
              // Aksi utama di mode terang = forest (sama dengan tombol utama dan pil tab aktif);
              // lime hanya untuk yang "live" di atas forest. Di mode gelap aksi utama = lime.
              { backgroundColor: dark ? colors.lime : colors.shell },
              pressed && { transform: [{ scale: 0.97 }] },
            ]}
          >
            <Text style={[styles.fabPlus, { color: dark ? colors.onLime : colors.photo }]}>+</Text>
            <Text style={[typography.button, { color: dark ? colors.onLime : colors.photo }]}>Tambah barang</Text>
          </Pressable>
        ) : null
      }
    >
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
            Punya barang layak pakai yang ingin dilepas? Buka lapak untuk memasang sampai {BASIC_SLOT_LIMIT} barang. Kuotanya naik bersama tier.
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
          <SlotMeter lapak={state.lapak} buying={buying} onBuy={() => confirmBuySlot(state.lapak)} />
          <View style={[styles.note, styles.gutter, { marginTop: spacing.snug }]}>
            <Icon name="lock" color={colors.muted} size={18} />
            <Text style={[typography.caption, styles.noteText, { color: colors.muted }]}>
              Titik awal lapakmu tidak pernah terlihat oleh siapa pun. Pembeli hanya melihat band jarak.
            </Text>
          </View>

          <Text style={[typography.titleSection, styles.gutter, styles.section, { color: colors.ink }]}>Barangmu</Text>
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
                onWithdraw={() => confirmWithdraw(listing)}
              />
            ))
          )}
        </>
      ) : null}
    </TabScreen>
  );
}

/**
 * Slot Meter (DESIGN.md › signature): panel forest, angka mono lime, satu sel per slot
 * (5 per baris, maks. 25: Trusted 20 + 5 slot tambahan).
 */
function SlotMeter({ lapak, buying, onBuy }: { lapak: MyLapak; buying: boolean; onBuy: () => void }) {
  const { colors } = useTheme();
  const used = lapak.activeListingCount;
  const quota = lapak.slotQuota;
  const tierSlots = quota - lapak.extraSlots;
  return (
    <View
      accessible
      accessibilityLabel={`Slot barang aktif ${used} dari ${quota}`}
      style={[styles.meter, styles.gutterMargin, { backgroundColor: colors.shell }]}
    >
      <View style={styles.meterRow}>
        <Text style={[styles.meterLabel, { color: colors.onShell }]}>Slot barang aktif</Text>
        <Text style={[typography.monoMeter, { color: colors.lime }]}>
          {used}
          <Text style={[styles.meterOf, { color: colors.onShell }]}>/{quota}</Text>
        </Text>
      </View>
      <View style={styles.cells}>
        {Array.from({ length: quota }, (_, i) => (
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
        {lapak.extraSlots > 0
          ? `${tierSlots} slot dari tier + ${lapak.extraSlots} slot tambahan.`
          : `${tierSlots} slot dari tiermu.`}{' '}
        Barang yang ditarik atau terjual tidak memakai slot.
      </Text>
      {lapak.extraSlots < MAX_EXTRA_SLOTS ? (
        // Tombol bergaris on-shell di dalam panel (DESIGN.md › Slot Meter).
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: buying, disabled: buying }}
          disabled={buying}
          onPress={onBuy}
          style={({ pressed }) => [styles.buySlot, { borderColor: colors.onShell }, pressed && { opacity: 0.8 }]}
        >
          {buying ? <ActivityIndicator color={colors.onShell} /> : null}
          <Text style={[typography.button, { color: colors.onShell }]}>
            Tambah 1 slot, {formatPriceFull(EXTRA_SLOT_PRICE_IDR)}
          </Text>
        </Pressable>
      ) : null}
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
  // Status pills (DESIGN.md): tampil (hijau), ditahan checkout (amber), terjual/ditarik (krem).
  const pill =
    listing.inCheckout && active
      ? { label: 'Sedang di-checkout pembeli', bg: colors.warnBg, ink: colors.warnInk }
      : active
        ? { label: 'Tampil untuk tetangga', bg: colors.okBg, ink: colors.okInk }
        : listing.status === 'sold'
          ? { label: 'Terjual, tidak memakai slot', bg: colors.bed, ink: colors.muted }
          : { label: 'Ditarik, tidak memakai slot', bg: colors.bed, ink: colors.muted };
  return (
    <Pressable
      accessibilityRole={active ? 'button' : undefined}
      accessibilityHint={active ? 'Buka detail barang' : undefined}
      disabled={!active}
      onPress={() => router.push({ pathname: '/barang/[id]', params: { id: listing.id } })}
      style={({ pressed }) => [
        styles.mine,
        styles.gutterMargin,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
        pressed && { opacity: 0.85 },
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
        <View style={[styles.pill, { backgroundColor: pill.bg }]}>
          <Text style={[styles.pillText, { color: pill.ink }]}>{pill.label}</Text>
        </View>
      </View>
      {active && !listing.inCheckout ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tarik ${listing.title} dari etalase`}
          onPress={onWithdraw}
          disabled={busy}
          hitSlop={6}
          style={({ pressed }) => [styles.withdraw, { borderColor: colors.lineStrong }, pressed && { opacity: 0.7 }]}
        >
          {busy ? (
            <ActivityIndicator color={colors.muted} />
          ) : (
            <Text style={[typography.labelChip, { color: colors.ink }]}>Tarik</Text>
          )}
        </Pressable>
      ) : null}
    </Pressable>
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
  cells: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tight },
  // 5 sel per baris: (100% − 4 jarak 8px) / 5.
  cell: { width: '17.6%', height: 40, borderRadius: radius.cell },
  buySlot: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.tight,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  // Tarik = aksi sekunder netral (garis tipis), bukan amber: konfirmasinya ada di dialog.
  withdraw: {
    minWidth: 64,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
