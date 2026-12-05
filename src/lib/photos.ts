import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { PHOTO_DATA_MAX, THUMB_DATA_MAX } from '@/domain/selling';

/**
 * Mengecilkan foto barang sebelum disimpan di Firestore (paket Spark, tanpa Cloud Storage;
 * keputusan di MOBILE_PLAN §7). Foto penuh: sisi terpanjang 1000px, JPEG. Thumbnail untuk
 * rail Beranda: lebar 240px, ikut di dokumen listing supaya Beranda tanpa baca tambahan.
 * Ukuran base64 dicek di sini sebelum ditulis; rules memeriksa ulang batasnya.
 */

type Source = { uri: string; width: number; height: number };
export type EncodedPhoto = { data: string; width: number; height: number };
/** Foto siap pasang: data penuh + pratinjau 240px (dipakai juga sebagai thumbnail listing). */
export type PreparedPhoto = EncodedPhoto & { preview: string };

async function encode(source: Source, longest: number, compress: number): Promise<EncodedPhoto> {
  const landscape = source.width >= source.height;
  const needsResize = Math.max(source.width, source.height) > longest;
  // Foto kamera modern (50 MP+) gagal dimuat penuh ("Loading bitmap failed"). Batas decode membuat
  // gambar langsung dikecilkan saat dibaca, jadi resolusi penuh tidak pernah masuk memori.
  const context = ImageManipulator.manipulate(source.uri, { maxWidth: longest * 2, maxHeight: longest * 2 });
  if (needsResize) context.resize(landscape ? { width: longest } : { height: longest });
  const image = await context.renderAsync();
  const result = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
  if (!result.base64) throw new Error('Foto gagal diproses.');
  return { data: result.base64, width: result.width, height: result.height };
}

/**
 * Foto penuh; kualitas diturunkan bertahap kalau masih melebihi batas dokumen.
 * Dipanggil langsung setelah foto dipilih: file cache pemilih foto bisa dihapus Android saat
 * memori HP hampir penuh, jadi jangan menunggu sampai tombol Pasang diketuk.
 */
export async function encodePhoto(source: Source): Promise<EncodedPhoto> {
  for (const [longest, compress] of [
    [1000, 0.6],
    [1000, 0.4],
    [800, 0.4],
  ] as const) {
    const photo = await encode(source, longest, compress);
    if (photo.data.length <= PHOTO_DATA_MAX) return photo;
  }
  throw new Error('Foto terlalu besar.');
}

/**
 * Foto penuh + pratinjau kecil, langsung setelah dipilih. Form hanya menampilkan pratinjau:
 * me-render data URI foto penuh di setiap ketikan membuat app tidak merespons (ANR).
 */
export async function preparePhoto(source: Source): Promise<PreparedPhoto> {
  const photo = await encodePhoto(source);
  return { ...photo, preview: await encodeThumb(source) };
}

export async function encodeThumb(source: Source): Promise<string> {
  for (const compress of [0.5, 0.3]) {
    const thumb = await encode(source, 240, compress);
    if (thumb.data.length <= THUMB_DATA_MAX) return thumb.data;
  }
  throw new Error('Thumbnail terlalu besar.');
}
