import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { Icon } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { MeetingPointMap, OpenInMapsLink } from '@/components/MeetingPointMap';
import { Button, Helper, Notice, Screen, ScreenTitle } from '@/components/ui';
import { formatDeadline, formatRemaining, handoverDeadlineMs } from '@/domain/checkout';
import {
  checkinWindow,
  formatWibTime,
  handoverStage,
  mismatchReasonLabel,
  stageTitle,
  type HandoverStage,
} from '@/domain/handover';
import { formatWibDay, formatWindow, wibDayStart } from '@/domain/schedule';
import { FINAL_ORDER_STATUSES, tierRemainingCopy } from '@/domain/tier';
import {
  checkIn,
  confirmAsSeller,
  respondMismatch,
  respondSchedule,
  watchTransaction,
  type Transaction,
} from '@/lib/transaction';
import { canReleasePurchase, fetchMyTier, releaseStuckPurchase, settleMyOrders, type MyTier } from '@/lib/tier';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Detail transaksi: satu Segmented Ticket (DESIGN.md › signature) berisi status dan batas
 * waktu, titik dan jendela serah terima (plus kehadiran), klaim bila ada, lalu barang dan
 * uang yang ditahan. Di bawahnya langkah transaksi. Aksinya mengikuti tahap serah terima
 * (src/domain/handover.ts): usul/jawab jadwal, cek kehadiran, periksa barang (pembeli),
 * serahkan barang (penjual), dan jawab klaim (penjual).
 */

type Busy =
  | 'accepted'
  | 'change_requested'
  | 'checkin'
  | 'handover'
  | 'acknowledged'
  | 'contested'
  | 'release'
  | null;

