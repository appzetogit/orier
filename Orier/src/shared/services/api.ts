import { NativeModules, Platform } from 'react-native';
import { apiClient } from './apiClient';

// Shapes returned by the Orier API (backend/src/modules). Dates are ISO strings.

export interface Card {
  id: string;
  name: string;
  avatar: string | null;
  role: string | null;
  verified: boolean;
}
export type Connection = 'connected' | 'requested' | 'incoming' | 'none';
export interface PersonCard extends Card {
  mutual: number;
  mutualAvatars: string[];
  connection: Connection;
}

export interface Experience {
  id: string;
  title: string;
  company: string;
  start: string; // DD/MM/YYYY
  end: string; // DD/MM/YYYY or '' = present
  location: string;
  description: string;
}

export interface Education {
  id: string;
  school: string;
  degree: string;
  field: string;
  start: string; // DD/MM/YYYY
  end: string; // DD/MM/YYYY, may be ahead (expected), or ''
  location: string;
  description: string;
}

export type OnboardingStep = 'personal' | 'work' | 'photo' | 'terms' | 'done';
export interface Me {
  id: string;
  phone: string;
  fullName: string;
  gender: 'Male' | 'Female' | null;
  dob: string | null; // YYYY-MM-DD
  position: string;
  company: string;
  location: string;
  avatarUrl: string | null;
  bio: string;
  about: string;
  website: string;
  linkedin: string;
  instagram: string;
  extraLinks: string[];
  photos: string[];
  experiences: Experience[];
  education: Education[];
  verified: boolean;
  /** Admin-granted: may schedule daily and weekly events. */
  superUser: boolean;
  onboardingStep: OnboardingStep;
  connectionsCount: number;
  thumbsCount: number;
}
export type MePatch = Partial<Omit<Me, 'id' | 'phone' | 'verified' | 'superUser' | 'onboardingStep' | 'connectionsCount' | 'thumbsCount'>> & {
  step?: 'work' | 'photo' | 'terms';
};

export interface Profile {
  id: string;
  name: string;
  avatar: string | null;
  verified: boolean;
  online: boolean;
  position: string;
  company: string;
  location: string;
  linkedin: string;
  instagram: string;
  website: string;
  extraLinks: string[];
  bio: string;
  about: string;
  photos: string[];
  experiences: Experience[];
  education: Education[];
  connectionsCount: number;
  /** Thumbs up received in rooms, all time. */
  thumbsCount: number;
  connection: Connection;
  alert: boolean;
  mutualCount: number;
  mutualNames: string[];
  mutualAvatars: string[];
}

export interface Interest {
  id: string;
  label: string;
  emoji: string | null;
  iconUrl: string | null;
}
export interface AppConfig {
  settings: {
    maintenance: boolean;
    signupsOpen: boolean;
    minAppVersion: string;
    roomTitleMin: number;
    roomTitleMax: number;
    roomDescMin: number;
    roomDescMax: number;
    maxSpeakers: number;
  };
  interests: Interest[];
  locations: string[];
  legal: { terms: number; privacy: number };
}

export interface LegalSection {
  title: string;
  paragraphs: string[];
  note?: { title: string; text: string };
}
export interface LegalDoc {
  title: string;
  intro: string;
  readTime: string;
  effectiveDate: string;
  plainLanguage?: string[];
  sections: LegalSection[];
  related: { text: string; label: string; tab: 'terms' | 'privacy' };
  version: number;
}

export interface OrierEvent {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  cadence: 'daily' | 'weekly' | 'once';
  time: string; // HH:MM India time
  weekday: number | null;
  date: string | null;
  rsvps: number;
  rsvpd: boolean;
  roomId: string | null;
  live: boolean;
  nextAt: string | null;
  host: Card | null;
}
export type NewEvent = Pick<OrierEvent, 'title' | 'description' | 'imageUrl' | 'time' | 'weekday'> & { cadence: 'daily' | 'weekly' };

export interface LiveRoom {
  id: string;
  title: string;
  description: string;
  interest: string | null;
  listeners: number;
  startedAt: string;
  featured: boolean;
  eventId: string | null;
  host: Card;
  avatars: string[];
}

