// Shapes the backend's /v1/admin API returns (columns are camelCased; timestamps arrive as ISO strings).

export type Time = string;

/** Same keys as the app's "Report room" sheet and the backend's reports.reason check. */
export const REPORT_REASONS = {
  spam: 'Spam or misleading',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech or symbols',
  sexual: 'Nudity or sexual content',
  violence: 'Violence or dangerous acts',
  scam: 'Scam or fraud',
  ip: 'Intellectual property violation',
  other: 'Something else',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

/** Users filter: backend bucket → label. */
export const EXPERIENCE = { '0-1': '0-1 Year', '1-3': '1-3 Years', '3-5': '3-5 Years', '5+': '5+ Years' } as const;

/** users.onboarding_step, in order (phone + OTP happen before the account exists). */
export const ONBOARDING_STEPS = ['personal', 'work', 'photo', 'terms', 'done'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
export const STEP_LABEL: Record<OnboardingStep, string> = {
  personal: 'Personal details',
  work: 'Work details',
  photo: 'Profile photo',
  terms: 'Terms consent',
  done: 'Onboarded',
};

export type UserStatus = 'active' | 'suspended' | 'banned' | 'deleted';
export type AdminRole = 'Owner' | 'Moderator' | 'Support';
export interface Admin {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
}

/** Compact user the server embeds in rooms, reports and events. */
export interface Card {
  id: string;
  name: string;
  avatar: string | null;
  role?: string;
  verified: boolean;
  online?: boolean;
}

export interface Experience {
  id: string;
  title: string;
  company: string;
  start: string;
  end: string;
  location: string;
  description: string;
}

export interface Education {
  id: string;
  school: string;
  degree: string;
  field: string;
  /** DD/MM/YYYY, or '' */
  start: string;
  end: string;
  location: string;
  description: string;
}

export interface User extends Card {
  phone: string;
  gender: 'Male' | 'Female' | null;
  dob: string | null;
  position: string;
  company: string;
  location: string;
  experienceYears: number;
  /** May schedule daily and weekly events in the app. */
  superUser: boolean;
  status: UserStatus;
  statusReason: string | null;
  suspendedUntil: Time | null;
  step: OnboardingStep;
  joinedAt: Time;
  lastActiveAt: Time;
  connectionsCount: number;
  online: boolean;
}

export interface AuditEntry {
  id: string;
  at: Time;
  actor: string;
  action: string;
  targetType: string;
  targetId: string | null;
  targetLabel: string;
  detail: string | null;
}

export interface ReportRef {
  id: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  createdAt: Time;
  roomId: string;
  roomTitle: string;
}

export interface UserDetail extends User {
  bio: string;
  about: string;
  website: string;
  linkedin: string;
  instagram: string;
  extraLinks: string[];
  photos: string[];
  experiences: Experience[];
  education: Education[];
  consentAt: Time | null;
  termsVersion: number | null;
  privacyVersion: number | null;
  hostedRooms: { id: string; title: string; status: 'live' | 'ended'; startedAt: Time; endedAt: Time | null; peakListeners: number }[];
  reportsAgainst: ReportRef[];
  reportsFiled: ReportRef[];
  history: AuditEntry[];
  liveRoom: { id: string; title: string; role: string } | null;
}

export interface StageMember extends Card {
  role: 'host' | 'speaker' | 'listener';
  handRaised: boolean;
  invited: boolean;
}

export interface Room {
  id: string;
  title: string;
  description: string;
  interest: string | null;
  status: 'live' | 'ended';
  startedAt: Time;
  endedAt: Time | null;
  endedBy: 'host' | 'admin' | 'system' | null;
  listeners: number;
  peakListeners: number;
  totalJoins: number;
  featured: boolean;
  whatsappLink: string;
  eventId: string | null;
  host: Card;
  openReports: number;
  stage?: StageMember[];
}

export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface Report {
  id: string;
  roomId: string;
  reporterId: string;
  targetId: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  resolution: string | null;
  handledBy: string | null;
  handledAt: Time | null;
  createdAt: Time;
  room: { id: string; title: string; status: 'live' | 'ended' };
  reporter: Card;
  target: Card;
}

export interface ReportDetail extends Report {
  listeners: number;
  roomStartedAt: Time;
  roomEndedAt: Time | null;
  priorOnTarget: { id: string; reason: ReportReason; status: ReportStatus; createdAt: Time; roomTitle: string }[];
  byReporter: number;
}

export interface RoomDetail extends Room {
  stage: StageMember[];
  chat: { id: string; text: string; createdAt: Time; user: Card }[];
  reports: (Omit<Report, 'room' | 'target'> & { reporter: Card })[];
  history: { t: number; listeners: number }[];
}

export interface NetworkEvent {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  cadence: 'daily' | 'weekly' | 'once';
  time: string; // HH:mm, IST
  weekday: number | null;
  date: string | null;
  active: boolean;
  rsvps: number;
  roomId: string | null;
  hostId: string | null;
  host: Card | null;
  /** Its host deleted it: off the app for good, kept here as history. */
  deletedAt?: string | null;
  /** The host is an active super user, so the event shows in the app and its room opens. */
  hostCanRun: boolean;
  nextAt: Time | null;
  createdAt: Time;
  // Across the rooms it has held
  sessions: number;
  totalJoins: number;
  peakListeners: number;
  lastSessionAt: Time | null;
}

export type Audience = { kind: 'all' } | { kind: 'location' | 'user'; value: string };

export interface Broadcast {
  id: string;
  kind: 'announcement' | 'news';
  title: string;
  body: string;
  audience: Audience;
  status: 'queued' | 'sending' | 'sent';
  reach: number;
  opened: number;
  sentBy: string;
  createdAt: Time;
}

export interface TaxItem {
  id?: string;
  label: string;
  emoji: string | null;
  iconUrl: string | null;
}

export interface LegalSection {
  title: string;
  paragraphs: string[];
  [k: string]: unknown;
}
/** Published document; extra fields (readTime, related…) pass through untouched. effectiveDate is stamped by the server. */
export interface LegalDoc {
  title: string;
  intro: string;
  effectiveDate: string;
  plainLanguage?: string[];
  sections: LegalSection[];
  [k: string]: unknown;
}
export interface LegalState extends LegalDoc {
  version: number;
  publishedAt: Time;
  history: { version: number; note: string; publishedBy: string; publishedAt: Time }[];
}

export interface Settings {
  maintenance: boolean;
  signupsOpen: boolean;
  minAppVersion: string;
  roomTitleMin: number;
  roomTitleMax: number;
  roomDescMin: number;
  roomDescMax: number;
  maxSpeakers: number;
  maxRoomMembers: number;
  autoEndEmptyMins: number;
  autoSuspendReports: number;
  chatProfanityFilter: boolean;
}

export interface Activity {
  id: string;
  at: number;
  kind: 'signup' | 'onboarded' | 'room.start' | 'room.end' | 'report' | 'admin';
  text: string;
  link: string | null;
}

export interface Dashboard {
  daily: { date: string; signups: number; dau: number; rooms: number; messages: number }[];
  byReason: { name: string; value: number }[];
  byCity: { name: string; value: number }[];
  onboarded: number;
  verified: number;
  series: { t: number; online: number; listeners: number; messages: number }[];
  activity: Activity[];
  liveRooms: { id: string; title: string; listeners: number; startedAt: Time; host: Card; stage: StageMember[] }[];
  liveCount: number;
  openReports: number;
}

/** Public /config: what the app shows in its pickers. */
export interface AppConfig {
  interests: { id: string; label: string; emoji: string | null; iconUrl: string | null }[];
  locations: string[];
}

export interface Page<T> {
  items: T[];
  total: number;
}

// App diagnosis: crashes, freezes, audio failures and problem reports the app sends, with the phone they came from
export type IssueKind = 'crash' | 'anr' | 'error' | 'audio' | 'report';
/** Flat phone details as the app reports them (the app can add fields; unknown ones still show). */
export type DeviceInfo = Record<string, string | number | boolean | null>;

export interface AppIssue {
  id: string;
  installId: string;
  user: Card | null; // null: before sign-in
  kind: IssueKind;
  message: string;
  stack: string;
  context: DeviceInfo;
  fatal: boolean;
  at: Time;
  receivedAt: Time;
  fingerprint: string;
  device: DeviceInfo; // the phone as it was when this happened
}

export interface AppDevice {
  id: string; // the app's install id
  user: Card | null;
  info: DeviceInfo;
  firstSeenAt: Time;
  lastSeenAt: Time;
  issues: number;
}

export interface DiagnosticsSummary {
  days: number;
  devices: number; // phones that checked in during the window
  affected: number; // of those, phones with at least one issue
  crashFree: number; // 0–1: phones with no crash or freeze
  byKind: { name: IssueKind; value: number }[];
  byPhone: { name: string; value: number }[];
  byOs: { name: string; value: number }[];
  byApp: { name: string; value: number }[];
  issues: { fingerprint: string; count: number; devices: number; kind: IssueKind; message: string; lastAt: Time; appVersion: string | null }[];
}
