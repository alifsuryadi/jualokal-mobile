import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Helper } from '@/components/ui';
import { publicName, type BuyerTier } from '@/lib/member';
import { useSession } from '@/lib/session';
import { radius, spacing, touch, typography, useTheme } from '@/theme';

/** Nama tier mengikuti web saat ini; nama baru (Basic/Verified/Trusted) belum diputuskan. */
const tierLabel: Record<BuyerTier, string> = {
  verified_buyer: 'Pembeli terverifikasi',
  reliable_buyer: 'Pembeli andal',
  trusted_buyer: 'Pembeli tepercaya',
};

export default function AkunScreen() {
  const { member, signOut } = useSession();
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);

  if (!member) return null;
  const name = publicName(member) ?? '';

  async function handleSignOut() {
    setBusy(true);
    await signOut();
  }

  const rows: [string, string][] = [
    ['Status', member.identityVerified ? 'Terverifikasi (simulasi)' : 'Belum terverifikasi'],
    ['Tier', tierLabel[member.buyerTier]],
    ['Serah terima', `${member.successfulHandoverCount} dengan ${member.transactionPartnerCount} anggota`],
    ['Email', member.email],
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.snug }]}
    >
      <Text accessibilityRole="header" style={[typography.display, { color: scheme === 'dark' ? colors.onShell : colors.shell }]}>
        Akun
      </Text>

      <View style={styles.person}>
        <View style={[styles.avatar, { backgroundColor: colors.bed }]}>
          <Text style={[typography.navTitle, { color: colors.ink }]}>{name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.personText}>
          <Text style={[typography.headlinePerson, { color: colors.ink }]}>{name}</Text>
          <Helper>Nama yang dilihat tetangga</Helper>
        </View>
      </View>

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

      <Helper>Tier, profil lengkap, laporan keamanan, dan pengaturan bahasa menyusul.</Helper>

      <Button variant="secondary" label="Keluar" onPress={handleSignOut} loading={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.gutter, paddingBottom: spacing.section, gap: spacing.gutter },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.snug, marginTop: spacing.tight },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  personText: { flex: 1, gap: 2 },
  list: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  row: {
    minHeight: touch.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.snug,
  },
  value: { flexShrink: 1, textAlign: 'right' },
});
