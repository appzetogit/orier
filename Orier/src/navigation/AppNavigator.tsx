import React, { useCallback, useRef } from 'react';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { useThemeStore } from '@theme/themeStore';
import { lightColors, darkColors } from '@theme/colors';

import { OrierSplashScreen } from '../features/auth/screens/OrierSplashScreen';
import { PhoneInputScreen } from '../features/auth/screens/PhoneInputScreen';
import { OtpVerifyScreen } from '../features/auth/screens/OtpVerifyScreen';
import { PersonalDetailsScreen } from '../features/auth/screens/PersonalDetailsScreen';
import { WorkDetailsScreen } from '../features/auth/screens/WorkDetailsScreen';
import { PhotoUploadScreen } from '../features/auth/screens/PhotoUploadScreen';
import { TermsScreen } from '../features/auth/screens/TermsScreen';
import { MainTabs } from './MainTabs';
import { LegalScreen } from '../features/legal/LegalScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { HelpCenterScreen } from '../features/settings/HelpCenterScreen';
import { BlockedUsersScreen } from '../features/profile/BlockedUsersScreen';
import { restoreSession } from '../features/auth/session';
import { navigationRef } from './navigationRef';
import { openInitialPush } from '../shared/services/push';

const Stack = createNativeStackNavigator<RootStackParamList>();

const SplashScreenWrapper: React.FC<
  NativeStackScreenProps<RootStackParamList, 'Splash'>
> = ({ navigation }) => {
  // Restore the session while the splash plays (~2 s), then open wherever the user left off
  const next = useRef<ReturnType<typeof restoreSession>>(null);
  next.current ??= restoreSession();
  const handleFinish = useCallback(() => {
    next.current!.then(route => {
      navigation.replace(route as 'MainTabs');
      if (route === 'MainTabs') openInitialPush();
    });
  }, [navigation]);
  return <OrierSplashScreen onFinish={handleFinish} />;
};

export const AppNavigator: React.FC = () => {
  const theme = useThemeStore(state => state.theme);
  const activeColors = theme === 'dark' ? darkColors : lightColors;

  const navigationTheme = {
    ...DefaultTheme,
    dark: theme === 'dark',
    colors: {
      ...DefaultTheme.colors,
      primary: activeColors.primary,
      background: activeColors.background,
      card: activeColors.card,
      text: activeColors.text,
      border: activeColors.border,
      notification: activeColors.primary,
    },
  };

  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme}>
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      >
        <Stack.Screen
          name="Splash"
          component={SplashScreenWrapper}
          options={{ animation: 'fade' }}
        />

        {/* Onboarding */}
        <Stack.Screen name="PhoneInput" component={PhoneInputScreen} />
        <Stack.Screen name="OtpVerify" component={OtpVerifyScreen} />
        <Stack.Screen
          name="PersonalDetails"
          component={PersonalDetailsScreen}
        />
        <Stack.Screen name="WorkDetails" component={WorkDetailsScreen} />
        <Stack.Screen name="PhotoUpload" component={PhotoUploadScreen} />
        <Stack.Screen name="Terms" component={TermsScreen} />

        {/* App */}
        <Stack.Screen
          name="MainTabs"
          component={MainTabs}
          options={{ animation: 'fade' }}
        />
        <Stack.Screen name="Legal" component={LegalScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="HelpCenter" component={HelpCenterScreen} />
        <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
