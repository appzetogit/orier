import FastImage from '@components/FastImage';
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { ProfileStackParamList } from '@navigation/types';
import { usePhotoPicker } from '@hooks/usePhotoPicker';
import { useAuthStore, Experience, Profile } from '../auth/authStore';
import { dateToDob, dobToDate } from '../auth/dob';
import { confirmDialog, infoDialog, showError } from '@components/DialogHost';
import { api } from '@services/api';
import { useSaveProfile } from '../auth/session';

type Props = NativeStackScreenProps<ProfileStackParamList, 'EditProfile'>;

const LONG_MAX = 3000;
const DESC_MAX = 500;
const MAX_PHOTOS = 6;

const newExperience = (): Experience => ({
  id: String(Date.now()),
  title: '',
  company: '',
  start: '',
  end: '',
  location: '',
  description: '',
});

type Draft = Pick<
  Profile,
  | 'fullName'
  | 'position'
  | 'company'
  | 'location'
  | 'linkedin'
  | 'instagram'
  | 'extraLinks'
  | 'bio'
  | 'website'
  | 'about'
  | 'photos'
  | 'experiences'
  | 'avatarUri'
>;

export const EditProfileScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const store = useAuthStore();
  const picker = usePhotoPicker();
  const avatarPicker = usePhotoPicker('Change photo', 'front', true);
  const { saving, save: saveMe } = useSaveProfile();
  const [uploading, setUploading] = useState(false);
  // Uploaded straight after cropping, so the preview here is exactly what people will see
  const pickAvatar = () =>
    avatarPicker.open((uri, crop) => {
      setUploading(true);
      api
        .upload(uri, 'avatar', crop)
        .then(avatarUri => set({ avatarUri }))
        .catch(e => showError(e, 'Couldn’t upload your photo'))
        .finally(() => setUploading(false));
    });

  const [d, setD] = useState<Draft>(() => ({
    fullName: store.fullName,
    position: store.position,
    company: store.company,
    location: store.location,
    linkedin: store.linkedin,
    instagram: store.instagram,
    extraLinks: store.extraLinks,
    bio: store.bio,
    website: store.website,
    about: store.about,
    photos: store.photos,
    experiences: store.experiences.length
      ? store.experiences
      : [newExperience()],
    avatarUri: store.avatarUri,
  }));
  // Back / swipe with unsaved edits asks first instead of silently dropping them
  const dirty = useRef(false);
  const set = (patch: Partial<Draft>) => {
    dirty.current = true;
    setD(x => ({ ...x, ...patch }));
  };
  useEffect(
    () =>
      navigation.addListener('beforeRemove', e => {
        if (!dirty.current) return;
        e.preventDefault();
        confirmDialog({
          icon: 'alert-outline',
          title: 'Discard changes?',
          message: 'Your edits haven’t been saved.',
          confirmLabel: 'Discard',
          cancelLabel: 'Keep editing',
          destructive: true,
        }).then(ok => {
          if (!ok) return;
          dirty.current = false;
          navigation.dispatch(e.data.action);
        });
      }),
    [navigation],
  );
  const setExp = (id: string, patch: Partial<Experience>) =>
    set({
      experiences: d.experiences.map(x =>
        x.id === id ? { ...x, ...patch } : x,
      ),
    });

  const pickDate = (
    x: { id: string; start: string; end: string },
    key: 'start' | 'end',
  ) => {
    // ponytail: Android dialog only, matches PersonalDetails; add iOS inline picker when iOS ships
    if (Platform.OS !== 'android') return;
    DateTimePickerAndroid.open({
      value: dobToDate(x[key]) ?? new Date(),
      // End can't be before start, start can't be after end
      minimumDate: key === 'end' ? dobToDate(x.start) ?? undefined : undefined,
      mode: 'date',
      maximumDate: (key === 'start' && dobToDate(x.end)) || new Date(),
      onChange: (e, date) =>
        e.type === 'set' && date && setExp(x.id, { [key]: dateToDob(date) }),
    });
  };

  const save = async () => {
    if (!d.fullName.trim()) {
      return infoDialog({
        icon: 'account-alert-outline',
        title: 'Full name is required',
        message: 'Add your name so people can recognize you.',
      });
    }
    // Drop experience cards left completely empty
    const experiences = d.experiences.filter(
      x => x.title.trim() || x.company.trim(),
    );
    // Newly picked photos are still local files: upload them, keep the rest
    const { avatarUri, ...fields } = d;
    setUploading(true);
    const upload = (uri: string | null, kind: 'avatar' | 'photo') =>
      !uri || uri.startsWith('http') ? uri : api.upload(uri, kind);
    const urls = await Promise.all([
      upload(avatarUri, 'avatar'),
      ...d.photos.map(p => upload(p, 'photo')),
    ])
      .catch(e => {
        showError(e, 'Couldn’t upload a photo');
        return null;
      })
      .finally(() => setUploading(false));
    if (!urls) return;
    const [avatarUrl, ...photos] = urls;
    saveMe(
      {
        ...fields,
        fullName: d.fullName.trim(),
        avatarUrl,
        photos: photos as string[],
        experiences,
        extraLinks: d.extraLinks.filter(Boolean),
      },
      () => {
        dirty.current = false;
        navigation.goBack();
      },
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={navigation.goBack}
          style={styles.back}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Edit Profile</Text>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Photo */}
          <Label icon="camera-outline" text="Profile Photo" />
          <View style={styles.photoCard}>
            <View>
              {d.avatarUri ? (
                <FastImage
                  source={{ uri: d.avatarUri }}
                  style={styles.avatar}
                />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Icon name="person" size={30} color="#FFFFFF" />
                </View>
              )}
              <View style={styles.avatarPlus}>
                <Icon name="add" size={12} color={colors.text} />
              </View>
            </View>
            <View style={styles.flex}>
              <View style={styles.photoBtns}>
                <Pressable
                  style={[styles.smallBtn, styles.smallPrimary]}
                  onPress={pickAvatar}
                  accessibilityRole="button"
                >
                  <MCIcon name="camera-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.smallPrimaryText}>Change Photo</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.smallBtn,
                    styles.smallGray,
                    !d.avatarUri && styles.disabled,
                  ]}
                  disabled={!d.avatarUri}
                  onPress={() => set({ avatarUri: null })}
                  accessibilityRole="button"
                >
                  <MCIcon
                    name="trash-can-outline"
                    size={14}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.smallGrayText}>Remove</Text>
                </Pressable>
              </View>
              <Text style={styles.photoHint}>
                Recommended size: 400 × 400 px
              </Text>
              <Text style={styles.photoHint}>
                File type: JPG, PNG (Max 5MB)
              </Text>
            </View>
          </View>

          <Label icon="account-outline" text="Full Name" required />
          <Field
            value={d.fullName}
            onChangeText={t => set({ fullName: t })}
            maxLength={60}
            placeholder="Your full name"
          />

          <View style={styles.row}>
            <View style={styles.flex}>
              <Label icon="briefcase-outline" text="Current work" />
              <Field
                value={d.position}
                onChangeText={t => set({ position: t })}
                maxLength={80}
                placeholder="Product Designer"
              />
            </View>
            <View style={styles.flex}>
              <Label icon="office-building-outline" text="Current company" />
              <Field
                value={d.company}
                onChangeText={t => set({ company: t })}
                maxLength={80}
                placeholder="Google"
              />
            </View>
          </View>

          <Label icon="map-marker-outline" text="Location" />
          <Field
            value={d.location}
            onChangeText={t => set({ location: t })}
            maxLength={80}
            placeholder="City, Country"
          />

          <Label icon="linkedin" text="LinkedIn" />
          <Field
            value={d.linkedin}
            onChangeText={t => set({ linkedin: t })}
            placeholder="linkedin.com/in/username"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Label icon="instagram" text="Instagram" />
          <Field
            value={d.instagram}
            onChangeText={t => set({ instagram: t })}
            placeholder="instagram.com/username"
            autoCapitalize="none"
            keyboardType="url"
          />
          {d.extraLinks.map((link, i) => (
            <View key={i} style={styles.extraRow}>
              <View style={styles.flex}>
                <Field
                  value={link}
                  onChangeText={t =>
                    set({
                      extraLinks: d.extraLinks.map((l, j) => (j === i ? t : l)),
                    })
                  }
                  placeholder="https://"
                  autoCapitalize="none"
                  keyboardType="url"
                />
              </View>
              <Pressable
                onPress={() =>
                  set({ extraLinks: d.extraLinks.filter((_, j) => j !== i) })
                }
                hitSlop={8}
                accessibilityLabel="Remove link"
              >
                <Icon name="close-circle" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
          ))}
          {d.extraLinks.length < 5 && ( // backend caps extraLinks at 5
            <AddRow
              text="Add Link"
              onPress={() => set({ extraLinks: [...d.extraLinks, ''] })}
            />
          )}

          <Label icon="text-box-outline" text="Bio" />
          <Field
            value={d.bio}
            onChangeText={t => set({ bio: t })}
            placeholder="A short intro"
            multiline
            maxLength={LONG_MAX}
            counter
          />

          <Label icon="web" text="Website" />
          <Field
            value={d.website}
            onChangeText={t => set({ website: t })}
            placeholder="yourwebsite.com"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Label icon="text-box-outline" text="About" />
          <Field
            value={d.about}
            onChangeText={t => set({ about: t })}
            placeholder="Tell people about your work"
            multiline
            tall
            maxLength={LONG_MAX}
            counter
          />

          <Label icon="image-multiple-outline" text="Photos" />
          <View style={styles.photosCard}>
            {d.photos.map((uri, i) => (
              <View key={`${uri}-${i}`}>
                <FastImage source={{ uri }} style={styles.thumb} />
                <Pressable
                  style={styles.thumbEdit}
                  onPress={() =>
                    picker.open(u =>
                      set({
                        photos: d.photos.map((p, j) => (j === i ? u : p)),
                      }),
                    )
                  }
                  hitSlop={6}
                  accessibilityLabel="Replace photo"
                >
                  <MCIcon name="pencil" size={11} color={colors.primary} />
                </Pressable>
                <Pressable
                  style={styles.thumbRemove}
                  onPress={async () => {
                    const ok = await confirmDialog({
                      icon: 'image-remove',
                      title: 'Remove this photo?',
                      message:
                        'It will be removed from your profile when you save.',
                      confirmLabel: 'Remove',
                      destructive: true,
                    });
                    if (ok) set({ photos: d.photos.filter((_, j) => j !== i) });
                  }}
                  hitSlop={6}
                  accessibilityLabel="Remove photo"
                >
                  <MCIcon name="close" size={11} color={colors.error} />
                </Pressable>
              </View>
            ))}
            {d.photos.length < MAX_PHOTOS && (
              <Pressable
                style={styles.addPhoto}
                onPress={() =>
                  picker.open(u => set({ photos: [...d.photos, u] }))
                }
                accessibilityRole="button"
                accessibilityLabel="Add photos"
              >
                <Icon name="add" size={24} color={colors.textMuted} />
                <Text style={styles.addPhotoText}>Add Photos</Text>
              </Pressable>
            )}
          </View>

          <Label icon="briefcase-outline" text="Experience" />
          {d.experiences.map(x => (
            <View key={x.id} style={styles.expCard}>
              {d.experiences.length > 1 && (
                <Pressable
                  style={styles.expRemove}
                  onPress={() =>
                    set({
                      experiences: d.experiences.filter(e => e.id !== x.id),
                    })
                  }
                  hitSlop={8}
                  accessibilityLabel="Remove experience"
                >
                  <Icon name="close" size={16} color={colors.textMuted} />
                </Pressable>
              )}
              <MiniLabel icon="account-outline" text="Position Name" />
              <Field
                small
                value={x.title}
                onChangeText={t => setExp(x.id, { title: t })}
                maxLength={80}
                placeholder="Design Lead"
              />
              <MiniLabel icon="office-building-outline" text="Company" />
              <Field
                small
                value={x.company}
                onChangeText={t => setExp(x.id, { company: t })}
                maxLength={80}
                placeholder="Orier"
              />
              <View style={styles.row}>
                <View style={styles.flex}>
                  <MiniLabel icon="calendar-blank-outline" text="Start" />
                  <DateField
                    value={x.start}
                    placeholder="DD/MM/YYYY"
                    onPress={() => pickDate(x, 'start')}
                  />
                </View>
                <View style={styles.flex}>
                  <MiniLabel icon="calendar-blank-outline" text="End" />
                  <DateField
                    value={x.end}
                    placeholder="Present"
                    onPress={() => pickDate(x, 'end')}
                  />
                </View>
              </View>
              <MiniLabel icon="map-marker-outline" text="Location" />
              <Field
                small
                value={x.location}
                onChangeText={t => setExp(x.id, { location: t })}
                maxLength={80}
                placeholder="San Francisco, CA"
              />
              <MiniLabel icon="text-box-outline" text="Description" />
              <Field
                small
                multiline
                value={x.description}
                onChangeText={t => setExp(x.id, { description: t })}
                placeholder="What did you do there?"
                maxLength={DESC_MAX}
                counter
              />
            </View>
          ))}
          <AddRow
            text="Add more experience."
            onPress={() =>
              set({ experiences: [...d.experiences, newExperience()] })
            }
          />

          <Button
            title="Save Changes"
            onPress={save}
            isLoading={uploading || saving}
            style={styles.save}
          />
        </ScrollView>
      </KeyboardAvoidingView>
      {picker.sheet}
      {avatarPicker.sheet}
    </SafeAreaView>
  );
};

