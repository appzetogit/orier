import { useNavigation } from '@react-navigation/native';
import type { PersonRef } from './types';
import { canJoin } from '../features/rooms/roomSession';

/**
 * Cross-tab navigation helpers. Navigating via the root `MainTabs` route works
 * from any screen (navigate bubbles up to the navigator that knows the route).
 */
export const useAppNavigation = () => {
  const navigation = useNavigation<any>();
  return {
    openProfile: (person: PersonRef) =>
      navigation.navigate('MainTabs', {
        screen: 'Home',
        params: { screen: 'UserProfile', params: { person } },
      }),
    openChat: (id: string) =>
      navigation.navigate('MainTabs', {
        screen: 'Chat',
        params: { screen: 'ChatDetail', params: { id }, initial: false },
      }),
    openRoom: async (id: string) =>
      (await canJoin(id)) &&
      navigation.navigate('MainTabs', {
        screen: 'Home',
        params: { screen: 'Room', params: { id } },
      }),
    // In the Home stack so tapping a person opens their profile on top, and Back returns to the list
    openConnections: () =>
      navigation.navigate('MainTabs', {
        screen: 'Home',
        params: { screen: 'Connections', initial: false },
      }),
    openNotifications: () =>
      navigation.navigate('MainTabs', {
        screen: 'Home',
        params: { screen: 'Notifications', initial: false },
      }),
  };
};
