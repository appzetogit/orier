import FastImage from '@components/FastImage';
import React, { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { ChatStackParamList } from '@navigation/types';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { api, type Conversation, type Message, type Page } from '@services/api';
import { useSocketEvent } from '@services/socket';
import { usePhotoPicker } from '@hooks/usePhotoPicker';
import { Button } from '@components/Button';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { showError } from '@components/DialogHost';
import { timeOfDay } from '@utils/format';
import { useAuthStore } from '../auth/authStore';
import { useUiStore } from '@shared/store/uiStore';

type Props = NativeStackScreenProps<ChatStackParamList, 'ChatDetail'>;
type Pages = InfiniteData<Page<Message>, string | undefined>;

export const ChatDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { id } = route.params;
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const qc = useQueryClient();
  const { openProfile } = useAppNavigation();
  const meId = useAuthStore(st => st.id);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const picker = usePhotoPicker('Send photo', 'back');
  const [viewer, setViewer] = useState<string | null>(null);

  // Full-screen conversation: no tab bar while it's on screen (back on blur, e.g. switching tabs)
  const setTabBarHidden = useUiStore(st => st.setTabBarHidden);
  useFocusEffect(
    useCallback(() => {
      setTabBarHidden(true);
      return () => setTabBarHidden(false);
    }, [setTabBarHidden]),
  );

  const conv = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api.conversation(id),
  });
  // Newest first, drawn bottom-up (inverted); scrolling up loads older messages
  const msgs = useInfiniteQuery({
    queryKey: ['messages', id],
    queryFn: ({ pageParam }) => api.messages(id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
  });
  const messages = msgs.data?.pages.flatMap(p => p.items) ?? [];

  const markRead = () =>
    api
      .markRead(id)
      .then(() => qc.invalidateQueries({ queryKey: ['unreadChats'] }))
      .catch(() => {});
  useEffect(() => {
    markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const patchConv = (change: Partial<Conversation>) =>
    qc.setQueryData<Conversation>(
      ['conversation', id],
      c => c && { ...c, ...change },
    );
  // The socket echo and the send response race: add each message once
  const add = (m: Message) =>
    qc.setQueryData<Pages>(['messages', id], d =>
      d && !d.pages.some(p => p.items.some(x => x.id === m.id))
        ? {
            ...d,
            pages: d.pages.map((p, i) =>
              i ? p : { ...p, items: [m, ...p.items] },
            ),
          }
        : d,
    );

  useSocketEvent<{
    conversationId: string;
    status: Conversation['status'];
    message: Message;
  }>('dm.message', e => {
    if (e.conversationId !== id) return;
    add(e.message);
    patchConv({ status: e.status });
    if (e.message.senderId !== meId) markRead();
  });
  useSocketEvent<{ conversationId: string }>('dm.accepted', e => {
    if (e.conversationId === id) patchConv({ status: 'accepted' });
  });

  const c = conv.data;
  if (!c)
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <QueryState error={conv.error} onRetry={conv.refetch} />
      </SafeAreaView>
    );
  const other = c.other;
  const incomingRequest = c.status === 'request' && c.requestedBy !== meId;

  const post = (body: { text: string; imageUrl?: string }) => {
    setSending(true);
    return api
      .sendMessage(id, { ...body, replyToId: replyTo?.id })
      .then(m => {
        add(m);
        setReplyTo(null);
        // Replying to a request accepts it
        if (incomingRequest) patchConv({ status: 'accepted' });
      })
      .finally(() => setSending(false));
  };

  const onSend = () => {
    const t = text.trim();
    if (!t || sending) return;
    post({ text: t })
      .then(() => setText(''))
      .catch(e => showError(e, 'Message not sent'));
  };

  const sendPhoto = () =>
    picker.open(uri => {
      setSending(true);
      api
        .upload(uri, 'chat')
        .then(imageUrl => post({ text: '', imageUrl }))
        .catch(e => {
          setSending(false);
          showError(e, 'Photo not sent');
        });
    });

  const answer = (accept: boolean) =>
    api
      .answerRequest(id, accept)
      .then(() => {
        qc.invalidateQueries({ queryKey: ['conversations'] });
        if (accept) patchConv({ status: 'accepted' });
        else navigation.goBack();
      })
      .catch(e => showError(e));

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Header card */}
      <View style={styles.header}>
        <Pressable
          onPress={navigation.goBack}
          style={styles.circleBtn}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Pressable
          style={styles.who}
          onPress={() => openProfile(other)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${other.name}'s profile`}
        >
          <FastImage
            source={{ uri: other.avatar ?? undefined }}
            style={styles.avatar}
          />
          <View style={styles.flex}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {other.name}
              </Text>
              <VerifiedBadge on={other.verified} size={16} />
            </View>
            <Text style={styles.handle} numberOfLines={1}>
              {other.online ? 'Active now' : other.role}
            </Text>
          </View>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        {msgs.data ? (
          <FlatList
            inverted
            data={messages}
            keyExtractor={m => m.id}
            contentContainerStyle={styles.messages}
            onEndReached={() => msgs.hasNextPage && msgs.fetchNextPage()}
            renderItem={({ item }) => (
              <Bubble
                m={item}
                mine={item.senderId === meId}
                onOpenImage={setViewer}
                onReply={setReplyTo}
              />
            )}
          />
        ) : (
          <QueryState
            error={msgs.error}
            onRetry={msgs.refetch}
            style={styles.flex}
          />
        )}

        {incomingRequest ? (
          <View style={styles.request}>
            <Text style={styles.requestText}>
              {other.name} wants to message you. They won’t know you’ve seen it
              until you accept or reply.
            </Text>
            <View style={styles.requestBtns}>
              <Button
                title="Decline"
                variant="outline"
                size="sm"
                onPress={() => answer(false)}
                style={styles.flex}
              />
              <Button
                title="Accept"
                size="sm"
                onPress={() => answer(true)}
                style={styles.flex}
              />
            </View>
          </View>
        ) : null}

        {replyTo && (
          <View style={styles.replyBar}>
            <View style={styles.flex}>
              <Text style={styles.replyName}>
                Replying to{' '}
                {replyTo.senderId === meId ? 'yourself' : other.name}
              </Text>
              <Text style={styles.replyText} numberOfLines={1}>
                {replyTo.text || '📷 Photo'}
              </Text>
            </View>
            <Pressable
              onPress={() => setReplyTo(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Cancel reply"
            >
              <Icon name="close" size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        )}

        {/* Composer */}
        <View style={styles.composer}>
          <Pressable
            onPress={sendPhoto}
            disabled={sending}
            style={styles.plusBtn}
            accessibilityRole="button"
            accessibilityLabel="Send a photo"
          >
            <Icon name="add" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.inputWrap}>
            <MCIcon
              name="emoticon-happy-outline"
              size={20}
              color={colors.textMuted}
            />
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder="Type a message.."
              placeholderTextColor={colors.textMuted}
              maxLength={2000}
              multiline
              accessibilityLabel="Message"
            />
            <Pressable
              onPress={onSend}
              disabled={!text.trim() || sending}
              style={[
                styles.sendBtn,
                (!text.trim() || sending) && styles.sendDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Send"
            >
              <Icon name="chevron-forward" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {picker.sheet}

      <Modal
        visible={!!viewer}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setViewer(null)}
      >
        <View style={styles.viewer}>
          {viewer && (
            <FastImage
              source={{ uri: viewer }}
              style={styles.viewerImage}
              resizeMode="contain"
            />
          )}
          <Pressable
            onPress={() => setViewer(null)}
            style={styles.viewerClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
          >
            <Icon name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const Bubble: React.FC<{
  m: Message;
  mine: boolean;
  onOpenImage: (uri: string) => void;
  onReply: (m: Message) => void;
}> = ({ m, mine, onOpenImage, onReply }) => {
  const styles = useStyles(getStyles);
  return (
    <Pressable
      onLongPress={() => onReply(m)}
      delayLongPress={250}
      style={[styles.bubbleWrap, mine ? styles.right : styles.left]}
      accessibilityHint="Long press to reply"
    >
      <View
        style={[
          styles.bubble,
          mine ? styles.mine : styles.theirs,
          !!m.imageUrl && styles.imageBubble,
        ]}
      >
        {m.imageUrl && (
          <Pressable
            onPress={() => onOpenImage(m.imageUrl!)}
            accessibilityRole="imagebutton"
            accessibilityLabel="Photo, tap to view"
          >
            <FastImage source={{ uri: m.imageUrl }} style={styles.photo} />
          </Pressable>
        )}
        {m.replyTo && (
          <View style={styles.reply}>
            <Text style={styles.replyName}>{m.replyTo.name}</Text>
            <Text style={styles.replyText} numberOfLines={2}>
              {m.replyTo.text || '📷 Photo'}
            </Text>
          </View>
        )}
        {!!m.text && (
          <Text
            style={[
              styles.msgText,
              !mine && styles.msgTextTheirs,
              !!m.imageUrl && styles.captionText,
            ]}
          >
            {m.text}
          </Text>
        )}
      </View>
      <Text style={styles.msgTime}>{timeOfDay(m.createdAt)}</Text>
    </Pressable>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors === lightColors ? '#EAF0FA' : colors.background },
    imageBubble: { padding: 4 },
    photo: {
      width: 210,
      height: 240,
      borderRadius: 12,
      backgroundColor: colors.border,
    },
    captionText: { paddingHorizontal: 8, paddingVertical: 6 },
    viewer: { flex: 1, backgroundColor: '#000000', justifyContent: 'center' },
    viewerImage: { width: '100%', height: '100%' },
    viewerClose: {
      position: 'absolute',
      top: 48,
      right: 20,
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255,255,255,0.15)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomLeftRadius: 22,
      borderBottomRightRadius: 22,
    },
    circleBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.border,
    },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    name: {
      flexShrink: 1,
      fontSize: 16,
      fontWeight: '700',
      color: colors.text,
    },
    handle: { fontSize: 12, color: colors.textSecondary },

    messages: { padding: 16, gap: 14 },

    bubbleWrap: { maxWidth: '78%' },
    right: { alignSelf: 'flex-end', alignItems: 'flex-end' },
    left: { alignSelf: 'flex-start', alignItems: 'flex-start' },
    bubble: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
    mine: { backgroundColor: colors.surface, borderBottomRightRadius: 4 },
    theirs: { backgroundColor: colors.primary, borderBottomLeftRadius: 4 },
    msgText: { fontSize: 14, lineHeight: 20, color: colors.text },
    msgTextTheirs: { color: '#FFFFFF' },
    msgTime: { marginTop: 4, fontSize: 10, color: colors.textMuted },
    reply: {
      backgroundColor: colors.chipBg,
      borderLeftWidth: 3,
      borderLeftColor: colors.textMuted,
      borderRadius: 6,
      padding: 8,
      marginBottom: 8,
    },
    replyName: { fontSize: 12, fontWeight: '700', color: colors.text },
    replyText: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

    composer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    plusBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputWrap: {
      flex: 1,
      minHeight: 44,
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 12,
      paddingRight: 6,
      gap: 8,
    },
    input: {
      flex: 1,
      fontSize: 14,
      color: colors.text,
      maxHeight: 100,
      paddingVertical: 8,
    },
    sendBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendDisabled: { opacity: 0.4 },
    request: {
      marginHorizontal: 16,
      marginBottom: 8,
      padding: 12,
      gap: 10,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    requestText: { fontSize: 13, color: colors.textSecondary },
    requestBtns: { flexDirection: 'row', gap: 10 },
    replyBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginHorizontal: 16,
      marginBottom: 6,
      padding: 10,
      borderRadius: 12,
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      backgroundColor: colors.surface,
    },
  });
