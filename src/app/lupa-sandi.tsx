import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard } from 'react-native';

import { Body, Button, Helper, Notice, Screen, ScreenTitle, TextField } from '@/components/ui';
import { USES_EMULATOR } from '@/lib/firebase';
import { friendlyAuthError, sendPasswordReset } from '@/lib/session';

/**
 * Lupa kata sandi: kirim tautan reset dari Firebase Auth ke email akun. Kata sandi baru dibuat
 * di halaman Firebase yang dibuka dari email, lalu anggota kembali ke layar Masuk.
 */
export default function LupaSandi() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filled = email.trim() !== '';

  async function send() {
    if (!filled || busy) return;
    setError(null);
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setSentTo(email.trim());
      // Tutup keyboard supaya pesan terkirim dan petunjuk di bawah field terlihat utuh.
      Keyboard.dismiss();
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        sentTo ? (
          <>
            <Button label="Kembali ke Masuk" onPress={() => router.back()} />
            <Button label="Kirim lagi" variant="text" onPress={send} loading={busy} />
          </>
        ) : (
          <Button label="Kirim tautan" onPress={send} disabled={!filled} loading={busy} />
        )
      }
    >
      <ScreenTitle>Lupa kata sandi</ScreenTitle>
      <Body muted>Masukkan email akunmu. Kami kirim tautan untuk membuat kata sandi baru.</Body>

      {error ? <Notice>{error}</Notice> : null}
      {sentTo ? (
        <Notice tone="info">
          {`Kalau ${sentTo} terdaftar, tautannya sudah dikirim. Buka email itu, ketuk tautannya, buat kata sandi baru, lalu masuk lagi di sini.`}
        </Notice>
      ) : null}

      <TextField
        label="Email"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          if (sentTo) setSentTo(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={send}
        placeholder="nama@email.com"
      />

      {sentTo ? (
        <Helper>
          {USES_EMULATOR
            ? 'Mode emulator: email tidak benar-benar dikirim. Tautannya muncul di log emulator Firebase.'
            : 'Belum masuk dalam beberapa menit? Cek folder Spam atau Promosi.'}
        </Helper>
      ) : null}
    </Screen>
  );
}
