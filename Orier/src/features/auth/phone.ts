import { NativeModules } from 'react-native';

export interface Country {
  iso: string;
  flag: string;
  name: string;
  dial: string;
  valid: RegExp;
  /** How the digits are grouped on screen; their sum is the number's length. */
  groups: number[];
}

const NANP = { dial: '+1', valid: /^[2-9]\d{2}[2-9]\d{6}$/, groups: [3, 3, 4] };

/** Where people can sign up. Anything but India gets its code from Firebase (otp.ts); the server has the same list. */
export const COUNTRIES: Country[] = [
  { iso: 'IN', flag: '🇮🇳', name: 'India', dial: '+91', valid: /^[6-9]\d{9}$/, groups: [5, 5] },
  { iso: 'US', flag: '🇺🇸', name: 'United States', ...NANP },
  { iso: 'CA', flag: '🇨🇦', name: 'Canada', ...NANP },
  { iso: 'AU', flag: '🇦🇺', name: 'Australia', dial: '+61', valid: /^4\d{8}$/, groups: [3, 3, 3] },
];

/** Country of a full number ("+14155552671"). +1 is the US unless `iso` (the saved choice) says Canada. */
export const countryOf = (phone: string, iso?: string) =>
  COUNTRIES.find(c => c.iso === iso && phone.startsWith(c.dial)) ?? COUNTRIES.find(c => phone.startsWith(c.dial)) ?? COUNTRIES[0];

/** ISO country of the phone: SIM, then network, then device region (SmsOtpModule.kt); iOS has only the region. No GPS. */
const deviceCountry = (): string =>
  NativeModules.SmsOtp?.getConstants().country || /[-_]([A-Z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1] || '';

/** The country the sign-in starts on: the one the user picked (or signed in with) before, else the phone's own, else India. */
export const pickCountry = (saved: string, detected = deviceCountry()) =>
  COUNTRIES.find(c => c.iso === saved) ?? COUNTRIES.find(c => c.iso === detected) ?? COUNTRIES[0];

/** Autofill / paste give "+91 98765 43210" or "098765 43210": drop the prefix, keep the number's own digits. */
export const toDigits = (t: string, { dial, groups }: Country) => {
  const length = groups.reduce((a, b) => a + b);
  return t.replace(/\D/g, '').replace(new RegExp(`^(?:${dial.slice(1)}|0)(?=\\d{${length}}$)`), '').slice(0, length);
};

/** "4155552671" → "415 555 2671" */
export const formatPhone = (digits: string, { groups }: Country) => {
  let at = 0;
  return groups.map(n => digits.slice(at, (at += n))).filter(Boolean).join(' ');
};
