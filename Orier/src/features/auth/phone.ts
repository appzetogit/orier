export interface Country {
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
  { flag: '🇮🇳', name: 'India', dial: '+91', valid: /^[6-9]\d{9}$/, groups: [5, 5] },
  { flag: '🇺🇸', name: 'United States', ...NANP },
  { flag: '🇨🇦', name: 'Canada', ...NANP },
  { flag: '🇦🇺', name: 'Australia', dial: '+61', valid: /^4\d{8}$/, groups: [3, 3, 3] },
];

/** Country of a dial code ("+1") or a full number ("+14155552671"); +1 alone can't tell Canada, so it's the US. */
export const countryOf = (phone: string) => COUNTRIES.find(c => phone.startsWith(c.dial)) ?? COUNTRIES[0];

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
