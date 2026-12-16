// Any web link with a real-looking host (a WhatsApp or Telegram group, a form, a website…); the server checks it again
const LINK = /^https?:\/\/[^\s/?#:@]+\.[^\s/?#:@]{2,}(:\d{1,5})?([/?#]\S*)?$/i;

/** The link with https:// added if it had no scheme, or null if it isn't a web link. */
export const normalizeLink = (input: string): string | null => {
  const t = input.trim();
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  return t && url.length <= 300 && LINK.test(url) ? url : null;
};

/** Short label for a link pill: the site's name without www. */
export const linkHost = (url: string) =>
  url.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#:]/)[0] ?? url;
