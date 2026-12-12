import FastImage from '@components/FastImage';
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import type { Card, Page } from '@services/api';
import { QueryState } from '@components/QueryState';
import { ScreenHeader } from '@components/ScreenHeader';
import { useDebounced } from '@hooks/useDebounced';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { usePullToRefresh } from '@hooks/usePullToRefresh';

interface Props {
  title: string;
  queryKey: string;
  fetch: (q?: string, cursor?: string) => Promise<Page<Card>>;
  /** Shows a search box; the server filters by name. */
  searchPlaceholder?: string;
  empty: string;
  onPress?: (p: Card) => void;
  /** Button on the right of a row (e.g. Unblock); defaults to a chevron when rows are tappable. */
  right?: (p: Card, refetch: () => void) => React.ReactNode;
}

/** A paged list of people from the API (my connections, blocked users). */
export const PeopleList: React.FC<Props> = ({ title, queryKey, fetch, searchPlaceholder, empty, onPress, right }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());

  const list = useInfiniteQuery({
    queryKey: [queryKey, q],
    queryFn: ({ pageParam }) => fetch(q || undefined, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  useRefreshOnFocus(list.refetch);
  const pull = usePullToRefresh(list.refetch);
  const people = list.data?.pages.flatMap(p => p.items) ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={title} />
      {searchPlaceholder && (
        <View style={styles.search}>
          <Icon name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            accessibilityLabel={searchPlaceholder}
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
              <Icon name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      )}

      {!list.data ? (
        <QueryState error={list.error} onRetry={list.refetch} />
      ) : (
        <FlatList
          data={people}
          keyExtractor={p => p.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          onEndReached={() => list.hasNextPage && list.fetchNextPage()}
          ListEmptyComponent={<Text style={styles.empty}>{q ? `No one matches “${q}”` : empty}</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={onPress && (() => onPress(item))}
              disabled={!onPress}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              accessibilityRole={onPress ? 'button' : undefined}
              accessibilityLabel={item.name}
            >
              {item.avatar ? (
                <FastImage source={{ uri: item.avatar }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.initial}>{(item.name[0] ?? '?').toUpperCase()}</Text>
                </View>
              )}
              <View style={styles.flex}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {item.verified && <MCIcon name="check-decagram" size={14} color={colors.primary} />}
                </View>
                {!!item.role && (
                  <Text style={styles.role} numberOfLines={1}>
                    {item.role}
                  </Text>
                )}
              </View>
              {right
                ? right(item, list.refetch)
                : onPress && <Icon name="chevron-forward" size={18} color={colors.textMuted} />}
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
    flex: { flex: 1 },
    pressed: { backgroundColor: colors.primaryLight },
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
    list: { paddingHorizontal: 8, paddingVertical: 8 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 8,
      paddingVertical: 10,
      borderRadius: 12,
    },
    avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.border },
    avatarFallback: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    initial: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    name: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.text },
    role: { marginTop: 2, fontSize: 12, color: colors.textSecondary },
    empty: { textAlign: 'center', marginTop: 40, color: colors.textSecondary },
  });
