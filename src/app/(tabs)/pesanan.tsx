import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { EmptyState } from '@/components/EmptyState';
import { ListingImage } from '@/components/ListingImage';
import { TabScreen } from '@/components/TabScreen';
import { Button, Notice } from '@/components/ui';
import { formatDeadline, formatRemaining } from '@/domain/checkout';
import { stageDeadlineMs } from '@/domain/ending';
import { finalStatusLabel, handoverStage, isMyTurn, stageTitle } from '@/domain/handover';
import { formatWindow } from '@/domain/schedule';
import { settleMyOrders } from '@/lib/tier';
import { fetchMyOrders, type Order } from '@/lib/checkout';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Pesanan: pembelian dan penjualan yang sudah dibayar (simulasi), masing-masing dengan batas
 * serah terima 3 hari sejak pembayaran. Jadwal, chat, dan konfirmasi serah terima di fase 8.
 */

type State =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; purchases: Order[]; sales: Order[]; loadedAt: number };

export default function PesananScreen() {
  const { colors } = useTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      // Pesanan yang sudah berakhir dihitung ke tier dan batas pembelian (settle profil sendiri).
      await settleMyOrders().catch(() => 0);
      const { purchases, sales } = await fetchMyOrders();
      setState({ kind: 'ready', purchases, sales, loadedAt: Date.now() });
    } catch {
      setState({ kind: 'failed' });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const empty = state.kind === 'ready' && state.purchases.length === 0 && state.sales.length === 0;

  return (
    <TabScreen
      title="Pesanan"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
    >
      {state.kind === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat pesanan" />
        </View>
      ) : null}

      {state.kind === 'failed' ? (
        <View style={styles.block}>
          <Notice>Pesanan belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
          <Button label="Coba lagi" variant="secondary" onPress={load} />
        </View>
      ) : null}

      {empty ? (
        <EmptyState
          sketch="handbag"
          title="Belum ada pesanan"
          body="Barang yang kamu beli dan pesanan dari pembeli lapakmu muncul di sini, lengkap dengan batas serah terima."
          action={<Button label="Cari barang di Beranda" onPress={() => router.navigate('/')} />}
        />
      ) : null}

      {state.kind === 'ready' && !empty ? (
        <>
          <Section
            title="Pembelian"
            orders={state.purchases}
            now={state.loadedAt}
            empty="Belum ada barang yang kamu beli."
          />
          <Section title="Penjualan" orders={state.sales} now={state.loadedAt} empty="Belum ada pembeli di lapakmu." />
        </>
      ) : null}
    </TabScreen>
  );
}

function Section({ title, orders, now, empty }: { title: string; orders: Order[]; now: number; empty: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[typography.titleSection, styles.gutter, { color: colors.ink }]}>{title}</Text>
      {orders.length === 0 ? (
        <Text style={[typography.body, styles.gutter, { color: colors.muted }]}>{empty}</Text>
      ) : (
        orders.map((order, index) => (
          <OrderRow key={order.id} order={order} now={now} last={index === orders.length - 1} />
        ))
      )}
    </View>
  );
}

