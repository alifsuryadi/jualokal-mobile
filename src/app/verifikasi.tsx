import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextInputInstance } from 'react-native';

import { Body, Button, Helper, Notice, Screen, ScreenTitle, TextField } from '@/components/ui';
import { errorCode } from '@/lib/member';
import { friendlyAuthError, useSession } from '@/lib/session';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Verifikasi identitas SIMULASI (sama dengan web). Tidak meminta nomor KTP, foto,
 * atau selfie. Hanya nama depan dan inisial nama belakang yang disimpan dan
 * ditampilkan sebagai identitas publik (ADR 0014).
 */
export default function Verifikasi() {
  const { verify, signOut, member } = useSession();
  const { colors } = useTheme();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lastRef = useRef<TextInputInstance>(null);

  const firstName = first.trim();
  const lastName = last.trim();
  const valid = firstName.length > 0 && firstName.length <= 50 && lastName.length <= 100;
  const preview = firstName ? (lastName ? `${firstName} ${lastName.charAt(0).toUpperCase()}.` : firstName) : null;

  async function submit() {
    if (!valid || busy) return;
    setError(null);
    setBusy(true);
    try {
      await verify(firstName, lastName || null);
    } catch (e) {
      setError(
        errorCode(e) === 'functions/invalid-argument'
          ? 'Nama depan wajib diisi, maksimal 50 huruf.'
          : friendlyAuthError(e),
      );
      setBusy(false);
    }
  }

  return (
    <Screen
      actions={
        <>
          <Button label="Selesaikan verifikasi" onPress={submit} disabled={!valid} loading={busy} />
          <Button variant="text" label="Keluar dan pakai akun lain" onPress={signOut} />
        </>
      }
    >
      <ScreenTitle>Verifikasi identitas</ScreenTitle>
      <Body muted>
        Jualokal hanya untuk anggota terverifikasi. Tetangga melihat nama depan dan inisial nama
        belakangmu, tidak pernah nama lengkap.
      </Body>

      <Notice tone="info">
        Ini verifikasi simulasi untuk masa uji. Tidak ada KTP, foto, atau selfie yang diminta.
      </Notice>

      {error ? <Notice>{error}</Notice> : null}

      <TextField
        label="Nama depan"
        value={first}
        onChangeText={setFirst}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
        maxLength={50}
        returnKeyType="next"
        onSubmitEditing={() => lastRef.current?.focus()}
      />
      <TextField
        ref={lastRef}
        label="Nama belakang (opsional)"
        value={last}
        onChangeText={setLast}
        autoComplete="family-name"
        textContentType="familyName"
        autoCapitalize="words"
        maxLength={100}
        returnKeyType="go"
        onSubmitEditing={submit}
        hint="Hanya huruf pertamanya yang disimpan."
      />

      <View style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <Helper>Tetangga akan melihatmu sebagai</Helper>
        <Text style={[typography.navTitle, { color: preview ? colors.ink : colors.muted }]}>
          {preview ?? 'Isi nama depan dulu'}
        </Text>
        {member?.email ? <Helper>Akun: {member.email}</Helper> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { borderWidth: 1, borderRadius: radius.card, padding: spacing.gutter, gap: spacing.hair },
});
