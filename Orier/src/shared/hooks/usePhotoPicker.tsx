import React, { useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import {
  launchCamera,
  launchImageLibrary,
  ImagePickerResponse,
  CameraOptions,
} from 'react-native-image-picker';
import { OptionSheet } from '@components/OptionSheet';
import { AvatarCropper } from '@components/AvatarCropper';
import { infoDialog, permissionDialog } from '@components/DialogHost';

const OPTIONS: CameraOptions = {
  mediaType: 'photo',
  maxWidth: 1200,
  maxHeight: 1200,
  quality: 0.8,
};

const cameraAllowed = async () => {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.CAMERA,
  );
  if (r === PermissionsAndroid.RESULTS.GRANTED) return true;
  permissionDialog(
    'Camera permission needed',
    'Allow camera access in Settings to take a photo.',
    r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
  );
  return false;
};

/**
 * Camera-or-gallery picker with the shared bottom sheet.
 * `open(onPicked)` shows the sheet; render `sheet` once in the screen.
 * `camera`: front for profile selfies, back for photos sent in chat.
 * `circle`: profile photos go through a move-and-scale step; onPicked gets the crop to upload with.
 */
export const usePhotoPicker = (title = 'Change photo', camera: 'front' | 'back' = 'front', circle = false) => {
  const [visible, setVisible] = useState(false);
  const [cropping, setCropping] = useState<string | null>(null);
  const callback = useRef<(uri: string, crop?: string) => void>(() => {});

  const handle = (res: ImagePickerResponse) => {
    if (res.didCancel) return;
    if (res.errorCode) {
      return infoDialog({
        icon: 'camera-off-outline',
        title: 'Could not get photo',
        message: res.errorMessage ?? 'Please try again.',
      });
    }
    const uri = res.assets?.[0]?.uri;
    if (uri && circle) setCropping(uri);
    else if (uri) callback.current(uri);
  };

  const open = (onPicked: (uri: string, crop?: string) => void) => {
    callback.current = onPicked;
    setVisible(true);
  };

  const sheet = (
    <>
    <OptionSheet
      visible={visible}
      title={title}
      options={[
        {
          icon: 'camera-outline',
          label: 'Take photo',
          hint: 'Use your camera',
          onPress: async () =>
            (await cameraAllowed()) &&
            handle(await launchCamera({ ...OPTIONS, cameraType: camera })),
        },
        {
          icon: 'images-outline',
          label: 'Choose from gallery',
          hint: 'Pick an existing photo',
          onPress: async () =>
            handle(await launchImageLibrary({ ...OPTIONS, selectionLimit: 1 })),
        },
      ]}
      onClose={() => setVisible(false)}
    />
    {circle && (
      <AvatarCropper
        uri={cropping}
        onCancel={() => setCropping(null)}
        onDone={(uri, crop) => {
          setCropping(null);
          callback.current(uri, crop);
        }}
      />
    )}
    </>
  );

  return { open, sheet };
};
