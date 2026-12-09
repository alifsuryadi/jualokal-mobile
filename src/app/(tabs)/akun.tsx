import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { TabScreen } from '@/components/TabScreen';
import { Button, Helper, Notice } from '@/components/ui';
import { formatDeadline } from '@/domain/checkout';
import { sellerInitials } from '@/domain/discovery';
import type { StrikeStatus } from '@/domain/ending';
import { tierBenefits, tierRemainingCopy, TIERS, type MemberStats } from '@/domain/tier';
import { publicName } from '@/lib/member';
import { useSession } from '@/lib/session';
import { setThemeChoice, useThemeChoice, type ThemeChoice } from '@/lib/themePreference';
import { fetchMyTier, settleMyOrders, type MyTier } from '@/lib/tier';
import { radius, spacing, touch, typography, useTheme } from '@/theme';

/**
 * Akun: identitas publik, tangga tier (prototipe "Akun dan tier": rung saat ini lime wash,
 * rung berikutnya dengan progres, rung terkunci), lalu fakta akun. Tier dihitung dari serah
 * terima yang selesai dengan orang berbeda; pesanan yang sudah berakhir di-settle dulu.
 */

type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; tier: MyTier };

export default function AkunScreen() {
  const { member, signOut } = useSession();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    try {
      await settleMyOrders().catch(() => 0);
      setState({ kind: 'ready', tier: await fetchMyTier() });
    } catch {
      setState({ kind: 'failed' });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!member) return null;
  const name = publicName(member) ?? '';

  async function handleSignOut() {
    setBusy(true);
    await signOut();
  }

  const tier = state.kind === 'ready' ? state.tier : null;
  const rows: [string, string][] = [
    // "Identitas", bukan "Status": tier Verified adalah hal lain (jumlah serah terima).
    ['Identitas', member.identityVerified ? 'Terverifikasi (simulasi)' : 'Belum terverifikasi'],
    ...(tier
      ? ([
          ['Serah terima selesai', `${tier.stats.handovers} dengan ${tier.stats.partners} orang`],
          ['Pembelian berjalan', `${tier.activePurchaseCount} dari ${tier.purchaseLimit}`],
          ...(tier.lapak ? [['Slot barang', `${tier.lapak.activeListingCount} dari ${tier.lapak.slotQuota}`]] : []),
        ] as [string, string][])
      : []),
    ['Email', member.email],
  ];

  return (
    <TabScreen title="Akun">
      <View style={styles.content}>
        <View style={styles.person}>
          <View style={[styles.avatar, { backgroundColor: colors.bed, borderColor: colors.line }]}>
            <Text style={[typography.navTitle, { color: colors.ink }]}>{sellerInitials(name)}</Text>
          </View>
          <View style={styles.personText}>
            <Text style={[typography.headlinePerson, { color: colors.ink }]}>{name}</Text>
            <Helper>Nama yang dilihat tetangga</Helper>
          </View>
        </View>

        {state.kind === 'loading' ? <ActivityIndicator color={colors.muted} accessibilityLabel="Memuat tier" /> : null}
        {state.kind === 'failed' ? (
          <View style={styles.block}>
            <Notice>Tier belum bisa dimuat. Pastikan HP terhubung ke server, lalu coba lagi.</Notice>
            <Button label="Coba lagi" variant="secondary" onPress={load} />
          </View>
        ) : null}
        {tier ? (
          <>
            <Text accessibilityRole="header" style={[typography.titleSection, { color: colors.ink }]}>
              Kamu di tier {tier.tier.label}
            </Text>
            <StrikeNotice strike={tier.strike} />
            <TierLadder stats={tier.stats} />
          </>
        ) : null}

        <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          {rows.map(([label, value], i) => (
            <View
              key={label}
              style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}
            >
              <Text style={[typography.body, { color: colors.muted }]}>{label}</Text>
              <Text style={[typography.body, styles.value, { color: colors.ink }]} numberOfLines={1}>
                {value}
              </Text>
            </View>
          ))}
        </View>

        <ThemePicker />

        <Helper>Profil lengkap, laporan keamanan, dan pengaturan bahasa menyusul.</Helper>

        <Button variant="secondary" label="Keluar" onPress={handleSignOut} loading={busy} />
      </View>
    </TabScreen>
  );
}