export type RoomRole = 'host' | 'speaker' | 'listener';
export interface Participant extends Card {
  role: RoomRole;
  handRaised: boolean;
  invited: boolean;
  /** On a phone call: their mic is cut until it ends. */
  onCall: boolean;
  /** Thumbs up received in this room. */
  thumbs: number;
}
export interface RoomDetail {
  id: string;
  title: string;
  description: string;
  interest: string | null;
  status: 'live' | 'ended';
  startedAt: string;
  endedAt: string | null;
  whatsappLink: string;
  listeners: number;
  eventId: string | null;
  host: Card;
  reported: boolean;
  me: { role: RoomRole; handRaised: boolean; invited: boolean } | null;
  stage: Participant[];
  audience: Participant[];
  /** Ids of the people I gave a thumbs up in this room. */
  thumbed: string[];
}
export interface JoinedRoom {
  room: RoomDetail;
  role: RoomRole;
  /** LiveKit access token; null when the server has no LiveKit keys. */
  token: string | null;
  livekitUrl: string | null;
}
export interface RoomMessage {
  id: string;
  text: string;
  likes: number;
  liked: boolean;
  isHost: boolean;
  createdAt: string;
  user: Card;
}
export type ReportReason = 'spam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'scam' | 'ip' | 'other';

export interface Conversation {
  id: string;
  status: 'request' | 'accepted' | 'declined';
  requestedBy: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  lastSenderId: string | null;
  unread: boolean;
  other: Card & { online: boolean };
}
export interface Message {
  id: string;
  senderId: string;
  text: string;
  imageUrl: string | null;
  createdAt: string;
  replyTo: { id: string; text: string; name: string } | null;
}

export type NotificationKind = 'connection_request' | 'connection_accepted' | 'dm_request' | 'room_live' | 'broadcast' | 'event';
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  entityId: string | null;
  data: {
    title?: string;
    body?: string;
    imageUrl?: string | null;
    readTime?: string | null;
    kind?: 'announcement' | 'news';
    eventId?: string;
    broadcastId?: string;
  };
  readAt: string | null;
  createdAt: string;
  actor: Card | null;
  connection: Connection | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

const get = <T>(url: string, params?: object) => apiClient.get<T>(url, { params }).then(r => r.data);
const send =
  (method: 'post' | 'put' | 'patch' | 'delete') =>
  <T = void>(url: string, body?: object) =>
    apiClient.request<T>({ method, url, data: body }).then(r => r.data);
const post = send('post');
const put = send('put');
const patch = send('patch');
const del = send('delete');

const verify = (proof: { phone: string; code: string } | { idToken: string }) =>
  post<{ accessToken: string; refreshToken: string; isNew: boolean; user: Me }>('/auth/otp/verify', {
    ...proof,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });

