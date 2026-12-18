import FastImage from '@components/FastImage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Share,
  Linking,
  Platform,
  ToastAndroid,
  useWindowDimensions,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { HomeStackParamList } from '@navigation/types';
import { useAppNavigation } from '@navigation/useAppNavigation';
import {
  api,
  type JoinedRoom,
  type Participant,
  type RoomDetail,
} from '@services/api';
import { useSocketEvent } from '@services/socket';
import { ConfirmModal } from '@components/ConfirmModal';
import { QueryState } from '@components/QueryState';
import { VerifiedBadge } from '@components/VerifiedBadge';
import { confirmDialog, infoDialog, showError } from '@components/DialogHost';
import { formatCount } from '@utils/format';
import { useAuthStore } from '../auth/authStore';
import { SpeakerBadge } from './SpeakerBadge';
import { RoomChat } from './RoomChat';
import { AddLinkModal } from './AddLinkModal';
import { ReportRoomSheet } from './ReportRoomSheet';
import { linkHost } from './link';
import {
  enterRoom,
  exitRoom,
  setMic,
  useActiveRoom,
  useMicStates,
} from './roomSession';

const notify = (msg: string) =>
  Platform.OS === 'android'
    ? ToastAndroid.show(msg, ToastAndroid.SHORT)
    : infoDialog({ title: msg });
const run = (p: Promise<unknown>, title?: string) =>
  p.catch(e => showError(e, title));
const connect = (j: JoinedRoom) => run(enterRoom(j), 'Couldn’t connect audio');

type Props = NativeStackScreenProps<HomeStackParamList, 'Room'>;
type ViewRef = React.ComponentRef<typeof View>;
type Member = Participant | { id: string; left: true };

const COLS = 4;
const H_PAD = 16;
const GAP = 8;
const MENU_W = 168;

type Popover =
  | { kind: 'room' }
  | { kind: 'leave' }
  | {
      kind: 'person';
      person: Participant;
      x: number;
      y: number;
      size: number;
      rootH: number;
    }
  | null;

/** A live join / leave / hand / role change, applied to the cached room. */
const applyMember = (r: RoomDetail, m: Member, meId: string): RoomDetail => {
  const known = [...r.stage, ...r.audience].some(p => p.id === m.id);
  const drop = (l: Participant[]) => l.filter(p => p.id !== m.id);
  const put = (l: Participant[], p: Participant) =>
    l.some(x => x.id === p.id)
      ? l.map(x => (x.id === p.id ? p : x))
      : [...l, p];
  if ('left' in m)
    return {
      ...r,
      listeners: r.listeners - (known ? 1 : 0),
      stage: drop(r.stage),
      audience: drop(r.audience),
      me: m.id === meId ? null : r.me,
    };
  const onStage = m.role !== 'listener';
  return {
    ...r,
    listeners: r.listeners + (known ? 0 : 1),
    stage: onStage ? put(r.stage, m) : drop(r.stage),
    audience: onStage ? drop(r.audience) : put(r.audience, m),
    me:
      m.id === meId
        ? { role: m.role, handRaised: m.handRaised, invited: m.invited }
        : r.me,
  };
};

