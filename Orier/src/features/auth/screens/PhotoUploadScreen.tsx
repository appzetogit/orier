import FastImage from '@components/FastImage';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { usePhotoPicker } from '@hooks/usePhotoPicker';
import { useAuthStore } from '../authStore';
import { useSaveProfile } from '../session';
import { api } from '@services/api';
import { AuthScreen, NextButton } from '../components/AuthScreen';
import { showError } from '@components/DialogHost';

type Props = NativeStackScreenProps<RootStackParamList, 'PhotoUpload'>;

export const PhotoUploadScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const avatarUri = useAuthStore(s => s.avatarUri);
  const update = useAuthStore(s => s.update);
  const picker = usePhotoPicker(
    avatarUri ? 'Change photo' : 'Upload photo',
    'front',
    true,
  );
  const [uploading, setUploading] = useState(false);
  const { saving, save } = useSaveProfile();

  const pick = () =>
    picker.open(async (uri, crop) => {
      setUploading(true);
      try {
        update({ avatarUri: await api.upload(uri, 'avatar', crop) });
      } catch (e) {
        showError(e, 'Upload failed');
      } finally {
        setUploading(false);
      }
    });

  return (
    <AuthScreen
      title="Add a profile photo"
      subtitle="Help people recognize you. You can change this anytime."
    >
      {/* Outer ring carries the shadow; inner circle clips the photo */}
      <Pressable
        style={[styles.ring, avatarUri && styles.ringPhoto]}
        onPress={pick}
        accessibilityRole="button"
        accessibilityLabel={
          avatarUri ? 'Change profile photo' : 'Choose profile photo'
        }
      >
        <View style={styles.circle}>
          {avatarUri ? (
            <FastImage source={{ uri: avatarUri }} style={styles.photo} />
          ) : (
            <Icon
              name="person"
              size={170}
              color="#FFFFFF"
              style={styles.silhouette}
            />
          )}
        </View>
      </Pressable>

      {avatarUri && (
        <Pressable
          style={styles.changeRow}
          onPress={pick}
          hitSlop={10}
          accessibilityRole="button"
        >
          <Icon name="images-outline" size={17} color={colors.text} />
          <Text style={styles.caption}>Change photo</Text>
        </Pressable>
      )}

      {avatarUri ? (
        <NextButton
          disabled={uploading || saving}
          isLoading={uploading || saving}
          onPress={() =>
            save({ avatarUrl: avatarUri, step: 'terms' }, () =>
              navigation.navigate('Terms'),
            )
          }
          style={styles.cta}
        />
      ) : (
        <Button
          title="Upload photo"
          onPress={pick}
          isLoading={uploading}
          disabled={uploading}
          left={<Icon name="images-outline" size={20} color="#FFFFFF" />}
          style={styles.cta}
        />
      )}

      {picker.sheet}
    </AuthScreen>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    ring: {
      marginTop: 32,
      alignSelf: 'center',
      width: 190,
      height: 190,
      borderRadius: 95,
    },
    ringPhoto: {
      backgroundColor: '#FFFFFF',
      padding: 5,
      shadowColor: '#0F172A',
      shadowOpacity: 0.08,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    circle: {
      flex: 1,
      borderRadius: 95,
      backgroundColor: '#E6ECFA',
      alignItems: 'center',
      justifyContent: 'flex-end',
      overflow: 'hidden',
    },
    silhouette: { marginBottom: -34 },
    photo: { width: '100%', height: '100%' },
    changeRow: {
      marginTop: 16,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    caption: { fontSize: 14, fontWeight: '600', color: colors.text },
    cta: { marginTop: 28 },
  });
