import { clampOffset, cropOf } from '../src/shared/components/AvatarCropper';

// A 2000×1000 photo under a 300 px circle: zoom 1 shows it 300 px tall (scale 0.3), so 600 px wide
const img = { w: 2000, h: 1000 };
const s = 300;

test('centred at zoom 1: the middle square of the photo', () => {
  expect(cropOf(img, 0.3, s, { x: 0, y: 0 })).toBe(
    '0.2500,0.0000,0.5000,1.0000',
  );
});

test('photo moved right shows its left part; zoom narrows the crop', () => {
  expect(cropOf(img, 0.3, s, { x: 150, y: 0 })).toBe(
    '0.0000,0.0000,0.5000,1.0000',
  );
  expect(cropOf(img, 0.6, s, { x: 0, y: 0 })).toBe(
    '0.3750,0.2500,0.2500,0.5000',
  );
});

test('the circle can never leave the photo', () => {
  const c = clampOffset({ x: 999, y: -999 }, img, 0.3, s); // photo exactly as tall as the circle: no room to move up or down
  expect([c.x, Math.abs(c.y)]).toEqual([150, 0]);
  expect(clampOffset({ x: -999, y: 999 }, img, 0.6, s)).toEqual({
    x: -450,
    y: 150,
  });
});