export const api = {
  // auth + me
  /** Android sends this build's hash: the SMS then carries it and fills the code in by itself (SmsOtpModule). */
  sendOtp: (phone: string) => post('/auth/otp/send', { phone, appHash: NativeModules.SmsOtp?.getConstants().appHash }),
  verifyOtp: (phone: string, code: string) => verify({ phone, code }),
  /** A number Firebase checked (outside India). */
  verifyFirebase: (idToken: string) => verify({ idToken }),
  logout: () => post('/auth/logout'),
  me: () => get<Me>('/me'),
  updateMe: (body: MePatch) => patch<Me>('/me', body),
  consent: (termsVersion: number, privacyVersion: number) => post<Me>('/me/consent', { termsVersion, privacyVersion }),
  deleteAccount: () => del('/me'),
  setPushToken: (token: string, platform: 'android' | 'ios') => put('/me/push-token', { token, platform }),
  clearPushToken: () => del('/me/push-token'),
  /** Local file → server URL. The server re-encodes it, so any picked photo works. */
  /** `crop`: "x,y,w,h" fractions of the upright photo to keep (see AvatarCropper). */
  upload: (uri: string, kind: 'avatar' | 'photo' | 'chat' | 'event', crop?: string) => {
    const form = new FormData();
    form.append('file', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);
    return apiClient
      .post<{ url: string }>('/media', form, { params: { kind, crop }, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 })
      .then(r => r.data.url);
  },

  // content
  config: () => get<AppConfig>('/config'),
  legal: (doc: 'terms' | 'privacy') => get<LegalDoc>(`/legal/${doc}`),
  /** Help center reads the admin-managed landing FAQ + support email. */
  help: () =>
    get<{ faq?: { items: { question: string; answer: string }[] }; footer?: { email: string } }>('/public/landing'),

  // people
  home: () => get<{ events: OrierEvent[]; liveRooms: LiveRoom[] }>('/home'),
  /** Everyone on Orier: people I'm not connected with first, my connections last. */
  people: (cursor?: string) => get<Page<PersonCard>>('/people', cursor ? { cursor } : undefined),
  explore: () => get<{ id: string; title: string; people: PersonCard[] }[]>('/explore'),
  search: (params: { q?: string; location?: string; experience?: string; gender?: string; cursor?: string }) =>
    get<Page<PersonCard>>('/users/search', params),
  profile: (id: string) => get<Profile>(`/users/${id}`),
  connect: (id: string) => post<{ connection: Connection }>(`/users/${id}/connect`),
  disconnect: (id: string) => del<{ connection: Connection }>(`/users/${id}/connect`),
  acceptConnection: (id: string) => post<{ connection: Connection }>(`/connections/${id}/accept`),
  declineConnection: (id: string) => post<{ connection: Connection }>(`/connections/${id}/decline`),
  setAlert: (id: string, on: boolean) => (on ? put : del)<{ alert: boolean }>(`/users/${id}/alert`),
  setBlocked: (id: string, on: boolean) => (on ? put : del)<{ blocked: boolean }>(`/users/${id}/block`),
  myConnections: (q?: string, cursor?: string) => get<Page<Card>>('/me/connections', { q, cursor }),
  blockedUsers: (_q?: string, cursor?: string) => get<Page<Card>>('/me/blocks', { cursor }),

  // events
  rsvp: (id: string, on: boolean) => (on ? put : del)<{ rsvpd: boolean }>(`/events/${id}/rsvp`),
  /** Super users only. A daily event is live at once: `roomId` is its open room. `time` is HH:mm India time; weekly events need `weekday` (0 = Sunday). */
  createEvent: (body: NewEvent) => post<{ id: string; roomId: string | null }>('/events', body),
  deleteEvent: (id: string) => del(`/events/${id}`),

  // rooms
  liveRooms: (interest?: string) => get<LiveRoom[]>('/rooms/live', interest ? { interest } : undefined),
  createRoom: (body: { title: string; description: string; interest: string | null }) => post<JoinedRoom>('/rooms', body),
  room: (id: string) => get<RoomDetail>(`/rooms/${id}`),
  joinRoom: (id: string) => post<JoinedRoom>(`/rooms/${id}/join`),
  leaveRoom: (id: string) => post(`/rooms/${id}/leave`),
  endRoom: (id: string) => post(`/rooms/${id}/end`),
  setWhatsappLink: (id: string, whatsappLink: string) => patch<{ whatsappLink: string }>(`/rooms/${id}`, { whatsappLink }),
  raiseHand: (id: string, raised: boolean) => post(`/rooms/${id}/hand`, { raised }),
  setOnCall: (id: string, on: boolean) => post(`/rooms/${id}/call`, { on }),
  thumbsUp: (id: string, userId: string, on: boolean) => (on ? put : del)(`/rooms/${id}/thumbs/${userId}`),
  inviteToStage: (id: string, userId: string) => post(`/rooms/${id}/stage/${userId}/invite`),
  answerInvite: (id: string, accept: boolean) => post(`/rooms/${id}/stage/respond`, { accept }),
  removeFromStage: (id: string, userId: string) => del(`/rooms/${id}/stage/${userId}`),
  makeHost: (id: string, userId: string) => post(`/rooms/${id}/hosts/${userId}`),
  kick: (id: string, userId: string) => del(`/rooms/${id}/participants/${userId}`),
  participants: (id: string, params: { q?: string; cursor?: string }) => get<Page<Participant>>(`/rooms/${id}/participants`, params),
  roomMessages: (id: string, cursor?: string) => get<Page<RoomMessage>>(`/rooms/${id}/messages`, cursor ? { cursor } : undefined),
  sendRoomMessage: (id: string, text: string) => post<RoomMessage>(`/rooms/${id}/messages`, { text }),
  likeRoomMessage: (id: string, mid: string, on: boolean) => (on ? put : del)<{ likes: number; liked: boolean }>(`/rooms/${id}/messages/${mid}/like`),
  reportRoom: (id: string, reason: ReportReason, details: string) => post<{ id: string }>(`/rooms/${id}/reports`, { reason, details }),

  // direct messages
  conversations: (box: 'inbox' | 'requests', cursor?: string, q?: string) =>
    get<Page<Conversation>>('/conversations', { box, cursor, q }),
  unreadChats: () => get<{ count: number; requests: number }>('/conversations/unread-count'),
  openConversation: (userId: string) => post<Conversation>('/conversations', { userId }),
  conversation: (id: string) => get<Conversation>(`/conversations/${id}`),
  messages: (id: string, cursor?: string) => get<Page<Message>>(`/conversations/${id}/messages`, cursor ? { cursor } : undefined),
  sendMessage: (id: string, body: { text: string; imageUrl?: string; replyToId?: string }) => post<Message>(`/conversations/${id}/messages`, body),
  answerRequest: (id: string, accept: boolean) => post<{ status: string }>(`/conversations/${id}/${accept ? 'accept' : 'decline'}`),
  markRead: (id: string) => post(`/conversations/${id}/read`),

  // notifications
  notifications: (cursor?: string) => get<Page<AppNotification>>('/notifications', cursor ? { cursor } : undefined),
  unreadNotifications: () => get<{ count: number }>('/notifications/unread-count'),
  readNotifications: (ids?: string[]) => post('/notifications/read', ids ? { ids } : {}),
  clearNotifications: () => del('/notifications'),
};
