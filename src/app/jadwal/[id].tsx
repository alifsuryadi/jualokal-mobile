import { Camera, Map as MapLibreMap, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MeetingPin } from '@/components/MeetingPointMap';
import { ActionBar, BackButton, Button, Helper, Notice, TextField } from '@/components/ui';
import { handoverDeadlineMs } from '@/domain/checkout';
import { distanceKm, type LatLng } from '@/domain/discovery';
import { formatHour, formatWindow, slotOptions, slotStart } from '@/domain/schedule';
import { loadBaseStyle, MAP_ATTRIBUTION, themedStyle } from '@/lib/mapStyle';
import { fetchLapakArea, proposeSchedule, watchTransaction, type Transaction } from '@/lib/transaction';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Usul jadwal serah terima (penjual): titik umum di peta + nama tempat, lalu hari dan jam
 * (jendela 1 jam, 07.00–22.00 WIB, sebelum batas 3 hari). Peta dibuka di pusat area publik
 * lapak, BUKAN di GPS penjual, supaya rumah penjual tidak terkirim ke pembeli tanpa sengaja.
 * Pusat area itu bukan tempat bertemu, jadi usulan pertama baru bisa dikirim setelah peta digeser.
 */

/** Geseran minimum dari pusat area lapak agar dianggap memilih titik sendiri. */
const MIN_MOVE_KM = 0.03;

