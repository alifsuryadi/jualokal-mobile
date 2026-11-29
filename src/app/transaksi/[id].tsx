import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { Icon } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { Button, Helper, Notice, Screen, ScreenTitle } from '@/components/ui';
import { formatDeadline, formatRemaining, handoverDeadlineMs } from '@/domain/checkout';
import { formatWindow } from '@/domain/schedule';
import { respondSchedule, watchTransaction, type Transaction } from '@/lib/transaction';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Detail transaksi: satu Segmented Ticket (DESIGN.md › signature) berisi status dan batas
 * waktu, titik dan jendela serah terima, lalu barang dan uang yang ditahan. Di bawahnya
 * langkah transaksi. Aksi: chat, usul jadwal (penjual), terima atau minta ubah (pembeli).
 * Serah terima (cek kehadiran, konfirmasi) menyusul di fase 8 bagian kedua.
 */

export default function DetailTransaksi() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors } = useTheme();
  const [tx, setTx] = useState<Transaction | null | 'loading' | 'failed'>('loading');
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<'accepted' | 'change_requested' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stop = watchTransaction(
      orderId,
      (value) => {
        setNow(Date.now());
        setTx(value);
      },
      () => setTx('failed'),
    );
    return stop;
  }, [orderId]);

  async function respond(status: 'accepted' | 'change_requested') {
    setBusy(status);
    setError(null);
    try {
      await respondSchedule(orderId, status);
      if (status === 'change_requested') router.push({ pathname: '/obrolan/[id]', params: { id: orderId } });
    } catch {
      setError('Jawaban belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.');
    }
    setBusy(null);
  }

  if (tx === 'loading' || tx === 'failed' || tx === null) {
    return (
      <Screen onBack={() => router.back()}>
        <ScreenTitle>Transaksi</ScreenTitle>
        {tx === 'loading' ? (
          <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat transaksi" />
        ) : (
          <Notice>Transaksi belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
        )}
      </Screen>
    );
  }

  const seller = tx.role === 'seller';
  const other = seller ? tx.buyerPublicName : tx.sellerPublicName;
  const deadline = handoverDeadlineMs(tx.paidAtMs);
  const { schedule } = tx;
  const title =
    schedule.status === 'accepted'
      ? 'Jadwal disepakati'
      : schedule.status === 'proposed'
        ? seller
          ? 'Menunggu jawaban pembeli'
          : 'Penjual mengusulkan jadwal'
        : schedule.status === 'change_requested'
          ? seller
            ? 'Pembeli minta jadwal lain'
            : 'Menunggu jadwal baru'
          : seller
            ? 'Atur jadwal serah terima'
            : 'Menunggu jadwal dari penjual';

  const steps: { label: string; state: 'done' | 'current' | 'future' }[] = [
    { label: 'Dibayar, uang ditahan (simulasi)', state: 'done' },
    { label: 'Jadwal serah terima disepakati', state: schedule.status === 'accepted' ? 'done' : 'current' },
    { label: 'Serah terima dan cek barang', state: schedule.status === 'accepted' ? 'current' : 'future' },
    { label: 'Selesai, uang diteruskan ke penjual', state: 'future' },
  ];

  const openChat = () => router.push({ pathname: '/obrolan/[id]', params: { id: orderId } });
  const openSchedule = () => router.push({ pathname: '/jadwal/[id]', params: { id: orderId } });

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        <>
          {seller ? (
            <Button
              label={schedule.status === 'none' ? 'Usulkan jadwal' : 'Ubah jadwal'}
              onPress={openSchedule}
              variant={schedule.status === 'proposed' || schedule.status === 'accepted' ? 'secondary' : 'primary'}
            />
          ) : schedule.status === 'proposed' ? (
            <>
              <Button label="Terima jadwal" onPress={() => respond('accepted')} loading={busy === 'accepted'} />
              <Button
                label="Minta jadwal lain"
                variant="text"
                onPress={() => respond('change_requested')}
                loading={busy === 'change_requested'}
              />
            </>
          ) : null}
          <Button label={`Chat dengan ${other}`} variant="secondary" onPress={openChat} />
        </>
      }
    >
      <ScreenTitle>{tx.title}</ScreenTitle>

      {/* Segmented Ticket */}
      <View style={[styles.ticket, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <View style={styles.segment}>
          <Text style={[typography.titleSeller, { color: colors.ink }]}>{title}</Text>
          <Text style={[typography.monoTagLarge, { color: colors.ink }]}>{formatRemaining(deadline - now)}</Text>
          <Text style={[typography.caption, { color: colors.muted }]}>
            Serah terima harus selesai sebelum {formatDeadline(deadline)}.
          </Text>
        </View>
        <Perforation />
        <View style={styles.segment}>
          <View style={styles.line}>
            <Icon name="pin" color={colors.muted} size={20} />
            <Text style={[typography.body, styles.flex, { color: schedule.pointName ? colors.ink : colors.muted }]}>
              {schedule.pointName ?? 'Titik serah terima belum diatur'}
            </Text>
          </View>
          <View style={styles.line}>
            <Icon name="clock" color={colors.muted} size={20} />
            {schedule.startAtMs ? (
              <Text style={[typography.monoPrice, styles.flex, { fontSize: 15, color: colors.ink }]}>
                {formatWindow(schedule.startAtMs)}
              </Text>
            ) : (
              <Text style={[typography.body, styles.flex, { color: colors.muted }]}>Waktu belum diatur</Text>
            )}
          </View>
          {schedule.status === 'change_requested' ? (
            <View style={[styles.wash, { backgroundColor: colors.limeSoft, borderColor: colors.limeLine }]}>
              <Text style={[typography.caption, { color: colors.ink }]}>
                {seller
                  ? `${other} minta jadwal lain. Cek chat, lalu usulkan jadwal baru.`
                  : `Kamu minta jadwal lain. ${other} akan mengusulkan jadwal baru.`}
              </Text>
            </View>
          ) : null}
        </View>
        <Perforation />
        <View style={[styles.segment, styles.item]}>
          <View style={[styles.thumb, { backgroundColor: colors.photo }]}>
            <ListingImage thumb={tx.thumb} photoKeys={tx.photoKeys} />
          </View>
          <View style={styles.flex}>
            <Text style={[typography.caption, { color: colors.ink }]}>
              {seller ? `Pembeli: ${tx.buyerPublicName}` : `Penjual: ${tx.sellerPublicName}`}
            </Text>
            <Text style={[typography.caption, { color: colors.muted }]}>
              Uang ditahan Jualokal sampai serah terima (simulasi).
            </Text>
            <Text style={[typography.monoPrice, { fontSize: 18, color: colors.ink }]}>
              {formatPriceFull(seller ? tx.priceIdr : tx.totalIdr)}
            </Text>
          </View>
        </View>
      </View>

      {error ? <Notice>{error}</Notice> : null}

      <View style={styles.steps}>
        {steps.map((step) => (
          <View key={step.label} style={styles.step}>
            <View
              style={[
                styles.dot,
                step.state === 'done' && { backgroundColor: colors.shell, borderColor: colors.shell },
                step.state === 'current' && { borderColor: colors.shell, borderWidth: 7 },
                step.state === 'future' && { borderColor: colors.lineStrong },
              ]}
            >
              {step.state === 'done' ? <Icon name="check" color={colors.lime} size={16} /> : null}
            </View>
            <Text style={[typography.body, { color: step.state === 'future' ? colors.muted : colors.ink }]}>
              {step.label}
            </Text>
          </View>
        ))}
      </View>
      <Helper>Cek kehadiran di titik serah terima dan konfirmasi barang menyusul di versi berikutnya.</Helper>
    </Screen>
  );
}