export const RoomScreen: React.FC<Props> = ({ navigation, route }) => {
  const { id, joined } = route.params;
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { openProfile } = useAppNavigation();
  const qc = useQueryClient();
  const meId = useAuthStore(st => st.id);
  const mic = useMicStates();

  const [reportOpen, setReportOpen] = useState(false);
  const [popover, setPopover] = useState<Popover>(null);
  const [linkModal, setLinkModal] = useState(false);
  const [confirm, setConfirm] = useState<'leave' | 'end' | null>(null);
  // In the shared room state so the app-wide room listener (RoomBar) can count what arrives while the chat is closed
  const { chatOpen, unread, onCall } = useActiveRoom();
  const setChatOpen = (on: boolean) =>
    useActiveRoom.setState(
      on ? { chatOpen: true, unread: 0 } : { chatOpen: false },
    );
  const closeChat = useCallback(
    () => useActiveRoom.setState({ chatOpen: false }),
    [],
  );
  // Popovers are positioned relative to this root view
  const rootRef = useRef<ViewRef>(null);
  const avatarRefs = useRef<Record<string, ViewRef | null>>({});

  // Opening a room joins it; the creator arrives already joined
  const {
    data: room,
    error,
    refetch,
  } = useQuery({
    queryKey: ['room', id],
    queryFn: () =>
      api.joinRoom(id).then(j => {
        connect(j);
        return j.room;
      }),
    initialData: joined?.room,
    staleTime: Infinity,
    gcTime: 0,
  });
  useEffect(() => {
    if (joined) connect(joined);
  }, [joined]);

  // Leaving, the room ending, being removed or joining another room all close this screen
  const activeId = useActiveRoom(st => st.id);
  const entered = useRef(false);
  useEffect(() => {
    if (activeId === id) entered.current = true;
    else if (entered.current) navigation.goBack();
  }, [activeId, id, navigation]);
  useEffect(() => {
    useActiveRoom.setState({ open: true });
    return () => useActiveRoom.setState({ open: false, chatOpen: false });
  }, []);

  // Moved back to the audience: switch the mic off here too, not just the server's publish right
  const myRole = room?.me?.role;
  useEffect(() => {
    if (myRole === 'listener' && mic(meId) !== 'off')
      setMic(false).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myRole]);

  const patch = (f: (r: RoomDetail) => RoomDetail) =>
    qc.setQueryData<RoomDetail>(['room', id], r => r && f(r));
  // Room-channel events don't name the room: only the room you're in is subscribed
  useSocketEvent<Member>(
    'room.member',
    m => activeId === id && patch(r => applyMember(r, m, meId)),
  );
  useSocketEvent<{ id: string; whatsappLink: string }>(
    'room.updated',
    e => e.id === id && patch(r => ({ ...r, whatsappLink: e.whatsappLink })),
  );
  // The host left and someone else runs the room now (their new role arrives as a room.member)
  useSocketEvent<{ roomId: string; host: RoomDetail['host'] }>(
    'room.host',
    e => e.roomId === id && patch(r => ({ ...r, host: e.host })),
  );

  if (!room)
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            onPress={navigation.goBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close room"
          >
            <Icon name="chevron-down" size={24} color={colors.text} />
          </Pressable>
        </View>
        <QueryState error={error} onRetry={refetch} />
      </SafeAreaView>
    );

  const { title, whatsappLink: groupLink } = room;
  const role = room.me?.role ?? 'listener';
  const isHost = role === 'host';
  const handRaised = !!room.me?.handRaised;
  const myMic = mic(meId);

  const cell = (width - H_PAD * 2 - GAP * (COLS - 1)) / COLS;
  const avatarSize = Math.round(cell * 0.86);
  const close = () => setPopover(null);

  const onLinkPress = () => {
    if (isHost) return setLinkModal(true);
    Linking.openURL(groupLink).catch(() =>
      infoDialog({
        icon: 'link-variant-off',
        title: 'Can’t open link',
        message: 'No app on this phone can open this link.',
      }),
    );
  };

  const saveLink = (link: string) =>
    run(
      api.setWhatsappLink(id, link).then(r => {
        patch(x => ({ ...x, whatsappLink: r.whatsappLink }));
        setLinkModal(false);
      }),
      'Couldn’t save the link',
    );

  const leave = () => {
    close();
    setConfirm('leave');
  };

  const endRoom = () => {
    close();
    setConfirm('end');
  };

  const confirmExit = () => {
    const ending = confirm === 'end';
    setConfirm(null);
    const refresh = () =>
      ['home', 'rooms'].forEach(k => qc.invalidateQueries({ queryKey: [k] }));
    // End first, then drop the audio: leaving the audio makes LiveKit report us gone, and if that reaches the
    // server first we're no longer the host and the room can't be ended
    if (ending) {
      // Close the room now (no 'This room has ended' for the one ending it); the audio goes once the server has ended it
      useActiveRoom.setState({ id: null, title: '' });
      run(
        api.endRoom(id).finally(() => {
          exitRoom();
          refresh();
        }),
        'Couldn’t end the room',
      );
    } else {
      exitRoom();
      api
        .leaveRoom(id)
        .catch(() => {})
        .finally(refresh);
    }
  };

  const openPersonMenu = (p: Participant) => {
    avatarRefs.current[p.id]?.measureInWindow((x, y, w) => {
      rootRef.current?.measureInWindow((rx, ry, _rw, rootH) => {
        setPopover({
          kind: 'person',
          person: p,
          x: x - rx,
          y: y - ry,
          size: w,
          rootH,
        });
      });
    });
  };

  const act = (p: Promise<unknown>) => {
    close();
    run(p);
  };

  const giveThumb = (p: Participant, on: boolean) =>
    act(
      api.thumbsUp(id, p.id, on).then(() =>
        patch(r => ({
          ...r,
          thumbed: on
            ? [...r.thumbed, p.id]
            : r.thumbed.filter(x => x !== p.id),
        })),
      ),
    );

  const removePerson = (p: Participant) => {
    close();
    confirmDialog({
      icon: 'account-remove-outline',
      title: 'Remove from the room?',
      message: `${p.name} will be removed and can’t rejoin this room.`,
      confirmLabel: 'Remove',
      destructive: true,
    }).then(ok => ok && run(api.kick(id, p.id)));
  };

  const shareRoom = async () => {
    close();
    await Share.share({
      message: `Join me in “${title}” live on Orier 🎙️\nhttps://orier.app/room/${id}`,
    });
  };

  const reportRoom = () => {
    close();
    if (room.reported) return notify('You already reported this room');
    setReportOpen(true);
  };

  const openDetails = () => {
    close();
    navigation.navigate('RoomDetails', { id });
  };

  const openParticipants = () => {
    close();
    navigation.navigate('RoomParticipants', { id, title });
  };

  const tile = (p: Participant) => {
    const isMe = p.id === meId;
    const pMic = p.role === 'listener' ? null : mic(p.id);
    const name = isMe ? `${p.name} (You)` : p.name;
    return (
      <Pressable
        key={p.id}
        style={[styles.cell, { width: cell }]}
        // Your own tile only has a menu when you can step off the stage
        onPress={() => openPersonMenu(p)}
        disabled={isMe && p.role !== 'speaker'}
        accessibilityRole="button"
        accessibilityLabel={`${name}${p.verified ? ', verified' : ''}${
          p.onCall
            ? ', on a phone call'
            : pMic === 'speaking'
            ? ', speaking'
            : pMic === 'off'
            ? ', muted'
            : ''
        }${p.role === 'host' ? ', host' : ''}${
          p.handRaised ? ', hand raised' : ''
        }${p.thumbs ? `, ${p.thumbs} thumbs up` : ''}`}
      >
        <View
          ref={r => {
            avatarRefs.current[p.id] = r;
          }}
          collapsable={false}
          style={[
            styles.avatarWrap,
            {
              width: avatarSize,
              height: avatarSize,
              borderRadius: avatarSize / 2,
            },
            pMic === 'speaking' && styles.avatarSpeaking,
          ]}
        >
          {p.avatar ? (
            <FastImage
              source={{ uri: p.avatar }}
              style={[styles.avatar, { borderRadius: avatarSize / 2 }]}
            />
          ) : (
            <View
              style={[
                styles.avatar,
                styles.avatarFallback,
                { borderRadius: avatarSize / 2 },
              ]}
            >
              <Text style={styles.avatarInitial}>
                {(p.name[0] ?? '?').toUpperCase()}
              </Text>
            </View>
          )}
          <SpeakerBadge
            mic={pMic}
            handRaised={p.handRaised}
            onCall={p.onCall}
            host={p.role === 'host'}
            size={Math.round(avatarSize * 0.3)}
          />
          {p.thumbs > 0 && (
            <View style={styles.thumbs}>
              <MCIcon name="thumb-up" size={10} color={colors.primary} />
              <Text style={styles.thumbsText}>{formatCount(p.thumbs)}</Text>
            </View>
          )}
        </View>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <VerifiedBadge on={p.verified} size={12} />
        </View>
      </Pressable>
    );
  };

  const target = popover?.kind === 'person' ? popover.person : null;
  const self = target?.id === meId;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View ref={rootRef} style={styles.flex} collapsable={false}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={navigation.goBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Minimize room"
          >
            <Icon name="chevron-down" size={24} color={colors.text} />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Pressable
            onPress={() =>
              setPopover(popover?.kind === 'room' ? null : { kind: 'room' })
            }
            hitSlop={10}
            style={[styles.more, popover?.kind === 'room' && styles.moreOpen]}
            accessibilityRole="button"
            accessibilityLabel={
              popover?.kind === 'room' ? 'Close menu' : 'Room options'
            }
          >
            {popover?.kind === 'room' ? (
              <MCIcon name="close" size={18} color={colors.primary} />
            ) : (
              <Icon name="ellipsis-horizontal" size={22} color={colors.text} />
            )}
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {/* Link row */}
          <View style={styles.linkRow}>
            {/* Listeners only see the pill once the host has added a link; it names the site, so nobody taps blind */}
            {(isHost || !!groupLink) && (
              <Pressable
                style={styles.linkPill}
                onPress={onLinkPress}
                accessibilityRole="button"
                accessibilityLabel={
                  isHost
                    ? groupLink
                      ? 'Edit the room link'
                      : 'Add a link to the room'
                    : `Open link to ${linkHost(groupLink)}`
                }
              >
                {isHost && !groupLink ? (
                  <Icon name="add" size={15} color="#FFFFFF" />
                ) : isHost ? (
                  <MCIcon name="pencil-outline" size={14} color="#FFFFFF" />
                ) : (
                  <MCIcon name="link-variant" size={14} color="#FFFFFF" />
                )}
                <Text style={styles.linkText} numberOfLines={1}>
                  {isHost
                    ? groupLink
                      ? `Link added · ${linkHost(groupLink)}`
                      : 'Add link'
                    : `Open ${linkHost(groupLink)}`}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={styles.chatBtn}
              onPress={() => setChatOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                unread
                  ? `Open room chat, ${unread} new message${
                      unread > 1 ? 's' : ''
                    }`
                  : 'Open room chat'
              }
            >
              <Icon name="chatbubble-ellipses" size={15} color="#FFFFFF" />
              {unread > 0 && (
                <View style={styles.unread}>
                  <Text style={styles.unreadText}>
                    {unread > 99 ? '99+' : unread}
                  </Text>
                </View>
              )}
            </Pressable>
          </View>

          <Text style={styles.speakersLabel}>Speakers</Text>
          <View style={styles.grid}>{room.stage.map(tile)}</View>

          {room.audience.length > 0 && (
            <>
              <Text style={styles.speakersLabel}>Listeners</Text>
              <View style={styles.grid}>{room.audience.map(tile)}</View>
            </>
          )}
        </ScrollView>

        {/* Bottom controls */}
        {/* Hidden while the room chat is open (chat takes the full height) */}
        {!chatOpen && (
          <View style={styles.controls}>
            <View style={styles.controlPill}>
              <Pressable
                style={styles.leaveBtn}
                onPress={() =>
                  isHost ? setPopover({ kind: 'leave' }) : leave()
                }
                accessibilityRole="button"
                accessibilityLabel="Leave room"
              >
                <MCIcon name="phone-hangup" size={16} color="#FFFFFF" />
                <Text style={styles.leaveText}>Leave room</Text>
              </Pressable>
            </View>
            <Pressable
              style={[styles.handBtn, handRaised && styles.handBtnUp]}
              onPress={() => run(api.raiseHand(id, !handRaised))}
              accessibilityRole="button"
              accessibilityState={{ selected: handRaised }}
              accessibilityLabel={handRaised ? 'Lower hand' : 'Raise hand'}
            >
              <MCIcon
                name={handRaised ? 'hand-back-right' : 'hand-back-right-outline'}
                size={24}
                color={handRaised ? '#FFFFFF' : colors.primary}
              />
            </Pressable>
            {role !== 'listener' && (
              <Pressable
                style={[
                  styles.micBtn,
                  (onCall || myMic === 'off') && styles.micBtnOff,
                ]}
                onPress={() =>
                  onCall
                    ? notify(
                        'You’re on a call, so the room can’t hear you until it ends',
                      )
                    : run(setMic(myMic === 'off'), 'Microphone unavailable')
                }
                accessibilityRole="button"
                accessibilityLabel={
                  onCall ? 'On a call' : myMic === 'off' ? 'Unmute' : 'Mute'
                }
              >
                <MCIcon
                  name={
                    onCall
                      ? 'phone-in-talk'
                      : myMic === 'off'
                      ? 'microphone-off'
                      : 'microphone'
                  }
                  size={24}
                  color="#FFFFFF"
                />
              </Pressable>
            )}
          </View>
        )}

        <ConfirmModal
          visible={confirm !== null}
          destructive
          icon={confirm === 'end' ? 'phone-hangup' : 'logout'}
          title={confirm === 'end' ? 'End room for everyone?' : 'Leave room?'}
          message={
            confirm === 'end'
              ? `“${title}” will end and all speakers and listeners will be removed.`
              : room.listeners <= 1
              ? `You’re the last one here, so “${title}” will end.`
              : isHost
              ? 'Whoever has been in the room longest becomes the host and it carries on. Use End room to close it for everyone.'
              : `You can rejoin “${title}” while it’s live.`
          }
          confirmLabel={confirm === 'end' ? 'End room' : 'Leave'}
          cancelLabel="Stay"
          onConfirm={confirmExit}
          onCancel={() => setConfirm(null)}
        />

        <ReportRoomSheet
          visible={reportOpen}
          roomId={id}
          roomTitle={title}
          onClose={() => setReportOpen(false)}
          onReported={() => patch(r => ({ ...r, reported: true }))}
        />

        <AddLinkModal
          visible={linkModal}
          value={groupLink}
          onSave={saveLink}
          onRemove={() => saveLink('')}
          onClose={() => setLinkModal(false)}
        />

        {chatOpen && (
          <RoomChat roomId={id} onClose={closeChat} bottom={insets.bottom} />
        )}

        {/* Popovers (tap outside closes) */}
        {popover && (
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        )}

        {popover?.kind === 'room' && (
          <View style={[styles.menu, styles.roomMenu]}>
            <MenuItem
              icon="information-outline"
              label="Room details"
              onPress={openDetails}
            />
            <MenuItem
              icon="account-group-outline"
              label="View participants"
              onPress={openParticipants}
            />
            <MenuItem
              icon="share-variant-outline"
              label="Share room"
              onPress={shareRoom}
            />
            {room.host.id !== meId && (
              <MenuItem
                icon="flag-outline"
                label="Report room"
                onPress={reportRoom}
                danger
              />
            )}
          </View>
        )}

        {popover?.kind === 'leave' && (
          <View style={[styles.menu, styles.leaveMenu]}>
            <Pressable
              style={styles.leaveRow}
              onPress={leave}
              accessibilityRole="button"
            >
              <MCIcon name="phone-cancel" size={16} color={colors.error} />
              <Text style={styles.leaveRowText}>Leave room</Text>
            </Pressable>
            <Pressable
              style={styles.endRow}
              onPress={endRoom}
              accessibilityRole="button"
            >
              <MCIcon name="phone-hangup" size={16} color={colors.text} />
              <Text style={styles.endRowText}>End room</Text>
            </Pressable>
          </View>
        )}

        {popover?.kind === 'person' && target && (
          <View
            style={[
              styles.menu,
              styles.speakerMenu,
              {
                // Anchor at the avatar's bottom-right, clamped inside the screen; low on the screen it opens upwards
                left: Math.max(
                  12,
                  Math.min(
                    popover.x + popover.size * 0.55,
                    width - MENU_W - 12,
                  ),
                ),
                ...(popover.y < popover.rootH / 2
                  ? { top: popover.y + popover.size * 0.7 }
                  : { bottom: popover.rootH - popover.y - popover.size * 0.3 }),
              },
            ]}
          >
            {!self && (
              <SpeakerOption
                icon="account-outline"
                label="View Profile"
                onPress={() => {
                  close();
                  openProfile({
                    id: target.id,
                    name: target.name,
                    avatar: target.avatar,
                  });
                }}
              />
            )}
            {!self && (
              <SpeakerOption
                icon={
                  room.thumbed.includes(target.id)
                    ? 'thumb-up'
                    : 'thumb-up-outline'
                }
                label={
                  room.thumbed.includes(target.id)
                    ? 'Remove thumbs up'
                    : 'Thumbs up'
                }
                onPress={() =>
                  giveThumb(target, !room.thumbed.includes(target.id))
                }
              />
            )}
            {/* Host-only moderation; a speaker can step down themselves */}
            {isHost && target.role === 'listener' && !target.invited && (
              <SpeakerOption
                icon="microphone-plus"
                label="Invite to speak"
                onPress={() =>
                  act(
                    api
                      .inviteToStage(id, target.id)
                      .then(() => notify(`Invited ${target.name} to speak`)),
                  )
                }
              />
            )}
            {(isHost || self) && target.role === 'speaker' && (
              <SpeakerOption
                icon="microphone-off"
                label="Move to audience"
                onPress={() => act(api.removeFromStage(id, target.id))}
              />
            )}
            {isHost && !self && target.role !== 'host' && (
              <SpeakerOption
                icon="account-cog-outline"
                label="Make Host"
                onPress={() => act(api.makeHost(id, target.id))}
              />
            )}
            {isHost && !self && target.id !== room.host.id && (
              <SpeakerOption
                icon="account-remove-outline"
                label="Remove from the room"
                onPress={() => removePerson(target)}
              />
            )}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
};

const MenuItem: React.FC<{
  icon: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
}> = ({ icon, label, onPress, danger }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <Pressable
      style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="menuitem"
    >
      <MCIcon
        name={icon}
        size={18}
        color={danger ? colors.error : colors.textSecondary}
      />
      <Text style={[styles.menuText, danger && styles.menuDanger]}>
        {label}
      </Text>
    </Pressable>
  );
};

const SpeakerOption: React.FC<{
  icon: string;
  label: string;
  onPress: () => void;
}> = ({ icon, label, onPress }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <Pressable
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="menuitem"
    >
      <View style={styles.optionIcon}>
        <MCIcon name={icon} size={13} color={colors.textSecondary} />
      </View>
      <Text style={styles.optionText}>{label}</Text>
    </Pressable>
  );
};

const shadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.12,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 10,
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.surface },
    flex: { flex: 1 },
    pressed: { opacity: 0.6 },

    header: {
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
      marginHorizontal: 0,
    },
    title: {
      flex: 1,
      textAlign: 'center',
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
      marginHorizontal: 8,
    },
    more: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
    },
    moreOpen: { borderWidth: 1.5, borderColor: colors.primary },

    scroll: { paddingHorizontal: H_PAD, paddingBottom: 110 },
    linkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
    },
    linkPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.primary,
      borderRadius: 999,
      paddingHorizontal: 12,
      height: 28,
      flexShrink: 1,
      marginRight: 12,
    },
    linkText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '600',
      flexShrink: 1,
    },
    chatBtn: {
      marginLeft: 'auto',
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unread: {
      position: 'absolute',
      top: -6,
      right: -8,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: '#F0183C',
      borderWidth: 1.5,
      borderColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unreadText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
    speakersLabel: {
      marginTop: 18,
      marginBottom: 12,
      fontSize: 12,
      fontWeight: '600',
      color: colors.text,
    },

    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: GAP,
      rowGap: 14,
    },
    cell: { alignItems: 'center' },
    avatarWrap: { backgroundColor: colors.border },
    avatarSpeaking: {
      borderWidth: 3,
      borderColor: '#FFFFFF',
      shadowColor: '#0F172A',
      shadowOpacity: 0.15,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 4,
    },
    avatar: { width: '100%', height: '100%' },
    avatarFallback: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: { color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
    nameRow: {
      marginTop: 6,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    name: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: '700',
      color: colors.text,
    },
    thumbs: {
      position: 'absolute',
      top: -4,
      right: -8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: 5,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    thumbsText: { fontSize: 10, fontWeight: '700', color: colors.primary },

    controls: {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    controlPill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surface,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 6,
    },
    handBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    handBtnUp: { backgroundColor: '#F5B400', borderColor: '#F5B400' },
    leaveBtn: {
      flex: 1,
      height: 30,
      borderRadius: 999,
      backgroundColor: '#F0183C',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    leaveText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
    micBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.primary,
      shadowOpacity: 0.35,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    micBtnOff: { backgroundColor: '#94A3B8', shadowColor: '#94A3B8' },

    menu: {
      position: 'absolute',
      backgroundColor: colors.surface,
      borderRadius: 12,
      ...shadow,
    },
    roomMenu: { top: 46, right: 12, width: 200, paddingVertical: 6 },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    menuText: { fontSize: 13, fontWeight: '500', color: colors.text },
    menuDanger: { color: colors.error },

    leaveMenu: { left: 22, bottom: 64, width: 180, padding: 6, gap: 4 },
    leaveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#FDECEE',
      borderRadius: 999,
      paddingHorizontal: 12,
      height: 32,
    },
    leaveRowText: { fontSize: 12, fontWeight: '600', color: colors.error },
    endRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      height: 32,
    },
    endRowText: { fontSize: 12, fontWeight: '600', color: colors.text },

    speakerMenu: { width: MENU_W, padding: 6, gap: 5 },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    optionIcon: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.textMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.text,
    },
  });
