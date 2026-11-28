import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { conditionLabel, formatPriceShort } from '@/domain/discovery';
import type { NearbyListing } from '@/lib/discovery';
import { radius, typography, useTheme } from '@/theme';

/**
 * Satu barang di rail lapak: Photo Bed krem + Hanging Price Tag (DESIGN.md › signature).
 * Foto masih sketsa landing (placeholder sampai foto asli tersedia); bed dan tag sudah
 * siap menerima foto sungguhan tanpa diubah.
 */

const SKETCHES: Record<string, ImageSourcePropType> = {
  dress: require('../../../assets/sketches/sketch-dress.webp'),
  camera: require('../../../assets/sketches/sketch-camera.webp'),
  cap: require('../../../assets/sketches/sketch-cap.webp'),
  sneakers: require('../../../assets/sketches/sketch-sneakers.webp'),
  handbag: require('../../../assets/sketches/sketch-handbag.webp'),
  'books-lamp': require('../../../assets/sketches/sketch-books-lamp.webp'),
};

export const ITEM_SIZE = 132;
const TAG_HEIGHT = 28;
const TAG_POINT = 9;

export function formatPriceFull(priceIdr: number): string {
  return `Rp${priceIdr.toLocaleString('id-ID')}`;
}

export function ItemCard({ listing, alt }: { listing: NearbyListing; alt: boolean }) {
  const { colors } = useTheme();
  const sketch = SKETCHES[listing.photoKeys[0] ?? ''];
  const condition = conditionLabel(listing.conditionId);

  return (
    <View
      accessible
      accessibilityLabel={`${listing.title}, ${formatPriceFull(listing.priceIdr)}${condition ? `, ${condition}` : ''}`}
      style={styles.item}
    >
      <View style={[styles.bed, { backgroundColor: alt ? colors.photoAlt : colors.photo }]}>
        {sketch ? <Image source={sketch} style={styles.sketch} resizeMode="contain" /> : null}
        <View style={[styles.string, { borderColor: colors.sketchInk }]} />
        <PriceTag label={formatPriceShort(listing.priceIdr)} />
      </View>
      <Text numberOfLines={2} style={[styles.title, { color: colors.ink }]}>
        {listing.title}
      </Text>
      {condition ? <Text style={[typography.caption, { color: colors.muted }]}>{condition}</Text> : null}
    </View>
  );
}

/** Tag runcing di kiri dengan lubang tali; react-native-svg menggantikan clip-path web. */
function PriceTag({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.tag}>
      <Svg width={TAG_POINT} height={TAG_HEIGHT} style={styles.tagPoint}>
        <Path d={`M${TAG_POINT} 0V${TAG_HEIGHT}L0 ${TAG_HEIGHT / 2}Z`} fill={colors.surface} />
      </Svg>
      <View style={[styles.tagBody, { backgroundColor: colors.surface }]}>
        <View style={[styles.hole, { backgroundColor: colors.photo, borderColor: colors.lineStrong }]} />
        <Text style={[typography.monoTag, { color: colors.ink }]}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { width: ITEM_SIZE },
  bed: { width: ITEM_SIZE, height: ITEM_SIZE, borderRadius: radius.bed, overflow: 'hidden' },
  sketch: { position: 'absolute', top: '7%', left: '7%', right: '7%', bottom: '7%', width: undefined, height: undefined },
  string: {
    position: 'absolute',
    left: 4,
    bottom: 31,
    width: 30,
    height: 22,
    borderLeftWidth: 1.5,
    borderTopWidth: 1.5,
    borderTopLeftRadius: 14,
    opacity: 0.55,
    transform: [{ rotate: '-12deg' }],
  },
  tag: {
    position: 'absolute',
    left: 10,
    bottom: 12,
    height: TAG_HEIGHT,
    flexDirection: 'row',
    transform: [{ rotate: '-4deg' }],
    transformOrigin: 'left center',
  },
  tagPoint: { marginRight: -0.5 },
  tagBody: {
    height: TAG_HEIGHT,
    paddingLeft: 11,
    paddingRight: 11,
    justifyContent: 'center',
    shadowColor: '#173c2b',
    shadowOpacity: 0.22,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  hole: {
    position: 'absolute',
    left: 0,
    top: TAG_HEIGHT / 2 - 3,
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  title: { ...typography.labelChip, fontWeight: '400', lineHeight: 20, marginTop: 8 },
});
