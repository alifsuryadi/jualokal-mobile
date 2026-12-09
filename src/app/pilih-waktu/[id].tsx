import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';

import { SlotPicker } from '@/components/SlotPicker';
import { Button, Helper, Notice, Screen, ScreenTitle } from '@/components/ui';
import { formatDeadline } from '@/domain/checkout';
import {
  agreementDeadlineMs,
  canRequestReschedule,
  formatWindow,
  needsWellLitPoint,
  slotOptions,
  type DayOption,
} from '@/domain/schedule';
import { requestAdjustment, requestReschedule, watchTransaction, type Transaction } from '@/lib/transaction';
import { useTheme } from '@/theme';

/**
 * Pembeli meminta satu waktu di luar usulan penjual (`mode=adjust`, sebelum sepakat) atau
 * jadwal ulang (`mode=reschedule`, setelah sepakat, > 12 jam sebelum jendela). Keduanya hanya
 * sekali per pesanan, di titik yang sama, dan menunggu persetujuan penjual. Waktu mulai 18.00
 * ke atas hanya bila penjual mengonfirmasi titiknya terang.
 */
export default function PilihWaktu() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const orderId = String(id);
  const reschedule = mode === 'reschedule';
  const { colors } = useTheme();
  const [tx, setTx] = useState<Transaction | null | 'loading' | 'failed'>('loading');
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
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
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [orderId]);

  const loaded = tx !== 'loading' && tx !== 'failed' && tx !== null ? tx : null;
  const days = useMemo<DayOption[]>(() => {
    if (!loaded) return [];
    const { schedule } = loaded;
    const excluded = reschedule ? [schedule.startAtMs] : schedule.windowsMs;
    return slotOptions(now, loaded.paidAtMs)
      .map((d) => ({
        ...d,
        minutes: d.minutes.filter((m) => {
          const start = d.dayStartMs + m * 60_000;
          return !excluded.includes(start) && (schedule.wellLit || !needsWellLitPoint(start));
        }),
      }))
      .filter((d) => d.minutes.length > 0);
  }, [loaded, now, reschedule]);

  if (!loaded) {
    return (
      <Screen onBack={() => router.back()}>
        <ScreenTitle>{reschedule ? 'Minta jadwal ulang' : 'Minta waktu lain'}</ScreenTitle>
        {tx === 'loading' ? (
          <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat transaksi" />
        ) : (
          <Notice>Transaksi belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
        )}
      </Screen>
    );
  }

  const t = loaded;
  const { schedule } = t;
  const seller = t.sellerPublicName;
  const agreementDeadline = agreementDeadlineMs(t.paidAtMs);
  const open =
    t.role === 'buyer' &&
    t.status === 'paid' &&
    (reschedule
      ? canRequestReschedule(
          { scheduleStatus: schedule.status, startAtMs: schedule.startAtMs, rescheduleStatus: t.reschedule?.status ?? null },
          now,
        ) && !t.buyerPresent && !t.sellerPresent
      : schedule.status === 'proposed' && schedule.windowsMs.length > 0 && now <= agreementDeadline);
  const choice = picked !== null && picked > now ? picked : null;

  function submit() {
    if (choice === null || busy) return;
    Alert.alert(
      reschedule ? 'Kirim permintaan jadwal ulang?' : 'Kirim permintaan waktu lain?',
      reschedule
        ? `${formatWindow(choice)} di ${schedule.pointName ?? 'titik yang sama'}. Jadwal ulang hanya bisa diminta sekali. Kalau ${seller} menolak atau tidak menjawab sebelum jadwal sekarang mulai, jadwal tetap.`
        : `${formatWindow(choice)} di ${schedule.pointName ?? 'titik yang sama'}. Permintaan ini hanya sekali. Kalau ${seller} menolak, kamu tetap bisa memilih salah satu waktu usulannya.`,
      [
        { text: 'Periksa lagi', style: 'cancel' },
        {
          text: 'Kirim',
          onPress: async () => {
            setBusy(true);
            setError(null);
            try {
              await (reschedule ? requestReschedule(orderId, choice) : requestAdjustment(orderId, choice));
              router.back();
            } catch {
              setError('Permintaan belum terkirim. Pastikan HP terhubung ke server dan waktunya masih berlaku.');
              setBusy(false);
            }
          },
        },
      ],
    );
  }

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        <>
          <Button label="Kirim permintaan" onPress={submit} disabled={!open || choice === null} loading={busy} />
          <Helper center>{choice !== null ? formatWindow(choice) : 'Pilih hari dan jam mulai.'}</Helper>
        </>
      }
    >
      <ScreenTitle>{reschedule ? 'Minta jadwal ulang' : 'Minta waktu lain'}</ScreenTitle>
      <Helper>
        {reschedule
          ? `Pilih waktu baru di ${schedule.pointName ?? 'titik yang sama'}. ${seller} perlu menyetujuinya sebelum jadwal sekarang (${
              schedule.startAtMs ? formatWindow(schedule.startAtMs) : '-'
            }) mulai. Hanya bisa sekali.`
          : `Pilih satu waktu di luar usulan ${seller}, di ${schedule.pointName ?? 'titik yang sama'}. ${seller} menyetujui atau menolak sebelum ${formatDeadline(agreementDeadline)}. Hanya bisa sekali.`}
      </Helper>
      {!schedule.wellLit ? (
        <Helper>Waktu mulai 18.00 ke atas tidak tersedia karena titik ini belum dikonfirmasi terang oleh penjual.</Helper>
      ) : null}
      {open ? (
        <SlotPicker days={days} selected={choice !== null ? [choice] : []} onToggle={setPicked} />
      ) : (
        <Notice>
          {reschedule
            ? 'Jadwal ulang sudah tidak bisa diminta: sudah pernah diminta, atau jadwal mulai 12 jam lagi atau kurang.'
            : 'Waktu lain sudah tidak bisa diminta: sudah pernah diminta, atau batas kesepakatan sudah lewat.'}
        </Notice>
      )}
      {error ? <Notice>{error}</Notice> : null}
    </Screen>
  );
}