export default function DetailTransaksi() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const [tx, setTx] = useState<Transaction | null | 'loading' | 'failed'>('loading');
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  // Tier sesudah transaksi selesai, dibaca SETELAH settle supaya angkanya sudah termasuk yang ini.
  const [tierAfter, setTierAfter] = useState<MyTier | null>(null);

  useEffect(() => {
    const stop = watchTransaction(
      orderId,
      (value) => {
        setNow(Date.now());
        setTx(value);
      },
      () => setTx('failed'),
    );
    // Tombol cek kehadiran aktif sendiri saat jendela dibuka, tanpa perlu membuka ulang layar.
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [orderId]);

  // Pesanan berakhir: hitung ke tier dan batas pembelian milikku (settle profil sendiri, diam-diam).
  const finalStatus = tx !== 'loading' && tx !== 'failed' && tx !== null && isFinalOrder(tx.status) ? tx.status : null;
  useEffect(() => {
    if (!finalStatus) return;
    let active = true;
    settleMyOrders()
      .then(() => (finalStatus === 'completed' ? fetchMyTier() : null))
      .then((tier) => active && setTierAfter(tier))
      // Settle gagal: jangan tampilkan angka tier yang mungkin belum termasuk transaksi ini.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [finalStatus]);

  async function run(kind: Exclude<Busy, null>, action: () => Promise<unknown>, failure: string) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch {
      setError(failure);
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

  const t = tx;
  const seller = t.role === 'seller';
  const other = seller ? t.buyerPublicName : t.sellerPublicName;
  const deadline = handoverDeadlineMs(t.paidAtMs);
  const { schedule } = t;
  const stage = handoverStage(
    {
      role: t.role,
      status: t.status,
      scheduleStatus: schedule.status,
      startAtMs: schedule.startAtMs,
      buyerPresent: t.buyerPresent,
      sellerPresent: t.sellerPresent,
      buyerConfirmed: t.buyerConfirmed,
    },
    now,
  );
  const final = stage === 'completed' || stage === 'refunded' || stage === 'disputed' || stage === 'mismatch';
  // Peta titik hanya selama transaksi berjalan; tiket yang sudah berakhir cukup nama tempatnya.
  const point =
    !final && schedule.pointName && schedule.lat !== null && schedule.lng !== null
      ? { lat: schedule.lat, lng: schedule.lng, name: schedule.pointName }
      : null;
  const title = stageTitle(stage, t.role, other, schedule.status);
  const mePresent = seller ? t.sellerPresent : t.buyerPresent;
  const otherPresent = seller ? t.buyerPresent : t.sellerPresent;
  const opensMs = schedule.startAtMs !== null ? checkinWindow(schedule.startAtMs).opensMs : null;
  // "Aktif mulai 07.45 WIB" saja terbaca seperti hari ini; sebut harinya kalau bukan hari ini.
  const opensDay = opensMs !== null ? formatWibDay(wibDayStart(opensMs), now) : '';
  const opensAt =
    opensMs === null
      ? ''
      : opensDay === 'Hari ini'
        ? `mulai ${formatWibTime(opensMs)}`
        : `${opensDay === 'Besok' ? 'besok' : opensDay} mulai ${formatWibTime(opensMs)}`;

  async function doCheckIn() {
    setBusy('checkin');
    setError(null);
    try {
      const result = await checkIn(t);
      if (!result.ok) {
        setError(
          result.reason === 'too-far'
            ? `Kamu sekitar ${formatMeters(result.distanceM)} dari titik. Mendekat sampai 100\u00a0m, lalu coba lagi.`
            : result.reason === 'inaccurate'
              ? `Sinyal GPS belum cukup akurat (±${formatMeters(result.accuracyM)}). Pindah ke tempat terbuka, lalu coba lagi.`
              : 'Lokasi belum terbaca. Nyalakan GPS dan izinkan lokasi untuk Jualokal, lalu coba lagi.',
        );
      }
    } catch {
      setError('Kehadiran belum tercatat. Pastikan HP terhubung ke server dan waktunya masih berlaku.');
    }
    setBusy(null);
  }

  function confirmRelease() {
    Alert.alert(
      'Lepas dari batas pembelian?',
      'Batas serah terima sudah lewat. Pesanan ini tidak lagi dihitung sebagai pembelian berjalan, jadi kamu bisa membeli barang lain. Uang tetap ditahan (simulasi) dan transaksinya tidak dibatalkan.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Lepas',
          onPress: () =>
            run('release', () => releaseStuckPurchase(orderId), 'Belum berhasil. Pastikan HP terhubung ke server.'),
        },
      ],
    );
  }

  function confirmHandover() {
    Alert.alert(
      'Barang sudah diserahkan?',
      `Pastikan ${other} sudah memegang barangnya. Setelah ini transaksi selesai dan uang diteruskan kepadamu (simulasi).`,
      [
        { text: 'Belum', style: 'cancel' },
        {
          text: 'Sudah diserahkan',
          onPress: () =>
            run(
              'handover',
              () => confirmAsSeller(orderId),
              'Konfirmasi belum terkirim. Pastikan HP terhubung ke server.',
            ),
        },
      ],
    );
  }

  function answerClaim(response: 'acknowledged' | 'contested') {
    const acknowledged = response === 'acknowledged';
    Alert.alert(
      acknowledged ? 'Akui barang tidak sesuai?' : 'Bantah klaim ini?',
      acknowledged
        ? `Uang ${other} dikembalikan penuh (simulasi) dan barang tetap padamu. Barang tidak kembali dipajang otomatis.`
        : 'Uang tetap ditahan dan Jualokal meninjau klaim ini setelah kalian berdua meninggalkan titik serah terima.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: acknowledged ? 'Akui dan kembalikan' : 'Bantah klaim',
          style: acknowledged ? 'default' : 'destructive',
          onPress: () =>
            run(
              response,
              () => respondMismatch(orderId, response),
              'Jawaban belum terkirim. Pastikan HP terhubung ke server.',
            ),
        },
      ],
    );
  }

  const openChat = () => router.push({ pathname: '/obrolan/[id]', params: { id: orderId } });
  const openSchedule = () => router.push({ pathname: '/jadwal/[id]', params: { id: orderId } });
  const chatButton = <Button label={`Chat dengan ${other}`} variant="secondary" onPress={openChat} />;

  let actions: React.ReactNode;
  let actionHelper: string | null = null;
  switch (stage) {
    case 'not-scheduled':
      actions = seller ? (
        <Button
          label={schedule.status === 'none' ? 'Usulkan jadwal' : 'Ubah jadwal'}
          onPress={openSchedule}
          variant={schedule.status === 'proposed' ? 'secondary' : 'primary'}
        />
      ) : schedule.status === 'proposed' ? (
        <>
          <Button
            label="Terima jadwal"
            onPress={() =>
              run(
                'accepted',
                () => respondSchedule(orderId, 'accepted'),
                'Jawaban belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.',
              )
            }
            loading={busy === 'accepted'}
          />
          <Button
            label="Minta jadwal lain"
            variant="text"
            loading={busy === 'change_requested'}
            onPress={() =>
              run(
                'change_requested',
                async () => {
                  await respondSchedule(orderId, 'change_requested');
                  openChat();
                },
                'Jawaban belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.',
              )
            }
          />
        </>
      ) : null;
      break;
    case 'checkin-early':
      actions = (
        <>
          <Button label="Saya sudah di titik" disabled />
          {seller ? <Button label="Ubah jadwal" variant="text" onPress={openSchedule} /> : null}
        </>
      );
      actionHelper = `Aktif ${opensAt} WIB, saat kamu dalam 100\u00a0m dari titik.`;
      break;
    case 'checkin-open':
      actions = <Button label="Saya sudah di titik" onPress={doCheckIn} loading={busy === 'checkin'} />;
      actionHelper = 'HP membaca lokasimu sekali. Yang disimpan hanya jarak ke titik, bukan lokasimu.';
      break;
    case 'checkin-closed':
      actions = seller ? <Button label="Usulkan jadwal baru" onPress={openSchedule} /> : null;
      break;
    case 'inspect':
      actions = seller ? null : (
        <Button
          label="Periksa barang"
          onPress={() =>
            router.push({
              pathname: '/serah-terima/[id]',
              params: { id: orderId },
            })
          }
        />
      );
      if (seller) actionHelper = `Tunjukkan barangnya. ${other} sedang memeriksa sesuai catatan saat membayar.`;
      break;
    case 'handover':
      actions = seller ? (
        <Button label="Barang sudah saya serahkan" onPress={confirmHandover} loading={busy === 'handover'} />
      ) : null;
      if (!seller) actionHelper = `Kamu sudah menerima barang. Menunggu ${other} menyatakan barang diserahkan.`;
      break;
    case 'mismatch':
      actions = seller ? (
        <>
          <Button
            label="Akui, kembalikan uang pembeli"
            onPress={() => answerClaim('acknowledged')}
            loading={busy === 'acknowledged'}
            disabled={busy !== null}
          />
          <Button
            label="Bantah, minta ditinjau"
            variant="secondary"
            onPress={() => answerClaim('contested')}
            loading={busy === 'contested'}
            disabled={busy !== null}
          />
        </>
      ) : null;
      break;
    default:
      actions = null;
  }

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        <>
          {actions}
          {actionHelper ? <Helper center>{actionHelper}</Helper> : null}
          {chatButton}
          {!seller && canReleasePurchase(t, now) ? (
            <Button
              label="Lepas dari batas pembelian"
              variant="text"
              onPress={confirmRelease}
              loading={busy === 'release'}
            />
          ) : null}
        </>
      }
    >
      <ScreenTitle>{t.title}</ScreenTitle>

      {/* Segmented Ticket */}
      <View style={[styles.ticket, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <View style={styles.segment}>
          <Text style={[typography.titleSeller, { color: colors.ink }]}>{title}</Text>
          {final ? (
            <>
              <Text style={[typography.caption, { color: colors.muted }]}>{finalCaption(stage, seller, other)}</Text>
              {stage === 'completed' && tierAfter ? <TierProgress tier={tierAfter} /> : null}
            </>
          ) : (
            <>
              <Text style={[typography.monoTagLarge, { color: colors.ink }]}>{formatRemaining(deadline - now)}</Text>
              <Text style={[typography.caption, { color: colors.muted }]}>
                Serah terima harus selesai sebelum {formatDeadline(deadline)}.
              </Text>
            </>
          )}
        </View>
        <Perforation />
        <View style={styles.segment}>
          <View style={styles.line}>
            <Icon name="pin" color={colors.muted} size={20} />
            <Text style={[typography.body, styles.flex, { color: schedule.pointName ? colors.ink : colors.muted }]}>
              {schedule.pointName ?? 'Titik serah terima belum diatur'}
            </Text>
            {point ? <OpenInMapsLink {...point} /> : null}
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
          {/* Titik yang diusulkan atau disepakati, supaya keduanya tahu letaknya sebelum berangkat. */}
          {point ? <MeetingPointMap {...point} /> : null}
          {schedule.status === 'accepted' && !final ? (
            <View style={styles.presence}>
              <PresenceLine label="Kamu" present={mePresent} />
              <PresenceLine label={other} present={otherPresent} />
            </View>
          ) : null}
          {schedule.status === 'change_requested' && stage === 'not-scheduled' ? (
            <View
              style={[
                styles.wash,
                {
                  backgroundColor: colors.limeSoft,
                  borderColor: colors.limeLine,
                },
              ]}
            >
              <Text style={[typography.caption, { color: colors.ink }]}>
                {seller
                  ? `${other} minta jadwal lain. Cek chat, lalu usulkan jadwal baru.`
                  : `Kamu minta jadwal lain. ${other} akan mengusulkan jadwal baru.`}
              </Text>
            </View>
          ) : null}
          {stage === 'checkin-closed' ? (
            <View
              style={[
                styles.wash,
                {
                  backgroundColor: colors.warnBg,
                  borderColor: colors.warnLine,
                },
              ]}
            >
              <Text style={[typography.caption, { color: colors.warnInk }]}>
                {seller
                  ? 'Waktu cek kehadiran habis sebelum kalian berdua tercatat di titik. Sepakati waktu lain lewat chat, lalu usulkan jadwal baru.'
                  : `Waktu cek kehadiran habis sebelum kalian berdua tercatat di titik. Sepakati waktu lain lewat chat; ${other} mengusulkan jadwal baru.`}
              </Text>
            </View>
          ) : null}
        </View>
        {t.mismatch ? (
          <>
            <Perforation />
            <View style={styles.segment}>
              <View style={styles.line}>
                <Icon name="alert" color={colors.warnInk} size={20} />
                <Text style={[typography.navTitle, styles.flex, { color: colors.ink }]}>
                  {mismatchReasonLabel(t.mismatch.reason)}
                </Text>
              </View>
              <Text style={[typography.body, { color: colors.ink }]}>“{t.mismatch.note}”</Text>
              <Text style={[typography.caption, { color: colors.muted }]}>
                {seller ? 'Barang tetap padamu sampai klaim selesai.' : 'Barang tetap dipegang penjual sampai klaim selesai.'}
              </Text>
            </View>
          </>
        ) : null}
        <Perforation />
        <View style={[styles.segment, styles.item]}>
          <View style={[styles.thumb, { backgroundColor: colors.photo }]}>
            <ListingImage thumb={t.thumb} photoKeys={t.photoKeys} />
          </View>
          <View style={styles.flex}>
            <Text style={[typography.caption, { color: colors.ink }]}>
              {seller ? `Pembeli: ${t.buyerPublicName}` : `Penjual: ${t.sellerPublicName}`}
            </Text>
            <Text style={[typography.caption, { color: colors.muted }]}>{moneyLine(stage)}</Text>
            <Text style={[typography.monoPrice, { fontSize: 18, color: colors.ink }]}>
              {formatPriceFull(seller ? t.priceIdr : t.totalIdr)}
            </Text>
          </View>
        </View>
      </View>

      {error ? <Notice>{error}</Notice> : null}

      <View style={styles.steps}>
        {stepsFor(stage, schedule.status, t.buyerPresent && t.sellerPresent, t.buyerConfirmed).map((step) => (
          <View key={step.label} style={styles.step}>
            <View
              style={[
                styles.dot,
                step.state === 'done' && {
                  backgroundColor: colors.shell,
                  borderColor: colors.shell,
                },
                // Langkah berjalan = "live": lime di mode gelap, karena shell gelap hilang di canvas gelap.
                step.state === 'current' && {
                  borderColor: dark ? colors.lime : colors.shell,
                  borderWidth: 7,
                },
                step.state === 'future' && { borderColor: colors.lineStrong },
              ]}
            >
              {step.state === 'done' ? <Icon name="check" color={colors.lime} size={16} /> : null}
            </View>
            <Text
              style={[typography.body, styles.flex, { color: step.state === 'future' ? colors.muted : colors.ink }]}
            >
              {step.label}
            </Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}

function isFinalOrder(status: string): boolean {
  return (FINAL_ORDER_STATUSES as readonly string[]).includes(status);
}

/**
 * Momen akhir transaksi selesai: serah terima ini ikut terhitung, dan apa yang tersisa menuju
 * tier berikutnya. Wash lime = rung tier saat ini, sama dengan tangga tier di Akun.
 */
function TierProgress({ tier }: { tier: MyTier }) {
  const { colors } = useTheme();
  const { stats, next } = tier;
  const counted = `${stats.handovers} serah terima selesai, dengan ${stats.partners} orang berbeda.`;
  const ahead = next ? `Menuju ${next.label}: ${tierRemainingCopy(stats, next)}` : 'Kamu sudah di tier tertinggi.';
  return (
    <View
      accessible
      accessibilityLabel={`Kamu di tier ${tier.tier.label}. ${counted} ${ahead}`}
      style={[styles.wash, styles.tier, { backgroundColor: colors.limeSoft, borderColor: colors.limeLine }]}
    >
      <Icon name="hand" color={colors.ink} size={20} />
      <View style={styles.flex}>
        <Text style={[typography.navTitle, { color: colors.ink }]}>Kamu di tier {tier.tier.label}</Text>
        <Text style={[typography.caption, { color: colors.ink }]}>{counted}</Text>
        <Text style={[typography.caption, { color: colors.muted }]}>{ahead}</Text>
      </View>
    </View>
  );
}

function finalCaption(stage: HandoverStage, seller: boolean, other: string): string {
  switch (stage) {
    case 'completed':
      return seller
        ? 'Barang sudah diserahkan dan diterima. Uang diteruskan kepadamu (simulasi).'
        : 'Barang sudah kamu terima. Terima kasih sudah bertransaksi langsung.';
    case 'mismatch':
      return seller
        ? `${other} menyatakan barang tidak sesuai catatan. Akui atau bantah klaimnya.`
        : `Klaimmu terkirim. ${other} memutuskan untuk mengakui atau membantah.`;
    case 'refunded':
      return seller
        ? 'Kamu mengakui klaimnya. Uang dikembalikan ke pembeli (simulasi).'
        : 'Penjual mengakui klaimmu. Uangmu dikembalikan penuh (simulasi).';
    default:
      return 'Klaim dibantah. Uang tetap ditahan sampai Jualokal selesai meninjau.';
  }
}

function moneyLine(stage: HandoverStage): string {
  if (stage === 'completed') return 'Uang sudah diteruskan ke penjual (simulasi).';
  if (stage === 'refunded') return 'Uang sudah dikembalikan ke pembeli (simulasi).';
  return 'Uang ditahan Jualokal sampai serah terima (simulasi).';
}

type Step = { label: string; state: 'done' | 'current' | 'future' };

function stepsFor(stage: HandoverStage, scheduleStatus: string, bothPresent: boolean, buyerConfirmed: boolean): Step[] {
  const scheduled = scheduleStatus === 'accepted';
  const steps: Step[] = [
    { label: 'Dibayar, uang ditahan (simulasi)', state: 'done' },
    {
      label: 'Jadwal serah terima disepakati',
      state: scheduled ? 'done' : 'current',
    },
    {
      label: 'Keduanya tiba di titik',
      state: bothPresent ? 'done' : scheduled ? 'current' : 'future',
    },
  ];
  if (stage === 'mismatch' || stage === 'refunded' || stage === 'disputed') {
    steps.push({ label: 'Klaim barang tidak sesuai', state: 'done' });
    steps.push(
      stage === 'mismatch'
        ? { label: 'Penjual menjawab klaim', state: 'current' }
        : stage === 'refunded'
          ? { label: 'Uang dikembalikan ke pembeli (simulasi)', state: 'done' }
          : {
              label: 'Ditinjau Jualokal, uang tetap ditahan',
              state: 'current',
            },
    );
    return steps;
  }
  steps.push({
    label: 'Barang diperiksa dan diterima',
    state: buyerConfirmed ? 'done' : bothPresent ? 'current' : 'future',
  });
  steps.push({
    label: 'Selesai, uang diteruskan ke penjual',
    state: stage === 'completed' ? 'done' : buyerConfirmed ? 'current' : 'future',
  });
  return steps;
}

function formatMeters(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')}\u00a0km` : `${m}\u00a0m`;
}

function PresenceLine({ label, present }: { label: string; present: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.line}>
      <View
        style={[
          styles.presenceDot,
          present
            ? { backgroundColor: colors.shell, borderColor: colors.shell }
            : { borderColor: colors.lineStrong, borderStyle: 'dashed' },
        ]}
      >
        {present ? <Icon name="check" color={colors.lime} size={12} /> : null}
      </View>
      <Text style={[typography.caption, styles.flex, { color: present ? colors.ink : colors.muted }]}>
        {present ? `${label} sudah di titik` : `${label} belum tiba`}
      </Text>
    </View>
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
  ticket: {
    borderRadius: radius.panel,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  segment: { padding: spacing.gutter, gap: spacing.tight },
  line: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  flex: { flex: 1 },
  wash: {
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.snug,
    marginTop: spacing.hair,
  },
  tier: { flexDirection: 'row', gap: spacing.snug, alignItems: 'flex-start' },
  presence: { gap: 6, marginTop: spacing.hair, paddingLeft: 2 },
  presenceDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  item: { flexDirection: 'row', gap: spacing.snug, alignItems: 'center' },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: radius.thumb,
    overflow: 'hidden',
  },
  perforation: { height: NOTCH, justifyContent: 'center' },
  // Android hanya menggambar garis putus-putus bila keempat sisi bergaris: kotak setinggi 1px.
  dash: {
    marginHorizontal: NOTCH / 2 + 6,
    height: 1,
    borderWidth: 1,
    borderRadius: 1,
    borderStyle: 'dashed',
  },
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
