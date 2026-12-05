import { useState } from 'react';

import { Body, Button, Helper, Notice, Screen, ScreenTitle } from '@/components/ui';
import { EMULATOR_HOST } from '@/lib/firebase';
import { useSession } from '@/lib/session';

/** Akun tersimpan di HP, tapi profil gagal dimuat karena server tidak terjangkau. */
export default function Gangguan() {
  const { retryRestore, signOut } = useSession();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    await retryRestore();
    setBusy(false);
  }

  return (
    <Screen
      actions={
        <>
          <Button label="Coba lagi" onPress={retry} loading={busy} />
          <Button variant="text" label="Keluar" onPress={signOut} disabled={busy} />
        </>
      }
    >
      <ScreenTitle>Belum bisa terhubung</ScreenTitle>
      <Body muted>
        Akunmu masih tersimpan, tapi data profil belum bisa dimuat dari server.
      </Body>
      {EMULATOR_HOST ? (
        <>
          <Notice>Pastikan HP satu Wi-Fi dengan laptop dan emulator Firebase sedang berjalan.</Notice>
          <Helper>Server: {EMULATOR_HOST}</Helper>
        </>
      ) : (
        <Notice>Pastikan HP tersambung ke internet, lalu coba lagi.</Notice>
      )}
    </Screen>
  );
}
