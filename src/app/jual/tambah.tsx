import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Helper, Notice, Screen, ScreenTitle, TextField } from '@/components/ui';
import { CATEGORIES, CONDITIONS } from '@/domain/discovery';
import {
  formatPriceInput,
  parsePriceInput,
  PHOTO_MAX,
  PHOTO_MIN,
  SLOT_LIMIT,
  validateListingDraft,
  type DraftErrors,
} from '@/domain/selling';
import { preparePhoto, type PreparedPhoto } from '@/lib/photos';
import { fetchMyLapak, publishListing, type MyLapak } from '@/lib/selling';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Tambah barang (MOBILE_PLAN §4.15): 3–5 foto, nama, kategori, kondisi, harga, dan
 * keterangan cacat/kelengkapan/ukuran. Foto dikecilkan di HP lalu disimpan di Firestore
 * bersama listing dan counter slot dalam satu batch.
 */

export default function TambahBarang() {
  const { colors, scheme } = useTheme();
  const [lapak, setLapak] = useState<MyLapak | null | 'loading' | 'failed'>('loading');
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [processing, setProcessing] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [condition, setCondition] = useState<string | null>(null);
  const [priceText, setPriceText] = useState('');
  const [defects, setDefects] = useState('');
  const [included, setIncluded] = useState('');
  const [size, setSize] = useState('');
  const [errors, setErrors] = useState<DraftErrors>({});
  const [progress, setProgress] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchMyLapak()
      .then((value) => active && setLapak(value))
      .catch(() => active && setLapak('failed'));
    return () => {
      active = false;
    };
  }, []);

  const busy = progress !== null || processing !== null;
  const remaining = PHOTO_MAX - photos.length;

  /** Foto langsung dikecilkan begitu dipilih (lihat encodePhoto); yang gagal dilewati. */
  async function addAssets(assets: ImagePicker.ImagePickerAsset[]) {
    setSubmitError(null);
    let failed = 0;
    for (let i = 0; i < assets.length; i++) {
      setProcessing(`Memproses foto ${i + 1} dari ${assets.length}…`);
      try {
        const encoded = await preparePhoto({ uri: assets[i].uri, width: assets[i].width, height: assets[i].height });
        setPhotos((prev) => [...prev, encoded].slice(0, PHOTO_MAX));
      } catch (error) {
        if (__DEV__) console.warn('Foto gagal diproses:', error);
        failed++;
      }
    }
    setProcessing(null);
    setErrors((prev) => ({ ...prev, photos: undefined }));
    if (failed > 0) setSubmitError(`${failed} foto tidak bisa dipakai. Coba foto lain.`);
  }

  async function pickFromLibrary() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      orderedSelection: true,
      quality: 1,
    });
    if (!result.canceled) await addAssets(result.assets);
  }

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setSubmitError('Izin kamera ditolak. Kamu tetap bisa memilih foto dari galeri.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 1 });
    if (!result.canceled) await addAssets(result.assets);
  }

  async function submit() {
    if (busy || lapak === null || lapak === 'loading' || lapak === 'failed') return;
    setSubmitError(null);
    const checked = validateListingDraft({
      title,
      category,
      condition,
      priceText,
      defects,
      included,
      size,
      photoCount: photos.length,
    });
    if (!checked.ok) {
      setErrors(checked.errors);
      setSubmitError('Masih ada yang perlu dilengkapi.');
      return;
    }
    setErrors({});
    try {
      setProgress('Memasang barang…');
      await publishListing({
        lapak,
        listing: checked.value,
        photos: photos.map((p) => ({ data: p.data })),
        thumb: photos[0].preview,
      });
      router.back();
    } catch (error) {
      if (__DEV__) console.warn('Pasang barang gagal:', error);
      const message = error instanceof Error ? error.message : '';
      setSubmitError(
        message.startsWith('Foto')
          ? `${message} Coba foto lain.`
          : 'Barang belum bisa dipasang. Pastikan HP terhubung ke server, lalu coba lagi.',
      );
      setProgress(null);
    }
  }

  if (lapak === 'loading' || lapak === 'failed' || lapak === null || lapak.activeListingCount >= SLOT_LIMIT) {
    const message =
      lapak === 'loading'
        ? 'Memuat lapakmu…'
        : lapak === 'failed'
          ? 'Lapakmu belum bisa dimuat. Pastikan HP terhubung ke server.'
          : lapak === null
            ? 'Buka lapak dulu sebelum menambah barang.'
            : `Kelima slot sudah terpakai. Tarik salah satu barang dari etalase untuk memasang yang baru.`;
    return (
      <Screen actions={<Button label="Kembali" variant="secondary" onPress={() => router.back()} />}>
        <ScreenTitle>Tambah barang</ScreenTitle>
        <Text style={[typography.body, { color: colors.muted }]}>{message}</Text>
      </Screen>
    );
  }

  const selectedBg = scheme === 'dark' ? colors.lime : colors.shell;
  const selectedText = scheme === 'dark' ? colors.onLime : colors.onShell;

  const chips = (
    options: readonly { id: string; label: string }[],
    value: string | null,
    onChange: (id: string) => void,
  ) => (
    <View style={styles.chips}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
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
            <Text style={[typography.labelChip, { color: selected ? selectedText : colors.ink }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Screen
      actions={
        <>
          <Button
            label={progress ?? 'Pasang barang'}
            onPress={submit}
            loading={progress !== null}
            disabled={processing !== null}
          />
          <Helper center>
            Memakai 1 slot ({lapak.activeListingCount + 1} dari {SLOT_LIMIT}). Pembeli melihat band jarak, bukan
            alamatmu.
          </Helper>
        </>
      }
    >
      <ScreenTitle>Tambah barang</ScreenTitle>

      <View style={styles.section}>
        <Text style={[typography.labelChip, { color: colors.ink }]}>
          Foto ({photos.length}/{PHOTO_MAX})
        </Text>
        <View style={styles.photos}>
          {photos.map((photo, index) => (
            <View key={`${index}-${photo.preview.length}`} style={[styles.photo, { backgroundColor: colors.photo }]}>
              <Image
                source={{ uri: `data:image/jpeg;base64,${photo.preview}` }}
                style={styles.photoImage}
                accessibilityLabel={`Foto ${index + 1}`}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Hapus foto ${index + 1}`}
                onPress={() => setPhotos((prev) => prev.filter((_, i) => i !== index))}
                hitSlop={8}
                style={[styles.remove, { backgroundColor: colors.surface }]}
              >
                <Text style={[styles.removeText, { color: colors.ink }]}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
        {remaining > 0 ? (
          <View style={styles.photoActions}>
            <Button
              label={processing ?? 'Pilih dari galeri'}
              variant="secondary"
              onPress={pickFromLibrary}
              disabled={busy}
              loading={processing !== null}
            />
            <Button label="Ambil dengan kamera" variant="text" onPress={takePhoto} disabled={busy} />
          </View>
        ) : null}
        <Helper>
          {errors.photos ??
            `Minimal ${PHOTO_MIN} foto: tampak depan, belakang, dan cacat kalau ada. Foto pertama jadi sampul.`}
        </Helper>
      </View>

      <TextField
        label="Nama barang"
        value={title}
        onChangeText={setTitle}
        placeholder="Contoh: Kamera saku film"
        maxLength={80}
        invalid={Boolean(errors.title)}
        hint={errors.title}
      />

      <View style={styles.section}>
        <Text style={[typography.labelChip, { color: colors.ink }]}>Kategori</Text>
        {chips(CATEGORIES, category, setCategory)}
        {errors.category ? <Helper>{errors.category}</Helper> : null}
      </View>

      <View style={styles.section}>
        <Text style={[typography.labelChip, { color: colors.ink }]}>Kondisi</Text>
        {chips(CONDITIONS, condition, setCondition)}
        {errors.condition ? <Helper>{errors.condition}</Helper> : null}
      </View>

      <TextField
        label="Harga (Rp)"
        value={priceText}
        onChangeText={(text) => setPriceText(formatPriceInput(parsePriceInput(text)))}
        keyboardType="number-pad"
        placeholder="120.000"
        invalid={Boolean(errors.price)}
        hint={errors.price ?? 'Harga pas, tanpa tawar-menawar.'}
      />

      <TextField
        label="Cacat (opsional)"
        value={defects}
        onChangeText={setDefects}
        placeholder="Contoh: goresan halus di sisi kiri"
        multiline
        maxLength={300}
        style={styles.multiline}
        invalid={Boolean(errors.defects)}
        hint={errors.defects ?? 'Jujur soal cacat mengurangi klaim saat serah terima.'}
      />
      <TextField
        label="Kelengkapan (opsional)"
        value={included}
        onChangeText={setIncluded}
        placeholder="Contoh: dus, charger"
        multiline
        maxLength={300}
        style={styles.multiline}
        invalid={Boolean(errors.included)}
        hint={errors.included}
      />
      <TextField
        label="Ukuran (opsional)"
        value={size}
        onChangeText={setSize}
        placeholder="Contoh: M, lingkar dada 92 cm"
        maxLength={120}
        invalid={Boolean(errors.size)}
        hint={errors.size}
      />

      {submitError ? <Notice>{submitError}</Notice> : null}
      <View style={styles.privacy}>
        <Icon name="lock" color={colors.muted} size={18} />
        <Text style={[typography.caption, styles.privacyText, { color: colors.muted }]}>
          Jangan tulis nomor HP, alamat, atau rekening. Semua obrolan dan pembayaran lewat Jualokal.
        </Text>
      </View>
    </Screen>
  );
}

const PHOTO_SIZE = 96;

const styles = StyleSheet.create({
  section: { gap: spacing.tight },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tight },
  photo: { width: PHOTO_SIZE, height: PHOTO_SIZE, borderRadius: radius.thumb, overflow: 'hidden' },
  photoImage: { width: '100%', height: '100%' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { fontSize: 18, lineHeight: 20, fontWeight: '600' },
  photoActions: { gap: spacing.hair },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tight },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.cell,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiline: { height: undefined, minHeight: 96, borderRadius: radius.card, paddingTop: 14, textAlignVertical: 'top' },
  privacy: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  privacyText: { flex: 1 },
});
