import FastImage from '@components/FastImage';
import React from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  Pressable,
  StyleSheet,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { OrierHeader } from '@components/OrierHeader';
import { Button } from '@components/Button';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { confirmDialog, showError } from '@components/DialogHost';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useAuthStore } from '../auth/authStore';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { HomeStackParamList } from '@navigation/types';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { canJoin, useActiveRoom } from '../rooms/roomSession';
import {
  api,
  type Interest,
  type LiveRoom,
  type OrierEvent,
  type PersonCard as Person,
} from '@services/api';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { usePullToRefresh } from '@hooks/usePullToRefresh';
import { useConfig } from '@hooks/useConfig';
import { formatSchedule } from '@utils/format';
import { useConnection } from '../profile/useConnection';

const useHomeNavigation = () =>
  useNavigation<NativeStackNavigationProp<HomeStackParamList>>();

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

// Topic tile colours (the admin manages topics; colour follows position)
const TILE_BG = [
  '#D8E9FB',
  '#F7E6DA',
  '#F9E7E1',
  '#F1ECE4',
  '#E4F2D9',
  '#EEE6F8',
];

const EVENT_SECTIONS: [OrierEvent['cadence'], string][] = [
  ['daily', 'Daily networking events'],
  ['weekly', 'Weekly networking events'],
  ['once', 'Upcoming events'],
];

