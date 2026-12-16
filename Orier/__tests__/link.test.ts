import { linkHost, normalizeLink } from '../src/features/rooms/link';

test('any web link is accepted and gets https:// when it has none', () => {
  expect(normalizeLink('https://chat.whatsapp.com/AbCdEf1234567890')).toBe(
    'https://chat.whatsapp.com/AbCdEf1234567890',
  );
  expect(normalizeLink('  chat.whatsapp.com/AbCdEf1234567890/ ')).toBe(
    'https://chat.whatsapp.com/AbCdEf1234567890/',
  );
  expect(normalizeLink('t.me/orier')).toBe('https://t.me/orier');
  expect(normalizeLink('http://example.com:8080/a?b=c#d')).toBe(
    'http://example.com:8080/a?b=c#d',
  );
  expect(normalizeLink('forms.gle/xyz')).toBe('https://forms.gle/xyz');
});

test('anything that is not a web link is refused', () => {
  expect(normalizeLink('')).toBeNull();
  expect(normalizeLink('hello')).toBeNull();
  expect(normalizeLink('javascript:alert(1)')).toBeNull(); // eslint-disable-line no-script-url
  expect(normalizeLink('https://exa mple.com')).toBeNull();
  expect(normalizeLink('ftp://example.com')).toBeNull();
  expect(normalizeLink('https://user@evil.com')).toBeNull();
  expect(normalizeLink(`https://example.com/${'a'.repeat(300)}`)).toBeNull();
});

test('link pills show the site name', () => {
  expect(linkHost('https://chat.whatsapp.com/AbC')).toBe('chat.whatsapp.com');
  expect(linkHost('https://www.youtube.com/watch?v=1')).toBe('youtube.com');
  expect(linkHost('http://example.com:8080/x')).toBe('example.com');
});
