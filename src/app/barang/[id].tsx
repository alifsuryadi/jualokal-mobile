import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPriceFull, PriceTag, SKETCHES, TagString } from '@/components/beranda/ItemCard';
import { BandChip } from '@/components/beranda/LapakRow';
import { Icon } from '@/components/Icon';
import { ActionBar, Button, Helper, Notice } from '@/components/ui';
import { categoryLabel, conditionLabel, isCategoryId, isDistanceBand, sellerInitials } from '@/domain/discovery';
import { fetchListingDetail, type DetailResult } from '@/lib/discovery';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Detail barang (MOBILE_PLAN §4.8, prototipe "Detail barang"): foto besar dengan tag harga,
 * judul, kartu penjual dengan Distance Band, janji privasi, kondisi, lalu fakta barang.
 *
 * Band dikirim dari Beranda lewat parameter rute (dihitung dari posisimu di memori), jadi
 * layar ini tidak membaca GPS lagi. Listing dibaca ulang dari server supaya barang yang
 * sudah terjual tampil "tidak tersedia". Pembelian (checkout) menyusul di fase 7.
 */

const PHOTO_HEIGHT = 360;

type State = { kind: 'loading' } | { kind: 'failed' } | DetailResult;

export default function DetailBarang() {
  const { id, band: bandParam } = useLocalSearchParams<{ id: string; band?: string }>();
  const band = isDistanceBand(bandParam) ? bandParam : null;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [retrying, setRetrying] = useState(false);
  // Latar status bar baru muncul setelah foto terlewati, supaya foto tetap penuh sampai atas.
  const [pastPhoto, setPastPhoto] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await fetchListingDetail(String(id)));
    } catch {
      setState({ kind: 'failed' });
    }
  }, [id]);

  useEffect(() => {
    // Membaca Firestore; setState baru terjadi setelah await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function retry() {
    setRetrying(true);
    await load();
    setRetrying(false);
  }

  const back = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Kembali"
      onPress={() => router.back()}
      hitSlop={8}
      style={[styles.round, styles.float, { top: insets.top + spacing.tight, backgroundColor: colors.surface }]}
    >
      <Icon name="chevronLeft" color={colors.ink} size={22} />
    </Pressable>
  );

  if (state.kind !== 'found') {
    return (
      <View style={[styles.fill, { backgroundColor: colors.canvas, paddingTop: insets.top + 72 }]}>
        {back}
        <View style={styles.stateBody}>
          {state.kind === 'loading' ? (
            <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat barang" />
          ) : state.kind === 'failed' ? (
            <>
              <Notice>Barang belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
              <Button label="Coba lagi" variant="secondary" onPress={retry} loading={retrying} />
            </>
          ) : (
            <>
              <Text style={[typography.title, { color: colors.ink }]}>Barang ini sudah tidak tersedia</Text>
              <Text style={[typography.body, { color: colors.muted }]}>
                Mungkin sudah terjual atau sedang ditahan pembeli lain. Coba lihat barang lain di sekitarmu.
              </Text>
              <Button label="Kembali ke Beranda" variant="secondary" onPress={() => router.back()} />
            </>
          )}
        </View>
      </View>
    );
  }

  const { listing, lapak } = state;
  const firstName = lapak.publicName.split(/\s+/)[0];
  const condition = conditionLabel(listing.conditionId);
  const facts = [
    { label: 'Kategori', value: isCategoryId(listing.category) ? categoryLabel(listing.category) : null },
    { label: 'Cacat', value: listing.defects },
    { label: 'Kelengkapan', value: listing.included },
    { label: 'Ukuran', value: listing.size },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.section }}
        scrollEventThrottle={32}
        onScroll={(event) => setPastPhoto(event.nativeEvent.contentOffset.y > PHOTO_HEIGHT - insets.top)}
      >
        <PhotoPager photoKeys={listing.photoKeys} priceLabel={formatPriceFull(listing.priceIdr)} />

        <View style={styles.body}>
          <Text accessibilityRole="header" style={[typography.headline, { color: colors.ink }]}>
            {listing.title}
          </Text>

          <View
            accessible
            accessibilityLabel={`Dijual ${lapak.publicName}, terverifikasi, ${lapak.successfulHandoverCount} serah terima dengan ${lapak.transactionPartnerCount} pembeli${band ? `, jarak ${band}` : ''}`}
            style={[styles.seller, { backgroundColor: colors.surface, borderColor: colors.line }]}
          >
            <View style={[styles.avatar, { backgroundColor: colors.bed, borderColor: colors.line }]}>
              <Text style={[styles.initials, { color: colors.ink }]}>{sellerInitials(lapak.publicName)}</Text>
            </View>
            <View style={styles.sellerText}>
              {/* Aturan Dua Puluh Satu: di bawah 21px nama penjual memakai font platform 600. */}
              <Text style={[styles.sellerName, { color: colors.ink }]}>{lapak.publicName}</Text>
              <Text style={[typography.caption, { color: colors.muted }]}>
                Terverifikasi, {lapak.successfulHandoverCount} serah terima dengan {lapak.transactionPartnerCount} pembeli
              </Text>
            </View>
            {band ? <BandChip band={band} /> : null}
          </View>

          <View style={styles.note}>
            <Icon name="lock" color={colors.muted} size={18} />
            <Text style={[typography.caption, styles.noteText, { color: colors.muted }]}>
              Rumah {firstName} tidak pernah ditampilkan. Titik serah terima dipilih setelah kamu membayar.
            </Text>
          </View>

          {condition ? (
            <View style={[styles.grade, { backgroundColor: colors.okBg }]}>
              <Icon name="check" color={colors.okInk} size={18} />
              <Text style={[styles.gradeText, { color: colors.okInk }]}>Kondisi: {condition}</Text>
            </View>
          ) : null}

          <View style={[styles.facts, { borderTopColor: colors.line }]}>
            {facts.map((fact) => (
              <View key={fact.label} style={[styles.fact, { borderBottomColor: colors.line }]}>
                <Text style={[styles.factLabel, { color: colors.muted }]}>{fact.label}</Text>
                <Text style={[typography.body, styles.factValue, { color: colors.ink }]}>{fact.value}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {pastPhoto ? (
        <View pointerEvents="none" style={[styles.statusBar, { height: insets.top, backgroundColor: colors.canvas }]} />
      ) : null}
      {back}

      <ActionBar>
        <Button label={`Beli ${formatPriceFull(listing.priceIdr)}`} disabled />
        <Helper center>
          Pembelian menyusul di versi berikutnya. Chat dengan {firstName} terbuka setelah kamu membayar.
        </Helper>
      </ActionBar>
    </View>
  );
}

/** Foto barang selebar layar, bisa digeser kalau lebih dari satu (penghitung "Foto 1 dari N"). */
function PhotoPager({ photoKeys, priceLabel }: { photoKeys: string[]; priceLabel: string }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const keys = photoKeys.length > 0 ? photoKeys : [''];

  return (
    <View style={{ height: PHOTO_HEIGHT }}>
      <FlatList
        data={keys}
        keyExtractor={(key, i) => `${key}-${i}`}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => {
          const sketch = SKETCHES[item];
          return (
            <View
              accessible
              accessibilityLabel={`Foto ${i + 1} dari ${keys.length}`}
              style={{ width, height: PHOTO_HEIGHT, backgroundColor: i % 2 ? colors.photoAlt : colors.photo }}
            >
              {sketch ? <Image source={sketch} style={styles.sketch} resizeMode="contain" /> : null}
            </View>
          );
        }}
      />
      <TagString large />
      <PriceTag label={priceLabel} large />
      {keys.length > 1 ? (
        <View style={[styles.counter, { backgroundColor: colors.surface }]}>
          <Text style={[styles.counterText, { color: colors.ink }]}>
            Foto {index + 1} dari {keys.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  stateBody: { paddingHorizontal: spacing.gutter, gap: spacing.snug },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  float: {
    position: 'absolute',
    left: spacing.gutter,
    shadowColor: '#173c2b',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sketch: { position: 'absolute', top: '14%', left: '14%', right: '14%', bottom: '14%', width: undefined, height: undefined },
  counter: {
    position: 'absolute',
    right: spacing.gutter,
    bottom: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  counterText: { fontSize: 13, fontWeight: '600' },
  body: { paddingTop: 18, paddingHorizontal: spacing.gutter },
  seller: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.snug,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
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
  sellerText: { flex: 1, gap: 2 },
  sellerName: { fontSize: 16, fontWeight: '600' },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: spacing.snug },
  noteText: { flex: 1 },
  grade: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.gutter,
    minHeight: 32,
    paddingHorizontal: spacing.snug,
    borderRadius: 16,
  },
  gradeText: { fontSize: 14, fontWeight: '600' },
  facts: { marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  fact: { flexDirection: 'row', gap: spacing.snug, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  factLabel: { width: 112, fontSize: 15, lineHeight: 23 },
  factValue: { flex: 1 },
});
