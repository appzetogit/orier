import FastImage from '@components/FastImage';
import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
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
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { ProfileStackParamList } from '@navigation/types';
import { usePhotoPicker } from '@hooks/usePhotoPicker';
import {
  useAuthStore,
  Education,
  Experience,
  Profile,
} from '../auth/authStore';
import { dateToDob, dobToDate } from '../auth/dob';
import { confirmDialog, showError } from '@components/DialogHost';
import { api, type MePatch } from '@services/api';
import type { ApiError } from '@services/apiClient';
import { queryClient } from '@services/queryClient';
import { applyMe } from '../auth/session';

type Props = NativeStackScreenProps<ProfileStackParamList, 'EditProfile'>;

const LONG_MAX = 3000;
const DESC_MAX = 500;
const EDU_DESC_MAX = 300;
const MAX_PHOTOS = 6;
const MAX_EDUCATION = 10; // backend caps it

const newExperience = (): Experience => ({
  id: String(Date.now()),
  title: '',
  company: '',
  start: '',
  end: '',
  location: '',
  description: '',
});
const newEducation = (): Education => ({
  id: String(Date.now()),
  school: '',
  degree: '',
  field: '',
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
  | 'education'
  | 'avatarUri'
>;

type Key = keyof Draft;
type TextKey = { [K in Key]: Draft[K] extends string ? K : never }[Key];

/** One field, the way the server stores it. */
const toPatch = (d: Draft, k: Key): MePatch => {
  if (k === 'fullName') return { fullName: d.fullName.trim() };
  if (k === 'avatarUri') return { avatarUrl: d.avatarUri };
  // Links and experience cards that are still empty aren't saved
  if (k === 'extraLinks')
    return { extraLinks: d.extraLinks.filter(l => l.trim()) };
  if (k === 'experiences')
    return {
      experiences: d.experiences.filter(
        x => x.title.trim() || x.company.trim(),
      ),
    };
  if (k === 'education')
    return {
      education: d.education.filter(
        x => x.school.trim() || x.degree.trim() || x.field.trim(),
      ),
    };
  return { [k]: d[k] };
};
const unsaved = (d: Draft, saved: Draft) =>
  (Object.keys(d) as Key[]).filter(
    k => JSON.stringify(toPatch(d, k)) !== JSON.stringify(toPatch(saved, k)),
  );

/** Saves a moment after each change. One request per field, so one bad link doesn't hold back the rest. */
function useAutoSave(initial: () => Draft) {
  const [d, setD] = useState(initial);
  const draft = useRef(d);
  const saved = useRef(d);
  const running = useRef<Promise<void> | null>(null);
  const [saving, setSaving] = useState(false);
  const [offline, setOffline] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});

  const set = (patch: Partial<Draft> | ((x: Draft) => Partial<Draft>)) => {
    const x = draft.current;
    draft.current = {
      ...x,
      ...(typeof patch === 'function' ? patch(x) : patch),
    };
    setD(draft.current);
  };

  const run = async () => {
    const refused = new Map<Key, { d: Draft; message: string }>();
    let failed = false;
    while (!failed) {
      const now = draft.current;
      const key = unsaved(now, saved.current).find(k => {
        const r = refused.get(k);
        return !r || r.d[k] !== now[k]; // refused, and not edited since
      });
      if (!key) break;
      setSaving(true);
      try {
        applyMe(await api.updateMe(toPatch(now, key)));
        saved.current = { ...saved.current, [key]: now[key] };
        refused.delete(key);
      } catch (e) {
        const { status, message } = e as ApiError;
        if (status === 400) refused.set(key, { d: now, message });
        else failed = true; // no network, server down: tried again below
      }
    }
    setErrors(
      Object.fromEntries([...refused].map(([k, r]) => [k, r.message])),
    );
    setOffline(failed);
    setSaving(false);
  };
  const saveNow = () =>
    (running.current ??= run().finally(() => {
      running.current = null;
    }));

  useEffect(() => {
    const t = setTimeout(saveNow, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);
  useEffect(() => {
    if (!offline) return;
    const t = setInterval(saveNow, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline]);
  // Timers stop in the background: save before the app goes there
  useEffect(() => {
    const s = AppState.addEventListener('change', state => {
      if (state !== 'active') saveNow();
    });
    return () => s.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    d,
    set,
    errors,
    saveNow,
    isDirty: () => unsaved(draft.current, saved.current).length > 0,
    status: offline
      ? 'Not saved yet, check your internet'
      : saving
      ? 'Saving…'
      : Object.keys(errors).length
      ? 'Some changes aren’t saved'
      : unsaved(d, saved.current).length
      ? 'Saving…'
      : 'All changes saved',
  };
}

export const EditProfileScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const store = useAuthStore();
  const picker = usePhotoPicker();
  const avatarPicker = usePhotoPicker('Change photo', 'front', true);
  const { d, set, errors, saveNow, isDirty, status } = useAutoSave(() => ({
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
    education: store.education.length ? store.education : [newEducation()],
    avatarUri: store.avatarUri,
  }));
  const text = (k: TextKey) => ({
    value: d[k],
    onChangeText: (t: string) => set({ [k]: t }),
    error: errors[k],
  });

  // Uploaded straight after picking, so the preview here is exactly what people will see
  const [uploading, setUploading] = useState(false);
  const upload = useRef<Promise<void> | null>(null);
  const addUpload = (
    file: Promise<string>,
    put: (url: string, x: Draft) => Partial<Draft>,
  ) => {
    setUploading(true);
    upload.current = file
      .then(url => set(x => put(url, x)))
      .catch(e => showError(e, 'Couldn’t upload your photo'))
      .finally(() => {
        upload.current = null;
        setUploading(false);
      });
  };
  const pickAvatar = () =>
    avatarPicker.open((uri, crop) =>
      addUpload(api.upload(uri, 'avatar', crop), avatarUri => ({ avatarUri })),
    );

  /** Waits for what's still being saved, but not for long: a dead network shouldn't hold anyone here. */
  const settle = () =>
    Promise.race([
      Promise.resolve(upload.current).then(saveNow),
      new Promise<void>(r => setTimeout(r, 4000)),
    ]);

  const preview = async () => {
    await settle();
    queryClient.removeQueries({ queryKey: ['profile', store.id] });
    navigation.navigate('UserProfile', {
      person: { id: store.id, name: d.fullName, avatar: d.avatarUri },
    });
  };
  // Leaving right after typing finishes the save first, and asks only if something couldn't be saved
  const leaving = useRef<'no' | 'asking' | 'yes'>('no');
  useEffect(
    () =>
      navigation.addListener('beforeRemove', async e => {
        const busy = () => isDirty() || !!upload.current;
        if (leaving.current === 'yes' || !busy()) return;
        e.preventDefault();
        if (leaving.current === 'asking') return;
        leaving.current = 'asking';
        await settle();
        const ok =
          !busy() ||
          (await confirmDialog({
            title: 'Leave without saving?',
            message: 'Some of your changes aren’t saved yet.',
            confirmLabel: 'Leave',
            cancelLabel: 'Keep editing',
            destructive: true,
          }));
        leaving.current = ok ? 'yes' : 'no';
        if (ok) navigation.dispatch(e.data.action);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation],
  );
  const setExp = (id: string, patch: Partial<Experience>) =>
    set(s => ({
      experiences: s.experiences.map(x =>
        x.id === id ? { ...x, ...patch } : x,
      ),
    }));
  const removeExp = async (x: Experience) => {
    const ok =
      !(x.title.trim() || x.company.trim()) ||
      (await confirmDialog({
        title: 'Remove this experience?',
        message: 'It will be removed from your profile.',
        confirmLabel: 'Remove',
        destructive: true,
      }));
    if (ok)
      set(s => ({ experiences: s.experiences.filter(e => e.id !== x.id) }));
  };
  const setEdu = (id: string, patch: Partial<Education>) =>
    set(s => ({
      education: s.education.map(x => (x.id === id ? { ...x, ...patch } : x)),
    }));
  const removeEdu = async (x: Education) => {
    const ok =
      !(x.school.trim() || x.degree.trim() || x.field.trim()) ||
      (await confirmDialog({
        title: 'Remove this education?',
        message: 'It will be removed from your profile.',
        confirmLabel: 'Remove',
        destructive: true,
      }));
    if (ok) set(s => ({ education: s.education.filter(e => e.id !== x.id) }));
  };
  const removeAvatar = async () => {
    const ok = await confirmDialog({
      title: 'Remove your photo?',
      message: 'It will be removed from your profile.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (ok) set({ avatarUri: null });
  };

  /** `endAhead`: the end may be in the future (an expected graduation). */
  const pickDate = (
    x: { start: string; end: string },
    key: 'start' | 'end',
    save: (dmy: string) => void,
    endAhead = false,
  ) => {
    // ponytail: Android dialog only, matches PersonalDetails; add iOS inline picker when iOS ships
    if (Platform.OS !== 'android') return;
    DateTimePickerAndroid.open({
      value: dobToDate(x[key]) ?? new Date(),
      // End can't be before start, start can't be after end
      minimumDate: key === 'end' ? dobToDate(x.start) ?? undefined : undefined,
      mode: 'date',
      maximumDate:
        key === 'start'
          ? dobToDate(x.end) || new Date()
          : endAhead
          ? undefined
          : new Date(),
      onChange: (e, date) => e.type === 'set' && date && save(dateToDob(date)),
    });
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
        <View style={styles.flex}>
          <Text style={styles.headerTitle}>Edit Profile</Text>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {uploading ? 'Uploading photo…' : status}
          </Text>
        </View>
        <Pressable
          onPress={preview}
          style={styles.preview}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Preview profile"
        >
          <Icon name="eye-outline" size={16} color={colors.primary} />
          <Text style={styles.previewText}>Preview</Text>
        </Pressable>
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
                  style={[
                    styles.smallBtn,
                    styles.smallPrimary,
                    uploading && styles.disabled,
                  ]}
                  onPress={pickAvatar}
                  disabled={uploading}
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
                  onPress={removeAvatar}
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
            {...text('fullName')}
            maxLength={60}
            placeholder="Your full name"
          />

          <View style={styles.row}>
            <View style={styles.flex}>
              <Label icon="briefcase-outline" text="Current work" />
              <Field
                {...text('position')}
                maxLength={80}
                placeholder="Product Designer"
              />
            </View>
            <View style={styles.flex}>
              <Label icon="office-building-outline" text="Current company" />
              <Field
                {...text('company')}
                maxLength={80}
                placeholder="Google"
              />
            </View>
          </View>

          <Label icon="map-marker-outline" text="Location" />
          <Field
            {...text('location')}
            maxLength={80}
            placeholder="City, Country"
          />

          <Label icon="linkedin" text="LinkedIn" />
          <Field
            {...text('linkedin')}
            placeholder="linkedin.com/in/username"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Label icon="instagram" text="Instagram" />
          <Field
            {...text('instagram')}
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
          <FieldError text={errors.extraLinks} />
          {d.extraLinks.length < 5 && ( // backend caps extraLinks at 5
            <AddRow
              text="Add Link"
              onPress={() => set({ extraLinks: [...d.extraLinks, ''] })}
            />
          )}

          <Label icon="text-box-outline" text="Bio" />
          <Field
            {...text('bio')}
            placeholder="A short intro"
            multiline
            maxLength={LONG_MAX}
            counter
          />

          <Label icon="web" text="Website" />
          <Field
            {...text('website')}
            placeholder="yourwebsite.com"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Label icon="text-box-outline" text="About" />
          <Field
            {...text('about')}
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
                      addUpload(api.upload(u, 'photo'), (url, x) => ({
                        photos: x.photos.map(p => (p === uri ? url : p)),
                      })),
                    )
                  }
                  disabled={uploading}
                  hitSlop={6}
                  accessibilityLabel="Replace photo"
                >
                  <MCIcon name="pencil" size={11} color={colors.primary} />
                </Pressable>
                <Pressable
                  style={styles.thumbRemove}
                  onPress={async () => {
                    const ok = await confirmDialog({
                      title: 'Remove this photo?',
                      message: 'It will be removed from your profile.',
                      confirmLabel: 'Remove',
                      destructive: true,
                    });
                    if (ok)
                      set(x => ({ photos: x.photos.filter(p => p !== uri) }));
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
                  picker.open(u =>
                    addUpload(api.upload(u, 'photo'), (url, x) => ({
                      photos: [...x.photos, url],
                    })),
                  )
                }
                disabled={uploading}
                accessibilityRole="button"
                accessibilityLabel="Add photos"
              >
                <Icon name="add" size={24} color={colors.textMuted} />
                <Text style={styles.addPhotoText}>
                  {uploading ? 'Uploading…' : 'Add Photos'}
                </Text>
              </Pressable>
            )}
          </View>

          <Label icon="briefcase-outline" text="Experience" />
          {d.experiences.map(x => (
            <View key={x.id} style={styles.expCard}>
              {d.experiences.length > 1 && (
                <Pressable
                  style={styles.expRemove}
                  onPress={() => removeExp(x)}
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
                    onPress={() =>
                      pickDate(x, 'start', start => setExp(x.id, { start }))
                    }
                  />
                </View>
                <View style={styles.flex}>
                  <MiniLabel icon="calendar-blank-outline" text="End" />
                  <DateField
                    value={x.end}
                    placeholder="Present"
                    onPress={() =>
                      pickDate(x, 'end', end => setExp(x.id, { end }))
                    }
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
          <FieldError text={errors.experiences} />
          <AddRow
            text="Add more experience."
            onPress={() =>
              set({ experiences: [...d.experiences, newExperience()] })
            }
          />

          <Label icon="school-outline" text="Education" />
          {d.education.map(x => (
            <View key={x.id} style={styles.expCard}>
              {d.education.length > 1 && (
                <Pressable
                  style={styles.expRemove}
                  onPress={() => removeEdu(x)}
                  hitSlop={8}
                  accessibilityLabel="Remove education"
                >
                  <Icon name="close" size={16} color={colors.textMuted} />
                </Pressable>
              )}
              <MiniLabel
                icon="office-building-outline"
                text="College or University"
              />
              <Field
                small
                value={x.school}
                onChangeText={t => setEdu(x.id, { school: t })}
                maxLength={100}
                placeholder="California College of the Arts"
              />
              <View style={styles.row}>
                <View style={styles.flex}>
                  <MiniLabel icon="school-outline" text="Degree" />
                  <Field
                    small
                    value={x.degree}
                    onChangeText={t => setEdu(x.id, { degree: t })}
                    maxLength={100}
                    placeholder="BFA"
                  />
                </View>
                <View style={styles.flex}>
                  <MiniLabel icon="book-open-outline" text="Field of study" />
                  <Field
                    small
                    value={x.field}
                    onChangeText={t => setEdu(x.id, { field: t })}
                    maxLength={100}
                    placeholder="Interaction Design"
                  />
                </View>
              </View>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <MiniLabel icon="calendar-blank-outline" text="Start year" />
                  <DateField
                    value={x.start}
                    placeholder="DD/MM/YYYY"
                    onPress={() =>
                      pickDate(x, 'start', start => setEdu(x.id, { start }))
                    }
                  />
                </View>
                <View style={styles.flex}>
                  <MiniLabel icon="calendar-blank-outline" text="End year" />
                  <DateField
                    value={x.end}
                    placeholder="DD/MM/YYYY"
                    onPress={() =>
                      pickDate(x, 'end', end => setEdu(x.id, { end }), true)
                    }
                  />
                </View>
              </View>
              <MiniLabel icon="map-marker-outline" text="Location" />
              <Field
                small
                value={x.location}
                onChangeText={t => setEdu(x.id, { location: t })}
                maxLength={80}
                placeholder="San Francisco, CA"
              />
              <MiniLabel icon="text-box-outline" text="Description (Optional)" />
              <Field
                small
                multiline
                value={x.description}
                onChangeText={t => setEdu(x.id, { description: t })}
                placeholder="Activities, projects, achievements"
                maxLength={EDU_DESC_MAX}
                counter
              />
            </View>
          ))}
          <FieldError text={errors.education} />
          {d.education.length < MAX_EDUCATION && (
            <AddRow
              text="Add more Education."
              onPress={() =>
                set({ education: [...d.education, newEducation()] })
              }
            />
          )}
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

const FieldError: React.FC<{ text?: string }> = ({ text }) => {
  const styles = useStyles(getStyles);
  return text ? <Text style={styles.errorText}>{text}</Text> : null;
};

const Field: React.FC<
  TextInputProps & {
    small?: boolean;
    tall?: boolean;
    counter?: boolean;
    /** Why it couldn't be saved. */
    error?: string;
  }
> = ({
  small,
  tall,
  counter,
  error,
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
          !!error && styles.inputError,
          style,
        ]}
      />
      {counter && maxLength && (
        <Text style={styles.counter}>
          {value.length}/{maxLength}
        </Text>
      )}
      <FieldError text={error} />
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
    status: { marginTop: 1, fontSize: 11, color: colors.textSecondary },
    preview: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 34,
      paddingHorizontal: 12,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    previewText: { fontSize: 13, fontWeight: '600', color: colors.primary },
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
    inputError: { borderColor: colors.error },
    errorText: { marginTop: 4, fontSize: 11, color: colors.error },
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
  });
