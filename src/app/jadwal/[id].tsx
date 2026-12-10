import { Camera, Map as MapLibreMap, type CameraRef, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { MapAttribution } from '@/components/MapAttribution';
import { MeetingPin } from '@/components/MeetingPointMap';
import { CheckRow, SlotPicker } from '@/components/SlotPicker';
import { ActionBar, BackButton, Button, Helper, Notice, TextField } from '@/components/ui';
import { formatDeadline } from '@/domain/checkout';
import { distanceKm, type LatLng } from '@/domain/discovery';
import { placePointName, placeSubtitle, PLACE_QUERY_MIN, withinPlaceRange, type Place } from '@/domain/place';
import {
  checkProposalWindows,
  formatWindow,
  MAX_WINDOWS,
  MIN_WINDOWS,
  needsWellLitPoint,
  proposalDeadlineMs,
  slotOptions,
} from '@/domain/schedule';
import { loadBaseStyle, themedStyle } from '@/lib/mapStyle';
import { usePlatformMapStyle } from '@/lib/platformMapStyle';
import { searchPlaces } from '@/lib/placeSearch';
import { fetchLapakArea, proposeSchedule, watchTransaction, type Transaction } from '@/lib/transaction';
import { radius, spacing, touch, typography, useTheme } from '@/theme';

/**
 * Usul jadwal serah terima (penjual, sekali): titik umum dalam 2 km dari area lapak + nama
 * tempat, lalu 2–6 jendela 30 menit (07.00–22.00 WIB, selesai dalam 7 hari setelah bayar),
 * paling lambat 4 jam setelah pembayaran. Jendela mulai 18.00 butuh konfirmasi titik terang.
 * Pembeli memilih salah satu (src/domain/schedule.ts). Peta dibuka di pusat area publik
 * lapak, BUKAN di GPS penjual, supaya rumah penjual tidak terkirim ke pembeli tanpa sengaja.
 * Pusat area itu bukan tempat bertemu, jadi usulan pertama baru bisa dikirim setelah peta digeser
 * atau setelah memilih tempat dari pencarian (Photon/OSM, dibatasi di sekitar area lapak).
 */

/** Geseran minimum dari pusat area lapak agar dianggap memilih titik sendiri. */
const MIN_MOVE_KM = 0.03;

/** Jeda ketikan sebelum mencari, supaya tidak membanjiri layanan geocoder gratis. */
const SEARCH_DEBOUNCE_MS = 400;

type SearchState =
  { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; query: string; places: Place[] } | { kind: 'failed' };

export default function AturJadwal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [start, setStart] = useState<LatLng | null>(null);
  // true kalau peta dibuka di pusat area lapak (belum ada titik usulan sebelumnya).
  const [fromArea, setFromArea] = useState(false);
  const [center, setCenter] = useState<LatLng | null>(null);
  // Titik area publik lapak: pusat dan batas pencarian tempat (sama dengan acuan rules).
  const [area, setArea] = useState<LatLng | null>(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' });
  // true setelah memilih hasil pencarian: titik itu pilihan sendiri walau dekat pusat area.
  const [picked, setPicked] = useState(false);
  const cameraRef = useRef<CameraRef>(null);
  const [base, setBase] = useState<StyleSpecification | null>(null);
  const [pointName, setPointName] = useState('');
  const [windows, setWindows] = useState<number[]>([]);
  const [wellLit, setWellLit] = useState(false);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stop = watchTransaction(
      orderId,
      (value) => {
        setNow(Date.now());
        setTx(value);
      },
      () => setError('Transaksi belum bisa dimuat.'),
    );
    loadBaseStyle()
      .then(setBase)
      .catch(() => setError('Peta belum bisa dimuat. Cek koneksi internet.'));
    // Batas usulan dan waktu yang sudah lewat ikut diperbarui selama layar terbuka.
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [orderId]);

  // Titik awal peta: titik yang sudah diusulkan, atau pusat area publik lapak.
  useEffect(() => {
    if (!tx || start) return;
    let active = true;
    const existing =
      tx.schedule.lat !== null && tx.schedule.lng !== null ? { lat: tx.schedule.lat, lng: tx.schedule.lng } : null;
    // Area lapak selalu dibaca (acuan pencarian); kalau gagal, titik usulan lama tetap bisa dipakai.
    fetchLapakArea(tx.sellerId)
      .catch((cause) => {
        if (existing) return null;
        throw cause;
      })
      .then((lapakArea) => {
        const point = existing ?? lapakArea;
        if (!active || !point) return;
        setArea(lapakArea);
        setStart(point);
        setCenter(point);
        setFromArea(!existing);
        if (tx.schedule.pointName) setPointName(tx.schedule.pointName);
      })
      .catch(() => active && setError('Area lapak belum bisa dimuat.'));
    return () => {
      active = false;
    };
  }, [tx, start]);

  const trimmedQuery = query.trim();
  const searching = Boolean(area) && trimmedQuery.length >= PLACE_QUERY_MIN;

  // Cari setelah jeda ketikan; permintaan lama dibatalkan saat kata kunci berubah.
  useEffect(() => {
    if (!area || trimmedQuery.length < PLACE_QUERY_MIN) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearch({ kind: 'loading' });
      searchPlaces(trimmedQuery, area, controller.signal)
        .then((places) => setSearch({ kind: 'done', query: trimmedQuery, places }))
        .catch(() => {
          if (!controller.signal.aborted) setSearch({ kind: 'failed' });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, area]);

  function pickPlace(place: Place) {
    Keyboard.dismiss();
    setCenter({ lat: place.lat, lng: place.lng });
    setPicked(true);
    setPointName(placePointName(place));
    setQuery('');
    setSearch({ kind: 'idle' });
    cameraRef.current?.easeTo({ center: [place.lng, place.lat], zoom: 16, duration: 600 });
  }

  const themed = useMemo(() => (base ? themedStyle(base, colors, scheme === 'dark') : null), [base, colors, scheme]);
  const mapStyle = usePlatformMapStyle(themed);
  const days = useMemo(() => (tx && now ? slotOptions(now, tx.paidAtMs) : []), [tx, now]);
  // Waktu yang sudah lewat selama layar terbuka gugur dari pilihan.
  const chosen = windows.filter((w) => w > now);
  const nameOk = pointName.trim().length >= 3;
  const moved = Boolean(start && center && distanceKm(start, center) >= MIN_MOVE_KM);
  const needsMove = fromArea && !moved && !picked;
  const tooFar = Boolean(area && center && !needsMove && !withinPlaceRange(area, center));
  const evening = chosen.some(needsWellLitPoint);
  const deadline = tx ? proposalDeadlineMs(tx.paidAtMs) : 0;
  const alreadyProposed = Boolean(tx && !['none', 'change_requested'].includes(tx.schedule.status));
  const closed = Boolean(tx && now && (alreadyProposed || now > deadline || tx.status !== 'paid'));
  const ready = Boolean(
    center && nameOk && !needsMove && !tooFar && !closed && chosen.length >= MIN_WINDOWS && (!evening || wellLit),
  );

  function toggle(startMs: number) {
    setError(null);
    setWindows((list) =>
      list.includes(startMs)
        ? list.filter((w) => w !== startMs)
        : list.length >= MAX_WINDOWS
          ? list
          : [...list, startMs].sort((a, b) => a - b),
    );
  }

  function submit() {
    if (!tx || !center || !ready || busy) return;
    const check = checkProposalWindows(chosen, Date.now(), tx.paidAtMs, wellLit);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    Alert.alert(
      'Kirim usulan jadwal?',
      `Usulan hanya bisa dikirim sekali. ${tx.buyerPublicName} memilih salah satu dari ${check.windows.length} waktu ini di ${pointName.trim()}, atau meminta satu waktu lain.`,
      [
        { text: 'Periksa lagi', style: 'cancel' },
        {
          text: 'Kirim usulan',
          onPress: async () => {
            setBusy(true);
            setError(null);
            try {
              await proposeSchedule(orderId, {
                pointName,
                lat: center.lat,
                lng: center.lng,
                wellLit: evening && wellLit,
                windowsMs: check.windows,
              });
              router.back();
            } catch {
              setError('Usulan belum terkirim. Pastikan titik dalam 2 km dari lapakmu dan waktunya masih berlaku, lalu coba lagi.');
              setBusy(false);
            }
          },
        },
      ],
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.tight }]}>
        <BackButton onPress={() => router.back()} />
        <Text accessibilityRole="header" style={[typography.title, { color: colors.ink }]}>
          Usulkan jadwal
        </Text>
        <View style={styles.searchField}>
          <TextField
            label="Cari tempat"
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              if (value.trim().length < PLACE_QUERY_MIN) setSearch({ kind: 'idle' });
            }}
            placeholder="Contoh: Indomaret Rawamangun"
            autoCorrect={false}
            returnKeyType="search"
            editable={Boolean(area)}
          />
        </View>
      </View>

      {/* Peta besar selama titik dicari atau digeser; setelah tempat dipilih dari hasil cari, peta mengecil. */}
      <View
        style={[
          styles.map,
          { height: picked && !searching && !tooFar ? 140 : 220 },
          { backgroundColor: colors.mapLand, borderColor: colors.line },
        ]}
      >
        {mapStyle && start ? (
          <MapLibreMap
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            touchRotate={false}
            touchPitch={false}
            logo={false}
            attribution={false}
            compass={false}
            onRegionDidChange={(event) => {
              const [lng, lat] = event.nativeEvent.center;
              setCenter({ lat, lng });
            }}
          >
            <Camera ref={cameraRef} initialViewState={{ center: [start.lng, start.lat], zoom: 15 }} />
          </MapLibreMap>
        ) : (
          <View style={styles.placeholder}>
            <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat peta" />
          </View>
        )}
        <View pointerEvents="none" style={styles.pinWrap}>
          <MeetingPin />
        </View>
        {(needsMove || tooFar) && mapStyle && start ? (
          <View
            pointerEvents="none"
            style={[styles.nudge, { backgroundColor: colors.surface, borderColor: colors.line }]}
          >
            <Text style={[typography.micro, { color: colors.ink }]}>
              {tooFar ? 'Terlalu jauh dari lapakmu. Pilih titik dalam 2 km.' : 'Cari tempat, atau geser peta ke tempat bertemu.'}
            </Text>
          </View>
        ) : null}
        <MapAttribution />
        {searching ? <PlaceResults state={search} onPick={pickPlace} /> : null}
      </View>

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <Helper>
          Tempat umum yang ramai, dalam 2 km dari lapakmu: minimarket, stasiun, atau kantor pos. Bukan rumah. Usulan hanya
          bisa dikirim sekali.
        </Helper>
        <TextField
          label="Nama tempat"
          value={pointName}
          onChangeText={setPointName}
          placeholder="Contoh: Indomaret Jl. Pemuda"
          maxLength={80}
          hint="Pembeli melihat nama ini dan titiknya di peta."
        />

        {closed && tx ? (
          <Notice>
            {alreadyProposed
              ? 'Jadwal untuk pesanan ini sudah diusulkan. Usulan hanya bisa dikirim sekali.'
              : `Batas usulan jadwal (4 jam setelah pembayaran) sudah lewat pada ${formatDeadline(deadline)}.`}
          </Notice>
        ) : (
          <Helper>Usulkan paling lambat {tx && now ? formatDeadline(deadline) : '…'}.</Helper>
        )}

        <Text style={[typography.navTitle, { color: colors.ink }]}>
          Pilihan waktu ({chosen.length} dari {MAX_WINDOWS})
        </Text>
        <Helper>Pilih {MIN_WINDOWS} sampai {MAX_WINDOWS} waktu. Pembeli memilih salah satunya.</Helper>
        <SlotPicker days={days} selected={chosen} onToggle={toggle} multiple max={MAX_WINDOWS} />

        {chosen.length > 0 ? (
          <View style={[styles.picked, { borderColor: colors.line, backgroundColor: colors.surface }]}>
            {chosen.map((w, i) => (
              <View
                key={w}
                style={[
                  styles.pickedRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
                ]}
              >
                <Text style={[typography.monoPrice, styles.flex, { fontSize: 15, color: colors.ink }]}>
                  {formatWindow(w)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Hapus ${formatWindow(w)}`}
                  hitSlop={8}
                  onPress={() => toggle(w)}
                  style={styles.remove}
                >
                  <Text style={[typography.labelChip, { color: colors.muted }]}>Hapus</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {evening ? (
          <CheckRow
            label="Titik ini tempat umum yang terang dan ramai di malam hari (wajib untuk waktu mulai 18.00 ke atas)."
            checked={wellLit}
            onPress={() => setWellLit((v) => !v)}
          />
        ) : null}

        {error ? <Notice>{error}</Notice> : null}
      </ScrollView>

      <ActionBar>
        <Button label="Kirim usulan jadwal" onPress={submit} disabled={!ready} loading={busy} />
        <Helper center>
          {needsMove
            ? 'Cari tempat atau geser peta dulu.'
            : tooFar
              ? 'Titik harus dalam 2 km dari area lapakmu.'
              : !nameOk
                ? 'Isi nama tempat.'
                : chosen.length < MIN_WINDOWS
                  ? `Pilih paling sedikit ${MIN_WINDOWS} waktu.`
                  : evening && !wellLit
                    ? 'Centang konfirmasi titik terang, atau hapus waktu mulai 18.00 ke atas.'
                    : `${chosen.length} pilihan waktu siap dikirim.`}
        </Helper>
      </ActionBar>
    </View>
  );
}

/** Daftar hasil menutupi peta (tetap terlihat di atas keyboard); pesan tanpa hasil hanya pita di atas peta. */
function PlaceResults({ state, onPick }: { state: SearchState; onPick: (place: Place) => void }) {
  const { colors } = useTheme();
  const message =
    state.kind === 'failed'
      ? 'Pencarian belum bisa dipakai. Cek koneksi internet, atau geser peta saja.'
      : state.kind === 'done' && state.places.length === 0
        ? `Tidak ada "${state.query}" di sekitar lapakmu. Hasil dibatasi 2 km dari area lapak. Coba nama lain, atau geser peta.`
        : null;
  return (
    <View
      style={[
        state.kind === 'done' && state.places.length > 0 ? styles.results : styles.resultsBanner,
        { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      {state.kind === 'idle' || state.kind === 'loading' ? (
        <View style={styles.resultsState}>
          <ActivityIndicator color={colors.muted} />
          <Text style={[typography.caption, { color: colors.muted }]}>Mencari tempat…</Text>
        </View>
      ) : message ? (
        <View style={styles.resultsState}>
          <Text accessibilityLiveRegion="polite" style={[typography.caption, styles.center, { color: colors.muted }]}>
            {message}
          </Text>
        </View>
      ) : state.kind === 'done' ? (
        <ScrollView keyboardShouldPersistTaps="handled">
          {state.places.map((place, i) => {
            const subtitle = placeSubtitle(place);
            return (
              <Pressable
                key={place.id}
                accessibilityRole="button"
                accessibilityLabel={subtitle ? `${place.name}, ${subtitle}` : place.name}
                accessibilityHint="Pindahkan pin ke tempat ini dan isi nama tempat"
                onPress={() => onPick(place)}
                style={({ pressed }) => [
                  styles.resultRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
                  pressed && { backgroundColor: colors.bed },
                ]}
              >
                <Icon name="pin" color={colors.muted} size={18} />
                <View style={styles.resultText}>
                  <Text style={[typography.body, { color: colors.ink }]} numberOfLines={1}>
                    {place.name}
                  </Text>
                  {subtitle ? (
                    <Text style={[typography.caption, { color: colors.muted }]} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  searchField: { alignSelf: 'stretch' },
  results: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  // Pesan kosong/gagal/memuat hanya menutup bagian atas, jadi peta tetap bisa digeser.
  resultsBanner: {
    position: 'absolute',
    top: spacing.snug,
    left: spacing.snug,
    right: spacing.snug,
    borderRadius: radius.cell,
    borderWidth: StyleSheet.hairlineWidth,
  },
  resultsState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.tight,
    padding: spacing.snug,
  },
  center: { textAlign: 'center' },
  resultRow: {
    minHeight: touch.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.snug,
    paddingHorizontal: spacing.gutter,
    paddingVertical: spacing.tight,
  },
  resultText: { flex: 1, gap: 2 },
  header: {
    paddingHorizontal: spacing.gutter,
    gap: spacing.tight,
    paddingBottom: spacing.snug,
    alignItems: 'flex-start',
  },
  map: {
    marginHorizontal: spacing.gutter,
    borderRadius: radius.panel,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginBottom: spacing.tight,
  },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pinWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudge: {
    position: 'absolute',
    top: spacing.snug,
    left: spacing.snug,
    right: spacing.snug,
    paddingHorizontal: spacing.snug,
    paddingVertical: spacing.tight,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  form: { padding: spacing.gutter, gap: spacing.snug },
  flex: { flex: 1 },
  picked: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.cell },
  pickedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.snug,
    minHeight: touch.listRow,
  },
  remove: { minHeight: touch.listRow, justifyContent: 'center', paddingHorizontal: spacing.snug },
});
