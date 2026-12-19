import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  createBottomTabNavigator,
  BottomTabBarButtonProps,
} from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { HomeScreen } from '../features/home/HomeScreen';
import { HostRoomSheet, type HostKind } from '../features/rooms/HostRoomSheet';
import { OptionSheet } from '@components/OptionSheet';
import { useAuthStore } from '../features/auth/authStore';
import { ExploreScreen } from '../features/explore/ExploreScreen';
import { RoomScreen } from '../features/rooms/RoomScreen';
import { RoomDetailsScreen } from '../features/rooms/RoomDetailsScreen';
import { ParticipantsScreen } from '../features/rooms/ParticipantsScreen';
import { TopicRoomsScreen } from '../features/rooms/TopicRoomsScreen';
import { canJoin } from '../features/rooms/roomSession';
import { roomLinksReady } from './roomLinks';
import { RoomBar } from '../features/rooms/RoomBar';
import { useUnreadChats } from '../features/chat/useUnreadChats';
import { useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  HomeStackParamList,
  ChatStackParamList,
  ProfileStackParamList,
} from './types';
import { NotificationsScreen } from '../features/notifications/NotificationsScreen';
import { UserProfileScreen } from '../features/profile/UserProfileScreen';
import { ConnectionsScreen } from '../features/profile/ConnectionsScreen';
import { MyProfileScreen } from '../features/profile/MyProfileScreen';
import { EditProfileScreen } from '../features/profile/EditProfileScreen';
import { ChatListScreen } from '../features/chat/ChatListScreen';
import { ChatDetailScreen } from '../features/chat/ChatDetailScreen';
import { useThemeColors } from '@theme/useStyles';
import { useUiStore } from '@shared/store/uiStore';
import type { JoinedRoom } from '@services/api';

const Tab = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator<HomeStackParamList>();
const ChatStack = createNativeStackNavigator<ChatStackParamList>();
const ProfileStack = createNativeStackNavigator<ProfileStackParamList>();

// Each tab owns a stack so inner screens keep the bottom bar visible (per design)
const HomeTab: React.FC = () => (
  <HomeStack.Navigator screenOptions={{ headerShown: false }}>
    <HomeStack.Screen name="HomeMain" component={HomeScreen} />
    <HomeStack.Screen
      name="Room"
      component={RoomScreen}
      // One screen per room: opening another room never reuses this one with new params
      getId={({ params }) => params.id}
      options={{ animation: 'slide_from_bottom' }}
    />
    <HomeStack.Screen name="RoomDetails" component={RoomDetailsScreen} />
    <HomeStack.Screen name="RoomParticipants" component={ParticipantsScreen} />
    <HomeStack.Screen name="TopicRooms" component={TopicRoomsScreen} />
    <HomeStack.Screen name="Notifications" component={NotificationsScreen} />
    <HomeStack.Screen name="UserProfile" component={UserProfileScreen} />
    <HomeStack.Screen name="Connections" component={ConnectionsScreen} />
  </HomeStack.Navigator>
);

const ChatTab: React.FC = () => (
  <ChatStack.Navigator screenOptions={{ headerShown: false }}>
    <ChatStack.Screen name="ChatList" component={ChatListScreen} />
    <ChatStack.Screen name="ChatDetail" component={ChatDetailScreen} />
  </ChatStack.Navigator>
);

const ProfileTab: React.FC = () => (
  <ProfileStack.Navigator screenOptions={{ headerShown: false }}>
    <ProfileStack.Screen name="MyProfile" component={MyProfileScreen} />
    <ProfileStack.Screen name="EditProfile" component={EditProfileScreen} />
    <ProfileStack.Screen name="UserProfile" component={UserProfileScreen} />
  </ProfileStack.Navigator>
);

const ICONS: Record<string, string> = {
  Home: 'home',
  Explore: 'search',
  Chat: 'chatbubble-ellipses',
  Profile: 'person',
};

// ponytail: one placeholder for tabs not designed yet
const ComingSoon: React.FC<{ route: { name: string } }> = ({ route }) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.soon, { backgroundColor: colors.background }]}>
      <Text style={{ color: colors.textSecondary }}>
        {route.name} — coming soon
      </Text>
    </View>
  );
};

const tabIcon =
  (name: string) =>
  ({ color, focused }: { color: string; focused: boolean }) =>
    (
      <Icon
        name={focused ? ICONS[name] : `${ICONS[name]}-outline`}
        size={22}
        color={color}
      />
    );

