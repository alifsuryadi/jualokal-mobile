import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { BackButton, Notice } from '@/components/ui';
import { checkMessage, HOLD_COPY, MESSAGE_MAX, QUICK_REPLIES, type HoldReason } from '@/domain/chat';
import { finalStatusLabel } from '@/domain/handover';
import { formatWindow } from '@/domain/schedule';
import { errorCode } from '@/lib/member';
import { sendMessage, watchMessages, watchTransaction, type Message, type Transaction } from '@/lib/transaction';
import { radius, spacing, typography, useTheme } from '@/theme';

/**
 * Quick chat satu transaksi (MOBILE_PLAN §7): template pesan cepat + ketik bebas, dengan
 * filter nomor HP, rekening, link, aplikasi lain, dan alamat rumah. Pesan yang ditahan
 * dijelaskan dengan Held notice amber (DESIGN.md); tidak terkirim sama sekali.
 * Kartu jadwal di atas dibaca dari dokumen pesanan, jadi tidak bisa dipalsukan lewat chat.
 * Pesan masuk realtime hanya selama app terbuka (tanpa notifikasi push).
 */

export default function Obrolan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id);
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const insets = useSafeAreaInsets();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [held, setHeld] = useState<{ reason: HoldReason | 'server'; fragment: string } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    const stopTx = watchTransaction(orderId, setTx, () => setFailed(true));
    const stopMessages = watchMessages(orderId, setMessages, () => setFailed(true));
    return () => {
      stopTx();
      stopMessages();
    };
  }, [orderId]);

  const me = tx ? (tx.role === 'buyer' ? tx.buyerId : tx.sellerId) : '';
  const other = tx ? (tx.role === 'buyer' ? tx.sellerPublicName : tx.buyerPublicName) : '';

  async function send(text: string, fromDraft: boolean) {
    setSendError(null);
    const checked = checkMessage(text);
    if (!checked.ok) {
      setHeld({ reason: checked.reason, fragment: checked.fragment });
      return;
    }
    setHeld(null);
    if (fromDraft) setDraft('');
    try {
      await sendMessage(orderId, checked.text);
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    } catch (error) {
      if (errorCode(error) === 'permission-denied') {
        // Ditolak pengaman server: perlakukan sebagai pesan ditahan, bukan masalah koneksi.
        if (fromDraft) setDraft(checked.text);
        setHeld({ reason: 'server', fragment: '' });
      } else {
        if (fromDraft) setDraft(checked.text);
        setSendError('Pesan belum terkirim. Pastikan HP terhubung ke server, lalu coba lagi.');
      }
    }
  }

  const finalLabel = tx ? finalStatusLabel(tx.status) : null;
  const scheduleLine = finalLabel
    ? `Transaksi: ${finalLabel.charAt(0).toLowerCase()}${finalLabel.slice(1)}.`
    : tx && tx.schedule.status === 'accepted' && tx.schedule.startAtMs && tx.schedule.pointName
      ? `Jadwal disepakati: ${tx.schedule.pointName}, ${formatWindow(tx.schedule.startAtMs)}`
      : tx && tx.schedule.pointName && tx.schedule.windowsMs.length > 0
        ? `Jadwal diusulkan: ${tx.schedule.pointName}, ${tx.schedule.windowsMs.length} pilihan waktu. ${
            tx.role === 'buyer' ? 'Pilih dari halaman transaksi.' : `Menunggu ${other} memilih.`
          }`
        : 'Jadwal serah terima belum diatur. Penjual mengusulkan titik dan waktu dari halaman transaksi.';

  return (
    <KeyboardAvoidingView
      style={[styles.fill, { backgroundColor: colors.canvas }]}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'android' ? -insets.bottom : 0}
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.tight, borderBottomColor: colors.line }]}>
        <BackButton onPress={() => router.back()} />
        <Pressable
          style={styles.headerText}
          accessibilityRole="button"
          accessibilityHint="Buka detail transaksi"
          onPress={() => router.push({ pathname: '/transaksi/[id]', params: { id: orderId } })}
        >
          {/* Aturan Dua Puluh Satu: judul obrolan di bawah 21px memakai font platform 600. */}
          <Text style={[typography.navTitle, { color: colors.ink }]} numberOfLines={1}>
            {other || 'Obrolan'}
          </Text>
          <Text style={[typography.caption, { color: colors.muted }]} numberOfLines={1}>
            {tx?.title ?? ''}
          </Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={
          <View style={[styles.wash, { backgroundColor: colors.limeSoft, borderColor: colors.limeLine }]}>
            <Icon name="clock" color={colors.ink} size={18} />
            <Text style={[typography.caption, styles.flex, { color: colors.ink }]}>{scheduleLine}</Text>
          </View>
        }
        ListEmptyComponent={
          <Text style={[typography.caption, styles.empty, { color: colors.muted }]}>
            Belum ada pesan. Pakai pesan cepat di bawah, atau tulis sendiri. Nomor HP, link, dan alamat rumah tidak bisa
            dikirim.
          </Text>
        }
        renderItem={({ item }) => {
          const mine = item.senderId === me;
          return (
            <View style={[styles.bubbleRow, mine ? styles.right : styles.left]}>
              <View
                style={[
                  styles.bubble,
                  mine
                    ? { backgroundColor: colors.shell, borderBottomRightRadius: radius.bubbleTail }
                    : {
                        backgroundColor: colors.surface,
                        borderColor: colors.line,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderBottomLeftRadius: radius.bubbleTail,
                      },
                ]}
              >
                <Text style={[typography.body, { color: mine ? colors.onShell : colors.ink }]}>{item.text}</Text>
                <Text style={[typography.micro, styles.time, { color: mine ? colors.onShell : colors.muted }]}>
                  {item.pending ? 'Mengirim…' : formatTime(item.createdAtMs)}
                </Text>
              </View>
            </View>
          );
        }}
      />

      <View
        style={[
          styles.composer,
          {
            borderTopColor: colors.line,
            backgroundColor: colors.surface,
            paddingBottom: Math.max(insets.bottom, spacing.snug),
          },
        ]}
      >
        {failed ? <Notice>Obrolan belum bisa dimuat. Pastikan HP terhubung ke server.</Notice> : null}
        {held ? (
          <View
            accessibilityRole="alert"
            style={[styles.held, { backgroundColor: colors.warnBg, borderColor: colors.warnLine }]}
          >
            <Icon name="pause" color={colors.warnInk} size={18} />
            <Text style={[typography.caption, styles.flex, { color: colors.warnInk }]}>
              {held.reason === 'server'
                ? 'Pesan ini ditahan karena berisi deret angka panjang atau link. Ubah lalu kirim lagi.'
                : `${HOLD_COPY[held.reason]}${held.fragment ? ` Bagian yang ditahan: "${held.fragment}".` : ''}`}
            </Text>
          </View>
        ) : null}
        {sendError ? <Notice>{sendError}</Notice> : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.quick}
        >
          {QUICK_REPLIES.map((reply) => (
            <Pressable
              key={reply}
              accessibilityRole="button"
              onPress={() => send(reply, false)}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: colors.limeSoft, borderColor: colors.limeLine },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={[typography.labelChip, { color: colors.ink }]}>{reply}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.inputRow}>
          <TextInput
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              if (held) setHeld(null);
            }}
            placeholder="Tulis pesan"
            placeholderTextColor={colors.muted}
            maxLength={MESSAGE_MAX}
            multiline
            accessibilityLabel="Tulis pesan"
            style={[
              typography.body,
              styles.input,
              {
                color: colors.ink,
                backgroundColor: colors.canvas,
                borderColor: held ? colors.warnLine : colors.lineStrong,
                borderWidth: held ? 1.5 : 1,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kirim"
            disabled={draft.trim().length === 0}
            onPress={() => send(draft, true)}
            style={({ pressed }) => [
              styles.send,
              { backgroundColor: colors.primary, opacity: draft.trim().length === 0 ? 0.4 : 1 },
              pressed && { transform: [{ scale: 0.95 }] },
            ]}
          >
            <Icon name="send" color={dark ? colors.onPrimary : colors.lime} size={22} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.snug,
    paddingHorizontal: spacing.gutter,
    paddingBottom: spacing.snug,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1 },
  list: { padding: spacing.gutter, gap: spacing.tight },
  wash: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.snug,
    marginBottom: spacing.tight,
  },
  empty: { textAlign: 'center', paddingHorizontal: spacing.section, paddingTop: spacing.section },
  bubbleRow: { flexDirection: 'row' },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '80%', borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  time: { alignSelf: 'flex-end', opacity: 0.8 },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.tight, gap: spacing.tight },
  held: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.snug,
    marginHorizontal: spacing.gutter,
  },
  quick: { gap: spacing.tight, paddingHorizontal: spacing.gutter },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.tight, paddingHorizontal: spacing.gutter },
  input: {
    flex: 1,
    minHeight: 50,
    maxHeight: 120,
    borderRadius: 25,
    paddingHorizontal: 18,
    paddingTop: 13,
    paddingBottom: 13,
  },
  send: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
});
