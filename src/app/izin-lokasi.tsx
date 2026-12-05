import * as Location from 'expo-location';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Screen, ScreenTitle } from '@/components/ui';
import { useSession } from '@/lib/session';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Penjelasan sebelum dialog izin lokasi sistem (MOBILE_PLAN §4.4).
 * Hanya izin saat app dipakai (foreground). Lokasi tidak dibaca atau disimpan di sini;
 * "Nanti saja" tetap masuk ke app.
 */
const points = [
  'Dipakai hanya saat app sedang dibuka, tidak di latar belakang.',
  'Untuk menghitung rentang jarak ke lapak sekitar (misalnya 1–3 km).',
  'Tidak disimpan sebagai riwayat dan tidak ditunjukkan ke anggota lain.',
];

export default function IzinLokasi() {
  const { markLocationAsked } = useSession();
  const { colors, scheme } = useTheme();
  const [busy, setBusy] = useState(false);

  async function allow() {
    setBusy(true);
    try {
      await Location.requestForegroundPermissionsAsync();
    } finally {
      // Ditolak pun tetap lanjut; app akan meminta lagi saat peta dibuka.
      await markLocationAsked();
    }
  }

  const bullet = scheme === 'dark' ? colors.lime : colors.shell;

  return (
    <Screen
      actions={
        <>
          <Button label="Izinkan lokasi" onPress={allow} loading={busy} />
          <Button variant="text" label="Nanti saja" onPress={markLocationAsked} disabled={busy} />
        </>
      }
    >
      <ScreenTitle>Lihat lapak di sekitarmu</ScreenTitle>
      <Body muted>Jualokal butuh lokasimu untuk menampilkan lapak dalam radius 10 km.</Body>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        {points.map((point) => (
          <View key={point} style={styles.row}>
            <View style={[styles.bullet, { backgroundColor: bullet }]} />
            <Text style={[typography.body, styles.text, { color: colors.ink }]}>{point}</Text>
          </View>
        ))}
      </View>

      <Body muted>Kamu bisa mengubah izin ini kapan saja di pengaturan HP.</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, padding: spacing.gutter, gap: spacing.snug },
  row: { flexDirection: 'row', gap: spacing.snug, alignItems: 'flex-start' },
  bullet: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  text: { flex: 1 },
});
