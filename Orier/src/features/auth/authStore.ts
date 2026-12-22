import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandStorage } from '../../shared/services/storage';
import type { Education, Experience, Me, OnboardingStep } from '../../shared/services/api';
import { countryOf } from './phone';

export type { Education, Experience };
export type Gender = 'Male' | 'Female' | '';

/** The signed-in user, in the shape the screens use. The server (`/me`) is the source of truth; this is its cache. */
export interface Profile {
  /** ISO code of the sign-in country the user picked or signed in with; "" = take the phone's own (pickCountry). */
  country: string;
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
  education: Education[];
}


interface AuthState extends Profile {
  id: string;
  verified: boolean;
  /** Admin-granted: the "+" button also offers daily and weekly events. */
  superUser: boolean;
  connectionsCount: number;
  thumbsCount: number;
  onboardingStep: OnboardingStep | null;
  isOnboarded: boolean;
  /** Local-only draft fields (the phone number while signing in). */
  update: (patch: Partial<Profile>) => void;
  setMe: (me: Me) => void;
  reset: () => void;
}

const emptyProfile: Profile = {
  country: '',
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
  education: [],
};
const emptyAccount = { id: '', verified: false, superUser: false, connectionsCount: 0, thumbsCount: 0, onboardingStep: null, isOnboarded: false };

/** "1995-04-12" → "12/04/1995" */
const isoToDob = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      ...emptyProfile,
      ...emptyAccount,
      update: patch => set(patch),
      setMe: me => {
        const c = countryOf(me.phone, get().country);
        set({
          id: me.id,
          country: c.iso,
          phoneNumber: me.phone.slice(c.dial.length),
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
          education: me.education ?? [],
          verified: me.verified,
          superUser: !!me.superUser,
          connectionsCount: me.connectionsCount,
          thumbsCount: me.thumbsCount,
          onboardingStep: me.onboardingStep,
          isOnboarded: me.onboardingStep === 'done',
        });
      },
      // The country stays for the next sign-in
      reset: () => set({ ...emptyProfile, ...emptyAccount, country: get().country }),
    }),
    { name: 'orier-auth-storage', storage: createJSONStorage(() => zustandStorage) },
  ),
);

/** "12/04/1995" → "1995-04-12" (the API's date format) */
export const dobToIso = (dob: string) => dob.split('/').reverse().join('-');
