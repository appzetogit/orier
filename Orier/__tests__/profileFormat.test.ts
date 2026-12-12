import { formatCount, formatMonth } from '../src/shared/utils/format';

test('formatCount', () => {
  expect(formatCount(386)).toBe('386');
  expect(formatCount(12400)).toBe('12.4K');
  expect(formatCount(12000)).toBe('12K');
  expect(formatCount(2_500_000)).toBe('2.5M');
});

test('formatMonth', () => {
  expect(formatMonth('01/03/2023')).toBe('Mar 2023');
  expect(formatMonth('15/12/2020')).toBe('Dec 2020');
  expect(formatMonth('')).toBe('Present');
});
