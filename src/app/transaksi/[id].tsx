import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { Icon } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { MeetingPointMap, OpenInMapsLink } from '@/components/MeetingPointMap';
import { Button, Helper, Notice, Screen, ScreenTitle } from '@/components/ui';
import { formatDeadline, formatRemaining } from '@/domain/checkout';
import {
  canCancel,
  canExpire,
  endCaption,
  endTitle,
  expiryStrike,
  isLateCancel,
  noShowAbsent,
  stageDeadlineMs,
  type EndKind,
} from '@/domain/ending';
import {
  checkinWindow,
  formatWibTime,
  handoverStage,
  mismatchReasonLabel,
  stageTitle,
  type HandoverStage,
} from '@/domain/handover';
import { canRequestReschedule, formatWibDay, formatWindow, formatWindowTime, wibDayStart } from '@/domain/schedule';
import { FINAL_ORDER_STATUSES, tierRemainingCopy } from '@/domain/tier';
import {
  acceptWindow,
  cancelOrder,
  checkIn,
  confirmAsSeller,
  endingOrderOf,
  expireOrder,
  reportNoShow,
  respondMismatch,
  reviewAdjustment,
  reviewReschedule,
  watchTransaction,
  type Transaction,
} from '@/lib/transaction';
import { canReleasePurchase, fetchMyTier, releaseStuckPurchase, settleMyOrders, type MyTier } from '@/lib/tier';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Detail transaksi: satu Segmented Ticket (DESIGN.md › signature) berisi status dan batas
 * waktu, titik dan jendela serah terima (plus kehadiran), klaim bila ada, lalu barang dan
 * uang yang ditahan. Di bawahnya langkah transaksi. Aksinya mengikuti tahap serah terima
 * (src/domain/handover.ts): usul jadwal, pilih waktu, jawab permintaan waktu lain dan jadwal
 * ulang (src/domain/schedule.ts), cek kehadiran, periksa barang (pembeli),
 * serahkan barang (penjual), dan jawab klaim (penjual). Pesanan juga bisa diakhiri tanpa
 * serah terima (src/domain/ending.ts): batal, lapor tidak datang, atau akhiri setelah batas.
 */

