import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import DateTimePicker, {
  DateTimePickerAndroid,
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { Input } from '@components/Input';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { dobToIso, Gender, useAuthStore } from '../authStore';
import { useSaveProfile } from '../session';
import { AuthScreen, NextButton, Spacer } from '../components/AuthScreen';
import { dateToDob, dobToDate, isValidDob } from '../dob';

const GENDERS: Gender[] = ['Male', 'Female'];
const MIN_DATE = new Date(1900, 0, 1);
const DEFAULT_DATE = new Date(2000, 0, 1);
// Members must be 18+ (the server enforces it too)
const MAX_DATE = new Date(new Date().getFullYear() - 18, new Date().getMonth(), new Date().getDate());

type Props = NativeStackScreenProps<RootStackParamList, 'PersonalDetails'>;

export const PersonalDetailsScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const fullName = useAuthStore(s => s.fullName);
  const gender = useAuthStore(s => s.gender);
  const dob = useAuthStore(s => s.dob);
  const update = useAuthStore(s => s.update);
  const [iosPickerOpen, setIosPickerOpen] = useState(false);

  const { saving, save } = useSaveProfile();
  const valid = fullName.trim().length > 1 && !!gender && isValidDob(dob) && dobToDate(dob)! <= MAX_DATE;
  const pickerValue = dobToDate(dob) ?? DEFAULT_DATE;

  const onPick = (e: DateTimePickerEvent, date?: Date) => {
    if (e.type === 'set' && date) update({ dob: dateToDob(date) });
  };

  const openCalendar = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: pickerValue,
        mode: 'date',
        minimumDate: MIN_DATE,
        maximumDate: MAX_DATE,
        onChange: onPick,
      });
    } else {
      setIosPickerOpen(o => !o);
    }
  };

  return (
    <AuthScreen title="Let’s get to know you.">
      <View style={styles.form}>
        <Input
          label="Full name"
          placeholder="Enter your full name"
          value={fullName}
          onChangeText={t => update({ fullName: t })}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          maxLength={60}
        />

        <Text style={styles.label}>Gender</Text>
        <View style={styles.radioRow} accessibilityRole="radiogroup">
          {GENDERS.map(g => {
            const on = gender === g;
            return (
              <Pressable
                key={g}
                style={styles.radio}
                onPress={() => update({ gender: g })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                hitSlop={6}
              >
                <View style={[styles.circle, on && styles.circleOn]}>
                  {on && <View style={styles.dot} />}
                </View>
                <Text style={[styles.radioText, on && styles.radioTextOn]}>
                  {g}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Read-only field: tapping anywhere opens the native calendar */}
        <Pressable
          onPress={openCalendar}
          accessibilityRole="button"
          accessibilityLabel={`Date of birth${dob ? `, ${dob}` : ''}`}
        >
          <View pointerEvents="none">
            <Input
              label="Date of birth"
              placeholder="DD/MM/YYYY"
              value={dob}
              editable={false}
              right={
                <Icon
                  name="calendar-outline"
                  size={20}
                  color={colors.textSecondary}
                />
              }
            />
          </View>
        </Pressable>

        {iosPickerOpen && (
          <DateTimePicker
            value={pickerValue}
            mode="date"
            display="inline"
            minimumDate={MIN_DATE}
            maximumDate={MAX_DATE}
            onChange={(e, d) => {
              onPick(e, d);
              setIosPickerOpen(false);
            }}
          />
        )}
      </View>

      <Spacer />
      <NextButton
        disabled={!valid || saving}
        isLoading={saving}
        onPress={() =>
          save({ fullName: fullName.trim(), gender: gender as 'Male' | 'Female', dob: dobToIso(dob), step: 'work' }, () =>
            navigation.navigate('WorkDetails'),
          )
        }
      />
    </AuthScreen>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    form: { marginTop: 24 },
    label: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 8,
    },
    radioRow: { flexDirection: 'row', gap: 28, marginBottom: 24 },
    radio: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    circle: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1.2,
      borderColor: colors.textSecondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    circleOn: { borderColor: colors.primary },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    radioText: { fontSize: 14, fontWeight: '500', color: colors.textSecondary },
    radioTextOn: { color: colors.text },
  });
