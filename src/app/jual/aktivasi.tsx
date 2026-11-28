import { Camera, Map as MapLibreMap, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { ActionBar, Button, Helper, Notice } from '@/components/ui';
import type { LatLng } from '@/domain/discovery';
import { loadBaseStyle, MAP_ATTRIBUTION, themedStyle } from '@/lib/mapStyle';
import { activateSeller } from '@/lib/selling';
import { useSession } from '@/lib/session';
import { readPosition } from '@/lib/useNearby';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Aktivasi seller (MOBILE_PLAN §4.14): pilih titik awal lapak dengan menggeser peta di bawah
 * pin tengah. Titik ini privat (hanya pemilik yang bisa membacanya); pembeli hanya melihat
 * area ±1 km dan band jarak. Peta tidak berada di ScrollView supaya bisa digeser ke segala arah.
 *
 * Di luar cakupan versi ini (tidak dibuat tombol palsu): rekening payout, memindahkan titik,
 * dan aturan "maks 3 km" yang belum dipastikan tim.
 */

/** Monas, kalau lokasi belum terbaca. Hanya titik awal kamera, bukan data siapa pun. */
const FALLBACK: LatLng = { lat: -6.1754, lng: 106.8272 };

export default function AktivasiSeller() {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { member } = useSession();
  const [base, setBase] = useState<StyleSpecification | null>(null);
  const [styleFailed, setStyleFailed] = useState(false);
  const [start, setStart] = useState<LatLng | null>(null);
  const [center, setCenter] = useState<LatLng | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadBaseStyle()
      .then((style) => active && setBase(style))
      .catch(() => active && setStyleFailed(true));
    readPosition().then((position) => {
      if (!active) return;
      setStart(position ?? FALLBACK);
      setCenter(position ?? FALLBACK);
    });
    return () => {
      active = false;
    };
  }, []);

  const mapStyle = useMemo(() => (base ? themedStyle(base, colors, scheme === 'dark') : null), [base, colors, scheme]);

  async function confirm() {
    if (!center || !member || busy) return;
    setBusy(true);
    setError(null);
    try {
      await activateSeller(center, member);
      router.back();
    } catch {
      setError('Lapak belum bisa dibuka. Pastikan HP terhubung ke server, lalu coba lagi.');
      setBusy(false);
    }
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.tight }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          onPress={() => router.back()}
          hitSlop={8}
          style={[styles.back, { backgroundColor: colors.surface }]}
        >
          <Icon name="chevronLeft" color={colors.ink} size={22} />
        </Pressable>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.ink }]}>
          Pilih titik awal lapak
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Geser peta sampai pin berada di sekitar tempatmu biasa berangkat. Tidak perlu tepat di rumah.
        </Text>
      </View>

      <View style={[styles.mapFrame, { backgroundColor: colors.mapLand, borderColor: colors.line }]}>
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
            {styleFailed ? (
              <Text style={[typography.caption, { color: colors.muted }]}>
                Peta belum bisa dimuat. Cek koneksi internet.
              </Text>
            ) : (
              <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat peta" />
            )}
          </View>
        )}
        {/* Pin tetap di tengah; yang digeser adalah petanya. */}
        <View pointerEvents="none" style={styles.pinWrap}>
          <View style={[styles.pin, { backgroundColor: colors.shell, borderColor: colors.surface }]}>
            <Icon name="pin" color={colors.lime} size={22} />
          </View>
        </View>
        <Text style={[styles.attribution, { color: colors.muted }]}>{MAP_ATTRIBUTION}</Text>
      </View>

      <View style={styles.notes}>
        <View style={styles.note}>
          <Icon name="lock" color={colors.muted} size={18} />
          <Text style={[typography.caption, styles.noteText, { color: colors.muted }]}>
            Titik ini tidak pernah terlihat oleh siapa pun. Pembeli hanya melihat area kira-kira 1 km dan band jarak.
          </Text>
        </View>
        <Helper>Di versi ini titik awal belum bisa dipindah setelah lapak dibuka.</Helper>
        {error ? <Notice>{error}</Notice> : null}
      </View>

      <ActionBar>
        <Button label="Buka lapak di titik ini" onPress={confirm} loading={busy} disabled={!center || !member} />
      </ActionBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: spacing.gutter, gap: spacing.tight, paddingBottom: spacing.snug },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.hair,
  },
  mapFrame: {
    flex: 1,
    marginHorizontal: spacing.gutter,
    borderRadius: radius.panel,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pinWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  pin: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#173c2b',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  attribution: { position: 'absolute', right: 8, bottom: 6, fontSize: 10 },
  notes: { paddingHorizontal: spacing.gutter, paddingTop: spacing.snug, gap: spacing.tight },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  noteText: { flex: 1 },
});
