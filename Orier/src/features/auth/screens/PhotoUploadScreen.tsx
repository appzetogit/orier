import FastImage from '@components/FastImage';
import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import {
  launchCamera,
  launchImageLibrary,
  ImagePickerResponse,
  CameraOptions,
} from 'react-native-image-picker';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useAuthStore } from '../authStore';
import { useSaveProfile } from '../session';
import { api } from '@services/api';
import { AuthScreen, NextButton } from '../components/AuthScreen';
import { PhotoSourceSheet } from '../components/PhotoSourceSheet';
import { infoDialog, permissionDialog, showError } from '@components/DialogHost';

// Avatars are shown small; 800px keeps uploads light
const PICKER_OPTIONS: CameraOptions = {
  mediaType: 'photo',
  maxWidth: 800,
  maxHeight: 800,
  quality: 0.8,
};

type Props = NativeStackScreenProps<RootStackParamList, 'PhotoUpload'>;

export const PhotoUploadScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const avatarUri = useAuthStore(s => s.avatarUri);
  const update = useAuthStore(s => s.update);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { saving, save } = useSaveProfile();

  const handle = async (res: ImagePickerResponse) => {
    if (res.didCancel) return;
    if (res.errorCode) {
      return infoDialog({
        icon: 'camera-off-outline',
        title:
          res.errorCode === 'camera_unavailable'
            ? 'Camera not available'
            : 'Could not get photo',
        message: res.errorMessage ?? 'Please try again.',
      });
    }
    const uri = res.assets?.[0]?.uri;
    if (!uri) return;
    setUploading(true);
    try {
      update({ avatarUri: await api.upload(uri, 'avatar') });
    } catch (e) {
      showError(e, 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const fromCamera = async () => {
    // CAMERA is declared in the manifest, so Android requires the runtime grant too
    if (Platform.OS === 'android') {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        return permissionDialog(
          'Camera permission needed',
          'Allow camera access in Settings to take a profile photo.',
          result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
        );
      }
    }
    handle(
      await launchCamera({
        ...PICKER_OPTIONS,
        cameraType: 'front',
        saveToPhotos: false,
      }),
    );
  };

  const fromGallery = async () =>
    handle(await launchImageLibrary({ ...PICKER_OPTIONS, selectionLimit: 1 }));

  const pick = () => setSheetOpen(true);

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

      {avatarUri ? (
        <Pressable
          style={styles.changeRow}
          onPress={pick}
          hitSlop={10}
          accessibilityRole="button"
        >
          <Icon name="images-outline" size={17} color={colors.text} />
          <Text style={styles.caption}>Change photo</Text>
        </Pressable>
      ) : (
        <Text style={[styles.caption, styles.captionAlone]}>Upload photo</Text>
      )}

      {avatarUri ? (
        <NextButton
          disabled={uploading || saving}
          isLoading={uploading || saving}
          onPress={() => save({ avatarUrl: avatarUri, step: 'terms' }, () => navigation.navigate('Terms'))}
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

      <PhotoSourceSheet
        visible={sheetOpen}
        title={avatarUri ? 'Change photo' : 'Upload photo'}
        onCamera={fromCamera}
        onGallery={fromGallery}
        onClose={() => setSheetOpen(false)}
      />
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
    captionAlone: { marginTop: 14, textAlign: 'center' },
    cta: { marginTop: 28 },
  });
