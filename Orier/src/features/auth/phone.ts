export const PHONE_LENGTH = 10; // ponytail: India-only, wire countries-list when a country picker is designed

/** Indian mobiles start with 6-9. */
export const isValidPhone = (digits: string) => /^[6-9]\d{9}$/.test(digits);

/** Autofill / paste give "+91 98765 43210" or "098765 43210": drop the prefix, keep the 10 digits. */
export const toDigits = (t: string) =>
  t.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '').slice(0, PHONE_LENGTH);