/**
 * Strike keandalan milikku. Profil hanya bisa dibaca pemiliknya; tiket pesanan hanya menyebut
 * strike ke pihak yang kena. Tidak tampil di profil publik.
 * Tidak tampil bila tidak ada strike aktif.
 */
function StrikeNotice({ strike }: { strike: StrikeStatus }) {
  const { colors } = useTheme();
  if (!strike.suspended && !strike.active && !strike.pending) return null;
  const [title, body] =
    strike.suspended && strike.suspendedUntilMs !== null
      ? [
          'Beli dan jual dibekukan',
          `Sampai ${formatDeadline(strike.suspendedUntilMs)}, karena 2 strike keandalan dalam 30 hari. Pesanan yang sudah berjalan tetap bisa diselesaikan.`,
        ]
      : strike.active && strike.activeUntilMs !== null
        ? [
            'Strike keandalan aktif',
            `Sampai ${formatDeadline(strike.activeUntilMs)}, kamu boleh punya 1 pembelian berjalan sekaligus. Strike lagi sebelum itu membekukan beli dan jual selama 7 hari. Strike tidak tampil di profil publikmu.`,
          ]
        : ['Strike keandalan belum tercatat', 'Buka layar ini lagi saat HP terhubung ke server.'];
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${body}`}
      style={[styles.strike, { backgroundColor: colors.warnBg, borderColor: colors.warnLine }]}
    >
      <Icon name="alert" color={colors.warnInk} size={20} />
      <View style={styles.flex}>
        <Text style={[typography.navTitle, { color: colors.warnInk }]}>{title}</Text>
        <Text style={[typography.caption, { color: colors.warnInk }]}>{body}</Text>
      </View>
    </View>
  );
}

const THEME_OPTIONS: { id: ThemeChoice; label: string }[] = [
  { id: 'system', label: 'Ikuti sistem' },
  { id: 'light', label: 'Terang' },
  { id: 'dark', label: 'Gelap' },
];

/** Pilihan tampilan: ikut sistem, selalu terang, atau selalu gelap (disimpan di HP ini). */
function ThemePicker() {
  const { colors } = useTheme();
  const choice = useThemeChoice();
  return (
    <View style={styles.block}>
      <Text accessibilityRole="header" style={[typography.titleSection, { color: colors.ink }]}>
        Tampilan
      </Text>
      <View accessibilityRole="radiogroup" style={styles.themeRow}>
        {THEME_OPTIONS.map((option) => {
          const selected = option.id === choice;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => void setThemeChoice(option.id)}
              style={[
                styles.themeChip,
                {
                  backgroundColor: selected ? colors.selected : colors.surface,
                  borderColor: selected ? colors.selectedLine : colors.lineStrong,
                },
              ]}
            >
              <Text style={[typography.labelChip, { color: selected ? colors.onSelected : colors.ink }]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Helper>Ikuti sistem memakai pengaturan terang atau gelap HP-mu.</Helper>
    </View>
  );
}

/** Tier Ladder (prototipe): tiap rung = satu tier; yang saat ini lime wash, berikutnya dengan progres. */
function TierLadder({ stats }: { stats: MemberStats }) {
  const { colors, scheme } = useTheme();
  // Progres = sesuatu yang "live": lime di mode gelap (shell gelap lebih redup dari jalurnya).
  const fill = scheme === 'dark' ? colors.lime : colors.shell;
  const currentIndex = TIERS.reduce(
    (found, t, i) => (stats.handovers >= t.minHandovers && stats.partners >= t.minPartners ? i : found),
    0,
  );
  return (
    <View style={[styles.ladder, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      {TIERS.map((t, i) => {
        const kind = i < currentIndex ? 'done' : i === currentIndex ? 'current' : i === currentIndex + 1 ? 'next' : 'locked';
        const progress =
          (Math.min(stats.handovers, t.minHandovers) + Math.min(stats.partners, t.minPartners)) /
          Math.max(1, t.minHandovers + t.minPartners);
        return (
          <View
            key={t.id}
            style={[
              styles.rung,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
              kind === 'current' && { backgroundColor: colors.limeSoft },
            ]}
          >
            <View
              style={[
                styles.badge,
                kind === 'current' || kind === 'done'
                  ? { backgroundColor: colors.shell }
                  : kind === 'next'
                    ? { backgroundColor: colors.bed, borderWidth: 1.5, borderColor: colors.lineStrong }
                    : { backgroundColor: colors.bed },
              ]}
            >
              <Icon
                name={kind === 'current' || kind === 'done' ? 'check' : kind === 'next' ? 'hand' : 'lock'}
                color={kind === 'current' || kind === 'done' ? colors.lime : kind === 'next' ? colors.ink : colors.muted}
                size={18}
              />
            </View>
            <View style={styles.rungText}>
              <View style={styles.rungHead}>
                <Text style={[styles.rungName, { color: kind === 'locked' ? colors.muted : colors.ink }]}>{t.label}</Text>
                {kind === 'current' ? (
                  <View style={[styles.youTag, { backgroundColor: colors.shell }]}>
                    <Text style={[styles.youTagText, { color: colors.lime }]}>Tier kamu</Text>
                  </View>
                ) : null}
              </View>
              {kind === 'current' ? (
                <Text style={[typography.caption, { color: colors.ink }]}>
                  Bisa {tierBenefits(t)}.
                </Text>
              ) : kind === 'done' ? (
                <Text style={[typography.caption, { color: colors.muted }]}>Sudah terlewati.</Text>
              ) : kind === 'next' ? (
                <>
                  <Text style={[typography.caption, { color: colors.muted }]}>{tierRemainingCopy(stats, t)}</Text>
                  <View
                    accessible
                    accessibilityLabel={`${stats.handovers} dari ${t.minHandovers} serah terima, ${stats.partners} dari ${t.minPartners} orang`}
                    style={[styles.progress, { backgroundColor: colors.line }]}
                  >
                    <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%`, backgroundColor: fill }]} />
                  </View>
                  <Text style={[typography.caption, { color: colors.muted }]}>Membuka: {tierBenefits(t)}.</Text>
                </>
              ) : (
                <Text style={[typography.caption, { color: colors.muted }]}>
                  Setelah {t.minHandovers} serah terima dengan {t.minPartners} orang berbeda. Membuka: {tierBenefits(t)}.
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.gutter, gap: spacing.gutter },
  block: { gap: spacing.snug },
  flex: { flex: 1 },
  strike: {
    flexDirection: 'row',
    gap: spacing.snug,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.snug,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.snug, marginTop: spacing.tight },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personText: { flex: 1, gap: 2 },
  ladder: { borderRadius: radius.panel, borderWidth: 1, overflow: 'hidden' },
  rung: { flexDirection: 'row', gap: spacing.snug, paddingVertical: 14, paddingHorizontal: spacing.gutter },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rungText: { flex: 1, gap: 2 },
  rungHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rungName: { fontSize: 17, fontWeight: '600' },
  youTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  youTagText: { fontSize: 12, fontWeight: '600' },
  progress: { height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 6 },
  progressFill: { height: '100%' },
  list: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  row: {
    minHeight: touch.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.snug,
  },
  value: { flexShrink: 1, textAlign: 'right' },
  themeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tight },
  themeChip: {
    minHeight: touch.min,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
