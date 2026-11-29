import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatPriceFull } from '@/components/beranda/ItemCard';
import { ListingImage } from '@/components/ListingImage';
import { Button, Helper, Notice, Screen, ScreenTitle, TextField } from '@/components/ui';
import { checkMessage } from '@/domain/chat';
import { conditionLabel } from '@/domain/discovery';
import { checkMismatchNote, MISMATCH_NOTE_MAX, MISMATCH_REASONS, type MismatchReason } from '@/domain/handover';
import { fetchListingPhoto } from '@/lib/selling';
import { claimMismatch, confirmAsBuyer, watchTransaction, type Transaction } from '@/lib/transaction';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Periksa barang (pembeli, setelah keduanya hadir di titik): cocokkan barang di tangan dengan
 * Purchase Snapshot, lalu terima barang atau ajukan klaim barang tidak sesuai. Klaim tidak
 * mengambil barang: penjual tetap memegangnya sampai klaim dijawab.
 */

export default function PeriksaBarang() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors, scheme } = useTheme();
  const [tx, setTx] = useState<Transaction | null | 'loading' | 'failed'>('loading');
  const [mode, setMode] = useState<'check' | 'claim'>('check');
  const [reason, setReason] = useState<MismatchReason | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      watchTransaction(
        orderId,
        (value) => setTx(value),
        () => setTx('failed'),
      ),
    [orderId],
  );

  if (tx === 'loading' || tx === 'failed' || tx === null) {
    return (
      <Screen onBack={() => router.back()}>
        <ScreenTitle>Periksa barang</ScreenTitle>
        {tx === 'loading' ? (
          <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat pesanan" />
        ) : (
          <Notice>Pesanan belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
        )}
      </Screen>
    );
  }

  // Sama dengan tahap 'inspect' di handoverStage, tanpa perlu jam (keduanya sudah hadir).
  const canAct =
    tx.role === 'buyer' && tx.status === 'paid' && tx.buyerPresent && tx.sellerPresent && !tx.buyerConfirmed;

  function accept() {
    Alert.alert(
      'Terima barang ini?',
      'Setelah diterima, klaim barang tidak sesuai tidak bisa diajukan lagi. Uang diteruskan ke penjual setelah dia menyatakan barang diserahkan.',
      [
        { text: 'Periksa lagi', style: 'cancel' },
        {
          text: 'Terima barang',
          onPress: async () => {
            setBusy(true);
            setError(null);
            try {
              await confirmAsBuyer(orderId);
              router.back();
            } catch {
              setError('Konfirmasi belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.');
              setBusy(false);
            }
          },
        },
      ],
    );
  }

  async function submitClaim() {
    if (!reason) return;
    const checked = checkMismatchNote(note);
    if (!checked.ok) {
      setNoteError(checked.error);
      return;
    }
    if (!checkMessage(checked.note).ok) {
      setNoteError('Hapus nomor HP, rekening, link, atau alamat dari penjelasan.');
      return;
    }
    setNoteError(null);
    setBusy(true);
    setError(null);
    try {
      await claimMismatch(orderId, reason, checked.note);
      router.back();
    } catch {
      setError('Klaim belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.');
      setBusy(false);
    }
  }

  const legacy = tx.defects === undefined;
  const rows: { label: string; value: string }[] = [
    { label: 'Kondisi', value: conditionLabel(tx.condition) || tx.condition },
    ...(legacy
      ? []
      : [
          {
            label: 'Cacat',
            value: tx.defects ?? 'Tidak ada yang disebut penjual',
          },
          { label: 'Kelengkapan', value: tx.included ?? 'Tidak disebut' },
          { label: 'Ukuran', value: tx.size ?? 'Tidak disebut' },
        ]),
    { label: 'Harga barang', value: formatPriceFull(tx.priceIdr) },
  ];

  const selectedBg = scheme === 'dark' ? colors.lime : colors.shell;
  const selectedText = scheme === 'dark' ? colors.onLime : colors.onShell;

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        !canAct ? null : mode === 'check' ? (
          <>
            <Button label="Barang sesuai, saya terima" onPress={accept} loading={busy} />
            <Button
              label="Ada masalah dengan barang?"
              variant="warn"
              onPress={() => setMode('claim')}
              disabled={busy}
            />
          </>
        ) : (
          <>
            <Button label="Kirim klaim" onPress={submitClaim} disabled={!reason} loading={busy} />
            <Button label="Batal, kembali memeriksa" variant="text" onPress={() => setMode('check')} disabled={busy} />
          </>
        )
      }
    >
      <ScreenTitle>{mode === 'check' ? 'Periksa barang' : 'Barang tidak sesuai'}</ScreenTitle>

      {!canAct ? (
        <Notice tone="info">
          {tx.role === 'buyer'
            ? 'Pemeriksaan sudah selesai atau belum dibuka. Kembali ke halaman transaksi.'
            : 'Hanya pembeli yang memeriksa barang.'}
        </Notice>
      ) : null}

      {mode === 'check' ? (
        <>
          <Helper>
            Cocokkan barang di tanganmu dengan catatan saat kamu membayar. Cek fisik dan fungsinya di tempat.
          </Helper>
          <SnapshotPhotos tx={tx} />
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <Text style={[typography.titleSeller, { color: colors.ink }]}>{tx.title}</Text>
            {rows.map((row, index) => (
              <View
                key={row.label}
                style={[
                  styles.row,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.line,
                  },
                ]}
              >
                <Text style={[typography.caption, styles.rowLabel, { color: colors.muted }]}>{row.label}</Text>
                <Text style={[typography.body, styles.flex, { color: colors.ink }]}>{row.value}</Text>
              </View>
            ))}
          </View>
          {legacy ? (
            <Helper>
              Pesanan ini dibuat sebelum catatan cacat dan kelengkapan ikut disimpan. Cek lewat chat bila ragu.
            </Helper>
          ) : null}
        </>
      ) : (
        <>
          <Helper>
            Penjual tetap memegang barangnya. Berubah pikiran, tidak suka, atau ukuran tidak pas padahal sesuai catatan
            bukan alasan klaim.
          </Helper>
          <Text style={[typography.labelChip, { color: colors.ink }]}>Apa yang tidak sesuai?</Text>
          <View style={styles.reasons}>
            {MISMATCH_REASONS.map((r) => {
              const selected = reason === r.id;
              return (
                <Pressable
                  key={r.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setReason(r.id)}
                  style={[
                    styles.reason,
                    {
                      backgroundColor: selected ? selectedBg : colors.surface,
                      borderColor: selected ? selectedBg : colors.lineStrong,
                    },
                  ]}
                >
                  <Text style={[typography.labelChip, { color: selected ? selectedText : colors.ink }]}>{r.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label="Jelaskan bedanya"
            value={note}
            onChangeText={(text) => {
              setNote(text);
              if (noteError) setNoteError(null);
            }}
            placeholder="Contoh: layar retak di pojok kiri, tidak disebut di catatan"
            multiline
            maxLength={MISMATCH_NOTE_MAX}
            invalid={Boolean(noteError)}
            hint={noteError ?? 'Penjual membaca penjelasan ini. Bila dia membantah, Jualokal meninjau klaimnya.'}
          />
        </>
      )}

      {error ? <Notice>{error}</Notice> : null}
    </Screen>
  );
}

/** Foto snapshot: foto asli dari `listing_photos`, atau sketsa untuk data seed. */
function SnapshotPhotos({ tx }: { tx: Transaction }) {
  const { colors } = useTheme();
  const count = tx.photoCount > 0 ? tx.photoCount : Math.max(1, tx.photoKeys.length);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.photoStrip}
      contentContainerStyle={styles.photos}
    >
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          accessible
          accessibilityLabel={`Foto ${index + 1} dari ${count}`}
          style={[
            styles.photo,
            {
              backgroundColor: index % 2 === 1 ? colors.photoAlt : colors.photo,
            },
          ]}
        >
          {tx.photoCount > 0 ? (
            <SnapshotPhoto listingId={tx.id} index={index} thumb={index === 0 ? tx.thumb : null} />
          ) : (
            <ListingImage thumb={index === 0 ? tx.thumb : null} photoKeys={tx.photoKeys.slice(index)} />
          )}
        </View>
      ))}
    </ScrollView>
  );
}

function SnapshotPhoto({ listingId, index, thumb }: { listingId: string; index: number; thumb: string | null }) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    fetchListingPhoto(listingId, index)
      .then((value) => active && setUri(value))
      .catch(() => undefined)
      .finally(() => active && setDone(true));
    return () => {
      active = false;
    };
  }, [listingId, index]);

  const shown = uri ?? (thumb ? `data:image/jpeg;base64,${thumb}` : null);
  return (
    <>
      {shown ? <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      {!done && !shown ? <ActivityIndicator color={colors.muted} /> : null}
    </>
  );
}

const PHOTO = 148;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Tinggi tetap: ScrollView horizontal di dalam ScrollView vertikal bisa ikut memanjang.
  photoStrip: { height: PHOTO, flexGrow: 0 },
  photos: { gap: spacing.tight },
  photo: {
    width: PHOTO,
    height: PHOTO,
    borderRadius: radius.bed,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.gutter,
    gap: spacing.tight,
  },
  row: { flexDirection: 'row', gap: spacing.snug, paddingTop: spacing.tight },
  rowLabel: { width: 104, paddingTop: 2 },
  reasons: { gap: spacing.tight },
  reason: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: radius.cell,
    borderWidth: 1,
    justifyContent: 'center',
  },
});
