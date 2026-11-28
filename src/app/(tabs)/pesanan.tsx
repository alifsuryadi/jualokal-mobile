import { router } from 'expo-router';

import { EmptyState } from '@/components/EmptyState';
import { TabScreen } from '@/components/TabScreen';
import { Button } from '@/components/ui';

/** Pesanan: belum ada checkout (fase 7), jadi yang tampil keadaan kosong yang mengarahkan. */
export default function PesananScreen() {
  return (
    <TabScreen title="Pesanan">
      <EmptyState
        sketch="handbag"
        title="Belum ada pesanan"
        body="Barang yang kamu beli dan pesanan dari pembeli lapakmu muncul di sini, lengkap dengan jadwal serah terima."
        action={<Button label="Cari barang di Beranda" onPress={() => router.navigate('/')} />}
      />
    </TabScreen>
  );
}
