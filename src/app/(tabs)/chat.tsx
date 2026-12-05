import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { TabScreen } from '@/components/TabScreen';
import { Button, Notice } from '@/components/ui';
import { sellerInitials } from '@/domain/discovery';
import { formatWibTime } from '@/domain/handover';
import { formatWibDay, wibDayStart } from '@/domain/schedule';
import { fetchMyOrders, type Order } from '@/lib/checkout';
import { fetchLastMessage } from '@/lib/transaction';
import { spacing, typography, useTheme } from '@/theme';

/**
 * Chat: satu obrolan per transaksi (bukan DM bebas). Daftarnya dari pesanan yang sudah
 * dimuat, dengan pratinjau pesan terakhir; tanpa badge belum dibaca dan tanpa notifikasi push.
 */

type LastMessage = { mine: boolean; text: string; createdAtMs: number };
type Thread = { order: Order; last: LastMessage | null };
type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; threads: Thread[]; loadedAt: number };

/** "11.30" untuk hari ini, selain itu "Jum, 4 Des" (WIB). */
function messageTime(ms: number, now: number): string {
  const day = formatWibDay(wibDayStart(ms), now);
  return day === 'Hari ini' ? formatWibTime(ms) : day;
}

export default function ChatScreen() {
  const { colors } = useTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { purchases, sales } = await fetchMyOrders();
      const orders = [...purchases, ...sales];
      // Satu obrolan gagal dimuat tidak menggagalkan daftar: barisnya tampil tanpa pratinjau.
      const lasts = await Promise.allSettled(orders.map((order) => fetchLastMessage(order.id)));
      const threads = orders.map((order, i) => {
        const result = lasts[i];
        return { order, last: result.status === 'fulfilled' ? result.value : null };
      });
      // Obrolan yang terakhir aktif di atas: pesan terbaru, atau waktu bayar kalau belum ada pesan.
      const activeAt = (t: Thread) => Math.max(t.last?.createdAtMs ?? 0, t.order.paidAtMs);
      setState({ kind: 'ready', threads: threads.sort((a, b) => activeAt(b) - activeAt(a)), loadedAt: Date.now() });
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

  return (
    <TabScreen
      title="Chat"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
    >
      {state.kind === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat obrolan" />
        </View>
      ) : null}
      {state.kind === 'failed' ? (
        <View style={styles.block}>
          <Notice>Obrolan belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
          <Button label="Coba lagi" variant="secondary" onPress={load} />
        </View>
      ) : null}
      {state.kind === 'ready' && state.threads.length === 0 ? (
        <EmptyState
          sketch="books-lamp"
          title="Belum ada obrolan"
          body="Chat dengan penjual atau pembeli terbuka setelah pembayaran, khusus untuk mengatur titik dan waktu serah terima."
          action={<Button label="Cari barang di Beranda" variant="secondary" onPress={() => router.navigate('/')} />}
        />
      ) : null}
      {state.kind === 'ready'
        ? state.threads.map(({ order, last }, index) => {
            const other = order.role === 'buyer' ? order.sellerPublicName : order.buyerPublicName;
            const about = `${order.role === 'buyer' ? 'Kamu membeli' : 'Membeli darimu'}: ${order.title}`;
            const preview = last ? `${last.mine ? 'Kamu: ' : ''}${last.text}` : null;
            const time = last && last.createdAtMs > 0 ? messageTime(last.createdAtMs, state.loadedAt) : null;
            return (
              <Pressable
                key={order.id}
                accessibilityRole="button"
                accessibilityLabel={`Obrolan dengan ${other} tentang ${order.title}${
                  preview ? `. Pesan terakhir${time ? ` ${time}` : ''}: ${preview}` : '. Belum ada pesan'
                }`}
                onPress={() => router.push({ pathname: '/obrolan/[id]', params: { id: order.id } })}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: colors.bed, borderColor: colors.line }]}>
                  <Text style={[styles.initials, { color: colors.ink }]}>{sellerInitials(other)}</Text>
                </View>
                <View style={styles.text}>
                  <View style={styles.head}>
                    <Text style={[typography.navTitle, styles.name, { color: colors.ink }]} numberOfLines={1}>
                      {other}
                    </Text>
                    {time ? <Text style={[typography.micro, { color: colors.muted }]}>{time}</Text> : null}
                  </View>
                  <Text style={[typography.body, { color: preview ? colors.ink : colors.muted }]} numberOfLines={1}>
                    {preview ?? 'Belum ada pesan'}
                  </Text>
                  <Text style={[typography.caption, { color: colors.muted }]} numberOfLines={1}>
                    {about}
                  </Text>
                </View>
              </Pressable>
            );
          })
        : null}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing.section * 2, alignItems: 'center' },
  block: { paddingHorizontal: spacing.gutter, paddingTop: spacing.section, gap: spacing.snug },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.snug,
    marginHorizontal: spacing.gutter,
    paddingVertical: spacing.snug,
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
  text: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.tight },
  name: { flex: 1 },
});
