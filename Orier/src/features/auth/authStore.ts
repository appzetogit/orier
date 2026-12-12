import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandStorage } from '../../shared/services/storage';
import type { Experience, Me, OnboardingStep } from '../../shared/services/api';

export type { Experience };
export type Gender = 'Male' | 'Female' | '';

/** The signed-in user, in the shape the screens use. The server (`/me`) is the source of truth; this is its cache. */
export interface Profile {
  countryCode: string;
  phoneNumber: string; // digits only
  fullName: string;
  gender: Gender;
  dob: string; // DD/MM/YYYY
  position: string;
  company: string;
  avatarUri: string | null;
  location: string;
  linkedin: string;
  instagram: string;
  extraLinks: string[];
  bio: string;
  website: string;
  about: string;
  photos: string[];
  experiences: Experience[];
}

export type LegalDocKey = 'terms' | 'privacy';

interface AuthState extends Profile {
  id: string;
  verified: boolean;
  connectionsCount: number;
  onboardingStep: OnboardingStep | null;
  isOnboarded: boolean;
  /** Legal docs the user has opened; consent checkbox unlocks once both are here. */
  viewedLegal: LegalDocKey[];
  markLegalViewed: (doc: LegalDocKey) => void;
  /** Local-only draft fields (the phone number while signing in). */
  update: (patch: Partial<Profile>) => void;
  setMe: (me: Me) => void;
  reset: () => void;
}

const emptyProfile: Profile = {
  countryCode: '+91',
  phoneNumber: '',
  fullName: '',
  gender: '',
  dob: '',
  position: '',
  company: '',
  avatarUri: null,
  location: '',
  linkedin: '',
  instagram: '',
  extraLinks: [],
  bio: '',
  website: '',
  about: '',
  photos: [],
  experiences: [],
};
const emptyAccount = { id: '', verified: false, connectionsCount: 0, onboardingStep: null, isOnboarded: false, viewedLegal: [] as LegalDocKey[] };

/** "1995-04-12" → "12/04/1995" */
const isoToDob = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

export const useAuthStore = create<AuthState>()(
  persist(
    set => ({
      ...emptyProfile,
      ...emptyAccount,
      markLegalViewed: doc => set(s => (s.viewedLegal.includes(doc) ? s : { viewedLegal: [...s.viewedLegal, doc] })),
      update: patch => set(patch),
      setMe: me =>
        set(s => ({
          id: me.id,
          phoneNumber: me.phone.startsWith(s.countryCode) ? me.phone.slice(s.countryCode.length) : me.phone.replace(/^\+/, ''),
          fullName: me.fullName,
          gender: me.gender ?? '',
          dob: isoToDob(me.dob),
          position: me.position,
          company: me.company,
          avatarUri: me.avatarUrl,
          location: me.location,
          linkedin: me.linkedin,
          instagram: me.instagram,
          extraLinks: me.extraLinks,
          bio: me.bio,
          website: me.website,
          about: me.about,
          photos: me.photos,
          experiences: me.experiences,
          verified: me.verified,
          connectionsCount: me.connectionsCount,
          onboardingStep: me.onboardingStep,
          isOnboarded: me.onboardingStep === 'done',
        })),
      reset: () => set({ ...emptyProfile, ...emptyAccount }),
    }),
    { name: 'orier-auth-storage', storage: createJSONStorage(() => zustandStorage) },
  ),
);

/** "12/04/1995" → "1995-04-12" (the API's date format) */
export const dobToIso = (dob: string) => dob.split('/').reverse().join('-');
