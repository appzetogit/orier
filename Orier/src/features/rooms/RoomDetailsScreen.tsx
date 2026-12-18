import FastImage from '@components/FastImage';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Share,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { HomeStackParamList } from '@navigation/types';
import { useQuery } from '@tanstack/react-query';
import { api } from '@services/api';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { formatCount, timeOfDay } from '@utils/format';
import { formatDuration } from './roomFormat';
import { linkHost } from './link';

type Props = NativeStackScreenProps<HomeStackParamList, 'RoomDetails'>;

export const RoomDetailsScreen: React.FC<Props> = ({ navigation, route }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const { id } = route.params;
  // Same cache as the room screen underneath, kept live by its socket events
  const {
    data: r,
    error,
    refetch,
  } = useQuery({
    queryKey: ['room', id],
    queryFn: () => api.room(id),
    staleTime: Infinity,
  });

  // Live duration ticks every 30s
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const share = () =>
    Share.share({
      message: `Join “${r?.title}” live on Orier 🎙️\nhttps://orier.app/room/${id}`,
    });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={navigation.goBack}
          style={styles.back}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Room details</Text>
      </View>

      {!r ? (
        <QueryState error={error} onRetry={refetch} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero */}
          <View style={styles.card}>
            <View style={styles.badges}>
              <View style={styles.live}>
                <MCIcon name="access-point" size={13} color="#FFFFFF" />
                <Text style={styles.liveText}>
                  {r.status === 'live' ? 'Live' : 'Ended'}
                </Text>
              </View>
              <View style={styles.chip}>
                <Icon name="people" size={11} color={colors.primary} />
                <Text style={styles.chipText}>Public</Text>
              </View>
            </View>
            <Text style={styles.title}>{r.title}</Text>
            {!!r.description && (
              <Text style={styles.desc}>{r.description}</Text>
            )}

            <View style={styles.hostRow}>
              <FastImage
                source={{ uri: r.host.avatar ?? undefined }}
                style={styles.hostAvatar}
              />
              <View style={styles.flex}>
                <View style={styles.hostNameRow}>
                  <Text style={styles.hostName} numberOfLines={1}>
                    {r.host.name}
                  </Text>
                  <VerifiedBadge on={r.host.verified} />
                </View>
                <Text style={styles.hostSub}>Room host</Text>
              </View>
              <View style={styles.hostTag}>
                <Text style={styles.hostTagText}>Host</Text>
              </View>
            </View>
          </View>

          {/* Stats */}
          <View style={styles.stats}>
            <Stat
              icon="microphone-outline"
              value={String(r.stage.length)}
              label="Speakers"
            />
            <Stat
              icon="headphones"
              // `listeners` is everyone in the room, speakers included
              value={formatCount(Math.max(0, r.listeners - r.stage.length))}
              label="Listeners"
            />
            <Stat
              icon="clock-outline"
              value={formatDuration(
                (r.endedAt ? Date.parse(r.endedAt) : now) -
                  Date.parse(r.startedAt),
              )}
              label="Live for"
            />
          </View>

          {/* Info */}
          <View style={styles.card}>
            <Row
              icon="calendar-clock-outline"
              label="Started at"
              value={timeOfDay(r.startedAt)}
            />
            <Row
              icon="earth"
              label="Visibility"
              value="Public · anyone can join"
            />
            <Row icon="pound" label="Room ID" value={id.slice(-8)} />
            <Row
              icon="link-variant"
              label="Room link"
              value={
                r.whatsappLink
                  ? `${linkHost(r.whatsappLink)} · tap to open`
                  : 'Not added yet'
              }
              onPress={
                r.whatsappLink
                  ? () => Linking.openURL(r.whatsappLink).catch(() => {})
                  : undefined
              }
              last
            />
          </View>

          <View style={styles.rules}>
            <MCIcon
              name="shield-check-outline"
              size={18}
              color={colors.primary}
            />
            <Text style={styles.rulesText}>
              Be respectful. Hosts can mute or remove anyone who breaks the
              community guidelines.
            </Text>
          </View>

          <Button
            title="Share room"
            onPress={share}
            left={
              <MCIcon name="share-variant-outline" size={18} color="#FFFFFF" />
            }
            style={styles.share}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const Stat: React.FC<{ icon: string; value: string; label: string }> = ({
  icon,
  value,
  label,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <View style={styles.stat}>
      <MCIcon name={icon} size={18} color={colors.primary} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
};

const Row: React.FC<{
  icon: string;
  label: string;
  value: string;
  onPress?: () => void;
  last?: boolean;
}> = ({ icon, label, value, onPress, last }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.row, !last && styles.rowDivider]}
      accessibilityRole={onPress ? 'link' : undefined}
    >
      <MCIcon name={icon} size={18} color={colors.textSecondary} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        style={[styles.rowValue, onPress && styles.rowLink]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </Pressable>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    back: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
    scroll: { padding: 16, gap: 12, paddingBottom: 32 },

    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: 16,
    },
    badges: { flexDirection: 'row', gap: 8 },
    live: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: '#F0183C',
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    liveText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.primaryLight,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    chipText: { fontSize: 11, fontWeight: '600', color: colors.primary },
    title: {
      marginTop: 12,
      fontSize: 22,
      fontWeight: '800',
      color: colors.text,
    },
    desc: {
      marginTop: 6,
      fontSize: 14,
      lineHeight: 21,
      color: colors.textSecondary,
    },
    hostRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    hostAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.border,
    },
    hostNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    hostName: {
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },
    hostSub: { fontSize: 12, color: colors.textSecondary },
    hostTag: {
      backgroundColor: colors.primaryLight,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    hostTagText: { fontSize: 11, fontWeight: '700', color: colors.primary },

    stats: { flexDirection: 'row', gap: 10 },
    stat: {
      flex: 1,
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingVertical: 14,
      gap: 2,
    },
    statValue: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.text,
      marginTop: 4,
    },
    statLabel: { fontSize: 11, color: colors.textSecondary },

    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 12,
    },
    rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
    rowLabel: { fontSize: 13, color: colors.textSecondary },
    rowValue: {
      flex: 1,
      textAlign: 'right',
      fontSize: 13,
      fontWeight: '600',
      color: colors.text,
    },
    rowLink: { color: colors.primary },

    rules: {
      flexDirection: 'row',
      gap: 10,
      backgroundColor: colors.primaryLight,
      borderRadius: 14,
      padding: 14,
    },
    rulesText: { flex: 1, fontSize: 12, lineHeight: 18, color: colors.text },
    share: { marginTop: 4 },
  });
