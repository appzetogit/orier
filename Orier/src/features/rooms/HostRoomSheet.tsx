import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  ScrollView,
  ActivityIndicator,
  Platform,
  ToastAndroid,
} from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { Button } from '@components/Button';
import FastImage from '@components/FastImage';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useConfig } from '@hooks/useConfig';
import { usePhotoPicker } from '@hooks/usePhotoPicker';
import { api, type JoinedRoom } from '@services/api';
import { queryClient } from '@services/queryClient';
import { infoDialog, showError } from '@components/DialogHost';
import { clock, DAYS } from '@utils/format';

/** A room now, or (super users) an event that opens its room every day / every week. */
export type HostKind = 'room' | 'daily' | 'weekly';

const COPY = {
  room: {
    heading: 'Host a Room',
    sub: 'Start a conversation, invite people and build your audience.',
    cta: 'Create a room',
  },
  daily: {
    heading: 'Daily Event',
    sub: 'Goes live as soon as you create it, then opens by itself every day at the time you set. Everyone on Orier gets a notification.',
    cta: 'Create and go live',
  },
  weekly: {
    heading: 'Weekly Event',
    sub: 'Happens once a week on the day you pick. Your room opens by itself and everyone on Orier gets a notification.',
    cta: 'Create weekly event',
  },
};
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Mon first
const COVER = { w: 96, h: 128 }; // 3:4, like the Home event card
const hhmm = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

interface Props {
  visible: boolean;
  kind?: HostKind;
  onClose: () => void;
  /** The room is live on the server and the host has already joined it. */
  onCreate: (room: JoinedRoom) => void;
  /** `roomId`: a daily event is live already. */
  onEventCreated?: (roomId: string | null) => void;
}

