import { isValidPhone, toDigits } from '../src/features/auth/phone';

test('autofill / paste prefixes are dropped, real numbers kept', () => {
  expect(toDigits('+91 98765 43210')).toBe('9876543210');
  expect(toDigits('098765 43210')).toBe('9876543210');
  expect(toDigits('91987 65432')).toBe('9198765432'); // a number that starts with 91
  expect(toDigits('98765 432101')).toBe('9876543210');
});

test('only Indian mobile numbers pass', () => {
  expect(isValidPhone('9876543210')).toBe(true);
  expect(isValidPhone('0123456789')).toBe(false);
  expect(isValidPhone('987654321')).toBe(false);
});
