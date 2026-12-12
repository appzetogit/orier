import { expect, test } from 'vitest';
import { validationMessage as m } from '../src/lib/errors.ts';

test('validation errors read as one plain sentence', () => {
  expect(m({ instancePath: '/fullName', message: 'Too small: expected string to have >=2 characters' })).toBe('Full name is too short');
  expect(m({ instancePath: '/experiences/0/title', message: 'Too big: expected string to have <=80 characters' })).toBe('Title is too long');
  expect(m({ instancePath: '/website', message: 'Invalid URL' })).toBe('Website is not valid');
  expect(m({ instancePath: '/dob', message: 'You must be at least 18' })).toBe('You must be at least 18'); // our own wording
  expect(m(undefined)).toBe('Please check what you entered');
});
