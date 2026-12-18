import FastImage from '@components/FastImage';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useDebounced } from '@hooks/useDebounced';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { ChatStackParamList } from '@navigation/types';
import { api } from '@services/api';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { timeAgo } from '@utils/format';
import { useAuthStore } from '../auth/authStore';
import { usePullToRefresh } from '@hooks/usePullToRefresh';

type Props = NativeStackScreenProps<ChatStackParamList, 'ChatList'>;
type Box = 'inbox' | 'requests';

export const ChatListScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const meId = useAuthStore(st => st.id);
  const [box, setBox] = useState<Box>('inbox');
  const [query, setQuery] = useState('');

  // Server search: the other person's name or any message text
  const q = useDebounced(query.trim());

  // New messages invalidate ['conversations'] (see useUnreadChats)
  const list = useInfiniteQuery({
    queryKey: ['conversations', box, q],
    queryFn: ({ pageParam }) =>
      api.conversations(box, pageParam, q || undefined),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  useRefreshOnFocus(list.refetch);
  const pull = usePullToRefresh(list.refetch);
  const data = list.data?.pages.flatMap(p => p.items) ?? [];
  // Same query as the tab badge, so a request doesn't leave the badge unexplained
  const requests = useQuery({ queryKey: ['unreadChats'], queryFn: api.unreadChats, staleTime: 60_000 }).data?.requests ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.search}>
        <Icon name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          maxLength={60} // backend caps q at 60
          placeholder="Search message"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          accessibilityLabel="Search messages"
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

      <View style={styles.tabs}>
        {(['inbox', 'requests'] as const).map(b => (
          <Pressable
            key={b}
            onPress={() => setBox(b)}
            style={[styles.tab, box === b && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: box === b }}
          >
            <Text style={[styles.tabText, box === b && styles.tabTextOn]}>
              {b === 'inbox' ? 'Chats' : `Requests${requests ? ` (${requests})` : ''}`}
            </Text>
          </Pressable>
        ))}
      </View>

      {!list.data ? (
        <QueryState error={list.error} onRetry={list.refetch} />
      ) : (
        <FlatList
          data={data}
          keyExtractor={c => c.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          onEndReached={() => list.hasNextPage && list.fetchNextPage()}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {q
                ? 'No conversations found'
                : box === 'inbox'
                ? 'No chats yet. Say hello from someone’s profile.'
                : 'No message requests'}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => navigation.navigate('ChatDetail', { id: item.id })}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.rowPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Chat with ${item.other.name}${
                item.unread ? ', unread' : ''
              }`}
            >
              <FastImage
                source={{ uri: item.other.avatar ?? undefined }}
                style={styles.avatar}
              />
              <View style={styles.body}>
                <View style={styles.topLine}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.other.name}
                    </Text>
                    <VerifiedBadge on={item.other.verified} />
                  </View>
                  <Text style={styles.time}>{timeAgo(item.lastMessageAt)}</Text>
                  <View
                    style={[styles.status, item.other.online && styles.online]}
                  />
                </View>
                <Text
                  style={[styles.preview, item.unread && styles.unread]}
                  numberOfLines={1}
                >
                  {item.lastSenderId === meId ? 'You: ' : ''}
                  {item.lastMessagePreview || 'Say hello 👋'}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    search: {
      marginHorizontal: 16,
      marginTop: 14,
      marginBottom: 8,
      height: 42,
      borderRadius: 999,
      backgroundColor: colors.chipBg,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      gap: 8,
    },
    searchInput: { flex: 1, height: '100%', fontSize: 14, color: colors.text },
    tabs: {
      flexDirection: 'row',
      gap: 8,
      marginHorizontal: 16,
      marginBottom: 6,
    },
    tab: {
      paddingHorizontal: 16,
      height: 32,
      borderRadius: 999,
      justifyContent: 'center',
      backgroundColor: colors.chipBg,
    },
    tabOn: { backgroundColor: colors.primary },
    tabText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    tabTextOn: { color: '#FFFFFF' },
    list: { paddingHorizontal: 8, paddingBottom: 24 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: 14,
    },
    rowPressed: { backgroundColor: colors.primaryLight },
    avatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.border,
    },
    body: { flex: 1 },
    topLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    nameRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
    name: {
      flexShrink: 1,
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
    },
    time: { fontSize: 11, color: colors.textMuted },
    status: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.border,
    },
    online: { backgroundColor: colors.success },
    preview: { marginTop: 3, fontSize: 13, color: colors.textSecondary },
    unread: { color: colors.text, fontWeight: '700' },
    empty: {
      textAlign: 'center',
      marginTop: 40,
      marginHorizontal: 24,
      color: colors.textSecondary,
    },
  });
