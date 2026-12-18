import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { PeopleRow, PersonCard, useEveryone } from '../home/HomeScreen';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { api } from '@services/api';
import { Button } from '@components/Button';
import { QueryState } from '@components/QueryState';
import { useVoiceSearch } from '@hooks/useVoiceSearch';
import { useDebounced } from '@hooks/useDebounced';
import {
  FilterSheet,
  DEFAULT_FILTERS,
  Filters,
  searchParams,
} from './FilterSheet';

export const ExploreScreen: React.FC = () => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [query, setQuery] = useState('');
  const voice = useVoiceSearch(t => setQuery(t.slice(0, 60))); // backend caps q at 60
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const q = useDebounced(query.trim());
  const params = { q: q || undefined, ...searchParams(filters) };
  // No search and no filters → curated rows; otherwise server search (name, profession, company)
  const searching = Object.values(params).some(Boolean);
  const filtered = Object.values(searchParams(filters)).some(Boolean);

  const nearby = useQuery({
    queryKey: ['explore'],
    queryFn: api.explore,
  }).data?.find(r => r.id === 'nearby');
  const everyone = useEveryone();
  useRefreshOnFocus(everyone.refetch);
  const results = useInfiniteQuery({
    queryKey: ['search', params],
    queryFn: ({ pageParam }) => api.search({ ...params, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
    enabled: searching,
    // Keep the last results on screen while the next search loads (no spinner flash per keystroke)
    placeholderData: keepPreviousData,
  });
  const people = results.data?.pages.flatMap(p => p.items) ?? [];
  const active = searching ? results : everyone;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
      >
        {/* Search + filter */}
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Icon name="search-outline" size={20} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              maxLength={60}
              placeholder={
                voice.listening ? 'Listening…' : 'Profession, name and company'
              }
              placeholderTextColor={
                voice.listening ? colors.primary : colors.textMuted
              }
              returnKeyType="search"
              accessibilityLabel="Search people"
            />
            {query && !voice.listening ? (
              <Pressable
                onPress={() => setQuery('')}
                hitSlop={8}
                accessibilityLabel="Clear search"
              >
                <Icon name="close-circle" size={18} color={colors.textMuted} />
              </Pressable>
            ) : (
              <Pressable
                onPress={voice.toggle}
                hitSlop={8}
                style={[styles.mic, voice.listening && styles.micOn]}
                accessibilityRole="button"
                accessibilityLabel={
                  voice.listening ? 'Stop voice search' : 'Voice search'
                }
              >
                <Icon
                  name={voice.listening ? 'mic' : 'mic-outline'}
                  size={20}
                  color={voice.listening ? '#FFFFFF' : colors.textSecondary}
                />
              </Pressable>
            )}
          </View>
          {/* Filter: white disc with three tapering lines, per design */}
          <Pressable
            style={styles.filter}
            onPress={() => setFilterOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={filtered ? 'Filters, active' : 'Filters'}
          >
            {filtered && <View style={styles.filterDot} />}
            <View style={styles.filterDisc}>
              <View style={[styles.filterLine, styles.filterLine1]} />
              <View style={[styles.filterLine, styles.filterLine2]} />
              <View style={[styles.filterLine, styles.filterLine3]} />
            </View>
          </Pressable>
        </View>

        <View style={styles.pad}>
          <Text style={styles.title}>Explore people</Text>
          <Text style={styles.subtitle}>Find people who inspire you</Text>
        </View>

        {!active.data ? (
          <QueryState error={active.error} onRetry={active.refetch} />
        ) : searching ? (
          <>
            <View style={styles.grid}>
              {people.map(p => (
                <PersonCard key={p.id} person={p} />
              ))}
            </View>
            {results.hasNextPage && (
              <Button
                title="Show more"
                variant="outline"
                size="sm"
                onPress={() => results.fetchNextPage()}
                isLoading={results.isFetchingNextPage}
                style={styles.more}
              />
            )}
          </>
        ) : (
          <>
            {nearby && (
              <>
                <Text style={[styles.pad, styles.rowTitle]}>
                  {nearby.title}
                </Text>
                <PeopleRow people={nearby.people} />
              </>
            )}
            {everyone.people.length > 0 && (
              <>
                <Text style={[styles.pad, styles.rowTitle]}>New on Orier</Text>
                <PeopleRow
                  people={everyone.people}
                  onEnd={everyone.loadMore}
                />
              </>
            )}
          </>
        )}

        {!searching && everyone.data && !everyone.people.length && (
          <View style={styles.empty}>
            <Icon name="people-outline" size={28} color={colors.textMuted} />
            <Text style={styles.emptyText}>
              No new people to suggest right now. Try searching.
            </Text>
          </View>
        )}

        {searching && results.data && !people.length && (
          <View style={styles.empty}>
            <Icon name="search-outline" size={28} color={colors.textMuted} />
            <Text style={styles.emptyText}>
              {q
                ? `No people match “${q}”${
                    filtered ? ' with these filters' : ''
                  }`
                : 'No people match these filters'}
            </Text>
          </View>
        )}
      </ScrollView>

      <FilterSheet
        visible={filterOpen}
        value={filters}
        onClose={() => setFilterOpen(false)}
        onSave={f => {
          setFilters(f);
          setFilterOpen(false);
        }}
      />
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: 32 },
    pad: { paddingHorizontal: 20 },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: 20,
      gap: 10,
    },
    more: { alignSelf: 'center', marginTop: 16 },

    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 20,
      marginTop: 14,
      marginBottom: 22,
    },
    search: {
      flex: 1,
      height: 46,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      gap: 8,
    },
    searchInput: { flex: 1, height: '100%', fontSize: 14, color: colors.text },
    mic: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -6,
    },
    micOn: { backgroundColor: colors.primary },
    filter: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterDot: {
      position: 'absolute',
      top: 0,
      right: 0,
      width: 12,
      height: 12,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.background,
      backgroundColor: colors.error,
    },
    filterDisc: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    filterLine: { height: 2, borderRadius: 1, backgroundColor: colors.primary },
    filterLine1: { width: 10 },
    filterLine2: { width: 7 },
    filterLine3: { width: 4 },

    title: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.3,
    },
    subtitle: {
      marginTop: 4,
      marginBottom: 14,
      fontSize: 13,
      color: colors.textSecondary,
    },
    rowTitle: {
      marginTop: 10,
      marginBottom: 12,
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },

    empty: { alignItems: 'center', gap: 8, marginTop: 40 },
    emptyText: { fontSize: 14, color: colors.textSecondary },
  });
