import { useEffect, useState } from 'react';
import { request } from './api.ts';

const s = '';

/**
 * The fields of each landing page section. All content lives in the backend (admin "Manage Landing page");
 * this only describes its shape, which the admin editor builds its form from. Each list holds one blank row:
 * the template for "Add". Keys named `image`/`images` (or ending in `Image`) get an image picker.
 */
export const LANDING_SHAPE = {
  hero: {
    eyebrow: s, line1: s, line2: s, lead: s, fine: s, phoneImage: s, connectImage: s, connectName: s, connectRole: s,
    topicEmoji: s, topicTitle: s, topicText: s, whatsappText: s,
  },
  topics: { chips: [{ emoji: s, label: s }] },
  how: { nav: s, kicker: s, title: s, steps: [{ title: s, text: s }] },
  host: { nav: s, kicker: s, title: s, text: s, points: [s], sheetTitle: s, sheetText: s },
  safety: { nav: s, kicker: s, title: s, text: s, cards: [{ title: s, text: s }], reasons: [s] },
  faq: { nav: s, kicker: s, title: s, items: [{ question: s, answer: s }] },
  footer: { tagline: s, email: s, appStoreUrl: s, playStoreUrl: s },
};

export type LandingContent = typeof LANDING_SHAPE;
export type LandingSection = keyof LandingContent;

export const LANDING_SECTIONS: { key: LandingSection; label: string; anchor: string }[] = [
  { key: 'hero', label: 'Hero', anchor: '' },
  { key: 'topics', label: 'Topics strip', anchor: '' },
  { key: 'how', label: 'How it works', anchor: '#how' },
  { key: 'host', label: 'For hosts', anchor: '#host' },
  { key: 'safety', label: 'Safety', anchor: '#safety' },
  { key: 'faq', label: 'FAQ', anchor: '#faq' },
  { key: 'footer', label: 'Footer', anchor: '#download' },
];

/** Saved sections over blank fields (lists empty), so a field the admin never saved renders empty instead of crashing. */
export const withDefaults = (saved: Partial<LandingContent>): LandingContent => {
  const out = {} as Record<LandingSection, object>;
  for (const k of Object.keys(LANDING_SHAPE) as LandingSection[]) {
    const blank = Object.fromEntries(Object.entries(LANDING_SHAPE[k]).map(([f, v]) => [f, Array.isArray(v) ? [] : v]));
    out[k] = { ...blank, ...saved[k] };
  }
  return out as LandingContent;
};

/**
 * Landing content from the backend: undefined while loading, null if it couldn't load.
 * Refetches every 3 s while the tab is visible and at once when it comes back, so admin edits show without a reload.
 * ponytail: polling; push over a public socket.io namespace if visitor traffic makes it costly.
 */
export const useLanding = () => {
  const [c, setC] = useState<LandingContent | null>();
  useEffect(() => {
    let last = '';
    const load = () => {
      if (document.hidden) return;
      request<Partial<LandingContent>>('/public/landing').then(
        saved => {
          const json = JSON.stringify(saved);
          if (json !== last) setC(withDefaults(saved)); // unchanged → no re-render
          last = json;
        },
        () => !last && setC(null), // a failed poll keeps the content already shown
      );
    };
    load();
    const t = setInterval(load, 3000);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);
  return c;
};
