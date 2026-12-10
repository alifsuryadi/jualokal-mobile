import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Style peta dalam bentuk yang bisa dimuat MapLibre di platform ini.
 *
 * Android menerima objek style apa adanya. Di iOS, MapLibre RN (11.5.x) mencoba membaca
 * string style sebagai URL lebih dulu, dan sejak iOS 17 `NSURL` menerima hampir semua teks,
 * termasuk JSON. Akibatnya style JSON tidak pernah dimuat dan peta dasar kosong. Jadi di iOS
 * style ditulis ke file cache lalu dikirim sebagai URL `file://`.
 */
export function usePlatformMapStyle(style: StyleSpecification | null): StyleSpecification | string | null {
  const [fileUri, setFileUri] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !style) return;
    let active = true;
    const json = JSON.stringify(style);
    // Nama file mengikuti isi, jadi tema terang dan gelap tidak saling menimpa saat dibaca peta.
    const file = new File(Paths.cache, `map-style-${hash(json)}.json`);
    const ready = file.exists ? Promise.resolve() : file.write(json);
    ready
      .then(() => active && setFileUri(file.uri))
      .catch(() => active && setFileUri(null));
    return () => {
      active = false;
    };
  }, [style]);

  if (Platform.OS !== 'ios') return style;
  return style ? fileUri : null;
}

/** Hash djb2 pendek; cukup untuk membedakan beberapa varian style di cache. */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
