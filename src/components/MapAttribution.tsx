import { StyleSheet, Text, View } from 'react-native';

import { MAP_ATTRIBUTION } from '@/lib/mapStyle';
import { useTheme } from '@/theme';

/**
 * Atribusi peta di pojok kanan bawah peta kecil. Diberi latar pil tipis supaya tidak
 * bertumpuk dengan label jalan di bawahnya (terbaca di terang dan gelap).
 */
export function MapAttribution() {
  const { colors } = useTheme();
  return (
    <View pointerEvents="none" style={[styles.chip, { backgroundColor: colors.surface }]}>
      <Text style={[styles.text, { color: colors.muted }]}>{MAP_ATTRIBUTION}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    opacity: 0.9,
  },
  text: { fontSize: 10, lineHeight: 14 },
});
