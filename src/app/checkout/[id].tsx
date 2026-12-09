import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { Icon } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { Button, Helper, Notice, Screen, ScreenTitle } from '@/components/ui';
import { formatCountdown, formatDeadline, handoverDeadlineMs, orderTotal, serviceFee } from '@/domain/checkout';
import { CheckoutError, fetchOrder, paySimulated, releaseHold, startHold } from '@/lib/checkout';
import { fetchListingDetail, type Lapak, type ListingDetail } from '@/lib/discovery';
import { useSession } from '@/lib/session';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Checkout (MOBILE_PLAN §4.9): barang ditahan 5 menit (Hold Banner forest, jam mono lime),
 * ringkasan harga dengan biaya layanan 2% ditanggung pembeli, lalu bayar simulasi.
 * Keluar dari layar melepas hold; hold yang tidak dilepas berakhir sendiri.
 */

type Phase =
  | { kind: 'loading' }
  | { kind: 'blocked'; title: string; body: string }
  | { kind: 'failed' }
  | { kind: 'held'; expiresAtMs: number }
  | { kind: 'expired' }
  | { kind: 'paid'; deadlineMs: number };

export default function Checkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listingId = String(id);
  const { colors } = useTheme();
  const { member } = useSession();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [item, setItem] = useState<{ listing: ListingDetail; lapak: Lapak } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const holding = useRef(false);

  const hold = useCallback(async () => {
    setPayError(null);
    try {
      const detail = await fetchListingDetail(listingId);
      if (detail.kind === 'unavailable') {
        setPhase({
          kind: 'blocked',
          title: 'Barang ini sudah tidak tersedia',
          body: 'Mungkin sudah terjual atau ditarik penjualnya.',
        });
        return;
      }
      setItem({ listing: detail.listing, lapak: detail.lapak });
      const { expiresAtMs } = await startHold(listingId);
      holding.current = true;
      setNow(Date.now());
      setPhase({ kind: 'held', expiresAtMs });
    } catch (error) {
      if (error instanceof CheckoutError) {
        const copy: Record<CheckoutError['reason'], { title: string; body: string }> = {
          'held-by-other': {
            title: 'Sedang di-checkout pembeli lain',
            body: 'Kalau pembeli itu tidak membayar, barang ini tersedia lagi dalam beberapa menit.',
          },
          sold: { title: 'Barang ini sudah terjual', body: 'Coba lihat barang lain di sekitarmu.' },
          unavailable: { title: 'Barang ini sudah tidak tersedia', body: 'Mungkin sudah ditarik penjualnya.' },
          'own-listing': { title: 'Ini barangmu sendiri', body: 'Barang milikmu tidak bisa kamu beli.' },
          expired: { title: 'Waktu checkout habis', body: 'Tahan lagi untuk melanjutkan.' },
          suspended: {
            title: 'Belum bisa membeli',
            body: `${error.message} Buka Akun untuk melihat status strike keandalanmu.`,
          },
          limit: {
            title: 'Batas pembelian aktif tercapai',
            body: `${error.message} Selesaikan serah terima pesanan yang sedang berjalan dulu. Batasnya naik bersama tier; lihat progresnya di Akun.`,
          },
        };
        setPhase({ kind: 'blocked', ...copy[error.reason] });
        return;
      }
      setPhase({ kind: 'failed' });
    }
  }, [listingId]);

  useEffect(() => {
    // Membaca dan menulis Firestore; setState baru terjadi setelah await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void hold();
    return () => {
      // Keluar tanpa membayar: lepas hold (kalau gagal, hold berakhir sendiri dalam 5 menit).
      if (holding.current) void releaseHold(listingId);
    };
  }, [hold, listingId]);

  // Jam berdetak hanya selama hold berjalan.
  useEffect(() => {
    if (phase.kind !== 'held') return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= phase.expiresAtMs) {
        holding.current = false;
        setPhase({ kind: 'expired' });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  async function pay() {
    if (!member || paying) return;
    setPaying(true);
    setPayError(null);
    try {
      await paySimulated(listingId, member);
      holding.current = false;
      const order = await fetchOrder(listingId).catch(() => null);
      setPhase({ kind: 'paid', deadlineMs: handoverDeadlineMs(order?.paidAtMs || Date.now()) });
    } catch (error) {
      if (error instanceof CheckoutError && error.reason === 'expired') {
        holding.current = false;
        setPhase({ kind: 'expired' });
      } else if (error instanceof CheckoutError && error.reason === 'suspended') {
        setPayError(error.message);
      } else if (error instanceof CheckoutError && error.reason === 'limit') {
        // Pembelian lain selesai dibayar selama hold ini berjalan (mis. dari HP lain).
        setPayError(`${error.message} Selesaikan serah terima pesanan yang sedang berjalan dulu.`);
      } else if (error instanceof CheckoutError && error.reason === 'sold') {
        holding.current = false;
        setPhase({ kind: 'blocked', title: 'Barang ini sudah terjual', body: 'Coba lihat barang lain di sekitarmu.' });
      } else {
        setPayError('Pembayaran belum berhasil. Pastikan HP terhubung ke server, lalu coba lagi.');
      }
    }
    setPaying(false);
  }

  const back = () => router.back();

  if (phase.kind === 'loading') {
    return (
      <Screen onBack={back}>
        <ScreenTitle>Checkout</ScreenTitle>
        <View style={styles.center}>
          <ActivityIndicator color={colors.muted} accessibilityLabel="Menahan barang untukmu" />
        </View>
      </Screen>
    );
  }

  if (phase.kind === 'blocked' || phase.kind === 'failed') {
    return (
      <Screen onBack={back} actions={<Button label="Kembali" variant="secondary" onPress={back} />}>
        <ScreenTitle>{phase.kind === 'failed' ? 'Belum bisa checkout' : phase.title}</ScreenTitle>
        {phase.kind === 'failed' ? (
          <Notice>Barang belum bisa ditahan. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
        ) : (
          <Text style={[typography.body, { color: colors.muted }]}>{phase.body}</Text>
        )}
        {phase.kind === 'failed' ? <Button label="Coba lagi" variant="secondary" onPress={hold} /> : null}
      </Screen>
    );
  }

  if (phase.kind === 'paid' && item) {
    const paidTotal = orderTotal(item.listing.priceIdr);
    return (
      <Screen
        actions={
          <>
            {/* Order id = id listing: langsung ke tiket, tempat jadwal dan chat diatur. */}
            <Button
              label="Buka transaksi"
              onPress={() => router.replace({ pathname: '/transaksi/[id]', params: { id: listingId } })}
            />
            <Button label="Lihat semua pesanan" variant="text" onPress={() => router.replace('/pesanan')} />
          </>
        }
      >
        <ScreenTitle>Pembayaran berhasil</ScreenTitle>
        <Text style={[typography.body, { color: colors.muted }]}>
          {item.listing.title} sudah kamu bayar. Uangnya ditahan Jualokal sampai kalian berdua mengonfirmasi serah
          terima (simulasi).
        </Text>

        <View style={styles.item}>
          <View style={[styles.thumb, { backgroundColor: colors.photo }]}>
            <ListingImage thumb={item.listing.thumb} photoKeys={item.listing.photoKeys} />
          </View>
          <View style={styles.itemText}>
            <Text style={[typography.body, { color: colors.ink }]} numberOfLines={2}>
              {item.listing.title}
            </Text>
            <Text style={[typography.caption, { color: colors.muted }]}>dari {item.lapak.publicName}</Text>
          </View>
        </View>

        <View style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Row label="Harga barang" value={formatPriceFull(item.listing.priceIdr)} />
          <Row label="Biaya layanan (2%)" value={formatPriceFull(serviceFee(item.listing.priceIdr))} />
          <View style={[styles.rule, { backgroundColor: colors.line }]} />
          <Row label="Total dibayar" value={formatPriceFull(paidTotal)} strong />
        </View>

        <View style={[styles.panel, { backgroundColor: colors.shell }]}>
          <Text style={[typography.caption, { color: colors.onShell }]}>Selesaikan serah terima sebelum</Text>
          <Text style={[typography.monoTagLarge, { color: colors.lime }]}>{formatDeadline(phase.deadlineMs)}</Text>
          <Text style={[typography.caption, { color: colors.onShell }]}>
            Berikutnya: {item.lapak.publicName} mengusulkan titik dan waktu bertemu. Chat dengannya sudah terbuka di
            halaman transaksi.
          </Text>
        </View>
      </Screen>
    );
  }

  if (!item) return null;
  const { listing, lapak } = item;
  const fee = serviceFee(listing.priceIdr);
  const total = orderTotal(listing.priceIdr);
  const expired = phase.kind === 'expired';
  const remaining = phase.kind === 'held' ? phase.expiresAtMs - now : 0;

  return (
    <Screen
      onBack={back}
      actions={
        <>
          {expired ? (
            <Button
              label="Tahan lagi 5 menit"
              onPress={() => {
                setPhase({ kind: 'loading' });
                void hold();
              }}
            />
          ) : (
            <Button label={`Bayar ${formatPriceFull(total)}`} onPress={pay} loading={paying} />
          )}
          <Helper center>Uang ditahan Jualokal sampai kalian berdua konfirmasi serah terima (simulasi).</Helper>
        </>
      }
    >
      <ScreenTitle>Checkout</ScreenTitle>

      {/* Hold Banner (DESIGN.md): uang dan waktu selalu di panel forest. */}
      <View
        accessible
        accessibilityLabel={
          expired ? 'Waktu checkout habis' : `Barang ditahan untukmu, sisa ${formatCountdown(remaining)}`
        }
        style={[styles.banner, { backgroundColor: expired ? colors.warnBg : colors.shell }]}
      >
        <Text style={[typography.monoCountdown, { color: expired ? colors.warnInk : colors.lime }]}>
          {expired ? '00:00' : formatCountdown(remaining)}
        </Text>
        <Text style={[typography.caption, styles.bannerText, { color: expired ? colors.warnInk : colors.onShell }]}>
          {expired
            ? 'Waktu habis dan barang dilepas. Tahan lagi kalau masih tersedia.'
            : 'Barang ditahan untukmu. Bayar sebelum waktu habis, setelah itu pembeli lain bisa membelinya.'}
        </Text>
      </View>

      <View style={styles.item}>
        <View style={[styles.thumb, { backgroundColor: colors.photo }]}>
          <ListingImage thumb={listing.thumb} photoKeys={listing.photoKeys} />
        </View>
        <View style={styles.itemText}>
          <Text style={[typography.body, { color: colors.ink }]} numberOfLines={2}>
            {listing.title}
          </Text>
          <Text style={[typography.caption, { color: colors.muted }]}>dari {lapak.publicName}</Text>
        </View>
      </View>

      <View style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <Row label="Harga barang" value={formatPriceFull(listing.priceIdr)} />
        <Row label="Biaya layanan (2%)" value={formatPriceFull(fee)} />
        <View style={[styles.rule, { backgroundColor: colors.line }]} />
        <Row label="Total" value={formatPriceFull(total)} strong />
      </View>

      <View style={styles.note}>
        <Icon name="lock" color={colors.muted} size={18} />
        <Text style={[typography.caption, styles.noteText, { color: colors.muted }]}>
          Pembayaran simulasi: belum ada uang sungguhan yang berpindah di versi ini.
        </Text>
      </View>
      {payError ? <Notice>{payError}</Notice> : null}
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[typography.body, { color: strong ? colors.ink : colors.muted }, strong && styles.strong]}>
        {label}
      </Text>
      <Text style={[typography.monoPrice, { fontSize: strong ? 18 : 16, color: colors.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing.section * 2, alignItems: 'center' },
  banner: { borderRadius: 20, padding: spacing.gutter, gap: spacing.tight },
  bannerText: {},
  panel: { borderRadius: radius.panel, padding: spacing.gutter, gap: spacing.tight },
  item: { flexDirection: 'row', gap: spacing.snug, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: radius.thumb, overflow: 'hidden' },
  itemText: { flex: 1, gap: 2 },
  summary: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.gutter,
    gap: spacing.snug,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.snug },
  rule: { height: StyleSheet.hairlineWidth },
  strong: { fontWeight: '600' },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  noteText: { flex: 1 },
});