export default function AturJadwal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [start, setStart] = useState<LatLng | null>(null);
  // true kalau peta dibuka di pusat area lapak (belum ada titik usulan sebelumnya).
  const [fromArea, setFromArea] = useState(false);
  const [center, setCenter] = useState<LatLng | null>(null);
  const [base, setBase] = useState<StyleSpecification | null>(null);
  const [pointName, setPointName] = useState('');
  const [day, setDay] = useState<number | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stop = watchTransaction(
      orderId,
      (value) => {
        setNow(Date.now());
        setTx(value);
      },
      () => setError('Transaksi belum bisa dimuat.'),
    );
    loadBaseStyle()
      .then(setBase)
      .catch(() => setError('Peta belum bisa dimuat. Cek koneksi internet.'));
    return stop;
  }, [orderId]);

  // Titik awal peta: titik yang sudah diusulkan, atau pusat area publik lapak.
  useEffect(() => {
    if (!tx || start) return;
    let active = true;
    const existing =
      tx.schedule.lat !== null && tx.schedule.lng !== null ? { lat: tx.schedule.lat, lng: tx.schedule.lng } : null;
    (existing ? Promise.resolve(existing) : fetchLapakArea(tx.sellerId))
      .then((point) => {
        if (!active || !point) return;
        setStart(point);
        setCenter(point);
        setFromArea(!existing);
        if (tx.schedule.pointName) setPointName(tx.schedule.pointName);
      })
      .catch(() => active && setError('Area lapak belum bisa dimuat.'));
    return () => {
      active = false;
    };
  }, [tx, start]);

  const mapStyle = useMemo(() => (base ? themedStyle(base, colors, scheme === 'dark') : null), [base, colors, scheme]);
  const days = useMemo(() => (tx && now ? slotOptions(now, handoverDeadlineMs(tx.paidAtMs)) : []), [tx, now]);
  const selectedDay = days.find((d) => d.dayStartMs === day) ?? null;
  const startMs = selectedDay && hour !== null ? slotStart(selectedDay.dayStartMs, hour) : null;
  const nameOk = pointName.trim().length >= 3;
  const moved = Boolean(start && center && distanceKm(start, center) >= MIN_MOVE_KM);
  const needsMove = fromArea && !moved;
  const ready = Boolean(center && nameOk && startMs && !needsMove);

  async function submit() {
    if (!center || !startMs || !nameOk || needsMove || busy) return;
    setBusy(true);
    setError(null);
    try {
      await proposeSchedule(orderId, { pointName, lat: center.lat, lng: center.lng, startMs });
      router.back();
    } catch {
      setError('Jadwal belum terkirim. Pastikan titik dekat lapakmu dan waktunya masih berlaku, lalu coba lagi.');
      setBusy(false);
    }
  }

  const selectedBg = colors.selected;
  const selectedText = colors.onSelected;
  const chip = (key: string | number, label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? selectedBg : colors.surface,
          borderColor: selected ? colors.selectedLine : colors.lineStrong,
        },
      ]}
    >
      <Text style={[typography.labelChip, { color: selected ? selectedText : colors.ink }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.tight }]}>
        <BackButton onPress={() => router.back()} />
        <Text accessibilityRole="header" style={[typography.title, { color: colors.ink }]}>
          Usulkan jadwal
        </Text>
        <Helper>
          Geser peta sampai pin berada di tempat umum yang ramai dan terang, misalnya minimarket, stasiun, atau kantor
          pos. Jangan di rumah.
        </Helper>
      </View>

      <View style={[styles.map, { backgroundColor: colors.mapLand, borderColor: colors.line }]}>
        {mapStyle && start ? (
          <MapLibreMap
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            touchRotate={false}
            touchPitch={false}
            logo={false}
            attribution={false}
            compass={false}
            onRegionDidChange={(event) => {
              const [lng, lat] = event.nativeEvent.center;
              setCenter({ lat, lng });
            }}
          >
            <Camera initialViewState={{ center: [start.lng, start.lat], zoom: 15 }} />
          </MapLibreMap>
        ) : (
          <View style={styles.placeholder}>
            <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat peta" />
          </View>
        )}
        <View pointerEvents="none" style={styles.pinWrap}>
          <MeetingPin />
        </View>
        {needsMove && mapStyle && start ? (
          <View
            pointerEvents="none"
            style={[styles.nudge, { backgroundColor: colors.surface, borderColor: colors.line }]}
          >
            <Text style={[typography.micro, { color: colors.ink }]}>
              Peta masih di area lapakmu. Geser ke tempat bertemu.
            </Text>
          </View>
        ) : null}
        <Text style={[styles.attribution, { color: colors.muted }]}>{MAP_ATTRIBUTION}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <TextField
          label="Nama tempat"
          value={pointName}
          onChangeText={setPointName}
          placeholder="Contoh: Indomaret Jl. Pemuda"
          maxLength={80}
          hint="Pembeli melihat nama ini dan titiknya di peta."
        />

        <Text style={[typography.labelChip, { color: colors.ink }]}>Hari</Text>
        <View style={styles.chips}>
          {days.length === 0 ? (
            <Text style={[typography.caption, { color: colors.muted }]}>
              Tidak ada waktu tersisa sebelum batas serah terima.
            </Text>
          ) : (
            days.map((d) =>
              chip(d.dayStartMs, d.label, d.dayStartMs === day, () => {
                setDay(d.dayStartMs);
                setHour(null);
              }),
            )
          )}
        </View>

        {selectedDay ? (
          <>
            <Text style={[typography.labelChip, { color: colors.ink }]}>Jam mulai (WIB, 1 jam)</Text>
            <View style={styles.chips}>
              {selectedDay.hours.map((h) => chip(h, formatHour(h), h === hour, () => setHour(h)))}
            </View>
          </>
        ) : null}

        {error ? <Notice>{error}</Notice> : null}
      </ScrollView>

      <ActionBar>
        <Button label="Kirim usulan jadwal" onPress={submit} disabled={!ready} loading={busy} />
        <Helper center>
          {needsMove
            ? 'Geser peta ke tempat bertemu dulu.'
            : startMs
              ? formatWindow(startMs)
              : 'Pilih nama tempat, hari, dan jam.'}
        </Helper>
      </ActionBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    paddingHorizontal: spacing.gutter,
    gap: spacing.tight,
    paddingBottom: spacing.snug,
    alignItems: 'flex-start',
  },
  map: {
    height: 220,
    marginHorizontal: spacing.gutter,
    borderRadius: radius.panel,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginBottom: spacing.tight,
  },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pinWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudge: {
    position: 'absolute',
    top: spacing.snug,
    left: spacing.snug,
    right: spacing.snug,
    paddingHorizontal: spacing.snug,
    paddingVertical: spacing.tight,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  attribution: { position: 'absolute', right: 8, bottom: 6, fontSize: 10 },
  form: { padding: spacing.gutter, gap: spacing.snug },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tight },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.cell,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