/** Garis perforasi putus-putus dengan takik setengah lingkaran berwarna canvas di kedua sisi. */
function Perforation() {
  const { colors } = useTheme();
  return (
    <View style={styles.perforation}>
      <View style={[styles.notch, styles.notchLeft, { backgroundColor: colors.canvas, borderColor: colors.line }]} />
      <View style={[styles.dash, { borderColor: colors.lineStrong }]} />
      <View style={[styles.notch, styles.notchRight, { backgroundColor: colors.canvas, borderColor: colors.line }]} />
    </View>
  );
}

const NOTCH = 18;

const styles = StyleSheet.create({
  ticket: { borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  segment: { padding: spacing.gutter, gap: spacing.tight },
  line: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  flex: { flex: 1 },
  wash: { borderWidth: 1, borderRadius: 14, padding: spacing.snug, marginTop: spacing.hair },
  item: { flexDirection: 'row', gap: spacing.snug, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: radius.thumb, overflow: 'hidden' },
  perforation: { height: NOTCH, justifyContent: 'center' },
  // Android hanya menggambar garis putus-putus bila keempat sisi bergaris: kotak setinggi 1px.
  dash: { marginHorizontal: NOTCH / 2 + 6, height: 1, borderWidth: 1, borderRadius: 1, borderStyle: 'dashed' },
  notch: {
    position: 'absolute',
    width: NOTCH,
    height: NOTCH,
    borderRadius: NOTCH / 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  steps: { gap: spacing.snug },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.snug },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
