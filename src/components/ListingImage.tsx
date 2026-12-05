import { Image, StyleSheet, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';

/** Sketsa contoh untuk data seed (placeholder sampai ada foto asli). */
export const SKETCHES: Record<string, ImageSourcePropType> = {
  dress: require('../../assets/sketches/sketch-dress.webp'),
  camera: require('../../assets/sketches/sketch-camera.webp'),
  cap: require('../../assets/sketches/sketch-cap.webp'),
  sneakers: require('../../assets/sketches/sketch-sneakers.webp'),
  handbag: require('../../assets/sketches/sketch-handbag.webp'),
  'books-lamp': require('../../assets/sketches/sketch-books-lamp.webp'),
};

/**
 * Satu-satunya cara memilih gambar barang: foto asli (thumbnail base64 di dokumen listing)
 * atau sketsa contoh untuk data seed (`photo_keys`). Foto asli mengisi bed; sketsa diberi
 * jarak 7% sesuai DESIGN.md › Photo Bed.
 */
export function ListingImage({
  thumb,
  photoKeys,
  inset = '7%',
  style,
}: {
  thumb?: string | null;
  photoKeys?: string[];
  inset?: `${number}%`;
  style?: StyleProp<ImageStyle>;
}) {
  if (thumb) {
    return (
      <Image
        source={{ uri: `data:image/jpeg;base64,${thumb}` }}
        style={[StyleSheet.absoluteFill, style]}
        resizeMode="cover"
      />
    );
  }
  const sketch = SKETCHES[photoKeys?.[0] ?? ''];
  if (!sketch) return null;
  return (
    <Image
      source={sketch}
      resizeMode="contain"
      style={[
        {
          position: 'absolute',
          top: inset,
          left: inset,
          right: inset,
          bottom: inset,
          width: undefined,
          height: undefined,
        },
        style,
      ]}
    />
  );
}
