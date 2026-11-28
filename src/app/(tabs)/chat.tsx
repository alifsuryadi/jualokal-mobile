import { router } from 'expo-router';

import { EmptyState } from '@/components/EmptyState';
import { TabScreen } from '@/components/TabScreen';
import { Button } from '@/components/ui';

/** Chat terikat transaksi (MOBILE_PLAN §7): tanpa pesanan, belum ada obrolan. */
export default function ChatScreen() {
  return (
    <TabScreen title="Chat">
      <EmptyState
        sketch="books-lamp"
        title="Belum ada obrolan"
        body="Chat dengan penjual terbuka setelah kamu membayar, khusus untuk mengatur titik dan waktu serah terima."
        action={<Button label="Cari barang di Beranda" variant="secondary" onPress={() => router.navigate('/')} />}
      />
    </TabScreen>
  );
}