// Center "+" opens the Host a Room sheet over the current tab (never switches tabs).
// Super users first choose: a room now, or a daily / weekly event.
const CreateButton: React.FC = () => {
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const superUser = useAuthStore(s => s.superUser);
  const [choosing, setChoosing] = useState(false);
  // Kind outlives `open`, so the sheet keeps its heading while it slides away
  const [kind, setKind] = useState<HostKind>('room');
  const [open, setOpen] = useState(false);
  const host = (k: HostKind) => {
    setKind(k);
    setOpen(true);
  };

  // Creator already joined as host; room opens inside the Home tab so the tab bar stays visible
  const openHostedRoom = (joined: JoinedRoom) =>
    navigation.navigate('MainTabs', {
      screen: 'Home',
      params: { screen: 'Room', params: { id: joined.room.id, joined } },
    });
  // A daily event is live already: take its host in. A weekly one waits on Home (as does a daily one if they'd rather stay in another room)
  const openEvent = async (roomId: string | null) =>
    navigation.navigate('MainTabs', {
      screen: 'Home',
      params: roomId && (await canJoin(roomId)) ? { screen: 'Room', params: { id: roomId }, initial: false } : { screen: 'HomeMain' },
    });

  return (
    <>
      <Pressable
        onPress={() => (superUser ? setChoosing(true) : host('room'))}
        style={styles.createWrap}
        accessibilityRole="button"
        accessibilityLabel={superUser ? 'Host a room or event' : 'Host a room'}
      >
        <View
          style={[
            styles.create,
            { backgroundColor: colors.primary, shadowColor: colors.primary },
          ]}
        >
          <Icon name="add" size={34} color="#FFFFFF" />
        </View>
      </Pressable>
      <OptionSheet
        visible={choosing}
        title="What do you want to host?"
        options={[
          { icon: 'mic-outline', label: 'Host', hint: 'Start a live room now', onPress: () => host('room') },
          { icon: 'repeat-outline', label: 'Daily event', hint: 'Live now, then every day at the same time', onPress: () => host('daily') },
          { icon: 'calendar-outline', label: 'Weekly event', hint: 'Once a week on the day you pick', onPress: () => host('weekly') },
        ]}
        onClose={() => setChoosing(false)}
      />
      <HostRoomSheet
        visible={open}
        kind={kind}
        onClose={() => setOpen(false)}
        onCreate={openHostedRoom}
        onEventCreated={openEvent}
      />
    </>
  );
};

const BAR_HEIGHT = 72; // icon + label + padding, excluding the system nav bar

const renderCreateButton = () => <CreateButton />;

// Plain tab button: no Android ripple / dark press highlight when switching tabs
const renderPlainTabButton = ({
  children,
  style,
  onPress,
  onLongPress,
  accessibilityState,
  accessibilityLabel,
  testID,
}: BottomTabBarButtonProps) => (
  <Pressable
    onPress={onPress}
    onLongPress={onLongPress}
    style={style}
    accessibilityRole="tab"
    accessibilityState={accessibilityState}
    accessibilityLabel={accessibilityLabel}
    testID={testID}
  >
    {children}
  </Pressable>
);

export const MainTabs: React.FC = () => {
  const colors = useThemeColors();
  // Edge-to-edge: reserve the system nav bar (3-button or gesture) explicitly so tabs sit above it
  const { bottom } = useSafeAreaInsets();
  const tabBarHidden = useUiStore(st => st.tabBarHidden);
  const unreadChats = useUnreadChats();
  useEffect(roomLinksReady, []);

  return (
    <View style={styles.flex}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.text,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: styles.label,
          tabBarStyle: tabBarHidden
            ? styles.hidden
            : [
                styles.bar,
                {
                  backgroundColor: colors.surface,
                  height: BAR_HEIGHT + bottom,
                  paddingBottom: bottom + 8,
                },
              ],
          tabBarIcon: tabIcon(route.name),
          tabBarButton: renderPlainTabButton,
          tabBarHideOnKeyboard: true,
        })}
      >
        <Tab.Screen name="Home" component={HomeTab} />
        <Tab.Screen name="Explore" component={ExploreScreen} />
        <Tab.Screen
          name="Create"
          component={ComingSoon}
          options={{ tabBarButton: renderCreateButton }}
        />
        <Tab.Screen
        name="Chat"
        component={ChatTab}
        options={{ tabBarBadge: unreadChats || undefined }}
      />
        <Tab.Screen name="Profile" component={ProfileTab} />
      </Tab.Navigator>
      {/* Always mounted: it holds the room's live channel. Unmounting it while room chat hid the tab bar dropped chat events */}
      <RoomBar bottom={BAR_HEIGHT + bottom + 10} hidden={tabBarHidden} />
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  soon: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hidden: { display: 'none' },
  bar: {
    borderTopWidth: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
    elevation: 12,
  },
  label: { fontSize: 11, fontWeight: '500', marginTop: 2 },
  createWrap: { flex: 1, alignItems: 'center' },
  create: {
    width: 62,
    height: 62,
    borderRadius: 20,
    marginTop: -14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});
