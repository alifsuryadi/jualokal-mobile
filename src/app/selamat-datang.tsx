import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Screen, ScreenTitle } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useSession } from '@/lib/session';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Onboarding 3 langkah (MOBILE_PLAN §4.1): apa Jualokal, privasi lokasi, cara serah terima.
 * Layar ini belum ada di prototipe; dibangun dari token dan aturan DESIGN.md.
 */

type Step = { title: string; body: string; art: () => React.ReactNode };

const steps: Step[] = [
  {
    title: 'Barang bekas dari tetangga',
    body: 'Jualokal mempertemukanmu dengan warga sekitar yang ingin melepas barang pribadi yang masih layak pakai. Semua anggota sudah terverifikasi.',
    art: () => <ItemArt />,
  },
  {
    title: 'Rumahmu tetap rahasia',
    body: 'Penjual tampil sebagai area kira-kira, bukan titik rumah. Pembeli hanya melihat jarak berupa rentang, misalnya 1–3 km.',
    art: () => <AreaArt />,
  },
  {
    title: 'Bayar di app, ketemu di titik umum',
    body: 'Uang ditahan mitra pembayaran sampai kalian berdua mengonfirmasi serah terima di titik yang disepakati. Tidak perlu tukar nomor HP.',
    art: () => <StepsArt />,
  },
];

export default function SelamatDatang() {
  const { finishOnboarding } = useSession();
  const { colors } = useTheme();
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;

  return (
    <Screen
      actions={
        <>
          <Button label={last ? 'Mulai' : 'Lanjut'} onPress={() => (last ? finishOnboarding() : setIndex(index + 1))} />
          <View style={styles.row}>
            {index > 0 ? <Button variant="text" label="Kembali" onPress={() => setIndex(index - 1)} /> : <View />}
            {!last ? <Button variant="text" label="Lewati" onPress={finishOnboarding} /> : null}
          </View>
        </>
      }
    >
      <View style={styles.brand}>
        <Logo size={44} />
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={`Langkah ${index + 1} dari ${steps.length}`}
          style={styles.dots}
        >
          {steps.map((s, i) => (
            <View
              key={s.title}
              style={[
                styles.dot,
                { backgroundColor: i === index ? colors.focus : colors.lineStrong },
                i === index && styles.dotOn,
              ]}
            />
          ))}
        </View>
      </View>

      <View style={styles.art}>{step.art()}</View>

      <ScreenTitle>{step.title}</ScreenTitle>
      <Body muted>{step.body}</Body>
    </Screen>
  );
}

function ItemArt() {
  const { colors } = useTheme();
  return (
    <View style={styles.rail}>
      <View style={[styles.bed, { backgroundColor: colors.photo }]}>
        <Image source={require('../../assets/sketches/sketch-handbag.webp')} style={styles.sketch} />
      </View>
      <View style={[styles.bed, { backgroundColor: colors.photoAlt }]}>
        <Image source={require('../../assets/sketches/sketch-books-lamp.webp')} style={styles.sketch} />
      </View>
    </View>
  );
}

/** Area kasar dengan penanda inisial (ADR 0019), bukan titik rumah. */
function AreaArt() {
  const { colors } = useTheme();
  return (
    <View style={[styles.map, { backgroundColor: colors.mapLand }]}>
      <View style={[styles.road, { backgroundColor: colors.mapRoad }]} />
      <View style={[styles.area, { backgroundColor: colors.mapArea, borderColor: colors.lineStrong }]}>
        <View style={[styles.marker, { backgroundColor: colors.shell, borderColor: colors.surface }]}>
          <Text style={[typography.labelChip, { color: colors.lime, fontWeight: '600' }]}>RW</Text>
          <View style={[styles.count, { backgroundColor: colors.lime }]}>
            <Text style={[typography.monoTag, { color: colors.onLime }]}>4</Text>
          </View>
        </View>
      </View>
      <View style={[styles.legend, { backgroundColor: colors.surface }]}>
        <Text style={[typography.micro, { color: colors.ink }]}>Penanda = area lapak, bukan rumah</Text>
      </View>
    </View>
  );
}

function StepsArt() {
  const { colors } = useTheme();
  const rows = [
    { label: 'Bayar di app', state: 'done' },
    { label: 'Sepakati titik dan waktu', state: 'current' },
    { label: 'Serah terima, lalu konfirmasi berdua', state: 'future' },
  ] as const;
  return (
    <View style={[styles.ticket, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      {rows.map((row) => (
        <View key={row.label} style={styles.stepRow}>
          <View
            style={[
              styles.stepDot,
              row.state === 'done' && { backgroundColor: colors.shell },
              row.state === 'current' && { borderWidth: 7, borderColor: colors.focus },
              row.state === 'future' && { borderWidth: 1.5, borderColor: colors.lineStrong },
            ]}
          >
            {row.state === 'done' ? <Text style={{ color: colors.lime, fontWeight: '700' }}>✓</Text> : null}
          </View>
          <Text style={[typography.body, { color: row.state === 'future' ? colors.muted : colors.ink, flex: 1 }]}>
            {row.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { width: 24 },
  art: { minHeight: 236, justifyContent: 'center' },
  rail: { flexDirection: 'row', gap: spacing.snug },
  bed: { flex: 1, aspectRatio: 1, borderRadius: radius.bed, padding: '7%' },
  sketch: { width: '100%', height: '100%', resizeMode: 'contain' },
  map: { height: 236, borderRadius: radius.panel, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  road: { position: 'absolute', left: -20, right: -20, top: 140, height: 14, transform: [{ rotate: '-8deg' }] },
  area: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  marker: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#173c2b',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  count: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legend: {
    position: 'absolute',
    left: spacing.snug,
    bottom: spacing.snug,
    height: 32,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  ticket: { borderWidth: 1, borderRadius: radius.panel, padding: spacing.gutter, gap: spacing.gutter },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.snug },
  stepDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
