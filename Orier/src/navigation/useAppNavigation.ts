import { useNavigation } from '@react-navigation/native';
import type { PersonRef } from './types';
import { api } from '@services/api';
import { showError } from '@components/DialogHost';
import { canJoin } from '../features/rooms/roomSession';

/**
 * Cross-tab navigation helpers. Navigating via the root `MainTabs` route works
 * from any screen (navigate bubbles up to the navigator that knows the route).
 */
export const useAppNavigation = () => {
  const navigation = useNavigation<any>();
  const openChat = (id: string) =>
    navigation.navigate('MainTabs', {
      screen: 'Chat',
      params: { screen: 'ChatDetail', params: { id }, initial: false },
    });
  return {
    openProfile: (person: PersonRef) =>
      navigation.navigate('MainTabs', {
        screen: 'Home',
        params: { screen: 'UserProfile', params: { person } },
      }),
    openChat,
    /** Opens the chat with this person, starting one if there is none. */
    messageUser: (userId: string) =>
      api
        .openConversation(userId)
        .then(c => openChat(c.id))
        .catch(e => showError(e)),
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
