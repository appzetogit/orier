// WhatsApp group invites look like https://chat.whatsapp.com/<invite code>
const INVITE =
  /^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,})\/?(?:\?\S*)?$/i;

/** Returns the canonical https link, or null if it isn't a WhatsApp group invite. */
export const normalizeWhatsAppLink = (input: string): string | null => {
  const m = INVITE.exec(input.trim());
  return m ? `https://chat.whatsapp.com/${m[1]}` : null;
};