export const HomeScreen: React.FC = () => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const fullName = useAuthStore(s => s.fullName);
  const navigation = useHomeNavigation();
  const home = useQuery({ queryKey: ['home'], queryFn: api.home });
  const config = useConfig();
  const everyone = useEveryone();
  useRefreshOnFocus(home.refetch);
  useRefreshOnFocus(everyone.refetch);
  const pull = usePullToRefresh(() =>
    Promise.all([home.refetch(), everyone.refetch(), config.refetch()]),
  );
  const data = home.data;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <OrierHeader />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.pad}>
          <Text style={styles.greeting}>
            {greeting()},{' '}
            <Text style={styles.name}>{fullName.trim() || 'there'}!</Text>
          </Text>
          <Text style={styles.tagline}>
            Where conversations create connections.
          </Text>
        </View>

        {!data ? (
          <QueryState error={home.error} onRetry={home.refetch} />
        ) : (
          <>
            {everyone.people.length > 0 && (
              <>
                <SectionHeader
                  title="People to connect with"
                  action="View all"
                  boxed
                  onAction={() => navigation.getParent()?.navigate('Explore')}
                />
                <PeopleRow
                  people={everyone.people}
                  onEnd={everyone.loadMore}
                />
              </>
            )}

            {EVENT_SECTIONS.map(([cadence, title]) => {
              const events = data.events.filter(e => e.cadence === cadence);
              return events.length ? (
                <React.Fragment key={cadence}>
                  <SectionHeader title={title} />
                  {events.map(e => (
                    <EventCard key={e.id} event={e} />
                  ))}
                </React.Fragment>
              ) : null;
            })}

            <SectionHeader
              title="Live now"
              action={data.liveRooms.length ? 'View all' : undefined}
              onAction={() =>
                navigation.navigate('TopicRooms', { title: 'Live now' })
              }
            />
            {data.liveRooms.length ? (
              data.liveRooms.map(r => <RoomCard key={r.id} room={r} />)
            ) : (
              <Text style={styles.emptyText}>
                No rooms are live right now. Tap + to start one.
              </Text>
            )}
          </>
        )}

        {!!config.data?.interests.length && (
          <>
            <SectionHeader title="Explore by people interests" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.interestRow}
            >
              {config.data.interests.map((i, n) => (
                <InterestTile
                  key={i.id}
                  item={i}
                  bg={TILE_BG[n % TILE_BG.length]!}
                />
              ))}
            </ScrollView>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* ---------- pieces ---------- */

const SectionHeader: React.FC<{
  title: string;
  action?: string;
  boxed?: boolean;
  onAction?: () => void;
}> = ({ title, action, boxed, onAction }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (
        <Pressable
          style={[styles.action, boxed && styles.actionBoxed]}
          hitSlop={8}
          onPress={onAction}
          accessibilityRole="button"
        >
          <Text style={styles.actionText}>{action}</Text>
          <Icon name="chevron-forward" size={12} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
};

export const AvatarStack: React.FC<{
  uris: (string | null)[];
  size?: number;
}> = ({ uris, size = 22 }) => {
  const styles = useStyles(getStyles);
  return (
    <View style={styles.stack}>
      {uris
        .filter((u): u is string => !!u)
        .slice(0, 4)
        .map((uri, i) => (
          <FastImage
            key={`${uri}${i}`}
            source={{ uri }}
            style={[
              styles.stackAvatar,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                marginLeft: i ? -size / 3 : 0,
              },
            ]}
          />
        ))}
    </View>
  );
};

const LiveBadge: React.FC = () => {
  const styles = useStyles(getStyles);
  return (
    <View style={styles.live}>
      <MCIcon name="access-point" size={13} color="#FFFFFF" />
      <Text style={styles.liveText}>Live</Text>
    </View>
  );
};

const MetaChip: React.FC<{ icon: string; label: string }> = ({
  icon,
  label,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <View style={styles.chip}>
      <Icon name={icon} size={11} color={colors.primary} />
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
};

// 3 full cards + half of the 4th visible, on any screen width (design peek hints at scroll)
const H_PAD = 20;
const CARD_GAP = 10;
const VISIBLE_CARDS = 3.5;

const CONNECT_LABEL = {
  none: 'Connect',
  requested: 'Requested',
  incoming: 'Accept',
  connected: 'Message',
} as const;
const CONNECT_ICON = {
  none: 'person-add-outline',
  requested: 'checkmark',
  incoming: 'checkmark-done',
  connected: 'chatbubble-ellipses-outline',
} as const;

/** Everyone on Orier, not-yet-connected people first; Home and Explore show the same list. */
export const useEveryone = () => {
  const q = useInfiniteQuery({
    queryKey: ['people'],
    queryFn: ({ pageParam }) => api.people(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
  });
  const items = q.data?.pages.flatMap(p => p.items) ?? [];
  return {
    ...q,
    // Someone who connects between two page loads is in both halves of the list: show them once
    people: [...new Map(items.map(p => [p.id, p])).values()],
    loadMore: () => {
      if (q.hasNextPage && !q.isFetching) q.fetchNextPage();
    },
  };
};

const CardGap = () => <View style={{ width: CARD_GAP }} />;

export const PeopleRow: React.FC<{ people: Person[]; onEnd?: () => void }> = ({
  people,
  onEnd,
}) => {
  const styles = useStyles(getStyles);
  return (
    <FlatList
      horizontal
      data={people}
      keyExtractor={p => p.id}
      renderItem={({ item }) => <PersonCard person={item} />}
      ItemSeparatorComponent={CardGap}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.hRow}
      onEndReached={onEnd}
    />
  );
};

/** Three to a line, the rest below. */
export const PeopleGrid: React.FC<{ people: Person[] }> = ({ people }) => {
  const styles = useStyles(getStyles);
  const { width } = useWindowDimensions();
  const cardW = Math.floor((width - H_PAD * 2 - CARD_GAP * 2) / 3);
  return (
    <View style={styles.grid}>
      {people.map(p => (
        <PersonCard key={p.id} person={p} cardW={cardW} />
      ))}
    </View>
  );
};

export const PersonCard: React.FC<{ person: Person; cardW?: number }> = ({
  person,
  cardW: gridW,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const { openProfile, messageUser } = useAppNavigation();
  const conn = useConnection(person.id, person.connection);

  const cardW = gridW ?? (width - H_PAD - CARD_GAP * 3) / VISIBLE_CARDS;
  const avatar = Math.round(cardW * 0.5);
  const onConnect =
    conn.state === 'none'
      ? conn.connect
      : conn.state === 'requested'
      ? conn.withdraw
      : conn.state === 'incoming'
      ? conn.accept
      : () => messageUser(person.id);

  return (
    <Pressable
      style={[styles.personCard, { width: cardW }]}
      onPress={() => openProfile(person)}
      accessibilityRole="button"
      accessibilityLabel={`${person.name}, ${person.role ?? ''}`}
    >
      <FastImage
        source={{ uri: person.avatar ?? undefined }}
        style={[
          styles.personAvatar,
          { width: avatar, height: avatar, borderRadius: avatar / 2 },
        ]}
      />
      <View style={styles.personNameRow}>
        <Text style={styles.personName} numberOfLines={1}>
          {person.name}
        </Text>
        <VerifiedBadge on={person.verified} size={12} />
      </View>
      <Text style={styles.personRole} numberOfLines={1}>
        {person.role}
      </Text>
      <View style={styles.mutualRow}>
        <AvatarStack uris={person.mutualAvatars.slice(0, 3)} size={14} />
        <Text style={styles.mutualText}>{person.mutual} Mutual</Text>
      </View>
      <Button
        title={CONNECT_LABEL[conn.state]}
        variant="outline"
        size="sm"
        left={
          <Icon
            name={CONNECT_ICON[conn.state]}
            size={12}
            color={colors.primary}
          />
        }
        onPress={onConnect}
        disabled={conn.busy}
        style={styles.connect}
        textStyle={styles.connectText}
      />
    </Pressable>
  );
};

const EventCard: React.FC<{ event: OrierEvent }> = ({ event }) => {
  const styles = useStyles(getStyles);
  const navigation = useHomeNavigation();
  const qc = useQueryClient();

  const mine = useAuthStore(s => s.id) === event.host?.id;
  const [busy, setBusy] = React.useState(false);
  const run = async (call: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await call();
      await qc.invalidateQueries({ queryKey: ['home'] }); // keep the spinner until the new state is in
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const toggleRsvp = () => run(() => api.rsvp(event.id, !event.rsvpd));
  // The host cancels their own event (for everyone, with its reminders)
  const remove = async () =>
    (await confirmDialog({
      title: 'Delete this event?',
      message: `“${event.title}” stops for everyone and its reminders are removed.`,
      icon: 'calendar-remove-outline',
      confirmLabel: 'Delete',
      destructive: true,
    })) && run(() => api.deleteEvent(event.id));

  return (
    <View style={[styles.card, styles.eventCard]}>
      {!!event.imageUrl && (
        <FastImage source={{ uri: event.imageUrl }} style={styles.eventImage} />
      )}
      <View style={styles.eventBody}>
        <View style={styles.titleRow}>
          <Text style={styles.eventTitle} numberOfLines={1}>
            {event.title}
          </Text>
          {event.live && <LiveBadge />}
        </View>
        <View style={styles.metaRow}>
          <MetaChip icon="calendar-outline" label={formatSchedule(event)} />
        </View>
        <Text style={styles.eventDesc} numberOfLines={2}>
          {event.description}
        </Text>
        <View style={styles.footerRow}>
          <AvatarStack uris={[event.host?.avatar ?? null]} />
          {event.live && event.roomId ? (
            <Button
              title="Join room"
              size="sm"
              onPress={async () =>
                (await canJoin(event.roomId!)) &&
                navigation.navigate('Room', { id: event.roomId! })
              }
              left={<MCIcon name="waveform" size={18} color="#FFFFFF" />}
              style={styles.joinLg}
              textStyle={styles.joinLgText}
            />
          ) : mine ? (
            <Button
              title="Delete"
              size="sm"
              variant="outline"
              onPress={remove}
              isLoading={busy}
              left={<Icon name="trash-outline" size={16} color={lightColors.primary} />}
              style={styles.joinLg}
            />
          ) : (
            <Button
              title={event.rsvpd ? 'Going' : 'Remind me'}
              size="sm"
              variant={event.rsvpd ? 'outline' : 'primary'}
              onPress={toggleRsvp}
              isLoading={busy}
              left={
                <Icon
                  name={event.rsvpd ? 'checkmark' : 'notifications-outline'}
                  size={16}
                  color={event.rsvpd ? lightColors.primary : '#FFFFFF'}
                />
              }
              style={styles.joinLg}
              textStyle={event.rsvpd ? undefined : styles.joinLgText}
            />
          )}
        </View>
      </View>
    </View>
  );
};

export const RoomCard: React.FC<{ room: LiveRoom }> = ({ room }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const navigation = useHomeNavigation();
  const inside = useActiveRoom(s => s.id) === room.id;
  return (
    <View style={[styles.card, styles.roomCard]}>
      <View style={styles.titleRow}>
        <Text style={styles.roomTitle}>{room.title}</Text>
        <LiveBadge />
      </View>
      <View style={styles.metaRow}>
        <Icon name="people" size={12} color={colors.primary} />
        <Text style={styles.publicText}>{room.host.name}</Text>
        <VerifiedBadge on={room.host.verified} size={12} />
        <View style={styles.greenDot} />
        <Text style={styles.activeText}>{room.listeners} Active</Text>
      </View>
      <Text style={styles.roomDesc} numberOfLines={3}>
        {room.description}
      </Text>
      <View style={styles.footerRow}>
        <AvatarStack uris={room.avatars} />
        <Button
          title={inside ? 'Back to room' : 'Join room'}
          size="sm"
          onPress={async () =>
            (await canJoin(room.id)) &&
            navigation.navigate('Room', { id: room.id })
          }
          style={styles.joinSm}
          textStyle={styles.joinSmText}
          right={
            <View style={styles.arrowCircle}>
              <MCIcon name="arrow-top-right" size={11} color={colors.primary} />
            </View>
          }
        />
      </View>
    </View>
  );
};

// 5 tiles across with a small peek of the 6th (left pad 20, gap 8, ~14dp peek)
const TILE_GAP = 8;
const TILE_PEEK = 14;

const InterestTile: React.FC<{ item: Interest; bg: string }> = ({
  item,
  bg,
}) => {
  const styles = useStyles(getStyles);
  const navigation = useHomeNavigation();
  const { width } = useWindowDimensions();
  const size = (width - H_PAD - TILE_GAP * 5 - TILE_PEEK) / 5;

  return (
    <Pressable
      style={[
        styles.interest,
        { width: size, height: size, backgroundColor: bg },
      ]}
      onPress={() =>
        navigation.navigate('TopicRooms', {
          interest: item.id,
          title: item.label,
        })
      }
      accessibilityRole="button"
      accessibilityLabel={item.label}
    >
      {item.iconUrl ? (
        <FastImage
          source={{ uri: item.iconUrl }}
          style={{ width: size * 0.42, height: size * 0.42 }}
        />
      ) : (
        <Text
          style={[styles.interestEmoji, { fontSize: Math.round(size * 0.38) }]}
        >
          {item.emoji}
        </Text>
      )}
      <Text style={styles.interestLabel} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  );
};

/* ---------- styles ---------- */

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: 32 },
    emptyText: {
      paddingHorizontal: 20,
      fontSize: 14,
      color: colors.textSecondary,
    },
    pad: { paddingHorizontal: 20 },
    hRow: { paddingHorizontal: 20 },

    greeting: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
      letterSpacing: -0.3,
    },
    name: { color: colors.primary },
    tagline: { marginTop: 4, fontSize: 13, color: colors.textSecondary },

    section: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      marginTop: 26,
      marginBottom: 12,
    },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    action: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    actionBoxed: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 4,
      backgroundColor: colors.surface,
    },
    actionText: { fontSize: 12, fontWeight: '600', color: colors.primary },

    stack: { flexDirection: 'row' },
    stackAvatar: {
      borderWidth: 1.5,
      borderColor: colors.surface,
      backgroundColor: colors.border,
    },

    live: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: '#F0183C',
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
      marginLeft: 8,
    },
    liveText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },

    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.primaryLight,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    chipText: { fontSize: 10, fontWeight: '600', color: colors.primary },

    card: {
      marginHorizontal: 20,
      backgroundColor: colors.card,
      borderRadius: 16,
    },

    // People
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: H_PAD,
      gap: CARD_GAP,
    },
    personCard: {
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingTop: 10,
      paddingBottom: 8,
      paddingHorizontal: 6,
    },
    personAvatar: { backgroundColor: colors.border },
    personNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      marginTop: 6,
    },
    personName: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: '700',
      color: colors.text,
    },
    personRole: { marginTop: 1, fontSize: 9, color: colors.textSecondary },
    mutualRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      marginTop: 5,
    },
    mutualText: { fontSize: 7, color: colors.textSecondary },
    connect: {
      marginTop: 8,
      alignSelf: 'stretch',
      height: 24,
      paddingHorizontal: 4,
    },
    connectText: { fontSize: 11 },

    // Events
    eventCard: { flexDirection: 'row', padding: 8 },
    eventImage: {
      width: 112,
      height: 152,
      borderRadius: 12,
      backgroundColor: colors.border,
    },
    eventBody: { flex: 1, marginLeft: 12, paddingVertical: 4 },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    eventTitle: {
      flex: 1,
      fontSize: 16,
      fontWeight: '700',
      color: colors.text,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 6,
    },
    eventDesc: {
      marginTop: 8,
      fontSize: 13,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 'auto',
      paddingTop: 10,
    },
    joinLg: { height: 36, paddingHorizontal: 14 },
    joinLgText: { fontSize: 13, fontWeight: '700' },

    // Live rooms
    roomCard: { padding: 14, marginBottom: 12 },
    roomTitle: {
      flex: 1,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700',
      color: colors.text,
    },
    publicText: { fontSize: 10, fontWeight: '600', color: colors.primary },
    greenDot: {
      width: 5,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.success,
      marginLeft: 6,
    },
    activeText: { fontSize: 10, fontWeight: '600', color: colors.success },
    roomDesc: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    joinSm: { height: 24, paddingLeft: 12, paddingRight: 4 },
    joinSmText: { fontSize: 10 },
    arrowCircle: {
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 4,
    },

    // Interests
    interest: {
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    interestRow: { paddingHorizontal: H_PAD, gap: TILE_GAP },
    interestEmoji: {},
    interestLabel: { fontSize: 10, fontWeight: '700', color: '#0D111A' },
  });
