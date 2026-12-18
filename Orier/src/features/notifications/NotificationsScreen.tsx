import FastImage from '@components/FastImage';
import React, { useState } from 'react';
import { View, Text, Pressable, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { PopoverMenu } from '@components/PopoverMenu';
import { Button } from '@components/Button';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useNavigation } from '@react-navigation/native';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { api, type AppNotification, type Page } from '@services/api';
import { timeAgo } from '@utils/format';
import { useConnection } from '../profile/useConnection';
import { useUnreadNotifications } from './useUnread';
import { confirmDialog, showError } from '@components/DialogHost';
import { usePullToRefresh } from '@hooks/usePullToRefresh';

type Pages = InfiniteData<Page<AppNotification>, string | undefined>;
const KEY = ['notifications', 'list'];

const BADGE: Record<string, string> = {
  connection_request: 'account-plus',
  connection_accepted: 'account-check',
  dm_request: 'message',
  room_live: 'microphone',
};

/** One line of copy per kind; the actor's name is drawn before it. */
const line = (n: AppNotification) =>
  ({
    connection_request: 'sent you a connection request',
    connection_accepted: 'accepted your connection request',
    dm_request: 'wants to message you',
    room_live: `is live: “${n.data.title ?? ''}”`,
    event: `“${n.data.title ?? ''}” is live now, tap to join`,
    broadcast: n.data.title ?? '',
  }[n.kind]);

export const NotificationsScreen: React.FC = () => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const qc = useQueryClient();
  const { openProfile, openChat, openRoom } = useAppNavigation();
  const navigation = useNavigation();
  const unread = useUnreadNotifications(); // also refetches the list when one arrives
  const [menuOpen, setMenuOpen] = useState(false);

  const list = useInfiniteQuery({
    queryKey: KEY,
    queryFn: ({ pageParam }) => api.notifications(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
  });
  const items = list.data?.pages.flatMap(p => p.items) ?? [];
  const pull = usePullToRefresh(list.refetch);
  const firstRead = items.findIndex(n => n.readAt);

  const setRead = (ids: string[] | null) => {
    const at = new Date().toISOString();
    qc.setQueryData<Pages>(
      KEY,
      d =>
        d && {
          ...d,
          pages: d.pages.map(p => ({
            ...p,
            items: p.items.map(n =>
              !ids || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? at } : n,
            ),
          })),
        },
    );
    api
      .readNotifications(ids ?? undefined)
      .then(() =>
        qc.invalidateQueries({ queryKey: ['notifications', 'unread'] }),
      )
      .catch(() => {});
  };

  const open = (n: AppNotification) => {
    if (!n.readAt) setRead([n.id]);
    if (n.kind === 'dm_request' && n.entityId) return openChat(n.entityId);
    if ((n.kind === 'room_live' || n.kind === 'event') && n.entityId)
      return openRoom(n.entityId);
    if (n.actor) openProfile(n.actor);
  };

  const menuItems = [
    {
      icon: 'check-all',
      label: 'Mark all as read',
      onPress: () => setRead(null),
    },
    {
      icon: 'trash-can-outline',
      label: 'Clear all notifications',
      danger: true,
      onPress: async () => {
        const ok = await confirmDialog({
          icon: 'trash-can-outline',
          title: 'Clear all notifications?',
          message: 'This cannot be undone.',
          confirmLabel: 'Clear all',
          destructive: true,
        });
        if (ok)
          api
            .clearNotifications()
            .then(() => qc.invalidateQueries({ queryKey: ['notifications'] }))
            .catch(e => showError(e));
      },
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.flex}>
        <FlatList
          data={items}
          keyExtractor={n => n.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          onEndReached={() => list.hasNextPage && list.fetchNextPage()}
          ListHeaderComponent={
            <>
              <View style={styles.titleRow}>
                <View style={styles.titleLeft}>
                  <Pressable
                    onPress={navigation.goBack}
                    style={styles.more}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                  >
                    <Icon name="arrow-back" size={22} color={colors.text} />
                  </Pressable>
                  <Text style={styles.title}>Notification</Text>
                </View>
                <Pressable
                  onPress={() => setMenuOpen(o => !o)}
                  style={[styles.more, menuOpen && styles.moreOpen]}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={
                    menuOpen ? 'Close menu' : 'Notification options'
                  }
                >
                  {menuOpen ? (
                    <MCIcon name="close" size={18} color={colors.primary} />
                  ) : (
                    <MCIcon
                      name="dots-vertical"
                      size={22}
                      color={colors.text}
                    />
                  )}
                </Pressable>
              </View>
              <Text style={styles.subtitle}>
                {unread ? (
                  <>
                    You have <Text style={styles.count}>{unread} new</Text>{' '}
                    {unread === 1 ? 'notification' : 'notifications'}
                  </>
                ) : (
                  'You’re all caught up'
                )}
              </Text>
              {!list.data && (
                <QueryState error={list.error} onRetry={list.refetch} />
              )}
            </>
          }
          renderItem={({ item, index }) => (
            <>
              {(index === 0 || index === firstRead) && (
                <Text style={styles.section}>
                  {item.readAt ? 'Earlier' : 'New'}
                </Text>
              )}
              <NotificationRow n={item} onPress={() => open(item)} />
            </>
          )}
          ListEmptyComponent={
            list.data ? (
              <View style={styles.empty}>
                <Icon
                  name="notifications-off-outline"
                  size={32}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyText}>No notifications yet</Text>
              </View>
            ) : undefined
          }
        />

        {menuOpen && (
          <PopoverMenu
            items={menuItems}
            onClose={() => setMenuOpen(false)}
            style={styles.menu}
          />
        )}
      </View>
    </SafeAreaView>
  );
};

