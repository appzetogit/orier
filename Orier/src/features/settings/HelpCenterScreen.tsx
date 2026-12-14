import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { api } from '@services/api';
import { ScreenHeader } from '@components/ScreenHeader';
import { QueryState } from '@components/QueryState';
import { Button } from '@components/Button';
import { infoDialog } from '@components/DialogHost';

/** FAQ + support email, both edited by the team in admin (same content as the website). */
export const HelpCenterScreen: React.FC = () => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [open, setOpen] = useState<number | null>(null);
  const help = useQuery({ queryKey: ['help'], queryFn: api.help }); // fresh on every open; content.changed refetches it live
  const faq = help.data?.faq?.items ?? [];
  const email = help.data?.footer?.email;

  const contact = () =>
    Linking.openURL(`mailto:${email}?subject=${encodeURIComponent('Orier support')}`).catch(() =>
      infoDialog({ icon: 'email-outline', title: 'Contact support', message: `Write to us at ${email}` }),
    );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Help center" />
      {!help.data ? (
        <QueryState error={help.error} onRetry={help.refetch} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.groupTitle}>Frequently asked questions</Text>
          <View style={styles.card}>
            {faq.map((f, i) => (
              <Pressable
                key={f.question}
                onPress={() => setOpen(open === i ? null : i)}
                style={[styles.item, i > 0 && styles.divider]}
                accessibilityRole="button"
                accessibilityState={{ expanded: open === i }}
              >
                <View style={styles.qRow}>
                  <Text style={styles.question}>{f.question}</Text>
                  <Icon name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
                </View>
                {open === i && <Text style={styles.answer}>{f.answer}</Text>}
              </Pressable>
            ))}
            {!faq.length && <Text style={styles.answer}>No questions yet.</Text>}
          </View>

          {!!email && (
            <View style={styles.contact}>
              <Text style={styles.contactTitle}>Still need help?</Text>
              <Text style={styles.contactText}>Email the Orier team and we’ll get back to you.</Text>
              <Button title="Email support" onPress={contact} style={styles.contactBtn} />
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 32 },
    groupTitle: {
      marginTop: 12,
      marginBottom: 8,
      marginLeft: 4,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    item: { paddingHorizontal: 16, paddingVertical: 14 },
    divider: { borderTopWidth: 1, borderTopColor: colors.divider },
    qRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    question: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
    answer: { marginTop: 8, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    contact: {
      marginTop: 24,
      padding: 20,
      borderRadius: 16,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
    },
    contactTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
    contactText: { marginTop: 4, fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
    contactBtn: { marginTop: 14, alignSelf: 'stretch' },
  });