export const HostRoomSheet: React.FC<Props> = ({
  visible,
  kind = 'room',
  onClose,
  onCreate,
  onEventCreated,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [interest, setInterest] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null); // HH:mm, India time
  const [weekday, setWeekday] = useState(() => new Date().getDay());
  // Uploaded as soon as it's picked (like profile photos), so Create doesn't wait on it
  // ponytail: a cover picked and then abandoned stays on disk; clean up unreferenced event uploads if it ever matters
  const [cover, setCover] = useState(''); // server URL
  const [uploading, setUploading] = useState(false);
  const [coverDrawn, setCoverDrawn] = useState(''); // the cover URL once its image has loaded
  const [iosTime, setIosTime] = useState(false);
  const [creating, setCreating] = useState(false);
  const picker = usePhotoPicker('Cover image', 'back');
  const event = kind !== 'room';
  // Limits and topics are set by the admin
  const config = useConfig();
  const s = config.data?.settings;
  const TITLE = { min: s?.roomTitleMin ?? 15, max: s?.roomTitleMax ?? 60 };
  const DESCRIPTION = { min: s?.roomDescMin ?? 20, max: s?.roomDescMax ?? 120 };

  const titleLen = title.trim().length;
  const descLen = description.trim().length;
  const valid = titleLen >= TITLE.min && descLen >= DESCRIPTION.min && (!event || (!!time && !uploading));

  const close = () => {
    setTitle('');
    setDescription('');
    setInterest(null);
    setTime(null);
    setCover('');
    setIosTime(false);
    onClose();
  };

  const pickCover = () =>
    picker.open(async uri => {
      setUploading(true);
      try {
        setCover(await api.upload(uri, 'event'));
      } catch (e) {
        showError(e, 'Couldn’t upload the cover');
      } finally {
        setUploading(false);
      }
    });

  const timeValue = () => {
    const [h, m] = (time ?? '18:00').split(':').map(Number);
    const d = new Date();
    d.setHours(h!, m!, 0, 0);
    return d;
  };
  const pickTime = () =>
    Platform.OS === 'android'
      ? DateTimePickerAndroid.open({
          value: timeValue(),
          mode: 'time',
          onChange: (e, d) => e.type === 'set' && d && setTime(hhmm(d)),
        })
      : setIosTime(o => !o);

  const create = async () => {
    setCreating(true);
    try {
      if (!event) {
        const room = await api.createRoom({ title: title.trim(), description: description.trim(), interest });
        close();
        onCreate(room);
        return;
      }
      const { roomId } = await api.createEvent({
        title: title.trim(),
        description: description.trim(),
        imageUrl: cover,
        cadence: kind,
        time: time!,
        weekday: kind === 'weekly' ? weekday : null,
      });
      close();
      queryClient.invalidateQueries({ queryKey: ['home'] });
      onEventCreated?.(roomId);
      Platform.OS === 'android'
        ? ToastAndroid.show(`${COPY[kind].heading} created`, ToastAndroid.SHORT)
        : infoDialog({ title: `${COPY[kind].heading} created` });
    } catch (e) {
      showError(e, event ? 'Couldn’t create the event' : 'Couldn’t start the room');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      {/* Full-screen dim behind the sheet so the rounded corners sit on the dark overlay */}
      <Pressable
        style={styles.backdrop}
        onPress={close}
        accessibilityLabel="Close"
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.handle} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.heading}>{COPY[kind].heading}</Text>
            <Text style={styles.sub}>{COPY[kind].sub}</Text>
            <View style={styles.divider} />

            <Field
              label="Title"
              value={title}
              onChangeText={setTitle}
              placeholder={event ? 'Title of the event' : 'Title of the room'}
              rule={TITLE}
              length={titleLen}
            />
            <Field
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Enter the description"
              rule={DESCRIPTION}
              length={descLen}
              multiline
            />

            {event && (
              <>
                <View style={styles.field}>
                  <Text style={styles.label}>Starts at</Text>
                  <Pressable
                    style={[styles.input, styles.picker]}
                    onPress={pickTime}
                    accessibilityRole="button"
                    accessibilityLabel={time ? `Starts at ${clock(time)}` : 'Select start time'}
                  >
                    <Text style={time ? styles.pickerText : styles.placeholder}>
                      {time ? clock(time) : 'Select time'}
                    </Text>
                    <Icon name="time-outline" size={20} color={colors.textSecondary} />
                  </Pressable>
                  <Text style={[styles.helper, styles.hint]}>India time (IST)</Text>
                  {iosTime && (
                    <DateTimePicker
                      value={timeValue()}
                      mode="time"
                      display="spinner"
                      onChange={(_, d) => d && setTime(hhmm(d))}
                    />
                  )}
                </View>

                {kind === 'weekly' && (
                  <View style={styles.field}>
                    <Text style={styles.label}>Day</Text>
                    <View style={styles.topics}>
                      {WEEK.map(d => {
                        const on = d === weekday;
                        return (
                          <Pressable
                            key={d}
                            onPress={() => setWeekday(d)}
                            style={[styles.topic, on && styles.topicOn]}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                          >
                            <Text style={[styles.topicText, on && styles.topicTextOn]}>{DAYS[d]}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={styles.field}>
                  <Text style={styles.label}>Cover image</Text>
                  <Pressable
                    style={[styles.cover, !cover && styles.coverEmpty]}
                    onPress={pickCover}
                    disabled={uploading}
                    accessibilityRole="button"
                    accessibilityLabel={cover ? 'Change cover image' : 'Add cover image'}
                  >
                    {uploading ? (
                      <ActivityIndicator color={colors.primary} />
                    ) : cover ? (
                      // On Android an image that finishes loading after it mounts inside this sheet never
                      // repaints; once loaded it's mounted again and draws straight from the image cache
                      <FastImage
                        key={coverDrawn === cover ? 'drawn' : 'loading'}
                        source={{ uri: cover }}
                        style={styles.coverImage}
                        onLoad={() => setCoverDrawn(cover)}
                      />
                    ) : (
                      <>
                        <Icon name="image-outline" size={26} color={colors.primary} />
                        <Text style={styles.coverText}>Add cover</Text>
                      </>
                    )}
                  </Pressable>
                  <Text style={[styles.helper, styles.hint]}>
                    {cover ? 'Tap to change · shown on Home' : 'Optional · shown on Home'}
                  </Text>
                </View>
                {picker.sheet}
              </>
            )}

            {!event && !!config.data?.interests.length && (
              <View style={styles.field}>
                <Text style={styles.label}>Topic</Text>
                <View style={styles.topics}>
                  {config.data.interests.map(t => {
                    const on = t.id === interest;
                    return (
                      <Pressable
                        key={t.id}
                        onPress={() => setInterest(on ? null : t.id)}
                        style={[styles.topic, on && styles.topicOn]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Text style={[styles.topicText, on && styles.topicTextOn]}>
                          {t.emoji ? `${t.emoji} ${t.label}` : t.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            <Button
              title={COPY[kind].cta}
              disabled={!valid || creating}
              isLoading={creating}
              onPress={create}
              left={<Icon name="add" size={22} color="#FFFFFF" />}
              style={styles.cta}
              textStyle={styles.ctaText}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  rule: { min: number; max: number };
  length: number;
  multiline?: boolean;
}> = ({ label, value, onChangeText, placeholder, rule, length, multiline }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  const tooShort = length < rule.min;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          multiline && styles.textarea,
          focused && styles.inputFocused,
        ]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        maxLength={rule.max}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
        accessibilityHint={`Minimum ${rule.min} characters`}
      />
      <View style={styles.helperRow}>
        <Text
          style={[
            styles.helper,
            tooShort ? styles.helperError : styles.helperOk,
          ]}
        >
          {tooShort ? `Min ${rule.min} characters` : 'Looks good'}
        </Text>
        <Text style={styles.counter}>
          {value.length}/{rule.max}
        </Text>
      </View>
    </View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    flex: { flex: 1, justifyContent: 'flex-end' },
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    sheet: {
      maxHeight: '90%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 22,
      paddingTop: 12,
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: 20,
    },
    heading: {
      fontSize: 26,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.3,
    },
    sub: {
      marginTop: 8,
      fontSize: 15,
      lineHeight: 22,
      color: colors.textSecondary,
    },
    divider: {
      height: 1,
      backgroundColor: colors.divider,
      marginTop: 18,
      marginBottom: 22,
    },

    field: { marginBottom: 18 },
    label: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 10,
    },
    topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    topic: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    topicOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    topicText: { fontSize: 13, fontWeight: '600', color: colors.text },
    topicTextOn: { color: '#FFFFFF' },
    input: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: colors.chipBg,
      paddingHorizontal: 16,
      fontSize: 15,
      color: colors.text,
    },
    textarea: { height: 110, paddingTop: 14 },
    inputFocused: {
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    helperRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    helper: { fontSize: 11 },
    helperError: { color: colors.error },
    helperOk: { color: colors.success },
    counter: { fontSize: 11, color: colors.textSecondary },
    hint: { marginTop: 6, color: colors.textSecondary },

    // Event: start time and cover (same 3:4 shape as the Home event card)
    picker: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    pickerText: { fontSize: 15, color: colors.text },
    placeholder: { fontSize: 15, color: colors.textMuted },
    // Grey while the cover loads; the photo rounds its own corners
    cover: {
      width: COVER.w,
      height: COVER.h,
      borderRadius: 14,
      backgroundColor: colors.chipBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    coverEmpty: {
      borderWidth: 1.2,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    coverImage: { width: COVER.w, height: COVER.h, borderRadius: 14 },
    coverText: {
      marginTop: 6,
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },

    cta: { marginTop: 6, height: 50 },
    ctaText: { fontSize: 15, fontWeight: '600' },
  });
