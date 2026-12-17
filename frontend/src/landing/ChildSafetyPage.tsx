import { useEffect } from 'react';
import { Link } from 'react-router';
import { Container } from '@mantine/core';
import { Logo } from '../shared/Logo';
import './landing.css';

const SUPPORT = 'support@orier.app';

/** orier.app/child-safety: the published CSAE standards Google Play requires of social apps. */
export default function ChildSafetyPage() {
  useEffect(() => void (document.title = 'Child safety standards · Orier'), []);
  const h2 = { fontSize: 22, fontWeight: 800, marginTop: 36 };
  const p = { lineHeight: 1.75, color: '#334155' };
  const mail = <a href={`mailto:${SUPPORT}`} style={{ color: 'var(--blue)', fontWeight: 700 }}>{SUPPORT}</a>;
  return (
    <div className="lp">
      <header className="nav nav--solid">
        <Container size="lg" className="nav__in">
          <Logo size={30} />
          <Link className="btn btn--primary btn--sm" to="/#download">Get the app</Link>
        </Container>
      </header>
      <Container size="sm" pt={120} pb={80}>
        <h1 style={{ fontSize: 40, fontWeight: 800, margin: '0 0 12px' }}>Child safety standards</h1>
        <p className="muted">
          These are Orier’s standards against child sexual abuse and exploitation (CSAE). They apply to the Orier app
          and everything shared on it: profiles, photos, live audio rooms, room chat and messages.
        </p>

        <h2 style={h2}>Zero tolerance</h2>
        <p style={p}>
          Orier prohibits child sexual abuse material (CSAM) and any content or behaviour that sexualises, grooms,
          exploits or endangers children. This includes sharing, requesting or linking to such material, and contacting
          a minor for sexual purposes. Accounts that break this rule are banned permanently.
        </p>

        <h2 style={h2}>Adults only</h2>
        <p style={p}>
          Orier is for professionals aged 18 and over. Every member gives their date of birth when signing up, and
          anyone under 18 cannot create an account. Accounts we find to belong to a minor are removed.
        </p>

        <h2 style={h2}>How to report</h2>
        <p style={p}>
          In the app, report a room in two taps and choose “Nudity or sexual content” or “Something else” with details.
          You can also write to {mail} about any profile, photo, room or message. You do not need an Orier account to report by email.
        </p>

        <h2 style={h2}>What we do</h2>
        <p style={p}>
          Our moderation team reviews reports and can end rooms, remove content and ban accounts straight away. We keep
          the evidence needed for investigations and report apparent child sexual abuse material to the National Center
          for Missing &amp; Exploited Children (NCMEC) and to the relevant authorities in India, and we cooperate with
          law enforcement requests.
        </p>

        <h2 style={h2}>Contact</h2>
        <p style={p}>
          Our child safety point of contact can be reached at {mail}. If a child is in immediate danger, contact your
          local police (112 in India) first.
        </p>
        <p style={{ marginTop: 40 }}>
          See also our <Link to="/terms" style={{ color: 'var(--blue)', fontWeight: 700 }}>Terms of Service</Link> and{' '}
          <Link to="/privacy" style={{ color: 'var(--blue)', fontWeight: 700 }}>Privacy Policy</Link>.
        </p>
      </Container>
    </div>
  );
}
