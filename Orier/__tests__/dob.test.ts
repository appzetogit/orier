import { dateToDob, dobToDate, isValidDob } from '../src/features/auth/dob';

test('dateToDob / dobToDate round-trip', () => {
  expect(dateToDob(new Date(1998, 2, 5))).toBe('05/03/1998');
  expect(dobToDate('05/03/1998')?.getTime()).toBe(new Date(1998, 2, 5).getTime());
  expect(dobToDate('31/04/1998')).toBeNull();
  expect(dobToDate('')).toBeNull();
});

test('isValidDob rejects impossible / future / partial dates', () => {
  expect(isValidDob('12/03/1998')).toBe(true);
  expect(isValidDob('29/02/2000')).toBe(true);
  expect(isValidDob('29/02/2001')).toBe(false);
  expect(isValidDob('01/01/2999')).toBe(false);
  expect(isValidDob('12/03/98')).toBe(false);
});
