import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextInputInstance } from 'react-native';

import { Body, Button, Helper, Notice, Screen, ScreenTitle, TextField } from '@/components/ui';
import { USES_EMULATOR } from '@/lib/firebase';
import { friendlyAuthError, useSession } from '@/lib/session';
import { spacing, typography, useTheme } from '@/theme';

/**
 * Form masuk dan daftar (email + kata sandi), akun yang sama dengan web. Layar Masuk punya
 * tautan lupa kata sandi.
 * Masuk dengan Google menyusul setelah ada project Firebase hosted (butuh dev build).
 */
export function AuthForm({ mode }: { mode: 'masuk' | 'daftar' }) {
  const { signIn, register } = useSession();
  const { colors, scheme } = useTheme();
  const isRegister = mode === 'daftar';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const filled = email.trim() !== '' && password !== '' && (!isRegister || confirm !== '');

  async function submit() {
    if (!filled || busy) return;
    if (isRegister && password.length < 6) return setError('Kata sandi minimal 6 karakter.');
    if (isRegister && password !== confirm) return setError('Kedua kata sandi belum sama.');
    setError(null);
    setBusy(true);
    try {
      await (isRegister ? register(email, password) : signIn(email, password));
    } catch (e) {
      setError(friendlyAuthError(e));
      setBusy(false);
    }
  }

  const linkColor = scheme === 'dark' ? colors.lime : colors.shell;

  return (
    <Screen
      actions={
        <>
          <Button label={isRegister ? 'Buat akun' : 'Masuk'} onPress={submit} disabled={!filled} loading={busy} />
          {/* Klaim "akun sama dengan web" hanya benar saat app dan web memakai emulator yang sama. */}
          {isRegister ? (
            <Helper center>Setelah daftar, kamu akan diminta verifikasi identitas.</Helper>
          ) : USES_EMULATOR ? (
            <Helper center>Akunmu sama dengan akun di website Jualokal.</Helper>
          ) : null}
        </>
      }
    >
      <ScreenTitle>{isRegister ? 'Daftar' : 'Masuk'}</ScreenTitle>
      <Body muted>
        {isRegister
          ? USES_EMULATOR
            ? 'Buat akun dengan email. Akun yang sama bisa dipakai di website Jualokal.'
            : 'Buat akun dengan email.'
          : 'Masuk dengan email dan kata sandi akunmu.'}
      </Body>

      {error ? <Notice>{error}</Notice> : null}

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType={isRegister ? 'username' : 'emailAddress'}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder="nama@email.com"
      />
      <TextField
        ref={passwordRef}
        label="Kata sandi"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={isRegister ? 'new-password' : 'current-password'}
        textContentType={isRegister ? 'newPassword' : 'password'}
        returnKeyType={isRegister ? 'next' : 'go'}
        onSubmitEditing={() => (isRegister ? confirmRef.current?.focus() : submit())}
        hint={isRegister ? 'Minimal 6 karakter.' : undefined}
      />
      {isRegister ? null : (
        <Link
          href={{ pathname: '/lupa-sandi', params: email.trim() ? { email: email.trim() } : {} }}
          style={[typography.body, styles.link, styles.forgot, { color: linkColor }]}
        >
          Lupa kata sandi?
        </Link>
      )}
      {isRegister ? (
        <TextField
          ref={confirmRef}
          label="Ulangi kata sandi"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
      ) : null}

      <View style={styles.switchRow}>
        <Text style={[typography.body, { color: colors.muted }]}>
          {isRegister ? 'Sudah punya akun?' : 'Belum punya akun?'}
        </Text>
        <Link href={isRegister ? '/masuk' : '/daftar'} replace style={[typography.body, styles.link, { color: linkColor }]}>
          {isRegister ? 'Masuk' : 'Daftar'}
        </Link>
      </View>

      <View style={styles.google}>
        <Button variant="secondary" label="Lanjut dengan Google" disabled />
        <Helper center>Masuk dengan Google menyusul. Untuk sekarang pakai email.</Helper>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  link: { fontWeight: '600', paddingVertical: 10 },
  forgot: { alignSelf: 'flex-start', marginTop: -spacing.tight },
  google: { gap: spacing.tight, marginTop: spacing.tight },
});
