import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type InitialViewState,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { areaMarkers, sellerInitials, type AreaMarker, type LapakGroup, type LatLng } from '@/domain/discovery';
import type { Lapak, NearbyListing } from '@/lib/discovery';
import { loadBaseStyle, MAP_ATTRIBUTION, themedStyle } from '@/lib/mapStyle';
import { usePlatformMapStyle } from '@/lib/platformMapStyle';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Peta jalan asli di Beranda (DESIGN.md › Map Markers, The Area Not Address Rule).
 * Seller tampil sebagai area kasar bertitik putus-putus dengan inisial dan jumlah barang,
 * di titik area publik (±1 km), tidak pernah di rumah. Seller di sel yang sama digabung.
 * Satu-satunya titik persis adalah posisimu sendiri, yang tidak dikirim ke mana pun.
 */

const MAP_HEIGHT = 236;
const AREA_RING = 104;
const isAndroid = Platform.OS === 'android';

/**
 * Tampilan awal: cukup lebar untuk posisimu dan semua titik area lapak.
 * Tanpa lapak, fokus ke sekitar posisimu.
 */
function initialViewFor(position: LatLng, markers: AreaMarker[]): InitialViewState {
  if (markers.length === 0) return { center: [position.lng, position.lat], zoom: 13 };
  const lats = [position.lat, ...markers.map((m) => m.area.lat)];
  const lngs = [position.lng, ...markers.map((m) => m.area.lng)];
  // Padding cukup untuk pil lokasi (atas) dan legenda (bawah). Cincin area boleh terpotong
  // di tepi; padding selebar cincin membuat peta setinggi 236dp ter-zoom terlalu jauh.
  return {
    bounds: [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)],
    padding: { top: 56, right: 28, bottom: 48, left: 28 },
  };
}

function timeLabel(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
}

