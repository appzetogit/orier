import { COUNTRIES, countryOf, formatPhone, pickCountry, toDigits } from '../src/features/auth/phone';

const [IN, US, CA, AU] = COUNTRIES;

test('autofill / paste prefixes are dropped, real numbers kept', () => {
  expect(toDigits('+91 98765 43210', IN)).toBe('9876543210');
  expect(toDigits('098765 43210', IN)).toBe('9876543210');
  expect(toDigits('91987 65432', IN)).toBe('9198765432'); // a number that starts with 91
  expect(toDigits('98765 432101', IN)).toBe('9876543210');
  expect(toDigits('+1 (415) 555-2671', US)).toBe('4155552671');
  expect(toDigits('0412 345 678', AU)).toBe('412345678'); // how Australians write it
  expect(toDigits('+61 412 345 678', AU)).toBe('412345678');
});

test("only the country's own mobile numbers pass", () => {
  expect(IN.valid.test('9876543210')).toBe(true);
  expect(IN.valid.test('0123456789')).toBe(false);
  expect(IN.valid.test('987654321')).toBe(false);
  expect(US.valid.test('4155552671')).toBe(true);
  expect(CA.valid.test('1165552671')).toBe(false);
  expect(AU.valid.test('412345678')).toBe(true);
  expect(AU.valid.test('298765432')).toBe(false); // a landline
});

test('a full number finds its country, and is grouped the local way', () => {
  expect(countryOf('+919876543210')).toBe(IN);
  expect(countryOf('+14155552671')).toBe(US);
  expect(countryOf('+61412345678')).toBe(AU);
  expect(formatPhone('9876543210', IN)).toBe('98765 43210');
  expect(formatPhone('41555526', US)).toBe('415 555 26');
  expect(formatPhone('415', US)).toBe('415');
});

test('starts on the saved country, else the phone’s own (SIM → network → region), else India', () => {
  expect(pickCountry('CA', 'US')).toBe(CA);
  expect(pickCountry('', 'US')).toBe(US);
  expect(pickCountry('', 'GB')).toBe(IN); // not open there yet
  expect(pickCountry('', '')).toBe(IN);
  expect(countryOf('+14165552671', 'CA')).toBe(CA);
  expect(countryOf('+919876543210', 'CA')).toBe(IN);
});
