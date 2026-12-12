import { normalizeWhatsAppLink } from '../src/features/rooms/whatsappLink';

test('accepts WhatsApp group invites and normalizes them', () => {
  expect(normalizeWhatsAppLink('https://chat.whatsapp.com/AbCdEf1234567890')).toBe(
    'https://chat.whatsapp.com/AbCdEf1234567890'
  );
  expect(normalizeWhatsAppLink('  chat.whatsapp.com/AbCdEf1234567890/ ')).toBe(
    'https://chat.whatsapp.com/AbCdEf1234567890'
  );
  expect(normalizeWhatsAppLink('http://chat.whatsapp.com/invite/AbCdEf1234567890')).toBe(
    'https://chat.whatsapp.com/AbCdEf1234567890'
  );
  // WhatsApp's own "copy link" adds a tracking query
  expect(normalizeWhatsAppLink('https://chat.whatsapp.com/AbCdEf1234567890?mode=ems_copy_t')).toBe(
    'https://chat.whatsapp.com/AbCdEf1234567890'
  );
});

test('rejects anything else', () => {
  expect(normalizeWhatsAppLink('')).toBeNull();
  expect(normalizeWhatsAppLink('https://wa.me/919999999999')).toBeNull();
  expect(normalizeWhatsAppLink('https://chat.whatsapp.com/short')).toBeNull();
  expect(normalizeWhatsAppLink('https://evil.com/chat.whatsapp.com/AbCdEf1234567890')).toBeNull();
});