type Busy =
  | 'accept'
  | 'adjust_yes'
  | 'adjust_no'
  | 'resched_yes'
  | 'resched_no'
  | 'checkin'
  | 'handover'
  | 'acknowledged'
  | 'contested'
  | 'release'
  | 'cancel'
  | 'no_show'
  | 'expire'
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
  // Waktu usulan yang dipilih pembeli sebelum menekan "Pilih waktu ini".
  const [pickedWindow, setPickedWindow] = useState<number | null>(null);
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
  const final =
    stage === 'completed' || stage === 'refunded' || stage === 'disputed' || stage === 'mismatch' || stage === 'ended';
  const ended = stage === 'ended' ? (t.status as EndKind) : null;
  // Peta titik hanya selama transaksi berjalan; tiket yang sudah berakhir cukup nama tempatnya.
  const point =
    !final && schedule.pointName && schedule.lat !== null && schedule.lng !== null
      ? { lat: schedule.lat, lng: schedule.lng, name: schedule.pointName }
      : null;
  const title = ended ? endTitle(ended) : stageTitle(stage, t.role, other, schedule.status);
  // Mengakhiri tanpa serah terima (rules menghitung ulang semuanya dengan waktu server).
  const ending = endingOrderOf(t);
  // Batas tahap berjalan (sama dengan website): usulan 4 jam, sepakat 24 jam, selesai 7 hari.
  const deadline = stageDeadlineMs(ending);
  const stagePast = now > deadline;
  const agreed = schedule.status === 'accepted';
  const deciding = ['proposed', 'adjustment_requested', 'adjustment_declined'].includes(schedule.status);
  // Usulan lama (sebelum aturan ini) hanya berisi satu waktu.
  const offered =
    schedule.windowsMs.length > 0
      ? schedule.windowsMs
      : schedule.status === 'proposed' && schedule.startAtMs !== null
        ? [schedule.startAtMs]
        : [];
  const openWindows = offered.filter((w) => w > now);
  const choosing = !seller && (schedule.status === 'proposed' || schedule.status === 'adjustment_declined') && !stagePast;
  const choice = pickedWindow !== null && openWindows.includes(pickedWindow) ? pickedWindow : null;
  const canAskAdjustment = choosing && schedule.status === 'proposed' && schedule.windowsMs.length > 0;
  const adjustStart = schedule.adjustStartAtMs;
  const reschedule = t.reschedule;
  const reschedulePending = reschedule?.status === 'pending';
  const canAskReschedule =
    !seller &&
    !final &&
    !t.buyerPresent &&
    !t.sellerPresent &&
    canRequestReschedule(
      { scheduleStatus: schedule.status, startAtMs: schedule.startAtMs, rescheduleStatus: reschedule?.status ?? null },
      now,
    );
  const canApproveReschedule =
    seller &&
    !final &&
    reschedulePending &&
    reschedule?.startAtMs != null &&
    reschedule.startAtMs > now &&
    schedule.startAtMs !== null &&
    now < schedule.startAtMs;
  const cancellable = canCancel(ending, now);
  const lateWindow = isLateCancel(ending, now);
  const absent = noShowAbsent(ending, t.role, now);
  const expirable = !absent && canExpire(ending, now);
  const failedEnd = 'Belum berhasil. Pastikan HP terhubung ke server, lalu coba lagi.';
  const keepsItem = seller ? ' Barang tetap padamu dan tidak dipajang ulang otomatis.' : '';
  const mePresent = seller ? t.sellerPresent : t.buyerPresent;
  const otherPresent = seller ? t.buyerPresent : t.sellerPresent;
  const opensMs = schedule.startAtMs !== null ? checkinWindow(schedule.startAtMs).opensMs : null;
  const closesMs = schedule.startAtMs !== null ? checkinWindow(schedule.startAtMs).closesMs : null;
  // Selama 30 menit check-in, yang berdetak adalah penutupan check-in, bukan batas 7 hari.
  const inCheckin = (stage === 'checkin-open' || stage === 'waiting-other') && closesMs !== null && now < closesMs;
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
            ? `Kamu sekitar ${formatMeters(result.distanceM)} dari titik. Mendekat sampai 10\u00a0m, lalu coba lagi.`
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

  function confirmCancel() {
    Alert.alert(
      'Batalkan pesanan?',
      lateWindow
        ? 'Jadwal serah terima mulai 4 jam lagi atau kurang, atau sudah lewat. Membatalkan sekarang memberimu 1 strike keandalan: selama 30 hari batas belimu turun ke 1 barang, dan strike kedua dalam 30 hari membekukan beli dan jual selama 7 hari. Uang dikembalikan penuh ke pembeli (simulasi).' +
            keepsItem
        : `Uang dikembalikan penuh ke pembeli (simulasi). Pembatalan ini tanpa strike${
            schedule.status === 'accepted' ? '; mulai 4 jam sebelum jadwal, pembatalan memberi strike' : ''
          }.${keepsItem}`,
      [
        { text: 'Jangan batalkan', style: 'cancel' },
        {
          text: 'Batalkan pesanan',
          style: 'destructive',
          onPress: () => run('cancel', () => cancelOrder(t), failedEnd),
        },
      ],
    );
  }

  function confirmNoShow() {
    Alert.alert(
      `Laporkan ${other} tidak datang?`,
      `Kamu tercatat di titik, ${other} tidak. Pesanan berakhir dan uang dikembalikan penuh ke pembeli (simulasi).${keepsItem}`,
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Laporkan', style: 'destructive', onPress: () => run('no_show', () => reportNoShow(t), failedEnd) },
      ],
    );
  }

  function confirmExpire() {
    const mine = expiryStrike(ending) === t.role;
    const why =
      schedule.status === 'accepted'
        ? ' Kamu belum menjawab permintaan jadwal ulang, jadi kamu mendapat 1 strike keandalan.'
        : schedule.status === 'proposed'
          ? ' Kamu belum memilih waktu dalam 24 jam setelah pembayaran, jadi kamu mendapat 1 strike keandalan.'
          : schedule.status === 'adjustment_requested'
            ? ' Kamu belum menjawab permintaan waktu lain dalam 24 jam setelah pembayaran, jadi kamu mendapat 1 strike keandalan.'
            : ' Kamu belum mengusulkan jadwal dalam 4 jam setelah pembayaran, jadi kamu mendapat 1 strike keandalan.';
    Alert.alert(
      'Akhiri pesanan ini?',
      `Batas waktu sudah lewat sebelum serah terima. Pesanan berakhir dan uang dikembalikan penuh ke pembeli (simulasi).${
        mine ? why : ''
      }${keepsItem}`,
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Akhiri pesanan', style: 'destructive', onPress: () => run('expire', () => expireOrder(t), failedEnd) },
      ],
    );
  }

  function confirmAccept() {
    if (choice === null) return;
    Alert.alert(
      `Pilih ${formatWindow(choice)}?`,
      `Jadwal langsung disepakati di ${schedule.pointName ?? 'titik usulan'}. Setelah itu kamu masih bisa minta jadwal ulang sekali, paling lambat 12 jam sebelum mulai.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Pilih waktu ini',
          onPress: () =>
            run('accept', () => acceptWindow(orderId, choice), 'Pilihan belum terkirim. Pastikan HP terhubung ke server dan waktunya masih berlaku.'),
        },
      ],
    );
  }

  function answerAdjustment(approve: boolean) {
    if (adjustStart === null) return;
    Alert.alert(
      approve ? `Setujui ${formatWindow(adjustStart)}?` : 'Tolak waktu yang diminta?',
      approve
        ? 'Waktu ini langsung menjadi jadwal serah terima di titik yang sama.'
        : `${other} tetap bisa memilih salah satu waktu usulanmu sebelum ${formatDeadline(deadline)}. Permintaan waktu lain tidak bisa diajukan lagi.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: approve ? 'Setujui' : 'Tolak',
          style: approve ? 'default' : 'destructive',
          onPress: () =>
            run(
              approve ? 'adjust_yes' : 'adjust_no',
              () => reviewAdjustment(orderId, approve, approve ? adjustStart : null),
              'Jawaban belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.',
            ),
        },
      ],
    );
  }

  function answerReschedule(approve: boolean) {
    const newStart = reschedule?.startAtMs ?? null;
    if (newStart === null) return;
    Alert.alert(
      approve ? `Pindahkan ke ${formatWindow(newStart)}?` : 'Tolak jadwal ulang?',
      approve
        ? 'Jadwal serah terima berpindah ke waktu ini di titik yang sama.'
        : `Jadwal tetap ${schedule.startAtMs ? formatWindow(schedule.startAtMs) : 'seperti semula'}. ${other} tidak bisa meminta jadwal ulang lagi.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: approve ? 'Setujui' : 'Tolak',
          style: approve ? 'default' : 'destructive',
          onPress: () =>
            run(
              approve ? 'resched_yes' : 'resched_no',
              () => reviewReschedule(orderId, approve, approve ? newStart : null),
              'Jawaban belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.',
            ),
        },
      ],
    );
  }

  const reportButton = absent ? (
    <Button
      label={`Laporkan ${other} tidak datang`}
      onPress={confirmNoShow}
      loading={busy === 'no_show'}
      disabled={busy !== null}
    />
  ) : null;

  const openChat = () => router.push({ pathname: '/obrolan/[id]', params: { id: orderId } });
  const openSchedule = () => router.push({ pathname: '/jadwal/[id]', params: { id: orderId } });
  const openPicker = (mode: 'adjust' | 'reschedule') =>
    router.push({ pathname: '/pilih-waktu/[id]', params: { id: orderId, mode } });

  let actions: React.ReactNode;
  let actionHelper: string | null = null;
  // Tombol jadwal hanya selama batas tahapnya belum lewat (rules menolak sesudahnya).
  switch (stage) {
    case 'not-scheduled':
      if (seller) {
        if ((schedule.status === 'none' || schedule.status === 'change_requested') && !stagePast) {
          actions = <Button label="Usulkan jadwal" onPress={openSchedule} />;
        } else if (schedule.status === 'adjustment_requested' && !stagePast && adjustStart !== null) {
          actions = (
            <>
              {adjustStart > now ? (
                <Button
                  label="Setujui waktu ini"
                  onPress={() => answerAdjustment(true)}
                  loading={busy === 'adjust_yes'}
                  disabled={busy !== null}
                />
              ) : null}
              <Button
                label="Tolak, tetap usulan semula"
                variant="text"
                onPress={() => answerAdjustment(false)}
                loading={busy === 'adjust_no'}
                disabled={busy !== null}
              />
            </>
          );
        } else if (deciding && !stagePast) {
          actionHelper = `Menunggu ${other} memilih salah satu waktu.`;
        }
      } else if (choosing) {
        actions = (
          <>
            {openWindows.length > 0 ? (
              <Button
                label="Pilih waktu ini"
                onPress={confirmAccept}
                disabled={choice === null || busy !== null}
                loading={busy === 'accept'}
              />
            ) : null}
            {canAskAdjustment ? <Button label="Minta waktu lain" variant="text" onPress={() => openPicker('adjust')} /> : null}
          </>
        );
        actionHelper =
          openWindows.length === 0
            ? 'Semua waktu usulan sudah lewat.'
            : choice === null
              ? 'Ketuk salah satu waktu di tiket.'
              : null;
      }
      // Menunggu jawaban penjual atas waktu yang diminta: catatan di tiket sudah menyebutnya.
      break;
    case 'checkin-early':
      if (seller && reschedulePending) {
        // Keputusan yang menunggu lebih penting daripada tombol check-in yang belum aktif.
        actions = (
          <>
            {canApproveReschedule ? (
              <Button
                label="Setujui jadwal ulang"
                onPress={() => answerReschedule(true)}
                loading={busy === 'resched_yes'}
                disabled={busy !== null}
              />
            ) : null}
            <Button
              label="Tolak, tetap jadwal sekarang"
              variant="text"
              onPress={() => answerReschedule(false)}
              loading={busy === 'resched_no'}
              disabled={busy !== null}
            />
          </>
        );
        break;
      }
      actions = (
        <>
          <Button label="Saya sudah di titik" disabled />
          {canAskReschedule ? (
            <Button label="Minta jadwal ulang" variant="text" onPress={() => openPicker('reschedule')} />
          ) : null}
        </>
      );
      actionHelper = `Aktif ${opensAt} WIB, saat kamu dalam 10\u00a0m dari titik.`;
      break;
    case 'checkin-open':
      actions = <Button label="Saya sudah di titik" onPress={doCheckIn} loading={busy === 'checkin'} />;
      actionHelper = 'HP membaca lokasimu sekali. Yang disimpan hanya jarak ke titik, bukan lokasimu.';
      break;
    case 'waiting-other':
      actions = reportButton;
      if (!absent && schedule.startAtMs !== null) {
        actionHelper = `Kalau ${other} belum tiba sampai ${formatWibTime(schedule.startAtMs + 15 * 60_000)} WIB, kamu bisa melaporkannya.`;
      }
      break;
    case 'checkin-closed':
      actions = reportButton;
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

  // Waktu yang sedang diminta (ganti usulan atau jadwal ulang) tampil besar di atas peta.
  const requestedMs =
    final
      ? null
      : schedule.status === 'adjustment_requested' && adjustStart !== null
        ? adjustStart
        : reschedulePending && reschedule?.startAtMs != null
          ? reschedule.startAtMs
          : null;
  const requestLabel =
    requestedMs === null
      ? null
      : schedule.status === 'adjustment_requested'
        ? seller
          ? `Diminta ${other}`
          : 'Waktu yang kamu minta'
        : seller
          ? `Jadwal ulang diminta ${other}`
          : 'Jadwal ulang yang kamu minta';
  const scheduleNote = final
    ? null
    : schedule.status === 'change_requested' && stage === 'not-scheduled'
      ? seller
        ? `${other} minta jadwal lain. Cek chat, lalu usulkan jadwal baru.`
        : `Kamu minta jadwal lain. ${other} akan mengusulkan jadwal baru.`
      : schedule.status === 'adjustment_requested' && adjustStart !== null
        ? seller
          ? 'Setujui waktu ini atau tetap pada usulanmu. Kalau tidak dijawab sebelum batas di atas, kamu mendapat 1 strike.'
          : `Menunggu ${other} menyetujui atau menolak.`
        : schedule.status === 'adjustment_declined'
          ? seller
            ? `Kamu menolak waktu yang diminta. Menunggu ${other} memilih salah satu usulanmu.`
            : `${other} menolak waktu yang kamu minta. Pilih salah satu waktu usulan.`
          : reschedulePending && reschedule?.startAtMs != null
            ? seller
              ? 'Setujui sebelum jadwal sekarang mulai; kalau tidak, jadwal tetap.'
              : `Kalau ${other} tidak menyetujui sebelum jadwal sekarang mulai, jadwal tetap.`
            : reschedule?.status === 'declined' && stage === 'checkin-early'
              ? seller
                ? 'Kamu menolak jadwal ulang. Jadwal tetap.'
                : `${other} menolak jadwal ulang. Jadwal tetap.`
              : null;

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        <>
          {actions}
          {actionHelper ? <Helper center>{actionHelper}</Helper> : null}
          {seller && reschedulePending && !final && stage !== 'checkin-early' ? (
            <Button
              label="Tolak, tetap jadwal sekarang"
              variant="text"
              onPress={() => answerReschedule(false)}
              loading={busy === 'resched_no'}
              disabled={busy !== null}
            />
          ) : null}
          {expirable ? (
            <Button
              label="Akhiri pesanan"
              variant="secondary"
              onPress={confirmExpire}
              loading={busy === 'expire'}
              disabled={busy !== null}
            />
          ) : null}
          {/* Jalur sekunder dalam satu baris: chat selebar isinya, pembatalan sebagai tombol teks. */}
          <View style={styles.quietRow}>
            <Button label="Chat" variant="secondary" onPress={openChat} accessibilityHint={`Buka chat dengan ${other}`} />
            {cancellable ? (
              <Button
                label="Batalkan pesanan"
                variant="text"
                onPress={confirmCancel}
                loading={busy === 'cancel'}
                disabled={busy !== null}
              />
            ) : null}
            {!seller && !expirable && canReleasePurchase(t, now) ? (
              <Button
                label="Lepas dari batas pembelian"
                variant="text"
                onPress={confirmRelease}
                loading={busy === 'release'}
              />
            ) : null}
          </View>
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
              <Text style={[typography.caption, { color: colors.muted }]}>
                {ended
                  ? endCaption(
                      { kind: ended, role: t.role, endedBy: t.endedBy ?? t.role, strikeParty: t.strikeParty },
                      other,
                    ) + (seller ? ' Barang tidak dipajang ulang otomatis.' : '')
                  : finalCaption(stage, seller, other)}
              </Text>
              {stage === 'completed' && tierAfter ? <TierProgress tier={tierAfter} /> : null}
            </>
          ) : (
            <>
              <Text style={[typography.monoTagLarge, { color: colors.ink }]}>
                {inCheckin && closesMs !== null ? minutesLeft(closesMs - now) : formatRemaining(deadline - now)}
              </Text>
              <Text style={[typography.caption, { color: colors.muted }]}>
                {inCheckin && closesMs !== null
                  ? `Check-in ditutup ${formatWibTime(closesMs)} WIB. Serah terima harus selesai sebelum ${formatDeadline(deadline)}.`
                  : agreed
                  ? `Serah terima harus selesai sebelum ${formatDeadline(deadline)}.`
                  : deciding
                    ? `Waktu serah terima harus disepakati sebelum ${formatDeadline(deadline)}.`
                    : seller
                      ? `Usulkan jadwal sebelum ${formatDeadline(deadline)}.`
                      : `Penjual mengusulkan jadwal sebelum ${formatDeadline(deadline)}.`}
              </Text>
            </>
          )}
        </View>
        <Perforation />
        <View style={styles.segment}>
          {/* Kehadiran dan permintaan yang menunggu jawaban paling atas: itulah yang sedang diputuskan. */}
          {/* Kehadiran baru berarti sejak check-in dibuka; sehari sebelumnya "belum tiba" hanya derau. */}
          {schedule.status === 'accepted' && !final && stage !== 'checkin-early' ? (
            <View style={styles.presence}>
              <PresenceLine label="Kamu" present={mePresent} />
              <PresenceLine label={other} present={otherPresent} />
            </View>
          ) : null}
          {scheduleNote ? (
            <View style={[styles.wash, { backgroundColor: colors.limeSoft, borderColor: colors.limeLine }]}>
              {requestedMs !== null ? (
                <>
                  <Text style={[typography.navTitle, { color: colors.ink }]}>{requestLabel}</Text>
                  <Text style={[typography.monoPrice, styles.requested, { color: colors.ink }]}>
                    {formatWibDay(wibDayStart(requestedMs), now)}, {formatWindowTime(requestedMs)} WIB
                  </Text>
                </>
              ) : null}
              <Text style={[typography.caption, { color: colors.ink }]}>{scheduleNote}</Text>
            </View>
          ) : null}
          <View style={styles.line}>
            <Icon name="pin" color={colors.muted} size={20} />
            <Text style={[typography.body, styles.flex, { color: schedule.pointName ? colors.ink : colors.muted }]}>
              {schedule.pointName ?? 'Titik serah terima belum diatur'}
            </Text>
            {point ? <OpenInMapsLink {...point} /> : null}
          </View>
          <View style={styles.line}>
            <Icon name="clock" color={colors.muted} size={20} />
            {agreed && schedule.startAtMs ? (
              <Text style={[typography.monoPrice, styles.flex, { fontSize: 15, color: colors.ink }]}>
                {formatWindow(schedule.startAtMs)}
              </Text>
            ) : deciding && offered.length > 0 && !final ? (
              <Text style={[typography.body, styles.flex, { color: colors.ink }]}>
                {choosing ? 'Pilih salah satu waktu' : `${offered.length} pilihan waktu`}
              </Text>
            ) : (
              <Text style={[typography.body, styles.flex, { color: colors.muted }]}>Waktu belum diatur</Text>
            )}
          </View>
          {deciding && offered.length > 0 && !final ? (
            <View accessibilityRole={choosing ? 'radiogroup' : undefined} style={styles.windows}>
              {offered.map((w) => (
                <WindowStub
                  key={w}
                  startMs={w}
                  nowMs={now}
                  past={w <= now}
                  selected={choice === w}
                  // Saat ada permintaan waktu lain, usulan semula diredupkan (tetap berlaku kalau ditolak).
                  dimmed={schedule.status === 'adjustment_requested'}
                  onPress={choosing && w > now ? () => setPickedWindow(w) : undefined}
                />
              ))}
            </View>
          ) : null}
          {/* Titik yang diusulkan atau disepakati, supaya keduanya tahu letaknya sebelum berangkat. */}
          {point ? <MeetingPointMap {...point} /> : null}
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
                {closedCopy(seller, other, mePresent, otherPresent, formatDeadline(deadline))}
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
        {stepsFor(stage, schedule.status, t.buyerPresent && t.sellerPresent, t.buyerConfirmed, ended).map((step) => (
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

/** Jendela lewat sebelum keduanya hadir: siapa yang hadir menentukan langkahnya. Jadwal tidak bisa diulang. */
function closedCopy(seller: boolean, other: string, mePresent: boolean, otherPresent: boolean, deadline: string): string {
  if (mePresent && !otherPresent) {
    return `${other} tidak tercatat di titik. Laporkan ${other} tidak datang supaya pesanan berakhir dan uang kembali penuh ke pembeli (simulasi).`;
  }
  if (otherPresent && !mePresent) {
    return `Kamu tidak tercatat di titik saat ${other} sudah di sana. ${other} bisa melaporkan kamu tidak datang.`;
  }
  return `Waktu check-in habis sebelum kalian berdua tercatat di titik. Jadwal tidak bisa diusulkan ulang. Pesanan bisa diakhiri tanpa strike setelah ${deadline}, atau dibatalkan sekarang dengan 1 strike.`;
}

function moneyLine(stage: HandoverStage): string {
  if (stage === 'completed') return 'Uang sudah diteruskan ke penjual (simulasi).';
  if (stage === 'refunded' || stage === 'ended') return 'Uang sudah dikembalikan ke pembeli (simulasi).';
  return 'Uang ditahan Jualokal sampai serah terima (simulasi).';
}

type Step = { label: string; state: 'done' | 'current' | 'future' };

function stepsFor(
  stage: HandoverStage,
  scheduleStatus: string,
  bothPresent: boolean,
  buyerConfirmed: boolean,
  ended: EndKind | null,
): Step[] {
  if (ended) {
    return [
      { label: 'Dibayar, uang ditahan (simulasi)', state: 'done' },
      { label: endTitle(ended), state: 'done' },
      { label: 'Uang dikembalikan ke pembeli (simulasi)', state: 'done' },
    ];
  }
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

/** Sisa waktu check-in dibulatkan ke atas: menit terakhir tetap "1 menit", bukan "0 menit". */
function minutesLeft(ms: number): string {
  return `${Math.max(1, Math.ceil(ms / 60_000))} menit`;
}

/**
 * Satu pilihan waktu sebagai sobekan tiket: hari di kiri, perforasi tegak, jam di kanan.
 * Dipilih = terisi forest (pilihan aktif), dengan centang supaya tidak hanya bergantung warna.
 */
function WindowStub({
  startMs,
  nowMs,
  past,
  selected,
  dimmed,
  onPress,
}: {
  startMs: number;
  nowMs: number;
  past: boolean;
  selected: boolean;
  dimmed: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const ink = selected ? colors.onSelected : past || dimmed ? colors.muted : colors.ink;
  const day = formatWibDay(wibDayStart(startMs), nowMs);
  const time = formatWindowTime(startMs);
  const body = (
    <>
      <View style={styles.stubDay}>
        {selected ? <Icon name="check" color={colors.onSelected} size={16} /> : null}
        <Text style={[typography.caption, styles.stubDayText, { color: ink }]}>{day}</Text>
      </View>
      <View style={styles.stubCut}>
        <View style={[styles.stubNotch, styles.stubNotchTop, { backgroundColor: colors.surface, borderColor: colors.line }]} />
        <View style={[styles.stubDash, { borderColor: selected ? colors.onSelected : colors.lineStrong }]} />
        <View
          style={[styles.stubNotch, styles.stubNotchBottom, { backgroundColor: colors.surface, borderColor: colors.line }]}
        />
      </View>
      <Text style={[typography.monoPrice, styles.stubTime, { color: ink }, past && styles.struck]}>
        {time}
        <Text style={[typography.micro, { color: ink }]}> WIB</Text>
      </Text>
    </>
  );
  // Sobekan yang hanya dibaca (bukan pilihanmu) tanpa isian dan bergaris putus, supaya tidak tampak bisa diketuk.
  const frame = [
    styles.stub,
    onPress
      ? {
          backgroundColor: selected ? colors.selected : colors.canvas,
          borderColor: selected ? colors.selectedLine : colors.line,
        }
      : { backgroundColor: 'transparent', borderColor: colors.lineStrong, borderStyle: 'dashed' as const },
  ];
  return onPress ? (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${day}, ${time} WIB`}
      onPress={onPress}
      style={({ pressed }) => [...frame, pressed && { transform: [{ scale: 0.99 }] }]}
    >
      {body}
    </Pressable>
  ) : (
    <View
      accessible
      accessibilityLabel={`${day}, ${time} WIB${past ? ', sudah lewat' : ''}`}
      style={[...frame, styles.stubStatic]}
    >
      {body}
    </View>
  );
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
  windows: { gap: spacing.tight, marginTop: spacing.hair },
  stub: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: spacing.snug,
    borderWidth: 1,
    borderRadius: radius.cell,
    overflow: 'hidden',
  },
  stubStatic: { minHeight: 46 },
  stubDay: { width: '32%', flexDirection: 'row', alignItems: 'center', gap: 4 },
  stubDayText: { flexShrink: 1, fontWeight: '600' },
  // Perforasi tegak dengan takik di atas dan bawah, sama dengan perforasi tiket.
  stubCut: { width: 22, alignSelf: 'stretch', alignItems: 'center', marginRight: spacing.snug },
  stubDash: { flex: 1, width: 1, borderWidth: 1, borderRadius: 1, borderStyle: 'dashed', marginVertical: 9 },
  stubNotch: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stubNotchTop: { top: -8 },
  stubNotchBottom: { bottom: -8 },
  stubTime: { flex: 1, fontSize: 17 },
  requested: { fontSize: 17, marginBottom: 2 },
  quietRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.tight,
  },
  struck: { textDecorationLine: 'line-through' },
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
