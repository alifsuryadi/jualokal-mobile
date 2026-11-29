import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { TabScreen } from '@/components/TabScreen';
import { Button, Notice } from '@/components/ui';
import { sellerInitials } from '@/domain/discovery';
import { fetchMyOrders, type Order } from '@/lib/checkout';
import { spacing, typography, useTheme } from '@/theme';

/**
 * Chat: satu obrolan per transaksi (bukan DM bebas). Daftarnya dari pesanan yang sudah
 * dimuat; tanpa badge belum dibaca dan tanpa notifikasi push di versi ini.
 */

type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; orders: Order[] };

export default function ChatScreen() {
  const { colors } = useTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { purchases, sales } = await fetchMyOrders();
      setState({ kind: 'ready', orders: [...purchases, ...sales].sort((a, b) => b.paidAtMs - a.paidAtMs) });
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
      {state.kind === 'ready' && state.orders.length === 0 ? (
        <EmptyState
          sketch="books-lamp"
          title="Belum ada obrolan"
          body="Chat dengan penjual atau pembeli terbuka setelah pembayaran, khusus untuk mengatur titik dan waktu serah terima."
          action={<Button label="Cari barang di Beranda" variant="secondary" onPress={() => router.navigate('/')} />}
        />
      ) : null}
      {state.kind === 'ready'
        ? state.orders.map((order, index) => {
            const other = order.role === 'buyer' ? order.sellerPublicName : order.buyerPublicName;
            return (
              <Pressable
                key={order.id}
                accessibilityRole="button"
                accessibilityLabel={`Obrolan dengan ${other} tentang ${order.title}`}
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
                  <Text style={[typography.navTitle, { color: colors.ink }]} numberOfLines={1}>
                    {other}
                  </Text>
                  <Text style={[typography.caption, { color: colors.muted }]} numberOfLines={1}>
                    {order.role === 'buyer' ? 'Kamu membeli' : 'Membeli darimu'}: {order.title}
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
});