/** Inline answer to a connection request (state stays live via the socket). */
const RequestButtons: React.FC<{ n: AppNotification }> = ({ n }) => {
  const styles = useStyles(getStyles);
  const conn = useConnection(n.actor!.id, n.connection ?? 'none');
  if (conn.state !== 'incoming')
    return (
      <Text style={styles.time}>
        {conn.state === 'connected' ? 'Connected' : 'Request closed'}
      </Text>
    );
  return (
    <View style={styles.requestBtns}>
      <Button
        title="Decline"
        variant="outline"
        size="sm"
        onPress={conn.decline}
        disabled={conn.busy}
      />
      <Button
        title="Accept"
        size="sm"
        onPress={conn.accept}
        disabled={conn.busy}
      />
    </View>
  );
};

const NotificationRow: React.FC<{
  n: AppNotification;
  onPress: () => void;
}> = ({ n, onPress }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const unread = !n.readAt;
  const news = n.kind === 'broadcast' && n.data.kind === 'news';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${n.actor?.name ?? 'Orier'} ${line(n)}, ${timeAgo(
        n.createdAt,
      )}${unread ? ', unread' : ''}`}
    >
      <View>
        {n.actor ? (
          <FastImage
            source={{ uri: n.actor.avatar ?? undefined }}
            style={styles.avatar}
          />
        ) : (
          <View style={styles.brandAvatar}>
            <MCIcon
              name={n.kind === 'event' ? 'calendar-star' : 'earth'}
              size={20}
              color="#F5A524"
            />
          </View>
        )}
        {BADGE[n.kind] && (
          <View style={styles.badge}>
            <MCIcon name={BADGE[n.kind]} size={8} color="#FFFFFF" />
          </View>
        )}
      </View>

      <View style={styles.body}>
        <View style={styles.textRow}>
          <Text style={styles.text}>
            {n.actor && <Text style={styles.actor}>{n.actor.name} </Text>}
            {n.actor?.verified && (
              <>
                <VerifiedBadge on size={13} />{' '}
              </>
            )}
            {line(n)}
          </Text>
          {unread && (
            <View style={[styles.dot, { backgroundColor: colors.primary }]} />
          )}
        </View>

        {n.kind === 'broadcast' && !news && !!n.data.body && (
          <View style={styles.quote}>
            <Text style={styles.quoteText}>{n.data.body}</Text>
          </View>
        )}
        {news && (
          <View style={styles.news}>
            {!!n.data.imageUrl && (
              <FastImage
                source={{ uri: n.data.imageUrl }}
                style={styles.newsImage}
              />
            )}
            <View style={styles.newsBody}>
              {!!n.data.readTime && (
                <Text style={styles.newsMeta}>{n.data.readTime}</Text>
              )}
              <Text style={styles.newsTitle} numberOfLines={3}>
                {n.data.body}
              </Text>
            </View>
          </View>
        )}
        {n.kind === 'connection_request' && n.actor && <RequestButtons n={n} />}
        <Text style={styles.time}>{timeAgo(n.createdAt)}</Text>
      </View>
    </Pressable>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    scroll: { paddingHorizontal: 20, paddingBottom: 32 },
    pressed: { opacity: 0.7 },

    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 16,
    },
    titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -8 },
    title: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.3,
    },
    more: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    moreOpen: { borderWidth: 1.5, borderColor: colors.primary },
    subtitle: { marginTop: 4, fontSize: 13, color: colors.textSecondary },
    count: { color: colors.primary, fontWeight: '600' },
    menu: { top: 48, right: 20, width: 230 },

    section: {
      marginTop: 22,
      marginBottom: 6,
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
    },
    row: { flexDirection: 'row', gap: 12, paddingVertical: 10 },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.border,
    },
    brandAvatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.divider,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      position: 'absolute',
      left: -2,
      bottom: -2,
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: colors.primary,
      borderWidth: 1.5,
      borderColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: { flex: 1 },
    textRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    text: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
    actor: { fontWeight: '700' },
    dot: { width: 7, height: 7, borderRadius: 4, marginTop: 6 },
    requestBtns: { flexDirection: 'row', gap: 8, marginTop: 8 },
    time: { marginTop: 4, fontSize: 11, color: colors.textMuted },

    quote: {
      marginTop: 8,
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    quoteText: { color: '#FFFFFF', fontSize: 13, lineHeight: 19 },
    news: {
      marginTop: 8,
      flexDirection: 'row',
      gap: 10,
      backgroundColor: colors.primary,
      borderRadius: 14,
      padding: 8,
    },
    newsImage: {
      width: 76,
      height: 52,
      borderRadius: 8,
      backgroundColor: colors.primaryDark,
    },
    newsBody: { flex: 1, justifyContent: 'center' },
    newsMeta: { fontSize: 10, color: 'rgba(255,255,255,0.8)' },
    newsTitle: {
      marginTop: 2,
      fontSize: 13,
      fontWeight: '700',
      color: '#FFFFFF',
      lineHeight: 17,
    },

    empty: { alignItems: 'center', gap: 8, marginTop: 60 },
    emptyText: { fontSize: 14, color: colors.textSecondary },
  });