/* ---------- small pieces ---------- */

const Label: React.FC<{ icon: string; text: string; required?: boolean }> = ({
  icon,
  text,
  required,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <View style={styles.label}>
      <MCIcon name={icon} size={16} color={colors.text} />
      <Text style={styles.labelText}>
        {text}
        {required && <Text style={styles.required}> *</Text>}
      </Text>
    </View>
  );
};

const MiniLabel: React.FC<{ icon: string; text: string }> = ({
  icon,
  text,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <View style={styles.miniLabel}>
      <MCIcon name={icon} size={12} color={colors.text} />
      <Text style={styles.miniLabelText}>{text}</Text>
    </View>
  );
};

const Field: React.FC<
  TextInputProps & { small?: boolean; tall?: boolean; counter?: boolean }
> = ({
  small,
  tall,
  counter,
  multiline,
  maxLength,
  value = '',
  style,
  ...rest
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <TextInput
        {...rest}
        value={value}
        multiline={multiline}
        maxLength={maxLength}
        textAlignVertical={multiline ? 'top' : 'center'}
        placeholderTextColor={colors.textMuted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          small ? styles.inputSmall : styles.input,
          multiline &&
            (tall
              ? styles.textareaTall
              : small
              ? styles.textareaSmall
              : styles.textarea),
          focused && styles.inputFocused,
          style,
        ]}
      />
      {counter && maxLength && (
        <Text style={styles.counter}>
          {value.length}/{maxLength}
        </Text>
      )}
    </View>
  );
};

