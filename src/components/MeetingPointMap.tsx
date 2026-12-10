import { Camera, Map as MapLibreMap, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { MapAttribution } from '@/components/MapAttribution';
import { loadBaseStyle, themedStyle } from '@/lib/mapStyle';
import { usePlatformMapStyle } from '@/lib/platformMapStyle';
import { openInMaps } from '@/lib/maps';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Pin titik serah terima, sama di layar usul jadwal dan tiket. Terang: disc forest dengan pin
 * lime. Gelap: disc lime dengan pin forest, karena disc forest tenggelam di peta gelap.
 */
export function MeetingPin() {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  return (
    <View
      style={[
        styles.pin,
        { backgroundColor: dark ? colors.lime : colors.shell, borderColor: dark ? colors.canvas : colors.surface },
      ]}
    >
      <Icon name="pin" color={dark ? colors.onLime : colors.lime} size={20} />
    </View>
  );
}

/** Tautan teks "Buka di Maps" untuk baris nama tempat di tiket. */
export function OpenInMapsLink({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const { colors, scheme } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Buka ${name} di app peta`}
      onPress={() => void openInMaps({ lat, lng, label: name }).catch(() => undefined)}
      hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}
      style={styles.link}
    >
      <Text style={[typography.labelChip, { color: scheme === 'dark' ? colors.lime : colors.shell }]}>
        Buka di Maps
      </Text>
    </Pressable>
  );
}

/**
 * Peta kecil titik serah terima di tiket transaksi: tidak bisa digeser, hanya menunjukkan
 * letak titik umum yang disepakati. Ketuk peta untuk membuka app peta HP.
 */
export function MeetingPointMap({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const { colors, scheme } = useTheme();
  const [base, setBase] = useState<StyleSpecification | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadBaseStyle()
      .then((style) => active && setBase(style))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const themed = useMemo(() => (base ? themedStyle(base, colors, scheme === 'dark') : null), [base, colors, scheme]);
  const mapStyle = usePlatformMapStyle(themed);
  const open = () => void openInMaps({ lat, lng, label: name }).catch(() => undefined);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Peta titik serah terima ${name}. Ketuk untuk membuka di app peta.`}
      onPress={open}
      style={[styles.frame, { backgroundColor: colors.mapLand, borderColor: colors.line }]}
    >
      {mapStyle ? (
        // Peta diam: semua gestur mati supaya halaman tetap bisa digulir di atasnya.
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <MapLibreMap
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            dragPan={false}
            touchZoom={false}
            doubleTapZoom={false}
            touchRotate={false}
            touchPitch={false}
            logo={false}
            attribution={false}
            compass={false}
          >
            <Camera initialViewState={{ center: [lng, lat], zoom: 15.5 }} />
          </MapLibreMap>
        </View>
      ) : (
        <View style={styles.placeholder}>
          {failed ? (
            <Text style={[typography.caption, { color: colors.muted }]}>Peta belum bisa dimuat.</Text>
          ) : (
            <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat peta" />
          )}
        </View>
      )}
      <View pointerEvents="none" style={styles.pinWrap}>
        <MeetingPin />
      </View>
      <MapAttribution />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    marginTop: spacing.hair,
    height: 148,
    borderRadius: radius.bed,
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
  // Tanpa minHeight supaya baris nama tempat tidak meninggi; hitSlop menjaga area ketuk ≥44dp.
  link: { justifyContent: 'center' },
});
