import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { conditionLabel, formatPriceShort } from '@/domain/discovery';
import type { NearbyListing } from '@/lib/discovery';
import { radius, typography, useTheme } from '@/theme';

/**
 * Satu barang di rail lapak: Photo Bed krem + Hanging Price Tag (DESIGN.md › signature).
 * Foto masih sketsa landing (placeholder sampai foto asli tersedia); bed dan tag sudah
 * siap menerima foto sungguhan tanpa diubah.
 */

export const SKETCHES: Record<string, ImageSourcePropType> = {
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

export function ItemCard({ listing, alt, onPress }: { listing: NearbyListing; alt: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const sketch = SKETCHES[listing.photoKeys[0] ?? ''];
  const condition = conditionLabel(listing.conditionId);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${listing.title}, ${formatPriceFull(listing.priceIdr)}${condition ? `, ${condition}` : ''}`}
      accessibilityHint="Buka detail barang"
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <View style={[styles.bed, { backgroundColor: alt ? colors.photoAlt : colors.photo }]}>
        {sketch ? <Image source={sketch} style={styles.sketch} resizeMode="contain" /> : null}
        <TagString />
        <PriceTag label={formatPriceShort(listing.priceIdr)} />
      </View>
      <Text numberOfLines={2} style={[styles.title, { color: colors.ink }]}>
        {listing.title}
      </Text>
      {condition ? <Text style={[typography.caption, { color: colors.muted }]}>{condition}</Text> : null}
    </Pressable>
  );
}

/**
 * Tag runcing di kiri dengan lubang tali; react-native-svg menggantikan clip-path web.
 * `large` untuk foto detail (DESIGN.md: tinggi 38, mono 18, ujung 12).
 */
export function PriceTag({ label, large }: { label: string; large?: boolean }) {
  const { colors } = useTheme();
  const height = large ? 38 : TAG_HEIGHT;
  const point = large ? 12 : TAG_POINT;
  const hole = large ? 8 : 6;
  return (
    <View style={[styles.tag, { height }, large && styles.tagLarge]}>
      <Svg width={point} height={height} style={styles.tagPoint}>
        <Path d={`M${point} 0V${height}L0 ${height / 2}Z`} fill={colors.surface} />
      </Svg>
      <View
        style={[
          styles.tagBody,
          { height, backgroundColor: colors.surface },
          large && { paddingLeft: 14, paddingRight: 16 },
        ]}
      >
        <View
          style={[
            styles.hole,
            {
              width: hole,
              height: hole,
              borderRadius: hole / 2,
              top: height / 2 - hole / 2,
              backgroundColor: colors.photo,
              borderColor: colors.lineStrong,
            },
          ]}
        />
        <Text style={[large ? typography.monoTagLarge : typography.monoTag, { color: colors.ink }]}>{label}</Text>
      </View>
    </View>
  );
}

/** Tali tag (espresso 55%) yang melengkung ke atas dari ujung tag. */
export function TagString({ large }: { large?: boolean }) {
  const { colors } = useTheme();
  return <View style={[styles.string, large && styles.stringLarge, { borderColor: colors.sketchInk }]} />;
}

const styles = StyleSheet.create({
  item: { width: ITEM_SIZE },
  pressed: { opacity: 0.85 },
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
  stringLarge: { left: 10, bottom: 46, width: 40, height: 30 },
  tag: {
    position: 'absolute',
    left: 10,
    bottom: 12,
    height: TAG_HEIGHT,
    flexDirection: 'row',
    transform: [{ rotate: '-4deg' }],
    transformOrigin: 'left center',
  },
  tagLarge: { left: 18, bottom: 20 },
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
