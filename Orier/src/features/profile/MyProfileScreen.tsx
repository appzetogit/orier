import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { OrierHeader } from '@components/OrierHeader';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { ProfileStackParamList } from '@navigation/types';
import { useQuery } from '@tanstack/react-query';
import { api } from '@services/api';
import { showError } from '@components/DialogHost';
import { useAuthStore } from '../auth/authStore';
import { applyMe } from '../auth/session';
import { usePhotoPicker } from '@hooks/usePhotoPicker';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { ProfileView, type ViewProfile } from './ProfileView';
import { useAppNavigation } from '@navigation/useAppNavigation';

type Props = NativeStackScreenProps<ProfileStackParamList, 'MyProfile'>;

export const MyProfileScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const me = useAuthStore();
  const picker = usePhotoPicker('Change photo', 'front', true);
  const { openConnections } = useAppNavigation();

  // Connections count and anything edited on another device
  const fresh = useQuery({ queryKey: ['me'], queryFn: api.me });
  useRefreshOnFocus(fresh.refetch);
  useEffect(() => {
    if (fresh.data) applyMe(fresh.data);
  }, [fresh.data]);

  const changeAvatar = (uri: string, crop?: string) =>
    api
      .upload(uri, 'avatar', crop)
      .then(avatarUrl => api.updateMe({ avatarUrl }))
      .then(applyMe)
      .catch(e => showError(e, 'Couldn’t update your photo'));

  const profile: ViewProfile = {
    name: me.fullName,
    avatar: me.avatarUri,
    verified: me.verified,
    position: me.position,
    company: me.company,
    location: me.location,
    linkedin: me.linkedin,
    instagram: me.instagram,
    bio: me.bio,
    about: me.about,
    photos: me.photos,
    experiences: me.experiences,
    education: me.education,
    connectionsCount: me.connectionsCount,
    thumbsCount: me.thumbsCount,
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <OrierHeader />
      <ProfileView
        profile={profile}
        avatarBadge="add"
        onAvatarBadgePress={() => picker.open(changeAvatar)}
        onConnectionsPress={openConnections}
        actions={
          <>
            <Pressable
              style={[styles.btn, styles.primary]}
              onPress={() => navigation.navigate('EditProfile')}
              accessibilityRole="button"
            >
              <MCIcon name="pencil-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryText}>Edit Profile</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.secondary]}
              onPress={() =>
                Share.share({
                  message: `Connect with ${me.fullName} on Orier: https://orier.app/u/${me.id}`,
                })
              }
              accessibilityRole="button"
            >
              <MCIcon
                name="export-variant"
                size={18}
                color={colors.textSecondary}
              />
              <Text style={styles.secondaryText}>Share Profile</Text>
            </Pressable>
          </>
        }
      />
      {!me.about && !me.bio && (
        <View style={styles.hint} pointerEvents="none">
          <Text style={styles.hintText}>
            Tap Edit Profile to add your bio, about, photos and experience.
          </Text>
        </View>
      )}
      {picker.sheet}
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    btn: {
      flex: 1,
      height: 44,
      borderRadius: 999,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    primary: { backgroundColor: colors.primary },
    primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
    secondary: { backgroundColor: colors.chipBg },
    secondaryText: {
      color: colors.textSecondary,
      fontSize: 15,
      fontWeight: '600',
    },
    hint: { position: 'absolute', left: 20, right: 20, bottom: 24 },
    hintText: { textAlign: 'center', fontSize: 12, color: colors.textMuted },
  });
