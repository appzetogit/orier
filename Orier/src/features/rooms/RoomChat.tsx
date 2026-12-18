import FastImage from '@components/FastImage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  BackHandler,
  Animated,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useUiStore } from '@shared/store/uiStore';
import { api, type Page, type RoomMessage } from '@services/api';
import { useSocketEvent } from '@services/socket';
import { showError } from '@components/DialogHost';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { timeAgo } from '@utils/format';

type Pages = InfiniteData<Page<RoomMessage>, string | undefined>;

export const RoomChat: React.FC<{
  roomId: string;
  onClose: () => void;
  bottom: number;
}> = ({ roomId, onClose, bottom }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Newest first, drawn bottom-up (inverted); scrolling up loads older messages
  const key = ['roomChat', roomId];
  const chat = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api.roomMessages(roomId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
    gcTime: 0,
  });
  const messages = chat.data?.pages.flatMap(p => p.items) ?? [];

  const edit = (f: (items: RoomMessage[]) => RoomMessage[]) =>
    qc.setQueryData<Pages>(
      key,
      d =>
        d && {
          ...d,
          pages: d.pages.map(p => ({ ...p, items: f(p.items) })),
        },
    );
  // The socket echo and the send response race: add each message once
  const add = (m: RoomMessage) =>
    qc.setQueryData<Pages>(key, d =>
      d && !d.pages.some(p => p.items.some(x => x.id === m.id))
        ? {
            ...d,
            pages: d.pages.map((p, i) =>
              i ? p : { ...p, items: [m, ...p.items] },
            ),
          }
        : d,
    );
  const patchMsg = (id: string, change: Partial<RoomMessage>) =>
    edit(items => items.map(m => (m.id === id ? { ...m, ...change } : m)));

  useSocketEvent<{ roomId: string; message: RoomMessage }>(
    'room.chat',
    e => e.roomId === roomId && add(e.message),
  );
  useSocketEvent<{ roomId: string; id: string; likes: number }>(
    'room.chat.like',
    e => e.roomId === roomId && patchMsg(e.id, { likes: e.likes }),
  );
  useSocketEvent<{ roomId: string; id: string }>(
    'room.chat.deleted',
    e => e.roomId === roomId && edit(items => items.filter(m => m.id !== e.id)),
  );

  // Slide up from the bottom on open, slide down before unmounting on close
  const { height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(height)).current;
  useEffect(() => {
    Animated.spring(slide, {
      toValue: 0,
      damping: 22,
      stiffness: 180,
      useNativeDriver: true,
    }).start();
  }, [slide]);
  const close = useCallback(() => {
    Keyboard.dismiss();
    Animated.timing(slide, {
      toValue: height,
      duration: 220,
      useNativeDriver: true,
    }).start(() => onClose());
  }, [slide, height, onClose]);

  // Full-height chat per design: hide the tab bar while open
  const setTabBarHidden = useUiStore(st => st.setTabBarHidden);
  useEffect(() => {
    setTabBarHidden(true);
    return () => setTabBarHidden(false);
  }, [setTabBarHidden]);

  // Android back closes the chat instead of leaving the room
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  const send = () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    api
      .sendRoomMessage(roomId, t)
      .then(m => {
        add(m);
        setText('');
      })
      .catch(e => showError(e, 'Message not sent'))
      .finally(() => setSending(false));
  };

  // Tap a name to @mention them
  const mention = (name: string) => {
    const first = name.split(' ')[0];
    setText(t => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${first} `);
    inputRef.current?.focus();
  };

  const toggleLike = (m: RoomMessage) => {
    patchMsg(m.id, { liked: !m.liked, likes: m.likes + (m.liked ? -1 : 1) });
    api
      .likeRoomMessage(roomId, m.id, !m.liked)
      .then(r => patchMsg(m.id, r))
      .catch(() => patchMsg(m.id, { liked: m.liked, likes: m.likes }));
  };

  return (
    <Animated.View
      style={[
        styles.panel,
        { paddingBottom: bottom, transform: [{ translateY: slide }] },
      ]}
    >
      <Pressable
        onPress={close}
        style={styles.handleArea}
        accessibilityRole="button"
        accessibilityLabel="Close chat"
      >
        <View style={styles.handle} />
      </Pressable>

      {/* The panel starts below the status bar but the keyboard is measured from the screen top */}
      <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={top}>
        {chat.data ? (
          <FlatList
            inverted
            data={messages}
            keyExtractor={m => m.id}
            contentContainerStyle={styles.list}
            onEndReached={() => chat.hasNextPage && chat.fetchNextPage()}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <View style={styles.msg}>
                {item.user.avatar ? (
                  <FastImage
                    source={{ uri: item.user.avatar }}
                    style={styles.avatar}
                  />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Text style={styles.avatarInitial}>
                      {(item.user.name[0] ?? '?').toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={styles.flex}>
                  <View style={styles.metaRow}>
                    <Pressable
                      onPress={() => mention(item.user.name)}
                      hitSlop={4}
                      accessibilityRole="button"
                    >
                      <Text style={styles.name}>{item.user.name}</Text>
                    </Pressable>
                    <VerifiedBadge on={item.user.verified} size={12} />
                    {item.isHost && (
                      <View style={styles.hostTag}>
                        <Text style={styles.hostText}>Host</Text>
                      </View>
                    )}
                    <Text style={styles.time}>• {timeAgo(item.createdAt)}</Text>
                  </View>
                  <Pressable
                    onLongPress={() => toggleLike(item)}
                    delayLongPress={250}
                    style={styles.bubble}
                    accessibilityHint="Long press to like"
                  >
                    <Text style={styles.text}>{item.text}</Text>
                  </Pressable>
                  {item.likes > 0 && (
                    <Pressable
                      onPress={() => toggleLike(item)}
                      style={styles.reaction}
                      hitSlop={6}
                    >
                      <MCIcon
                        name={item.liked ? 'heart' : 'heart-outline'}
                        size={10}
                        color="#EF4444"
                      />
                      <Text style={styles.reactionText}>{item.likes}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}
          />
        ) : (
          <QueryState
            error={chat.error}
            onRetry={chat.refetch}
            style={styles.flex}
          />
        )}

        <View style={styles.composer}>
          <MCIcon
            name="emoticon-happy-outline"
            size={20}
            color={colors.textSecondary}
          />
          <TextInput
            ref={inputRef}
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Write a message…"
            placeholderTextColor={colors.textMuted}
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={send}
            accessibilityLabel="Room chat message"
          />
          <Pressable
            style={[
              styles.send,
              (!text.trim() || sending) && styles.sendDisabled,
            ]}
            onPress={send}
            disabled={!text.trim() || sending}
            accessibilityRole="button"
          >
            <Text style={styles.sendText}>Send</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Animated.View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    panel: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors === lightColors ? '#F3F6FC' : colors.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      shadowColor: '#0F172A',
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 12,
    },
    handleArea: { alignItems: 'center', paddingVertical: 10 },
    handle: {
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: '#B7C3D9',
    },
    list: { paddingHorizontal: 14, paddingBottom: 8, gap: 12 },

    msg: { flexDirection: 'row', gap: 8 },
    avatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.border,
    },
    avatarFallback: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { fontSize: 12, fontWeight: '700', color: colors.text },
    hostTag: {
      backgroundColor: colors.primaryLight,
      borderRadius: 4,
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    hostText: { fontSize: 10, fontWeight: '600', color: colors.primary },
    time: { fontSize: 10, color: colors.textMuted },
    bubble: {
      marginTop: 4,
      alignSelf: 'stretch',
      backgroundColor: colors.surface,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    text: { fontSize: 12, lineHeight: 17, color: colors.text },
    reaction: {
      alignSelf: 'flex-end',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      marginTop: 2,
    },
    reactionText: { fontSize: 9, color: colors.textSecondary },

    composer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      margin: 10,
      paddingLeft: 12,
      paddingRight: 4,
      height: 44,
      borderRadius: 999,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    input: { flex: 1, height: '100%', fontSize: 14, color: colors.text },
    send: {
      height: 34,
      paddingHorizontal: 22,
      borderRadius: 999,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendDisabled: { opacity: 0.5 },
    sendText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  });
