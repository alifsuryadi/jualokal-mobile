import { Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { CATEGORIES, type CategoryFilter } from '@/domain/discovery';
import { radius, spacing, touch, typography, useTheme } from '@/theme';

const isAndroid = Platform.OS === 'android';
const OPTIONS: { id: CategoryFilter; label: string }[] = [{ id: 'semua', label: 'Semua' }, ...CATEGORIES];

/** Baris chip kategori yang bisa digulir (DESIGN.md › Chips). */
export function CategoryChips({
  value,
  onChange,
}: {
  value: CategoryFilter;
  onChange: (value: CategoryFilter) => void;
}) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {OPTIONS.map((option) => {
        const selected = option.id === value;
        const selectedBg = dark ? colors.lime : colors.shell;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? selectedBg : colors.surface,
                borderColor: selected ? selectedBg : colors.lineStrong,
              },
            ]}
          >
            <Text
              style={[typography.labelChip, { color: selected ? (dark ? colors.onLime : colors.onShell) : colors.ink }]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.tight,
    paddingHorizontal: spacing.gutter,
    paddingTop: spacing.gutter,
    paddingBottom: spacing.hair,
  },
  chip: {
    minHeight: isAndroid ? 40 : touch.min,
    paddingHorizontal: spacing.gutter,
    borderRadius: isAndroid ? radius.cell : radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