function OrderRow({ order, now, last }: { order: Order; now: number; last: boolean }) {
  const { colors } = useTheme();
  // Batas tahap berjalan: usulan 4 jam, sepakat 24 jam, serah terima 7 hari setelah bayar.
  const deadline = stageDeadlineMs({ paidAtMs: order.paidAtMs, scheduleStatus: order.schedule.status });
  const deadlineLabel =
    order.schedule.status === 'accepted'
      ? 'Serah terima sebelum'
      : order.schedule.status === 'none' || order.schedule.status === 'change_requested'
        ? 'Usulan jadwal sebelum'
        : 'Sepakati waktu sebelum';
  const remaining = deadline - now;
  const late = remaining <= 0;
  const buyer = order.role === 'buyer';
  const finalLabel = finalStatusLabel(order.status);
  // Klaim yang menunggu jawaban atau peninjauan = amber (masalah); selesai/refund = netral.
  const problem = order.status === 'mismatch_claimed' || order.status === 'disputed';
  const other = buyer ? order.sellerPublicName : order.buyerPublicName;
  const { schedule } = order;
  const stage = handoverStage(
    {
      role: order.role,
      status: order.status,
      scheduleStatus: schedule.status,
      startAtMs: schedule.startAtMs,
      buyerPresent: order.buyerPresent,
      sellerPresent: order.sellerPresent,
      buyerConfirmed: order.buyerConfirmed,
    },
    now,
  );
  // Tahap hanya untuk pesanan berjalan; yang sudah berakhir cukup label akhirnya.
  const stageLine = finalLabel ? null : stageTitle(stage, order.role, other, schedule.status);
  const myTurn =
    !finalLabel &&
    !late &&
    isMyTurn(stage, order.role, schedule.status, {
      buyerPresent: order.buyerPresent,
      sellerPresent: order.sellerPresent,
      reschedulePending: order.reschedule?.status === 'pending',
    });
  const meeting =
    !finalLabel && schedule.status === 'accepted' && schedule.startAtMs !== null
      ? `${formatWindow(schedule.startAtMs)}${schedule.pointName ? ` di ${schedule.pointName}` : ''}`
      : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Buka detail transaksi"
      onPress={() => router.push({ pathname: '/transaksi/[id]', params: { id: order.id } })}
      accessibilityLabel={`${order.title}, ${formatPriceFull(buyer ? order.totalIdr : order.priceIdr)}, ${
        buyer ? `dari ${order.sellerPublicName}` : `untuk ${order.buyerPublicName}`
      }, ${stageLine ? `${stageLine}${myTurn ? ', giliranmu' : ''}, ` : ''}${meeting ? `${meeting}, ` : ''}${
        finalLabel ?? `${deadlineLabel.toLowerCase()} ${formatDeadline(deadline)}`
      }`}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.thumb, { backgroundColor: colors.photo }]}>
        <ListingImage thumb={order.thumb} photoKeys={order.photoKeys} />
      </View>
      <View style={styles.rowText}>
        <Text style={[typography.body, { color: colors.ink }]} numberOfLines={2}>
          {order.title}
        </Text>
        <Text style={[typography.caption, { color: colors.muted }]}>
          {buyer ? `dari ${order.sellerPublicName}` : `untuk ${order.buyerPublicName}`}
        </Text>
        <Text style={[typography.monoPrice, { fontSize: 15, color: colors.ink }]}>
          {formatPriceFull(buyer ? order.totalIdr : order.priceIdr)}
        </Text>
        {stageLine ? (
          <View style={styles.stage}>
            <Text style={[typography.labelChip, styles.stageText, { color: colors.ink }]}>{stageLine}</Text>
            {myTurn ? <TurnPill /> : null}
          </View>
        ) : null}
        {meeting ? <Text style={[typography.caption, { color: colors.muted }]}>{meeting}</Text> : null}
        {finalLabel ? (
          <View
            style={[
              styles.deadline,
              problem ? { backgroundColor: colors.warnBg } : { borderWidth: 1, borderColor: colors.lineStrong },
            ]}
          >
            <Text style={[typography.micro, { color: problem ? colors.warnInk : colors.ink }]}>{finalLabel}</Text>
          </View>
        ) : (
          // Batas waktu = forest (uang dan waktu); lewat batas = amber.
          <View style={[styles.deadline, { backgroundColor: late ? colors.warnBg : colors.shell }]}>
            <Text style={[typography.micro, { color: late ? colors.warnInk : colors.onShell }]}>
              {deadlineLabel} {formatDeadline(deadline)}
            </Text>
            <Text style={[typography.monoTag, { color: late ? colors.warnInk : colors.lime }]}>
              {formatRemaining(remaining)}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

/**
 * Penanda "Giliranmu": langkah berikutnya ada di tanganmu. Lime karena ini hal yang hidup;
 * di terang isian lime kecil bertinta on-lime, di gelap tinta lime di atas Moss Wash.
 */
function TurnPill() {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  return (
    <View
      style={[
        styles.turn,
        dark
          ? { backgroundColor: colors.selected, borderWidth: 1, borderColor: colors.selectedLine }
          : { backgroundColor: colors.lime },
      ]}
    >
      <Text style={[typography.micro, { color: dark ? colors.lime : colors.onLime }]}>Giliranmu</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing.section * 2, alignItems: 'center' },
  block: { paddingHorizontal: spacing.gutter, paddingTop: spacing.section, gap: spacing.snug },
  gutter: { paddingHorizontal: spacing.gutter },
  section: { marginTop: spacing.section, gap: spacing.tight },
  row: { flexDirection: 'row', gap: spacing.snug, paddingVertical: spacing.snug, marginHorizontal: spacing.gutter },
  thumb: { width: 72, height: 72, borderRadius: radius.thumb, overflow: 'hidden' },
  rowText: { flex: 1, gap: 2 },
  stage: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.tight, marginTop: spacing.hair },
  stageText: { flexShrink: 1 },
  turn: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  deadline: {
    marginTop: spacing.hair,
    alignSelf: 'flex-start',
    borderRadius: radius.cell,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 2,
  },
});
