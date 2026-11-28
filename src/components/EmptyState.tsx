import { type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { SKETCHES } from '@/components/ListingImage';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Keadaan kosong yang mengarahkan: sketsa barang di bed krem (bahasa visual yang sama dengan
 * foto barang), judul, satu kalimat apa yang akan muncul di sini, dan satu aksi.
 */
export function EmptyState({
  sketch,
  title,
  body,
  action,
}: {
  sketch: keyof typeof SKETCHES | string;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  const image = SKETCHES[sketch];
  return (
    <View style={styles.wrap}>
      <View style={[styles.bed, { backgroundColor: colors.photo }]}>
        {image ? <Image source={image} style={styles.sketch} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
      </View>
      <Text style={[typography.titleSection, { color: colors.ink }]}>{title}</Text>
      <Text style={[typography.body, { color: colors.muted }]}>{body}</Text>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.gutter, paddingTop: spacing.section, gap: spacing.tight },
  bed: { width: 132, height: 132, borderRadius: radius.bed, marginBottom: spacing.tight, overflow: 'hidden' },
  sketch: { position: 'absolute', top: '10%', left: '10%', right: '10%', bottom: '10%', width: undefined, height: undefined },
  action: { marginTop: spacing.tight },
});
