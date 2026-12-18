import FastImage from '@components/FastImage';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  SectionList,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { HomeStackParamList } from '@navigation/types';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { api, type Participant } from '@services/api';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { showError } from '@components/DialogHost';
import { useDebounced } from '@hooks/useDebounced';
import { useAuthStore } from '../auth/authStore';
import { SpeakerBadge } from './SpeakerBadge';
import { useMicStates, type MicState } from './roomSession';
import { usePullToRefresh } from '@hooks/usePullToRefresh';

type Props = NativeStackScreenProps<HomeStackParamList, 'RoomParticipants'>;

const status = (p: Participant, mic: MicState) =>
  p.onCall
    ? 'On a phone call'
    : p.handRaised
    ? 'Hand raised'
    : p.role === 'listener'
    ? 'Listening'
    : mic === 'speaking'
    ? 'Speaking'
    : mic === 'on'
    ? 'Mic on'
    : 'Muted';

export const ParticipantsScreen: React.FC<Props> = ({ navigation, route }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const { openProfile } = useAppNavigation();
  const { id, title } = route.params;
  const meId = useAuthStore(st => st.id);
  const mic = useMicStates();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());

  // The room screen underneath keeps this live; here it gives the count and my role
  const { data: room } = useQuery({
    queryKey: ['room', id],
    queryFn: () => api.room(id),
    staleTime: Infinity,
  });
  const isHost = room?.me?.role === 'host';

  const list = useInfiniteQuery({
    queryKey: ['roomParticipants', id, q],
    queryFn: ({ pageParam }) =>
      api.participants(id, { q: q || undefined, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
  });
  const people = list.data?.pages.flatMap(p => p.items) ?? [];
  const pull = usePullToRefresh(list.refetch);
  const sections = [
    { title: 'Hosts', data: people.filter(p => p.role === 'host') },
    { title: 'Speakers', data: people.filter(p => p.role === 'speaker') },
    { title: 'Listeners', data: people.filter(p => p.role === 'listener') },
  ].filter(s => s.data.length);

  const invite = (p: Participant) =>
    api
      .inviteToStage(id, p.id)
      .then(() => list.refetch())
      .catch(e => showError(e));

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
        <View style={styles.flex}>
          <Text style={styles.headerTitle}>
            Participants{room ? ` (${room.listeners})` : ''}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {title}
          </Text>
        </View>
      </View>

      <View style={styles.search}>
        <Icon name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search participants"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search participants"
        />
        {!!query && (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={8}
            accessibilityLabel="Clear search"
          >
            <Icon name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      {!list.data ? (
        <QueryState error={list.error} onRetry={list.refetch} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={p => p.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          onEndReached={() => list.hasNextPage && list.fetchNextPage()}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {q ? `No one matches “${q}”` : 'No one is here yet'}
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text style={styles.section}>
              {section.title} · {section.data.length}
            </Text>
          )}
          renderItem={({ item }) => {
            const isMe = item.id === meId;
            const m = item.role === 'listener' ? null : mic(item.id);
            return (
              <Pressable
                onPress={() =>
                  !isMe &&
                  openProfile({
                    id: item.id,
                    name: item.name,
                    avatar: item.avatar,
                  })
                }
                disabled={isMe}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${status(item, m ?? 'off')}${
                  item.role === 'host' ? ', host' : ''
                }`}
              >
                <View>
                  {item.avatar ? (
                    <FastImage
                      source={{ uri: item.avatar }}
                      style={styles.avatar}
                    />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Text style={styles.initial}>
                        {(item.name[0] ?? '?').toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <SpeakerBadge
                    mic={m}
                    handRaised={item.handRaised}
                    onCall={item.onCall}
                    host={item.role === 'host'}
                    size={18}
                  />
                </View>
                <View style={styles.flex}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {isMe ? `${item.name} (You)` : item.name}
                    </Text>
                    <VerifiedBadge on={item.verified} />
                    {item.role === 'host' && (
                      <View style={styles.hostTag}>
                        <Text style={styles.hostTagText}>Host</Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={[styles.status, m === 'speaking' && styles.speaking]}
                  >
                    {status(item, m ?? 'off')}
                  </Text>
                </View>
                {isHost && item.role === 'listener' ? (
                  <Pressable
                    onPress={() => invite(item)}
                    disabled={item.invited}
                    style={[styles.hostTag, item.invited && styles.pressed]}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={
                      item.invited ? 'Invited' : `Invite ${item.name} to speak`
                    }
                  >
                    <Text style={styles.hostTagText}>
                      {item.invited ? 'Invited' : 'Invite to speak'}
                    </Text>
                  </Pressable>
                ) : (
                  !isMe && (
                    <Icon
                      name="chevron-forward"
                      size={18}
                      color={colors.textMuted}
                    />
                  )
                )}
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    pressed: { backgroundColor: colors.primaryLight },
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
    headerSub: { fontSize: 12, color: colors.textSecondary },
    search: {
      margin: 16,
      marginBottom: 4,
      height: 42,
      borderRadius: 999,
      backgroundColor: colors.chipBg,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      gap: 8,
    },
    searchInput: { flex: 1, height: '100%', fontSize: 14, color: colors.text },
    list: { paddingHorizontal: 8, paddingBottom: 24 },
    section: {
      marginTop: 16,
      marginBottom: 4,
      marginHorizontal: 8,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 8,
      paddingVertical: 10,
      borderRadius: 12,
    },
    avatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.border,
    },
    avatarFallback: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    initial: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: {
      flexShrink: 1,
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
    },
    hostTag: {
      backgroundColor: colors.primaryLight,
      borderRadius: 4,
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    hostTagText: { fontSize: 10, fontWeight: '700', color: colors.primary },
    status: { marginTop: 2, fontSize: 12, color: colors.textSecondary },
    speaking: { color: colors.success, fontWeight: '600' },
    empty: { textAlign: 'center', marginTop: 40, color: colors.textSecondary },
  });
