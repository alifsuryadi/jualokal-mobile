import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { formatMinute, slotStart, type DayOption } from '@/domain/schedule';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Pilih hari lalu jam mulai jendela 30 menit (WIB). Dipakai penjual (beberapa waktu sekaligus)
 * dan pembeli (satu waktu). `days` sudah disaring pemanggil: hanya waktu yang boleh dipilih.
 */
export function SlotPicker({
  days,
  selected,
  onToggle,
  multiple = false,
  max,
}: {
  days: DayOption[];
  selected: number[];
  onToggle: (startMs: number) => void;
  multiple?: boolean;
  max?: number;
}) {
  const { colors } = useTheme();
  const [day, setDay] = useState<number | null>(null);
  const activeDay = days.find((d) => d.dayStartMs === day) ?? null;
  const full = max !== undefined && selected.length >= max;

  const chip = (opts: {
    key: string | number;
    label: string;
    selected: boolean;
    disabled?: boolean;
    role: 'radio' | 'checkbox';
    onPress: () => void;
  }) => (
    <Pressable
      key={opts.key}
      accessibilityRole={opts.role}
      accessibilityState={opts.role === 'checkbox' ? { checked: opts.selected, disabled: opts.disabled } : { selected: opts.selected }}
      disabled={opts.disabled}
      onPress={opts.onPress}
      style={[
        styles.chip,
        {
          backgroundColor: opts.selected ? colors.selected : colors.surface,
          borderColor: opts.selected ? colors.selectedLine : colors.lineStrong,
          opacity: opts.disabled ? 0.4 : 1,
        },
      ]}
    >
      <Text style={[typography.labelChip, { color: opts.selected ? colors.onSelected : colors.ink }]}>{opts.label}</Text>
    </Pressable>
  );

  if (days.length === 0) {
    return (
      <Text style={[typography.caption, { color: colors.muted }]}>Tidak ada waktu tersisa sebelum batas serah terima.</Text>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={[typography.labelChip, { color: colors.ink }]}>Hari</Text>
      <View style={styles.chips}>
        {days.map((d) => {
          const count = selected.filter((s) => s >= d.dayStartMs && s < d.dayStartMs + 86_400_000).length;
          return chip({
            key: d.dayStartMs,
            label: multiple && count > 0 ? `${d.label} (${count})` : d.label,
            selected: d.dayStartMs === day,
            role: 'radio',
            onPress: () => setDay(d.dayStartMs),
          });
        })}
      </View>
      {activeDay ? (
        <>
          <Text style={[typography.labelChip, { color: colors.ink }]}>Jam mulai (WIB, 30 menit)</Text>
          <View style={styles.chips}>
            {activeDay.minutes.map((m) => {
              const startMs = slotStart(activeDay.dayStartMs, m);
              const isSelected = selected.includes(startMs);
              return chip({
                key: m,
                label: formatMinute(m),
                selected: isSelected,
                disabled: multiple && full && !isSelected,
                role: multiple ? 'checkbox' : 'radio',
                onPress: () => onToggle(startMs),
              });
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Kotak centang satu baris (konfirmasi), sentuhan seluas barisnya. */
export function CheckRow({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={styles.checkRow}
    >
      <View
        style={[
          styles.box,
          checked
            ? { backgroundColor: colors.selected, borderColor: colors.selectedLine }
            : { borderColor: colors.lineStrong, backgroundColor: colors.surface },
        ]}
      >
        {checked ? <Icon name="check" color={colors.onSelected} size={16} /> : null}
      </View>
      <Text style={[typography.body, styles.flex, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.snug },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tight },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.cell,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.snug, minHeight: 48 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
