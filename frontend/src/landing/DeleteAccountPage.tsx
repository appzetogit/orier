import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button, Container, PinInput, TextInput } from '@mantine/core';
import { request } from '../shared/api';
import { Logo } from '../shared/Logo';
import './landing.css';

/** orier.app/delete-account: the account-deletion link Google Play asks for. Same deletion as Settings > Delete account in the app. */
export default function DeleteAccountPage() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code' | 'done'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => void (document.title = 'Delete your account · Orier'), []);

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const sendCode = run(async () => {
    await request('/auth/otp/send', { body: { phone: `+91${phone}` } });
    setStep('code');
  });
  const remove = run(async () => {
    if (!confirm('Delete your Orier account for good? This can’t be undone.')) return;
    await request('/auth/delete-account', { body: { phone: `+91${phone}`, code } });
    setStep('done');
  });

  const p = { lineHeight: 1.75, color: '#334155' };
  return (
    <div className="lp">
      <header className="nav nav--solid">
        <Container size="lg" className="nav__in">
          <Logo size={30} />
          <Link className="btn btn--primary btn--sm" to="/#download">Get the app</Link>
        </Container>
      </header>
      <Container size="sm" pt={120} pb={80}>
        <h1 style={{ fontSize: 40, fontWeight: 800, margin: '0 0 12px' }}>Delete your Orier account</h1>
        <p className="muted">
          You can delete your Orier account here, or in the app under <b>Settings → Delete account</b>.
        </p>

        <div style={{ background: 'var(--tint)', borderRadius: 20, padding: '24px', margin: '28px 0' }}>
          {step === 'done' ? (
            <p style={{ margin: 0 }}><b>Your account has been deleted.</b> You have been signed out on every device.</p>
          ) : step === 'phone' ? (
            <>
              <TextInput
                label="Mobile number you signed up with"
                leftSection="+91"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={e => setPhone(e.currentTarget.value.replace(/\D/g, ''))}
              />
              <Button mt="md" loading={busy} disabled={phone.length !== 10} onClick={sendCode}>Send code</Button>
            </>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>Enter the 6-digit code we sent to +91 {phone}.</p>
              <PinInput length={6} type="number" oneTimeCode value={code} onChange={setCode} />
              <Button mt="md" color="red" loading={busy} disabled={code.length !== 6} onClick={remove}>Delete my account</Button>
              <Button mt="md" ml="sm" variant="subtle" onClick={() => { setStep('phone'); setCode(''); }}>Change number</Button>
            </>
          )}
          {error && <p style={{ color: '#dc2626', marginBottom: 0 }}>{error}</p>}
        </div>

        <h2 style={{ fontSize: 22, fontWeight: 800 }}>What is deleted</h2>
        <p style={p}>
          Deletion happens straight away. We delete your profile (name, photos, bio, interests, work and location),
          your connections and live alerts, your notifications, your event RSVPs and the events you hosted.
          You are signed out on every device, and your phone number is released so it can be used to sign up again.
        </p>
        <h2 style={{ fontSize: 22, fontWeight: 800 }}>What is kept</h2>
        <p style={p}>
          Messages you sent in chats and rooms stay with the people you sent them to, shown as from “Deleted user”.
          Reports about safety and abuse are kept so our team can protect the community.
        </p>
        <p style={{ marginTop: 40 }}>
          See our <Link to="/privacy" style={{ color: 'var(--blue)', fontWeight: 700 }}>Privacy Policy</Link> for more.
        </p>
      </Container>
    </div>
  );
}
