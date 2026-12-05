import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import type { Colors } from '@/theme';

/**
 * Style peta: OpenFreeMap "positron" (gratis, tanpa API key, sama keluarga dengan web)
 * yang diwarnai ulang dengan palet peta DESIGN.md (`map-land`, `map-road`, `map-park`).
 * Air, gedung, dan label belum didesain (open item di DESIGN.md); di sini hanya
 * diredam supaya terbaca di terang dan gelap.
 *
 * Style JSON diunduh sekali per sesi app lalu disimpan di memori.
 */

export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
export const MAP_ATTRIBUTION = 'OpenFreeMap © OpenMapTiles © OSM';

let cached: Promise<StyleSpecification> | null = null;

export function loadBaseStyle(): Promise<StyleSpecification> {
  cached ??= fetch(OPENFREEMAP_STYLE_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`style ${response.status}`);
      return response.json() as Promise<StyleSpecification>;
    })
    .catch((error) => {
      cached = null; // boleh dicoba lagi saat layar dibuka ulang
      throw error;
    });
  return cached;
}

const ROAD_INNER = /^(highway_(minor|path|major_inner|motorway_inner|motorway_bridge_inner)|road_(area_)?pier)$/;
const ROAD_CASING = /casing$/;
const PARK = /^(park|landcover_wood|landcover_grass)$/;
const LAND = /^(landuse_residential|building|aeroway-area)$/;
// Garis batas wilayah dan garis putus rel bersaing dengan cincin area lapak yang juga putus-putus,
// jadi disembunyikan: di peta ini garis putus-putus hanya berarti "area lapak".
const HIDDEN = /^boundary|dashline$/;

type Paint = Record<string, unknown>;

/** Salinan style dengan warna Jualokal untuk tema aktif. */
export function themedStyle(base: StyleSpecification, colors: Colors, dark: boolean): StyleSpecification {
  const water = dark ? '#1a2e2a' : '#d3e3e3';
  const layers = base.layers.map((layer) => {
    const paint: Paint = { ...((layer as { paint?: Paint }).paint ?? {}) };
    const id = layer.id;
    if (HIDDEN.test(id)) {
      return {
        ...layer,
        layout: { ...((layer as { layout?: Paint }).layout ?? {}), visibility: 'none' },
      } as typeof layer;
    }

    if (layer.type === 'background') paint['background-color'] = colors.mapLand;
    else if (layer.type === 'fill') {
      if (PARK.test(id)) paint['fill-color'] = colors.mapPark;
      else if (LAND.test(id)) paint['fill-color'] = colors.mapLand;
      else if (id === 'water') paint['fill-color'] = water;
    } else if (layer.type === 'line') {
      if (ROAD_INNER.test(id)) paint['line-color'] = colors.mapRoad;
      else if (ROAD_CASING.test(id)) paint['line-color'] = colors.line;
      else if (id === 'waterway') paint['line-color'] = water;
    } else if (layer.type === 'symbol') {
      paint['text-color'] = colors.muted;
      paint['text-halo-color'] = colors.mapLand;
    }
    return { ...layer, paint } as typeof layer;
  });
  return { ...base, layers };
}
