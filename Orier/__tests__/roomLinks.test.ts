jest.mock('../src/navigation/navigationRef', () => ({ navigationRef: {} }));
jest.mock('../src/features/rooms/roomSession', () => ({ canJoin: async () => true }));
import { roomIdFrom } from '../src/navigation/roomLinks';

const id = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

test('a shared room link gives its room', () => {
  expect(roomIdFrom(`https://orier.app/room/${id}`)).toBe(id);
  expect(roomIdFrom(`https://orier.app/room/${id}/?utm_source=whatsapp`)).toBe(id);
});

test('anything else is ignored', () => {
  expect(roomIdFrom(null)).toBeUndefined();
  expect(roomIdFrom('https://orier.app/privacy')).toBeUndefined();
  expect(roomIdFrom(`https://evil.com/room/${id}`)).toBeUndefined();
  expect(roomIdFrom(`https://orier.app/room/${id}/end`)).toBeUndefined();
  expect(roomIdFrom('https://orier.app/room/../me')).toBeUndefined();
});