const DateField: React.FC<{
  value: string;
  placeholder: string;
  onPress: () => void;
}> = ({ value, placeholder, onPress }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <Pressable
      style={[styles.inputSmall, styles.dateField]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Text style={[styles.dateText, !value && { color: colors.textMuted }]}>
        {value || placeholder}
      </Text>
      <MCIcon
        name="calendar-blank-outline"
        size={14}
        color={colors.textSecondary}
      />
    </Pressable>
  );
};

const AddRow: React.FC<{ text: string; onPress: () => void }> = ({
  text,
  onPress,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <Pressable
      style={styles.addRow}
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
    >
      <MCIcon name="plus-circle" size={16} color={colors.primary} />
      <Text style={styles.addRowText}>{text}</Text>
    </Pressable>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    back: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    headerTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
    scroll: { paddingHorizontal: 16, paddingBottom: 32 },
    row: { flexDirection: 'row', gap: 10 },
    disabled: { opacity: 0.5 },

    label: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 18,
      marginBottom: 8,
    },
    labelText: { fontSize: 14, fontWeight: '700', color: colors.text },
    required: { color: colors.error },
    miniLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 8,
      marginBottom: 4,
    },
    miniLabelText: { fontSize: 11, fontWeight: '600', color: colors.text },

    fieldWrap: {},
    input: {
      height: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      fontSize: 14,
      color: colors.text,
    },
    inputSmall: {
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: colors === lightColors ? '#EDF1F7' : colors.background,
      paddingHorizontal: 10,
      fontSize: 12,
      color: colors.text,
    },
    textarea: { height: 100, paddingTop: 12 },
    textareaTall: { height: 140, paddingTop: 12 },
    textareaSmall: { height: 64, paddingTop: 8 },
    inputFocused: { borderColor: colors.primary },
    counter: {
      alignSelf: 'flex-end',
      marginTop: 4,
      fontSize: 10,
      color: colors.textMuted,
    },

    photoCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: 12,
    },
    avatar: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.border,
    },
    avatarFallback: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarPlus: {
      position: 'absolute',
      right: -2,
      bottom: 0,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoBtns: { flexDirection: 'row', gap: 8, marginBottom: 6 },
    smallBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 30,
      paddingHorizontal: 12,
      borderRadius: 999,
    },
    smallPrimary: { backgroundColor: colors.primary },
    smallPrimaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
    smallGray: { backgroundColor: colors.chipBg },
    smallGrayText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    photoHint: { fontSize: 10, color: colors.textMuted },

    extraRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
    },
    addRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 10,
      alignSelf: 'flex-start',
    },
    addRowText: { fontSize: 12, fontWeight: '600', color: colors.primary },

    photosCard: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: 8,
    },
    thumb: {
      width: 74,
      height: 74,
      borderRadius: 10,
      backgroundColor: colors.border,
    },
    thumbRemove: {
      position: 'absolute',
      top: 4,
      left: 4,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    thumbEdit: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPhoto: {
      width: 74,
      height: 74,
      borderRadius: 10,
      backgroundColor: colors.chipBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPhotoText: { fontSize: 10, color: colors.textMuted, marginTop: 2 },

    expCard: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: 12,
      marginBottom: 8,
    },
    expRemove: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
    dateField: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    dateText: { fontSize: 12, color: colors.text },

    save: { marginTop: 24 },
  });
