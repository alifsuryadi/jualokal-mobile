import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPriceFull, PriceTag, TagString } from '@/components/beranda/ItemCard';
import { BandChip } from '@/components/beranda/LapakRow';
import { Icon } from '@/components/Icon';
import { SKETCHES } from '@/components/ListingImage';
import { ActionBar, BackButton, Button, Helper, Notice } from '@/components/ui';
import { categoryLabel, conditionLabel, isCategoryId, isDistanceBand, sellerInitials } from '@/domain/discovery';
import { fetchListingDetail, type DetailResult } from '@/lib/discovery';
import { claimability } from '@/domain/checkout';
import { tierOf } from '@/domain/tier';
import { fetchListingPhoto } from '@/lib/selling';
import { useSession } from '@/lib/session';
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
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  // StatusBar terakhir yang terpasang menang; tanpa ini gaya layar ini bocor ke checkout di atasnya.
  const focused = useIsFocused();
  const { member } = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [retrying, setRetrying] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);
  // Latar status bar baru muncul setelah foto terlewati, supaya foto tetap penuh sampai atas.
  const [pastPhoto, setPastPhoto] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await fetchListingDetail(String(id));
      // Waktu baca dipakai untuk menilai hold (bukan Date.now() saat render).
      setLoadedAt(Date.now());
      setState(result);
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
    <View style={[styles.backWrap, { top: insets.top + spacing.tight }]}>
      <BackButton floating onPress={() => router.back()} />
    </View>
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
  const isMine = member?.id === listing.sellerId;
  const claim = claimability({
    status: listing.status,
    sellerId: listing.sellerId,
    viewerId: member?.id ?? '',
    hold: { buyerId: listing.holdBuyerId, startedAtMs: listing.holdStartedAtMs },
    nowMs: loadedAt,
  });
  const heldByOther = claim.kind === 'held-by-other';
  const firstName = lapak.publicName.split(/\s+/)[0];
  const condition = conditionLabel(listing.conditionId);
  const facts = [
    { label: 'Kategori', value: isCategoryId(listing.category) ? categoryLabel(listing.category) : null },
    { label: 'Cacat', value: listing.defects },
    { label: 'Kelengkapan', value: listing.included },
    { label: 'Ukuran', value: listing.size },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  // Trust Summary: hanya tier saat ini yang terlihat orang lain (CONTEXT.md › Tier Progress).
  const sellerTier = tierOf({ handovers: lapak.successfulHandoverCount, partners: lapak.transactionPartnerCount }).label;

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.section }}
        scrollEventThrottle={32}
        onScroll={(event) => setPastPhoto(event.nativeEvent.contentOffset.y > PHOTO_HEIGHT - insets.top)}
      >
        <PhotoPager
          listingId={listing.id}
          photoKeys={listing.photoKeys}
          photoCount={listing.photoCount}
          thumb={listing.thumb}
          priceLabel={formatPriceFull(listing.priceIdr)}
        />

        <View style={styles.body}>
          <Text accessibilityRole="header" style={[typography.headline, { color: colors.ink }]}>
            {listing.title}
          </Text>

          <View
            accessible
            accessibilityLabel={`Dijual ${lapak.publicName}, tier ${sellerTier}, ${lapak.successfulHandoverCount} serah terima dengan ${lapak.transactionPartnerCount} orang${band ? `, jarak ${band}` : ''}`}
            style={[styles.seller, { backgroundColor: colors.surface, borderColor: colors.line }]}
          >
            <View style={[styles.avatar, { backgroundColor: colors.bed, borderColor: colors.line }]}>
              <Text style={[styles.initials, { color: colors.ink }]}>{sellerInitials(lapak.publicName)}</Text>
            </View>
            <View style={styles.sellerText}>
              {/* Aturan Dua Puluh Satu: di bawah 21px nama penjual memakai font platform 600. */}
              <Text style={[styles.sellerName, { color: colors.ink }]}>{lapak.publicName}</Text>
              <Text style={[typography.caption, { color: colors.muted }]}>
                {sellerTier}, {lapak.successfulHandoverCount} serah terima dengan {lapak.transactionPartnerCount} orang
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

      {/* Foto krem tetap terang di mode gelap (Photos Stay Cream): ikon status bar gelap di atasnya. */}
      {focused ? <StatusBar style={pastPhoto && scheme === 'dark' ? 'light' : 'dark'} /> : null}
      {pastPhoto ? (
        // Setelah foto terlewati: bilah ringkas dengan judul, supaya tombol kembali tidak
        // melayang di atas kartu penjual.
        <View
          style={[
            styles.compactBar,
            { paddingTop: insets.top, backgroundColor: colors.canvas, borderBottomColor: colors.line },
          ]}
        >
          <Text numberOfLines={1} style={[typography.navTitle, styles.compactTitle, { color: colors.ink }]}>
            {listing.title}
          </Text>
        </View>
      ) : null}
      {back}

      <ActionBar>
        {isMine ? (
          <>
            <Button label="Kembali ke Lapak saya" variant="secondary" onPress={() => router.back()} />
            <Helper center>Ini barangmu. Begini tampilannya untuk tetangga.</Helper>
          </>
        ) : heldByOther ? (
          <>
            <Button label="Sedang di-checkout pembeli lain" disabled />
            <Helper center>Kalau pembeli itu tidak membayar, barang ini tersedia lagi dalam beberapa menit.</Helper>
          </>
        ) : (
          <>
            <Button
              label={`Beli ${formatPriceFull(listing.priceIdr)}`}
              onPress={() => router.push({ pathname: '/checkout/[id]', params: { id: listing.id } })}
            />
            <Helper center>
              Barang ditahan 5 menit untukmu. Chat dengan {firstName} terbuka setelah kamu membayar.
            </Helper>
          </>
        )}
      </ActionBar>
    </View>
  );
}

