import React from 'react';
import { Platform, Pressable, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { api, type Card, type RoomDetail, type RoomMessage } from '@services/api';
import { queryClient } from '@services/queryClient';
import { useRoomChannel, useSocketEvent } from '@services/socket';
import { confirmDialog, infoDialog, showError } from '@components/DialogHost';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { useThemeColors } from '@theme/useStyles';
import { useAuthStore } from '../auth/authStore';
import { exitRoom, setMic, useActiveRoom } from './roomSession';

const isActive = (roomId: string) => roomId === useActiveRoom.getState().id;

/** Keeps the app in step with the room you're in, and floats a "back to room" pill while it's minimized. */
export const RoomBar: React.FC<{ bottom: number; hidden: boolean }> = ({ bottom, hidden }) => {
  const { id, title, open } = useActiveRoom();
  const colors = useThemeColors();
  const { openRoom } = useAppNavigation();
  useRoomChannel(id);

  // Chat that arrives while the room chat isn't open: the count on the room's chat button
  useSocketEvent<{ roomId: string; message: RoomMessage }>('room.chat', e => {
    const s = useActiveRoom.getState();
    if (e.roomId === s.id && !s.chatOpen && e.message.user.id !== useAuthStore.getState().id)
      useActiveRoom.setState({ unread: s.unread + 1 });
  });
  useSocketEvent<{ roomId: string; host: Card }>('room.host', e => {
    if (!isActive(e.roomId) || e.host.id !== useAuthStore.getState().id) return;
    const msg = 'The host left, so you’re the host of this room now';
    if (Platform.OS === 'android') ToastAndroid.show(msg, ToastAndroid.LONG);
    else infoDialog({ title: msg });
  });

  useSocketEvent<{ roomId: string; by: string }>('room.ended', e => {
    if (!isActive(e.roomId)) return;
    exitRoom();
    infoDialog({
      title: e.by === 'admin' ? 'This room was ended by Orier' : 'This room has ended',
    });
  });
  useSocketEvent<{ roomId: string }>('room.kicked', e => {
    if (!isActive(e.roomId)) return;
    exitRoom();
    infoDialog({ title: 'The host removed you from this room' });
  });
  useSocketEvent<{ roomId: string; title: string; by: string }>('room.invite', async e => {
    if (!isActive(e.roomId)) return;
    const accept = await confirmDialog({
      // Only the host can invite, and the room is already loaded
      photo: queryClient.getQueryData<RoomDetail>(['room', e.roomId])?.host.avatar,
      title: `${e.by} invited you to speak`,
      message: 'Your mic turns on when you join.',
      confirmLabel: 'Join stage',
      cancelLabel: 'Not now',
    });
    try {
      await api.answerInvite(e.roomId, accept);
      // They chose to speak: open the mic straight away (they can mute from the room)
      if (accept) await setMic(true);
    } catch (err) {
      showError(err);
    }
  });

  if (!id || open || hidden) return null;
  const leave = () => {
    exitRoom();
    api.leaveRoom(id).catch(() => {});
  };
  return (
    <Pressable
      style={[styles.bar, { bottom, backgroundColor: colors.primary }]}
      onPress={() => openRoom(id)}
      accessibilityRole="button"
      accessibilityLabel={`Back to ${title}`}
    >
      <View style={styles.dot} />
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <Pressable onPress={leave} hitSlop={10} accessibilityRole="button" accessibilityLabel="Leave room">
        <MCIcon name="phone-hangup" size={18} color="#FFFFFF" />
      </Pressable>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22C55E' },
  title: { flex: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
});