export function NearbyMap({
  position,
  readAt,
  groups,
  lapakById,
  onRefresh,
  onSelectSeller,
}: {
  position: LatLng;
  readAt: Date;
  groups: LapakGroup<NearbyListing>[];
  lapakById: ReadonlyMap<string, Lapak>;
  onRefresh: () => void;
  /** Penanda diketuk: lompat ke baris lapak (grup: lapak pertama di grup). */
  onSelectSeller?: (sellerId: string) => void;
}) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const [base, setBase] = useState<StyleSpecification | null>(null);
  const [styleFailed, setStyleFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadBaseStyle()
      .then((style) => active && setBase(style))
      .catch(() => active && setStyleFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const themed = useMemo(() => (base ? themedStyle(base, colors, dark) : null), [base, colors, dark]);
  const mapStyle = usePlatformMapStyle(themed);
  const markers = useMemo(() => areaMarkers(groups), [groups]);
  const initialView = useMemo(() => initialViewFor(position, markers), [position, markers]);
  const floatShadow = dark ? styles.darkFloat : styles.lightFloat;

  return (
    <View>
      <View style={[styles.frame, { backgroundColor: colors.mapLand }]}>
        {mapStyle ? (
          <MapLibreMap
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            touchRotate={false}
            touchPitch={false}
            logo={false}
            attribution={false}
            compass={false}
          >
            <Camera initialViewState={initialView} />

            {markers.map((marker) => {
              const lngLat: [number, number] = [marker.area.lng, marker.area.lat];
              if (marker.kind === 'seller') {
                const name = lapakById.get(marker.sellerId)?.publicName ?? '';
                return (
                  <Marker
                    key={marker.key}
                    id={marker.key}
                    lngLat={lngLat}
                    onPress={() => onSelectSeller?.(marker.sellerId)}
                  >
                    <View
                      accessible
                      accessibilityLabel={`${name}, ${marker.listingCount} barang`}
                      style={[styles.area, { backgroundColor: colors.mapArea, borderColor: colors.lineStrong }]}
                    >
                      <View
                        style={[
                          styles.sellerDisc,
                          floatShadow,
                          { backgroundColor: colors.shell, borderColor: colors.surface },
                        ]}
                      >
                        <Text style={[styles.initials, { color: colors.lime }]}>{sellerInitials(name)}</Text>
                        <View style={[styles.count, { backgroundColor: colors.lime }]}>
                          <Text style={[typography.monoTag, styles.countText, { color: colors.onLime }]}>
                            {marker.listingCount}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </Marker>
                );
              }
              return (
                <Marker
                  key={marker.key}
                  id={marker.key}
                  lngLat={lngLat}
                  onPress={() => onSelectSeller?.(marker.sellerIds[0])}
                >
                  <View
                    accessible
                    accessibilityLabel={`Grup ${marker.sellerCount} penjual di area ini`}
                    style={[styles.area, { backgroundColor: colors.mapArea, borderColor: colors.lineStrong }]}
                  >
                    <View
                      style={[
                        styles.groupPill,
                        floatShadow,
                        { backgroundColor: colors.shell, borderColor: colors.surface },
                      ]}
                    >
                      <Icon name="people" color={colors.lime} size={18} />
                      <Text style={[styles.initials, { color: colors.lime }]}>{marker.sellerCount}</Text>
                    </View>
                  </View>
                </Marker>
              );
            })}

            {/* Posisimu sebagai layer peta (di bawah penanda), supaya tidak menutupi angka penanda grup. */}

            <GeoJSONSource
              id="you"

              data={{
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [position.lng, position.lat] },
                properties: {},
              }}
            >
              <Layer
                type="circle"

                id="you-halo"

                source="you"

                paint={{ 'circle-radius': 32, 'circle-color': colors.you, 'circle-opacity': 0.18 }}
              />

              <Layer
                type="circle"

                id="you-dot"

                source="you"

                paint={{
                  'circle-radius': 8,
                  'circle-color': colors.you,
                  'circle-stroke-width': 3,
                  'circle-stroke-color': '#ffffff',
                }}
              />
            </GeoJSONSource>
          </MapLibreMap>
        ) : (
          <View style={styles.placeholder}>
            <Text style={[typography.caption, { color: colors.muted }]}>
              {styleFailed ? 'Peta belum bisa dimuat. Cek koneksi internet.' : 'Memuat peta…'}
            </Text>
          </View>
        )}

        <View style={[styles.locPill, floatShadow, { backgroundColor: colors.surface }]}>
          <Icon name="pin" color={colors.ink} size={16} />
          <Text style={[typography.micro, { color: colors.ink }]}>Posisimu, {timeLabel(readAt)}</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Perbarui lokasi"
          onPress={onRefresh}
          hitSlop={4}
          style={[styles.round, floatShadow, { backgroundColor: colors.surface }]}
        >
          <Icon name="refresh" color={colors.ink} size={22} />
        </Pressable>

        <View style={[styles.legend, floatShadow, { backgroundColor: colors.surface }]}>
          <Icon name="area" color={colors.ink} size={16} />
          <Text style={[typography.micro, { color: colors.ink }]}>Penanda = area lapak, bukan rumah</Text>
        </View>
      </View>
      <Text style={[styles.attribution, { color: colors.muted }]}>{MAP_ATTRIBUTION}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: MAP_HEIGHT,
    marginHorizontal: spacing.gutter,
    marginTop: spacing.gutter,
    borderRadius: isAndroid ? 16 : radius.panel,
    overflow: 'hidden',
  },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  area: {
    width: AREA_RING,
    height: AREA_RING,
    borderRadius: AREA_RING / 2,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerDisc: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupPill: {
    height: 46,
    paddingHorizontal: 12,
    borderRadius: 23,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  initials: { ...typography.labelChip, fontWeight: '600' },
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
  countText: { fontSize: 12 },
  locPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  round: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legend: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  attribution: {
    ...typography.micro,
    fontWeight: '400',
    textAlign: 'right',
    marginTop: spacing.hair,
    marginHorizontal: spacing.gutter,
  },
  lightFloat: {
    shadowColor: '#173c2b',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  darkFloat: {
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
});
