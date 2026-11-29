import { Camera, Map as MapLibreMap, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { ActionBar, BackButton, Button, Helper, Notice, TextField } from '@/components/ui';
import { handoverDeadlineMs } from '@/domain/checkout';
import type { LatLng } from '@/domain/discovery';
import { formatHour, formatWindow, slotOptions, slotStart } from '@/domain/schedule';
import { loadBaseStyle, MAP_ATTRIBUTION, themedStyle } from '@/lib/mapStyle';
import { fetchLapakArea, proposeSchedule, watchTransaction, type Transaction } from '@/lib/transaction';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Usul jadwal serah terima (penjual): titik umum di peta + nama tempat, lalu hari dan jam
 * (jendela 1 jam, 07.00–22.00 WIB, sebelum batas 3 hari). Peta dibuka di pusat area publik
 * lapak, BUKAN di GPS penjual, supaya rumah penjual tidak terkirim ke pembeli tanpa sengaja.
 */

export default function AturJadwal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [start, setStart] = useState<LatLng | null>(null);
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
  const ready = Boolean(center && nameOk && startMs);

  async function submit() {
    if (!center || !startMs || !nameOk || busy) return;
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

  const selectedBg = scheme === 'dark' ? colors.lime : colors.shell;
  const selectedText = scheme === 'dark' ? colors.onLime : colors.onShell;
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
          borderColor: selected ? selectedBg : colors.lineStrong,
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
          <View style={[styles.pin, { backgroundColor: colors.shell, borderColor: colors.surface }]}>
            <Icon name="pin" color={colors.lime} size={20} />
          </View>
        </View>
        <Text style={[styles.attribution, { color: colors.muted }]}>{MAP_ATTRIBUTION}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <Helper>Geser peta ke tempat umum yang ramai dan terang (minimarket, stasiun, kantor pos), bukan rumah.</Helper>
        <TextField
          label="Nama tempat"
          value={pointName}
          onChangeText={setPointName}
          placeholder="Contoh: Indomaret Jl. Pemuda"
          maxLength={80}
          hint="Pembeli melihat nama ini dan titik di peta."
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
        <Helper center>{startMs ? formatWindow(startMs) : 'Pilih nama tempat, hari, dan jam.'}</Helper>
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
  pin: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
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
