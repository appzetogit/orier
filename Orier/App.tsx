import React from 'react';
import { StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { enableScreens } from 'react-native-screens';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './src/shared/services/queryClient';
import { AppNavigator } from './src/navigation/AppNavigator';
import { ErrorBoundary } from './src/shared/components/ErrorBoundary';
import { DialogHost } from './src/shared/components/DialogHost';

enableScreens();

import { useThemeStore } from './src/theme/themeStore';

function App(): React.JSX.Element {
  const theme = useThemeStore(state => state.theme);
  const backgroundColor = theme === 'dark' ? '#000000' : '#FFFFFF';

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor }}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <SafeAreaProvider style={{ backgroundColor }}>
            <StatusBar
              barStyle={theme === 'dark' ? 'light-content' : 'dark-content'}
            />
            <AppNavigator />
            <DialogHost />
          </SafeAreaProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

export default App;
