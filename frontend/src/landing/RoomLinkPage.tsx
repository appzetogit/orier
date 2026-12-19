import { useEffect } from 'react';
import { useParams } from 'react-router';
import { Container } from '@mantine/core';
import { Logo } from '../shared/Logo';
import './landing.css';

const PLAY = 'https://play.google.com/store/apps/details?id=com.orier.user';
const android = /Android/i.test(navigator.userAgent);
// Browsers inside other apps (Instagram, Facebook…) can't open intent: links
const inAppBrowser = /; wv\)|FBAN|FBAV|Instagram/i.test(navigator.userAgent);

/**
 * orier.app/room/:id, a shared live room. With the app installed, Android opens the app and this page never loads
 * (/.well-known/assetlinks.json). It does load without the app, or where Android wasn't asked: open the app if it is there, else Google Play.
 */
export default function RoomLinkPage() {
  const { id = '' } = useParams();
  const open =
    android && !inAppBrowser
      ? `intent://orier.app/room/${encodeURIComponent(id)}#Intent;scheme=https;package=com.orier.user;S.browser_fallback_url=${encodeURIComponent(PLAY)};end`
      : PLAY;
  useEffect(() => {
    document.title = 'Join the room on Orier';
    if (android) location.replace(open);
  }, [open]);

  return (
    <div className="lp">
      <Container size="sm" pt={120} pb={80} ta="center">
        <Logo size={36} />
        <h1 style={{ fontSize: 36, fontWeight: 800, margin: '28px 0 12px' }}>You’re invited to a live room</h1>
        <p className="muted">
          {android
            ? 'Open it in the Orier app. New here? Install Orier, sign in, then tap the link again to join.'
            : 'Orier is on Android for now. Open this link on an Android phone to join.'}
        </p>
        <a className="btn btn--primary btn--sm" href={open} style={{ marginTop: 16 }}>{android ? 'Open in Orier' : 'See Orier on Google Play'}</a>
      </Container>
    </div>
  );
}
