import { formatDuration } from '../src/features/rooms/roomFormat';

test('formatDuration', () => {
  expect(formatDuration(0)).toBe('0 min');
  expect(formatDuration(12 * 60000)).toBe('12 min');
  expect(formatDuration(65 * 60000)).toBe('1 h 05 min');
  expect(formatDuration(-5000)).toBe('0 min');
});
