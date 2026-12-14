import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { darkColors, lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useQuery } from '@tanstack/react-query';
import { api } from '@services/api';
import { QueryState } from '@components/QueryState';

type LegalTab = 'terms' | 'privacy';
import { useAuthStore } from '../auth/authStore';

const LOGO = require('../../assets/reactanglelogo.png');

const TABS: { key: LegalTab; label: string }[] = [
  { key: 'terms', label: 'Terms & Conditions' },
  { key: 'privacy', label: 'Privacy Policy' },
];

const num = (i: number) => String(i + 1).padStart(2, '0');

type Props = NativeStackScreenProps<RootStackParamList, 'Legal'>;

export const LegalScreen: React.FC<Props> = ({ navigation, route }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [tab, setTab] = useState<LegalTab>(route.params?.tab ?? 'terms');
  // The live, admin-published version of the document
  const query = useQuery({ queryKey: ['legal', tab], queryFn: () => api.legal(tab) }); // fresh on every open; content.changed refetches it live
  const doc = query.data;

  // Reading a document (once it has loaded) unlocks the consent checkbox
  const markLegalViewed = useAuthStore(s => s.markLegalViewed);
  useEffect(() => {
    if (doc) markLegalViewed(tab);
  }, [doc, tab, markLegalViewed]);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const contentsY = useRef(0);
  const bodyY = useRef(0);
  const sectionY = useRef<number[]>([]);

  const switchTab = (next: LegalTab) => {
    setTab(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  const scrollTo = (y: number) =>
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Fixed header: back + logo, then tab switch */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={navigation.goBack}
            style={styles.back}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Icon name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <Image
            source={LOGO}
            tintColor={colors === darkColors ? colors.text : undefined}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Orier"
          />
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map(t => {
            const on = t.key === tab;
            return (
              <Pressable
                key={t.key}
                onPress={() => switchTab(t.key)}
                style={[styles.tab, on && styles.tabOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.tabText, on && styles.tabTextOn]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {!doc ? (
        <QueryState error={query.error} onRetry={query.refetch} />
      ) : (
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false}>
        {/* Intro */}
        <View style={styles.pad}>
          <Text style={styles.eyebrow}>ORIER / LEGAL</Text>
          <Text style={styles.title}>{doc.title}</Text>
          <Text style={styles.intro}>{doc.intro}</Text>
          <View style={styles.metaRow}>
            <Icon name="time-outline" size={14} color={colors.text} />
            <Text style={styles.meta}>{doc.readTime}</Text>
            <Text style={styles.metaDot}>·</Text>
            <Text style={styles.meta}>Draft for legal review</Text>
          </View>
          <Text style={styles.effective}>
            Effective date: {doc.effectiveDate}
          </Text>

          {/* Plain-language summary */}
          {!!doc.plainLanguage?.length && (
          <View style={styles.plainCard}>
            <Text style={styles.plainTitle}>In plain language</Text>
            {doc.plainLanguage.map((line, i) => (
              <View key={i} style={styles.bulletRow}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>{line}</Text>
              </View>
            ))}
            <Text style={styles.plainFoot}>
              A quick guide, not a replacement for the full policy below.
            </Text>
          </View>
          )}

          {/* Contents */}
          <View onLayout={e => (contentsY.current = e.nativeEvent.layout.y)}>
            <View style={styles.contentsHead}>
              <Text style={styles.contentsTitle}>Contents</Text>
              <Text style={styles.contentsCount}>
                {doc.sections.length} sections
              </Text>
            </View>
            <View style={styles.contentsCard}>
              {doc.sections.map((s, i) => (
                <Pressable
                  key={s.title}
                  onPress={() =>
                    scrollTo(bodyY.current + (sectionY.current[i] ?? 0))
                  }
                  style={({ pressed }) => [
                    styles.contentsRow,
                    i > 0 && styles.contentsDivider,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="link"
                >
                  <Text style={styles.contentsNum}>{num(i)}</Text>
                  <Text style={styles.contentsLabel}>{s.title}</Text>
                  <Icon
                    name="chevron-forward"
                    size={16}
                    color={colors.primary}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {/* Full text */}
        <View
          style={styles.body}
          onLayout={e => (bodyY.current = e.nativeEvent.layout.y)}
        >
          {doc.sections.map((s, i) => (
            <View
              key={s.title}
              style={[styles.section, i > 0 && styles.sectionDivider]}
              onLayout={e => (sectionY.current[i] = e.nativeEvent.layout.y)}
            >
              <Text style={styles.sectionTitle}>
                <Text style={styles.sectionNum}>{num(i)}. </Text>
                {s.title}
              </Text>
              {s.paragraphs.map(p => (
                <Text key={p.slice(0, 40)} style={styles.para}>
                  {p}
                </Text>
              ))}
              {s.note && (
                <View style={styles.note}>
                  <Text style={styles.noteTitle}>{s.note.title}</Text>
                  <Text style={styles.noteText}>{s.note.text}</Text>
                </View>
              )}
            </View>
          ))}
        </View>

        {/* Footer */}
        <SafeAreaView edges={['bottom']} style={styles.footer}>
          <View style={styles.relatedCard}>
            <Text style={styles.relatedEyebrow}>ALSO WORTH READING</Text>
            <Text style={styles.relatedText}>{doc.related.text}</Text>
            <Pressable
              style={styles.relatedLink}
              onPress={() => switchTab(doc.related.tab)}
              accessibilityRole="link"
            >
              <Text style={styles.relatedLabel}>{doc.related.label}</Text>
              <Icon name="chevron-forward" size={18} color={colors.primary} />
            </Pressable>
          </View>

          <Pressable
            style={styles.backToContents}
            onPress={() => scrollTo(contentsY.current)}
            accessibilityRole="button"
          >
            <Icon name="chevron-up" size={14} color={colors.primary} />
            <Text style={styles.backToContentsText}>Back to contents</Text>
          </Pressable>

          <Text style={styles.footNote}>
            Draft for legal review. Bracketed details must be confirmed before
            publication.
          </Text>
        </SafeAreaView>
      </ScrollView>
      )}
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    pressed: { opacity: 0.6 },

    header: {
      backgroundColor: colors.background,
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    headerRow: { height: 60, alignItems: 'center', justifyContent: 'center' },
    back: {
      position: 'absolute',
      left: 0,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    logo: { width: 76, height: 32 },
    tabs: { flexDirection: 'row', gap: 8 },
    tab: {
      flex: 1,
      height: 40,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    tabText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    tabTextOn: { color: '#FFFFFF' },

    pad: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28 },
    eyebrow: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1,
      color: colors.primary,
    },
    title: {
      marginTop: 8,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '800',
      letterSpacing: -0.4,
      color: colors.text,
    },
    intro: {
      marginTop: 8,
      fontSize: 15,
      lineHeight: 23,
      color: colors.textSecondary,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 12,
    },
    meta: { fontSize: 12, color: colors.textSecondary },
    metaDot: { fontSize: 12, color: colors.textMuted },
    effective: { marginTop: 8, fontSize: 12, color: colors.textMuted },

    plainCard: {
      marginTop: 20,
      backgroundColor: '#EAF1FE',
      borderRadius: 16,
      padding: 16,
    },
    plainTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 8,
    },
    bulletRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
    bullet: {
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.primary,
      marginTop: 8,
    },
    bulletText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 20,
      color: colors.textSecondary,
    },
    plainFoot: {
      marginTop: 12,
      fontSize: 11,
      lineHeight: 16,
      color: colors.textMuted,
    },

    contentsHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 28,
      marginBottom: 12,
    },
    contentsTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
    contentsCount: { fontSize: 12, color: colors.textMuted },
    contentsCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: 12,
    },
    contentsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
    },
    contentsDivider: { borderTopWidth: 1, borderTopColor: colors.divider },
    contentsNum: { width: 26, fontSize: 11, color: colors.textMuted },
    contentsLabel: {
      flex: 1,
      fontSize: 14,
      fontWeight: '500',
      color: colors.text,
    },

    body: { backgroundColor: colors.surface, paddingHorizontal: 20 },
    section: { paddingVertical: 24 },
    sectionDivider: { borderTopWidth: 1, borderTopColor: colors.divider },
    sectionTitle: {
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 6,
    },
    sectionNum: { color: colors.primary },
    para: { marginTop: 10, fontSize: 15, lineHeight: 24, color: '#475569' },
    note: {
      marginTop: 16,
      backgroundColor: colors.background,
      borderRadius: 12,
      padding: 14,
    },
    noteTitle: { fontSize: 12, fontWeight: '700', color: colors.text },
    noteText: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },

    footer: {
      backgroundColor: colors.background,
      paddingHorizontal: 20,
      paddingTop: 24,
    },
    relatedCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: 16,
    },
    relatedEyebrow: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.5,
      color: colors.textMuted,
    },
    relatedText: {
      marginTop: 8,
      fontSize: 14,
      lineHeight: 21,
      color: colors.text,
    },
    relatedLink: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    relatedLabel: { fontSize: 15, fontWeight: '700', color: colors.primary },
    backToContents: {
      marginTop: 20,
      height: 40,
      borderRadius: 999,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    backToContentsText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
    },
    footNote: {
      marginTop: 16,
      marginBottom: 16,
      textAlign: 'center',
      fontSize: 11,
      lineHeight: 16,
      color: colors.textMuted,
    },
  });