type Page = { kind: 'sketch'; key: string } | { kind: 'photo'; index: number };

/**
 * Foto barang selebar layar, bisa digeser kalau lebih dari satu ("Foto 1 dari N").
 * Foto asli (maks. 5) dimuat dari `listing_photos` saat layar dibuka; selama memuat, thumbnail tampil dulu.
 * Data seed memakai sketsa (`photo_keys`).
 */
function PhotoPager({
  listingId,
  photoKeys,
  photoCount,
  thumb,
  priceLabel,
}: {
  listingId: string;
  photoKeys: string[];
  photoCount: number;
  thumb: string | null;
  priceLabel: string;
}) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const pages: Page[] =
    photoKeys.length > 0
      ? photoKeys.map((key) => ({ kind: 'sketch', key }))
      : photoCount > 0
        ? Array.from({ length: photoCount }, (_, i) => ({ kind: 'photo', index: i }))
        : [{ kind: 'sketch', key: '' }];

  return (
    <View style={{ height: PHOTO_HEIGHT }}>
      <FlatList
        data={pages}
        keyExtractor={(page, i) => (page.kind === 'sketch' ? `s-${page.key}-${i}` : `p-${page.index}`)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <View
            accessible
            accessibilityLabel={`Foto ${i + 1} dari ${pages.length}`}
            style={{ width, height: PHOTO_HEIGHT }}
          >
            {item.kind === 'sketch' ? (
              <SketchPage sketchKey={item.key} alt={i % 2 === 1} />
            ) : (
              <PhotoPage listingId={listingId} index={item.index} thumb={i === 0 ? thumb : null} />
            )}
          </View>
        )}
      />
      <TagString large />
      <PriceTag label={priceLabel} large />
      {pages.length > 1 ? <Counter text={`Foto ${index + 1} dari ${pages.length}`} /> : null}
    </View>
  );
}

function SketchPage({ sketchKey, alt }: { sketchKey: string; alt: boolean }) {
  const { colors } = useTheme();
  const sketch = SKETCHES[sketchKey];
  return (
    <View style={[styles.fill, { backgroundColor: alt ? colors.photoAlt : colors.photo }]}>
      {sketch ? <Image source={sketch} style={styles.sketch} resizeMode="contain" /> : null}
    </View>
  );
}

function PhotoPage({ listingId, index, thumb }: { listingId: string; index: number; thumb: string | null }) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetchListingPhoto(listingId, index)
      .then((value) => {
        if (!active) return;
        if (value) setUri(value);
        else setFailed(true);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [listingId, index]);

  const shown = uri ?? (thumb ? `data:image/jpeg;base64,${thumb}` : null);
  return (
    <View style={[styles.fill, styles.centerContent, { backgroundColor: colors.photo }]}>
      {shown ? <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      {!uri && !failed ? <ActivityIndicator color={colors.muted} /> : null}
      {failed && !shown ? (
        <Text style={[typography.caption, { color: colors.muted }]}>Foto belum bisa dimuat.</Text>
      ) : null}
    </View>
  );
}

function Counter({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.counter, { backgroundColor: colors.surface }]}>
      <Text style={[styles.counterText, { color: colors.ink }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centerContent: { alignItems: 'center', justifyContent: 'center' },
  backWrap: { position: 'absolute', left: spacing.gutter },
  compactBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compactTitle: {
    height: 60,
    lineHeight: 60,
    paddingLeft: spacing.gutter + 44 + spacing.snug,
    paddingRight: spacing.gutter,
  },
  stateBody: { paddingHorizontal: spacing.gutter, gap: spacing.snug },
  sketch: {
    position: 'absolute',
    top: '14%',
    left: '14%',
    right: '14%',
    bottom: '14%',
    width: undefined,
    height: undefined,
  },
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
