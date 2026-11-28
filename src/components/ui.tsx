import { createContext, forwardRef, useCallback, useContext, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing, touch, typography, useTheme } from '@/theme';

/**
 * Komponen dasar untuk layar akun (fase 3). Mengikuti DESIGN.md:
 * satu aksi utama dipasang di action bar bawah, tombol pill 54px, field pill 50px,
 * target sentuh minimal 44px, dan teks ikut skala font sistem.
 */

/** Dipakai TextField untuk menggulir dirinya ke area terlihat saat fokus. */
const ScrollToContext = createContext<((y: number) => void) | null>(null);

/** Layar dengan isi bergulir dan action bar yang ikut naik saat keyboard terbuka. */
export function Screen({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollToY = useCallback((y: number) => {
    // Tunggu keyboard selesai muncul (layout menyusut) sebelum menggulir.
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - insets.top), animated: true }), 250);
  }, [insets.top]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollToContext.Provider value={scrollToY}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.section }]}
        >
          {children}
        </ScrollView>
      </ScrollToContext.Provider>
      {actions ? <ActionBar>{actions}</ActionBar> : null}
    </KeyboardAvoidingView>
  );
}

export function ActionBar({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.actionBar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, spacing.gutter),
        },
      ]}
    >
      {children}
    </View>
  );
}

export function ScreenTitle({ children }: { children: ReactNode }) {
  const { colors, scheme } = useTheme();
  return (
    <Text accessibilityRole="header" style={[typography.display, { color: scheme === 'dark' ? colors.onShell : colors.shell }]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const { colors } = useTheme();
  return <Text style={[typography.body, { color: muted ? colors.muted : colors.ink }]}>{children}</Text>;
}

export function Helper({ children, center }: { children: ReactNode; center?: boolean }) {
  const { colors } = useTheme();
  return (
    <Text style={[typography.caption, { color: colors.muted }, center && { textAlign: 'center' }]}>{children}</Text>
  );
}

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'text';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
};

export function Button({ label, onPress, variant = 'primary', disabled, loading, accessibilityHint }: ButtonProps) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const inactive = disabled || loading;

  const fill =
    variant === 'primary' ? (inactive ? colors.bed : dark ? colors.lime : colors.shell) : 'transparent';
  const textColor =
    variant === 'primary'
      ? inactive
        ? colors.muted
        : dark
          ? colors.onLime
          : colors.onShell
      : variant === 'text'
        ? dark
          ? colors.lime
          : colors.shell
        : inactive
          ? colors.muted
          : colors.ink;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        variant === 'text' ? styles.textButton : styles.button,
        { backgroundColor: fill },
        variant === 'secondary' && { borderWidth: 1, borderColor: colors.lineStrong },
        variant === 'primary' && inactive && { borderWidth: 1, borderColor: colors.lineStrong, borderStyle: 'dashed' },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? <ActivityIndicator color={textColor} /> : null}
      <Text style={[variant === 'text' ? typography.labelChip : typography.button, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; invalid?: boolean };

export const TextField = forwardRef<TextInputInstance, FieldProps>(function TextField(
  { label, hint, invalid, style, onFocus, ...input },
  ref,
) {
  const { colors } = useTheme();
  const scrollToY = useContext(ScrollToContext);
  const y = useRef(0);
  return (
    <View style={styles.field} onLayout={(e) => (y.current = e.nativeEvent.layout.y)}>
      <Text style={[typography.labelChip, { color: colors.ink }]}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        // Android: tanpa ini, tombol "berikutnya" menutup keyboard sebelum field berikut fokus.
        submitBehavior={input.returnKeyType === 'next' ? 'submit' : undefined}
        onFocus={(e) => {
          // Di layar kecil, keyboard + action bar menutupi field bawah; gulir label ke atas.
          scrollToY?.(y.current - spacing.snug);
          onFocus?.(e);
        }}
        style={[
          typography.body,
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: invalid ? colors.warnLine : colors.lineStrong,
            borderWidth: invalid ? 1.5 : 1,
            color: colors.ink,
          },
          style,
        ]}
        {...input}
      />
      {hint ? <Helper>{hint}</Helper> : null}
    </View>
  );
});

/** Notice amber untuk galat/ditahan, atau lime wash untuk info. */
export function Notice({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'info' }) {
  const { colors } = useTheme();
  const warn = tone === 'warn';
  return (
    <View
      accessibilityRole={warn ? 'alert' : undefined}
      accessibilityLiveRegion={warn ? 'polite' : undefined}
      style={[
        styles.notice,
        {
          backgroundColor: warn ? colors.warnBg : colors.limeSoft,
          borderColor: warn ? colors.warnLine : colors.limeLine,
        },
      ]}
    >
      <Text style={[typography.caption, { color: warn ? colors.warnInk : colors.ink }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.gutter,
    paddingBottom: spacing.section,
    gap: spacing.gutter,
  },
  actionBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.snug,
    paddingHorizontal: spacing.gutter,
    gap: spacing.tight,
  },
  button: {
    minHeight: touch.button,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.tight,
  },
  textButton: {
    minHeight: touch.min,
    paddingHorizontal: spacing.snug,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.tight,
  },
  field: { gap: 6 },
  input: {
    minHeight: 50,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  notice: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
});
