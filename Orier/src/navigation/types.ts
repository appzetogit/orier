import type { JoinedRoom } from '../shared/services/api';

/** Minimal person shape passed between screens (cards, speakers, chats); the profile screen loads the rest. */
export interface PersonRef {
  id: string;
  name: string;
  avatar: string | null;
  role?: string | null;
}

export type RootStackParamList = {
  Splash: undefined;
  PhoneInput: undefined;
  OtpVerify: undefined;
  PersonalDetails: undefined;
  WorkDetails: undefined;
  PhotoUpload: undefined;
  Terms: undefined;
  MainTabs: undefined;
  Legal: { tab?: 'terms' | 'privacy' } | undefined;
  Settings: undefined;
  HelpCenter: undefined;
  BlockedUsers: undefined;
};

export type HomeStackParamList = {
  HomeMain: undefined;
  /** `joined` is passed when the host just created the room (already joined on the server). */
  Room: { id: string; joined?: JoinedRoom };
  RoomDetails: { id: string };
  RoomParticipants: { id: string; title: string };
  /** Live rooms for one topic, or all live rooms when `interest` is omitted. */
  TopicRooms: { interest?: string; title: string };
  Notifications: undefined;
  UserProfile: { person: PersonRef };
  Connections: undefined;
};

export type ChatStackParamList = {
  ChatList: undefined;
  ChatDetail: { id: string };
};

export type ProfileStackParamList = {
  MyProfile: undefined;
  EditProfile: undefined;
  /** Preview of my own profile, as others see it. */
  UserProfile: { person: PersonRef };
};
