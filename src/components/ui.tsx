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
import Svg, { Path } from 'react-native-svg';

import { Icon } from './Icon';
import { radius, spacing, touch, typography, useTheme } from '@/theme';

/**
 * Komponen dasar untuk layar akun (fase 3). Mengikuti DESIGN.md:
 * satu aksi utama dipasang di action bar bawah, tombol pill 54px, field pill 50px,
 * target sentuh minimal 44px, dan teks ikut skala font sistem.
 */

/** Dipakai TextField untuk menggulir dirinya ke area terlihat saat fokus. */
const ScrollToContext = createContext<((y: number) => void) | null>(null);

/**
 * Layar dengan isi bergulir dan action bar yang ikut naik saat keyboard terbuka.
 * `onBack` menampilkan tombol kembali di kiri atas (layar yang didorong di atas tab).
 *
 * Android: app selalu edge-to-edge (Expo SDK 58), jadi jendela tidak lagi mengecil saat
 * keyboard muncul dan action bar tertutup keyboard. `padding` dipakai di kedua platform.
 */
export function Screen({
  children,
  actions,
  onBack,
}: {
  children: ReactNode;
  actions?: ReactNode;
  onBack?: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollToY = useCallback(
    (y: number) => {
      // Tunggu keyboard selesai muncul (layout menyusut) sebelum menggulir.
      setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - insets.top), animated: true }), 250);
    },
    [insets.top],
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior="padding"
      // Android edge-to-edge: tinggi keyboard sudah termasuk bilah navigasi, jadi jangan dihitung dua kali.
      keyboardVerticalOffset={Platform.OS === 'android' ? -insets.bottom : 0}
    >
      <ScrollToContext.Provider value={scrollToY}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + (onBack ? spacing.tight : spacing.section) },
          ]}
        >
          {onBack ? <BackButton onPress={onBack} /> : null}
          {children}
        </ScrollView>
      </ScrollToContext.Provider>
      {/* Latar status bar: isi yang di-scroll tidak bertumpuk dengan jam dan ikon sistem. */}
      <View pointerEvents="none" style={[styles.statusBar, { height: insets.top, backgroundColor: colors.canvas }]} />
      {actions ? <ActionBar>{actions}</ActionBar> : null}
    </KeyboardAvoidingView>
  );
}

/** Tombol kembali bulat 44px (sama dengan tombol di atas foto detail). */
export function BackButton({ onPress, floating }: { onPress: () => void; floating?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Kembali"
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.back,
        floating && styles.backFloating,
        { backgroundColor: colors.surface, borderColor: colors.line },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Svg
        width={22}
        height={22}
        viewBox="0 0 24 24"
        fill="none"
        stroke={colors.ink}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="M15 4l-8 8 8 8" />
      </Svg>
    </Pressable>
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
    <Text
      accessibilityRole="header"
      style={[typography.display, { color: scheme === 'dark' ? colors.onShell : colors.shell }]}
    >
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
  /** `warn`: tombol teks amber dengan ikon peringatan untuk jalur masalah (DESIGN.md). */
  variant?: 'primary' | 'secondary' | 'text' | 'warn';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
};

export function Button({ label, onPress, variant = 'primary', disabled, loading, accessibilityHint }: ButtonProps) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const inactive = disabled || loading;

  const fill = variant === 'primary' ? (inactive ? colors.bed : colors.primary) : 'transparent';
  const textColor =
    variant === 'primary'
      ? inactive
        ? colors.muted
        : colors.onPrimary
      : variant === 'warn'
        ? colors.warnInk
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
        variant === 'text' || variant === 'warn' ? styles.textButton : styles.button,
        { backgroundColor: fill },
        variant === 'secondary' && { borderWidth: 1, borderColor: colors.lineStrong },
        variant === 'primary' && inactive && { borderWidth: 1, borderColor: colors.lineStrong, borderStyle: 'dashed' },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? <ActivityIndicator color={textColor} /> : null}
      {variant === 'warn' && !loading ? <Icon name="alert" color={textColor} size={18} /> : null}
      <Text
        style={[
          variant === 'text' ? typography.labelChip : variant === 'warn' ? styles.warnLabel : typography.button,
          { color: textColor },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; invalid?: boolean; prefix?: string };

export const TextField = forwardRef<TextInputInstance, FieldProps>(function TextField(
  { label, hint, invalid, prefix, style, onFocus, ...input },
  ref,
) {
  const { colors } = useTheme();
  const scrollToY = useContext(ScrollToContext);
  const y = useRef(0);
  return (
    <View style={styles.field} onLayout={(e) => (y.current = e.nativeEvent.layout.y)}>
      <Text style={[typography.labelChip, { color: colors.ink }]}>{label}</Text>
      <View>
        {prefix ? (
          <Text pointerEvents="none" style={[typography.body, styles.prefix, { color: colors.muted }]}>
            {prefix}
          </Text>
        ) : null}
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
            prefix ? { paddingLeft: 52 } : null,
            style,
          ]}
          {...input}
        />
      </View>
      {hint ? <Helper>{hint}</Helper> : null}
    </View>
  );
});

/**
 * Notice amber untuk galat/ditahan, atau panel netral (surface + garis tipis) untuk info.
 * Info sengaja tidak lime: lime hanya untuk yang hidup atau dekat (The Lime Is Live Rule).
 */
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
          backgroundColor: warn ? colors.warnBg : colors.surface,
          borderColor: warn ? colors.warnLine : colors.lineStrong,
        },
      ]}
    >
      <Text style={[typography.caption, { color: warn ? colors.warnInk : colors.ink }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  prefix: { position: 'absolute', left: 20, top: 0, bottom: 0, textAlignVertical: 'center', lineHeight: 50, zIndex: 1 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backFloating: {
    borderWidth: 0,
    shadowColor: '#173c2b',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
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
  warnLabel: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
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
